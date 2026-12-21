import { useEffect, useState } from 'react';
import {
  Button,
  Input,
  Modal,
  Select,
  useToast
} from '../../../shared/components/ui/index.js';
import { formatMonth } from '../../../shared/utils/dates.js';
import { formatPaise } from '../../../shared/utils/money.js';
import { getApiErrorMessage } from '../../services/authService.js';
import * as customerService from '../../services/customerService.js';
import * as emiService from '../../services/emiService.js';

export function ChangeStatusModal({
  open,
  emi,
  initialStatus,
  onClose,
  onSaved
}) {
  const toast = useToast();

  const [nextStatus, setNextStatus] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const [statusError, setStatusError] = useState('');
  const [statusSaving, setStatusSaving] = useState(false);

  const isMissing = Boolean(emi && !emi.id);

  useEffect(() => {
    if (!open || !emi) {
      return;
    }
    if (initialStatus) {
      setNextStatus(initialStatus);
    } else if (!emi.id) {
      setNextStatus('');
    } else {
      setNextStatus(emi.status === 'failed' ? 'paid' : 'failed');
    }
    setStatusReason('');
    setStatusError('');
  }, [open, emi, initialStatus]);

  const requiresReason =
    emi && (nextStatus === 'paid' || emi.status === 'paid');

  async function handleStatusSubmit(event) {
    event.preventDefault();
    if (!emi) {
      return;
    }
    setStatusError('');

    if (!nextStatus) {
      setStatusError('Select a status to continue.');
      return;
    }

    const trimmedReason = statusReason.trim();
    if (requiresReason && trimmedReason.length < 5) {
      setStatusError('A reason (at least 5 characters) is required.');
      return;
    }

    const payload = {
      status: nextStatus,
      ...(trimmedReason ? { reason: trimmedReason } : {})
    };

    setStatusSaving(true);
    try {
      if (isMissing) {
        await customerService.updateCustomerMonthEmiStatus(
          emi.customerId,
          emi.month,
          payload
        );
      } else {
        await emiService.updateEmiStatus(emi.id, payload);
      }
      onClose();
      toast.success('EMI status updated.');
      onSaved();
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Unable to update EMI status.');
      setStatusError(msg);
      toast.error(msg);
    } finally {
      setStatusSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Change EMI status"
      footer={
        <>
          <Button
            variant="secondary"
            size="admin"
            disabled={statusSaving}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="change-emi-status-form"
            size="admin"
            disabled={!nextStatus}
            loading={statusSaving}
          >
            Save status
          </Button>
        </>
      }
    >
      <form
        id="change-emi-status-form"
        onSubmit={handleStatusSubmit}
        className="flex flex-col gap-4"
      >
        {emi && (
          <p className="text-[13px] text-text-muted">
            {emi.customerName} ({emi.loanNumber}) — {formatMonth(emi.month)}
          </p>
        )}
        {isMissing && (
          <p className="text-[12px] text-text-muted">
            This month has no record yet. It will be created with the customer&apos;s current EMI
            amount ({formatPaise(emi.emi)}).
          </p>
        )}
        <Select
          label="New status"
          size="admin"
          value={nextStatus}
          onChange={(e) => setNextStatus(e.target.value)}
          options={[
            ...(isMissing ? [{ value: '', label: 'Select status' }] : []),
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
  );
}
