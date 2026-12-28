import { NotificationService } from './notification.service';
import { guardianCrisisEmail, shouldWithholdWords } from './guardian-mail';
import { ReportService } from 'src/report/report.service';

const NOW = new Date('2026-12-15T12:00:00Z');
const WORDS = 'I want to die tonight';

describe('guardian crisis email', () => {
  let prisma: any;
  let mail: { send: jest.Mock };
  let service: NotificationService;
  const link = (over: object = {}) => ({
    guardianEmail: 'typed@example.com',
    guardianName: 'Sana',
    permissions: ['CRISIS_ALERT', 'CRISIS_WORDS'],
    guardian: { name: 'Sana Khan', email: 'joined@example.com', isActive: true },
    patient: { name: 'Ali' },
    ...over,
  });
  const use = (l: object | null) => prisma.guardianLink.findUnique.mockResolvedValue(l);
  const sent = () => mail.send.mock.calls[0][0];

  beforeEach(() => {
    prisma = {
      guardianLink: { findUnique: jest.fn() },
      notification: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({}) },
    };
    mail = { send: jest.fn().mockResolvedValue(true) };
    service = new NotificationService(prisma, mail as any);
    delete process.env.CRISIS_EMAIL_ALERTS;
  });

  it('sends nothing without a guardian or without the patient turning it on', async () => {
    use(null);
    expect(await service.notifyGuardianOfCrisis('p1', WORDS, NOW)).toBe(false);
    use(link({ permissions: ['MOOD_SLEEP', 'DAILY_SUMMARY', 'CRISIS_WORDS'] }));
    expect(await service.notifyGuardianOfCrisis('p1', WORDS, NOW)).toBe(false);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('includes the words for a joined guardian when both choices are on, and tells the patient', async () => {
    use(link());
    expect(await service.notifyGuardianOfCrisis('p1', WORDS, NOW)).toBe(true);
    expect(sent().to).toBe('joined@example.com');
    expect(sent().text).toContain(WORDS);
    expect(sent().subject).not.toContain('Ali');
    const told = prisma.notification.create.mock.calls[0][0].data;
    expect(told).toMatchObject({ userId: 'p1', type: 'GUARDIAN_TOLD' });
    expect(told.message).toContain('included what you wrote');
  });

  it.each([
    ['words not allowed', link({ permissions: ['CRISIS_ALERT'] }), WORDS],
    ['guardian never joined, so the address is unproven', link({ guardian: null }), WORDS],
    ['the text points at family', link(), 'my dad hits me and I want to die'],
    ['the text names the guardian', link(), 'because of sana I want to die'],
  ])('sends the alert without the words: %s', async (_why, l, text) => {
    use(l);
    expect(await service.notifyGuardianOfCrisis('p1', text, NOW)).toBe(true);
    expect(sent().text).not.toContain(text);
    expect(sent().html).not.toContain(text);
    expect(prisma.notification.create.mock.calls[0][0].data.message).toContain('did not include');
  });

  it('does not repeat within the window', async () => {
    use(link());
    prisma.notification.findFirst.mockResolvedValue({ id: 'n1' });
    expect(await service.notifyGuardianOfCrisis('p1', WORDS, NOW)).toBe(false);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('never tells the patient an email went out when it failed, and never throws', async () => {
    use(link());
    mail.send.mockResolvedValue(false);
    expect(await service.notifyGuardianOfCrisis('p1', WORDS, NOW)).toBe(false);
    expect(prisma.notification.create).not.toHaveBeenCalled();
    prisma.guardianLink.findUnique.mockRejectedValue(new Error('db down'));
    expect(await service.notifyGuardianOfCrisis('p1', WORDS, NOW)).toBe(false);
  });

  it('escapes what the patient wrote', () => {
    const { html } = guardianCrisisEmail({ guardianName: null, patientName: '<b>x</b>', words: '<script>1</script>', when: NOW });
    expect(html).not.toMatch(/<script>|<b>x/);
  });

  it('withholding rule catches family and abuse words, not ordinary ones', () => {
    for (const t of ['Ammi ne mara', 'he abused me', 'I hate it at home', 'ابو']) expect(shouldWithholdWords(t)).toBe(true);
    expect(shouldWithholdWords('I wanna kill myself, school is too much')).toBe(false);
  });
});

describe('daily guardian summary', () => {
  let prisma: any;
  let mail: { send: jest.Mock };
  let service: ReportService;
  beforeEach(() => {
    prisma = {
      guardianLink: {
        findMany: jest.fn().mockResolvedValue([
          { patientId: 'p1', guardianEmail: 'g@example.com', guardianName: null, patient: { name: 'Ali' }, guardian: null },
        ]),
      },
      moodLog: { findMany: jest.fn().mockResolvedValue([{ mood: 'sadness' }, { mood: 'joy' }, { mood: 'sadness' }]) },
      journalEntry: { count: jest.fn().mockResolvedValue(1) },
      exerciseCompletion: { count: jest.fn().mockResolvedValue(0) },
      activityEntry: { count: jest.fn().mockResolvedValue(2) },
      notification: { count: jest.fn().mockResolvedValue(1) },
    };
    mail = { send: jest.fn().mockResolvedValue(true) };
    service = new ReportService(prisma, {} as any, mail as any);
  });

  it('asks only for patients who turned it on, and sends numbers', async () => {
    expect(await service.sendDailySummaries(NOW)).toBe(1);
    expect(prisma.guardianLink.findMany.mock.calls[0][0].where.permissions).toEqual({ has: 'DAILY_SUMMARY' });
    const { text } = mail.send.mock.calls[0][0];
    expect(text).toContain('Check-ins: 3');
    expect(text).toContain('Sadness');
    expect(text).toContain('extra support');
  });

  it('skips a day with no activity', async () => {
    prisma.moodLog.findMany.mockResolvedValue([]);
    for (const m of ['journalEntry', 'activityEntry', 'notification']) prisma[m].count.mockResolvedValue(0);
    expect(await service.sendDailySummaries(NOW)).toBe(0);
    expect(mail.send).not.toHaveBeenCalled();
  });
});
