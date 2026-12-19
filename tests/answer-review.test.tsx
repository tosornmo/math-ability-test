import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AnswerReview } from "../src/app/test/[id]/answer-review";
import type { Question } from "../src/lib/questions";

const text: Question = {
  id: "text", type: "text", category: "Tall", prompt: "Hvor mye er 8 + 5?",
  correct: ["13", "13,0"], explanation: "8 + 5 = 13.",
};
const single: Question = {
  id: "single", type: "single", category: "Tall", prompt: "Velg tre.",
  options: [{ id: "wrong-id", label: "To" }, { id: "correct-id", label: "Tre" }], correct: "correct-id",
};
function render(items: { question: Question; answer: string | string[] | null; isCorrect?: boolean | null }[], score = 0) {
  return renderToStaticMarkup(createElement(AnswerReview, {
    score, items: items.map((item, position) => ({ position, isCorrect: null, ...item })),
  }));
}

it("shows incorrect answers first in red, the correct value in green, and correct answers collapsed", () => {
  const html = render([{ question: single, answer: "correct-id" }, { question: text, answer: "12" }], 1);
  expect(html.indexOf("Oppgave 2:")).toBeLessThan(html.indexOf("Oppgave 1:"));
  expect(html).toMatch(/review-answer review-incorrect[^]*Ditt svar[^]*>12<\/p>/u);
  expect(html).toMatch(/review-answer review-correct[^]*Riktig svar[^]*>13<\/p>/u);
  expect(html).toContain("8 + 5 = 13.");
  expect(html).toContain("<summary>Riktige svar (1)</summary>");
  expect(html).not.toContain("<details open");
  expect(html).toContain(">Tre</span>");
  expect(html).not.toContain("correct-id");
});

it("labels unanswered questions explicitly and provides their correct answer", () => {
  for (const answer of [null, ""]) {
    const html = render([{ question: text, answer }]);
    expect(html).toContain("Ikke besvart");
    expect(html).toContain(">13</p>");
    expect(html).not.toContain("Riktige svar (");
  }
});

it("preserves submitted and correct sorting sequences and renders multiple-choice labels", () => {
  const order: Question = {
    id: "order", type: "order", category: "Måling", prompt: "Sorter fra kortest til lengst.",
    options: [{ id: "a", label: "70 cm" }, { id: "b", label: "0,8 m" }, { id: "c", label: "9 dm" }],
    correct: ["a", "b", "c"],
  };
  const multiple: Question = { ...single, id: "multiple", type: "multiple", correct: ["correct-id"] };
  const html = render([{ question: order, answer: ["c", "a", "b"] }, { question: multiple, answer: ["wrong-id", "correct-id"] }]);
  const lists = [...html.matchAll(/<ol class="review-values">([^]*?)<\/ol>/gu)].map((match) => match[1]);
  expect(lists).toHaveLength(2);
  expect(lists[0].indexOf("9 dm")).toBeLessThan(lists[0].indexOf("70 cm"));
  expect(lists[1].indexOf("70 cm")).toBeLessThan(lists[1].indexOf("0,8 m"));
  expect(lists[1].indexOf("0,8 m")).toBeLessThan(lists[1].indexOf("9 dm"));
  expect(html).toContain(">To</span>");
  expect(html).toContain(">Tre</span>");
  expect(render([{ question: multiple, answer: [] }])).toContain("Ikke besvart");
});

it("includes the prompt graph and the selected and correct graph alternatives", () => {
  const chart = {
    kind: "bar" as const, title: "Poeng", unit: "poeng", categories: ["A", "B"],
    series: [{ name: "Runde", values: [10, 20] }],
  };
  const question: Question = { ...single, chart, options: single.options.map((option) => ({ ...option, chart })) };
  const html = render([{ question, answer: "wrong-id" }]);
  expect(html.match(/role="img"/gu)).toHaveLength(3);
  expect(html).toContain("A: Runde 10 poeng");
});

it("uses saved grades and flags historical discrepancies without changing the saved score", () => {
  const saved = render([{ question: text, answer: "12", isCorrect: true }], 1);
  expect(saved).toContain("Alle svarene dine var riktige");
  expect(saved).not.toContain("Gjennomgangen avviker");
  const historical = render([{ question: text, answer: "13" }], 0);
  expect(historical).toContain("Gjennomgangen avviker fra den lagrede poengsummen");
});

it("escapes answer text and fails explicitly for invalid saved alternatives", () => {
  const html = render([{ question: text, answer: "<script>alert(1)</script>" }]);
  expect(html).toContain("&lt;script&gt;");
  expect(html).not.toContain("<script>");
  expect(() => render([{ question: single, answer: "unknown-id" }])).toThrow("Invalid saved answer");
});
