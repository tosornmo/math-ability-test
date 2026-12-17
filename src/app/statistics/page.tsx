import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { statisticsForUser } from "@/lib/statistics-data";
import { performanceTrend, type Breakdown } from "@/lib/statistics";
import { ProgressChart } from "./progress-chart";

export const instant = false;

const typeNames: Record<string, string> = {
  text: "Skrivesvar", single: "Ett alternativ", multiple: "Flere alternativer", order: "Sortering",
};

function percentage(correct: number, total: number) {
  return Math.round(correct / total * 100);
}

function decimal(value: number) {
  return value.toLocaleString("nb-NO", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

function BreakdownTable({ title, groups, labels }: { title: string; groups: Breakdown[]; labels?: Record<string, string> }) {
  if (!groups.length) return null;
  return <section className="card stats-panel">
    <h2>{title}</h2>
    <div className="stats-table-wrap"><table className="stats-table">
      <thead><tr><th scope="col">Område</th><th scope="col">Riktige</th><th scope="col">Andel</th><th scope="col">Ubesvart</th></tr></thead>
      <tbody>{groups.map((group) => <tr key={group.name}>
        <th scope="row">{labels?.[group.name] ?? group.name}</th>
        <td>{group.correct} / {group.total}</td>
        <td>{percentage(group.correct, group.total)} %</td><td>{group.unanswered}</td>
      </tr>)}</tbody>
    </table></div>
  </section>;
}

export default async function StatisticsPage() {
  const user = await requireUser();
  const stats = await statisticsForUser(user.id);
  const [latest, previous] = stats.history;
  const difference = latest && previous
    ? Math.round((latest.score / latest.total - previous.score / previous.total) * 1000) / 10
    : null;
  const trend = performanceTrend(stats.history);
  const trendNames = { improving: "Fremgang", falling: "Tilbakegang", steady: "Stabilt" };
  return <main className="container">
    <header className="topbar"><Link href="/" className="brand">M / MATTEPRØVEN</Link><Link href="/">Til oversikten →</Link></header>
    <div className="stats-heading"><span className="eyebrow">DIN STATISTIKK</span><h1>Se utviklingen din.</h1>
      <p className="muted">Bare du ser denne oversikten. Den bygger på prøver du har levert.</p></div>
    {!latest ? <section className="card"><h2>Ingen leverte prøver ennå</h2>
      <p className="muted">Når du har fullført en prøve, ser du resultatene dine her.</p><Link className="button" href="/">Til oversikten</Link>
    </section> : <>
      <div className="stats-summary">
        <section className="card"><span className="eyebrow">LEVERTE PRØVER</span><strong>{stats.history.length}</strong><p>prøver totalt</p></section>
        <section className="card"><span className="eyebrow">SISTE RESULTAT</span><strong>{percentage(latest.score, latest.total)} %</strong><p>{latest.score} av {latest.total} riktige</p></section>
        <section className="card"><span className="eyebrow">SAMLET RESULTAT</span><strong>{percentage(stats.totalCorrect, stats.totalQuestions)} %</strong><p>{stats.totalCorrect} av {stats.totalQuestions} riktige</p></section>
        <section className="card"><span className="eyebrow">ENDRING FRA FORRIGE</span><strong>{difference === null ? "–" : `${difference > 0 ? "+" : ""}${difference}`}</strong><p>{difference === null ? "Krever minst to prøver" : "prosentpoeng"}</p></section>
      </div>
      <p className="notice">Endringer viser prøveprestasjon, ikke et sikkert mål på læring. Oppgavene varierer mellom prøvene, og nivåene er foreløpige, ikke dokumenterte vanskelighetsgrader.</p>
      <section className="card stats-panel"><h2>Resultater over tid</h2>
        <ProgressChart history={stats.history} />
        <div className="trend-summary">
          <h3>Utvikling: {trend ? trendNames[trend.status] : "For lite data"}</h3>
          {trend ? <p>De siste tre prøvene har i snitt {decimal(trend.recentAverage)} % riktige,
            mot {decimal(trend.earlierAverage)} % i de tre foregående.
            Endring: {trend.change > 0 ? "+" : ""}{decimal(trend.change)} prosentpoeng.</p>
            : <p>Du trenger seks leverte prøver for å vurdere utviklingen ({stats.history.length} av 6).</p>}
          <p className="muted small">Hver prøve teller likt. Endringen beregnes før gjennomsnittene avrundes, og avrundes til én desimal. Minst +5 prosentpoeng gir fremgang, høyst −5 gir tilbakegang; ellers er resultatet stabilt.</p>
        </div>
        <p className="muted small">De 10 siste leverte prøvene.</p>
        <ol className="stats-history">{stats.history.slice(0, 10).map((attempt) => <li key={attempt.id}>
          <Link href={`/test/${attempt.id}`}>{attempt.submittedAt.toLocaleString("nb-NO", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Oslo" })}</Link>
          <progress value={attempt.score} max={attempt.total} aria-label={`Riktige svar: ${attempt.score} av ${attempt.total}`} />
          <strong>{attempt.score} / {attempt.total} ({percentage(attempt.score, attempt.total)} %)</strong>
        </li>)}</ol>
        {stats.history.length > 10 && <details><summary>Vis eldre prøver</summary>
          <ol className="stats-history">{stats.history.slice(10).map((attempt) => <li key={attempt.id}>
            <Link href={`/test/${attempt.id}`}>{attempt.submittedAt.toLocaleString("nb-NO", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Oslo" })}</Link>
            <progress value={attempt.score} max={attempt.total} aria-label={`Riktige svar: ${attempt.score} av ${attempt.total}`} />
            <strong>{attempt.score} / {attempt.total} ({percentage(attempt.score, attempt.total)} %)</strong>
          </li>)}</ol>
        </details>}
      </section>
      <section className="card stats-panel"><h2>Mulige øvingsområder</h2>
        <p className="muted small">Områder under 80 % riktige, med minst fem oppgaver. Ubesvarte oppgaver teller som feil; deltemaer prioriteres når de har nok data.</p>
        {stats.improvementAreas.length ? <ul>{stats.improvementAreas.map((group) =>
          <li key={group.name}><strong>{group.name}</strong>: {group.correct} av {group.total} riktige ({percentage(group.correct, group.total)} %), {group.unanswered} ubesvart</li>)}</ul>
          : <p>Ingen områder med tilstrekkelig datagrunnlag er under grensen.</p>}
      </section>
      {stats.excludedAttempts > 0 && <p role="status" className="notice">{stats.excludedAttempts} prøver er utelatt fra detaljstatistikken fordi oppgaveresultatene ikke stemmer med den lagrede totalskåren. De lagrede totalskårene vises fortsatt over.</p>}
      {stats.historicalAttempts > 0 && <p className="notice">Eldre oppgaver er vurdert på nytt med gjeldende rettingsregler. Manglende nivå vises som ukjent og manglende deltema utelates fra deltematabellen, ikke som anslag.</p>}
      <p className="muted small stats-note">{stats.unanswered} av {stats.analyzedQuestions} analyserte oppgaver er ubesvart. Andeler nedenfor er antall riktige delt på alle oppgaver, inkludert ubesvarte.</p>
      {stats.unknownSubcategories > 0 && <p className="muted small">{stats.unknownSubcategories} analyserte oppgaver har ukjent deltema og er ikke med i deltematabellen.</p>}
      <div className="stats-grid">
        <BreakdownTable title="Etter kategori" groups={stats.categories} />
        <BreakdownTable title="Etter foreløpig nivå" groups={stats.levels} />
        <BreakdownTable title="Etter oppgavetype" groups={stats.types} labels={typeNames} />
        <BreakdownTable title="Etter kjent deltema" groups={stats.subcategories} />
      </div>
    </>}
    <footer>Dette er ikke en normert evnetest eller en IQ-skår.</footer>
  </main>;
}
