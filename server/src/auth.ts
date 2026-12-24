import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Db } from './db.ts';

const scrypt = promisify(scryptCb) as (p: string, salt: Buffer, len: number) => Promise<Buffer>;

export interface User { id: string; email: string; name: string; role: 'fan' | 'admin' }
export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public extra: Record<string, unknown> = {}) { super(message); }
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}:${(await scrypt(password, salt, 64)).toString('base64')}`;
}
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(':').map((x) => Buffer.from(x, 'base64'));
  return timingSafeEqual(hash, await scrypt(password, salt, 64));
}

/** Without JWT_SECRET, one is generated once and kept in the database so logins survive a restart. */
export async function loadSecret(db: Db, fromEnv: string | null): Promise<string> {
  if (fromEnv) return fromEnv;
  await db.query(`INSERT INTO settings (key, value) VALUES ('jwt_secret', $1) ON CONFLICT DO NOTHING`, [randomBytes(48).toString('base64')]);
  return (await db.query<{ value: string }>(`SELECT value FROM settings WHERE key = 'jwt_secret'`))[0].value;
}

export async function seedAdmin(db: Db, email: string | null, password: string | null) {
  if (!email || !password) return;
  if (password.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters');
  await db.query(
    `INSERT INTO users (email, name, password_hash, role) VALUES ($1, 'Admin', $2, 'admin')
     ON CONFLICT (email) DO UPDATE SET role = 'admin', password_hash = excluded.password_hash`,
    [email.trim().toLowerCase(), await hashPassword(password)],
  );
}

export const signToken = (u: User, secret: string) => jwt.sign({}, secret, { subject: u.id, expiresIn: '30d', algorithm: 'HS256' });

/** Reads the user, and so the role, from the database each time: a token never carries authority of its own. */
export async function userFrom(req: Request, db: Db, secret: string): Promise<User | null> {
  const token = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1];
  if (!token) return null;
  let id: string;
  try {
    id = (jwt.verify(token, secret, { algorithms: ['HS256'] }) as jwt.JwtPayload).sub!;
  } catch {
    return null;
  }
  return (await db.query<User>('SELECT id, email, name, role FROM users WHERE id = $1', [id]))[0] ?? null;
}

export const requireUser = (db: Db, secret: string) => async (req: Request, res: Response, next: NextFunction) => {
  const user = await userFrom(req, db, secret);
  if (!user) throw new HttpError(401, 'unauthorized', 'Log in to do that.');
  res.locals.user = user;
  next();
};
export const requireAdmin = (_req: Request, res: Response, next: NextFunction) => {
  if (res.locals.user.role !== 'admin') throw new HttpError(403, 'forbidden', 'Only an admin can do that.');
  next();
};
