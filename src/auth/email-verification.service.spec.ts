import { hash } from 'argon2';
import { EmailVerificationService, VERIFY_SENT_MESSAGE } from './email-verification.service';
import { OneTimeCodeService } from './one-time-code.service';

const NOW = new Date('2026-12-13T10:00:00Z');

describe('EmailVerificationService', () => {
  let prisma: any;
  let mail: { send: jest.Mock };
  let service: EmailVerificationService;

  beforeEach(() => {
    prisma = {
      user: { findFirst: jest.fn(), update: jest.fn().mockReturnValue('user.update') },
      passwordResetToken: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockReturnValue('token.create'),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockReturnValue('token.updateMany'),
      },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    mail = { send: jest.fn().mockResolvedValue(true) };
    service = new EmailVerificationService(prisma, mail as any, new OneTimeCodeService(prisma));
  });

  it('emails a code at sign-up and stores only its hash, as an EMAIL_VERIFY code', async () => {
    await service.sendTo({ id: 'u1', name: 'Ali', email: 'ali@example.com' }, NOW);
    const data = prisma.passwordResetToken.create.mock.calls[0][0].data;
    const code = mail.send.mock.calls[0][0].text.match(/code is (\d{6})/)[1];
    expect(data).toMatchObject({ userId: 'u1', purpose: 'EMAIL_VERIFY' });
    expect(data.codeHash).not.toContain(code);
  });

  it('never throws from sign-up, even if the database fails', async () => {
    prisma.passwordResetToken.findFirst.mockRejectedValue(new Error('db down'));
    await expect(service.sendTo({ id: 'u1', name: 'A', email: 'a@example.com' }, NOW)).resolves.toBeUndefined();
  });

  it('verifies with the right code and burns the code', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'u1', emailVerifiedAt: null });
    prisma.passwordResetToken.findFirst.mockResolvedValue({ id: 't1', codeHash: await hash('123456'), attempts: 0 });
    await expect(service.verify('ali@example.com', '123456', NOW)).resolves.toMatchObject({ message: expect.stringMatching(/verified/) });
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { emailVerifiedAt: NOW } });
  });

  it('refuses a wrong code and counts the attempt', async () => {
    prisma.user.findFirst.mockResolvedValue({ id: 'u1', emailVerifiedAt: null });
    prisma.passwordResetToken.findFirst.mockResolvedValue({ id: 't1', codeHash: await hash('123456'), attempts: 0 });
    await expect(service.verify('ali@example.com', '000000', NOW)).rejects.toThrow(/not valid/);
    expect(prisma.passwordResetToken.update).toHaveBeenCalledWith({ where: { id: 't1' }, data: { attempts: 1 } });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('gives the same resend reply for unknown or already-verified accounts, and sends nothing', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.resend('x@example.com', NOW)).resolves.toEqual({ message: VERIFY_SENT_MESSAGE });
    prisma.user.findFirst.mockResolvedValue({ id: 'u1', name: 'A', email: 'a@example.com', emailVerifiedAt: NOW });
    await expect(service.resend('a@example.com', NOW)).resolves.toEqual({ message: VERIFY_SENT_MESSAGE });
    expect(mail.send).not.toHaveBeenCalled();
  });
});
