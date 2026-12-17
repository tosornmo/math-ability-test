"use client";

import { useActionState } from "react";
import { authenticate } from "../auth-actions";

export function LoginForm({ invite = "" }: { invite?: string }) {
  const [state, action, pending] = useActionState(authenticate, { error: "" });
  return <form action={action} className="stack">
    <input type="hidden" name="invite" value={invite} />
    <label>E-post<input required name="email" type="email" autoComplete="email" maxLength={254} /></label>
    <label>Passord<input required name="password" type="password" minLength={12} maxLength={128}
      autoComplete={invite ? "new-password" : "current-password"} /></label>
    {invite && <p className="muted">Velg et passord på minst 12 tegn. Bruk e-postadressen invitasjonen ble sendt til.</p>}
    {state.error && <p role="alert" className="error">{state.error}</p>}
    <button disabled={pending}>{pending ? "Vennligst vent …" : invite ? "Opprett konto" : "Logg inn"}</button>
  </form>;
}
