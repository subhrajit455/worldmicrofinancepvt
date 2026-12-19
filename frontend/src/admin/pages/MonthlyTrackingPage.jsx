import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Select,
  Spinner,
  useToast
} from '../../shared/components/ui/index.js';
import { currentIstYearMonth, formatDate, formatMonth } from '../../shared/utils/dates.js';
import { formatPaise } from '../../shared/utils/money.js';
import { AdjustChargeModal } from '../components/forms/AdjustChargeModal.jsx';
import { getApiErrorMessage } from '../services/authService.js';
import * as emiService from '../services/emiService.js';

const PAGE_SIZE = 25;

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

export default function MonthlyTrackingPage() {
  const toast = useToast();
  const initialYm = useMemo(() => currentIstYearMonth(), []);
  const yearOptions = useMemo(() => {
    const currentYear = Number.parseInt(initialYm.year, 10);
    const list = [];
    for (let y = currentYear - 2; y <= currentYear + 1; y += 1) {
      list.push({ value: String(y), label: String(y) });
    }
    return list;
  }, [initialYm.year]);

  const [selectedYear, setSelectedYear] = useState(initialYm.year);
  const [selectedMonthNum, setSelectedMonthNum] = useState(initialYm.month);
  const selectedMonth = `${selectedYear}-${selectedMonthNum}`;

  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [page, setPage] = useState(1);

  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ paid: 0, failed: 0, pending: 0 });
  const [total, setTotal] = useState(0);
  const [asOf, setAsOf] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [generating, setGenerating] = useState(false);

  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkConfirmStatus, setBulkConfirmStatus] = useState('');
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  const [statusTarget, setStatusTarget] = useState(null);
  const [nextStatus, setNextStatus] = useState('failed');
  const [statusReason, setStatusReason] = useState('');
  const [statusError, setStatusError] = useState('');
  const [statusSaving, setStatusSaving] = useState(false);

  const [adjustTarget, setAdjustTarget] = useState(null);

  const abortRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setSelectedIds([]);
      setDebouncedQ(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setSelectedIds([]);
  }, [selectedMonth, statusFilter, page]);

  const loadEmis = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorMsg('');
    try {
      const params = { month: selectedMonth, page, limit: PAGE_SIZE };
      if (statusFilter) {
        params.status = statusFilter;
      }
      if (debouncedQ) {
        params.q = debouncedQ;
      }
      const data = await emiService.listEmis(params, { signal: controller.signal });
      if (abortRef.current !== controller) {
        return;
      }
      setItems(data.items);
      setCounts(data.counts);
      setTotal(data.total);
      setAsOf(data.asOf);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') {
        return;
      }
      if (abortRef.current !== controller) {
        return;
      }
      const msg = getApiErrorMessage(err, 'Unable to load monthly EMIs.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [selectedMonth, statusFilter, debouncedQ, page, toast]);

  useEffect(() => {
    loadEmis();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadEmis]);

  async function handleGenerateRows() {
    setGenerating(true);
    try {
      const res = await emiService.generateEmis(selectedMonth);
      toast.success(
        `Created ${res.created} EMI row(s) for ${formatMonth(selectedMonth)} (${res.existing} already existed).`
      );
      loadEmis();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Unable to create EMI rows.'));
    } finally {
      setGenerating(false);
    }
  }

  function toggleRowSelection(id) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  const pageIds = items.map((item) => item.id);
  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));

  function toggleSelectAllPage() {
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  }

  async function handleConfirmBulkUpdate() {
    if (!bulkConfirmStatus || selectedIds.length === 0) {
      return;
    }
    setBulkSubmitting(true);
    try {
      const res = await emiService.bulkUpdateEmiStatus({
        ids: selectedIds,
        status: bulkConfirmStatus
      });
      toast.success(
        `Updated ${res.updated} EMI(s), skipped ${res.skipped.length}.`
      );
      setBulkConfirmStatus('');
      setSelectedIds([]);
      loadEmis();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Bulk update failed.'));
    } finally {
      setBulkSubmitting(false);
    }
  }

  function openStatusModal(emi) {
    setStatusTarget(emi);
    setNextStatus(emi.status === 'failed' ? 'paid' : 'failed');
    setStatusReason('');
    setStatusError('');
  }

  const requiresReason =
    statusTarget &&
    (nextStatus === 'paid' || statusTarget.status === 'paid');

  async function handleStatusSubmit(event) {
    event.preventDefault();
    if (!statusTarget) {
      return;
    }
    setStatusError('');

    const trimmedReason = statusReason.trim();
    if (requiresReason && trimmedReason.length < 5) {
      setStatusError('A reason (at least 5 characters) is required.');
      return;
    }

    setStatusSaving(true);
    try {
      await emiService.updateEmiStatus(statusTarget.id, {
        status: nextStatus,
        ...(trimmedReason ? { reason: trimmedReason } : {})
      });
      setStatusTarget(null);
      toast.success('EMI status updated.');
      loadEmis();
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Unable to update EMI status.');
      setStatusError(msg);
      toast.error(msg);
    } finally {
      setStatusSaving(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-1 lg:items-end">
            <div className="w-full lg:w-36">
              <Select
                label="Month"
                size="admin"
                value={selectedMonthNum}
                onChange={(e) => {
                  setPage(1);
                  setSelectedMonthNum(e.target.value);
                }}
                options={MONTH_OPTIONS}
              />
            </div>
            <div className="w-full lg:w-28">
              <Select
                label="Year"
                size="admin"
                value={selectedYear}
                onChange={(e) => {
                  setPage(1);
                  setSelectedYear(e.target.value);
                }}
                options={yearOptions}
              />
            </div>
            <div className="w-full lg:w-36">
              <Select
                label="Status"
                size="admin"
                value={statusFilter}
                onChange={(e) => {
                  setPage(1);
                  setStatusFilter(e.target.value);
                }}
                options={[
                  { value: '', label: 'All statuses' },
                  { value: 'failed', label: 'Failed' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'paid', label: 'Paid' }
                ]}
              />
            </div>
            <div className="sm:col-span-2 lg:flex-1">
              <Input
                label="Search customer, loan number or phone"
                size="admin"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
          </div>

          <Button size="admin" loading={generating} onClick={handleGenerateRows}>
            <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
            <span>Create EMI rows</span>
          </Button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { key: 'failed', label: 'Failed', count: counts.failed },
              { key: 'pending', label: 'Pending', count: counts.pending },
              { key: 'paid', label: 'Paid', count: counts.paid }
            ].map((chip) => {
              const active = statusFilter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setStatusFilter(active ? '' : chip.key);
                  }}
                  className={[
                    'inline-flex min-h-[36px] items-center gap-2 rounded-base border px-3 py-1 text-[13px] transition-colors duration-150',
                    active
                      ? 'border-primary bg-primary-soft font-medium text-primary'
                      : 'border-border bg-surface text-ink hover:bg-bg'
                  ].join(' ')}
                >
                  <span>{chip.label}</span>
                  <span className="font-mono font-semibold">{chip.count}</span>
                </button>
              );
            })}
          </div>
          {asOf && (
            <span className="text-[12px] text-text-muted">
              Charges calculated as of {formatDate(asOf)} (IST)
            </span>
          )}
        </div>
      </Card>

      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-base border border-primary bg-primary-soft px-4 py-2.5">
          <span className="text-[14px] font-medium text-primary">
            {selectedIds.length} selected
          </span>
          <div className="flex flex-wrap gap-2">
            <Button
              size="admin"
              variant="secondary"
              onClick={() => setBulkConfirmStatus('failed')}
            >
              Mark as Failed
            </Button>
            <Button
              size="admin"
              variant="secondary"
              onClick={() => setBulkConfirmStatus('pending')}
            >
              Mark as Pending
            </Button>
          </div>
        </div>
      )}

      {loading && (
        <div className="flex justify-center py-10 text-primary">
          <Spinner size="lg" label="Loading monthly EMIs" />
        </div>
      )}

      {!loading && errorMsg && (
        <EmptyState message={errorMsg} actionLabel="Retry" onAction={loadEmis} />
      )}

      {!loading && !errorMsg && items.length === 0 && (
        <EmptyState
          message={
            statusFilter || debouncedQ
              ? 'No EMIs match the current filters.'
              : `No EMI rows exist for ${formatMonth(selectedMonth)}.`
          }
          actionLabel={
            statusFilter || debouncedQ ? 'Reset filters' : 'Create EMI rows'
          }
          onAction={() => {
            if (statusFilter || debouncedQ) {
              setStatusFilter('');
              setSearchInput('');
              setDebouncedQ('');
              setPage(1);
            } else {
              handleGenerateRows();
            }
          }}
        />
      )}

      {!loading && !errorMsg && items.length > 0 && (
        <>
          <div className="hidden overflow-hidden rounded-base border border-border bg-surface md:block">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead className="border-b border-border bg-bg text-[12px] font-medium text-text-muted">
                <tr>
                  <th className="px-3 py-2.5">
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={allPageSelected}
                        onChange={toggleSelectAllPage}
                        className="h-4 w-4 rounded border-border-strong text-primary"
                      />
                      <span>Select this page</span>
                    </label>
                  </th>
                  <th className="px-3 py-2.5">Customer</th>
                  <th className="px-3 py-2.5">Loan number</th>
                  <th className="px-3 py-2.5">Due date</th>
                  <th className="px-3 py-2.5 text-right">EMI</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Late days</th>
                  <th className="px-3 py-2.5 text-right">Total due</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((item) => (
                  <tr key={item.id} className="h-10 hover:bg-bg">
                    <td className="px-3 py-2">
                      <input
                        type="checkbox"
                        aria-label={`Select ${item.customerName} (${item.loanNumber})`}
                        checked={selectedIds.includes(item.id)}
                        onChange={() => toggleRowSelection(item.id)}
                        className="h-4 w-4 rounded border-border-strong text-primary"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Link
                        to={`/admin/customers/${item.customerId}`}
                        className="font-medium text-ink hover:text-primary hover:underline"
                      >
                        {item.customerName}
                      </Link>
                      {!item.customerActive && (
                        <p className="text-[11px] text-text-muted">Inactive customer</p>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-[13px] text-ink">
                      {item.loanNumber}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-text-muted">
                      {formatDate(item.dueDate)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">
                      {formatPaise(item.emi)}
                    </td>
                    <td className="px-3 py-2">
                      <Badge status={item.status} />
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-ink">
                      {item.status === 'failed' ? item.lateDays : '-'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums font-medium text-ink">
                      {item.status === 'failed' ? formatPaise(item.total) : '-'}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="admin"
                          onClick={() => openStatusModal(item)}
                        >
                          Change status
                        </Button>
                        {item.status !== 'paid' && (
                          <Button
                            variant="secondary"
                            size="admin"
                            onClick={() => setAdjustTarget(item)}
                          >
                            Adjust charge
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 md:hidden">
            <div className="flex items-center justify-between rounded-base border border-border bg-surface px-3 py-2">
              <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-[13px] font-medium text-ink">
                <input
                  type="checkbox"
                  checked={allPageSelected}
                  onChange={toggleSelectAllPage}
                  className="h-4 w-4 rounded border-border-strong text-primary"
                />
                <span>Select this page</span>
              </label>
            </div>

            {items.map((item) => (
              <Card key={item.id}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      aria-label={`Select ${item.customerName}`}
                      checked={selectedIds.includes(item.id)}
                      onChange={() => toggleRowSelection(item.id)}
                      className="mt-1 h-4 w-4 shrink-0 rounded border-border-strong text-primary"
                    />
                    <div className="min-w-0">
                      <Link
                        to={`/admin/customers/${item.customerId}`}
                        className="block truncate text-[14px] font-semibold text-ink hover:text-primary"
                      >
                        {item.customerName}
                      </Link>
                      {!item.customerActive && (
                        <p className="text-[11px] text-text-muted">Inactive customer</p>
                      )}
                    </div>
                  </div>
                  <Badge status={item.status} />
                </div>

                <dl className="mt-3 flex flex-col gap-1.5 text-[13px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-text-muted">Loan number</dt>
                    <dd className="font-mono text-ink">{item.loanNumber}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-text-muted">Due date</dt>
                    <dd className="text-ink">{formatDate(item.dueDate)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-text-muted">EMI</dt>
                    <dd className="font-mono tabular-nums text-ink">
                      {formatPaise(item.emi)}
                    </dd>
                  </div>
                  {item.status === 'failed' && (
                    <>
                      <div className="flex justify-between gap-2">
                        <dt className="text-text-muted">Late days</dt>
                        <dd className="font-mono text-ink">{item.lateDays}</dd>
                      </div>
                      <div className="flex justify-between gap-2">
                        <dt className="text-text-muted">Total due</dt>
                        <dd className="font-mono tabular-nums font-semibold text-ink">
                          {formatPaise(item.total)}
                        </dd>
                      </div>
                    </>
                  )}
                </dl>

                <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
                  <Button
                    variant="secondary"
                    size="admin"
                    onClick={() => openStatusModal(item)}
                  >
                    Change status
                  </Button>
                  {item.status !== 'paid' && (
                    <Button
                      variant="secondary"
                      size="admin"
                      onClick={() => setAdjustTarget(item)}
                    >
                      Adjust charge
                    </Button>
                  )}
                </div>
              </Card>
            ))}
          </div>

          <div className="flex items-center justify-between text-[13px] text-text-muted">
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

      <Modal
        open={Boolean(statusTarget)}
        onClose={() => setStatusTarget(null)}
        title="Change EMI status"
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={statusSaving}
              onClick={() => setStatusTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="change-emi-status-form"
              size="admin"
              loading={statusSaving}
            >
              Save status
            </Button>
          </>
        }
      >
        <form id="change-emi-status-form" onSubmit={handleStatusSubmit} className="flex flex-col gap-4">
          {statusTarget && (
            <p className="text-[13px] text-text-muted">
              {statusTarget.customerName} ({statusTarget.loanNumber}) —{' '}
              {formatMonth(statusTarget.month)}
            </p>
          )}
          <Select
            label="New status"
            size="admin"
            value={nextStatus}
            onChange={(e) => setNextStatus(e.target.value)}
            options={[
              { value: 'failed', label: 'Failed' },
              { value: 'pending', label: 'Pending' },
              { value: 'paid', label: 'Paid (manual)' }
            ]}
          />
          {requiresReason && (
            <Input
              label="Reason"
              size="admin"
              required
              hint="Minimum 5 characters"
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
            />
          )}
          {statusError && <p className="text-[12px] text-failed">{statusError}</p>}
        </form>
      </Modal>

      <Modal
        open={Boolean(bulkConfirmStatus)}
        onClose={() => setBulkConfirmStatus('')}
        title={`Mark ${selectedIds.length} EMI(s) as ${bulkConfirmStatus}`}
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={bulkSubmitting}
              onClick={() => setBulkConfirmStatus('')}
            >
              Cancel
            </Button>
            <Button
              size="admin"
              loading={bulkSubmitting}
              onClick={handleConfirmBulkUpdate}
            >
              Confirm update
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-ink">
          Update {selectedIds.length} selected EMI(s) to{' '}
          <strong>{bulkConfirmStatus}</strong>? Any rows already marked Paid will be skipped.
        </p>
      </Modal>

      <AdjustChargeModal
        open={Boolean(adjustTarget)}
        emi={adjustTarget}
        onClose={() => setAdjustTarget(null)}
        onSaved={loadEmis}
      />
    </div>
  );
}
