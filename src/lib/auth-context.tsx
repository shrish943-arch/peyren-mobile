import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type { UserProfile } from "@/data/types";
import { clearLegacyMockKeys, supabase } from "@/lib/supabase";
import { readableError, withTimeout } from "@/lib/async";

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  loading: true,
  error: null,
  retry: () => {},
  signOut: async () => {},
  refreshProfile: async () => null,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryVersion, setRetryVersion] = useState(0);

  const fetchProfile = useCallback(async (userId: string) => {
    const { data, error: profileError } = await withTimeout(
      supabase.from("user_profiles").select("*").eq("id", userId).maybeSingle(),
      10000,
      "Profile loading",
    );
    if (profileError) throw profileError;
    const row = (data as UserProfile | null) ?? null;
    setProfile(row);
    return row;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user) return null;
    return fetchProfile(user.id);
  }, [user, fetchProfile]);

  useEffect(() => {
    let cancelled = false;
    clearLegacyMockKeys().catch(() => {});
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const { data, error: sessionError } = await withTimeout(
          supabase.auth.getSession(),
          8000,
          "Session restore",
        );
        if (sessionError) throw sessionError;
        if (cancelled) return;
        const session = data.session;
        setUser(session?.user ?? null);
        if (session?.user) await fetchProfile(session.user.id);
      } catch (e) {
        if (__DEV__) console.warn("[auth] startup", e);
        if (!cancelled) setError(readableError(e, "Could not restore your session. Please try again."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    /** Defer Supabase profile queries so the auth callback never holds its lock. */
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "INITIAL_SESSION") return;
      setUser(session?.user ?? null);
      if (!session?.user) {
        setProfile(null);
        setError(null);
        setLoading(false);
        return;
      }
      if (event === "TOKEN_REFRESHED") return;

      const userId = session.user.id;
      setTimeout(() => {
        fetchProfile(userId)
          .catch((e) => {
            if (__DEV__) console.warn("[auth] deferred profile", e);
            if (!cancelled) setError(readableError(e, "Could not load your profile."));
          })
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
      }, 0);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [fetchProfile, retryVersion]);

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setRetryVersion((version) => version + 1);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await withTimeout(supabase.auth.signOut(), 8000, "Sign out");
    } finally {
      setUser(null);
      setProfile(null);
      setError(null);
    }
  }, []);

  const value = useMemo(
    () => ({ user, profile, loading, error, retry, signOut, refreshProfile }),
    [user, profile, loading, error, retry, signOut, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
