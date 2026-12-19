import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { db } from "../src/lib/db.ts";
import { loadQuestionCandidates } from "../src/lib/question-bank.ts";
import { importQuestions } from "./question-import.ts";
import { rebuildRecommendationQuestions } from "./recommendation-questions.ts";

const testingHost = "ep-raspy-lake-bh6f8o7t-pooler.c-10.eu-central-1.aws.neon.tech";
const [path, ...args] = process.argv.slice(2);
const expectedHost = args.find((arg) => arg.startsWith("--expected-host="))?.slice("--expected-host=".length);
const apply = args.includes("--apply");
if (!path || !expectedHost || (apply === args.includes("--dry-run")) ||
  args.some((arg) => arg !== "--apply" && arg !== "--dry-run" && !arg.startsWith("--expected-host="))) {
  throw new Error("Usage: node --env-file=.env.local scripts/rebuild-recommendation-bank.ts <csv> --expected-host=<testing-host> <--dry-run|--apply>");
}
if (expectedHost !== testingHost || new URL(process.env.DATABASE_URL ?? "").hostname !== testingHost) {
  throw new Error("Bank replacement is restricted to the approved testing database.");
}
const bytes = await readFile(path);
const sql = db();
try {
  const summary = await sql.begin(`isolation level repeatable read${apply ? "" : " read only"}`, async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(487361)`;
    const current = await loadQuestionCandidates(tx);
    const sources = await tx<{ question_id: string; source_question_id: string }[]>`SELECT * FROM question_graph_sources`;
    const sourceIds = new Map(sources.map((source) => [source.question_id, source.source_question_id]));
    const existing = new Map(current.map((candidate) => [candidate.question.id, {
      id: candidate.question.id, category: candidate.category_name,
      subcategory: candidate.subcategory_name, level: candidate.provisional_level,
      question: candidate.question, sourceQuestionId: sourceIds.get(candidate.question.id),
    }]));
    const rebuilt = rebuildRecommendationQuestions(bytes, existing);
    if (!apply) return { ...rebuilt.summary, applied: false };
    const attemptState = () => tx`SELECT
      (SELECT md5(coalesce(string_agg(md5(to_jsonb(a)::text), '' ORDER BY a.id), '')) FROM attempts a) AS attempts,
      (SELECT md5(coalesce(string_agg(md5(to_jsonb(q)::text), '' ORDER BY q.attempt_id, q.position), '')) FROM attempt_questions q) AS questions`;
    const before = await attemptState();
    await tx`DELETE FROM question_graph_sources`;
    await tx`DELETE FROM questions`;
    await tx`DELETE FROM question_subcategories`;
    await tx`DELETE FROM question_categories`;
    const ordered = [...rebuilt.entries.filter((entry) => !entry.sourceQuestionId), ...rebuilt.entries.filter((entry) => entry.sourceQuestionId)];
    await importQuestions(tx, ordered);
    const [{ count }] = await tx<{ count: number }[]>`SELECT count(*)::int AS count FROM questions WHERE active AND NOT requires_options`;
    if (count !== rebuilt.entries.length) throw new Error("Rebuilt question count differs from the validated bank.");
    const expected = new Map(rebuilt.entries.map((entry) => [entry.id, entry]));
    const stored = await loadQuestionCandidates(tx);
    if (stored.length !== expected.size || stored.some((candidate) => {
      const entry = expected.get(candidate.question.id);
      return !entry || !isDeepStrictEqual(candidate.question, entry.question) ||
        candidate.category_name !== entry.category || candidate.subcategory_name !== entry.subcategory ||
        candidate.provisional_level !== entry.level;
    })) throw new Error("Stored questions, alternatives, charts or keys differ from the validated bank.");
    const storedSources = await tx<{ question_id: string; source_question_id: string }[]>`SELECT * FROM question_graph_sources`;
    if (storedSources.length !== rebuilt.entries.filter((entry) => entry.sourceQuestionId).length ||
      storedSources.some((source) => expected.get(source.question_id)?.sourceQuestionId !== source.source_question_id)) {
      throw new Error("Graph provenance differs from the validated bank.");
    }
    if (!isDeepStrictEqual(before, await attemptState())) throw new Error("Existing attempts changed; rolling back replacement.");
    return { ...rebuilt.summary, applied: true, existingAttemptsUnchanged: true };
  });
  console.log(JSON.stringify(summary, null, 2));
} finally {
  await sql.end();
}
