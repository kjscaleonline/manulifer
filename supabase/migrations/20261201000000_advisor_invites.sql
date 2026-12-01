/*
 * Supabase setup for the KJScale advisor portal.
 * Apply this migration in Supabase SQL Editor, then configure Auth and Storage.
 */

create extension if not exists pgcrypto;

create type if not exists advisor_role as enum ('advisor', 'admin');
create type if not exists invitation_status as enum ('pending', 'invited', 'accepted', 'revoked', 'expired');

create table if not exists public.advisor_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  full_name text,
  address text,
  avatar_url text,
  social_links jsonb not null default '{}'::jsonb,
  role advisor_role not null default 'advisor',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.referral_invitations (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.advisor_profiles(id) on delete cascade,
  token_hash text not null unique,
  email text,
  role advisor_role not null default 'advisor',
  status invitation_status not null default 'pending',
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.promotional_materials (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  storage_path text not null,
  uploaded_by uuid not null references public.advisor_profiles(id),
  published boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.advisor_profiles enable row level security;
alter table public.referral_invitations enable row level security;
alter table public.promotional_materials enable row level security;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.advisor_profiles
    where id = auth.uid() and role = 'admin'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.advisor_profiles (id, full_name, username, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    nullif(new.raw_user_meta_data->>'username', ''),
    'advisor'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists advisor_profiles_updated_at on public.advisor_profiles;
create trigger advisor_profiles_updated_at
before update on public.advisor_profiles
for each row execute function public.set_updated_at();

create policy "Profiles are viewable by owner or admin"
on public.advisor_profiles for select
using (id = auth.uid() or public.is_admin());

create policy "Users update their own non-role profile fields"
on public.advisor_profiles for update
using (id = auth.uid())
with check (id = auth.uid() and role = role);

create policy "Admins can update advisor profiles"
on public.advisor_profiles for update
using (public.is_admin())
with check (public.is_admin());

create policy "Admins view referrals they created"
on public.referral_invitations for select
using (admin_id = auth.uid() or public.is_admin());

create policy "Admins manage referrals"
on public.referral_invitations for all
using (admin_id = auth.uid() and public.is_admin())
with check (admin_id = auth.uid() and public.is_admin());

create policy "Advisors and admins read published materials"
on public.promotional_materials for select
using (
  published = true
  and exists (
    select 1 from public.advisor_profiles
    where id = auth.uid()
  )
);

create policy "Admins manage promotional materials"
on public.promotional_materials for all
using (public.is_admin())
with check (public.is_admin());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'promo-materials',
  'promo-materials',
  false,
  10485760,
  array['image/jpeg','image/png','image/webp','application/pdf']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
