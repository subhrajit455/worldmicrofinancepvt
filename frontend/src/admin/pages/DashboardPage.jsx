import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  IndianRupee,
  RefreshCw,
  ShieldAlert
} from 'lucide-react';
import {
  Badge,
  Button,
  EmptyState,
  Select,
  Spinner,
  useToast
} from '../../shared/components/ui/index.js';
import {
  currentIstYearMonth,
  formatDate,
  formatMonth
} from '../../shared/utils/dates.js';
import { formatPaise } from '../../shared/utils/money.js';
import { getApiErrorMessage } from '../services/authService.js';
import * as dashboardService from '../services/dashboardService.js';

const YEAR_RANGE = 3;

const MONTH_OPTIONS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' }
];

export default function DashboardPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const initial = useMemo(() => currentIstYearMonth(), []);
  const [month, setMonth] = useState(initial.month);
  const [year, setYear] = useState(initial.year);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const abortRef = useRef(null);

  const yearOptions = useMemo(() => {
    const currentYear = Number.parseInt(initial.year, 10);
    const list = [];
    for (let y = currentYear - YEAR_RANGE; y <= currentYear + 1; y += 1) {
      list.push({ value: String(y), label: String(y) });
    }
    return list;
  }, [initial.year]);

  const selectedMonth = `${year}-${month}`;
  const isCurrentMonth = month === initial.month && year === initial.year;

  const load = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorMsg('');
    try {
      const result = await dashboardService.getDashboardSummary(selectedMonth, {
        signal: controller.signal
      });
      if (abortRef.current !== controller) {
        return;
      }
      setData(result);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') {
        return;
      }
      if (abortRef.current !== controller) {
        return;
      }
      const msg = getApiErrorMessage(err, 'Unable to load dashboard summary.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [selectedMonth, toast]);

  useEffect(() => {
    load();
    return () => {
      abortRef.current?.abort();
    };
  }, [load]);

  if (loading && !data) {
    return (
      <div className="flex min-h-[260px] items-center justify-center text-primary">
        <Spinner size="lg" label="Loading dashboard" />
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

  const awaitingUpdateCount = data?.awaitingUpdateCount ?? 0;
  const reviewCount = data?.reviewCount ?? 0;
  const recentFailed = data?.recentFailed ?? [];
  const monthLabel = formatMonth(selectedMonth);

  const metrics = [
    {
      label: 'Failed this month',
      value: String(data?.failedCount ?? 0),
      hint: `Unpaid failed EMIs in ${monthLabel}`,
      valueClass: 'text-failed',
      iconBg: 'bg-failed-bg text-failed',
      Icon: AlertCircle,
      to: '/admin/tracking'
    },
    {
      label: 'Recovered',
      value: formatPaise(data?.recoveredAmount ?? 0),
      hint: `EMI principal collected in ${monthLabel}`,
      valueClass: 'text-paid',
      iconBg: 'bg-paid-bg text-paid',
      Icon: CheckCircle2,
      to: '/admin/payments'
    },
    {
      label: 'Pending',
      value: String(data?.pendingCount ?? 0),
      hint: `Scheduled EMIs pending in ${monthLabel}`,
      valueClass: 'text-ink',
      iconBg: 'bg-pending-bg text-pending',
      Icon: Clock,
      to: '/admin/tracking'
    },
    {
      label: 'Late charges collected',
      value: formatPaise(data?.chargesCollected ?? 0),
      hint: `Charges recovered in ${monthLabel}`,
      valueClass: 'text-ink',
      iconBg: 'bg-primary-soft text-primary',
      Icon: IndianRupee,
      to: '/admin/payments'
    }
  ];

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-base border border-border bg-surface p-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[16px] font-semibold text-ink">
                {monthLabel} overview
              </h2>
              {isCurrentMonth && (
                <span className="rounded-base bg-primary-soft px-2 py-0.5 text-[12px] font-medium text-primary">
                  Current month
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[12px] text-text-muted">
              EMI recovery metrics and operational queues calculated in IST
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-end sm:gap-3">
            <div className="sm:w-[148px]">
              <Select
                label="Month"
                size="admin"
                disabled={loading}
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                options={MONTH_OPTIONS}
              />
            </div>
            <div className="sm:w-[104px]">
              <Select
                label="Year"
                size="admin"
                disabled={loading}
                value={year}
                onChange={(e) => setYear(e.target.value)}
                options={yearOptions}
              />
            </div>
            <div className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-1">
              {!isCurrentMonth && (
                <Button
                  variant="ghost"
                  size="admin"
                  disabled={loading}
                  onClick={() => {
                    setMonth(initial.month);
                    setYear(initial.year);
                  }}
                >
                  This month
                </Button>
              )}
              <Button
                variant="secondary"
                size="admin"
                loading={loading}
                onClick={load}
              >
                {!loading && (
                  <RefreshCw size={14} strokeWidth={1.5} aria-hidden="true" />
                )}
                <span>Refresh</span>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <section
        aria-label="Monthly summary metrics"
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {metrics.map(({ label, value, hint, valueClass, iconBg, Icon, to }) => (
          <Link
            key={label}
            to={to}
            className="group flex flex-col justify-between rounded-base border border-border bg-surface p-4 transition-colors duration-150 hover:border-border-strong hover:bg-bg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="text-[12px] font-medium text-text-muted">
                {label}
              </span>
              <span
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-base ${iconBg}`}
              >
                <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
              </span>
            </div>
            <p
              className={`mt-3 font-mono text-[22px] font-semibold leading-tight tabular-nums ${valueClass}`}
            >
              {value}
            </p>
            <p className="mt-2 flex items-center justify-between gap-2 text-[12px] text-text-muted">
              <span className="truncate">{hint}</span>
              <ArrowRight
                size={14}
                strokeWidth={1.5}
                aria-hidden="true"
                className="shrink-0 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
              />
            </p>
          </Link>
        ))}
      </section>

      {(awaitingUpdateCount > 0 || reviewCount > 0) && (
        <section
          aria-label="Action required"
          className="grid grid-cols-1 gap-3 lg:grid-cols-2"
        >
          {awaitingUpdateCount > 0 && (
            <div className="flex flex-col gap-3 rounded-base border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-base bg-pending-bg text-pending">
                  <Clock size={18} strokeWidth={1.5} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[14px] font-semibold text-ink">
                    {awaitingUpdateCount}{' '}
                    {awaitingUpdateCount === 1
                      ? 'loan waiting for a status update'
                      : 'loans waiting for a status update'}
                  </p>
                  <p className="mt-0.5 text-[12px] text-text-muted">
                    Pending EMIs whose due date has already passed
                  </p>
                </div>
              </div>
              <Button
                size="admin"
                variant="secondary"
                className="w-full shrink-0 sm:w-auto"
                onClick={() => navigate('/admin/updates')}
              >
                <span>Open To update</span>
                <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
              </Button>
            </div>
          )}

          {reviewCount > 0 && (
            <div className="flex flex-col gap-3 rounded-base border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-base bg-pending-bg text-pending">
                  <ShieldAlert size={18} strokeWidth={1.5} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[14px] font-semibold text-ink">
                    {reviewCount}{' '}
                    {reviewCount === 1
                      ? 'payment needs review'
                      : 'payments need review'}
                  </p>
                  <p className="mt-0.5 text-[12px] text-text-muted">
                    Flagged payment webhooks requiring SuperAdmin verification
                  </p>
                </div>
              </div>
              <Button
                size="admin"
                variant="secondary"
                className="w-full shrink-0 sm:w-auto"
                onClick={() => navigate('/admin/payments?flagged=true')}
              >
                <span>View needs review</span>
                <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
              </Button>
            </div>
          )}
        </section>
      )}

      <section className="overflow-hidden rounded-base border border-border bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-[16px] font-semibold text-ink">
              Recent failed EMIs
            </h2>
            <span className="text-[12px] text-text-muted">
              {recentFailed.length}{' '}
              {recentFailed.length === 1 ? 'account' : 'accounts'} for{' '}
              {monthLabel}
            </span>
          </div>
          <Link
            to="/admin/tracking"
            className="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline"
          >
            <span>Open Monthly Tracking</span>
            <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
          </Link>
        </div>

        {recentFailed.length === 0 ? (
          <div className="p-4">
            <EmptyState
              message={`No failed EMIs for ${monthLabel}.`}
              actionLabel="Open Monthly Tracking"
              onAction={() => navigate('/admin/tracking')}
            />
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-[14px]">
                <thead className="border-b border-border bg-bg text-[12px] font-medium text-text-muted">
                  <tr>
                    <th className="px-4 py-2.5">Customer</th>
                    <th className="px-4 py-2.5">Loan number</th>
                    <th className="px-4 py-2.5 whitespace-nowrap">Due date</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right whitespace-nowrap">
                      Late days
                    </th>
                    <th className="px-4 py-2.5 text-right whitespace-nowrap">
                      Total due
                    </th>
                    <th className="px-4 py-2.5 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentFailed.map((emi) => (
                    <tr
                      key={emi.emiId}
                      className="cursor-pointer transition-colors duration-150 hover:bg-bg"
                      onClick={() =>
                        emi.customerId &&
                        navigate(`/admin/customers/${emi.customerId}`)
                      }
                    >
                      <td className="px-4 py-3 font-medium text-ink">
                        {emi.customerId ? (
                          <Link
                            to={`/admin/customers/${emi.customerId}`}
                            className="hover:text-primary hover:underline"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {emi.customerName || '-'}
                          </Link>
                        ) : (
                          emi.customerName || '-'
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[13px] font-medium text-ink">
                        {emi.loanNumber}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-text-muted">
                        {formatDate(emi.dueDate)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge status="failed" />
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-[13px] tabular-nums text-ink">
                        {emi.lateDays}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-failed">
                        {formatPaise(emi.total)}
                      </td>
                      <td
                        className="px-4 py-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {emi.customerId ? (
                          <Button
                            variant="secondary"
                            size="admin"
                            onClick={() =>
                              navigate(`/admin/customers/${emi.customerId}`)
                            }
                          >
                            View
                          </Button>
                        ) : (
                          <span className="text-[12px] text-text-muted">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-border md:hidden">
              {recentFailed.map((emi) => (
                <div
                  key={emi.emiId}
                  onClick={() =>
                    emi.customerId &&
                    navigate(`/admin/customers/${emi.customerId}`)
                  }
                  className="cursor-pointer p-4 transition-colors duration-150 hover:bg-bg"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ink">
                        {emi.customerName || '-'}
                      </p>
                      <p className="mt-0.5 font-mono text-[12px] text-text-muted">
                        {emi.loanNumber}
                      </p>
                    </div>
                    <Badge status="failed" />
                  </div>

                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
                    <div>
                      <dt className="text-[11px] font-medium text-text-muted">
                        Due date
                      </dt>
                      <dd className="mt-0.5 text-ink">
                        {formatDate(emi.dueDate)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-medium text-text-muted">
                        Late days
                      </dt>
                      <dd className="mt-0.5 font-mono tabular-nums text-ink">
                        {emi.lateDays}
                      </dd>
                    </div>
                    <div className="col-span-2 flex items-center justify-between border-t border-border pt-2">
                      <dt className="text-[12px] font-medium text-text-muted">
                        Total due
                      </dt>
                      <dd className="font-mono font-semibold tabular-nums text-failed">
                        {formatPaise(emi.total)}
                      </dd>
                    </div>
                  </dl>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
