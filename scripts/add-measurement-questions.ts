import { db } from "../src/lib/db.ts";
import { questionFingerprint } from "../src/lib/question-selection.ts";
import { generateMeasurementQuestions } from "./measurement-questions.ts";
import { importQuestions } from "./question-import.ts";

const args = process.argv.slice(2);
const expectedHost = args.find((arg) => arg.startsWith("--expected-host="))?.slice("--expected-host=".length);
const dryRun = args.includes("--dry-run");
if (!expectedHost || args.some((arg) => arg !== "--dry-run" && !arg.startsWith("--expected-host="))) {
  throw new Error("Usage: node --env-file=<testing-env> scripts/add-measurement-questions.ts --expected-host=<testing-host> [--dry-run]");
}
if (new URL(process.env.DATABASE_URL ?? "").hostname !== expectedHost) {
  throw new Error("Database host does not match the explicitly approved target.");
}
const entries = generateMeasurementQuestions();
if (new Set(entries.map(({ question }) => questionFingerprint(question))).size !== 40) {
  throw new Error("Measurement bank must contain 40 distinct questions.");
}
const sql = db();
try {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(487361)`;
    const existing = await tx<{ id: string }[]>`SELECT id FROM questions WHERE id = ANY(${entries.map((entry) => entry.id)}::text[])`;
    if (existing.length) throw new Error("Measurement questions already exist. Refusing to overwrite an existing bank.");
    if (!dryRun) await importQuestions(tx, entries);
    console.log(`Validated ${entries.length} mixed-measurement questions: length, weight, volume and time${dryRun ? " (dry run; no changes)" : "; imported"}.`);
  });
} finally {
  await sql.end();
}
