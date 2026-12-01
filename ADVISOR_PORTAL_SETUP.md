# KJScale Advisor Invite System

This branch adds an invite-only advisor portal foundation.

## Supabase setup

1. Open the Supabase project.
2. Open **SQL Editor**.
3. Run `supabase/migrations/20261201000000_advisor_invites.sql`.
4. Open **Authentication → Email** and disable public sign-ups.
5. Open **Authentication → URL Configuration**.
   - Set Site URL to `https://manulife.kjscale.online`.
   - Add `https://manulife.kjscale.online/advisors/login.html` to Redirect URLs.
6. Create the first administrator only through Supabase Auth, then run:

```sql
update public.advisor_profiles
set role = 'admin'
where id = '<the-auth-users-uuid>';
```

7. Never put the Supabase `service_role` key in repository files or browser code.

## Email rules

- Advisors must use `@manulife.com.ph`.
- Admin accounts must use `@kjscale.online`.
- The role must be assigned only in the database or through a trusted server function.

## Cloudflare Pages

1. Deploy this branch as a preview first.
2. Verify `manulife.kjscale.online` in the Pages custom domains.
3. Confirm HTTPS and redirects.
4. Add the production login URL to Supabase Redirect URLs.
5. Keep the publishable key in frontend code only.

The browser can prevent accidental misuse, but the Supabase RLS migration is the actual access control.
