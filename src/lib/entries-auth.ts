// Protección de /entradas con una clave del servidor (ENTRIES_ACCESS_KEY).
// La cookie guarda un hash de la clave; la clave nunca se envía al navegador.

import crypto from "node:crypto";
import { cookies } from "next/headers";

export const ENTRIES_COOKIE = "insightbi_entries";
const MAX_AGE_SECONDS = 8 * 60 * 60;
const MIN_KEY_LENGTH = 8;
export const MAX_KEY_LENGTH = 200;

function accessKey(): string {
  return (process.env.ENTRIES_ACCESS_KEY || "").trim();
}

export function entriesProtectionConfigured(): boolean {
  return accessKey().length >= MIN_KEY_LENGTH;
}

function tokenFor(key: string): string {
  return crypto.createHash("sha256").update(`insightbi-entries:${key}`).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

export function verifyEntriesKey(candidate: string): boolean {
  const key = accessKey();
  if (key.length < MIN_KEY_LENGTH) return false;
  if (typeof candidate !== "string") return false;
  const clean = candidate.trim();
  if (!clean || clean.length > MAX_KEY_LENGTH) return false;
  return safeEqual(tokenFor(clean), tokenFor(key));
}

export async function isEntriesUnlocked(): Promise<boolean> {
  const key = accessKey();
  if (key.length < MIN_KEY_LENGTH) return false;
  const store = await cookies();
  const value = store.get(ENTRIES_COOKIE)?.value || "";
  return value.length > 0 && safeEqual(value, tokenFor(key));
}

export async function setEntriesUnlocked(): Promise<void> {
  const store = await cookies();
  store.set(ENTRIES_COOKIE, tokenFor(accessKey()), {
    httpOnly: true,
    sameSite: "strict",
    secure: Boolean(process.env.VERCEL),
    path: "/entradas",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function clearEntriesUnlocked(): Promise<void> {
  const store = await cookies();
  store.set(ENTRIES_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: Boolean(process.env.VERCEL),
    path: "/entradas",
    maxAge: 0,
  });
}
