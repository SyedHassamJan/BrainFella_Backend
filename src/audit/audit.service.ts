import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { GUARDIAN_PERMISSIONS, GuardianPermission } from 'src/guardian/guardian-permissions';

/** Plain-language names for what was accessed, for the patient's "who viewed my records" list. */
const RESOURCE_LABEL: Record<string, string> = {
  journal: 'journal',
  mood: 'check-ins',
  pathway: 'support summaries',
  cbt: 'self-help activities',
  erp: 'ERP plan',
  questionnaire: 'questionnaires',
  screening: 'screening results',
  report: 'weekly reports',
  guardian: 'shared summary and observations',
  user: 'profile',
  admin: 'account',
};

export function describeAccess(action: string, resourceType: string): string {
  const method = action.split(' ')[0];
  const what = RESOURCE_LABEL[resourceType] ?? resourceType;
  if (method === 'EXPORT') return 'Downloaded a copy of your data';
  if (action.endsWith('/observations') && method === 'POST') return 'Added a guardian observation';
  if (action.endsWith('/review')) return 'Reviewed a support summary';
  if (method === 'GET') return `Viewed your ${what}`;
  return `Updated your ${what}`;
}

/** A plain-language heading for a consent record in the patient's privacy view. */
export function consentTitle(type: string, withName: string): string {
  switch (type) {
    case 'GUARDIAN_SHARING':
      return `Guardian: ${withName}`;
    case 'THERAPIST_SHARING':
      return `Therapist: ${withName}`;
    case 'PRIVACY_TERMS':
      return 'Sign-up agreement (incl. external AI processing)';
    case 'CAMERA_ANALYSIS':
      return 'Camera check-ins';
    default:
      return type;
  }
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /** The patient's own view: who accessed their records, and every sharing decision they made. */
  async getMyPrivacy(patientId: string) {
    const [logs, consents] = await Promise.all([
      this.prisma.auditLog.findMany({ where: { subjectUserId: patientId }, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.prisma.consent.findMany({ where: { patientId }, orderBy: { grantedAt: 'desc' }, take: 100 }),
    ]);
    const ids = [...new Set([...logs.map((l) => l.actorId), ...consents.map((c) => c.subjectId)].filter((x): x is string => !!x))];
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, role: true } });
    const byId = new Map(users.map((u) => [u.id, u]));
    return {
      accessLog: logs.map((l) => ({
        id: l.id,
        at: l.createdAt,
        actorName: (l.actorId && byId.get(l.actorId)?.name) || 'Unknown',
        actorRole: l.actorRole,
        description: describeAccess(l.action, l.resourceType),
        outcome: l.outcome,
      })),
      consents: consents.map((c) => {
        const scope = (c.scope ?? {}) as { permissions?: string[]; categories?: string[] };
        const items = scope.permissions
          ? scope.permissions.map((p) => GUARDIAN_PERMISSIONS[p as GuardianPermission]?.label ?? p)
          : (scope.categories ?? []);
        const withName =
          (c.subjectId && byId.get(c.subjectId)?.name) || (c.consentType === 'GUARDIAN_SHARING' ? 'Your guardian (not joined yet)' : 'Unknown');
        return {
          id: c.id,
          type: c.consentType,
          title: consentTitle(c.consentType, withName),
          withName: (c.subjectId && byId.get(c.subjectId)?.name) || (c.consentType === 'GUARDIAN_SHARING' ? 'Your guardian (not joined yet)' : 'Unknown'),
          items,
          version: c.version,
          grantedAt: c.grantedAt,
          revokedAt: c.revokedAt,
          active: !c.revokedAt,
        };
      }),
    };
  }

  /** Admin view of the whole log, newest first, optionally for one patient or one actor. */
  async getLogs(filter: { subjectUserId?: string; actorId?: string; limit?: number }) {
    const take = Math.min(Math.max(filter.limit ?? 200, 1), 500);
    const logs = await this.prisma.auditLog.findMany({
      where: { ...(filter.subjectUserId && { subjectUserId: filter.subjectUserId }), ...(filter.actorId && { actorId: filter.actorId }) },
      orderBy: { createdAt: 'desc' },
      take,
    });
    const ids = [...new Set(logs.flatMap((l) => [l.actorId, l.subjectUserId]).filter((x): x is string => !!x))];
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
    const byId = new Map(users.map((u) => [u.id, u.name]));
    return logs.map((l) => ({
      ...l,
      actorName: l.actorId ? (byId.get(l.actorId) ?? null) : null,
      subjectName: l.subjectUserId ? (byId.get(l.subjectUserId) ?? null) : null,
    }));
  }
}
