import { z } from "zod";
import { calculateStatistics, type StatisticsAttempt } from "./statistics.ts";

export const coachingSkills = [
  { id: "arithmetic", label: "De fire regneartene", category: "Tall og algebra", subcategory: "De fire regneartene" },
  { id: "fractions", label: "Brøk og desimaltall", category: "Tall og algebra", subcategory: "Brøk og desimaltall" },
  { id: "percent", label: "Prosent", category: "Tall og algebra", subcategory: "Prosent" },
  { id: "patterns", label: "Tallmønster og algebra", category: "Tall og algebra", subcategory: "Tallmønster og algebra" },
  { id: "units", label: "Omregning av måleenheter", category: "Måling og geometri", subcategory: "Måleenheter" },
  { id: "length", label: "Sammenligne lengder", category: "Måling og geometri", subcategory: "Måleenheter: lengde" },
  { id: "weight", label: "Sammenligne vekter", category: "Måling og geometri", subcategory: "Måleenheter: vekt" },
  { id: "volume", label: "Sammenligne volum", category: "Måling og geometri", subcategory: "Måleenheter: volum" },
  { id: "duration", label: "Sammenligne varighet i timer, minutter og sekunder", category: "Måling og geometri", subcategory: "Måleenheter: varighet" },
  { id: "geometry", label: "Areal og omkrets", category: "Måling og geometri", subcategory: "Areal og omkrets" },
  { id: "scale", label: "Forhold og målestokk", category: "Måling og geometri", subcategory: "Forhold og målestokk" },
  { id: "practical", label: "Tid, pris og praktisk regning", category: "Måling og geometri", subcategory: "Tid, pris og praktisk regning" },
  { id: "statistics", label: "Gjennomsnitt og median", category: "Statistikk og sannsynlighet", subcategory: "Statistikk" },
  { id: "probability", label: "Sannsynlighet", category: "Statistikk og sannsynlighet", subcategory: "Sannsynlighet" },
  { id: "charts", label: "Diagrammer og gjennomsnitt", category: "Statistikk og sannsynlighet", subcategory: "Diagrammer og gjennomsnitt" },
] as const;

export type CoachingSkillId = typeof coachingSkills[number]["id"];
export const coachingPromptVersion = 2;
export const defaultCoachingModel = "gpt-6.3-astra";
export const coachingModelSchema = z.string().trim().min(1).max(120);
export const coachingSkillIdSchema = z.enum(coachingSkills.map((skill) => skill.id));
export const coachingGuidanceSchema = z.object({
  skillId: coachingSkillIdSchema,
  tip: z.string().trim().min(10).max(160),
  practice: z.string().trim().min(10).max(180),
}).strict();
export type CoachingGuidance = z.infer<typeof coachingGuidanceSchema>;
export type CoachingArea = { skillId: CoachingSkillId; label: string; correct: number; total: number; unanswered: number };

export function buildCoachingPlan(attempt: StatisticsAttempt) {
  const statistics = calculateStatistics([attempt]);
  const areas: CoachingArea[] = [];
  let unmapped = statistics.unknownSubcategories;
  for (const group of statistics.subcategories) {
    const skill = coachingSkills.find((skill) => `${skill.category} · ${skill.subcategory}` === group.name);
    if (!skill) {
      unmapped += group.total;
      continue;
    }
    areas.push({ skillId: skill.id, label: skill.label, correct: group.correct, total: group.total, unanswered: group.unanswered });
  }
  const consistent = statistics.excludedAttempts === 0;
  const focus = consistent ? areas.filter((area) => area.correct < area.total).sort((a, b) =>
    (b.total - b.correct) - (a.total - a.correct) || a.correct / a.total - b.correct / b.total ||
    a.skillId.localeCompare(b.skillId),
  ).slice(0, 2) : [];
  const strength = consistent ? areas.filter((area) => area.correct > 0 && !focus.some((item) => item.skillId === area.skillId))
    .sort((a, b) => b.correct / b.total - a.correct / a.total || b.correct - a.correct ||
      a.skillId.localeCompare(b.skillId))[0] ?? null : null;
  return {
    consistent, strength, focus, missionAreas: focus.length ? focus : strength ? [strength] : [],
    unmapped, correct: attempt.score,
    total: attempt.questions.length, allCorrect: attempt.score === attempt.questions.length,
  };
}

export type CoachingPlan = ReturnType<typeof buildCoachingPlan>;
export type CoachingQuest = { skillId: CoachingSkillId; completedAt: string };
