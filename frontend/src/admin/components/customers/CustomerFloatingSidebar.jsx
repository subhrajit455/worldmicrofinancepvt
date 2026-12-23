import { Button, Card } from '../../../shared/components/ui/index.js';
import { formatDate, formatMonth } from '../../../shared/utils/dates.js';
import { formatPaise } from '../../../shared/utils/money.js';
import { CopyLoanNumber } from './CopyLoanNumber.jsx';
import { CustomerStatusBadge } from './CustomerStatusBadge.jsx';

export function CustomerFloatingSidebar({
  customer,
  breakdown,
  onEdit,
  onToggleActive,
  onAdjustCharge,
  onViewBreakdown
}) {
  return (
    <aside className="flex flex-col gap-4 lg:sticky lg:top-[4.5rem] lg:order-2 lg:max-h-[calc(100vh-5.5rem)] lg:overflow-y-auto">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-3">
          <div className="min-w-0">
            <h2 className="truncate text-[17px] font-semibold text-ink">
              {customer.name}
            </h2>
            <div className="mt-0.5">
              <CopyLoanNumber
                loanNumber={customer.loanNumber}
                className="text-[13px] text-text-muted"
              />
            </div>
          </div>
          <CustomerStatusBadge
            status={customer.loanStatus}
            isActive={customer.isActive}
          />
        </div>
        {customer.loanStatus === 'closed' && (
          <p className="mt-2 text-[12px] text-text-muted">
            Loan period completed — all {customer.durationMonths} EMIs paid.
          </p>
        )}

        <dl className="mt-3 grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-2">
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
            <dd className="mt-0.5 font-mono font-medium tabular-nums text-ink">
              {formatPaise(customer.emiAmount)}
            </dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">EMI due day</dt>
            <dd className="mt-0.5 text-ink">Day {customer.emiDueDay} of month</dd>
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

        <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
          <Button variant="secondary" size="admin" onClick={onEdit}>
            Edit
          </Button>
          <Button
            variant={customer.isActive ? 'danger' : 'primary'}
            size="admin"
            onClick={onToggleActive}
          >
            {customer.isActive ? 'Deactivate' : 'Activate'}
          </Button>
        </div>
      </Card>

      <Card>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">Current dues</h2>
            <p className="mt-0.5 text-[12px] text-text-muted">
              {breakdown?.asOf ? `As of ${formatDate(breakdown.asOf)} (IST)` : ''}
            </p>
          </div>
          <p className="font-mono text-[17px] font-semibold tabular-nums text-ink">
            {formatPaise(breakdown?.totals?.total || 0)}
          </p>
        </div>
        {breakdown?.items?.length ? (
          <div className="mt-3 flex flex-col gap-2">
            {breakdown.items.map((item) => (
              <div
                key={item.emiId}
                onClick={() => onViewBreakdown && onViewBreakdown(item)}
                className="flex cursor-pointer flex-col gap-2 rounded-base border border-border px-3 py-2.5 transition-colors duration-150 hover:border-border-strong hover:bg-bg"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[13px] font-medium text-ink">
                      {formatMonth(item.month)}
                    </p>
                    <p className="text-[12px] text-text-muted">
                      Due {formatDate(item.dueDate)} · {item.lateDays} late days
                    </p>
                  </div>
                  <span className="font-mono text-[14px] font-semibold tabular-nums text-failed">
                    {formatPaise(item.total)}
                  </span>
                </div>
                <p className="font-mono text-[11px] text-text-muted">
                  EMI {formatPaise(item.emi)} + Charges {formatPaise(item.charges)} + GST{' '}
                  {formatPaise(item.gst)}
                </p>
                <div
                  className="flex flex-wrap items-center gap-2 pt-0.5"
                  onClick={(event) => event.stopPropagation()}
                >
                  <Button
                    variant="secondary"
                    size="admin"
                    onClick={() => onViewBreakdown && onViewBreakdown(item)}
                  >
                    Details
                  </Button>
                  <Button
                    variant="secondary"
                    size="admin"
                    onClick={() => onAdjustCharge(item)}
                  >
                    Adjust charge
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-[13px] text-text-muted">No failed EMIs.</p>
        )}
      </Card>
    </aside>
  );
}
