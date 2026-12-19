"use server";

import { requireUser } from "../../lib/auth";
import { db } from "../../lib/db";
import { completeCoachingQuest } from "../../lib/coaching-quests";

export async function finishCoachingQuest(attemptId: string, skillId: string) {
  const user = await requireUser();
  return db().begin((sql) => completeCoachingQuest(sql, user.id, attemptId, skillId));
}
