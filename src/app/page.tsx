import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { testSettings } from "@/lib/questions";
import { questionBankStats } from "@/lib/question-bank";
import { logout } from "./auth-actions";
import { startTest } from "./test/actions";

export const instant = false;

export default async function Home() {
  const user = await requireUser();
  const sql = db();
  const bank = await questionBankStats(sql);
  const attempts = await sql<{ id: string; started_at: Date; submitted_at: Date | null; score: number | null; total: number }[]>`
    SELECT a.*, (SELECT count(*)::int FROM attempt_questions q WHERE q.attempt_id = a.id) AS total
    FROM attempts a WHERE user_id = ${user.id} ORDER BY started_at DESC LIMIT 20
  `;
  const { count, minutes } = testSettings(process.env);
  const active = attempts.find((attempt) => !attempt.submitted_at);
  return <main className="container">
    <header className="topbar"><Link href="/" className="brand">M / MATTEPRØVEN</Link><form action={logout}><span className="muted user-email">{user.email}</span><button className="quiet">Logg ut</button></form></header>
    <section className="hero">
      <div><span className="eyebrow">DIN NESTE UTFORDRING</span><h1>Små oppgaver.<br /><em>Store aha-øyeblikk.</em></h1>
        <p>Sett tallforståelsen på prøve. Et rolig grensesnitt, varierte oppgaver og full oversikt underveis.</p></div>
      <div className="math-art" aria-hidden="true"><span>÷</span><span>π</span><span>√</span><span>Σ</span></div>
    </section>
    <section className="card start-card">
      <div><span className="eyebrow">MATEMATISK FERDIGHETSTEST</span><h2>Klar når du er</h2>
        <p className="muted">Svarene lagres underveis. Du får resultatet etter innlevering.</p>
        <p className="muted">Prøvene tilpasses over tid: Vi starter med enklere oppgaver i hvert tema og gir flere utfordringer når du viser mestring.</p>
        <div className="facts"><span><strong>{Math.min(count, bank.count)}</strong> oppgaver</span><span><strong>{minutes}</strong> minutter</span><span><strong>{bank.types}</strong> oppgavetyper tilgjengelig</span></div>
        {bank.count > 0 && bank.count < count && <p className="notice">Oppgavebanken er i oppstartsfasen. Prøven bruker de {bank.count} tilgjengelige oppgavene.</p>}
        {!bank.count && <p role="status" className="notice">Ingen oppgaver er publisert ennå. Prøveansvarlig må importere oppgavebanken før du kan starte.</p>}
      </div>
      {active ? <Link className="button" href={`/test/${active.id}`}>Fortsett prøven →</Link> : <form action={startTest}><button disabled={!bank.count}>Start prøven →</button></form>}
    </section>
    <section className="section"><span className="eyebrow">SLIK FUNGERER DET</span><div className="info-grid">
      <article><span className="step">01</span><h3>Les og løs</h3><p>Skriv svaret, kryss av, velg et alternativ eller sorter i riktig rekkefølge.</p></article>
      <article><span className="step">02</span><h3>Hold oversikten</h3><p>Bytt mellom oppgavene. Nedtellingen viser hvor mye tid du har igjen.</p></article>
      <article><span className="step">03</span><h3>Se resultatet</h3><p>Lever når du er ferdig. Når tiden er ute, vurderes de lagrede svarene.</p></article>
    </div></section>
    <section className="section"><div className="section-heading"><h2>Dine prøver</h2><Link href="/statistics">Se statistikk →</Link></div>
      {!attempts.length ? <p className="muted">Du har ikke startet noen prøver ennå.</p> : <div className="history">{attempts.map((attempt) =>
        <Link key={attempt.id} href={`/test/${attempt.id}`}><span>{attempt.started_at.toLocaleDateString("nb-NO", { dateStyle: "medium", timeZone: "Europe/Oslo" })}</span><strong>{attempt.submitted_at ? `${attempt.score} / ${attempt.total} riktige` : "Påbegynt →"}</strong></Link>)}</div>}
    </section>
    <footer>Matteprøven · En oppgave om gangen. Dette er ikke en normert evnetest.</footer>
  </main>;
}
