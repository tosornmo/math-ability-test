import { expect, it } from "vitest";
import { mixLengthUnits, mixedLengthPrompt, originalLengthPrompt } from "../scripts/mixed-length-questions";
import { questionSchema } from "../src/lib/questions";
import { questionFingerprint, selectUnseenQuestions } from "../src/lib/question-selection";

function source(values: number[]) {
  const question = questionSchema.parse({
    id: "length", type: "order", prompt: originalLengthPrompt, category: "Måling og geometri",
    options: values.map((value, i) => ({ id: String(i), label: `${value} meter` })).reverse(),
    correct: values.map((_, i) => String(i)),
  });
  if (question.type !== "order") throw new Error("Expected sorting question");
  return question;
}

const toMeters: Record<string, number> = { mm: 0.001, cm: 0.01, dm: 0.1, m: 1, km: 1000 };

it("uses compatible mixed units without changing lengths, IDs, key or presentation order", () => {
  const observedUnits = new Set<string>();
  for (let index = 0; index < 30; index++) {
    const meters = [11 + index, 39 + index, 64 + index, 92 + 2 * index];
    const original = source(meters);
    const updated = mixLengthUnits(original);
    expect(questionSchema.parse(updated)).toEqual(updated);
    expect(updated.correct).toEqual(original.correct);
    expect(updated.options.map((option) => option.id)).toEqual(original.options.map((option) => option.id));
    expect(updated.prompt).toBe(mixedLengthPrompt);
    const numeric: number[] = [];
    const questionUnits = new Set<string>();
    for (const [i, id] of updated.correct.entries()) {
      const label = updated.options.find((option) => option.id === id)!.label;
      const [amount, unit] = label.split(" ");
      observedUnits.add(unit);
      questionUnits.add(unit);
      numeric.push(Number(amount.replace(",", ".")));
      expect(numeric[i] * toMeters[unit]).toBeCloseTo(meters[i], 10);
    }
    expect(questionUnits.size).toBe(4);
    expect(numeric.every((value, i) => !i || value >= numeric[i - 1])).toBe(false);
    expect(original.options.every((option) => option.label.endsWith(" meter"))).toBe(true);
  }
  expect([...observedUnits].sort()).toEqual(["cm", "dm", "km", "m", "mm"]);
});

it("keeps duplicate quantities equivalent across source IDs and avoids previously seen IDs", () => {
  const original = source([11, 39, 64, 92]);
  const updated = mixLengthUnits(original);
  expect(questionFingerprint(updated)).toBe(questionFingerprint(mixLengthUnits({ ...original, id: "duplicate" })));
  const candidate = (question: typeof original) => ({
    question, category_name: question.category, type: question.type, subcategory_name: null, provisional_level: 1,
  });
  const other = { ...updated, id: "other", prompt: "En annen oppgave" };
  expect(selectUnseenQuestions([candidate(updated), candidate(other)], 1, [original])[0].question.id).toBe("other");
});

it("rejects repeated conversions, invalid keys and unsupported units without guessing", () => {
  const original = source([1, 2, 3, 4]);
  expect(() => mixLengthUnits(mixLengthUnits(original))).toThrow("Unsupported");
  expect(() => mixLengthUnits({ ...original, correct: [...original.correct].reverse() })).toThrow("ascending");
  expect(() => mixLengthUnits({ ...original, options: original.options.map((option) => ({ ...option, label: "3 kg" })) })).toThrow("Invalid meter");
});
