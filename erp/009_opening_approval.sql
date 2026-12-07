-- Physical opening stock only; no sales, cash or value posting.
BEGIN;
CREATE TABLE ledge_erp.opening_batch (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), branch_id uuid NOT NULL REFERENCES ledge_erp.branch,
 prepared_by text NOT NULL, prepared_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','posted','rejected')),
 decided_by text, decided_at timestamptz,
 raw_rows jsonb NOT NULL CHECK(jsonb_typeof(raw_rows)='array'), snapshot jsonb NOT NULL CHECK(jsonb_typeof(snapshot)='array'),
 boxes bigint NOT NULL CHECK(boxes>=0),
 UNIQUE(branch_id,id),
 FOREIGN KEY(branch_id,prepared_by) REFERENCES ledge_erp.member(branch_id,login),
 FOREIGN KEY(branch_id,decided_by) REFERENCES ledge_erp.member(branch_id,login),
 CHECK((state='pending' AND decided_by IS NULL AND decided_at IS NULL) OR (state<>'pending' AND decided_by IS NOT NULL AND decided_at IS NOT NULL)),
 CHECK(state<>'posted' OR prepared_by<>decided_by)
);
CREATE INDEX opening_batch_recent ON ledge_erp.opening_batch(branch_id,prepared_at DESC,id);
CREATE TABLE ledge_erp.opening_entry (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), branch_id uuid NOT NULL, batch_id uuid NOT NULL, van_id uuid,
 lot_id uuid NOT NULL REFERENCES ledge_erp.lot, boxes bigint NOT NULL CHECK(boxes BETWEEN 0 AND 9999999),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(branch_id,batch_id) REFERENCES ledge_erp.opening_batch(branch_id,id),
 FOREIGN KEY(branch_id,van_id) REFERENCES ledge_erp.vehicle(branch_id,id),
 UNIQUE NULLS NOT DISTINCT(branch_id,van_id,lot_id)
);
CREATE INDEX opening_entry_report ON ledge_erp.opening_entry(branch_id,recorded_at);
ALTER TABLE ledge_erp.opening_batch ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledge_erp.opening_entry ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ledge_erp.opening_batch,ledge_erp.opening_entry FROM PUBLIC,anon,authenticated,service_role,ledge_runtime;

CREATE FUNCTION ledge_erp.opening_started(p_branch uuid)
 RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $fn$
 SELECT EXISTS(SELECT 1 FROM ledge_erp.invoice WHERE branch_id=p_branch)
     OR EXISTS(SELECT 1 FROM ledge_erp.warehouse_move WHERE branch_id=p_branch)
     OR EXISTS(SELECT 1 FROM ledge_erp.transfer WHERE source_id=p_branch)
     OR EXISTS(SELECT 1 FROM ledge_erp.transfer_receipt WHERE target_id=p_branch);
$fn$;

CREATE OR REPLACE FUNCTION ledge_erp.review_opening(p_actor text,p_branch uuid,p_rows jsonb)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE
 item jsonb; pos int:=0; errors text[]; results jsonb:='[]'; keys text[]:='{}'; k text;
 v_vehicle uuid; v_product uuid; v_lot uuid; v_expiry date; v_boxes bigint; v_name text;
 v_place text; v_code text; v_sku text; warehouse boolean; good int:=0; ready int:=0; total bigint:=0;
 today date:=(CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Cairo')::date; started boolean;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ledge_erp.member WHERE branch_id=p_branch AND login=p_actor AND active AND role='manager')
 THEN RAISE EXCEPTION 'Branch opening access denied' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid opening rows' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_rows) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid opening row count' USING ERRCODE='22023'; END IF;
 started:=ledge_erp.opening_started(p_branch);
 FOR item IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  pos:=pos+1;errors:='{}';v_vehicle:=NULL;v_product:=NULL;v_lot:=NULL;v_expiry:=NULL;v_boxes:=NULL;v_name:=NULL;
  v_place:=NULL;v_code:=NULL;v_sku:=NULL;warehouse:=false;
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN errors:=array_append(errors,'row');
  ELSE
   v_place:=left(item->>'vehicle',100);v_code:=left(item->>'lot',40);v_sku:=left(item->>'sku',100);
   warehouse:=upper(v_place)='@WAREHOUSE';
   IF warehouse IS NOT TRUE THEN
    SELECT CASE WHEN count(*)=1 THEN (array_agg(id))[1] END INTO v_vehicle
      FROM ledge_erp.vehicle WHERE branch_id=p_branch AND label=item->>'vehicle';
    IF v_vehicle IS NULL THEN errors:=array_append(errors,'vehicle'); END IF;
   END IF;
   SELECT id,name INTO v_product,v_name FROM ledge_erp.product WHERE sku=item->>'sku';
   IF v_product IS NULL THEN errors:=array_append(errors,'sku'); END IF;
   IF coalesce(item->>'box_count','') !~ '^(0|[1-9][0-9]{0,6})$' THEN errors:=array_append(errors,'boxes');
   ELSE v_boxes:=(item->>'box_count')::bigint; END IF;
   IF coalesce(item->>'expiry','') !~ '^\d{4}-\d{2}-\d{2}$' THEN errors:=array_append(errors,'expiry');
   ELSE
    BEGIN v_expiry:=(item->>'expiry')::date;
      IF v_expiry<today THEN errors:=array_append(errors,'expired'); END IF;
    EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN errors:=array_append(errors,'expiry'); END;
   END IF;
   IF coalesce(item->>'lot','') !~ '^[[:alnum:]_.-]{1,40}$' THEN errors:=array_append(errors,'lot');
   ELSE
    SELECT id INTO v_lot FROM ledge_erp.lot WHERE code=item->>'lot';
    IF v_lot IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ledge_erp.lot WHERE id=v_lot AND product_id=v_product AND expires=v_expiry AND released) THEN
     errors:=array_append(errors,'lot_conflict');
    ELSIF v_lot IS NOT NULL AND (
     EXISTS(SELECT 1 FROM ledge_erp.opening_entry WHERE branch_id=p_branch AND van_id IS NOT DISTINCT FROM v_vehicle AND lot_id=v_lot)
      OR (warehouse AND EXISTS(SELECT 1 FROM ledge_erp.warehouse_stock WHERE branch_id=p_branch AND lot_id=v_lot))
      OR (NOT warehouse AND EXISTS(SELECT 1 FROM ledge_erp.van_stock WHERE branch_id=p_branch AND van_id=v_vehicle AND lot_id=v_lot))) THEN
     errors:=array_append(errors,'existing_stock');
    END IF;
    IF warehouse OR v_vehicle IS NOT NULL THEN
     k:=coalesce(v_vehicle::text,'warehouse')||':'||v_code;
     IF k=ANY(keys) THEN errors:=array_append(errors,'duplicate'); END IF;
     keys:=array_append(keys,k);
    END IF;
   END IF;
  END IF;
  IF cardinality(errors)=0 THEN
   good:=good+1; total:=total+v_boxes;
   IF v_lot IS NOT NULL THEN ready:=ready+1; END IF;
  END IF;
  results:=results||jsonb_build_array(jsonb_build_object('row',pos,'errors',to_jsonb(errors),'boxes',v_boxes,
    'place',CASE WHEN warehouse THEN 'warehouse' ELSE 'vehicle' END,'vehicle',CASE WHEN warehouse THEN NULL ELSE v_place END,
    'vehicleId',v_vehicle,'sku',v_sku,'product',v_name,'lot',v_code,'lotId',v_lot,'expiry',v_expiry));
 END LOOP;
 RETURN jsonb_build_object('rows',results,'valid',good,'validBoxes',total,'ready',ready,'started',started,'posted',false,
   'canSubmit',NOT started AND ready=jsonb_array_length(p_rows));
END;
$fn$;

CREATE FUNCTION ledge_erp.opening_batches(p_actor text,p_branch uuid,p_batch uuid DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE v_result jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ledge_erp.member WHERE branch_id=p_branch AND login=p_actor AND active AND role='manager')
 THEN RAISE EXCEPTION 'Branch opening access denied' USING ERRCODE='42501'; END IF;
 IF p_batch IS NOT NULL THEN
  SELECT jsonb_build_object('id',id,'state',state,'preparedBy',prepared_by,'preparedAt',prepared_at,'decidedBy',decided_by,
    'decidedAt',decided_at,'boxes',boxes,'rows',snapshot,
    'canApprove',state='pending' AND prepared_by<>p_actor AND NOT ledge_erp.opening_started(p_branch))
  INTO v_result FROM ledge_erp.opening_batch WHERE branch_id=p_branch AND id=p_batch;
  IF NOT FOUND THEN RAISE EXCEPTION 'Opening batch not found in this branch' USING ERRCODE='42501'; END IF;
  RETURN v_result;
 END IF;
 RETURN jsonb_build_object('started',ledge_erp.opening_started(p_branch),'batches',coalesce((SELECT jsonb_agg(
  jsonb_build_object('id',b.id,'state',b.state,'preparedBy',b.prepared_by,'preparedAt',b.prepared_at,'decidedBy',b.decided_by,
   'boxes',b.boxes,'rowCount',jsonb_array_length(b.snapshot)) ORDER BY (b.state='pending') DESC,b.prepared_at DESC,b.id)
  FROM (SELECT * FROM ledge_erp.opening_batch WHERE branch_id=p_branch
        ORDER BY (state='pending') DESC,prepared_at DESC,id LIMIT 50) b),'[]'::jsonb));
END;
$fn$;

CREATE FUNCTION ledge_erp.post_opening(p_actor text,p_branch uuid,p_key uuid,p_action text,p_input jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
DECLARE
 v_old ledge_erp.command_log%ROWTYPE; b ledge_erp.opening_batch%ROWTYPE;
 data jsonb; row_data jsonb; amount bigint; v_lot uuid; v_van uuid; result jsonb; v_open_id uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ledge_erp.member WHERE branch_id=p_branch AND login=p_actor AND active AND role='manager' FOR SHARE)
 THEN RAISE EXCEPTION 'Branch opening access denied' USING ERRCODE='42501'; END IF;
 IF p_key IS NULL OR p_action IS NULL OR p_action NOT IN ('opening_submit','opening_approve','opening_reject') OR jsonb_typeof(p_input) IS DISTINCT FROM 'object'
 THEN RAISE EXCEPTION 'Invalid opening request' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('ledge-erp:'||p_branch::text,901));
 SELECT * INTO v_old FROM ledge_erp.command_log WHERE branch_id=p_branch AND actor=p_actor AND request_key=p_key;
 IF FOUND THEN
  IF v_old.action IS DISTINCT FROM p_action OR v_old.input IS DISTINCT FROM p_input
  THEN RAISE EXCEPTION 'Operation key already used' USING ERRCODE='23505'; END IF;
  RETURN v_old.result||jsonb_build_object('replayed',true);
 END IF;
 IF p_action='opening_submit' THEN
  IF (SELECT count(*) FROM ledge_erp.opening_batch WHERE branch_id=p_branch AND state='pending')>=40
  THEN RAISE EXCEPTION 'Too many pending batches' USING ERRCODE='23514',CONSTRAINT='opening_queue'; END IF;
  data:=ledge_erp.review_opening(p_actor,p_branch,p_input->'rows');
  IF (data->>'canSubmit')::boolean IS NOT TRUE
  THEN RAISE EXCEPTION 'Opening rows not eligible' USING ERRCODE='23514',CONSTRAINT='opening_preview'; END IF;
  INSERT INTO ledge_erp.opening_batch(branch_id,prepared_by,raw_rows,snapshot,boxes)
   VALUES(p_branch,p_actor,p_input->'rows',data->'rows',(data->>'validBoxes')::bigint)
   RETURNING * INTO b;
 ELSE
  v_open_id:=(p_input->>'batch')::uuid;
  SELECT * INTO b FROM ledge_erp.opening_batch WHERE branch_id=p_branch AND id=v_open_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Opening batch not found in this branch' USING ERRCODE='42501'; END IF;
  IF b.state<>'pending' THEN RAISE EXCEPTION 'Opening batch already decided' USING ERRCODE='23514',CONSTRAINT='opening_decided'; END IF;
  IF p_action='opening_approve' THEN
   IF b.prepared_by=p_actor THEN RAISE EXCEPTION 'Second branch manager required' USING ERRCODE='42501',CONSTRAINT='opening_second_manager'; END IF;
   -- Lock released lot identities while comparing the approved snapshot to current source data.
   PERFORM l.id FROM ledge_erp.lot l WHERE l.id IN (SELECT (value->>'lotId')::uuid FROM jsonb_array_elements(b.snapshot))
     ORDER BY l.id FOR SHARE;
   data:=ledge_erp.review_opening(p_actor,p_branch,b.raw_rows);
   IF (data->>'canSubmit')::boolean IS NOT TRUE OR data->'rows'<>b.snapshot
   THEN RAISE EXCEPTION 'Opening balance changed after preparation' USING ERRCODE='23514',CONSTRAINT='opening_preview'; END IF;
   FOR row_data IN SELECT value FROM jsonb_array_elements(b.snapshot) LOOP
    amount:=(row_data->>'boxes')::bigint;v_lot:=(row_data->>'lotId')::uuid;v_van:=(row_data->>'vehicleId')::uuid;
    INSERT INTO ledge_erp.opening_entry(branch_id,batch_id,van_id,lot_id,boxes) VALUES(p_branch,b.id,v_van,v_lot,amount);
    IF amount>0 THEN
     IF v_van IS NULL THEN INSERT INTO ledge_erp.warehouse_stock(branch_id,lot_id,boxes) VALUES(p_branch,v_lot,amount);
     ELSE INSERT INTO ledge_erp.van_stock(branch_id,van_id,lot_id,boxes) VALUES(p_branch,v_van,v_lot,amount);
     END IF;
    END IF;
   END LOOP;
   UPDATE ledge_erp.opening_batch SET state='posted',decided_by=p_actor,decided_at=clock_timestamp() WHERE id=b.id RETURNING * INTO b;
  ELSE
   UPDATE ledge_erp.opening_batch SET state='rejected',decided_by=p_actor,decided_at=clock_timestamp() WHERE id=b.id RETURNING * INTO b;
  END IF;
 END IF;
 result:=jsonb_build_object('id',b.id,'state',b.state,'boxes',b.boxes);
 INSERT INTO ledge_erp.command_log(branch_id,actor,request_key,action,input,result) VALUES(p_branch,p_actor,p_key,p_action,p_input,result);
 RETURN result;
END;
$fn$;
REVOKE ALL ON FUNCTION ledge_erp.opening_started(uuid),ledge_erp.opening_batches(text,uuid,uuid),ledge_erp.post_opening(text,uuid,uuid,text,jsonb)
 FROM PUBLIC,anon,authenticated,service_role,ledge_runtime;
GRANT EXECUTE ON FUNCTION ledge_erp.opening_batches(text,uuid,uuid),ledge_erp.post_opening(text,uuid,uuid,text,jsonb) TO ledge_runtime;

-- Refresh the already-installed report so opening entries are visible on upgrade.
CREATE OR REPLACE FUNCTION ledge_erp.stock_report(p_actor text,p_branch uuid,p_from date,p_through date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $report$
DECLARE
 v_as_of timestamptz:=statement_timestamp();
 v_today date:=(v_as_of AT TIME ZONE 'Africa/Cairo')::date;
 v_start timestamptz;
 v_end timestamptz;
 v_limit integer:=500;
 v_report jsonb;
BEGIN
 IF p_from IS NULL OR p_through IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_through)
    OR p_from NOT BETWEEN DATE '1900-01-01' AND DATE '9999-12-31'
    OR p_through NOT BETWEEN DATE '1900-01-01' AND DATE '9999-12-31'
    OR p_through<p_from OR p_through-p_from>366
 THEN RAISE EXCEPTION 'Invalid warehouse report period' USING ERRCODE='22023'; END IF;
 v_start:=p_from::timestamp AT TIME ZONE 'Africa/Cairo';
 v_end:=(p_through+1)::timestamp AT TIME ZONE 'Africa/Cairo';

 WITH scope AS MATERIALIZED (
  SELECT b.id branch_id,b.name branch_name
  FROM ledge_erp.report_scope(p_actor,p_branch) permitted
  JOIN ledge_erp.branch b ON b.id=permitted.branch_id
 ), quantities AS (
  SELECT ws.branch_id,l.product_id,sum(ws.boxes) boxes,
    coalesce(sum(ws.boxes) FILTER(WHERE l.released AND l.expires>=v_today),0) usable_boxes
  FROM scope s
  JOIN ledge_erp.warehouse_stock ws ON ws.branch_id=s.branch_id
  JOIN ledge_erp.lot l ON l.id=ws.lot_id
  WHERE ws.boxes>0
  GROUP BY ws.branch_id,l.product_id
 ), items AS MATERIALIZED (
  SELECT q.*, s.branch_name,p.sku,p.name product_name,p.boxes_per_carton,
    q.boxes-q.usable_boxes blocked_boxes, bx.cents wholesale_box_cents, cr.cents wholesale_carton_cents,
    coalesce(bx.effective,cr.effective) price_effective,
    CASE WHEN bx.cents IS NOT NULL THEN 'box' WHEN cr.cents IS NOT NULL THEN 'carton_equivalent' ELSE 'missing' END price_status,
    CASE WHEN bx.cents IS NOT NULL THEN q.boxes*bx.cents
      WHEN cr.cents IS NOT NULL THEN round(q.boxes*cr.cents/p.boxes_per_carton)
      ELSE NULL END value_cents
  FROM quantities q
  JOIN scope s ON s.branch_id=q.branch_id
  JOIN ledge_erp.product p ON p.id=q.product_id
  LEFT JOIN LATERAL (
   SELECT x.cents,x.effective FROM ledge_erp.price x
   WHERE x.branch_id=q.branch_id AND x.product_id=q.product_id AND x.channel='wholesale' AND x.unit='box'
     AND x.effective<=v_today ORDER BY x.effective DESC LIMIT 1
  ) bx ON true
  LEFT JOIN LATERAL (
   SELECT x.cents,x.effective FROM ledge_erp.price x
   WHERE x.branch_id=q.branch_id AND x.product_id=q.product_id AND x.channel='wholesale' AND x.unit='carton'
     AND x.effective<=v_today ORDER BY x.effective DESC LIMIT 1
  ) cr ON true
 ), movements AS MATERIALIZED (
  SELECT m.id,m.branch_id,m.lot_id,m.van_id,m.direction kind,m.boxes,
    CASE WHEN m.direction='van_load' THEN -m.boxes ELSE m.boxes END signed_boxes,
    m.recorded_at occurred_at,m.reference,v.label counterparty
  FROM scope s JOIN ledge_erp.warehouse_move m ON m.branch_id=s.branch_id
  LEFT JOIN ledge_erp.vehicle v ON v.branch_id=m.branch_id AND v.id=m.van_id
  WHERE m.recorded_at>=v_start AND m.recorded_at<v_end
   AND (m.direction='factory_receive' OR v.id IS NOT NULL)
  UNION ALL
  SELECT t.id,t.source_id,t.lot_id,NULL::uuid,'transfer_ship',t.shipped_boxes,-t.shipped_boxes,
    t.shipped_at,t.reference,b.name
  FROM scope s JOIN ledge_erp.transfer t ON t.source_id=s.branch_id
  JOIN ledge_erp.branch b ON b.id=t.target_id
  WHERE t.shipped_at>=v_start AND t.shipped_at<v_end
  UNION ALL
  SELECT r.id,r.target_id,t.lot_id,NULL::uuid,'transfer_receive',r.boxes,r.boxes,
    r.received_at,t.reference,b.name
  FROM scope s JOIN ledge_erp.transfer_receipt r ON r.target_id=s.branch_id
  JOIN ledge_erp.transfer t ON t.target_id=r.target_id AND t.id=r.transfer_id
  JOIN ledge_erp.branch b ON b.id=t.source_id
  WHERE r.received_at>=v_start AND r.received_at<v_end
  UNION ALL
  SELECT o.id,o.branch_id,o.lot_id,o.van_id,CASE WHEN o.van_id IS NULL THEN 'opening_stock' ELSE 'opening_van' END,
    o.boxes,o.boxes,o.recorded_at,o.batch_id::text,v.label
  FROM scope s JOIN ledge_erp.opening_entry o ON o.branch_id=s.branch_id
  LEFT JOIN ledge_erp.vehicle v ON v.branch_id=o.branch_id AND v.id=o.van_id
  WHERE o.recorded_at>=v_start AND o.recorded_at<v_end AND o.boxes>0
 ), van_totals AS (
  SELECT m.branch_id,m.van_id,l.product_id,
    coalesce(sum(m.boxes) FILTER(WHERE m.kind='van_load'),0) loaded_boxes,
    coalesce(sum(m.boxes) FILTER(WHERE m.kind='van_return'),0) returned_boxes
  FROM movements m JOIN ledge_erp.lot l ON l.id=m.lot_id
  WHERE m.kind IN ('van_load','van_return') AND m.van_id IS NOT NULL
  GROUP BY m.branch_id,m.van_id,l.product_id
 ), branch_stock AS (
  SELECT branch_id,sum(boxes) boxes,sum(usable_boxes) usable_boxes,sum(blocked_boxes) blocked_boxes,
    sum(boxes) FILTER(WHERE value_cents IS NOT NULL) valued_boxes,
    sum(boxes) FILTER(WHERE value_cents IS NULL) missing_price_boxes,
    sum(value_cents) value_cents
  FROM items GROUP BY branch_id
 ), branch_vans AS (
  SELECT branch_id,sum(loaded_boxes) loaded_boxes,sum(returned_boxes) returned_boxes
  FROM van_totals GROUP BY branch_id
 ), branch_totals AS (
  SELECT s.branch_id,s.branch_name,coalesce(bs.boxes,0) boxes,coalesce(bs.usable_boxes,0) usable_boxes,
    coalesce(bs.blocked_boxes,0) blocked_boxes,coalesce(bs.valued_boxes,0) valued_boxes,
    coalesce(bs.missing_price_boxes,0) missing_price_boxes,coalesce(bs.value_cents,0) value_cents,
    coalesce(bv.loaded_boxes,0) van_loaded_boxes,coalesce(bv.returned_boxes,0) van_returned_boxes
  FROM scope s LEFT JOIN branch_stock bs USING(branch_id) LEFT JOIN branch_vans bv USING(branch_id)
 ), movement_slice AS (
  SELECT * FROM movements ORDER BY occurred_at DESC,id DESC,kind LIMIT v_limit
 ), movement_stats AS (SELECT count(*) total FROM movements)
 SELECT jsonb_build_object(
   'asOf',v_as_of,'valuationDate',v_today,'from',p_from,'through',p_through,
   'valuationBasis','published_wholesale_box_or_carton_equivalent',
   'totals',(SELECT jsonb_build_object('boxes',coalesce(sum(boxes),0),'usableBoxes',coalesce(sum(usable_boxes),0),
     'blockedBoxes',coalesce(sum(blocked_boxes),0),'valuedBoxes',coalesce(sum(valued_boxes),0),
     'missingPriceBoxes',coalesce(sum(missing_price_boxes),0),'valueCents',coalesce(sum(value_cents),0),
     'vanLoadedBoxes',coalesce(sum(van_loaded_boxes),0),'vanReturnedBoxes',coalesce(sum(van_returned_boxes),0))
    FROM branch_totals),
   'branches',coalesce((SELECT jsonb_agg(jsonb_build_object('branchId',branch_id,'branchName',branch_name,
     'boxes',boxes,'usableBoxes',usable_boxes,'blockedBoxes',blocked_boxes,'valuedBoxes',valued_boxes,
     'missingPriceBoxes',missing_price_boxes,'valueCents',value_cents,'vanLoadedBoxes',van_loaded_boxes,
     'vanReturnedBoxes',van_returned_boxes) ORDER BY branch_name,branch_id) FROM branch_totals),'[]'::jsonb),
   'items',coalesce((SELECT jsonb_agg(jsonb_build_object('branchId',branch_id,'branchName',branch_name,
     'productId',product_id,'sku',sku,'productName',product_name,'boxes',boxes,'usableBoxes',usable_boxes,'blockedBoxes',blocked_boxes,
     'valueCents',value_cents,'wholesaleBoxCents',wholesale_box_cents,'wholesaleCartonCents',wholesale_carton_cents,
     'boxesPerCarton',boxes_per_carton,'priceStatus',price_status,'priceEffective',price_effective)
    ORDER BY branch_name,branch_id,sku) FROM items),'[]'::jsonb),
   'movements',coalesce((SELECT jsonb_agg(jsonb_build_object('id',m.id,'branchId',m.branch_id,'branchName',s.branch_name,
     'productId',p.id,'sku',p.sku,'productName',p.name,'lotCode',l.code,'kind',m.kind,'boxes',m.boxes,
     'signedBoxes',m.signed_boxes,'occurredAt',m.occurred_at,'reference',m.reference,'counterparty',m.counterparty)
    ORDER BY m.occurred_at DESC,m.id DESC,m.kind)
    FROM movement_slice m JOIN scope s ON s.branch_id=m.branch_id JOIN ledge_erp.lot l ON l.id=m.lot_id
    JOIN ledge_erp.product p ON p.id=l.product_id),'[]'::jsonb),
   'movementCount',(SELECT total FROM movement_stats),'movementsTruncated',(SELECT total>v_limit FROM movement_stats),
   'vehicleLoads',coalesce((SELECT jsonb_agg(jsonb_build_object('branchId',a.branch_id,'branchName',s.branch_name,
     'vehicleId',v.id,'vehicleName',v.label,'productId',p.id,'sku',p.sku,'productName',p.name,
     'loadedBoxes',a.loaded_boxes,'returnedBoxes',a.returned_boxes) ORDER BY s.branch_name,s.branch_id,v.label,v.id,p.sku)
    FROM van_totals a JOIN scope s ON s.branch_id=a.branch_id
    JOIN ledge_erp.vehicle v ON v.branch_id=a.branch_id AND v.id=a.van_id
    JOIN ledge_erp.product p ON p.id=a.product_id),'[]'::jsonb))
 INTO v_report;
 RETURN v_report;
END;
$report$;
COMMIT;
