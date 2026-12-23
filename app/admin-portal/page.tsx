'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AccountReports } from '@/components/AccountReports';
import { AuthGuard } from '@/components/AuthGuard';
import { PrintableInvoice } from '@/components/PrintableInvoice';
import {
  supabase,
  calculateKeralaGst,
  formatINR,
  formatPaymentMethod,
  formatSupabaseError,
  isBookingLocationUnlocked,
  type ApprovalStatus,
  type Booking,
  type Listing,
  type Profile,
  type VerificationStatus,
} from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';
import '@/lib/portal.css';

function csvEscape(value: string | number | null | undefined): string {
  const s = String(value ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function AdminPortalContent({ profile }: { profile: Profile }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<'hosts' | 'kyc' | 'listings' | 'ledger' | 'reports'>('hosts');
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [listings, setListings] = useState<Listing[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [markingPaidId, setMarkingPaidId] = useState<string | null>(null);
  const [invoiceBooking, setInvoiceBooking] = useState<Booking | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Admin direct listing form
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [hostId, setHostId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priceInr, setPriceInr] = useState('120');
  const [availableSlots, setAvailableSlots] = useState('10');
  const [address, setAddress] = useState('');
  const [mapsUrl, setMapsUrl] = useState('');
  const [savingListing, setSavingListing] = useState(false);

  const loadData = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);
    setError('');
    try {
      const [profilesRes, listingsRes, bookingsRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('listings')
          .select('id, host_id, title, description, price_inr, available_slots, is_active, area_name, address, maps_url, created_at')
          .order('created_at', { ascending: false }),
        supabase
          .from('bookings')
          .select('id, guest_id, host_id, listing_id, booking_date, slot_time, quantity, subtotal_amount, gst_amount, total_amount, payment_method, payment_status, booking_status, notes, created_at')
          .order('created_at', { ascending: false }),
      ]);

      if (profilesRes.error) throw profilesRes.error;
      if (listingsRes.error) throw listingsRes.error;
      if (bookingsRes.error) throw bookingsRes.error;

      const allProfiles = (profilesRes.data || []) as Profile[];
      const allListings = (listingsRes.data || []) as Listing[];
      const allBookings = (bookingsRes.data || []) as Booking[];

      const profileMap = new Map<string, Profile>();
      allProfiles.forEach((p) => profileMap.set(p.id, p));
      const listingMap = new Map<string, Listing>();
      allListings.forEach((l) => listingMap.set(l.id, l));

      setProfiles(allProfiles);
      setListings(
        allListings.map((l) => ({
          ...l,
          host_name: profileMap.get(l.host_id)?.full_name || profileMap.get(l.host_id)?.email || 'Host',
        }))
      );
      setBookings(
        allBookings.map((b) => ({
          ...b,
          listing_title: listingMap.get(b.listing_id)?.title || 'Homemade Meal',
          listing_area_name: listingMap.get(b.listing_id)?.area_name || '',
          guest_name: profileMap.get(b.guest_id)?.full_name || 'Guest',
          guest_email: profileMap.get(b.guest_id)?.email || '',
          host_name: profileMap.get(b.host_id)?.full_name || 'Host',
          host_email: profileMap.get(b.host_id)?.email || '',
        }))
      );

      const firstHost = allProfiles.find((p) => p.role === 'host');
      if (firstHost) {
        setHostId((prev) => prev || firstHost.id);
      }
    } catch (err) {
      const msg = formatSupabaseError(err, 'Could not load admin portal data.');
      console.error('[LunchLeaf Admin] Failed to load admin portal data:', msg, err);
      setError(msg);
      showToast('error', msg);
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData(true);
  }, [loadData]);

  const applyProfileUpdate = async (
    targetId: string,
    updates: Partial<Pick<Profile, 'approval_status' | 'id_verified' | 'verification_status'>>,
    contextLabel: string
  ): Promise<Partial<Profile>> => {
    const { data: updatedRows, error: updateError } = await supabase
      .from('profiles')
      .update(updates)
      .eq('id', targetId)
      .select('id, role, approval_status, id_verified, verification_status');

    if (updateError) {
      console.error(`[LunchLeaf Admin] ${contextLabel} failed:`, {
        targetId,
        updates,
        message: updateError.message,
        code: updateError.code,
        details: updateError.details,
        hint: updateError.hint,
      });
      const detailParts = [updateError.message];
      if (updateError.code) detailParts.push(`(code: ${updateError.code})`);
      if (updateError.hint) detailParts.push(`Hint: ${updateError.hint}`);
      throw new Error(detailParts.join(' '));
    }

    if (!updatedRows || updatedRows.length === 0) {
      console.error(`[LunchLeaf Admin] ${contextLabel} affected 0 rows (likely blocked by RLS policy on public.profiles).`, {
        targetId,
        updates,
      });
      throw new Error(
        `Update blocked: 0 rows changed in public.profiles. Please verify the Admin UPDATE RLS policy uses is_admin() (not role = 'admin').`
      );
    }

    const updated = updatedRows[0] as Partial<Profile> & { id: string };
    setProfiles((prev) =>
      prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p))
    );
    return updated;
  };

  const handleHostApproval = async (targetId: string, approvalStatus: ApprovalStatus, idVerified?: boolean) => {
    setError('');
    setSuccess('');
    setUpdatingId(targetId);
    try {
      const updates: { approval_status: ApprovalStatus; id_verified?: boolean } = {
        approval_status: approvalStatus,
      };
      if (typeof idVerified === 'boolean') updates.id_verified = idVerified;

      await applyProfileUpdate(targetId, updates, 'Host approval update');
      const msg = `Host updated to ${approvalStatus.replace('_', ' ')}.`;
      setSuccess(msg);
      showToast('success', msg);
      await loadData(false);
    } catch (err) {
      const msg = formatSupabaseError(err, 'Could not update host status.');
      setError(msg);
      showToast('error', msg);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleToggleIdVerified = async (host: Profile) => {
    setError('');
    setSuccess('');
    setUpdatingId(host.id);
    try {
      await applyProfileUpdate(
        host.id,
        { id_verified: !host.id_verified },
        'ID verification toggle'
      );
      const msg = `ID verification updated for ${host.full_name}.`;
      setSuccess(msg);
      showToast('success', msg);
      await loadData(false);
    } catch (err) {
      const msg = formatSupabaseError(err, 'Could not update ID verification.');
      setError(msg);
      showToast('error', msg);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleKycDecision = async (target: Profile, decision: VerificationStatus) => {
    setError('');
    setSuccess('');
    setUpdatingId(target.id);
    try {
      const updates: Partial<Pick<Profile, 'verification_status' | 'id_verified' | 'approval_status'>> = {
        verification_status: decision,
        id_verified: decision === 'verified',
      };

      // Keep Host approval status in sync with KYC decisions (without unsuspending suspended hosts)
      if (target.role === 'host') {
        if (decision === 'verified') {
          updates.approval_status = 'verified';
        } else if (decision === 'rejected' && target.approval_status !== 'suspended') {
          updates.approval_status = 'pending_approval';
        }
      }

      await applyProfileUpdate(target.id, updates, `KYC ${decision} decision`);
      const label = target.full_name || target.email;
      const msg =
        target.role === 'host' && updates.approval_status
          ? `${label} KYC marked as ${decision} (host status: ${updates.approval_status.replace('_', ' ')}).`
          : `${label} KYC marked as ${decision}.`;
      setSuccess(msg);
      showToast('success', msg);
      await loadData(false);
    } catch (err) {
      const msg = formatSupabaseError(err, 'Could not update KYC status.');
      setError(msg);
      showToast('error', msg);
    } finally {
      setUpdatingId(null);
    }
  };

  const handleViewVerificationDoc = async (path: string | null | undefined) => {
    if (!path) return;
    setError('');
    try {
      if (/^https?:\/\//i.test(path)) {
        window.open(path, '_blank', 'noopener,noreferrer');
        return;
      }
      const { data, error: signError } = await supabase.storage
        .from('verification-docs')
        .createSignedUrl(path, 300);
      if (signError || !data?.signedUrl) {
        throw new Error(signError?.message || 'Could not generate signed preview URL.');
      }
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not open verification document.'));
    }
  };

  const resetListingForm = () => {
    setEditingListingId(null);
    setTitle('');
    setDescription('');
    setPriceInr('120');
    setAvailableSlots('10');
    setAddress('');
    setMapsUrl('');
  };

  const handleEditListing = (l: Listing) => {
    setEditingListingId(l.id);
    setHostId(l.host_id);
    setTitle(l.title);
    setDescription(l.description || '');
    setPriceInr(String(l.price_inr));
    setAvailableSlots(String(l.available_slots));
    setAddress(l.address || '');
    setMapsUrl(l.maps_url || '');
    setTab('listings');
  };

  const handleSaveListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !hostId) {
      setError('Please select a host and enter a listing title.');
      return;
    }

    setSavingListing(true);
    setError('');
    setSuccess('');
    try {
      const payload = {
        host_id: hostId,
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
          .eq('id', editingListingId);
        if (updateError) throw updateError;
        setSuccess('Listing updated by Admin.');
      } else {
        const { error: insertError } = await supabase
          .from('listings')
          .insert({ ...payload, is_active: true });
        if (insertError) throw insertError;
        setSuccess('Listing created by Admin.');
      }

      resetListingForm();
      await loadData();
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not save listing.'));
    } finally {
      setSavingListing(false);
    }
  };

  const handleToggleListing = async (l: Listing) => {
    setError('');
    try {
      const { error: updateError } = await supabase
        .from('listings')
        .update({ is_active: !l.is_active })
        .eq('id', l.id);
      if (updateError) throw updateError;
      setSuccess(`Listing "${l.title}" marked ${!l.is_active ? 'active' : 'inactive'}.`);
      await loadData();
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not update listing.'));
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
        .select('id, payment_status');

      if (updateError) {
        console.error('[LunchLeaf Admin] Mark cash paid failed:', updateError);
        throw updateError;
      }
      if (!updatedRows || updatedRows.length === 0) {
        throw new Error('Could not mark order as paid (no rows changed).');
      }

      setBookings((prev) =>
        prev.map((b) => (b.id === booking.id ? { ...b, payment_status: 'paid' } : b))
      );
      const msg = `Order #${booking.id.slice(0, 8).toUpperCase()} marked as Paid.`;
      setSuccess(msg);
      showToast('success', msg);
    } catch (err) {
      const msg = formatSupabaseError(err, 'Could not mark cash order as paid.');
      setError(msg);
      showToast('error', msg);
    } finally {
      setMarkingPaidId(null);
    }
  };

  const handleDownloadCsv = () => {
    const headers = [
      'Booking ID',
      'Date',
      'Slot Time',
      'Guest Name',
      'Guest Email',
      'Host Name',
      'Listing',
      'Quantity',
      'Subtotal (INR)',
      'CGST 2.5% (INR)',
      'SGST 2.5% (INR)',
      'Total GST 5% (INR)',
      'Total Amount (INR)',
      'Payment Method',
      'Payment Status',
      'Booking Status',
    ];

    const rows = bookings.map((b) => {
      const gst = calculateKeralaGst(b.subtotal_amount);
      return [
        b.id,
        b.booking_date || b.created_at.slice(0, 10),
        b.slot_time,
        b.guest_name,
        b.guest_email,
        b.host_name,
        b.listing_title,
        b.quantity,
        Number(b.subtotal_amount).toFixed(2),
        gst.cgst.toFixed(2),
        gst.sgst.toFixed(2),
        Number(b.gst_amount).toFixed(2),
        Number(b.total_amount).toFixed(2),
        b.payment_method,
        b.payment_status,
        b.booking_status,
      ]
        .map(csvEscape)
        .join(',');
    });

    const csv = [headers.map(csvEscape).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lunchleaf-gst-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const guests = profiles.filter((p) => p.role === 'guest');
  const hosts = profiles.filter((p) => p.role === 'host');
  const kycCandidates = profiles.filter(
    (p) =>
      p.verification_status === 'pending' ||
      p.verification_status === 'verified' ||
      p.verification_status === 'rejected' ||
      Boolean(p.fssai_license_url || p.fssai_number || p.govt_id_url || p.selfie_url)
  );
  const pendingKycCount = kycCandidates.filter((p) => p.verification_status === 'pending').length;
  const activeListingsCount = listings.filter((l) => l.is_active).length;
  const totalRevenue = bookings
    .filter((b) => b.booking_status !== 'cancelled')
    .reduce((acc, b) => acc + Number(b.total_amount || 0), 0);
  const totalGst = bookings
    .filter((b) => b.booking_status !== 'cancelled')
    .reduce((acc, b) => acc + Number(b.gst_amount || 0), 0);

  return (
    <div className="ll-portal-page">
      <div className="ll-portal-container">
        <div className="ll-portal-hero">
          <div>
            <div className="ll-portal-kicker">Lunch Leaf • Administration</div>
            <h1>{t('adminPortalTitle')}</h1>
            <p>{t('adminPortalDesc')}</p>
          </div>
          <div className="ll-portal-hero-actions">
            <span className="ll-badge ll-badge-amber">{profile.full_name}</span>
            <button type="button" className="ll-btn ll-btn-outline-light ll-btn-sm" onClick={() => void loadData()}>
              ↻ {t('refresh')}
            </button>
          </div>
        </div>

        {/* KPI Overview Cards */}
        <div className="ll-kpi-grid">
          <div className="ll-kpi-card">
            <div className="ll-kpi-label">{t('totalGuests')}</div>
            <div className="ll-kpi-value">{guests.length}</div>
          </div>
          <div className="ll-kpi-card">
            <div className="ll-kpi-label">{t('totalHosts')}</div>
            <div className="ll-kpi-value">{hosts.length}</div>
            <div className="ll-kpi-sub">
              {hosts.filter((h) => h.approval_status === 'pending_approval').length} pending approval
            </div>
          </div>
          <div className="ll-kpi-card">
            <div className="ll-kpi-label">{t('activeListings')}</div>
            <div className="ll-kpi-value">{activeListingsCount}</div>
            <div className="ll-kpi-sub">{listings.length} total listings</div>
          </div>
          <div className="ll-kpi-card">
            <div className="ll-kpi-label">{t('totalBookings')}</div>
            <div className="ll-kpi-value">{bookings.length}</div>
          </div>
          <div className="ll-kpi-card">
            <div className="ll-kpi-label">{t('totalRevenue')}</div>
            <div className="ll-kpi-value" style={{ color: '#D97706' }}>
              {formatINR(totalRevenue)}
            </div>
            <div className="ll-kpi-sub">GST Collected: {formatINR(totalGst)}</div>
          </div>
        </div>

        {error && <div className="ll-alert ll-alert-error">{error}</div>}
        {success && <div className="ll-alert ll-alert-success">{success}</div>}

        <div className="ll-portal-tabs">
          <button
            type="button"
            className={`ll-portal-tab ${tab === 'hosts' ? 'active' : ''}`}
            onClick={() => setTab('hosts')}
          >
            {t('hostVerification')} ({hosts.length})
          </button>
          <button
            type="button"
            className={`ll-portal-tab ${tab === 'kyc' ? 'active' : ''}`}
            onClick={() => setTab('kyc')}
          >
            KYC Review ({kycCandidates.length})
            {pendingKycCount > 0 && (
              <span className="ll-badge-unread" style={{ marginLeft: 6 }}>
                {pendingKycCount}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`ll-portal-tab ${tab === 'listings' ? 'active' : ''}`}
            onClick={() => setTab('listings')}
          >
            {t('listingsOversight')} ({listings.length})
          </button>
          <button
            type="button"
            className={`ll-portal-tab ${tab === 'ledger' ? 'active' : ''}`}
            onClick={() => setTab('ledger')}
          >
            {t('gstLedger')} ({bookings.length})
          </button>
          <button
            type="button"
            className={`ll-portal-tab ${tab === 'reports' ? 'active' : ''}`}
            onClick={() => setTab('reports')}
          >
            Account Reports
          </button>
        </div>

        {loading ? (
          <div className="ll-empty">{t('loading')}</div>
        ) : tab === 'kyc' ? (
          kycCandidates.length === 0 ? (
            <div className="ll-empty">
              No Host or Guest KYC documents have been submitted yet.
            </div>
          ) : (
            <div className="ll-table-wrap">
              <table className="ll-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>KYC Status</th>
                    <th>FSSAI / Documents</th>
                    <th>Review Action</th>
                  </tr>
                </thead>
                <tbody>
                  {kycCandidates.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <strong>{u.full_name || 'User'}</strong>
                        <div>
                          <small style={{ color: '#64746E' }}>{u.email}</small>
                        </div>
                      </td>
                      <td>
                        <span className="ll-badge ll-badge-slate">{u.role}</span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                          <span
                            className={`ll-badge ${
                              u.verification_status === 'verified'
                                ? 'll-badge-green'
                                : u.verification_status === 'rejected'
                                ? 'll-badge-red'
                                : 'll-badge-amber'
                            }`}
                          >
                            {u.verification_status || 'unverified'}
                          </span>
                          {u.role === 'host' && (
                            <small style={{ color: '#64746E' }}>
                              Host: {u.approval_status.replace('_', ' ')}
                            </small>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="ll-btn-row">
                          {u.fssai_number && (
                            <span className="ll-badge ll-badge-slate">
                              FSSAI: {u.fssai_number}
                            </span>
                          )}
                          {u.fssai_license_url && (
                            <button
                              type="button"
                              className="ll-btn ll-btn-outline ll-btn-sm"
                              onClick={() => void handleViewVerificationDoc(u.fssai_license_url)}
                            >
                              FSSAI Doc ↗
                            </button>
                          )}
                          {u.govt_id_url && (
                            <button
                              type="button"
                              className="ll-btn ll-btn-outline ll-btn-sm"
                              onClick={() => void handleViewVerificationDoc(u.govt_id_url)}
                            >
                              Govt ID ↗
                            </button>
                          )}
                          {u.selfie_url && (
                            <button
                              type="button"
                              className="ll-btn ll-btn-outline ll-btn-sm"
                              onClick={() => void handleViewVerificationDoc(u.selfie_url)}
                            >
                              Selfie ↗
                            </button>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="ll-btn-row">
                          <button
                            type="button"
                            className="ll-btn ll-btn-primary ll-btn-sm"
                            disabled={updatingId === u.id || u.approval_status === 'verified'}
                            title={u.approval_status === 'verified' ? 'Already verified' : undefined}
                            onClick={() => void handleKycDecision(u, 'verified')}
                          >
                            {updatingId === u.id ? 'Saving...' : 'Approve'}
                          </button>
                          <button
                            type="button"
                            className="ll-btn ll-btn-danger ll-btn-sm"
                            disabled={updatingId === u.id}
                            onClick={() => void handleKycDecision(u, 'rejected')}
                          >
                            {updatingId === u.id ? 'Saving...' : 'Reject'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : tab === 'hosts' ? (
          hosts.length === 0 ? (
            <div className="ll-empty">No host accounts registered yet.</div>
          ) : (
            <div className="ll-table-wrap">
              <table className="ll-table">
                <thead>
                  <tr>
                    <th>Host</th>
                    <th>Email</th>
                    <th>Status</th>
                    <th>ID Verified</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {hosts.map((h) => (
                    <tr key={h.id}>
                      <td><strong>{h.full_name}</strong></td>
                      <td>{h.email}</td>
                      <td>
                        <span
                          className={`ll-badge ${
                            h.approval_status === 'verified'
                              ? 'll-badge-green'
                              : h.approval_status === 'suspended'
                              ? 'll-badge-red'
                              : 'll-badge-amber'
                          }`}
                        >
                          {h.approval_status.replace('_', ' ')}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                          <span className={`ll-badge ${h.id_verified ? 'll-badge-green' : 'll-badge-slate'}`}>
                            {h.id_verified ? 'Verified' : 'Pending'}
                          </span>
                          {h.verification_status && (
                            <small style={{ color: '#64746E' }}>
                              KYC: {h.verification_status}
                            </small>
                          )}
                        </div>
                      </td>
                      <td>
                        <div className="ll-btn-row">
                          {!h.id_verified && (
                            <button
                              type="button"
                              className="ll-btn ll-btn-primary ll-btn-sm"
                              disabled={updatingId === h.id}
                              onClick={() => void handleHostApproval(h.id, 'verified', true)}
                            >
                              {updatingId === h.id ? 'Saving...' : t('approveHost')}
                            </button>
                          )}
                          <button
                            type="button"
                            className="ll-btn ll-btn-outline ll-btn-sm"
                            disabled={updatingId === h.id}
                            onClick={() => void handleToggleIdVerified(h)}
                          >
                            {t('toggleIdVerified')}
                          </button>
                          <button
                            type="button"
                            className="ll-btn ll-btn-danger ll-btn-sm"
                            disabled={updatingId === h.id}
                            onClick={() => void handleHostApproval(h.id, 'suspended')}
                          >
                            {t('suspendHost')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : tab === 'listings' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <form onSubmit={handleSaveListing} className="ll-surface">
              <div className="ll-surface-header">
                <h3 className="ll-surface-title">
                  {editingListingId ? t('editListing') : t('createListing')}
                </h3>
                {editingListingId && (
                  <button type="button" className="ll-btn ll-btn-outline ll-btn-sm" onClick={resetListingForm}>
                    {t('cancel')}
                  </button>
                )}
              </div>

              <div className="ll-form-grid">
                <div className="ll-field">
                  <label htmlFor="adm-host">Host</label>
                  <select
                    id="adm-host"
                    className="ll-select"
                    value={hostId}
                    onChange={(e) => setHostId(e.target.value)}
                    required
                  >
                    <option value="">Select Host...</option>
                    {hosts.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.full_name} ({h.email})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="ll-field">
                  <label htmlFor="adm-title">{t('listingTitle')}</label>
                  <input
                    id="adm-title"
                    type="text"
                    className="ll-input"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="ll-field">
                  <label htmlFor="adm-price">{t('priceInr')}</label>
                  <input
                    id="adm-price"
                    type="number"
                    min="0"
                    className="ll-input"
                    value={priceInr}
                    onChange={(e) => setPriceInr(e.target.value)}
                    required
                  />
                </div>
                <div className="ll-field">
                  <label htmlFor="adm-slots">{t('availableSlots')}</label>
                  <input
                    id="adm-slots"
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
                <label htmlFor="adm-desc">{t('description')}</label>
                <textarea
                  id="adm-desc"
                  className="ll-textarea"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div className="ll-form-grid">
                <div className="ll-field">
                  <label htmlFor="adm-addr">{t('streetAddress')}</label>
                  <input
                    id="adm-addr"
                    type="text"
                    className="ll-input"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>
                <div className="ll-field">
                  <label htmlFor="adm-maps">{t('mapsUrl')}</label>
                  <input
                    id="adm-maps"
                    type="url"
                    className="ll-input"
                    value={mapsUrl}
                    onChange={(e) => setMapsUrl(e.target.value)}
                  />
                </div>
              </div>

              <div className="ll-btn-row" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="ll-btn ll-btn-amber" disabled={savingListing}>
                  {savingListing ? t('loading') : editingListingId ? t('save') : t('createListing')}
                </button>
              </div>
            </form>

            {listings.length === 0 ? (
              <div className="ll-empty">No listings found.</div>
            ) : (
              <div className="ll-table-wrap">
                <table className="ll-table">
                  <thead>
                    <tr>
                      <th>Dish</th>
                      <th>Host</th>
                      <th>Price</th>
                      <th>Slots</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {listings.map((l) => (
                      <tr key={l.id}>
                        <td><strong>{l.title}</strong></td>
                        <td>{l.host_name}</td>
                        <td>{formatINR(l.price_inr)}</td>
                        <td>{l.available_slots}</td>
                        <td>
                          <span className={`ll-badge ${l.is_active ? 'll-badge-green' : 'll-badge-slate'}`}>
                            {l.is_active ? t('active') : t('inactive')}
                          </span>
                        </td>
                        <td>
                          <div className="ll-btn-row">
                            <button
                              type="button"
                              className="ll-btn ll-btn-outline ll-btn-sm"
                              onClick={() => handleEditListing(l)}
                            >
                              {t('edit')}
                            </button>
                            <button
                              type="button"
                              className={`ll-btn ll-btn-sm ${l.is_active ? 'll-btn-danger' : 'll-btn-primary'}`}
                              onClick={() => void handleToggleListing(l)}
                            >
                              {l.is_active ? 'Deactivate' : 'Activate'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : tab === 'reports' ? (
          <AccountReports
            mode="admin"
            bookings={bookings}
            listings={listings}
            hosts={hosts}
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="ll-btn-row" style={{ justifyContent: 'space-between' }}>
              <span style={{ fontSize: 13, color: '#5C6F68' }}>
                Kerala GST Rate: <strong>5%</strong> (CGST 2.5% + SGST 2.5%)
              </span>
              <button
                type="button"
                className="ll-btn ll-btn-amber ll-btn-sm"
                onClick={handleDownloadCsv}
                disabled={bookings.length === 0}
              >
                ⬇ {t('downloadCsv')}
              </button>
            </div>

            {bookings.length === 0 ? (
              <div className="ll-empty">No bookings recorded yet.</div>
            ) : (
              <div className="ll-table-wrap">
                <table className="ll-table">
                  <thead>
                    <tr>
                      <th>Date / Slot</th>
                      <th>Guest</th>
                      <th>Host</th>
                      <th>Meal</th>
                      <th>Subtotal</th>
                      <th>CGST (2.5%)</th>
                      <th>SGST (2.5%)</th>
                      <th>Total</th>
                      <th>Payment</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bookings.map((b) => {
                      const gst = calculateKeralaGst(b.subtotal_amount);
                      return (
                        <tr key={b.id}>
                          <td>
                            <div>{b.booking_date || b.created_at.slice(0, 10)}</div>
                            <small style={{ color: '#64746E' }}>{b.slot_time}</small>
                          </td>
                          <td>{b.guest_name}</td>
                          <td>{b.host_name}</td>
                          <td>{b.listing_title} × {b.quantity}</td>
                          <td>{formatINR(b.subtotal_amount)}</td>
                          <td>{formatINR(gst.cgst)}</td>
                          <td>{formatINR(gst.sgst)}</td>
                          <td><strong>{formatINR(b.total_amount)}</strong></td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-start' }}>
                              <span className="ll-badge ll-badge-slate">
                                {formatPaymentMethod(b.payment_method)}
                              </span>
                              <small style={{ color: '#64746E', textTransform: 'capitalize' }}>
                                {b.payment_status.replace('_', ' ')}
                              </small>
                            </div>
                          </td>
                          <td>
                            <span
                              className={`ll-badge ${
                                b.booking_status === 'completed' || b.booking_status === 'confirmed'
                                  ? 'll-badge-green'
                                  : b.booking_status === 'cancelled'
                                  ? 'll-badge-red'
                                  : 'll-badge-amber'
                              }`}
                            >
                              {b.booking_status}
                            </span>
                          </td>
                          <td>
                            <div className="ll-btn-row">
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
                                  🖨 Invoice
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {invoiceBooking && (
        <PrintableInvoice
          booking={invoiceBooking}
          onClose={() => setInvoiceBooking(null)}
        />
      )}

      {toast && (
        <div
          role={toast.type === 'error' ? 'alert' : 'status'}
          style={{
            position: 'fixed',
            bottom: 20,
            right: 20,
            zIndex: 1100,
            maxWidth: 420,
            padding: '12px 16px',
            borderRadius: 12,
            boxShadow: '0 12px 32px rgba(16, 36, 30, 0.2)',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            fontSize: 13,
            fontWeight: 600,
            lineHeight: 1.4,
            backgroundColor: toast.type === 'error' ? '#FEE2E2' : '#ECFDF5',
            color: toast.type === 'error' ? '#991B1B' : '#065F46',
            border: `1px solid ${toast.type === 'error' ? '#FCA5A5' : '#6EE7B7'}`,
          }}
        >
          <span>{toast.message}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'inherit',
              fontSize: 16,
              fontWeight: 700,
              cursor: 'pointer',
              padding: 0,
              lineHeight: 1,
            }}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}

export default function AdminPortalPage() {
  return (
    <AuthGuard allowedRoles={['admin']}>
      {(profile) => <AdminPortalContent profile={profile} />}
    </AuthGuard>
  );
}
