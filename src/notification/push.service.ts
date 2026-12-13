import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
export const EXPO_TOKEN_PATTERN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/;

/**
 * Lock-screen text. Pushes show on a locked phone that someone else may see, so
 * they never carry health content (no mood, journal, crisis or therapist
 * details): only a neutral title by category and a prompt to open the app,
 * where the full notification is shown after sign-in.
 */
export function pushTextFor(type: string): { title: string; body: string } {
  if (type.startsWith('APPOINTMENT')) return { title: 'Appointment update', body: 'Open BrainHealth to see the details.' };
  if (type.includes('REVIEW') || type.includes('ERP') || type.includes('COMMENT')) {
    return { title: 'A note from your care team', body: 'Open BrainHealth to read it.' };
  }
  return { title: 'BrainHealth', body: 'You have a new notification. Open the app to see it.' };
}

/**
 * Sends Expo push notifications to a user's registered devices. Best effort:
 * never throws (an in-app notification already exists), and removes tokens
 * Expo reports as no longer registered.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger(PushService.name);

  constructor(private readonly prisma: PrismaService) {}

  async register(userId: string, token: string, platform: string) {
    // A device belongs to whoever signed in on it last.
    await this.prisma.pushToken.upsert({
      where: { token },
      create: { userId, token, platform },
      update: { userId, platform, lastSeenAt: new Date() },
    });
    return { registered: true };
  }

  async unregister(userId: string, token: string) {
    await this.prisma.pushToken.deleteMany({ where: { userId, token } });
    return { registered: false };
  }

  async sendToUser(userId: string, type: string, notificationId?: string): Promise<void> {
    try {
      const tokens = await this.prisma.pushToken.findMany({ where: { userId }, select: { token: true } });
      if (tokens.length === 0) return;
      const { title, body } = pushTextFor(type);
      const messages = tokens.map(({ token }) => ({
        to: token,
        title,
        body,
        sound: 'default',
        priority: 'default',
        data: { screen: 'notifications', ...(notificationId && { notificationId }) },
      }));
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...(process.env.EXPO_ACCESS_TOKEN && { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` }),
        },
        body: JSON.stringify(messages),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        this.logger.warn(`Expo push returned ${res.status}`);
        return;
      }
      const json = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
      const gone = (json.data ?? [])
        .map((t, i) => (t.status === 'error' && t.details?.error === 'DeviceNotRegistered' ? tokens[i]?.token : null))
        .filter((t): t is string => !!t);
      if (gone.length) await this.prisma.pushToken.deleteMany({ where: { token: { in: gone } } });
    } catch (e) {
      this.logger.warn(`push to ${userId} failed: ${(e as Error).message}`);
    }
  }
}
