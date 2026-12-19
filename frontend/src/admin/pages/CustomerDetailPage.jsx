import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  Card,
  EmptyState,
  Modal,
  Spinner,
  useToast
} from '../../shared/components/ui/index.js';
import { formatDate } from '../../shared/utils/dates.js';
import { formatPaise } from '../../shared/utils/money.js';
import { getApiErrorMessage } from '../services/authService.js';
import * as customerService from '../services/customerService.js';
import { AdjustChargeModal } from '../components/forms/AdjustChargeModal.jsx';

export default function CustomerDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [customer, setCustomer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [toggleModalOpen, setToggleModalOpen] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [breakdown, setBreakdown] = useState(null);
  const [adjustTarget, setAdjustTarget] = useState(null);

  const loadCustomer = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [data, dues] = await Promise.all([
        customerService.getCustomer(id),
        customerService.getCustomerBreakdown(id)
      ]);
      setCustomer(data);
      setBreakdown(dues);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Unable to load customer.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    loadCustomer();
  }, [loadCustomer]);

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
      await loadCustomer();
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

  return (
    <div className="mx-auto flex max-w-[760px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="secondary"
          size="admin"
          onClick={() => navigate('/admin/customers')}
        >
          Back to customers
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="admin"
            onClick={() => navigate(`/admin/customers/${customer.id}/edit`)}
          >
            Edit
          </Button>
          <Button
            variant={customer.isActive ? 'danger' : 'primary'}
            size="admin"
            onClick={() => setToggleModalOpen(true)}
          >
            {customer.isActive ? 'Deactivate' : 'Activate'}
          </Button>
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-4">
          <div>
            <h2 className="text-[18px] font-semibold text-ink">{customer.name}</h2>
            <p className="mt-0.5 font-mono text-[13px] text-text-muted">
              {customer.loanNumber}
            </p>
          </div>
          <span
            className={`inline-flex items-center rounded-base px-2.5 py-1 text-[12px] font-medium ${
              customer.isActive ? 'bg-paid-bg text-paid' : 'bg-failed-bg text-failed'
            }`}
          >
            {customer.isActive ? 'Active' : 'Inactive'}
          </span>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-4 text-[14px] sm:grid-cols-2">
          <div>
            <dt className="text-[12px] text-text-muted">Phone</dt>
            <dd className="mt-0.5 font-mono text-ink">{customer.phone}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">Email</dt>
            <dd className="mt-0.5 break-all text-ink">{customer.email || '-'}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">EMI amount</dt>
            <dd className="mt-0.5 font-mono tabular-nums font-medium text-ink">
              {formatPaise(customer.emiAmount)}
            </dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">EMI due day</dt>
            <dd className="mt-0.5 text-ink">Day {customer.emiDueDay} of each month</dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">Loan start date</dt>
            <dd className="mt-0.5 text-ink">{formatDate(customer.loanStartDate)}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">Duration</dt>
            <dd className="mt-0.5 text-ink">{customer.durationMonths} months</dd>
          </div>
        </dl>
      </Card>

      <Card>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">Current dues</h2>
            <p className="mt-1 text-[12px] text-text-muted">
              {breakdown?.asOf ? `Calculated as of ${formatDate(breakdown.asOf)} (IST)` : ''}
            </p>
          </div>
          <p className="font-mono text-[18px] font-semibold tabular-nums text-ink">
            {formatPaise(breakdown?.totals?.total || 0)}
          </p>
        </div>
        {breakdown?.items?.length ? (
          <div className="mt-4 flex flex-col gap-2">
            {breakdown.items.map((item) => (
              <div
                key={item.emiId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-base border border-border px-3 py-2"
              >
                <div>
                  <p className="text-[13px] font-medium text-ink">{item.month}</p>
                  <p className="text-[12px] text-text-muted">
                    Due {formatDate(item.dueDate)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[13px] font-medium text-ink">
                    {formatPaise(item.total)}
                  </span>
                  <Button
                    variant="secondary"
                    size="admin"
                    onClick={() =>
                      setAdjustTarget({
                        id: item.emiId,
                        customerName: customer.name,
                        loanNumber: customer.loanNumber,
                        status: 'failed',
                        adjustment: item.adjustment
                      })
                    }
                  >
                    Adjust charge
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-[13px] text-text-muted">No failed EMIs.</p>
        )}
      </Card>

      <Card>
        <h2 className="text-[16px] font-semibold text-ink">EMI history</h2>
        {customer.emis?.length ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="border-b border-border text-[12px] text-text-muted">
                <tr>
                  <th className="py-2 pr-3">Month</th>
                  <th className="py-2 pr-3">Due date</th>
                  <th className="py-2 pr-3 text-right">EMI</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {customer.emis.map((emi) => (
                  <tr key={emi.id}>
                    <td className="py-2 pr-3 font-mono text-ink">{emi.month}</td>
                    <td className="py-2 pr-3 text-text-muted">
                      {formatDate(emi.dueDate)}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono text-ink">
                      {formatPaise(emi.emi)}
                    </td>
                    <td className="py-2 pr-3 text-ink">{emi.status}</td>
                    <td className="py-2 text-right font-mono text-ink">
                      {emi.status === 'failed' ? formatPaise(emi.total) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-[13px] text-text-muted">No EMI history.</p>
        )}
      </Card>

      <AdjustChargeModal
        open={Boolean(adjustTarget)}
        emi={adjustTarget}
        onClose={() => setAdjustTarget(null)}
        onSaved={loadCustomer}
      />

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
