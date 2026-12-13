import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';

export class PathwayAnswerDto {
  @IsString()
  @MaxLength(60)
  questionId: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  choice?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  text?: string;

  /** 'voice' when the text was dictated and reviewed by the patient. */
  @IsOptional()
  @IsIn(['typed', 'voice'])
  inputMode?: 'typed' | 'voice';
}

export class SubmitPathwayDto {
  // Which question ids and choices are valid depends on the :pathway param: checked in pathway-rules.ts.
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PathwayAnswerDto)
  answers: PathwayAnswerDto[];

  /** True when someone the patient chose (e.g. their guardian) helped read or enter the patient's own answers. */
  @IsOptional()
  @IsBoolean()
  assisted?: boolean;
}

export class ReviewPathwayDto {
  /** Optional note for the patient and the record (e.g. "Discussed in session; booked follow-up"). */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
