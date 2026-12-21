import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  Spinner
} from '../../shared/components/ui/index.js';
import { formatDate } from '../../shared/utils/dates.js';
import { formatPaise } from '../../shared/utils/money.js';
import * as paymentService from '../services/paymentService.js';

const PAGE_SIZE = 25;

const STATUS_OPTIONS = [
  { value: '', label: 'All status' },
  { value: 'created', label: 'Created' },
  { value: 'paid', label: 'Paid' },
  { value: 'expired', label: 'Expired' }
];

function EmailStatusLabel({ receiptEmail }) {
  const status = receiptEmail?.status;
  if (status === 'sent') {
    return <span className="text-[12px] font-medium text-paid">Sent</span>;
  }
  if (status === 'failed') {
    return <span className="text-[12px] font-medium text-failed">Failed</span>;
  }
  if (status === 'skipped') {
    return <span className="text-[12px] text-text-muted">Skipped</span>;
  }
  return <span className="text-[12px] text-text-muted">-</span>;
}

function ReviewCell({ item }) {
  if (!item.reviewFlag) {
    return <span className="text-[12px] text-text-muted">-</span>;
  }
  if (item.reviewResolved?.at) {
    return <Badge status="neutral" label="Resolved" />;
  }
  return <Badge status="review" />;
}

export default function PaymentsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [statusFilter, setStatusFilter] = useState(() => searchParams.get('status') || '');
  const [fromFilter, setFromFilter] = useState(() => searchParams.get('from') || '');
  const [toFilter, setToFilter] = useState(() => searchParams.get('to') || '');
  const [searchInput, setSearchInput] = useState(() => searchParams.get('q') || '');
  const [debouncedQ, setDebouncedQ] = useState(() => (searchParams.get('q') || '').trim());
  const [flaggedOnly, setFlaggedOnly] = useState(
    () => searchParams.get('flagged') === 'true'
  );
  const [page, setPage] = useState(() => {
    const raw = Number.parseInt(searchParams.get('page') || '1', 10);
    return Number.isFinite(raw) && raw > 0 ? raw : 1;
  });

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedQ((prev) => {
        if (prev !== trimmed) {
          setPage(1);
        }
        return trimmed;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const next = new URLSearchParams();
    if (statusFilter) next.set('status', statusFilter);
    if (fromFilter) next.set('from', fromFilter);
    if (toFilter) next.set('to', toFilter);
    if (debouncedQ) next.set('q', debouncedQ);
    if (flaggedOnly) next.set('flagged', 'true');
    if (page > 1) next.set('page', String(page));

    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [
    statusFilter,
    fromFilter,
    toFilter,
    debouncedQ,
    flaggedOnly,
    page,
    searchParams,
    setSearchParams
  ]);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const params = {
        page,
        limit: PAGE_SIZE
      };
      if (statusFilter) params.status = statusFilter;
      if (fromFilter) params.from = fromFilter;
      if (toFilter) params.to = toFilter;
      if (debouncedQ) params.q = debouncedQ;
      if (flaggedOnly) params.flagged = 'true';
      const result = await paymentService.listPayments(params);
      setData(result);
    } catch (err) {
      setErrorMsg(
        err?.response?.data?.error?.message ||
          err?.message ||
          'Unable to load payments.'
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter, fromFilter, toFilter, debouncedQ, flaggedOnly, page]);

  useEffect(() => {
    load();
  }, [load]);

  function handleResetFilters() {
    setStatusFilter('');
    setFromFilter('');
    setToFilter('');
    setSearchInput('');
    setDebouncedQ('');
    setFlaggedOnly(false);
    setPage(1);
  }

  if (loading && !data) {
    return (
      <div className="flex min-h-[240px] items-center justify-center">
        <Spinner size="lg" label="Loading payments" />
      </div>
    );
  }

  if (errorMsg && !data) {
    return (
      <div className="mx-auto max-w-[440px]">
        <EmptyState message={errorMsg} actionLabel="Retry" onAction={load} />
      </div>
    );
  }

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasActiveFilters = Boolean(
    statusFilter || fromFilter || toFilter || searchInput || flaggedOnly
  );

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label="Status"
            size="admin"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            options={STATUS_OPTIONS}
          />
          <Input
            label="From (YYYY-MM-DD)"
            size="admin"
            placeholder="2026-12-01"
            value={fromFilter}
            onChange={(e) => {
              setPage(1);
              setFromFilter(e.target.value);
            }}
          />
          <Input
            label="To (YYYY-MM-DD)"
            size="admin"
            placeholder="2026-12-31"
            value={toFilter}
            onChange={(e) => {
              setPage(1);
              setToFilter(e.target.value);
            }}
          />
          <Input
            label="Search order, payment, receipt or loan"
            size="admin"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-[13px] font-medium text-ink">
            <input
              type="checkbox"
              checked={flaggedOnly}
              onChange={(e) => {
                setPage(1);
                setFlaggedOnly(e.target.checked);
              }}
              className="h-4 w-4 rounded border-border-strong text-primary"
            />
            <span>Needs review only</span>
          </label>
          {hasActiveFilters && (
            <Button variant="secondary" size="admin" onClick={handleResetFilters}>
              Reset filters
            </Button>
          )}
        </div>
      </Card>

      {loading && (
        <div className="flex justify-center py-6">
          <Spinner size="md" label="Updating payments" />
        </div>
      )}

      {!loading && errorMsg && (
        <EmptyState message={errorMsg} actionLabel="Retry" onAction={load} />
      )}

      {!loading && !errorMsg && items.length === 0 && (
        <EmptyState
          message={
            hasActiveFilters ? 'No payments match the current filters.' : 'No payments yet.'
          }
          actionLabel={hasActiveFilters ? 'Reset filters' : undefined}
          onAction={hasActiveFilters ? handleResetFilters : undefined}
        />
      )}

      {!loading && !errorMsg && items.length > 0 && (
        <>
          <div className="hidden overflow-hidden rounded-base border border-border bg-surface md:block">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="border-b border-border bg-bg text-[12px] font-medium text-text-muted">
                <tr>
                  <th className="px-3 py-2 whitespace-nowrap">Paid date</th>
                  <th className="px-3 py-2 whitespace-nowrap">Receipt no</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Loan number</th>
                  <th className="px-3 py-2">Method</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Review</th>
                  <th className="px-3 py-2">Email</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((item) => (
                  <tr
                    key={item.id}
                    className="h-10 cursor-pointer hover:bg-bg"
                    onClick={() => navigate(`/admin/payments/${item.id}`)}
                  >
                    <td className="px-3 py-2 text-text-muted">
                      {formatDate(item.paidAt)}
                    </td>
                    <td className="px-3 py-2 font-mono text-[12px] text-ink">
                      {item.receiptNo || '-'}
                    </td>
                    <td className="px-3 py-2 font-medium text-ink">
                      {item.customerName || '-'}
                    </td>
                    <td className="px-3 py-2 font-mono text-[12px] text-ink">
                      {item.loanNumber}
                    </td>
                    <td className="px-3 py-2 text-text-muted">
                      {item.method
                        ? item.method.charAt(0).toUpperCase() + item.method.slice(1)
                        : '-'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-ink">
                      {formatPaise(item.amount)}
                    </td>
                    <td className="px-3 py-2">
                      <Badge status={item.status} />
                    </td>
                    <td className="px-3 py-2">
                      <ReviewCell item={item} />
                    </td>
                    <td className="px-3 py-2">
                      <EmailStatusLabel receiptEmail={item.receiptEmail} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 md:hidden">
            {items.map((item) => (
              <Card
                key={item.id}
                className="cursor-pointer p-3"
                onClick={() => navigate(`/admin/payments/${item.id}`)}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-ink">
                    {item.customerName || '-'}
                  </span>
                  <Badge status={item.status} />
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px]">
                  <div>
                    <dt className="text-text-muted">Loan number</dt>
                    <dd className="font-mono text-ink">{item.loanNumber}</dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">Amount</dt>
                    <dd className="font-mono font-medium tabular-nums text-ink">
                      {formatPaise(item.amount)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">Receipt no</dt>
                    <dd className="font-mono text-ink">{item.receiptNo || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">Paid date</dt>
                    <dd className="text-ink">{formatDate(item.paidAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">Method</dt>
                    <dd className="text-ink">
                      {item.method
                        ? item.method.charAt(0).toUpperCase() + item.method.slice(1)
                        : '-'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">Email</dt>
                    <dd>
                      <EmailStatusLabel receiptEmail={item.receiptEmail} />
                    </dd>
                  </div>
                </dl>
                {item.reviewFlag && (
                  <div className="mt-2 pt-2 border-t border-border">
                    <ReviewCell item={item} />
                  </div>
                )}
              </Card>
            ))}
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px] text-text-muted">
            <span>
              Page {page} of {totalPages} ({total} total)
            </span>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="admin"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="admin"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
