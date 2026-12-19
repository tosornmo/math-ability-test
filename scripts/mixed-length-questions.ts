import type { Question } from "../src/lib/questions.ts";
import { measurementValue } from "./measurement-values.ts";

type LengthQuestion = Extract<Question, { type: "order" }>;

export const originalLengthPrompt = "Sorter disse verdiene fra minst til størst (meter).";
export const mixedLengthPrompt = "Sorter lengdene fra kortest til lengst. Verdiene er oppgitt i ulike lengdeenheter.";

const units = [
  { label: "mm", perMeter: 1000 },
  { label: "m", perMeter: 1 },
  { label: "cm", perMeter: 100 },
  { label: "km", perMeter: 0.001 },
  { label: "dm", perMeter: 10 },
] as const;

export function mixLengthUnits(question: LengthQuestion): LengthQuestion {
  if (question.prompt !== originalLengthPrompt || question.options.length !== 4 ||
    question.chart || question.options.some((option) => option.chart)) {
    throw new Error(`Unsupported length-sorting question ${question.id}.`);
  }
  const byId = new Map(question.options.map((option) => [option.id, option]));
  const meters = question.correct.map((id) => {
    const option = byId.get(id);
    const match = option?.label.match(/^([1-9]\d*) meter$/u);
    const value = match ? Number(match[1]) : NaN;
    if (!Number.isSafeInteger(value * 1000)) {
      throw new Error(`Invalid meter value in ${question.id}: ${option?.label}`);
    }
    return value;
  });
  if (meters.length !== 4 || meters.some((value, i) => i > 0 && value <= meters[i - 1])) {
    throw new Error(`Invalid ascending length key for ${question.id}.`);
  }
  const seed = meters.reduce((sum, value, i) => (sum + value * (i + 1)) % units.length, 0);
  for (let offset = 0; offset < units.length; offset++) {
    const converted = meters.map((value, i) => {
      const unit = units[(i + seed + offset) % units.length];
      return { value: value * unit.perMeter, unit: unit.label };
    });
    if (converted.every((entry, i) => i === 0 || entry.value >= converted[i - 1].value)) continue;
    const labels = new Map(question.correct.map((id, i) => [
      id, `${converted[i].value.toLocaleString("nb-NO", { useGrouping: false, maximumFractionDigits: 3 })} ${converted[i].unit}`,
    ]));
    for (const [i, id] of question.correct.entries()) {
      if (measurementValue(labels.get(id)!, "length") !== BigInt(meters[i]) * BigInt(1000)) {
        throw new Error(`Unit conversion changed the length in ${question.id}.`);
      }
    }
    const explanation = question.correct.map((id, i) => `${labels.get(id)} = ${meters[i]} m`).join("; ");
    return {
      ...question, prompt: mixedLengthPrompt,
      options: question.options.map((option) => ({ ...option, label: labels.get(option.id)! })),
      explanation: [question.explanation, `Omregnet til meter, fra kortest til lengst: ${explanation}.`].filter(Boolean).join("\n"),
    };
  }
  throw new Error(`Could not create a mixed-unit comparison for ${question.id}.`);
}
