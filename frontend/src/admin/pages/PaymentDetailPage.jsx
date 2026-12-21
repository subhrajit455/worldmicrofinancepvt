import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Spinner,
  useToast
} from '../../shared/components/ui/index.js';
import { formatDate, formatMonth } from '../../shared/utils/dates.js';
import { formatPaise } from '../../shared/utils/money.js';
import * as paymentService from '../services/paymentService.js';
import { useAuthStore } from '../store/authStore.js';

const REVIEW_EXPLANATIONS = {
  amount_mismatch:
    'The amount paid differs from the order amount. EMIs were not changed. Check with Razorpay and update the EMIs manually if needed.',
  emi_already_paid:
    'Some EMIs were already marked paid before this payment arrived.'
};

function formatEmailStatus(receiptEmail) {
  if (!receiptEmail || !receiptEmail.status) {
    return '-';
  }
  if (receiptEmail.status === 'sent') return 'Sent';
  if (receiptEmail.status === 'failed') {
    return receiptEmail.errorCode ? `Failed (${receiptEmail.errorCode})` : 'Failed';
  }
  return 'Skipped';
}

export default function PaymentDetailPage() {
  const { id } = useParams();
  const role = useAuthStore((s) => s.role);
  const toast = useToast();

  const [payment, setPayment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [downloading, setDownloading] = useState(false);
  const [resendModalOpen, setResendModalOpen] = useState(false);
  const [resending, setResending] = useState(false);

  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [resolving, setResolving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await paymentService.getPayment(id);
      setPayment(data);
    } catch (err) {
      setErrorMsg(
        err?.response?.data?.error?.message || err?.message || 'Unable to load payment details.'
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleDownloadReceipt() {
    if (!payment) return;
    setDownloading(true);
    try {
      await paymentService.downloadReceipt(payment.id, payment.receiptNo);
    } catch (err) {
      toast.error(err?.message || 'Unable to download receipt.');
    } finally {
      setDownloading(false);
    }
  }

  async function handleResendConfirm() {
    if (!payment) return;
    setResending(true);
    try {
      const data = await paymentService.resendReceipt(payment.id);
      setResendModalOpen(false);
      const status = data?.receiptEmail?.status;
      if (status === 'sent') {
        toast.success('Receipt email sent.');
      } else if (status === 'skipped') {
        toast.info('Receipt email skipped (no customer email or SMTP not configured).');
      } else {
        toast.error(`Receipt email failed (${data?.receiptEmail?.errorCode || 'error'}).`);
      }
      await load();
    } catch (err) {
      toast.error(
        err?.response?.data?.error?.message || err?.message || 'Unable to resend receipt email.'
      );
    } finally {
      setResending(false);
    }
  }

  async function handleResolveSubmit(event) {
    event.preventDefault();
    const trimmed = reviewNote.trim();
    if (trimmed.length < 5) {
      setReviewError('Note must be at least 5 characters.');
      return;
    }
    setReviewError('');
    setResolving(true);
    try {
      await paymentService.resolveReview(payment.id, trimmed);
      setReviewModalOpen(false);
      setReviewNote('');
      toast.success('Review marked as done.');
      await load();
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message || err?.message || 'Unable to resolve review.';
      setReviewError(msg);
      toast.error(msg);
    } finally {
      setResolving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[240px] items-center justify-center">
        <Spinner size="lg" label="Loading payment details" />
      </div>
    );
  }

  if (errorMsg || !payment) {
    return (
      <div className="mx-auto max-w-[440px]">
        <EmptyState
          message={errorMsg || 'Payment not found.'}
          actionLabel="Retry"
          onAction={load}
        />
      </div>
    );
  }

  const breakdownItems = payment.breakdown?.items || [];
  const coveredEmis = payment.emis || [];
  const isUnresolvedReview = Boolean(payment.reviewFlag && !payment.reviewResolved?.at);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/admin/payments"
          className="text-[14px] font-medium text-primary hover:underline"
        >
          Back to Payments
        </Link>
        {payment.status === 'paid' && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="admin"
              loading={downloading}
              onClick={handleDownloadReceipt}
            >
              Download receipt
            </Button>
            <Button
              variant="secondary"
              size="admin"
              onClick={() => setResendModalOpen(true)}
            >
              Resend receipt email
            </Button>
          </div>
        )}
      </div>

      {payment.reviewFlag && (
        <Card
          className={
            isUnresolvedReview
              ? 'border-pending bg-pending-bg'
              : 'border-border bg-surface'
          }
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {isUnresolvedReview ? (
                  <Badge status="review" />
                ) : (
                  <Badge status="neutral" label="Review resolved" />
                )}
                <span className="font-mono text-[12px] text-text-muted">
                  {payment.reviewFlag}
                </span>
              </div>
              <p className="mt-2 text-[14px] text-ink">
                {REVIEW_EXPLANATIONS[payment.reviewFlag] ||
                  'This payment was flagged for manual review.'}
              </p>
              {payment.reviewResolved?.at && (
                <div className="mt-2 border-t border-border pt-2 text-[13px] text-text-muted">
                  <p>
                    Resolved by{' '}
                    <span className="font-medium text-ink">
                      {payment.reviewResolved.byName || 'Super admin'}
                    </span>{' '}
                    on {formatDate(payment.reviewResolved.at)}
                  </p>
                  {payment.reviewResolved.note && (
                    <p className="mt-0.5 text-ink">Note: {payment.reviewResolved.note}</p>
                  )}
                </div>
              )}
            </div>
            {isUnresolvedReview && role === 'superadmin' && (
              <Button
                variant="primary"
                size="admin"
                onClick={() => {
                  setReviewNote('');
                  setReviewError('');
                  setReviewModalOpen(true);
                }}
              >
                Mark review as done
              </Button>
            )}
          </div>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <p className="text-[12px] text-text-muted">Receipt number</p>
            <h2 className="font-mono text-[18px] font-semibold text-ink">
              {payment.receiptNo || '-'}
            </h2>
          </div>
          <Badge status={payment.status} />
        </div>

        <dl className="mt-3 grid grid-cols-1 gap-3 text-[14px] sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-[12px] text-text-muted">Customer</dt>
            <dd className="font-medium text-ink">{payment.customerName || '-'}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">Loan number</dt>
            <dd className="font-mono text-ink">{payment.loanNumber || '-'}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">Amount</dt>
            <dd className="font-mono font-semibold tabular-nums text-ink">
              {formatPaise(payment.amount)}
            </dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">Order ID</dt>
            <dd className="break-all font-mono text-[13px] text-ink">
              {payment.orderId || '-'}
            </dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">Payment ID</dt>
            <dd className="break-all font-mono text-[13px] text-ink">
              {payment.paymentId || '-'}
            </dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">Method</dt>
            <dd className="text-ink">
              {payment.method
                ? payment.method.charAt(0).toUpperCase() + payment.method.slice(1)
                : '-'}
            </dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">Paid date</dt>
            <dd className="text-ink">{formatDate(payment.paidAt)}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">Receipt email</dt>
            <dd className="text-ink">{formatEmailStatus(payment.receiptEmail)}</dd>
          </div>
        </dl>
      </Card>

      <Card>
        <h3 className="mb-3 text-[16px] font-semibold text-ink">Payment breakdown</h3>
        {breakdownItems.length === 0 ? (
          <p className="text-[14px] text-text-muted">No breakdown items recorded.</p>
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-base border border-border md:block">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead className="border-b border-border bg-bg text-[12px] font-medium text-text-muted">
                  <tr>
                    <th className="px-3 py-2">Month</th>
                    <th className="px-3 py-2">Due date</th>
                    <th className="px-3 py-2 text-right">EMI</th>
                    <th className="px-3 py-2 text-right">Late charges</th>
                    <th className="px-3 py-2 text-right">GST</th>
                    <th className="px-3 py-2 text-right">Line total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {breakdownItems.map((item, idx) => (
                    <tr key={`${item.month || idx}`} className="h-10">
                      <td className="px-3 py-2 font-medium text-ink">
                        {formatMonth(item.month)}
                      </td>
                      <td className="px-3 py-2 text-text-muted">
                        {formatDate(item.dueDate)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">
                        {formatPaise(item.emi)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">
                        {formatPaise(item.charges)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">
                        {formatPaise(item.gst)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-ink">
                        {formatPaise(item.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-2 md:hidden">
              {breakdownItems.map((item, idx) => (
                <div
                  key={`${item.month || idx}`}
                  className="rounded-base border border-border bg-bg p-3 text-[13px]"
                >
                  <div className="flex items-center justify-between font-medium text-ink">
                    <span>{formatMonth(item.month)}</span>
                    <span className="font-mono tabular-nums">{formatPaise(item.total)}</span>
                  </div>
                  <p className="mt-1 text-[12px] text-text-muted">
                    Due: {formatDate(item.dueDate)}
                  </p>
                  <p className="mt-1 font-mono text-[12px] text-text-muted">
                    EMI {formatPaise(item.emi)} + Charges {formatPaise(item.charges)} + GST{' '}
                    {formatPaise(item.gst)}
                  </p>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      <Card>
        <h3 className="mb-3 text-[16px] font-semibold text-ink">Covered EMIs (current state)</h3>
        {coveredEmis.length === 0 ? (
          <p className="text-[14px] text-text-muted">No EMI records linked.</p>
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-base border border-border md:block">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead className="border-b border-border bg-bg text-[12px] font-medium text-text-muted">
                  <tr>
                    <th className="px-3 py-2">Month</th>
                    <th className="px-3 py-2">Due date</th>
                    <th className="px-3 py-2 text-right">EMI</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Paid via</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {coveredEmis.map((e) => (
                    <tr key={e.emiId} className="h-10">
                      <td className="px-3 py-2 font-medium text-ink">
                        {formatMonth(e.month)}
                      </td>
                      <td className="px-3 py-2 text-text-muted">{formatDate(e.dueDate)}</td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">
                        {formatPaise(e.amount)}
                      </td>
                      <td className="px-3 py-2">
                        <Badge status={e.status} />
                      </td>
                      <td className="px-3 py-2 text-text-muted">{e.paidVia || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-2 md:hidden">
              {coveredEmis.map((e) => (
                <div
                  key={e.emiId}
                  className="flex items-center justify-between rounded-base border border-border bg-bg p-3 text-[13px]"
                >
                  <div>
                    <p className="font-medium text-ink">{formatMonth(e.month)}</p>
                    <p className="text-[12px] text-text-muted">
                      Due {formatDate(e.dueDate)} · {formatPaise(e.amount)}
                    </p>
                  </div>
                  <Badge status={e.status} />
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      <Modal
        open={resendModalOpen}
        onClose={() => !resending && setResendModalOpen(false)}
        title="Resend receipt email"
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={resending}
              onClick={() => setResendModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="admin"
              loading={resending}
              onClick={handleResendConfirm}
            >
              Send email
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-ink">
          Send the receipt PDF for{' '}
          <span className="font-mono font-medium">{payment.receiptNo}</span> to the
          customer&apos;s email on file?
        </p>
      </Modal>

      <Modal
        open={reviewModalOpen}
        onClose={() => !resolving && setReviewModalOpen(false)}
        title="Mark review as done"
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={resolving}
              onClick={() => setReviewModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="resolve-review-form"
              variant="primary"
              size="admin"
              loading={resolving}
            >
              Confirm
            </Button>
          </>
        }
      >
        <form id="resolve-review-form" onSubmit={handleResolveSubmit} className="flex flex-col gap-3">
          <p className="text-[14px] text-text-muted">
            Record what you checked or updated so this payment is no longer flagged.
          </p>
          <Input
            label="Resolution note"
            size="admin"
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
            placeholder="e.g. Verified in Razorpay and updated EMI manually"
            error={reviewError}
            required
          />
        </form>
      </Modal>
    </div>
  );
}
