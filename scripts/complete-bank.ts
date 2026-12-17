import { readFile } from "node:fs/promises";
import { db } from "../src/lib/db.ts";
import { auditAndComplete } from "./complete-questions.ts";
import { importQuestions, parseCsv, parseJson } from "./question-import.ts";

const path = process.argv[2];
const dryRun = process.argv[3] === "--dry-run";
if (!path || (process.argv[3] && !dryRun) || process.argv.length > 4) {
  throw new Error("Usage: npm run questions:complete -- path/to/questions.csv [--dry-run]");
}
const entries = parseCsv(await readFile(path));
const audit = auditAndComplete(entries);
const sql = db();
const rollback = new Error("Dry run rollback");
try {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(487361)`;
    const ids = entries.map((entry) => entry.id);
    const questions = await tx<{
      id: string; prompt: string; type: string; category_name: string; subcategory_name: string | null;
      provisional_level: number | null; requires_options: boolean; active: boolean; source_answer_index: number | null;
    }[]>`
      SELECT q.id, q.prompt, q.type, q.category_name, q.subcategory_name, q.provisional_level,
        q.requires_options, q.active, p.source_answer_index
      FROM questions q LEFT JOIN question_pending_choice_keys p ON p.question_id = q.id
      WHERE q.id = ANY(${ids}::text[]) FOR UPDATE OF q
    `;
    const options = await tx<{ question_id: string; id: string; label: string; position: number; correct_position: number | null; is_correct: boolean }[]>`
      SELECT question_id, id, label, position, correct_position, is_correct
      FROM question_options WHERE question_id = ANY(${ids}::text[]) ORDER BY position
    `;
    const answers = await tx<{ question_id: string; position: number; answer: string }[]>`
      SELECT question_id, position, answer FROM question_text_answers WHERE question_id = ANY(${ids}::text[]) ORDER BY position
    `;
    const byId = new Map(questions.map((question) => [question.id, question]));
    for (const entry of entries) {
      const actual = byId.get(entry.id);
      const question = entry.question;
      if (!actual || actual.prompt !== question.prompt || actual.type !== question.type ||
        actual.category_name !== entry.category || actual.subcategory_name !== entry.subcategory ||
        actual.provisional_level !== entry.level) throw new Error(`Database question ${entry.id} differs from CSV.`);
      const storedOptions = options.filter((option) => option.question_id === entry.id);
      const storedAnswers = answers.filter((answer) => answer.question_id === entry.id);
      if (entry.sourceAnswerIndex !== undefined) {
        if (!actual.requires_options || actual.active || actual.source_answer_index !== entry.sourceAnswerIndex ||
          storedOptions.length || storedAnswers.length) throw new Error(`Pending question ${entry.id} has been modified.`);
      } else if (question.type === "text") {
        if (actual.requires_options || actual.source_answer_index !== null || storedOptions.length ||
          storedAnswers.length !== question.correct.length || storedAnswers.some((row, i) => row.position !== i || row.answer !== question.correct[i])) {
          throw new Error(`Numeric answer ${entry.id} differs from CSV.`);
        }
      } else if (question.type === "order") {
        if (actual.requires_options || actual.source_answer_index !== null || storedAnswers.length ||
          storedOptions.length !== question.options.length || storedOptions.some((row, i) =>
            row.position !== i || row.id !== question.options[i].id || row.label !== question.options[i].label ||
            row.correct_position !== question.correct.indexOf(row.id) || row.is_correct)) {
          throw new Error(`Sorting answer ${entry.id} differs from CSV.`);
        }
      } else {
        throw new Error(`Unexpected question type for ${entry.id}.`);
      }
    }
    await importQuestions(tx, parseJson(JSON.stringify(audit.completed)));
    const completedIds = audit.completed.map((question) => question.id);
    const activated = await tx`
      UPDATE questions SET active = true WHERE id = ANY(${completedIds}::text[]) AND NOT requires_options RETURNING id
    `;
    if (activated.length !== completedIds.length) throw new Error("Could not activate every completed question.");
    if (dryRun) throw rollback;
  });
  console.log(`Audited ${audit.numeric} numeric and ${audit.order} sorting keys; generated and enabled ${audit.completed.length} multiple-choice questions.`);
} catch (error) {
  if (error !== rollback) throw error;
  console.log(`Audited ${audit.numeric} numeric and ${audit.order} sorting keys; generated ${audit.completed.length} multiple-choice questions (dry run; no changes saved).`);
} finally {
  await sql.end();
}
