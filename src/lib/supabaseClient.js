import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.REACT_APP_SUPABASE_URL;
const supabaseAnonKey = process.env.REACT_APP_SUPABASE_ANON_KEY;

// True once REACT_APP_SUPABASE_URL / REACT_APP_SUPABASE_ANON_KEY are set (see .env.example).
// Everything that touches Supabase in this app checks this first and falls back to the
// previous localStorage/BroadcastChannel behavior when it's false, so the app keeps working
// before a Supabase project has been wired up.
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

let anonSessionPromise = null;

// Every browser needs its own silent, unique identity for Row Level Security to scope
// compiler history / favorites to "just this browser" without a login screen. Supabase's
// Anonymous Sign-In gives each browser a real auth.uid() (persisted by the client library
// across reloads) with no credentials involved. Requires "Allow anonymous sign-ins" to be
// turned on in the Supabase project's Authentication settings — see supabase/schema.sql.
export function ensureAnonSession() {
  if (!isSupabaseConfigured) return Promise.resolve(null);

  if (!anonSessionPromise) {
    anonSessionPromise = supabase.auth.getSession().then(async ({ data }) => {
      if (data.session) return data.session;
      const { data: signInData, error } = await supabase.auth.signInAnonymously();
      if (error) {
        console.warn('[supabase] anonymous sign-in failed — is it enabled in the project?', error.message);
        return null;
      }
      return signInData.session;
    });
  }

  return anonSessionPromise;
}
