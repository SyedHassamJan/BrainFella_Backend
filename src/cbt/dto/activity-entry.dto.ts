import { IsObject } from 'class-validator';

export class ActivityEntryDto {
  // The allowed keys and value types depend on the exercise's form: checked in activity-fields.ts.
  @IsObject()
  answers: Record<string, unknown>;
}
