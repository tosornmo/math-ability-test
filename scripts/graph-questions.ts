import { bankSchema, type Question } from "../src/lib/questions.ts";
import { chartSchema, type QuestionChartData } from "../src/lib/question-chart.ts";
import type { Entry } from "./question-import.ts";

export type GraphSource = { id: string; provisional_level: number; labels: string[] };

const format = (value: number) => value.toLocaleString("nb-NO", { maximumFractionDigits: 2 });
const categories = ["A", "B", "C", "D"];

function chart(values: number[], stacked: boolean): QuestionChartData {
  const first = values.map((value, i) => Math.max(1, Math.floor(value * (0.3 + i * 0.1))));
  return chartSchema.parse({
    kind: stacked ? "stacked_bar" : "bar", title: "Poeng per lag", unit: "poeng", categories,
    series: stacked ? [
      { name: "Runde 1", values: first },
      { name: "Runde 2", values: values.map((value, i) => value - first[i]) },
    ] : [{ name: "Poeng", values }],
  });
}

function numericOptions(correct: number, index: number) {
  const answers = [correct, correct - 1, correct + 1, correct + 4];
  const shift = index % answers.length;
  const ordered = [...answers.slice(shift), ...answers.slice(0, shift)];
  return {
    options: ordered.map((value, i) => ({ id: String(i), label: `${format(value)} poeng` })),
    correct: String(ordered.indexOf(correct)),
  };
}

function graphOptions(values: number[], stacked: boolean, index: number) {
  const charts = [
    chart(values, stacked),
    chart([...values].reverse(), stacked),
    chart(values.map((value) => value + 5), stacked),
    chart(values.map((value, i) => value + (i % 2 ? 3 : 1)), stacked),
  ];
  const shift = index % charts.length;
  const ordered = [...charts.slice(shift), ...charts.slice(0, shift)];
  return {
    options: ordered.map((chart, i) => ({ id: String(i), label: `Diagram ${i + 1}`, chart })),
    correct: String(ordered.indexOf(charts[0])),
  };
}

export function generateGraphQuestions(sources: GraphSource[]): Entry[] {
  const chosen: GraphSource[] = [];
  for (let level = 1; level <= 5; level++) {
    const group = sources.filter((source) => source.provisional_level === level).sort((a, b) => a.id.localeCompare(b.id));
    if (group.length < 10) throw new Error(`Need ten numeric sorting sources for level ${level}.`);
    chosen.push(...group.slice(0, 10));
  }
  const entries = chosen.flatMap((source, index): Entry[] => {
    if (source.labels.length !== 4 || source.labels.some((label) => !/^[1-9]\d* poeng$/u.test(label))) {
      throw new Error(`Unsupported graph source ${source.id}; expected four positive integer point values.`);
    }
    // Break the ascending source order so the graphs do not always rise from left to right.
    const original = source.labels.map((label) => Number(label.split(" ")[0]));
    const values = [original[2], original[0], original[3], original[1]];
    if (new Set(values).size !== 4) throw new Error(`Graph source ${source.id} has repeated values.`);
    const total = values.reduce((sum, value) => sum + value, 0);
    const average = total / values.length;
    const difference = Math.max(...values) - Math.min(...values);
    const common = { category: "Statistikk og sannsynlighet", type: "single" as const };
    const sourceNote = `Tallgrunnlag fra sorteringsoppgave ${source.id}.`;
    const dataDescription = values.map((value, i) => `${categories[i]}: ${format(value)} poeng`).join(", ");
    const questions: Question[] = [
      {
        ...common, id: `graph-${source.id}-average`,
        prompt: "Hva er gjennomsnittlig poengsum per lag? For stablede søyler skal begge rundene regnes med.",
        chart: chart(values, index % 2 === 0), ...numericOptions(average, index),
        explanation: `${sourceNote} Gjennomsnitt = (${values.join(" + ")}) / 4 = ${format(average)} poeng.`,
      },
      {
        ...common, id: `graph-${source.id}-total`,
        prompt: "Hvor mange poeng har lagene til sammen? Ta med alle delene av søylene.",
        chart: chart(values, true), ...numericOptions(total, index + 1),
        explanation: `${sourceNote} Summen er ${values.join(" + ")} = ${format(total)} poeng.`,
      },
      {
        ...common, id: `graph-${source.id}-difference`,
        prompt: "Hvor stor er forskjellen mellom høyeste og laveste poengsum i diagrammet?",
        chart: chart(values, false), ...numericOptions(difference, index + 2),
        explanation: `${sourceNote} Forskjellen er ${Math.max(...values)} − ${Math.min(...values)} = ${difference} poeng.`,
      },
      {
        ...common, id: `graph-${source.id}-bar`,
        prompt: `Hvilket søylediagram viser disse poengsummene riktig? ${dataDescription}.`,
        ...graphOptions(values, false, index + 3),
        explanation: `${sourceNote} Sammenlign hver søyle med poengsummen for det samme laget.`,
      },
      {
        ...common, id: `graph-${source.id}-stacked`,
        prompt: `Hvilket stablet søylediagram har disse totalsummene for lagene etter to runder? ${dataDescription}.`,
        ...graphOptions(values, true, index),
        explanation: `${sourceNote} Legg sammen runde 1 og runde 2 for hvert lag og sammenlign med de oppgitte totalsummene.`,
      },
    ];
    return questions.map((question) => ({
      id: question.id, category: question.category, subcategory: "Diagrammer og gjennomsnitt",
      level: source.provisional_level, sourceQuestionId: source.id, question,
    }));
  });
  bankSchema.parse(entries.map((entry) => entry.question));
  return entries;
}
