import React from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useAppState } from "@/lib/app-state";
import type { Palette } from "@/lib/theme";

type Surface = "clay" | "primary" | "accent" | "inset";

function colorsFor(t: Palette, surface: Surface): readonly [string, string] {
  if (surface === "primary") return [t.gradPri1, t.gradPri2];
  if (surface === "accent") return [t.gradAcc1, t.gradAcc2];
  return [t.gradClay1, t.gradClay2];
}

function clayShadow(t: Palette, inset?: boolean): ViewStyle {
  if (inset) {
    return {
      shadowColor: t.shadow,
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.12,
      shadowRadius: 4,
      elevation: 0,
    };
  }
  return {
    shadowColor: t.shadow,
    shadowOffset: { width: 6, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 6,
  };
}

export function ClaySurface({
  children,
  surface = "clay",
  style,
  radius = 28,
}: {
  children: React.ReactNode;
  surface?: Surface;
  style?: StyleProp<ViewStyle>;
  radius?: number;
}) {
  const { colors } = useAppState();
  return (
    <LinearGradient
      colors={colorsFor(colors, surface)}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[
        { borderRadius: radius, overflow: "hidden" },
        clayShadow(colors, surface === "inset"),
        style,
      ]}
    >
      {children}
    </LinearGradient>
  );
}

export function ClayCard({
  children,
  inset,
  primary,
  accent,
  style,
}: {
  children: React.ReactNode;
  inset?: boolean;
  primary?: boolean;
  accent?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const surface: Surface = primary ? "primary" : accent ? "accent" : inset ? "inset" : "clay";
  return (
    <ClaySurface surface={surface} style={[{ padding: 20, width: "100%", maxWidth: "100%", boxSizing: "border-box" }, style]}>
      {children}
    </ClaySurface>
  );
}

type ButtonVariant = "primary" | "clay" | "accent" | "ghost" | "danger";

export function ClayButton({
  children,
  onPress,
  variant = "clay",
  size = "md",
  disabled,
  style,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useAppState();
  const surface: Surface =
    variant === "primary" ? "primary" : variant === "accent" ? "accent" : "clay";
  const pad = size === "sm" ? 8 : size === "lg" ? 16 : 12;
  const textColor =
    variant === "primary"
      ? colors.primaryForeground
      : variant === "danger"
        ? colors.destructive
        : variant === "ghost"
          ? colors.mutedForeground
          : variant === "accent"
            ? colors.accentForeground
            : colors.foreground;

  const inner = (
    <View
      style={[
        styles.btnInner,
        { paddingVertical: pad, paddingHorizontal: size === "lg" ? 24 : 20 },
        size === "lg" && { width: "100%", maxWidth: "100%", boxSizing: "border-box" },
        disabled && { opacity: 0.45 },
      ]}
    >
      <View style={styles.btnRow}>{typeof children === "string" ? <Text style={[styles.btnText, { color: textColor }]}>{children}</Text> : children}</View>
    </View>
  );

  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.97 : 1 }] }, style]}>
      {variant === "ghost" ? inner : <ClaySurface surface={surface} radius={999} style={size === "lg" ? { width: "100%", maxWidth: "100%", boxSizing: "border-box" } : undefined}>{inner}</ClaySurface>}
    </Pressable>
  );
}

export function BtnLabel({ children, color }: { children: React.ReactNode; color?: string }) {
  const { colors } = useAppState();
  return <Text style={[styles.btnText, { color: color ?? colors.foreground }]}>{children}</Text>;
}

export function ClayInput({
  label,
  style,
  error,
  ...props
}: TextInputProps & { label?: string; style?: StyleProp<TextStyle>; error?: string }) {
  const { colors } = useAppState();
  return (
    <View style={{ width: "100%", maxWidth: "100%" }}>
      {label ? (
        <Text style={[styles.inputLabel, { color: colors.mutedForeground }]}>{label}</Text>
      ) : null}
      <ClaySurface surface="inset" radius={18} style={[{ width: "100%", maxWidth: "100%", boxSizing: "border-box" }, error ? { borderWidth: 1, borderColor: colors.destructive } : undefined]}>
        <TextInput
          placeholderTextColor={colors.mutedForeground}
          style={[styles.input, { color: colors.foreground }, style]}
          {...props}
        />
      </ClaySurface>
      {error ? (
        <Text style={[styles.inputError, { color: colors.destructive }]}>{error}</Text>
      ) : null}
    </View>
  );
}

export function ClayBadge({
  children,
  tone = "default",
}: {
  children: React.ReactNode;
  tone?: "default" | "success" | "warning" | "danger" | "accent";
}) {
  const { colors } = useAppState();
  const map = {
    default: { bg: colors.secondary, fg: colors.secondaryForeground },
    success: { bg: `${colors.success}33`, fg: colors.success },
    warning: { bg: `${colors.warning}40`, fg: colors.warningForeground },
    danger: { bg: `${colors.destructive}26`, fg: colors.destructive },
    accent: { bg: `${colors.accent}40`, fg: colors.accentForeground },
  }[tone];
  return (
    <View style={[styles.badge, { backgroundColor: map.bg }]}>
      <Text style={[styles.badgeText, { color: map.fg }]}>{children}</Text>
    </View>
  );
}

export function ScreenTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  const { colors } = useAppState();
  return (
    <View style={{ marginBottom: 20 }}>
      <Text style={[styles.h1, { color: colors.foreground }]}>{title}</Text>
      {subtitle ? <Text style={[styles.sub, { color: colors.mutedForeground }]}>{subtitle}</Text> : null}
    </View>
  );
}

export function EmptyState({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  const { colors } = useAppState();
  return (
    <ClayCard style={{ alignItems: "center", paddingVertical: 40 }}>
      <ClaySurface surface="inset" radius={999} style={styles.emptyIcon}>
        {icon}
      </ClaySurface>
      <Text style={[styles.emptyTitle, { color: colors.foreground }]}>{title}</Text>
      <Text style={[styles.emptyBody, { color: colors.mutedForeground }]}>{body}</Text>
    </ClayCard>
  );
}

export function IconWell({
  children,
  primary,
  size = 44,
}: {
  children: React.ReactNode;
  primary?: boolean;
  size?: number;
}) {
  return (
    <ClaySurface
      surface={primary ? "primary" : "inset"}
      radius={16}
      style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
    >
      {children}
    </ClaySurface>
  );
}

const styles = StyleSheet.create({
  btnInner: {
    alignItems: "center",
    justifyContent: "center",
  },
  btnRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  btnText: {
    fontFamily: "Nunito_800ExtraBold",
    fontSize: 15,
  },
  inputLabel: {
    fontFamily: "Nunito_700Bold",
    fontSize: 13,
    marginBottom: 8,
    marginLeft: 4,
  },
  input: {
    fontFamily: "Nunito_600SemiBold",
    fontSize: 15,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  inputError: {
    fontFamily: "Nunito_500Medium",
    fontSize: 12,
    marginTop: 4,
    marginLeft: 4,
  },
  badge: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  badgeText: {
    fontFamily: "Nunito_800ExtraBold",
    fontSize: 11,
    textTransform: "capitalize",
  },
  h1: {
    fontFamily: "Baloo2_800ExtraBold",
    fontSize: 26,
  },
  sub: {
    fontFamily: "Nunito_500Medium",
    fontSize: 13,
    marginTop: 4,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  emptyTitle: {
    fontFamily: "Baloo2_700Bold",
    fontSize: 18,
  },
  emptyBody: {
    fontFamily: "Nunito_500Medium",
    fontSize: 13,
    textAlign: "center",
    maxWidth: 220,
    marginTop: 4,
  },
});
