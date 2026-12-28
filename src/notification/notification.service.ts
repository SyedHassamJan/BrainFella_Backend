import { Injectable, Logger, Optional } from '@nestjs/common';
import { PushService } from './push.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { MailService, escapeHtml } from 'src/common/mail.service';
import { linkedTherapistIds } from 'src/common/patient-access';
import { SLEEP_ALERT_WINDOW_MS } from 'src/mood/sleep-rule';
import { cleanPermissions } from 'src/guardian/guardian-permissions';
import { GUARDIAN_ALERT_WINDOW_MS, guardianCrisisEmail, shouldWithholdWords } from './guardian-mail';

/** Where a crisis signal came from (used only to word the alert; no content is shared). */
export type CrisisSource = 'journal' | 'chat' | 'screening' | 'questionnaire' | 'mood' | 'pathway' | 'activity' | 'guardian';

const SOURCE_LABEL: Record<CrisisSource, string> = {
  journal: 'a journal entry',
  chat: 'a chat message',
  screening: 'a screening input',
  questionnaire: 'a questionnaire answer',
  mood: 'a mood check-in',
  pathway: 'guided support questions',
  activity: 'a self-help activity',
  guardian: 'an observation by their guardian',
};

/**
 * A linked therapist is alerted at most once per patient in this window, so a
 * distressed patient writing several times does not flood them; the first alert
 * already tells them to check in.
 */
export const THERAPIST_ALERT_WINDOW_MS = 6 * 60 * 60 * 1000;

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    @Optional() private readonly push?: PushService,
  ) {}

  async createNotification(
    userId: string,
    title: string,
    message: string,
    type: string,
    relatedUserId?: string,
  ) {
    const created = await this.prisma.notification.create({
      data: { userId, title, message, type, ...(relatedUserId && { relatedUserId }) },
    });
    // Also to the user's phone (neutral lock-screen text); fire-and-forget, never blocks or fails the caller.
    void this.push?.sendToUser(userId, type, created?.id);
    return created;
  }

  /**
   * The one call to make when a patient's own input raises a crisis flag: tells
   * linked therapists, and the guardian if the patient chose that. `written` is
   * the text that raised it (journal, check-in note or chat only); it reaches a
   * guardian only under the rules in notifyGuardianOfCrisis, and never a therapist
   * alert. The guardian email is not awaited, so the patient never waits on it.
   */
  async alertSupporters(patientId: string, source: CrisisSource, written?: string): Promise<number> {
    void this.notifyGuardianOfCrisis(patientId, written);
    return this.notifyLinkedTherapistsOfCrisis(patientId, source);
  }

  /**
   * Emails the guardian, if the patient turned on CRISIS_ALERT. The patient's words
   * are included only if they also turned on CRISIS_WORDS, the guardian joined with
   * the invite code (a typed address could be wrong), and the text does not suggest
   * the family may be part of the problem. The patient is told afterwards; that
   * notification is also what limits repeats. Never throws. Returns whether it was sent.
   */
  async notifyGuardianOfCrisis(patientId: string, written?: string, now: Date = new Date()): Promise<boolean> {
    try {
      if (process.env.CRISIS_EMAIL_ALERTS === 'false') return false;
      const link = await this.prisma.guardianLink.findUnique({
        where: { patientId },
        include: { guardian: { select: { name: true, email: true, isActive: true } }, patient: { select: { name: true } } },
      });
      const permissions = cleanPermissions(link?.permissions ?? []);
      if (!link || !permissions.includes('CRISIS_ALERT')) return false;
      const recent = await this.prisma.notification.findFirst({
        where: { userId: patientId, type: 'GUARDIAN_TOLD', createdAt: { gte: new Date(now.getTime() - GUARDIAN_ALERT_WINDOW_MS) } },
        select: { id: true },
      });
      if (recent) return false;

      const joined = link.guardian?.isActive ? link.guardian : null;
      const guardianName = link.guardianName || joined?.name || null;
      const names = [link.guardianName, joined?.name].filter(Boolean).join(' ');
      const text = written?.trim();
      const words = text && joined && permissions.includes('CRISIS_WORDS') && !shouldWithholdWords(text, names) ? text : null;
      const mail = guardianCrisisEmail({ guardianName, patientName: link.patient.name?.trim() || 'Someone you support', words, when: now });
      const sent = await this.mail.send({ to: joined?.email ?? link.guardianEmail, ...mail });
      if (!sent) {
        this.logger.error(`guardian crisis email was not sent for patient ${patientId}`);
        return false;
      }
      await this.createNotification(
        patientId,
        'We let your guardian know',
        `As you chose, we emailed ${guardianName ?? 'your guardian'} to ask them to check in with you.${words ? ' The email included what you wrote.' : ' It did not include what you wrote.'} You can change this in Profile → Guardian.`,
        'GUARDIAN_TOLD',
      );
      return true;
    } catch (e) {
      this.logger.error(`could not email the guardian of patient ${patientId}: ${(e as Error).message}`);
      return false;
    }
  }

  /**
   * When a patient's journal, chat, mood note, screening text or PHQ-9 answer raises a
   * crisis flag, also tell the therapists who are actually working with them
   * (a CONFIRMED or COMPLETED appointment, or the patient shares their records
   * with them: the same link used everywhere else, see linkedTherapistIds).
   *
   * Privacy: the alert names the patient and the kind of input, never what
   * they wrote; the therapist reads the record through the normal, access-
   * checked endpoints. It must never break the patient's own request, so any
   * failure is logged and swallowed. Returns how many therapists were alerted.
   */
  async notifyLinkedTherapistsOfCrisis(patientId: string, source: CrisisSource, now: Date = new Date()): Promise<number> {
    try {
      const ids = await linkedTherapistIds(this.prisma, patientId);
      if (ids.length === 0) return 0;

      const patient = await this.prisma.user.findUnique({ where: { id: patientId }, select: { name: true } });
      const name = patient?.name?.trim() || 'One of your patients';
      const since = new Date(now.getTime() - THERAPIST_ALERT_WINDOW_MS);
      const therapists = await this.prisma.user.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true, email: true },
      });
      const byId = new Map(therapists.map((t) => [t.id, t]));

      let alerted = 0;
      for (const therapistId of ids) {
        const recent = await this.prisma.notification.findFirst({
          where: { userId: therapistId, type: 'CRISIS_ALERT', relatedUserId: patientId, createdAt: { gte: since } },
          select: { id: true },
        });
        if (recent) continue;
        await this.createNotification(
          therapistId,
          'A patient may need support',
          `${name} may be going through a very difficult time (flagged from ${SOURCE_LABEL[source]}). Please consider checking in with them.`,
          'CRISIS_ALERT',
          patientId,
        );
        alerted += 1;
        // Email too, because a therapist may not open the app for hours. Fire-and-forget:
        // the patient's own request never waits on (or fails because of) an email.
        const therapist = byId.get(therapistId);
        if (therapist?.email && process.env.CRISIS_EMAIL_ALERTS !== 'false') {
          void this.emailTherapist(therapist, name, source, now);
        }
      }
      return alerted;
    } catch (e) {
      this.logger.error(`could not alert therapists for patient ${patientId}: ${(e as Error).message}`);
      return 0;
    }
  }

  /**
   * The email version of a crisis alert. Minimal on purpose: the patient's name
   * and the KIND of input, never what they wrote; no name in the subject (it
   * can show on a lock screen). Never throws. Names are HTML-escaped.
   */
  async emailTherapist(
    therapist: { name: string; email: string },
    patientName: string,
    source: CrisisSource,
    when: Date = new Date(),
  ): Promise<boolean> {
    const link = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/notifications`;
    const kind = SOURCE_LABEL[source];
    const time = when.toUTCString();
    const text = [
      `Hello ${therapist.name},`,
      '',
      `${patientName}, a patient you are working with, may be going through a very difficult time (flagged from ${kind}, ${time}).`,
      'Please consider checking in with them directly.',
      '',
      'This alert does not include what they wrote. You can see it in BrainHealth:',
      link,
      '',
      'If they need urgent support, the Umang helpline is 0317-4288665.',
      '',
      'This message was generated automatically by BrainHealth. Please do not reply to it.',
    ].join('\n');
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 24px; background: #f9f9f9; border-radius: 12px;">
        <h2 style="color: #92400e;">A patient may need support</h2>
        <p>Hello ${escapeHtml(therapist.name)},</p>
        <p><strong>${escapeHtml(patientName)}</strong>, a patient you are working with, may be going through a very difficult time
        (flagged from ${escapeHtml(kind)}, ${escapeHtml(time)}). Please consider checking in with them directly.</p>
        <p>This alert does not include what they wrote. You can see it in BrainHealth:
        <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>
        <p>If they need urgent support, the Umang helpline is <strong>0317-4288665</strong>.</p>
        <p style="margin-top:24px; color:#6b7280; font-size:13px;">This message was generated automatically by BrainHealth. Please do not reply to it.</p>
      </div>`;
    try {
      const sent = await this.mail.send({ to: therapist.email, subject: 'BrainHealth: a patient may need support', html, text });
      // Log that it happened, never who it went to or what it said.
      if (sent) this.logger.log('crisis alert email sent to a linked therapist');
      return sent;
    } catch (e) {
      // This runs unawaited, so nothing may escape as an unhandled rejection.
      this.logger.error(`crisis alert email failed: ${(e as Error).message}`);
      return false;
    }
  }

  /**
   * Sleep-change flag (see src/mood/sleep-rule.ts): asks the patient's linked
   * therapists, and their guardian if the patient shares check-ins with them,
   * to check in. Numbers only, never notes. At most once per recipient per
   * patient per week. Never throws.
   */
  async notifySleepConcern(patientId: string, now: Date = new Date()): Promise<number> {
    try {
      const [therapists, link, patient] = await Promise.all([
        linkedTherapistIds(this.prisma, patientId),
        this.prisma.guardianLink.findUnique({ where: { patientId }, select: { guardianUserId: true, permissions: true } }),
        this.prisma.user.findUnique({ where: { id: patientId }, select: { name: true } }),
      ]);
      const name = patient?.name?.trim() || 'Someone you support';
      const recipients: { id: string; message: string }[] = therapists.map((id) => ({
        id,
        message: `${name} logged less than 5 hours of sleep on 3 or more check-ins in the past week. Sleep changes can matter, especially for bipolar-related concerns; please consider checking in. This is a tracking flag, not a diagnosis.`,
      }));
      if (link?.guardianUserId && link.permissions.includes('MOOD_SLEEP')) {
        recipients.push({
          id: link.guardianUserId,
          message: `${name} logged very little sleep several times this week. You may want to check in with them kindly. This is not a diagnosis.`,
        });
      }
      const since = new Date(now.getTime() - SLEEP_ALERT_WINDOW_MS);
      let sent = 0;
      for (const r of recipients) {
        const recent = await this.prisma.notification.findFirst({
          where: { userId: r.id, type: 'SLEEP_ALERT', relatedUserId: patientId, createdAt: { gte: since } },
          select: { id: true },
        });
        if (recent) continue;
        await this.createNotification(r.id, 'Sleep change to review', r.message, 'SLEEP_ALERT', patientId);
        sent += 1;
      }
      return sent;
    } catch (e) {
      this.logger.error(`could not send sleep alert for patient ${patientId}: ${(e as Error).message}`);
      return 0;
    }
  }

  async getMyNotifications(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async markAsRead(id: string, userId: string) {
    return this.prisma.notification.updateMany({
      where: { id, userId },
      data: { isRead: true },
    });
  }
}
