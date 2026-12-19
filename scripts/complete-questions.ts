import { questionSchema, type Question } from "../src/lib/questions.ts";
import { parseCsv } from "./question-import.ts";

type Entry = ReturnType<typeof parseCsv>[number];

type Solution = { answer: number; distractors: number[] };

export function solveNumericQuestion(prompt: string): Solution {
  let match: RegExpMatchArray | null;
  if ((match = prompt.match(/^En butikk pakker (\d+) esker med (\d+) blyanter i hver\. Hvor mange blyanter er det til sammen\?$/))) {
    const [, a, b] = match.map(Number);
    return { answer: a * b, distractors: [a + b, a * (b - 1), a * (b + 1)] };
  }
  if ((match = prompt.match(/^Et lager har (\d+) varer, og (\d+) blir solgt\. Hvor mange er igjen\?$/))) {
    const [, a, b] = match.map(Number);
    return { answer: a - b, distractors: [a + b, a, b] };
  }
  if ((match = prompt.match(/^På en tur er (\d+)\/(\d+) av (\d+) km tilbakelagt\. Hvor mange km er tilbakelagt\?$/))) {
    const [, numerator, denominator, distance] = match.map(Number);
    if (!denominator) throw new Error(`Invalid fraction: ${prompt}`);
    return { answer: numerator * distance / denominator, distractors: [distance / denominator, distance - numerator * distance / denominator, distance * numerator] };
  }
  if ((match = prompt.match(/^En vare koster (\d+) kr og får (\d+) % rabatt\. Hvor mange kroner er rabatten\?$/))) {
    const [, price, percent] = match.map(Number);
    return { answer: price * percent / 100, distractors: [price - price * percent / 100, percent, price / 100] };
  }
  if ((match = prompt.match(/^Et tallmønster starter slik: (\d+), (\d+), (\d+), (\d+)\. Hva er det neste tallet\?$/))) {
    const [, a, b, c, d] = match.map(Number);
    const step = b - a;
    if (c - b !== step || d - c !== step || step === 0) throw new Error(`Ambiguous sequence: ${prompt}`);
    return { answer: d + step, distractors: [d + 1, d + 2 * step, d - step] };
  }
  if ((match = prompt.match(/^En tur er (\d+) km\. Hvor mange meter er det\?$/))) {
    const n = Number(match[1]);
    return { answer: n * 1000, distractors: [n * 100, n * 10, n * 10000] };
  }
  if ((match = prompt.match(/^En sekk veier (\d+) gram\. Hvor mange kilogram er det\?$/))) {
    const n = Number(match[1]);
    return { answer: n / 1000, distractors: [n / 100, n / 10, n] };
  }
  if ((match = prompt.match(/^Et rektangel er (\d+) cm langt og (\d+) cm bredt\. Hva er (arealet i cm²|omkretsen i cm)\?$/))) {
    const a = Number(match[1]), b = Number(match[2]);
    return match[3] === "arealet i cm²"
      ? { answer: a * b, distractors: [2 * (a + b), a + b, 2 * a * b] }
      : { answer: 2 * (a + b), distractors: [a * b, a + b, 2 * a * b] };
  }
  if ((match = prompt.match(/^På et kart med målestokk 1:(\d+) er en avstand (\d+) cm\. Hvor mange meter er avstanden i virkeligheten\?$/))) {
    const scale = Number(match[1]), distance = Number(match[2]);
    return { answer: scale * distance / 100, distractors: [scale * distance, distance, scale * distance / 1000] };
  }
  if ((match = prompt.match(/^En billett koster (\d+) kr\. Hva koster (\d+) billetter\?$/))) {
    const [, price, count] = match.map(Number);
    return { answer: price * count, distractors: [price + count, price * (count - 1), price * (count + 1)] };
  }
  if ((match = prompt.match(/^En aktivitet varer (\d+) minutter\. Hvor mange sekunder varer den\?$/))) {
    const n = Number(match[1]);
    return { answer: n * 60, distractors: [n * 100, n * 60 * 60, n] };
  }
  if ((match = prompt.match(/^Tre målinger har verdiene (\d+), (\d+) og (\d+)\. Hva er gjennomsnittet\?$/))) {
    const [, a, b, c] = match.map(Number);
    return { answer: (a + b + c) / 3, distractors: [a + b + c, a, c] };
  }
  if ((match = prompt.match(/^En gruppe registrerer (\d+), (\d+), (\d+) og (\d+) poeng\. Hva er medianen\?$/))) {
    const values = match.slice(1).map(Number).sort((a, b) => a - b);
    return { answer: (values[1] + values[2]) / 2, distractors: [values[1], values[2], values.reduce((a, b) => a + b, 0)] };
  }
  if ((match = prompt.match(/^En pose har (\d+) røde og (\d+) hvite kuler\. Du trekker én tilfeldig\. Hva er sannsynligheten for rød kule i prosent\?$/))) {
    const [, red, white] = match.map(Number);
    if (!red && !white) throw new Error(`Empty bag: ${prompt}`);
    return { answer: 100 * red / (red + white), distractors: [100 * white / (red + white), red, red + white] };
  }
  if ((match = prompt.match(/^En pose har (\d+) røde og (\d+) hvite kuler\. Du trekker én kule tilfeldig\. Hvor mange av kulene er røde\?$/))) {
    const [, red, white] = match.map(Number);
    return { answer: red, distractors: [white, red + white, red - 1] };
  }
  throw new Error(`Unrecognized question: ${prompt}`);
}

function label(value: number): string {
  if (!Number.isFinite(value)) throw new Error("Non-finite answer.");
  const rounded = Math.round(value * 1e6) / 1e6;
  if (Math.abs(rounded - value) > 1e-10) throw new Error(`Cannot represent answer exactly: ${value}`);
  return String(rounded).replace(".", ",");
}

export function auditAndComplete(entries: Entry[]) {
  const completed: Question[] = [];
  let numeric = 0, order = 0;
  for (const entry of entries) {
    const q = entry.question;
    if (q.type === "order") {
      const prompt = q.prompt.match(/^Sorter disse verdiene fra minst til størst \((.+)\)\.$/u);
      if (!prompt) throw new Error(`Unrecognized sort prompt for ${q.id}.`);
      const byId = new Map(q.options.map((option) => [option.id, option.label]));
      const values = q.correct.map((id) => {
        const match = byId.get(id)?.match(/^(\d+(?:[.,]\d+)?) (.+)$/u);
        if (!match || match[2] !== prompt[1]) throw new Error(`Unrecognized sort option in ${q.id}: ${byId.get(id)}`);
        return Number(match[1].replace(",", "."));
      });
      if (values.some((value, i) => i > 0 && value <= values[i - 1])) throw new Error(`Invalid ordering key for ${q.id}`);
      order++;
      continue;
    }
    const solution = solveNumericQuestion(q.prompt);
    if (q.type === "text") {
      if (q.correct.length !== 1 || Number(q.correct[0].replace(",", ".")) !== solution.answer) {
        throw new Error(`Incorrect numeric key for ${q.id}: expected ${label(solution.answer)}, got ${q.correct.join(", ")}`);
      }
      numeric++;
      continue;
    }
    if (entry.sourceAnswerIndex === undefined || entry.sourceAnswerIndex > 3) throw new Error(`Invalid choice index for ${q.id}`);
    const answer = label(solution.answer);
    const alternatives = [...new Set(solution.distractors.filter((value) => value >= 0).map(label).filter((value) => value !== answer))];
    for (let offset = 1; alternatives.length < 3; offset++) {
      const candidate = label(solution.answer + offset);
      if (candidate !== answer && !alternatives.includes(candidate)) alternatives.push(candidate);
    }
    const labels = alternatives.slice(0, 3);
    labels.splice(entry.sourceAnswerIndex, 0, answer);
    completed.push(questionSchema.parse({
      ...q,
      options: labels.map((text, index) => ({ id: String(index), label: text })),
      correct: String(entry.sourceAnswerIndex),
    }));
  }
  return { completed, numeric, order };
}
