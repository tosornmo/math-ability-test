"use server";

import { z } from "zod";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { allowAuth, createSession, sessionCookie } from "@/lib/auth";
import { hashPassword, hashToken, verifyPassword } from "@/lib/password";

const credentials = z.object({
  email: z.email().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(12).max(128),
});

export async function authenticate(_: { error: string }, form: FormData) {
  const parsed = credentials.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Oppgi gyldig e-post og et passord på 12–128 tegn." };
  const { email, password } = parsed.data;
  if (!await allowAuth(email)) return { error: "For mange forsøk. Prøv igjen om 15 minutter." };
  const invite = form.get("invite");
  let userId: string;
  if (typeof invite === "string" && invite) {
    const passwordHash = await hashPassword(password);
    const result = await db().begin(async (sql) => {
      const [invitation] = await sql`
        SELECT token_hash FROM invitations WHERE token_hash = ${hashToken(invite)}
        AND email = ${email} AND used_at IS NULL AND expires_at > now() FOR UPDATE
      `;
      if (!invitation) return null;
      const [user] = await sql<{ id: string }[]>`
        INSERT INTO users (email, password_hash) VALUES (${email}, ${passwordHash})
        ON CONFLICT (email) DO NOTHING RETURNING id
      `;
      if (!user) return null;
      await sql`UPDATE invitations SET used_at = now() WHERE token_hash = ${hashToken(invite)}`;
      return user.id;
    });
    if (!result) return { error: "Invitasjonen er ugyldig, utløpt eller allerede brukt. Har du konto, bruk innlogging." };
    userId = result;
  } else {
    const [user] = await db()<{ id: string; password_hash: string }[]>`SELECT id, password_hash FROM users WHERE email = ${email}`;
    // Perform the same password work for unknown accounts.
    const dummy = `${"0".repeat(32)}:${"0".repeat(128)}`;
    const valid = await verifyPassword(password, user?.password_hash ?? dummy);
    if (!user || !valid) return { error: "Feil e-post eller passord." };
    userId = user.id;
  }
  await createSession(userId);
  redirect("/");
}

export async function logout() {
  const jar = await cookies();
  const token = jar.get(sessionCookie)?.value;
  if (token) await db()`DELETE FROM sessions WHERE token_hash = ${hashToken(token)}`;
  jar.delete(sessionCookie);
  redirect("/login");
}
