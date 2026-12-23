import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus } from 'lucide-react';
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
import { formatDate, formatMonth } from '../../shared/utils/dates.js';
import { formatPaise } from '../../shared/utils/money.js';
import { CustomerBulkStatusModal } from '../components/customers/CustomerBulkStatusModal.jsx';
import { CustomerFloatingSidebar } from '../components/customers/CustomerFloatingSidebar.jsx';
import { FailedBreakdownModal } from '../components/customers/FailedBreakdownModal.jsx';
import { AdjustChargeModal } from '../components/forms/AdjustChargeModal.jsx';
import { ChangeStatusModal } from '../components/forms/ChangeStatusModal.jsx';
import { getApiErrorMessage } from '../services/authService.js';
import * as customerService from '../services/customerService.js';
import { useAuthStore } from '../store/authStore.js';
import { useAwaitingCountStore } from '../store/awaitingCountStore.js';

function PaidDetails({ row }) {
  if (row.status !== 'paid') {
    return <span className="text-text-muted">-</span>;
  }

  const viaLabel =
    row.paidVia === 'razorpay' ? 'via Razorpay' : 'Marked manually';

  return (
    <div className="flex flex-col text-[12px]">
      <span className="text-ink">{formatDate(row.paidAt)}</span>
      <span className="text-text-muted">{viaLabel}</span>
      {row.paidVia === 'razorpay' && row.receiptNo && (
        <span className="font-mono text-ink">{row.receiptNo}</span>
      )}
    </div>
  );
}

function StatusCell({ row }) {
  if (row.state === 'created') {
    return <Badge status={row.status} />;
  }
  if (row.state === 'upcoming') {
    return <span className="text-[12px] text-text-muted">Upcoming</span>;
  }
  return <span className="text-[12px] text-text-muted">Not created</span>;
}

export default function CustomerDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const role = useAuthStore((s) => s.role);
  const refreshAwaitingCount = useAwaitingCountStore((s) => s.refreshCount);

  const [customer, setCustomer] = useState(null);
  const [breakdown, setBreakdown] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [toggleModalOpen, setToggleModalOpen] = useState(false);
  const [toggling, setToggling] = useState(false);

  const [adjustTarget, setAdjustTarget] = useState(null);
  const [statusTarget, setStatusTarget] = useState(null);
  const [breakdownTarget, setBreakdownTarget] = useState(null);

  const [selectedMonths, setSelectedMonths] = useState([]);
  const lastClickedMonthRef = useRef(null);
  const [bulkUpdating, setBulkUpdating] = useState(false);
  const [bulkReasonTarget, setBulkReasonTarget] = useState('');
  const [bulkReason, setBulkReason] = useState('');
  const [bulkReasonError, setBulkReasonError] = useState('');

  const [backfillOpen, setBackfillOpen] = useState(false);
  const [markEarlier, setMarkEarlier] = useState(false);
  const [beforeMonth, setBeforeMonth] = useState('');
  const [backfillReason, setBackfillReason] = useState('');
  const [backfillError, setBackfillError] = useState('');
  const [backfilling, setBackfilling] = useState(false);

  const loadCustomer = useCallback(
    async ({ silent = false } = {}) => {
      if (!silent) {
        setLoading(true);
      }
      setErrorMsg('');
      const savedScrollY = silent ? window.scrollY : 0;

      try {
        const [data, dues] = await Promise.all([
          customerService.getCustomer(id),
          customerService.getCustomerBreakdown(id)
        ]);
        setCustomer(data);
        setBreakdown(dues);
        if (silent) {
          requestAnimationFrame(() => window.scrollTo(0, savedScrollY));
        }
      } catch (err) {
        const msg = getApiErrorMessage(err, 'Unable to load customer.');
        if (!silent) {
          setErrorMsg(msg);
        }
        toast.error(msg);
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [id, toast]
  );

  useEffect(() => {
    setSelectedMonths([]);
    lastClickedMonthRef.current = null;
    loadCustomer();
  }, [loadCustomer]);

  const schedule = useMemo(() => customer?.schedule || [], [customer]);

  const breakdownByEmiId = useMemo(() => {
    const map = new Map();
    for (const item of breakdown?.items || []) {
      map.set(item.emiId, item);
    }
    return map;
  }, [breakdown]);

  const isRowSelectable = useCallback((row) => {
    if (!row || row.state === 'upcoming') {
      return false;
    }
    if (row.state === 'created' && row.status === 'paid') {
      return false;
    }
    return true;
  }, []);

  const selectableMonths = useMemo(
    () => schedule.filter(isRowSelectable).map((row) => row.month),
    [schedule, isRowSelectable]
  );

  const missingRows = useMemo(
    () => schedule.filter((item) => item.state === 'missing'),
    [schedule]
  );

  const eligibleBeforeOptions = useMemo(
    () =>
      schedule
        .filter((item) => item.state !== 'upcoming')
        .map((item) => ({
          value: item.month,
          label: formatMonth(item.month)
        })),
    [schedule]
  );

  const selectedSet = useMemo(() => new Set(selectedMonths), [selectedMonths]);

  const selectedRows = useMemo(
    () => schedule.filter((row) => selectedSet.has(row.month)),
    [schedule, selectedSet]
  );

  const allEligibleSelected =
    selectableMonths.length > 0 &&
    selectableMonths.every((month) => selectedSet.has(month));

  function toggleMonth(month, event) {
    if (event?.shiftKey && lastClickedMonthRef.current) {
      const idxA = selectableMonths.indexOf(lastClickedMonthRef.current);
      const idxB = selectableMonths.indexOf(month);
      if (idxA !== -1 && idxB !== -1) {
        const [start, end] = idxA <= idxB ? [idxA, idxB] : [idxB, idxA];
        const rangeMonths = selectableMonths.slice(start, end + 1);
        const shouldSelect = !selectedSet.has(month);
        setSelectedMonths((prev) => {
          const next = new Set(prev);
          for (const m of rangeMonths) {
            if (shouldSelect) {
              next.add(m);
            } else {
              next.delete(m);
            }
          }
          return Array.from(next);
        });
        lastClickedMonthRef.current = month;
        return;
      }
    }

    lastClickedMonthRef.current = month;
    setSelectedMonths((prev) =>
      prev.includes(month) ? prev.filter((item) => item !== month) : [...prev, month]
    );
  }

  function toggleSelectAllEligible() {
    if (allEligibleSelected) {
      setSelectedMonths([]);
    } else {
      setSelectedMonths(selectableMonths);
    }
  }

  async function executeBulkStatusUpdate(targetStatus, reasonText) {
    if (!customer || selectedMonths.length === 0) {
      return;
    }
    setBulkUpdating(true);
    try {
      const payload = {
        months: selectedMonths,
        status: targetStatus
      };
      if (reasonText) {
        payload.reason = reasonText;
      }
      const res = await customerService.bulkUpdateCustomerMonthsStatus(
        customer.id,
        payload
      );
      setBulkReasonTarget('');
      setBulkReason('');
      setBulkReasonError('');
      setSelectedMonths([]);
      lastClickedMonthRef.current = null;
      const changed = (res.updated || 0) + (res.created || 0);
      const skippedCount = res.skipped?.length || 0;
      toast.success(
        skippedCount > 0
          ? `Updated ${changed} month(s), skipped ${skippedCount}.`
          : `Updated ${changed} month(s) to ${targetStatus}.`
      );
      await loadCustomer({ silent: true });
      refreshAwaitingCount();
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Unable to update selected months.');
      setBulkReasonError(msg);
      toast.error(msg);
    } finally {
      setBulkUpdating(false);
    }
  }

  function handleQuickBulkStatus(targetStatus) {
    if (selectedRows.length === 0 || bulkUpdating) {
      return;
    }
    const touchesPaidRow = selectedRows.some(
      (row) => row.state === 'created' && row.status === 'paid'
    );
    if (targetStatus === 'paid' || touchesPaidRow) {
      setBulkReason('');
      setBulkReasonError('');
      setBulkReasonTarget(targetStatus);
      return;
    }
    executeBulkStatusUpdate(targetStatus);
  }

  function handleBulkReasonSubmit(event) {
    event.preventDefault();
    setBulkReasonError('');
    const trimmed = bulkReason.trim();
    executeBulkStatusUpdate(bulkReasonTarget, trimmed || undefined);
  }

  function openBackfillModal() {
    setMarkEarlier(false);
    setBeforeMonth(
      eligibleBeforeOptions.length > 0
        ? eligibleBeforeOptions[eligibleBeforeOptions.length - 1].value
        : ''
    );
    setBackfillReason('');
    setBackfillError('');
    setBackfillOpen(true);
  }

  async function handleConfirmBackfill(event) {
    event.preventDefault();
    if (!customer) {
      return;
    }
    setBackfillError('');

    const throughMonth =
      missingRows.length > 0
        ? missingRows[missingRows.length - 1].month
        : undefined;

    const payload = throughMonth ? { throughMonth } : {};

    if (markEarlier) {
      const trimmed = backfillReason.trim();
      payload.markEarlierPaid = {
        beforeMonth,
        ...(trimmed ? { reason: trimmed } : {})
      };
    }

    setBackfilling(true);
    try {
      const res = await customerService.generateCustomerEmis(customer.id, payload);
      setBackfillOpen(false);
      setSelectedMonths([]);
      toast.success(
        `Created ${res.created} EMI row(s) (${res.paidCreated} paid, ${res.pendingCreated} pending).`
      );
      await loadCustomer({ silent: true });
      refreshAwaitingCount();
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Unable to create missing EMI rows.');
      setBackfillError(msg);
      toast.error(msg);
    } finally {
      setBackfilling(false);
    }
  }

  async function handleConfirmToggle() {
    if (!customer) {
      return;
    }
    setToggling(true);
    try {
      const nextActive = !customer.isActive;
      await customerService.updateCustomer(customer.id, {
        isActive: nextActive
      });
      await loadCustomer({ silent: true });
      refreshAwaitingCount();
      setToggleModalOpen(false);
      toast.success(nextActive ? 'Customer activated.' : 'Customer deactivated.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Unable to update customer status.'));
    } finally {
      setToggling(false);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-10 text-primary">
        <Spinner size="lg" label="Loading customer" />
      </div>
    );
  }

  if (errorMsg || !customer) {
    return (
      <EmptyState
        message={errorMsg || 'Customer not found.'}
        actionLabel="Back to customers"
        onAction={() => navigate('/admin/customers')}
      />
    );
  }

  const progress = customer.progress || {
    totalMonths: customer.durationMonths,
    paid: 0,
    failed: 0,
    pending: 0,
    upcoming: 0,
    missing: 0
  };
  const totalMonths = Math.max(1, progress.totalMonths || 1);
  const paidPct = (progress.paid / totalMonths) * 100;
  const failedPct = (progress.failed / totalMonths) * 100;
  const pendingPct = (progress.pending / totalMonths) * 100;
  const asOfStr = breakdown?.asOf || '';
  const needsUpdateCount = asOfStr
    ? schedule.filter(
        (r) =>
          r.state === 'created' &&
          r.status === 'pending' &&
          r.dueDate <= asOfStr
      ).length
    : 0;

  return (
    <div className="flex w-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="secondary"
          size="admin"
          onClick={() => navigate('/admin/customers')}
        >
          <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />
          <span>Back to customers</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <CustomerFloatingSidebar
          customer={customer}
          breakdown={breakdown}
          onEdit={() => navigate(`/admin/customers/${customer.id}/edit`)}
          onToggleActive={() => setToggleModalOpen(true)}
          onAdjustCharge={(item) =>
            setAdjustTarget({
              id: item.emiId,
              customerName: customer.name,
              loanNumber: customer.loanNumber,
              month: item.month,
              status: 'failed',
              adjustment: item.adjustment
            })
          }
          onViewBreakdown={(item) => setBreakdownTarget(item)}
        />

        <div className="flex min-w-0 flex-col gap-4 lg:order-1">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-semibold text-ink">
                  EMI schedule &amp; progress
                </h2>
                <p className="mt-1 text-[13px] text-text-muted">
                  Paid {progress.paid} of {progress.totalMonths} months,{' '}
                  {progress.failed} failed, {progress.pending} pending,{' '}
                  {progress.upcoming} upcoming
                  {progress.missing > 0 ? `, ${progress.missing} not created` : ''}
                </p>
              </div>
              {progress.missing > 0 && (
                <Button size="admin" onClick={openBackfillModal}>
                  <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
                  <span>Create missing EMI rows</span>
                </Button>
              )}
            </div>

            <div
              aria-label="Payment progress"
              className="mt-3 flex h-2 w-full overflow-hidden rounded-base bg-border"
            >
              {paidPct > 0 && (
                <div className="h-full bg-paid" style={{ width: `${paidPct}%` }} />
              )}
              {failedPct > 0 && (
                <div className="h-full bg-failed" style={{ width: `${failedPct}%` }} />
              )}
              {pendingPct > 0 && (
                <div className="h-full bg-pending" style={{ width: `${pendingPct}%` }} />
              )}
            </div>

            {needsUpdateCount > 0 && (
              <p className="mt-3 rounded-base border border-pending bg-pending-bg px-3 py-2 text-[13px] text-pending">
                {needsUpdateCount === 1
                  ? '1 month needs a status update'
                  : `${needsUpdateCount} months need a status update`}
              </p>
            )}

            {schedule.length > 0 ? (
              <div className="mt-4 overflow-hidden rounded-base border border-border bg-surface">
                <div
                  className={[
                    'sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2.5',
                    selectedMonths.length > 0 ? 'bg-primary-soft' : 'bg-bg'
                  ].join(' ')}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <label
                      className={[
                        'inline-flex min-h-[36px] items-center gap-2 text-[13px] font-medium text-ink',
                        selectableMonths.length > 0
                          ? 'cursor-pointer'
                          : 'cursor-not-allowed opacity-60'
                      ].join(' ')}
                    >
                      <input
                        type="checkbox"
                        aria-label="Select all unpaid months"
                        checked={allEligibleSelected}
                        disabled={selectableMonths.length === 0 || bulkUpdating}
                        onChange={toggleSelectAllEligible}
                        className="h-4 w-4 rounded border-border-strong text-primary"
                      />
                      <span>
                        {selectableMonths.length > 0
                          ? `Select all unpaid (${selectableMonths.length})`
                          : 'No unpaid months to select'}
                      </span>
                    </label>
                    {selectedMonths.length > 0 && (
                      <>
                        <span className="rounded-base bg-surface px-2 py-0.5 text-[12px] font-semibold text-primary">
                          {selectedMonths.length} selected
                        </span>
                        <Button
                          variant="ghost"
                          size="admin"
                          disabled={bulkUpdating}
                          onClick={() => {
                            setSelectedMonths([]);
                            lastClickedMonthRef.current = null;
                          }}
                        >
                          Clear
                        </Button>
                      </>
                    )}
                  </div>

                  {selectedMonths.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="admin"
                        variant="primary"
                        loading={bulkUpdating}
                        onClick={() => handleQuickBulkStatus('paid')}
                      >
                        Mark Paid
                      </Button>
                      <Button
                        size="admin"
                        variant="danger"
                        loading={bulkUpdating}
                        onClick={() => handleQuickBulkStatus('failed')}
                      >
                        Mark Failed
                      </Button>
                      <Button
                        size="admin"
                        variant="secondary"
                        loading={bulkUpdating}
                        onClick={() => handleQuickBulkStatus('pending')}
                      >
                        Mark Pending
                      </Button>
                    </div>
                  ) : (
                    <span className="hidden text-[12px] text-text-muted sm:inline">
                      Click any unpaid row to select (Paid &amp; Upcoming locked)
                    </span>
                  )}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse text-left text-[13px]">
                    <thead className="border-b border-border bg-bg text-[12px] font-medium text-text-muted">
                      <tr>
                        <th className="w-11 px-3 py-2.5">
                          <span className="sr-only">Select</span>
                        </th>
                        <th className="py-2.5 pr-3">Month</th>
                        <th className="py-2.5 pr-3">Due date</th>
                        <th className="py-2.5 pr-3 text-right">EMI</th>
                        <th className="py-2.5 pr-3">Status</th>
                        <th className="py-2.5 pr-3">Paid</th>
                        <th className="py-2.5 pr-4 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {schedule.map((row) => {
                        const selectable = isRowSelectable(row);
                        const selected = selectedSet.has(row.month);
                        const failedInfo =
                          row.state === 'created' && row.status === 'failed'
                            ? breakdownByEmiId.get(row.emiId)
                            : null;
                        return (
                          <tr
                            key={row.month}
                            onClick={
                              selectable
                                ? (event) => toggleMonth(row.month, event)
                                : undefined
                            }
                            className={[
                              'transition-colors duration-100',
                              selectable ? 'cursor-pointer hover:bg-bg' : 'opacity-70',
                              selected ? 'bg-primary-soft hover:bg-primary-soft' : ''
                            ].join(' ')}
                          >
                            <td
                              className="py-2 pr-2"
                              onClick={(event) => event.stopPropagation()}
                            >
                              <div className="flex min-h-[44px] items-center justify-center">
                                {selectable ? (
                                  <input
                                    type="checkbox"
                                    aria-label={`Select ${formatMonth(row.month)}`}
                                    checked={selected}
                                    onChange={(event) =>
                                      toggleMonth(row.month, event.nativeEvent)
                                    }
                                    className="h-4 w-4 cursor-pointer rounded border-border-strong text-primary"
                                  />
                                ) : (
                                  <span
                                    aria-hidden="true"
                                    className="text-[12px] text-text-muted"
                                  >
                                    -
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 pr-3 align-middle font-medium text-ink">
                              {formatMonth(row.month)}
                            </td>
                            <td className="py-2.5 pr-3 align-middle whitespace-nowrap text-text-muted">
                              {formatDate(row.dueDate)}
                            </td>
                            <td className="py-2.5 pr-3 align-middle text-right font-mono tabular-nums text-ink">
                              {formatPaise(row.emi)}
                            </td>
                            <td className="py-2.5 pr-3 align-middle">
                              <div className="flex flex-col items-start gap-0.5">
                                <StatusCell row={row} />
                                {row.state === 'created' &&
                                  row.status === 'pending' &&
                                  asOfStr &&
                                  row.dueDate <= asOfStr && (
                                    <span className="text-[11px] font-medium text-pending">
                                      Needs update
                                    </span>
                                  )}
                                {failedInfo && (
                                  <button
                                    type="button"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      setBreakdownTarget(failedInfo);
                                    }}
                                    className="text-left text-[11px] font-medium text-failed hover:underline"
                                  >
                                    {failedInfo.lateDays}d late · Total{' '}
                                    {formatPaise(failedInfo.total)}
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 pr-3 align-middle">
                              <PaidDetails row={row} />
                            </td>
                            <td
                              className="py-2.5 pr-4 text-center align-middle"
                              onClick={(event) => event.stopPropagation()}
                            >
                              {(row.state === 'created' || row.state === 'missing') && (
                                <div className="inline-flex flex-wrap items-center justify-center gap-2">
                                  {failedInfo && (
                                    <Button
                                      variant="secondary"
                                      size="admin"
                                      onClick={() => setBreakdownTarget(failedInfo)}
                                    >
                                      Details
                                    </Button>
                                  )}
                                  <Button
                                    variant="secondary"
                                    size="admin"
                                    onClick={() =>
                                      setStatusTarget({
                                        id: row.emiId,
                                        customerId: customer.id,
                                        customerName: customer.name,
                                        loanNumber: customer.loanNumber,
                                        month: row.month,
                                        emi: row.emi,
                                        status: row.status,
                                        paidVia: row.paidVia
                                      })
                                    }
                                  >
                                    Change status
                                  </Button>
                                  {row.state === 'created' && row.status !== 'paid' && (
                                    <Button
                                      variant="secondary"
                                      size="admin"
                                      onClick={() =>
                                        setAdjustTarget({
                                          id: row.emiId,
                                          customerName: customer.name,
                                          loanNumber: customer.loanNumber,
                                          month: row.month,
                                          status: row.status,
                                          adjustment: row.adjustment
                                        })
                                      }
                                    >
                                      Adjust charge
                                    </Button>
                                  )}
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col gap-3 p-3 md:hidden">
                  {schedule.map((row) => {
                    const selectable = isRowSelectable(row);
                    const selected = selectedSet.has(row.month);
                    const failedInfo =
                      row.state === 'created' && row.status === 'failed'
                        ? breakdownByEmiId.get(row.emiId)
                        : null;
                    return (
                      <div
                        key={row.month}
                        onClick={
                          selectable
                            ? (event) => toggleMonth(row.month, event)
                            : undefined
                        }
                        className={[
                          'rounded-base border p-3 text-[13px] transition-colors',
                          selected
                            ? 'border-primary bg-primary-soft'
                            : 'border-border bg-bg',
                          selectable ? 'cursor-pointer' : 'opacity-70'
                        ].join(' ')}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {selectable && (
                              <span
                                className="inline-flex h-11 w-11 -ml-2 items-center justify-center"
                                onClick={(event) => event.stopPropagation()}
                              >
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${formatMonth(row.month)}`}
                                  checked={selected}
                                  onChange={(event) =>
                                    toggleMonth(row.month, event.nativeEvent)
                                  }
                                  className="h-4 w-4 cursor-pointer rounded border-border-strong text-primary"
                                />
                              </span>
                            )}
                            <span className="font-semibold text-ink">
                              {formatMonth(row.month)}
                            </span>
                          </div>
                          <div className="flex flex-col items-end gap-0.5">
                            <StatusCell row={row} />
                            {row.state === 'created' &&
                              row.status === 'pending' &&
                              asOfStr &&
                              row.dueDate <= asOfStr && (
                                <span className="text-[11px] font-medium text-pending">
                                  Needs update
                                </span>
                              )}
                          </div>
                        </div>
                        <dl className="mt-2 flex flex-col gap-1">
                          <div className="flex justify-between gap-2">
                            <dt className="text-text-muted">Due date</dt>
                            <dd className="text-ink">{formatDate(row.dueDate)}</dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-text-muted">EMI</dt>
                            <dd className="font-mono tabular-nums text-ink">
                              {formatPaise(row.emi)}
                            </dd>
                          </div>
                          {row.status === 'paid' && (
                            <div className="flex justify-between gap-2">
                              <dt className="text-text-muted">Paid</dt>
                              <dd className="text-right">
                                <PaidDetails row={row} />
                              </dd>
                            </div>
                          )}
                          {failedInfo && (
                            <div className="flex justify-between gap-2">
                              <dt className="text-text-muted">Total due</dt>
                              <dd className="font-mono font-medium tabular-nums text-failed">
                                {formatPaise(failedInfo.total)} ({failedInfo.lateDays}d late)
                              </dd>
                            </div>
                          )}
                        </dl>
                        {(row.state === 'created' || row.state === 'missing') && (
                          <div
                            className="mt-3 flex flex-wrap gap-2 border-t border-border pt-2.5"
                            onClick={(event) => event.stopPropagation()}
                          >
                            {failedInfo && (
                              <Button
                                variant="secondary"
                                size="admin"
                                onClick={() => setBreakdownTarget(failedInfo)}
                              >
                                Details
                              </Button>
                            )}
                            <Button
                              variant="secondary"
                              size="admin"
                              onClick={() =>
                                setStatusTarget({
                                  id: row.emiId,
                                  customerId: customer.id,
                                  customerName: customer.name,
                                  loanNumber: customer.loanNumber,
                                  month: row.month,
                                  emi: row.emi,
                                  status: row.status,
                                  paidVia: row.paidVia
                                })
                              }
                            >
                              Change status
                            </Button>
                            {row.state === 'created' && row.status !== 'paid' && (
                              <Button
                                variant="secondary"
                                size="admin"
                                onClick={() =>
                                  setAdjustTarget({
                                    id: row.emiId,
                                    customerName: customer.name,
                                    loanNumber: customer.loanNumber,
                                    month: row.month,
                                    status: row.status,
                                    adjustment: row.adjustment
                                  })
                                }
                              >
                                Adjust charge
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="mt-4 text-[13px] text-text-muted">No scheduled EMIs.</p>
            )}
          </Card>
        </div>
      </div>

      <ChangeStatusModal
        open={Boolean(statusTarget)}
        emi={statusTarget}
        onClose={() => setStatusTarget(null)}
        onSaved={() => {
          setSelectedMonths([]);
          loadCustomer({ silent: true });
          refreshAwaitingCount();
        }}
      />

      <AdjustChargeModal
        open={Boolean(adjustTarget)}
        emi={adjustTarget}
        onClose={() => setAdjustTarget(null)}
        onSaved={() => loadCustomer({ silent: true })}
      />

      <FailedBreakdownModal
        open={Boolean(breakdownTarget)}
        item={breakdownTarget}
        customerName={customer.name}
        loanNumber={customer.loanNumber}
        asOf={breakdown?.asOf}
        onClose={() => setBreakdownTarget(null)}
        onAdjustCharge={(item) =>
          setAdjustTarget({
            id: item.emiId,
            customerName: customer.name,
            loanNumber: customer.loanNumber,
            month: item.month,
            status: 'failed',
            adjustment: item.adjustment
          })
        }
      />

      <CustomerBulkStatusModal
        open={Boolean(bulkReasonTarget)}
        targetStatus={bulkReasonTarget}
        selectedCount={selectedMonths.length}
        hasMissing={selectedRows.some((row) => row.state === 'missing')}
        hasPaid={selectedRows.some(
          (row) => row.state === 'created' && row.status === 'paid'
        )}
        emiAmount={customer.emiAmount}
        reason={bulkReason}
        error={bulkReasonError}
        submitting={bulkUpdating}
        onReasonChange={setBulkReason}
        onClose={() => {
          setBulkReasonTarget('');
          setBulkReason('');
          setBulkReasonError('');
        }}
        onSubmit={handleBulkReasonSubmit}
      />

      <Modal
        open={backfillOpen}
        onClose={() => setBackfillOpen(false)}
        title="Create missing EMI rows"
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={backfilling}
              onClick={() => setBackfillOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="backfill-emis-form"
              size="admin"
              loading={backfilling}
            >
              Create rows
            </Button>
          </>
        }
      >
        <form
          id="backfill-emis-form"
          onSubmit={handleConfirmBackfill}
          className="flex flex-col gap-4"
        >
          {missingRows.length > 0 && (
            <p className="text-[14px] text-ink">
              Create {missingRows.length} missing EMI row(s) from{' '}
              <strong>{formatMonth(missingRows[0].month)}</strong> to{' '}
              <strong>{formatMonth(missingRows[missingRows.length - 1].month)}</strong>.
              Existing rows are untouched.
            </p>
          )}
          <p className="text-[12px] text-text-muted">
            Rows use the customer&apos;s current EMI amount ({formatPaise(customer.emiAmount)}).
            Check it matches the old months.
          </p>

          <label className="inline-flex cursor-pointer items-center gap-2 text-[14px] text-ink">
            <input
              type="checkbox"
              checked={markEarlier}
              onChange={(e) => setMarkEarlier(e.target.checked)}
              className="h-4 w-4 rounded border-border-strong text-primary"
            />
            <span>Some earlier months were already paid before this app</span>
          </label>

          {markEarlier && (
            <>
              <Select
                label="Mark months before ... as paid"
                size="admin"
                value={beforeMonth}
                onChange={(e) => setBeforeMonth(e.target.value)}
                options={eligibleBeforeOptions}
              />
              <Input
                label="Reason (optional)"
                size="admin"
                hint="Optional note for the activity log"
                value={backfillReason}
                onChange={(e) => setBackfillReason(e.target.value)}
              />
            </>
          )}

          {backfillError && <p className="text-[12px] text-failed">{backfillError}</p>}
        </form>
      </Modal>

      <Modal
        open={toggleModalOpen}
        onClose={() => setToggleModalOpen(false)}
        title={customer.isActive ? 'Deactivate customer' : 'Activate customer'}
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={toggling}
              onClick={() => setToggleModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant={customer.isActive ? 'danger-filled' : 'primary'}
              size="admin"
              loading={toggling}
              onClick={handleConfirmToggle}
            >
              {customer.isActive ? 'Deactivate' : 'Activate'}
            </Button>
          </>
        }
      >
        <p className="text-[14px] text-ink">
          {customer.isActive
            ? `Deactivate ${customer.name} (${customer.loanNumber})? An inactive customer cannot use the payment page.`
            : `Activate ${customer.name} (${customer.loanNumber})?`}
        </p>
      </Modal>
    </div>
  );
}
