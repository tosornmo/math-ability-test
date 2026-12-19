CREATE TABLE coaching_guidance (
  skill_id text NOT NULL,
  model text NOT NULL CHECK (length(model) BETWEEN 1 AND 120),
  prompt_version integer NOT NULL CHECK (prompt_version > 0),
  tip text NOT NULL CHECK (length(tip) BETWEEN 10 AND 160),
  practice text NOT NULL CHECK (length(practice) BETWEEN 10 AND 180),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (skill_id, model, prompt_version)
);

CREATE TABLE coaching_quests (
  attempt_id uuid PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE,
  skill_id text NOT NULL,
  completed_at timestamptz NOT NULL DEFAULT now()
);
