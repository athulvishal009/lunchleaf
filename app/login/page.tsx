'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';

// Supabase Client Initialize ചെയ്യുന്നു
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export default function Login() {
  const [role, setRole] = useState<'guest' | 'host' | 'admin'>('guest');
  const [isSignUp, setIsSignUp] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [isOtpStep, setIsOtpStep] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [otp, setOtp] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const router = useRouter();

  const resetMessages = () => {
    setError('');
    setSuccessMsg('');
  };

  const resetFlows = () => {
    setIsForgotPassword(false);
    setIsOtpStep(false);
    setOtp('');
    resetMessages();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setLoading(true);

    try {
      // 1. Forgot password flow (Guest & Host)
      if (isForgotPassword && role !== 'admin') {
        if (!email.trim()) {
          setError('Please enter your registered email address.');
          setLoading(false);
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
            `Password reset instructions have been sent to ${email}. Please check your inbox.`
          );
        }
        setLoading(false);
        return;
      }

      // 2. Email OTP Verification step (Guest & Host Registration)
      if (isOtpStep && role !== 'admin') {
        const { data, error: verifyError } = await supabase.auth.verifyOtp({
          email: email.trim(),
          token: otp.trim(),
          type: 'signup',
        });

        if (verifyError) {
          setError(verifyError.message || 'Invalid OTP. Please enter the 6-digit code sent to your email.');
          setLoading(false);
          return;
        }

        if (data.user) {
          localStorage.setItem(
            'll_user',
            JSON.stringify({
              id: data.user.id,
              role,
              name: fullName.trim(),
              email: email.trim(),
            })
          );

          if (role === 'guest') {
            router.push('/');
          } else {
            router.push('/host-dashboard');
          }
        }
        setLoading(false);
        return;
      }

      // 3. Admin fixed credentials check
      if (role === 'admin') {
        if (email === 'admin@lunchleaf.com' && password === 'admin123') {
          localStorage.setItem(
            'll_user',
            JSON.stringify({ role: 'admin', name: 'Admin', email: email.trim() })
          );
          router.push('/admin-portal');
        } else {
          setError('Invalid Admin credentials. Please check your email and password.');
        }
        setLoading(false);
        return;
      }

      // 4. Guest & Host Registration -> Send real OTP via Supabase
      if (isSignUp) {
        if (!fullName.trim()) {
          setError('Please enter your full name.');
          setLoading(false);
          return;
        }

        const { error: signUpError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: fullName.trim(),
              role,
            },
          },
        });

        if (signUpError) {
          setError(signUpError.message);
          setLoading(false);
          return;
        }

        setIsOtpStep(true);
        setSuccessMsg(`A 6-digit verification OTP has been sent to ${email}.`);
        setLoading(false);
        return;
      }

      // 5. Guest & Host Sign In via Supabase
      const { data: signInData, error: signInError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (signInError) {
        setError(signInError.message);
        setLoading(false);
        return;
      }

      if (signInData.user) {
        const userRole = signInData.user.user_metadata?.role || role;
        const userName = signInData.user.user_metadata?.full_name || '';

        localStorage.setItem(
          'll_user',
          JSON.stringify({
            id: signInData.user.id,
            role: userRole,
            name: userName,
            email: signInData.user.email,
          })
        );

        if (userRole === 'guest') {
          router.push('/');
        } else if (userRole === 'host') {
          router.push('/host-dashboard');
        }
      }
    } catch (err) {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    resetMessages();
    setOtp('');
    setLoading(true);

    const { error: resendError } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim(),
    });

    if (resendError) {
      setError(resendError.message);
    } else {
      setSuccessMsg(`A new OTP has been resent to ${email}.`);
    }
    setLoading(false);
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
        .ll-back-link {
          width: 100%;
          max-width: 440px;
          margin-bottom: 16px;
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
        .ll-otp-input {
          text-align: center;
          font-size: 20px;
          font-weight: 700;
          letter-spacing: 0.35em;
        }
        .ll-forgot-row {
          display: flex;
          justify-content: flex-end;
          margin-top: -6px;
        }
        .ll-otp-actions {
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
        .ll-text-btn:hover {
          color: #B45309;
          text-decoration: underline;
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

      <Link href="/" className="ll-back-link">
        ← Back to Lunch Leaf
      </Link>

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
              {r}
            </button>
          ))}
        </div>

        <div className="ll-body">
          {error && <div className="ll-error">{error}</div>}
          {successMsg && <div className="ll-success">{successMsg}</div>}

          {role !== 'admin' && !isForgotPassword && !isOtpStep && (
            <div className="ll-mode-toggle">
              <button
                type="button"
                onClick={() => {
                  setIsSignUp(false);
                  resetMessages();
                }}
                className={`ll-mode-btn ${!isSignUp ? 'active' : ''}`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsSignUp(true);
                  resetMessages();
                }}
                className={`ll-mode-btn ${isSignUp ? 'active' : ''}`}
              >
                Register
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="ll-form">
            <div>
              <h2 className="ll-role-title">
                {role === 'admin'
                  ? 'Admin Portal'
                  : isOtpStep
                  ? 'Verify Your Email'
                  : isForgotPassword
                  ? `Reset ${role} Password`
                  : `${role} ${isSignUp ? 'Registration' : 'Sign In'}`}
              </h2>
              <p className="ll-role-desc">
                {role === 'admin'
                  ? 'Creator & Administrator Authorization.'
                  : isOtpStep
                  ? `Enter the 6-digit OTP sent to ${email} to activate your ${role} account.`
                  : isForgotPassword
                  ? `Enter your registered ${role} email and we will send you a reset link.`
                  : isSignUp
                  ? `Create your ${role} account to manage bookings and meals.`
                  : `Access your ${role} portal to continue with Lunch Leaf.`}
              </p>
            </div>

            {isOtpStep && role !== 'admin' ? (
              <>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="000000"
                  className="ll-input ll-otp-input"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                  required
                />

                <button type="submit" className="ll-submit" disabled={loading}>
                  {loading ? 'Verifying...' : 'Verify & Create Account'}
                </button>

                <div className="ll-otp-actions">
                  <button
                    type="button"
                    onClick={() => {
                      setIsOtpStep(false);
                      setOtp('');
                      resetMessages();
                    }}
                    className="ll-text-btn"
                  >
                    ← Change Email
                  </button>
                  <button
                    type="button"
                    onClick={handleResendOtp}
                    className="ll-text-btn"
                    disabled={loading}
                  >
                    Resend OTP
                  </button>
                </div>
              </>
            ) : (
              <>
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

                {role !== 'admin' && !isSignUp && !isForgotPassword && (
                  <div className="ll-forgot-row">
                    <button
                      type="button"
                      onClick={() => {
                        setIsForgotPassword(true);
                        resetMessages();
                      }}
                      className="ll-text-btn"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                <button
                  type="submit"
                  className={`ll-submit ${role === 'admin' ? 'amber' : ''}`}
                  disabled={loading}
                >
                  {loading
                    ? 'Please wait...'
                    : role === 'admin'
                    ? 'Authenticate Creator'
                    : isForgotPassword
                    ? 'Send Reset Link'
                    : isSignUp
                    ? 'Send Verification OTP'
                    : `Sign In as ${role}`}
                </button>

                {isForgotPassword && role !== 'admin' && (
                  <div className="ll-secondary-action">
                    <button
                      type="button"
                      onClick={() => {
                        setIsForgotPassword(false);
                        resetMessages();
                      }}
                      className="ll-text-btn"
                    >
                      ← Back to Sign In
                    </button>
                  </div>
                )}
              </>
            )}
          </form>

          <p className="ll-footer-note">
            Wrapped with love ♥ Lunch Leaf, Kochi
          </p>
        </div>
      </div>
    </div>
  );
}