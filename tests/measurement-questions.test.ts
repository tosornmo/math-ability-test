import { expect, it } from "vitest";
import { generateMeasurementQuestions } from "../scripts/measurement-questions";
import { measurementValue } from "../scripts/measurement-values";
import { questionSchema, isCorrect, publicQuestion } from "../src/lib/questions";
import { questionFingerprint } from "../src/lib/question-selection";

it.each([
  ["0,11 m", "length", 110],
  ["12,5dm", "length", 1250],
  ["0,00065 t", "weight", 650000],
  ["0,11 l", "volume", 110],
  ["0,01 h", "time", 36],
] as const)("converts %s exactly to its base unit", (label, dimension, expected) => {
  expect(measurementValue(label, dimension)).toBe(BigInt(expected));
});

it("rejects incompatible units, expressions and unrepresentable precision", () => {
  expect(() => measurementValue("12 kg", "length")).toThrow("not valid");
  expect(() => measurementValue("2 + 3 m", "length")).toThrow("Invalid");
  expect(() => measurementValue("0,0001 m", "length")).toThrow("base unit");
});

it("includes the requested largest-length example with 12,5 dm as the unique answer", () => {
  const entry = generateMeasurementQuestions().find((entry) => entry.id === "measure-length-01")!;
  const question = questionSchema.parse(entry.question);
  if (question.type !== "single") throw new Error("Expected single-choice question");
  expect(question.options.map((option) => option.label)).toEqual(["0,11 m", "100 cm", "12,5 dm", "0,01 m"]);
  expect(question.options.find((option) => isCorrect(question, option.id))?.label).toBe("12,5 dm");
});

it("generates 40 distinct largest, smallest and ordering questions with correct keys and no ties", () => {
  const entries = generateMeasurementQuestions();
  expect(entries).toHaveLength(40);
  expect(new Set(entries.map(({ question }) => questionFingerprint(question))).size).toBe(40);
  const dimensions = ["length", "weight", "volume", "time"] as const;
  const independentFactors: Record<string, number> = {
    mm: 0.001, cm: 0.01, dm: 0.1, m: 1, km: 1000,
    mg: 0.001, g: 1, kg: 1000, t: 1000000,
    ml: 0.001, cl: 0.01, dl: 0.1, l: 1,
    s: 1, min: 60, h: 3600,
  };
  for (const dimension of dimensions) {
    const group = entries.filter((entry) => entry.id.startsWith(`measure-${dimension}-`));
    expect(group).toHaveLength(10);
    expect(group.filter(({ question }) => question.type === "single")).toHaveLength(6);
    expect(group.filter(({ question }) => question.type === "order")).toHaveLength(4);
    for (const entry of group) {
      const question = questionSchema.parse(entry.question);
      if (question.type !== "order" && question.type !== "single") throw new Error("Unexpected type");
      const ranked = question.options.map((option) => {
        const [amount, unit] = option.label.split(" ");
        return { id: option.id, value: Number(amount.replace(",", ".")) * independentFactors[unit] };
      }).sort((a, b) => a.value - b.value);
      expect(new Set(ranked.map((option) => option.value)).size).toBe(4);
      const index = Number(entry.id.slice(-2)) - 1;
      if (question.type === "single") {
        const expected = ranked[index % 4 === 0 ? 3 : 0].id;
        expect(question.correct).toBe(expected);
        expect(isCorrect(question, expected)).toBe(true);
      } else {
        const expected = (index % 4 === 2 ? ranked : [...ranked].reverse()).map((option) => option.id);
        expect(question.correct).toEqual(expected);
        expect(isCorrect(question, expected)).toBe(true);
      }
      expect(publicQuestion(question)).not.toHaveProperty("correct");
      expect(publicQuestion(question)).not.toHaveProperty("explanation");
    }
  }
});
