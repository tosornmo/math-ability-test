import postgres, { type ISql } from "postgres";
import {
  coachingGuidanceSchema, coachingPromptVersion, type CoachingGuidance, type CoachingSkillId,
} from "./coaching.ts";

export async function readCoachingGuidance(sql: ISql, skillIds: CoachingSkillId[], model: string) {
  try {
    const rows = await sql<{ skill_id: string; tip: string; practice: string }[]>`
      SELECT skill_id, tip, practice FROM coaching_guidance
      WHERE skill_id = ANY(${skillIds}::text[]) AND model = ${model} AND prompt_version = ${coachingPromptVersion}
    `;
    const guidance: CoachingGuidance[] = rows.map((row) => coachingGuidanceSchema.parse({
      skillId: row.skill_id, tip: row.tip, practice: row.practice,
    }));
    return { status: guidance.length === skillIds.length ? "ready" : "missing", guidance } as const;
  } catch (error) {
    const code = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : null;
    if ((error instanceof postgres.PostgresError && error.code === "42P01") ||
      (code && ["CONNECTION_CLOSED", "CONNECTION_ENDED", "CONNECT_TIMEOUT", "CONNECTION_DESTROYED"].includes(code))) {
      console.error("Kunne ikke laste KI-øvetips.", { code });
      return { status: "unavailable", guidance: [] } as const;
    }
    throw error;
  }
}
