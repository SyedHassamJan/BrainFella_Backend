import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { assertTherapistPatientLink } from 'src/common/patient-access';
import { containsCrisisKeywords } from 'src/common/crisis';
import { CbtService, CRISIS_SUPPORT } from './cbt.service';
import { ErpPlanDto, ErpProgressDto } from './dto/erp-plan.dto';

/**
 * Exposure and response prevention (ERP) plans for OCD. A plan is written ONLY
 * by a therapist linked to the patient: the app never designs exposure tasks
 * (Disorder-Specific Report §4.3, §12.2). The patient reads the plan and
 * records how each practice went.
 */
@Injectable()
export class ErpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cbt: CbtService,
  ) {}

  private withProgress = {
    therapist: { select: { id: true, name: true } },
    progress: { orderBy: { createdAt: 'desc' as const }, take: 50 },
  };

  getMyPlans(patientId: string) {
    return this.prisma.erpPlan.findMany({
      where: { patientId, isActive: true },
      include: this.withProgress,
      orderBy: { updatedAt: 'desc' },
    });
  }

  async getPatientPlans(therapistId: string, patientId: string) {
    await assertTherapistPatientLink(this.prisma, therapistId, patientId);
    return this.prisma.erpPlan.findMany({
      where: { patientId },
      include: this.withProgress,
      orderBy: { updatedAt: 'desc' },
    });
  }

  async create(therapistId: string, patientId: string, dto: ErpPlanDto) {
    await assertTherapistPatientLink(this.prisma, therapistId, patientId);
    return this.prisma.erpPlan.create({
      data: {
        patientId,
        therapistId,
        title: dto.title.trim(),
        steps: dto.steps.map((s) => ({ description: s.description.trim(), expectedDistress: s.expectedDistress })),
        instructions: dto.instructions?.trim() || null,
        isActive: dto.isActive ?? true,
      },
    });
  }

  /** Only the therapist who wrote the plan, and only while still linked to the patient. */
  async update(therapistId: string, planId: string, dto: ErpPlanDto) {
    const plan = await this.prisma.erpPlan.findFirst({ where: { id: planId, therapistId } });
    if (!plan) throw new NotFoundException('Plan not found');
    await assertTherapistPatientLink(this.prisma, therapistId, plan.patientId);
    return this.prisma.erpPlan.update({
      where: { id: planId },
      data: {
        title: dto.title.trim(),
        steps: dto.steps.map((s) => ({ description: s.description.trim(), expectedDistress: s.expectedDistress })),
        instructions: dto.instructions?.trim() || null,
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
  }

  async addProgress(patientId: string, planId: string, dto: ErpProgressDto) {
    const plan = await this.prisma.erpPlan.findFirst({ where: { id: planId, patientId } });
    if (!plan) throw new NotFoundException('Plan not found');
    if (!plan.isActive) throw new ForbiddenException('This plan has been paused by your therapist');
    const steps = plan.steps as unknown[];
    if (dto.stepIndex >= steps.length) throw new BadRequestException('That step is not in this plan');
    const note = dto.note?.trim() || null;
    const isCrisis = !!note && containsCrisisKeywords(note);
    const progress = await this.prisma.erpProgress.create({
      data: { planId, stepIndex: dto.stepIndex, distressBefore: dto.distressBefore, distressAfter: dto.distressAfter, note, isCrisis },
    });
    if (isCrisis) await this.cbt.raiseCrisis(patientId);
    return { ...progress, ...(isCrisis && { crisisSupport: CRISIS_SUPPORT }) };
  }
}
