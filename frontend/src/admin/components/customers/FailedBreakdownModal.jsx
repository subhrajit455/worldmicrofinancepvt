import { Button, Modal } from '../../../shared/components/ui/index.js';
import { formatDate, formatMonth } from '../../../shared/utils/dates.js';
import { formatPaise } from '../../../shared/utils/money.js';

function adjustmentSummary(adjustment) {
  if (!adjustment || !adjustment.type) {
    return null;
  }
  if (adjustment.type === 'add') {
    return {
      label: 'Manual charge added',
      value: `+ ${formatPaise(adjustment.amount || 0)}`,
      reason: adjustment.reason
    };
  }
  if (adjustment.type === 'waive') {
    return {
      label: 'Late charge waived',
      value: `- ${formatPaise(adjustment.amount || 0)}`,
      reason: adjustment.reason
    };
  }
  if (adjustment.type === 'waive_all') {
    return {
      label: 'All late charges waived',
      value: 'Waived to Rs 0.00',
      reason: adjustment.reason
    };
  }
  return null;
}

export function FailedBreakdownModal({
  open,
  item,
  customerName,
  loanNumber,
  asOf,
  onClose,
  onAdjustCharge
}) {
  if (!item) {
    return (
      <Modal open={open} onClose={onClose} title="Failed EMI breakdown">
        <div />
      </Modal>
    );
  }

  const adj = adjustmentSummary(item.adjustment);
  const baseCharge = item.baseCharge ?? item.charges ?? 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Failed EMI breakdown"
      footer={
        <>
          <Button variant="secondary" size="admin" onClick={onClose}>
            Close
          </Button>
          {onAdjustCharge && (
            <Button
              size="admin"
              onClick={() => {
                onClose();
                onAdjustCharge(item);
              }}
            >
              Adjust charge
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-[13px] text-text-muted">
          {customerName} ({loanNumber}) — {formatMonth(item.month)}
        </p>

        <dl className="grid grid-cols-3 gap-2 rounded-base border border-border bg-bg p-3 text-[12px]">
          <div>
            <dt className="text-text-muted">Due date</dt>
            <dd className="mt-0.5 font-medium text-ink">{formatDate(item.dueDate)}</dd>
          </div>
          <div>
            <dt className="text-text-muted">Calculated as of</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {asOf ? `${formatDate(asOf)} (IST)` : '-'}
            </dd>
          </div>
          <div>
            <dt className="text-text-muted">Late days</dt>
            <dd className="mt-0.5 font-mono font-semibold tabular-nums text-failed">
              {item.lateDays} {item.lateDays === 1 ? 'day' : 'days'}
            </dd>
          </div>
        </dl>

        <div className="overflow-hidden rounded-base border border-border bg-surface">
          <dl className="divide-y divide-border text-[13px]">
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
              <dt className="text-text-muted">EMI amount</dt>
              <dd className="font-mono font-medium tabular-nums text-ink">
                {formatPaise(item.emi)}
              </dd>
            </div>

            {adj ? (
              <>
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <dt className="text-text-muted">Base late charge</dt>
                  <dd className="font-mono font-medium tabular-nums text-ink">
                    {formatPaise(baseCharge)}
                  </dd>
                </div>

                <div className="flex items-start justify-between gap-2 px-3.5 py-2.5">
                  <dt className="text-text-muted">
                    <span>{adj.label}</span>
                    {adj.reason && (
                      <span className="mt-0.5 block text-[11px] text-text-muted">
                        Reason: {adj.reason}
                      </span>
                    )}
                  </dt>
                  <dd className="shrink-0 font-mono text-[12px] font-medium tabular-nums text-ink">
                    {adj.value}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <dt className="text-text-muted">Net late charges</dt>
                  <dd className="font-mono font-medium tabular-nums text-ink">
                    {formatPaise(item.charges)}
                  </dd>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                <dt className="text-text-muted">Late charges</dt>
                <dd className="font-mono font-medium tabular-nums text-ink">
                  {formatPaise(item.charges)}
                </dd>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
              <dt className="text-text-muted">GST on charges</dt>
              <dd className="font-mono font-medium tabular-nums text-ink">
                {formatPaise(item.gst)}
              </dd>
            </div>

            <div className="flex items-center justify-between gap-2 bg-accent-soft px-3.5 py-3">
              <dt className="text-[14px] font-semibold text-ink">Total payable</dt>
              <dd className="font-mono text-[16px] font-semibold tabular-nums text-ink">
                {formatPaise(item.total)}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </Modal>
  );
}
