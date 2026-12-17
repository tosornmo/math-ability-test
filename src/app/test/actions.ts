"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { finalizeAttempt } from "@/lib/attempts";
import { selectQuestions } from "@/lib/question-bank";
import { randomizeSortOptions } from "@/lib/question-order";
import { answerSchema, questionSchema, testSettings, validAnswer, type Answer } from "@/lib/questions";

export async function startTest() {
  const user = await requireUser();
  const { count, minutes } = testSettings(process.env);
  const id = await db().begin(async (sql) => {
    await sql`SELECT id FROM users WHERE id = ${user.id} FOR UPDATE`;
    const [active] = await sql<{ id: string }[]>`SELECT id FROM attempts WHERE user_id = ${user.id} AND submitted_at IS NULL`;
    if (active) return active.id;
    const questions = await selectQuestions(sql, count, user.id);
    if (!questions.length) throw new Error("Oppgavebanken er tom.");
    const [attempt] = await sql<{ id: string }[]>`
      INSERT INTO attempts (user_id, expires_at) VALUES (${user.id}, now() + ${minutes} * interval '1 minute') RETURNING id
    `;
    for (const [position, row] of questions.entries()) {
      const question = randomizeSortOptions(questionSchema.parse(row.data));
      await sql`
        INSERT INTO attempt_questions (attempt_id, position, question, subcategory_name, provisional_level)
        VALUES (${attempt.id}, ${position}, ${sql.json(question)}, ${row.subcategory_name}, ${row.provisional_level})
      `;
    }
    return attempt.id;
  });
  redirect(`/test/${id}`);
}

export async function saveAnswer(id: string, position: number, input: Answer) {
  const user = await requireUser();
  z.uuid().parse(id);
  z.number().int().min(0).max(1999).parse(position);
  const answer = answerSchema.parse(input);
  return db().begin(async (sql) => {
    const [attempt] = await sql`SELECT id FROM attempts WHERE id = ${id} AND user_id = ${user.id} FOR UPDATE`;
    if (!attempt) throw new Error("Prøven finnes ikke.");
    const [row] = await sql<{ question: unknown }[]>`
      SELECT question FROM attempt_questions WHERE attempt_id = ${id} AND position = ${position}
    `;
    if (!row || !validAnswer(questionSchema.parse(row.question), answer)) throw new Error("Ugyldig svar.");
    const updated = await sql`
      UPDATE attempt_questions SET answer = ${sql.json(answer)}
      WHERE attempt_id = ${id} AND position = ${position}
      AND EXISTS (SELECT 1 FROM attempts WHERE id = ${id} AND submitted_at IS NULL AND expires_at > clock_timestamp())
      RETURNING position
    `;
    return { saved: updated.length === 1 };
  });
}

export async function submitTest(id: string) {
  const user = await requireUser();
  z.uuid().parse(id);
  await finalizeAttempt(id, user.id);
  revalidatePath("/");
  revalidatePath("/statistics");
  revalidatePath(`/test/${id}`);
}
