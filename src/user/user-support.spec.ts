import { UserService } from './user.service';

jest.mock('src/common/email-check', () => ({ assertRealisticEmail: jest.fn() }));

describe('getTherapistPatients: who may need support', () => {
  it('marks and lists first a struggling linked patient, and never looks up one who only contacted them', async () => {
    const at = new Date('2026-12-15T10:00:00Z');
    const prisma: any = {
      appointment: { findMany: jest.fn().mockResolvedValue([]) },
      therapistConnection: {
        findMany: jest.fn().mockResolvedValue([
          { patientId: 'a', sharedAt: at, contactedAt: null },
          { patientId: 'b', sharedAt: at, contactedAt: null },
          { patientId: 'c', sharedAt: null, contactedAt: at },
        ]),
      },
      user: { findMany: jest.fn().mockResolvedValue([{ id: 'a', name: 'Aa' }, { id: 'b', name: 'Bb' }, { id: 'c', name: 'Cc' }]) },
      notification: { findMany: jest.fn().mockResolvedValue([{ type: 'CRISIS_DETECTED', userId: 'b', relatedUserId: null, createdAt: at }]) },
    };
    const list = await new UserService(prisma).getTherapistPatients('t1');
    expect(list.map((p) => [p.id, p.needsSupportAt])).toEqual([['b', at], ['a', null], ['c', null]]);
    expect(JSON.stringify(prisma.notification.findMany.mock.calls[0][0].where)).not.toContain('"c"');
  });
});

describe('setGuardian', () => {
  const run = async (email: string) => {
    const prisma: any = {
      guardianLink: {
        findUnique: jest.fn().mockResolvedValue({ guardianEmail: 'dad@example.com', guardianUserId: 'g1' }),
        update: jest.fn().mockResolvedValue({}),
        upsert: jest.fn().mockResolvedValue({}),
      },
      consent: { updateMany: jest.fn(), create: jest.fn() },
    };
    await new UserService(prisma).setGuardian('p1', { guardianEmail: email } as any);
    return prisma;
  };
  it('a different email is a different person: access and choices are reset', async () => {
    const prisma = await run('mum@example.com');
    expect(prisma.guardianLink.update.mock.calls[0][0].data).toMatchObject({ guardianEmail: 'mum@example.com', guardianUserId: null, permissions: [] });
    expect(prisma.consent.updateMany).toHaveBeenCalled();
  });
  it('the same email (any case) keeps them', async () => {
    const prisma = await run('Dad@example.com');
    expect(prisma.guardianLink.update).not.toHaveBeenCalled();
    expect(prisma.guardianLink.upsert).toHaveBeenCalled();
  });
});
