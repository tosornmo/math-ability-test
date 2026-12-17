import { randomInt } from "node:crypto";
import type { Question } from "./questions";

export function randomizeSortOptions(question: Question, randomIndex: (max: number) => number = randomInt): Question {
  if (question.type !== "order") return question;

  let options: typeof question.options;
  do {
    options = [...question.options];
    for (let i = options.length - 1; i > 0; i--) {
      const j = randomIndex(i + 1);
      [options[i], options[j]] = [options[j], options[i]];
    }
  } while (
    options.every((option, i) => option.id === question.correct[i]) ||
    (options.length > 2 && options.every((option, i) => option.id === question.correct[options.length - 1 - i]))
  );
  return { ...question, options };
}
