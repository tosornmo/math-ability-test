import { describe, expect, it } from "vitest";
import { bankSchema, isCorrect, publicQuestion, questionSchema, testSettings, validAnswer } from "../src/lib/questions";
import { randomizeSortOptions } from "../src/lib/question-order";
import demo from "../questions/demo.json";

const questions = bankSchema.parse(demo);

describe("question validation and scoring", () => {
  it("supports all four question types without exposing solutions", () => {
    expect(questions.map((question) => question.type)).toEqual(["text", "multiple", "order", "single"]);
    for (const question of questions) {
      expect(publicQuestion(question)).not.toHaveProperty("correct");
      expect(publicQuestion(question)).not.toHaveProperty("explanation");
      expect(isCorrect(question, null)).toBe(false);
    }
  });
  it("accepts Norwegian decimal notation, whitespace and explicit text variants", () => {
    const question = questionSchema.parse({ id: "decimal", type: "text", prompt: "Halvparten av 3?", category: "Tall", correct: ["1.5", "en og en halv"] });
    expect(isCorrect(question, " 1,5 ")).toBe(true);
    expect(isCorrect(question, "EN OG EN HALV")).toBe(true);
    expect(isCorrect(question, "1.50")).toBe(false);
    expect(isCorrect(question, ["1.5"])).toBe(false);
  });
  it("requires the exact checkbox set, regardless of selection order", () => {
    expect(isCorrect(questions[1], ["e", "a", "c"])).toBe(true);
    expect(isCorrect(questions[1], ["a", "c"])).toBe(false);
    expect(isCorrect(questions[1], ["a", "c", "e", "b"])).toBe(false);
    expect(isCorrect(questions[1], ["a", "a", "e"])).toBe(false);
  });
  it("requires a complete ordered stack and a valid single selection", () => {
    expect(isCorrect(questions[2], ["three-quarters", "half", "third", "quarter"])).toBe(true);
    expect(isCorrect(questions[2], ["half", "three-quarters", "third", "quarter"])).toBe(false);
    expect(validAnswer(questions[2], ["half"])).toBe(false);
    expect(isCorrect(questions[3], "b")).toBe(true);
    expect(validAnswer(questions[3], "missing")).toBe(false);
  });
  it("randomizes sorting options without changing the answer key or source", () => {
    const question = questionSchema.parse({
      id: "sort", type: "order", prompt: "Sorter", category: "Tall",
      options: ["a", "b", "c", "d"].map((id) => ({ id, label: id })),
      correct: ["a", "b", "c", "d"],
    });
    const draws = [3, 2, 1, 0, 0, 0];
    const randomized = randomizeSortOptions(question, () => {
      const draw = draws.shift();
      if (draw === undefined) throw new Error("Unexpected random draw");
      return draw;
    });
    if (randomized.type !== "order" || question.type !== "order") throw new Error("Expected order question");
    expect(randomized.options.map((option) => option.id)).toEqual(["b", "c", "d", "a"]);
    expect(question.options.map((option) => option.id)).toEqual(["a", "b", "c", "d"]);
    expect(isCorrect(randomized, question.correct)).toBe(true);
    expect(isCorrect(randomized, randomized.options.map((option) => option.id))).toBe(false);
    expect(questionSchema.parse(JSON.parse(JSON.stringify(randomized)))).toEqual(randomized);
    expect(randomizeSortOptions(questions[0])).toBe(questions[0]);
  });
  it("does not start two-option sorting questions in the correct order", () => {
    const question = questionSchema.parse({
      id: "two", type: "order", prompt: "Sorter", category: "Tall",
      options: [{ id: "a", label: "1" }, { id: "b", label: "2" }], correct: ["a", "b"],
    });
    const draws = [1, 0];
    const randomized = randomizeSortOptions(question, () => {
      const draw = draws.shift();
      if (draw === undefined) throw new Error("Unexpected random draw");
      return draw;
    });
    if (randomized.type !== "order") throw new Error("Expected order question");
    expect(randomized.options.map((option) => option.id)).toEqual(["b", "a"]);
  });
  it("rejects a fully reversed presentation when other orders exist", () => {
    const question = questionSchema.parse({
      id: "three", type: "order", prompt: "Sorter", category: "Tall",
      options: ["a", "b", "c"].map((id) => ({ id, label: id })), correct: ["a", "b", "c"],
    });
    const draws = [0, 1, 2, 0];
    const randomized = randomizeSortOptions(question, () => {
      const draw = draws.shift();
      if (draw === undefined) throw new Error("Unexpected random draw");
      return draw;
    });
    if (randomized.type !== "order") throw new Error("Expected order question");
    expect(randomized.options.map((option) => option.id)).toEqual(["b", "a", "c"]);
  });
  it("rejects malformed, duplicate and oversized imports atomically before writes", () => {
    expect(bankSchema.safeParse([demo[0], demo[0]]).success).toBe(false);
    expect(bankSchema.safeParse(Array.from({ length: 2001 }, () => demo[0])).success).toBe(false);
    expect(questionSchema.safeParse({ ...demo[1], correct: ["missing"] }).success).toBe(false);
    expect(questionSchema.safeParse({ ...demo[2], correct: ["half"] }).success).toBe(false);
    expect(questionSchema.safeParse({ ...demo[1], options: [{ id: "a", label: "2" }, { id: "a", label: "3" }] }).success).toBe(false);
  });
  it("rejects invalid timer and question-count configuration", () => {
    expect(() => testSettings({ TEST_DURATION_MINUTES: "0" })).toThrow();
    expect(() => testSettings({ TEST_QUESTION_COUNT: "2001" })).toThrow();
    expect(() => testSettings({ TEST_DURATION_MINUTES: "abc" })).toThrow();
  });
});
