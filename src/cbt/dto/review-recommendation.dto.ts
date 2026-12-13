import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class ReviewRecommendationDto {
  @IsIn(['APPROPRIATE', 'NOT_APPROPRIATE'])
  decision: 'APPROPRIATE' | 'NOT_APPROPRIATE';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}
