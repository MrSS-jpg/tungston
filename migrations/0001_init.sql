-- Tungston Element 74 — Consolidated Cloudflare D1 Schema
-- Apply with: wrangler d1 migrations apply tungston-db --remote

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  auth_provider TEXT DEFAULT 'password',
  google_sub TEXT,
  display_name TEXT,
  email_verified INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_users_google_sub ON users (google_sub);

CREATE TABLE IF NOT EXISTS user_sessions (
  session_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  user_agent TEXT DEFAULT '',
  ip_prefix TEXT DEFAULT '',
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions (user_id, revoked_at);

CREATE TABLE IF NOT EXISTS revoked_tokens (
  jti TEXT PRIMARY KEY,
  exp INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_lockouts (
  key TEXT PRIMARY KEY,
  fails INTEGER NOT NULL,
  window_start INTEGER NOT NULL,
  locked_until INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  kind TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_kind ON auth_tokens (user_id, kind);

CREATE TABLE IF NOT EXISTS user_threads (
  user_id TEXT NOT NULL,
  thread_id TEXT NOT NULL,
  title TEXT NOT NULL,
  messages_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, thread_id)
);
CREATE INDEX IF NOT EXISTS idx_user_threads_updated ON user_threads (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS user_work_state (
  user_id TEXT PRIMARY KEY,
  state_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS chat_shares (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  messages_json TEXT NOT NULL,
  creator_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS published_apps (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT 'Tungston App',
  html_code TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  is_showcase INTEGER NOT NULL DEFAULT 0,
  prompt_hint TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_pub_apps_showcase ON published_apps (is_showcase, created_at DESC);

CREATE TABLE IF NOT EXISTS published_app_meta (
  app_id TEXT PRIMARY KEY,
  admin_key TEXT NOT NULL,
  creator_id TEXT
);

CREATE TABLE IF NOT EXISTS app_records (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  data_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_app_records_app_col_time ON app_records (app_id, collection, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_app_records_app_time ON app_records (app_id, created_at DESC);

CREATE TABLE IF NOT EXISTS app_reports (
  id TEXT PRIMARY KEY,
  app_id TEXT NOT NULL,
  reason TEXT,
  reporter_ip TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS drop_slots (
  slot_id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'cloudflare',
  vercel_project_id TEXT,
  port INTEGER,
  public_url TEXT,
  status TEXT NOT NULL DEFAULT 'free',
  app_title TEXT,
  html_code TEXT,
  claimed_by TEXT,
  claimed_at INTEGER,
  expires_at INTEGER,
  deploy_count INTEGER NOT NULL DEFAULT 0,
  extended INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_drop_slots_status_exp ON drop_slots (status, expires_at);

CREATE TABLE IF NOT EXISTS service_oauth (
  provider TEXT PRIMARY KEY,
  access_token TEXT NOT NULL,
  refresh_token TEXT,
  expires_at INTEGER,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS site_feedback (
  id TEXT PRIMARY KEY,
  rating INTEGER NOT NULL,
  message TEXT NOT NULL,
  name TEXT DEFAULT '',
  email TEXT DEFAULT '',
  page TEXT DEFAULT 'dashboard',
  ip_hash TEXT DEFAULT '',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_site_feedback_created ON site_feedback (created_at DESC);

CREATE TABLE IF NOT EXISTS user_connectors (
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  scope TEXT DEFAULT '',
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT DEFAULT '',
  expires_at INTEGER,
  account_label TEXT DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, provider)
);
