import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, Plus, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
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
import { ChangeStatusModal } from '../components/forms/ChangeStatusModal.jsx';
import { getApiErrorMessage } from '../services/authService.js';
import * as emiService from '../services/emiService.js';
import { useAwaitingCountStore } from '../store/awaitingCountStore.js';

const PAGE_SIZE = 25;

const MONTH_OPTIONS = [
  { value: '', label: 'All months' },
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

const STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'failed', label: 'Failed' },
  { value: 'pending', label: 'Pending' },
  { value: 'paid', label: 'Paid' }
];

export default function MonthlyTrackingPage() {
  const toast = useToast();
  const refreshAwaitingCount = useAwaitingCountStore((s) => s.refreshCount);
  const initialYm = useMemo(() => currentIstYearMonth(), []);
  const yearOptions = useMemo(() => {
    const currentYear = Number.parseInt(initialYm.year, 10);
    const list = [{ value: '', label: 'All years' }];
    for (let y = currentYear - 2; y <= currentYear + 1; y += 1) {
      list.push({ value: String(y), label: String(y) });
    }
    return list;
  }, [initialYm.year]);

  const [selectedYear, setSelectedYear] = useState(initialYm.year);
  const [selectedMonthNum, setSelectedMonthNum] = useState(initialYm.month);
  const selectedMonth =
    selectedYear && selectedMonthNum ? `${selectedYear}-${selectedMonthNum}` : '';
  const periodLabel = useMemo(() => {
    if (selectedMonth) {
      return formatMonth(selectedMonth);
    }
    if (selectedYear) {
      return `All months (${selectedYear})`;
    }
    if (selectedMonthNum) {
      const mLabel =
        MONTH_OPTIONS.find((opt) => opt.value === selectedMonthNum)?.label ||
        selectedMonthNum;
      return `${mLabel} (All years)`;
    }
    return 'All months (All years)';
  }, [selectedMonth, selectedYear, selectedMonthNum]);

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
  }, [selectedYear, selectedMonthNum, statusFilter, page]);

  const loadEmis = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorMsg('');
    try {
      const params = { page, limit: PAGE_SIZE };
      if (selectedMonth) {
        params.month = selectedMonth;
      } else {
        if (selectedYear) {
          params.year = selectedYear;
        }
        if (selectedMonthNum) {
          params.monthNum = selectedMonthNum;
        }
      }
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
  }, [selectedMonth, selectedYear, selectedMonthNum, statusFilter, debouncedQ, page, toast]);

  useEffect(() => {
    loadEmis();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadEmis]);

  async function handleGenerateRows() {
    if (!selectedMonth) {
      return;
    }
    setGenerating(true);
    try {
      const res = await emiService.generateEmis(selectedMonth);
      toast.success(
        `Created ${res.created} EMI row(s) for ${formatMonth(selectedMonth)} (${res.existing} already existed).`
      );
      loadEmis();
      refreshAwaitingCount();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Unable to create EMI rows.'));
    } finally {
      setGenerating(false);
    }
  }

  function handleResetFilters() {
    setSelectedYear(initialYm.year);
    setSelectedMonthNum(initialYm.month);
    setStatusFilter('');
    setSearchInput('');
    setDebouncedQ('');
    setPage(1);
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
      refreshAwaitingCount();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Bulk update failed.'));
    } finally {
      setBulkSubmitting(false);
    }
  }

  const totalCountForMonth = counts.failed + counts.pending + counts.paid;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const isDefaultPeriod =
    selectedYear === initialYm.year && selectedMonthNum === initialYm.month;
  const hasActiveFilters = Boolean(
    statusFilter || searchInput.trim() || !isDefaultPeriod
  );

  const summaryTiles = [
    {
      key: '',
      label: 'All EMIs',
      count: totalCountForMonth,
      valueClass: 'text-ink',
      activeClass: 'border-primary bg-primary-soft'
    },
    {
      key: 'failed',
      label: 'Failed',
      count: counts.failed,
      valueClass: 'text-failed',
      activeClass: 'border-failed bg-failed-bg'
    },
    {
      key: 'pending',
      label: 'Pending',
      count: counts.pending,
      valueClass: 'text-pending',
      activeClass: 'border-pending bg-pending-bg'
    },
    {
      key: 'paid',
      label: 'Paid',
      count: counts.paid,
      valueClass: 'text-paid',
      activeClass: 'border-paid bg-paid-bg'
    }
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summaryTiles.map((tile) => {
          const active = statusFilter === tile.key;
          return (
            <button
              key={tile.label}
              type="button"
              onClick={() => {
                setPage(1);
                setStatusFilter(
                  tile.key === '' ? '' : active ? '' : tile.key
                );
              }}
              aria-pressed={active}
              className={[
                'flex flex-col justify-between rounded-base border p-4 text-left transition-colors duration-150',
                active
                  ? tile.activeClass
                  : 'border-border bg-surface hover:bg-bg'
              ].join(' ')}
            >
              <span className="text-[12px] font-medium text-text-muted">
                {tile.label}
              </span>
              <span
                className={`mt-1 font-mono text-[22px] font-semibold tabular-nums ${tile.valueClass}`}
              >
                {tile.count}
              </span>
            </button>
          );
        })}
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-[16px] font-semibold text-ink">
              {periodLabel}
            </h2>
            <span className="text-[12px] text-text-muted">
              {total} {total === 1 ? 'record' : 'records'} shown
            </span>
          </div>
          {asOf && (
            <span className="text-[12px] text-text-muted">
              Charges calculated as of {formatDate(asOf)} (IST)
            </span>
          )}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[156px_124px_148px_minmax(0,1fr)_auto] lg:items-end">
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
          <div className="sm:col-span-2 lg:col-span-1">
            <Input
              label="Search customer, loan number or phone"
              size="admin"
              placeholder="Name, LN..., or mobile"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-1 lg:justify-end">
            {hasActiveFilters && (
              <Button
                variant="secondary"
                size="admin"
                onClick={handleResetFilters}
              >
                <RotateCcw size={15} strokeWidth={1.5} aria-hidden="true" />
                <span>Reset</span>
              </Button>
            )}
            <Button
              size="admin"
              loading={generating}
              disabled={!selectedMonth}
              title={
                selectedMonth
                  ? `Create EMI rows for ${formatMonth(selectedMonth)}`
                  : 'Select a specific Month and Year to create EMI rows'
              }
              onClick={handleGenerateRows}
            >
              <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>Create EMI rows</span>
            </Button>
          </div>
        </div>
      </Card>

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
            hasActiveFilters || !selectedMonth
              ? 'No EMIs match the current filters.'
              : `No EMI rows exist for ${formatMonth(selectedMonth)}.`
          }
          actionLabel={
            hasActiveFilters || !selectedMonth
              ? 'Reset filters'
              : 'Create EMI rows'
          }
          onAction={() => {
            if (hasActiveFilters || !selectedMonth) {
              handleResetFilters();
            } else {
              handleGenerateRows();
            }
          }}
        />
      )}

      {!loading && !errorMsg && items.length > 0 && (
        <div className="overflow-hidden rounded-base border border-border bg-surface">
          <div
            className={[
              'flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5',
              selectedIds.length > 0 ? 'bg-primary-soft' : 'bg-bg'
            ].join(' ')}
          >
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 text-[13px] font-medium text-ink">
                <input
                  type="checkbox"
                  checked={allPageSelected}
                  onChange={toggleSelectAllPage}
                  className="h-4 w-4 rounded border-border-strong text-primary"
                />
                <span>Select this page</span>
              </label>
              {selectedIds.length > 0 && (
                <>
                  <span className="rounded-base bg-surface px-2 py-0.5 text-[12px] font-semibold text-primary">
                    {selectedIds.length} selected
                  </span>
                  <Button
                    variant="ghost"
                    size="admin"
                    onClick={() => setSelectedIds([])}
                  >
                    Clear
                  </Button>
                </>
              )}
            </div>

            {selectedIds.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="admin"
                  variant="danger"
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
            ) : (
              <span className="hidden items-center gap-1.5 text-[12px] text-text-muted sm:inline-flex">
                <Search size={13} strokeWidth={1.5} aria-hidden="true" />
                <span>Click a row or checkbox to select for bulk update</span>
              </span>
            )}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead className="border-b border-border bg-bg text-[12px] font-medium text-text-muted">
                <tr>
                  <th className="w-11 px-3 py-2.5 text-center">
                    <span className="sr-only">Select</span>
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Customer</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Loan number</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Month</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Due date</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">EMI</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Late days</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Total due</th>
                  <th className="px-3 py-2.5 text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((item) => {
                  const selected = selectedIds.includes(item.id);
                  const extraCharge =
                    item.status === 'failed'
                      ? (item.charges || 0) + (item.gst || 0)
                      : 0;
                  return (
                    <tr
                      key={item.id}
                      onClick={() => toggleRowSelection(item.id)}
                      className={[
                        'cursor-pointer transition-colors duration-100',
                        selected
                          ? 'bg-primary-soft hover:bg-primary-soft'
                          : 'hover:bg-bg'
                      ].join(' ')}
                    >
                      <td
                        className="px-3 py-2 align-middle"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <div className="flex min-h-[40px] items-center justify-center">
                          <input
                            type="checkbox"
                            aria-label={`Select ${item.customerName} (${item.loanNumber})`}
                            checked={selected}
                            onChange={() => toggleRowSelection(item.id)}
                            className="h-4 w-4 cursor-pointer rounded border-border-strong text-primary"
                          />
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-middle">
                        <div className="flex flex-col">
                          <Link
                            to={`/admin/customers/${item.customerId}`}
                            onClick={(event) => event.stopPropagation()}
                            className="font-medium text-ink hover:text-primary hover:underline"
                          >
                            {item.customerName}
                          </Link>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2">
                            {item.phone && (
                              <span className="font-mono text-[12px] text-text-muted">
                                {item.phone}
                              </span>
                            )}
                            {!item.customerActive && (
                              <span className="rounded-base border border-border bg-bg px-1.5 py-0.5 text-[11px] text-text-muted">
                                Inactive customer
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-middle font-mono text-[13px] text-ink">
                        {item.loanNumber}
                      </td>
                      <td className="px-3 py-2.5 align-middle whitespace-nowrap text-ink">
                        {formatMonth(item.month)}
                      </td>
                      <td className="px-3 py-2.5 align-middle whitespace-nowrap text-text-muted">
                        {formatDate(item.dueDate)}
                      </td>
                      <td className="px-3 py-2.5 align-middle text-right font-mono tabular-nums text-ink">
                        {formatPaise(item.emi)}
                      </td>
                      <td className="px-3 py-2.5 align-middle">
                        <Badge status={item.status} />
                      </td>
                      <td className="px-3 py-2.5 align-middle text-right font-mono tabular-nums text-ink">
                        {item.status === 'failed' ? item.lateDays : '-'}
                      </td>
                      <td className="px-3 py-2.5 align-middle text-right font-mono tabular-nums">
                        {item.status === 'failed' ? (
                          <div className="flex flex-col items-end">
                            <span className="font-semibold text-ink">
                              {formatPaise(item.total)}
                            </span>
                            {extraCharge > 0 && (
                              <span className="text-[11px] text-text-muted">
                                +{formatPaise(extraCharge)} charges
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-text-muted">-</span>
                        )}
                      </td>
                      <td
                        className="px-3 py-2 text-center align-middle"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <div className="mx-auto inline-grid w-[260px] grid-cols-2 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setStatusTarget(item)}
                            className="inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-base border border-border-strong bg-surface px-2.5 text-[12px] font-medium text-ink transition-colors duration-150 hover:border-primary hover:bg-primary-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            <ArrowLeftRight size={13} strokeWidth={1.75} aria-hidden="true" />
                            <span>Change status</span>
                          </button>
                          {item.status !== 'paid' ? (
                            <button
                              type="button"
                              onClick={() => setAdjustTarget(item)}
                              className="inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-base border border-border bg-bg px-2.5 text-[12px] font-medium text-ink transition-colors duration-150 hover:border-primary hover:bg-primary-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                              <SlidersHorizontal size={13} strokeWidth={1.75} aria-hidden="true" />
                              <span>Adjust charge</span>
                            </button>
                          ) : (
                            <span aria-hidden="true" />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 p-3 md:hidden">
            {items.map((item) => {
              const selected = selectedIds.includes(item.id);
              return (
                <div
                  key={item.id}
                  onClick={() => toggleRowSelection(item.id)}
                  className={[
                    'cursor-pointer rounded-base border p-3.5 text-[13px] transition-colors',
                    selected
                      ? 'border-primary bg-primary-soft'
                      : 'border-border bg-bg'
                  ].join(' ')}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${item.customerName}`}
                          checked={selected}
                          onChange={() => toggleRowSelection(item.id)}
                          className="h-4 w-4 rounded border-border-strong text-primary"
                        />
                      </span>
                      <div className="min-w-0">
                        <Link
                          to={`/admin/customers/${item.customerId}`}
                          onClick={(event) => event.stopPropagation()}
                          className="block truncate text-[14px] font-semibold text-ink hover:text-primary"
                        >
                          {item.customerName}
                        </Link>
                        {!item.customerActive && (
                          <p className="text-[11px] text-text-muted">
                            Inactive customer
                          </p>
                        )}
                      </div>
                    </div>
                    <Badge status={item.status} />
                  </div>

                  <dl className="mt-2.5 flex flex-col gap-1.5 border-t border-border pt-2.5">
                    <div className="flex justify-between gap-2">
                      <dt className="text-text-muted">Loan number</dt>
                      <dd className="font-mono text-ink">{item.loanNumber}</dd>
                    </div>
                    {item.phone && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-text-muted">Phone</dt>
                        <dd className="font-mono text-ink">{item.phone}</dd>
                      </div>
                    )}
                    <div className="flex justify-between gap-2">
                      <dt className="text-text-muted">Month</dt>
                      <dd className="text-ink">{formatMonth(item.month)}</dd>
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
                          <dd className="font-mono font-semibold tabular-nums text-ink">
                            {formatPaise(item.total)}
                          </dd>
                        </div>
                      </>
                    )}
                  </dl>

                  <div
                    className="mt-3 flex flex-wrap gap-2 border-t border-border pt-2.5"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Button
                      variant="secondary"
                      size="admin"
                      onClick={() => setStatusTarget(item)}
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
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface px-4 py-3 text-[13px] text-text-muted">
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
        </div>
      )}

      <ChangeStatusModal
        open={Boolean(statusTarget)}
        emi={statusTarget}
        onClose={() => setStatusTarget(null)}
        onSaved={() => {
          loadEmis();
          refreshAwaitingCount();
        }}
      />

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
          <strong>{bulkConfirmStatus}</strong>? Any rows already marked Paid will
          be skipped.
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
