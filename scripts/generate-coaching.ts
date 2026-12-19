import OpenAI from "openai";
import { db } from "../src/lib/db.ts";
import {
  coachingGuidanceSchema, coachingModelSchema, coachingPromptVersion, coachingSkills, defaultCoachingModel,
} from "../src/lib/coaching.ts";
import { generateCoachingGuidance } from "./coaching-generation.ts";

const testingHost = "ep-raspy-lake-bh6f8o7t-pooler.c-10.eu-central-1.aws.neon.tech";
const args = process.argv.slice(2);
const expectedHost = args.find((arg) => arg.startsWith("--expected-host="))?.slice("--expected-host=".length);
const apply = args.includes("--apply");
if (!expectedHost || apply === args.includes("--dry-run") ||
  args.some((arg) => arg !== "--apply" && arg !== "--dry-run" && !arg.startsWith("--expected-host="))) {
  throw new Error("Usage: npm run coaching:generate -- --expected-host=<testing-host> <--dry-run|--apply>");
}
if (expectedHost !== testingHost || new URL(process.env.DATABASE_URL ?? "").hostname !== testingHost) {
  throw new Error("Coaching generation is restricted to the approved testing database.");
}
if (apply && !process.env.OPENAI_KEY) throw new Error("Set the server-only OPENAI_KEY before generating guidance.");
const model = coachingModelSchema.parse(process.env.OPENAI_COACHING_MODEL ?? defaultCoachingModel);
const sql = db();
try {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(487362)`;
    const existing = await tx<{ skill_id: string; tip: string; practice: string }[]>`
      SELECT skill_id, tip, practice FROM coaching_guidance WHERE model = ${model} AND prompt_version = ${coachingPromptVersion}
    `;
    for (const row of existing) coachingGuidanceSchema.parse({ skillId: row.skill_id, tip: row.tip, practice: row.practice });
    const missing = coachingSkills.filter((skill) => !existing.some((row) => row.skill_id === skill.id)).map((skill) => skill.id);
    if (!apply || !missing.length) {
      console.log(JSON.stringify({ model, cachedSkills: existing.length, missingSkills: missing.length, apiCalled: false, dryRun: !apply }));
      return;
    }
    const client = new OpenAI({
      apiKey: process.env.OPENAI_KEY, baseURL: "https://api.openai.com/v1", timeout: 60000, maxRetries: 1,
    });
    const guidance = await generateCoachingGuidance(client, model, missing);
    await tx`INSERT INTO coaching_guidance ${tx(guidance.map((item) => ({
      skill_id: item.skillId, model, prompt_version: coachingPromptVersion, tip: item.tip, practice: item.practice,
    })), "skill_id", "model", "prompt_version", "tip", "practice")}`;
    console.log(JSON.stringify({ model, generatedSkills: guidance.length, cachedSkills: existing.length + guidance.length, apiCalled: true }));
  });
} catch (error) {
  if (!(error instanceof OpenAI.APIError)) throw error;
  console.error("OpenAI-guidance generation failed; no new guidance was saved.", {
    status: error.status, code: error.code, requestId: error.requestID,
  });
  process.exitCode = 1;
} finally {
  await sql.end();
}
