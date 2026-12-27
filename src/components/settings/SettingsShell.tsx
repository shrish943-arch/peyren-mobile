import React, { useCallback, useState, useRef } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  CreditCard,
  HelpCircle,
  Info,
  Lock,
  LogOut,
  Mail,
  Phone,
  Settings,
  SlidersHorizontal,
  Sparkles,
  User,
} from "lucide-react-native";
import { ClayBadge, ClaySurface } from "@/components/clay/clay";
import { Screen } from "@/components/clay/shell";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AboutSettings,
  BillingSettings,
  NotificationSettings,
  PreferenceSettings,
  ProfileSettings,
  SecuritySettings,
  SupportSettings,
  usePlanBadge,
} from "@/components/settings/sections";
import { formatPhoneDisplay } from "@/lib/format";
import type { UserRole } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import { initials } from "@/lib/theme";
import { unregisterPushToken } from "@/lib/push-notifications";

export type SettingsSection =
  | "profile"
  | "security"
  | "notifications"
  | "preferences"
  | "billing"
  | "support"
  | "about";

const LABELS: Record<SettingsSection, string> = {
  profile: "Profile",
  security: "Account & Security",
  notifications: "Notifications",
  preferences: "Preferences",
  billing: "Billing",
  support: "Help & Support",
  about: "About Peyren",
};

const PRIMARY: {
  key: SettingsSection;
  label: string;
  description: string;
  icon: React.ElementType;
  iconBg: string;
  iconColor: string;
  ownerOnly?: boolean;
}[] = [
  {
    key: "profile",
    label: "Profile",
    description: "View and edit your personal details",
    icon: User,
    iconBg: "#E06B391A",
    iconColor: "#E06B39",
  },
  {
    key: "security",
    label: "Account & Security",
    description: "Change password, manage security",
    icon: Lock,
    iconBg: "#10B9811A",
    iconColor: "#059669",
  },
  {
    key: "notifications",
    label: "Notifications",
    description: "Manage email and push notifications",
    icon: Bell,
    iconBg: "#F59E0B1A",
    iconColor: "#D97706",
  },
  {
    key: "preferences",
    label: "Preferences",
    description: "Customize your app experience",
    icon: SlidersHorizontal,
    iconBg: "#0EA5E91A",
    iconColor: "#0284C7",
  },
  {
    key: "billing",
    label: "Billing",
    description: "Manage subscription and payments",
    icon: CreditCard,
    iconBg: "#E06B391A",
    iconColor: "#E06B39",
    ownerOnly: true,
  },
];

const SECONDARY: {
  key: SettingsSection;
  label: string;
  description: string;
  icon: React.ElementType;
  iconBg: string;
  iconColor: string;
}[] = [
  {
    key: "support",
    label: "Help & Support",
    description: "FAQs, guides and contact support",
    icon: HelpCircle,
    iconBg: "#F43F5E1A",
    iconColor: "#F43F5E",
  },
  {
    key: "about",
    label: "About Peyren",
    description: "Version 0.1.0",
    icon: Info,
    iconBg: "#E06B391A",
    iconColor: "#E06B39",
  },
];

export function SettingsShell({ role }: { role: UserRole }) {
  const router = useRouter();
  const { colors } = useAppState();
  const { profile, signOut } = useAuth();
  const insets = useSafeAreaInsets();
  const [section, setSection] = useState<SettingsSection>("profile");
  const [home, setHome] = useState(true);
  const livePlanBadge = usePlanBadge();
  const planBadge = role === "owner" ? livePlanBadge : null;
  const [refreshing, setRefreshing] = useState(false);

  // Refs for layout measurement
  const rootRef = useRef<View>(null);
  const scrollRef = useRef<ScrollView>(null);
  const headerRef = useRef<View>(null);
  const profileCardRef = useRef<View>(null);
  const primaryGroupRef = useRef<View>(null);
  const secondaryGroupRef = useRef<View>(null);
  const logoutCardRef = useRef<View>(null);
  const footerRef = useRef<View>(null);
  const sectionHeaderRef = useRef<View>(null);
  const sectionScrollRef = useRef<ScrollView>(null);
  const sectionBodyRef = useRef<View>(null);

  const primary = PRIMARY.filter((item) => !item.ownerOnly || role === "owner");
  const phoneDisplay = formatPhoneDisplay(profile?.phone);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    // Settings don't have server data to refresh, but we can trigger a profile reload
    // by navigating back to home which will re-fetch auth state
    setTimeout(() => setRefreshing(false), 500);
  }, []);
  const emailDisplay = profile?.email;
  const displayName = profile?.full_name ?? "Peyren";

  const openSection = (key: SettingsSection) => {
    setSection(key);
    setHome(false);
  };

  const handleLogout = async () => {
    await unregisterPushToken();
    await signOut();
    router.replace("/");
  };

  const sectionContent = (
    <>
      {section === "profile" ? <ProfileSettings /> : null}
      {section === "security" ? <SecuritySettings onSignedOut={() => router.replace("/")} /> : null}
      {section === "notifications" ? <NotificationSettings role={role} /> : null}
      {section === "preferences" ? <PreferenceSettings /> : null}
      {section === "billing" && role === "owner" ? (
        <BillingSettings onOpenPlans={() => router.push("/owner/plans")} />
      ) : null}
      {section === "support" ? <SupportSettings /> : null}
      {section === "about" ? <AboutSettings /> : null}
    </>
  );

  const renderRow = (
    item: {
      key: SettingsSection;
      label: string;
      description: string;
      icon: React.ElementType;
      iconBg: string;
      iconColor: string;
    },
    opts?: { showDivider?: boolean; trailing?: React.ReactNode },
  ) => {
    const Icon = item.icon;
    return (
      <Pressable
        key={item.key}
        onPress={() => openSection(item.key)}
        style={[
          styles.row,
          opts?.showDivider ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null,
        ]}
      >
        <View style={[styles.rowIcon, { backgroundColor: item.iconBg }]}>
          <Icon size={18} color={item.iconColor} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.rowTitle, { color: colors.foreground }]}>{item.label}</Text>
          <Text style={[styles.rowHint, { color: colors.mutedForeground }]} numberOfLines={1}>
            {item.description}
          </Text>
        </View>
        {opts?.trailing}
        <ChevronRight size={18} color={colors.mutedForeground} />
      </Pressable>
    );
  };

  if (!home) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: colors.background }} showsVerticalScrollIndicator={false}>
        <Screen>
          <View ref={rootRef} style={styles.fill}>
            <View ref={sectionHeaderRef} style={[styles.sectionHeader, { backgroundColor: colors.card, borderBottomColor: colors.border, paddingTop: insets.top }]}>
              <Pressable onPress={() => setHome(true)} style={styles.backBtn} accessibilityLabel="Back to settings">
                <ArrowLeft size={20} color={colors.foreground} />
              </Pressable>
              <Text style={[styles.sectionHeaderTitle, { color: colors.foreground }]} numberOfLines={1}>
                {LABELS[section]}
              </Text>
            </View>
            <ScrollView ref={sectionScrollRef} contentContainerStyle={styles.sectionBody} showsVerticalScrollIndicator={false}>
              <View ref={sectionBodyRef}>{sectionContent}</View>
            </ScrollView>
          </View>
        </Screen>
      </ScrollView>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Fixed Header - stays at top below status bar */}
      <View style={[styles.fixedHeader, { paddingTop: insets.top + 34, backgroundColor: colors.background }]}>
        <View style={styles.homeHeader}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.homeTitle, { color: colors.foreground }]}>Settings</Text>
            <Text style={[styles.homeSub, { color: colors.mutedForeground }]}>
              Manage your account and preferences
            </Text>
          </View>
          <View style={styles.settingsGlyphWrap}>
            <View style={[styles.settingsGlyphBg, { backgroundColor: colors.primary + "1A" }]} />
            <Settings size={26} color={colors.primary} strokeWidth={1.75} />
            <Sparkles size={12} color={colors.primary} style={styles.sparkle} />
          </View>
        </View>
      </View>

      {/* Scrollable Content */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            progressBackgroundColor={colors.background}
          />
        }
      >
        <View ref={profileCardRef} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <ClaySurface surface="primary" radius={28} style={styles.avatar}>
              <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 18, color: colors.primaryForeground }}>
                {initials(displayName)}
              </Text>
            </ClaySurface>
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <Text style={[styles.profileName, { color: colors.foreground }]} numberOfLines={1}>
                  {displayName}
                </Text>
                <ClayBadge tone="accent">{role}</ClayBadge>
              </View>
              {emailDisplay ? (
                <View style={styles.metaRow}>
                  <Mail size={12} color={colors.mutedForeground} />
                  <Text style={[styles.rowHint, { color: colors.mutedForeground, flex: 1 }]} numberOfLines={1}>
                    {emailDisplay}
                  </Text>
                </View>
              ) : null}
              {phoneDisplay ? (
                <View style={styles.metaRow}>
                  <Phone size={12} color={colors.mutedForeground} />
                  <Text style={[styles.rowHint, { color: colors.mutedForeground, flex: 1 }]} numberOfLines={1}>
                    {phoneDisplay}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>

        <View ref={primaryGroupRef} style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {primary.map((item, index) =>
            renderRow(item, {
              showDivider: index > 0,
            trailing:
              item.key === "billing" && planBadge ? (
                <View style={styles.planTrail}>
                  <View style={[styles.planPill, { backgroundColor: colors.primary + "1A" }]}>
                    <Text style={{ fontFamily: "Nunito_700Bold", fontSize: 10, color: colors.primary }}>
                      {planBadge.name}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 11, color: colors.mutedForeground }}>
                    {planBadge.price}
                  </Text>
                </View>
              ) : undefined,
          }),
        )}
      </View>

      <View ref={secondaryGroupRef} style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {SECONDARY.map((item, index) => renderRow(item, { showDivider: index > 0 }))}
      </View>

      <View ref={logoutCardRef} style={[styles.logoutCard, { backgroundColor: "#FFF1F2", borderColor: "#FECDD3" }]}>
        <Pressable onPress={handleLogout} style={styles.row}>
          <View style={[styles.rowIcon, { backgroundColor: "#F43F5E1A" }]}>
            <LogOut size={18} color="#E11D48" />
          </View>
          <Text style={[styles.rowTitle, { color: "#E11D48", flex: 1 }]}>Log out</Text>
        </Pressable>
      </View>

      <View ref={footerRef} style={styles.footer}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 6 }}>
          <ClaySurface surface="primary" radius={8} style={{ width: 22, height: 22, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 11, color: colors.primaryForeground }}>P</Text>
          </ClaySurface>
          <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 14, color: colors.foreground }}>Peyren</Text>
        </View>
        <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.mutedForeground }}>
          Property management made simple
        </Text>
      </View>
    </ScrollView>
  </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, width: "100%", maxWidth: "100%" },
  homeBody: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32, width: "100%", maxWidth: "100%" },
  homeHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 20,
    width: "100%",
    maxWidth: "100%",
  },
  homeTitle: { fontFamily: "Baloo2_800ExtraBold", fontSize: 28, lineHeight: 32, flexShrink: 1, minWidth: 0 },
  homeSub: { fontFamily: "Nunito_500Medium", fontSize: 13, marginTop: 6, flexShrink: 1, minWidth: 0 },
  fixedHeader: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 100, // Space for bottom navigation
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  settingsGlyphWrap: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  settingsGlyphBg: {
    ...StyleSheet.absoluteFill,
    borderRadius: 16,
  },
  sparkle: { position: "absolute", top: -2, right: -2 },
  card: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  group: {
    borderWidth: 1,
    borderRadius: 20,
    overflow: "hidden",
    marginBottom: 14,
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  logoutCard: {
    borderWidth: 1,
    borderRadius: 20,
    overflow: "hidden",
    marginBottom: 16,
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  avatar: { width: 56, height: 56, alignItems: "center", justifyContent: "center", flexShrink: 0 },
  profileName: { fontFamily: "Nunito_800ExtraBold", fontSize: 16, flexShrink: 1, minWidth: 0 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6, width: "100%", maxWidth: "100%" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  rowTitle: { fontFamily: "Nunito_700Bold", fontSize: 15, flexShrink: 1, minWidth: 0 },
  rowHint: { fontFamily: "Nunito_500Medium", fontSize: 12, marginTop: 2, flexShrink: 1, minWidth: 0 },
  planTrail: { alignItems: "flex-end", marginRight: 4, gap: 2, flexShrink: 0 },
  planPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  footer: { alignItems: "center", paddingTop: 8, paddingBottom: 8, width: "100%", maxWidth: "100%" },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  backBtn: { padding: 10, borderRadius: 12, flexShrink: 0 },
  sectionHeaderTitle: {
    flex: 1,
    fontFamily: "Nunito_800ExtraBold",
    fontSize: 16,
    paddingRight: 10,
    minWidth: 0,
  },
  sectionBody: { padding: 16, paddingBottom: 40, width: "100%", maxWidth: "100%", boxSizing: "border-box" },
});
