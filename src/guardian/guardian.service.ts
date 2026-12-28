import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { randomInt } from 'crypto';
import { PrismaService } from 'src/prisma/prisma.service';
import { NotificationService } from 'src/notification/notification.service';
import { MailService, escapeHtml } from 'src/common/mail.service';
import { containsCrisisKeywords } from 'src/common/crisis';
import { recordConsent } from 'src/common/consent';
import { assertTherapistPatientLink } from 'src/common/patient-access';
import { PATHWAYS } from 'src/pathway/pathway-content';
import { NEXT_STEP_TEXT, NextStep } from 'src/pathway/pathway-rules';
import { Pathway } from 'src/types/enums';
import {
  EMAIL_PERMISSION_KEYS,
  GUARDIAN_PERMISSIONS,
  GUARDIAN_PERMISSION_KEYS,
  GuardianPermission,
  INVITE_ALPHABET,
  INVITE_LENGTH,
  INVITE_TTL_MS,
  OBSERVATION_CATEGORIES,
  ObservationCategory,
  cleanPermissions,
  normalizeInviteCode,
} from './guardian-permissions';

export const GUARDIAN_CRISIS_SUPPORT =
  'What you described may mean they need help now. If they are in danger, call the Umang helpline (0317-4288665) or go to the nearest emergency department. Their linked therapist, if they have one, has been alerted.';

const DAY = 24 * 60 * 60 * 1000;

function makeCode(): string {
  let code = '';
  for (let i = 0; i < INVITE_LENGTH; i++) code += INVITE_ALPHABET[randomInt(INVITE_ALPHABET.length)];
  return code;
}

/**
 * The guardian module (Disorder-Specific Report §3.2 and §10). The patient
 * invites a guardian with a one-time code and chooses what they may see; the
 * guardian has their own GUARDIAN account, sees only the permitted summaries
 * and can record what they observe. Observations are stored separately and
 * always labelled as guardian-reported.
 *
 * Possession of the code is what proves the patient chose this person (the
 * patient hands it over or it is emailed to the address the patient gave), so
 * no separate email verification is needed for the link itself.
 */
@Injectable()
export class GuardianService {
  private readonly logger = new Logger(GuardianService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
    private readonly mail: MailService,
  ) {}

  // ─── Patient side ───────────────────────────────────────────────────────────

  async getForPatient(patientId: string, now: Date = new Date()) {
    const link = await this.prisma.guardianLink.findUnique({
      where: { patientId },
      include: { guardian: { select: { name: true } } },
    });
    const observations = await this.prisma.guardianObservation.findMany({
      where: { patientId },
      orderBy: { observedOn: 'desc' },
      take: 50,
      include: { guardian: { select: { name: true } } },
    });
    const pending = link?.inviteCode && link.inviteExpiresAt && link.inviteExpiresAt > now;
    return {
      link: link
        ? {
            guardianName: link.guardianName,
            guardianEmail: link.guardianEmail,
            relationship: link.relationship,
            account: link.guardianUserId ? { name: link.guardian?.name ?? null, acceptedAt: link.acceptedAt } : null,
            invite: pending ? { code: link.inviteCode, expiresAt: link.inviteExpiresAt } : null,
            permissions: link.permissions,
          }
        : null,
      permissionOptions: GUARDIAN_PERMISSION_KEYS.map((key) => ({ key, ...GUARDIAN_PERMISSIONS[key] })),
      observations: observations.map((o) => this.viewObservation(o, link?.relationship ?? null)),
    };
  }

  async createInvite(patientId: string, now: Date = new Date()) {
    const link = await this.prisma.guardianLink.findUnique({ where: { patientId } });
    if (!link) throw new BadRequestException("Add your guardian's details first");
    if (link.guardianUserId) throw new ConflictException('Your guardian already has access. Remove it first to send a new invite.');

    let code = makeCode();
    for (let i = 0; i < 5 && (await this.prisma.guardianLink.findUnique({ where: { inviteCode: code }, select: { id: true } })); i++) {
      code = makeCode();
    }
    const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
    await this.prisma.guardianLink.update({ where: { patientId }, data: { inviteCode: code, inviteExpiresAt: expiresAt } });

    const patient = await this.prisma.user.findUnique({ where: { id: patientId }, select: { name: true } });
    // Fire-and-forget: the code is also shown to the patient, so a mail problem never blocks the invite.
    void this.emailInvite(link.guardianEmail, link.guardianName, patient?.name ?? 'Someone', code, expiresAt);
    return { code, expiresAt, emailedTo: link.guardianEmail };
  }

  async setPermissions(patientId: string, requested: string[]) {
    const link = await this.prisma.guardianLink.findUnique({ where: { patientId } });
    if (!link) throw new BadRequestException("Add your guardian's details first");
    const permissions = cleanPermissions(requested);
    const changed = permissions.join(',') !== cleanPermissions(link.permissions).join(',');
    await this.prisma.guardianLink.update({ where: { patientId }, data: { permissions } });
    if (changed) {
      await recordConsent(this.prisma, {
        patientId,
        type: 'GUARDIAN_SHARING',
        subjectId: link.guardianUserId,
        granted: permissions.length > 0,
        scope: { permissions, guardianEmail: link.guardianEmail },
      });
    }
    return { permissions };
  }

  /** The patient takes the guardian's account access away (the weekly email link stays). */
  async removeAccess(patientId: string) {
    const link = await this.prisma.guardianLink.findUnique({ where: { patientId } });
    if (!link) return { removed: false };
    await this.prisma.guardianLink.update({
      where: { patientId },
      data: { guardianUserId: null, acceptedAt: null, inviteCode: null, inviteExpiresAt: null, permissions: [] },
    });
    await recordConsent(this.prisma, { patientId, type: 'GUARDIAN_SHARING', subjectId: link.guardianUserId, granted: false, scope: {} });
    if (link.guardianUserId) {
      await this.notifications.createNotification(
        link.guardianUserId,
        'Access changed',
        'The person who invited you has removed your access to their BrainHealth summaries.',
        'GUARDIAN_ACCESS_REMOVED',
        patientId,
      );
    }
    return { removed: true };
  }

  // ─── Invite acceptance (sign-up or an existing guardian account) ────────────

  /** Throws unless the code belongs to a pending, unexpired invite. */
  async findValidInvite(rawCode: string, now: Date = new Date()) {
    const code = normalizeInviteCode(rawCode);
    const link = await this.prisma.guardianLink.findUnique({ where: { inviteCode: code } });
    if (!link || !link.inviteExpiresAt || link.inviteExpiresAt <= now || link.guardianUserId) {
      throw new BadRequestException('This invite code is not valid or has expired. Ask for a new one.');
    }
    return link;
  }

  async acceptInvite(guardianUserId: string, rawCode: string, now: Date = new Date()) {
    const link = await this.findValidInvite(rawCode, now);
    if (link.patientId === guardianUserId) throw new BadRequestException('You cannot be your own guardian');
    await this.prisma.guardianLink.update({
      where: { id: link.id },
      data: { guardianUserId, acceptedAt: now, inviteCode: null, inviteExpiresAt: null, isConfirmed: true },
    });
    if (link.permissions.length) {
      await recordConsent(
        this.prisma,
        { patientId: link.patientId, type: 'GUARDIAN_SHARING', subjectId: guardianUserId, granted: true, scope: { permissions: link.permissions, guardianEmail: link.guardianEmail } },
        now,
      );
      // The earlier consent was recorded before the account existed (subjectId null): close it.
      await this.prisma.consent.updateMany({
        where: { patientId: link.patientId, consentType: 'GUARDIAN_SHARING', subjectId: null, revokedAt: null },
        data: { revokedAt: now },
      });
    }
    const guardian = await this.prisma.user.findUnique({ where: { id: guardianUserId }, select: { name: true } });
    await this.notifications.createNotification(
      link.patientId,
      'Your guardian joined',
      `${guardian?.name ?? 'Your guardian'} accepted your invite. They can see only what you chose to share; you can change this any time in Profile.`,
      'GUARDIAN_JOINED',
      guardianUserId,
    );
    return { patientId: link.patientId };
  }

  // ─── Guardian side ──────────────────────────────────────────────────────────

  async listPatients(guardianId: string) {
    const links = await this.prisma.guardianLink.findMany({
      where: { guardianUserId: guardianId },
      include: { patient: { select: { id: true, name: true } } },
      orderBy: { acceptedAt: 'desc' },
    });
    return links.map((l) => ({
      patientId: l.patient.id,
      name: l.patient.name,
      relationship: l.relationship,
      acceptedAt: l.acceptedAt,
      permissions: cleanPermissions(l.permissions).filter((k) => !EMAIL_PERMISSION_KEYS.includes(k)).map((key) => ({ key, label: GUARDIAN_PERMISSIONS[key].label })),
    }));
  }

  private async guardianLink(guardianId: string, patientId: string) {
    const link = await this.prisma.guardianLink.findFirst({ where: { patientId, guardianUserId: guardianId } });
    if (!link) throw new ForbiddenException('You are not this person’s guardian on BrainHealth');
    return link;
  }

  /** Only the categories the patient allowed; each is a summary, never private content. */
  async getOverview(guardianId: string, patientId: string, now: Date = new Date()) {
    const link = await this.guardianLink(guardianId, patientId);
    const allowed = new Set(cleanPermissions(link.permissions));
    const patient = await this.prisma.user.findUnique({ where: { id: patientId }, select: { id: true, name: true } });
    const has = (p: GuardianPermission) => allowed.has(p);

    const [checkIns, pathways, activities, appointments] = await Promise.all([
      has('MOOD_SLEEP')
        ? this.prisma.moodLog.findMany({
            where: { userId: patientId, loggedAt: { gte: new Date(now.getTime() - 14 * DAY) } },
            select: { id: true, loggedAt: true, mood: true, intensity: true, energy: true, sleepHours: true },
            orderBy: { loggedAt: 'asc' },
          })
        : null,
      has('PATHWAY_NEXT_STEPS')
        ? this.prisma.pathwayAssessment.findMany({
            where: { userId: patientId },
            select: { id: true, pathway: true, nextStep: true, createdAt: true, reviewStatus: true, reviewedAt: true },
            orderBy: { createdAt: 'desc' },
            take: 10,
          })
        : null,
      has('ACTIVITY_PROGRESS')
        ? this.prisma.activityEntry.groupBy({
            by: ['exerciseId'],
            where: { userId: patientId, createdAt: { gte: new Date(now.getTime() - 30 * DAY) } },
            _count: { _all: true },
          })
        : null,
      has('APPOINTMENTS')
        ? this.prisma.appointment.findMany({
            where: { patientId },
            select: { id: true, scheduledAt: true, status: true, sessionType: true, therapist: { select: { name: true } } },
            orderBy: { scheduledAt: 'desc' },
            take: 10,
          })
        : null,
    ]);

    let activityRows: { title: string; entries: number }[] | null = null;
    if (activities) {
      const titles = await this.prisma.cbtExercise.findMany({
        where: { id: { in: activities.map((a) => a.exerciseId) } },
        select: { id: true, title: true },
      });
      const byId = new Map(titles.map((t) => [t.id, t.title]));
      activityRows = activities.map((a) => ({ title: byId.get(a.exerciseId) ?? 'Activity', entries: a._count._all }));
    }

    return {
      patient,
      relationship: link.relationship,
      shared: [...allowed].filter((k) => !EMAIL_PERMISSION_KEYS.includes(k)).map((key) => ({ key, label: GUARDIAN_PERMISSIONS[key].label })),
      notShared: GUARDIAN_PERMISSION_KEYS.filter((k) => !allowed.has(k) && !EMAIL_PERMISSION_KEYS.includes(k)).map((key) => ({ key, label: GUARDIAN_PERMISSIONS[key].label })),
      checkIns,
      pathways: pathways?.map((p) => ({
        id: p.id,
        pathwayName: PATHWAYS[p.pathway as Pathway].name,
        createdAt: p.createdAt,
        nextStep: { code: p.nextStep, text: NEXT_STEP_TEXT[p.nextStep as NextStep] },
        reviewed: p.reviewStatus === 'REVIEWED',
        reviewedAt: p.reviewedAt,
      })) ?? null,
      activities: activityRows,
      appointments: appointments?.map((a) => ({ id: a.id, scheduledAt: a.scheduledAt, status: a.status, sessionType: a.sessionType, therapistName: a.therapist.name })) ?? null,
      note: 'You see only what they chose to share. Journal entries, chats, notes and questionnaire answers are never shown here.',
    };
  }

  async listObservationsByGuardian(guardianId: string, patientId: string) {
    const link = await this.guardianLink(guardianId, patientId);
    const rows = await this.prisma.guardianObservation.findMany({
      where: { patientId, guardianId },
      orderBy: { observedOn: 'desc' },
      take: 100,
      include: { guardian: { select: { name: true } } },
    });
    return rows.map((o) => this.viewObservation(o, link.relationship));
  }

  async addObservation(guardianId: string, patientId: string, dto: { category: string; description: string; observedOn?: string }, now: Date = new Date()) {
    await this.guardianLink(guardianId, patientId);
    const description = dto.description.trim();
    if (description.length < 3) throw new BadRequestException('Please describe what you noticed');
    const observedOn = dto.observedOn ? new Date(dto.observedOn) : now;
    if (Number.isNaN(observedOn.getTime()) || observedOn.getTime() > now.getTime() + DAY) {
      throw new BadRequestException('The date cannot be in the future');
    }
    const isCrisis = containsCrisisKeywords(description);
    const row = await this.prisma.guardianObservation.create({
      data: { patientId, guardianId, category: dto.category, description, observedOn, isCrisis },
      include: { guardian: { select: { name: true } } },
    });
    await this.notifications.createNotification(
      patientId,
      'Your guardian added an observation',
      'Your guardian recorded something they noticed. You can read it in Profile → Guardian.',
      'GUARDIAN_OBSERVATION',
      guardianId,
    );
    if (isCrisis) await this.notifications.notifyLinkedTherapistsOfCrisis(patientId, 'guardian');
    return { ...this.viewObservation(row, null), ...(isCrisis && { crisisSupport: GUARDIAN_CRISIS_SUPPORT }) };
  }

  // ─── Therapist side ─────────────────────────────────────────────────────────

  async getObservationsForTherapist(therapistId: string, patientId: string) {
    await assertTherapistPatientLink(this.prisma, therapistId, patientId);
    return this.recentObservations(patientId, 365);
  }

  /** Used by pathway summaries and the therapist view. */
  async recentObservations(patientId: string, days: number, now: Date = new Date()) {
    const [rows, link] = await Promise.all([
      this.prisma.guardianObservation.findMany({
        where: { patientId, observedOn: { gte: new Date(now.getTime() - days * DAY) } },
        orderBy: { observedOn: 'desc' },
        take: 50,
        include: { guardian: { select: { name: true } } },
      }),
      this.prisma.guardianLink.findUnique({ where: { patientId }, select: { relationship: true } }),
    ]);
    return rows.map((o) => this.viewObservation(o, link?.relationship ?? null));
  }

  private viewObservation(
    o: { id: string; category: string; description: string; observedOn: Date; isCrisis: boolean; createdAt: Date; guardian: { name: string } },
    relationship: string | null,
  ) {
    return {
      id: o.id,
      source: 'GUARDIAN_OBSERVED' as const,
      category: o.category,
      categoryLabel: OBSERVATION_CATEGORIES[o.category as ObservationCategory] ?? o.category,
      description: o.description,
      observedOn: o.observedOn,
      isCrisis: o.isCrisis,
      createdAt: o.createdAt,
      guardianName: o.guardian.name,
      relationship,
    };
  }

  private async emailInvite(to: string, guardianName: string | null, patientName: string, code: string, expiresAt: Date) {
    const url = `${process.env.FRONTEND_URL || 'http://localhost:3000'}/signup?guardian=1`;
    const text = [
      `Hello ${guardianName || ''},`.replace(' ,', ','),
      '',
      `${patientName} has invited you to be their guardian on BrainHealth.`,
      `Your invite code is: ${code} (valid until ${expiresAt.toUTCString()}).`,
      '',
      `Create a guardian account here and enter the code: ${url}`,
      'If you already have a guardian account, sign in and enter the code on your Guardian page.',
      '',
      'You will only see what they choose to share. If you did not expect this, you can ignore this email.',
    ].join('\n');
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 24px; background: #f9f9f9; border-radius: 12px;">
        <h2 style="color:#4f46e5;">You have been invited to BrainHealth</h2>
        <p>Hello ${escapeHtml(guardianName || '')},</p>
        <p><strong>${escapeHtml(patientName)}</strong> has invited you to be their guardian on BrainHealth.</p>
        <p style="font-size:22px; letter-spacing:4px;"><strong>${escapeHtml(code)}</strong></p>
        <p>Valid until ${escapeHtml(expiresAt.toUTCString())}. Create a guardian account and enter the code:
        <a href="${escapeHtml(url)}">${escapeHtml(url)}</a></p>
        <p style="color:#6b7280; font-size:13px;">You will only see what they choose to share. If you did not expect this, you can ignore this email.</p>
      </div>`;
    try {
      await this.mail.send({ to, subject: 'BrainHealth: guardian invite', html, text });
    } catch (e) {
      this.logger.error(`guardian invite email failed: ${(e as Error).message}`);
    }
  }
}
