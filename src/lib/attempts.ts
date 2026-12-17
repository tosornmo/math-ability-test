import type { TransactionSql } from "postgres";
import { db } from "./db.ts";
import { isCorrect, questionSchema, type Answer } from "./questions.ts";

export async function finalizeAttempt(id: string, userId: string) {
  return db().begin((sql) => finalizeAttemptInTransaction(sql, id, userId));
}

export async function finalizeAttemptInTransaction(sql: TransactionSql, id: string, userId: string) {
  const [attempt] = await sql`
    SELECT id, submitted_at FROM attempts WHERE id = ${id} AND user_id = ${userId} FOR UPDATE
  `;
  if (!attempt) throw new Error("Prøven finnes ikke.");
  if (attempt.submitted_at) return;
  const questions = await sql<{ position: number; question: unknown; answer: Answer | null }[]>`
    SELECT position, question, answer FROM attempt_questions WHERE attempt_id = ${id}
  `;
  const grades = questions.map((row) => ({
    position: row.position,
    is_correct: isCorrect(questionSchema.parse(row.question), row.answer),
  }));
  const score = grades.filter((row) => row.is_correct).length;
  if (grades.length) await sql`
    UPDATE attempt_questions AS q SET is_correct = grade.is_correct
    FROM jsonb_to_recordset(${sql.json(grades)}::jsonb) AS grade(position integer, is_correct boolean)
    WHERE q.attempt_id = ${id} AND q.position = grade.position
  `;
  await sql`UPDATE attempts SET score = ${score}, submitted_at = clock_timestamp() WHERE id = ${id}`;
}
