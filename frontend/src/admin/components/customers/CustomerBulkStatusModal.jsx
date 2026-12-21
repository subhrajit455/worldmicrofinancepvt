import { Button, Input, Modal } from '../../../shared/components/ui/index.js';
import { formatPaise } from '../../../shared/utils/money.js';

const STATUS_LABELS = {
  paid: 'Paid',
  failed: 'Failed',
  pending: 'Pending'
};

export function CustomerBulkStatusModal({
  open,
  targetStatus,
  selectedCount,
  hasMissing,
  hasPaid,
  emiAmount,
  reason,
  error,
  submitting,
  onReasonChange,
  onClose,
  onSubmit
}) {
  const label = STATUS_LABELS[targetStatus] || targetStatus;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Mark ${selectedCount} month(s) as ${label}`}
      footer={
        <>
          <Button
            variant="secondary"
            size="admin"
            disabled={submitting}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="customer-bulk-status-form"
            size="admin"
            loading={submitting}
          >
            Update {selectedCount} month(s)
          </Button>
        </>
      }
    >
      <form
        id="customer-bulk-status-form"
        onSubmit={onSubmit}
        className="flex flex-col gap-3"
      >
        <p className="text-[13px] text-ink">
          {hasPaid
            ? `Changing a Paid EMI to ${label} requires a reason and clears its paid record.`
            : `All ${selectedCount} selected month(s) will be marked as ${label}.`}
        </p>
        {hasMissing && (
          <p className="text-[12px] text-text-muted">
            Selected months with no record yet will be created using the customer&apos;s
            current EMI amount ({formatPaise(emiAmount)}).
          </p>
        )}
        <Input
          label="Reason"
          size="admin"
          required
          hint="Minimum 5 characters"
          placeholder={
            targetStatus === 'paid'
              ? 'e.g. Paid at branch / bank transfer'
              : 'Explain why a Paid EMI is being changed'
          }
          value={reason}
          onChange={(e) => onReasonChange(e.target.value)}
        />
        {error && <p className="text-[12px] text-failed">{error}</p>}
      </form>
    </Modal>
  );
}
