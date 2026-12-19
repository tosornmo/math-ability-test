import type { ISql, TransactionSql } from "postgres";
import { z } from "zod";
import { buildCoachingPlan, coachingSkillIdSchema, type CoachingQuest } from "./coaching.ts";

export async function readCoachingQuest(sql: ISql, attemptId: string): Promise<CoachingQuest | null> {
  const [row] = await sql<{ skill_id: string; completed_at: Date }[]>`
    SELECT skill_id, completed_at FROM coaching_quests WHERE attempt_id = ${attemptId}
  `;
  return row ? { skillId: coachingSkillIdSchema.parse(row.skill_id), completedAt: row.completed_at.toISOString() } : null;
}

export async function readAttemptCoachingPlan(sql: ISql, attemptId: string, submittedAt: Date, score: number) {
  const rows = await sql<{
    question: unknown; answer: unknown; is_correct: boolean | null; subcategory_name: string | null; provisional_level: number | null;
  }[]>`
    SELECT question, answer, is_correct, subcategory_name, provisional_level
    FROM attempt_questions WHERE attempt_id = ${attemptId} ORDER BY position
  `;
  return buildCoachingPlan({
    id: attemptId, submittedAt, score,
    questions: rows.map((row) => ({
      question: row.question, answer: row.answer, isCorrect: row.is_correct,
      subcategory: row.subcategory_name, level: row.provisional_level,
    })),
  });
}

export async function completeCoachingQuest(sql: TransactionSql, userId: string, attemptId: string, skillId: string) {
  z.uuid().parse(attemptId);
  const selectedSkill = coachingSkillIdSchema.parse(skillId);
  const [attempt] = await sql<{ submitted_at: Date | null; score: number | null }[]>`
    SELECT submitted_at, score FROM attempts WHERE id = ${attemptId} AND user_id = ${userId} FOR UPDATE
  `;
  if (!attempt?.submitted_at) throw new Error("Minioppdraget krever at din egen prøve er levert.");
  const existing = await readCoachingQuest(sql, attemptId);
  if (existing) return existing;
  const plan = await readAttemptCoachingPlan(sql, attemptId, attempt.submitted_at, z.number().int().parse(attempt.score));
  if (!plan.consistent || !plan.missionAreas.some((area) => area.skillId === selectedSkill)) {
    throw new Error("Velg et av øvetemaene fra denne prøven.");
  }
  await sql`INSERT INTO coaching_quests (attempt_id, skill_id) VALUES (${attemptId}, ${selectedSkill}) ON CONFLICT DO NOTHING`;
  const completion = await readCoachingQuest(sql, attemptId);
  if (!completion) throw new Error("Minioppdraget kunne ikke bekreftes lagret.");
  return completion;
}
