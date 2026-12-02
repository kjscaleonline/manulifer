// Supabase Edge Function: trusted advisor invitation and referral operations.
// Required secrets are supplied by Supabase: SUPABASE_URL, SUPABASE_ANON_KEY,
// SUPABASE_SERVICE_ROLE_KEY. Add PORTAL_SITE_URL=https://manulife.kjscale.online.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': Deno.env.get('PORTAL_SITE_URL') ?? 'https://manulife.kjscale.online',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json' },
});
const url = Deno.env.get('SUPABASE_URL')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const siteUrl = (Deno.env.get('PORTAL_SITE_URL') ?? 'https://manulife.kjscale.online').replace(/\/$/, '');
const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const sha256 = async (value: string) => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
};
const emailDomainOk = (email: string, role: 'advisor' | 'admin') => {
  const normalized = email.trim().toLowerCase();
  return role === 'admin' ? normalized.endsWith('@kjscale.online') : normalized.endsWith('@manulife.com.ph');
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST required.' }, 405);
  try {
    const body = await req.json();
    const action = String(body.action ?? '');
    let callerId: string | null = null;
    const authorization = req.headers.get('Authorization') ?? '';
    if (authorization.startsWith('Bearer ')) {
      const { data, error } = await admin.auth.getUser(authorization.slice(7));
      if (!error && data.user) callerId = data.user.id;
    }
    const requireAdmin = async () => {
      if (!callerId) throw new Error('Sign in is required.');
      const { data, error } = await admin.from('advisor_profiles').select('role').eq('id', callerId).single();
      if (error || data?.role !== 'admin') throw new Error('Administrator access is required.');
      return callerId;
    };

    if (action === 'apply') {
      const email = String(body.email ?? '').trim().toLowerCase();
      const fullName = String(body.full_name ?? '').trim();
      const username = String(body.username ?? '').trim();
      const token = String(body.referral ?? '');
      if (!emailDomainOk(email, 'advisor')) return json({ error: 'Advisor applications require a @manulife.com.ph email address.' }, 400);
      if (!fullName || username.length < 3 || !token) return json({ error: 'Complete all fields and use your referral link.' }, 400);
      const { data: link, error: linkError } = await admin.from('referral_links').select('id,admin_id')
        .eq('token_hash', await sha256(token)).is('revoked_at', null).gt('expires_at', new Date().toISOString()).maybeSingle();
      if (linkError || !link) return json({ error: 'This referral link is invalid, expired, or revoked.' }, 400);
      const { error } = await admin.from('advisor_applications').insert({
        referral_id: link.id, referred_by: link.admin_id, email, full_name: fullName, username,
      });
      if (error) return json({ error: error.code === '23505' ? 'An application for this email is already pending.' : error.message }, 400);
      return json({ message: 'Application submitted. An administrator will review it and email you if approved.' });
    }

    if (action === 'create_referral') {
      const adminId = await requireAdmin();
      const token = [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
      const days = Math.min(Math.max(Number(body.days) || 30, 1), 90);
      const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
      const { error } = await admin.from('referral_links').insert({ admin_id: adminId, token_hash: await sha256(token), expires_at: expiresAt });
      if (error) throw error;
      return json({ referral_url: `${siteUrl}/advisors/register.html?ref=${encodeURIComponent(token)}`, expires_at: expiresAt });
    }

    if (action === 'admin_data') {
      const adminId = await requireAdmin();
      const [applications, profiles, referrals] = await Promise.all([
        admin.from('advisor_applications').select('id,email,full_name,username,status,created_at').eq('referred_by', adminId).order('created_at', { ascending: false }),
        admin.from('advisor_profiles').select('id,username,full_name,role,created_at').neq('id', adminId).order('created_at', { ascending: false }),
        admin.from('referral_links').select('id,expires_at,revoked_at,created_at').eq('admin_id', adminId).order('created_at', { ascending: false }),
      ]);
      for (const result of [applications, profiles, referrals]) if (result.error) throw result.error;
      return json({ applications: applications.data, advisors: profiles.data, referrals: referrals.data });
    }

    if (action === 'approve_application') {
      await requireAdmin();
      const applicationId = String(body.application_id ?? '');
      const role = body.role === 'admin' ? 'admin' : 'advisor';
      const { data: application, error } = await admin.from('advisor_applications').select('*').eq('id', applicationId).eq('status', 'pending').single();
      if (error || !application) return json({ error: 'Pending application not found.' }, 404);
      if (!emailDomainOk(application.email, role)) return json({ error: role === 'admin' ? 'Admins must use @kjscale.online.' : 'Advisors must use @manulife.com.ph.' }, 400);
      const { data, error: inviteError } = await admin.auth.admin.inviteUserByEmail(application.email, {
        redirectTo: `${siteUrl}/advisors/register.html`,
        data: { full_name: application.full_name, username: application.username },
      });
      if (inviteError) return json({ error: inviteError.message }, 400);
      if (data.user) {
        const { error: profileError } = await admin.from('advisor_profiles').upsert({
          id: data.user.id, full_name: application.full_name, username: application.username, role,
        }, { onConflict: 'id' });
        if (profileError) throw profileError;
      }
      const { error: updateError } = await admin.from('advisor_applications').update({
        status: 'invited', auth_user_id: data.user?.id ?? null, updated_at: new Date().toISOString(),
      }).eq('id', application.id);
      if (updateError) throw updateError;
      return json({ message: 'Invitation email sent.' });
    }

    if (action === 'revoke_referral') {
      const adminId = await requireAdmin();
      const { error } = await admin.from('referral_links').update({ revoked_at: new Date().toISOString() })
        .eq('id', String(body.referral_id ?? '')).eq('admin_id', adminId);
      if (error) throw error;
      return json({ message: 'Referral link revoked.' });
    }

    if (action === 'materials') {
      if (!callerId) return json({ error: 'Sign in is required.' }, 401);
      const { data, error } = await admin.from('promotional_materials').select('id,title,description,storage_path,created_at').eq('published', true).order('created_at', { ascending: false });
      if (error) throw error;
      const materials = await Promise.all((data ?? []).map(async (item) => {
        const { data: signed, error: signedError } = await admin.storage.from('promo-materials').createSignedUrl(item.storage_path, 3600);
        if (signedError) return { ...item, url: null };
        return { ...item, url: signed.signedUrl };
      }));
      return json({ materials });
    }

    return json({ error: 'Unknown action.' }, 400);
  } catch (error) {
    console.error('portal function error', error);
    const message = error instanceof Error ? error.message : 'Unexpected server error.';
    return json({ error: message }, message.includes('required') ? 403 : 500);
  }
});
