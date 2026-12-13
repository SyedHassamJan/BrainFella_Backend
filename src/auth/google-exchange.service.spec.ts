import { GoogleExchangeService, isAllowedAppRedirect } from './google-exchange.service';
import { appRedirectFromState } from './guards/goggle-auth/goggle-auth.guard';

describe('GoogleExchangeService', () => {
  const user = { id: 'u1', name: 'Ali', role: 'PATIENT' as any };

  it('issues a long random code that works exactly once', () => {
    const s = new GoogleExchangeService();
    const code = s.create(user, 0);
    expect(code).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(s.consume(code, 1000)).toEqual({ userId: 'u1', name: 'Ali', role: 'PATIENT' });
    expect(s.consume(code, 1000)).toBeNull();
  });

  it('expires codes after a minute', () => {
    const s = new GoogleExchangeService();
    const code = s.create(user, 0);
    expect(s.consume(code, GoogleExchangeService.TTL_MS + 1)).toBeNull();
  });

  it('only returns to the app scheme (and Expo Go outside production)', () => {
    expect(isAllowedAppRedirect('brainhealth://google-auth')).toBe(true);
    expect(isAllowedAppRedirect('exp://192.168.1.5:8081/--/google-auth')).toBe(true);
    expect(isAllowedAppRedirect('https://evil.example/steal')).toBe(false);
    expect(isAllowedAppRedirect('brainhealth://x?next=https://evil')).toBe(false);
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    expect(isAllowedAppRedirect('exp://192.168.1.5:8081/--/google-auth')).toBe(false);
    process.env.NODE_ENV = env;
  });

  it('reads the app address back from the OAuth state, re-checking it', () => {
    const state = `mobile:${Buffer.from('brainhealth://google-auth').toString('base64url')}`;
    expect(appRedirectFromState(state)).toBe('brainhealth://google-auth');
    expect(appRedirectFromState(`mobile:${Buffer.from('https://evil.example').toString('base64url')}`)).toBeNull();
    expect(appRedirectFromState(undefined)).toBeNull();
  });
});
