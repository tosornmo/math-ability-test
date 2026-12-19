import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { rebuildRecommendationQuestions } from "../scripts/recommendation-questions";
import { isCorrect, type Question } from "../src/lib/questions";

const columns = [
  "id", "kategori", "underkategori", "nivå_foreløpig", "type", "original_sporsmal",
  "foreslatt_sporsmal", "alternativer", "fasit_fra_kilde", "fasit_enhet",
  "losningsforklaring", "grafikk_status", "anbefalt_handtering",
];
const prompt = "Et lager har 40 varer, og 7 blir solgt. Hvor mange er igjen?";
function row(values: Record<string, string> = {}) {
  return {
    id: "q1", kategori: "Tall", underkategori: "Regning", "nivå_foreløpig": "1",
    type: "text", original_sporsmal: prompt, foreslatt_sporsmal: prompt,
    alternativer: "", fasit_fra_kilde: "33", fasit_enhet: "",
    losningsforklaring: "40 - 7 = 33", grafikk_status: "Ikke relevant",
    anbefalt_handtering: "BEHOLD OG KONTROLLER", ...values,
  };
}
function csv(rows: ReturnType<typeof row>[]) {
  return Buffer.from("\uFEFF" + [columns, ...rows.map((r) => columns.map((key) => r[key as keyof typeof r]))]
    .map((fields) => fields.map((value) => `"${value.replace(/"/g, '""')}"`).join(",")).join("\n"));
}
const rebuild = (rows: ReturnType<typeof row>[]) => rebuildRecommendationQuestions(csv(rows), new Map());
const choice = {
  type: "single", alternativer: "33 [riktig] | 47 | 40 | 7",
};
const order = {
  type: "order", original_sporsmal: "Sorter disse verdiene fra minst til størst (poeng).",
  foreslatt_sporsmal: "Sorter disse verdiene fra minst til størst (poeng).",
  alternativer: "40 poeng | 30 poeng | 20 poeng | 10 poeng",
  fasit_fra_kilde: "10 poeng > 20 poeng > 30 poeng > 40 poeng",
};

describe("recommendation bank rebuild", () => {
  it("uses the proposed prompt, metadata, explanation and numeric/unit answer variants", () => {
    const proposed = "En tur er 8 km. Hvor mange meter er det?";
    const { entries } = rebuild([row({
      foreslatt_sporsmal: proposed, fasit_fra_kilde: "8000", fasit_enhet: "m",
      losningsforklaring: "8 x 1000 = 8000 m", anbefalt_handtering: "VURDER",
    })]);
    expect(entries[0]).toMatchObject({ subcategory: "Regning", level: 1, question: {
      prompt: proposed, explanation: "8 x 1000 = 8000 m",
    } });
    for (const answer of ["8000", "8000,0", "8000.00", "8000 m", "8000,00m"]) {
      expect(isCorrect(entries[0].question, answer)).toBe(true);
    }
    expect(isCorrect(entries[0].question, "8001")).toBe(false);
  });

  it("treats the CSV arrow chain as a sequence and verifies mixed-unit direction", () => {
    const descending = "Sorter lengdene fra lengst til kortest.";
    const result = rebuild([row(order), row({
      id: "length", type: "order", original_sporsmal: descending, foreslatt_sporsmal: descending,
      alternativer: "90 cm | 0,7 m | 8 dm | 600 mm",
      fasit_fra_kilde: "90 cm > 8 dm > 0,7 m > 600 mm",
    })]);
    expect(result.entries[0].question.correct).toEqual(["3", "2", "1", "0"]);
    expect(result.entries[1].question.correct).toEqual(["0", "2", "1", "3"]);
    expect(() => rebuild([row({ ...order, fasit_fra_kilde: "40 poeng > 30 poeng > 20 poeng > 10 poeng" })])).toThrow("Incorrect sorting");
    expect(() => rebuild([row({
      type: "order", original_sporsmal: descending, foreslatt_sporsmal: descending,
      alternativer: "90 cm | 0,9 m", fasit_fra_kilde: "90 cm > 0,9 m",
    })])).toThrow("Equivalent quantities");
  });

  it("removes verified same-type duplicates, not other answer types or distinct sorting values", () => {
    const result = rebuild([
      row({ ...choice, id: "single1" }),
      row({ ...choice, id: "single2", alternativer: "47 | 7 | 33 [riktig] | 40", "nivå_foreløpig": "5" }),
      row({ ...choice, id: "different-options", alternativer: "33 [riktig] | 34 | 40 | 7" }),
      row({ id: "text" }),
      row({ ...order, id: "sort1" }),
      row({ ...order, id: "sort2", alternativer: "45 poeng | 30 poeng | 20 poeng | 10 poeng",
        fasit_fra_kilde: "10 poeng > 20 poeng > 30 poeng > 45 poeng" }),
    ]);
    expect(result.entries.map((entry) => entry.id)).toEqual(["single1", "different-options", "text", "sort1", "sort2"]);
    expect(result.duplicates).toEqual([{ id: "single2", retainedId: "single1" }]);
  });

  it("preserves prompt and alternative graphs, stable option IDs and source links", () => {
    const chart = {
      kind: "bar" as const, title: "Poeng", unit: "poeng", categories: ["A", "B"],
      series: [{ name: "Runde", values: [10, 20] }],
    };
    const graphQuestion: Question = {
      id: "graph", type: "single", category: "Tall", prompt: "Velg riktig diagram.",
      options: [{ id: "a", label: "Diagram 1", chart }, {
        id: "b", label: "Diagram 2", chart: { ...chart, series: [{ name: "Runde", values: [20, 10] }] },
      }], correct: "a",
    };
    const promptGraph: Question = {
      id: "total", type: "single", category: "Tall", prompt: "Hva er summen?", chart,
      options: [{ id: "yes", label: "30" }, { id: "no", label: "40" }], correct: "yes",
    };
    const existing = new Map([graphQuestion, promptGraph].map((question) => [question.id, {
      id: question.id, category: "Tall", subcategory: "Regning", level: 1, question, sourceQuestionId: "source",
    }] as const));
    const graphRow = row({
      id: "graph", type: "single", original_sporsmal: graphQuestion.prompt,
      foreslatt_sporsmal: "Hvilket diagram er riktig?", alternativer: "Diagram 2 | Diagram 1 [riktig]",
      fasit_fra_kilde: "Diagram 1", grafikk_status: "Eksisterende graf kan beholdes", anbefalt_handtering: "REVIDER",
    });
    const totalRow = row({
      id: "total", type: "single", original_sporsmal: promptGraph.prompt, foreslatt_sporsmal: promptGraph.prompt,
      alternativer: "30 [riktig] | 40", fasit_fra_kilde: "30", grafikk_status: "Eksisterende graf kan beholdes",
    });
    const result = rebuildRecommendationQuestions(csv([
      row({ ...order, id: "source-first" }), row({ ...order, id: "source" }), graphRow, totalRow,
    ]), existing);
    expect(result.entries[1]).toMatchObject({ sourceQuestionId: "source-first", question: {
      correct: "a", options: [{ id: "b", chart: graphQuestion.options[1].chart }, { id: "a", chart }],
    } });
    expect(result.entries[2].question.chart).toEqual(chart);
    expect(result.summary.graphsPreserved).toBe(2);
    expect(() => rebuildRecommendationQuestions(csv([graphRow]), new Map())).toThrow("Missing or mismatched graph");
    expect(() => rebuildRecommendationQuestions(csv([row({ ...order, id: "source" }), {
      ...graphRow, alternativer: "Diagram 2 [riktig] | Diagram 1", fasit_fra_kilde: "Diagram 2",
    }]), existing)).toThrow("Graph answer changed");
  });

  it("rejects malformed, ambiguous or incorrect keys before any replacement", () => {
    expect(() => rebuild([row(), row()])).toThrow("Duplicate CSV IDs");
    expect(() => rebuild([row({ fasit_fra_kilde: "34" })])).toThrow("Incorrect numeric");
    expect(() => rebuild([row({ ...choice, fasit_fra_kilde: "47" })])).toThrow("Conflicting choice");
    expect(() => rebuild([row({ ...choice, alternativer: "33 [riktig] | 33 | 40 | 7" })])).toThrow("Duplicate alternative");
    expect(() => rebuild([row({ ...choice, alternativer: "33 [riktig] | 47 [riktig] | 40 | 7" })])).toThrow("Conflicting choice");
    expect(() => rebuild([row({ ...choice, alternativer: "33 | 47 [riktig] | 40 | 7", fasit_fra_kilde: "47" })])).toThrow("Incorrect numeric");
  });

  it.each([
    ["production.example.com", "production.example.com"],
    ["production.example.com", "ep-raspy-lake-bh6f8o7t-pooler.c-10.eu-central-1.aws.neon.tech"],
    ["ep-raspy-lake-bh6f8o7t-pooler.c-10.eu-central-1.aws.neon.tech", "production.example.com"],
  ])("refuses a connection to %s with expected host %s", (host, expectedHost) => {
    const result = spawnSync(process.execPath, [
      "scripts/rebuild-recommendation-bank.ts", "unused.csv", `--expected-host=${expectedHost}`, "--apply",
    ], { env: { ...process.env, DATABASE_URL: `postgres://owner:unused@${host}/test` }, encoding: "utf8" });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("restricted to the approved testing database");
  });
});
