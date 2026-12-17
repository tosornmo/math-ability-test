"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="container"><section className="card"><h1>Noe gikk galt</h1>
    <p role="alert">Vi kunne ikke fullføre forespørselen. Prøv igjen. Kontakt prøveansvarlig hvis problemet fortsetter.</p>
    <button onClick={reset}>Prøv igjen</button></section></main>;
}
