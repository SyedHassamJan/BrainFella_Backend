import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { hash } from 'argon2';
import { PrismaService } from 'src/prisma/prisma.service';
import { MailService, escapeHtml } from 'src/common/mail.service';
import { CODE_RULES, OneTimeCodeService, generateCode } from './one-time-code.service';

export const RESET = CODE_RULES;

/** The same reply whether or not the account exists, so the endpoint can't be used to discover who has an account. */
export const RESET_REQUESTED_MESSAGE = 'If an account exists for that email, we have sent a 6-digit code to it. It expires in 15 minutes.';
const INVALID_CODE = 'That code is not valid or has expired. Please request a new one.';

export const generateResetCode = generateCode;

/**
 * Forgotten-password flow with an emailed one-time code (works the same on the
 * website and in the mobile app, where a reset link would need deep links).
 * Code rules (hash only, 15 min, 5 attempts, single use, cool-down) are in
 * OneTimeCodeService. A successful reset signs the account out everywhere
 * (refresh token cleared) and, as it proves the mailbox, verifies the email.
 * Endpoints are also rate-limited per IP (see AuthController).
 */
@Injectable()
export class PasswordResetService {
  private readonly logger = new Logger(PasswordResetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly codes: OneTimeCodeService,
  ) {}

  async request(rawEmail: string, now: Date = new Date()): Promise<{ message: string }> {
    const email = rawEmail.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' }, isActive: true },
      select: { id: true, name: true, email: true },
    });
    if (!user) return { message: RESET_REQUESTED_MESSAGE };

    const code = await this.codes.issue(user.id, 'PASSWORD_RESET', now);
    if (!code) return { message: RESET_REQUESTED_MESSAGE };

    const sent = await this.mail.send({
      to: user.email,
      subject: 'Your BrainHealth password reset code',
      text: `Hello ${user.name},\n\nYour BrainHealth password reset code is ${code}. It expires in 15 minutes.\n\nIf you did not ask for this, you can ignore this email: your password has not changed.`,
      html: `<p>Hello ${escapeHtml(user.name)},</p><p>Your BrainHealth password reset code is</p><p style="font-size:24px;letter-spacing:4px"><strong>${code}</strong></p><p>It expires in 15 minutes.</p><p>If you did not ask for this, you can ignore this email: your password has not changed.</p>`,
    });
    if (!sent && process.env.NODE_ENV !== 'production') {
      // Local development without SMTP credentials only: never in production.
      this.logger.warn(`[dev only, email not configured] password reset code for ${user.id}: ${code}`);
    }
    return { message: RESET_REQUESTED_MESSAGE };
  }

  async reset(rawEmail: string, code: string, newPassword: string, now: Date = new Date()): Promise<{ message: string }> {
    const email = rawEmail.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' }, isActive: true },
      select: { id: true, emailVerifiedAt: true },
    });
    if (!user) throw new BadRequestException(INVALID_CODE);
    if (!(await this.codes.check(user.id, 'PASSWORD_RESET', code, now))) throw new BadRequestException(INVALID_CODE);

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { password: await hash(newPassword), hashedRefreshToken: null, ...(!user.emailVerifiedAt && { emailVerifiedAt: now }) },
      }),
      this.codes.burnAll(user.id, 'PASSWORD_RESET', now),
    ]);
    return { message: 'Your password has been changed. Please sign in with your new password.' };
  }
}
