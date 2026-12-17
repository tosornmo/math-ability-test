import { answerSchema, isCorrect, questionSchema } from "./questions.ts";

export type StatisticsAttempt = {
  id: string;
  submittedAt: Date;
  score: number;
  questions: {
    question: unknown;
    answer: unknown;
    subcategory: string | null;
    level: number | null;
    isCorrect: boolean | null;
  }[];
};

export type Breakdown = {
  name: string;
  correct: number;
  total: number;
  unanswered: number;
};

export function performanceTrend(history: readonly { score: number; total: number }[]) {
  if (history.length < 6) return null;
  const recent = history.slice(0, 3);
  const earlier = history.slice(3, 6);
  const average = (attempts: typeof recent) => attempts.reduce((sum, attempt) => sum + attempt.score / attempt.total * 100, 0) / attempts.length;
  const recentAverage = average(recent);
  const earlierAverage = average(earlier);
  const difference = recentAverage - earlierAverage;
  const change = Math.sign(difference) * Math.round((Math.abs(difference) + 1e-10) * 10) / 10 || 0;
  return {
    recentAverage,
    earlierAverage,
    change,
    status: change >= 5 ? "improving" : change <= -5 ? "falling" : "steady",
  } as const;
}

function add(map: Map<string, Breakdown>, key: string, name: string, correct: boolean, unanswered: boolean) {
  const group = map.get(key) ?? { name, correct: 0, total: 0, unanswered: 0 };
  group.total++;
  if (correct) group.correct++;
  if (unanswered) group.unanswered++;
  map.set(key, group);
}

export function calculateStatistics(attempts: StatisticsAttempt[]) {
  const categories = new Map<string, Breakdown>();
  const subcategories = new Map<string, Breakdown>();
  const levels = new Map<string, Breakdown>();
  const types = new Map<string, Breakdown>();
  let excludedAttempts = 0;
  let historicalAttempts = 0;
  let unanswered = 0;
  let analyzedQuestions = 0;
  let unknownSubcategories = 0;

  const history = attempts.map((attempt) => {
    const total = attempt.questions.length;
    if (!total || !Number.isInteger(attempt.score) || attempt.score < 0 || attempt.score > total) {
      throw new Error(`Invalid submitted attempt: ${attempt.id}`);
    }
    const evaluated = attempt.questions.map((row) => {
      const question = questionSchema.parse(row.question);
      const answer = answerSchema.nullable().parse(row.answer);
      const empty = answer === null || answer === "" || (Array.isArray(answer) && answer.length === 0);
      const correct = row.isCorrect ?? isCorrect(question, answer);
      if (empty && correct) throw new Error(`Unanswered question marked correct in attempt ${attempt.id}`);
      return { ...row, question, correct, unanswered: empty };
    });
    if (attempt.questions.some((row) => row.isCorrect === null)) historicalAttempts++;
    if (evaluated.filter((row) => row.correct).length !== attempt.score) {
      excludedAttempts++;
    } else {
      for (const row of evaluated) {
        analyzedQuestions++;
        if (row.unanswered) unanswered++;
        add(categories, row.question.category, row.question.category, row.correct, row.unanswered);
        if (row.subcategory !== null) {
          add(subcategories, JSON.stringify([row.question.category, row.subcategory]),
            `${row.question.category} · ${row.subcategory}`, row.correct, row.unanswered);
        } else unknownSubcategories++;
        add(levels, row.level === null ? "unknown" : String(row.level),
          row.level === null ? "Ukjent nivå" : `Nivå ${row.level}`, row.correct, row.unanswered);
        add(types, row.question.type, row.question.type, row.correct, row.unanswered);
      }
    }
    return { id: attempt.id, submittedAt: attempt.submittedAt, score: attempt.score, total };
  });

  const categoryScores = [...categories.values()].sort((a, b) => a.name.localeCompare(b.name, "nb"));
  const subcategoryScores = [...subcategories.values()].sort((a, b) => a.name.localeCompare(b.name, "nb"));
  const levelScores = [...levels.entries()].sort(([a], [b]) =>
    a === "unknown" ? 1 : b === "unknown" ? -1 : Number(a) - Number(b),
  ).map(([, group]) => group);
  const typeScores = [...types.values()];
  const needsPractice = (group: Breakdown) => group.total >= 5 && group.correct / group.total < 0.8;
  const subcategoryAreas = subcategoryScores.filter(needsPractice);
  const improvementAreas = (subcategoryAreas.length ? subcategoryAreas : categoryScores.filter(needsPractice))
    .sort((a, b) => a.correct / a.total - b.correct / b.total || b.total - a.total)
    .slice(0, 3);
  return {
    history, categories: categoryScores, subcategories: subcategoryScores, levels: levelScores,
    types: typeScores, improvementAreas, excludedAttempts, historicalAttempts, unanswered, analyzedQuestions, unknownSubcategories,
    totalQuestions: history.reduce((sum, attempt) => sum + attempt.total, 0),
    totalCorrect: history.reduce((sum, attempt) => sum + attempt.score, 0),
  };
}
