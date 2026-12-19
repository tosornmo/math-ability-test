"use client";

import { useState } from "react";
import { coachingSkills, type CoachingArea, type CoachingQuest, type CoachingSkillId } from "../../../lib/coaching";
import { finishCoachingQuest } from "../coaching-actions";

export function CoachingMiniQuest({ attemptId, areas, completed }: {
  attemptId: string; areas: CoachingArea[]; completed: CoachingQuest | null;
}) {
  const [completion, setCompletion] = useState(completed);
  const [selected, setSelected] = useState<CoachingSkillId | "">(areas.length === 1 ? areas[0].skillId : "");
  const [reflected, setReflected] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function finish() {
    if (!selected || !reflected || pending) return;
    setPending(true);
    setError("");
    try {
      setCompletion(await finishCoachingQuest(attemptId, selected));
    } catch (cause) {
      console.error("Kunne ikke lagre minioppdraget.", { name: cause instanceof Error ? cause.name : "Unknown" });
      setError("Minioppdraget kunne ikke bekreftes lagret. Prøv igjen; innsatsen din er like verdifull.");
    } finally {
      setPending(false);
    }
  }

  if (completion) {
    const skill = coachingSkills.find((skill) => skill.id === completion.skillId);
    if (!skill) throw new Error("Unknown completed coaching skill.");
    return <div className="coach-quest quest-earned" role="status">
      <span className="quest-badge">Innsatsmerke: Løsningsutforsker</span>
      <h3>Du tok et steg videre!</h3>
      <p>Du har registrert at du prøvde på nytt og forklarte et steg om {skill.label.toLocaleLowerCase("nb-NO")}.</p>
      <p className="small muted">Merket viser egenrapportert innsats, ikke en ny retting eller ekstra poeng på prøven.
        Det er lagret, og du trenger ikke samle merker hver dag.</p>
    </div>;
  }
  return <details className="coach-quest">
    <summary><span className="eyebrow">FRIVILLIG MINIOPPDRAG</span>Lås opp innsatsmerket «Løsningsutforsker»</summary>
    <p>Velg ett tema. Prøv en oppgave fra gjennomgangen på nytt uten å se på fasiten, og forklar ett steg med egne ord.
      Du trenger ikke få alt riktig for å fullføre.</p>
    <fieldset disabled={pending}>
      <legend>Hva vil du øve på?</legend>
      <div className="quest-topics">{areas.map((area) => <label key={area.skillId}>
        <input type="radio" name={`quest-${attemptId}`} value={area.skillId}
          checked={selected === area.skillId} onChange={() => setSelected(area.skillId)} />{area.label}
      </label>)}</div>
      <label className="quest-reflection"><input type="checkbox" checked={reflected} onChange={(event) => setReflected(event.target.checked)} />
        Jeg har prøvd på nytt og forklart et steg.</label>
    </fieldset>
    <button type="button" disabled={!selected || !reflected || pending} onClick={() => void finish()}>
      {pending ? "Lagrer innsatsen …" : "Fullfør minioppdraget"}
    </button>
    {error && <p className="error" role="alert">{error}</p>}
    <p className="small muted">Dette er egenvurdering. Ingen poeng trekkes fra, og merket endrer ikke prøveresultatet.</p>
  </details>;
}
