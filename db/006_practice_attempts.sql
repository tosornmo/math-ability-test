CREATE TABLE practice_attempts (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  test_attempt_id uuid NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  skill_id text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('quick', 'practical', 'explain')),
  variant integer NOT NULL CHECK (variant BETWEEN 0 AND 7),
  is_correct boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX practice_attempts_user_skill_idx
  ON practice_attempts (user_id, skill_id, created_at DESC);
