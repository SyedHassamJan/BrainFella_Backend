import { PushService, pushTextFor, EXPO_TOKEN_PATTERN } from './push.service';

describe('PushService', () => {
  const realFetch = global.fetch;
  let prisma: any;
  let service: PushService;

  beforeEach(() => {
    prisma = {
      pushToken: {
        findMany: jest.fn().mockResolvedValue([{ token: 'ExponentPushToken[aaaaaaaaaaaa]' }, { token: 'ExponentPushToken[bbbbbbbbbbbb]' }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
        upsert: jest.fn().mockResolvedValue({}),
      },
    };
    service = new PushService(prisma);
  });
  afterEach(() => (global.fetch = realFetch));

  it('never puts health content on the lock screen', () => {
    for (const type of ['CRISIS_DETECTED', 'CRISIS_ALERT', 'SLEEP_ALERT', 'APPOINTMENT_CONFIRMED', 'JOURNAL_COMMENT', 'PATHWAY_REVIEWED']) {
      const t = pushTextFor(type);
      expect(`${t.title} ${t.body}`).not.toMatch(/crisis|sleep|journal|mood|harm|suicid/i);
    }
  });

  it('sends to every device and removes tokens Expo reports as gone', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }] }),
    });
    global.fetch = fetchMock as any;
    await service.sendToUser('u1', 'CRISIS_DETECTED', 'n1');
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({ title: 'BrainHealth', data: { screen: 'notifications', notificationId: 'n1' } });
    expect(prisma.pushToken.deleteMany).toHaveBeenCalledWith({ where: { token: { in: ['ExponentPushToken[bbbbbbbbbbbb]'] } } });
  });

  it('never throws when the push service is down', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('offline')) as any;
    await expect(service.sendToUser('u1', 'X')).resolves.toBeUndefined();
  });

  it('does nothing without a registered device', async () => {
    prisma.pushToken.findMany.mockResolvedValue([]);
    global.fetch = jest.fn() as any;
    await service.sendToUser('u1', 'X');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('accepts only Expo push tokens', () => {
    expect(EXPO_TOKEN_PATTERN.test('ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]')).toBe(true);
    expect(EXPO_TOKEN_PATTERN.test('ExpoPushToken[abc_DEF-123456]')).toBe(true);
    expect(EXPO_TOKEN_PATTERN.test('https://evil.example')).toBe(false);
  });
});
