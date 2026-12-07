-- Isolated ERP pilot. A transfer is not a sale and has separate ship/receive postings.
BEGIN;
ALTER TABLE ledge_erp.branch ADD COLUMN kind text NOT NULL DEFAULT 'outlet' CHECK(kind IN ('factory','outlet'));
CREATE TABLE ledge_erp.transfer (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 source_id uuid NOT NULL REFERENCES ledge_erp.branch, target_id uuid NOT NULL REFERENCES ledge_erp.branch,
 lot_id uuid NOT NULL REFERENCES ledge_erp.lot,
 reference text NOT NULL CHECK(char_length(reference) BETWEEN 1 AND 80),
 shipped_boxes bigint NOT NULL CHECK(shipped_boxes>0),
 received_boxes bigint NOT NULL DEFAULT 0 CHECK(received_boxes>=0 AND received_boxes<=shipped_boxes),
 shipped_by text NOT NULL, shipped_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(source_id<>target_id), UNIQUE(source_id,reference,lot_id), UNIQUE(target_id,id),
 FOREIGN KEY(source_id,shipped_by) REFERENCES ledge_erp.member(branch_id,login)
);
CREATE INDEX transfer_incoming ON ledge_erp.transfer(target_id,shipped_at DESC,id DESC);
CREATE INDEX transfer_outgoing ON ledge_erp.transfer(source_id,shipped_at DESC,id DESC);
CREATE INDEX transfer_pending_in ON ledge_erp.transfer(target_id,shipped_at,id) WHERE received_boxes<shipped_boxes;
CREATE INDEX transfer_pending_out ON ledge_erp.transfer(source_id,shipped_at,id) WHERE received_boxes<shipped_boxes;
CREATE TABLE ledge_erp.transfer_receipt (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), target_id uuid NOT NULL, transfer_id uuid NOT NULL,
 received_by text NOT NULL, boxes bigint NOT NULL CHECK(boxes>0), received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(target_id,transfer_id) REFERENCES ledge_erp.transfer(target_id,id),
 FOREIGN KEY(target_id,received_by) REFERENCES ledge_erp.member(branch_id,login)
);
CREATE INDEX transfer_receipt_fk ON ledge_erp.transfer_receipt(target_id,transfer_id,received_at);
ALTER TABLE ledge_erp.transfer ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledge_erp.transfer_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ledge_erp.transfer,ledge_erp.transfer_receipt FROM PUBLIC,anon,authenticated,service_role,ledge_runtime;

-- Once transfers are enabled, replace free-text direct receipts with a matched dispatch.
ALTER FUNCTION ledge_erp.post_warehouse(text,uuid,uuid,text,jsonb) RENAME TO post_warehouse_legacy;
REVOKE ALL ON FUNCTION ledge_erp.post_warehouse_legacy(text,uuid,uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role,ledge_runtime;

CREATE FUNCTION ledge_erp.post_warehouse(p_actor text,p_branch uuid,p_key uuid,p_action text,p_input jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE
 v_old ledge_erp.command_log%ROWTYPE; v_lot ledge_erp.lot%ROWTYPE; v_transfer ledge_erp.transfer%ROWTYPE;
 v_target uuid; v_boxes bigint; v_receipt uuid; v_ref text; v_result jsonb;
 v_today date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Cairo')::date;
BEGIN
 IF p_action IN ('van_load','van_return') THEN
  RETURN ledge_erp.post_warehouse_legacy(p_actor,p_branch,p_key,p_action,p_input);
 END IF;
 IF NOT EXISTS(SELECT 1 FROM ledge_erp.member WHERE branch_id=p_branch AND login=p_actor AND active AND role='manager' FOR SHARE)
 THEN RAISE EXCEPTION 'Warehouse manager permission required' USING ERRCODE='42501'; END IF;
 IF p_key IS NULL OR p_action IS NULL OR p_action NOT IN ('transfer_ship','transfer_receive')
   OR jsonb_typeof(p_input) IS DISTINCT FROM 'object' OR jsonb_typeof(p_input->'boxes') IS DISTINCT FROM 'number'
   OR NOT coalesce(p_input->>'boxes','')~'^[1-9][0-9]{0,6}$'
 THEN RAISE EXCEPTION 'Invalid transfer or quantity' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('ledge-erp:'||p_branch::text,901));
 SELECT * INTO v_old FROM ledge_erp.command_log WHERE branch_id=p_branch AND actor=p_actor AND request_key=p_key;
 IF FOUND THEN
  IF v_old.action IS DISTINCT FROM p_action OR v_old.input IS DISTINCT FROM p_input
  THEN RAISE EXCEPTION 'Operation key already used' USING ERRCODE='23505'; END IF;
  RETURN v_old.result||jsonb_build_object('replayed',true);
 END IF;
 v_boxes:=(p_input->>'boxes')::bigint;
 IF p_action='transfer_ship' THEN
  v_target:=(p_input->>'destination')::uuid; v_ref:=upper(btrim(p_input->>'reference'));
  IF v_target IS NULL OR v_target=p_branch OR NOT EXISTS(SELECT 1 FROM ledge_erp.branch WHERE id=v_target)
    OR v_ref IS NULL OR char_length(v_ref) NOT BETWEEN 1 AND 80 OR v_ref~'[[:cntrl:]]'
  THEN RAISE EXCEPTION 'Invalid destination or dispatch reference' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_lot FROM ledge_erp.lot WHERE id=(p_input->>'lot')::uuid FOR SHARE;
  IF NOT FOUND OR NOT v_lot.released OR v_lot.expires<v_today
  THEN RAISE EXCEPTION 'Lot cannot be dispatched' USING ERRCODE='23514'; END IF;
  UPDATE ledge_erp.warehouse_stock SET boxes=boxes-v_boxes WHERE branch_id=p_branch AND lot_id=v_lot.id AND boxes>=v_boxes;
  IF NOT FOUND THEN RAISE EXCEPTION 'Insufficient source warehouse stock' USING ERRCODE='23514'; END IF;
  INSERT INTO ledge_erp.transfer(source_id,target_id,lot_id,reference,shipped_boxes,shipped_by)
  VALUES(p_branch,v_target,v_lot.id,v_ref,v_boxes,p_actor) RETURNING * INTO v_transfer;
 ELSE
  SELECT * INTO v_transfer FROM ledge_erp.transfer WHERE target_id=p_branch AND id=(p_input->>'transfer')::uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Shipment not addressed to this branch' USING ERRCODE='42501'; END IF;
  IF v_boxes>v_transfer.shipped_boxes-v_transfer.received_boxes
  THEN RAISE EXCEPTION 'Receipt exceeds shipment remainder' USING ERRCODE='23514', CONSTRAINT='transfer_remaining'; END IF;
  UPDATE ledge_erp.transfer SET received_boxes=received_boxes+v_boxes WHERE id=v_transfer.id RETURNING * INTO v_transfer;
  INSERT INTO ledge_erp.warehouse_stock AS s VALUES(p_branch,v_transfer.lot_id,v_boxes)
   ON CONFLICT(branch_id,lot_id) DO UPDATE SET boxes=s.boxes+excluded.boxes;
  -- Held or expired lots may be counted as physically received, but existing stock checks block their use.
  INSERT INTO ledge_erp.transfer_receipt(target_id,transfer_id,received_by,boxes)
   VALUES(p_branch,v_transfer.id,p_actor,v_boxes) RETURNING id INTO v_receipt;
 END IF;
 v_result:=jsonb_build_object('transferId',v_transfer.id,'receiptId',v_receipt,'shippedBoxes',v_transfer.shipped_boxes,
   'receivedBoxes',v_transfer.received_boxes,'remainingBoxes',v_transfer.shipped_boxes-v_transfer.received_boxes);
 INSERT INTO ledge_erp.command_log(branch_id,actor,request_key,action,input,result)
   VALUES(p_branch,p_actor,p_key,p_action,p_input,v_result);
 RETURN v_result;
END;
$fn$;

CREATE FUNCTION ledge_erp.transfers(p_actor text,p_branch uuid)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ledge_erp.member WHERE branch_id=p_branch AND login=p_actor AND active AND role='manager')
 THEN RAISE EXCEPTION 'Warehouse manager permission required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
  'destinations',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'name',name,'kind',kind) ORDER BY name,id)
   FROM ledge_erp.branch WHERE id<>p_branch),'[]'::jsonb),
  'transfers',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.pending DESC,x.shipped_at DESC,x.id DESC) FROM (
    SELECT t.id, t.reference, a.name AS source,b.name AS target,a.kind AS source_kind,b.kind AS target_kind,
    (t.target_id=p_branch) AS incoming, p.name AS product,l.code AS lot,l.expires,
    t.shipped_boxes,t.received_boxes,t.shipped_boxes-t.received_boxes AS remaining_boxes,
    t.shipped_boxes>t.received_boxes AS pending,t.shipped_at
    FROM ledge_erp.transfer t JOIN ledge_erp.branch a ON a.id=t.source_id JOIN ledge_erp.branch b ON b.id=t.target_id
    JOIN ledge_erp.lot l ON l.id=t.lot_id JOIN ledge_erp.product p ON p.id=l.product_id
    WHERE t.source_id=p_branch OR t.target_id=p_branch
  ) x WHERE x.pending OR x.id IN (
    SELECT t.id FROM ledge_erp.transfer t WHERE (t.source_id=p_branch OR t.target_id=p_branch)
     AND t.received_boxes=t.shipped_boxes ORDER BY t.shipped_at DESC,t.id DESC LIMIT 30
  )),'[]'::jsonb));
END;
$fn$;
REVOKE ALL ON FUNCTION ledge_erp.post_warehouse(text,uuid,uuid,text,jsonb),ledge_erp.transfers(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION ledge_erp.post_warehouse(text,uuid,uuid,text,jsonb),ledge_erp.transfers(text,uuid) TO ledge_runtime;
COMMIT;
