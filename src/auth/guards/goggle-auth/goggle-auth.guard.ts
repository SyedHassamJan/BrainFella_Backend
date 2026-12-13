import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { isAllowedAppRedirect } from 'src/auth/google-exchange.service';

/**
 * Starts / completes Google OAuth. When the mobile app starts it
 * (`/auth/google/login?client=mobile&redirect=brainhealth://…`), the app's
 * return address travels through Google in the OAuth `state` parameter;
 * it is checked again against the allow-list when Google sends the user back.
 */
@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') {
  getAuthenticateOptions(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    const { client, redirect } = req.query ?? {};
    if (client === 'mobile' && typeof redirect === 'string' && isAllowedAppRedirect(redirect)) {
      return { state: `mobile:${Buffer.from(redirect).toString('base64url')}` };
    }
    return {};
  }
}

/** The app return address carried in `state`, if it is still on the allow-list. */
export function appRedirectFromState(state: unknown): string | null {
  if (typeof state !== 'string' || !state.startsWith('mobile:')) return null;
  const url = Buffer.from(state.slice('mobile:'.length), 'base64url').toString();
  return isAllowedAppRedirect(url) ? url : null;
}
