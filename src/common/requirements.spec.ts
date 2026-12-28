/** Functional requirements that had no automated test of their own: FR-04 (roles), FR-15 (check-in limits), FR-24 (ERP plans). */
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { RolesGuard } from 'src/auth/guards/roles/roles.guard';
import { ErpService } from 'src/cbt/erp.service';
import { CreateMoodDto } from 'src/mood/dto/create-mood.dto';
import { Role } from 'src/types/enums';

describe('FR-04: functions are restricted by role', () => {
  const allowed = (required: Role[] | undefined, role: Role) => {
    const guard = new RolesGuard({ getAllAndOverride: () => required } as unknown as Reflector);
    return guard.canActivate({
      getHandler: () => null,
      getClass: () => null,
      switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
    } as unknown as ExecutionContext);
  };
  it('refuses a patient on a therapist function and lets the therapist in', () => {
    expect(allowed([Role.THERAPIST], Role.PATIENT)).toBe(false);
    expect(allowed([Role.THERAPIST], Role.THERAPIST)).toBe(true);
  });
});

describe('FR-15: check-in limits', () => {
  const errors = (over: object) =>
    validateSync(plainToInstance(CreateMoodDto, { mood: 'joy', intensity: 5, energy: 5, sleepHours: 7, ...over })).map((e) => e.property);
  it('accepts values inside the limits', () => {
    expect(errors({})).toEqual([]);
    expect(errors({ intensity: 1, energy: 10, sleepHours: 24 })).toEqual([]);
  });
  it('rejects intensity, energy or sleep outside the limits', () => {
    expect(errors({ intensity: 11 })).toEqual(['intensity']);
    expect(errors({ energy: 0 })).toEqual(['energy']);
    expect(errors({ sleepHours: 25 })).toEqual(['sleepHours']);
  });
});

describe('FR-24: ERP plans', () => {
  const dto = { title: 'Plan', steps: [{ description: 'Step one', expectedDistress: 4 }] };
  const setup = (linked: boolean) => {
    const create = jest.fn().mockResolvedValue({ id: 'plan1' });
    const prisma = {
      appointment: { findFirst: jest.fn().mockResolvedValue(linked ? { id: 'a1' } : null) },
      therapistConnection: { findFirst: jest.fn().mockResolvedValue(null), findUnique: jest.fn().mockResolvedValue(null) },
      erpPlan: { create },
    };
    return { create, service: new ErpService(prisma as never, {} as never) };
  };
  it('a linked therapist can write a plan', async () => {
    const { create, service } = setup(true);
    await service.create('t1', 'p1', dto as never);
    expect(create).toHaveBeenCalledWith({ data: expect.objectContaining({ patientId: 'p1', therapistId: 't1', title: 'Plan' }) });
  });
  it('a therapist without a link is refused and nothing is saved', async () => {
    const { create, service } = setup(false);
    await expect(service.create('t1', 'p1', dto as never)).rejects.toBeInstanceOf(ForbiddenException);
    expect(create).not.toHaveBeenCalled();
  });
});
