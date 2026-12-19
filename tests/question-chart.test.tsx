import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { QuestionChart } from "../src/app/test/[id]/question-chart";
import { chartSchema } from "../src/lib/question-chart";

it("renders stacked segments, a zero-based scale and equivalent accessible data", () => {
  const chart = chartSchema.parse({
    kind: "stacked_bar", title: "Poeng", unit: "poeng", categories: ["A", "B"],
    series: [{ name: "Første", values: [10, 20] }, { name: "Andre", values: [30, 40] }],
  });
  const html = renderToStaticMarkup(createElement(QuestionChart, { chart }));
  expect(html.match(/<rect /g)).toHaveLength(4);
  expect(html).toContain('role="img"');
  expect(html).toContain("A: Første 10, Andre 30 poeng");
  expect(html).toContain("B: Første 20, Andre 40 poeng");
  expect(html).toContain(">0</text>");
  expect(html).toContain(">10</text>");
  expect(html).toContain(">30</text>");
  expect(html).not.toContain("NaN");
});

it("handles an all-zero bar chart and escapes untrusted chart text", () => {
  const chart = chartSchema.parse({
    kind: "bar", title: "<script>alert(1)</script>", unit: "antall", categories: ["A", "B"],
    series: [{ name: "Antall", values: [0, 0] }],
  });
  const html = renderToStaticMarkup(createElement(QuestionChart, { chart }));
  expect(html).not.toContain("<script>");
  expect(html).not.toContain("NaN");
  expect(html).not.toContain("Infinity");
});

it.each([
  [107, [0, 50, 100, 150]],
  [264, [0, 100, 200, 300]],
  [1070, [0, 500, 1000, 1500]],
  [10700, [0, 5000, 10000, 15000]],
  [0, [0, 10]],
  [0.5, [0, 10]],
] as const)("uses round Y-axis intervals for a stacked maximum of %s", (maximum, expected) => {
  const chart = chartSchema.parse({
    kind: "stacked_bar", title: "Poeng", unit: "poeng", categories: ["A", "B"],
    series: [
      { name: "Første", values: [maximum / 2, 0] },
      { name: "Andre", values: [maximum / 2, 0] },
    ],
  });
  const html = renderToStaticMarkup(createElement(QuestionChart, { chart }));
  const ticks = [...html.matchAll(/<text x="47"[^>]*>([^<]+)<\/text>/gu)]
    .map((match) => Number(match[1].replace(/\s/gu, "")));
  expect(ticks).toEqual(expected);
  expect(ticks.at(-1)).toBeGreaterThanOrEqual(maximum);
  expect(html).not.toContain("NaN");
});
