import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { supabase } from '../lib/supabase';

const MODE_META = {
  signin: {
    eyebrow: 'WELCOME BACK',
    title: 'Sign in to Hackbase',
    subtitle: 'Access your hackathons, team notes, and pitch links.',
  },
  signup: {
    eyebrow: 'CREATE ACCOUNT',
    title: 'Start your workspace',
    subtitle: 'Set up your private Hackbase account in seconds.',
  },
  magic: {
    eyebrow: 'PASSWORDLESS',
    title: 'Continue with magic link',
    subtitle: 'We will email you a one-click sign-in link.',
  },
  forgot: {
    eyebrow: 'ACCOUNT RECOVERY',
    title: 'Reset your password',
    subtitle: 'Enter your email and we will send a password reset link.',
  },
  recovery: {
    eyebrow: 'SET NEW PASSWORD',
    title: 'Choose a new password',
    subtitle: 'Enter a new password for your Hackbase account.',
  },
};

export default function AuthPage({ initialMode = 'signin', onModeRoute, onRecoveryDone }) {
  const [mode, setMode] = useState(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    setMode(initialMode);
    setError('');
    setNotice(null);
  }, [initialMode]);

  function switchMode(nextMode) {
    setMode(nextMode);
    setError('');
    setNotice(null);
    if (onModeRoute) onModeRoute(nextMode);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!supabase) return;

    setError('');
    setNotice(null);
    const trimmedEmail = email.trim();

    if (mode === 'recovery') {
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setLoading(true);
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      setLoading(false);
      if (updateErr) {
        setError(updateErr.message);
        return;
      }
      setPassword('');
      setConfirmPassword('');
      if (onRecoveryDone) onRecoveryDone();
      return;
    }

    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }

    if (mode === 'magic') {
      setLoading(true);
      const { error: otpErr } = await supabase.auth.signInWithOtp({
        email: trimmedEmail,
        options: { emailRedirectTo: window.location.origin },
      });
      setLoading(false);
      if (otpErr) {
        setError(otpErr.message);
        return;
      }
      setNotice({
        title: 'Check your inbox',
        message: `We sent a sign-in link to ${trimmedEmail}.`,
      });
      return;
    }

    if (mode === 'forgot') {
      setLoading(true);
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
        redirectTo: `${window.location.origin}/auth?mode=recovery`,
      });
      setLoading(false);
      if (resetErr) {
        setError(resetErr.message);
        return;
      }
      setNotice({
        title: 'Reset email sent',
        message: `If an account exists for ${trimmedEmail}, a reset link is on its way.`,
      });
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    if (mode === 'signup') {
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setLoading(true);
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: fullName.trim() ? { full_name: fullName.trim() } : undefined,
        },
      });
      setLoading(false);
      if (signUpErr) {
        setError(signUpErr.message);
        return;
      }
      if (!data.session) {
        setNotice({
          title: 'Confirm your email',
          message: `We sent a verification link to ${trimmedEmail}. Click it to activate your workspace.`,
        });
      }
      return;
    }

    setLoading(true);
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    });
    setLoading(false);
    if (signInErr) {
      setError(signInErr.message);
    }
  }

  const meta = MODE_META[mode] || MODE_META.signin;

  return (
    <main className="auth-bg">
      <div className="auth-shell">
        <section className="auth-aside" aria-label="Workspace overview">
          <div className="auth-brand-row">
            <div className="brand-mark">
              <Sparkles size={18} />
            </div>
            <span className="auth-brand-name">hackbase</span>
          </div>

          <div className="auth-aside-body">
            <div className="eyebrow">YOUR HACKATHON HOME</div>
            <h2>
              All your ideas,
              <br />
              in one place.
            </h2>
            <p>
              Organize upcoming hackathons, collaborate with teammates, track project notes, and
              keep pitch decks one click away.
            </p>

            <ul className="auth-highlights">
              <li>
                <span className="highlight-dot lavender-bg">
                  <Check size={13} />
                </span>
                <div>
                  <b>Private by default</b>
                  <small>Protected with Supabase Auth & Row-Level Security.</small>
                </div>
              </li>
              <li>
                <span className="highlight-dot mint-bg">
                  <Check size={13} />
                </span>
                <div>
                  <b>Live workspace sync</b>
                  <small>Ideas, notes, teammates, and links saved automatically.</small>
                </div>
              </li>
              <li>
                <span className="highlight-dot peach-bg">
                  <Check size={13} />
                </span>
                <div>
                  <b>Flexible sign-in</b>
                  <small>Use email & password or a passwordless magic link.</small>
                </div>
              </li>
            </ul>
          </div>

          <div className="auth-aside-foot">
            <ShieldCheck size={15} />
            <span>Powered by Supabase Authentication</span>
          </div>
        </section>

        <section className="auth-card" aria-label="Authentication">
          <div className="auth-card-mobile-brand">
            <div className="brand-mark">
              <Sparkles size={17} />
            </div>
            <span>hackbase</span>
          </div>

          <div className="eyebrow">{meta.eyebrow}</div>
          <h1>{meta.title}</h1>
          <p className="auth-copy">{meta.subtitle}</p>

          {(mode === 'signin' || mode === 'signup' || mode === 'magic') && (
            <div className="auth-tabs" role="tablist" aria-label="Authentication method">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                className={`auth-tab ${mode === 'signin' ? 'active' : ''}`}
                onClick={() => switchMode('signin')}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                className={`auth-tab ${mode === 'signup' ? 'active' : ''}`}
                onClick={() => switchMode('signup')}
              >
                Create account
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'magic'}
                className={`auth-tab ${mode === 'magic' ? 'active' : ''}`}
                onClick={() => switchMode('magic')}
              >
                Magic link
              </button>
            </div>
          )}

          {notice ? (
            <div className="sent-box" role="status">
              <div className="check-icon">
                <Check size={16} />
              </div>
              <b>{notice.title}</b>
              <span>{notice.message}</span>
              <button
                type="button"
                className="auth-link-btn"
                onClick={() => setNotice(null)}
              >
                Use a different email
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              {mode === 'signup' && (
                <label>
                  Full name
                  <div className="input-icon">
                    <User size={16} />
                    <input
                      type="text"
                      placeholder="Alex Rivera"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                    />
                  </div>
                </label>
              )}

              {mode !== 'recovery' && (
                <label>
                  Email address
                  <div className="input-icon">
                    <Mail size={16} />
                    <input
                      type="email"
                      placeholder="you@example.com"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </label>
              )}

              {(mode === 'signin' || mode === 'signup' || mode === 'recovery') && (
                <label>
                  <span className="label-row">
                    <span>{mode === 'recovery' ? 'New password' : 'Password'}</span>
                    {mode === 'signin' && (
                      <button
                        type="button"
                        className="auth-link-btn inline"
                        onClick={() => switchMode('forgot')}
                      >
                        Forgot password?
                      </button>
                    )}
                  </span>
                  <div className="input-icon">
                    <Lock size={16} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      placeholder={mode === 'signin' ? 'Enter your password' : 'At least 6 characters'}
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                    <button
                      type="button"
                      className="password-toggle"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((prev) => !prev)}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </label>
              )}

              {(mode === 'signup' || mode === 'recovery') && (
                <label>
                  Confirm password
                  <div className="input-icon">
                    <KeyRound size={16} />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Re-enter your password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                    />
                  </div>
                </label>
              )}

              {error && (
                <div className="auth-error" role="alert">
                  {error}
                </div>
              )}

              <button className="primary full" disabled={loading}>
                {loading
                  ? 'Please wait…'
                  : mode === 'signin'
                    ? 'Sign in'
                    : mode === 'signup'
                      ? 'Create account'
                      : mode === 'magic'
                        ? 'Send magic link'
                        : mode === 'forgot'
                          ? 'Send reset link'
                          : 'Update password'}
                <ArrowRight size={16} />
              </button>

              {(mode === 'forgot' || mode === 'recovery') && (
                <button
                  type="button"
                  className="auth-back-btn"
                  onClick={() => switchMode('signin')}
                >
                  <ArrowLeft size={14} /> Back to sign in
                </button>
              )}
            </form>
          )}

          <div className="auth-foot">
            <span className="lock-dot">✦</span>
            <span>Your workspace is private to your signed-in account.</span>
          </div>
        </section>
      </div>
    </main>
  );
}
