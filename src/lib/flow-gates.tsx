import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Redirect, usePathname } from "expo-router";
import type { Building, Flat, Tenant } from "@/data/types";
import { useAuth } from "@/lib/auth-context";
import { useAppState } from "@/lib/app-state";
import * as db from "@/lib/db";
import { readableError, withTimeout } from "@/lib/async";

const TENANT_BARE = ["/tenant/search", "/tenant/join", "/tenant/awaiting", "/tenant/onboarding"];
const OWNER_BARE = ["/owner/onboarding", "/owner/plans"];

export function TenantFlowGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, profile, loading } = useAuth();
  const { colors } = useAppState();
  const [ready, setReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [hasFlat, setHasFlat] = useState(false);
  const [hasReading, setHasReading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const previousPath = useRef<string | null>(null);
  const previousUser = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    setLoadError(null);
    if (!user) {
      setReady(true);
      return;
    }
    try {
      const [join, tenant] = await withTimeout(
        Promise.all([db.pendingJoinForAuth(user.id), db.getActiveTenantForAuth(user.id)]),
        12000,
        "Tenant setup",
      );
      setPending(Boolean(join));
      const tenancy = tenant ? await db.getActiveTenancyForTenant(tenant.id) : null;
      const tenancyId = tenancy?.id ?? null;
      setHasFlat(Boolean(tenancyId));
      if (tenancyId) {
        const [any, initial] = await withTimeout(
          Promise.all([db.hasAnyReadingForTenancy(tenancyId), db.hasInitialReadingForTenancy(tenancyId)]),
          12000,
          "Meter history",
        );
        setHasReading(any || initial);
      } else {
        setHasReading(false);
      }
    } catch (e) {
      if (__DEV__) console.warn("[TenantFlowGate]", e);
      setLoadError(readableError(e, "Could not load your tenant details."));
    } finally {
      setReady(true);
    }
  }, [user]);

  useEffect(() => {
    const previous = previousPath.current;
    const userId = user?.id ?? null;
    const needsFreshState =
      previousUser.current !== userId ||
      previous === null ||
      TENANT_BARE.includes(pathname) ||
      (previous ? TENANT_BARE.includes(previous) : false);

    // Normal tab navigation refreshes in the background without blanking the screen.
    if (needsFreshState) setReady(false);
    previousPath.current = pathname;
    previousUser.current = userId;
    void refresh();
  }, [refresh, pathname]);

  if (loading || !ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (loadError) {
    return <TenantLoadError message={loadError} onRetry={() => { setReady(false); void refresh(); }} />;
  }

  if (!user) return <Redirect href={{ pathname: "/auth", params: { mode: "login" } }} />;
  if (profile && profile.role !== "tenant") return <Redirect href="/owner" />;
  if (profile && (!profile.phone_verified || !profile.phone)) return <Redirect href="/verify-phone" />;

  if (pending) {
    if (pathname !== "/tenant/awaiting") return <Redirect href="/tenant/awaiting" />;
    return <>{children}</>;
  }

  if (!hasFlat) {
    if (pathname !== "/tenant/search" && pathname !== "/tenant/join") {
      return <Redirect href="/tenant/search" />;
    }
    return <>{children}</>;
  }

  if (!hasReading) {
    if (pathname !== "/tenant/onboarding") return <Redirect href="/tenant/onboarding" />;
    return <>{children}</>;
  }

  if (TENANT_BARE.includes(pathname)) return <Redirect href="/tenant" />;
  return <>{children}</>;
}

export function OwnerFlowGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, profile, loading } = useAuth();
  const { colors } = useAppState();
  const [ready, setReady] = useState(false);
  const [hasBuildings, setHasBuildings] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryVersion, setRetryVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!user) {
        if (!cancelled) setReady(true);
        return;
      }
      try {
        setLoadError(null);
        const buildings = await withTimeout(db.listOwnerBuildings(user.id), 12000, "Owner setup");
        if (!cancelled) setHasBuildings(buildings.length > 0);
      } catch (e) {
        if (__DEV__) console.warn("[OwnerFlowGate]", e);
        if (!cancelled) setLoadError(readableError(e, "Could not load your buildings."));
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, pathname, retryVersion]);

  if (loading || !ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (loadError) {
    return (
      <TenantLoadError
        title="Could not open owner page"
        message={loadError}
        onRetry={() => { setReady(false); setRetryVersion((version) => version + 1); }}
      />
    );
  }

  if (!user) return <Redirect href={{ pathname: "/auth", params: { mode: "login" } }} />;
  if (profile && profile.role !== "owner") return <Redirect href="/tenant" />;
  if (profile && (!profile.phone_verified || !profile.phone)) return <Redirect href="/verify-phone" />;

  if (!hasBuildings && pathname !== "/owner/onboarding" && pathname !== "/owner/plans") {
    return <Redirect href="/owner/onboarding" />;
  }
  if (hasBuildings && OWNER_BARE.includes(pathname)) {
    // Plans stays reachable after onboarding; only bounce Add Building wizard.
    if (pathname === "/owner/onboarding") return <Redirect href="/owner" />;
  }

  return <>{children}</>;
}

export function useIsBareTenantRoute() {
  const pathname = usePathname();
  return TENANT_BARE.includes(pathname);
}

export function useIsBareOwnerRoute() {
  const pathname = usePathname();
  return OWNER_BARE.includes(pathname);
}

/** Active tenant + flat + building for the signed-in auth user. */
export function useTenantSelf() {
  const { user, profile } = useAuth();
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [flat, setFlat] = useState<Flat | null>(null);
  const [building, setBuilding] = useState<Building | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const refresh = useCallback(async () => {
    if (!user) {
      setTenant(null);
      setFlat(null);
      setBuilding(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const t = await withTimeout(db.getActiveTenantForAuth(user.id), 12000, "Flat lookup");
      setTenant(t);
      if (t?.flat_id) {
        const [f, b] = await withTimeout(
          Promise.all([db.getFlat(t.flat_id), db.buildingOfFlat(t.flat_id)]),
          12000,
          "Building details",
        );
        setFlat(f);
        setBuilding(b);
      } else {
        setFlat(null);
        setBuilding(null);
      }
    } catch (e) {
      if (__DEV__) console.warn("[useTenantSelf]", e);
      setLoadError(readableError(e, "Could not load your flat details."));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh, version]);

  return {
    user,
    profile,
    tenant,
    flat,
    building,
    loading,
    loadError,
    refresh: () => setVersion((v) => v + 1),
  };
}

function TenantLoadError({ title = "Could not open tenant page", message, onRetry }: { title?: string; message: string; onRetry: () => void }) {
  const { colors } = useAppState();
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 14, backgroundColor: colors.background }}>
      <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 22, textAlign: "center", color: colors.foreground }}>
        {title}
      </Text>
      <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, lineHeight: 20, textAlign: "center", color: colors.mutedForeground }}>
        {message}
      </Text>
      <Pressable onPress={onRetry} style={{ backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: 24, paddingVertical: 13 }}>
        <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.primaryForeground }}>Try again</Text>
      </Pressable>
    </View>
  );
}

