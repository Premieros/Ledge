-- Per-branch invoice discount controls; amounts in cents, rates in basis points.
BEGIN;
ALTER TABLE ledge_erp.branch ADD COLUMN max_discount_bps integer NOT NULL DEFAULT 0 CHECK(max_discount_bps BETWEEN 0 AND 10000);
ALTER TABLE ledge_erp.invoice
 ADD COLUMN discount_bps integer NOT NULL DEFAULT 0 CHECK(discount_bps BETWEEN 0 AND 10000),
 ADD COLUMN discount_cents bigint NOT NULL DEFAULT 0 CHECK(discount_cents>=0),
 ADD COLUMN gross_cents bigint GENERATED ALWAYS AS (total_cents+discount_cents) STORED,
 ADD CONSTRAINT invoice_discount_snapshot CHECK(discount_cents=div((total_cents::numeric+discount_cents)*discount_bps+5000,10000));

CREATE FUNCTION ledge_erp.discount_policy(p_actor text,p_branch uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_limit integer;
BEGIN
 SELECT b.max_discount_bps INTO v_limit FROM ledge_erp.branch b
 JOIN ledge_erp.member m ON m.branch_id=b.id AND m.login=p_actor AND m.active AND m.role IN ('manager','rep')
 WHERE b.id=p_branch;
 IF NOT FOUND THEN RAISE EXCEPTION 'Branch discount access denied' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('maxDiscountBps',v_limit);
END;
$fn$;

CREATE FUNCTION ledge_erp.set_discount_policy(p_actor text,p_branch uuid,p_key uuid,p_input jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_old ledge_erp.command_log%ROWTYPE; v_limit integer; v_previous integer; v_result jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ledge_erp.member WHERE branch_id=p_branch AND login=p_actor AND active AND role='manager' FOR SHARE)
 THEN RAISE EXCEPTION 'Branch manager permission required' USING ERRCODE='42501'; END IF;
 IF p_key IS NULL OR jsonb_typeof(p_input) IS DISTINCT FROM 'object'
  OR jsonb_typeof(p_input->'maxDiscountBps') IS DISTINCT FROM 'number'
  OR NOT coalesce(p_input->>'maxDiscountBps','')~'^(0|[1-9][0-9]{0,4})$'
 THEN RAISE EXCEPTION 'Invalid discount limit' USING ERRCODE='22023'; END IF;
 v_limit:=(p_input->>'maxDiscountBps')::integer;
 IF v_limit>10000 THEN RAISE EXCEPTION 'Invalid discount limit' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('ledge-erp:'||p_branch::text,901));
 SELECT * INTO v_old FROM ledge_erp.command_log WHERE branch_id=p_branch AND actor=p_actor AND request_key=p_key;
 IF FOUND THEN
  IF v_old.action IS DISTINCT FROM 'set_discount_policy' OR v_old.input IS DISTINCT FROM p_input
  THEN RAISE EXCEPTION 'Operation key already used' USING ERRCODE='23505'; END IF;
  RETURN v_old.result||jsonb_build_object('replayed',true);
 END IF;
 SELECT max_discount_bps INTO STRICT v_previous FROM ledge_erp.branch WHERE id=p_branch;
 UPDATE ledge_erp.branch SET max_discount_bps=v_limit WHERE id=p_branch;
 v_result:=jsonb_build_object('maxDiscountBps',v_limit,'previousMaxDiscountBps',v_previous);
 INSERT INTO ledge_erp.command_log(branch_id,actor,request_key,action,input,result)
 VALUES(p_branch,p_actor,p_key,'set_discount_policy',p_input,v_result);
 RETURN v_result;
END;
$fn$;

-- Preserve the sale/stock engine privately and publish only the same-lock validation wrapper.
ALTER FUNCTION ledge_erp.post(text,uuid,uuid,text,jsonb) RENAME TO post_without_discount;
REVOKE ALL ON FUNCTION ledge_erp.post_without_discount(text,uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,ledge_runtime;
CREATE FUNCTION ledge_erp.post(p_actor text,p_branch uuid,p_key uuid,p_action text,p_input jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_old ledge_erp.command_log%ROWTYPE; v_role text; v_bps integer:=0; v_limit integer; v_id uuid;
 v_gross bigint; v_discount bigint; v_net bigint; v_result jsonb;
BEGIN
 IF p_action IS DISTINCT FROM 'invoice' THEN RETURN ledge_erp.post_without_discount(p_actor,p_branch,p_key,p_action,p_input); END IF;
 IF p_key IS NULL OR jsonb_typeof(p_input) IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'Invalid invoice operation' USING ERRCODE='22023'; END IF;
 SELECT role INTO v_role FROM ledge_erp.member WHERE branch_id=p_branch AND login=p_actor AND active FOR SHARE;
 IF v_role IS NULL OR v_role NOT IN ('rep','manager') THEN RAISE EXCEPTION 'Invoice not permitted' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('ledge-erp:'||p_branch::text,901));
 SELECT * INTO v_old FROM ledge_erp.command_log WHERE branch_id=p_branch AND actor=p_actor AND request_key=p_key;
 IF FOUND THEN
  IF v_old.action IS DISTINCT FROM p_action OR v_old.input IS DISTINCT FROM p_input
  THEN RAISE EXCEPTION 'Operation key already used' USING ERRCODE='23505'; END IF;
  RETURN jsonb_build_object('grossCents',(v_old.result->>'totalCents')::bigint,'discountCents',0,'discountBps',0)
   ||v_old.result||jsonb_build_object('replayed',true);
 END IF;
 IF p_input?'discountBps' THEN
  IF jsonb_typeof(p_input->'discountBps') IS DISTINCT FROM 'number'
   OR NOT coalesce(p_input->>'discountBps','')~'^(0|[1-9][0-9]{0,4})$'
  THEN RAISE EXCEPTION 'Invalid invoice discount' USING ERRCODE='22023'; END IF;
  v_bps:=(p_input->>'discountBps')::integer;
 END IF;
 IF v_bps>10000 THEN RAISE EXCEPTION 'Invalid invoice discount' USING ERRCODE='22023'; END IF;
 SELECT max_discount_bps INTO STRICT v_limit FROM ledge_erp.branch WHERE id=p_branch;
 IF v_bps>v_limit THEN RAISE EXCEPTION 'Invoice discount exceeds branch limit' USING ERRCODE='23514',CONSTRAINT='invoice_discount_limit'; END IF;
 v_result:=ledge_erp.post_without_discount(p_actor,p_branch,p_key,p_action,p_input);
 v_id:=(v_result->>'invoiceId')::uuid; v_gross:=(v_result->>'totalCents')::bigint;
 v_discount:=(v_gross*v_bps+5000)/10000;
 v_net:=v_gross-v_discount;
 UPDATE ledge_erp.invoice SET total_cents=v_net,discount_bps=v_bps,discount_cents=v_discount WHERE branch_id=p_branch AND id=v_id;
 v_result:=v_result||jsonb_build_object('grossCents',v_gross,'discountBps',v_bps,'discountCents',v_discount,'totalCents',v_net,'dueCents',v_net);
 UPDATE ledge_erp.command_log SET result=v_result WHERE branch_id=p_branch AND actor=p_actor AND request_key=p_key;
 RETURN v_result;
END;
$fn$;
REVOKE ALL ON FUNCTION ledge_erp.discount_policy(text,uuid),ledge_erp.set_discount_policy(text,uuid,uuid,jsonb),ledge_erp.post(text,uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION ledge_erp.discount_policy(text,uuid),ledge_erp.set_discount_policy(text,uuid,uuid,jsonb),ledge_erp.post(text,uuid,uuid,text,jsonb) TO ledge_runtime;
COMMIT;
