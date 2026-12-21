import { describe, it, expect } from 'vitest';
import { rupeesToPaise } from '../../../backend/src/utils/money.js';

describe('backend utils/money', () => {
  it('parses valid rupee amounts into integer paise without floating-point drift', () => {
    expect(rupeesToPaise('5340')).toBe(534000);
    expect(rupeesToPaise('5340.5')).toBe(534050);
    expect(rupeesToPaise('5340.50')).toBe(534050);
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise('1,23,456.78')).toBe(12345678);
  });

  it('rejects malformed, negative, zero, scientific, and >2-decimal inputs', () => {
    expect(rupeesToPaise('12.345')).toBeNull();
    expect(rupeesToPaise('1e5')).toBeNull();
    expect(rupeesToPaise('-1')).toBeNull();
    expect(rupeesToPaise('abc')).toBeNull();
    expect(rupeesToPaise('')).toBeNull();
    expect(rupeesToPaise('0')).toBeNull();
    expect(rupeesToPaise(null)).toBeNull();
  });
});
