'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase, formatSupabaseError, type ChatMessage } from '@/lib/supabase';
import { checkMessageForContactInfo } from '@/lib/contactFilter';

interface ChatModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUserId: string;
  currentUserName: string;
  otherUserId: string;
  otherUserName: string;
  otherRoleLabel: 'Host' | 'Guest';
  dishId?: string | null;
  dishTitle?: string | null;
  bookingId?: string | null;
  onThreadUpdated?: () => void;
}

function formatMsgTime(iso: string): string {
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

export function ChatModal({
  isOpen,
  onClose,
  currentUserId,
  currentUserName,
  otherUserId,
  otherUserName,
  otherRoleLabel,
  dishId = null,
  dishTitle = null,
  bookingId = null,
  onThreadUpdated,
}: ChatModalProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [safetyWarning, setSafetyWarning] = useState('');
  const [isRealtime, setIsRealtime] = useState(false);

  const endRef = useRef<HTMLDivElement | null>(null);
  const prevLenRef = useRef(0);

  const fetchThread = useCallback(
    async (silent = false) => {
      if (!isOpen || !currentUserId || !otherUserId) return;
      if (!silent) setLoading(true);
      try {
        let query = supabase
          .from('messages')
          .select('id, booking_id, dish_id, sender_id, receiver_id, content, is_read, created_at')
          .or(
            `and(sender_id.eq.${currentUserId},receiver_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},receiver_id.eq.${currentUserId})`
          )
          .order('created_at', { ascending: true });

        if (bookingId) {
          query = query.eq('booking_id', bookingId);
        } else if (dishId) {
          query = query.eq('dish_id', dishId);
        }

        const { data, error: fetchError } = await query;
        if (fetchError) {
          if (!silent) setError(fetchError.message);
          return;
        }

        const rows = (data || []) as ChatMessage[];
        setMessages(rows);
        setError('');

        // Mark unread incoming messages as read (best-effort)
        const unreadIds = rows
          .filter((m) => m.receiver_id === currentUserId && m.is_read === false)
          .map((m) => m.id);
        if (unreadIds.length > 0) {
          void supabase
            .from('messages')
            .update({ is_read: true })
            .in('id', unreadIds)
            .eq('receiver_id', currentUserId)
            .then(() => {
              onThreadUpdated?.();
            });
        }
      } catch (err) {
        if (!silent) setError(formatSupabaseError(err, 'Could not load conversation.'));
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [isOpen, currentUserId, otherUserId, bookingId, dishId, onThreadUpdated]
  );

  useEffect(() => {
    if (!isOpen) return;
    prevLenRef.current = 0;
    setSafetyWarning('');
    setError('');
    void fetchThread(false);

    const channelKey = `chat-modal-${[currentUserId, otherUserId].sort().join('-')}-${bookingId || dishId || 'general'}`;
    const channel = supabase
      .channel(channelKey)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
        },
        (payload) => {
          const incoming = payload.new as ChatMessage;
          const isBetweenUs =
            (incoming.sender_id === currentUserId && incoming.receiver_id === otherUserId) ||
            (incoming.sender_id === otherUserId && incoming.receiver_id === currentUserId);
          if (!isBetweenUs) return;
          if (bookingId && incoming.booking_id !== bookingId) return;
          if (!bookingId && dishId && incoming.dish_id !== dishId) return;

          setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
          if (incoming.receiver_id === currentUserId) {
            void supabase
              .from('messages')
              .update({ is_read: true })
              .eq('id', incoming.id)
              .eq('receiver_id', currentUserId);
            onThreadUpdated?.();
          }
        }
      )
      .subscribe((status) => {
        setIsRealtime(status === 'SUBSCRIBED');
      });

    const poll = window.setInterval(() => {
      void fetchThread(true);
    }, 5000);

    return () => {
      window.clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [isOpen, currentUserId, otherUserId, bookingId, dishId, fetchThread, onThreadUpdated]);

  useEffect(() => {
    if (!isOpen) return;
    if (messages.length > prevLenRef.current) {
      endRef.current?.scrollIntoView({
        behavior: prevLenRef.current > 0 ? 'smooth' : 'auto',
        block: 'end',
      });
      prevLenRef.current = messages.length;
    }
  }, [isOpen, messages.length]);

  if (!isOpen) return null;

  const handleDraftChange = (value: string) => {
    setDraft(value);
    const check = checkMessageForContactInfo(value);
    setSafetyWarning(check.hasRestrictedContact ? check.warning || '' : '');
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;

    // Privacy filter: block phone numbers & emails before sending
    const check = checkMessageForContactInfo(content);
    if (check.hasRestrictedContact) {
      setSafetyWarning(check.warning || 'Contact details are blocked in chat.');
      return;
    }

    setSending(true);
    setError('');
    try {
      const payload: Record<string, unknown> = {
        sender_id: currentUserId,
        receiver_id: otherUserId,
        content,
        is_read: false,
      };
      if (bookingId) payload.booking_id = bookingId;
      if (dishId) payload.dish_id = dishId;

      const { data, error: insertError } = await supabase
        .from('messages')
        .insert(payload)
        .select('id, booking_id, dish_id, sender_id, receiver_id, content, is_read, created_at')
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
      setSafetyWarning('');
      onThreadUpdated?.();
    } catch (err) {
      setError(formatSupabaseError(err, 'Failed to send message.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="ll-modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ll-chat-modal-card" role="dialog" aria-modal="true" aria-label={`Chat with ${otherUserName}`}>
        <div className="ll-chat-shell">
          <div className="ll-chat-header">
            <div>
              <p className="ll-chat-title">
                {otherUserName}{' '}
                <span style={{ opacity: 0.8, fontWeight: 500 }}>({otherRoleLabel})</span>
              </p>
              <p className="ll-chat-sub">
                {dishTitle ? `About: ${dishTitle} • ` : ''}
                Private in-app chat (no phone/email sharing)
              </p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="ll-chat-status">
                <span className={`ll-chat-dot ${isRealtime ? '' : 'polling'}`} />
                {isRealtime ? 'Live' : 'Auto-sync'}
              </span>
              <button
                type="button"
                onClick={onClose}
                className="ll-btn ll-btn-outline-light ll-btn-sm"
                style={{ padding: '4px 10px' }}
              >
                ×
              </button>
            </div>
          </div>

          {error && (
            <div className="ll-alert ll-alert-error" style={{ margin: '10px 12px 0' }}>
              {error}
            </div>
          )}

          <div className="ll-chat-messages">
            {loading ? (
              <div className="ll-chat-empty">Loading conversation...</div>
            ) : messages.length === 0 ? (
              <div className="ll-chat-empty">
                No messages yet. Ask about spice level, ingredients, or pickup/dining timings!
              </div>
            ) : (
              messages.map((msg) => {
                const isMine = msg.sender_id === currentUserId;
                const displayCheck = checkMessageForContactInfo(msg.content);
                return (
                  <div
                    key={msg.id}
                    className={`ll-bubble-row ${isMine ? 'mine' : 'theirs'}`}
                  >
                    <span className="ll-bubble-sender">
                      {isMine ? currentUserName : otherUserName}
                    </span>
                    <div className="ll-bubble">
                      {displayCheck.hasRestrictedContact ? displayCheck.maskedText : msg.content}
                    </div>
                    <span className="ll-bubble-time">{formatMsgTime(msg.created_at)}</span>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          {safetyWarning && <div className="ll-chat-warning">🛡️ {safetyWarning}</div>}

          <form onSubmit={handleSend} className="ll-chat-form">
            <input
              type="text"
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              placeholder="Ask about timings, spice level, or menu..."
              className="ll-chat-input"
              disabled={sending}
            />
            <button
              type="submit"
              className="ll-btn ll-btn-amber ll-btn-sm"
              disabled={sending || !draft.trim()}
              style={{ borderRadius: 999, padding: '8px 16px' }}
            >
              {sending ? '...' : 'Send'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
