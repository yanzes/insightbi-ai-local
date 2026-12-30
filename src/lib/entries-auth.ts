// Protección de /entradas con una clave del servidor (ENTRIES_ACCESS_KEY).
// La cookie guarda un hash de la clave; la clave nunca se envía al navegador.
// Si ENTRIES_ACCESS_KEY no está configurada, se usa una clave integrada.
// De esa clave integrada solo se guarda aquí su hash SHA-256: la clave en claro
// no está en el código ni en el repositorio (vive en .env.local y en Vercel).

import crypto from "node:crypto";
import { cookies } from "next/headers";

export const ENTRIES_COOKIE = "insightbi_entries";
const MAX_AGE_SECONDS = 8 * 60 * 60;
const MIN_KEY_LENGTH = 8;
export const MAX_KEY_LENGTH = 200;

// Hash SHA-256 de la clave integrada. No permite recuperar la clave en claro.
const BUILT_IN_TOKEN = "e54aa590bbdba303f4a45292e8b7e7167684e9ebe81b85114e0e39f2107a8051";

function accessKey(): string {
  return (process.env.ENTRIES_ACCESS_KEY || "").trim();
}

function activeToken(): string {
  const key = accessKey();
  return key.length >= MIN_KEY_LENGTH ? tokenFor(key) : BUILT_IN_TOKEN;
}

export function entriesProtectionConfigured(): boolean {
  return true;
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
  if (typeof candidate !== "string") return false;
  const clean = candidate.trim();
  if (!clean || clean.length > MAX_KEY_LENGTH) return false;
  return safeEqual(tokenFor(clean), activeToken());
}

export async function isEntriesUnlocked(): Promise<boolean> {
  const store = await cookies();
  const value = store.get(ENTRIES_COOKIE)?.value || "";
  return value.length > 0 && safeEqual(value, activeToken());
}

export async function setEntriesUnlocked(): Promise<void> {
  const store = await cookies();
  store.set(ENTRIES_COOKIE, activeToken(), {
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
