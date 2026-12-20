"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Answer, PublicQuestion } from "@/lib/questions";
import { saveAnswer, submitTest } from "../actions";
import { SortAnswer } from "./sort-answer";
import { QuestionChart } from "./question-chart";

type Item = { position: number; question: PublicQuestion; answer: Answer | null; level: number | null };
const labels = { text: "Skriv svaret", multiple: "Velg alle riktige", single: "Velg ett alternativ", order: "Sorter alternativene" };

export function TestRunner({ id, expiresAt, items }: { id: string; expiresAt: string; items: Item[] }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState(items.map((item) => item.answer));
  const [remaining, setRemaining] = useState<number | null>(null);
  const [saving, setSaving] = useState(0);
  const [finishing, setFinishing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState<Record<number, Answer>>({});
  const queue = useRef(Promise.resolve());
  const failedRef = useRef<Record<number, Answer>>({});
  const finishLock = useRef(false);
  const autoSubmitted = useRef(false);
  const finishRef = useRef<() => Promise<void>>(async () => {});

  async function finish() {
    if (finishLock.current) return;
    finishLock.current = true;
    setFinishing(true);
    setError("");
    try {
      await queue.current;
      if (Object.keys(failedRef.current).length && Date.now() < Date.parse(expiresAt)) {
        setError("Noen svar er ikke lagret. Prøv lagring på nytt før du leverer.");
        return;
      }
      await submitTest(id);
      router.refresh();
    } catch (cause) {
      console.error("Innlevering mislyktes", cause);
      setError("Kunne ikke levere prøven. Svarene som er lagret, er bevart. Prøv igjen.");
    } finally {
      finishLock.current = false;
      setFinishing(false);
    }
  }

  useEffect(() => { finishRef.current = finish; });

  useEffect(() => {
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000));
      setRemaining(seconds);
      if (seconds === 0 && !autoSubmitted.current) {
        autoSubmitted.current = true;
        void finishRef.current();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (saving || Object.keys(failed).length) event.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [saving, failed]);

  function update(position: number, answer: Answer) {
    setAnswers((previous) => previous.map((value, i) => i === position ? answer : value));
    setSaving((count) => count + 1);
    queue.current = queue.current.then(async () => {
      try {
        const result = await saveAnswer(id, position, answer);
        if (!result.saved) {
          setError("Tiden er ute eller prøven er levert. Dette svaret ble ikke lagret.");
          return;
        }
        delete failedRef.current[position];
        setFailed({ ...failedRef.current });
      } catch (cause) {
        console.error("Lagring mislyktes", cause);
        failedRef.current[position] = answer;
        setFailed({ ...failedRef.current });
        setError("Et svar kunne ikke lagres. Kontroller forbindelsen og prøv lagring på nytt.");
      } finally {
        setSaving((count) => count - 1);
      }
    });
  }

  const item = items[index];
  const question = item.question;
  const answer = answers[index];
  const selected = Array.isArray(answer) ? answer : [];
  const disabled = finishing || remaining === 0;
  const answered = answers.filter((value) => value !== null && value !== "" && (!Array.isArray(value) || value.length > 0)).length;
  return <main className="container">
    <header className="topbar"><Link href="/" className="brand">M / MATTEPRØVEN</Link>
      <span className={`timer ${remaining !== null && remaining < 120 ? "urgent" : ""}`} role="timer" aria-label="Tid igjen">
        ◷ {remaining === null ? "–:––" : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`}
      </span></header>
    <div className="test-heading"><div><span className="eyebrow">DIN PRØVE</span><h1>En oppgave om gangen.</h1></div><span className="muted">{answered} av {items.length} besvart</span></div>
    <progress max={items.length} value={answered} aria-label="Besvarte oppgaver" />
    <div className="test-layout"><aside className="card navigator"><h3>Oppgaver</h3><div className="question-grid">{items.map((entry, i) =>
      <button key={entry.position} className={`${index === i ? "current" : ""} ${answers[i] !== null && answers[i] !== "" && (!Array.isArray(answers[i]) || answers[i].length > 0) ? "answered" : ""}`}
        aria-label={`Oppgave ${i + 1}`} aria-current={index === i ? "step" : undefined} onClick={() => setIndex(i)}>{i + 1}</button>)}</div>
      <p className="muted small">Du kan gå tilbake og endre svarene før du leverer.</p></aside>
      <section className="card question-card">
        <div className="question-meta"><span className="eyebrow">OPPGAVE {index + 1} / {items.length}</span>
          <div className="question-badges"><span className="badge">{question.category}</span>
            <span className="badge">{item.level === null ? "Nivå ikke oppgitt" : `Nivå ${item.level}`}</span>
          </div>
        </div>
        <h2>{question.prompt}</h2><p className="muted">{labels[question.type]}</p>
        {question.chart && <QuestionChart chart={question.chart} />}
        <fieldset disabled={disabled} className="answer-fieldset"><legend className="sr-only">{question.prompt}</legend>
          {question.type === "text" && <label>Ditt svar<input value={typeof answer === "string" ? answer : ""} maxLength={2000} autoComplete="off" onChange={(event) => update(index, event.target.value)} placeholder="Skriv svaret her" /></label>}
          {question.type === "single" && <div className="options">{question.options.map((option) => <label className={`option ${answer === option.id ? "selected" : ""}`} key={option.id}><input type="radio" name={`question-${index}`} checked={answer === option.id} onChange={() => update(index, option.id)} /><span className="option-content">{option.label}{option.chart && <QuestionChart chart={option.chart} />}</span></label>)}</div>}
          {question.type === "multiple" && <div className="options">{question.options.map((option) => <label className={`option ${selected.includes(option.id) ? "selected" : ""}`} key={option.id}><input type="checkbox" checked={selected.includes(option.id)} onChange={(event) => update(index, event.target.checked ? [...selected, option.id] : selected.filter((value) => value !== option.id))} /><span className="option-content">{option.label}{option.chart && <QuestionChart chart={option.chart} />}</span></label>)}</div>}
          {question.type === "order" && <SortAnswer key={index} options={question.options} value={selected} onChange={(value) => update(index, value)} disabled={disabled} />}
        </fieldset>
        <div className="question-footer"><button className="secondary" disabled={!index} onClick={() => setIndex(index - 1)}>← Forrige</button>
          <span className="small muted" role="status">{saving ? "Lagrer …" : Object.keys(failed).length ? "Ikke alle svar er lagret" : "Alle endringer er lagret"}</span>
          {index < items.length - 1 ? <button className="secondary" onClick={() => setIndex(index + 1)}>Neste →</button> : <button disabled={disabled || saving > 0} onClick={() => setConfirm(true)}>Lever prøven</button>}
        </div>
      </section>
    </div>
    {error && <div role="alert" className="notice error">{error}
      {Object.keys(failed).length > 0 && !disabled && <button className="secondary" disabled={saving > 0} onClick={() => { setError(""); Object.entries(failed).forEach(([position, value]) => update(Number(position), value)); }}>Prøv lagring på nytt</button>}
      {remaining === 0 && <button disabled={finishing} onClick={() => void finish()}>Prøv innlevering på nytt</button>}
    </div>}
    {confirm && <section className="card confirm" role="region" aria-label="Bekreft innlevering"><h2>Vil du levere?</h2><p>Du har besvart {answered} av {items.length} oppgaver. Du kan ikke endre svarene etterpå.</p>
      <div className="actions"><button disabled={finishing || saving > 0} onClick={() => void finish()}>{finishing ? "Leverer …" : "Ja, lever prøven"}</button><button className="secondary" disabled={finishing} onClick={() => setConfirm(false)}>Fortsett prøven</button></div></section>}
    <footer>Du kan lukke siden og fortsette senere. Tiden fortsetter å løpe.</footer>
  </main>;
}
