import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Input } from '../../shared/components/ui/index.js';
import * as payService from '../services/payService.js';
import { usePaySessionStore } from '../store/paySessionStore.js';

const LOAN_NUMBER_REGEX = /^[A-Z0-9/-]{4,30}$/;

export function LoanLookupPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loanNumber, setLoanNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const setLoanNumberStore = usePaySessionStore((s) => s.setLoanNumber);

  const sessionExpired = searchParams.get('sessionExpired') === '1';

  function handleInputBlur(event) {
    setLoanNumber(String(event.target.value).trim().toUpperCase());
  }

  async function handleSendOtp(event) {
    event.preventDefault();
    setError('');
    const trimmed = loanNumber.trim().toUpperCase();
    if (!trimmed) {
      setError('Enter your loan number.');
      return;
    }
    if (!LOAN_NUMBER_REGEX.test(trimmed)) {
      setError('Invalid loan number.');
      return;
    }
    setLoading(true);
    try {
      await payService.lookupLoan(trimmed);
      setLoanNumberStore(trimmed);
      navigate('/verify');
    } catch (err) {
      const serverMsg = err?.response?.data?.error?.message;
      if (serverMsg) {
        setError(serverMsg);
      } else if (!err?.response && err?.message) {
        setError(err.message);
      } else {
        setError('Unable to send OTP. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-[480px] flex flex-col gap-6">
      {sessionExpired && (
        <div
          role="alert"
          className="rounded-base border border-failed bg-failed-bg px-3 py-2 text-[14px] text-failed"
        >
          Your session has expired. Please start again.
        </div>
      )}
      <h1 className="text-[24px] font-semibold text-ink">Pay your overdue EMI</h1>
      <p className="text-[16px] text-text-muted">
        Enter your loan number to receive a 6-digit OTP on your registered mobile number.
      </p>
      <form onSubmit={handleSendOtp} className="flex flex-col gap-4">
        <Input
          id="loan-number"
          label="Loan number"
          size="customer"
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          value={loanNumber}
          onChange={(e) => {
            setLoanNumber(e.target.value);
            if (error) setError('');
          }}
          onBlur={handleInputBlur}
          error={error}
          disabled={loading}
        />
        <Button
          type="submit"
          variant="primary"
          size="customer"
          loading={loading}
          disabled={!loanNumber.trim() || loading}
          fullWidth
        >
          Send OTP
        </Button>
      </form>
    </div>
  );
}
