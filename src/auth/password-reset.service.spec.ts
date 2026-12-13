import { hash } from 'argon2';
import { PasswordResetService, RESET, RESET_REQUESTED_MESSAGE, generateResetCode } from './password-reset.service';
import { OneTimeCodeService } from './one-time-code.service';

const NOW = new Date('2026-12-13T10:00:00Z');

describe('PasswordResetService', () => {
  let prisma: any;
  let mail: { send: jest.Mock };
  let service: PasswordResetService;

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
    service = new PasswordResetService(prisma, mail as any, new OneTimeCodeService(prisma));
  });

  it('generates 6-digit codes', () => {
    for (let i = 0; i < 50; i++) expect(generateResetCode()).toMatch(/^\d{6}$/);
  });

  describe('request', () => {
    it('gives the same reply for an unknown email and sends nothing (no account discovery)', async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.request('nobody@example.com', NOW)).resolves.toEqual({ message: RESET_REQUESTED_MESSAGE });
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('stores only a hash of the code, burns older codes and emails the code', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'u1', name: 'Ali', email: 'ali@example.com' });
      await service.request('  ALI@example.com ', NOW);
      const data = prisma.passwordResetToken.create.mock.calls[0][0].data;
      const code = mail.send.mock.calls[0][0].text.match(/code is (\d{6})/)[1];
      expect(data.codeHash).not.toContain(code);
      expect(data.codeHash).toMatch(/^\$argon2/);
      expect(data.expiresAt.getTime() - NOW.getTime()).toBe(RESET.ttlMs);
      expect(prisma.passwordResetToken.updateMany).toHaveBeenCalledWith({ where: { userId: 'u1', purpose: 'PASSWORD_RESET', usedAt: null }, data: { usedAt: NOW } });
      expect(prisma.user.findFirst.mock.calls[0][0].where.email).toEqual({ equals: 'ali@example.com', mode: 'insensitive' });
    });

    it('sends at most one code per cooldown window', async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 'u1', name: 'Ali', email: 'ali@example.com' });
      prisma.passwordResetToken.findFirst.mockResolvedValue({ id: 't-recent' });
      await expect(service.request('ali@example.com', NOW)).resolves.toEqual({ message: RESET_REQUESTED_MESSAGE });
      expect(mail.send).not.toHaveBeenCalled();
      expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
    });
  });

  describe('reset', () => {
    const token = async (code: string, attempts = 0) => ({ id: 't1', codeHash: await hash(code), attempts, expiresAt: new Date(NOW.getTime() + 60_000) });
    beforeEach(() => prisma.user.findFirst.mockResolvedValue({ id: 'u1' }));

    it('sets the new password, clears the refresh token (signs out everywhere) and uses up the code', async () => {
      prisma.passwordResetToken.findFirst.mockResolvedValue(await token('123456'));
      await expect(service.reset('ali@example.com', '123456', 'new-password-1', NOW)).resolves.toMatchObject({ message: expect.stringMatching(/changed/) });
      const update = prisma.user.update.mock.calls[0][0];
      expect(update.where).toEqual({ id: 'u1' });
      expect(update.data.hashedRefreshToken).toBeNull();
      expect(update.data.password).toMatch(/^\$argon2/);
      expect(update.data.emailVerifiedAt).toEqual(NOW); // the code proved the mailbox
      expect(prisma.passwordResetToken.updateMany).toHaveBeenCalledWith({ where: { userId: 'u1', purpose: 'PASSWORD_RESET', usedAt: null }, data: { usedAt: NOW } });
    });

    it('counts a wrong code and burns the code at the attempt limit', async () => {
      prisma.passwordResetToken.findFirst.mockResolvedValue(await token('123456', RESET.maxAttempts - 1));
      await expect(service.reset('ali@example.com', '000000', 'new-password-1', NOW)).rejects.toThrow(/not valid or has expired/);
      expect(prisma.passwordResetToken.update).toHaveBeenCalledWith({ where: { id: 't1' }, data: { attempts: RESET.maxAttempts, usedAt: NOW } });
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuses once the attempts are used up, even with the right code', async () => {
      prisma.passwordResetToken.findFirst.mockResolvedValue(await token('123456', RESET.maxAttempts));
      await expect(service.reset('ali@example.com', '123456', 'new-password-1', NOW)).rejects.toThrow(/not valid/);
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it('refuses with the same message when there is no live code or no account', async () => {
      await expect(service.reset('ali@example.com', '123456', 'new-password-1', NOW)).rejects.toThrow(/not valid or has expired/);
      prisma.user.findFirst.mockResolvedValue(null);
      await expect(service.reset('x@example.com', '123456', 'new-password-1', NOW)).rejects.toThrow(/not valid or has expired/);
    });
  });
});
