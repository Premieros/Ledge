-- Existing Ledge project only. No restaurant rows or grants are changed.
CREATE TABLE ledge_kitchen.distribution_pilot (
 id smallint PRIMARY KEY CHECK(id = 1),
 rev integer NOT NULL CHECK(rev >= 1),
 state jsonb NOT NULL CHECK(jsonb_typeof(state) = 'object'),
 writes jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(writes) = 'object')
);
ALTER TABLE ledge_kitchen.distribution_pilot ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ledge_kitchen.distribution_pilot FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT,INSERT,UPDATE ON ledge_kitchen.distribution_pilot TO ledge_runtime;
CREATE POLICY distribution_runtime ON ledge_kitchen.distribution_pilot
 FOR ALL TO ledge_runtime USING (true) WITH CHECK (true);
