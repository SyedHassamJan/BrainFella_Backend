import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { Pathway, QuestionnaireType } from 'src/types/enums';

/**
 * Clinical scope, set by clinician feedback on 2026-12-17: BrainHealth focuses on
 * OCD and bipolar-related concerns and uses screening questionnaires only.
 *
 * The depression, anxiety, stress and psychosis scales (PHQ-9, GAD-7, DASS-21,
 * PQ-16) and the psychosis pathway are no longer offered or shown. Their enum
 * values stay in the database so earlier answers are kept and still appear in a
 * patient's own data export. Add a value back here to offer it again.
 */
export const ACTIVE_QUESTIONNAIRES: QuestionnaireType[] = ['OCIR', 'MDQ', 'HCL32'];
export const ACTIVE_PATHWAYS: Pathway[] = ['OCD', 'BIPOLAR'];

@Injectable()
export class ActiveQuestionnairePipe implements PipeTransform {
  transform(value: unknown): QuestionnaireType {
    const type = ACTIVE_QUESTIONNAIRES.find((t) => t === value);
    if (!type) throw new BadRequestException(`This questionnaire is not available. Choose one of: ${ACTIVE_QUESTIONNAIRES.join(', ')}`);
    return type;
  }
}

@Injectable()
export class ActivePathwayPipe implements PipeTransform {
  transform(value: unknown): Pathway {
    const pathway = ACTIVE_PATHWAYS.find((p) => p === value);
    if (!pathway) throw new BadRequestException(`This pathway is not available. Choose one of: ${ACTIVE_PATHWAYS.join(', ')}`);
    return pathway;
  }
}
