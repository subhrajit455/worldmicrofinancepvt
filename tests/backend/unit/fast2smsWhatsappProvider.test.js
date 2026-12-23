import { describe, it, expect, vi } from 'vitest';
import { createFast2SmsWhatsappProvider } from '../../../backend/src/services/messaging/providers/fast2smsWhatsappProvider.js';
import { toTenDigitIndian } from '../../../backend/src/services/messaging/config/phone.js';

describe('backend messaging Fast2SMS WhatsApp provider', () => {
  const baseConfig = () => ({
    apiKey: 'secret-fast2sms-key',
    phoneNumberId: '579519398574288',
    otpMessageId: '12'
  });

  it('normalizes Indian mobile numbers to 10 digits', () => {
    expect(toTenDigitIndian('9876543210')).toBe('9876543210');
    expect(toTenDigitIndian('+91 98765-43210')).toBe('9876543210');
    expect(toTenDigitIndian('919876543210')).toBe('9876543210');
    expect(toTenDigitIndian('09876543210')).toBe('9876543210');
  });

  it('calls Fast2SMS WhatsApp endpoint with Authorization header and omits phone_number_id when unset', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        status: true,
        message: 'Message sent successfully',
        request_id: 'f2s_req_001'
      })
    }));

    const provider = createFast2SmsWhatsappProvider(
      () => ({ apiKey: 'secret-fast2sms-key', otpMessageId: '55284' }),
      fetchMock
    );
    const result = await provider.send({
      to: '+91 98765 43210',
      variableValues: '482913'
    });

    expect(result).toEqual({ ok: true, providerMessageId: 'f2s_req_001' });
    expect(fetchMock).toHaveBeenCalledOnce();

    const [calledUrl, options] = fetchMock.mock.calls[0];
    const parsed = new URL(calledUrl);
    expect(`${parsed.origin}${parsed.pathname}`).toBe('https://www.fast2sms.com/dev/whatsapp');
    expect(parsed.searchParams.get('message_id')).toBe('55284');
    expect(parsed.searchParams.has('phone_number_id')).toBe(false);
    expect(parsed.searchParams.get('numbers')).toBe('9876543210');
    expect(parsed.searchParams.get('variables_values')).toBe('482913');
    expect(options.method).toBe('GET');
    expect(options.headers).toEqual({
      Authorization: 'secret-fast2sms-key',
      Accept: 'application/json'
    });
  });

  it('includes phone_number_id when configured', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ status: true, request_id: 'f2s_req_002' })
    }));

    const provider = createFast2SmsWhatsappProvider(baseConfig, fetchMock);
    await provider.send({ to: '9876543210', variableValues: '112233' });

    const parsed = new URL(fetchMock.mock.calls[0][0]);
    expect(parsed.searchParams.get('phone_number_id')).toBe('579519398574288');
  });

  it('rejects invalid phone numbers without invoking fetch', async () => {
    const fetchMock = vi.fn();
    const provider = createFast2SmsWhatsappProvider(baseConfig, fetchMock);

    const result = await provider.send({
      to: '12345',
      variableValues: '482913'
    });

    expect(result).toEqual({ ok: false, errorCode: 'INVALID_PHONE' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('handles HTTP/API rejections and network errors without leaking OTP, phone, or API key', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const httpFailFetch = vi.fn(async () => ({
      ok: false,
      status: 400,
      json: async () => ({
        status: false,
        message: 'Invalid template id'
      })
    }));

    const providerFail = createFast2SmsWhatsappProvider(baseConfig, httpFailFetch);
    const failRes = await providerFail.send({
      to: '9876543210',
      variableValues: '654321'
    });

    expect(failRes).toEqual({ ok: false, errorCode: 'FAST2SMS_HTTP_400' });

    const networkFailFetch = vi.fn(async () => {
      const err = new Error('network failed for 9876543210?variables_values=654321');
      err.name = 'AbortError';
      throw err;
    });
    const providerTimeout = createFast2SmsWhatsappProvider(baseConfig, networkFailFetch);
    const netRes = await providerTimeout.send({
      to: '9876543210',
      variableValues: '654321'
    });

    expect(netRes).toEqual({ ok: false, errorCode: 'FAST2SMS_NETWORK_ERROR' });

    const loggedText = errorSpy.mock.calls.flat().join('\n');
    expect(loggedText).not.toContain('9876543210');
    expect(loggedText).not.toContain('654321');
    expect(loggedText).not.toContain('secret-fast2sms-key');
  });
});
