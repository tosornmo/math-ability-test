import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { finalizeAttempt } from "@/lib/attempts";
import { answerSchema, publicQuestion, questionSchema, type Answer } from "@/lib/questions";
import { TestRunner } from "./test-runner";
import { AnswerReview } from "./answer-review";

export const instant = false;

export default async function TestPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [attempt] = await db()<{ expires_at: Date; submitted_at: Date | null; score: number | null; expired: boolean }[]>`
    SELECT expires_at, submitted_at, score, expires_at <= clock_timestamp() AS expired FROM attempts WHERE id = ${id} AND user_id = ${user.id}
  `;
  if (!attempt) notFound();
  if (!attempt.submitted_at && attempt.expired) {
    await finalizeAttempt(id, user.id);
    redirect(`/test/${id}`);
  }
  const rows = await db()<{ position: number; question: unknown; answer: Answer | null; is_correct: boolean | null }[]>`
    SELECT position, question, answer, is_correct FROM attempt_questions WHERE attempt_id = ${id} ORDER BY position
  `;
  if (attempt.submitted_at) return <main className="container">
    <header className="topbar"><Link href="/" className="brand">M / MATTEPRØVEN</Link><Link href="/">Til oversikten →</Link></header>
    <section className="card result"><span className="eyebrow">PRØVEN ER LEVERT</span><h1>Godt jobbet.</h1>
      <div className="score">{attempt.score}<span> / {rows.length}</span></div><p>riktige svar</p>
      <p className="muted">Resultatet viser antall helt riktige oppgaver. Det gis ikke delpoeng.</p>
      <p className="notice">Dette er ikke en normert evnetest. Resultatet er ikke en IQ-skår eller en vurdering av generell intelligens.</p>
      <div className="actions result-actions"><Link href="/statistics" className="button">Se statistikk</Link><Link href="/" className="button secondary">Tilbake til oversikten</Link></div>
    </section>
    <AnswerReview score={attempt.score} items={rows.map((row) => ({
      position: row.position, question: questionSchema.parse(row.question),
      answer: answerSchema.nullable().parse(row.answer), isCorrect: row.is_correct,
    }))} />
  </main>;
  return <TestRunner id={id} expiresAt={attempt.expires_at.toISOString()} items={rows.map((row) => ({
    position: row.position, question: publicQuestion(questionSchema.parse(row.question)), answer: row.answer,
  }))} />;
}
