import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { hash, verify } from 'argon2';
import { recordConsent } from 'src/common/consent';
import { EXTERNAL_AI_PROCESSORS, TERMS_VERSION } from 'src/common/terms';
import { GuardianService } from 'src/guardian/guardian.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { Role } from 'src/types/enums';
import { CreateUserDto } from 'src/user/dto/create-user.dto';
import { UserService } from 'src/user/user.service';
import { EmailVerificationService } from './email-verification.service';
import { CODE_RULES, generateCode } from './one-time-code.service';

/** An unfinished sign-up is forgotten after this long. */
export const PENDING_TTL_MS = 24 * 60 * 60 * 1000;
const INVALID_CODE = 'That code is not valid or has expired. Request a new one and try again.';

const keyOf = (email: string) => email.trim().toLowerCase();

/**
 * Sign-up in two steps: the details wait in `pending_signups` and the User is
 * created only when the emailed code comes back, so an address nobody can read
 * never becomes an account.
 */
@Injectable()
export class PendingSignupService {
  private readonly logger = new Logger(PendingSignupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly userService: UserService,
    private readonly guardianService: GuardianService,
    private readonly emailVerification: EmailVerificationService,
  ) {}

  async start(dto: CreateUserDto, now: Date = new Date()) {
    const role = dto.role ?? Role.PATIENT;
    if (!dto.password) throw new BadRequestException('A password is required');
    if (role === Role.GUARDIAN) {
      if (!dto.inviteCode) throw new BadRequestException('A guardian account needs the invite code from the person who invited you');
      await this.guardianService.findValidInvite(dto.inviteCode);
    }
    await this.prisma.pendingSignup.deleteMany({ where: { sentAt: { lt: new Date(now.getTime() - PENDING_TTL_MS) } } });

    const emailKey = keyOf(dto.email);
    const reply = { email: dto.email, name: dto.name, role, verificationRequired: true };
    const existing = await this.prisma.pendingSignup.findUnique({ where: { emailKey } });
    if (existing && this.coolingDown(existing.sentAt, now)) {
      // The code already in the inbox belongs to the details it was sent for, so they are not swapped under it.
      if (await verify(existing.passwordHash, dto.password)) return reply;
      throw new HttpException('We just sent a code to this address. Please wait a minute and try again.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const code = generateCode();
    const data = {
      email: dto.email,
      name: dto.name,
      role,
      passwordHash: await hash(dto.password),
      inviteCode: role === Role.GUARDIAN ? dto.inviteCode : null,
      acceptTerms: !!dto.acceptTerms,
      ...(await this.codeFields(code, now)),
    };
    await this.prisma.pendingSignup.upsert({ where: { emailKey }, create: { emailKey, ...data }, update: data });
    await this.send(dto, code);
    return reply;
  }

  /** True if a sign-up for this address is waiting and the password is its password. */
  async matches(email: string, password: string): Promise<boolean> {
    const pending = await this.prisma.pendingSignup.findUnique({ where: { emailKey: keyOf(email) } });
    return !!pending && (await verify(pending.passwordHash, password));
  }

  async resend(rawEmail: string, now: Date = new Date()): Promise<{ message: string }> {
    const pending = await this.prisma.pendingSignup.findUnique({ where: { emailKey: keyOf(rawEmail) } });
    // No pending sign-up: an account from before this flow, or nothing at all. Same reply either way.
    if (!pending) return this.emailVerification.resend(rawEmail, now);
    if (!this.coolingDown(pending.sentAt, now)) {
      const code = generateCode();
      await this.prisma.pendingSignup.update({ where: { id: pending.id }, data: await this.codeFields(code, now) });
      await this.send(pending, code);
    }
    return this.emailVerification.resend('', now);
  }

  async verify(rawEmail: string, code: string, now: Date = new Date()): Promise<{ message: string }> {
    const pending = await this.prisma.pendingSignup.findUnique({ where: { emailKey: keyOf(rawEmail) } });
    if (!pending) return this.emailVerification.verify(rawEmail, code, now);

    // Count the attempt first, so parallel guesses can't get past the limit.
    const counted = await this.prisma.pendingSignup.updateMany({
      where: { id: pending.id, attempts: { lt: CODE_RULES.maxAttempts }, expiresAt: { gt: now } },
      data: { attempts: { increment: 1 } },
    });
    if (!counted.count || !(await verify(pending.codeHash, code))) throw new BadRequestException(INVALID_CODE);

    const role = pending.role as Role;
    if (role === Role.GUARDIAN) await this.guardianService.findValidInvite(pending.inviteCode ?? '', now);
    if (await this.userService.findByEmail(pending.email)) throw new ConflictException('An account with this email already exists. Please sign in instead.');

    const user = await this.userService.createVerified({ email: pending.email, name: pending.name, password: pending.passwordHash, role }, now);
    if (role === Role.GUARDIAN) {
      try {
        await this.guardianService.acceptInvite(user.id, pending.inviteCode ?? '', now);
      } catch (e) {
        await this.prisma.user.delete({ where: { id: user.id } });
        throw e;
      }
    }
    if (pending.acceptTerms) {
      await recordConsent(this.prisma, {
        patientId: user.id,
        type: 'PRIVACY_TERMS',
        subjectId: null,
        granted: true,
        scope: { terms: TERMS_VERSION, externalAiProcessing: EXTERNAL_AI_PROCESSORS },
      });
    }
    await this.prisma.pendingSignup.deleteMany({ where: { id: pending.id } });
    return { message: 'Your email is verified. You can sign in now.' };
  }

  private coolingDown(sentAt: Date, now: Date): boolean {
    return now.getTime() - sentAt.getTime() < CODE_RULES.resendCooldownMs;
  }

  private async codeFields(code: string, now: Date) {
    return { codeHash: await hash(code), attempts: 0, sentAt: now, expiresAt: new Date(now.getTime() + CODE_RULES.ttlMs) };
  }

  private async send(to: { name: string; email: string }, code: string): Promise<void> {
    try {
      await this.emailVerification.mailCode(to, code, 'a pending sign-up');
    } catch (e) {
      this.logger.error(`could not send a verification code: ${(e as Error).message}`);
    }
  }
}
