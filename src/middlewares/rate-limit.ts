import { createHash } from "crypto";
import { NextFunction, Request, Response } from "express";
import db from "../libs/prisma-client";

// Fixed-window counters in Postgres, because serverless instances share no memory.
// It fails open: if the table is missing or the query errors, the request goes through.

interface Rule {
  name: string;
  limit: number;
  windowSeconds: number;
  subject: (req: Request) => string | null; // what is being counted; null skips the rule
}

const CLEANUP_CHANCE = 0.01;

// Vercel sets these headers itself, replacing whatever the client sent.
// x-vercel-forwarded-for comes first: it survives another proxy rewriting x-forwarded-for.
export function clientIp(req: Request) {
  for (const header of ['x-vercel-forwarded-for', 'x-real-ip', 'x-forwarded-for']) {
    const value = req.headers[header];
    const first = (Array.isArray(value) ? value[0] : value)?.split(',')[0].trim();
    if (first) return first;
  }
  return req.socket.remoteAddress ?? 'unknown';
}

const loginEmail = (req: Request) =>
  typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() || null : null;

/** Counts one request and returns the current window. */
async function hit(key: string, windowSeconds: number) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + windowSeconds * 1000);

  // One atomic statement: start a new window if the old one is over, otherwise add one
  const [row] = await db.$queryRaw<{ count: number; expiresAt: Date }[]>`
    INSERT INTO "RateLimit" AS r ("key", "count", "expiresAt") VALUES (${key}, 1, ${expiresAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN r."expiresAt" <= ${now} THEN 1 ELSE r."count" + 1 END,
      "expiresAt" = CASE WHEN r."expiresAt" <= ${now} THEN EXCLUDED."expiresAt" ELSE r."expiresAt" END
    RETURNING "count", "expiresAt"`;

  return row;
}

function rateLimit(...rules: Rule[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      for (const rule of rules) {
        const subject = rule.subject(req);
        if (!subject) continue;

        // Hashed, so no IP or email address is stored
        const key = `${rule.name}:${createHash('sha256').update(subject).digest('hex')}`;
        const window = await hit(key, rule.windowSeconds);

        if (window.count > rule.limit) {
          const seconds = Math.max(1, Math.ceil((window.expiresAt.getTime() - Date.now()) / 1000));
          const minutes = Math.ceil(seconds / 60);
          res.set('Retry-After', String(seconds));
          return res.status(429).json({ status: 'error', message: `Too many attempts. Please try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.` });
        }
      }

      // Now and then, drop finished windows so the table stays small
      if (Math.random() < CLEANUP_CHANCE) await db.$executeRaw`DELETE FROM "RateLimit" WHERE "expiresAt" < ${new Date()}`;
    } catch (error) {
      const { code, name } = error as { code?: string; name?: string };
      console.warn('[RATE_LIMIT] check skipped:', code ?? name);
    }

    next();
  };
}

export const loginRateLimit = rateLimit(
  { name: 'login-ip', limit: 30, windowSeconds: 15 * 60, subject: clientIp },
  { name: 'login-email', limit: 10, windowSeconds: 15 * 60, subject: loginEmail },
);

export const registerRateLimit = rateLimit({ name: 'register-ip', limit: 10, windowSeconds: 60 * 60, subject: clientIp });

// Generous: several shoppers can share one address (offices, mobile carriers)
export const checkoutRateLimit = rateLimit({ name: 'checkout-ip', limit: 30, windowSeconds: 10 * 60, subject: clientIp });

export const starterRateLimit = rateLimit({ name: 'starter-ip', limit: 10, windowSeconds: 60 * 60, subject: clientIp });
