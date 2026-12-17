import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const instant = false;

export default async function Login({ searchParams }: { searchParams: Promise<{ invite?: string }> }) {
  if (await currentUser()) redirect("/");
  const { invite } = await searchParams;
  return <main className="auth-layout">
    <section className="auth-intro">
      <Link href="/" className="brand">M / MATTEPRØVEN</Link>
      <span className="eyebrow">ETT STEG OM GANGEN</span>
      <h1>La tallene<br />utfordre deg.</h1>
      <p>En enkel, fokusert prøve i matematikk. Les, tenk og svar i ditt eget tempo – innenfor tidsrammen.</p>
      <div className="formula" aria-hidden="true">x² + y² = muligheter</div>
    </section>
    <section className="card login-card">
      <span className="eyebrow">VELKOMMEN</span>
      <h2>{invite ? "Du er invitert" : "Klar for en utfordring?"}</h2>
      <p className="muted">{invite ? "Opprett kontoen din for å komme i gang." : "Logg inn for å starte eller fortsette prøven."}</p>
      <LoginForm invite={invite} />
      <p className="small muted">Kun for inviterte deltakere. Kontakt prøveansvarlig for invitasjon eller hjelp med passord.</p>
    </section>
  </main>;
}
