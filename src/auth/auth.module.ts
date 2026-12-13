import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { UserService } from 'src/user/user.service';
import { localStrategy } from './strategies/local.strategy';
import { JwtModule } from '@nestjs/jwt';
import jwtConfig from './config/jwt.config';
import { ConfigModule } from '@nestjs/config';
import { JwtStrategy } from './strategies/jwt.strategy';
import refreshConfig from './config/refresh.config';
import { RefreshStrategy } from './strategies/refresh-token.strategy';
import goggleOauthConfig from './config/goggle-oauth.config';
import { GoogleStrategy } from './strategies/goggle.strategy';
import { GuardianModule } from 'src/guardian/guardian.module';
import { MailService } from 'src/common/mail.service';
import { PasswordResetService } from './password-reset.service';
import { OneTimeCodeService } from './one-time-code.service';
import { EmailVerificationService } from './email-verification.service';
import { GoogleExchangeService } from './google-exchange.service';
import { PendingSignupService } from './pending-signup.service';

@Module({
  imports: [
    JwtModule.registerAsync(jwtConfig.asProvider()),
    ConfigModule.forFeature(jwtConfig),
    ConfigModule.forFeature(refreshConfig),
    ConfigModule.forFeature(goggleOauthConfig),
    GuardianModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    PasswordResetService,
    OneTimeCodeService,
    EmailVerificationService,
    PendingSignupService,
    GoogleExchangeService,
    MailService,
    UserService,
    localStrategy,
    JwtStrategy,
    RefreshStrategy,
    GoogleStrategy,
  ],
})
export class AuthModule {}