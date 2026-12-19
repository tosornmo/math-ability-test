import { db } from "../src/lib/db.ts";
import { questionSchema } from "../src/lib/questions.ts";
import { questionFingerprint } from "../src/lib/question-selection.ts";
import { mixLengthUnits, originalLengthPrompt } from "./mixed-length-questions.ts";

const args = process.argv.slice(2);
const expectedHost = args.find((arg) => arg.startsWith("--expected-host="))?.slice("--expected-host=".length);
const dryRun = args.includes("--dry-run");
if (!expectedHost || args.some((arg) => arg !== "--dry-run" && !arg.startsWith("--expected-host="))) {
  throw new Error("Usage: node --env-file=<testing-env> scripts/mix-length-questions.ts --expected-host=<testing-host> [--dry-run]");
}
if (new URL(process.env.DATABASE_URL ?? "").hostname !== expectedHost) {
  throw new Error("Database host does not match the explicitly approved target.");
}
const sql = db();
try {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(487361)`;
    const rows = await tx<{ id: string; data: unknown }[]>`
      SELECT q.id, jsonb_strip_nulls(jsonb_build_object(
        'id', q.id, 'type', q.type, 'prompt', q.prompt, 'category', q.category_name,
        'explanation', q.explanation,
        'options', (SELECT jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label) ORDER BY o.position)
          FROM question_options o WHERE o.question_id = q.id),
        'correct', (SELECT jsonb_agg(o.id ORDER BY o.correct_position)
          FROM question_options o WHERE o.question_id = q.id)
      )) AS data FROM questions q
      WHERE q.type = 'order' AND q.prompt = ${originalLengthPrompt} FOR UPDATE
    `;
    if (rows.length !== 100) throw new Error(`Expected 100 original length questions; found ${rows.length}. Refusing a partial or repeated update.`);
    const changes = rows.map((row) => {
      const original = questionSchema.parse(row.data);
      if (original.type !== "order") throw new Error(`Expected sorting question ${row.id}.`);
      return { original, updated: questionSchema.parse(mixLengthUnits(original)) };
    });
    if (new Set(changes.map(({ original }) => questionFingerprint(original))).size !==
      new Set(changes.map(({ updated }) => questionFingerprint(updated))).size) {
      throw new Error("Unit conversion changed the number of distinct length questions.");
    }
    if (!dryRun) {
      for (const { original, updated } of changes) {
        if (updated.type !== "order") throw new Error("Converted question must remain a sorting question.");
        await tx`UPDATE questions SET prompt = ${updated.prompt}, explanation = ${updated.explanation ?? null}, updated_at = now()
          WHERE id = ${updated.id}`;
        for (const option of updated.options) {
          const previous = original.options.find((item) => item.id === option.id)!;
          const changed = await tx`UPDATE question_options SET label = ${option.label}
            WHERE question_id = ${updated.id} AND id = ${option.id} AND label = ${previous.label} RETURNING id`;
          if (changed.length !== 1) throw new Error(`Option changed concurrently in ${updated.id}.`);
        }
      }
    }
    console.log(`Validated ${changes.length} mixed-unit length questions${dryRun ? " (dry run; no changes)" : "; updated in place"}. Quantities, option IDs, answer order and existing attempts are unchanged.`);
  });
} finally {
  await sql.end();
}
