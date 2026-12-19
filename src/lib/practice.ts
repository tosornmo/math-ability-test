import { randomInt } from "node:crypto";
import type { ISql, TransactionSql } from "postgres";
import { z } from "zod";
import { readAttemptCoachingPlan } from "./coaching-quests.ts";
import { coachingSkillIdSchema } from "./coaching.ts";
import {
  checkPracticeAnswer, practiceExercise, practiceModeSchema, practiceRequestSchema,
  type PracticeProgress, type PracticeRequest,
} from "./practice-content.ts";

async function authorize(sql: ISql, userId: string, request: PracticeRequest) {
  const [attempt] = await sql<{ submitted_at: Date | null; score: number | null }[]>`
    SELECT submitted_at, score FROM attempts WHERE id = ${request.attemptId} AND user_id = ${userId}
  `;
  if (!attempt?.submitted_at) throw new Error("Øving krever at din egen prøve er levert.");
  const plan = await readAttemptCoachingPlan(sql, request.attemptId, attempt.submitted_at, z.number().int().parse(attempt.score));
  if (!plan.consistent || !plan.missionAreas.some((area) => area.skillId === request.skillId)) {
    throw new Error("Velg et av øvetemaene fra denne prøven.");
  }
}

async function progress(sql: ISql, userId: string, skillId: PracticeRequest["skillId"]): Promise<PracticeProgress> {
  const [count] = await sql<{ total: number }[]>`
    SELECT count(*)::int AS total FROM practice_attempts WHERE user_id = ${userId} AND skill_id = ${skillId}
  `;
  const recent = await sql<{ prompt: string | null; is_correct: boolean; created_at: Date }[]>`
    SELECT prompt, is_correct, created_at FROM practice_attempts WHERE user_id = ${userId} AND skill_id = ${skillId}
    ORDER BY created_at DESC, id DESC LIMIT 5
  `;
  return { total: count.total, recent: recent.map((row) => ({
    prompt: row.prompt, correct: row.is_correct, at: row.created_at.toISOString(),
  })) };
}

export async function startPractice(sql: ISql, userId: string, input: {
  attemptId: string; skillId: string; mode: string; previousVariant: number | null;
}) {
  const previous = z.number().int().min(0).max(7).nullable().parse(input.previousVariant);
  const pick = randomInt(previous === null ? 8 : 7);
  const variant = previous !== null && pick >= previous ? pick + 1 : pick;
  const request = practiceRequestSchema.parse({
    attemptId: input.attemptId, skillId: coachingSkillIdSchema.parse(input.skillId),
    mode: practiceModeSchema.parse(input.mode), variant,
  });
  await authorize(sql, userId, request);
  return { request, prompt: practiceExercise(request).prompt, progress: await progress(sql, userId, request.skillId) };
}

export async function practiceHint(sql: ISql, userId: string, input: PracticeRequest, level: number) {
  const request = practiceRequestSchema.parse(input);
  const stage = z.number().int().min(1).max(3).parse(level);
  await authorize(sql, userId, request);
  const exercise = practiceExercise(request);
  return stage === 1 ? exercise.hint : stage === 2 ? exercise.firstStep : exercise.solution;
}

export async function recordPracticeAnswer(
  sql: TransactionSql, userId: string, input: PracticeRequest, rawAnswer: string, requestId: string,
) {
  const request = practiceRequestSchema.parse(input);
  const answer = z.string().trim().min(1).max(64).parse(rawAnswer);
  const id = z.uuid().parse(requestId);
  const exercise = practiceExercise(request);
  const correct = checkPracticeAnswer(answer, exercise.answer);
  if (correct === null) return { status: "invalid" as const };
  await authorize(sql, userId, request);
  await sql`
    INSERT INTO practice_attempts (id, user_id, test_attempt_id, skill_id, mode, variant, is_correct, prompt)
    VALUES (${id}, ${userId}, ${request.attemptId}, ${request.skillId}, ${request.mode}, ${request.variant}, ${correct}, ${exercise.prompt})
    ON CONFLICT (id) DO NOTHING
  `;
  const [stored] = await sql<{ test_attempt_id: string; skill_id: string; mode: string; variant: number; is_correct: boolean }[]>`
    SELECT test_attempt_id, skill_id, mode, variant, is_correct FROM practice_attempts WHERE id = ${id} AND user_id = ${userId}
  `;
  if (!stored || stored.test_attempt_id !== request.attemptId || stored.skill_id !== request.skillId ||
    stored.mode !== request.mode || stored.variant !== request.variant || stored.is_correct !== correct) {
    throw new Error("Svarforsøket kunne ikke bekreftes lagret.");
  }
  return { status: "checked" as const, correct, strategy: correct ? exercise.strategy : null,
    progress: await progress(sql, userId, request.skillId) };
}
