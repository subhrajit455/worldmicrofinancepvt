import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  Spinner,
  useToast
} from '../../shared/components/ui/index.js';
import { paiseToRupeesInput, rupeesToPaise } from '../../shared/utils/money.js';
import { getApiErrorMessage } from '../services/authService.js';
import * as customerService from '../services/customerService.js';
import { useAwaitingCountStore } from '../store/awaitingCountStore.js';

const INITIAL_FORM = {
  name: '',
  phone: '',
  email: '',
  loanNumber: '',
  loanStartDate: '',
  durationMonths: '',
  emiAmountRupees: '',
  emiDueDay: '',
  isActive: 'true'
};

export default function CustomerFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const refreshAwaitingCount = useAwaitingCountStore((s) => s.refreshCount);

  const [form, setForm] = useState(INITIAL_FORM);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isEdit) {
      return;
    }

    let cancelled = false;
    async function load() {
      setLoading(true);
      setLoadError('');
      try {
        const customer = await customerService.getCustomer(id);
        if (cancelled) {
          return;
        }
        setForm({
          name: customer.name || '',
          phone: customer.phone || '',
          email: customer.email || '',
          loanNumber: customer.loanNumber || '',
          loanStartDate: customer.loanStartDate || '',
          durationMonths: String(customer.durationMonths || ''),
          emiAmountRupees: paiseToRupeesInput(customer.emiAmount),
          emiDueDay: String(customer.emiDueDay || ''),
          isActive: customer.isActive === false ? 'false' : 'true'
        });
      } catch (err) {
        if (cancelled) {
          return;
        }
        const msg = getApiErrorMessage(err, 'Unable to load customer.');
        setLoadError(msg);
        toast.error(msg);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [id, isEdit, toast]);

  function validateForm() {
    const next = {};

    if (!form.name.trim() || form.name.trim().length < 2) {
      next.name = 'Name must be at least 2 characters.';
    }
    if (!form.phone.trim()) {
      next.phone = 'Phone number is required.';
    }
    if (!isEdit && (!form.loanNumber.trim() || form.loanNumber.trim().length < 4)) {
      next.loanNumber = 'Loan number must be 4 to 30 characters.';
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.loanStartDate.trim())) {
      next.loanStartDate = 'Select a valid loan start date.';
    }

    const duration = Number.parseInt(form.durationMonths, 10);
    if (!Number.isInteger(duration) || duration < 1 || duration > 120) {
      next.durationMonths = 'Duration must be between 1 and 120 months.';
    }

    const paise = rupeesToPaise(form.emiAmountRupees);
    if (paise === null) {
      next.emiAmountRupees = 'Enter a valid positive rupee amount (up to 2 decimals).';
    }

    const dueDay = Number.parseInt(form.emiDueDay, 10);
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) {
      next.emiDueDay = 'Due day must be between 1 and 28.';
    }

    setErrors(next);
    return Object.keys(next).length === 0 ? paise : null;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const emiAmountPaise = validateForm();
    if (emiAmountPaise === null) {
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: form.name,
        phone: form.phone,
        loanStartDate: form.loanStartDate,
        durationMonths: Number.parseInt(form.durationMonths, 10),
        emiAmount: emiAmountPaise,
        emiDueDay: Number.parseInt(form.emiDueDay, 10)
      };
      if (form.email.trim()) {
        payload.email = form.email;
      }

      if (isEdit) {
        payload.isActive = form.isActive === 'true';
        await customerService.updateCustomer(id, payload);
        refreshAwaitingCount();
        toast.success('Customer updated.');
        navigate(`/admin/customers/${id}`, { replace: true });
      } else {
        payload.loanNumber = form.loanNumber;
        const created = await customerService.createCustomer(payload);
        toast.success('Customer created.');
        navigate(`/admin/customers/${created.id}`, { replace: true });
      }
    } catch (err) {
      const details = err?.response?.data?.error?.details;
      if (Array.isArray(details)) {
        const fieldErrors = {};
        for (const detail of details) {
          const key = detail.field === 'emiAmount' ? 'emiAmountRupees' : detail.field;
          fieldErrors[key] = detail.message;
        }
        setErrors(fieldErrors);
      }
      toast.error(getApiErrorMessage(err, 'Unable to save customer.'));
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-10 text-primary">
        <Spinner size="lg" label="Loading customer" />
      </div>
    );
  }

  if (loadError) {
    return (
      <EmptyState
        message={loadError}
        actionLabel="Back to customers"
        onAction={() => navigate('/admin/customers')}
      />
    );
  }

  return (
    <div className="mx-auto max-w-[760px]">
      <Card>
        <h2 className="text-[16px] font-semibold text-ink">
          {isEdit ? 'Edit customer' : 'Add customer'}
        </h2>
        <p className="mt-1 text-[14px] text-text-muted">
          {isEdit
            ? 'Loan number is locked after creation. EMI amount changes affect only rows created later.'
            : 'Enter the customer loan details. EMI amount is entered in rupees.'}
        </p>

        <form onSubmit={handleSubmit} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input
            label="Customer name"
            size="admin"
            required
            error={errors.name}
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          />
          <Input
            label="Mobile number"
            size="admin"
            required
            hint="10 digits (spaces, dashes, +91 or 0 accepted)"
            error={errors.phone}
            value={form.phone}
            onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
          />
          <Input
            label="Email address (optional)"
            type="email"
            size="admin"
            error={errors.email}
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          />
          <Input
            label="Loan number"
            size="admin"
            required
            disabled={isEdit}
            error={errors.loanNumber}
            value={form.loanNumber}
            onChange={(e) => setForm((f) => ({ ...f, loanNumber: e.target.value }))}
          />
          <Input
            label="Loan start date"
            type="date"
            size="admin"
            required
            error={errors.loanStartDate}
            value={form.loanStartDate}
            onChange={(e) => setForm((f) => ({ ...f, loanStartDate: e.target.value }))}
          />
          <Input
            label="Duration (months)"
            type="number"
            min={1}
            max={120}
            size="admin"
            required
            error={errors.durationMonths}
            value={form.durationMonths}
            onChange={(e) => setForm((f) => ({ ...f, durationMonths: e.target.value }))}
          />
          <Input
            label="EMI amount (Rs)"
            type="text"
            inputMode="decimal"
            size="admin"
            required
            hint="Up to 2 decimal places (e.g. 5340 or 5340.50)"
            error={errors.emiAmountRupees}
            value={form.emiAmountRupees}
            onChange={(e) => setForm((f) => ({ ...f, emiAmountRupees: e.target.value }))}
          />
          <Input
            label="EMI due day (1 to 28)"
            type="number"
            min={1}
            max={28}
            size="admin"
            required
            error={errors.emiDueDay}
            value={form.emiDueDay}
            onChange={(e) => setForm((f) => ({ ...f, emiDueDay: e.target.value }))}
          />
          {isEdit && (
            <div className="md:col-span-2">
              <Select
                label="Status"
                size="admin"
                value={form.isActive}
                onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.value }))}
                options={[
                  { value: 'true', label: 'Active' },
                  { value: 'false', label: 'Inactive' }
                ]}
              />
              <p className="mt-1 text-[12px] text-text-muted">
                Inactive customers cannot use the payment page.
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2 pt-2 md:col-span-2">
            <Button type="submit" size="admin" loading={submitting}>
              {isEdit ? 'Save changes' : 'Create customer'}
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="admin"
              disabled={submitting}
              onClick={() =>
                navigate(isEdit ? `/admin/customers/${id}` : '/admin/customers')
              }
            >
              Cancel
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
