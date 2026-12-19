import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Button, Card, Input, Modal, useToast } from '../../shared/components/ui/index.js';
import { OtpCodeInput } from '../components/forms/OtpCodeInput.jsx';
import * as authService from '../services/authService.js';
import { useAuthStore } from '../store/authStore.js';

export default function AccountPage() {
  const user = useAuthStore((s) => s.user);
  const setSession = useAuthStore((s) => s.setSession);
  const toast = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdSaving, setPwdSaving] = useState(false);

  const [setupData, setSetupData] = useState(null);
  const [setupLoading, setSetupLoading] = useState(false);
  const [enableCode, setEnableCode] = useState('');
  const [enabling, setEnabling] = useState(false);

  const [disableModalOpen, setDisableModalOpen] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [disabling, setDisabling] = useState(false);

  async function handleChangePassword(event) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error('New password and confirmation do not match.');
      return;
    }

    setPwdSaving(true);
    try {
      const data = await authService.changePassword({
        currentPassword,
        newPassword
      });
      setSession({
        user: data.user,
        mustChangePassword: data.mustChangePassword
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password updated.');
    } catch (err) {
      toast.error(authService.getApiErrorMessage(err, 'Unable to change password.'));
    } finally {
      setPwdSaving(false);
    }
  }

  async function handleStartTwoFactorSetup() {
    setSetupLoading(true);
    try {
      const data = await authService.setupTwoFactor();
      setSetupData(data);
      setEnableCode('');
    } catch (err) {
      toast.error(authService.getApiErrorMessage(err, 'Unable to start 2FA setup.'));
    } finally {
      setSetupLoading(false);
    }
  }

  async function handleEnableTwoFactor(event) {
    event.preventDefault();
    if (enableCode.length !== 6) {
      toast.error('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setEnabling(true);
    try {
      await authService.enableTwoFactor({ code: enableCode });
      setSession({
        user: { ...user, twoFactorEnabled: true },
        mustChangePassword: false
      });
      setSetupData(null);
      setEnableCode('');
      toast.success('Two-factor authentication enabled.');
    } catch (err) {
      toast.error(authService.getApiErrorMessage(err, 'Invalid verification code.'));
    } finally {
      setEnabling(false);
    }
  }

  async function handleDisableTwoFactor(event) {
    event.preventDefault();
    if (disableCode.length !== 6) {
      toast.error('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setDisabling(true);
    try {
      await authService.disableTwoFactor({
        password: disablePassword,
        code: disableCode
      });
      setSession({
        user: { ...user, twoFactorEnabled: false },
        mustChangePassword: false
      });
      setDisableModalOpen(false);
      setDisablePassword('');
      setDisableCode('');
      toast.success('Two-factor authentication disabled.');
    } catch (err) {
      toast.error(authService.getApiErrorMessage(err, 'Unable to disable 2FA.'));
    } finally {
      setDisabling(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-[760px] flex-col gap-6">
      <Card>
        <h2 className="text-[16px] font-semibold text-ink">Profile</h2>
        <dl className="mt-4 grid grid-cols-1 gap-3 text-[14px] sm:grid-cols-3">
          <div>
            <dt className="text-[12px] text-text-muted">Name</dt>
            <dd className="mt-0.5 font-medium text-ink">{user?.name}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">Email</dt>
            <dd className="mt-0.5 break-all font-medium text-ink">{user?.email}</dd>
          </div>
          <div>
            <dt className="text-[12px] text-text-muted">Role</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {user?.role === 'superadmin' ? 'SuperAdmin' : 'Staff'}
            </dd>
          </div>
        </dl>
      </Card>

      <Card>
        <h2 className="text-[16px] font-semibold text-ink">Change password</h2>
        <form onSubmit={handleChangePassword} className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <Input
              label="Current password"
              type="password"
              size="admin"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <Input
            label="New password"
            type="password"
            size="admin"
            autoComplete="new-password"
            hint="10 to 72 characters, letter + number"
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
          <div className="md:col-span-2">
            <Button type="submit" size="admin" loading={pwdSaving}>
              Update password
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">Two-factor authentication</h2>
            <p className="mt-1 text-[14px] text-text-muted">
              Protect your account with an authenticator app (TOTP).
            </p>
          </div>
          <span
            className={`inline-flex items-center rounded-base px-2.5 py-1 text-[12px] font-medium ${
              user?.twoFactorEnabled ? 'bg-paid-bg text-paid' : 'bg-bg text-text-muted'
            }`}
          >
            {user?.twoFactorEnabled ? 'Enabled' : 'Disabled'}
          </span>
        </div>

        {!user?.twoFactorEnabled && !setupData && (
          <div className="mt-4">
            <Button size="admin" loading={setupLoading} onClick={handleStartTwoFactorSetup}>
              Set up 2FA
            </Button>
          </div>
        )}

        {!user?.twoFactorEnabled && setupData && (
          <form onSubmit={handleEnableTwoFactor} className="mt-5 flex flex-col gap-4 border-t border-border pt-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="inline-flex w-fit rounded-base border border-border bg-surface p-3">
                <QRCodeSVG value={setupData.otpauthUrl} size={160} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] text-ink">
                  Scan this QR code in your authenticator app, or enter the setup key manually:
                </p>
                <p className="mt-2 break-all rounded-base border border-border bg-bg px-3 py-2 font-mono text-[13px] text-ink">
                  {setupData.secret}
                </p>
              </div>
            </div>

            <OtpCodeInput
              label="Enter 6-digit code to confirm"
              value={enableCode}
              onChange={setEnableCode}
              disabled={enabling}
            />

            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="admin" loading={enabling}>
                Verify and enable 2FA
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="admin"
                disabled={enabling}
                onClick={() => {
                  setSetupData(null);
                  setEnableCode('');
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}

        {user?.twoFactorEnabled && (
          <div className="mt-4">
            <Button
              variant="danger"
              size="admin"
              onClick={() => {
                setDisablePassword('');
                setDisableCode('');
                setDisableModalOpen(true);
              }}
            >
              Disable 2FA
            </Button>
          </div>
        )}
      </Card>

      <Modal
        open={disableModalOpen}
        onClose={() => setDisableModalOpen(false)}
        title="Disable two-factor authentication"
        footer={
          <>
            <Button
              variant="secondary"
              size="admin"
              disabled={disabling}
              onClick={() => setDisableModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="disable-2fa-form"
              variant="danger-filled"
              size="admin"
              loading={disabling}
            >
              Disable 2FA
            </Button>
          </>
        }
      >
        <form id="disable-2fa-form" onSubmit={handleDisableTwoFactor} className="flex flex-col gap-4">
          <Input
            label="Current password"
            type="password"
            size="admin"
            required
            value={disablePassword}
            onChange={(e) => setDisablePassword(e.target.value)}
          />
          <OtpCodeInput
            label="6-digit authenticator code"
            value={disableCode}
            onChange={setDisableCode}
            disabled={disabling}
          />
        </form>
      </Modal>
    </div>
  );
}
