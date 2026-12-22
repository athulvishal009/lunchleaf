-- ============================================================================
-- Lunch Leaf (www.lunchleaf.online) — Complete Idempotent Schema & RLS Migration
-- Safe to run multiple times in Supabase SQL Editor.
-- ============================================================================

-- Required extension for gen_random_uuid()
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABLES
-- ----------------------------------------------------------------------------

-- Profiles (linked to auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  phone text,
  role text not null default 'guest',
  approval_status text not null default 'pending_approval',
  id_verified boolean not null default false,
  created_at timestamptz not null default now()
);

-- Ensure columns & constraints exist on pre-existing tables
alter table public.profiles add column if not exists full_name text not null default '';
alter table public.profiles add column if not exists email text not null default '';
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists role text not null default 'guest';
alter table public.profiles add column if not exists approval_status text not null default 'pending_approval';
alter table public.profiles add column if not exists id_verified boolean not null default false;
alter table public.profiles add column if not exists created_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'profiles_role_check'
  ) then
    alter table public.profiles
      add constraint profiles_role_check
      check (role in ('guest', 'host', 'admin'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'profiles_approval_status_check'
  ) then
    alter table public.profiles
      add constraint profiles_approval_status_check
      check (approval_status in ('pending_approval', 'verified', 'suspended'));
  end if;
end $$;

-- Home listings & daily menus
create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null default '',
  price_inr numeric(10,2) not null check (price_inr >= 0),
  available_slots integer not null default 1 check (available_slots >= 0),
  is_active boolean not null default true,
  address text not null default '',
  maps_url text not null default '',
  created_at timestamptz not null default now()
);

alter table public.listings add column if not exists host_id uuid references public.profiles(id) on delete cascade;
alter table public.listings add column if not exists title text not null default '';
alter table public.listings add column if not exists description text not null default '';
alter table public.listings add column if not exists price_inr numeric(10,2) not null default 0;
alter table public.listings add column if not exists available_slots integer not null default 1;
alter table public.listings add column if not exists is_active boolean not null default true;
alter table public.listings add column if not exists address text not null default '';
alter table public.listings add column if not exists maps_url text not null default '';
alter table public.listings add column if not exists created_at timestamptz not null default now();

-- Bookings
create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references public.profiles(id) on delete cascade,
  host_id uuid not null references public.profiles(id) on delete cascade,
  listing_id uuid not null references public.listings(id) on delete restrict,
  booking_date date not null default current_date,
  slot_time text not null,
  quantity integer not null default 1 check (quantity > 0),
  subtotal_amount numeric(10,2) not null default 0 check (subtotal_amount >= 0),
  gst_amount numeric(10,2) not null default 0 check (gst_amount >= 0),
  total_amount numeric(10,2) not null default 0 check (total_amount >= 0),
  payment_method text not null default 'upi',
  payment_status text not null default 'pending',
  booking_status text not null default 'pending',
  notes text default '',
  created_at timestamptz not null default now()
);

alter table public.bookings add column if not exists guest_id uuid references public.profiles(id) on delete cascade;
alter table public.bookings add column if not exists host_id uuid references public.profiles(id) on delete cascade;
alter table public.bookings add column if not exists listing_id uuid references public.listings(id) on delete restrict;
alter table public.bookings add column if not exists booking_date date not null default current_date;
alter table public.bookings add column if not exists slot_time text not null default '12:30 PM - 1:30 PM';
alter table public.bookings add column if not exists quantity integer not null default 1;
alter table public.bookings add column if not exists subtotal_amount numeric(10,2) not null default 0;
alter table public.bookings add column if not exists gst_amount numeric(10,2) not null default 0;
alter table public.bookings add column if not exists total_amount numeric(10,2) not null default 0;
alter table public.bookings add column if not exists payment_method text not null default 'upi';
alter table public.bookings add column if not exists payment_status text not null default 'pending';
alter table public.bookings add column if not exists booking_status text not null default 'pending';
alter table public.bookings add column if not exists notes text default '';
alter table public.bookings add column if not exists created_at timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'bookings_payment_method_check'
  ) then
    alter table public.bookings
      add constraint bookings_payment_method_check
      check (payment_method in ('upi', 'card', 'netbanking'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'bookings_payment_status_check'
  ) then
    alter table public.bookings
      add constraint bookings_payment_status_check
      check (payment_status in ('pending', 'advance_paid', 'paid', 'refunded'));
  end if;

  if not exists (
    select 1 from pg_constraint where conname = 'bookings_booking_status_check'
  ) then
    alter table public.bookings
      add constraint bookings_booking_status_check
      check (booking_status in ('pending', 'confirmed', 'completed', 'cancelled'));
  end if;
end $$;

-- Guest-Host Messages (strictly linked to booking_id)
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (length(trim(content)) > 0),
  created_at timestamptz not null default now()
);

alter table public.messages add column if not exists booking_id uuid references public.bookings(id) on delete cascade;
alter table public.messages add column if not exists sender_id uuid references public.profiles(id) on delete cascade;
alter table public.messages add column if not exists receiver_id uuid references public.profiles(id) on delete cascade;
alter table public.messages add column if not exists content text not null default '';
alter table public.messages add column if not exists created_at timestamptz not null default now();

-- ----------------------------------------------------------------------------
-- 2. INDEXES
-- ----------------------------------------------------------------------------
create index if not exists idx_profiles_role on public.profiles(role);
create index if not exists idx_profiles_approval_status on public.profiles(approval_status);
create index if not exists idx_listings_host_id on public.listings(host_id);
create index if not exists idx_listings_is_active on public.listings(is_active);
create index if not exists idx_bookings_guest_id on public.bookings(guest_id);
create index if not exists idx_bookings_host_id on public.bookings(host_id);
create index if not exists idx_bookings_listing_id on public.bookings(listing_id);
create index if not exists idx_bookings_status on public.bookings(booking_status);
create index if not exists idx_messages_booking_created on public.messages(booking_id, created_at asc);
create index if not exists idx_messages_receiver_id on public.messages(receiver_id);

-- ----------------------------------------------------------------------------
-- 3. HELPER FUNCTIONS & TRIGGERS
-- ----------------------------------------------------------------------------

-- Check whether current authenticated user is an admin without RLS recursion
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'admin'
  );
$$;

-- Check whether a host is verified
create or replace function public.is_verified_host(p_host_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = p_host_id
      and role = 'host'
      and approval_status = 'verified'
  );
$$;

-- Automatically create a profile row when a new auth user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
  safe_role text;
  default_approval text;
  resolved_name text;
begin
  requested_role := lower(coalesce(new.raw_user_meta_data ->> 'role', 'guest'));

  -- Never allow self-registration directly as admin
  if requested_role = 'host' then
    safe_role := 'host';
    default_approval := 'pending_approval';
  else
    safe_role := 'guest';
    default_approval := 'verified';
  end if;

  resolved_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');
  if resolved_name is null then
    resolved_name := split_part(coalesce(new.email, 'user'), '@', 1);
  end if;

  insert into public.profiles (id, full_name, email, role, approval_status, id_verified)
  values (new.id, resolved_name, coalesce(new.email, ''), safe_role, default_approval, false)
  on conflict (id) do update
  set
    email = excluded.email,
    full_name = case
      when nullif(trim(public.profiles.full_name), '') is null then excluded.full_name
      else public.profiles.full_name
    end;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Prevent non-admin users from escalating their own role/approval/id_verified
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
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_sensitive_fields on public.profiles;
create trigger trg_protect_profile_sensitive_fields
  before update on public.profiles
  for each row execute function public.protect_profile_sensitive_fields();

-- Public-safe listings view (excludes street address and Google Maps URL)
create or replace view public.public_listings as
select
  l.id,
  l.host_id,
  l.title,
  l.description,
  l.price_inr,
  l.available_slots,
  l.is_active,
  l.created_at,
  p.full_name as host_name,
  p.approval_status as host_approval_status,
  p.id_verified as host_id_verified
from public.listings l
join public.profiles p on p.id = l.host_id
where l.is_active = true
  and p.approval_status = 'verified';

grant select on public.public_listings to anon, authenticated;

-- Reveal host address & maps URL strictly AFTER booking confirmation/completion
create or replace function public.get_booking_location(p_booking_id uuid)
returns table (
  booking_id uuid,
  address text,
  maps_url text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    b.id as booking_id,
    l.address,
    l.maps_url
  from public.bookings b
  join public.listings l on l.id = b.listing_id
  where b.id = p_booking_id
    and (
      public.is_admin()
      or b.host_id = auth.uid()
      or (
        b.guest_id = auth.uid()
        and b.booking_status in ('confirmed', 'completed')
      )
    );
$$;

grant execute on function public.get_booking_location(uuid) to authenticated;

-- Backfill profiles for any auth.users that existed before this trigger
insert into public.profiles (id, full_name, email, role, approval_status, id_verified)
select
  u.id,
  coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(u.email, 'user'), '@', 1)),
  coalesce(u.email, ''),
  case when lower(coalesce(u.raw_user_meta_data ->> 'role', 'guest')) = 'host' then 'host' else 'guest' end,
  case when lower(coalesce(u.raw_user_meta_data ->> 'role', 'guest')) = 'host' then 'pending_approval' else 'verified' end,
  false
from auth.users u
where not exists (
  select 1 from public.profiles p where p.id = u.id
);

-- Explicit schema & table grants (RLS policies below still enforce row-level access)
grant usage on schema public to anon, authenticated;
grant select, insert, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.listings to authenticated;
grant select, insert, update on table public.bookings to authenticated;
grant select, insert on table public.messages to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_verified_host(uuid) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY (RLS)
-- ----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.listings enable row level security;
alter table public.bookings enable row level security;
alter table public.messages enable row level security;

-- PROFILES policies
drop policy if exists "profiles_select_own_or_admin_or_counterparty" on public.profiles;
create policy "profiles_select_own_or_admin_or_counterparty"
  on public.profiles for select
  using (
    auth.uid() = id
    or public.is_admin()
    or (role = 'host' and approval_status = 'verified')
    or exists (
      select 1 from public.bookings b
      where (b.guest_id = auth.uid() and b.host_id = profiles.id)
         or (b.host_id = auth.uid() and b.guest_id = profiles.id)
    )
  );

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  with check (
    auth.uid() = id
    and role in ('guest', 'host')
  );

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin"
  on public.profiles for update
  using (auth.uid() = id or public.is_admin())
  with check (auth.uid() = id or public.is_admin());

-- LISTINGS policies
drop policy if exists "listings_select_active_verified_or_owner_or_admin" on public.listings;
create policy "listings_select_active_verified_or_owner_or_admin"
  on public.listings for select
  using (
    public.is_admin()
    or auth.uid() = host_id
    or (is_active = true and public.is_verified_host(host_id))
  );

drop policy if exists "listings_insert_host_or_admin" on public.listings;
create policy "listings_insert_host_or_admin"
  on public.listings for insert
  with check (
    public.is_admin()
    or (
      auth.uid() = host_id
      and exists (
        select 1 from public.profiles p
        where p.id = auth.uid()
          and p.role = 'host'
          and p.approval_status <> 'suspended'
      )
    )
  );

drop policy if exists "listings_update_host_or_admin" on public.listings;
create policy "listings_update_host_or_admin"
  on public.listings for update
  using (public.is_admin() or auth.uid() = host_id)
  with check (public.is_admin() or auth.uid() = host_id);

drop policy if exists "listings_delete_host_or_admin" on public.listings;
create policy "listings_delete_host_or_admin"
  on public.listings for delete
  using (public.is_admin() or auth.uid() = host_id);

-- BOOKINGS policies
drop policy if exists "bookings_select_participant_or_admin" on public.bookings;
create policy "bookings_select_participant_or_admin"
  on public.bookings for select
  using (
    public.is_admin()
    or auth.uid() = guest_id
    or auth.uid() = host_id
  );

drop policy if exists "bookings_insert_guest_or_admin" on public.bookings;
create policy "bookings_insert_guest_or_admin"
  on public.bookings for insert
  with check (
    public.is_admin()
    or (
      auth.uid() = guest_id
      and exists (
        select 1 from public.listings l
        where l.id = listing_id
          and l.host_id = bookings.host_id
          and l.is_active = true
          and public.is_verified_host(l.host_id)
      )
    )
  );

drop policy if exists "bookings_update_host_guest_cancel_or_admin" on public.bookings;
create policy "bookings_update_host_guest_cancel_or_admin"
  on public.bookings for update
  using (
    public.is_admin()
    or auth.uid() = host_id
    or (auth.uid() = guest_id and booking_status = 'pending')
  )
  with check (
    public.is_admin()
    or auth.uid() = host_id
    or (auth.uid() = guest_id and booking_status in ('pending', 'cancelled'))
  );

-- MESSAGES policies (strictly scoped to booked guest & meal's host, plus admin)
drop policy if exists "messages_select_booking_participants_or_admin" on public.messages;
create policy "messages_select_booking_participants_or_admin"
  on public.messages for select
  using (
    public.is_admin()
    or exists (
      select 1 from public.bookings b
      where b.id = messages.booking_id
        and (b.guest_id = auth.uid() or b.host_id = auth.uid())
    )
  );

drop policy if exists "messages_insert_booking_participants" on public.messages;
create policy "messages_insert_booking_participants"
  on public.messages for insert
  with check (
    sender_id = auth.uid()
    and exists (
      select 1 from public.bookings b
      where b.id = messages.booking_id
        and (
          (b.guest_id = auth.uid() and messages.receiver_id = b.host_id)
          or (b.host_id = auth.uid() and messages.receiver_id = b.guest_id)
        )
    )
  );

-- ----------------------------------------------------------------------------
-- 5. SUPABASE REALTIME PUBLICATION FOR MESSAGES
-- ----------------------------------------------------------------------------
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
    raise notice 'Skipped adding public.messages to supabase_realtime (insufficient privilege). Enable it from Dashboard -> Database -> Replication.';
end $$;

-- ----------------------------------------------------------------------------
-- 6. ADMIN SETUP NOTE (run manually after creating your admin user in Auth)
-- ----------------------------------------------------------------------------
-- Example:
-- update public.profiles
-- set role = 'admin', approval_status = 'verified', id_verified = true
-- where email = 'admin@lunchleaf.online';
