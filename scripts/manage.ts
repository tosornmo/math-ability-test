import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { z } from "zod";
import { db } from "../src/lib/db.ts";
import { hashToken, newToken } from "../src/lib/password.ts";
import { importQuestions, parseCsv, parseJson } from "./question-import.ts";

const sql = db();
const [command, argument] = process.argv.slice(2);
try {
  if (command === "migrate") {
    const migrations = await Promise.all(["001_initial", "002_relational_questions", "003_attempt_statistics", "004_question_charts", "005_coaching_guidance", "006_practice_attempts", "007_practice_prompt_snapshot"].map(async (name) => {
      const schema = await readFile(new URL(`../db/${name}.sql`, import.meta.url), "utf8");
      return { name, schema, checksum: createHash("sha256").update(schema).digest("hex") };
    }));
    await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(487361)`;
      await tx`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`;
      for (const migration of migrations) {
        const [existing] = await tx`SELECT checksum FROM schema_migrations WHERE name = ${migration.name}`;
        if (existing && existing.checksum !== migration.checksum) throw new Error(`Migration ${migration.name} changed after application. Add a new migration instead.`);
        if (!existing) {
          await tx.unsafe(migration.schema);
          await tx`INSERT INTO schema_migrations (name, checksum) VALUES (${migration.name}, ${migration.checksum})`;
        }
      }
    });
    console.log("Database schema is up to date.");
  } else if (command === "import") {
    if (!argument || !/\.(csv|json)$/i.test(argument)) throw new Error("Usage: npm run questions:import -- path/to/questions.{csv,json}");
    const file = await readFile(argument);
    const questions = /\.csv$/i.test(argument) ? parseCsv(file) : parseJson(file.toString("utf8"));
    await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(487361)`;
      await importQuestions(tx, questions);
    });
    const pending = questions.filter((question) => question.sourceAnswerIndex !== undefined).length;
    console.log(`Imported ${questions.length} questions (${pending} inactive pending options). Existing attempts retain their original question snapshots.`);
  } else if (command === "invite") {
    const email = z.email().max(254).parse(argument).toLowerCase();
    const appUrl = z.url().parse(process.env.APP_URL);
    const url = new URL("/login", appUrl);
    const token = newToken();
    await sql`INSERT INTO invitations (token_hash, email, expires_at) VALUES (${hashToken(token)}, ${email}, now() + interval '7 days')`;
    url.searchParams.set("invite", token);
    console.log("Share this single-use invitation privately. Expires in seven days:");
    console.log(url.toString());
  } else {
    throw new Error("Expected migrate, import <file.csv|file.json>, or invite <email>.");
  }
} finally {
  await sql.end();
}
