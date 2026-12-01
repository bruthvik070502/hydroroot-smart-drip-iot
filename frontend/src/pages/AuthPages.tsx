import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Lock, LogIn, UserPlus, ShieldAlert, SearchX } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiClientError } from '../api/client';
import { Button, Card, Input } from '../components/ui/Primitives';

export function LoginPage() {
  const { login, user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = searchParams.get('next') || '/dashboard';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = 'Login | HydroRoot SmartDrip';
    if (user) navigate(nextPath, { replace: true });
  }, [user, navigate, nextPath]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter both email and password.');
      return;
    }
    setSubmitting(true);
    try {
      const loggedIn = await login(email.trim(), password);
      showToast('success', `Welcome back, ${loggedIn.full_name}`, `Signed in as ${loggedIn.role.toUpperCase()}`);
      navigate(nextPath, { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickFill = (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setError('');
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <Card className="p-6 sm:p-8">
        <div className="text-center mb-6">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F9EAE5] text-[#C2593F] border border-[#E7C0B3]">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#1F1916]">Sign in to SmartDrip</h1>
          <p className="mt-1 text-sm text-[#5C524B]">Monitor soil moisture and control drip zones</p>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Email Address"
            type="email"
            required
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="demo@hydroroot.io"
          />

          <div className="space-y-1.5">
            <label htmlFor="login-password" className="block text-sm font-medium text-[#3C332D]">
              Password <span className="text-[#C2593F]">*</span>
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPass ? 'text' : 'password'}
                required
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3.5 py-2.5 pr-10 text-sm text-[#1F1916] placeholder:text-[#9A8E84] focus:border-[#C2593F] focus:outline-none focus:ring-2 focus:ring-[#C2593F]/20"
              />
              <button
                type="button"
                aria-label="Toggle password visibility"
                onClick={() => setShowPass(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C8076] hover:text-[#1F1916]"
              >
                {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <Button type="submit" loading={submitting} className="w-full" leftIcon={<LogIn className="h-4 w-4" />}>
            Sign In
          </Button>
        </form>

        {(import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_ACCOUNTS === 'true') && (
          <div className="mt-6 border-t border-[#EFE6DA] pt-4">
            <p className="text-xs font-semibold text-[#5C524B] mb-2">Quick-Fill Farm Team Accounts:</p>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => quickFill('demo@hydroroot.io', 'DemoPass123!')}>
                Operator
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => quickFill('meera@greenfarm.io', 'AgroPass123!')}>
                Agronomist
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => quickFill('vikram@dripworks.in', 'TechPass123!')}>
                Technician
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => quickFill('viewer@agritech.org', 'ViewPass123!')}>
                Viewer (Read-Only)
              </Button>
            </div>
          </div>
        )}

        <p className="mt-6 text-center text-sm text-[#5C524B]">
          New to HydroRoot?{' '}
          <Link to="/register" className="font-semibold text-[#C2593F] hover:underline">
            Create an account
          </Link>
        </p>
      </Card>
    </div>
  );
}

export function RegisterPage() {
  const { register, user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = 'Register | HydroRoot SmartDrip';
    if (user) navigate('/dashboard', { replace: true });
  }, [user, navigate]);

  const hasMinLen = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasNum = /[0-9]/.test(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError('');
    const errs: Record<string, string> = {};
    if (fullName.trim().length < 2) errs.fullName = 'Full name must be at least 2 characters.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errs.email = 'Please enter a valid email address.';
    if (!hasMinLen || !hasUpper || !hasNum) errs.password = 'Password must be 8+ chars with uppercase & number.';
    if (password !== confirm) errs.confirm = 'Passwords do not match.';
    setErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      await register(fullName.trim(), email.trim(), password);
      showToast('success', 'Account created', 'Welcome to HydroRoot SmartDrip!');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setApiError(err instanceof ApiClientError ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-14">
      <Card className="p-6 sm:p-8">
        <div className="text-center mb-6">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F9EAE5] text-[#C2593F] border border-[#E7C0B3]">
            <UserPlus className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#1F1916]">Create Operator Account</h1>
          <p className="mt-1 text-sm text-[#5C524B]">Start configuring root-zone drip zones</p>
        </div>

        {apiError && (
          <div className="mb-4 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
            {apiError}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <Input label="Full Name" required value={fullName} onChange={e => setFullName(e.target.value)} error={errors.fullName} />
          <Input label="Email Address" type="email" required value={email} onChange={e => setEmail(e.target.value)} error={errors.email} />
          <Input label="Password" type="password" required value={password} onChange={e => setPassword(e.target.value)} error={errors.password} />
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className={hasMinLen ? 'text-[#C2593F] font-semibold' : 'text-[#8C8076]'}>• 8+ chars</span>
            <span className={hasUpper ? 'text-[#C2593F] font-semibold' : 'text-[#8C8076]'}>• Uppercase</span>
            <span className={hasNum ? 'text-[#C2593F] font-semibold' : 'text-[#8C8076]'}>• Number</span>
          </div>
          <Input label="Confirm Password" type="password" required value={confirm} onChange={e => setConfirm(e.target.value)} error={errors.confirm} />

          <Button type="submit" loading={submitting} className="w-full" leftIcon={<UserPlus className="h-4 w-4" />}>
            Create Account
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-[#5C524B]">
          Already registered?{' '}
          <Link to="/login" className="font-semibold text-[#C2593F] hover:underline">
            Sign in
          </Link>
        </p>
      </Card>
    </div>
  );
}

export function UnauthorizedPage() {
  const navigate = useNavigate();
  useEffect(() => {
    document.title = '403 Restricted | HydroRoot SmartDrip';
  }, []);
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <Card className="p-8 space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
          <ShieldAlert className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-extrabold text-[#1F1916]">403 — Access Restricted</h1>
        <p className="text-sm text-[#5C524B]">
          Your current role does not have permission to view this page. Contact a System Administrator if you need elevated privileges.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <Button variant="outline" onClick={() => navigate('/')}>Back to Home</Button>
          <Button onClick={() => navigate('/dashboard')}>Return to Dashboard</Button>
        </div>
      </Card>
    </div>
  );
}

export function NotFoundPage() {
  const navigate = useNavigate();
  useEffect(() => {
    document.title = '404 Not Found | HydroRoot SmartDrip';
  }, []);
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <Card className="p-8 space-y-4">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F3ECE2] text-[#5C524B]">
          <SearchX className="h-7 w-7" />
        </div>
        <h1 className="text-2xl font-extrabold text-[#1F1916]">404 — Page Not Found</h1>
        <p className="text-sm text-[#5C524B]">The requested route does not exist or has been moved.</p>
        <div className="flex justify-center gap-3 pt-2">
          <Button variant="outline" onClick={() => navigate('/')}>Back to Home</Button>
          <Button onClick={() => navigate('/dashboard')}>Go to Dashboard</Button>
        </div>
      </Card>
    </div>
  );
}
