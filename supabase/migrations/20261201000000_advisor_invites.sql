-- Advisor portal schema and RLS. Safe to re-run in Supabase SQL Editor.
create extension if not exists pgcrypto;

do $$ begin
  create type public.advisor_role as enum ('advisor', 'admin');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.invitation_status as enum ('pending', 'invited', 'accepted', 'revoked', 'expired');
exception when duplicate_object then null;
end $$;

create table if not exists public.advisor_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  full_name text,
  address text,
  avatar_url text,
  social_links jsonb not null default '{}'::jsonb,
  role public.advisor_role not null default 'advisor',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.advisor_profiles add column if not exists username text;
alter table public.advisor_profiles add column if not exists full_name text;
alter table public.advisor_profiles add column if not exists address text;
alter table public.advisor_profiles add column if not exists avatar_url text;
alter table public.advisor_profiles add column if not exists social_links jsonb not null default '{}'::jsonb;
alter table public.advisor_profiles add column if not exists role public.advisor_role not null default 'advisor';
alter table public.advisor_profiles add column if not exists updated_at timestamptz not null default now();

create table if not exists public.referral_links (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references public.advisor_profiles(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.advisor_applications (
  id uuid primary key default gen_random_uuid(),
  referral_id uuid not null references public.referral_links(id),
  referred_by uuid not null references public.advisor_profiles(id),
  email text not null,
  full_name text not null,
  username text not null,
  status public.invitation_status not null default 'pending',
  auth_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists advisor_applications_one_pending_email
  on public.advisor_applications (lower(email)) where status in ('pending','invited');
create table if not exists public.promotional_materials (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  storage_path text not null unique,
  uploaded_by uuid not null references public.advisor_profiles(id),
  published boolean not null default true,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, pg_temp
as $$ select exists(select 1 from public.advisor_profiles p where p.id = auth.uid() and p.role = 'admin'); $$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated, service_role;

create or replace function public.ensure_advisor_profile()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$ begin
  insert into public.advisor_profiles(id, full_name, username)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), nullif(new.raw_user_meta_data->>'username',''))
  on conflict (id) do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created_advisor_profile on auth.users;
create trigger on_auth_user_created_advisor_profile after insert on auth.users
for each row execute function public.ensure_advisor_profile();

-- Clients may edit profile fields, but never their role. Privileged server functions use service_role.
create or replace function public.prevent_self_role_change()
returns trigger language plpgsql security definer set search_path = public, pg_temp
as $$ begin
  if auth.uid() is not null and new.role is distinct from old.role then
    raise exception 'Profile roles can only be changed by an authorized administrator';
  end if;
  return new;
end; $$;
drop trigger if exists prevent_profile_role_change on public.advisor_profiles;
create trigger prevent_profile_role_change before update on public.advisor_profiles
for each row execute function public.prevent_self_role_change();

alter table public.advisor_profiles enable row level security;
alter table public.referral_links enable row level security;
alter table public.advisor_applications enable row level security;
alter table public.promotional_materials enable row level security;

drop policy if exists "Profiles are viewable by owner or admin" on public.advisor_profiles;
create policy "Profiles are viewable by owner or admin" on public.advisor_profiles for select to authenticated
using (id = auth.uid() or public.is_admin());
drop policy if exists "Users update their own non-role profile fields" on public.advisor_profiles;
create policy "Users update their own non-role profile fields" on public.advisor_profiles for update to authenticated
using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists "Admins update profiles" on public.advisor_profiles;
create policy "Admins update profiles" on public.advisor_profiles for update to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists "Admins read their referral links" on public.referral_links;
create policy "Admins read their referral links" on public.referral_links for select to authenticated
using (admin_id = auth.uid() and public.is_admin());
-- Invitations/applications are manipulated only by the trusted Edge Function using service_role.

drop policy if exists "Authenticated users read published materials" on public.promotional_materials;
create policy "Authenticated users read published materials" on public.promotional_materials for select to authenticated
using (published = true);
drop policy if exists "Admins manage materials" on public.promotional_materials;
create policy "Admins manage materials" on public.promotional_materials for all to authenticated
using (public.is_admin()) with check (public.is_admin());

grant select on public.advisor_profiles, public.promotional_materials to authenticated;
grant update (username, full_name, address, avatar_url, social_links) on public.advisor_profiles to authenticated;
grant select on public.referral_links to authenticated;
revoke all on public.referral_links, public.advisor_applications from anon, authenticated;
grant all on public.advisor_profiles, public.referral_links, public.advisor_applications, public.promotional_materials to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('promo-materials','promo-materials',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public=false, file_size_limit=10485760,
  allowed_mime_types=array['image/jpeg','image/png','image/webp','application/pdf'];
drop policy if exists "Admins upload promotional materials" on storage.objects;
create policy "Admins upload promotional materials" on storage.objects for insert to authenticated
with check (bucket_id = 'promo-materials' and public.is_admin());
drop policy if exists "Admins update promotional materials" on storage.objects;
create policy "Admins update promotional materials" on storage.objects for update to authenticated
using (bucket_id = 'promo-materials' and public.is_admin()) with check (bucket_id = 'promo-materials' and public.is_admin());
drop policy if exists "Admins delete promotional materials" on storage.objects;
create policy "Admins delete promotional materials" on storage.objects for delete to authenticated
using (bucket_id = 'promo-materials' and public.is_admin());
drop policy if exists "Read published promotional materials" on storage.objects;
create policy "Read published promotional materials" on storage.objects for select to authenticated
using (bucket_id = 'promo-materials' and (
  public.is_admin() or exists (
    select 1 from public.promotional_materials m where m.storage_path = storage.objects.name and m.published = true
  )
));
