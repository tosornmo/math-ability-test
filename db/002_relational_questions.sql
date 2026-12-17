CREATE TABLE question_categories (
  name text PRIMARY KEY
);

CREATE TABLE question_subcategories (
  category_name text NOT NULL REFERENCES question_categories(name),
  name text NOT NULL,
  PRIMARY KEY (category_name, name)
);

ALTER TABLE questions
  ADD COLUMN prompt text,
  ADD COLUMN type text,
  ADD COLUMN category_name text REFERENCES question_categories(name),
  ADD COLUMN subcategory_name text,
  ADD COLUMN provisional_level integer,
  ADD COLUMN explanation text,
  ADD COLUMN requires_options boolean NOT NULL DEFAULT false;

INSERT INTO question_categories (name)
SELECT DISTINCT data->>'category' FROM questions;

UPDATE questions SET
  prompt = data->>'prompt',
  type = data->>'type',
  category_name = data->>'category',
  explanation = data->>'explanation';

CREATE TABLE question_options (
  question_id text NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  id text NOT NULL,
  label text NOT NULL,
  position integer NOT NULL CHECK (position >= 0),
  is_correct boolean NOT NULL DEFAULT false,
  correct_position integer CHECK (correct_position >= 0),
  PRIMARY KEY (question_id, id),
  UNIQUE (question_id, position),
  UNIQUE (question_id, correct_position)
);

CREATE TABLE question_text_answers (
  question_id text NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  answer text NOT NULL,
  PRIMARY KEY (question_id, position)
);

CREATE TABLE question_pending_choice_keys (
  question_id text PRIMARY KEY REFERENCES questions(id) ON DELETE CASCADE,
  source_answer_index integer NOT NULL CHECK (source_answer_index >= 0)
);

INSERT INTO question_text_answers (question_id, position, answer)
SELECT q.id, (a.ordinality - 1)::integer, a.value
FROM questions q
CROSS JOIN LATERAL jsonb_array_elements_text(
  CASE WHEN q.type = 'text' THEN q.data->'correct' ELSE '[]'::jsonb END
) WITH ORDINALITY AS a(value, ordinality)
WHERE q.type = 'text';

INSERT INTO question_options (question_id, id, label, position, is_correct, correct_position)
SELECT q.id, o.value->>'id', o.value->>'label', (o.ordinality - 1)::integer,
  CASE q.type
    WHEN 'single' THEN q.data->>'correct' = o.value->>'id'
    WHEN 'multiple' THEN (q.data->'correct') ? (o.value->>'id')
    ELSE false
  END,
  CASE WHEN q.type = 'order' THEN (
    SELECT (a.ordinality - 1)::integer
    FROM jsonb_array_elements_text(q.data->'correct') WITH ORDINALITY AS a(value, ordinality)
    WHERE a.value = o.value->>'id'
  ) END
FROM questions q
CROSS JOIN LATERAL jsonb_array_elements(q.data->'options') WITH ORDINALITY AS o(value, ordinality)
WHERE q.type IN ('single', 'multiple', 'order');

ALTER TABLE questions
  ALTER COLUMN prompt SET NOT NULL,
  ALTER COLUMN type SET NOT NULL,
  ALTER COLUMN category_name SET NOT NULL,
  ADD CONSTRAINT questions_type_check CHECK (type IN ('text', 'single', 'multiple', 'order')),
  ADD CONSTRAINT questions_level_check CHECK (provisional_level > 0),
  ADD CONSTRAINT questions_pending_check CHECK (NOT requires_options OR (type = 'single' AND NOT active)),
  ADD CONSTRAINT questions_subcategory_fk FOREIGN KEY (category_name, subcategory_name)
    REFERENCES question_subcategories(category_name, name),
  DROP COLUMN data;
