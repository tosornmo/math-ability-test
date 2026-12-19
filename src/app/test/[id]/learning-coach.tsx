import type { ReactNode } from "react";
import { buildCoachingPlan, coachingModelSchema, defaultCoachingModel, type CoachingGuidance, type CoachingPlan } from "../../../lib/coaching";
import { readCoachingGuidance } from "../../../lib/coaching-cache";
import { db } from "../../../lib/db";
import type { StatisticsAttempt } from "../../../lib/statistics";
import { readCoachingQuest } from "../../../lib/coaching-quests";
import { CoachingMiniQuest } from "./coaching-quest";
import { PracticeJourney } from "./practice-journey";

type Props = {
  plan: CoachingPlan;
  guidance: CoachingGuidance[];
  status: "ready" | "missing" | "unavailable" | "not_configured";
  children?: ReactNode;
};

export function CoachingCard({ plan, guidance, status, children }: Props) {
  return <section className="card learning-coach" aria-labelledby="learning-coach-heading">
    <span className="eyebrow">ET LITE STEG VIDERE</span>
    <h2 id="learning-coach-heading">Din neste lille økt</h2>
    {!plan.consistent ? <p className="notice" role="status">Denne prøven har eldre retting som ikke stemmer med poengsummen.
      Vi lager derfor ikke øveforslag fra den. Du kan fortsatt se gjennom svarene nedenfor.</p> : <>
      {plan.strength ? <p><strong>Dette fikk du til: </strong>Du svarte riktig på {plan.strength.correct} av {plan.strength.total} oppgaver
        {" "}om {plan.strength.label.toLocaleLowerCase("nb-NO")} på denne prøven.</p>
        : <p>{plan.allCorrect ? "Alle svarene dine var riktige. Prøv å forklare en av løsningene med egne ord."
          : plan.correct > 0 ? `Du løste ${plan.correct} av ${plan.total} oppgaver riktig. Ta ett lite steg videre om gangen.`
          : "Du har fullført prøven. Begynn med én oppgave, og ta ett steg om gangen."}</p>}
      {plan.focus.length > 0 && <>
        <p className="coach-goal"><strong>Ditt lille mål: </strong>Velg ett tema nedenfor og øv i omtrent fem minutter.</p>
        <div className="coach-focus">{plan.focus.map((area, index) => {
          const advice = guidance.find((item) => item.skillId === area.skillId);
          return <details key={area.skillId} open={index === 0}>
            <summary><h3>{area.label}</h3></summary>
            <p className="small muted">{area.total - area.correct} av {area.total} oppgaver var feil eller ubesvart.
              {area.total < 3 && " Et mulig øvetema – basert på få oppgaver."}</p>
            {advice && <><p><strong>Tips: </strong>{advice.tip}</p><p><strong>Prøv selv: </strong>{advice.practice}</p></>}
          </details>;
        })}</div>
        {guidance.length > 0 && <p className="small muted coach-disclosure">Tipsene er laget med KI og gjenbrukes for samme tema.
          Ingen elevsvar eller personopplysninger sendes til OpenAI. KI-tips kan ta feil; spør læreren hvis noe er uklart.</p>}
      </>}
      {status !== "ready" && plan.missionAreas.length > 0 && <p className="notice" role="status">KI-tips er ikke tilgjengelige akkurat nå.
        Forslagene over er valgt lokalt fra svarene dine. Du kan fortsatt bruke gjennomgangen nedenfor.</p>}
      {children}
      {plan.unmapped > 0 && <p className="small muted">Noen oppgaver mangler kjente temaopplysninger og er ikke brukt i øveforslagene.
        Du finner dem fortsatt i gjennomgangen nedenfor.</p>}
    </>}
  </section>;
}

export async function LearningCoach({ attempt }: { attempt: StatisticsAttempt }) {
  const plan = buildCoachingPlan(attempt);
  if (!plan.consistent || !plan.missionAreas.length) return <CoachingCard plan={plan} guidance={[]} status="ready" />;
  const result = process.env.OPENAI_KEY
    ? await readCoachingGuidance(db(), plan.focus.map((area) => area.skillId),
      coachingModelSchema.parse(process.env.OPENAI_COACHING_MODEL ?? defaultCoachingModel))
    : { status: "not_configured" as const, guidance: [] };
  const completed = result.status === "unavailable" || result.status === "not_configured"
    ? null : await readCoachingQuest(db(), attempt.id);
  return <CoachingCard plan={plan} guidance={[...result.guidance]} status={result.status}>
    <PracticeJourney attemptId={attempt.id} areas={plan.missionAreas} guidance={[...result.guidance]} />
    {result.status !== "unavailable" && result.status !== "not_configured" &&
      <CoachingMiniQuest attemptId={attempt.id} areas={plan.missionAreas} completed={completed} />}
  </CoachingCard>;
}
