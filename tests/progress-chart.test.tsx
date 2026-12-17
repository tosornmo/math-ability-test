import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProgressChart } from "../src/app/statistics/progress-chart";

describe("progress graph", () => {
  it("plots scores from oldest to newest without altering history", () => {
    const history = [
      { id: "new", submittedAt: new Date("2026-02-02T10:00:00Z"), score: 3, total: 4 },
      { id: "old", submittedAt: new Date("2026-01-01T10:00:00Z"), score: 1, total: 4 },
    ];
    const html = renderToStaticMarkup(<ProgressChart history={history} />);
    expect(html).toContain('points="8,146 632,54"');
    expect(html).toContain("Avstanden mellom punktene viser rekkefølge");
    expect(history[0].id).toBe("new");
  });

  it("shows a centered point for one test", () => {
    const html = renderToStaticMarkup(<ProgressChart history={[{
      id: "one", submittedAt: new Date("2026-01-01T10:00:00Z"), score: 0, total: 4,
    }]} />);
    expect(html).toContain('cx="320" cy="192"');
    expect(html).not.toContain("<polyline");
  });
});
