CREATE TABLE api_keys (
  id          bigserial PRIMARY KEY,
  name        text NOT NULL,
  key_hash    char(64) NOT NULL UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  revoked_at  timestamptz
);

-- One row per household the firm advises. label is the advisor's own reference, not a legal name.
CREATE TABLE clients (
  id                 bigserial PRIMARY KEY,
  api_key_id         bigint NOT NULL REFERENCES api_keys(id),
  label              text NOT NULL,
  age                int NOT NULL CHECK (age BETWEEN 18 AND 110),
  annual_income      numeric(14, 2) NOT NULL CHECK (annual_income >= 0),
  net_worth          numeric(14, 2) NOT NULL,
  liquid_net_worth   numeric(14, 2) NOT NULL CHECK (liquid_net_worth >= 0),
  experience         text NOT NULL CHECK (experience IN ('none', 'limited', 'good', 'extensive')),
  risk_tolerance     text NOT NULL CHECK (risk_tolerance IN ('conservative', 'moderate', 'growth', 'aggressive')),
  time_horizon_years int NOT NULL CHECK (time_horizon_years BETWEEN 0 AND 60),
  liquidity_needs    text NOT NULL CHECK (liquidity_needs IN ('low', 'medium', 'high')),
  objective          text NOT NULL CHECK (objective IN ('preservation', 'income', 'growth', 'speculation')),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX clients_label_idx ON clients (api_key_id, lower(label));

-- A recommendation and its suitability note. profile is the client's profile when the note was opened, so a later
-- change to the client never rewrites what an approved note was based on.
CREATE TABLE notes (
  id                bigserial PRIMARY KEY,
  api_key_id        bigint NOT NULL REFERENCES api_keys(id),
  client_id         bigint NOT NULL REFERENCES clients(id),
  status            text NOT NULL DEFAULT 'drafting' CHECK (status IN ('drafting', 'review', 'approved')),
  recommendation    jsonb NOT NULL,
  profile           jsonb NOT NULL,
  flags             jsonb NOT NULL,
  drafted_by        text CHECK (drafted_by IN ('claude', 'template')),
  attempts          int NOT NULL DEFAULT 0,
  run_after         timestamptz NOT NULL DEFAULT now(),
  approved_version  int,
  approved_by       text,
  approved_at       timestamptz,
  acknowledged      text[] NOT NULL DEFAULT '{}',
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX notes_drafting_idx ON notes (run_after) WHERE status = 'drafting';
CREATE INDEX notes_list_idx ON notes (api_key_id, status, id DESC);
CREATE INDEX notes_client_idx ON notes (client_id, id DESC);

-- Every text of a note, in order. Rows are only ever added: an edit is a new version.
CREATE TABLE note_versions (
  note_id     bigint NOT NULL REFERENCES notes(id),
  version     int NOT NULL,
  text        text NOT NULL,
  author      text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (note_id, version)
);

CREATE TABLE idempotency_keys (
  api_key_id    bigint NOT NULL REFERENCES api_keys(id),
  key           text NOT NULL,
  request_hash  char(64) NOT NULL,
  status_code   int,
  response      jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (api_key_id, key)
);
CREATE INDEX idempotency_keys_created_idx ON idempotency_keys (created_at);
