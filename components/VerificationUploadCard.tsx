'use client';

import React, { useEffect, useState } from 'react';
import {
  supabase,
  formatSupabaseError,
  type Profile,
  type VerificationStatus,
} from '@/lib/supabase';

interface VerificationUploadCardProps {
  profile: Profile;
  mode: 'host' | 'guest';
  onUpdated?: (updated: Partial<Profile>) => void;
}

const VERIFICATION_BUCKET = 'verification-docs';

function getStatusBadge(status: VerificationStatus): { label: string; cls: string } {
  if (status === 'verified') return { label: 'Verified', cls: 'll-badge ll-badge-green' };
  if (status === 'pending') return { label: 'Pending Review', cls: 'll-badge ll-badge-amber' };
  if (status === 'rejected') return { label: 'Rejected — Resubmit', cls: 'll-badge ll-badge-red' };
  return { label: 'Optional • Unverified', cls: 'll-badge ll-badge-slate' };
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
}

/**
 * Optional KYC Verification upload card for both Hosts (FSSAI + Govt ID)
 * and Guests (Govt ID + Selfie). Uploads files to the private `verification-docs`
 * Supabase Storage bucket under `${user.id}/...` and sets verification_status = 'pending'.
 * Never blocks registration or booking.
 */
export function VerificationUploadCard({
  profile,
  mode,
  onUpdated,
}: VerificationUploadCardProps) {
  const [status, setStatus] = useState<VerificationStatus>(
    (profile.verification_status as VerificationStatus) || 'unverified'
  );
  const [fssaiNumber, setFssaiNumber] = useState(profile.fssai_number || '');
  const [fssaiFile, setFssaiFile] = useState<File | null>(null);
  const [govtIdFile, setGovtIdFile] = useState<File | null>(null);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);

  const [existingFssaiPath, setExistingFssaiPath] = useState(profile.fssai_license_url || '');
  const [existingGovtIdPath, setExistingGovtIdPath] = useState(profile.govt_id_url || '');
  const [existingSelfiePath, setExistingSelfiePath] = useState(profile.selfie_url || '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    setStatus((profile.verification_status as VerificationStatus) || 'unverified');
    setFssaiNumber(profile.fssai_number || '');
    setExistingFssaiPath(profile.fssai_license_url || '');
    setExistingGovtIdPath(profile.govt_id_url || '');
    setExistingSelfiePath(profile.selfie_url || '');
  }, [profile]);

  const uploadPrivateDoc = async (file: File, label: string): Promise<string> => {
    const path = `${profile.id}/${label}-${Date.now()}-${sanitizeFileName(file.name)}`;
    const { error: uploadError } = await supabase.storage
      .from(VERIFICATION_BUCKET)
      .upload(path, file, { upsert: true });

    if (uploadError) {
      throw new Error(`Failed to upload ${label}: ${uploadError.message}`);
    }
    return path;
  };

  const handleOpenDoc = async (path: string) => {
    if (!path) return;
    setError('');
    try {
      // Handle legacy full URLs or private storage paths via short-lived signed URL
      if (/^https?:\/\//i.test(path)) {
        window.open(path, '_blank', 'noopener,noreferrer');
        return;
      }
      const { data, error: signError } = await supabase.storage
        .from(VERIFICATION_BUCKET)
        .createSignedUrl(path, 300);

      if (signError || !data?.signedUrl) {
        throw new Error(signError?.message || 'Could not generate preview link.');
      }
      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not open document.'));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (mode === 'host' && !fssaiNumber.trim() && !fssaiFile && !existingFssaiPath && !govtIdFile && !existingGovtIdPath) {
      setError('Please enter your FSSAI number or attach at least one verification document.');
      return;
    }

    if (mode === 'guest' && !govtIdFile && !existingGovtIdPath && !selfieFile && !existingSelfiePath) {
      setError('Please attach a Govt ID or Selfie to submit for verification.');
      return;
    }

    setSaving(true);
    try {
      let nextFssaiPath = existingFssaiPath;
      let nextGovtIdPath = existingGovtIdPath;
      let nextSelfiePath = existingSelfiePath;

      if (mode === 'host' && fssaiFile) {
        nextFssaiPath = await uploadPrivateDoc(fssaiFile, 'fssai-license');
      }
      if (govtIdFile) {
        nextGovtIdPath = await uploadPrivateDoc(govtIdFile, 'govt-id');
      }
      if (mode === 'guest' && selfieFile) {
        nextSelfiePath = await uploadPrivateDoc(selfieFile, 'selfie');
      }

      const updates: Partial<Profile> = {
        govt_id_url: nextGovtIdPath || null,
        verification_status: 'pending',
      };

      if (mode === 'host') {
        updates.fssai_number = fssaiNumber.trim() || null;
        updates.fssai_license_url = nextFssaiPath || null;
      } else {
        updates.selfie_url = nextSelfiePath || null;
      }

      const { error: updateError } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', profile.id);

      if (updateError) throw updateError;

      setExistingFssaiPath(nextFssaiPath);
      setExistingGovtIdPath(nextGovtIdPath);
      setExistingSelfiePath(nextSelfiePath);
      setFssaiFile(null);
      setGovtIdFile(null);
      setSelfieFile(null);
      setStatus('pending');
      setSuccess(
        'Verification documents uploaded securely! Our Admin team will review and mark your profile as Verified.'
      );
      onUpdated?.(updates);
    } catch (err) {
      setError(formatSupabaseError(err, 'Could not submit verification documents.'));
    } finally {
      setSaving(false);
    }
  };

  const badge = getStatusBadge(status);

  return (
    <form onSubmit={handleSubmit} className="ll-kyc-card">
      <div className="ll-surface-header" style={{ flexWrap: 'wrap' }}>
        <div>
          <h3 className="ll-surface-title">
            {mode === 'host'
              ? 'Kitchen & Identity Verification (Optional)'
              : 'Guest Identity Verification (Optional)'}
          </h3>
          <p className="ll-surface-meta">
            {mode === 'host'
              ? 'Upload your FSSAI license, FSSAI number, and Govt ID to earn a Verified Kitchen badge. Stored privately for admin review only.'
              : 'Upload a Govt ID and quick selfie before booking to earn a Verified Guest badge. Completely optional — does not block booking.'}
          </p>
        </div>
        <span className={badge.cls}>{badge.label}</span>
      </div>

      {error && <div className="ll-alert ll-alert-error" style={{ marginBottom: 0 }}>{error}</div>}
      {success && <div className="ll-alert ll-alert-success" style={{ marginBottom: 0 }}>{success}</div>}

      <div className="ll-form-grid">
        {mode === 'host' && (
          <>
            <div className="ll-field">
              <label htmlFor={`fssai-num-${profile.id}`}>FSSAI Registration Number</label>
              <input
                id={`fssai-num-${profile.id}`}
                type="text"
                className="ll-input"
                placeholder="e.g. 21326188000487"
                value={fssaiNumber}
                onChange={(e) => setFssaiNumber(e.target.value)}
              />
            </div>

            <div className="ll-field">
              <label htmlFor={`fssai-file-${profile.id}`}>FSSAI License (PDF / Image)</label>
              <input
                id={`fssai-file-${profile.id}`}
                type="file"
                accept="image/*,application/pdf"
                className="ll-input"
                onChange={(e) => setFssaiFile(e.target.files?.[0] || null)}
              />
              {existingFssaiPath && (
                <div className="ll-kyc-file-row">
                  <span>✓ Uploaded FSSAI license</span>
                  <button
                    type="button"
                    className="ll-btn ll-btn-outline ll-btn-sm"
                    onClick={() => void handleOpenDoc(existingFssaiPath)}
                  >
                    View
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        <div className="ll-field">
          <label htmlFor={`govtid-file-${profile.id}`}>Govt ID (Aadhaar / DL / Voter ID)</label>
          <input
            id={`govtid-file-${profile.id}`}
            type="file"
            accept="image/*,application/pdf"
            className="ll-input"
            onChange={(e) => setGovtIdFile(e.target.files?.[0] || null)}
          />
          {existingGovtIdPath && (
            <div className="ll-kyc-file-row">
              <span>✓ Uploaded Govt ID</span>
              <button
                type="button"
                className="ll-btn ll-btn-outline ll-btn-sm"
                onClick={() => void handleOpenDoc(existingGovtIdPath)}
              >
                View
              </button>
            </div>
          )}
        </div>

        {mode === 'guest' && (
          <div className="ll-field">
            <label htmlFor={`selfie-file-${profile.id}`}>Selfie Photo (Optional)</label>
            <input
              id={`selfie-file-${profile.id}`}
              type="file"
              accept="image/*"
              capture="user"
              className="ll-input"
              onChange={(e) => setSelfieFile(e.target.files?.[0] || null)}
            />
            {existingSelfiePath && (
              <div className="ll-kyc-file-row">
                <span>✓ Uploaded Selfie</span>
                <button
                  type="button"
                  className="ll-btn ll-btn-outline ll-btn-sm"
                  onClick={() => void handleOpenDoc(existingSelfiePath)}
                >
                  View
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="ll-btn-row" style={{ justifyContent: 'space-between' }}>
        <span style={{ fontSize: 12, color: '#5C6F68' }}>
          🔒 Stored securely in private bucket <code>verification-docs</code>.
        </span>
        <button type="submit" className="ll-btn ll-btn-amber" disabled={saving}>
          {saving ? 'Uploading...' : status === 'pending' ? 'Update Documents' : 'Submit for Verification'}
        </button>
      </div>
    </form>
  );
}
