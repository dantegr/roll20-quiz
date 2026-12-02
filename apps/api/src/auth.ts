import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Request, Response } from "express";
import { db } from "./db";

const derive = promisify(scrypt);
export const token = () => randomBytes(32).toString("base64url");
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const cookie = "popquiz_session";
const ttl = 12 * 60 * 60 * 1000;
const cookieSettings = { httpOnly: true, sameSite: "strict" as const, secure: process.env.COOKIE_SECURE !== "false", path: "/" };
export async function passwordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + (await derive(password, salt, 64) as Buffer).toString("hex");
}
export async function checkPassword(password: string, stored?: string) {
  const [salt, key] = (stored ?? "00000000000000000000000000000000:" + "0".repeat(128)).split(":");
  const derived = await derive(password, salt, 64) as Buffer;
  return timingSafeEqual(derived, Buffer.from(key, "hex")) && Boolean(stored);
}
export async function signIn(userId: string, res: Response) {
  const value = token();
  await db.$transaction([
    db.login.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
    db.login.create({ data: { hash: hash(value), userId, expiresAt: new Date(Date.now() + ttl) } }),
  ]);
  res.cookie(cookie, value, { ...cookieSettings, maxAge: ttl });
}
export async function signOut(req: Request, res: Response) {
  if (typeof req.cookies[cookie] === "string") await db.login.deleteMany({ where: { hash: hash(req.cookies[cookie]) } });
  res.clearCookie(cookie, cookieSettings);
}
export async function readUser(req: Request) {
  const value = req.cookies[cookie];
  if (typeof value !== "string" || !/^[\w-]{43}$/.test(value)) return null;
  const login = await db.login.findUnique({ where: { hash: hash(value) }, include: { user: true } });
  return login && login.expiresAt > new Date() ? login.user : null;
}
export async function readToken(value: unknown) {
  if (typeof value !== "string" || !/^[\w-]{43}$/.test(value)) return null;
  const entry = await db.integrationToken.findUnique({ where: { hash: hash(value) }, include: { integration: true } });
  return entry && !entry.revokedAt ? entry.integration : null;
}
