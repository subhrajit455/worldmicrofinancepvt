import { useCallback, useEffect, useState } from 'react';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  Spinner,
  useToast
} from '../../shared/components/ui/index.js';
import { getApiErrorMessage } from '../services/authService.js';
import * as activityLogService from '../services/activityLogService.js';

const PAGE_SIZE = 25;

function formatDateTime(iso) {
  if (!iso) {
    return '-';
  }
  const date = new Date(iso);
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

export default function ActivityLogPage() {
  const toast = useToast();

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({
    entity: '',
    action: '',
    from: '',
    to: ''
  });
  const [appliedFilters, setAppliedFilters] = useState({
    entity: '',
    action: '',
    from: '',
    to: ''
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const params = { page, limit: PAGE_SIZE };
      if (appliedFilters.entity) {
        params.entity = appliedFilters.entity;
      }
      if (appliedFilters.action) {
        params.action = appliedFilters.action;
      }
      if (appliedFilters.from) {
        params.from = appliedFilters.from;
      }
      if (appliedFilters.to) {
        params.to = appliedFilters.to;
      }
      const data = await activityLogService.listActivityLogs(params);
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Unable to load activity log.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [page, appliedFilters, toast]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  function handleApply(event) {
    event.preventDefault();
    setPage(1);
    setAppliedFilters({
      entity: filters.entity,
      action: filters.action.trim(),
      from: filters.from,
      to: filters.to
    });
  }

  function handleReset() {
    const empty = { entity: '', action: '', from: '', to: '' };
    setFilters(empty);
    setAppliedFilters(empty);
    setPage(1);
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <form onSubmit={handleApply} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <Select
            label="Entity"
            size="admin"
            value={filters.entity}
            onChange={(e) => setFilters((f) => ({ ...f, entity: e.target.value }))}
            options={[
              { value: '', label: 'All entities' },
              { value: 'auth', label: 'Auth' },
              { value: 'staff', label: 'Staff' },
              { value: 'customer', label: 'Customer' },
              { value: 'emi', label: 'EMI' },
              { value: 'charge_settings', label: 'Charge settings' },
              { value: 'payment', label: 'Payment' },
              { value: 'report', label: 'Report' }
            ]}
          />
          <Input
            label="Action"
            size="admin"
            value={filters.action}
            onChange={(e) => setFilters((f) => ({ ...f, action: e.target.value }))}
          />
          <Input
            label="From date"
            type="date"
            size="admin"
            value={filters.from}
            onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
          />
          <Input
            label="To date"
            type="date"
            size="admin"
            value={filters.to}
            onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}
          />
          <div className="flex gap-2">
            <Button type="submit" size="admin">
              Apply
            </Button>
            <Button type="button" variant="secondary" size="admin" onClick={handleReset}>
              Reset
            </Button>
          </div>
        </form>
      </Card>

      {loading && (
        <div className="flex justify-center py-10 text-primary">
          <Spinner size="lg" label="Loading activity log" />
        </div>
      )}

      {!loading && errorMsg && (
        <EmptyState message={errorMsg} actionLabel="Retry" onAction={loadLogs} />
      )}

      {!loading && !errorMsg && items.length === 0 && (
        <EmptyState
          message="No activity log entries match these filters."
          actionLabel="Reset filters"
          onAction={handleReset}
        />
      )}

      {!loading && !errorMsg && items.length > 0 && (
        <>
          <div className="hidden overflow-hidden rounded-base border border-border bg-surface md:block">
            <table className="w-full border-collapse text-left text-[14px]">
              <thead className="border-b border-border bg-bg text-[12px] font-medium text-text-muted">
                <tr>
                  <th className="px-4 py-2.5">Time</th>
                  <th className="px-4 py-2.5">Actor</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Entity</th>
                  <th className="px-4 py-2.5">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((entry) => (
                  <tr key={entry.id} className="h-10 hover:bg-bg">
                    <td className="whitespace-nowrap px-4 py-2 text-text-muted">
                      {formatDateTime(entry.createdAt)}
                    </td>
                    <td className="px-4 py-2 text-ink">
                      {entry.actor
                        ? `${entry.actor.name} (${entry.actor.role})`
                        : entry.action === 'emi.auto_generate'
                          ? 'System'
                          : 'Unknown user'}
                    </td>
                    <td className="px-4 py-2 font-mono text-[13px] text-ink">{entry.action}</td>
                    <td className="px-4 py-2 text-text-muted">{entry.entity}</td>
                    <td className="px-4 py-2 font-mono text-[13px] text-text-muted">
                      {entry.ip || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 md:hidden">
            {items.map((entry) => (
              <Card key={entry.id}>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-[13px] font-medium text-ink">
                    {entry.action}
                  </span>
                  <span className="text-[12px] text-text-muted">{entry.entity}</span>
                </div>
                <dl className="mt-2 flex flex-col gap-1.5 text-[13px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-text-muted">Actor</dt>
                    <dd className="text-right text-ink">
                      {entry.actor
                        ? `${entry.actor.name} (${entry.actor.role})`
                        : entry.action === 'emi.auto_generate'
                          ? 'System'
                          : 'Unknown user'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-text-muted">Time</dt>
                    <dd className="text-right text-ink">{formatDateTime(entry.createdAt)}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-text-muted">IP</dt>
                    <dd className="text-right font-mono text-ink">{entry.ip || '-'}</dd>
                  </div>
                </dl>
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
    </div>
  );
}
