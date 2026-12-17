ALTER TABLE attempt_questions
  ADD COLUMN subcategory_name text,
  ADD COLUMN provisional_level integer CHECK (provisional_level > 0),
  ADD COLUMN is_correct boolean;
