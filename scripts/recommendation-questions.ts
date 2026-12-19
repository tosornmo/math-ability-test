import { parse } from "csv-parse/sync";
import { z } from "zod";
import { questionSchema, type Question } from "../src/lib/questions.ts";
import { questionFingerprint } from "../src/lib/question-selection.ts";
import { solveNumericQuestion } from "./complete-questions.ts";
import { measurementValue, type MeasurementDimension } from "./measurement-values.ts";
import type { Entry } from "./question-import.ts";

type CompleteEntry = Omit<Entry, "question" | "sourceAnswerIndex"> & { question: Question };

const rowSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]+$/).max(100),
  kategori: z.string().trim().min(1).max(100),
  underkategori: z.string().trim().max(100),
  "nivå_foreløpig": z.coerce.number().int().positive().max(2147483647),
  type: z.enum(["text", "single", "order"]),
  original_sporsmal: z.string().trim().min(1),
  foreslatt_sporsmal: z.string().trim().min(1),
  alternativer: z.string(),
  fasit_fra_kilde: z.string().trim().min(1),
  fasit_enhet: z.string().trim(),
  losningsforklaring: z.string().trim(),
  grafikk_status: z.string().min(1),
  anbefalt_handtering: z.enum(["BEHOLD OG KONTROLLER", "VURDER", "REVIDER"]),
});

function dimension(prompt: string): MeasurementDimension | undefined {
  if (/lengde/u.test(prompt)) return "length";
  if (/vekt/u.test(prompt)) return "weight";
  if (/volum/u.test(prompt)) return "volume";
  if (/varighet|tidsrom/u.test(prompt)) return "time";
}

function rankedOptions(question: Exclude<Question, { type: "text" }>) {
  const unitDimension = dimension(question.prompt);
  let unit: string | undefined;
  const ranked = question.options.map((option) => {
    if (unitDimension) return { id: option.id, value: measurementValue(option.label, unitDimension) };
    const match = option.label.match(/^(\d+) (.+)$/u);
    if (!match || (unit !== undefined && unit !== match[2])) throw new Error(`Unsupported sorting values in ${question.id}.`);
    unit = match[2];
    return { id: option.id, value: BigInt(match[1]) };
  }).sort((a, b) => a.value < b.value ? -1 : a.value > b.value ? 1 : 0);
  if (new Set(ranked.map((option) => option.value)).size !== ranked.length) {
    throw new Error(`Equivalent quantities create ambiguous answers in ${question.id}.`);
  }
  return ranked;
}

function verifyAnswer(question: Question, previous?: Question) {
  if (question.chart || (question.type !== "text" && question.options.some((option) => option.chart))) {
    if (!previous || previous.type === "text" || question.type !== "single" || previous.type !== "single") {
      throw new Error(`Cannot verify graph answer for ${question.id}.`);
    }
    const correctLabel = (q: typeof question) => q.options.find((option) => option.id === q.correct)?.label;
    if (correctLabel(question) !== correctLabel(previous)) throw new Error(`Graph answer changed in ${question.id}.`);
    return;
  }
  if (question.type === "order") {
    const ranked = rankedOptions(question);
    if (/fra (størst til minst|lengst til kortest|tyngst til lettest)/u.test(question.prompt)) ranked.reverse();
    else if (!/fra (minst til størst|kortest til lengst|lettest til tyngst)/u.test(question.prompt)) {
      throw new Error(`Missing sorting direction in ${question.id}.`);
    }
    if (ranked.some((option, i) => option.id !== question.correct[i])) throw new Error(`Incorrect sorting answer in ${question.id}.`);
    return;
  }
  if (question.type === "single" && dimension(question.prompt)) {
    const ranked = rankedOptions(question);
    const expected = question.prompt.includes(" er størst?") ? ranked.at(-1) : question.prompt.includes(" er minst?") ? ranked[0] : undefined;
    if (!expected || question.correct !== expected.id) throw new Error(`Incorrect measurement answer in ${question.id}.`);
    return;
  }
  const answer = question.type === "text" ? question.correct[0]
    : question.options.find((option) => option.id === question.correct)?.label;
  if (!answer || !/^-?\d+(?:[.,]\d+)?$/u.test(answer) ||
    Number(answer.replace(",", ".")) !== solveNumericQuestion(question.prompt).answer) {
    throw new Error(`Incorrect numeric answer in ${question.id}.`);
  }
}

function acceptedNumericAnswers(answer: string, unit: string) {
  if (!/^-?\d+(?:[.,]\d+)?$/u.test(answer)) throw new Error("Free-text answer must be a plain number.");
  const canonical = answer.replace(".", ",");
  const variants = new Set([canonical]);
  const [whole, fraction = ""] = canonical.split(",");
  if (fraction.length < 2) {
    variants.add(`${whole},${fraction.padEnd(1, "0")}`);
    variants.add(`${whole},${fraction.padEnd(2, "0")}`);
  }
  if (unit) for (const value of [...variants]) {
    variants.add(`${value} ${unit}`);
    variants.add(`${value}${unit}`);
  }
  return [...variants];
}

function duplicateIdentity(question: Question) {
  const normalize = (text: string) => text.normalize("NFKC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("nb-NO").replace(",", ".");
  const optionValue = (id: string) => {
    if (question.type === "text") throw new Error("Text questions have no options.");
    const option = question.options.find((option) => option.id === id)!;
    return JSON.stringify([normalize(option.label), option.chart ?? null]);
  };
  const options = question.type === "text" ? [] : question.options.map((option) => optionValue(option.id)).sort();
  const answers = question.type === "text" ? question.correct.map(normalize).sort()
    : question.type === "single" ? [optionValue(question.correct)]
    : question.type === "order" ? question.correct.map(optionValue) : question.correct.map(optionValue).sort();
  return JSON.stringify([question.type, questionFingerprint(question), options, answers]);
}

export function rebuildRecommendationQuestions(bytes: Uint8Array, existing: ReadonlyMap<string, CompleteEntry>) {
  const rows = z.array(rowSchema).min(1).max(2000).parse(parse(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    { columns: true, bom: true, skip_empty_lines: true },
  ));
  if (new Set(rows.map((row) => row.id)).size !== rows.length) throw new Error("Duplicate CSV IDs.");
  const entries = rows.map((row): CompleteEntry => {
    const previous = existing.get(row.id);
    const graph = row.grafikk_status !== "Ikke relevant";
    if (graph && (!previous || (previous.question.prompt !== row.original_sporsmal &&
      previous.question.prompt !== row.foreslatt_sporsmal))) {
      throw new Error(`Missing or mismatched graph source for ${row.id}.`);
    }
    const base = {
      id: row.id, type: row.type, prompt: row.foreslatt_sporsmal, category: row.kategori,
      ...(row.losningsforklaring ? { explanation: row.losningsforklaring } : {}),
      ...(graph && previous?.question.chart ? { chart: previous.question.chart } : {}),
    };
    let question: Question;
    if (row.type === "text") {
      if (row.alternativer.trim() || graph) throw new Error(`Unexpected alternatives or graph in ${row.id}.`);
      question = questionSchema.parse({ ...base, correct: acceptedNumericAnswers(row.fasit_fra_kilde, row.fasit_enhet) });
    } else {
      const previousQuestion = previous?.question;
      const previousOptions = previousQuestion && previousQuestion.type !== "text" ? previousQuestion.options : [];
      const alternatives = row.alternativer.split("|").map((label) => ({
        label: label.trim().replace(/\s*\[riktig\]$/u, ""),
        correct: /\[riktig\]$/u.test(label.trim()),
      }));
      if (new Set(alternatives.map((option) => option.label)).size !== alternatives.length) {
        throw new Error(`Duplicate alternative labels in ${row.id}.`);
      }
      const options = alternatives.map((option, i) => {
        const old = previousOptions.find((item) => item.label === option.label);
        if (graph && !old) throw new Error(`Graph alternative does not match ${row.id}.`);
        return { id: old?.id ?? String(i), label: option.label, ...(graph && old?.chart ? { chart: old.chart } : {}) };
      });
      if (row.type === "single") {
        const marked = alternatives.flatMap((option, i) => option.correct ? [options[i]] : []);
        if (marked.length !== 1 || marked[0].label !== row.fasit_fra_kilde) throw new Error(`Conflicting choice keys in ${row.id}.`);
        question = questionSchema.parse({ ...base, options, correct: marked[0].id });
      } else {
        if (alternatives.some((option) => option.correct)) throw new Error(`Unexpected choice marker in ${row.id}.`);
        const labels = row.fasit_fra_kilde.split(">").map((label) => label.trim());
        const correct = labels.map((label) => {
          const option = options.find((option) => option.label === label);
          if (!option) throw new Error(`Unknown sorting answer in ${row.id}.`);
          return option.id;
        });
        question = questionSchema.parse({ ...base, options, correct });
      }
    }
    const hasGraph = Boolean(question.chart) || (question.type !== "text" && question.options.some((option) => option.chart));
    if (hasGraph !== graph) throw new Error(`Graph data would be lost in ${row.id}.`);
    verifyAnswer(question, previous?.question);
    return {
      id: row.id, category: row.kategori, subcategory: row.underkategori || null,
      level: row["nivå_foreløpig"], question,
      ...(graph && previous?.sourceQuestionId ? { sourceQuestionId: previous.sourceQuestionId } : {}),
    };
  });
  const identities = new Map<string, CompleteEntry>();
  const aliases = new Map<string, string>();
  for (const entry of entries) {
    const identity = duplicateIdentity(entry.question);
    const retained = identities.get(identity);
    if (retained) aliases.set(entry.id, retained.id);
    else identities.set(identity, entry);
  }
  const retained = [...identities.values()];
  const ids = new Set(retained.map((entry) => entry.id));
  for (const entry of retained) if (entry.sourceQuestionId) {
    entry.sourceQuestionId = aliases.get(entry.sourceQuestionId) ?? entry.sourceQuestionId;
    if (!ids.has(entry.sourceQuestionId)) throw new Error(`Missing retained graph source for ${entry.id}.`);
  }
  return {
    entries: retained,
    duplicates: [...aliases].map(([id, retainedId]) => ({ id, retainedId })),
    summary: {
      csvRows: rows.length, retained: retained.length, duplicatesRemoved: aliases.size,
      wordingChanges: rows.filter((row) => row.original_sporsmal !== row.foreslatt_sporsmal).length,
      advisoryReviewRows: rows.filter((row) => row.anbefalt_handtering === "VURDER").length,
      graphsPreserved: retained.filter(({ question }) => question.chart ||
        (question.type !== "text" && question.options.some((option) => option.chart))).length,
      freeTextRowsValidated: rows.filter((row) => row.type === "text").length,
      freeTextAnswers: retained.filter(({ question }) => question.type === "text").length,
    },
  };
}
