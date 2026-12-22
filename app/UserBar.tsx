'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  supabase,
  getRoleDashboardPath,
  normalizeRole,
  resolveUserRole,
  type UserRole,
} from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';

interface ActiveUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

function buildUserFromMetadata(
  id: string,
  email: string | undefined,
  metadata: Record<string, unknown> | undefined
): ActiveUser {
  const fullName =
    typeof metadata?.full_name === 'string' && metadata.full_name.trim()
      ? metadata.full_name.trim()
      : email?.split('@')[0] || 'User';

  return {
    id,
    name: fullName,
    email: email || '',
    role: normalizeRole(metadata?.role),
  };
}

export function UserBar() {
  const [user, setUser] = useState<ActiveUser | null>(null);
  const [checking, setChecking] = useState(true);
  const pathname = usePathname();
  const router = useRouter();
  const { locale, toggleLocale, t } = useI18n();

  const resolveProfile = useCallback(
    async (
      userId: string,
      email: string | undefined,
      metadata: Record<string, unknown> | undefined
    ): Promise<ActiveUser> => {
      const fallback = buildUserFromMetadata(userId, email, metadata);
      try {
        const { data, error: profileError } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();

        if (profileError) {
          console.error(
            '[LunchLeaf UserBar] Failed to read profile from public.profiles:',
            profileError.message,
            profileError
          );
          return fallback;
        }

        if (data) {
          return {
            id: userId,
            name:
              typeof data.full_name === 'string' && data.full_name.trim()
                ? data.full_name.trim()
                : fallback.name,
            email: data.email || fallback.email,
            role: resolveUserRole(data, metadata?.role),
          };
        }
      } catch (err) {
        console.error('[LunchLeaf UserBar] Unexpected error reading profile:', err);
      }
      return fallback;
    },
    []
  );

  // Sync live Supabase auth events (login, email verification, logout, token refresh)
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        const optimistic = buildUserFromMetadata(
          session.user.id,
          session.user.email,
          session.user.user_metadata
        );
        setUser(optimistic);
        setChecking(false);

        void resolveProfile(
          session.user.id,
          session.user.email,
          session.user.user_metadata
        ).then((resolved) => {
          setUser(resolved);
          try {
            localStorage.setItem('ll_user', JSON.stringify(resolved));
          } catch {}
        });
      } else if (event === 'SIGNED_OUT') {
        try {
          localStorage.removeItem('ll_user');
        } catch {}
        setUser(null);
        setChecking(false);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [resolveProfile]);

  // Verify current session on navigation
  useEffect(() => {
    let isActive = true;

    const loadUser = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!isActive) return;

        if (session?.user) {
          const resolved = await resolveProfile(
            session.user.id,
            session.user.email,
            session.user.user_metadata
          );
          if (!isActive) return;
          setUser(resolved);
          try {
            localStorage.setItem('ll_user', JSON.stringify(resolved));
          } catch {}
          return;
        }

        setUser(null);
      } catch {
        if (isActive) setUser(null);
      } finally {
        if (isActive) setChecking(false);
      }
    };

    void loadUser();

    return () => {
      isActive = false;
    };
  }, [pathname, resolveProfile]);

  const handleSignOut = async () => {
    try {
      await supabase.auth.signOut();
    } catch {}
    try {
      localStorage.removeItem('ll_user');
    } catch {}
    setUser(null);
    router.push('/login');
    router.refresh();
  };

  // Hide bar on /login and /reset-password
  if (pathname === '/login' || pathname === '/reset-password') {
    return null;
  }

  const dashboardHref = user ? getRoleDashboardPath(user.role) : '/login';
  const dashboardLabel =
    user?.role === 'host'
      ? t('hostDashboard')
      : user?.role === 'admin'
      ? t('adminPortal')
      : t('guestDashboard');

  return (
    <div className="ll-userbar">
      <style>{`
        .ll-userbar {
          width: 100%;
          box-sizing: border-box;
          background-color: #1A3C34;
          color: #FBF9F5;
          padding: 8px 20px;
          font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          font-size: 13px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }
        .ll-userbar-info {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .ll-userbar-badge {
          background-color: #D97706;
          color: #FFFFFF;
          padding: 2px 9px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 700;
          text-transform: capitalize;
        }
        .ll-userbar-email {
          color: #CFE0D9;
          font-size: 12px;
        }
        .ll-userbar-actions {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .ll-userbar-link {
          color: #FBF9F5;
          text-decoration: none;
          font-weight: 600;
          font-size: 12px;
          padding: 4px 10px;
          border-radius: 6px;
          background-color: rgba(251, 249, 245, 0.12);
          transition: background-color 0.2s ease;
        }
        .ll-userbar-link:hover {
          background-color: rgba(251, 249, 245, 0.22);
        }
        .ll-userbar-lang {
          background-color: rgba(251, 249, 245, 0.08);
          color: #FCD34D;
          border: 1px solid rgba(252, 211, 77, 0.4);
          border-radius: 999px;
          padding: 3px 10px;
          font-size: 11.5px;
          font-weight: 700;
          cursor: pointer;
          transition: background-color 0.2s ease;
        }
        .ll-userbar-lang:hover {
          background-color: rgba(252, 211, 77, 0.16);
        }
        .ll-userbar-btn {
          background-color: transparent;
          color: #FBF9F5;
          border: 1px solid rgba(251, 249, 245, 0.45);
          border-radius: 6px;
          padding: 4px 12px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: background-color 0.2s ease;
        }
        .ll-userbar-btn:hover {
          background-color: rgba(251, 249, 245, 0.14);
        }
        .ll-userbar-signin {
          background-color: #D97706;
          color: #FFFFFF;
          border: none;
          border-radius: 6px;
          padding: 5px 14px;
          font-size: 12px;
          font-weight: 600;
          text-decoration: none;
        }
        .ll-userbar-signin:hover {
          background-color: #B45309;
        }
      `}</style>

      {checking ? (
        <span className="ll-userbar-email">{t('checkingAccount')}</span>
      ) : user ? (
        <div className="ll-userbar-info">
          <span>
            {t('hi')} <strong>{user.name}</strong>
          </span>
          <span className="ll-userbar-badge">{t(user.role)}</span>
          {user.email && (
            <span className="ll-userbar-email">({user.email})</span>
          )}
        </div>
      ) : (
        <span className="ll-userbar-email">{t('notSignedIn')}</span>
      )}

      <div className="ll-userbar-actions">
        <button
          type="button"
          onClick={toggleLocale}
          className="ll-userbar-lang"
          aria-label="Toggle language"
        >
          {locale === 'en' ? 'EN / മലയാളം' : 'മലയാളം / EN'}
        </button>

        {user ? (
          <>
            <Link href={dashboardHref} className="ll-userbar-link">
              {dashboardLabel}
            </Link>
            <button
              type="button"
              onClick={handleSignOut}
              className="ll-userbar-btn"
            >
              {t('signOut')}
            </button>
          </>
        ) : (
          <Link href="/login" className="ll-userbar-signin">
            {t('signIn')}
          </Link>
        )}
      </div>
    </div>
  );
}
