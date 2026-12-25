import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { CheckCircle, Clock, Hourglass, LogOut, RefreshCw, XCircle } from "lucide-react-native";
import { BtnLabel, ClayButton, ClayCard, ClaySurface } from "@/components/clay/clay";
import { Screen, TopBar } from "@/components/clay/shell";
import type { Building, JoinRequest } from "@/data/types";
import { formatBuildingAddressInline } from "@/lib/address-utils";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";

/** Mirrors web /tenant-dashboard/awaiting */
export default function AwaitingScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const { user, signOut } = useAuth();
  const [request, setRequest] = useState<JoinRequest | null>(null);
  const [building, setBuilding] = useState<Building | null>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const pending = await db.pendingJoinForAuth(user.id);
      const latest = pending ?? (await db.latestJoinForAuth(user.id));
      setRequest(latest);
      if (latest) {
        setBuilding(await db.getBuilding(latest.building_id));
      } else {
        setBuilding(null);
      }
    } catch (e) {
      if (__DEV__) console.warn(e);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const checkStatus = async () => {
    if (!user) return;
    setChecking(true);
    try {
      const pending = await db.pendingJoinForAuth(user.id);
      const row = pending ?? (await db.latestJoinForAuth(user.id));
      setRequest(row);
      if (row) setBuilding(await db.getBuilding(row.building_id));

      if (!row) {
        Alert.alert("No request", "No join request found yet.");
        return;
      }
      if (row.status === "approved") {
        // Match web: go to tenant home; flow gate sends to onboarding if needed.
        router.replace("/tenant");
        return;
      }
      if (row.status === "rejected") {
        Alert.alert("Request declined", "Your request was not approved. You can search for another building.");
        return;
      }
      Alert.alert("Still pending", "The owner still needs to approve your request.");
    } catch (e) {
      Alert.alert("Could not refresh", e instanceof Error ? e.message : "Try again");
    } finally {
      setChecking(false);
    }
  };

  const status = request?.status ?? "pending";

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
      <TopBar title="Awaiting approval" subtitle="Join request status" />
      <Screen>
        <ClayCard style={{ alignItems: "center", paddingVertical: 40, gap: 8 }}>
          <ClaySurface surface="primary" radius={28} style={{ width: 88, height: 88, alignItems: "center", justifyContent: "center" }}>
            {status === "approved" ? (
              <CheckCircle size={34} color={colors.primaryForeground} />
            ) : status === "rejected" ? (
              <XCircle size={34} color={colors.primaryForeground} />
            ) : (
              <Hourglass size={34} color={colors.primaryForeground} />
            )}
          </ClaySurface>
          <Text style={{ marginTop: 16, fontFamily: "Baloo2_800ExtraBold", fontSize: 24, color: colors.foreground }}>
            {status === "approved" ? "You're approved" : status === "rejected" ? "Request declined" : "Waiting for owner"}
          </Text>
          <Text style={{ textAlign: "center", fontFamily: "Nunito_500Medium", fontSize: 14, color: colors.mutedForeground, maxWidth: 280 }}>
            {status === "pending" && "Your join request is being reviewed by the property owner."}
            {status === "approved" && "Head to your dashboard to finish meter onboarding if needed."}
            {status === "rejected" && "Your request was not approved. You can search for another building."}
            {!request && "No join request found yet."}
          </Text>
          <ClaySurface surface="inset" radius={999} style={{ marginTop: 12, paddingHorizontal: 14, paddingVertical: 8, flexDirection: "row", gap: 8, alignItems: "center" }}>
            <Clock size={14} color={colors.mutedForeground} />
            <Text style={{ fontFamily: "Nunito_700Bold", fontSize: 12, color: colors.mutedForeground }}>
              {status === "pending" ? "Pending · awaiting owner" : status}
            </Text>
          </ClaySurface>
        </ClayCard>

        {building ? (
          <ClayCard style={{ gap: 8 }}>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", color: colors.foreground }}>{building.name}</Text>
            <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>
              {formatBuildingAddressInline(building)}
            </Text>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 12, color: colors.primary }}>Code {building.building_code}</Text>
          </ClayCard>
        ) : null}

        {status === "pending" ? (
          <ClayButton size="lg" disabled={checking} onPress={checkStatus}>
            <RefreshCw size={16} color={colors.foreground} />
            <BtnLabel>{checking ? "Checking…" : "Check status"}</BtnLabel>
          </ClayButton>
        ) : null}

        {status === "approved" ? (
          <ClayButton variant="primary" size="lg" onPress={() => router.replace("/tenant")}>
            <CheckCircle size={16} color={colors.primaryForeground} />
            <BtnLabel color={colors.primaryForeground}>Go to dashboard</BtnLabel>
          </ClayButton>
        ) : null}

        {status === "rejected" || !request ? (
          <ClayButton variant="primary" size="lg" onPress={() => router.replace("/tenant/search")}>
            <BtnLabel color={colors.primaryForeground}>Search another building</BtnLabel>
          </ClayButton>
        ) : null}

        <ClayButton
          variant="ghost"
          size="lg"
          onPress={async () => {
            await signOut();
            router.replace("/");
          }}
        >
          <LogOut size={16} color={colors.mutedForeground} />
          <BtnLabel color={colors.mutedForeground}>Sign out</BtnLabel>
        </ClayButton>
      </Screen>
    </ScrollView>
  );
}
