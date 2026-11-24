/*
 * Shared Supabase browser client for the advisor pages.
 * Include this file with <script src="supabase-client.js"></script> before page auth code.
 * The publishable/anon key is intended for browser use; never put a service-role key here.
 */
(() => {
  const SUPABASE_URL = 'https://oqbnruvdguvgrxjfkezc.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_a4LYzGAtl2totcd8zydwZQ_YW-79Fmk';
  const SDK_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';

  function initializeSupabase() {
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      throw new Error('Supabase SDK failed to load. Check the network connection and SDK URL.');
    }

    // Keep the SDK namespace (window.supabase) intact and expose the client separately.
    window.supabaseClient = window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY
    );
    window.dispatchEvent(new CustomEvent('supabase:ready', {
      detail: { client: window.supabaseClient }
    }));
    return window.supabaseClient;
  }

  if (window.supabase?.createClient) {
    initializeSupabase();
    return;
  }

  const existingScript = document.querySelector(`script[src="${SDK_URL}"]`);
  const sdkScript = existingScript || document.createElement('script');

  if (!existingScript) {
    sdkScript.src = SDK_URL;
    sdkScript.async = true;
  }

  sdkScript.addEventListener('load', () => {
    try {
      initializeSupabase();
    } catch (error) {
      console.error(error);
      window.dispatchEvent(new CustomEvent('supabase:error', { detail: { error } }));
    }
  }, { once: true });

  sdkScript.addEventListener('error', () => {
    const error = new Error('Unable to download the Supabase JavaScript SDK.');
    console.error(error);
    window.dispatchEvent(new CustomEvent('supabase:error', { detail: { error } }));
  }, { once: true });

  if (!existingScript) {
    document.head.appendChild(sdkScript);
  }
})();
