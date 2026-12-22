-- ============================================================================
-- Lunch Leaf (lunchleaf.online) — Combined Enhancements SQL Migration
-- Covers:
--   1. `dish-photos` public storage bucket + RLS policies
--   2. `verification-docs` private storage bucket + RLS policies
--   3. Enhanced `listings` columns (photos, category, diet, serving window, privacy address)
--   4. Post-confirmation location privacy (`public_listings` view + `get_booking_location` RPC)
--   5. `messages` table upgrades (nullable `booking_id`, `dish_id`, `is_read`) + RLS + Realtime
--   6. Optional future-ready KYC verification columns on `public.profiles` + safe trigger
-- Safe & idempotent to run multiple times in Supabase SQL Editor.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. STORAGE BUCKET: dish-photos (public read, authenticated upload)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('dish-photos', 'dish-photos', true)
on conflict (id) do update set public = true;

drop policy if exists "dish_photos_public_read" on storage.objects;
create policy "dish_photos_public_read"
  on storage.objects for select
  using (bucket_id = 'dish-photos');

drop policy if exists "dish_photos_auth_insert" on storage.objects;
create policy "dish_photos_auth_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'dish-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "dish_photos_auth_update" on storage.objects;
create policy "dish_photos_auth_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'dish-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "dish_photos_auth_delete" on storage.objects;
create policy "dish_photos_auth_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'dish-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ----------------------------------------------------------------------------
-- 2. STORAGE BUCKET: verification-docs (private: owner & admin only)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('verification-docs', 'verification-docs', false)
on conflict (id) do update set public = false;

drop policy if exists "verification_docs_owner_or_admin_read" on storage.objects;
create policy "verification_docs_owner_or_admin_read"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'verification-docs'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "verification_docs_owner_insert" on storage.objects;
create policy "verification_docs_owner_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'verification-docs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "verification_docs_owner_update" on storage.objects;
create policy "verification_docs_owner_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'verification-docs'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists "verification_docs_owner_or_admin_delete" on storage.objects;
create policy "verification_docs_owner_or_admin_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'verification-docs'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

-- ----------------------------------------------------------------------------
-- 3. ENHANCED LISTINGS COLUMNS (photos, metadata, public vs private address)
-- ----------------------------------------------------------------------------
alter table public.listings add column if not exists image_urls text[] not null default '{}';
alter table public.listings add column if not exists category text not null default 'Lunch';
alter table public.listings add column if not exists diet_type text not null default 'veg';
alter table public.listings add column if not exists serving_window text not null default '12:00 PM - 2:30 PM';
alter table public.listings add column if not exists area_name text not null default '';
alter table public.listings add column if not exists full_address text not null default '';
alter table public.listings add column if not exists landmark text not null default '';
alter table public.listings add column if not exists google_maps_link text not null default '';

-- Backfill new address columns from legacy address/maps_url if present
update public.listings
set full_address = address
where (full_address is null or trim(full_address) = '')
  and address is not null and trim(address) <> '';

update public.listings
set google_maps_link = maps_url
where (google_maps_link is null or trim(google_maps_link) = '')
  and maps_url is not null and trim(maps_url) <> '';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'listings_category_check'
  ) then
    alter table public.listings
      add constraint listings_category_check
      check (category in ('Breakfast', 'Lunch', 'Dinner', 'Snacks'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'listings_diet_type_check'
  ) then
    alter table public.listings
      add constraint listings_diet_type_check
      check (diet_type in ('veg', 'non_veg'));
  end if;
end $$;

-- Allow 'paid' and 'accepted' booking statuses in addition to existing ones
do $$
begin
  if exists (
    select 1 from pg_constraint where conname = 'bookings_booking_status_check'
  ) then
    alter table public.bookings drop constraint bookings_booking_status_check;
  end if;
  alter table public.bookings
    add constraint bookings_booking_status_check
    check (booking_status in ('pending', 'confirmed', 'accepted', 'paid', 'completed', 'cancelled'));
end $$;

-- ----------------------------------------------------------------------------
-- 4. POST-CONFIRMATION ADDRESS PRIVACY (public view + secure RPC)
-- ----------------------------------------------------------------------------
-- Drop and recreate view safely so new columns appear cleanly
drop view if exists public.public_listings;
create view public.public_listings as
select
  l.id,
  l.host_id,
  l.title,
  l.description,
  l.price_inr,
  l.available_slots,
  l.is_active,
  l.image_urls,
  l.category,
  l.diet_type,
  l.serving_window,
  l.area_name,
  l.created_at,
  p.full_name as host_name,
  p.approval_status as host_approval_status,
  p.id_verified as host_id_verified,
  p.verification_status as host_verification_status
from public.listings l
join public.profiles p on p.id = l.host_id
where l.is_active = true
  and p.approval_status in ('verified', 'approved');

grant select on public.public_listings to anon, authenticated;

-- Tighten direct SELECT on public.listings so unconfirmed guests CANNOT read private address fields via API
-- (Public browsing uses public.public_listings which omits full_address/address/landmark/google_maps_link/maps_url)
drop policy if exists "listings_select_active_verified_or_owner_or_admin" on public.listings;
create policy "listings_select_active_verified_or_owner_or_admin"
  on public.listings for select
  to authenticated
  using (
    public.is_admin()
    or auth.uid() = host_id
    or exists (
      select 1 from public.bookings b
      where b.listing_id = listings.id
        and b.guest_id = auth.uid()
        and b.booking_status in ('confirmed', 'accepted', 'paid', 'completed')
    )
  );

-- Secure RPC returning exact host address ONLY for host, admin, or confirmed/paid/accepted/completed guest
drop function if exists public.get_booking_location(uuid);
create or replace function public.get_booking_location(p_booking_id uuid)
returns table (
  booking_id uuid,
  area_name text,
  address text,
  full_address text,
  landmark text,
  maps_url text,
  google_maps_link text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    b.id as booking_id,
    l.area_name,
    coalesce(nullif(trim(l.full_address), ''), l.address) as address,
    coalesce(nullif(trim(l.full_address), ''), l.address) as full_address,
    l.landmark,
    coalesce(nullif(trim(l.google_maps_link), ''), l.maps_url) as maps_url,
    coalesce(nullif(trim(l.google_maps_link), ''), l.maps_url) as google_maps_link
  from public.bookings b
  join public.listings l on l.id = b.listing_id
  where b.id = p_booking_id
    and (
      public.is_admin()
      or b.host_id = auth.uid()
      or (
        b.guest_id = auth.uid()
        and b.booking_status in ('confirmed', 'accepted', 'paid', 'completed')
      )
    );
$$;

grant execute on function public.get_booking_location(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. IN-APP HOST-GUEST MESSAGES (supports dish inquiries & bookings)
-- ----------------------------------------------------------------------------
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid references public.bookings(id) on delete cascade,
  dish_id uuid references public.listings(id) on delete set null,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (length(trim(content)) > 0),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- Allow pre-booking dish inquiries (booking_id nullable)
alter table public.messages alter column booking_id drop not null;
alter table public.messages add column if not exists dish_id uuid references public.listings(id) on delete set null;
alter table public.messages add column if not exists is_read boolean not null default false;

create index if not exists idx_messages_sender_receiver on public.messages(sender_id, receiver_id, created_at asc);
create index if not exists idx_messages_dish_id on public.messages(dish_id);
create index if not exists idx_messages_unread on public.messages(receiver_id, is_read);

grant select, insert, update on table public.messages to authenticated;

alter table public.messages enable row level security;

drop policy if exists "messages_select_booking_participants_or_admin" on public.messages;
drop policy if exists "messages_select_participants_or_admin" on public.messages;
create policy "messages_select_participants_or_admin"
  on public.messages for select
  to authenticated
  using (
    public.is_admin()
    or sender_id = auth.uid()
    or receiver_id = auth.uid()
  );

drop policy if exists "messages_insert_booking_participants" on public.messages;
drop policy if exists "messages_insert_sender_only" on public.messages;
create policy "messages_insert_sender_only"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and receiver_id <> auth.uid()
    and (
      booking_id is null
      or exists (
        select 1 from public.bookings b
        where b.id = messages.booking_id
          and (
            (b.guest_id = auth.uid() and messages.receiver_id = b.host_id)
            or (b.host_id = auth.uid() and messages.receiver_id = b.guest_id)
          )
      )
    )
  );

drop policy if exists "messages_update_mark_read" on public.messages;
create policy "messages_update_mark_read"
  on public.messages for update
  to authenticated
  using (receiver_id = auth.uid() or public.is_admin())
  with check (receiver_id = auth.uid() or public.is_admin());

-- Ensure Realtime publication includes public.messages
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'messages'
    ) then
      alter publication supabase_realtime add table public.messages;
    end if;
  end if;
exception
  when insufficient_privilege then
    raise notice 'Skipped adding public.messages to supabase_realtime (enable manually in Dashboard -> Database -> Replication).';
end $$;

-- ----------------------------------------------------------------------------
-- 6. OPTIONAL KYC / VERIFICATION COLUMNS ON public.profiles
-- ----------------------------------------------------------------------------
alter table public.profiles add column if not exists fssai_license_url text;
alter table public.profiles add column if not exists fssai_number text;
alter table public.profiles add column if not exists govt_id_url text;
alter table public.profiles add column if not exists selfie_url text;
alter table public.profiles add column if not exists verification_status text not null default 'unverified';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_verification_status_check'
  ) then
    alter table public.profiles
      add constraint profiles_verification_status_check
      check (verification_status in ('unverified', 'pending', 'verified', 'rejected'));
  end if;
end $$;

-- Allow users to submit KYC (set verification_status = 'pending'), while blocking self-approval
create or replace function public.protect_profile_sensitive_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.role := old.role;
    new.approval_status := old.approval_status;
    new.id_verified := old.id_verified;

    if new.verification_status is distinct from old.verification_status then
      if new.verification_status <> 'pending' then
        new.verification_status := old.verification_status;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_sensitive_fields on public.profiles;
create trigger trg_protect_profile_sensitive_fields
  before update on public.profiles
  for each row execute function public.protect_profile_sensitive_fields();

-- Ensure authenticated role has required table grants
grant usage on schema public to anon, authenticated;
grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.listings to authenticated;
grant select, insert, update on table public.bookings to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_verified_host(uuid) to anon, authenticated;
