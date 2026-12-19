import { useEffect, useState } from 'react';
import { Button, Input, Modal, Select, useToast } from '../../../shared/components/ui/index.js';
import { paiseToRupeesInput, rupeesToPaise } from '../../../shared/utils/money.js';
import { getApiErrorMessage } from '../../services/authService.js';
import * as chargeService from '../../services/chargeService.js';

export function AdjustChargeModal({ open, emi, onClose, onSaved }) {
  const toast = useToast();

  const [type, setType] = useState('add');
  const [amountRupees, setAmountRupees] = useState('');
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    if (!open || !emi) {
      return;
    }
    const existing = emi.adjustment;
    setType(existing?.type || 'add');
    setAmountRupees(
      existing?.amount ? paiseToRupeesInput(existing.amount) : ''
    );
    setReason('');
    setErrorMsg('');
  }, [open, emi]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!emi) {
      return;
    }
    setErrorMsg('');

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      setErrorMsg('Reason must be at least 5 characters.');
      return;
    }

    const payload = {
      emiId: emi.id,
      type,
      reason: trimmedReason
    };

    if (type !== 'waive_all') {
      const paise = rupeesToPaise(amountRupees);
      if (paise === null || paise > 100_000_000) {
        setErrorMsg('Enter a valid positive rupee amount (up to Rs 10,00,000).');
        return;
      }
      payload.amount = paise;
    }

    setSaving(true);
    try {
      await chargeService.adjustCharge(payload);
      toast.success('Charge adjustment saved.');
      onSaved();
      onClose();
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Unable to save charge adjustment.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove() {
    if (!emi) {
      return;
    }
    setErrorMsg('');
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 5) {
      setErrorMsg('Enter a reason (at least 5 characters) to remove the adjustment.');
      return;
    }

    setRemoving(true);
    try {
      await chargeService.removeAdjustment({
        emiId: emi.id,
        reason: trimmedReason
      });
      toast.success('Charge adjustment removed.');
      onSaved();
      onClose();
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Unable to remove adjustment.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setRemoving(false);
    }
  }

  const busy = saving || removing;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Adjust late charge"
      footer={
        <>
          {emi?.adjustment && (
            <Button
              type="button"
              variant="danger"
              size="admin"
              disabled={busy}
              loading={removing}
              onClick={handleRemove}
            >
              Remove adjustment
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            size="admin"
            disabled={busy}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="adjust-charge-form"
            size="admin"
            disabled={busy}
            loading={saving}
          >
            Save adjustment
          </Button>
        </>
      }
    >
      <form id="adjust-charge-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
        {emi && (
          <div className="rounded-base border border-border bg-bg px-3 py-2 text-[13px] text-ink">
            <p className="font-medium">
              {emi.customerName} ({emi.loanNumber})
            </p>
            {emi.status === 'pending' && (
              <p className="mt-1 text-[12px] text-text-muted">
                Applies if this EMI is marked failed.
              </p>
            )}
          </div>
        )}

        <Select
          label="Adjustment type"
          size="admin"
          value={type}
          onChange={(e) => setType(e.target.value)}
          options={[
            { value: 'add', label: 'Add charge' },
            { value: 'waive', label: 'Waive amount' },
            { value: 'waive_all', label: 'Waive all charges' }
          ]}
        />

        {type === 'waive' && (
          <p className="text-[12px] text-text-muted">
            Charges grow daily. A waived amount covers only the charge at the time of waiving. Use
            Waive all charges to remove it permanently.
          </p>
        )}

        {type !== 'waive_all' && (
          <Input
            label="Amount (Rs)"
            type="text"
            inputMode="decimal"
            size="admin"
            required
            hint="Up to 2 decimals (e.g. 300 or 300.00)"
            value={amountRupees}
            onChange={(e) => setAmountRupees(e.target.value)}
          />
        )}

        <Input
          label="Reason"
          size="admin"
          required
          hint="Minimum 5 characters"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />

        {errorMsg && <p className="text-[12px] text-failed">{errorMsg}</p>}
      </form>
    </Modal>
  );
}
