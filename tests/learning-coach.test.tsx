import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { buildCoachingPlan } from "../src/lib/coaching";
import type { StatisticsAttempt } from "../src/lib/statistics";

vi.mock("../src/app/test/coaching-actions", () => ({ finishCoachingQuest: vi.fn() }));
vi.mock("../src/app/test/practice-actions", () => ({
  beginPractice: vi.fn(), revealPracticeHint: vi.fn(), submitPracticeAnswer: vi.fn(),
}));
import { CoachingCard } from "../src/app/test/[id]/learning-coach";
import { CoachingMiniQuest } from "../src/app/test/[id]/coaching-quest";
import { PracticeJourney } from "../src/app/test/[id]/practice-journey";

const attempt: StatisticsAttempt = {
  id: "attempt", score: 0, submittedAt: new Date("2026-01-01"),
  questions: [{
    question: { id: "q", type: "text", prompt: "Hvor mye er 8 + 5?", category: "Tall og algebra", correct: ["13"] },
    answer: "12", subcategory: "De fire regneartene", level: 1, isCorrect: false,
  }],
};
const plan = buildCoachingPlan(attempt);

it("shows a modest, specific goal, small-sample caveat and clearly disclosed generic AI guidance", () => {
  const html = renderToStaticMarkup(createElement(CoachingCard, {
    plan, status: "ready", guidance: [{
      skillId: "arithmetic", tip: "Velg en regneart som passer.",
      practice: "Forklar et steg med egne ord.",
    }],
  }));
  expect(html).toContain("fem minutter");
  expect(html).toContain("basert på få oppgaver");
  expect(html).toContain("Forklar et steg med egne ord.");
  expect(html).toContain("Ingen elevsvar eller personopplysninger sendes til OpenAI");
  expect(html).not.toContain("Dette fikk du til");
});

it("reports unavailable guidance explicitly while retaining local coaching", () => {
  const html = renderToStaticMarkup(createElement(CoachingCard, { plan, status: "unavailable", guidance: [] }));
  expect(html).toContain("KI-tips er ikke tilgjengelige");
  expect(html).toContain("De fire regneartene");
  expect(html).toContain("Du har fullført prøven");
});

it("initially expands only one focus topic to keep the feedback short", () => {
  const secondArea = { skillId: "percent" as const, label: "Prosent", correct: 0, total: 1, unanswered: 0 };
  const html = renderToStaticMarkup(createElement(CoachingCard, {
    plan: { ...plan, focus: [...plan.focus, secondArea] }, status: "ready", guidance: [],
  }));
  expect(html.match(/<details open=""/gu)).toHaveLength(1);
  expect(html).toContain("<summary><h3>Prosent</h3></summary>");
});

it("keeps historical grading discrepancies out of coaching", () => {
  const inconsistent = buildCoachingPlan({ ...attempt, score: 1 });
  const html = renderToStaticMarkup(createElement(CoachingCard, { plan: inconsistent, status: "ready", guidance: [] }));
  expect(html).toContain("ikke øveforslag");
  expect(html).not.toContain("Ditt lille mål");
});

it("makes the reflection mission optional, self-reported and disabled before reflection", () => {
  const html = renderToStaticMarkup(createElement(CoachingMiniQuest, { attemptId: attempt.id, areas: plan.focus, completed: null }));
  expect(html).toContain("FRIVILLIG MINIOPPDRAG");
  expect(html).toContain('<details class="coach-quest">');
  expect(html).not.toContain("<details open");
  expect(html).toContain("Du trenger ikke få alt riktig");
  expect(html).toContain('type="checkbox"');
  expect(html).toContain('disabled=""');
  expect(html).toContain("Ingen poeng trekkes fra");
});

it("renders a persisted effort badge without implying verified mastery or score bonuses", () => {
  const html = renderToStaticMarkup(createElement(CoachingMiniQuest, {
    attemptId: attempt.id, areas: plan.focus,
    completed: { skillId: "arithmetic", completedAt: "2026-01-01T12:00:00Z" },
  }));
  expect(html).toContain("Innsatsmerke: Løsningsutforsker");
  expect(html).toContain("egenrapportert innsats");
  expect(html).toContain("ikke en ny retting eller ekstra poeng");
  expect(html).not.toContain("<button");
});

it("offers an optional practice journey with topic and mission choices without exposing an answer", () => {
  const html = renderToStaticMarkup(createElement(PracticeJourney, {
    attemptId: attempt.id, areas: plan.focus, guidance: [{ skillId: "arithmetic",
      tip: "Del opp tallene i mindre deler.", practice: "Forklar ett regnesteg." }],
  }));
  expect(html).toContain('<details class="practice-journey">');
  expect(html).toContain("En rask oppgave");
  expect(html).toContain("Et eksempel fra hverdagen");
  expect(html).toContain("Forklar et steg");
  expect(html).toContain("KI-generert tematips");
  expect(html).toContain("Hint er alltid lov");
  expect(html).not.toContain("Din øveoppgave");
});
