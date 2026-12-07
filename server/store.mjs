import { sqlite, postgres } from './database.mjs';
import { createKitchenStore } from './kitchen-store.mjs';
export { BadRequest } from './kitchen-store.mjs';

const localSchema=`
  PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 4000;
  CREATE TABLE IF NOT EXISTS users (login TEXT PRIMARY KEY, label TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('manager','register','kitchen')), salt TEXT NOT NULL, pw BLOB NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, login TEXT NOT NULL REFERENCES users(login), expires INTEGER NOT NULL) STRICT;
  CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires);
  CREATE TABLE IF NOT EXISTS attempts (key TEXT PRIMARY KEY, expires INTEGER NOT NULL, failed INTEGER NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS tickets (id TEXT PRIMARY KEY, table_id TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('dine_in','takeaway')), created_at INTEGER NOT NULL, closed INTEGER NOT NULL DEFAULT 0, opened_by TEXT NOT NULL REFERENCES users(login)) STRICT;
  CREATE UNIQUE INDEX IF NOT EXISTS one_live_ticket ON tickets(table_id) WHERE closed=0 AND table_id!='';
  CREATE TABLE IF NOT EXISTS lines (id TEXT PRIMARY KEY, ticket_id TEXT NOT NULL REFERENCES tickets(id), product_id INTEGER NOT NULL, qty INTEGER NOT NULL CHECK(qty BETWEEN 1 AND 99), note TEXT NOT NULL, station TEXT NOT NULL, state TEXT NOT NULL CHECK(state IN ('new','preparing','ready','served')), updated_at INTEGER NOT NULL) STRICT;
  CREATE INDEX IF NOT EXISTS lines_ticket ON lines(ticket_id);
  CREATE TABLE IF NOT EXISTS commands (actor TEXT NOT NULL REFERENCES users(login), client_key TEXT NOT NULL, fingerprint TEXT NOT NULL, result TEXT NOT NULL, PRIMARY KEY(actor,client_key)) STRICT;
  CREATE TABLE IF NOT EXISTS audit (rev INTEGER PRIMARY KEY, actor TEXT NOT NULL REFERENCES users(login), action TEXT NOT NULL, target TEXT NOT NULL, result TEXT NOT NULL, at INTEGER NOT NULL) STRICT;

`;

export function createStore(filename,{now=Date.now,connection,caFile,allowLocalTest=false}={}){
 const db=connection ? postgres(connection,{caFile,allowLocalTest}) : sqlite(filename,localSchema);
 return createKitchenStore(db,{now});
}
