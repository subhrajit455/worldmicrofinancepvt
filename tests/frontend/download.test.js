import { describe, it, expect } from 'vitest';
import {
  parseBlobError,
  extractFilename
} from '../../frontend/src/shared/utils/download.js';

describe('frontend shared/utils/download', () => {
  it('parses JSON error messages out of Blob error responses', async () => {
    const jsonBlob = new Blob(
      [JSON.stringify({ success: false, error: { message: 'Too many rows. Narrow the date range or use Excel.' } })],
      { type: 'application/json' }
    );
    const msg = await parseBlobError({ response: { data: jsonBlob } });
    expect(msg).toBe('Too many rows. Narrow the date range or use Excel.');

    const badBlob = new Blob(['not-json'], { type: 'text/plain' });
    const fallback = await parseBlobError({ response: { data: badBlob } }, 'Custom fallback');
    expect(fallback).toBe('Custom fallback');

    const nonBlob = await parseBlobError({ message: 'You appear to be offline.' });
    expect(nonBlob).toBe('You appear to be offline.');
  });

  it('extracts quoted and unquoted filenames from Content-Disposition', () => {
    expect(extractFilename('attachment; filename="paid_list-2026-12.xlsx"')).toBe(
      'paid_list-2026-12.xlsx'
    );
    expect(extractFilename('attachment; filename=receipt-RCP-2026-000001.pdf')).toBe(
      'receipt-RCP-2026-000001.pdf'
    );
    expect(extractFilename(undefined, 'fallback.pdf')).toBe('fallback.pdf');
  });
});
