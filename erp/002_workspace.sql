-- Isolated Ledge ERP only. Context and opening review are read-only.
BEGIN;
CREATE FUNCTION ledge_erp.workspace(p_actor text,p_branch uuid DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $workspace$
DECLARE r text; result jsonb; d date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Cairo')::date;
BEGIN
 SELECT jsonb_build_object('branches',coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'role',m.role) ORDER BY b.name),'[]'), 'date',d)
 INTO result FROM ledge_erp.member m JOIN ledge_erp.branch b ON b.id=m.branch_id WHERE m.login=p_actor AND m.active;
 IF p_branch IS NULL THEN RETURN result; END IF;
 SELECT role INTO r FROM ledge_erp.member WHERE branch_id=p_branch AND login=p_actor AND active;
 IF r IS NULL THEN RAISE EXCEPTION 'Branch access denied' USING ERRCODE='42501'; END IF;
 RETURN result||jsonb_build_object('branch',p_branch,'role',r,
  'vehicles',coalesce((SELECT jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'rep',v.rep) ORDER BY v.label)
     FROM ledge_erp.vehicle v WHERE v.branch_id=p_branch AND (r<>'rep' OR v.rep=p_actor)),'[]'),
  'customers',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) ORDER BY c.name)
     FROM ledge_erp.customer c WHERE c.branch_id=p_branch AND r IN ('manager','rep')),'[]'),
  'products',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'sku',p.sku,'name',p.name,'boxes',p.boxes_per_carton) ORDER BY p.name)
     FROM ledge_erp.product p WHERE r IN ('manager','rep') AND EXISTS(SELECT 1 FROM ledge_erp.price pp WHERE pp.branch_id=p_branch AND pp.product_id=p.id AND pp.effective<=d)),'[]'),
  'prices',coalesce((SELECT jsonb_agg(jsonb_build_object('product',p.product_id,'channel',p.channel,'unit',p.unit,'cents',p.cents)) FROM (
     SELECT DISTINCT ON (product_id,channel,unit) product_id,channel,unit,cents
     FROM ledge_erp.price WHERE branch_id=p_branch AND effective<=d AND r IN ('manager','rep')
     ORDER BY product_id,channel,unit,effective DESC) p),'[]'),
  'stock',coalesce((SELECT jsonb_agg(jsonb_build_object('vehicle',q.van_id,'product',q.product_id,'boxes',q.boxes)) FROM (
     SELECT s.van_id,l.product_id,sum(s.boxes) AS boxes FROM ledge_erp.van_stock s JOIN ledge_erp.lot l ON l.id=s.lot_id
     JOIN ledge_erp.vehicle v ON v.branch_id=s.branch_id AND v.id=s.van_id
     WHERE s.branch_id=p_branch AND r IN ('manager','rep') AND (r='manager' OR v.rep=p_actor) AND l.released AND l.expires>=d
     GROUP BY s.van_id,l.product_id) q),'[]'),
  'invoices',coalesce((SELECT jsonb_agg(jsonb_build_object('id',f.id,'date',f.business_date,'customer',f.customer,'total',f.total_cents,'due',f.total_cents-coalesce(f.paid,0)) ORDER BY f.recorded_at DESC) FROM (
     SELECT i.id,i.business_date,c.name AS customer,i.total_cents,i.recorded_at,(SELECT sum(amount_cents) FROM ledge_erp.receipt rr WHERE rr.branch_id=i.branch_id AND rr.invoice_id=i.id) paid
     FROM ledge_erp.invoice i JOIN ledge_erp.customer c ON c.branch_id=i.branch_id AND c.id=i.customer_id
     WHERE i.branch_id=p_branch AND (r IN ('cashier','manager') OR i.rep=p_actor) ORDER BY i.recorded_at DESC LIMIT 100) f),'[]'),
  'representatives',coalesce((SELECT jsonb_agg(jsonb_build_object('login',m.login,'label',u.label,
      'held',coalesce((SELECT sum(amount_cents) FROM ledge_erp.receipt WHERE branch_id=p_branch AND collected_by=m.login),0)
           -coalesce((SELECT sum(amount_cents) FROM ledge_erp.remittance WHERE branch_id=p_branch AND rep=m.login),0)) ORDER BY u.label)
     FROM ledge_erp.member m JOIN ledge_kitchen.users u ON u.login=m.login
     WHERE m.branch_id=p_branch AND m.role='rep' AND m.active AND r IN ('manager','cashier')),'[]')
 );
END;
$workspace$;

CREATE FUNCTION ledge_erp.review_opening(p_actor text,p_branch uuid,p_rows jsonb)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $opening$
DECLARE item jsonb; pos integer:=0; errors text[]; results jsonb:='[]'; keys text[]:='{}'; k text;
 vehicle uuid; product uuid; batch uuid; boxes bigint; expiry date;
 good int:=0; total bigint:=0; today date:=(CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Cairo')::date;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM ledge_erp.member WHERE branch_id=p_branch AND login=p_actor AND active AND role='manager') THEN
  RAISE EXCEPTION 'Branch opening review access denied' USING ERRCODE='42501';
 END IF;
 IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Invalid opening rows' USING ERRCODE='22023'; END IF;
 IF jsonb_array_length(p_rows) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Invalid opening row count' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
  pos:=pos+1;errors:='{}';vehicle:=NULL;product:=NULL;batch:=NULL;boxes:=NULL;expiry:=NULL;
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' THEN errors:=array_append(errors,'row');
  ELSE
   SELECT id INTO vehicle FROM ledge_erp.vehicle WHERE branch_id=p_branch AND label=item->>'vehicle'
    ORDER BY id LIMIT 1;
   IF vehicle IS NULL OR (SELECT count(*) FROM ledge_erp.vehicle WHERE branch_id=p_branch AND label=item->>'vehicle')<>1 THEN errors:=array_append(errors,'vehicle'); END IF;
   SELECT id INTO product FROM ledge_erp.product WHERE sku=item->>'sku';
   IF product IS NULL THEN errors:=array_append(errors,'sku'); END IF;
   IF coalesce(item->>'box_count','') !~ '^(0|[1-9][0-9]{0,6})$' THEN errors:=array_append(errors,'boxes');
   ELSE boxes:=(item->>'box_count')::bigint; END IF;
   IF coalesce(item->>'expiry','') !~ '^\d{4}-\d{2}-\d{2}$' THEN errors:=array_append(errors,'expiry');
   ELSE
    BEGIN expiry:=(item->>'expiry')::date;
      IF expiry<today THEN errors:=array_append(errors,'expired');END IF;
    EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN errors:=array_append(errors,'expiry');END;
   END IF;
   IF coalesce(item->>'lot','') !~ '^[[:alnum:]_.-]{1,40}$' THEN errors:=array_append(errors,'lot');
   ELSE
    SELECT id INTO batch FROM ledge_erp.lot WHERE code=item->>'lot';
    IF batch IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ledge_erp.lot WHERE id=batch AND product_id=product AND expires=expiry AND released) THEN
     errors:=array_append(errors,'lot_conflict');
    ELSIF batch IS NOT NULL AND EXISTS(SELECT 1 FROM ledge_erp.van_stock WHERE branch_id=p_branch AND van_id=vehicle AND lot_id=batch) THEN
     errors:=array_append(errors,'existing_stock');
    END IF;
    IF vehicle IS NOT NULL THEN
     k:=vehicle::text||':'||(item->>'lot');
     IF k=ANY(keys) THEN errors:=array_append(errors,'duplicate');END IF;
     keys:=array_append(keys,k);
    END IF;
   END IF;
  END IF;
  IF cardinality(errors)=0 THEN good:=good+1;total:=total+boxes;END IF;
  results:=results||jsonb_build_array(jsonb_build_object('row',pos,'errors',to_jsonb(errors),'boxes',boxes));
 END LOOP;
 RETURN jsonb_build_object('rows',results,'valid',good,'validBoxes',total,'posted',false);
END;
$opening$;
REVOKE ALL ON FUNCTION ledge_erp.workspace(text,uuid),ledge_erp.review_opening(text,uuid,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION ledge_erp.workspace(text,uuid),ledge_erp.review_opening(text,uuid,jsonb) TO ledge_runtime;
COMMIT;
