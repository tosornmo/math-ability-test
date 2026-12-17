import { expect, it } from "vitest";
import { hashPassword, hashToken, newToken, verifyPassword } from "../src/lib/password";

it("salts passwords, verifies them and rejects incorrect passwords", async () => {
  const password = "test-password-not-for-use";
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  expect(first).not.toEqual(second);
  expect(await verifyPassword(password, first)).toBe(true);
  expect(await verifyPassword("incorrect-password", first)).toBe(false);
});

it("produces unique invitation/session tokens stored only as digests", () => {
  const first = newToken();
  expect(first).not.toEqual(newToken());
  expect(hashToken(first)).toHaveLength(64);
  expect(hashToken(first)).not.toEqual(first);
});
