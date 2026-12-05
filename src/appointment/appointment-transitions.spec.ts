import { assertTransition } from './appointment.service';

describe('appointment status transitions', () => {
  it('allows the normal flow', () => {
    expect(() => assertTransition('PENDING', 'CONFIRMED')).not.toThrow();
    expect(() => assertTransition('CONFIRMED', 'COMPLETED')).not.toThrow();
    expect(() => assertTransition('PENDING', 'CANCELLED')).not.toThrow();
    expect(() => assertTransition('CONFIRMED', 'CANCELLED')).not.toThrow();
  });
  it('never re-confirms a cancelled or completed appointment (that would restore record access)', () => {
    expect(() => assertTransition('CANCELLED', 'CONFIRMED')).toThrow();
    expect(() => assertTransition('COMPLETED', 'CONFIRMED')).toThrow();
    expect(() => assertTransition('PENDING', 'COMPLETED')).toThrow();
    expect(() => assertTransition('COMPLETED', 'CANCELLED')).toThrow();
  });
});
