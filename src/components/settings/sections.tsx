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
import { supabase } from "@/lib/supabase";
import * as db from "@/lib/db";
import { formatPhoneDisplay, inr, planFeatureList } from "@/lib/format";
import { initials } from "@/lib/theme";
import { unregisterPushToken } from "@/lib/push-notifications";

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
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [phoneStep, setPhoneStep] = useState<"idle" | "otp">("idle");
  const [phoneOtp, setPhoneOtp] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSaveName = async () => {
    if (!fullName.trim() || fullName === profile?.full_name) return;
    setSaving(true);
    setError(null);
    try {
      await db.updateProfile(user!.id, { full_name: fullName.trim() });
      await refreshProfile();
      setSuccess("Name updated");
    } catch (e) {
      setError("Failed to update name");
    } finally {
      setSaving(false);
    }
  };

  const requestEmailOtp = async () => {
    if (!newEmail.trim()) return;
    setError(null);
    try {
      await db.requestEmailOtp(user!.id, newEmail.trim());
      setEmailStep("otp");
    } catch (e) {
      setError("Failed to send OTP");
    }
  };

  const verifyEmailOtp = async () => {
    if (!emailOtp.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await db.verifyEmailOtp(user!.id, newEmail.trim(), emailOtp.trim());
      await refreshProfile();
      setNewEmail("");
      setEmailOtp("");
      setEmailStep("idle");
      setSuccess("Email updated");
    } catch (e) {
      setError("Invalid OTP");
    } finally {
      setSaving(false);
    }
  };

  const requestPhoneOtp = async () => {
    if (!phone.trim()) return;
    setError(null);
    try {
      await db.requestPhoneOtp(user!.id, phone.trim());
      setPhoneStep("otp");
    } catch (e) {
      setError("Failed to send OTP");
    }
  };

  const verifyPhoneOtp = async () => {
    if (!phoneOtp.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await db.verifyPhoneOtp(user!.id, phone.trim(), phoneOtp.trim());
      await refreshProfile();
      setPhoneOtp("");
      setPhoneStep("idle");
      setSuccess("Phone updated");
    } catch (e) {
      setError("Invalid OTP");
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.root}>
      <SettingsCard title="Personal details" subtitle="Your name, email and phone number.">
        <View style={styles.field}>
          <FieldLabel>Full name</FieldLabel>
          <ClayInput
            value={fullName}
            onChangeText={setFullName}
            placeholder="Enter your name"
            autoCapitalize="words"
          />
        </View>
        <View style={{ marginTop: 16 }}>
          <FieldLabel>Email</FieldLabel>
          {emailStep === "idle" ? (
            <>
              <ClayInput
                value={newEmail}
                onChangeText={setNewEmail}
                placeholder={profile?.email ?? "Add email"}
                keyboardType="email-address"
                autoCapitalize="none"
              />
              {profile?.email && (
                <Text style={{ ...styles.hint,  color: colors.mutedForeground, marginTop: 4  }}>
                  Current: {profile.email}
                </Text>
              )}
              <View style={{ marginTop: 12, flexDirection: "row", gap: 8 }}>
                <ClayButton size="sm" onPress={requestEmailOtp}>
                  <BtnLabel>Send OTP</BtnLabel>
                </ClayButton>
              </View>
            </>
          ) : (
            <>
              <ClayInput
                value={emailOtp}
                onChangeText={setEmailOtp}
                placeholder="Enter 6-digit OTP"
                keyboardType="numeric"
                maxLength={6}
              />
              <View style={{ marginTop: 12, flexDirection: "row", gap: 8 }}>
                <ClayButton size="sm" onPress={verifyEmailOtp} disabled={saving}>
                  <BtnLabel>{saving ? "Verifying..." : "Verify OTP"}</BtnLabel>
                </ClayButton>
                <ClayButton size="sm" variant="ghost" onPress={() => setEmailStep("idle")}>
                  <BtnLabel color={colors.mutedForeground}>Cancel</BtnLabel>
                </ClayButton>
              </View>
            </>
          )}
        </View>
        <View style={{ marginTop: 16 }}>
          <FieldLabel>Phone</FieldLabel>
          {phoneStep === "idle" ? (
            <>
              <ClayInput
                value={phone}
                onChangeText={setPhone}
                placeholder={formatPhoneDisplay(profile?.phone) ?? "Add phone"}
                keyboardType="phone-pad"
                maxLength={10}
              />
              {profile?.phone && (
                <Text style={{ ...styles.hint,  color: colors.mutedForeground, marginTop: 4  }}>
                  Current: {formatPhoneDisplay(profile.phone)}
                </Text>
              )}
              <View style={{ marginTop: 12, flexDirection: "row", gap: 8 }}>
                <ClayButton size="sm" onPress={requestPhoneOtp}>
                  <BtnLabel>Send OTP</BtnLabel>
                </ClayButton>
              </View>
            </>
          ) : (
            <>
              <ClayInput
                value={phoneOtp}
                onChangeText={setPhoneOtp}
                placeholder="Enter 6-digit OTP"
                keyboardType="numeric"
                maxLength={6}
              />
              <View style={{ marginTop: 12, flexDirection: "row", gap: 8 }}>
                <ClayButton size="sm" onPress={verifyPhoneOtp} disabled={saving}>
                  <BtnLabel>{saving ? "Verifying..." : "Verify OTP"}</BtnLabel>
                </ClayButton>
                <ClayButton size="sm" variant="ghost" onPress={() => setPhoneStep("idle")}>
                  <BtnLabel color={colors.mutedForeground}>Cancel</BtnLabel>
                </ClayButton>
              </View>
            </>
          )}
        </View>
        {error && (
          <Text style={{ ...styles.error, color: colors.destructive, marginTop: 12 }}>{error}</Text>
        )}
        {success && (
          <Text style={{ ...styles.success, color: colors.success, marginTop: 12 }}>{success}</Text>
        )}
        <View style={{ marginTop: 16, flexDirection: "row", gap: 8 }}>
          <ClayButton onPress={handleSaveName} disabled={saving || fullName === profile?.full_name}>
            <BtnLabel>{saving ? "Saving..." : "Save name"}</BtnLabel>
          </ClayButton>
        </View>
      </SettingsCard>

      <SettingsCard title="Avatar" subtitle="Your initials are used as your avatar.">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
          <ClaySurface surface="primary" radius={40} style={styles.avatar}>
            <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 24, color: colors.primaryForeground }}>
              {initials(profile?.full_name ?? "Peyren")}
            </Text>
          </ClaySurface>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ ...styles.avatarName,  color: colors.foreground  }}>{profile?.full_name ?? "Peyren"}</Text>
            <Text style={{ ...styles.hint,  color: colors.mutedForeground  }}>Auto-generated from your name</Text>
          </View>
        </View>
      </SettingsCard>
    </View>
  );
}

export function SecuritySettings({ onSignedOut }: { onSignedOut: () => void }) {
  const { colors } = useAppState();
  const { user, signOut } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletionBusy, setDeletionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword || !confirmPassword) {
      setError("All fields are required");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match");
      return;
    }
    if (newPassword.length < 8) {
      setError("Password must be at least 8 characters");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await db.changePassword(user!.id, currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess("Password changed");
    } catch (e) {
      setError("Current password is incorrect");
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await unregisterPushToken();
    await signOut();
    onSignedOut();
  };

  const handleRequestDeletion = async () => {
    setError(null);
    setSuccess(null);
    const email = user?.email;
    if (!email) {
      setError("No account email found.");
      return;
    }
    setDeletionBusy(true);
    try {
      const supportEmail = "support@peyren.in";
      const subject = encodeURIComponent("Delete my Peyren account");
      const body = encodeURIComponent(
        `Please delete my Peyren account.\n\nAccount email: ${email}\n\nRegards,\nPeyren user`,
      );
      const mailtoUrl = `mailto:${supportEmail}?subject=${subject}&body=${body}`;

      const canOpen = await Linking.canOpenURL(mailtoUrl);
      if (!canOpen) {
        setError(`No email app available. Please email ${supportEmail} directly with subject "Delete my Peyren account".`);
        return;
      }

      await Linking.openURL(mailtoUrl);
      setSuccess("Deletion request email opened. We will contact you at " + email + ".");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to open email app.");
    } finally {
      setDeletionBusy(false);
    }
  };

  return (
    <View style={styles.root}>
      <SettingsCard title="Change password" subtitle="Update your account password.">
        <View style={styles.field}>
          <FieldLabel>Current password</FieldLabel>
          <ClayInput
            value={currentPassword}
            onChangeText={setCurrentPassword}
            placeholder="Enter current password"
            secureTextEntry
          />
        </View>
        <View style={{ marginTop: 16 }}>
          <FieldLabel>New password</FieldLabel>
          <ClayInput
            value={newPassword}
            onChangeText={setNewPassword}
            placeholder="Enter new password (min 8 chars)"
            secureTextEntry
          />
        </View>
        <View style={{ marginTop: 16 }}>
          <FieldLabel>Confirm new password</FieldLabel>
          <ClayInput
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Confirm new password"
            secureTextEntry
          />
        </View>
        {error && (
          <Text style={{ ...styles.error, color: colors.destructive, marginTop: 12 }}>{error}</Text>
        )}
        {success && (
          <Text style={{ ...styles.success, color: colors.success, marginTop: 12 }}>{success}</Text>
        )}
        <View style={{ marginTop: 16 }}>
          <ClayButton onPress={handleChangePassword} disabled={saving}>
            <BtnLabel>{saving ? "Saving..." : "Change password"}</BtnLabel>
          </ClayButton>
        </View>
      </SettingsCard>

      <SettingsCard title="Sign out" subtitle="Sign out of your Peyren account." danger>
        <ClayButton variant="danger" onPress={handleSignOut}>
          <BtnLabel>Sign out</BtnLabel>
        </ClayButton>
      </SettingsCard>

      <SettingsCard title="Request account deletion" subtitle="Permanently delete your Peyren account." danger>
        <Text style={{ ...styles.hint, color: colors.mutedForeground, marginBottom: 12 }}>
          We will process your request and contact you at {user?.email ?? "your account email"}.
        </Text>
        <ClayButton variant="danger" onPress={handleRequestDeletion}>
          <BtnLabel>{deletionBusy ? "Sending…" : "Request deletion"}</BtnLabel>
        </ClayButton>
      </SettingsCard>
    </View>
  );
}

export function NotificationSettings({ role }: { role: UserRole }) {
  const { colors } = useAppState();
  const { user } = useAuth();
  const [prefs, setPrefs] = useState<NotifPrefs>(DEFAULT_NOTIFS);
  const [phonePrefs, setPhonePrefs] = useState<{ chat_alerts: boolean; reading_reminders: boolean }>({ chat_alerts: true, reading_reminders: true });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(NOTIF_KEY);
        if (stored) setPrefs({ ...DEFAULT_NOTIFS, ...JSON.parse(stored) });
      } catch {}
      if (user) {
        try {
          const { data, error } = await supabase
            .from("notification_preferences")
            .select("chat_alerts, reading_reminders")
            .eq("user_id", user.id)
            .maybeSingle();
          if (!error && data) {
            setPhonePrefs({ chat_alerts: Boolean(data.chat_alerts), reading_reminders: Boolean(data.reading_reminders) });
          }
        } catch {}
      }
      setLoading(false);
    })();
  }, [user]);

  const updatePref = (key: keyof NotifPrefs, value: boolean) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    AsyncStorage.setItem(NOTIF_KEY, JSON.stringify(next)).catch(() => {});
  };

  const savePhonePref = async (key: "chat_alerts" | "reading_reminders", value: boolean) => {
    if (!user) return;
    setPhonePrefs((prev) => ({ ...prev, [key]: value }));
    const { error } = await supabase.rpc("set_notification_prefs", {
      p_chat: key === "chat_alerts" ? value : phonePrefs.chat_alerts,
      p_reminders: key === "reading_reminders" ? value : phonePrefs.reading_reminders,
    });
    if (error) {
      if (__DEV__) console.warn("[NotificationSettings] set_notification_prefs failed", error);
      setPhonePrefs((prev) => ({ ...prev, [key]: !value }));
    }
  };

  if (loading) return <Text style={{ ...styles.hint,  color: colors.mutedForeground  }}>Loading...</Text>;

  return (
    <View style={styles.root}>
      <SettingsCard title="Email notifications" subtitle="Receive updates via email.">
        <ToggleRow label="All email notifications" description="Master switch for email updates" checked={prefs.email_notifications} onChange={(v) => updatePref("email_notifications", v)} />
        <ToggleRow label="Rent due reminders" description="Get reminded before rent is due" checked={prefs.rent_due_reminders} onChange={(v) => updatePref("rent_due_reminders", v)} />
        <ToggleRow label="Payment confirmations" description="Receive receipt when payment is recorded" checked={prefs.payment_confirmations} onChange={(v) => updatePref("payment_confirmations", v)} />
        <ToggleRow label="Maintenance updates" description="Updates on maintenance requests" checked={prefs.maintenance_updates} onChange={(v) => updatePref("maintenance_updates", v)} />
        <ToggleRow label="Tenant joined" description="New tenant join requests" checked={prefs.tenant_joined} onChange={(v) => updatePref("tenant_joined", v)} />
        <ToggleRow label="App updates" description="New features and announcements" checked={prefs.app_updates} onChange={(v) => updatePref("app_updates", v)} />
      </SettingsCard>

      <SettingsCard title="Push notifications" subtitle="Receive updates on your device.">
        <ToggleRow label="All push notifications" description="Master switch for push updates" checked={prefs.push_notifications} onChange={(v) => updatePref("push_notifications", v)} />
        <ToggleRow label="Rent due reminders" description="Get reminded before rent is due" checked={prefs.rent_due_reminders} onChange={(v) => updatePref("rent_due_reminders", v)} />
        <ToggleRow label="Payment confirmations" description="Receive receipt when payment is recorded" checked={prefs.payment_confirmations} onChange={(v) => updatePref("payment_confirmations", v)} />
        <ToggleRow label="Maintenance updates" description="Updates on maintenance requests" checked={prefs.maintenance_updates} onChange={(v) => updatePref("maintenance_updates", v)} />
        <ToggleRow label="Tenant joined" description="New tenant join requests" checked={prefs.tenant_joined} onChange={(v) => updatePref("tenant_joined", v)} />
        <ToggleRow label="App updates" description="New features and announcements" checked={prefs.app_updates} onChange={(v) => updatePref("app_updates", v)} />
      </SettingsCard>

      <SettingsCard title="Phone alerts" subtitle="Receive alerts on your phone.">
        <ToggleRow label="Chat alerts" description="New messages and conversation updates" checked={phonePrefs.chat_alerts} onChange={(v) => void savePhonePref("chat_alerts", v)} />
        <ToggleRow label="Reading reminders" description="Reminders to submit meter readings" checked={phonePrefs.reading_reminders} onChange={(v) => void savePhonePref("reading_reminders", v)} />
      </SettingsCard>

      {role === "owner" && (
        <SettingsCard title="WhatsApp notifications" subtitle="Receive updates via WhatsApp (owner only).">
          <ToggleRow label="WhatsApp notifications" description="Enable WhatsApp delivery for notifications" checked={prefs.whatsapp_notifications} onChange={(v) => updatePref("whatsapp_notifications", v)} />
        </SettingsCard>
      )}
    </View>
  );
}

export function PreferenceSettings() {
  const { colors, theme, setTheme } = useAppState();
  const [prefs, setPrefs] = useState<UserPrefsLocal>(DEFAULT_USER_PREFS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(USER_PREFS_KEY);
        if (stored) setPrefs({ ...DEFAULT_USER_PREFS, ...JSON.parse(stored) });
      } catch {}
      setLoading(false);
    })();
  }, []);

  const updatePref = (key: keyof UserPrefsLocal, value: string) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    AsyncStorage.setItem(USER_PREFS_KEY, JSON.stringify(next)).catch(() => {});
  };

  if (loading) return <Text style={{ ...styles.hint,  color: colors.mutedForeground  }}>Loading...</Text>;

  return (
    <View style={styles.root}>
      <SettingsCard title="Language & region" subtitle="Customize how dates, times and currency appear.">
        <View style={styles.field}>
          <FieldLabel>Language</FieldLabel>
          <ClayInput
            value={prefs.language}
            onChangeText={(v) => updatePref("language", v)}
            placeholder="en"
          />
        </View>
        <View style={{ marginTop: 16 }}>
          <FieldLabel>Date format</FieldLabel>
          <ClayInput
            value={prefs.date_format}
            onChangeText={(v) => updatePref("date_format", v)}
            placeholder="DD/MM/YYYY"
          />
        </View>
        <View style={{ marginTop: 16 }}>
          <FieldLabel>Time format</FieldLabel>
          <ClayInput
            value={prefs.time_format}
            onChangeText={(v) => updatePref("time_format", v)}
            placeholder="12h"
          />
        </View>
        <View style={{ marginTop: 16 }}>
          <FieldLabel>Currency</FieldLabel>
          <ClayInput
            value={prefs.currency}
            onChangeText={(v) => updatePref("currency", v)}
            placeholder="INR"
          />
        </View>
        <View style={{ marginTop: 16 }}>
          <FieldLabel>Time zone</FieldLabel>
          <ClayInput
            value={prefs.time_zone}
            onChangeText={(v) => updatePref("time_zone", v)}
            placeholder="Asia/Kolkata"
          />
        </View>
      </SettingsCard>

      <SettingsCard title="Theme" subtitle="Choose your preferred color scheme.">
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <ChoiceChip
            label="Light"
            active={theme === "light"}
            onPress={() => setTheme("light")}
          />
          <ChoiceChip
            label="Dark"
            active={theme === "dark"}
            onPress={() => setTheme("dark")}
          />
        </View>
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
        if (__DEV__) console.warn(e);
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
    return <Text style={{ ...styles.hint,  color: colors.mutedForeground  }}>Loading billing...</Text>;
  }

  if (!currentPlan) {
    return (
      <SettingsCard title="Billing">
        <Text style={{ ...styles.hint,  color: colors.mutedForeground  }}>No active plan found. Manage billing on the web.</Text>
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
    <View style={styles.root}>
      <SettingsCard title="Current plan" subtitle="Your Peyren owner subscription (read-only on mobile).">
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 12 }}>
          <View />
          <View style={{ ...styles.iconWell,  backgroundColor: colors.primary + "1A"  }}>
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
        <View style={{ ...styles.limitsBox,  backgroundColor: colors.muted, borderColor: colors.border  }}>
          <Text style={{ ...styles.fieldLabel,  color: colors.mutedForeground, marginBottom: 8  }}>Plan limits</Text>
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
                  <Text style={{ ...styles.planName,  color: colors.foreground  }}>{plan.name}</Text>
                  <Text style={{ ...styles.hint,  color: colors.mutedForeground  }}>{String(plan.billing_interval)}</Text>
                </View>
                {isCurrent && <ClayBadge tone="success">Current</ClayBadge>}
              </View>
              <Text style={{ ...styles.price,  color: colors.foreground  }}>
                {formatInr(plan.price)}
                <Text style={{ fontSize: 12, color: colors.mutedForeground }}>/mo</Text>
              </Text>
              <Text style={{ ...styles.hint,  color: colors.mutedForeground, marginTop: 6  }}>
                {planLimits.buildings} buildings · {planLimits.flats} flats · {planLimits.tenants} tenants
              </Text>
              <View style={{ marginTop: 10, gap: 6 }}>
                {features.slice(0, 4).map((f) => (
                  <View key={f} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start", width: "100%", maxWidth: "100%" }}>
                    <Check size={12} color={colors.primary} style={{ marginTop: 2, flexShrink: 0 }} />
                    <Text style={{ ...styles.hint,  color: colors.mutedForeground, flex: 1, minWidth: 0  }}>{f}</Text>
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
          <Text style={{ ...styles.hint,  color: colors.mutedForeground  }}>No subscription payments yet.</Text>
        </ClaySurface>
      </SettingsCard>
    </View>
  );
}

function InfoTile({ label, value }: { label: string; value: string }) {
  const { colors } = useAppState();
  return (
    <View style={{ ...styles.infoTile,  backgroundColor: colors.muted, borderColor: colors.border  }}>
      <Text style={{ ...styles.fieldLabel,  color: colors.mutedForeground, marginBottom: 4  }}>{label}</Text>
      <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 13, color: colors.foreground, textTransform: "capitalize" }}>
        {value}
      </Text>
    </View>
  );
}

function LimitChip({ label, value }: { label: string; value: number }) {
  const { colors } = useAppState();
  return (
    <View style={{ ...styles.limitChip,  backgroundColor: colors.card, borderColor: colors.border  }}>
      <Text style={{ fontFamily: "Nunito_800ExtraBold", fontSize: 14, color: colors.foreground }}>{value}</Text>
      <Text style={{ ...styles.hint,  color: colors.mutedForeground  }}>{label}</Text>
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
    <View style={styles.root}>
      <SettingsCard title="Help & Support" subtitle="Find answers or contact our team.">
        <HelpLinkRow
          icon={<BookOpen size={16} color={colors.primary} />}
          title="FAQs"
          subtitle="Common questions about Peyren"
          iconBg={colors.primary + "1A"}
          onPress={() => Linking.openURL("https://peyren.in/faq")}
        />
        <HelpLinkRow
          icon={<Bug size={16} color={colors.primary} />}
          title="Report a bug"
          subtitle="Help us improve by reporting issues"
          iconBg={colors.primary + "1A"}
          onPress={() => Linking.openURL("https://peyren.in/bug-report")}
        />
        <HelpLinkRow
          icon={<AlertTriangle size={16} color={colors.primary} />}
          title="Contact support"
          subtitle="Email us at support@peyren.in"
          iconBg={colors.primary + "1A"}
          onPress={() => Linking.openURL("mailto:support@peyren.in")}
        />
      </SettingsCard>

      <SettingsCard title="Frequently asked questions">
        {FAQS.map((faq, index) => (
          <View key={index} style={styles.faqItem}>
            <Pressable
              onPress={() => setOpenFaq(openFaq === index ? null : index)}
              style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}
            >
              <Text style={{ ...styles.faqQ,  color: colors.foreground  }}>{faq.q}</Text>
              {openFaq === index ? <ChevronUp size={18} color={colors.mutedForeground} /> : <ChevronDown size={18} color={colors.mutedForeground} />}
            </Pressable>
            {openFaq === index && (
              <Text style={{ ...styles.faqA, color: colors.mutedForeground, marginTop: 8 }}>{faq.a}</Text>
            )}
          </View>
        ))}
      </SettingsCard>
    </View>
  );
}

export function AboutSettings() {
  const { colors } = useAppState();

  return (
    <View style={styles.root}>
      <SettingsCard title="About Peyren" subtitle="Version 0.1.0">
        <View style={{ alignItems: "center", gap: 12 }}>
          <ClaySurface surface="primary" radius={24} style={{ width: 64, height: 64, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 24, color: colors.primaryForeground }}>P</Text>
          </ClaySurface>
          <Text style={{ fontFamily: "Baloo2_800ExtraBold", fontSize: 22, color: colors.foreground }}>Peyren</Text>
          <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 13, color: colors.mutedForeground }}>Property management made simple</Text>
          <Text style={{ fontFamily: "Nunito_500Medium", fontSize: 12, color: colors.mutedForeground, marginTop: 8 }}>Version 0.1.0</Text>
        </View>
        <View style={{ marginTop: 16, flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
          <ClayButton variant="ghost" size="sm" onPress={() => Linking.openURL("https://peyren.in/privacy")}>
            <BtnLabel color={colors.mutedForeground}>Privacy Policy</BtnLabel>
          </ClayButton>
          <ClayButton variant="ghost" size="sm" onPress={() => Linking.openURL("https://peyren.in/terms")}>
            <BtnLabel color={colors.mutedForeground}>Terms of Service</BtnLabel>
          </ClayButton>
        </View>
      </SettingsCard>

      <SettingsCard title="Legal & Compliance">
        <HelpLinkRow
          icon={<FileText size={16} color={colors.primary} />}
          title="Privacy Policy"
          subtitle="How we handle your data"
          iconBg={colors.primary + "1A"}
          onPress={() => Linking.openURL("https://peyren.in/privacy")}
        />
        <HelpLinkRow
          icon={<FileText size={16} color={colors.primary} />}
          title="Terms of Service"
          subtitle="Your agreement with Peyren"
          iconBg={colors.primary + "1A"}
          onPress={() => Linking.openURL("https://peyren.in/terms")}
        />
        <HelpLinkRow
          icon={<Shield size={16} color={colors.primary} />}
          title="Security"
          subtitle="Security practices and reporting"
          iconBg={colors.primary + "1A"}
          onPress={() => Linking.openURL("https://peyren.in/security")}
        />
      </SettingsCard>

      <SettingsCard title="Open source licenses" subtitle="Third-party libraries used in this app.">
        <ClaySurface surface="inset" radius={14} style={{ padding: 16 }}>
          <Text style={{ ...styles.hint,  color: colors.mutedForeground  }}>This app uses open source software. Full license list available on GitHub.</Text>
        </ClaySurface>
      </SettingsCard>
    </View>
  );
}

export function usePlanBadge() {
  const { user } = useAuth();
  const [badge, setBadge] = useState<{ name: string; price: string } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!user) {
        setLoading(false);
        return;
      }
      try {
        const sub = await db.currentSubscription(user.id);
        if (!cancelled && sub?.plan) {
          setBadge({ name: sub.plan.name, price: `${inr(sub.plan.price)}/mo` });
        }
      } catch (e) {
        if (__DEV__) console.warn(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  return badge;
}

const styles = StyleSheet.create({
  root: { width: "100%", maxWidth: "100%", boxSizing: "border-box" },
  field: { width: "100%", maxWidth: "100%" },
  avatar: { alignItems: "center", justifyContent: "center" },
  avatarName: { fontFamily: "Nunito_800ExtraBold", fontSize: 18 },
  hint: { fontFamily: "Nunito_500Medium", fontSize: 12 },
  error: { fontFamily: "Nunito_500Medium", fontSize: 12 },
  success: { fontFamily: "Nunito_500Medium", fontSize: 12 },
  iconWell: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  tileGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  infoTile: {
    flex: 1,
    minWidth: 100,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  fieldLabel: { fontFamily: "Nunito_700Bold", fontSize: 11, textTransform: "uppercase", letterSpacing: 0.4 },
  limitsBox: { padding: 12, borderRadius: 12, borderWidth: 1 },
  limitChip: {
    flex: 1,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    gap: 4,
  },
  planCard: { borderWidth: 1, borderRadius: 16, padding: 16, marginBottom: 12, width: "100%", maxWidth: "100%", boxSizing: "border-box" },
  planName: { fontFamily: "Nunito_800ExtraBold", fontSize: 15 },
  price: { fontFamily: "Baloo2_800ExtraBold", fontSize: 22 },
  faqItem: { marginBottom: 8 },
  faqQ: { fontFamily: "Nunito_700Bold", fontSize: 14, flex: 1, minWidth: 0 },
  faqA: { fontFamily: "Nunito_500Medium", fontSize: 13, lineHeight: 20 },
});
