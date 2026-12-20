import { describe, expect, it } from "vitest";
import { balanceQuestions, questionFingerprint, selectUnseenQuestions, type QuestionCandidate, type QuestionIdentity } from "../src/lib/question-selection";

type Candidate = QuestionCandidate & { id: string };

function counts<T>(values: T[]) {
  const result = new Map<T, number>();
  for (const value of values) result.set(value, (result.get(value) ?? 0) + 1);
  return [...result.values()].sort((a, b) => a - b);
}

describe("balanced question selection", () => {
  it("balances all three dimensions for the supplied bank's shape", () => {
    const bank: Candidate[] = [];
    for (const category of ["algebra", "geometry", "statistics"]) {
      for (const type of ["single", "text", "order"]) {
        for (let level = 1; level <= 5; level++) {
          for (let n = 0; n < 4; n++) bank.push({
            id: `${category}-${type}-${level}-${n}`, category_name: category, type,
            provisional_level: level, subcategory_name: `${category}-${n % 2}`,
          });

        }
      }
    }
    for (let seed = 1; seed <= 100; seed++) {
      let state = seed;
      const randomized = [...bank];
      for (let i = randomized.length - 1; i > 0; i--) {
        state = (state * 48271) % 2147483647;
        const j = state % (i + 1);
        [randomized[i], randomized[j]] = [randomized[j], randomized[i]];
      }
      const selected = balanceQuestions(randomized, 20);
      expect(selected).toHaveLength(20);
      expect(new Set(selected.map((item) => item.id)).size).toBe(20);
      expect(counts(selected.map((item) => item.category_name))).toEqual([6, 7, 7]);
      expect(counts(selected.map((item) => item.type))).toEqual([4, 8, 8]);
      expect(selected.filter((item) => item.type === "order")).toHaveLength(4);
      expect(counts(selected.map((item) => item.provisional_level))).toEqual([4, 4, 4, 4, 4]);
    }
  });

  it("fills shortages without duplicates and handles unknown levels", () => {
    const bank: Candidate[] = [
      { id: "a", category_name: "rare", subcategory_name: null, type: "single", provisional_level: null },
      ...Array.from({ length: 5 }, (_, i) => ({
        id: `b${i}`, category_name: "common", subcategory_name: null, type: "text", provisional_level: 1,
      })),
    ];
    const selected = balanceQuestions(bank, 4);
    expect(counts(selected.map((item) => item.category_name))).toEqual([1, 3]);
    expect(new Set(selected.map((item) => item.id)).size).toBe(4);
    expect(balanceQuestions(bank, 20)).toHaveLength(6);
    expect(balanceQuestions([], 20)).toEqual([]);
  });

  it("keeps sorting at one fifth for different test lengths and fills non-sorting shortages", () => {
    const bank = ["order", "single", "text", "multiple"].flatMap((type) =>
      Array.from({ length: 40 }, (_, i) => ({
        id: `${type}-${i}`, category_name: "a", subcategory_name: null, provisional_level: 1, type,
      })));
    for (const count of [5, 10, 20, 30]) {
      expect(balanceQuestions(bank, count).filter((item) => item.type === "order")).toHaveLength(count / 5);
    }
    const scarce = bank.filter((item) => item.type === "order" || item.id === "single-0");
    const selected = balanceQuestions(scarce, 20);
    expect(selected).toHaveLength(20);
    expect(selected.some((item) => item.type === "single")).toBe(true);
    expect(new Set(selected.map((item) => item.id)).size).toBe(20);
  });

  it("fills the requested test when dimension quotas conflict", () => {
    const bank: Candidate[] = [
      { id: "1", category_name: "a", subcategory_name: null, type: "single", provisional_level: 1 },
      { id: "2", category_name: "a", subcategory_name: null, type: "text", provisional_level: 1 },
      { id: "3", category_name: "b", subcategory_name: null, type: "single", provisional_level: 2 },
    ];
    const selected = balanceQuestions(bank, 2);
    expect(new Set(selected.map((item) => item.id)).size).toBe(2);
    expect(selected).toHaveLength(2);
  });

  it("improves the mix when sparse overlapping groups frustrate the first pass", () => {
    const bank = [
      ["a", "y", 1], ["b", "y", 1], ["a", "y", 3], ["b", "x", 2],
      ["a", "x", 1], ["b", "x", 3], ["c", "y", 2], ["b", "z", 2],
    ].map(([category, type, level], i) => ({
      id: String(i), category_name: String(category), type: String(type),
      provisional_level: Number(level), subcategory_name: null,
    }));
    const selected = balanceQuestions(bank, 4);
    expect(counts(selected.map((item) => item.category_name))).toEqual([1, 1, 2]);
    expect(counts(selected.map((item) => item.type))).toEqual([1, 1, 2]);
    expect(counts(selected.map((item) => item.provisional_level))).toEqual([1, 1, 2]);
  });
});

describe("adaptive question difficulty", () => {
  const bank = ["Tall", "Algebra"].flatMap((category) =>
    [1, 2, 3].flatMap((level) =>
      Array.from({ length: 20 }, (_, i) => ({
        id: `${category}-${level}-${i}`,
        category_name: category,
        subcategory_name: null,
        type: "text",
        provisional_level: level,
        question: { id: `${category}-${level}-${i}`, prompt: `Oppgave ${category} ${level} ${i}`, type: "text" },
      })),
    ),
  );

  it("starts each category at its easiest level and advances only after five answers show mastery", () => {
    const starter = selectUnseenQuestions(bank, 20, []);
    expect(starter.every((item) => item.provisional_level === 1)).toBe(true);

    const tooLittleEvidence = selectUnseenQuestions(bank, 20, [], [
      { category_name: "Tall", level: 1, attempted: 4, correct: 4 },
    ]);
    expect(tooLittleEvidence.filter((item) => item.category_name === "Tall")
      .every((item) => item.provisional_level === 1)).toBe(true);

    const mastered = selectUnseenQuestions(bank, 20, [], [
      { category_name: "Tall", level: 1, attempted: 5, correct: 4 },
    ]);
    expect(mastered.filter((item) => item.category_name === "Tall")
      .every((item) => item.provisional_level === 2)).toBe(true);
    expect(mastered.filter((item) => item.category_name === "Algebra")
      .every((item) => item.provisional_level === 1)).toBe(true);

    const advanced = selectUnseenQuestions(bank, 20, [], [
      { category_name: "Tall", level: 1, attempted: 5, correct: 5 },
      { category_name: "Tall", level: 2, attempted: 5, correct: 4 },
    ]);
    expect(advanced.filter((item) => item.category_name === "Tall")
      .every((item) => item.provisional_level === 3)).toBe(true);
  });

  it("returns to the last mastered level when the next level is not yet mastered", () => {
    const selected = selectUnseenQuestions(bank, 20, [], [
      { category_name: "Tall", level: 1, attempted: 5, correct: 5 },
      { category_name: "Tall", level: 2, attempted: 10, correct: 6 },
    ]);
    const tall = selected.filter((item) => item.category_name === "Tall");
    expect(tall.filter((item) => item.provisional_level === 1).length).toBeGreaterThanOrEqual(7);
    expect(tall.filter((item) => item.provisional_level === 2).length).toBeGreaterThanOrEqual(1);
    expect(tall.every((item) => item.provisional_level !== 3)).toBe(true);
  });
});

describe("repeated questions", () => {
  const candidate = (id: string, prompt: string, type = "text", options?: { label: string }[]) => ({
    category_name: "Tall", subcategory_name: null, provisional_level: 1, type,
    question: { id, prompt, type, options },
  });

  it("deduplicates equivalent wording across IDs and answer types", () => {
    const bank = [
      candidate("a", "Hva er 2 + 2?"),
      candidate("b", " HVA ER  2 + 2? ", "single"),
      candidate("c", "Hva er 3 + 3?"),
    ];
    expect(selectUnseenQuestions(bank, 10, []).map((q) => q.question.id)).toEqual(["a", "c"]);
    expect(selectUnseenQuestions(bank, 1, [bank[1].question])[0].question.id).toBe("c");
  });

  it("distinguishes sorting values but ignores their presentation order", () => {
    const first = candidate("a", "Sorter", "order", [{ label: "2" }, { label: "1" }]);
    const same = candidate("b", "Sorter", "order", [{ label: "1" }, { label: "2" }]);
    const different = candidate("c", "Sorter", "order", [{ label: "1" }, { label: "3" }]);
    expect(questionFingerprint(first.question)).toBe(questionFingerprint(same.question));
    const selected = selectUnseenQuestions([first, same, different], 1, [same.question]);
    expect(selected[0].question.id).toBe("c");
    expect(() => questionFingerprint({ id: "bad", prompt: "Sorter", type: "order" })).toThrow("missing options");
  });

  it("uses every unseen question before a new cycle, without duplicates within a test", () => {
    const bank = ["a", "b", "c", "d", "e"].map((id) => candidate(id, `Question ${id}`));
    const previous = bank.slice(0, 3).map((item) => item.question);
    const selected = selectUnseenQuestions(bank, 4, previous);
    expect(new Set(selected.slice(0, 2).map((item) => item.question.id))).toEqual(new Set(["d", "e"]));
    expect(new Set(selected.map((item) => item.question.id)).size).toBe(4);
    const next = selectUnseenQuestions(bank, 3, [...previous, ...selected.map((item) => item.question)]);
    const selectedAgain = selected.slice(2).map((item) => item.question.id);
    expect(next.every((item) => !selectedAgain.includes(item.question.id))).toBe(true);
  });

  it("tracks the current cycle and recognizes a previously seen ID whose wording changed", () => {
    const bank = ["a", "b", "c"].map((id) => candidate(id, `New ${id}`));
    const previous: QuestionIdentity[] = [
      { id: "a", prompt: "Old a", type: "text" },
      bank[1].question,
      bank[2].question,
      bank[0].question,
    ];
    const selected = selectUnseenQuestions(bank, 2, previous);
    expect(selected.map((item) => item.question.id)).toEqual(["b", "c"]);
  });
});
