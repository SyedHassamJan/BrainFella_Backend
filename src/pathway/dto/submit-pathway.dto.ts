import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';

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
}

export class SubmitPathwayDto {
  // Which question ids and choices are valid depends on the :pathway param: checked in pathway-rules.ts.
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PathwayAnswerDto)
  answers: PathwayAnswerDto[];
}
