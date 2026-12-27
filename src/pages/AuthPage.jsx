import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Github,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { supabase, supabaseKey, supabaseUrl } from '../lib/supabase';

const MODE_META = {
  signin: {
    eyebrow: 'WELCOME BACK',
    title: 'Sign in to Hackbase',
    subtitle: 'Access your hackathons, team notes, and pitch links.',
  },
  signup: {
    eyebrow: 'CREATE ACCOUNT',
    title: 'Start your workspace',
    subtitle: 'Create your account and enter your workspace right away.',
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
    setNotice(null);

    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const oauthError =
      searchParams.get('error_description') ||
      hashParams.get('error_description') ||
      searchParams.get('error') ||
      hashParams.get('error');
    setError(oauthError ? decodeURIComponent(oauthError.replace(/\+/g, ' ')) : '');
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
          data: fullName.trim() ? { full_name: fullName.trim() } : undefined,
        },
      });
      setLoading(false);
      if (signUpErr) {
        setError(signUpErr.message);
        return;
      }
      if (!data.session) {
        if (data.user?.identities?.length === 0) {
          setError('An account with this email already exists. Please switch to Sign in.');
        } else {
          setError(
            'Account created, but email confirmation is still enabled in Supabase. Turn off "Confirm email" under Authentication → Providers → Email to sign in immediately without verification mail.'
          );
        }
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
      if (signInErr.message.toLowerCase().includes('email not confirmed')) {
        setError(
          'Email confirmation is enabled in your Supabase project. Turn off "Confirm email" under Authentication → Providers → Email to log in directly with email and password.'
        );
      } else {
        setError(signInErr.message);
      }
    }
  }

  async function handleOAuth(provider) {
    if (!supabase) return;
    setError('');
    setLoading(true);
    try {
      const res = await fetch(`${supabaseUrl}/auth/v1/settings`, {
        headers: { apikey: supabaseKey },
      });
      if (res.ok) {
        const settings = await res.json();
        if (settings?.external && settings.external[provider] === false) {
          const label = provider === 'google' ? 'Google' : 'GitHub';
          setError(
            `${label} sign-in is disabled in Supabase. Enable ${label} under Authentication → Providers → ${label} with your OAuth Client ID & Secret, or sign in with email and password below.`
          );
          setLoading(false);
          return;
        }
      }
    } catch {
      // Proceed to OAuth redirect if settings probe fails
    }
    const { error: oauthError } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}/auth` },
    });
    if (oauthError) {
      setError(oauthError.message);
      setLoading(false);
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
                  <b>Direct sign-in</b>
                  <small>Sign in immediately with your email & password.</small>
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

          {(mode === 'signin' || mode === 'signup') && (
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
            </div>
          )}

          {(mode === 'signin' || mode === 'signup') && (
            <div className="social-auth">
              <button type="button" className="oauth-btn" disabled={loading} onClick={() => handleOAuth('google')}>
                <GoogleIcon />
                Continue with Google
              </button>
              <button type="button" className="oauth-btn" disabled={loading} onClick={() => handleOAuth('github')}>
                <Github size={16} />
                Continue with GitHub
              </button>
              <div className="auth-divider"><span>or continue with email</span></div>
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

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}
