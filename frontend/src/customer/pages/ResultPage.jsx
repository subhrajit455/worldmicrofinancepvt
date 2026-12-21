import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button, Spinner } from '../../shared/components/ui/index.js';
import { formatDate } from '../../shared/utils/dates.js';
import { formatPaise } from '../../shared/utils/money.js';
import { supportLine } from '../../shared/config/brand.js';
import * as payService from '../services/payService.js';
import { usePaySessionStore } from '../store/paySessionStore.js';

const POLL_INTERVAL_MS = 3000;
const POLL_MAX_MS = 2 * 60 * 1000;

export function ResultPage() {
  const navigate = useNavigate();
  const { orderId } = useParams();
  const clearLoanNumber = usePaySessionStore((s) => s.clearLoanNumber);

  const [state, setState] = useState('polling'); // polling | paid | failed | expired | timeout | session_ended
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [downloadingReceipt, setDownloadingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState('');

  const timerRef = useRef(null);
  const startTimeRef = useRef(null);
  const visibilityPausedRef = useRef(false);

  const stopPolling = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const status = await payService.getStatus(orderId);
      setData(status);
      if (status.status === 'paid') {
        stopPolling();
        setState('paid');
        return;
      }
      if (status.status === 'expired') {
        stopPolling();
        setState('expired');
        return;
      }
      if (status.status === 'created') {
        if (status.lastFailureReason) {
          stopPolling();
          setState('failed');
        }
        return;
      }
    } catch (err) {
      const statusCode = err?.response?.status;
      if (statusCode === 401) {
        stopPolling();
        setState('session_ended');
        return;
      }
      if (statusCode === 404) {
        stopPolling();
        setError('Payment order not found.');
        setState('error');
        return;
      }
      stopPolling();
      setError(
        !err?.response && err?.message
          ? err.message
          : 'Unable to check payment status. Please try again.'
      );
      setState('error');
    }
  }, [orderId, stopPolling]);

  const startPolling = useCallback(() => {
    stopPolling();
    startTimeRef.current = Date.now();
    timerRef.current = setInterval(() => {
      if (visibilityPausedRef.current) {
        return;
      }
      if (Date.now() - startTimeRef.current > POLL_MAX_MS) {
        stopPolling();
        setState('timeout');
        return;
      }
      fetchStatus();
    }, POLL_INTERVAL_MS);
    fetchStatus();
  }, [fetchStatus, stopPolling]);

  useEffect(() => {
    startPolling();

    const onVisibilityChange = () => {
      visibilityPausedRef.current = !!document.hidden;
      if (!document.hidden) {
        fetchStatus();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      stopPolling();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [startPolling, fetchStatus, stopPolling]);

  const handleBackToStart = async () => {
    stopPolling();
    try {
      await payService.logout();
    } catch {
      // ignore logout errors; still return to lookup
    }
    clearLoanNumber();
    navigate('/');
  };

  const handleTryAgain = () => {
    stopPolling();
    navigate('/summary');
  };

  const handleCheckAgain = () => {
    setError('');
    setState('polling');
    startPolling();
  };

  const paidData = state === 'paid' ? data : null;
  const isTimeout = state === 'timeout';
  const isFailed = state === 'failed' || state === 'expired';
  const isSessionEnded = state === 'session_ended';
  const isError = state === 'error';

  return (
    <div className="mx-auto max-w-[480px] flex flex-col gap-4 py-6">
      {state === 'polling' && (
        <div className="rounded-base border border-border bg-surface p-6 text-center">
          <Spinner size="lg" label="Confirming your payment" />
          <p className="mt-4 text-[16px] text-ink">
            Confirming your payment. Please do not close this page.
          </p>
        </div>
      )}

      {state === 'paid' && paidData && (
        <div className="rounded-base border border-paid bg-paid-bg p-6 text-center">
          <p className="text-[16px] text-ink">Your payment is confirmed.</p>
          <p className="mt-2 text-[32px] font-semibold font-mono text-paid tabular-nums">
            {formatPaise(paidData.amount)}
          </p>
          <p className="mt-3 text-[14px] text-text-muted">
            Payment ID: <span className="font-mono">{paidData.paymentId || '-'}</span>
          </p>
          {paidData.receiptNo && (
            <p className="mt-1 text-[14px] text-text-muted">
              Receipt: <span className="font-mono">{paidData.receiptNo}</span>
            </p>
          )}
          {paidData.paidAt && (
            <p className="mt-1 text-[14px] text-text-muted">
              Date: {formatDate(paidData.paidAt)}
            </p>
          )}
          {receiptError && (
            <p
              role="alert"
              className="mt-4 rounded-base border border-failed bg-failed-bg px-3 py-2 text-[13px] text-failed"
            >
              {receiptError}
            </p>
          )}
          <div className="mt-6 flex flex-col gap-3">
            {paidData.paymentId && (
              <Button
                variant="primary"
                size="customer"
                loading={downloadingReceipt}
                onClick={async () => {
                  setDownloadingReceipt(true);
                  setReceiptError('');
                  try {
                    await payService.downloadReceipt(
                      paidData.paymentId,
                      paidData.receiptNo
                    );
                  } catch (err) {
                    setReceiptError(
                      err?.message || 'Unable to download receipt. Please try again.'
                    );
                  } finally {
                    setDownloadingReceipt(false);
                  }
                }}
                fullWidth
              >
                Download receipt
              </Button>
            )}
            <Button
              variant="secondary"
              size="customer"
              onClick={handleBackToStart}
              fullWidth
            >
              Back to start
            </Button>
          </div>
        </div>
      )}

      {isTimeout && (
        <div className="rounded-base border border-pending bg-pending-bg p-6 text-center">
          <p className="text-[16px] text-ink">
            We have not received confirmation yet. If money was deducted, this
            will update automatically. Please do not pay again. Quote this
            reference when contacting us:
          </p>
          <p className="mt-2 text-[16px] font-mono text-ink">{orderId}</p>
          {supportLine() && (
            <p className="mt-3 text-[14px] text-text-muted">
              Need help? Contact support at {supportLine()}
            </p>
          )}
          <div className="mt-6">
            <Button
              variant="secondary"
              size="customer"
              onClick={handleCheckAgain}
              fullWidth
            >
              Check again
            </Button>
          </div>
        </div>
      )}

      {isFailed && (
        <div className="rounded-base border border-failed bg-failed-bg p-6 text-center">
          <p className="text-[16px] text-ink">Your payment did not go through.</p>
          {data && data.lastFailureReason && (
            <p className="mt-2 text-[14px] text-text-muted">
              {data.lastFailureReason}
            </p>
          )}
          {data && data.amount !== undefined && data.amount !== null && (
            <>
              <p className="mt-3 text-[14px] text-text-muted">
                If any amount was deducted, your bank normally returns it
                automatically. Contact us with this reference:
              </p>
              <p className="mt-1 text-[16px] font-mono text-ink">{orderId}</p>
            </>
          )}
          <div className="mt-6">
            <Button variant="secondary" size="customer" onClick={handleTryAgain} fullWidth>
              Try again
            </Button>
          </div>
        </div>
      )}

      {isError && (
        <div
          role="alert"
          className="rounded-base border border-failed bg-failed-bg p-6 text-center"
        >
          <p className="text-[16px] text-ink">{error || 'Unable to check payment status.'}</p>
          <div className="mt-6 flex flex-col gap-3">
            <Button
              variant="primary"
              size="customer"
              onClick={handleCheckAgain}
              fullWidth
            >
              Retry
            </Button>
            <Button
              variant="secondary"
              size="customer"
              onClick={handleBackToStart}
              fullWidth
            >
              Back to start
            </Button>
          </div>
        </div>
      )}

      {isSessionEnded && (
        <div className="rounded-base border border-failed bg-failed-bg p-6 text-center">
          <p className="text-[16px] text-ink">
            Your session has ended. Your payment status will still update.
            Contact us with this reference if needed:
          </p>
          <p className="mt-2 text-[16px] font-mono text-ink">{orderId}</p>
          <div className="mt-6">
            <Button variant="secondary" size="customer" onClick={handleBackToStart} fullWidth>
              Start over
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
