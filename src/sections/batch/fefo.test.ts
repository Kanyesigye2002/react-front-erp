import { it, expect, describe } from 'vitest';

import { classifyExpiry } from './fefo';

describe('classifyExpiry', () => {
  const now = new Date('2026-12-03T12:00:00.000Z');
  it('unknown when missing', () => {
    expect(classifyExpiry(null, now)).toBe('unknown');
  });
  it('expired when before today', () => {
    expect(classifyExpiry('2026-12-01', now)).toBe('expired');
  });
  it('warning within 7 days', () => {
    expect(classifyExpiry('2026-12-08', now)).toBe('warning');
  });
  it('ok beyond window', () => {
    expect(classifyExpiry('2026-12-20', now)).toBe('ok');
  });
});