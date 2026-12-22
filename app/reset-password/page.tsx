'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import '@/lib/portal.css';

export default function ResetPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const router = useRouter();
  const { t } = useI18n();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        setError(updateError.message);
      } else {
        setSuccess('Password updated successfully! Redirecting to Sign In...');
        setTimeout(() => {
          router.push('/login');
        }, 1400);
      }
    } catch {
      setError('Could not update password. Please reopen the reset link from your email.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ll-portal-page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className="ll-guard-card" style={{ width: '100%', maxWidth: 440, textAlign: 'left', margin: 0 }}>
        <div style={{ textAlign: 'center', marginBottom: 18 }}>
          <img
            src="/assets/lunch-leaf-logo.webp"
            alt="Lunch Leaf"
            style={{ height: 46, borderRadius: 8, marginBottom: 8 }}
          />
          <h2 style={{ marginBottom: 6 }}>{t('resetPasswordTitle')}</h2>
          <p style={{ marginBottom: 0 }}>Enter a new password for your Lunch Leaf account.</p>
        </div>

        {error && <div className="ll-alert ll-alert-error">{error}</div>}
        {success && <div className="ll-alert ll-alert-success">{success}</div>}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="ll-field">
            <label htmlFor="newPassword">New Password</label>
            <input
              id="newPassword"
              type="password"
              className="ll-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 6 characters"
              required
            />
          </div>

          <div className="ll-field">
            <label htmlFor="confirmPassword">Confirm New Password</label>
            <input
              id="confirmPassword"
              type="password"
              className="ll-input"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              required
            />
          </div>

          <button type="submit" className="ll-btn ll-btn-primary" disabled={loading}>
            {loading ? t('loading') : t('updatePassword')}
          </button>

          <Link href="/login" className="ll-btn ll-btn-outline" style={{ textAlign: 'center' }}>
            ← {t('backToSignIn')}
          </Link>
        </form>
      </div>
    </div>
  );
}
