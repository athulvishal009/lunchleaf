'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

interface ActiveUser {
  id?: string;
  name: string;
  email: string;
  role: string;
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
  const role =
    typeof metadata?.role === 'string' && metadata.role.trim()
      ? metadata.role.trim()
      : 'guest';

  return {
    id,
    name: fullName,
    email: email || '',
    role,
  };
}

export function UserBar() {
  const [user, setUser] = useState<ActiveUser | null>(null);
  const [checking, setChecking] = useState(true);
  const pathname = usePathname();
  const router = useRouter();

  // Supabase login, email confirmation, logout മാറ്റങ്ങൾ തത്സമയം അറിയാൻ
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        const activeUser = buildUserFromMetadata(
          session.user.id,
          session.user.email,
          session.user.user_metadata
        );
        setUser(activeUser);
        try {
          localStorage.setItem('ll_user', JSON.stringify(activeUser));
        } catch {}
        setChecking(false);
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
  }, []);

  // പേജ് മാറുമ്പോൾ നിലവിലെ session (അല്ലെങ്കിൽ Admin login) പരിശോധിക്കാൻ
  useEffect(() => {
    let isActive = true;

    const loadUser = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!isActive) return;

        if (session?.user) {
          const activeUser = buildUserFromMetadata(
            session.user.id,
            session.user.email,
            session.user.user_metadata
          );
          setUser(activeUser);
          try {
            localStorage.setItem('ll_user', JSON.stringify(activeUser));
          } catch {}
          return;
        }

        // Admin-ന്റെ localStorage login പരിശോധന
        try {
          const stored = localStorage.getItem('ll_user');
          if (stored) {
            const parsed = JSON.parse(stored);
            if (parsed?.role === 'admin' && parsed?.email) {
              setUser({
                name: parsed.name || 'Admin',
                email: parsed.email,
                role: 'admin',
              });
              return;
            }
          }
        } catch {}

        setUser(null);
      } catch {
        if (isActive) setUser(null);
      } finally {
        if (isActive) setChecking(false);
      }
    };

    loadUser();

    return () => {
      isActive = false;
    };
  }, [pathname]);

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

  // ലോഗിൻ പേജിൽ ഈ ബാർ കാണിക്കേണ്ടതില്ല
  if (pathname === '/login') {
    return null;
  }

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
          padding: 2px 8px;
          border-radius: 999px;
          font-size: 11px;
          font-weight: 600;
          text-transform: capitalize;
        }
        .ll-userbar-email {
          color: #CFE0D9;
          font-size: 12px;
        }
        .ll-userbar-actions {
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .ll-userbar-link {
          color: #FBF9F5;
          text-decoration: none;
          font-weight: 600;
          font-size: 12px;
        }
        .ll-userbar-link:hover {
          text-decoration: underline;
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
        <span className="ll-userbar-email">Checking account...</span>
      ) : user ? (
        <>
          <div className="ll-userbar-info">
            <span>
              Hi, <strong>{user.name}</strong>
            </span>
            <span className="ll-userbar-badge">{user.role}</span>
            {user.email && (
              <span className="ll-userbar-email">({user.email})</span>
            )}
          </div>
          <div className="ll-userbar-actions">
            {user.role === 'host' && (
              <Link href="/host-dashboard" className="ll-userbar-link">
                Host Dashboard
              </Link>
            )}
            {user.role === 'admin' && (
              <Link href="/admin-portal" className="ll-userbar-link">
                Admin Portal
              </Link>
            )}
            <button
              type="button"
              onClick={handleSignOut}
              className="ll-userbar-btn"
            >
              Sign Out
            </button>
          </div>
        </>
      ) : (
        <>
          <span className="ll-userbar-email">Not signed in</span>
          <div className="ll-userbar-actions">
            <Link href="/login" className="ll-userbar-signin">
              Sign In
            </Link>
          </div>
        </>
      )}
    </div>
  );
}