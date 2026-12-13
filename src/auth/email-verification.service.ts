import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { MailService, escapeHtml } from 'src/common/mail.service';
import { OneTimeCodeService } from './one-time-code.service';

export const VERIFY_SENT_MESSAGE = 'If that account still needs verifying, we have sent a 6-digit code to the email address. It expires in 15 minutes.';
const INVALID_CODE = 'That code is not valid or has expired. Please request a new one.';
export const EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED';

/**
 * Proves a new password account owns its email address: a 6-digit code is
 * emailed at sign-up and the account cannot sign in until it is entered.
 * Google accounts are verified by Google. Accounts that existed before this
 * check were marked verified when it was introduced (2026-12-13).
 */
@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger(EmailVerificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly codes: OneTimeCodeService,
  ) {}

  /** Sends a code to a just-created account. Never throws: sign-up has already succeeded. */
  async sendTo(user: { id: string; name: string; email: string }, now: Date = new Date()): Promise<void> {
    try {
      const code = await this.codes.issue(user.id, 'EMAIL_VERIFY', now);
      if (!code) return;
      await this.mailCode(user, code, `account ${user.id}`);
    } catch (e) {
      this.logger.error(`could not issue a verification code for ${user.id}: ${(e as Error).message}`);
    }
  }

  /** Emails a verification code. `ref` names the recipient in logs without the address. */
  async mailCode(user: { name: string; email: string }, code: string, ref: string): Promise<void> {
    const sent = await this.mail.send({
      to: user.email,
      subject: 'Your BrainHealth verification code',
      text: `Hello ${user.name},\n\nWelcome to BrainHealth. Your verification code is ${code}. It expires in 15 minutes.\n\nIf you did not create an account, you can ignore this email.`,
      html: `<p>Hello ${escapeHtml(user.name)},</p><p>Welcome to BrainHealth. Your verification code is</p><p style="font-size:24px;letter-spacing:4px"><strong>${code}</strong></p><p>It expires in 15 minutes.</p><p>If you did not create an account, you can ignore this email.</p>`,
    });
    if (!sent && process.env.NODE_ENV !== 'production') {
      // Local development without SMTP credentials only: never in production.
      this.logger.warn(`[dev only, email not configured] verification code for ${ref}: ${code}`);
    } else if (!sent) {
      this.logger.error(`verification email could not be sent to ${ref}; check MAIL_USER / MAIL_PASS`);
    }
  }

  /** Generic reply either way, so this can't be used to discover accounts. */
  async resend(rawEmail: string, now: Date = new Date()): Promise<{ message: string }> {
    const user = await this.findByEmail(rawEmail);
    if (user && !user.emailVerifiedAt) await this.sendTo(user, now);
    return { message: VERIFY_SENT_MESSAGE };
  }

  async verify(rawEmail: string, code: string, now: Date = new Date()): Promise<{ message: string }> {
    const user = await this.findByEmail(rawEmail);
    if (!user) throw new BadRequestException(INVALID_CODE);
    if (user.emailVerifiedAt) return { message: 'Your email is already verified. You can sign in.' };
    if (!(await this.codes.check(user.id, 'EMAIL_VERIFY', code, now))) throw new BadRequestException(INVALID_CODE);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: now } }),
      this.codes.burnAll(user.id, 'EMAIL_VERIFY', now),
    ]);
    return { message: 'Your email is verified. You can sign in now.' };
  }

  private findByEmail(rawEmail: string) {
    return this.prisma.user.findFirst({
      where: { email: { equals: rawEmail.trim().toLowerCase(), mode: 'insensitive' }, isActive: true },
      select: { id: true, name: true, email: true, emailVerifiedAt: true },
    });
  }
}
