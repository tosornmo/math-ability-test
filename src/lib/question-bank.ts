import type { ISql, TransactionSql } from "postgres";
import { questionSchema } from "./questions.ts";
import {
  questionFingerprint, selectUnseenQuestions, type LevelPerformance, type QuestionCandidate, type QuestionIdentity,
} from "./question-selection.ts";

const demoIds = ["demo-text", "demo-multiple", "demo-order", "demo-single"];

function eligibleQuestions(sql: ISql) {
  return sql`
    SELECT q.* FROM questions q WHERE q.active
      AND (NOT (q.id = ANY(${demoIds}::text[])) OR NOT EXISTS (
        SELECT 1 FROM questions real WHERE real.active AND NOT (real.id = ANY(${demoIds}::text[]))
      ))
  `;
}

export async function questionBankStats(sql: ISql) {
  const questions = await sql<QuestionIdentity[]>`
    SELECT q.id, q.prompt, q.type,
    (SELECT data FROM question_chart_data WHERE question_id = q.id AND option_id IS NULL) AS chart,
    (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('label', o.label,
      'chart', (SELECT data FROM question_chart_data WHERE question_id = q.id AND option_id = o.id))) ORDER BY o.position)
      FROM question_options o WHERE o.question_id = q.id
    ) AS options
    FROM (${eligibleQuestions(sql)}) AS q
  `;
  return {
    count: new Set(questions.map(questionFingerprint)).size,
    types: new Set(questions.map((question) => question.type)).size,
  };
}

export async function loadQuestionCandidates(sql: ISql) {
  const candidates = await sql<(QuestionCandidate & { data: unknown })[]>`
    SELECT q.category_name, q.subcategory_name, q.type, q.provisional_level,
    jsonb_strip_nulls(jsonb_build_object(
      'id', q.id, 'prompt', q.prompt, 'type', q.type, 'category', q.category_name,
      'explanation', q.explanation,
      'chart', (SELECT data FROM question_chart_data WHERE question_id = q.id AND option_id IS NULL),
      'options', CASE WHEN q.type <> 'text' THEN (
        SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', o.id, 'label', o.label,
          'chart', (SELECT data FROM question_chart_data WHERE question_id = q.id AND option_id = o.id))) ORDER BY o.position)
        FROM question_options o WHERE o.question_id = q.id
      ) END,
      'correct', CASE q.type
        WHEN 'text' THEN (SELECT jsonb_agg(a.answer ORDER BY a.position) FROM question_text_answers a WHERE a.question_id = q.id)
        WHEN 'single' THEN (SELECT to_jsonb(o.id) FROM question_options o WHERE o.question_id = q.id AND o.is_correct)
        WHEN 'multiple' THEN (SELECT jsonb_agg(o.id ORDER BY o.position) FROM question_options o WHERE o.question_id = q.id AND o.is_correct)
        WHEN 'order' THEN (SELECT jsonb_agg(o.id ORDER BY o.correct_position) FROM question_options o WHERE o.question_id = q.id)
      END
    )) AS data FROM (${eligibleQuestions(sql)}) AS q ORDER BY random()
  `;
  return candidates.map((candidate) => ({ ...candidate, question: questionSchema.parse(candidate.data) }));
}

export async function selectQuestions(sql: TransactionSql, count: number, userId: string) {
  const candidates = await loadQuestionCandidates(sql);
  const previous = await sql<{ question: unknown }[]>`
    SELECT q.question FROM attempt_questions q JOIN attempts a ON a.id = q.attempt_id
    WHERE a.user_id = ${userId} AND a.submitted_at IS NOT NULL
    ORDER BY a.started_at, a.id, q.position
  `;
  const performance = await sql<LevelPerformance[]>`
    SELECT category_name, level, count(*)::int AS attempted,
      (count(*) FILTER (WHERE is_correct))::int AS correct
    FROM (
      SELECT q.question->>'category' AS category_name, q.provisional_level AS level, q.is_correct,
        row_number() OVER (
          PARTITION BY q.question->>'category', q.provisional_level
          ORDER BY a.submitted_at DESC, a.id DESC, q.position DESC
        ) AS recency
      FROM attempt_questions q JOIN attempts a ON a.id = q.attempt_id
      WHERE a.user_id = ${userId} AND a.submitted_at IS NOT NULL
        AND q.provisional_level IS NOT NULL AND q.is_correct IS NOT NULL
    ) recent
    WHERE recency <= 10
    GROUP BY category_name, level
  `;
  return selectUnseenQuestions(
    candidates,
    count,
    previous.map((row) => questionSchema.parse(row.question)),
    performance,
  ).map(({ question, subcategory_name, provisional_level }) => ({
    data: question, subcategory_name, provisional_level,
  }));
}
