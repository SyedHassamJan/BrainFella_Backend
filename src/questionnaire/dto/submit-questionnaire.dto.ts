import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBoolean, IsInt, IsOptional } from 'class-validator';

export class SubmitQuestionnaireDto {
  // Per-type length and value range are checked in QuestionnaireService,
  // since they depend on the :type route param.
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  answers: number[];

  /** True when someone the patient chose helped read or enter the patient's own answers (labelled PATIENT_ASSISTED_ENTRY). */
  @IsOptional()
  @IsBoolean()
  assisted?: boolean;
}
