'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthGuard } from '@/components/AuthGuard';
import { AccountReports } from '@/components/AccountReports';
import { BookingChat, useBookingUnreadCounts } from '@/components/BookingChat';
import { ChatModal } from '@/components/ChatModal';
import { DishPhotoGallery } from '@/components/DishPhotoGallery';
import { PrintableInvoice } from '@/components/PrintableInvoice';
import { VerificationUploadCard } from '@/components/VerificationUploadCard';
import { checkMessageForContactInfo } from '@/lib/contactFilter';
import {
  supabase,
  formatINR,
  formatPaymentMethod,
  formatSupabaseError,
  isBookingLocationUnlocked,
  type ApprovalStatus,
  type Booking,
  type BookingStatus,
  type ChatMessage,
  type DishCategory,
  type DietType,
  type Listing,
  type Profile,
} from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import '@/lib/portal.css';

const CATEGORIES: DishCategory[] = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
const DISH_BUCKET = 'dish-photos';

interface InboxThread {
  key: string;
  guestId: string;
  guestName: string;
  dishId: string | null;
  dishTitle: string | null;
  bookingId: string | null;
  lastMessage: string;
  lastAt: string;
  unreadCount: number;
}

interface PendingPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

function getApprovalBadge(status: ApprovalStatus): string {
  if (status === 'verified' || status === 'approved') return 'll-badge ll-badge-green';
  if (status === 'suspended') return 'll-badge ll-badge-red';
  return 'll-badge ll-badge-amber';
}

function getBookingBadge(status: BookingStatus): string {
  if (status === 'confirmed' || status === 'completed' || status === 'accepted' || status === 'paid') {
    return 'll-badge ll-badge-green';
  }
  if (status === 'cancelled') return 'll-badge ll-badge-red';
  return 'll-badge ll-badge-amber';
}

function HostDashboardContent({ profile: initialProfile }: { profile: Profile }) {
  const { t } = useI18n();
  const [profile, setProfile] = useState<Profile>(initialProfile);
  const [tab, setTab] = useState<'bookings' | 'listings' | 'reports' | 'inbox' | 'kyc'>('bookings');
  const [listings, setListings] = useState<Listing[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [threads, setThreads] = useState<InboxThread[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [savingStockId, setSavingStockId] = useState<string | null>(null);
  const [markingPaidId, setMarkingPaidId] = useState<string | null>(null);
  const [invoiceBooking, setInvoiceBooking] = useState<Booking | null>(null);

  // Listing editor state
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<DishCategory>('Lunch');
  const [dietType, setDietType] = useState<DietType>('veg');
  const [servingWindow, setServingWindow] = useState('12:00 PM - 2:30 PM');
  const [priceInr, setPriceInr] = useState('120');
  const [availableSlots, setAvailableSlots] = useState('10');
  const [areaName, setAreaName] = useState('');
  const [fullAddress, setFullAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [googleMapsLink, setGoogleMapsLink] = useState('');
  const [existingImageUrls, setExistingImageUrls] = useState<string[]>([]);
  const [pendingPhotos, setPendingPhotos] = useState<PendingPhoto[]>([]);
  const [savingListing, setSavingListing] = useState(false);

  // Chat state
  const [openChatBookingId, setOpenChatBookingId] = useState<string | null>(null);
  const [activeModalThread, setActiveModalThread] = useState<InboxThread | null>(null);

  useEffect(() => {
    setProfile(initialProfile);
  }, [initialProfile]);

  const bookingIds = useMemo(() => bookings.map((b) => b.id), [bookings]);
  const { unreadMap, clearUnread } = useBookingUnreadCounts(
    profile.id,
    bookingIds,
    openChatBookingId
  );

  const loadInbox = useCallback(
    async (listingTitleMap: Map<string, string>) => {
      try {
        const { data, error: msgError } = await supabase
          .from('messages')
          .select('id, booking_id, dish_id, sender_id, receiver_id, content, is_read, created_at')
          .or(`sender_id.eq.${profile.id},receiver_id.eq.${profile.id}`)
          .order('created_at', { ascending: false });

        if (msgError || !data) return;

        const rows = data as ChatMessage[];
        const otherIds = Array.from(
          new Set(rows.map((m) => (m.sender_id === profile.id ? m.receiver_id : m.sender_id)))
        );

        const nameMap = new Map<string, string>();
        if (otherIds.length > 0) {
          const { data: guestProfiles } = await supabase
            .from('profiles')
            .select('id, full_name')
            .in('id', otherIds);
          (guestProfiles || []).forEach((g) =>
            nameMap.set(g.id, g.full_name?.trim() || 'Guest')
          );
        }

        const grouped = new Map<string, InboxThread>();
        for (const msg of rows) {
          const guestId = msg.sender_id === profile.id ? msg.receiver_id : msg.sender_id;
          const scope = msg.booking_id
            ? `bk:${msg.booking_id}`
            : msg.dish_id
            ? `dish:${msg.dish_id}`
            : 'gen';
          const key = `${guestId}|${scope}`;

          const existing = grouped.get(key);
          const isUnread = msg.receiver_id === profile.id && msg.is_read === false;
          if (!existing) {
            grouped.set(key, {
              key,
              guestId,
              guestName: nameMap.get(guestId) || 'Guest',
              dishId: msg.dish_id || null,
              dishTitle: msg.dish_id ? listingTitleMap.get(msg.dish_id) || 'Dish Inquiry' : null,
              bookingId: msg.booking_id || null,
              lastMessage: msg.content,
              lastAt: msg.created_at,
              unreadCount: isUnread ? 1 : 0,
            });
          } else if (isUnread) {
            existing.unreadCount += 1;
          }
        }
        setThreads(Array.from(grouped.values()));
      } catch {}
    },
    [profile.id]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [listingsRes, bookingsRes] = await Promise.all([
        supabase
          .from('listings')
          .select('*')
          .eq('host_id', profile.id)
          .order('created_at', { ascending: false }),
        supabase
          .from('bookings')
          .select('*')
          .eq('host_id', profile.id)
          .order('created_at', { ascending: false }),
      ]);

      if (listingsRes.error) throw listingsRes.error;
      if (bookingsRes.error) throw bookingsRes.error;

      const myListings = (listingsRes.data || []) as Listing[];
      setListings(myListings);
      setStockDrafts((prev) => {
        const next: Record<string, string> = { ...prev };
        myListings.forEach((l) => {
          next[l.id] = String(l.available_slots ?? 0);
        });
        return next;
      });

      const titleMap = new Map<string, string>();
      const areaMap = new Map<string, string>();
      myListings.forEach((l) => {
        titleMap.set(l.id, l.title);
        areaMap.set(l.id, l.area_name || '');
      });

      const rawBookings = (bookingsRes.data || []) as Booking[];
      const guestIds = Array.from(new Set(rawBookings.map((b) => b.guest_id)));
      const guestMap = new Map<string, string>();

      if (guestIds.length > 0) {
        const { data: guestProfiles } = await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', guestIds);
        (guestProfiles || []).forEach((g) =>
          guestMap.set(g.id, g.full_name?.trim() || 'Guest')
        );
      }

      setBookings(
        rawBookings.map((b) => ({
          ...b,
          listing_title: titleMap.get(b.listing_id) || 'Homemade Meal',
          listing_area_name: areaMap.get(b.listing_id) || '',
          guest_name: guestMap.get(b.guest_id) || 'Guest',
          host_name: profile.full_name || 'Host',
          host_email: profile.email || '',
        }))
      );

      await loadInbox(titleMap);
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not load host dashboard.'));
    } finally {
      setLoading(false);
    }
  }, [profile.id, loadInbox]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      pendingPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
  }, [pendingPhotos]);

  const resetForm = () => {
    pendingPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setEditingListingId(null);
    setTitle('');
    setDescription('');
    setCategory('Lunch');
    setDietType('veg');
    setServingWindow('12:00 PM - 2:30 PM');
    setPriceInr('120');
    setAvailableSlots('10');
    setAreaName('');
    setFullAddress('');
    setLandmark('');
    setGoogleMapsLink('');
    setExistingImageUrls([]);
    setPendingPhotos([]);
  };

  const handleEditClick = (item: Listing) => {
    pendingPhotos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setEditingListingId(item.id);
    setTitle(item.title);
    setDescription(item.description || '');
    setCategory((item.category as DishCategory) || 'Lunch');
    setDietType((item.diet_type as DietType) || 'veg');
    setServingWindow(item.serving_window || '12:00 PM - 2:30 PM');
    setPriceInr(String(item.price_inr));
    setAvailableSlots(String(item.available_slots));
    setAreaName(item.area_name || '');
    setFullAddress(item.full_address || item.address || '');
    setLandmark(item.landmark || '');
    setGoogleMapsLink(item.google_maps_link || item.maps_url || '');
    setExistingImageUrls(Array.isArray(item.image_urls) ? item.image_urls : []);
    setPendingPhotos([]);
    setTab('listings');
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const added: PendingPhoto[] = files
      .filter((f) => f.type.startsWith('image/'))
      .map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      }));

    setPendingPhotos((prev) => [...prev, ...added]);
    e.target.value = '';
  };

  const removeExistingPhoto = (url: string) => {
    setExistingImageUrls((prev) => prev.filter((u) => u !== url));
  };

  const removePendingPhoto = (id: string) => {
    setPendingPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const uploadDishPhotos = async (): Promise<string[]> => {
    const uploaded: string[] = [];
    for (const item of pendingPhotos) {
      const path = `${profile.id}/${Date.now()}-${sanitizeFileName(item.file.name)}`;
      const { error: uploadError } = await supabase.storage
        .from(DISH_BUCKET)
        .upload(path, item.file, { upsert: false });

      if (uploadError) {
        throw new Error(`Failed to upload "${item.file.name}": ${uploadError.message}`);
      }

      const { data: pubData } = supabase.storage.from(DISH_BUCKET).getPublicUrl(path);
      if (pubData?.publicUrl) {
        uploaded.push(pubData.publicUrl);
      }
    }
    return uploaded;
  };

  const handleSaveListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSavingListing(true);
    setError('');
    setSuccess('');

    try {
      const newUrls = pendingPhotos.length > 0 ? await uploadDishPhotos() : [];
      const mergedImageUrls = [...existingImageUrls, ...newUrls];

      const resolvedAddress = fullAddress.trim();
      const resolvedMaps = googleMapsLink.trim();

      const payload = {
        host_id: profile.id,
        title: title.trim(),
        description: description.trim(),
        category,
        diet_type: dietType,
        serving_window: servingWindow.trim() || '12:00 PM - 2:30 PM',
        price_inr: Math.max(0, Number(priceInr) || 0),
        available_slots: Math.max(0, Math.floor(Number(availableSlots) || 0)),
        area_name: areaName.trim(),
        full_address: resolvedAddress,
        address: resolvedAddress,
        landmark: landmark.trim(),
        google_maps_link: resolvedMaps,
        maps_url: resolvedMaps,
        image_urls: mergedImageUrls,
      };

      if (editingListingId) {
        const { error: updateError } = await supabase
          .from('listings')
          .update(payload)
          .eq('id', editingListingId)
          .eq('host_id', profile.id);
        if (updateError) throw updateError;
        setSuccess('Dish updated successfully with photos & privacy settings.');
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
      setError(formatSupabaseError(err, 'Could not save dish listing.'));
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

  const handleQuickRestock = async (item: Listing) => {
    const rawVal = stockDrafts[item.id];
    const parsed = Math.max(0, Math.floor(Number(rawVal)));
    if (!Number.isFinite(parsed)) {
      setError('Please enter a valid non-negative quantity.');
      return;
    }

    setSavingStockId(item.id);
    setError('');
    setSuccess('');
    try {
      const { data: updatedRows, error: updateError } = await supabase
        .from('listings')
        .update({ available_slots: parsed })
        .eq('id', item.id)
        .eq('host_id', profile.id)
        .select('id, available_slots');

      if (updateError) throw updateError;
      if (!updatedRows || updatedRows.length === 0) {
        throw new Error('Could not update stock (no rows changed).');
      }

      setListings((prev) =>
        prev.map((l) => (l.id === item.id ? { ...l, available_slots: parsed } : l))
      );
      setSuccess(`Updated stock for "${item.title}" to ${parsed}.`);
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not update available quantity.'));
    } finally {
      setSavingStockId(null);
    }
  };

  const handleMarkCashPaid = async (booking: Booking) => {
    setMarkingPaidId(booking.id);
    setError('');
    setSuccess('');
    try {
      const { data: updatedRows, error: updateError } = await supabase
        .from('bookings')
        .update({ payment_status: 'paid' })
        .eq('id', booking.id)
        .eq('host_id', profile.id)
        .select('id, payment_status');

      if (updateError) throw updateError;
      if (!updatedRows || updatedRows.length === 0) {
        throw new Error('Could not mark order as paid (no rows changed).');
      }

      setBookings((prev) =>
        prev.map((b) => (b.id === booking.id ? { ...b, payment_status: 'paid' } : b))
      );
      setSuccess(`Order #${booking.id.slice(0, 8).toUpperCase()} marked as Paid.`);
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not mark cash order as paid.'));
    } finally {
      setMarkingPaidId(null);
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
  const totalInboxUnread = threads.reduce((acc, th) => acc + th.unreadCount, 0);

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
            {(profile.id_verified || profile.verification_status === 'verified') && (
              <span className="ll-badge ll-badge-green">KYC Verified</span>
            )}
            <button type="button" className="ll-btn ll-btn-outline-light ll-btn-sm" onClick={() => void loadData()}>
              ↻ {t('refresh')}
            </button>
          </div>
        </div>

        {profile.approval_status === 'pending_approval' && (
          <div className="ll-alert ll-alert-info">
            Your host profile is awaiting Admin approval. You can prepare your dishes, photos, and optional KYC documents now — they will appear to guests once approved.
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
            <div className="ll-kpi-label">Messages / Inbox</div>
            <div className="ll-kpi-value">{threads.length}</div>
            <div className="ll-kpi-sub">{totalInboxUnread} unread inquiry messages</div>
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
          <button
            type="button"
            className={`ll-portal-tab ${tab === 'reports' ? 'active' : ''}`}
            onClick={() => setTab('reports')}
          >
            Account Reports
          </button>
          <button
            type="button"
            className={`ll-portal-tab ${tab === 'inbox' ? 'active' : ''}`}
            onClick={() => setTab('inbox')}
          >
            Messages / Inbox ({threads.length})
            {totalInboxUnread > 0 && (
              <span className="ll-badge-unread" style={{ marginLeft: 6 }}>
                {totalInboxUnread}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`ll-portal-tab ${tab === 'kyc' ? 'active' : ''}`}
            onClick={() => setTab('kyc')}
          >
            Verification (KYC)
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
                        {(b.booking_status === 'confirmed' ||
                          b.booking_status === 'accepted' ||
                          b.booking_status === 'paid') && (
                          <button
                            type="button"
                            className="ll-btn ll-btn-amber ll-btn-sm"
                            onClick={() => void handleBookingStatus(b.id, 'completed')}
                          >
                            ✓ {t('markCompleted')}
                          </button>
                        )}
                        {b.payment_method === 'cash' &&
                          b.payment_status !== 'paid' &&
                          b.booking_status !== 'cancelled' && (
                            <button
                              type="button"
                              className="ll-btn ll-btn-primary ll-btn-sm"
                              disabled={markingPaidId === b.id}
                              onClick={() => void handleMarkCashPaid(b)}
                            >
                              {markingPaidId === b.id ? 'Saving...' : '₹ Mark Paid'}
                            </button>
                          )}
                        {isBookingLocationUnlocked(b.booking_status) && (
                          <button
                            type="button"
                            className="ll-btn ll-btn-outline ll-btn-sm"
                            onClick={() => setInvoiceBooking(b)}
                          >
                            🖨 Print Invoice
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
                        Payment: {formatPaymentMethod(b.payment_method)} ({b.payment_status.replace('_', ' ')})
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
        ) : tab === 'listings' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {/* Enhanced Add / Edit Dish Form */}
            <form onSubmit={handleSaveListing} className="ll-surface">
              <div className="ll-surface-header">
                <h3 className="ll-surface-title">
                  {editingListingId ? 'Edit Dish' : 'Add New Dish'}
                </h3>
                {editingListingId && (
                  <button type="button" className="ll-btn ll-btn-outline ll-btn-sm" onClick={resetForm}>
                    {t('cancel')}
                  </button>
                )}
              </div>

              <div className="ll-form-grid">
                <div className="ll-field">
                  <label htmlFor="hl-title">Dish Name</label>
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
                  <label htmlFor="hl-category">Category / Meal Type</label>
                  <select
                    id="hl-category"
                    className="ll-select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as DishCategory)}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div className="ll-field">
                  <label htmlFor="hl-diet">Veg / Non-Veg</label>
                  <select
                    id="hl-diet"
                    className="ll-select"
                    value={dietType}
                    onChange={(e) => setDietType(e.target.value as DietType)}
                  >
                    <option value="veg">Veg</option>
                    <option value="non_veg">Non-Veg</option>
                  </select>
                </div>
              </div>

              <div className="ll-form-grid">
                <div className="ll-field">
                  <label htmlFor="hl-price">Price per Serving (₹)</label>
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
                  <label htmlFor="hl-slots">Available Quantity / Slots</label>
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
                <div className="ll-field">
                  <label htmlFor="hl-window">Serving Time Window</label>
                  <input
                    id="hl-window"
                    type="text"
                    className="ll-input"
                    placeholder="e.g. 12:00 PM - 2:30 PM"
                    value={servingWindow}
                    onChange={(e) => setServingWindow(e.target.value)}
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

              {/* Multiple Dish Photos Upload */}
              <div className="ll-field">
                <label htmlFor="hl-photos">Dish Photos (multiple allowed)</label>
                <div className="ll-upload-box">
                  <input
                    id="hl-photos"
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handlePhotoSelect}
                  />
                  <small style={{ color: '#5C6F68' }}>
                    Stored in public Supabase Storage bucket <code>dish-photos</code>. Preview or remove photos before saving.
                  </small>
                  {(existingImageUrls.length > 0 || pendingPhotos.length > 0) && (
                    <div className="ll-thumb-grid">
                      {existingImageUrls.map((url) => (
                        <div key={url} className="ll-thumb-item">
                          <img src={url} alt="Uploaded dish" />
                          <button
                            type="button"
                            className="ll-thumb-remove"
                            onClick={() => removeExistingPhoto(url)}
                            aria-label="Remove photo"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                      {pendingPhotos.map((photo) => (
                        <div key={photo.id} className="ll-thumb-item">
                          <img src={photo.previewUrl} alt="New dish preview" />
                          <button
                            type="button"
                            className="ll-thumb-remove"
                            onClick={() => removePendingPhoto(photo.id)}
                            aria-label="Remove photo preview"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Public Area vs Private Post-Confirmation Address */}
              <div className="ll-privacy-box">
                <strong>Location Privacy:</strong> Only your general <strong>Area / Locality</strong> is shown publicly before booking confirmation. Your exact street address, landmark, and Google Maps link stay strictly hidden until you confirm a booking.
              </div>

              <div className="ll-form-grid">
                <div className="ll-field">
                  <label htmlFor="hl-area">General Area / Locality (Public)</label>
                  <input
                    id="hl-area"
                    type="text"
                    className="ll-input"
                    placeholder="e.g. Kaloor, Kochi or Edappally"
                    value={areaName}
                    onChange={(e) => setAreaName(e.target.value)}
                    required
                  />
                </div>
                <div className="ll-field">
                  <label htmlFor="hl-landmark">Landmark (Private until confirmed)</label>
                  <input
                    id="hl-landmark"
                    type="text"
                    className="ll-input"
                    placeholder="e.g. Near Kaloor Metro Pillar 542"
                    value={landmark}
                    onChange={(e) => setLandmark(e.target.value)}
                  />
                </div>
              </div>

              <div className="ll-form-grid">
                <div className="ll-field">
                  <label htmlFor="hl-addr">Exact Full Address (Private until confirmed)</label>
                  <input
                    id="hl-addr"
                    type="text"
                    className="ll-input"
                    placeholder="House name/no., street, Kochi"
                    value={fullAddress}
                    onChange={(e) => setFullAddress(e.target.value)}
                    required
                  />
                </div>
                <div className="ll-field">
                  <label htmlFor="hl-maps">Google Maps Link (Private until confirmed)</label>
                  <input
                    id="hl-maps"
                    type="url"
                    className="ll-input"
                    placeholder="https://maps.google.com/..."
                    value={googleMapsLink}
                    onChange={(e) => setGoogleMapsLink(e.target.value)}
                  />
                </div>
              </div>

              <div className="ll-btn-row" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="submit"
                  className="ll-btn ll-btn-amber"
                  disabled={savingListing || profile.approval_status === 'suspended'}
                >
                  {savingListing ? 'Uploading & Saving...' : editingListingId ? t('save') : 'Save Dish Listing'}
                </button>
              </div>
            </form>

            {/* Host's Dish Cards */}
            {listings.length === 0 ? (
              <div className="ll-empty">No menu listings yet. Add your first homemade Kerala meal above!</div>
            ) : (
              <div className="ll-card-grid">
                {listings.map((item) => (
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
                          {item.available_slots} slots • Public area: {item.area_name || 'Not set'}
                        </p>
                      </div>
                      <span className="ll-price-tag">{formatINR(item.price_inr)}</span>
                    </div>
                    <p className="ll-surface-desc">{item.description}</p>
                    <div className="ll-privacy-box">
                      <strong>Private (after confirmation):</strong>{' '}
                      {item.full_address || item.address || 'Not set'}
                      {item.landmark ? ` • Landmark: ${item.landmark}` : ''}
                    </div>
                    <div className="ll-stock-inline">
                      <label htmlFor={`stock-${item.id}`}>Qty / Stock:</label>
                      <input
                        id={`stock-${item.id}`}
                        type="number"
                        min={0}
                        value={stockDrafts[item.id] ?? String(item.available_slots)}
                        onChange={(e) =>
                          setStockDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                      />
                      <button
                        type="button"
                        className="ll-btn ll-btn-primary ll-btn-sm"
                        disabled={savingStockId === item.id}
                        onClick={() => void handleQuickRestock(item)}
                      >
                        {savingStockId === item.id ? 'Saving...' : 'Update Qty'}
                      </button>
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
                          ? 'Low Stock'
                          : 'In Stock'}
                      </span>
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
        ) : tab === 'reports' ? (
          <AccountReports
            mode="host"
            bookings={bookings}
            listings={listings}
            hostId={profile.id}
          />
        ) : tab === 'inbox' ? (
          threads.length === 0 ? (
            <div className="ll-empty">
              No guest messages yet. When guests click <strong>Message Host</strong> on your dishes, their inquiries appear here (without sharing phone numbers or emails).
            </div>
          ) : (
            <div className="ll-thread-list">
              {threads.map((th) => {
                const check = checkMessageForContactInfo(th.lastMessage);
                return (
                  <div key={th.key} className="ll-thread-card">
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong>{th.guestName}</strong>
                        {th.dishTitle && (
                          <span className="ll-badge ll-badge-slate">{th.dishTitle}</span>
                        )}
                        {th.unreadCount > 0 && (
                          <span className="ll-badge-unread">{th.unreadCount} new</span>
                        )}
                      </div>
                      <p className="ll-thread-preview">
                        {check.hasRestrictedContact ? check.maskedText : th.lastMessage}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="ll-btn ll-btn-primary ll-btn-sm"
                      onClick={() => setActiveModalThread(th)}
                    >
                      Reply
                    </button>
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <VerificationUploadCard
            profile={profile}
            mode="host"
            onUpdated={(updates) => setProfile((prev) => ({ ...prev, ...updates }))}
          />
        )}
      </div>

      {activeModalThread && (
        <ChatModal
          isOpen={Boolean(activeModalThread)}
          onClose={() => setActiveModalThread(null)}
          currentUserId={profile.id}
          currentUserName={profile.full_name}
          otherUserId={activeModalThread.guestId}
          otherUserName={activeModalThread.guestName}
          otherRoleLabel="Guest"
          dishId={activeModalThread.dishId}
          dishTitle={activeModalThread.dishTitle}
          bookingId={activeModalThread.bookingId}
          onThreadUpdated={() => {
            const titleMap = new Map<string, string>();
            listings.forEach((l) => titleMap.set(l.id, l.title));
            void loadInbox(titleMap);
          }}
        />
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

export default function HostDashboardPage() {
  return (
    <AuthGuard allowedRoles={['host']}>
      {(profile) => <HostDashboardContent profile={profile} />}
    </AuthGuard>
  );
}
