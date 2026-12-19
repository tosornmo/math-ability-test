import { spawnSync } from "node:child_process";
import OpenAI from "openai";
import { z } from "zod";
import { expect, it, vi } from "vitest";
import { generateCoachingGuidance } from "../scripts/coaching-generation";

const guidance = {
  skillId: "arithmetic", tip: "Finn ut hvilken regneart som passer før du regner.",
  practice: "Forklar et regnesteg med egne ord og kontroller løsningen på en annen måte.",
};
function client(response: { guidance: unknown[] } | null, status = "completed") {
  const requests: unknown[] = [];
  const fetchMock = vi.fn<typeof fetch>(async (_input, options) => {
    requests.push(JSON.parse(String(options?.body)));
    return new Response(JSON.stringify({
      id: "resp_test", object: "response", created_at: 1, model: "test-model", status,
      output: [{
        type: "message", id: "msg_test", role: "assistant", status: "completed",
        content: response ? [{ type: "output_text", text: JSON.stringify(response), annotations: [] }]
          : [{ type: "refusal", refusal: "Cannot provide guidance." }],
      }],
    }), { headers: { "content-type": "application/json" } });
  });
  return { requests, openai: new OpenAI({ apiKey: "not-a-real-key", fetch: fetchMock, maxRetries: 0 }) };
}

it("sends only curated generic skills with storage and tools disabled", async () => {
  const { openai, requests } = client({ guidance: [guidance] });
  expect(await generateCoachingGuidance(openai, "test-model", ["arithmetic"])).toEqual([guidance]);
  const body = z.object({
    input: z.string(), store: z.boolean(), tools: z.array(z.unknown()),
    text: z.object({ format: z.object({ type: z.string(), strict: z.boolean() }) }),
  }).passthrough().parse(requests[0]);
  expect(JSON.parse(body.input)).toEqual({ topics: [{ id: "arithmetic", label: "De fire regneartene" }] });
  expect(body.store).toBe(false);
  expect(body.tools).toEqual([]);
  expect(body.text.format).toMatchObject({ type: "json_schema", strict: true });
  for (const key of ["user", "metadata", "safety_identifier", "previous_response_id"]) expect(body).not.toHaveProperty(key);
});

it.each([
  [{ guidance: [] }, ["arithmetic"]],
  [{ guidance: [guidance, guidance] }, ["arithmetic", "percent"]],
  [{ guidance: [{ ...guidance, skillId: "percent" }] }, ["arithmetic"]],
] as const)("rejects missing, duplicate or unrequested skills", async (response, skills) => {
  const { openai } = client({ guidance: [...response.guidance] });
  await expect(generateCoachingGuidance(openai, "test-model", [...skills])).rejects.toThrow();
});

it("rejects refusal, incomplete responses, overlong guidance and external links", async () => {
  await expect(generateCoachingGuidance(client(null).openai, "test-model", ["arithmetic"])).rejects.toThrow("refused");
  await expect(generateCoachingGuidance(client({ guidance: [guidance] }, "incomplete").openai, "test-model", ["arithmetic"])).rejects.toThrow("incomplete");
  await expect(generateCoachingGuidance(client({ guidance: [{ ...guidance, tip: "a".repeat(161) }] }).openai, "test-model", ["arithmetic"])).rejects.toThrow();
  await expect(generateCoachingGuidance(client({ guidance: [{ ...guidance, tip: "Besøk https://example.com nå." }] }).openai, "test-model", ["arithmetic"])).rejects.toThrow("markup or links");
});

it("refuses an unapproved database before contacting OpenAI", () => {
  const result = spawnSync(process.execPath, [
    "scripts/generate-coaching.ts", "--expected-host=production.example.com", "--apply",
  ], {
    env: { ...process.env, DATABASE_URL: "postgres://owner:unused@production.example.com/test", OPENAI_KEY: "not-a-real-key" },
    encoding: "utf8",
  });
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("restricted to the approved testing database");
});
