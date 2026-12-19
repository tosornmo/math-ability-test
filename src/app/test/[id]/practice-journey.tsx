"use client";

import { useRef, useState, type FormEvent } from "react";
import type { CoachingArea, CoachingGuidance, CoachingSkillId } from "../../../lib/coaching";
import type { PracticeProgress, PracticeRequest } from "../../../lib/practice-content";
import { beginPractice, revealPracticeHint, submitPracticeAnswer } from "../practice-actions";

type Mode = PracticeRequest["mode"];
type Exercise = { request: PracticeRequest; prompt: string };

export function PracticeJourney({ attemptId, areas, guidance }: {
  attemptId: string; areas: CoachingArea[]; guidance: CoachingGuidance[];
}) {
  const [skill, setSkill] = useState<CoachingSkillId | "">(areas.length === 1 ? areas[0].skillId : "");
  const [mode, setMode] = useState<Mode>("quick");
  const [exercise, setExercise] = useState<Exercise | null>(null);
  const [progress, setProgress] = useState<PracticeProgress | null>(null);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<{ correct: boolean; strategy: string | null } | null>(null);
  const [hints, setHints] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef<string | null>(null);
  const advice = guidance.find((item) => item.skillId === skill);

  function resetExercise() {
    setExercise(null);
    setProgress(null);
    setAnswer("");
    setFeedback(null);
    setHints([]);
    setError("");
    requestId.current = null;
  }

  async function start() {
    if (!skill || pending) return;
    setPending(true);
    setError("");
    try {
      const previousVariant = exercise?.request.skillId === skill ? exercise.request.variant : null;
      const next = await beginPractice({ attemptId, skillId: skill, mode, previousVariant });
      setExercise({ request: next.request, prompt: next.prompt });
      setProgress(next.progress);
      setAnswer("");
      setFeedback(null);
      setHints([]);
      requestId.current = null;
    } catch (cause) {
      console.error("Kunne ikke starte øvingen.", { name: cause instanceof Error ? cause.name : "Unknown" });
      setError("Øvingen er ikke tilgjengelig akkurat nå. Prøv igjen senere.");
    } finally {
      setPending(false);
    }
  }

  async function hint() {
    if (!exercise || hints.length >= 3 || pending) return;
    setPending(true);
    setError("");
    try {
      const next = await revealPracticeHint(exercise.request, hints.length + 1);
      setHints((current) => [...current, next]);
    } catch (cause) {
      console.error("Kunne ikke hente øvehint.", { name: cause instanceof Error ? cause.name : "Unknown" });
      setError("Hintet kunne ikke hentes. Prøv igjen.");
    } finally {
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!exercise || !answer.trim() || pending || feedback?.correct) return;
    setPending(true);
    setError("");
    requestId.current ??= crypto.randomUUID();
    try {
      const result = await submitPracticeAnswer(exercise.request, answer, requestId.current);
      if (result.status === "invalid") {
        setError("Skriv svaret som et tall, uten enhet. Du kan bruke komma eller punktum.");
      } else {
        setFeedback({ correct: result.correct, strategy: result.strategy });
        setProgress(result.progress);
      }
      requestId.current = null;
    } catch (cause) {
      console.error("Kunne ikke lagre øvesvaret.", { name: cause instanceof Error ? cause.name : "Unknown" });
      setError("Svaret kunne ikke bekreftes lagret. Prøv igjen.");
    } finally {
      setPending(false);
    }
  }

  return <details className="practice-journey">
    <summary><span className="eyebrow">FRIVILLIG ØVING</span>Prøv en ny oppgave</summary>
    <p>Velg et tema og en måte å øve på. Hint er alltid lov, og øvingen endrer ikke prøveresultatet.</p>
    <fieldset disabled={pending}>
      <legend>Hva vil du øve på?</legend>
      <div className="quest-topics">{areas.map((area) => <label key={area.skillId}>
        <input type="radio" name={`practice-skill-${attemptId}`} value={area.skillId} checked={skill === area.skillId}
          onChange={() => { setSkill(area.skillId); resetExercise(); }} />{area.label}
      </label>)}</div>
    </fieldset>
    <fieldset disabled={pending}>
      <legend>Velg en liten utfordring</legend>
      <div className="quest-topics">
        {([
          ["quick", "En rask oppgave"],
          ["practical", "Et eksempel fra hverdagen"],
          ["explain", "Forklar et steg"],
        ] as const).map(([value, label]) => <label key={value}>
          <input type="radio" name={`practice-mode-${attemptId}`} value={value} checked={mode === value}
            onChange={() => { setMode(value); resetExercise(); }} />{label}
        </label>)}
      </div>
    </fieldset>
    {advice && <p className="small muted">KI-generert tematips: {advice.tip}</p>}
    <button type="button" disabled={!skill || pending} onClick={() => void start()}>
      {exercise ? "Prøv en annen oppgave" : "Start øvingen"}
    </button>
    {exercise && <div className="practice-exercise">
      <h3>Din øveoppgave</h3>
      <p className="practice-prompt">{exercise.prompt}</p>
      {mode === "explain" && <p>Forklar gjerne ett steg høyt eller for deg selv. Du trenger ikke skrive det inn.</p>}
      <form onSubmit={(event) => void submit(event)}>
        <label htmlFor={`practice-answer-${attemptId}`}>Ditt svar – skriv bare tallet</label>
        <input id={`practice-answer-${attemptId}`} inputMode="decimal" value={answer} maxLength={64}
          disabled={pending || !!feedback?.correct} onChange={(event) => {
            setAnswer(event.target.value); setFeedback(null); requestId.current = null;
          }} />
        <div className="actions">
          <button type="submit" disabled={!answer.trim() || pending || !!feedback?.correct}>Sjekk svaret</button>
          <button type="button" className="secondary" disabled={pending || hints.length >= 3} onClick={() => void hint()}>
            {["Gi meg et hint", "Vis første steg", "Vis løsningen", "Løsningen er vist"][hints.length]}
          </button>
        </div>
      </form>
      {hints.map((text, index) => <p className="practice-hint" key={index}>
        <strong>{["Hint", "Første steg", "Løsning"][index]}: </strong>{text}
      </p>)}
      {feedback && <p className="notice" role="status">{feedback.correct
        ? <>Riktig svar! {feedback.strategy}</>
        : "Ikke helt ennå. Du kan prøve igjen eller be om et hint – det er en del av læringen."}</p>}
      {progress && <div className="practice-progress">
        <p>Du har levert {progress.total} svarforsøk i dette temaet.</p>
        {progress.recent.length > 0 && <><p className="small muted">De siste svarforsøkene dine:</p>
          <ul>{progress.recent.map((item, index) => <li key={`${item.at}-${index}`}>
            <span className="practice-prompt">{item.prompt ?? "Tidligere øveoppgave"}</span><br />
            {item.correct ? "Riktig svar" : "Ikke riktig ennå"} · {new Date(item.at).toLocaleDateString("nb-NO", { timeZone: "Europe/Oslo" })}
          </li>)}</ul></>}
        <p className="small muted">Dette viser øving, ikke en vurdering av hva du har mestret.</p>
      </div>}
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
    <p className="small muted">Oppgavene og rettingen er laget lokalt. Ingen elevsvar sendes til OpenAI.</p>
  </details>;
}
