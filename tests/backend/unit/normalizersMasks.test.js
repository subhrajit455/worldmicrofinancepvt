import { describe, it, expect } from 'vitest';
import {
  normalizeName,
  normalizeEmail,
  normalizeLoanNumber,
  normalizePhone,
  startsWithFormulaChar
} from '../../../backend/src/utils/normalizers.js';
import { maskName, maskPhone } from '../../../backend/src/utils/mask.js';
import { passwordSchema } from '../../../backend/src/validators/passwordPolicy.js';
import { customerFieldsSchema } from '../../../backend/src/validators/customerValidator.js';

describe('normalizers, masks, password policy, and formula guard', () => {
  it('normalizes phone formats (+91, 91, 0, spaces, dashes) and validates starting digits via schema', () => {
    expect(normalizePhone('+91 98765-43210')).toBe('9876543210');
    expect(normalizePhone('919876543210')).toBe('9876543210');
    expect(normalizePhone('09876543210')).toBe('9876543210');
    expect(normalizePhone('98765 43210')).toBe('9876543210');

    const bad = customerFieldsSchema.shape.phone.safeParse('5876543210');
    expect(bad.success).toBe(false);

    const shortPhone = customerFieldsSchema.shape.phone.safeParse('987654321');
    expect(shortPhone.success).toBe(false);
  });

  it('normalizes loanNumber, name, and email', () => {
    expect(normalizeLoanNumber('  ln-123/ab  ')).toBe('LN-123/AB');
    expect(normalizeName('  Biswajit   Kumar   Biswas  ')).toBe('Biswajit Kumar Biswas');
    expect(normalizeEmail('  USER@Example.COM ')).toBe('user@example.com');
  });

  it('masks names word by word as specified in DESIGN.md and masks phone numbers', () => {
    expect(maskName('Biswajit Biswas')).toBe('B******t B****s');
    expect(maskName('A Jo Ram')).toBe('A J* R*m');
    expect(maskName('   ')).toBe('');

    expect(maskPhone('9876544895')).toBe('+91 ******4895');
    expect(maskPhone('+91 98765 44895')).toBe('+91 ******4895');
    expect(maskPhone('12')).toBe('+91 ********');
  });

  it('enforces password policy (10..72 chars, at least one letter and one digit)', () => {
    expect(passwordSchema.safeParse('Short1234').success).toBe(false);
    expect(passwordSchema.safeParse('OnlyLettersLongEnough').success).toBe(false);
    expect(passwordSchema.safeParse('123456789012').success).toBe(false);
    expect(passwordSchema.safeParse(`${'a'.repeat(72)}1`).success).toBe(false);
    expect(passwordSchema.safeParse('ValidPass12').success).toBe(true);
  });

  it('detects leading spreadsheet formula injection characters (=, +, -, @)', () => {
    expect(startsWithFormulaChar('=SUM(1)')).toBe(true);
    expect(startsWithFormulaChar(' +123')).toBe(true);
    expect(startsWithFormulaChar('-cmd')).toBe(true);
    expect(startsWithFormulaChar('@admin')).toBe(true);
    expect(startsWithFormulaChar('Biswajit')).toBe(false);
  });
});
