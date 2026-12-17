import type { ISql } from "postgres";
import { db } from "./db.ts";
import { calculateStatistics, type StatisticsAttempt } from "./statistics.ts";

export async function statisticsForUser(userId: string, sql: ISql = db()) {
  const rows = await sql<{
    id: string;
    submitted_at: Date;
    score: number | null;
    position: number | null;
    question: unknown;
    answer: unknown;
    subcategory_name: string | null;
    provisional_level: number | null;
    is_correct: boolean | null;
  }[]>`
    SELECT a.id, a.submitted_at, a.score, q.position, q.question, q.answer,
      q.subcategory_name, q.provisional_level, q.is_correct
    FROM attempts a LEFT JOIN attempt_questions q ON q.attempt_id = a.id
    WHERE a.user_id = ${userId} AND a.submitted_at IS NOT NULL
    ORDER BY a.submitted_at DESC, a.id DESC, q.position
  `;
  const attempts = new Map<string, StatisticsAttempt>();
  for (const row of rows) {
    if (row.score === null) throw new Error(`Submitted attempt has no score: ${row.id}`);
    let attempt = attempts.get(row.id);
    if (!attempt) {
      attempt = { id: row.id, submittedAt: row.submitted_at, score: row.score, questions: [] };
      attempts.set(row.id, attempt);
    }
    if (row.position !== null) attempt.questions.push({
      question: row.question, answer: row.answer, subcategory: row.subcategory_name,
      level: row.provisional_level, isCorrect: row.is_correct,
    });
  }
  return calculateStatistics([...attempts.values()]);
}
