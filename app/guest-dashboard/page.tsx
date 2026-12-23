'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { BookingChat, useBookingUnreadCounts } from '@/components/BookingChat';
import { ChatModal } from '@/components/ChatModal';
import { DishPhotoGallery } from '@/components/DishPhotoGallery';
import { PrintableInvoice } from '@/components/PrintableInvoice';
import { VerificationUploadCard } from '@/components/VerificationUploadCard';
import {
  supabase,
  calculateKeralaGst,
  formatINR,
  formatPaymentMethod,
  formatSupabaseError,
  getLocalDateIso,
  isBookingLocationUnlocked,
  type Booking,
  type BookingStatus,
  type DishCategory,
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

const CATEGORY_FILTERS: Array<'All' | DishCategory> = [
  'All',
  'Breakfast',
  'Lunch',
  'Dinner',
  'Snacks',
];

function getTodayIso(): string {
  return getLocalDateIso();
}

function getStatusBadgeClass(status: BookingStatus): string {
  if (isBookingLocationUnlocked(status)) return 'll-badge ll-badge-green';
  if (status === 'cancelled') return 'll-badge ll-badge-red';
  return 'll-badge ll-badge-amber';
}

function GuestDashboardContent({ profile: initialProfile }: { profile: Profile }) {
  const { t } = useI18n();
  const [profile, setProfile] = useState<Profile>(initialProfile);
  const [tab, setTab] = useState<'menus' | 'bookings' | 'kyc'>('menus');
  const [categoryFilter, setCategoryFilter] = useState<'All' | DishCategory>('All');
  const [dietFilter, setDietFilter] = useState<'all' | 'veg' | 'non_veg'>('all');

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

  // Chat & Invoice state
  const [openChatBookingId, setOpenChatBookingId] = useState<string | null>(null);
  const [inquiryDish, setInquiryDish] = useState<Listing | null>(null);
  const [invoiceBooking, setInvoiceBooking] = useState<Booking | null>(null);

  useEffect(() => {
    setProfile(initialProfile);
  }, [initialProfile]);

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
      // 1. Load active, admin-approved listings strictly via public_listings (NO private address/maps columns)
      let loadedListings: Listing[] = [];
      const viewRes = await supabase
        .from('public_listings')
        .select('*')
        .order('created_at', { ascending: false });

      if (!viewRes.error && viewRes.data) {
        loadedListings = viewRes.data as Listing[];
      } else {
        // Safe fallback: select ONLY non-private public columns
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
            return !hp || hp.approval_status === 'verified' || hp.approval_status === 'approved';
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
      const listingMap = new Map<string, Listing>();
      loadedListings.forEach((l) => listingMap.set(l.id, l));

      const missingListingIds = Array.from(
        new Set(rawBookings.map((b) => b.listing_id).filter((id) => !listingMap.has(id)))
      );
      if (missingListingIds.length > 0) {
        const { data: extraListings } = await supabase
          .from('public_listings')
          .select('id, title, area_name')
          .in('id', missingListingIds);
        (extraListings || []).forEach((l) => listingMap.set(l.id, l as Listing));
      }

      // Fetch host display names (never exposing email or phone)
      const bookingHostIds = Array.from(new Set(rawBookings.map((b) => b.host_id)));
      const hostNameMap = new Map<string, string>();
      if (bookingHostIds.length > 0) {
        const { data: hostProfiles } = await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', bookingHostIds);
        (hostProfiles || []).forEach((h) =>
          hostNameMap.set(h.id, h.full_name?.trim() || 'Lunch Leaf Host')
        );
      }

      // Post-confirmation privacy: fetch exact full_address, landmark, google_maps_link ONLY when unlocked
      const enriched: Booking[] = await Promise.all(
        rawBookings.map(async (b) => {
          const listing = listingMap.get(b.listing_id);
          let revealed_address = '';
          let revealed_landmark = '';
          let revealed_maps_url = '';
          let listing_area_name = listing?.area_name || '';

          if (isBookingLocationUnlocked(b.booking_status)) {
            const locRes = await supabase.rpc('get_booking_location', { p_booking_id: b.id });
            if (!locRes.error && Array.isArray(locRes.data) && locRes.data[0]) {
              const loc = locRes.data[0];
              listing_area_name = loc.area_name || listing_area_name;
              revealed_address = loc.full_address || loc.address || '';
              revealed_landmark = loc.landmark || '';
              revealed_maps_url = loc.google_maps_link || loc.maps_url || '';
            }
          }

          return {
            ...b,
            listing_title: listing?.title || 'Homemade Kerala Meal',
            listing_area_name,
            guest_name: profile.full_name || 'Guest',
            guest_email: profile.email || '',
            host_name: hostNameMap.get(b.host_id) || 'Lunch Leaf Host',
            revealed_address,
            revealed_landmark,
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

  // Real-time stock updates when other guests place orders or hosts restock
  useEffect(() => {
    const channel = supabase
      .channel('ll-guest-listings-stock')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'listings' },
        (payload) => {
          const updated = payload.new as { id?: string; available_slots?: number; is_active?: boolean };
          if (!updated?.id) return;
          setListings((prev) =>
            prev.map((item) =>
              item.id === updated.id
                ? {
                    ...item,
                    available_slots:
                      typeof updated.available_slots === 'number'
                        ? updated.available_slots
                        : item.available_slots,
                    is_active:
                      typeof updated.is_active === 'boolean' ? updated.is_active : item.is_active,
                  }
                : item
            )
          );
          setSelectedListing((prev) =>
            prev && prev.id === updated.id && typeof updated.available_slots === 'number'
              ? { ...prev, available_slots: updated.available_slots }
              : prev
          );
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  const filteredListings = useMemo(() => {
    return listings.filter((item) => {
      if (categoryFilter !== 'All' && (item.category || 'Lunch') !== categoryFilter) {
        return false;
      }
      if (dietFilter !== 'all' && (item.diet_type || 'veg') !== dietFilter) {
        return false;
      }
      return true;
    });
  }, [listings, categoryFilter, dietFilter]);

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

    if (selectedListing.available_slots <= 0) {
      setError(`"${selectedListing.title}" is currently sold out.`);
      return;
    }

    if (quantity > selectedListing.available_slots) {
      setError(
        `Only ${selectedListing.available_slots} left for "${selectedListing.title}". Please lower your quantity.`
      );
      return;
    }

    setSubmitting(true);
    setError('');
    setSuccess('');
    try {
      const { data: rpcData, error: rpcError } = await supabase.rpc(
        'place_order_and_deduct_stock',
        {
          p_listing_id: selectedListing.id,
          p_quantity: quantity,
          p_booking_date: bookingDate,
          p_slot_time: slotTime,
          p_payment_method: paymentMethod,
          p_notes: notes.trim() || null,
        }
      );

      if (rpcError) {
        console.error('[LunchLeaf Guest] place_order_and_deduct_stock failed:', rpcError);
        throw rpcError;
      }

      const result = rpcData as
        | { remaining_stock?: number; total_amount?: number; advance_amount?: number; payment_status?: string }
        | null;
      const nextStock =
        typeof result?.remaining_stock === 'number'
          ? result.remaining_stock
          : Math.max(0, selectedListing.available_slots - quantity);

      setListings((prev) =>
        prev.map((item) =>
          item.id === selectedListing.id ? { ...item, available_slots: nextStock } : item
        )
      );

      const confirmedTitle = selectedListing.title;
      setSelectedListing(null);
      if (paymentMethod === 'cash') {
        setSuccess(
          `Order placed for "${confirmedTitle}" (×${quantity})! Payment method: Cash (Pay at Dine-in). Payment stays pending until marked paid by your host or admin.`
        );
      } else {
        setSuccess(
          `Booking requested for "${confirmedTitle}" (×${quantity})! Advance test payment (${formatINR(
            result?.advance_amount ?? checkoutTotals.advanceAmount
          )}) recorded via ${formatPaymentMethod(paymentMethod)}. Exact address & Google Maps link unlock once your host confirms.`
        );
      }
      setTab('bookings');
      await loadData();
    } catch (err) {
      setError(formatSupabaseError(err, 'Failed to submit booking.'));
      await loadData();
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

  const confirmedCount = bookings.filter((b) => isBookingLocationUnlocked(b.booking_status)).length;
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
            {(profile.id_verified || profile.verification_status === 'verified') && (
              <span className="ll-badge ll-badge-green">KYC Verified</span>
            )}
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
          <button
            type="button"
            className={`ll-portal-tab ${tab === 'kyc' ? 'active' : ''}`}
            onClick={() => setTab('kyc')}
          >
            Verification (Optional)
          </button>
        </div>

        {loading ? (
          <div className="ll-empty">{t('loading')}</div>
        ) : tab === 'menus' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Category & Diet Filters */}
            <div className="ll-btn-row" style={{ justifyContent: 'space-between' }}>
              <div className="ll-btn-row">
                {CATEGORY_FILTERS.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`ll-btn ll-btn-sm ${categoryFilter === cat ? 'll-btn-primary' : 'll-btn-outline'}`}
                    onClick={() => setCategoryFilter(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="ll-btn-row">
                {(['all', 'veg', 'non_veg'] as const).map((diet) => (
                  <button
                    key={diet}
                    type="button"
                    className={`ll-btn ll-btn-sm ${dietFilter === diet ? 'll-btn-amber' : 'll-btn-outline'}`}
                    onClick={() => setDietFilter(diet)}
                  >
                    {diet === 'all' ? 'All Diets' : diet === 'veg' ? 'Veg' : 'Non-Veg'}
                  </button>
                ))}
              </div>
            </div>

            {filteredListings.length === 0 ? (
              <div className="ll-empty">{t('noListings')}</div>
            ) : (
              <div className="ll-card-grid">
                {filteredListings.map((item) => (
                  <article key={item.id} className="ll-surface">
                    <DishPhotoGallery images={item.image_urls} title={item.title} />

                    <div className="ll-dish-tags">
                      <span className="ll-badge ll-badge-slate">
                        <span className={`ll-diet-dot ${item.diet_type === 'non_veg' ? 'non_veg' : 'veg'}`} />
                        {item.diet_type === 'non_veg' ? 'Non-Veg' : 'Veg'}
                      </span>
                      <span className="ll-badge ll-badge-amber">{item.category || 'Lunch'}</span>
                      <span className="ll-badge ll-badge-slate">
                        {item.serving_window || '12:00 PM - 2:30 PM'}
                      </span>
                    </div>

                    <div className="ll-surface-header">
                      <div>
                        <h3 className="ll-surface-title">{item.title}</h3>
                        <p className="ll-surface-meta">
                          By {item.host_name || 'Verified Host'}
                          {(item.host_id_verified || item.host_verification_status === 'verified')
                            ? ' • Verified Kitchen'
                            : ''}
                        </p>
                      </div>
                      <span className="ll-price-tag">{formatINR(item.price_inr)}</span>
                    </div>

                    <p className="ll-surface-desc">
                      {item.description || 'Homemade Kerala meal lovingly prepared and wrapped fresh.'}
                    </p>

                    {/* General Area Only — Strictly Hide Exact Street Address & Maps Pin Before Confirmation */}
                    <div className="ll-privacy-box">
                      📍 <strong>Area:</strong> {item.area_name || 'Kochi'}
                      <div style={{ fontSize: 11.5, marginTop: 2 }}>
                        Exact street address & Google Maps link are shared after booking confirmation.
                      </div>
                    </div>

                    <div className="ll-btn-row" style={{ justifyContent: 'space-between', marginTop: 'auto' }}>
                      <span
                        className={`ll-badge ${
                          item.available_slots <= 0
                            ? 'll-badge-red'
                            : item.available_slots <= 3
                            ? 'll-badge-amber'
                            : 'll-badge-green'
                        }`}
                      >
                        {item.available_slots <= 0
                          ? 'Sold Out'
                          : item.available_slots <= 3
                          ? `Low Stock (${item.available_slots} left)`
                          : `${item.available_slots} slots left`}
                      </span>
                      <div className="ll-btn-row">
                        <button
                          type="button"
                          className="ll-btn ll-btn-outline ll-btn-sm"
                          onClick={() => setInquiryDish(item)}
                        >
                          💬 Message Host
                        </button>
                        <button
                          type="button"
                          className="ll-btn ll-btn-amber ll-btn-sm"
                          disabled={item.available_slots <= 0}
                          onClick={() => openCheckout(item)}
                        >
                          {item.available_slots <= 0 ? 'Sold Out' : `${t('bookNow')} →`}
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        ) : tab === 'bookings' ? (
          bookings.length === 0 ? (
            <div className="ll-empty">{t('noBookings')}</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {bookings.map((b) => {
                const gst = calculateKeralaGst(b.subtotal_amount);
                const isUnlocked = isBookingLocationUnlocked(b.booking_status);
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
                          {formatPaymentMethod(b.payment_method)} • {b.payment_status.replace('_', ' ')}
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
                          <div>
                            <strong>📍 {t('hostAddress')}:</strong>{' '}
                            {b.revealed_address || 'Address will be shared by host in chat.'}
                          </div>
                          {b.revealed_landmark && (
                            <div style={{ marginTop: 3 }}>
                              <strong>Landmark:</strong> {b.revealed_landmark}
                            </div>
                          )}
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
                        <>
                          🔒 <strong>Area:</strong> {b.listing_area_name || 'Kochi'} — {t('privacyLocked')}
                        </>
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

                        {isUnlocked && (
                          <button
                            type="button"
                            className="ll-btn ll-btn-outline ll-btn-sm"
                            onClick={() => setInvoiceBooking(b)}
                          >
                            🖨 Print Invoice
                          </button>
                        )}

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
          )
        ) : (
          <VerificationUploadCard
            profile={profile}
            mode="guest"
            onUpdated={(updates) => setProfile((prev) => ({ ...prev, ...updates }))}
          />
        )}
      </div>

      {/* Message Host Dish Inquiry Modal (No phone/email exposure) */}
      {inquiryDish && (
        <ChatModal
          isOpen={Boolean(inquiryDish)}
          onClose={() => setInquiryDish(null)}
          currentUserId={profile.id}
          currentUserName={profile.full_name}
          otherUserId={inquiryDish.host_id}
          otherUserName={inquiryDish.host_name || 'Verified Host'}
          otherRoleLabel="Host"
          dishId={inquiryDish.id}
          dishTitle={inquiryDish.title}
        />
      )}

      {/* Advance Checkout Modal */}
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
                  {formatINR(selectedListing.price_inr)} per meal • {selectedListing.area_name || 'Kochi'}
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
                  {(['cash', 'upi', 'card'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      className={`ll-payment-option ${paymentMethod === method ? 'active' : ''}`}
                      onClick={() => setPaymentMethod(method)}
                    >
                      {method === 'cash'
                        ? '💵 Cash (Pay at Dine-in)'
                        : method === 'upi'
                        ? '📱 Google Pay / UPI'
                        : '💳 Card'}
                    </button>
                  ))}
                </div>
              </div>

              {paymentMethod === 'cash' && (
                <div className="ll-privacy-box">
                  💵 Pay directly to your host at dine-in. Your order will be recorded as <strong>payment pending</strong> until your host or admin marks it <strong>paid</strong>.
                </div>
              )}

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
                <button
                  type="submit"
                  className="ll-btn ll-btn-amber"
                  disabled={submitting || selectedListing.available_slots <= 0}
                >
                  {submitting
                    ? t('loading')
                    : selectedListing.available_slots <= 0
                    ? 'Sold Out'
                    : paymentMethod === 'cash'
                    ? 'Confirm Order (Cash at Dine-in)'
                    : t('confirmAndPay')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {invoiceBooking && (
        <PrintableInvoice
          booking={invoiceBooking}
          onClose={() => setInvoiceBooking(null)}
        />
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
