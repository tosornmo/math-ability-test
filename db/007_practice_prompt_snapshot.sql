ALTER TABLE practice_attempts
  ADD COLUMN prompt text CHECK (length(prompt) BETWEEN 1 AND 1000);
