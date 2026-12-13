import { BadRequestException, HttpException } from '@nestjs/common';
import { PENDING_TTL_MS, PendingSignupService } from './pending-signup.service';

/** An in-memory stand-in for the pending_signups table. */
function fakeTable() {
  const rows: any[] = [];
  const find = (where: any) => rows.find((r) => Object.entries(where).every(([k, v]) => r[k] === v));
  return {
    rows,
    findUnique: jest.fn(async ({ where }) => find(where) ?? null),
    upsert: jest.fn(async ({ where, create, update }) => {
      const row = find(where);
      if (row) Object.assign(row, update);
      else rows.push({ id: 'p1', ...create });
    }),
    update: jest.fn(async ({ where, data }) => Object.assign(find(where), data)),
    updateMany: jest.fn(async ({ where }) => {
      const r = find({ id: where.id });
      if (!r || r.attempts >= where.attempts.lt || r.expiresAt <= where.expiresAt.gt) return { count: 0 };
      r.attempts += 1;
      return { count: 1 };
    }),
    deleteMany: jest.fn(async ({ where }) => {
      for (let i = rows.length - 1; i >= 0; i--) {
        if (where.id ? rows[i].id === where.id : rows[i].sentAt < where.sentAt.lt) rows.splice(i, 1);
      }
    }),
  };
}

describe('sign-up creates the account only once the emailed code is entered', () => {
  const T0 = new Date('2026-12-14T10:00:00Z');
  const after = (ms: number) => new Date(T0.getTime() + ms);
  const dto = { name: 'A', email: 'A@Example.com', password: 'Correct-horse-1' };

  let table: ReturnType<typeof fakeTable>;
  let users: any;
  let verification: any;
  let service: PendingSignupService;
  const sentCode = (): string => verification.mailCode.mock.calls.at(-1)[1];
  const wrongCode = () => (sentCode() === '000000' ? '111111' : '000000');

  beforeEach(() => {
    table = fakeTable();
    users = { findByEmail: jest.fn().mockResolvedValue(null), createVerified: jest.fn().mockResolvedValue({ id: 'u1' }) };
    verification = { mailCode: jest.fn(), verify: jest.fn(), resend: jest.fn().mockResolvedValue({ message: 'sent' }) };
    service = new PendingSignupService({ pendingSignup: table } as never, users, {} as never, verification);
  });

  it('keeps the details aside and creates no account', async () => {
    await expect(service.start(dto, T0)).resolves.toMatchObject({ verificationRequired: true });
    expect(users.createVerified).not.toHaveBeenCalled();
    expect(table.rows[0].emailKey).toBe('a@example.com');
    expect(table.rows[0].passwordHash).not.toContain(dto.password);
    expect(sentCode()).toMatch(/^\d{6}$/);
  });

  it('creates the verified account for the right code and drops the pending row', async () => {
    await service.start(dto, T0);
    await service.verify('a@example.com', sentCode(), after(1000));
    expect(users.createVerified).toHaveBeenCalledWith(expect.objectContaining({ email: 'A@Example.com', role: 'PATIENT' }), after(1000));
    expect(table.rows).toHaveLength(0);
  });

  it('refuses wrong codes, and burns the code after five of them', async () => {
    await service.start(dto, T0);
    for (let i = 0; i < 5; i++) await expect(service.verify(dto.email, wrongCode(), after(1000))).rejects.toThrow(BadRequestException);
    await expect(service.verify(dto.email, sentCode(), after(1000))).rejects.toThrow(BadRequestException);
    expect(users.createVerified).not.toHaveBeenCalled();
  });

  it('refuses an expired code', async () => {
    await service.start(dto, T0);
    await expect(service.verify(dto.email, sentCode(), after(16 * 60_000))).rejects.toThrow(BadRequestException);
  });

  it('can be started again: straight away with the same password, after a minute with another', async () => {
    await service.start(dto, T0);
    await expect(service.start(dto, after(10_000))).resolves.toMatchObject({ verificationRequired: true });
    await expect(service.start({ ...dto, password: 'Other-password-1' }, after(10_000))).rejects.toThrow(HttpException);
    expect(verification.mailCode).toHaveBeenCalledTimes(1);
    await service.start({ ...dto, password: 'Other-password-1' }, after(61_000));
    expect(verification.mailCode).toHaveBeenCalledTimes(2);
    await expect(service.matches(dto.email, 'Other-password-1')).resolves.toBe(true);
    await expect(service.matches(dto.email, dto.password)).resolves.toBe(false);
  });

  it('forgets sign-ups older than a day', async () => {
    await service.start(dto, T0);
    await service.start({ ...dto, email: 'b@example.com' }, after(PENDING_TTL_MS + 1000));
    expect(table.rows.map((r) => r.emailKey)).toEqual(['b@example.com']);
  });

  it('falls back to the older flow when nothing is pending', async () => {
    await service.verify('old@example.com', '123456', T0);
    expect(verification.verify).toHaveBeenCalledWith('old@example.com', '123456', T0);
  });
});
