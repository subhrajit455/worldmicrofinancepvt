import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Spinner } from '../../shared/components/ui/index.js';
import { formatDate, formatMonth } from '../../shared/utils/dates.js';
import { formatPaise } from '../../shared/utils/money.js';
import { shortName } from '../../shared/config/brand.js';
import * as payService from '../services/payService.js';
import { loadRazorpay } from '../services/razorpayLoader.js';
import { usePaySessionStore } from '../store/paySessionStore.js';

const TWO_MINUTES_MS = 2 * 60 * 1000;

export function PaymentSummaryPage() {
  const navigate = useNavigate();
  const clearLoanNumber = usePaySessionStore((s) => s.clearLoanNumber);
  const buttonRef = useRef(null);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [amountChangedNotice, setAmountChangedNotice] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [downloadingPaymentId, setDownloadingPaymentId] = useState('');
  const [receiptError, setReceiptError] = useState('');

  const fetchSummary = useCallback(async () => {
    setLoading(true);
    setError('');
    setAmountChangedNotice('');
    try {
      const summary = await payService.getSummary();
      setData(summary);
    } catch (err) {
      const status = err?.response?.status;
      if (status === 400 && err?.response?.data?.error?.code === 'NOT_ELIGIBLE') {
        setData('not_eligible');
      } else if (status === 401) {
        setError('Session expired. Please start again.');
      } else if (!err?.response && err?.message) {
        setError(err.message);
      } else {
        setError('Unable to load your summary. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  const handleStartOver = async () => {
    try {
      await payService.logout();
    } catch {
      // ignore logout errors; still return to lookup
    }
    clearLoanNumber();
    navigate('/');
  };

  const handlePay = async (total) => {
    setError('');
    setAmountChangedNotice('');
    setIsCreating(true);
    try {
      const result = await payService.createOrder(total);
      const themeColor = getComputedStyle(document.documentElement)
        .getPropertyValue('--color-primary')
        .trim();
      const Razorpay = await loadRazorpay();
      const options = {
        key: result.razorpayKeyId,
        amount: result.amount,
        currency: result.currency,
        order_id: result.orderId,
        name: shortName,
        description: 'Overdue EMI payment',
        theme: { color: themeColor },
        handler: (response) => {
          const orderId =
            response && response.razorpay_order_id
              ? response.razorpay_order_id
              : result.orderId;
          navigate(`/result/${orderId}`);
        },
        modal: {
          ondismiss: () => {
            setIsCreating(false);
          }
        }
      };
      const rzp = new Razorpay(options);
      rzp.on('payment.failed', () => {
        setError('Your payment did not go through. You can try again.');
        setIsCreating(false);
      });
      rzp.open();
    } catch (err) {
      const status = err?.response?.status;
      if (status === 409) {
        const newSummary = err?.response?.data?.data;
        if (newSummary) {
          setData(newSummary);
          setAmountChangedNotice(
            `The amount has changed to ${formatPaise(newSummary.totals.total)} because late charges are added daily. Please check and pay again.`
          );
        }
      } else {
        setError(
          err?.message || 'Unable to start the payment. Please try again.'
        );
      }
      setIsCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-[480px] flex flex-col items-center justify-center py-24">
        <Spinner size="lg" label="Loading summary" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="mx-auto max-w-[480px] flex flex-col items-center justify-center py-24 text-center">
        <div
          role="alert"
          className="rounded-base border border-failed bg-failed-bg px-4 py-3 text-[14px] text-failed inline-block"
        >
          {error}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <Button variant="primary" size="customer" onClick={fetchSummary}>
            Retry
          </Button>
          <Button variant="secondary" size="customer" onClick={() => navigate('/')}>
            Back
          </Button>
        </div>
      </div>
    );
  }

  if (data === 'not_eligible') {
    return (
      <div className="mx-auto max-w-[480px] flex flex-col items-center justify-center py-24 text-center">
        <div className="rounded-base border border-failed bg-failed-bg px-4 py-3 text-[14px] text-failed inline-block">
          No overdue payment found for this loan.
        </div>
        <div className="mt-4">
          <Button variant="primary" size="customer" onClick={() => navigate('/')} fullWidth>
            Back to loan lookup
          </Button>
        </div>
      </div>
    );
  }

  const {
    maskedName,
    loanNumber,
    maskedPhone,
    items,
    totals,
    paidPayments = [],
    asOf,
    sessionExpiresAt
  } = data;

  async function handleDownloadReceipt(payment) {
    setDownloadingPaymentId(payment.paymentId);
    setReceiptError('');
    try {
      await payService.downloadReceipt(payment.paymentId, payment.receiptNo);
    } catch (err) {
      setReceiptError(
        err?.message || 'Unable to download receipt. Please try again.'
      );
    } finally {
      setDownloadingPaymentId('');
    }
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-[480px] flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-[24px] font-semibold text-ink">Payment receipts</h1>
          <p className="text-[15px] text-text-muted">
            No overdue EMI is due right now. You can download your past payment receipts below.
          </p>
        </div>

        <div className="rounded-base border border-border bg-surface p-4">
          <div className="flex justify-between items-baseline mb-3">
            <span className="text-[14px] text-text-muted">Name</span>
            <span className="text-[14px] text-ink">{maskedName}</span>
          </div>
          <div className="flex justify-between items-baseline mb-3">
            <span className="text-[14px] text-text-muted">Loan number</span>
            <span className="text-[14px] font-mono text-ink">{loanNumber}</span>
          </div>
          <div className="flex justify-between items-baseline">
            <span className="text-[14px] text-text-muted">Registered mobile</span>
            <span className="text-[14px] text-ink">{maskedPhone}</span>
          </div>
        </div>

        {receiptError && (
          <div
            role="alert"
            className="rounded-base border border-failed bg-failed-bg px-3 py-2 text-[13px] text-failed"
          >
            {receiptError}
          </div>
        )}

        {paidPayments.length > 0 ? (
          <div className="flex flex-col gap-3">
            {paidPayments.map((payment) => (
              <div
                key={payment.paymentId}
                className="rounded-base border border-border bg-surface p-4 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-[14px] font-semibold text-ink">
                      {payment.receiptNo}
                    </p>
                    {payment.paidAt && (
                      <p className="text-[12px] text-text-muted">
                        Paid {formatDate(payment.paidAt)}
                      </p>
                    )}
                    {payment.months?.length > 0 && (
                      <p className="mt-1 text-[13px] text-text-muted">
                        {payment.months.map((m) => formatMonth(m)).join(', ')}
                      </p>
                    )}
                  </div>
                  <span className="font-mono text-[16px] font-semibold tabular-nums text-paid">
                    {formatPaise(payment.amount)}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="customer"
                  loading={downloadingPaymentId === payment.paymentId}
                  disabled={Boolean(downloadingPaymentId)}
                  fullWidth
                  onClick={() => handleDownloadReceipt(payment)}
                >
                  Download receipt
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-base border border-border bg-surface p-4 text-[14px] text-text-muted">
            No overdue payment or receipt found for this loan.
          </div>
        )}

        <div className="pt-2">
          <Button
            type="button"
            variant="secondary"
            size="customer"
            fullWidth
            onClick={handleStartOver}
          >
            Back to start
          </Button>
        </div>
      </div>
    );
  }
  const showMonthTotal = items.length > 1;
  const formattedTotal = formatPaise(totals.total);
  const totalSizeClass =
    formattedTotal.length >= 15
      ? 'text-[20px] sm:text-[26px]'
      : formattedTotal.length >= 12
        ? 'text-[24px] sm:text-[30px]'
        : 'text-[28px] sm:text-[32px]';

  let sessionText = '';
  if (sessionExpiresAt) {
    const remaining = new Date(sessionExpiresAt).getTime() - Date.now();
    if (remaining > 0 && remaining < TWO_MINUTES_MS) {
      const minutes = Math.max(1, Math.ceil(remaining / 60000));
      sessionText = `Session expires in ${minutes} min`;
    }
  }

  return (
    <div className="mx-auto max-w-[480px] flex flex-col">
      <div className="flex flex-col gap-4 pb-[calc(88px+env(safe-area-inset-bottom))] sm:pb-0">
        <div className="flex flex-col gap-2">
          <h1 className="text-[24px] font-semibold text-ink">Payment summary</h1>
          <p className="text-[16px] text-text-muted">
            Amount as of {formatDate(asOf)}. Late charges increase every day.
          </p>
          {sessionText && (
            <p className="text-[12px] text-text-muted">{sessionText}</p>
          )}
        </div>

        <div className="rounded-base border border-border bg-surface p-4">
          <div className="flex justify-between items-baseline mb-3">
            <span className="text-[14px] text-text-muted">Name</span>
            <span className="text-[14px] text-ink">{maskedName}</span>
          </div>
          <div className="flex justify-between items-baseline mb-3">
            <span className="text-[14px] text-text-muted">Loan number</span>
            <span className="text-[14px] font-mono text-ink">{loanNumber}</span>
          </div>
          <div className="flex justify-between items-baseline">
            <span className="text-[14px] text-text-muted">Registered mobile</span>
            <span className="text-[14px] text-ink">{maskedPhone}</span>
          </div>
        </div>

        {items.map((item) => (
          <div key={item.emiId} className="rounded-base border border-border bg-surface p-3">
            <div className="flex justify-between items-baseline mb-2">
              <span className="text-[16px] font-semibold text-ink">
                {formatMonth(item.month)}
              </span>
              <span className="text-[14px] text-text-muted">
                Due {formatDate(item.dueDate)}
              </span>
            </div>
            <div className="flex justify-between items-baseline text-[14px] mb-1">
              <span className="text-text-muted">EMI</span>
              <span className="font-sans font-medium tabular-nums text-failed text-right whitespace-nowrap">
                {formatPaise(item.emi)}
              </span>
            </div>
            {item.lateDays > 0 && (
              <div className="flex justify-between items-baseline text-[14px] mb-1">
                <span className="text-text-muted">
                  Late charges ({item.lateDays} days)
                </span>
                <span className="font-sans font-medium tabular-nums text-failed text-right whitespace-nowrap">
                  {formatPaise(item.charges)}
                </span>
              </div>
            )}
            {item.gst > 0 && (
              <div className="flex justify-between items-baseline text-[14px] mb-1">
                <span className="text-text-muted">GST</span>
                <span className="font-sans font-medium tabular-nums text-failed text-right whitespace-nowrap">
                  {formatPaise(item.gst)}
                </span>
              </div>
            )}
            {showMonthTotal && (
              <div className="flex justify-between items-baseline text-[14px] font-semibold tabular-nums text-failed border-t border-border pt-2 whitespace-nowrap">
                <span>Month total</span>
                <span>{formatPaise(item.total)}</span>
              </div>
            )}
          </div>
        ))}

        {amountChangedNotice && (
          <div className="rounded-base border border-pending bg-pending-bg p-3 text-[14px] text-pending">
            {amountChangedNotice}
          </div>
        )}

        <div className="rounded-base border border-border bg-accent-soft p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <p className="shrink-0 whitespace-nowrap text-[14px] font-medium text-text-muted">
              Total payable
            </p>
            <span
              className={`ml-auto whitespace-nowrap font-mono font-semibold leading-tight tabular-nums text-failed ${totalSizeClass}`}
            >
              {formattedTotal}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-6 hidden sm:block">
        <Button
          ref={buttonRef}
          type="button"
          variant="primary"
          size="customer"
          loading={isCreating}
          disabled={isCreating}
          fullWidth
          onClick={() => handlePay(totals.total)}
        >
          Pay now
        </Button>
      </div>

      <div className="text-center mt-4">
        <button
          type="button"
          className="underline underline-offset-4 hover:text-primary transition-colors duration-150 p-0 text-[12px] text-text-muted min-h-[44px]"
          onClick={handleStartOver}
        >
          Start over
        </button>
      </div>

      {paidPayments.length > 0 && (
        <div className="mt-6 flex flex-col gap-2.5 border-t border-border pt-4 pb-6 sm:pb-0">
          <p className="text-[14px] font-semibold text-ink">Previous receipts</p>
          {receiptError && (
            <div
              role="alert"
              className="rounded-base border border-failed bg-failed-bg px-3 py-2 text-[13px] text-failed"
            >
              {receiptError}
            </div>
          )}
          {paidPayments.map((payment) => (
            <div
              key={payment.paymentId}
              className="flex flex-wrap items-center justify-between gap-2 rounded-base border border-border bg-surface p-3"
            >
              <div className="min-w-0">
                <p className="font-mono text-[13px] font-semibold text-ink">
                  {payment.receiptNo}
                </p>
                <p className="text-[12px] text-text-muted">
                  {payment.paidAt ? formatDate(payment.paidAt) : '-'} ·{' '}
                  {formatPaise(payment.amount)}
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="admin"
                loading={downloadingPaymentId === payment.paymentId}
                disabled={Boolean(downloadingPaymentId)}
                onClick={() => handleDownloadReceipt(payment)}
              >
                Download receipt
              </Button>
            </div>
          ))}
        </div>
      )}

      <div className="fixed bottom-0 left-0 right-0 sm:hidden z-[50]">
        <div
          className="mx-auto w-full max-w-[480px] border-t border-border bg-surface px-4 pt-4"
          style={{ paddingBottom: 'calc(16px + env(safe-area-inset-bottom))' }}
        >
          <Button
            type="button"
            variant="primary"
            size="customer"
            loading={isCreating}
            disabled={isCreating}
            fullWidth
            onClick={() => handlePay(totals.total)}
          >
            Pay now
          </Button>
        </div>
      </div>
    </div>
  );
}
