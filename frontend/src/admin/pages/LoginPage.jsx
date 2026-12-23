import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { Button, Card, Input, useToast } from '../../shared/components/ui/index.js';
import { OtpCodeInput } from '../../shared/components/ui/index.js';
import * as authService from '../services/authService.js';
import { useAuthStore } from '../store/authStore.js';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [twoFactorStep, setTwoFactorStep] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const setSession = useAuthStore((s) => s.setSession);

  const redirectTo = location.state?.from || '/admin';

  function completeLogin(data) {
    toast.clear();
    setSession({
      user: data.user,
      mustChangePassword: data.mustChangePassword
    });
    if (data.mustChangePassword) {
      navigate('/admin/change-password', { replace: true });
    } else {
      navigate(redirectTo, { replace: true });
    }
  }

  async function handlePasswordSubmit(event) {
    event.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const data = await authService.login({ email, password });
      if (data.twoFactorRequired) {
        setTwoFactorStep(true);
        setOtpCode('');
        return;
      }
      completeLogin(data);
    } catch (err) {
      const msg = authService.getApiErrorMessage(err, 'Invalid email or password');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleOtpSubmit(event) {
    event.preventDefault();
    if (otpCode.length !== 6) {
      setErrorMsg('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setErrorMsg('');
    setSubmitting(true);
    try {
      const data = await authService.verifyTwoFactor({ code: otpCode });
      completeLogin(data);
    } catch (err) {
      const msg = authService.getApiErrorMessage(err, 'Invalid verification code');
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-bg px-4 py-8">
      <div className="w-full max-w-[400px]">
        <div className="h-[3px] w-full rounded-t-base bg-accent" aria-hidden="true" />
        <Card className="rounded-t-none border-t-0">
          <div className="mb-4 flex justify-center">
            <img src="/brand/logo-192.png" alt="" width="72" height="72" className="h-[72px] w-[72px]" />
          </div>
          <h1 className="text-[20px] font-semibold text-ink">
            {twoFactorStep ? 'Two-factor verification' : 'Admin sign in'}
          </h1>
          <p className="mt-1 text-[14px] text-text-muted">
            {twoFactorStep
              ? 'Enter the 6-digit code from your authenticator app.'
              : 'Sign in with your admin email and password.'}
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

          {!twoFactorStep ? (
            <form onSubmit={handlePasswordSubmit} className="mt-5 flex flex-col gap-4">
              <Input
                label="Email address"
                type="email"
                size="admin"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <Input
                label="Password"
                type="password"
                size="admin"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button type="submit" size="admin" loading={submitting} fullWidth>
                Sign in
              </Button>
            </form>
          ) : (
            <form onSubmit={handleOtpSubmit} className="mt-5 flex flex-col gap-4">
              <OtpCodeInput
                label="Authenticator code"
                value={otpCode}
                onChange={setOtpCode}
                disabled={submitting}
              />
              <Button type="submit" size="admin" loading={submitting} fullWidth>
                Verify and sign in
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="admin"
                disabled={submitting}
                fullWidth
                onClick={() => {
                  setTwoFactorStep(false);
                  setOtpCode('');
                  setErrorMsg('');
                }}
              >
                Back to sign in
              </Button>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
