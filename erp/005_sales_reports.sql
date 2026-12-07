-- Branch sales and customer receipts are separate measures. No inventory or treasury activities enter the query.
BEGIN;
CREATE INDEX sales_report_invoice_by_day ON ledge_erp.invoice(branch_id,business_date);
CREATE INDEX sales_report_receipt_by_day ON ledge_erp.receipt(branch_id,business_date);
CREATE FUNCTION ledge_erp.sales_report(p_actor text,p_branch uuid,p_from date,p_through date)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $report$
DECLARE result jsonb;
BEGIN
 IF p_from IS NULL OR p_through IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_through) THEN
  RAISE EXCEPTION 'Invalid report period' USING ERRCODE='22023';
 END IF;
 IF p_from>p_through OR p_through-p_from>366 THEN RAISE EXCEPTION 'Invalid report period' USING ERRCODE='22023'; END IF;
 WITH scope AS MATERIALIZED (
  SELECT s.branch_id FROM ledge_erp.report_scope(p_actor,p_branch) s JOIN ledge_erp.branch b ON b.id=s.branch_id WHERE b.kind='outlet'
 ), activity AS MATERIALIZED (
  SELECT i.branch_id,i.rep AS login,i.business_date AS day,count(*) AS invoices,sum(i.total_cents) AS sales,0::numeric AS collections
  FROM ledge_erp.invoice i JOIN scope s USING(branch_id)
  WHERE i.business_date BETWEEN p_from AND p_through GROUP BY i.branch_id,i.rep,i.business_date
  UNION ALL
  SELECT r.branch_id,r.collected_by,r.business_date,0::bigint,0::numeric,sum(r.amount_cents)
  FROM ledge_erp.receipt r JOIN scope s USING(branch_id)
  WHERE r.business_date BETWEEN p_from AND p_through GROUP BY r.branch_id,r.collected_by,r.business_date
 ), branch_activity AS (
  SELECT branch_id,sum(invoices) AS invoices,sum(sales) AS sales,sum(collections) AS collections FROM activity GROUP BY branch_id
 ), rep_activity AS (
  SELECT branch_id,login,sum(invoices) AS invoices,sum(sales) AS sales,sum(collections) AS collections FROM activity GROUP BY branch_id,login
 ), rep_scope AS (
  SELECT m.branch_id,m.login FROM ledge_erp.member m JOIN scope s USING(branch_id) WHERE m.active AND m.role='rep'
  UNION SELECT a.branch_id,a.login FROM rep_activity a
 ), day_activity AS (
  SELECT day,sum(invoices) AS invoices,sum(sales) AS sales,sum(collections) AS collections FROM activity GROUP BY day
 )
 SELECT jsonb_build_object(
  'from',p_from,'through',p_through,
  'totals',(SELECT jsonb_build_object('invoiceCount',coalesce(sum(invoices),0),'salesCents',coalesce(sum(sales),0),'collectionsCents',coalesce(sum(collections),0)) FROM branch_activity),
  'branches',coalesce((SELECT jsonb_agg(jsonb_build_object('id',b.id,'code',b.code,'name',b.name,'invoiceCount',coalesce(a.invoices,0),
    'salesCents',coalesce(a.sales,0),'collectionsCents',coalesce(a.collections,0)) ORDER BY b.name,b.id)
    FROM scope s JOIN ledge_erp.branch b ON b.id=s.branch_id LEFT JOIN branch_activity a ON a.branch_id=s.branch_id),'[]'::jsonb),
  'representatives',coalesce((SELECT jsonb_agg(jsonb_build_object('login',r.login,'label',coalesce(u.label,r.login),'branchId',b.id,'branchName',b.name,
    'invoiceCount',coalesce(a.invoices,0),'salesCents',coalesce(a.sales,0),'collectionsCents',coalesce(a.collections,0)) ORDER BY b.name,b.id,coalesce(u.label,r.login),r.login)
    FROM rep_scope r JOIN ledge_erp.branch b ON b.id=r.branch_id LEFT JOIN ledge_kitchen.users u ON u.login=r.login
    LEFT JOIN rep_activity a ON a.branch_id=r.branch_id AND a.login=r.login),'[]'::jsonb),
  'representativeDaily',coalesce((SELECT jsonb_agg(jsonb_build_object('date',d.day,'login',d.login,'branchId',d.branch_id,'invoiceCount',d.invoices,
    'salesCents',d.sales,'collectionsCents',d.collections) ORDER BY d.day,d.login)
    FROM (SELECT day,login,branch_id,sum(invoices) AS invoices,sum(sales) AS sales,sum(collections) AS collections
     FROM activity WHERE p_branch IS NOT NULL GROUP BY day,login,branch_id) d),'[]'::jsonb),
  'daily',coalesce((SELECT jsonb_agg(jsonb_build_object('date',p_from+d.n,'invoiceCount',coalesce(a.invoices,0),
    'salesCents',coalesce(a.sales,0),'collectionsCents',coalesce(a.collections,0)) ORDER BY d.n)
    FROM generate_series(0,p_through-p_from) AS d(n) LEFT JOIN day_activity a ON a.day=p_from+d.n),'[]'::jsonb)
 ) INTO result;
 RETURN result;
END;
$report$;
REVOKE ALL ON FUNCTION ledge_erp.sales_report(text,uuid,date,date) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION ledge_erp.sales_report(text,uuid,date,date) TO ledge_runtime;
COMMIT;
