'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  supabase,
  getRoleDashboardPath,
  normalizeRole,
  type Profile,
  type UserRole,
} from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import '@/lib/portal.css';

interface AuthGuardProps {
  allowedRoles: UserRole[];
  children: (profile: Profile) => React.ReactNode;
}

export function AuthGuard({ allowedRoles, children }: AuthGuardProps) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [status, setStatus] = useState<'loading' | 'authorized' | 'unauthenticated' | 'forbidden'>('loading');
  const router = useRouter();
  const { t } = useI18n();

  const allowedKey = allowedRoles.join(',');

  useEffect(() => {
    let active = true;

    const verify = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!active) return;

        if (!session?.user) {
          setStatus('unauthenticated');
          router.replace('/login');
          return;
        }

        const user = session.user;
        const fallbackRole = normalizeRole(user.user_metadata?.role);
        const fallbackProfile: Profile = {
          id: user.id,
          full_name:
            typeof user.user_metadata?.full_name === 'string' &&
            user.user_metadata.full_name.trim()
              ? user.user_metadata.full_name.trim()
              : user.email?.split('@')[0] || 'User',
          email: user.email || '',
          phone: null,
          role: fallbackRole,
          approval_status: fallbackRole === 'host' ? 'pending_approval' : 'verified',
          id_verified: false,
          created_at: user.created_at,
        };

        let resolved: Profile = fallbackProfile;
        try {
          const { data } = await supabase
            .from('profiles')
            .select('id, full_name, email, phone, role, approval_status, id_verified, created_at')
            .eq('id', user.id)
            .maybeSingle();

          if (data) {
            resolved = {
              ...fallbackProfile,
              ...data,
              role: normalizeRole(data.role || fallbackRole),
              full_name: data.full_name?.trim() || fallbackProfile.full_name,
              email: data.email || fallbackProfile.email,
            };
          }
        } catch {}

        if (!active) return;

        const allowed = allowedKey.split(',') as UserRole[];
        if (!allowed.includes(resolved.role)) {
          setProfile(resolved);
          setStatus('forbidden');
          return;
        }

        setProfile(resolved);
        setStatus('authorized');
      } catch {
        if (active) {
          setStatus('unauthenticated');
          router.replace('/login');
        }
      }
    };

    void verify();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setProfile(null);
        setStatus('unauthenticated');
        router.replace('/login');
      } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        void verify();
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [allowedKey, router]);

  if (status === 'loading') {
    return (
      <div className="ll-portal-page">
        <div className="ll-guard-card">
          <h2>{t('loading')}</h2>
          <p>{t('checkingAccount')}</p>
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return (
      <div className="ll-portal-page">
        <div className="ll-guard-card">
          <h2>Sign In Required</h2>
          <p>Please sign in to access this Lunch Leaf portal.</p>
          <Link href="/login" className="ll-btn ll-btn-primary">
            {t('signIn')}
          </Link>
        </div>
      </div>
    );
  }

  if (status === 'forbidden' && profile) {
    const correctPath = getRoleDashboardPath(profile.role);
    return (
      <div className="ll-portal-page">
        <div className="ll-guard-card">
          <h2>Access Restricted</h2>
          <p>
            Your account role is <strong>{profile.role}</strong>. You can only access your own role-specific portal.
          </p>
          <div className="ll-btn-row" style={{ justifyContent: 'center' }}>
            <Link href={correctPath} className="ll-btn ll-btn-primary">
              Go to My Dashboard
            </Link>
            <Link href="/" className="ll-btn ll-btn-outline">
              {t('backHome')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) return null;

  return <>{children(profile)}</>;
}
