import { createClient } from "@supabase/supabase-js";
import AsyncStorage from "@react-native-async-storage/async-storage";

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anon) {
  console.warn(
    "[peyren] Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY. Add them to .env",
  );
}

/**
 * Untyped client: hand-written Database interfaces don't satisfy supabase-js
 * GenericTable (`Row extends Record<string, unknown>`). Domain casts live in `@/lib/db`.
 * Regenerate from Supabase CLI when ready for full typed client.
 */
export const supabase = createClient(url ?? "", anon ?? "", {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

/** Clear legacy mock-store keys from Phase-1 local preview. */
export async function clearLegacyMockKeys() {
  const keys = [
    "peyren-mobile-session",
    "peyren-mobile-profiles",
    "peyren-mobile-prefs",
    "peyren-mobile-notifs",
    "peyren-mobile-datastore-v1",
    // Remove the old local phone-verification bypass if present.
    "peyren_phone_soft_skip",
  ];
  await AsyncStorage.multiRemove(keys).catch(() => {});
}
