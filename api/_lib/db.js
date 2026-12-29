/**
 * PostgreSQL Connection Pool & Automatic Schema Bootstrap
 * Works with Neon, Supabase, or Vercel Postgres via DATABASE_URL or POSTGRES_URL.
 * Tables are created automatically on first request (zero manual migrations).
 */

import pg from 'pg';

const { Pool } = pg;

let pool = null;
let schemaReady = false;

export function getConnectionString() {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    ''
  );
}

export function isDbConfigured() {
  return Boolean(getConnectionString());
}

export function getPool() {
  if (!pool) {
    const connStr = getConnectionString();
    if (!connStr) {
      throw new Error('DATABASE_URL が設定されていません。Vercel の Storage（Neon / Postgres）を接続してください。');
    }
    pool = new Pool({
      connectionString: connStr,
      max: 5,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 10000,
      ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false }
    });
  }
  return pool;
}

export async function ensureSchema() {
  if (schemaReady) return;
  const db = getPool();
  await db.query(`
    CREATE TABLE IF NOT EXISTS meishi_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      group_id TEXT NOT NULL DEFAULT 'shop',
      badge TEXT NOT NULL DEFAULT '',
      swatch JSONB NOT NULL DEFAULT '[]'::jsonb,
      card_json JSONB NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS meishi_history (
      id TEXT PRIMARY KEY,
      project_key TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      is_latest BOOLEAN NOT NULL DEFAULT TRUE,
      file_name TEXT NOT NULL,
      client_name TEXT NOT NULL DEFAULT '',
      project_name TEXT NOT NULL DEFAULT '',
      staff_name TEXT NOT NULL DEFAULT '',
      orientation TEXT NOT NULL DEFAULT 'yoko',
      sides TEXT NOT NULL DEFAULT '',
      card_snapshot JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_meishi_history_key ON meishi_history (project_key);
    CREATE INDEX IF NOT EXISTS idx_meishi_history_created ON meishi_history (created_at DESC);

    CREATE TABLE IF NOT EXISTS meishi_settings (
      key TEXT PRIMARY KEY,
      value_json JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  schemaReady = true;
}
