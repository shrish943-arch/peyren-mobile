import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Redirect, usePathname } from "expo-router";
import type { Building, Flat, Tenant } from "@/data/types";
import { useAuth } from "@/lib/auth-context";
import { useAppState } from "@/lib/app-state";
import * as db from "@/lib/db";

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

  const refresh = useCallback(async () => {
    if (!user) {
      setReady(true);
      return;
    }
    try {
      const join = await db.pendingJoinForAuth(user.id);
      setPending(Boolean(join));
      const tenant = await db.getActiveTenantForAuth(user.id);
      const flatId = tenant?.flat_id ?? null;
      setHasFlat(Boolean(flatId));
      if (flatId) {
        // Match web: any meter row for this flat/user counts as past onboarding start
        const any = await db.hasAnyReadingForFlat(flatId, user.id);
        const initial = await db.hasInitialReading(flatId);
        setHasReading(any || initial);
      } else {
        setHasReading(false);
      }
    } catch (e) {
      console.warn("[TenantFlowGate]", e);
    } finally {
      setReady(true);
    }
  }, [user]);

  useEffect(() => {
    setReady(false);
    refresh();
  }, [refresh, pathname]);

  if (loading || !ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!user) return <Redirect href={{ pathname: "/auth", params: { mode: "login" } }} />;
  if (profile && profile.role !== "tenant") return <Redirect href="/owner" />;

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

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!user) {
        if (!cancelled) setReady(true);
        return;
      }
      try {
        const buildings = await db.listOwnerBuildings(user.id);
        if (!cancelled) setHasBuildings(buildings.length > 0);
      } catch (e) {
        console.warn("[OwnerFlowGate]", e);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, pathname]);

  if (loading || !ready) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!user) return <Redirect href={{ pathname: "/auth", params: { mode: "login" } }} />;
  if (profile && profile.role !== "owner") return <Redirect href="/tenant" />;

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
    try {
      const t = await db.getActiveTenantForAuth(user.id);
      setTenant(t);
      if (t?.flat_id) {
        const [f, b] = await Promise.all([db.getFlat(t.flat_id), db.buildingOfFlat(t.flat_id)]);
        setFlat(f);
        setBuilding(b);
      } else {
        setFlat(null);
        setBuilding(null);
      }
    } catch (e) {
      console.warn("[useTenantSelf]", e);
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
    refresh: () => setVersion((v) => v + 1),
  };
}
