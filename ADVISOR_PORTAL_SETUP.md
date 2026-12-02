# Advisor portal deployment guide

This branch contains a static advisor portal and a Supabase Edge Function. It cannot safely invite or manage users until you configure Supabase.

## A. Apply the database migration

1. Open your Supabase project `oqbnruvdguvgrxjfkezc`.
2. Select **SQL Editor → New query**.
3. Open this repository file: `supabase/migrations/20261201000000_advisor_invites.sql`.
4. Copy the entire file into SQL Editor and click **Run**. Confirm there is no SQL error.
5. The migration creates profile/referral/application/material tables, RLS policies, and a private `promo-materials` bucket.

If you previously ran an earlier draft migration from this branch, stop and ask for review before running this update; SQL policies and types may already differ.

## B. Configure Supabase Auth URLs and disable open registration

1. In Supabase, go to **Authentication → URL Configuration**.
2. Set **Site URL** to `https://manulife.kjscale.online`.
3. Add `https://manulife.kjscale.online/advisors/register.html` and `https://manulife.kjscale.online/advisors/login.html` to allowed redirect URLs.
4. Go to **Authentication → Sign In / Providers → Email** (wording may vary) and turn off **Allow new users to sign up** / public sign-ups.
5. Save the settings. Do not rely on the website's form to disable account creation.

## C. Create and grant the first administrator

1. In **Authentication → Users**, invite `jasperkit_inspire@kjscale.online` using the Supabase dashboard.
2. The invite should be accepted and the user should sign in once so the profile trigger creates a profile row.
3. In **SQL Editor**, run the following, substituting the user's Auth UUID copied from Authentication → Users:

```sql
update public.advisor_profiles
set role = 'admin'
where id = 'PASTE-AUTH-USER-UUID-HERE'
  and lower((select email from auth.users where id = 'PASTE-AUTH-USER-UUID-HERE')) = 'jasperkit_inspire@kjscale.online';
```

4. Confirm exactly one row changed. Never grant the role from the browser.

## D. Deploy the Edge Function

Install Supabase CLI and authenticate, then from the repository root:

```sh
supabase login
supabase link --project-ref oqbnruvdguvgrxjfkezc
supabase secrets set PORTAL_SITE_URL=https://manulife.kjscale.online
supabase functions deploy portal
```

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions by Supabase. Never add the service-role key to Cloudflare Pages, frontend files, or Git.

## E. Cloudflare Pages

1. In Cloudflare, select the existing Pages project connected to this repository.
2. Verify production branch and build settings. This is a static HTML site; do not change output/build settings without checking the current project values.
3. Create a preview deployment from `feature/advisor-invites-admin-dashboard` and verify the preview works.
4. Confirm the production custom domain `manulife.kjscale.online` remains attached and HTTPS is enabled.
5. After tests pass, merge the feature branch to the production branch to deploy production.

## F. Test in this order

1. Open `advisors/register.html` without a referral: it must say an invite is required.
2. Open it with a made-up `?ref=...`: submission must fail as invalid.
3. Sign in as `jasperkit_inspire@kjscale.online`: admin dashboard should show Manage Advisors.
4. Generate a referral link; open it in a private/incognito window and apply with an `@manulife.com.ph` email.
5. Approve the application from the admin dashboard; confirm the invite email arrives.
6. Accept invite and set password; advisor should see their profile and published materials, but no admin menu.
7. Verify advisor cannot upload materials or access admin functions.

## Current limitations

The edge function supports advisor applications, per-admin referral links, application approval/invite, referral revocation, and signed material reads. Admin invitations beyond the first bootstrap admin are intentionally not exposed in the UI yet. The initial admin is bootstrapped through Supabase Auth and SQL so an email domain alone cannot elevate privileges. Profile photo currently accepts an image URL (not an upload). The approve action currently sends advisor invites; do not use it to create more admins.
