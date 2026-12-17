import { describe, expect, it } from "vitest";
import { auditAndComplete } from "../scripts/complete-questions";
import { parseCsv } from "../scripts/question-import";

function csvRow(id: string, type: string, prompt: string, answer: string) {
  return [id, "Tall", "Regning", "1", type, prompt, answer]
    .map((field) => `"${field.replaceAll('"', '""')}"`).join(",");
}

function entries(rows: string[]) {
  return parseCsv(Buffer.from("id,area,subcategory,provisional_level,question_type,prompt,answer\n" + rows.join("\n")));
}

describe("question bank audit and completion", () => {
  it.each([
    ["En butikk pakker 7 esker med 9 blyanter i hver. Hvor mange blyanter er det til sammen?", "63"],
    ["På en tur er 1/2 av 20 km tilbakelagt. Hvor mange km er tilbakelagt?", "10"],
    ["En vare koster 260 kr og får 20 % rabatt. Hvor mange kroner er rabatten?", "52"],
    ["Et tallmønster starter slik: 7, 12, 17, 22. Hva er det neste tallet?", "27"],
    ["En tur er 26 km. Hvor mange meter er det?", "26000"],
    ["En sekk veier 17000 gram. Hvor mange kilogram er det?", "17"],
    ["Et rektangel er 4 cm langt og 8 cm bredt. Hva er arealet i cm²?", "32"],
    ["Et rektangel er 7 cm langt og 11 cm bredt. Hva er omkretsen i cm?", "36"],
    ["På et kart med målestokk 1:100 er en avstand 5 cm. Hvor mange meter er avstanden i virkeligheten?", "5"],
    ["En billett koster 24 kr. Hva koster 6 billetter?", "144"],
    ["En aktivitet varer 80 minutter. Hvor mange sekunder varer den?", "4800"],
    ["Tre målinger har verdiene 4, 5 og 6. Hva er gjennomsnittet?", "5"],
    ["En gruppe registrerer 7, 9, 11 og 13 poeng. Hva er medianen?", "10"],
    ["En pose har 6 røde og 14 hvite kuler. Du trekker én tilfeldig. Hva er sannsynligheten for rød kule i prosent?", "30"],
    ["En pose har 4 røde og 4 hvite kuler. Du trekker én kule tilfeldig. Hvor mange av kulene er røde?", "4"],
  ])("solves and generates distinct alternatives for %s", (prompt, answer) => {
    const result = auditAndComplete(entries([csvRow("q1", "multiple_choice", prompt, "2")]));
    const question = result.completed[0];
    if (question.type !== "single") throw new Error("Expected single-choice question.");
    expect(question.correct).toBe("2");
    expect(question.options[2].label).toBe(answer);
    expect(new Set(question.options.map((option) => option.label)).size).toBe(4);
  });

  it("verifies numeric and sorting answer keys", () => {
    const input = entries([
      csvRow("q1", "numeric_input", "Et lager har 20 varer, og 6 blir solgt. Hvor mange er igjen?", "14"),
      csvRow("q2", "sort", "Sorter disse verdiene fra minst til størst (poeng).", "['1 poeng', '2 poeng', '3 poeng']"),
    ]);
    expect(auditAndComplete(input)).toMatchObject({ numeric: 1, order: 1, completed: [] });
    const incorrect = entries([csvRow("q1", "numeric_input", "Et lager har 20 varer, og 6 blir solgt. Hvor mange er igjen?", "13")]);
    expect(() => auditAndComplete(incorrect)).toThrow("Incorrect numeric key");
    const unordered = entries([csvRow("q2", "sort", "Sorter disse verdiene fra minst til størst (poeng).", "['2 poeng', '1 poeng']")]);
    expect(() => auditAndComplete(unordered)).toThrow("Invalid ordering key");
  });

  it("rejects unrecognized prompts and ambiguous sequences", () => {
    expect(() => auditAndComplete(entries([csvRow("q1", "multiple_choice", "Ukjent oppgave?", "0")]))).toThrow("Unrecognized question");
    expect(() => auditAndComplete(entries([csvRow("q1", "multiple_choice", "Et tallmønster starter slik: 1, 2, 4, 8. Hva er det neste tallet?", "0")]))).toThrow("Ambiguous sequence");
    expect(() => auditAndComplete(entries([csvRow("q1", "multiple_choice", "En tur er 26 km. Hvor mange meter er det?", "4")]))).toThrow("Invalid choice index");
  });
});
