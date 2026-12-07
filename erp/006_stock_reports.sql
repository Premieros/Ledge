-- Ledge ERP: read-only warehouse inventory and movement reporting.
BEGIN;
CREATE INDEX transfer_receipt_report_date ON ledge_erp.transfer_receipt(target_id,received_at DESC,id DESC);

CREATE FUNCTION ledge_erp.stock_report(p_actor text,p_branch uuid,p_from date,p_through date)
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

REVOKE ALL ON FUNCTION ledge_erp.stock_report(text,uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION ledge_erp.stock_report(text,uuid,date,date) TO ledge_runtime;
COMMIT;
