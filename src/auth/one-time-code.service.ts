import { Injectable } from '@nestjs/common';
import { randomInt } from 'crypto';
import { hash, verify } from 'argon2';
import { PrismaService } from 'src/prisma/prisma.service';

export type CodePurpose = 'PASSWORD_RESET' | 'EMAIL_VERIFY';

export const CODE_RULES = {
  /** A code is valid for this long. */
  ttlMs: 15 * 60 * 1000,
  /** Wrong guesses allowed per code before it is burned (6 digits + 5 tries = 1 in 200,000). */
  maxAttempts: 5,
  /** At most one new code per account and purpose in this window, so an inbox can't be flooded. */
  resendCooldownMs: 60 * 1000,
} as const;

/** 6 digits from a CSPRNG, zero-padded. */
export function generateCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/**
 * Emailed 6-digit one-time codes, shared by password reset and email
 * verification (stored in password_reset_tokens, keyed by `purpose`).
 *  - only an argon2 hash is stored;
 *  - 15-minute expiry, 5 attempts, single use;
 *  - issuing a new code burns older unused ones of the same purpose.
 */
@Injectable()
export class OneTimeCodeService {
  constructor(private readonly prisma: PrismaService) {}

  /** A new code, or null while the resend cool-down for this purpose is running. */
  async issue(userId: string, purpose: CodePurpose, now: Date = new Date()): Promise<string | null> {
    const recent = await this.prisma.passwordResetToken.findFirst({
      where: { userId, purpose, createdAt: { gt: new Date(now.getTime() - CODE_RULES.resendCooldownMs) } },
      select: { id: true },
    });
    if (recent) return null;
    const code = generateCode();
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: now } }),
      this.prisma.passwordResetToken.create({
        data: { userId, purpose, codeHash: await hash(code), expiresAt: new Date(now.getTime() + CODE_RULES.ttlMs), createdAt: now },
      }),
    ]);
    return code;
  }

  /** True if `code` is the current one; a wrong guess counts an attempt. Does not consume the code. */
  async check(userId: string, purpose: CodePurpose, code: string, now: Date = new Date()): Promise<boolean> {
    const token = await this.prisma.passwordResetToken.findFirst({
      where: { userId, purpose, usedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: 'desc' },
    });
    if (!token || token.attempts >= CODE_RULES.maxAttempts) return false;
    if (await verify(token.codeHash, code)) return true;
    const attempts = token.attempts + 1;
    await this.prisma.passwordResetToken.update({
      where: { id: token.id },
      data: { attempts, ...(attempts >= CODE_RULES.maxAttempts && { usedAt: now }) },
    });
    return false;
  }

  /** Prisma operation that burns every open code of this purpose (put it in the caller's transaction). */
  burnAll(userId: string, purpose: CodePurpose, now: Date = new Date()) {
    return this.prisma.passwordResetToken.updateMany({ where: { userId, purpose, usedAt: null }, data: { usedAt: now } });
  }
}
