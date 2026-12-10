import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type { UserProfile } from "@/data/types";
import { clearLegacyMockKeys, supabase } from "@/lib/supabase";

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  loading: true,
  signOut: async () => {},
  refreshProfile: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase.from("user_profiles").select("*").eq("id", userId).maybeSingle();
    if (error) {
      console.warn("[auth] profile fetch", error.message);
      setProfile(null);
      return null;
    }
    const row = (data as UserProfile | null) ?? null;
    setProfile(row);
    return row;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) await fetchProfile(user.id);
  }, [user, fetchProfile]);

  useEffect(() => {
    let cancelled = false;
    clearLegacyMockKeys().catch(() => {});

    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (cancelled) return;
        const session = data.session;
        setUser(session?.user ?? null);
        if (session?.user) await fetchProfile(session.user.id);
      } catch (e) {
        console.warn("[auth] getSession", e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    /**
     * IMPORTANT: never `await` other Supabase calls directly inside this callback.
     * It holds an auth lock and deadlocks sign-in on web/native.
     * Defer profile fetch to the next tick.
     */
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (!session?.user) {
        setProfile(null);
        setLoading(false);
        return;
      }
      const userId = session.user.id;
      setTimeout(() => {
        fetchProfile(userId)
          .catch((e) => console.warn("[auth] deferred profile", e))
          .finally(() => {
            if (!cancelled) setLoading(false);
          });
      }, 0);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [fetchProfile]);

  const signOut = useCallback(async () => {
    await AsyncStorage.removeItem("peyren_phone_soft_skip").catch(() => {});
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
  }, []);

  const value = useMemo(
    () => ({ user, profile, loading, signOut, refreshProfile }),
    [user, profile, loading, signOut, refreshProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
