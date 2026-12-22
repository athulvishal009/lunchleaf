'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { BookingChat, useBookingUnreadCounts } from '@/components/BookingChat';
import {
  supabase,
  calculateKeralaGst,
  formatINR,
  formatSupabaseError,
  type Booking,
  type BookingStatus,
  type Listing,
  type PaymentMethod,
  type Profile,
} from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import '@/lib/portal.css';

const TIME_SLOTS = [
  '12:00 PM - 1:00 PM',
  '1:00 PM - 2:00 PM',
  '2:00 PM - 3:00 PM',
  '6:30 PM - 7:30 PM',
  '7:30 PM - 8:30 PM',
  '8:30 PM - 9:30 PM',
];

function getTodayIso(): string {
  const d = new Date();
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function getStatusBadgeClass(status: BookingStatus): string {
  if (status === 'confirmed' || status === 'completed') return 'll-badge ll-badge-green';
  if (status === 'cancelled') return 'll-badge ll-badge-red';
  return 'll-badge ll-badge-amber';
}

function GuestDashboardContent({ profile }: { profile: Profile }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<'menus' | 'bookings'>('menus');
  const [listings, setListings] = useState<Listing[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Checkout modal state
  const [selectedListing, setSelectedListing] = useState<Listing | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [bookingDate, setBookingDate] = useState(getTodayIso());
  const [slotTime, setSlotTime] = useState(TIME_SLOTS[0]);
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('upi');
  const [upiId, setUpiId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Chat state
  const [openChatBookingId, setOpenChatBookingId] = useState<string | null>(null);

  const bookingIds = useMemo(() => bookings.map((b) => b.id), [bookings]);
  const { unreadMap, clearUnread } = useBookingUnreadCounts(
    profile.id,
    bookingIds,
    openChatBookingId
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // 1. Load active, admin-approved listings WITHOUT exposing address/maps_url
      let loadedListings: Listing[] = [];
      const viewRes = await supabase
        .from('public_listings')
        .select('id, host_id, title, description, price_inr, available_slots, is_active, created_at, host_name, host_approval_status, host_id_verified')
        .order('created_at', { ascending: false });

      if (!viewRes.error && viewRes.data) {
        loadedListings = viewRes.data as Listing[];
      } else {
        // Fallback if view isn't created yet: select strictly non-private columns
        const tableRes = await supabase
          .from('listings')
          .select('id, host_id, title, description, price_inr, available_slots, is_active, created_at')
          .eq('is_active', true)
          .order('created_at', { ascending: false });

        if (tableRes.error) {
          throw tableRes.error;
        }
        const raw = (tableRes.data || []) as Listing[];
        const hostIds = Array.from(new Set(raw.map((l) => l.host_id)));
        const hostMap = new Map<string, Profile>();
        if (hostIds.length > 0) {
          const { data: hostProfiles } = await supabase
            .from('profiles')
            .select('id, full_name, approval_status, id_verified')
            .in('id', hostIds);
          (hostProfiles || []).forEach((h) => hostMap.set(h.id, h as Profile));
        }
        loadedListings = raw
          .filter((l) => {
            const hp = hostMap.get(l.host_id);
            return !hp || hp.approval_status === 'verified';
          })
          .map((l) => ({
            ...l,
            host_name: hostMap.get(l.host_id)?.full_name || 'Verified Host',
            host_id_verified: hostMap.get(l.host_id)?.id_verified || false,
          }));
      }
      setListings(loadedListings);

      // 2. Load guest's own bookings
      const bookingsRes = await supabase
        .from('bookings')
        .select('id, guest_id, host_id, listing_id, booking_date, slot_time, quantity, subtotal_amount, gst_amount, total_amount, payment_method, payment_status, booking_status, notes, created_at')
        .eq('guest_id', profile.id)
        .order('created_at', { ascending: false });

      if (bookingsRes.error) {
        throw bookingsRes.error;
      }

      const rawBookings = (bookingsRes.data || []) as Booking[];
      const listingTitleMap = new Map<string, string>();
      loadedListings.forEach((l) => listingTitleMap.set(l.id, l.title));

      // Fetch any titles for inactive listings in past bookings
      const missingListingIds = Array.from(
        new Set(rawBookings.map((b) => b.listing_id).filter((id) => !listingTitleMap.has(id)))
      );
      if (missingListingIds.length > 0) {
        const { data: extraListings } = await supabase
          .from('listings')
          .select('id, title')
          .in('id', missingListingIds);
        (extraListings || []).forEach((l) => listingTitleMap.set(l.id, l.title));
      }

      // Fetch host names for bookings
      const bookingHostIds = Array.from(new Set(rawBookings.map((b) => b.host_id)));
      const hostNameMap = new Map<string, string>();
      if (bookingHostIds.length > 0) {
        const { data: hostProfiles } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .in('id', bookingHostIds);
        (hostProfiles || []).forEach((h) => hostNameMap.set(h.id, h.full_name || h.email || 'Host'));
      }

      // Post-confirmation privacy: fetch address & maps URL ONLY for confirmed/completed bookings
      const enriched: Booking[] = await Promise.all(
        rawBookings.map(async (b) => {
          let revealed_address = '';
          let revealed_maps_url = '';
          if (b.booking_status === 'confirmed' || b.booking_status === 'completed') {
            const locRes = await supabase.rpc('get_booking_location', { p_booking_id: b.id });
            if (!locRes.error && Array.isArray(locRes.data) && locRes.data[0]) {
              revealed_address = locRes.data[0].address || '';
              revealed_maps_url = locRes.data[0].maps_url || '';
            }
          }
          return {
            ...b,
            listing_title: listingTitleMap.get(b.listing_id) || 'Homemade Kerala Meal',
            host_name: hostNameMap.get(b.host_id) || 'Lunch Leaf Host',
            revealed_address,
            revealed_maps_url,
          };
        })
      );

      setBookings(enriched);
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not load guest dashboard data.'));
    } finally {
      setLoading(false);
    }
  }, [profile.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const checkoutTotals = useMemo(() => {
    if (!selectedListing) return calculateKeralaGst(0);
    return calculateKeralaGst(Number(selectedListing.price_inr) * quantity);
  }, [selectedListing, quantity]);

  const openCheckout = (listing: Listing) => {
    setSelectedListing(listing);
    setQuantity(1);
    setBookingDate(getTodayIso());
    setSlotTime(TIME_SLOTS[0]);
    setNotes('');
    setPaymentMethod('upi');
    setUpiId('');
    setError('');
    setSuccess('');
  };

  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedListing) return;

    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const payload = {
        guest_id: profile.id,
        host_id: selectedListing.host_id,
        listing_id: selectedListing.id,
        booking_date: bookingDate,
        slot_time: slotTime,
        quantity,
        subtotal_amount: checkoutTotals.subtotal,
        gst_amount: checkoutTotals.gstAmount,
        total_amount: checkoutTotals.totalAmount,
        payment_method: paymentMethod,
        payment_status: 'advance_paid',
        booking_status: 'pending',
        notes: notes.trim() || null,
      };

      const { error: insertError } = await supabase.from('bookings').insert(payload);
      if (insertError) throw insertError;

      setSelectedListing(null);
      setSuccess(
        `Booking requested for "${selectedListing.title}"! Advance test payment (${formatINR(
          checkoutTotals.advanceAmount
        )}) recorded via ${paymentMethod.toUpperCase()}. Exact address unlocks once your host confirms.`
      );
      setTab('bookings');
      await loadData();
    } catch (err) {
      setError(formatSupabaseError(err, 'Failed to submit booking.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelBooking = async (bookingId: string) => {
    setError('');
    try {
      const { error: updateError } = await supabase
        .from('bookings')
        .update({ booking_status: 'cancelled' })
        .eq('id', bookingId)
        .eq('guest_id', profile.id);
      if (updateError) throw updateError;
      setSuccess('Pending booking cancelled.');
      await loadData();
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not cancel booking.'));
    }
  };

  const confirmedCount = bookings.filter(
    (b) => b.booking_status === 'confirmed' || b.booking_status === 'completed'
  ).length;
  const totalSpent = bookings
    .filter((b) => b.booking_status !== 'cancelled')
    .reduce((acc, b) => acc + Number(b.total_amount || 0), 0);

  return (
    <div className="ll-portal-page">
      <div className="ll-portal-container">
        <div className="ll-portal-hero">
          <div>
            <div className="ll-portal-kicker">Lunch Leaf • Guest</div>
            <h1>{t('guestPortalTitle')}</h1>
            <p>{t('guestPortalDesc')}</p>
          </div>
          <div className="ll-portal-hero-actions">
            <span className="ll-badge ll-badge-amber">Hi, {profile.full_name}</span>
            <button type="button" className="ll-btn ll-btn-outline-light ll-btn-sm" onClick={() => void loadData()}>
              ↻ {t('refresh')}
            </button>
          </div>
        </div>

        <div className="ll-kpi-grid">
          <div className="ll-kpi-card">
            <div className="ll-kpi-label">{t('activeListings')}</div>
            <div className="ll-kpi-value">{listings.length}</div>
            <div className="ll-kpi-sub">Admin-verified Kerala kitchens</div>
          </div>
          <div className="ll-kpi-card">
            <div className="ll-kpi-label">{t('myBookings')}</div>
            <div className="ll-kpi-value">{bookings.length}</div>
            <div className="ll-kpi-sub">{confirmedCount} confirmed / completed</div>
          </div>
          <div className="ll-kpi-card">
            <div className="ll-kpi-label">Order Value</div>
            <div className="ll-kpi-value">{formatINR(totalSpent)}</div>
            <div className="ll-kpi-sub">Incl. 5% Kerala GST</div>
          </div>
        </div>

        {error && <div className="ll-alert ll-alert-error">{error}</div>}
        {success && <div className="ll-alert ll-alert-success">{success}</div>}

        <div className="ll-portal-tabs">
          <button
            type="button"
            className={`ll-portal-tab ${tab === 'menus' ? 'active' : ''}`}
            onClick={() => setTab('menus')}
          >
            {t('browseMeals')} ({listings.length})
          </button>
          <button
            type="button"
            className={`ll-portal-tab ${tab === 'bookings' ? 'active' : ''}`}
            onClick={() => setTab('bookings')}
          >
            {t('myBookings')} ({bookings.length})
          </button>
        </div>

        {loading ? (
          <div className="ll-empty">{t('loading')}</div>
        ) : tab === 'menus' ? (
          listings.length === 0 ? (
            <div className="ll-empty">{t('noListings')}</div>
          ) : (
            <div className="ll-card-grid">
              {listings.map((item) => (
                <article key={item.id} className="ll-surface">
                  <div className="ll-surface-header">
                    <div>
                      <h3 className="ll-surface-title">{item.title}</h3>
                      <p className="ll-surface-meta">
                        By {item.host_name || 'Verified Host'}
                        {item.host_id_verified ? ' • ID Verified' : ''}
                      </p>
                    </div>
                    <span className="ll-price-tag">{formatINR(item.price_inr)}</span>
                  </div>
                  <p className="ll-surface-desc">
                    {item.description || 'Homemade Kerala meal lovingly prepared and wrapped fresh.'}
                  </p>
                  <div className="ll-btn-row" style={{ justifyContent: 'space-between', marginTop: 'auto' }}>
                    <span className={`ll-badge ${item.available_slots > 0 ? 'll-badge-green' : 'll-badge-red'}`}>
                      {item.available_slots > 0
                        ? `${item.available_slots} slots left`
                        : 'Sold out'}
                    </span>
                    <button
                      type="button"
                      className="ll-btn ll-btn-amber ll-btn-sm"
                      disabled={item.available_slots <= 0}
                      onClick={() => openCheckout(item)}
                    >
                      {t('bookNow')} →
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )
        ) : bookings.length === 0 ? (
          <div className="ll-empty">{t('noBookings')}</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {bookings.map((b) => {
              const gst = calculateKeralaGst(b.subtotal_amount);
              const isUnlocked =
                b.booking_status === 'confirmed' || b.booking_status === 'completed';
              const isChatOpen = openChatBookingId === b.id;
              const unread = unreadMap[b.id] || 0;

              return (
                <article key={b.id} className="ll-surface">
                  <div className="ll-surface-header" style={{ flexWrap: 'wrap' }}>
                    <div>
                      <h3 className="ll-surface-title">
                        {b.listing_title}{' '}
                        <span style={{ fontWeight: 500, fontSize: 14, color: '#5C6F68' }}>
                          × {b.quantity}
                        </span>
                      </h3>
                      <p className="ll-surface-meta">
                        Host: <strong>{b.host_name}</strong> •{' '}
                        {b.booking_date ? `${b.booking_date} • ` : ''}
                        {b.slot_time}
                      </p>
                    </div>
                    <div className="ll-btn-row">
                      <span className={getStatusBadgeClass(b.booking_status)}>
                        {b.booking_status}
                      </span>
                      <span className="ll-badge ll-badge-slate">
                        {b.payment_method.toUpperCase()} • {b.payment_status.replace('_', ' ')}
                      </span>
                    </div>
                  </div>

                  {/* Kerala GST Breakdown */}
                  <div className="ll-summary-box">
                    <div className="ll-summary-row">
                      <span>{t('subtotal')}</span>
                      <span>{formatINR(b.subtotal_amount)}</span>
                    </div>
                    <div className="ll-summary-row">
                      <span>CGST (2.5%)</span>
                      <span>{formatINR(gst.cgst)}</span>
                    </div>
                    <div className="ll-summary-row">
                      <span>SGST (2.5%)</span>
                      <span>{formatINR(gst.sgst)}</span>
                    </div>
                    <div className="ll-summary-row total">
                      <span>{t('totalAmount')}</span>
                      <span>{formatINR(b.total_amount)}</span>
                    </div>
                  </div>

                  {/* Post-Confirmation Privacy Box */}
                  <div className={`ll-privacy-box ${isUnlocked ? 'unlocked' : ''}`}>
                    {isUnlocked ? (
                      <>
                        <strong>📍 {t('hostAddress')}:</strong>{' '}
                        {b.revealed_address || 'Address shared by host — message below if needed.'}
                        {b.revealed_maps_url && (
                          <div>
                            <a
                              href={b.revealed_maps_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="ll-maps-link"
                            >
                              {t('openInMaps')} ↗
                            </a>
                          </div>
                        )}
                      </>
                    ) : (
                      <>🔒 {t('privacyLocked')}</>
                    )}
                  </div>

                  <div className="ll-btn-row" style={{ justifyContent: 'space-between' }}>
                    <div className="ll-btn-row">
                      <button
                        type="button"
                        className="ll-btn ll-btn-primary ll-btn-sm"
                        onClick={() => {
                          if (isChatOpen) {
                            setOpenChatBookingId(null);
                          } else {
                            setOpenChatBookingId(b.id);
                            clearUnread(b.id);
                          }
                        }}
                      >
                        💬 {t('chatWithHost')}
                        {unread > 0 && <span className="ll-badge-unread">{unread}</span>}
                      </button>

                      {b.booking_status === 'pending' && (
                        <button
                          type="button"
                          className="ll-btn ll-btn-danger ll-btn-sm"
                          onClick={() => void handleCancelBooking(b.id)}
                        >
                          {t('cancel')}
                        </button>
                      )}
                    </div>
                    <span style={{ fontSize: 11.5, color: '#64746E' }}>
                      Ref: #{b.id.slice(0, 8).toUpperCase()}
                    </span>
                  </div>

                  {isChatOpen && (
                    <BookingChat
                      bookingId={b.id}
                      currentUserId={profile.id}
                      currentUserName={profile.full_name}
                      otherUserId={b.host_id}
                      otherUserName={b.host_name || 'Host'}
                      otherRoleLabel={t('host')}
                      onClose={() => setOpenChatBookingId(null)}
                      onMessagesRead={clearUnread}
                    />
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Advance Checkout Modal (UPI / Card / Net Banking — Mock/Test Ready for Razorpay/Cashfree) */}
      {selectedListing && (
        <div
          className="ll-modal-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedListing(null);
          }}
        >
          <div className="ll-modal-card">
            <div className="ll-modal-head">
              <div>
                <h3>{selectedListing.title}</h3>
                <div style={{ fontSize: 12, color: '#CFE0D9', marginTop: 2 }}>
                  {formatINR(selectedListing.price_inr)} per meal • {selectedListing.available_slots} slots open
                </div>
              </div>
              <button
                type="button"
                className="ll-btn ll-btn-outline-light ll-btn-sm"
                onClick={() => setSelectedListing(null)}
              >
                ×
              </button>
            </div>

            <form onSubmit={handleConfirmBooking} className="ll-modal-body">
              <div className="ll-form-grid">
                <div className="ll-field">
                  <label htmlFor="bk-date">{t('date')}</label>
                  <input
                    id="bk-date"
                    type="date"
                    className="ll-input"
                    min={getTodayIso()}
                    value={bookingDate}
                    onChange={(e) => setBookingDate(e.target.value)}
                    required
                  />
                </div>
                <div className="ll-field">
                  <label htmlFor="bk-qty">{t('quantity')}</label>
                  <input
                    id="bk-qty"
                    type="number"
                    min={1}
                    max={Math.max(1, selectedListing.available_slots)}
                    className="ll-input"
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                    required
                  />
                </div>
              </div>

              <div className="ll-field">
                <label htmlFor="bk-slot">{t('timeSlot')}</label>
                <select
                  id="bk-slot"
                  className="ll-select"
                  value={slotTime}
                  onChange={(e) => setSlotTime(e.target.value)}
                >
                  {TIME_SLOTS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>

              <div className="ll-field">
                <label htmlFor="bk-notes">{t('specialNotes')}</label>
                <textarea
                  id="bk-notes"
                  className="ll-textarea"
                  placeholder="Less spicy, extra chammanthi, allergies..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div className="ll-field">
                <label>{t('paymentMethod')}</label>
                <div className="ll-payment-grid">
                  {(['upi', 'card', 'netbanking'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      className={`ll-payment-option ${paymentMethod === method ? 'active' : ''}`}
                      onClick={() => setPaymentMethod(method)}
                    >
                      {method === 'upi' ? '📱 UPI' : method === 'card' ? '💳 Card' : '🏦 Net Banking'}
                    </button>
                  ))}
                </div>
              </div>

              {paymentMethod === 'upi' && (
                <div className="ll-field">
                  <label htmlFor="upi-id">UPI ID (Test Mode)</label>
                  <input
                    id="upi-id"
                    type="text"
                    className="ll-input"
                    placeholder="name@okhdfcbank (optional for test)"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                  />
                </div>
              )}

              <div className="ll-summary-box">
                <div className="ll-summary-row">
                  <span>{t('subtotal')} ({quantity} × {formatINR(selectedListing.price_inr)})</span>
                  <span>{formatINR(checkoutTotals.subtotal)}</span>
                </div>
                <div className="ll-summary-row">
                  <span>CGST (2.5%)</span>
                  <span>{formatINR(checkoutTotals.cgst)}</span>
                </div>
                <div className="ll-summary-row">
                  <span>SGST (2.5%)</span>
                  <span>{formatINR(checkoutTotals.sgst)}</span>
                </div>
                <div className="ll-summary-row total">
                  <span>{t('totalAmount')}</span>
                  <span>{formatINR(checkoutTotals.totalAmount)}</span>
                </div>
                <div className="ll-summary-row" style={{ color: '#D97706', fontWeight: 700, marginTop: 4 }}>
                  <span>{t('advanceDue')}</span>
                  <span>{formatINR(checkoutTotals.advanceAmount)}</span>
                </div>
              </div>

              <div className="ll-privacy-box">
                🔒 {t('privacyLocked')}
                <div style={{ marginTop: 4, fontSize: 11.5 }}>
                  Mock checkout mode — ready to connect Razorpay / Cashfree later. No real payment is charged.
                </div>
              </div>

              <div className="ll-btn-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="ll-btn ll-btn-outline"
                  onClick={() => setSelectedListing(null)}
                >
                  {t('cancel')}
                </button>
                <button type="submit" className="ll-btn ll-btn-amber" disabled={submitting}>
                  {submitting ? t('loading') : t('confirmAndPay')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function GuestDashboardPage() {
  return (
    <AuthGuard allowedRoles={['guest']}>
      {(profile) => <GuestDashboardContent profile={profile} />}
    </AuthGuard>
  );
}
