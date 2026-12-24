import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

const num = (name: string, fallback: number) => {
  const raw = process.env[name];
  const value = raw ? Number(raw) : fallback;
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a positive number, got "${raw}"`);
  return value;
};

export const config = {
  port: num('PORT', 4000),
  databaseUrl: process.env.DATABASE_URL || null,
  dataDir: process.env.DATA_DIR || './data/pg',
  redisUrl: process.env.REDIS_URL || null,
  jwtSecret: process.env.JWT_SECRET || null,
  adminEmail: process.env.ADMIN_EMAIL || null,
  adminPassword: process.env.ADMIN_PASSWORD || null,
  /** The brief asks for a ball at least every 3 seconds; 2.5 leaves room for a slow write. */
  ballIntervalMs: num('BALL_INTERVAL_MS', 2500),
  /** How many games of each looping match keep their balls for replay (about 10 minutes each). */
  retainGames: num('RETAIN_GAMES', 12),
  commentaryIntervalMs: num('AI_COMMENTARY_INTERVAL_MS', 6000),
};
export type Config = typeof config;
