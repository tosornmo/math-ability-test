CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS invitations (
  token_hash text PRIMARY KEY,
  email text NOT NULL CHECK (email = lower(email)),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS auth_limits (
  key text PRIMARY KEY,
  attempts integer NOT NULL,
  resets_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS questions (
  id text PRIMARY KEY,
  data jsonb NOT NULL,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  submitted_at timestamptz,
  score integer CHECK (score >= 0)
);
CREATE INDEX IF NOT EXISTS attempts_user_idx ON attempts(user_id, started_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS attempts_one_active_idx ON attempts(user_id)
  WHERE submitted_at IS NULL;

CREATE TABLE IF NOT EXISTS attempt_questions (
  attempt_id uuid NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  question jsonb NOT NULL,
  answer jsonb,
  PRIMARY KEY(attempt_id, position)
);
