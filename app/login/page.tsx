'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  supabase,
  getRoleDashboardPath,
  resolveUserRole,
  isSupabaseConfigured,
  type UserRole,
} from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';

export default function Login() {
  const [role, setRole] = useState<UserRole>('guest');
  const [isSignUp, setIsSignUp] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [isVerificationSent, setIsVerificationSent] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [postLoginTarget, setPostLoginTarget] = useState<string | null>(null);

  const router = useRouter();
  const { locale, toggleLocale, t } = useI18n();

  // Preserve safe return URL and booking selections passed from /#booking
  useEffect(() => {
    const queryParams = new URLSearchParams(window.location.search);
    const rawNext = queryParams.get('next');
    const bookingDate = queryParams.get('bookingDate');
    const guestCount = queryParams.get('guestCount');
    const slot = queryParams.get('slot');
    const diningType = queryParams.get('diningType');

    if (bookingDate || guestCount || slot || diningType) {
      try {
        const existingRaw = sessionStorage.getItem('ll_pending_booking');
        const existing = existingRaw ? (JSON.parse(existingRaw) as Record<string, unknown>) : {};
        sessionStorage.setItem(
          'll_pending_booking',
          JSON.stringify({
            ...existing,
            date: bookingDate || existing.date || '',
            guestCount: guestCount || existing.guestCount || '2',
            slot: slot || existing.slot || '',
            diningType: diningType || existing.diningType || 'Veg',
            returnTo: '#booking',
            savedAt: Date.now(),
          })
        );
      } catch {}
    }

    if (rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//')) {
      const targetUrl = new URL(rawNext, window.location.origin);
      if (bookingDate) targetUrl.searchParams.set('bookingDate', bookingDate);
      if (guestCount) targetUrl.searchParams.set('guestCount', guestCount);
      if (slot) targetUrl.searchParams.set('slot', slot);
      if (diningType) targetUrl.searchParams.set('diningType', diningType);
      setPostLoginTarget(`${targetUrl.pathname}${targetUrl.search}${targetUrl.hash}`);
    }
  }, []);

  // Handle email verification return messages
  useEffect(() => {
    const queryParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));

    const urlError =
      queryParams.get('error_description') || hashParams.get('error_description');

    if (urlError) {
      setError(decodeURIComponent(urlError.replace(/\+/g, ' ')));
      return;
    }

    const type = queryParams.get('type') || hashParams.get('type');
    const hasAuthCallback =
      Boolean(queryParams.get('code')) ||
      Boolean(hashParams.get('access_token')) ||
      type === 'signup';

    if (hasAuthCallback) {
      setIsSignUp(false);
      setIsVerificationSent(false);
      setSuccessMsg(
        'Your email has been verified! You can now sign in to your account.'
      );
    }
  }, []);

  const resetMessages = () => {
    setError('');
    setSuccessMsg('');
  };

  const resetFlows = () => {
    setIsForgotPassword(false);
    setIsVerificationSent(false);
    resetMessages();
  };

  const redirectByRole = (userRole: UserRole) => {
    if (userRole === 'guest' && postLoginTarget) {
      router.push(postLoginTarget);
      router.refresh();
      return;
    }
    router.push(getRoleDashboardPath(userRole));
    router.refresh();
  };

  const fetchAuthoritativeRole = async (
    userId: string,
    metadataRole: unknown
  ): Promise<{ role: UserRole; fullName: string; profileError: string | null }> => {
    try {
      const { data, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (profileError) {
        console.error(
          '[LunchLeaf Auth] Failed to read profile from public.profiles:',
          profileError.message,
          profileError
        );
        return {
          role: resolveUserRole(null, metadataRole),
          fullName: '',
          profileError: profileError.message,
        };
      }

      if (!data) {
        console.warn(
          '[LunchLeaf Auth] No matching row found in public.profiles (missing or blocked by RLS); falling back to user_metadata.role.',
          { userId }
        );
        return {
          role: resolveUserRole(null, metadataRole),
          fullName: '',
          profileError: null,
        };
      }

      const resolvedRole = resolveUserRole(data, metadataRole);
      return {
        role: resolvedRole,
        fullName: typeof data.full_name === 'string' ? data.full_name.trim() : '',
        profileError: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[LunchLeaf Auth] Unexpected error reading profile:', msg, err);
      return {
        role: resolveUserRole(null, metadataRole),
        fullName: '',
        profileError: msg,
      };
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (!isSupabaseConfigured) {
      setError(
        'Supabase environment variables are missing. Please configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.'
      );
      return;
    }

    setLoading(true);

    try {
      // 1. Forgot password flow
      if (isForgotPassword) {
        if (!email.trim()) {
          setError('Please enter your registered email address.');
          return;
        }

        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          email.trim(),
          {
            redirectTo: `${window.location.origin}/reset-password`,
          }
        );

        if (resetError) {
          setError(resetError.message);
        } else {
          setSuccessMsg(
            `Password reset instructions have been sent to ${email.trim()}. Please check your inbox.`
          );
        }
        return;
      }

      // 2. Guest & Host Registration -> Send Email Verification Link
      if (isSignUp && role !== 'admin') {
        if (!fullName.trim()) {
          setError('Please enter your full name.');
          return;
        }

        const { data, error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/login`,
            data: {
              full_name: fullName.trim(),
              role,
            },
          },
        });

        if (signUpError) {
          setError(signUpError.message);
          return;
        }

        if (
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          setError('An account with this email already exists. Please sign in.');
          return;
        }

        // If email confirmation is disabled in Supabase, session exists immediately
        if (data.session && data.user) {
          // Ensure profile row exists if trigger hasn't fired yet
          await supabase.from('profiles').upsert(
            {
              id: data.user.id,
              full_name: fullName.trim(),
              email: email.trim(),
              role,
              approval_status: role === 'host' ? 'pending_approval' : 'verified',
            },
            { onConflict: 'id' }
          );

          localStorage.setItem(
            'll_user',
            JSON.stringify({
              id: data.user.id,
              role,
              name: fullName.trim(),
              email: email.trim(),
              provider: 'supabase',
            })
          );
          redirectByRole(role);
          return;
        }

        setIsVerificationSent(true);
        setSuccessMsg(
          `A verification link has been sent to ${email.trim()}. Please open your email and click the link to activate your account.`
        );
        return;
      }

      // 3. Guest, Host & Admin Sign In via Supabase Auth
      const { data: signInData, error: signInError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (signInError) {
        if (signInError.message.toLowerCase().includes('email not confirmed')) {
          setIsVerificationSent(true);
          setError(
            'Your email is not verified yet. Please click the verification link sent to your inbox, or resend it below.'
          );
        } else {
          setError(signInError.message);
        }
        return;
      }

      if (signInData.user) {
        const profileInfo = await fetchAuthoritativeRole(
          signInData.user.id,
          signInData.user.user_metadata?.role
        );

        // Enforce Admin tab authorization against authoritative profile role (or metadata fallback)
        if (role === 'admin' && profileInfo.role !== 'admin') {
          await supabase.auth.signOut();
          if (profileInfo.profileError) {
            setError(
              `Could not verify your Admin role from the profiles table: ${profileInfo.profileError}. Check the browser console for details.`
            );
          } else {
            setError(
              'This account does not have Administrator privileges. Please sign in with your Guest or Host tab.'
            );
          }
          return;
        }

        const userName =
          profileInfo.fullName ||
          signInData.user.user_metadata?.full_name ||
          signInData.user.email?.split('@')[0] ||
          'User';

        localStorage.setItem(
          'll_user',
          JSON.stringify({
            id: signInData.user.id,
            role: profileInfo.role,
            name: userName,
            email: signInData.user.email,
            provider: 'supabase',
          })
        );

        redirectByRole(profileInfo.role);
      }
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!email.trim()) {
      setError('Please enter your email address first.');
      return;
    }

    resetMessages();
    setLoading(true);

    try {
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
        },
      });

      if (resendError) {
        setError(resendError.message);
      } else {
        setSuccessMsg(
          `A new verification link has been resent to ${email.trim()}. Please check your inbox and spam folder.`
        );
      }
    } catch {
      setError('Could not resend verification email. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ll-login-page">
      <style>{`
        .ll-login-page {
          min-height: 100vh;
          background-color: #FBF9F5;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: 24px 16px;
          font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          color: #1A3C34;
        }
        .ll-top-bar {
          width: 100%;
          max-width: 440px;
          margin-bottom: 16px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
        }
        .ll-back-link {
          font-size: 14px;
          font-weight: 600;
          color: #1A3C34;
          text-decoration: none;
          display: inline-flex;
          align-items: center;
          gap: 6px;
        }
        .ll-back-link:hover {
          color: #D97706;
        }
        .ll-lang-pill {
          background: #FFFFFF;
          color: #1A3C34;
          border: 1px solid #D5DCD8;
          border-radius: 999px;
          padding: 4px 11px;
          font-size: 11.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .ll-lang-pill:hover {
          border-color: #D97706;
          color: #D97706;
        }
        .ll-card {
          width: 100%;
          max-width: 440px;
          background: #FFFFFF;
          border-radius: 20px;
          box-shadow: 0 20px 45px rgba(26, 60, 52, 0.12);
          border: 1px solid rgba(26, 60, 52, 0.08);
          overflow: hidden;
        }
        .ll-header {
          background-color: #1A3C34;
          color: #FBF9F5;
          padding: 28px 24px;
          text-align: center;
        }
        .ll-logo {
          height: 48px;
          width: auto;
          margin: 0 auto 10px;
          display: block;
          border-radius: 8px;
        }
        .ll-brand-title {
          margin: 0;
          font-size: 22px;
          font-weight: 700;
          letter-spacing: 0.06em;
        }
        .ll-brand-sub {
          margin: 6px 0 0;
          font-size: 13px;
          color: #E2E8E4;
        }
        .ll-tabs {
          display: flex;
          background-color: #F5F2EB;
          border-bottom: 1px solid rgba(26, 60, 52, 0.1);
        }
        .ll-tab {
          flex: 1;
          padding: 14px 8px;
          border: none;
          border-bottom: 3px solid transparent;
          background: transparent;
          font-size: 14px;
          font-weight: 600;
          color: #5C6F68;
          cursor: pointer;
          text-transform: capitalize;
          transition: all 0.2s ease;
        }
        .ll-tab:hover {
          color: #1A3C34;
        }
        .ll-tab.active {
          background-color: #FFFFFF;
          color: #1A3C34;
          border-bottom-color: #D97706;
        }
        .ll-mode-toggle {
          display: flex;
          background-color: #F5F2EB;
          padding: 4px;
          border-radius: 10px;
          margin-bottom: 20px;
        }
        .ll-mode-btn {
          flex: 1;
          padding: 8px;
          border: none;
          border-radius: 8px;
          background: transparent;
          font-size: 13px;
          font-weight: 600;
          color: #64746E;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .ll-mode-btn.active {
          background-color: #1A3C34;
          color: #FFFFFF;
        }
        .ll-body {
          padding: 28px 24px;
        }
        .ll-role-title {
          margin: 0 0 4px;
          font-size: 20px;
          font-weight: 700;
          color: #1A3C34;
          text-transform: capitalize;
        }
        .ll-role-desc {
          margin: 0 0 20px;
          font-size: 14px;
          color: #64746E;
          line-height: 1.5;
        }
        .ll-form {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .ll-input {
          width: 100%;
          box-sizing: border-box;
          padding: 13px 14px;
          border-radius: 10px;
          border: 1px solid #D5DCD8;
          background-color: #FBF9F5;
          font-size: 14px;
          color: #1A3C34;
          outline: none;
          transition: border-color 0.2s ease, box-shadow 0.2s ease;
        }
        .ll-input:focus {
          border-color: #1A3C34;
          background-color: #FFFFFF;
          box-shadow: 0 0 0 3px rgba(26, 60, 52, 0.12);
        }
        .ll-verify-box {
          padding: 16px;
          background-color: #FBF9F5;
          border: 1px solid #D5DCD8;
          border-radius: 12px;
          font-size: 14px;
          line-height: 1.6;
          color: #1A3C34;
        }
        .ll-verify-box p {
          margin: 0 0 8px;
        }
        .ll-verify-box p:last-child {
          margin-bottom: 0;
        }
        .ll-forgot-row {
          display: flex;
          justify-content: flex-end;
          margin-top: -6px;
        }
        .ll-verify-actions {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-top: 4px;
        }
        .ll-text-btn {
          background: none;
          border: none;
          padding: 0;
          font-size: 13px;
          font-weight: 600;
          color: #D97706;
          cursor: pointer;
        }
        .ll-text-btn:hover:not(:disabled) {
          color: #B45309;
          text-decoration: underline;
        }
        .ll-text-btn:disabled {
          opacity: 0.6;
          cursor: not-allowed;
        }
        .ll-error {
          padding: 10px 12px;
          background-color: #FEE2E2;
          color: #991B1B;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 500;
          margin-bottom: 16px;
        }
        .ll-success {
          padding: 10px 12px;
          background-color: #ECFDF5;
          color: #065F46;
          border: 1px solid #A7F3D0;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 500;
          margin-bottom: 16px;
        }
        .ll-submit {
          margin-top: 6px;
          width: 100%;
          padding: 13px 16px;
          border: none;
          border-radius: 10px;
          background-color: #1A3C34;
          color: #FFFFFF;
          font-size: 15px;
          font-weight: 600;
          cursor: pointer;
          transition: background-color 0.2s ease;
        }
        .ll-submit:hover:not(:disabled) {
          background-color: #122B25;
        }
        .ll-submit:disabled {
          opacity: 0.65;
          cursor: not-allowed;
        }
        .ll-submit.amber {
          background-color: #D97706;
        }
        .ll-submit.amber:hover:not(:disabled) {
          background-color: #B45309;
        }
        .ll-secondary-action {
          margin-top: 4px;
          text-align: center;
        }
        .ll-footer-note {
          margin-top: 18px;
          text-align: center;
          font-size: 12px;
          color: #7A8B84;
        }
      `}</style>

      <div className="ll-top-bar">
        <Link href="/" className="ll-back-link">
          ← {t('backHome')}
        </Link>
        <button type="button" onClick={toggleLocale} className="ll-lang-pill">
          {locale === 'en' ? 'EN / മലയാളം' : 'മലയാളം / EN'}
        </button>
      </div>

      <div className="ll-card">
        <div className="ll-header">
          <img
            src="/assets/lunch-leaf-logo.webp"
            alt="Lunch Leaf"
            className="ll-logo"
          />
          <h1 className="ll-brand-title">LUNCH LEAF</h1>
          <p className="ll-brand-sub">Homemade Kerala Goodness • Wrapped with Love</p>
        </div>

        <div className="ll-tabs">
          {(['guest', 'host', 'admin'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                setRole(r);
                if (r === 'admin') {
                  setIsSignUp(false);
                }
                resetFlows();
              }}
              className={`ll-tab ${role === r ? 'active' : ''}`}
            >
              {t(r)}
            </button>
          ))}
        </div>

        <div className="ll-body">
          {error && <div className="ll-error">{error}</div>}
          {successMsg && <div className="ll-success">{successMsg}</div>}

          {role !== 'admin' && !isForgotPassword && !isVerificationSent && (
            <div className="ll-mode-toggle">
              <button
                type="button"
                onClick={() => {
                  setIsSignUp(false);
                  resetMessages();
                }}
                className={`ll-mode-btn ${!isSignUp ? 'active' : ''}`}
              >
                {t('signInTitle')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsSignUp(true);
                  resetMessages();
                }}
                className={`ll-mode-btn ${isSignUp ? 'active' : ''}`}
              >
                {t('registerTitle')}
              </button>
            </div>
          )}

          {isVerificationSent && role !== 'admin' ? (
            <div className="ll-form">
              <div>
                <h2 className="ll-role-title">{t('verifyEmailTitle')}</h2>
                <p className="ll-role-desc">
                  We have sent a confirmation link to <strong>{email}</strong>.
                </p>
              </div>

              <div className="ll-verify-box">
                <p>1. Open your email inbox (check Spam or Junk if needed).</p>
                <p>2. Click the <strong>Confirm your mail</strong> link.</p>
                <p>3. Come back here and sign in with your password.</p>
              </div>

              <button
                type="button"
                onClick={handleResendVerification}
                className="ll-submit"
                disabled={loading}
              >
                {loading ? t('loading') : t('resendVerification')}
              </button>

              <div className="ll-verify-actions">
                <button
                  type="button"
                  onClick={() => {
                    setIsVerificationSent(false);
                    setIsSignUp(true);
                    resetMessages();
                  }}
                  className="ll-text-btn"
                >
                  ← Change Email
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsVerificationSent(false);
                    setIsSignUp(false);
                    resetMessages();
                  }}
                  className="ll-text-btn"
                >
                  {t('backToSignIn')} →
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="ll-form">
              <div>
                <h2 className="ll-role-title">
                  {role === 'admin'
                    ? t('adminPortal')
                    : isForgotPassword
                    ? `Reset ${role} Password`
                    : `${role} ${isSignUp ? 'Registration' : 'Sign In'}`}
                </h2>
                <p className="ll-role-desc">
                  {role === 'admin'
                    ? 'Sign in with your Supabase Administrator account.'
                    : isForgotPassword
                    ? `Enter your registered ${role} email and we will send you a reset link.`
                    : isSignUp
                    ? `Create your ${role} account. We will send a verification link to your email.`
                    : `Access your ${role} portal to continue with Lunch Leaf.`}
                </p>
              </div>

              {isSignUp && role !== 'admin' && !isForgotPassword && (
                <input
                  type="text"
                  placeholder="Full Name"
                  className="ll-input"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              )}

              <input
                type="email"
                placeholder={
                  role === 'admin'
                    ? 'Admin Email'
                    : role === 'host'
                    ? 'Business Email'
                    : 'Email Address'
                }
                className="ll-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              {!isForgotPassword && (
                <input
                  type="password"
                  placeholder={role === 'admin' ? 'Admin Password' : 'Password'}
                  className="ll-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              )}

              {!isSignUp && !isForgotPassword && (
                <div className="ll-forgot-row">
                  <button
                    type="button"
                    onClick={() => {
                      setIsForgotPassword(true);
                      resetMessages();
                    }}
                    className="ll-text-btn"
                  >
                    {t('forgotPassword')}
                  </button>
                </div>
              )}

              <button
                type="submit"
                className={`ll-submit ${role === 'admin' ? 'amber' : ''}`}
                disabled={loading}
              >
                {loading
                  ? t('loading')
                  : isForgotPassword
                  ? t('sendResetLink')
                  : role === 'admin'
                  ? 'Sign In as Admin'
                  : isSignUp
                  ? 'Create Account & Send Link'
                  : `Sign In as ${role}`}
              </button>

              {isForgotPassword && (
                <div className="ll-secondary-action">
                  <button
                    type="button"
                    onClick={() => {
                      setIsForgotPassword(false);
                      resetMessages();
                    }}
                    className="ll-text-btn"
                  >
                    ← {t('backToSignIn')}
                  </button>
                </div>
              )}
            </form>
          )}

          <p className="ll-footer-note">
            Wrapped with love ♥ Lunch Leaf, Kochi
          </p>
        </div>
      </div>
    </div>
  );
}