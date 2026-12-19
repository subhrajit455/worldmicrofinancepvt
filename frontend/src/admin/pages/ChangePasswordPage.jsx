import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { Button, Card, Input, useToast } from '../../shared/components/ui/index.js';
import * as authService from '../services/authService.js';
import { useAuthStore } from '../store/authStore.js';

export default function ChangePasswordPage() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const navigate = useNavigate();
  const toast = useToast();
  const mustChangePassword = useAuthStore((s) => s.mustChangePassword);
  const setSession = useAuthStore((s) => s.setSession);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrorMsg('');

    if (newPassword !== confirmPassword) {
      setErrorMsg('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await authService.changePassword({
        currentPassword,
        newPassword
      });
      setSession({
        user: data.user,
        mustChangePassword: data.mustChangePassword
      });
      toast.success('Password updated successfully.');
      navigate('/admin/customers', { replace: true });
    } catch (err) {
      const msg = authService.getApiErrorMessage(err, 'Unable to change password.');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-[440px]">
      <Card>
        <h2 className="text-[16px] font-semibold text-ink">Change password</h2>
        <p className="mt-1 text-[14px] text-text-muted">
          {mustChangePassword
            ? 'You must change your temporary password before accessing the admin portal.'
            : 'Choose a new password with at least 10 characters, including a letter and a number.'}
        </p>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-base border border-failed bg-failed-bg px-3 py-2.5 text-[13px] text-failed"
          >
            <AlertCircle size={18} strokeWidth={1.5} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-4">
          <Input
            label="Current password"
            type="password"
            size="admin"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <Input
            label="New password"
            type="password"
            size="admin"
            autoComplete="new-password"
            hint="10 to 72 characters, at least one letter and one number"
            required
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <Input
            label="Confirm new password"
            type="password"
            size="admin"
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          <Button type="submit" size="admin" loading={submitting}>
            Update password
          </Button>
        </form>
      </Card>
    </div>
  );
}
