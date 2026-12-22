'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { BookingChat, useBookingUnreadCounts } from '@/components/BookingChat';
import {
  supabase,
  formatINR,
  formatSupabaseError,
  type ApprovalStatus,
  type Booking,
  type BookingStatus,
  type Listing,
  type Profile,
} from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import '@/lib/portal.css';

function getApprovalBadge(status: ApprovalStatus): string {
  if (status === 'verified') return 'll-badge ll-badge-green';
  if (status === 'suspended') return 'll-badge ll-badge-red';
  return 'll-badge ll-badge-amber';
}

function getBookingBadge(status: BookingStatus): string {
  if (status === 'confirmed' || status === 'completed') return 'll-badge ll-badge-green';
  if (status === 'cancelled') return 'll-badge ll-badge-red';
  return 'll-badge ll-badge-amber';
}

function HostDashboardContent({ profile }: { profile: Profile }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<'bookings' | 'listings'>('bookings');
  const [listings, setListings] = useState<Listing[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Listing editor state
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priceInr, setPriceInr] = useState('120');
  const [availableSlots, setAvailableSlots] = useState('10');
  const [address, setAddress] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [savingListing, setSavingListing] = useState(false);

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
      const [listingsRes, bookingsRes] = await Promise.all([
        supabase
          .from('listings')
          .select('id, host_id, title, description, price_inr, available_slots, is_active, address, maps_url, created_at')
          .eq('host_id', profile.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('bookings')
          .select('id, guest_id, host_id, listing_id, booking_date, slot_time, quantity, subtotal_amount, gst_amount, total_amount, payment_method, payment_status, booking_status, notes, created_at')
          .eq('host_id', profile.id)
          .order('created_at', { ascending: false }),
      ]);

      if (listingsRes.error) throw listingsRes.error;
      if (bookingsRes.error) throw bookingsRes.error;

      const myListings = (listingsRes.data || []) as Listing[];
      setListings(myListings);

      const titleMap = new Map<string, string>();
      myListings.forEach((l) => titleMap.set(l.id, l.title));

      const rawBookings = (bookingsRes.data || []) as Booking[];
      const guestIds = Array.from(new Set(rawBookings.map((b) => b.guest_id)));
      const guestMap = new Map<string, { name: string; email: string }>();

      if (guestIds.length > 0) {
        const { data: guestProfiles } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .in('id', guestIds);
        (guestProfiles || []).forEach((g) =>
          guestMap.set(g.id, { name: g.full_name || g.email || 'Guest', email: g.email || '' })
        );
      }

      setBookings(
        rawBookings.map((b) => ({
          ...b,
          listing_title: titleMap.get(b.listing_id) || 'Homemade Meal',
          guest_name: guestMap.get(b.guest_id)?.name || 'Guest',
          guest_email: guestMap.get(b.guest_id)?.email || '',
        }))
      );
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not load host dashboard.'));
    } finally {
      setLoading(false);
    }
  }, [profile.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const resetForm = () => {
    setEditingListingId(null);
    setTitle('');
    setDescription('');
    setPriceInr('120');
    setAvailableSlots('10');
    setAddress('');
    setMapsUrl('');
  };

  const handleEditClick = (item: Listing) => {
    setEditingListingId(item.id);
    setTitle(item.title);
    setDescription(item.description || '');
    setPriceInr(String(item.price_inr));
    setAvailableSlots(String(item.available_slots));
    setAddress(item.address || '');
    setMapsUrl(item.maps_url || '');
    setTab('listings');
  };

  const handleSaveListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSavingListing(true);
    setError('');
    setSuccess('');

    try {
      const payload = {
        host_id: profile.id,
        title: title.trim(),
        description: description.trim(),
        price_inr: Math.max(0, Number(priceInr) || 0),
        available_slots: Math.max(0, Math.floor(Number(availableSlots) || 0)),
        address: address.trim(),
        maps_url: mapsUrl.trim(),
      };

      if (editingListingId) {
        const { error: updateError } = await supabase
          .from('listings')
          .update(payload)
          .eq('id', editingListingId)
          .eq('host_id', profile.id);
        if (updateError) throw updateError;
        setSuccess('Listing updated successfully.');
      } else {
        const { error: insertError } = await supabase
          .from('listings')
          .insert({ ...payload, is_active: true });
        if (insertError) throw insertError;
        setSuccess('New dish listing created!');
      }

      resetForm();
      await loadData();
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not save listing.'));
    } finally {
      setSavingListing(false);
    }
  };

  const handleToggleListing = async (item: Listing) => {
    setError('');
    try {
      const { error: updateError } = await supabase
        .from('listings')
        .update({ is_active: !item.is_active })
        .eq('id', item.id)
        .eq('host_id', profile.id);
      if (updateError) throw updateError;
      setSuccess(`"${item.title}" is now ${!item.is_active ? 'active' : 'inactive'}.`);
      await loadData();
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not toggle listing status.'));
    }
  };

  const handleBookingStatus = async (bookingId: string, status: BookingStatus) => {
    setError('');
    try {
      const updateFields: { booking_status: BookingStatus; payment_status?: string } = {
        booking_status: status,
      };
      if (status === 'completed') updateFields.payment_status = 'paid';
      if (status === 'cancelled') updateFields.payment_status = 'refunded';

      const { error: updateError } = await supabase
        .from('bookings')
        .update(updateFields)
        .eq('id', bookingId)
        .eq('host_id', profile.id);

      if (updateError) throw updateError;
      setSuccess(`Booking marked as ${status}.`);
      await loadData();
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not update booking status.'));
    }
  };

  const completedRevenue = bookings
    .filter((b) => b.booking_status === 'completed')
    .reduce((acc, b) => acc + Number(b.subtotal_amount || 0), 0);
  const payoutEstimate = Number((completedRevenue * 0.9).toFixed(2));

  return (
    <div className="ll-portal-page">
      <div className="ll-portal-container">
        <div className="ll-portal-hero">
          <div>
            <div className="ll-portal-kicker">Lunch Leaf • Host</div>
            <h1>{t('hostPortalTitle')}</h1>
            <p>{t('hostPortalDesc')}</p>
          </div>
          <div className="ll-portal-hero-actions">
            <span className={getApprovalBadge(profile.approval_status)}>
              {profile.approval_status.replace('_', ' ')}
            </span>
            {profile.id_verified && (
              <span className="ll-badge ll-badge-green">ID Verified</span>
            )}
            <button type="button" className="ll-btn ll-btn-outline-light ll-btn-sm" onClick={() => void loadData()}>
              ↻ {t('refresh')}
            </button>
          </div>
        </div>

        {profile.approval_status === 'pending_approval' && (
          <div className="ll-alert ll-alert-info">
            Your host profile is awaiting Admin verification. You can prepare your menu listings now — they will appear to guests as soon as an admin approves your account.
          </div>
        )}
        {profile.approval_status === 'suspended' && (
          <div className="ll-alert ll-alert-error">
            Your host account is currently suspended. Please contact Lunch Leaf support for assistance.
          </div>
        )}

        {/* Earnings Summary */}
        <div className="ll-kpi-grid">
          <div className="ll-kpi-card">
            <div className="ll-kpi-label">{t('totalOrders')}</div>
            <div className="ll-kpi-value">{bookings.length}</div>
            <div className="ll-kpi-sub">
              {bookings.filter((b) => b.booking_status === 'pending').length} pending confirmation
            </div>
          </div>
          <div className="ll-kpi-card">
            <div className="ll-kpi-label">{t('completedRevenue')}</div>
            <div className="ll-kpi-value">{formatINR(completedRevenue)}</div>
            <div className="ll-kpi-sub">Excl. 5% Kerala GST</div>
          </div>
          <div className="ll-kpi-card">
            <div className="ll-kpi-label">{t('payoutEstimate')}</div>
            <div className="ll-kpi-value" style={{ color: '#D97706' }}>
              {formatINR(payoutEstimate)}
            </div>
            <div className="ll-kpi-sub">After 10% platform fee</div>
          </div>
          <div className="ll-kpi-card">
            <div className="ll-kpi-label">{t('activeListings')}</div>
            <div className="ll-kpi-value">{listings.filter((l) => l.is_active).length}</div>
            <div className="ll-kpi-sub">{listings.length} total dishes</div>
          </div>
        </div>

        {error && <div className="ll-alert ll-alert-error">{error}</div>}
        {success && <div className="ll-alert ll-alert-success">{success}</div>}

        <div className="ll-portal-tabs">
          <button
            type="button"
            className={`ll-portal-tab ${tab === 'bookings' ? 'active' : ''}`}
            onClick={() => setTab('bookings')}
          >
            {t('incomingBookings')} ({bookings.length})
          </button>
          <button
            type="button"
            className={`ll-portal-tab ${tab === 'listings' ? 'active' : ''}`}
            onClick={() => setTab('listings')}
          >
            {t('myListings')} ({listings.length})
          </button>
        </div>

        {loading ? (
          <div className="ll-empty">{t('loading')}</div>
        ) : tab === 'bookings' ? (
          bookings.length === 0 ? (
            <div className="ll-empty">No incoming bookings yet. Once guests reserve your meals, they will appear here.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {bookings.map((b) => {
                const isChatOpen = openChatBookingId === b.id;
                const unread = unreadMap[b.id] || 0;

                return (
                  <article key={b.id} className="ll-surface">
                    <div className="ll-surface-header" style={{ flexWrap: 'wrap' }}>
                      <div>
                        <h3 className="ll-surface-title">
                          {b.guest_name} — {b.listing_title} × {b.quantity}
                        </h3>
                        <p className="ll-surface-meta">
                          {b.guest_email ? `${b.guest_email} • ` : ''}
                          {b.booking_date ? `${b.booking_date} • ` : ''}
                          {b.slot_time}
                        </p>
                      </div>
                      <div className="ll-btn-row">
                        <span className={getBookingBadge(b.booking_status)}>
                          {b.booking_status}
                        </span>
                        <span className="ll-price-tag" style={{ fontSize: 17 }}>
                          {formatINR(b.total_amount)}
                        </span>
                      </div>
                    </div>

                    {b.notes && (
                      <div className="ll-privacy-box">
                        <strong>Guest Notes:</strong> {b.notes}
                      </div>
                    )}

                    <div className="ll-btn-row" style={{ justifyContent: 'space-between' }}>
                      <div className="ll-btn-row">
                        {b.booking_status === 'pending' && (
                          <>
                            <button
                              type="button"
                              className="ll-btn ll-btn-primary ll-btn-sm"
                              onClick={() => void handleBookingStatus(b.id, 'confirmed')}
                            >
                              ✓ {t('acceptBooking')}
                            </button>
                            <button
                              type="button"
                              className="ll-btn ll-btn-danger ll-btn-sm"
                              onClick={() => void handleBookingStatus(b.id, 'cancelled')}
                            >
                              ✕ {t('rejectBooking')}
                            </button>
                          </>
                        )}
                        {b.booking_status === 'confirmed' && (
                          <button
                            type="button"
                            className="ll-btn ll-btn-amber ll-btn-sm"
                            onClick={() => void handleBookingStatus(b.id, 'completed')}
                          >
                            ✓ {t('markCompleted')}
                          </button>
                        )}
                        <button
                          type="button"
                          className="ll-btn ll-btn-outline ll-btn-sm"
                          onClick={() => {
                            if (isChatOpen) {
                              setOpenChatBookingId(null);
                            } else {
                              setOpenChatBookingId(b.id);
                              clearUnread(b.id);
                            }
                          }}
                        >
                          💬 {t('chatWithGuest')}
                          {unread > 0 && <span className="ll-badge-unread">{unread}</span>}
                        </button>
                      </div>
                      <span style={{ fontSize: 11.5, color: '#64746E' }}>
                        Payment: {b.payment_method.toUpperCase()} ({b.payment_status.replace('_', ' ')})
                      </span>
                    </div>

                    {isChatOpen && (
                      <BookingChat
                        bookingId={b.id}
                        currentUserId={profile.id}
                        currentUserName={profile.full_name}
                        otherUserId={b.guest_id}
                        otherUserName={b.guest_name || 'Guest'}
                        otherRoleLabel={t('guest')}
                        onClose={() => setOpenChatBookingId(null)}
                        onMessagesRead={clearUnread}
                      />
                    )}
                  </article>
                );
              })}
            </div>
          )
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {/* Create / Edit Listing Form */}
            <form onSubmit={handleSaveListing} className="ll-surface">
              <div className="ll-surface-header">
                <h3 className="ll-surface-title">
                  {editingListingId ? t('editListing') : t('createListing')}
                </h3>
                {editingListingId && (
                  <button type="button" className="ll-btn ll-btn-outline ll-btn-sm" onClick={resetForm}>
                    {t('cancel')}
                  </button>
                )}
              </div>

              <div className="ll-form-grid">
                <div className="ll-field">
                  <label htmlFor="hl-title">{t('listingTitle')}</label>
                  <input
                    id="hl-title"
                    type="text"
                    className="ll-input"
                    placeholder="e.g. Traditional Pothichoru (Fish Fry)"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="ll-field">
                  <label htmlFor="hl-price">{t('priceInr')}</label>
                  <input
                    id="hl-price"
                    type="number"
                    min="0"
                    step="1"
                    className="ll-input"
                    value={priceInr}
                    onChange={(e) => setPriceInr(e.target.value)}
                    required
                  />
                </div>
                <div className="ll-field">
                  <label htmlFor="hl-slots">{t('availableSlots')}</label>
                  <input
                    id="hl-slots"
                    type="number"
                    min="0"
                    className="ll-input"
                    value={availableSlots}
                    onChange={(e) => setAvailableSlots(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="ll-field">
                <label htmlFor="hl-desc">{t('description')}</label>
                <textarea
                  id="hl-desc"
                  className="ll-textarea"
                  placeholder="Describe the dishes, banana-leaf wrapping, spice level, and sides..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="ll-form-grid">
                <div className="ll-field">
                  <label htmlFor="hl-addr">{t('streetAddress')}</label>
                  <input
                    id="hl-addr"
                    type="text"
                    className="ll-input"
                    placeholder="House name, road, landmark, Ernakulam"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    required
                  />
                </div>
                <div className="ll-field">
                  <label htmlFor="hl-maps">{t('mapsUrl')}</label>
                  <input
                    id="hl-maps"
                    type="url"
                    className="ll-input"
                    placeholder="https://maps.google.com/..."
                    value={mapsUrl}
                    onChange={(e) => setMapsUrl(e.target.value)}
                  />
                </div>
              </div>

              <div className="ll-btn-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="ll-btn ll-btn-amber"
                  disabled={savingListing || profile.approval_status === 'suspended'}
                >
                  {savingListing ? t('loading') : editingListingId ? t('save') : t('createListing')}
                </button>
              </div>
            </form>

            {/* Host's Listings */}
            {listings.length === 0 ? (
              <div className="ll-empty">No menu listings yet. Add your first homemade Kerala meal above!</div>
            ) : (
              <div className="ll-card-grid">
                {listings.map((item) => (
                  <article key={item.id} className="ll-surface">
                    <div className="ll-surface-header">
                      <div>
                        <h3 className="ll-surface-title">{item.title}</h3>
                        <p className="ll-surface-meta">{item.available_slots} slots available</p>
                      </div>
                      <span className="ll-price-tag">{formatINR(item.price_inr)}</span>
                    </div>
                    <p className="ll-surface-desc">{item.description}</p>
                    <div className="ll-privacy-box">
                      <strong>Private Address:</strong> {item.address || 'Not set'}
                    </div>
                    <div className="ll-btn-row" style={{ justifyContent: 'space-between', marginTop: 'auto' }}>
                      <span className={`ll-badge ${item.is_active ? 'll-badge-green' : 'll-badge-slate'}`}>
                        {item.is_active ? t('active') : t('inactive')}
                      </span>
                      <div className="ll-btn-row">
                        <button
                          type="button"
                          className="ll-btn ll-btn-outline ll-btn-sm"
                          onClick={() => handleEditClick(item)}
                        >
                          {t('edit')}
                        </button>
                        <button
                          type="button"
                          className={`ll-btn ll-btn-sm ${item.is_active ? 'll-btn-danger' : 'll-btn-primary'}`}
                          onClick={() => void handleToggleListing(item)}
                        >
                          {item.is_active ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function HostDashboardPage() {
  return (
    <AuthGuard allowedRoles={['host']}>
      {(profile) => <HostDashboardContent profile={profile} />}
    </AuthGuard>
  );
}
