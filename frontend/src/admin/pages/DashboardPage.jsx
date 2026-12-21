import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Button,
  Card,
  EmptyState,
  Select,
  Spinner
} from '../../shared/components/ui/index.js';
import {
  currentIstYearMonth,
  formatDate,
  formatMonth
} from '../../shared/utils/dates.js';
import { formatPaise } from '../../shared/utils/money.js';
import * as dashboardService from '../services/dashboardService.js';

const YEAR_RANGE = 3;

export default function DashboardPage() {
  const navigate = useNavigate();
  const initial = useMemo(() => currentIstYearMonth(), []);
  const [month, setMonth] = useState(initial.month);
  const [year, setYear] = useState(initial.year);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const yearOptions = useMemo(() => {
    const currentYear = Number.parseInt(initial.year, 10);
    const list = [];
    for (let y = currentYear - YEAR_RANGE; y <= currentYear + 1; y += 1) {
      list.push({ value: String(y), label: String(y) });
    }
    return list;
  }, [initial.year]);

  const monthOptions = useMemo(() => {
    const list = [];
    for (let m = 1; m <= 12; m += 1) {
      const mm = String(m).padStart(2, '0');
      list.push({ value: mm, label: formatMonth(`2026-${mm}`).split(' ')[0] });
    }
    return list;
  }, []);

  const selectedMonth = `${year}-${month}`;

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const result = await dashboardService.getDashboardSummary(selectedMonth);
      setData(result);
    } catch (err) {
      setErrorMsg(
        err?.response?.data?.error?.message ||
          err?.message ||
          'Unable to load dashboard summary.'
      );
    } finally {
      setLoading(false);
    }
  }, [selectedMonth]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex min-h-[240px] items-center justify-center">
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-3">
          <Select
            label="Month"
            size="admin"
            disabled={loading}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            options={monthOptions}
          />
          <Select
            label="Year"
            size="admin"
            disabled={loading}
            value={year}
            onChange={(e) => setYear(e.target.value)}
            options={yearOptions}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-[12px] font-medium text-text-muted">Failed this month</p>
          <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-failed">
            {data?.failedCount ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[12px] font-medium text-text-muted">Recovered</p>
          <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-paid">
            {formatPaise(data?.recoveredAmount ?? 0)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[12px] font-medium text-text-muted">Pending</p>
          <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-ink">
            {data?.pendingCount ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[12px] font-medium text-text-muted">Late charges collected</p>
          <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-ink">
            {formatPaise(data?.chargesCollected ?? 0)}
          </p>
        </Card>
      </div>

      {(awaitingUpdateCount > 0 || reviewCount > 0) && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {awaitingUpdateCount > 0 && (
            <Card className="border-pending bg-pending-bg p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] font-medium text-ink">
                  {awaitingUpdateCount} {awaitingUpdateCount === 1 ? 'loan is' : 'loans are'}{' '}
                  waiting for a status update
                </p>
                <Button
                  size="admin"
                  variant="secondary"
                  onClick={() => navigate('/admin/updates')}
                >
                  Open To update
                </Button>
              </div>
            </Card>
          )}
          {reviewCount > 0 && (
            <Card className="border-pending bg-pending-bg p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] font-medium text-ink">
                  {reviewCount} {reviewCount === 1 ? 'payment needs' : 'payments need'} review
                </p>
                <Button
                  size="admin"
                  variant="secondary"
                  onClick={() => navigate('/admin/payments?flagged=true')}
                >
                  View needs review
                </Button>
              </div>
            </Card>
          )}
        </div>
      )}

      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-semibold text-ink">Recent failed EMIs</h2>
          <Link
            to="/admin/tracking"
            className="text-[13px] font-medium text-primary hover:underline"
          >
            Open Monthly Tracking
          </Link>
        </div>

        {recentFailed.length === 0 ? (
          <EmptyState message="No failed EMIs this month." />
        ) : (
          <>
            <div className="hidden overflow-hidden rounded-base border border-border bg-surface md:block">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead className="border-b border-border bg-bg text-[12px] font-medium text-text-muted">
                  <tr>
                    <th className="px-3 py-2">Customer</th>
                    <th className="px-3 py-2">Loan number</th>
                    <th className="px-3 py-2 whitespace-nowrap">Due date</th>
                    <th className="px-3 py-2 text-right">Late days</th>
                    <th className="px-3 py-2 text-right">Total due</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentFailed.map((emi) => (
                    <tr
                      key={emi.emiId}
                      className="h-10 cursor-pointer hover:bg-bg"
                      onClick={() =>
                        emi.customerId && navigate(`/admin/customers/${emi.customerId}`)
                      }
                    >
                      <td className="px-3 py-2 font-medium text-ink">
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
                      <td className="px-3 py-2 font-mono text-[12px] text-ink">
                        {emi.loanNumber}
                      </td>
                      <td className="px-3 py-2 text-text-muted">
                        {formatDate(emi.dueDate)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-[12px] text-ink">
                        {emi.lateDays}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-failed">
                        {formatPaise(emi.total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-2 md:hidden">
              {recentFailed.map((emi) => (
                <div
                  key={emi.emiId}
                  onClick={() =>
                    emi.customerId && navigate(`/admin/customers/${emi.customerId}`)
                  }
                  className="cursor-pointer rounded-base border border-border bg-bg p-3 text-[13px]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-ink">
                      {emi.customerName || '-'}
                    </span>
                    <span className="font-mono font-medium tabular-nums text-failed">
                      {formatPaise(emi.total)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[12px] text-text-muted">
                    <span className="font-mono">{emi.loanNumber}</span>
                    <span>
                      Due {formatDate(emi.dueDate)} · {emi.lateDays}d late
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
