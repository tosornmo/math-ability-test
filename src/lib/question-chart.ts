import { z } from "zod";

export const chartSchema = z.object({
  kind: z.enum(["bar", "stacked_bar"]),
  title: z.string().min(1).max(200),
  unit: z.string().min(1).max(50),
  categories: z.array(z.string().min(1).max(50)).min(2).max(8),
  series: z.array(z.object({
    name: z.string().min(1).max(50),
    values: z.array(z.number().finite().min(0).max(1_000_000)).min(2).max(8),
  }).strict()).min(1).max(4),
}).strict().superRefine((chart, ctx) => {
  if (new Set(chart.categories).size !== chart.categories.length ||
    new Set(chart.series.map((series) => series.name)).size !== chart.series.length ||
    chart.series.some((series) => series.values.length !== chart.categories.length) ||
    (chart.kind === "bar" && chart.series.length !== 1) ||
    (chart.kind === "stacked_bar" && chart.series.length < 2)) {
    ctx.addIssue({ code: "custom", message: "Diagrammet må ha unike etiketter og én verdi per kategori og serie." });
  }
});

export type QuestionChartData = z.infer<typeof chartSchema>;
