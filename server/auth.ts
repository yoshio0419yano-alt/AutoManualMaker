import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextFunction, Request, Response } from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const USERS_FILE_PATH = path.join(__dirname, 'users.txt');

const SESSION_COOKIE_NAME = 'automanual_session';
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24時間

interface SessionEntry {
  userId: string;
  expiresAt: number;
}

const sessions = new Map<string, SessionEntry>();

function sha256(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function safeEqual(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

async function ensureUsersFileExists(): Promise<void> {
  try {
    await fs.access(USERS_FILE_PATH);
  } catch {
    const defaultContent = [
      '# AutoManual Studio ユーザー定義ファイル',
      '# 書式: ユーザーID:パスワード （1行につき1アカウント、# から始まる行はコメント）',
      '',
      'admin:P@ssw0rd',
      '',
    ].join('\n');
    await fs.writeFile(USERS_FILE_PATH, defaultContent, 'utf8');
  }
}

export async function loadUsersFromFile(): Promise<Map<string, string>> {
  await ensureUsersFileExists();
  const content = await fs.readFile(USERS_FILE_PATH, 'utf8');
  const users = new Map<string, string>();

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const sepIdx = line.indexOf(':');
    if (sepIdx <= 0) continue;
    const userId = line.slice(0, sepIdx).trim();
    const password = line.slice(sepIdx + 1).trim();
    if (userId && password) {
      users.set(userId, password);
    }
  }

  return users;
}

export async function verifyCredentials(userId: string, password: string): Promise<boolean> {
  const trimmedUserId = userId.trim();
  if (!trimmedUserId || !password) return false;

  const users = await loadUsersFromFile();
  const expectedPassword = users.get(trimmedUserId);
  if (!expectedPassword) return false;

  return safeEqual(password, expectedPassword);
}

export function createSession(userId: string): string {
  // Periodic cleanup of expired sessions
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) {
      sessions.delete(key);
    }
  }

  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, {
    userId,
    expiresAt: now + SESSION_TTL_MS,
  });
  return token;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const name = pair.slice(0, idx).trim();
    const value = pair.slice(idx + 1).trim();
    if (name) {
      try {
        result[name] = decodeURIComponent(value);
      } catch {
        result[name] = value;
      }
    }
  }
  return result;
}

export function getSession(req: Request): { token: string; userId: string } | null {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;

  const entry = sessions.get(token);
  if (!entry) return null;

  if (entry.expiresAt <= Date.now()) {
    sessions.delete(token);
    return null;
  }

  return { token, userId: entry.userId };
}

export function destroySession(token: string): void {
  sessions.delete(token);
}

function isHttpsRequest(req: Request): boolean {
  return req.secure || req.get('x-forwarded-proto') === 'https';
}

export function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const session = getSession(req);
  if (!session) {
    res.status(401).json({ error: 'ログインが必要です。再度ログインしてください。' });
    return;
  }
  next();
}
