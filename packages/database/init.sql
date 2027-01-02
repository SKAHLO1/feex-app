CREATE TABLE IF NOT EXISTS sandbox_inbox (
  provider_account text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL,
  digest text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider_account, event_id)
);
CREATE TABLE IF NOT EXISTS payments (
  tenant_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  id uuid NOT NULL,
  mode text NOT NULL CHECK (mode IN ('DEVNET_CHAIN','VIBED_SANDBOX')),
  summary text NOT NULL,
  PRIMARY KEY (tenant_id, id)
);
ALTER TABLE sandbox_inbox ADD COLUMN IF NOT EXISTS provider_payment text;
ALTER TABLE sandbox_inbox ADD COLUMN IF NOT EXISTS workspace_id text;
ALTER TABLE sandbox_inbox ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0;
ALTER TABLE sandbox_inbox ADD COLUMN IF NOT EXISTS due timestamptz DEFAULT now();
ALTER TABLE sandbox_inbox ADD COLUMN IF NOT EXISTS processed_at timestamptz;
CREATE INDEX IF NOT EXISTS inbox_pending_idx ON sandbox_inbox(provider_account,due)
  WHERE processed_at IS NULL AND provider_payment IS NOT NULL;
CREATE TABLE IF NOT EXISTS workspace(id text primary key, version integer not null default 0, state jsonb not null);
CREATE TABLE IF NOT EXISTS feex_sessions(
  digest text PRIMARY KEY,
  owner text NOT NULL REFERENCES workspace(id),
  actor text NOT NULL,
  scope text NOT NULL,
  is_reviewer boolean NOT NULL,
  expires timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS feex_sessions_expiry ON feex_sessions(expires);
ALTER TABLE feex_sessions ADD COLUMN IF NOT EXISTS identity_data jsonb NOT NULL DEFAULT '{}';
ALTER TABLE feex_sessions ADD COLUMN IF NOT EXISTS started timestamptz DEFAULT now();
ALTER TABLE workspace ADD COLUMN IF NOT EXISTS account_scope text;
ALTER TABLE workspace ADD COLUMN IF NOT EXISTS suspended boolean NOT NULL DEFAULT false;
ALTER TABLE workspace ADD COLUMN IF NOT EXISTS deleting boolean NOT NULL DEFAULT false;
ALTER TABLE workspace ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
CREATE TABLE IF NOT EXISTS api_reads(
  owner text NOT NULL, accessed timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS api_reads_owner ON api_reads(owner, accessed DESC);
CREATE TABLE IF NOT EXISTS activity(id text primary key, owner text not null, kind text not null, payload jsonb not null, created timestamptz not null default now());
CREATE INDEX IF NOT EXISTS activity_owner_idx ON activity(owner);
CREATE UNIQUE INDEX IF NOT EXISTS one_demo_closure_per_payment
  ON activity(owner, (payload->>'payment')) WHERE kind='closeDemo';
CREATE TABLE IF NOT EXISTS grants_feex(digest text primary key, owner text not null, expires timestamptz not null);
CREATE TABLE IF NOT EXISTS transfer_claims(signature text primary key, owner text not null);
CREATE TABLE IF NOT EXISTS delivery(id text primary key, owner text not null, kind text not null, due timestamptz not null, sent timestamptz, attempts int not null default 0);
