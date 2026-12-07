-- Explicit, read-only cross-branch management grant. No accounts are promoted by this migration.
BEGIN;
CREATE TABLE ledge_erp.report_admin (login text PRIMARY KEY REFERENCES ledge_kitchen.users(login));
ALTER TABLE ledge_erp.report_admin ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ledge_erp.report_admin FROM PUBLIC,anon,authenticated,service_role,ledge_runtime;
CREATE FUNCTION ledge_erp.report_locations(p_actor text)
 RETURNS TABLE(branch_id uuid) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $fn$
 SELECT b.id FROM ledge_erp.branch b
 WHERE EXISTS(SELECT 1 FROM ledge_erp.report_admin a WHERE a.login=p_actor)
    OR EXISTS(SELECT 1 FROM ledge_erp.member m WHERE m.branch_id=b.id AND m.login=p_actor AND m.active AND m.role='manager');
$fn$;
CREATE FUNCTION ledge_erp.report_scope(p_actor text,p_branch uuid)
 RETURNS TABLE(branch_id uuid) LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $fn$
BEGIN
 RETURN QUERY SELECT r.branch_id FROM ledge_erp.report_locations(p_actor) r WHERE p_branch IS NULL OR r.branch_id=p_branch;
 IF NOT FOUND THEN RAISE EXCEPTION 'Management report scope unavailable' USING ERRCODE='42501'; END IF;
END;
$fn$;
CREATE FUNCTION ledge_erp.report_options(p_actor text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $fn$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'kind',b.kind) ORDER BY b.name,b.id),'[]'::jsonb)
 FROM ledge_erp.report_locations(p_actor) r JOIN ledge_erp.branch b ON b.id=r.branch_id;
$fn$;
REVOKE ALL ON FUNCTION ledge_erp.report_locations(text),ledge_erp.report_scope(text,uuid),ledge_erp.report_options(text) FROM PUBLIC,anon,authenticated,service_role,ledge_runtime;
GRANT EXECUTE ON FUNCTION ledge_erp.report_options(text) TO ledge_runtime;
COMMIT;
