import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type UserRole = 'guest' | 'host' | 'admin';
export type ApprovalStatus = 'pending_approval' | 'verified' | 'approved' | 'suspended';
export type VerificationStatus = 'unverified' | 'pending' | 'verified' | 'rejected';
export type DishCategory = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snacks';
export type DietType = 'veg' | 'non_veg';
export type BookingStatus =
  | 'pending'
  | 'confirmed'
  | 'accepted'
  | 'paid'
  | 'completed'
  | 'cancelled';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'netbanking';
export type PaymentStatus = 'pending' | 'advance_paid' | 'paid' | 'refunded';

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: UserRole;
  approval_status: ApprovalStatus;
  id_verified: boolean;
  fssai_license_url?: string | null;
  fssai_number?: string | null;
  govt_id_url?: string | null;
  selfie_url?: string | null;
  verification_status?: VerificationStatus;
  created_at: string;
}

export interface Listing {
  id: string;
  host_id: string;
  title: string;
  description: string;
  price_inr: number;
  available_slots: number;
  is_active: boolean;
  image_urls?: string[];
  category?: DishCategory;
  diet_type?: DietType;
  serving_window?: string;
  area_name?: string;
  full_address?: string;
  landmark?: string;
  google_maps_link?: string;
  address?: string;
  maps_url?: string;
  created_at: string;
  host_name?: string;
  host_approval_status?: ApprovalStatus;
  host_id_verified?: boolean;
  host_verification_status?: VerificationStatus;
}

export interface Booking {
  id: string;
  guest_id: string;
  host_id: string;
  listing_id: string;
  booking_date?: string;
  slot_time: string;
  quantity: number;
  subtotal_amount: number;
  gst_amount: number;
  total_amount: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  booking_status: BookingStatus;
  notes?: string | null;
  created_at: string;
  listing_title?: string;
  listing_area_name?: string;
  guest_name?: string;
  guest_email?: string;
  host_name?: string;
  host_email?: string;
  revealed_address?: string;
  revealed_landmark?: string;
  revealed_maps_url?: string;
}

export interface ChatMessage {
  id: string;
  booking_id?: string | null;
  dish_id?: string | null;
  sender_id: string;
  receiver_id: string;
  content: string;
  is_read?: boolean;
  created_at: string;
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

const globalForSupabase = globalThis as typeof globalThis & {
  __lunchLeafSupabase?: SupabaseClient;
};

/**
 * Single shared Supabase browser client to prevent multiple GoTrueClient instances.
 */
export const supabase: SupabaseClient =
  globalForSupabase.__lunchLeafSupabase ??
  createClient(
    supabaseUrl || 'https://placeholder.supabase.co',
    supabaseAnonKey || 'placeholder-anon-key',
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'lunchleaf-auth-token',
      },
    }
  );

if (typeof window !== 'undefined') {
  globalForSupabase.__lunchLeafSupabase = supabase;
}

/** Kerala restaurant/homemade food GST rate: 5% total (2.5% CGST + 2.5% SGST). */
export const KERALA_GST_RATE = 0.05;
export const ADVANCE_PERCENTAGE = 0.3;

export function calculateKeralaGst(subtotal: number) {
  const safeSubtotal = Math.max(0, Number(subtotal) || 0);
  const gstAmount = Number((safeSubtotal * KERALA_GST_RATE).toFixed(2));
  const cgst = Number((gstAmount / 2).toFixed(2));
  const sgst = Number((gstAmount - cgst).toFixed(2));
  const totalAmount = Number((safeSubtotal + gstAmount).toFixed(2));
  const advanceAmount = Math.ceil(totalAmount * ADVANCE_PERCENTAGE);
  return {
    subtotal: Number(safeSubtotal.toFixed(2)),
    gstAmount,
    cgst,
    sgst,
    totalAmount,
    advanceAmount,
  };
}

export function formatINR(amount: number): string {
  const num = Number(amount) || 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPaymentMethod(method: string | null | undefined): string {
  const normalized = String(method ?? '').trim().toLowerCase();
  if (normalized === 'cash') return 'Cash (Pay at Dine-in)';
  if (normalized === 'upi') return 'UPI / GPay';
  if (normalized === 'card') return 'Card';
  if (normalized === 'netbanking') return 'Net Banking';
  return normalized ? normalized.toUpperCase() : '—';
}

export function getLocalDateIso(date: Date = new Date()): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

export function getRoleDashboardPath(role: UserRole | string): string {
  if (role === 'host') return '/host-dashboard';
  if (role === 'admin') return '/admin-portal';
  return '/guest-dashboard';
}

export function normalizeRole(value: unknown): UserRole {
  const normalized = String(value ?? '').trim().toLowerCase();
  if (normalized === 'host' || normalized === 'admin' || normalized === 'guest') {
    return normalized;
  }
  return 'guest';
}

export function isAdminRoleValue(
  roleValue: unknown,
  isAdminFlag?: unknown
): boolean {
  if (isAdminFlag === true) return true;
  return String(roleValue ?? '').trim().toLowerCase() === 'admin';
}

export function isApprovalSatisfied(
  role: UserRole,
  approvalStatus: unknown
): boolean {
  if (role === 'admin') return true;
  const status = String(approvalStatus ?? '').trim().toLowerCase();
  return status === 'verified' || status === 'approved';
}

export function isBookingLocationUnlocked(status: unknown): boolean {
  const normalized = String(status ?? '').trim().toLowerCase();
  return (
    normalized === 'confirmed' ||
    normalized === 'accepted' ||
    normalized === 'paid' ||
    normalized === 'completed'
  );
}

export function resolveUserRole(
  profileRow: { role?: unknown; is_admin?: unknown } | null | undefined,
  metadataRole: unknown
): UserRole {
  if (profileRow) {
    if (isAdminRoleValue(profileRow.role, profileRow.is_admin)) {
      return 'admin';
    }
    const rawProfileRole = String(profileRow.role ?? '').trim();
    if (rawProfileRole) {
      return normalizeRole(rawProfileRole);
    }
  }
  return normalizeRole(metadataRole);
}

export function formatSupabaseError(err: unknown, fallback = 'Something went wrong.'): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  if (typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
    return err.message;
  }
  return fallback;
}
