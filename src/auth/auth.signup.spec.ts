import { ConflictException } from '@nestjs/common';
import { hash } from 'argon2';
import { AuthService } from './auth.service';

describe('signing up again with an unfinished account', () => {
  const PASSWORD = 'Correct-horse-1';
  const emailVerification = { sendTo: jest.fn() };
  const userService = { findByEmail: jest.fn(), create: jest.fn() };
  const service = new AuthService(userService as never, {} as never, {} as never, emailVerification as never, {} as never, {} as never);
  let account: Record<string, unknown>;

  beforeAll(async () => {
    account = { id: 'u1', email: 'a@example.com', name: 'A', role: 'PATIENT', isActive: true, emailVerifiedAt: null, password: await hash(PASSWORD) };
  });
  beforeEach(() => jest.clearAllMocks());

  const signUp = (password = PASSWORD) => service.registerUser({ email: 'a@example.com', name: 'A', password });

  it('sends a new code and creates nothing', async () => {
    userService.findByEmail.mockResolvedValue(account);
    const result = await signUp();
    expect(result).toMatchObject({ email: 'a@example.com', verificationRequired: true });
    expect(result).not.toHaveProperty('password');
    expect(emailVerification.sendTo).toHaveBeenCalledWith(account);
    expect(userService.create).not.toHaveBeenCalled();
  });

  it.each([
    ['a different password', {}, 'Other-password-1'],
    ['an already verified account', { emailVerifiedAt: new Date() }, PASSWORD],
    ['a Google-only account', { password: null }, PASSWORD],
    ['a different role', { role: 'THERAPIST' }, PASSWORD],
    ['a disabled account', { isActive: false }, PASSWORD],
  ])('refuses %s', async (_name, change, password) => {
    userService.findByEmail.mockResolvedValue({ ...account, ...change });
    await expect(signUp(password)).rejects.toThrow(ConflictException);
    expect(emailVerification.sendTo).not.toHaveBeenCalled();
  });
});
