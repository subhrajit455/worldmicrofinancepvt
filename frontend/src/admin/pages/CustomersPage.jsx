import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Upload } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  Spinner,
  useToast
} from '../../shared/components/ui/index.js';
import { formatPaise } from '../../shared/utils/money.js';
import { getApiErrorMessage } from '../services/authService.js';
import * as customerService from '../services/customerService.js';

const PAGE_SIZE = 25;

function StatusPill({ isActive }) {
  return (
    <span
      className={`inline-flex items-center rounded-base px-2 py-0.5 text-[12px] font-medium ${
        isActive ? 'bg-paid-bg text-paid' : 'bg-failed-bg text-failed'
      }`}
    >
      {isActive ? 'Active' : 'Inactive'}
    </span>
  );
}

export default function CustomersPage() {
  const navigate = useNavigate();
  const toast = useToast();

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [isActiveFilter, setIsActiveFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const abortRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setDebouncedQ(searchInput.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const loadCustomers = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setErrorMsg('');
    try {
      const params = { page, limit: PAGE_SIZE };
      if (debouncedQ) {
        params.q = debouncedQ;
      }
      if (isActiveFilter !== '') {
        params.isActive = isActiveFilter;
      }
      const data = await customerService.listCustomers(params, {
        signal: controller.signal
      });
      if (abortRef.current !== controller) {
        return;
      }
      setItems(data.items);
      setTotal(data.total);
    } catch (err) {
      if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') {
        return;
      }
      if (abortRef.current !== controller) {
        return;
      }
      const msg = getApiErrorMessage(err, 'Unable to load customers.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [page, debouncedQ, isActiveFilter, toast]);

  useEffect(() => {
    loadCustomers();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadCustomers]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Input
                label="Search loan number, phone or name"
                size="admin"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
            <div className="w-full sm:w-40">
              <Select
                label="Status"
                size="admin"
                value={isActiveFilter}
                onChange={(e) => {
                  setPage(1);
                  setIsActiveFilter(e.target.value);
                }}
                options={[
                  { value: '', label: 'All' },
                  { value: 'true', label: 'Active' },
                  { value: 'false', label: 'Inactive' }
                ]}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              size="admin"
              onClick={() => navigate('/admin/customers/upload')}
            >
              <Upload size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>Upload customers</span>
            </Button>
            <Button size="admin" onClick={() => navigate('/admin/customers/new')}>
              <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>Add customer</span>
            </Button>
          </div>
        </div>
      </Card>

      {loading && (
        <div className="flex justify-center py-10 text-primary">
          <Spinner size="lg" label="Loading customers" />
        </div>
      )}

      {!loading && errorMsg && (
        <EmptyState message={errorMsg} actionLabel="Retry" onAction={loadCustomers} />
      )}

      {!loading && !errorMsg && items.length === 0 && (
        <EmptyState
          message={
            debouncedQ || isActiveFilter !== ''
              ? 'No customers match your filters.'
              : 'No customers added yet.'
          }
          actionLabel={
            debouncedQ || isActiveFilter !== '' ? 'Reset filters' : 'Add customer'
          }
          onAction={() => {
            if (debouncedQ || isActiveFilter !== '') {
              setSearchInput('');
              setDebouncedQ('');
              setIsActiveFilter('');
              setPage(1);
            } else {
              navigate('/admin/customers/new');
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
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Loan number</th>
                  <th className="px-4 py-2.5">Phone</th>
                  <th className="px-4 py-2.5 text-right">EMI</th>
                  <th className="px-4 py-2.5">Due day</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((customer) => (
                  <tr key={customer.id} className="h-10 hover:bg-bg">
                    <td className="px-4 py-2 font-medium text-ink">
                      <Link
                        to={`/admin/customers/${customer.id}`}
                        className="hover:text-primary hover:underline"
                      >
                        {customer.name}
                      </Link>
                    </td>
                    <td className="px-4 py-2 font-mono text-[13px] text-ink">
                      {customer.loanNumber}
                    </td>
                    <td className="px-4 py-2 font-mono text-[13px] text-text-muted">
                      {customer.phone}
                    </td>
                    <td className="px-4 py-2 text-right font-mono tabular-nums text-ink">
                      {formatPaise(customer.emiAmount)}
                    </td>
                    <td className="px-4 py-2 text-text-muted">Day {customer.emiDueDay}</td>
                    <td className="px-4 py-2">
                      <StatusPill isActive={customer.isActive} />
                    </td>
                    <td className="px-4 py-2 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="admin"
                          onClick={() => navigate(`/admin/customers/${customer.id}`)}
                        >
                          View
                        </Button>
                        <Button
                          variant="secondary"
                          size="admin"
                          onClick={() => navigate(`/admin/customers/${customer.id}/edit`)}
                        >
                          Edit
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col gap-3 md:hidden">
            {items.map((customer) => (
              <Card key={customer.id}>
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`/admin/customers/${customer.id}`}
                    className="min-w-0 truncate text-[14px] font-semibold text-ink hover:text-primary"
                  >
                    {customer.name}
                  </Link>
                  <StatusPill isActive={customer.isActive} />
                </div>
                <dl className="mt-3 flex flex-col gap-1.5 text-[13px]">
                  <div className="flex justify-between gap-2">
                    <dt className="text-text-muted">Loan number</dt>
                    <dd className="font-mono text-ink">{customer.loanNumber}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-text-muted">Phone</dt>
                    <dd className="font-mono text-ink">{customer.phone}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-text-muted">EMI amount</dt>
                    <dd className="font-mono tabular-nums text-ink">
                      {formatPaise(customer.emiAmount)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-text-muted">Due day</dt>
                    <dd className="text-ink">Day {customer.emiDueDay}</dd>
                  </div>
                </dl>
                <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
                  <Button
                    variant="secondary"
                    size="admin"
                    onClick={() => navigate(`/admin/customers/${customer.id}`)}
                  >
                    View
                  </Button>
                  <Button
                    variant="secondary"
                    size="admin"
                    onClick={() => navigate(`/admin/customers/${customer.id}/edit`)}
                  >
                    Edit
                  </Button>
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
    </div>
  );
}
