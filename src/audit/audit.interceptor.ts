import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Observable, catchError, tap, throwError } from 'rxjs';
import { PrismaService } from 'src/prisma/prisma.service';

/** Roles whose access to someone else's data is always recorded. */
const AUDITED_ROLES = new Set(['THERAPIST', 'GUARDIAN', 'ADMIN']);

/**
 * Decides whether a request is recorded, from its role, method and route.
 * Every request by a therapist, guardian or admin that names a patient
 * (`:patientId` or `:userId`) is recorded, reads included; any change they
 * make (non-GET) is recorded too. Patients' own use of their own data is not.
 */
export function auditTarget(
  role: string | undefined,
  method: string,
  routePath: string | undefined,
  params: Record<string, string | undefined>,
): { action: string; resourceType: string; subjectUserId: string | null } | null {
  if (!role || !AUDITED_ROLES.has(role) || !routePath) return null;
  const subjectUserId = params.patientId ?? params.userId ?? null;
  if (!subjectUserId && method === 'GET') return null;
  const resourceType = routePath.split('/').filter(Boolean)[0] ?? 'unknown';
  return { action: `${method} ${routePath}`, resourceType, subjectUserId };
}

/**
 * Global, append-only access log (Disorder-Specific Report §11 audit_logs).
 * Guards run before interceptors, so `req.user` is known here; a request a
 * guard rejects never reaches a handler and has nothing to log, while a 403
 * from a handler (e.g. "patient not linked") is logged as "denied".
 * Writing the log never delays or breaks the request.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(private readonly prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest();
    const target = auditTarget(req.user?.role, req.method, req.route?.path, req.params ?? {});
    if (!target) return next.handle();

    const write = (outcome: string, statusCode: number | null) => {
      this.prisma.auditLog
        .create({ data: { actorId: req.user.id, actorRole: req.user.role, ...target, outcome, statusCode } })
        .catch((e: Error) => this.logger.error(`audit write failed: ${e.message}`));
    };

    return next.handle().pipe(
      tap(() => write('allowed', context.switchToHttp().getResponse()?.statusCode ?? 200)),
      catchError((err) => {
        const status: number = typeof err?.getStatus === 'function' ? err.getStatus() : 500;
        write(status === 403 || status === 404 ? 'denied' : 'error', status);
        return throwError(() => err);
      }),
    );
  }
}
