import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "./db";
import { hashToken, newToken } from "./password";

export const sessionCookie = "math-session";

export async function currentUser() {
  const token = (await cookies()).get(sessionCookie)?.value;
  if (!token) return null;
  const [user] = await db()<{ id: string; email: string }[]>`
    SELECT u.id, u.email FROM users u JOIN sessions s ON s.user_id = u.id
    WHERE s.token_hash = ${hashToken(token)} AND s.expires_at > now()
  `;
  return user ?? null;
}

export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

export async function createSession(userId: string) {
  const token = newToken();
  const expires = new Date(Date.now() + 7 * 86400_000);
  await db()`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (${hashToken(token)}, ${userId}, ${expires})`;
  (await cookies()).set(sessionCookie, token, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", expires,
  });
}

export async function allowAuth(email: string) {
  const [limit] = await db()<{ attempts: number }[]>`
    INSERT INTO auth_limits (key, attempts, resets_at)
    VALUES (${hashToken(email)}, 1, now() + interval '15 minutes')
    ON CONFLICT (key) DO UPDATE SET
      attempts = CASE WHEN auth_limits.resets_at < now() THEN 1 ELSE auth_limits.attempts + 1 END,
      resets_at = CASE WHEN auth_limits.resets_at < now() THEN now() + interval '15 minutes' ELSE auth_limits.resets_at END
    RETURNING attempts
  `;
  return limit.attempts <= 10;
}
