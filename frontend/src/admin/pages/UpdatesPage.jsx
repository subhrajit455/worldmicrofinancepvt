import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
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
import { ChangeStatusModal } from '../components/forms/ChangeStatusModal.jsx';
import { getApiErrorMessage } from '../services/authService.js';
import * as emiService from '../services/emiService.js';
import { useAwaitingCountStore } from '../store/awaitingCountStore.js';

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

function formatOverdue(days) {
  if (days <= 0) {
    return 'Due today';
  }
  return days === 1 ? '1 day overdue' : `${days} days overdue`;
}

export default function UpdatesPage() {
  const toast = useToast();
  const refreshCount = useAwaitingCountStore((s) => s.refreshCount);
  const initialYm = useMemo(() => currentIstYearMonth(), []);
  const yearOptions = useMemo(() => {
    const currentYear = Number.parseInt(initialYm.year, 10);
    const list = [{ value: '', label: 'All years' }];
    for (let y = currentYear - 2; y <= currentYear + 1; y += 1) {
      list.push({ value: String(y), label: String(y) });
    }
    return list;
  }, [initialYm.year]);

  const [selectedMonthNum, setSelectedMonthNum] = useState('');
  const [selectedYear, setSelectedYear] = useState('');
  const selectedMonth =
    selectedMonthNum && selectedYear ? `${selectedYear}-${selectedMonthNum}` : '';
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [viewMode, setViewMode] = useState('all'); // 'all' | 'customer'

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [items, setItems] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [total, setTotal] = useState(0);
  const [asOf, setAsOf] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkPaidOpen, setBulkPaidOpen] = useState(false);
  const [bulkPaidReason, setBulkPaidReason] = useState('');
  const [bulkPaidError, setBulkPaidError] = useState('');
  const [bulkFailedOpen, setBulkFailedOpen] = useState(false);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  const [statusModalState, setStatusModalState] = useState({
    emi: null,
    initialStatus: ''
  });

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
  }, [selectedMonth, selectedCustomerId, page, pageSize]);

  const loadQueue = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorMsg('');
    try {
      const params = { page, limit: pageSize };
      if (selectedMonth) {
        params.month = selectedMonth;
      }
      if (selectedCustomerId) {
        params.customerId = selectedCustomerId;
      }
      if (debouncedQ) {
        params.q = debouncedQ;
      }
      const data = await emiService.listAwaitingUpdate(params, {
        signal: controller.signal
      });
      if (abortRef.current !== controller) {
        return;
      }
      setItems(data.items);
      setCustomers(data.customers || []);
      setTotal(data.total);
      setAsOf(data.asOf);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') {
        return;
      }
      if (abortRef.current !== controller) {
        return;
      }
      const msg = getApiErrorMessage(err, 'Unable to load awaiting updates.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [page, pageSize, selectedMonth, selectedCustomerId, debouncedQ, toast]);

  useEffect(() => {
    loadQueue();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadQueue]);

  function handleResetFilters() {
    setSelectedMonthNum('');
    setSelectedYear('');
    setSelectedCustomerId('');
    setViewMode('all');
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

  async function handleBulkPaidSubmit(event) {
    event.preventDefault();
    setBulkPaidError('');
    const trimmed = bulkPaidReason.trim();

    setBulkSubmitting(true);
    try {
      const res = await emiService.bulkUpdateEmiStatus({
        ids: selectedIds,
        status: 'paid',
        ...(trimmed ? { reason: trimmed } : {}),
        expectedStatus: 'pending'
      });
      setBulkPaidOpen(false);
      setBulkPaidReason('');
      setSelectedIds([]);
      toast.success(
        `Updated ${res.updated} EMI(s) as Paid, skipped ${res.skipped.length}.`
      );
      await Promise.all([loadQueue(), refreshCount()]);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Bulk update failed.');
      setBulkPaidError(msg);
      toast.error(msg);
    } finally {
      setBulkSubmitting(false);
    }
  }

  async function handleBulkFailedConfirm() {
    setBulkSubmitting(true);
    try {
      const res = await emiService.bulkUpdateEmiStatus({
        ids: selectedIds,
        status: 'failed',
        expectedStatus: 'pending'
      });
      setBulkFailedOpen(false);
      setSelectedIds([]);
      toast.success(
        `Updated ${res.updated} EMI(s) as Failed, skipped ${res.skipped.length}.`
      );
      await Promise.all([loadQueue(), refreshCount()]);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Bulk update failed.'));
    } finally {
      setBulkSubmitting(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const hasActiveFilters = Boolean(
    selectedMonth || selectedCustomerId || searchInput.trim()
  );

  const customerOptions = useMemo(() => {
    const list = [{ value: '', label: 'All customers' }];
    for (const c of customers) {
      list.push({
        value: c.id,
        label: `${c.name} (${c.loanNumber}) · ${c.count}`
      });
    }
    return list;
  }, [customers]);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-[12px] font-medium text-text-muted">Awaiting update</p>
          <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-pending">
            {total}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[12px] font-medium text-text-muted">Selected on page</p>
          <p className="mt-1 font-mono text-[22px] font-semibold tabular-nums text-ink">
            {selectedIds.length}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-[12px] font-medium text-text-muted">Due cutoff (IST)</p>
          <p className="mt-1 text-[16px] font-semibold text-ink">
            {asOf ? formatDate(asOf) : '-'}
          </p>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-[16px] font-semibold text-ink">
              Pending due queue
            </h2>
            <span className="text-[12px] text-text-muted">
              {selectedMonth ? formatMonth(selectedMonth) : 'All months'}
              {customers.length > 0
                ? ` · ${customers.length} ${customers.length === 1 ? 'customer' : 'customers'}`
                : ''}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {asOf && (
              <span className="text-[12px] text-text-muted">
                Overdue only (due before {formatDate(asOf)} IST)
              </span>
            )}
            <div
              role="group"
              aria-label="Queue view mode"
              className="inline-flex rounded-base border border-border bg-bg p-0.5 text-[12px]"
            >
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className={[
                  'rounded-base px-2.5 py-1 font-medium transition-colors',
                  viewMode === 'all'
                    ? 'bg-surface text-primary'
                    : 'text-text-muted hover:text-ink'
                ].join(' ')}
              >
                All EMIs
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedCustomerId('');
                  setPage(1);
                  setViewMode('customer');
                }}
                className={[
                  'rounded-base px-2.5 py-1 font-medium transition-colors',
                  viewMode === 'customer'
                    ? 'bg-surface text-primary'
                    : 'text-text-muted hover:text-ink'
                ].join(' ')}
              >
                Customer wise
              </button>
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_220px_140px_104px_96px_auto] lg:items-end">
          <div className="sm:col-span-2 lg:col-span-1">
            <Input
              label="Search customer, loan number or phone"
              size="admin"
              placeholder="Name, LN..., or mobile"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <Select
            label="Customer"
            size="admin"
            value={selectedCustomerId}
            onChange={(e) => {
              const nextCustomer = e.target.value;
              setPage(1);
              setSelectedCustomerId(nextCustomer);
              if (nextCustomer) {
                setViewMode('all');
              }
            }}
            options={customerOptions}
          />
          <Select
            label="Month"
            size="admin"
            value={selectedMonthNum}
            onChange={(e) => {
              const nextMonth = e.target.value;
              setPage(1);
              setSelectedMonthNum(nextMonth);
              if (nextMonth && !selectedYear) {
                setSelectedYear(initialYm.year);
              }
              if (!nextMonth) {
                setSelectedYear('');
              }
            }}
            options={MONTH_OPTIONS}
          />
          <Select
            label="Year"
            size="admin"
            value={selectedYear}
            onChange={(e) => {
              const nextYear = e.target.value;
              setPage(1);
              setSelectedYear(nextYear);
              if (!nextYear) {
                setSelectedMonthNum('');
              } else if (!selectedMonthNum) {
                setSelectedMonthNum(initialYm.month);
              }
            }}
            options={yearOptions}
          />
          <Select
            label="Per page"
            size="admin"
            value={String(pageSize)}
            onChange={(e) => {
              setPage(1);
              setPageSize(Number.parseInt(e.target.value, 10));
            }}
            options={[
              { value: '25', label: '25' },
              { value: '50', label: '50' },
              { value: '100', label: '100' }
            ]}
          />
          {hasActiveFilters && (
            <div className="flex lg:justify-end">
              <Button variant="secondary" size="admin" onClick={handleResetFilters}>
                <RotateCcw size={15} strokeWidth={1.5} aria-hidden="true" />
                <span>Reset</span>
              </Button>
            </div>
          )}
        </div>
      </Card>

      {loading && (
        <div className="flex justify-center py-10 text-primary">
          <Spinner size="lg" label="Loading awaiting updates" />
        </div>
      )}

      {!loading && errorMsg && (
        <EmptyState message={errorMsg} actionLabel="Retry" onAction={loadQueue} />
      )}

      {!loading && !errorMsg && viewMode === 'customer' && customers.length === 0 && (
        <EmptyState
          message={
            hasActiveFilters
              ? 'No customers match these filters.'
              : 'All caught up. No loans are waiting for a status update.'
          }
          actionLabel={hasActiveFilters ? 'Reset filters' : undefined}
          onAction={hasActiveFilters ? handleResetFilters : undefined}
        />
      )}

      {!loading && !errorMsg && viewMode === 'customer' && customers.length > 0 && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {customers.map((cust) => {
            const rangeText =
              cust.oldestMonth === cust.newestMonth
                ? formatMonth(cust.oldestMonth)
                : `${formatMonth(cust.oldestMonth)} – ${formatMonth(cust.newestMonth)}`;
            return (
              <Card key={cust.id} className="flex flex-col justify-between gap-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/admin/customers/${cust.id}`}
                      className="truncate text-[15px] font-semibold text-ink hover:text-primary hover:underline"
                    >
                      {cust.name}
                    </Link>
                    <p className="mt-0.5 font-mono text-[12px] text-text-muted">
                      {cust.loanNumber}
                      {cust.phone ? ` · ${cust.phone}` : ''}
                    </p>
                  </div>
                  <Badge
                    status="pending"
                    label={`${cust.count} pending`}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[13px]">
                  <div className="text-text-muted">
                    <span>{rangeText}</span>
                    <span className="mx-2">·</span>
                    <span className="font-mono font-medium text-ink">
                      {formatPaise(cust.totalEmi)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="admin"
                      onClick={() => {
                        setPage(1);
                        setSelectedCustomerId(cust.id);
                        setViewMode('all');
                      }}
                    >
                      Filter EMIs
                    </Button>
                    <Link
                      to={`/admin/customers/${cust.id}`}
                      className="inline-flex h-9 items-center rounded-base border border-border px-3 text-[13px] font-medium text-ink hover:bg-bg"
                    >
                      Open profile
                    </Link>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {!loading && !errorMsg && viewMode === 'all' && items.length === 0 && (
        <EmptyState
          message={
            hasActiveFilters
              ? 'No awaiting EMIs match these filters.'
              : 'All caught up. No loans are waiting for a status update.'
          }
          actionLabel={hasActiveFilters ? 'Reset filters' : undefined}
          onAction={hasActiveFilters ? handleResetFilters : undefined}
        />
      )}

      {!loading && !errorMsg && viewMode === 'all' && items.length > 0 && (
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
                  onClick={() => {
                    setBulkPaidReason('');
                    setBulkPaidError('');
                    setBulkPaidOpen(true);
                  }}
                >
                  Mark {selectedIds.length} as Paid
                </Button>
                <Button
                  size="admin"
                  variant="danger"
                  onClick={() => setBulkFailedOpen(true)}
                >
                  Mark {selectedIds.length} as Failed
                </Button>
              </div>
            ) : (
              <span className="hidden text-[12px] text-text-muted sm:inline">
                Click a row or checkbox to select for batch update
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
                  <th className="px-3 py-2.5 whitespace-nowrap">Overdue</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">EMI</th>
                  <th className="px-3 py-2.5 text-center whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((item) => {
                  const selected = selectedIds.includes(item.id);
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
                          {item.phone && (
                            <span className="mt-0.5 font-mono text-[12px] text-text-muted">
                              {item.phone}
                            </span>
                          )}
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
                      <td className="px-3 py-2.5 align-middle">
                        <Badge
                          status="pending"
                          label={formatOverdue(item.daysSinceDue)}
                        />
                      </td>
                      <td className="px-3 py-2.5 align-middle text-right font-mono font-medium tabular-nums text-ink">
                        {formatPaise(item.emi)}
                      </td>
                      <td
                        className="px-3 py-2.5 text-center align-middle"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-center gap-2">
                          <Button
                            variant="secondary"
                            size="admin"
                            onClick={() =>
                              setStatusModalState({
                                emi: { ...item, status: 'pending' },
                                initialStatus: 'paid'
                              })
                            }
                          >
                            Paid
                          </Button>
                          <Button
                            variant="secondary"
                            size="admin"
                            onClick={() =>
                              setStatusModalState({
                                emi: { ...item, status: 'pending' },
                                initialStatus: 'failed'
                              })
                            }
                          >
                            Failed
                          </Button>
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
                        <p className="font-mono text-[12px] text-text-muted">
                          {item.loanNumber}
                        </p>
                      </div>
                    </div>
                    <Badge
                      status="pending"
                      label={formatOverdue(item.daysSinceDue)}
                    />
                  </div>

                  <dl className="mt-2.5 flex flex-col gap-1.5 border-t border-border pt-2.5">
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
                      <dd className="font-mono font-medium tabular-nums text-ink">
                        {formatPaise(item.emi)}
                      </dd>
                    </div>
                  </dl>

                  <div
                    className="mt-3 flex flex-wrap gap-2 border-t border-border pt-2.5"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <Button
                      variant="secondary"
                      size="admin"
                      onClick={() =>
                        setStatusModalState({
                          emi: { ...item, status: 'pending' },
                          initialStatus: 'paid'
                        })
                      }
                    >
                      Paid
                    </Button>
                    <Button
                      variant="secondary"
                      size="admin"
                      onClick={() =>
                        setStatusModalState({
                          emi: { ...item, status: 'pending' },
                          initialStatus: 'failed'
                        })
                      }
                    >
                      Failed
                    </Button>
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
        open={Boolean(statusModalState.emi)}
        emi={statusModalState.emi}
        initialStatus={statusModalState.initialStatus}
        onClose={() => setStatusModalState({ emi: null, initialStatus: '' })}
        onSaved={() => {
          loadQueue();
          refreshCount();
        }}
      />

      <Modal
        open={bulkPaidOpen}
        onClose={() => setBulkPaidOpen(false)}
        title={`Mark ${selectedIds.length} EMI(s) as Paid`}
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={bulkSubmitting}
              onClick={() => setBulkPaidOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="bulk-paid-form"
              size="admin"
              loading={bulkSubmitting}
            >
              Mark as Paid
            </Button>
          </>
        }
      >
        <form
          id="bulk-paid-form"
          onSubmit={handleBulkPaidSubmit}
          className="flex flex-col gap-4"
        >
          <p className="text-[14px] text-ink">
            Mark {selectedIds.length} selected EMI(s) as Paid manually. Rows already
            paid or changed by someone else will be skipped.
          </p>
          <Input
            label="Reason (optional)"
            size="admin"
            placeholder="Auto-pay was successful"
            hint="Optional note for the activity log"
            value={bulkPaidReason}
            onChange={(e) => setBulkPaidReason(e.target.value)}
          />
          {bulkPaidError && <p className="text-[12px] text-failed">{bulkPaidError}</p>}
        </form>
      </Modal>

      <Modal
        open={bulkFailedOpen}
        onClose={() => setBulkFailedOpen(false)}
        title={`Mark ${selectedIds.length} EMI(s) as Failed`}
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={bulkSubmitting}
              onClick={() => setBulkFailedOpen(false)}
            >
              Cancel
            </Button>
            <Button
              size="admin"
              loading={bulkSubmitting}
              onClick={handleBulkFailedConfirm}
            >
              Mark as Failed
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-ink">
          Mark {selectedIds.length} selected EMI(s) as Failed? These customers will then
          be able to pay online through the customer payment page.
        </p>
      </Modal>
    </div>
  );
}
