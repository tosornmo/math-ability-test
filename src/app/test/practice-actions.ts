"use server";

import { requireUser } from "../../lib/auth";
import { db } from "../../lib/db";
import { practiceHint, recordPracticeAnswer, startPractice } from "../../lib/practice";
import type { PracticeRequest } from "../../lib/practice-content";

export async function beginPractice(input: { attemptId: string; skillId: string; mode: string; previousVariant: number | null }) {
  const user = await requireUser();
  return startPractice(db(), user.id, input);
}

export async function revealPracticeHint(input: PracticeRequest, level: number) {
  const user = await requireUser();
  return practiceHint(db(), user.id, input, level);
}

export async function submitPracticeAnswer(input: PracticeRequest, answer: string, requestId: string) {
  const user = await requireUser();
  return db().begin((sql) => recordPracticeAnswer(sql, user.id, input, answer, requestId));
}
