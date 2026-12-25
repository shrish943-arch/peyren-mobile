import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ArrowLeft, Check, Sparkles } from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayCard, ClaySurface, IconWell } from "@/components/clay/clay";
import { Screen } from "@/components/clay/shell";
import type { Plan, SubscriptionWithPlan } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { inr, planFeatureList } from "@/lib/format";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export default function PlansScreen() {
  const router = useRouter();
  const { colors } = useAppState();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionWithPlan | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [p, sub] = await Promise.all([db.listActivePlans(), db.currentSubscription(user.id)]);
      setPlans(p);
      setSubscription(sub);
    } catch (e) {
      if (__DEV__) console.warn(e);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const currentPlanId = subscription?.plan_id ?? subscription?.plan?.id;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingTop: insets.top + 8, paddingHorizontal: 20, paddingBottom: 12 }}>
        <Pressable onPress={() => router.back()}>
          <IconWell>
            <ArrowLeft size={18} color={colors.mutedForeground} />
          </IconWell>
        </Pressable>
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>Plans</Text>
      </View>
      <Screen>
        <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 26, color: colors.foreground }}>Your plan</Text>
        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 14, color: colors.mutedForeground }}>
          {subscription?.current_period_end
            ? `Renews ${new Date(subscription.current_period_end).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}`
            : "Manage subscription on the web"}
        </Text>
        {plans.map((plan) => {
          const isCurrent = plan.id === currentPlanId;
          const features = planFeatureList(plan.features);
          return (
            <ClayCard key={plan.id} style={isCurrent ? { borderWidth: 2, borderColor: colors.primary } : undefined}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 18, color: colors.foreground }}>{plan.name}</Text>
                    {isCurrent ? <ClayBadge tone="success">current</ClayBadge> : null}
                    {plan.slug === "growth" ? <ClayBadge tone="accent">popular</ClayBadge> : null}
                  </View>
                  <Text style={{ marginTop: 4, fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground }}>{plan.description}</Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 20, color: colors.foreground }}>
                    {plan.price === 0 ? "Free" : inr(plan.price)}
                  </Text>
                  <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.mutedForeground }}>
                    /{String(plan.billing_interval).replace("ly", "")}
                  </Text>
                </View>
              </View>
              <View style={{ marginTop: 16, gap: 8 }}>
                {features.map((f) => (
                  <View key={f} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <ClaySurface surface="inset" radius={12} style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }}>
                      <Check size={12} color={colors.primary} />
                    </ClaySurface>
                    <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.foreground }}>{f}</Text>
                  </View>
                ))}
              </View>
            </ClayCard>
          );
        })}
        <ClayButton
          variant="primary"
          size="lg"
          onPress={() => Alert.alert("Manage on web", "Plan changes and Razorpay billing are managed on the Peyren web app.")}
        >
          <Sparkles size={18} color={colors.primaryForeground} />
          <BtnLabel color={colors.primaryForeground}>Manage on web</BtnLabel>
        </ClayButton>
        <ClayButton
          size="lg"
          onPress={async () => {
            if (!user) return;
            try {
              const buildings = await db.listOwnerBuildings(user.id);
              router.replace(buildings.length === 0 ? "/owner/onboarding" : "/owner");
            } catch {
              router.replace("/owner");
            }
          }}
        >
          <BtnLabel>Continue to app</BtnLabel>
        </ClayButton>
      </Screen>
    </ScrollView>
  );
}
