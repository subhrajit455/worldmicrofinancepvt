import { describe, it, expect } from 'vitest';
import {
  rupeesToPaise,
  rupeesToPaiseAllowZero,
  paiseToRupeesInput,
  formatPaise
} from '../../frontend/src/shared/utils/money.js';

describe('frontend shared/utils/money', () => {
  it('converts rupee strings to integer paise cleanly', () => {
    expect(rupeesToPaise('5340')).toBe(534000);
    expect(rupeesToPaise('5340.5')).toBe(534050);
    expect(rupeesToPaise('5340.50')).toBe(534050);
    expect(rupeesToPaise('19.99')).toBe(1999);
    expect(rupeesToPaise('0')).toBeNull();
    expect(rupeesToPaiseAllowZero('0')).toBe(0);

    expect(rupeesToPaise('12.345')).toBeNull();
    expect(rupeesToPaise('1e5')).toBeNull();
    expect(rupeesToPaise('-1')).toBeNull();
    expect(rupeesToPaise('abc')).toBeNull();
    expect(rupeesToPaise('')).toBeNull();
  });

  it('converts paise back to clean rupee input strings', () => {
    expect(paiseToRupeesInput(534000)).toBe('5340');
    expect(paiseToRupeesInput(534005)).toBe('5340.05');
    expect(paiseToRupeesInput(0)).toBe('0');
    expect(paiseToRupeesInput(-1)).toBe('');
  });

  it('formats paise with Indian digit grouping and two decimal places', () => {
    expect(formatPaise(534000)).toBe('Rs 5,340.00');
    expect(formatPaise(123456700)).toBe('Rs 12,34,567.00');
    expect(formatPaise(0)).toBe('Rs 0.00');
  });
});
