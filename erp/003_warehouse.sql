-- Isolated ERP pilot. Each branch has one operational warehouse in this phase.
BEGIN;
CREATE TABLE ledge_erp.warehouse_stock (
 branch_id uuid REFERENCES ledge_erp.branch, lot_id uuid REFERENCES ledge_erp.lot,
 boxes bigint NOT NULL CHECK(boxes>=0), PRIMARY KEY(branch_id,lot_id)
);
CREATE TABLE ledge_erp.warehouse_move (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), branch_id uuid NOT NULL,
 actor text NOT NULL, van_id uuid, lot_id uuid NOT NULL REFERENCES ledge_erp.lot,
 direction text NOT NULL CHECK(direction IN ('factory_receive','van_load','van_return')),
 boxes bigint NOT NULL CHECK(boxes>0), reference text,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(branch_id,actor) REFERENCES ledge_erp.member(branch_id,login),
 FOREIGN KEY(branch_id,van_id) REFERENCES ledge_erp.vehicle(branch_id,id),
 CHECK((direction='factory_receive' AND van_id IS NULL AND reference IS NOT NULL) OR
       (direction IN ('van_load','van_return') AND van_id IS NOT NULL AND reference IS NULL))
);
CREATE UNIQUE INDEX warehouse_receipt_once ON ledge_erp.warehouse_move(branch_id,reference,lot_id) WHERE direction='factory_receive';
CREATE INDEX warehouse_move_recent ON ledge_erp.warehouse_move(branch_id,recorded_at DESC,id DESC);
ALTER TABLE ledge_erp.warehouse_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledge_erp.warehouse_move ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ledge_erp.warehouse_stock,ledge_erp.warehouse_move FROM PUBLIC,anon,authenticated,service_role,ledge_runtime;

CREATE FUNCTION ledge_erp.post_warehouse(p_actor text,p_branch uuid,p_key uuid,p_action text,p_input jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE
 v_old ledge_erp.command_log%ROWTYPE; v_lot ledge_erp.lot%ROWTYPE;
 v_van uuid; v_qty bigint; v_id uuid; v_ref text; v_result jsonb;
 v_today date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Cairo')::date;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ledge_erp.member WHERE branch_id=p_branch AND login=p_actor AND active AND role='manager' FOR SHARE)
 THEN RAISE EXCEPTION 'Warehouse manager permission required' USING ERRCODE='42501'; END IF;
 IF p_key IS NULL OR p_action IS NULL OR p_action NOT IN ('factory_receive','van_load','van_return')
    OR jsonb_typeof(p_input) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Invalid warehouse action' USING ERRCODE='22023'; END IF;
 -- Use the invoice lock, not a separate lock: van balances are shared with sales.
 PERFORM pg_advisory_xact_lock(hashtextextended('ledge-erp:'||p_branch::text,901));
 SELECT * INTO v_old FROM ledge_erp.command_log WHERE branch_id=p_branch AND actor=p_actor AND request_key=p_key;
 IF FOUND THEN
  IF v_old.action IS DISTINCT FROM p_action OR v_old.input IS DISTINCT FROM p_input THEN
   RAISE EXCEPTION 'Operation key already used' USING ERRCODE='23505';
  END IF;
  RETURN v_old.result||jsonb_build_object('replayed',true);
 END IF;
 IF jsonb_typeof(p_input->'boxes') IS DISTINCT FROM 'number' OR NOT coalesce(p_input->>'boxes','')~'^[1-9][0-9]{0,6}$' THEN
  RAISE EXCEPTION 'Positive whole boxes required' USING ERRCODE='22023';
 END IF;
 v_qty:=(p_input->>'boxes')::bigint;
 SELECT * INTO v_lot FROM ledge_erp.lot WHERE id=(p_input->>'lot')::uuid FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Unknown lot' USING ERRCODE='22023'; END IF;
 IF p_action='factory_receive' THEN
  v_ref:=upper(btrim(p_input->>'reference'));
  IF v_ref IS NULL OR char_length(v_ref) NOT BETWEEN 1 AND 80 OR v_ref~'[[:cntrl:]]' THEN
   RAISE EXCEPTION 'Factory dispatch reference required' USING ERRCODE='22023';
  END IF;
 ELSE
  SELECT id INTO v_van FROM ledge_erp.vehicle WHERE branch_id=p_branch AND id=(p_input->>'vehicle')::uuid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vehicle is not in this branch' USING ERRCODE='42501'; END IF;
 END IF;
 IF p_action='van_load' THEN
  IF NOT v_lot.released OR v_lot.expires<v_today THEN
   RAISE EXCEPTION 'Lot is on hold or expired' USING ERRCODE='23514';
  END IF;
  UPDATE ledge_erp.warehouse_stock SET boxes=boxes-v_qty WHERE branch_id=p_branch AND lot_id=v_lot.id AND boxes>=v_qty;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient warehouse stock' USING ERRCODE='23514'; END IF;
  INSERT INTO ledge_erp.van_stock AS s VALUES(p_branch,v_van,v_lot.id,v_qty)
   ON CONFLICT(branch_id,van_id,lot_id) DO UPDATE SET boxes=s.boxes+excluded.boxes;
 ELSE
  IF p_action='van_return' THEN
   -- Return even expired/held stock for reconciliation, but don't make it loadable or sellable.
   UPDATE ledge_erp.van_stock SET boxes=boxes-v_qty WHERE branch_id=p_branch AND van_id=v_van AND lot_id=v_lot.id AND boxes>=v_qty;
   IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient vehicle stock' USING ERRCODE='23514'; END IF;
  END IF;
  INSERT INTO ledge_erp.warehouse_stock AS s VALUES(p_branch,v_lot.id,v_qty)
   ON CONFLICT(branch_id,lot_id) DO UPDATE SET boxes=s.boxes+excluded.boxes;
 END IF;
 INSERT INTO ledge_erp.warehouse_move(branch_id,actor,van_id,lot_id,direction,boxes,reference)
 VALUES(p_branch,p_actor,v_van,v_lot.id,p_action,v_qty,v_ref) RETURNING id INTO v_id;
 v_result:=jsonb_build_object('movementId',v_id,'boxes',v_qty);
 INSERT INTO ledge_erp.command_log(branch_id,actor,request_key,action,input,result) VALUES(p_branch,p_actor,p_key,p_action,p_input,v_result);
 RETURN v_result;
END;
$fn$;

CREATE FUNCTION ledge_erp.warehouse(p_actor text,p_branch uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_today date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Cairo')::date;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ledge_erp.member WHERE branch_id=p_branch AND login=p_actor AND active AND role='manager')
 THEN RAISE EXCEPTION 'Warehouse manager permission required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
  'lots',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.expires,q.code) FROM (
   SELECT l.id,l.code,p.name,l.expires,l.released AND l.expires>=v_today AS loadable,
       coalesce(s.boxes,0) AS boxes
   FROM ledge_erp.lot l JOIN ledge_erp.product p ON p.id=l.product_id
   LEFT JOIN ledge_erp.warehouse_stock s ON s.branch_id=p_branch AND s.lot_id=l.id
  ) q),'[]'::jsonb),
  'vehicles',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.label,q.id) FROM (
   SELECT id,label FROM ledge_erp.vehicle WHERE branch_id=p_branch
  ) q),'[]'::jsonb),
  'vanStock',coalesce((SELECT jsonb_agg(jsonb_build_object('vehicle',van_id,'lot',lot_id,'boxes',boxes) ORDER BY van_id,lot_id)
   FROM ledge_erp.van_stock WHERE branch_id=p_branch AND boxes>0),'[]'::jsonb),
  'recent',coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.recorded_at DESC,q.id DESC) FROM (
   SELECT m.id,m.direction,m.reference,m.boxes,l.code,v.label AS vehicle,m.recorded_at
   FROM ledge_erp.warehouse_move m JOIN ledge_erp.lot l ON l.id=m.lot_id
   LEFT JOIN ledge_erp.vehicle v ON v.branch_id=m.branch_id AND v.id=m.van_id
   WHERE m.branch_id=p_branch ORDER BY m.recorded_at DESC,m.id DESC LIMIT 30
  ) q),'[]'::jsonb));
END;
$fn$;
REVOKE ALL ON FUNCTION ledge_erp.post_warehouse(text,uuid,uuid,text,jsonb),ledge_erp.warehouse(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION ledge_erp.post_warehouse(text,uuid,uuid,text,jsonb),ledge_erp.warehouse(text,uuid) TO ledge_runtime;
COMMIT;
