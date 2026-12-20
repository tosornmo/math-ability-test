import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../src/app/test/actions", () => ({ saveAnswer: vi.fn(), submitTest: vi.fn() }));

import { TestRunner } from "../src/app/test/[id]/test-runner";
import type { PublicQuestion } from "../src/lib/questions";

const question: PublicQuestion = {
  id: "q", type: "text", category: "Tall", prompt: "Hvor mye er 8 + 5?",
};

function render(level: number | null) {
  return renderToStaticMarkup(createElement(TestRunner, {
    id: "attempt", expiresAt: "2030-01-01T00:00:00Z",
    items: [{ position: 0, question, answer: null, level }],
  }));
}

it("shows the level alongside the topic on each question", () => {
  expect(render(3)).toContain("Nivå 3");
  expect(render(3)).toContain("Tall");
  expect(render(null)).toContain("Nivå ikke oppgitt");
});
