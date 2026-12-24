import { mkdirSync } from 'node:fs';
import pg from 'pg';
import { PGlite } from '@electric-sql/pglite';

export interface Queryable { query<T = any>(sql: string, params?: unknown[]): Promise<T[]> }
export interface Db extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  /** Resolves when this process holds the cluster-wide simulator lock. `onLost` fires if it goes away. */
  lead(onLost: () => void): Promise<boolean>;
  close(): Promise<void>;
}

const LEADER_LOCK = 7_201_983;

/** Real Postgres when DATABASE_URL is set, otherwise Postgres compiled to WASM storing to a local folder. */
export async function openDb(url: string | null, dataDir: string): Promise<Db> {
  const db = url ? openPostgres(url) : await openEmbedded(dataDir);
  await db.tx(async (q) => {
    if (url) await q.query('SELECT pg_advisory_xact_lock($1)', [LEADER_LOCK + 1]); // two instances may boot together
    for (const statement of SCHEMA.split(';').map((s) => s.trim()).filter(Boolean)) await q.query(statement);
  });
  return db;
}

function openPostgres(url: string): Db {
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  pool.on('error', (e) => console.error('Postgres pool:', e.message));
  let leader: pg.Client | null = null;
  return {
    query: async (sql, params) => (await pool.query(sql, params as any[])).rows,
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn({ query: async (sql, params) => (await client.query(sql, params as any[])).rows });
        await client.query('COMMIT');
        return out;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    async lead(onLost) {
      const client = new pg.Client({ connectionString: url, keepAlive: true });
      try {
        await client.connect();
        const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS ok', [LEADER_LOCK]);
        if (!rows[0].ok) { await client.end(); return false; }
      } catch (e) {
        await client.end().catch(() => {});
        throw e;
      }
      leader = client;
      let lost = false;
      const lose = () => { if (!lost) { lost = true; leader = null; onLost(); } };
      client.on('error', lose);
      client.on('end', lose);
      return true;
    },
    async close() {
      leader?.removeAllListeners('end');
      await leader?.end().catch(() => {});
      await pool.end();
    },
  };
}

async function openEmbedded(dataDir: string): Promise<Db> {
  const memory = dataDir.startsWith('memory://');
  if (!memory) mkdirSync(dataDir, { recursive: true });
  const lite = await PGlite.create(dataDir);
  return {
    query: async (sql, params) => (await lite.query(sql, params as any[])).rows as any[],
    tx: (fn) => lite.transaction((t) => fn({ query: async (sql, params) => (await t.query(sql, params as any[])).rows as any[] })) as Promise<any>,
    lead: async () => true, // one process owns the folder, so it always leads
    close: () => lite.close(),
  };
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY, value text NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS matches (
  id text PRIMARY KEY,
  title text NOT NULL,
  venue text NOT NULL,
  state jsonb NOT NULL,
  last_seq integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS balls (
  match_id text NOT NULL REFERENCES matches(id),
  seq integer NOT NULL,
  game integer NOT NULL,
  innings smallint NOT NULL,
  over_no smallint NOT NULL,
  runs smallint NOT NULL,
  is_wicket boolean NOT NULL,
  event jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, seq)
);
CREATE INDEX IF NOT EXISTS balls_game ON balls (match_id, game);
CREATE TABLE IF NOT EXISTS games (
  match_id text NOT NULL REFERENCES matches(id),
  game integer NOT NULL,
  result text NOT NULL,
  winner text,
  scores jsonb NOT NULL,
  finished_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (match_id, game)
);
CREATE TABLE IF NOT EXISTS innings_summaries (
  match_id text NOT NULL REFERENCES matches(id),
  game integer NOT NULL,
  innings smallint NOT NULL,
  summary jsonb NOT NULL,
  PRIMARY KEY (match_id, game, innings)
);
CREATE TABLE IF NOT EXISTS predictions (
  id bigserial PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches(id),
  game integer NOT NULL,
  innings smallint NOT NULL,
  over_no smallint NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id),
  bucket text NOT NULL CHECK (bucket IN ('0-5','6-10','11+')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','scored','void')),
  points smallint NOT NULL DEFAULT 0,
  actual_runs smallint,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (match_id, game, innings, over_no, user_id)
);
CREATE INDEX IF NOT EXISTS predictions_board ON predictions (match_id, user_id);
CREATE TABLE IF NOT EXISTS chat_messages (
  id bigserial PRIMARY KEY,
  match_id text NOT NULL REFERENCES matches(id),
  user_id uuid NOT NULL REFERENCES users(id),
  name text NOT NULL,
  text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chat_recent ON chat_messages (match_id, id DESC)
`;
