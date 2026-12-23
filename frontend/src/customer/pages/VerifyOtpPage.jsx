import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { Button, OtpCodeInput } from '../../shared/components/ui/index.js';
import * as payService from '../services/payService.js';
import { usePaySessionStore } from '../store/paySessionStore.js';

const RESEND_SECONDS = 60;

export function VerifyOtpPage() {
  const navigate = useNavigate();
  const loanNumber = usePaySessionStore((s) => s.loanNumber);
  const clearLoanNumber = usePaySessionStore((s) => s.clearLoanNumber);

  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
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

  const handleVerify = useCallback(
    async (code) => {
      if (!loanNumber || loading || code.length !== 6) {
        return;
      }
      setLoading(true);
      setError('');
      setInfoMessage('');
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
          setError(
            err?.response?.data?.error?.message ||
              'The code is incorrect or has expired.'
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [loanNumber, loading, navigate]
  );

  if (!loanNumber) {
    return <Navigate to="/" replace />;
  }

  const handleOtpChange = (value) => {
    setOtp(value);
    if (error) {
      setError('');
    }
    if (value.length === 6 && /^\d{6}$/.test(value) && !loading) {
      handleVerify(value);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (otp.length !== 6) {
      setError('Enter all 6 digits of your OTP.');
      return;
    }
    handleVerify(otp);
  };

  const handleResend = async () => {
    if (!canResend || loading || resending) {
      return;
    }
    setResending(true);
    setError('');
    setInfoMessage('');
    try {
      await payService.resendOtp(loanNumber);
      setOtp('');
      setInfoMessage('A fresh 6-digit code has been sent.');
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
        setError(
          err?.response?.data?.error?.message ||
            'Unable to resend OTP. Please try again.'
        );
      }
    } finally {
      setResending(false);
    }
  };

  const handleDifferentLoan = () => {
    clearLoanNumber();
    navigate('/');
  };

  return (
    <div className="mx-auto flex w-full max-w-[440px] flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-primary">
          <ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Step 2 of 2 · Verification</span>
        </div>
        <h1 className="text-[24px] font-semibold text-ink">Enter OTP</h1>
        <p className="text-[15px] text-text-muted">
          Enter the 6-digit code sent to your registered mobile number.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex flex-col gap-4 rounded-base border border-border bg-surface p-4 sm:p-5"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wide text-text-muted">
              Loan number
            </p>
            <p className="font-mono text-[14px] font-semibold text-ink">
              {loanNumber}
            </p>
          </div>
          <button
            type="button"
            disabled={loading || resending}
            onClick={handleDifferentLoan}
            className="inline-flex min-h-[44px] items-center px-2 text-[13px] font-medium text-primary hover:underline disabled:opacity-50"
          >
            Change
          </button>
        </div>

        <OtpCodeInput
          label="6-digit verification code"
          value={otp}
          onChange={handleOtpChange}
          error={Boolean(error)}
          disabled={loading}
        />

        {error && (
          <div
            role="alert"
            className="rounded-base border border-failed bg-failed-bg px-3 py-2.5 text-[13px] text-failed"
          >
            {error}
          </div>
        )}

        {infoMessage && !error && (
          <div
            role="status"
            className="rounded-base border border-border bg-paid-bg px-3 py-2.5 text-[13px] text-paid"
          >
            {infoMessage}
          </div>
        )}

        <div className="flex flex-col gap-2.5 pt-1">
          <Button
            type="submit"
            variant="primary"
            size="customer"
            loading={loading}
            disabled={loading || resending || otp.length !== 6}
            fullWidth
          >
            Verify & continue
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="customer"
            loading={resending}
            disabled={loading || resending || !canResend}
            fullWidth
            onClick={handleResend}
          >
            {canResend ? 'Resend OTP' : `Resend OTP in ${countdown}s`}
          </Button>
        </div>
      </form>

      <div className="flex justify-center">
        <button
          type="button"
          disabled={loading || resending}
          onClick={handleDifferentLoan}
          className="inline-flex min-h-[44px] items-center px-3 text-[14px] text-text-muted underline underline-offset-4 transition-colors duration-150 hover:text-primary disabled:opacity-50"
        >
          Use a different loan number
        </button>
      </div>
    </div>
  );
}
