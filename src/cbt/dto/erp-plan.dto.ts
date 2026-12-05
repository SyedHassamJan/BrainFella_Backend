import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class ErpStepDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  description: string;

  /** The distress the therapist expects this step to cause (0-10), for ordering the ladder. */
  @IsInt()
  @Min(0)
  @Max(10)
  expectedDistress: number;
}

export class ErpPlanDto {
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(15)
  @ValidateNested({ each: true })
  @Type(() => ErpStepDto)
  steps: ErpStepDto[];

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  instructions?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ErpProgressDto {
  @IsInt()
  @Min(0)
  stepIndex: number;

  @IsInt()
  @Min(0)
  @Max(10)
  distressBefore: number;

  @IsInt()
  @Min(0)
  @Max(10)
  distressAfter: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  note?: string;
}
