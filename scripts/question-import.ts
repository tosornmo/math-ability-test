import { parse } from "csv-parse/sync";
import type { TransactionSql } from "postgres";
import { z } from "zod";
import { bankSchema, questionSchema, type Question } from "../src/lib/questions.ts";

export type Entry = {
  id: string;
  category: string;
  subcategory: string | null;
  level: number | null;
  sourceQuestionId?: string;
} & ({ question: Question; sourceAnswerIndex?: never } | {
  question: { id: string; type: "single"; prompt: string; category: string };
  sourceAnswerIndex: number;
});

const rowSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]+$/).max(100),
  area: z.string().min(1).max(100),
  subcategory: z.string().min(1).max(100),
  provisional_level: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().max(2147483647)),
  question_type: z.enum(["multiple_choice", "numeric_input", "sort"]),
  prompt: z.string().min(1).max(10000),
  answer: z.string().min(1),
}).strict();

function decodeCsv(bytes: Uint8Array): string {
  const output: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i];
    if (byte >= 0xc2 && byte <= 0xf4) {
      const length = byte < 0xe0 ? 2 : byte < 0xf0 ? 3 : 4;
      output.push(...bytes.slice(i, i + length));
      i += length - 1;
    } else if (byte === 0x8c) {
      output.push(0xc3, 0xa5);
    } else if (byte === 0xbf) {
      output.push(0xc3, 0xb8);
    } else {
      output.push(byte);
    }
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(output));
}

export function parseCsv(bytes: Uint8Array): Entry[] {
  const rows: unknown = parse(decodeCsv(bytes), { columns: true, skip_empty_lines: true, bom: true });
  const parsed = z.array(rowSchema).min(1).max(2000).parse(rows);
  const entries = parsed.map((row): Entry => {
    const common = { id: row.id, category: row.area, subcategory: row.subcategory, level: row.provisional_level };
    const base = { id: row.id, prompt: row.prompt, category: row.area };
    if (row.question_type === "multiple_choice") {
      const sourceAnswerIndex = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().min(0).max(49)).parse(row.answer);
      return { ...common, question: { ...base, type: "single" }, sourceAnswerIndex };
    }
    if (row.question_type === "numeric_input") {
      return { ...common, question: questionSchema.parse({ ...base, type: "text", correct: [row.answer] }) };
    }
    if (!/^\['[^'\\]*'(?:, '[^'\\]*')+\]$/u.test(row.answer)) {
      throw new Error(`Invalid sort answers for ${row.id}.`);
    }
    const labels = Array.from(row.answer.matchAll(/'([^']*)'/gu), (match) => match[1]);
    if (new Set(labels).size !== labels.length) throw new Error(`Duplicate sort answers for ${row.id}.`);
    const options = labels.map((label, index) => ({ id: String(index), label }));
    return {
      ...common,
      question: questionSchema.parse({ ...base, type: "order", options: [...options].reverse(), correct: options.map((option) => option.id) }),
    };
  });
  if (new Set(entries.map((entry) => entry.id)).size !== entries.length) throw new Error("Duplicate question IDs.");
  return entries;
}

export function parseJson(text: string): Entry[] {
  return bankSchema.parse(JSON.parse(text)).map((question) => ({
    id: question.id, category: question.category, subcategory: null, level: null, question,
  }));
}

export async function importQuestions(tx: TransactionSql, entries: Entry[]) {
  const ids = entries.map((entry) => entry.id);
  const pendingIds = entries.filter((entry) => entry.sourceAnswerIndex !== undefined).map((entry) => entry.id);
  if (pendingIds.length) {
    const completed = await tx<{ id: string }[]>`
      SELECT id FROM questions WHERE id = ANY(${pendingIds}::text[]) AND NOT requires_options
    `;
    if (completed.length) throw new Error(`CSV would replace completed questions: ${completed.map((row) => row.id).join(", ")}`);
  }
  const categories = [...new Set(entries.map((entry) => entry.category))].map((name) => ({ name }));
  await tx`INSERT INTO question_categories ${tx(categories, "name")} ON CONFLICT DO NOTHING`;
  const subcategories = [...new Map(entries.filter((entry) => entry.subcategory !== null)
    .map((entry) => [JSON.stringify([entry.category, entry.subcategory]), { category_name: entry.category, name: entry.subcategory }])).values()];
  if (subcategories.length) await tx`INSERT INTO question_subcategories ${tx(subcategories, "category_name", "name")} ON CONFLICT DO NOTHING`;

  const questions = entries.map((entry) => ({
    id: entry.id, prompt: entry.question.prompt, type: entry.question.type,
    category_name: entry.category, subcategory_name: entry.subcategory, provisional_level: entry.level,
    explanation: "explanation" in entry.question ? entry.question.explanation ?? null : null,
    requires_options: entry.sourceAnswerIndex !== undefined, active: entry.sourceAnswerIndex === undefined,
  }));
  await tx`INSERT INTO questions ${tx(questions, "id", "prompt", "type", "category_name", "subcategory_name", "provisional_level", "explanation", "requires_options", "active")}
    ON CONFLICT (id) DO UPDATE SET prompt = excluded.prompt, type = excluded.type,
      category_name = excluded.category_name,
      subcategory_name = CASE WHEN excluded.category_name = questions.category_name
        THEN COALESCE(excluded.subcategory_name, questions.subcategory_name) ELSE excluded.subcategory_name END,
      provisional_level = COALESCE(excluded.provisional_level, questions.provisional_level), explanation = excluded.explanation,
      requires_options = excluded.requires_options,
      active = CASE WHEN excluded.requires_options THEN false ELSE questions.active END, updated_at = now()`;

  await tx`DELETE FROM question_options WHERE question_id = ANY(${ids}::text[])`;
  await tx`DELETE FROM question_charts WHERE question_id = ANY(${ids}::text[])`;
  await tx`DELETE FROM question_graph_sources WHERE question_id = ANY(${ids}::text[])`;
  await tx`DELETE FROM question_text_answers WHERE question_id = ANY(${ids}::text[])`;
  await tx`DELETE FROM question_pending_choice_keys WHERE question_id = ANY(${ids}::text[])`;
  const options: { question_id: string; id: string; label: string; position: number; is_correct: boolean; correct_position: number | null }[] = [];
  const answers: { question_id: string; position: number; answer: string }[] = [];
  const pending: { question_id: string; source_answer_index: number }[] = [];
  for (const entry of entries) {
    if (entry.sourceAnswerIndex !== undefined) {
      pending.push({ question_id: entry.id, source_answer_index: entry.sourceAnswerIndex });
      continue;
    }
    const question = entry.question;
    if (question.type === "text") {
      question.correct.forEach((answer, position) => answers.push({ question_id: entry.id, position, answer }));
    } else {
      question.options.forEach((option, position) => {
        const isCorrect = question.type === "single" ? question.correct === option.id
          : question.type === "multiple" ? question.correct.includes(option.id) : false;
        options.push({ question_id: entry.id, id: option.id, label: option.label, position, is_correct: isCorrect,
          correct_position: question.type === "order" ? question.correct.indexOf(option.id) : null });
      });
    }
  }
  if (options.length) await tx`INSERT INTO question_options ${tx(options, "question_id", "id", "label", "position", "is_correct", "correct_position")}`;
  if (answers.length) await tx`INSERT INTO question_text_answers ${tx(answers, "question_id", "position", "answer")}`;
  if (pending.length) await tx`INSERT INTO question_pending_choice_keys ${tx(pending, "question_id", "source_answer_index")}`;
  for (const entry of entries) {
    const question = entry.question;
    const charts = [
      ...("chart" in question && question.chart ? [{ optionId: null, chart: question.chart }] : []),
      ...("options" in question ? question.options.flatMap((option) =>
        option.chart ? [{ optionId: option.id, chart: option.chart }] : []) : []),
    ];
    for (const { optionId, chart } of charts) {
      const [row] = await tx<{ id: string }[]>`
        INSERT INTO question_charts (question_id, option_id, kind, title, unit)
        VALUES (${entry.id}, ${optionId}, ${chart.kind}, ${chart.title}, ${chart.unit}) RETURNING id
      `;
      const categories = chart.categories.map((label, position) => ({ chart_id: row.id, position, label }));
      const series = chart.series.map(({ name }, position) => ({ chart_id: row.id, position, name }));
      const values = chart.series.flatMap((series, seriesPosition) => series.values.map((value, categoryPosition) => ({
        chart_id: row.id, series_position: seriesPosition, category_position: categoryPosition, value,
      })));
      await tx`INSERT INTO question_chart_categories ${tx(categories, "chart_id", "position", "label")}`;
      await tx`INSERT INTO question_chart_series ${tx(series, "chart_id", "position", "name")}`;
      await tx`INSERT INTO question_chart_values ${tx(values, "chart_id", "series_position", "category_position", "value")}`;
    }
    if (entry.sourceQuestionId) {
      await tx`INSERT INTO question_graph_sources (question_id, source_question_id) VALUES (${entry.id}, ${entry.sourceQuestionId})`;
    }
  }
}
