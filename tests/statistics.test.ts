import { describe, expect, it } from "vitest";
import { calculateStatistics, performanceTrend, type StatisticsAttempt } from "../src/lib/statistics";

const question = { id: "q", type: "text", prompt: "2 + 2?", category: "Tall", correct: ["4"] };

function attempt(id: string, score: number, answers: (string | null)[], options: {
  level?: number | null;
  subcategory?: string | null;
  grades?: (boolean | null)[];
} = {}): StatisticsAttempt {
  return {
    id, score, submittedAt: new Date("2026-01-01T12:00:00Z"),
    questions: answers.map((answer, i) => ({
      question, answer, level: options.level ?? null, subcategory: options.subcategory ?? null,
      isCorrect: options.grades?.[i] ?? null,
    })),
  };
}

describe("personal statistics", () => {
  it("calculates overall, category, level and unanswered counts from completed attempts", () => {
    const stats = calculateStatistics([
      attempt("new", 2, ["4", "4", null, ""], { level: 2, subcategory: "Regning", grades: [true, true, false, false] }),
      attempt("old", 1, ["4", "3"], {}),
    ]);
    expect(stats.history.map((item) => [item.score, item.total])).toEqual([[2, 4], [1, 2]]);
    expect([stats.totalCorrect, stats.totalQuestions, stats.unanswered, stats.analyzedQuestions]).toEqual([3, 6, 2, 6]);
    expect(stats.categories).toEqual([{ name: "Tall", correct: 3, total: 6, unanswered: 2 }]);
    expect(stats.levels).toEqual([
      { name: "Nivå 2", correct: 2, total: 4, unanswered: 2 },
      { name: "Ukjent nivå", correct: 1, total: 2, unanswered: 0 },
    ]);
    expect(stats.subcategories).toEqual([{ name: "Tall · Regning", correct: 2, total: 4, unanswered: 2 }]);
    expect(stats.unknownSubcategories).toBe(2);
    expect(stats.historicalAttempts).toBe(1);
    expect(stats.improvementAreas[0].name).toBe("Tall");
  });

  describe("performance trends", () => {
    it("requires six completed tests", () => {
      expect(performanceTrend(Array.from({ length: 5 }, () => ({ score: 1, total: 2 })))).toBeNull();
    });

    it.each([
      [[6, 6, 6, 5, 5, 5], "improving", 10],
      [[5, 5, 5, 6, 6, 6], "falling", -10],
      [[5, 5, 5, 5, 5, 5], "steady", 0],
      [[11, 11, 11, 10, 10, 10], "improving", 5],
      [[10, 10, 10, 11, 11, 11], "falling", -5],
      [[11, 10, 10, 10, 10, 10], "steady", 1.7],
    ])("classifies equal-weight score changes and threshold boundaries", (scores, status, change) => {
      const total = scores[0] > 6 ? 20 : 10;
      expect(performanceTrend(scores.map((score) => ({ score, total })))).toMatchObject({ status, change });
    });

    it("weights each test equally and ignores attempts older than the most recent six", () => {
      const history = [
        { score: 1, total: 2 }, { score: 5, total: 10 }, { score: 50, total: 100 },
        { score: 1, total: 4 }, { score: 25, total: 100 }, { score: 2, total: 8 },
        { score: 100, total: 100 },
      ];
      expect(performanceTrend(history)).toMatchObject({ status: "improving", change: 25, recentAverage: 50, earlierAverage: 25 });
    });

    it("rounds changes symmetrically before applying the threshold", () => {
      const higher = Array.from({ length: 3 }, () => ({ score: 1099, total: 2000 }));
      const lower = Array.from({ length: 3 }, () => ({ score: 1000, total: 2000 }));
      expect(performanceTrend([...higher, ...lower])).toMatchObject({ status: "improving", change: 5 });
      expect(performanceTrend([...lower, ...higher])).toMatchObject({ status: "falling", change: -5 });
    });
  });

  it("prioritizes low-performing known subcategories with at least five questions", () => {
    const stats = calculateStatistics([
      attempt("a", 2, ["4", "4", "3", "3", null], { level: 1, subcategory: "Regning" }),
    ]);
    expect(stats.improvementAreas).toEqual([{ name: "Tall · Regning", correct: 2, total: 5, unanswered: 1 }]);
    expect(calculateStatistics([attempt("b", 0, ["3", "3", "3", "3"], { subcategory: "Regning" })]).improvementAreas).toEqual([]);
    expect(calculateStatistics([attempt("c", 4, ["4", "4", "4", "4", "3"], { subcategory: "Regning" })]).improvementAreas).toEqual([]);
  });

  it("uses persisted grades even if current scoring logic would differ", () => {
    const stats = calculateStatistics([attempt("a", 1, ["no longer accepted"], { grades: [true], level: 4 })]);
    expect(stats.categories[0].correct).toBe(1);
    expect(stats.historicalAttempts).toBe(0);
  });

  it("excludes inconsistent historical breakdowns without changing recorded totals", () => {
    const stats = calculateStatistics([attempt("a", 0, ["4"])]);
    expect(stats.excludedAttempts).toBe(1);
    expect(stats.categories).toEqual([]);
    expect(stats.history[0].score).toBe(0);
    expect(stats.totalQuestions).toBe(1);
  });

  it("handles empty history and rejects corrupted completed attempts", () => {
    expect(calculateStatistics([]).history).toEqual([]);
    expect(() => calculateStatistics([attempt("a", 1, [])])).toThrow("Invalid submitted attempt");
    expect(() => calculateStatistics([attempt("a", 1, [null], { grades: [true] })])).toThrow("Unanswered question");
  });
});
