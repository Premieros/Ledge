-- For the separate Ledge project. This schema is not exposed by Supabase Data API.
CREATE ROLE ledge_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA ledge_kitchen;
REVOKE ALL ON SCHEMA ledge_kitchen FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA ledge_kitchen TO ledge_runtime;

CREATE TABLE ledge_kitchen.users (
 login text PRIMARY KEY, label text NOT NULL,
 role text NOT NULL CHECK(role IN ('manager','register','kitchen')),
 salt text NOT NULL, pw bytea NOT NULL
);
CREATE TABLE ledge_kitchen.sessions (
 hash text PRIMARY KEY, login text NOT NULL REFERENCES ledge_kitchen.users(login), expires bigint NOT NULL
);
CREATE INDEX sessions_expiry ON ledge_kitchen.sessions(expires);
CREATE TABLE ledge_kitchen.attempts (
 key text PRIMARY KEY, expires bigint NOT NULL, failed integer NOT NULL
);
CREATE TABLE ledge_kitchen.tickets (
 id text PRIMARY KEY, table_id text NOT NULL,
 type text NOT NULL CHECK(type IN ('dine_in','takeaway')),
 created_at bigint NOT NULL, closed integer NOT NULL DEFAULT 0 CHECK(closed IN (0,1)),
 opened_by text NOT NULL REFERENCES ledge_kitchen.users(login)
);
CREATE UNIQUE INDEX one_live_ticket ON ledge_kitchen.tickets(table_id) WHERE closed=0 AND table_id!='';
CREATE TABLE ledge_kitchen.lines (
 id text PRIMARY KEY, ticket_id text NOT NULL REFERENCES ledge_kitchen.tickets(id),
 product_id integer NOT NULL, qty integer NOT NULL CHECK(qty BETWEEN 1 AND 99),
 note text NOT NULL, station text NOT NULL,
 state text NOT NULL CHECK(state IN ('new','preparing','ready','served')),
 updated_at bigint NOT NULL, line_order bigint GENERATED ALWAYS AS IDENTITY UNIQUE
);
CREATE INDEX lines_ticket ON ledge_kitchen.lines(ticket_id);
CREATE TABLE ledge_kitchen.commands (
 actor text NOT NULL REFERENCES ledge_kitchen.users(login),
 client_key text NOT NULL, fingerprint text NOT NULL, result text NOT NULL,
 PRIMARY KEY(actor,client_key)
);
CREATE TABLE ledge_kitchen.audit (
 rev bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor text NOT NULL REFERENCES ledge_kitchen.users(login), action text NOT NULL,
 target text NOT NULL, result text NOT NULL, at bigint NOT NULL
);

REVOKE ALL ON ALL TABLES IN SCHEMA ledge_kitchen FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA ledge_kitchen FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON ALL TABLES IN SCHEMA ledge_kitchen TO ledge_runtime;
GRANT DELETE ON ledge_kitchen.sessions, ledge_kitchen.attempts TO ledge_runtime;
GRANT UPDATE (failed) ON ledge_kitchen.attempts TO ledge_runtime;
GRANT UPDATE (closed) ON ledge_kitchen.tickets TO ledge_runtime;
GRANT UPDATE (state, updated_at) ON ledge_kitchen.lines TO ledge_runtime;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA ledge_kitchen TO ledge_runtime;

-- Default-deny even if an API role is later granted table access by mistake.
DO $policies$
DECLARE item text;
BEGIN
 FOREACH item IN ARRAY ARRAY['users','sessions','attempts','tickets','lines','commands','audit']
 LOOP
  EXECUTE format('ALTER TABLE ledge_kitchen.%I ENABLE ROW LEVEL SECURITY', item);
  EXECUTE format('CREATE POLICY server_only ON ledge_kitchen.%I TO ledge_runtime USING (true) WITH CHECK (true)', item);
 END LOOP;
END
$policies$;
