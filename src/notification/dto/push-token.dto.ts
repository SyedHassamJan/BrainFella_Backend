import { IsIn, IsOptional, Matches } from 'class-validator';
import { EXPO_TOKEN_PATTERN } from '../push.service';

export class PushTokenDto {
  @Matches(EXPO_TOKEN_PATTERN, { message: 'Not an Expo push token' })
  token: string;

  @IsOptional()
  @IsIn(['android', 'ios'])
  platform?: 'android' | 'ios';
}
