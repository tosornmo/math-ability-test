import { z } from "zod";
import { chartSchema } from "./question-chart.ts";

const optionSchema = z.object({
  id: z.string().min(1).max(100),
  label: z.string().min(1).max(2000),
  chart: chartSchema.optional(),
}).strict();

const base = {
  id: z.string().regex(/^[a-zA-Z0-9_-]+$/).max(100),
  prompt: z.string().min(1).max(10000),
  category: z.string().min(1).max(100),
  explanation: z.string().max(10000).optional(),
  chart: chartSchema.optional(),
};

export const questionSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("text"), correct: z.array(z.string().trim().min(1).max(2000)).min(1).max(50) }).strict(),
  z.object({ ...base, type: z.literal("multiple"), options: z.array(optionSchema).min(2).max(50), correct: z.array(z.string()).min(1).max(50) }).strict(),
  z.object({ ...base, type: z.literal("order"), options: z.array(optionSchema).min(2).max(50), correct: z.array(z.string()).min(2).max(50) }).strict(),
  z.object({ ...base, type: z.literal("single"), options: z.array(optionSchema).min(2).max(50), correct: z.string() }).strict(),
]).superRefine((question, ctx) => {
  if (question.type === "text") return;
  const ids = question.options.map((option) => option.id);
  const correct = Array.isArray(question.correct) ? question.correct : [question.correct];
  if (new Set(ids).size !== ids.length || new Set(correct).size !== correct.length ||
    correct.some((id) => !ids.includes(id)) ||
    (question.type === "order" && correct.length !== ids.length)) {
    ctx.addIssue({ code: "custom", message: "Alternativene må ha unike ID-er og en gyldig fasit." });
  }
});

export const bankSchema = z.array(questionSchema).min(1).max(2000).superRefine((questions, ctx) => {
  if (new Set(questions.map((question) => question.id)).size !== questions.length) {
    ctx.addIssue({ code: "custom", message: "Oppgave-ID-er må være unike." });
  }
});

export type Question = z.infer<typeof questionSchema>;
export type PublicQuestion = Question extends infer Q ? Q extends Question ? Omit<Q, "correct" | "explanation"> : never : never;
export const answerSchema = z.union([z.string().max(2000), z.array(z.string().max(100)).max(50)]);
export type Answer = z.infer<typeof answerSchema>;

export function publicQuestion(question: Question): PublicQuestion {
  const { correct, explanation, ...safe } = question;
  void correct;
  void explanation;
  return safe;
}

export function validAnswer(question: Question, answer: Answer): boolean {
  if (question.type === "text") return typeof answer === "string";
  const ids = question.options.map((option) => option.id);
  if (question.type === "single") return typeof answer === "string" && ids.includes(answer);
  return Array.isArray(answer) && new Set(answer).size === answer.length &&
    answer.every((id) => ids.includes(id)) &&
    (question.type !== "order" || answer.length === ids.length);
}

function normalize(text: string) {
  return text.normalize("NFKC").trim().toLocaleLowerCase("nb-NO").replace(",", ".");
}

export function isCorrect(question: Question, answer: Answer | null): boolean {
  if (answer === null || !validAnswer(question, answer)) return false;
  if (question.type === "text") {
    return typeof answer === "string" && question.correct.some((value) => normalize(value) === normalize(answer));
  }
  if (question.type === "single") return answer === question.correct;
  if (!Array.isArray(answer) || answer.length !== question.correct.length) return false;
  return question.type === "order"
    ? answer.every((id, index) => id === question.correct[index])
    : answer.every((id) => question.correct.includes(id));
}

export function testSettings(env: Record<string, string | undefined>) {
  return {
    count: z.coerce.number().int().min(1).max(2000).parse(env.TEST_QUESTION_COUNT ?? "20"),
    minutes: z.coerce.number().int().min(1).max(180).parse(env.TEST_DURATION_MINUTES ?? "30"),
  };
}
