import { Slot } from "expo-router";
import {
  View,
  Modal,
  AppState,
  AppStateStatus,
  BackHandler,
  Alert,
  Text,
} from "react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Home, MessageCircle, Receipt, Settings, Zap } from "lucide-react-native";
import { BottomDock, type TabItem } from "@/components/clay/shell";
import { useAppState } from "@/lib/app-state";
import { TenantFlowGate, useIsBareTenantRoute, useTenantSelf } from "@/lib/flow-gates";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { inr, formatDate } from "@/lib/format";
import type { OldDueWithPayments } from "@/data/types";
import { ClayButton, ClayCard, ClayInput } from "@/components/clay/clay";

const tabs: TabItem[] = [
  { to: "/tenant", label: "Home", icon: Home, exact: true },
  { to: "/tenant/bills", label: "Bills", icon: Receipt },
  { to: "/tenant/reading", label: "Reading", icon: Zap, center: true },
  { to: "/tenant/messages", label: "Chat", icon: MessageCircle },
  { to: "/tenant/settings", label: "You", icon: Settings },
];

/** Full-screen modal for the tenant to approve/reject proposed old dues, one at a time. */
function OldDuesPopup() {
  const { colors } = useAppState();
  const { user } = useAuth();
  const { building } = useTenantSelf();
  const [dues, setDues] = useState<OldDueWithPayments[]>([]);
  const [index, setIndex] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [showRejectInput, setShowRejectInput] = useState(false);
  const appStateRef = useRef<AppStateStatus | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const due = dues[index];
  const hasDues = dues.length > 0;

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const rows = await db.listMyProposedDues(user.id);
      setDues(rows);
      if (rows.length === 0) {
        setIndex(0);
        setShowRejectInput(false);
      } else if (index >= rows.length) {
        setIndex(rows.length - 1);
      }
      setError(null);
    } catch {
      // Loading failures do not block the app.
    } finally {
      setLoading(false);
    }
  }, [user, index]);

  const advanceOrReload = useCallback(async () => {
    const remaining = dues.slice(index + 1);
    if (remaining.length > 0) {
      setIndex(index + 1);
      setShowRejectInput(false);
      setRejectReason("");
    } else {
      await load();
      setIndex(0);
      setShowRejectInput(false);
      setRejectReason("");
    }
  }, [dues, index, load]);

  const handleApprove = async () => {
    if (!due) return;
    setSaving(true);
    setError(null);
    try {
      await db.respondOldDue({ dueId: due.id, accept: true });
      await advanceOrReload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to approve old due");
      await load();
    } finally {
      setSaving(false);
    }
  };

  const handleReject = async () => {
    if (!due) return;
    const reason = rejectReason.trim();
    if (reason.length < 3) {
      setRejectError("Reason must be at least 3 characters");
      return;
    }
    setRejectError(null);
    setSaving(true);
    setError(null);
    try {
      await db.respondOldDue({ dueId: due.id, accept: false, reason });
      await advanceOrReload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to reject old due");
      await load();
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next: AppStateStatus) => {
      if (appStateRef.current === "background" && next === "active") {
        void load();
      }
      appStateRef.current = next;
    });
    return () => { sub.remove(); };
  }, [load]);

  useEffect(() => {
    intervalRef.current = setInterval(() => void load(), 60000);
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [load]);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => { sub.remove(); };
  }, []);

  if (!hasDues || loading) return null;

  return (
    <Modal visible animationType="fade" transparent onRequestClose={() => {}}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", justifyContent: "center", alignItems: "center" }}>
        <ClayCard style={{ width: "92%", maxWidth: 420, padding: 24 }}>
          <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 20, color: colors.foreground, marginBottom: 16 }}>
            Old Due
          </Text>
          <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 32, color: colors.primary }}>
            {inr(due!.amount)}
          </Text>
          <Text style={{ marginTop: 8, fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
            {due!.description}
          </Text>
          <Text style={{ marginTop: 12, fontFamily: "Nunito_500Medium", color: colors.mutedForeground }}>
            {formatDate(due!.created_at)} · {building?.name ?? ""}
          </Text>

          {error && (
            <Text style={{ color: colors.destructive, marginTop: 12, fontFamily: "Nunito_500Medium" }}>
              {error}
            </Text>
          )}
          {rejectError && (
            <Text style={{ color: colors.destructive, marginTop: 8, fontFamily: "Nunito_500Medium" }}>
              {rejectError}
            </Text>
          )}

          <View style={{ flexDirection: "row", gap: 10, marginTop: 20 }}>
            <ClayButton
              variant="primary"
              size="lg"
              disabled={saving}
              onPress={() => {
                Alert.alert(
                  "Approve old due?",
                  `Are you sure you want to approve ${inr(due!.amount)}?`,
                  [
                    { text: "Cancel", style: "cancel" },
                    { text: "Approve", onPress: handleApprove },
                  ],
                );
              }}
            >
              <Text>Approve</Text>
            </ClayButton>
            <ClayButton
              variant="danger"
              size="lg"
              disabled={saving}
              onPress={() => setShowRejectInput(true)}
            >
              <Text>Reject</Text>
            </ClayButton>
          </View>

          {showRejectInput && (
            <View style={{ marginTop: 12 }}>
              <ClayInput
                label="Reason for rejection"
                value={rejectReason}
                onChangeText={setRejectReason}
                error={rejectError ?? undefined}
              />
              <ClayButton
                variant="danger"
                size="lg"
                disabled={saving || rejectReason.trim().length < 3}
                onPress={handleReject}
              >
                <Text>Confirm Reject</Text>
              </ClayButton>
            </View>
          )}
        </ClayCard>
      </View>
    </Modal>
  );
}

export default function TenantLayout() {
  const { colors } = useAppState();
  const bare = useIsBareTenantRoute();

  return (
    <TenantFlowGate>
      <View style={{ flex: 1, backgroundColor: colors.background, width: "100%", maxWidth: "100%" }}>
        <Slot />
        {bare ? null : <BottomDock items={tabs} />}
        <OldDuesPopup />
      </View>
    </TenantFlowGate>
  );
}
