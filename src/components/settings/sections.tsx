import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  AlertTriangle,
  BookOpen,
  Bug,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  Lock,
  LogOut,
  Mail,
  Moon,
  Phone,
  Save,
  Shield,
  Sun,
} from "lucide-react-native";
import { BtnLabel, ClayBadge, ClayButton, ClayInput, ClaySurface } from "@/components/clay/clay";
import { ChoiceChip, FieldLabel, HelpLinkRow, SettingsCard, ToggleRow } from "@/components/settings/ui";
import type { Plan, PlanLimits, SubscriptionWithPlan, UserRole } from "@/data/types";
import { useAppState } from "@/lib/app-state";
import { useAuth } from "@/lib/auth-context";
import * as db from "@/lib/db";
import { formatPhoneDisplay, inr, planFeatureList } from "@/lib/format";
import { initials } from "@/lib/theme";

const NOTIF_KEY = "peyren-mobile-notif-prefs";
const USER_PREFS_KEY = "peyren-mobile-user-prefs";

type NotifPrefs = {
  email_notifications: boolean;
  push_notifications: boolean;
  whatsapp_notifications: boolean;
  rent_due_reminders: boolean;
  payment_confirmations: boolean;
  maintenance_updates: boolean;
  tenant_joined: boolean;
  app_updates: boolean;
};

type UserPrefsLocal = {
  language: string;
  date_format: string;
  time_format: string;
  currency: string;
  time_zone: string;
};

const DEFAULT_NOTIFS: NotifPrefs = {
  email_notifications: true,
  push_notifications: true,
  whatsapp_notifications: false,
  rent_due_reminders: true,
  payment_confirmations: true,
  maintenance_updates: true,
  tenant_joined: true,
  app_updates: true,
};

const DEFAULT_USER_PREFS: UserPrefsLocal = {
  language: "en",
  date_format: "DD/MM/YYYY",
  time_format: "12h",
  currency: "INR",
  time_zone: "Asia/Kolkata",
};

function formatInr(amount: number) {
  return inr(amount);
}

function formatDate(iso?: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function asLimits(limits: Plan["limits"]): PlanLimits {
  const l = (limits ?? {}) as Record<string, number>;
  return {
    buildings: l.buildings ?? 0,
    flats: l.flats ?? 0,
    tenants: l.tenants ?? 0,
  };
}

export function ProfileSettings() {
  const { colors } = useAppState();
  const { profile, user, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [newEmail, setNewEmail] = useState("");
  const [emailStep, setEmailStep] = useState<"idle" | "otp">("idle");
  const [emailOtp, setEmailOtp] = useState("");

  useEffect(() => {
    setFullName(profile?.full_name ?? "");
  }, [profile?.full_name]);

  if (!profile || !user) {
    return (
      <Text style={[styles.hint, { color: colors.mutedForeground }]}>Sign in to edit your profile.</Text>
    );
  }

  return (
    <View>
      <View style={{ marginBottom: 18 }}>
        <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Profile Photo</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16, marginTop: 12 }}>
          <ClaySurface surface="primary" radius={40} style={styles.avatarLg}>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 22, color: colors.primaryForeground }}>
              {initials(fullName || profile.full_name)}
            </Text>
          </ClaySurface>
          <View style={{ flex: 1 }}>
            <ClayButton onPress={() => Alert.alert("Coming soon", "Photo upload will connect to storage in a later phase.")}>
              <Camera size={14} color={colors.foreground} />
              <BtnLabel>Change Photo</BtnLabel>
            </ClayButton>
            <Text style={[styles.hint, { color: colors.mutedForeground, marginTop: 8 }]}>JPG, PNG up to 5 MB</Text>
          </View>
        </View>
      </View>

      <SettingsCard title="Full Name">
        <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-end" }}>
          <View style={{ flex: 1 }}>
            <ClayInput value={fullName} onChangeText={setFullName} placeholder="Your full name" />
          </View>
          <ClayButton
            onPress={async () => {
              if (!fullName.trim()) return;
              try {
                await db.updateProfileFields(user.id, { full_name: fullName.trim() });
                await refreshProfile();
                Alert.alert("Saved", "Name updated");
              } catch (e) {
                Alert.alert("Save failed", e instanceof Error ? e.message : "Try again");
              }
            }}
          >
            <Save size={14} color={colors.foreground} />
            <BtnLabel>Save</BtnLabel>
          </ClayButton>
        </View>
      </SettingsCard>

      <SettingsCard title="Email Address" subtitle={`Current: ${profile.email ?? "—"}`}>
        {emailStep === "idle" ? (
          <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-end" }}>
            <View style={{ flex: 1 }}>
              <ClayInput
                value={newEmail}
                onChangeText={setNewEmail}
                placeholder="New email"
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>
            <ClayButton
              onPress={() => {
                if (!newEmail.includes("@")) {
                  Alert.alert("Invalid", "Enter a valid email");
                  return;
                }
                setEmailStep("otp");
              }}
            >
              <BtnLabel>Change</BtnLabel>
            </ClayButton>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <ClayInput
              label="Confirm code"
              value={emailOtp}
              onChangeText={setEmailOtp}
              placeholder="Enter confirmation"
              keyboardType="number-pad"
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <ClayButton
                onPress={async () => {
                  try {
                    await db.updateProfileFields(user.id, { email: newEmail.trim() });
                    await refreshProfile();
                    setEmailStep("idle");
                    setNewEmail("");
                    setEmailOtp("");
                    Alert.alert("Saved", "Email updated");
                  } catch (e) {
                    Alert.alert("Save failed", e instanceof Error ? e.message : "Try again");
                  }
                }}
              >
                <BtnLabel>Confirm</BtnLabel>
              </ClayButton>
              <ClayButton
                variant="ghost"
                onPress={() => {
                  setEmailStep("idle");
                  setEmailOtp("");
                }}
              >
                <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 12, color: colors.mutedForeground }}>← Cancel</Text>
              </ClayButton>
            </View>
          </View>
        )}
      </SettingsCard>

      <SettingsCard title="Phone Number" subtitle={`Current: ${formatPhoneDisplay(profile.phone) ?? "Not set"}`}>
        <ClayButton
          onPress={() =>
            Alert.alert("Verify on web", "Phone changes require MSG91 OTP verification. Please update and verify your phone on the Peyren web app.")
          }
        >
          <Phone size={14} color={colors.foreground} />
          <BtnLabel>Change Phone Number</BtnLabel>
        </ClayButton>
      </SettingsCard>

      <SettingsCard title="Account Type">
        <ClayBadge tone="accent">{profile.role}</ClayBadge>
      </SettingsCard>
    </View>
  );
}

export function SecuritySettings({ onSignedOut }: { onSignedOut: () => void }) {
  const { colors } = useAppState();
  const { signOut } = useAuth();
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [currentPwd, setCurrentPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [deleteStep, setDeleteStep] = useState<"idle" | "confirm">("idle");
  const [deleteInput, setDeleteInput] = useState("");

  const pwdField = (
    label: string,
    value: string,
    setValue: (v: string) => void,
    show: boolean,
    setShow: (v: boolean) => void,
    placeholder: string,
  ) => (
    <View style={{ marginBottom: 12 }}>
      <FieldLabel>{label}</FieldLabel>
      <View style={{ position: "relative" }}>
        <ClayInput value={value} onChangeText={setValue} placeholder={placeholder} secureTextEntry={!show} />
        <Pressable onPress={() => setShow(!show)} style={{ position: "absolute", right: 14, top: 14 }}>
          {show ? <EyeOff size={15} color={colors.mutedForeground} /> : <Eye size={15} color={colors.mutedForeground} />}
        </Pressable>
      </View>
    </View>
  );

  return (
    <View>
      <SettingsCard title="Change Password">
        {pwdField("Current password", currentPwd, setCurrentPwd, showCurrent, setShowCurrent, "Enter current password")}
        {pwdField("New password", newPwd, setNewPwd, showNew, setShowNew, "Min. 8 characters")}
        {pwdField("Confirm new password", confirmPwd, setConfirmPwd, showConfirm, setShowConfirm, "Repeat new password")}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <Pressable
            onPress={() => Alert.alert("Reset", "Use the web app or “Forgot password” on the login screen to reset.")}
            style={{ flex: 1 }}
          >
            <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 11, color: colors.primary }}>
              Forgot current password?
            </Text>
          </Pressable>
          <ClayButton
            onPress={() => {
              if (!currentPwd || newPwd.length < 8) {
                Alert.alert("Check fields", "Enter current password and a new password of at least 8 characters.");
                return;
              }
              if (newPwd !== confirmPwd) {
                Alert.alert("Mismatch", "Passwords do not match.");
                return;
              }
              Alert.alert("Manage on web", "Password changes are managed via Supabase Auth on the web for now.");
            }}
          >
            <Lock size={14} color={colors.foreground} />
            <BtnLabel>Update</BtnLabel>
          </ClayButton>
        </View>
      </SettingsCard>

      <SettingsCard title="Active Sessions" subtitle="Signs you out from this device.">
        <ClayButton
          onPress={async () => {
            await signOut();
            onSignedOut();
            Alert.alert("Signed out", "You have been signed out");
          }}
        >
          <LogOut size={14} color={colors.foreground} />
          <BtnLabel>Sign out</BtnLabel>
        </ClayButton>
      </SettingsCard>

      <SettingsCard
        danger
        title="Danger Zone"
        subtitle="Deactivating your account removes your access but preserves property records."
      >
        {deleteStep === "idle" ? (
          <ClayButton variant="danger" onPress={() => setDeleteStep("confirm")}>
            <BtnLabel color={colors.destructive}>Deactivate my account</BtnLabel>
          </ClayButton>
        ) : (
          <View style={{ gap: 10 }}>
            <Text style={[styles.hint, { color: colors.foreground }]}>
              Type <Text style={{ fontFamily: "Nunito_800ExtraBold" }}>DELETE</Text> to confirm
            </Text>
            <ClayInput value={deleteInput} onChangeText={setDeleteInput} placeholder="DELETE" autoCapitalize="characters" />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <ClayButton
                variant="danger"
                onPress={async () => {
                  if (deleteInput !== "DELETE") return;
                  await signOut();
                  onSignedOut();
                  Alert.alert("Signed out", "Contact support on web to fully deactivate.");
                }}
              >
                <AlertTriangle size={14} color={colors.destructive} />
                <BtnLabel color={colors.destructive}>Confirm</BtnLabel>
              </ClayButton>
              <ClayButton
                variant="ghost"
                onPress={() => {
                  setDeleteStep("idle");
                  setDeleteInput("");
                }}
              >
                <BtnLabel color={colors.mutedForeground}>Cancel</BtnLabel>
              </ClayButton>
            </View>
          </View>
        )}
      </SettingsCard>
    </View>
  );
}

export function NotificationSettings({ role }: { role: UserRole }) {
  const [notifPrefs, setNotifPrefs] = useState<NotifPrefs>(DEFAULT_NOTIFS);

  useEffect(() => {
    AsyncStorage.getItem(NOTIF_KEY)
      .then((raw) => {
        if (!raw) return;
        try {
          setNotifPrefs({ ...DEFAULT_NOTIFS, ...JSON.parse(raw) });
        } catch {
          /* ignore */
        }
      })
      .catch(() => {});
  }, []);

  const toggle = (key: keyof NotifPrefs) => (v: boolean) => {
    setNotifPrefs((prev) => {
      const next = { ...prev, [key]: v };
      AsyncStorage.setItem(NOTIF_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  return (
    <View>
      <SettingsCard title="Channels" subtitle="Choose how you want to receive notifications">
        <ToggleRow label="Email Notifications" description="Receive updates and alerts via email" checked={notifPrefs.email_notifications} onChange={toggle("email_notifications")} />
        <ToggleRow label="In-App Alerts" description="See notifications inside the app" checked={notifPrefs.push_notifications} onChange={toggle("push_notifications")} />
        <ToggleRow label="WhatsApp Notifications" description="Get critical updates on WhatsApp" checked={notifPrefs.whatsapp_notifications} onChange={toggle("whatsapp_notifications")} />
      </SettingsCard>

      <SettingsCard title="Reminders" subtitle="Automated reminders for important events">
        <ToggleRow label="Rent Due Reminders" description="Notified before rent payment is due" checked={notifPrefs.rent_due_reminders} onChange={toggle("rent_due_reminders")} />
        <ToggleRow label="Payment Confirmations" description="Alert when a payment is received or made" checked={notifPrefs.payment_confirmations} onChange={toggle("payment_confirmations")} />
        <ToggleRow label="Maintenance Updates" description="Status changes on maintenance requests" checked={notifPrefs.maintenance_updates} onChange={toggle("maintenance_updates")} />
        {role === "owner" ? (
          <ToggleRow label="Tenant Joined" description="When a new tenant joins your property" checked={notifPrefs.tenant_joined} onChange={toggle("tenant_joined")} />
        ) : null}
      </SettingsCard>

      <SettingsCard title="System" subtitle="Platform and product updates">
        <ToggleRow label="App Updates" description="News about new features and improvements" checked={notifPrefs.app_updates} onChange={toggle("app_updates")} />
      </SettingsCard>
    </View>
  );
}

const LANGUAGES = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi (हिंदी)" },
  { value: "mr", label: "Marathi (मराठी)" },
  { value: "gu", label: "Gujarati (ગુજરાતી)" },
  { value: "ta", label: "Tamil (தமிழ்)" },
  { value: "te", label: "Telugu (తెలుగు)" },
];

const CURRENCIES = [
  { value: "INR", label: "₹ Indian Rupee" },
  { value: "USD", label: "$ US Dollar" },
  { value: "EUR", label: "€ Euro" },
  { value: "GBP", label: "£ British Pound" },
  { value: "AED", label: "د.إ UAE Dirham" },
];

const TIME_ZONES = [
  { value: "Asia/Kolkata", label: "IST — India (UTC+5:30)" },
  { value: "Asia/Dubai", label: "GST — Gulf (UTC+4)" },
  { value: "Europe/London", label: "GMT — London (UTC+0)" },
  { value: "America/New_York", label: "EST — New York (UTC-5)" },
  { value: "America/Los_Angeles", label: "PST — Los Angeles (UTC-8)" },
];

function OptionPicker({
  options,
  value,
  onChange,
}: {
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  const { colors } = useAppState();
  return (
    <View style={{ gap: 8 }}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => onChange(opt.value)}
            style={[
              styles.optionRow,
              {
                backgroundColor: active ? colors.primary + "18" : colors.muted,
                borderColor: active ? colors.primary : colors.border,
              },
            ]}
          >
            <Text
              style={{
                flex: 1,
                fontFamily: "Nunito_600SemiBold",
                fontSize: 13,
                color: active ? colors.primary : colors.foreground,
              }}
            >
              {opt.label}
            </Text>
            {active ? <Check size={14} color={colors.primary} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function PreferenceSettings() {
  const { colors, theme, setTheme } = useAppState();
  const [userPrefs, setUserPrefs] = useState<UserPrefsLocal>(DEFAULT_USER_PREFS);

  useEffect(() => {
    AsyncStorage.getItem(USER_PREFS_KEY)
      .then((raw) => {
        if (!raw) return;
        try {
          setUserPrefs({ ...DEFAULT_USER_PREFS, ...JSON.parse(raw) });
        } catch {
          /* ignore */
        }
      })
      .catch(() => {});
  }, []);

  const updateUserPrefs = (patch: Partial<UserPrefsLocal>) => {
    setUserPrefs((prev) => {
      const next = { ...prev, ...patch };
      AsyncStorage.setItem(USER_PREFS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  return (
    <View>
      <SettingsCard title="Appearance" subtitle="Choose your preferred colour scheme">
        <View style={{ flexDirection: "row", gap: 8 }}>
          <ChoiceChip
            label="Light"
            active={theme === "light"}
            icon={<Sun size={15} color={theme === "light" ? colors.primaryForeground : colors.mutedForeground} />}
            onPress={() => setTheme("light")}
          />
          <ChoiceChip
            label="Dark"
            active={theme === "dark"}
            icon={<Moon size={15} color={theme === "dark" ? colors.primaryForeground : colors.mutedForeground} />}
            onPress={() => setTheme("dark")}
          />
        </View>
      </SettingsCard>

      <SettingsCard title="Language & Region">
        <FieldLabel>Language</FieldLabel>
        <OptionPicker options={LANGUAGES} value={userPrefs.language} onChange={(language) => updateUserPrefs({ language })} />
        <View style={{ height: 14 }} />
        <FieldLabel>Time Zone</FieldLabel>
        <OptionPicker options={TIME_ZONES} value={userPrefs.time_zone} onChange={(time_zone) => updateUserPrefs({ time_zone })} />
      </SettingsCard>

      <SettingsCard title="Format & Currency">
        <FieldLabel>Date Format</FieldLabel>
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 14 }}>
          {(["DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"] as const).map((fmt) => (
            <ChoiceChip key={fmt} label={fmt} active={userPrefs.date_format === fmt} onPress={() => updateUserPrefs({ date_format: fmt })} />
          ))}
        </View>
        <FieldLabel>Time Format</FieldLabel>
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 14 }}>
          <ChoiceChip label="12-hour (AM/PM)" active={userPrefs.time_format === "12h"} onPress={() => updateUserPrefs({ time_format: "12h" })} />
          <ChoiceChip label="24-hour" active={userPrefs.time_format === "24h"} onPress={() => updateUserPrefs({ time_format: "24h" })} />
        </View>
        <FieldLabel>Currency</FieldLabel>
        <OptionPicker options={CURRENCIES} value={userPrefs.currency} onChange={(currency) => updateUserPrefs({ currency })} />
      </SettingsCard>
    </View>
  );
}

export function BillingSettings({ onOpenPlans }: { onOpenPlans: () => void }) {
  const { colors } = useAppState();
  const { user } = useAuth();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionWithPlan | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!user) {
        setLoading(false);
        return;
      }
      try {
        const [p, sub] = await Promise.all([db.listActivePlans(), db.currentSubscription(user.id)]);
        if (!cancelled) {
          setPlans(p);
          setSubscription(sub);
        }
      } catch (e) {
        console.warn(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const currentPlan = useMemo(() => {
    if (subscription?.plan) return subscription.plan;
    return plans.find((p) => p.id === subscription?.plan_id) ?? plans[0] ?? null;
  }, [plans, subscription]);

  if (loading) {
    return <Text style={[styles.hint, { color: colors.mutedForeground }]}>Loading billing…</Text>;
  }

  if (!currentPlan) {
    return (
      <SettingsCard title="Billing">
        <Text style={[styles.hint, { color: colors.mutedForeground }]}>No active plan found. Manage billing on the web.</Text>
        <View style={{ marginTop: 12 }}>
          <ClayButton onPress={onOpenPlans}>
            <BtnLabel>View plans</BtnLabel>
          </ClayButton>
        </View>
      </SettingsCard>
    );
  }

  const limits = asLimits(currentPlan.limits);

  return (
    <View>
      <SettingsCard title="Current plan" subtitle="Your Peyren owner subscription (read-only on mobile).">
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 12 }}>
          <View />
          <View style={[styles.iconWell, { backgroundColor: colors.primary + "1A" }]}>
            <CreditCard size={16} color={colors.primary} />
          </View>
        </View>
        <View style={styles.tileGrid}>
          <InfoTile label="Plan" value={currentPlan.name} />
          <InfoTile label="Billing" value={String(currentPlan.billing_interval)} />
          <InfoTile label="Price" value={`${formatInr(currentPlan.price)}/mo`} />
          <InfoTile label="Status" value={subscription?.status ?? "—"} />
          <InfoTile label="Period start" value={formatDate(subscription?.current_period_start)} />
          <InfoTile label="Renews / ends" value={formatDate(subscription?.current_period_end)} />
        </View>
        <View style={[styles.limitsBox, { backgroundColor: colors.muted, borderColor: colors.border }]}>
          <Text style={[styles.fieldLabel, { color: colors.mutedForeground, marginBottom: 8 }]}>Plan limits</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <LimitChip label="Buildings" value={limits.buildings} />
            <LimitChip label="Flats" value={limits.flats} />
            <LimitChip label="Tenants" value={limits.tenants} />
          </View>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
          <ClayButton
            onPress={() => Alert.alert("Manage on web", "Plan changes and cancellation are managed on the Peyren web app.")}
          >
            <BtnLabel>Manage on web</BtnLabel>
          </ClayButton>
          <ClayButton variant="ghost" onPress={onOpenPlans}>
            <BtnLabel color={colors.mutedForeground}>View plans</BtnLabel>
          </ClayButton>
        </View>
      </SettingsCard>

      <SettingsCard title="Available plans" subtitle="Switching plans is available on the web.">
        {plans.map((plan) => {
          const isCurrent = plan.id === currentPlan.id;
          const planLimits = asLimits(plan.limits);
          const features = planFeatureList(plan.features);
          return (
            <View
              key={plan.id}
              style={[
                styles.planCard,
                {
                  borderColor: isCurrent ? colors.primary + "66" : colors.border,
                  backgroundColor: isCurrent ? colors.primary + "10" : colors.muted + "80",
                },
              ]}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 8 }}>
                <View>
                  <Text style={[styles.planName, { color: colors.foreground }]}>{plan.name}</Text>
                  <Text style={[styles.hint, { color: colors.mutedForeground }]}>{String(plan.billing_interval)}</Text>
                </View>
                {isCurrent ? <ClayBadge tone="success">Current</ClayBadge> : null}
              </View>
              <Text style={[styles.price, { color: colors.foreground }]}>
                {formatInr(plan.price)}
                <Text style={{ fontSize: 12, color: colors.mutedForeground }}>/mo</Text>
              </Text>
              <Text style={[styles.hint, { color: colors.mutedForeground, marginTop: 6 }]}>
                {planLimits.buildings} buildings · {planLimits.flats} flats · {planLimits.tenants} tenants
              </Text>
              <View style={{ marginTop: 10, gap: 6 }}>
                {features.slice(0, 4).map((f) => (
                  <View key={f} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                    <Check size={12} color={colors.primary} style={{ marginTop: 2 }} />
                    <Text style={[styles.hint, { color: colors.mutedForeground, flex: 1 }]}>{f}</Text>
                  </View>
                ))}
              </View>
              <View style={{ marginTop: 12 }}>
                <ClayButton
                  disabled
                  onPress={() => Alert.alert("Manage on web", "Plan switching is available on the web app.")}
                >
                  <BtnLabel>{isCurrent ? "Current plan" : "Manage on web"}</BtnLabel>
                </ClayButton>
              </View>
            </View>
          );
        })}
      </SettingsCard>

      <SettingsCard title="Payment history" subtitle="Subscription payments recorded for your owner account.">
        <ClaySurface surface="inset" radius={14} style={{ padding: 16, alignItems: "center" }}>
          <Text style={[styles.hint, { color: colors.mutedForeground }]}>No subscription payments yet.</Text>
        </ClaySurface>
      </SettingsCard>
    </View>
  );
}

function InfoTile({ label, value }: { label: string; value: string }) {
  const { colors } = useAppState();
  return (
    <View style={[styles.infoTile, { backgroundColor: colors.muted, borderColor: colors.border }]}>
      <Text style={[styles.fieldLabel, { color: colors.mutedForeground, marginBottom: 4 }]}>{label}</Text>
      <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.foreground, textTransform: "capitalize" }}>
        {value}
      </Text>
    </View>
  );
}

function LimitChip({ label, value }: { label: string; value: number }) {
  const { colors } = useAppState();
  return (
    <View style={[styles.limitChip, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 14, color: colors.foreground }}>{value}</Text>
      <Text style={[styles.hint, { color: colors.mutedForeground }]}>{label}</Text>
    </View>
  );
}

const FAQS = [
  {
    q: "How do I add a property or building?",
    a: 'Go to the Buildings section, then tap "Add Building". Fill in the details and save. You can then add floors and flats inside each building.',
  },
  {
    q: "How do I invite a tenant?",
    a: "Share your building code with the tenant. They sign up, enter the code, and submit a join request. You approve or reject it from the Requests page.",
  },
  {
    q: "How are electricity bills calculated?",
    a: "Tenants submit monthly meter readings. The system calculates consumption from the previous reading and multiplies by the rate per unit set for the building.",
  },
  {
    q: "How do I change my plan?",
    a: "Plan changes and Razorpay billing are managed on the Peyren web app.",
  },
  {
    q: "What happens when I deactivate my account?",
    a: "Your account access is removed but all property, tenant, lease, and billing records are preserved.",
  },
];

export function SupportSettings() {
  const { colors } = useAppState();
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  return (
    <View>
      <SettingsCard title="Get Help">
        <HelpLinkRow
          icon={<Mail size={15} color={colors.primary} />}
          iconBg={colors.primary + "1A"}
          title="Email Support"
          subtitle="support@peyren.com"
          onPress={() => Linking.openURL("mailto:support@peyren.com")}
        />
        <HelpLinkRow
          icon={<Bug size={15} color="#EA580C" />}
          iconBg="#EA580C1A"
          title="Report a Bug"
          subtitle="Help us improve Peyren"
          onPress={() => Alert.alert("Report a bug", "Email support@peyren.com with details.")}
        />
        <HelpLinkRow
          icon={<BookOpen size={15} color="#2563EB" />}
          iconBg="#2563EB1A"
          title="Documentation"
          subtitle="Guides and tutorials"
          onPress={() => Alert.alert("Docs", "Documentation is available on the web.")}
        />
      </SettingsCard>

      <SettingsCard title="Frequently Asked Questions">
        {FAQS.map((faq, i) => {
          const open = openFaq === i;
          return (
            <View key={faq.q} style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
              <Pressable onPress={() => setOpenFaq(open ? null : i)} style={{ flexDirection: "row", gap: 10, paddingVertical: 14 }}>
                <Text style={{ flex: 1, fontFamily: "Nunito_700Bold", fontSize: 13, color: colors.foreground }}>{faq.q}</Text>
                {open ? <ChevronUp size={15} color={colors.mutedForeground} /> : <ChevronDown size={15} color={colors.mutedForeground} />}
              </Pressable>
              {open ? (
                <Text style={[styles.hint, { color: colors.mutedForeground, paddingBottom: 14, lineHeight: 18 }]}>{faq.a}</Text>
              ) : null}
            </View>
          );
        })}
      </SettingsCard>
    </View>
  );
}

export function AboutSettings() {
  const { colors } = useAppState();
  return (
    <View>
      <SettingsCard>
        <View style={{ alignItems: "center", paddingVertical: 8 }}>
          <ClaySurface surface="primary" radius={18} style={{ width: 52, height: 52, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 22, color: colors.primaryForeground }}>P</Text>
          </ClaySurface>
          <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 22, color: colors.foreground, marginTop: 12 }}>Peyren</Text>
          <Text style={[styles.hint, { color: colors.mutedForeground, marginTop: 4 }]}>Property Management Platform</Text>
          <View style={{ marginTop: 12 }}>
            <ClayBadge>Version 0.1.0</ClayBadge>
          </View>
          <Text style={[styles.hint, { color: colors.mutedForeground, marginTop: 14, textAlign: "center", lineHeight: 18 }]}>
            Peyren helps property owners manage buildings, tenants, leases, billing, and payments.
          </Text>
        </View>
      </SettingsCard>

      <SettingsCard title="Legal">
        <HelpLinkRow
          icon={<Shield size={15} color={colors.mutedForeground} />}
          iconBg={colors.muted}
          title="Privacy Policy"
          subtitle="peyren.com/privacy"
          onPress={() => Linking.openURL("https://peyren.com/privacy")}
        />
        <HelpLinkRow
          icon={<FileText size={15} color={colors.mutedForeground} />}
          iconBg={colors.muted}
          title="Terms of Service"
          subtitle="peyren.com/terms"
          onPress={() => Linking.openURL("https://peyren.com/terms")}
        />
      </SettingsCard>

      <SettingsCard title="Built with">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {["Expo", "React Native", "TypeScript", "Expo Router", "Supabase"].map((tech) => (
            <View
              key={tech}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 999,
                backgroundColor: colors.muted,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              <Text style={{ fontFamily: "Nunito_600SemiBold", fontSize: 11, color: colors.mutedForeground }}>{tech}</Text>
            </View>
          ))}
        </View>
      </SettingsCard>

      <Text style={{ textAlign: "center", fontFamily: "Nunito_500Medium", fontSize: 11, color: colors.mutedForeground }}>
        © {new Date().getFullYear()} Peyren. All rights reserved.
      </Text>
    </View>
  );
}

/** Live plan badge for owner settings home. */
export function usePlanBadge() {
  const { user } = useAuth();
  const [badge, setBadge] = useState<{ name: string; price: string } | null>(null);

  const load = useCallback(async () => {
    if (!user) {
      setBadge(null);
      return;
    }
    try {
      const [plans, sub] = await Promise.all([db.listActivePlans(), db.currentSubscription(user.id)]);
      const plan = sub?.plan ?? plans.find((p) => p.id === sub?.plan_id) ?? plans[0];
      if (!plan) {
        setBadge(null);
        return;
      }
      setBadge({ name: plan.name, price: `${formatInr(plan.price)}/mo` });
    } catch {
      setBadge(null);
    }
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  return badge;
}

export { formatPhoneDisplay };

const styles = StyleSheet.create({
  sectionTitle: { fontFamily: "Nunito_800ExtraBold", fontSize: 14 },
  hint: { fontFamily: "Nunito_500Medium", fontSize: 12 },
  avatarLg: { width: 80, height: 80, alignItems: "center", justifyContent: "center" },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  iconWell: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  tileGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  infoTile: {
    width: "47%",
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  fieldLabel: { fontFamily: "Nunito_700Bold", fontSize: 11, textTransform: "uppercase", letterSpacing: 0.6 },
  limitsBox: { marginTop: 12, borderWidth: 1, borderRadius: 14, padding: 12 },
  limitChip: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
  },
  planCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  planName: { fontFamily: "Nunito_800ExtraBold", fontSize: 15 },
  price: { fontFamily: "Baloo2_800ExtraBold", fontSize: 22 },
});
