'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase, formatSupabaseError, type ChatMessage } from '@/lib/supabase';
import { checkMessageForContactInfo } from '@/lib/contactFilter';
import { useI18n } from '@/lib/i18n';

interface BookingChatProps {
  bookingId: string;
  currentUserId: string;
  currentUserName: string;
  otherUserId: string;
  otherUserName: string;
  otherRoleLabel: string;
  onClose?: () => void;
  onMessagesRead?: (bookingId: string) => void;
}

function getLastReadKey(userId: string, bookingId: string) {
  return `ll_chat_last_read_${userId}_${bookingId}`;
}

export function markBookingChatRead(userId: string, bookingId: string) {
  try {
    localStorage.setItem(getLastReadKey(userId, bookingId), new Date().toISOString());
  } catch {}
}

export function useBookingUnreadCounts(
  currentUserId: string | undefined,
  bookingIds: string[],
  openBookingId: string | null
) {
  const [unreadMap, setUnreadMap] = useState<Record<string, number>>({});
  const idsKey = bookingIds.slice().sort().join(',');

  const refreshUnread = useCallback(async () => {
    if (!currentUserId || !idsKey) return;
    const ids = idsKey.split(',');
    try {
      const { data, error } = await supabase
        .from('messages')
        .select('id, booking_id, sender_id, receiver_id, created_at')
        .in('booking_id', ids)
        .eq('receiver_id', currentUserId)
        .order('created_at', { ascending: false });

      if (error || !data) return;

      const counts: Record<string, number> = {};
      for (const msg of data) {
        if (msg.booking_id === openBookingId) continue;
        let lastRead = '';
        try {
          lastRead = localStorage.getItem(getLastReadKey(currentUserId, msg.booking_id)) || '';
        } catch {}
        if (!lastRead || msg.created_at > lastRead) {
          counts[msg.booking_id] = (counts[msg.booking_id] || 0) + 1;
        }
      }
      setUnreadMap(counts);
    } catch {}
  }, [currentUserId, idsKey, openBookingId]);

  useEffect(() => {
    if (!currentUserId || !idsKey) return;
    void refreshUnread();

    const channel = supabase
      .channel(`unread-tracker-${currentUserId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `receiver_id=eq.${currentUserId}`,
        },
        () => {
          void refreshUnread();
        }
      )
      .subscribe();

    const timer = window.setInterval(() => {
      void refreshUnread();
    }, 10000);

    return () => {
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [currentUserId, idsKey, refreshUnread]);

  const clearUnread = useCallback(
    (bookingId: string) => {
      if (!currentUserId) return;
      markBookingChatRead(currentUserId, bookingId);
      setUnreadMap((prev) => {
        if (!prev[bookingId]) return prev;
        const next = { ...prev };
        delete next[bookingId];
        return next;
      });
    },
    [currentUserId]
  );

  return { unreadMap, clearUnread, refreshUnread };
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return '';
  }
}

export function BookingChat({
  bookingId,
  currentUserId,
  currentUserName,
  otherUserId,
  otherUserName,
  otherRoleLabel,
  onClose,
  onMessagesRead,
}: BookingChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [isRealtime, setIsRealtime] = useState(false);
  const [hasNewIndicator, setHasNewIndicator] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef<number>(0);
  const { t } = useI18n();

  const scrollToBottom = useCallback((smooth = true) => {
    endRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'end' });
  }, []);

  const fetchMessages = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const { data, error: fetchError } = await supabase
          .from('messages')
          .select('id, booking_id, sender_id, receiver_id, content, created_at')
          .eq('booking_id', bookingId)
          .order('created_at', { ascending: true });

        if (fetchError) {
          if (!silent) setError(fetchError.message);
          return;
        }

        const rows = (data || []) as ChatMessage[];
        setMessages((prev) => {
          if (prev.length > 0 && rows.length > prev.length) {
            const latest = rows[rows.length - 1];
            if (latest.sender_id !== currentUserId) {
              setHasNewIndicator(true);
            }
          }
          return rows;
        });

        markBookingChatRead(currentUserId, bookingId);
        onMessagesRead?.(bookingId);
        setError('');
      } catch (err) {
        if (!silent) setError(formatSupabaseError(err, 'Could not load chat messages.'));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [bookingId, currentUserId, onMessagesRead]
  );

  // Initial load + Realtime subscription + clean polling fallback
  useEffect(() => {
    void fetchMessages(false);

    const channel = supabase
      .channel(`booking-chat-${bookingId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `booking_id=eq.${bookingId}`,
        },
        (payload) => {
          const incoming = payload.new as ChatMessage;
          setMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            if (incoming.sender_id !== currentUserId) {
              setHasNewIndicator(true);
            }
            return [...prev, incoming];
          });
          markBookingChatRead(currentUserId, bookingId);
          onMessagesRead?.(bookingId);
        }
      )
      .subscribe((status) => {
        setIsRealtime(status === 'SUBSCRIBED');
      });

    // Polling fallback keeps chat synced even if Realtime publication is disabled
    const pollTimer = window.setInterval(() => {
      void fetchMessages(true);
    }, 5000);

    return () => {
      window.clearInterval(pollTimer);
      void supabase.removeChannel(channel);
    };
  }, [bookingId, currentUserId, fetchMessages, onMessagesRead]);

  // Smooth auto-scroll when messages arrive
  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      scrollToBottom(prevCountRef.current > 0);
      prevCountRef.current = messages.length;
    }
  }, [messages.length, scrollToBottom]);

  useEffect(() => {
    if (!hasNewIndicator) return;
    const timer = window.setTimeout(() => setHasNewIndicator(false), 4000);
    return () => window.clearTimeout(timer);
  }, [hasNewIndicator]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;

    const contactCheck = checkMessageForContactInfo(content);
    if (contactCheck.hasRestrictedContact) {
      setError(contactCheck.warning || 'Please do not share phone numbers or emails in chat.');
      return;
    }

    setSending(true);
    setError('');
    try {
      const { data, error: insertError } = await supabase
        .from('messages')
        .insert({
          booking_id: bookingId,
          sender_id: currentUserId,
          receiver_id: otherUserId,
          content,
        })
        .select('id, booking_id, sender_id, receiver_id, content, created_at')
        .single();

      if (insertError) {
        setError(insertError.message);
        return;
      }

      if (data) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.id) ? prev : [...prev, data as ChatMessage]
        );
      }
      setDraft('');
      markBookingChatRead(currentUserId, bookingId);
      onMessagesRead?.(bookingId);
    } catch (err) {
      setError(formatSupabaseError(err, 'Failed to send message.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="ll-chat-shell" role="region" aria-label={`Chat with ${otherUserName}`}>
      <div className="ll-chat-header">
        <div>
          <p className="ll-chat-title">
            {otherUserName} <span style={{ opacity: 0.78, fontWeight: 500 }}>({otherRoleLabel})</span>
            {hasNewIndicator && (
              <span className="ll-badge-unread" style={{ marginLeft: 8 }}>
                {t('newMessage')}
              </span>
            )}
          </p>
          <p className="ll-chat-sub">{t('chatSubtitle')}</p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="ll-chat-status">
            <span className={`ll-chat-dot ${isRealtime ? '' : 'polling'}`} />
            {isRealtime ? t('liveRealtime') : t('pollingMode')}
          </span>
          <button
            type="button"
            onClick={() => void fetchMessages(true)}
            className="ll-btn ll-btn-outline-light ll-btn-sm"
            style={{ padding: '3px 8px', fontSize: 11 }}
            title={t('refresh')}
          >
            ↻
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="ll-btn ll-btn-outline-light ll-btn-sm"
              style={{ padding: '3px 8px', fontSize: 11 }}
            >
              ×
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="ll-alert ll-alert-error" style={{ margin: '10px 12px 0' }}>
          {error}
        </div>
      )}

      <div className="ll-chat-messages">
        {loading ? (
          <div className="ll-chat-empty">{t('loading')}</div>
        ) : messages.length === 0 ? (
          <div className="ll-chat-empty">{t('noMessagesYet')}</div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.sender_id === currentUserId;
            const check = checkMessageForContactInfo(msg.content);
            return (
              <div
                key={msg.id}
                className={`ll-bubble-row ${isMine ? 'mine' : 'theirs'}`}
              >
                <span className="ll-bubble-sender">
                  {isMine ? currentUserName : otherUserName}
                </span>
                <div className="ll-bubble">
                  {check.hasRestrictedContact ? check.maskedText : msg.content}
                </div>
                <span className="ll-bubble-time">{formatTime(msg.created_at)}</span>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={handleSend} className="ll-chat-form">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('typeMessage')}
          className="ll-chat-input"
          disabled={sending}
        />
        <button
          type="submit"
          className="ll-btn ll-btn-amber ll-btn-sm"
          disabled={sending || !draft.trim()}
          style={{ borderRadius: 999, padding: '8px 16px' }}
        >
          {t('send')}
        </button>
      </form>
    </div>
  );
}
