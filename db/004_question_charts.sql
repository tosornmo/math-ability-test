CREATE TABLE question_charts (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  question_id text NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  option_id text,
  kind text NOT NULL CHECK (kind IN ('bar', 'stacked_bar')),
  title text NOT NULL,
  unit text NOT NULL,
  FOREIGN KEY (question_id, option_id) REFERENCES question_options(question_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX question_charts_prompt_idx ON question_charts(question_id) WHERE option_id IS NULL;
CREATE UNIQUE INDEX question_charts_option_idx ON question_charts(question_id, option_id) WHERE option_id IS NOT NULL;

CREATE TABLE question_chart_categories (
  chart_id bigint NOT NULL REFERENCES question_charts(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  label text NOT NULL,
  PRIMARY KEY (chart_id, position),
  UNIQUE (chart_id, label)
);

CREATE TABLE question_chart_series (
  chart_id bigint NOT NULL REFERENCES question_charts(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  name text NOT NULL,
  PRIMARY KEY (chart_id, position),
  UNIQUE (chart_id, name)
);

CREATE TABLE question_chart_values (
  chart_id bigint NOT NULL,
  series_position integer NOT NULL,
  category_position integer NOT NULL,
  value numeric NOT NULL CHECK (value >= 0 AND value <= 1000000),
  PRIMARY KEY (chart_id, series_position, category_position),
  FOREIGN KEY (chart_id, series_position) REFERENCES question_chart_series(chart_id, position) ON DELETE CASCADE,
  FOREIGN KEY (chart_id, category_position) REFERENCES question_chart_categories(chart_id, position) ON DELETE CASCADE
);

CREATE TABLE question_graph_sources (
  question_id text PRIMARY KEY REFERENCES questions(id) ON DELETE CASCADE,
  source_question_id text NOT NULL REFERENCES questions(id)
);

CREATE VIEW question_chart_data AS
SELECT c.id, c.question_id, c.option_id, jsonb_build_object(
  'kind', c.kind, 'title', c.title, 'unit', c.unit,
  'categories', (SELECT jsonb_agg(k.label ORDER BY k.position)
    FROM question_chart_categories k WHERE k.chart_id = c.id),
  'series', (SELECT jsonb_agg(jsonb_build_object(
    'name', s.name,
    'values', (SELECT jsonb_agg(v.value ORDER BY v.category_position)
      FROM question_chart_values v WHERE v.chart_id = c.id AND v.series_position = s.position)
  ) ORDER BY s.position) FROM question_chart_series s WHERE s.chart_id = c.id)
) AS data FROM question_charts c;
