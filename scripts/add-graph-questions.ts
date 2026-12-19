import { db } from "../src/lib/db.ts";
import { questionFingerprint } from "../src/lib/question-selection.ts";
import { generateGraphQuestions, type GraphSource } from "./graph-questions.ts";
import { importQuestions } from "./question-import.ts";

const args = process.argv.slice(2);
const expectedHost = args.find((arg) => arg.startsWith("--expected-host="))?.slice("--expected-host=".length);
const dryRun = args.includes("--dry-run");
if (!expectedHost || args.some((arg) => arg !== "--dry-run" && !arg.startsWith("--expected-host="))) {
  throw new Error("Usage: node --env-file=<testing-env> scripts/add-graph-questions.ts --expected-host=<testing-host> [--dry-run]");
}
if (new URL(process.env.DATABASE_URL ?? "").hostname !== expectedHost) {
  throw new Error("Database host does not match the explicitly approved target.");
}
const sql = db();
try {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(487361)`;
    const sources = await tx<GraphSource[]>`
      SELECT q.id, q.provisional_level, jsonb_agg(o.label ORDER BY o.correct_position) AS labels
      FROM questions q JOIN question_options o ON o.question_id = q.id
      WHERE q.type = 'order' AND q.active AND q.prompt LIKE '%(poeng)%'
      GROUP BY q.id ORDER BY q.id
    `;
    const entries = generateGraphQuestions(sources);
    const questions = entries.map((entry) => {
      if (entry.sourceAnswerIndex !== undefined) throw new Error("Graph questions must have complete answers.");
      return entry.question;
    });
    if (new Set(questions.map(questionFingerprint)).size !== 250) throw new Error("Graph bank must contain 250 distinct questions.");
    const existing = await tx<{ id: string }[]>`SELECT id FROM questions WHERE id = ANY(${entries.map((entry) => entry.id)}::text[])`;
    if (existing.length) throw new Error("Graph questions already exist. Refusing to overwrite an existing bank.");
    if (!dryRun) await importQuestions(tx, entries);
    console.log(`Validated ${entries.length} unique graph questions: 150 numerical alternatives, 100 graph alternatives${dryRun ? " (dry run; no changes)" : "; imported"}.`);
  });
} finally {
  await sql.end();
}
