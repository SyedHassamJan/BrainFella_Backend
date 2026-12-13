import { Injectable } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { Role } from 'src/types/enums';

interface Pending {
  userId: string;
  name: string;
  role: Role;
  expiresAt: number;
}

/** Where the mobile app may be sent back to after Google sign-in. */
export function isAllowedAppRedirect(url: string): boolean {
  if (/^brainhealth:\/\/[\w\-./]*$/.test(url)) return true;
  // Expo Go during development (exp://192.168.x.x:8081/--/google-auth). Never in production.
  return process.env.NODE_ENV !== 'production' && /^exps?:\/\/[\w\-.:]+\/--\/[\w\-./]*$/.test(url);
}

/**
 * After Google sign-in the browser is redirected back to the website or the app.
 * Putting tokens in that URL would leave them in browser history, logs and
 * referrers, so the redirect carries a random one-time code instead, which the
 * client swaps for tokens with POST /auth/google/exchange.
 * Codes live for 60 seconds, work once and are kept in memory (single API
 * instance; a multi-instance deployment would move this to Redis or the DB).
 */
@Injectable()
export class GoogleExchangeService {
  static readonly TTL_MS = 60_000;
  private static readonly MAX_PENDING = 10_000;
  private readonly pending = new Map<string, Pending>();

  create(user: { id: string; name: string; role: Role }, now = Date.now()): string {
    this.purge(now);
    if (this.pending.size >= GoogleExchangeService.MAX_PENDING) this.pending.delete(this.pending.keys().next().value!);
    const code = randomBytes(32).toString('base64url');
    this.pending.set(code, { userId: user.id, name: user.name, role: user.role, expiresAt: now + GoogleExchangeService.TTL_MS });
    return code;
  }

  /** The signed-in user for this code, once; null if unknown, used or expired. */
  consume(code: string, now = Date.now()): Omit<Pending, 'expiresAt'> | null {
    const entry = this.pending.get(code);
    this.pending.delete(code);
    if (!entry || entry.expiresAt < now) return null;
    const { expiresAt: _e, ...user } = entry;
    return user;
  }

  private purge(now: number) {
    for (const [code, e] of this.pending) if (e.expiresAt < now) this.pending.delete(code);
  }
}
