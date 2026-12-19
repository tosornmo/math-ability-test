import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import {
  coachingGuidanceSchema, coachingSkills, type CoachingSkillId,
} from "../src/lib/coaching.ts";

const responseSchema = z.object({ guidance: z.array(coachingGuidanceSchema).min(1).max(coachingSkills.length) }).strict();
const instructions = `Skriv korte, gjenbrukbare matematikkråd på norsk bokmål for 7. og 8. trinn.
Du får bare en fast liste over læretemaer, ikke opplysninger om elever.
For hvert tema: skriv ett konkret metodetips og én liten egenøvelse som kan gjøres på omtrent fem minutter.
Sammenligning av varighet handler om å regne om timer, minutter og sekunder til en felles enhet, ikke om start- og sluttklokkeslett.
Bruk et varmt, rolig og alderspassende språk. Veiled uten å evaluere en elev.
Ikke påstå at noen har mestret, misforstått eller forbedret noe. Ikke sammenlign elever eller beskriv evner.
Ikke lag nye regneoppgaver, fasiter, tall-eksempler, diagnoser, lenker, HTML eller markdown.
Egenøvelsen skal øve på en fremgangsmåte, for eksempel å forklare et steg eller kontrollere en oppgave på nytt.
Ikke spør etter navn, alder, skole eller andre personopplysninger.
Svar bare for temaene i listen. Tipset må være 10–160 tegn, og egenøvelsen 10–180 tegn.`;

export async function generateCoachingGuidance(client: OpenAI, model: string, skillIds: CoachingSkillId[]) {
  if (!skillIds.length || new Set(skillIds).size !== skillIds.length) throw new Error("Expected distinct coaching skills.");
  const topics = skillIds.map((id) => {
    const skill = coachingSkills.find((skill) => skill.id === id);
    if (!skill) throw new Error("Unknown coaching skill.");
    return { id: skill.id, label: skill.label };
  });
  const response = await client.responses.parse({
    model, store: false, instructions, input: JSON.stringify({ topics }),
    tools: [], reasoning: { effort: "low" }, max_output_tokens: 5000,
    text: { format: zodTextFormat(responseSchema, "math_skill_guidance") },
  });
  if (response.status !== "completed" || !response.output_parsed) {
    throw new Error("OpenAI returned incomplete or refused coaching guidance. No guidance was saved.");
  }
  const { guidance } = responseSchema.parse(response.output_parsed);
  if (guidance.length !== skillIds.length || new Set(guidance.map((item) => item.skillId)).size !== skillIds.length ||
    guidance.some((item) => !skillIds.includes(item.skillId))) {
    throw new Error("OpenAI returned missing, duplicate or unrequested skills. No guidance was saved.");
  }
  if (guidance.some((item) => /[<>]|https?:\/\/|www\./iu.test(`${item.tip} ${item.practice}`))) {
    throw new Error("OpenAI returned unsupported markup or links. No guidance was saved.");
  }
  return guidance;
}
