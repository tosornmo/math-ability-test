import { describe, expect, it } from "vitest";
import { parseCsv, parseJson } from "../scripts/question-import";
import demo from "../questions/demo.json";

const header = "id,area,subcategory,provisional_level,question_type,prompt,answer\n";

describe("question imports", () => {
  it("preserves CSV metadata and keeps missing multiple-choice options pending", () => {
    const csv = header + [
      'q1,Tall,Regning,2,multiple_choice,"Hva er 2 + 2?",3',
      'q2,Tall,Regning,2,numeric_input,"Hva er 3 + 4?",7',
      `q3,Tall,Regning,2,sort,"Sorter","['1', '2', '3']"`,
    ].join("\n");
    const entries = parseCsv(Buffer.from(csv));
    expect(entries[0]).toMatchObject({ id: "q1", level: 2, subcategory: "Regning", sourceAnswerIndex: 3 });
    expect(entries[1].question).toMatchObject({ type: "text", correct: ["7"] });
    expect(entries[2].question).toMatchObject({
      type: "order",
      options: [{ id: "2", label: "3" }, { id: "1", label: "2" }, { id: "0", label: "1" }],
      correct: ["0", "1", "2"],
    });
  });

  it("decodes the supplied mixed legacy and UTF-8 characters without corrupting UTF-8", () => {
    const row = Buffer.concat([
      Buffer.from(header + "q1,M"), Buffer.from([0x8c]),
      Buffer.from("ling,Geometri,1,numeric_input,Hvor mange cm²? St"),
      Buffer.from([0xbf]), Buffer.from("rst? é,5"),
    ]);
    expect(parseCsv(row)[0].question).toMatchObject({ category: "Måling", prompt: "Hvor mange cm²? Størst? é" });
    expect(() => parseCsv(Buffer.concat([Buffer.from(header), Buffer.from([0xff])]))).toThrow();
  });

  it("rejects malformed or duplicate rows before import", () => {
    const choice = "q1,Tall,Regning,1,multiple_choice,Spørsmål,0";
    expect(() => parseCsv(Buffer.from(header + choice + "\n" + choice))).toThrow();
    expect(() => parseCsv(Buffer.from(header + "q1,Tall,Regning,1,sort,Sorter,\"['1', '1']\""))).toThrow();
    expect(() => parseCsv(Buffer.from(header + "q1,Tall,Regning,1,unknown,Spørsmål,1"))).toThrow();
  });

  it("continues accepting the existing JSON bank", () => {
    expect(parseJson(JSON.stringify(demo))).toHaveLength(4);
    expect(() => parseJson(JSON.stringify([demo[0], demo[0]]))).toThrow();
  });
});
