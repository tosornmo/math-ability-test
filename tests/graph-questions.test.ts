import { describe, expect, it } from "vitest";
import { generateGraphQuestions, type GraphSource } from "../scripts/graph-questions";
import { questionSchema, publicQuestion, isCorrect } from "../src/lib/questions";
import { chartSchema } from "../src/lib/question-chart";
import { questionFingerprint } from "../src/lib/question-selection";
import { parseJson } from "../scripts/question-import";

const sources: GraphSource[] = Array.from({ length: 50 }, (_, i) => ({
  id: `sort-${String(i).padStart(3, "0")}`, provisional_level: Math.floor(i / 10) + 1,
  labels: [11 + i, 39 + i, 64 + i, 92 + i].map((value) => `${value} poeng`),
}));
const entries = generateGraphQuestions(sources);
const questions = entries.map((entry) => questionSchema.parse(entry.question));

describe("generated graph bank", () => {
  it("creates 250 distinct questions across both formats and all five provisional levels", () => {
    expect(questions).toHaveLength(250);
    expect(new Set(questions.map(questionFingerprint)).size).toBe(250);
    expect(questions.filter((question) => question.chart)).toHaveLength(150);
    expect(questions.filter((question) => question.type === "single" && question.options.every((option) => option.chart))).toHaveLength(100);
    for (let level = 1; level <= 5; level++) expect(entries.filter((entry) => entry.level === level)).toHaveLength(50);
    expect(parseJson(JSON.stringify(questions))).toHaveLength(250);
  });

  it("has exactly one correct numerical answer for each graph, including both stacked segments", () => {
    for (const question of questions) {
      if (question.type !== "single" || !question.chart) continue;
      const totals = question.chart.categories.map((_, i) => question.chart!.series.reduce((sum, series) => sum + series.values[i], 0));
      const sum = totals.reduce((sum, value) => sum + value, 0);
      const expected = question.id.endsWith("-average") ? sum / totals.length
        : question.id.endsWith("-total") ? sum : Math.max(...totals) - Math.min(...totals);
      const matches = question.options.filter((option) => Number(option.label.replace(/\s/gu, "").replace("poeng", "").replace(",", ".")) === expected);
      expect(matches).toHaveLength(1);
      expect(isCorrect(question, matches[0].id)).toBe(true);
      expect(new Set(question.options.map((option) => option.label)).size).toBe(4);
    }
  });

  it("has one matching graph alternative and does not send solutions to the candidate", () => {
    for (const question of questions) {
      if (question.type !== "single") throw new Error("Expected single-choice question");
      if (!question.chart) {
        const source = sources.find((source) => question.id.includes(source.id))!;
        const [a, b, c, d] = source.labels.map((label) => Number(label.split(" ")[0]));
        const expected = [c, a, d, b];
        const matches = question.options.filter((option) => option.chart?.categories.every((_, i) =>
          option.chart!.series.reduce((sum, series) => sum + series.values[i], 0) === expected[i]));
        expect(matches).toHaveLength(1);
        expect(matches[0].id).toBe(question.correct);
      }
      const safe = publicQuestion(question);
      expect(safe).not.toHaveProperty("correct");
      expect(safe).not.toHaveProperty("explanation");
      expect(questionFingerprint(safe)).toBe(questionFingerprint(question));
    }
  });

  it("rejects incomplete or unsupported sources instead of guessing values", () => {
    expect(() => generateGraphQuestions(sources.slice(1))).toThrow("Need ten");
    expect(() => generateGraphQuestions([{ ...sources[0], labels: ["1/2", "2/3", "3/4", "1"] }, ...sources.slice(1)])).toThrow("Unsupported");
  });
});

it("rejects malformed or unsafe graph data", () => {
  const chart = questions.find((question) => question.chart)!.chart!;
  expect(chartSchema.safeParse({ ...chart, series: [{ name: "Runde", values: [1, 2] }] }).success).toBe(false);
  expect(chartSchema.safeParse({ ...chart, categories: ["A", "A"] }).success).toBe(false);
  expect(chartSchema.safeParse({ ...chart, series: [{ name: "Runde", values: [1, 2, 3, Infinity] }] }).success).toBe(false);
  expect(chartSchema.safeParse({ ...chart, script: "<script>" }).success).toBe(false);
});
