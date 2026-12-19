import { bankSchema, type Question } from "../src/lib/questions.ts";
import type { Entry } from "./question-import.ts";
import { measurementValue, type MeasurementDimension } from "./measurement-values.ts";

const sets: Record<MeasurementDimension, string[][]> = {
  length: [
    ["0,11 m", "100 cm", "12,5 dm", "0,01 m"],
    ["75 cm", "0,8 m", "9 dm", "650 mm"],
    ["0,002 km", "150 cm", "18 dm", "1900 mm"],
    ["320 mm", "0,45 m", "4 dm", "38 cm"],
    ["1,05 m", "110 cm", "12 dm", "950 mm"],
    ["0,75 km", "800 m", "65000 cm", "9000 dm"],
    ["0,03 m", "25 mm", "4 cm", "0,2 dm"],
    ["2,4 m", "250 cm", "23 dm", "2600 mm"],
    ["0,005 km", "480 cm", "49 dm", "5100 mm"],
    ["0,6 m", "55 cm", "7 dm", "650 mm"],
  ],
  weight: [
    ["0,11 kg", "100 g", "1250 g", "0,01 kg"],
    ["750 g", "0,8 kg", "900000 mg", "0,00065 t"],
    ["0,002 t", "1500 g", "1,8 kg", "1900000 mg"],
    ["320 mg", "0,45 g", "0,0004 kg", "380 mg"],
    ["1,05 kg", "1100 g", "0,0012 t", "950000 mg"],
    ["0,75 t", "800 kg", "650000 g", "0,9 t"],
    ["0,03 g", "25 mg", "0,00004 kg", "20 mg"],
    ["2,4 kg", "2500 g", "0,0023 t", "2600000 mg"],
    ["0,005 t", "4800 g", "4,9 kg", "5100000 mg"],
    ["0,6 kg", "550 g", "700000 mg", "0,00065 t"],
  ],
  volume: [
    ["0,11 l", "100 ml", "1,25 dl", "0,01 l"],
    ["75 cl", "0,8 l", "9 dl", "650 ml"],
    ["2 l", "150 cl", "18 dl", "1900 ml"],
    ["320 ml", "0,45 l", "4 dl", "38 cl"],
    ["1,05 l", "110 cl", "12 dl", "950 ml"],
    ["0,75 l", "80 cl", "650 ml", "9 dl"],
    ["0,03 l", "25 ml", "4 cl", "0,2 dl"],
    ["2,4 l", "250 cl", "23 dl", "2600 ml"],
    ["5 l", "480 cl", "49 dl", "5100 ml"],
    ["0,6 l", "55 cl", "7 dl", "650 ml"],
  ],
  time: [
    ["0,5 h", "25 min", "1200 s", "0,25 h"],
    ["90 s", "1 min", "0,05 h", "2 min"],
    ["0,1 h", "300 s", "7 min", "0,05 h"],
    ["1,5 h", "100 min", "4800 s", "1,25 h"],
    ["0,75 h", "40 min", "3000 s", "0,5 h"],
    ["2 h", "150 min", "8400 s", "1,5 h"],
    ["0,01 h", "30 s", "0,4 min", "45 s"],
    ["3 min", "200 s", "0,1 h", "0,04 h"],
    ["1,25 h", "70 min", "4800 s", "1 h"],
    ["0,2 h", "10 min", "900 s", "0,3 h"],
  ],
};

const descriptions: Record<MeasurementDimension, { name: string; ascending: string; descending: string; base: string }> = {
  length: { name: "lengde", ascending: "Sorter lengdene fra kortest til lengst.", descending: "Sorter lengdene fra lengst til kortest.", base: "mm" },
  weight: { name: "vekt", ascending: "Sorter vektene fra lettest til tyngst.", descending: "Sorter vektene fra tyngst til lettest.", base: "mg" },
  volume: { name: "volum", ascending: "Sorter volumene fra minst til størst.", descending: "Sorter volumene fra størst til minst.", base: "ml" },
  time: { name: "varighet", ascending: "Sorter tidsrommene fra kortest til lengst.", descending: "Sorter tidsrommene fra lengst til kortest.", base: "s" },
};

export function generateMeasurementQuestions(): Entry[] {
  const entries = (Object.keys(sets) as MeasurementDimension[]).flatMap((dimension) =>
    sets[dimension].map((labels, index): Entry => {
      const description = descriptions[dimension];
      const options = labels.map((label, i) => ({ id: String(i), label }));
      const values = labels.map((label) => measurementValue(label, dimension));
      if (new Set(values).size !== values.length) throw new Error(`Equivalent alternatives in ${dimension} set ${index + 1}.`);
      const ranked = options.map((option, i) => ({ ...option, value: values[i] }))
        .sort((a, b) => a.value < b.value ? -1 : a.value > b.value ? 1 : 0);
      const form = index % 4;
      const id = `measure-${dimension}-${String(index + 1).padStart(2, "0")}`;
      const common = {
        id, category: "Måling og geometri", options,
        explanation: `Omregnet til ${description.base}: ${ranked.map((item) => `${item.label} = ${item.value} ${description.base}`).join("; ")}.`,
      };
      const question: Question = form < 2 ? {
        ...common, type: "single",
        prompt: `Hvilken ${description.name} er ${form === 0 ? "størst" : "minst"}? Sammenlign: ${labels.join("; ")}.`,
        correct: ranked[form === 0 ? ranked.length - 1 : 0].id,
      } : {
        ...common, type: "order",
        prompt: form === 2 ? description.ascending : description.descending,
        correct: (form === 2 ? ranked : [...ranked].reverse()).map((option) => option.id),
      };
      return {
        id, category: question.category, subcategory: `Måleenheter: ${description.name}`,
        level: index % 5 + 1, question,
      };
    }));
  bankSchema.parse(entries.map((entry) => entry.question));
  return entries;
}
