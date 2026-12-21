import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { OtpCodeInput, Button } from '../../shared/components/ui/index.js';
import * as payService from '../services/payService.js';
import { usePaySessionStore } from '../store/paySessionStore.js';

const RESEND_SECONDS = 60;

export function VerifyOtpPage() {
  const navigate = useNavigate();
  const loanNumber = usePaySessionStore((s) => s.loanNumber);
  const setLoanNumber = usePaySessionStore((s) => s.setLoanNumber);
  const clearLoanNumber = usePaySessionStore((s) => s.clearLoanNumber);

  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [countdown, setCountdown] = useState(0);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, []);

  const canResend = countdown === 0;

  const startCountdown = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
    }
    setCountdown(RESEND_SECONDS);
    timerRef.current = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          clearInterval(timerRef.current);
          timerRef.current = null;
          return 0;
        }
        return c - 1;
      });
    }, 1000);
  }, []);

  const handleOtpChange = (value) => {
    setOtp(value);
    setError('');
  };

  const handleVerify = async (code) => {
    setLoading(true);
    setError('');
    try {
      await payService.verifyOtp(loanNumber, code);
      navigate('/summary');
    } catch (err) {
      const status = err?.response?.status;
      if (status === 429) {
        const retryAfter = err?.response?.headers?.['retry-after'];
        const wait = retryAfter ? `${retryAfter} seconds` : 'a while';
        setError(`Too many attempts. Try again in ${wait}.`);
      } else if (!err?.response && err?.message) {
        setError(err.message);
      } else {
        setError('The code is incorrect or has expired.');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!loading && otp.length === 6 && otp.trim()) {
      handleVerify(otp);
    }
  }, [otp, loading]);

  const handleResend = async () => {
    if (!canResend || loading) {
      return;
    }
    setLoading(true);
    setError('');
    try {
      await payService.resendOtp(loanNumber);
      startCountdown();
    } catch (err) {
      const status = err?.response?.status;
      if (status === 429) {
        const retryAfter = err?.response?.headers?.['retry-after'];
        const wait = retryAfter ? `${retryAfter} seconds` : 'a while';
        setError(`Too many attempts. Try again in ${wait}.`);
      } else if (!err?.response && err?.message) {
        setError(err.message);
      } else {
        setError('Unable to resend OTP. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDifferentLoan = () => {
    clearLoanNumber();
    navigate('/');
  };

  return (
    <div className="mx-auto max-w-[480px] flex flex-col gap-6">
      <h1 className="text-[24px] font-semibold text-ink">Enter OTP</h1>
      <p className="text-[16px] text-text-muted">
        Enter the 6-digit code sent to the registered mobile number.
      </p>
      <OtpCodeInput
        label="6-digit verification code"
        value={otp}
        onChange={handleOtpChange}
        error={Boolean(error)}
        disabled={loading || countdown > 0}
      />
      {error && (
        <div className="rounded-base border border-failed bg-failed-bg px-3 py-2 text-[14px] text-failed">
          {error}
        </div>
      )}
      <div className="flex items-center gap-4 text-[14px] text-text-muted">
        <Button
          type="button"
          variant="secondary"
          size="customer"
          disabled={loading || !canResend}
          fullWidth
          onClick={handleResend}
        >
          {canResend ? 'Resend OTP' : `Resend in ${countdown}s`}
        </Button>
        <button
          type="button"
          className="inline-flex min-h-[44px] items-center underline underline-offset-4 hover:text-primary transition-colors duration-150"
          onClick={handleDifferentLoan}
        >
          Use a different loan number
        </button>
      </div>
    </div>
  );
}
