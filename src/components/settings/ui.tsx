import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppState } from "@/lib/app-state";

export function ClayToggle({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const { colors } = useAppState();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={[
        styles.track,
        {
          backgroundColor: checked ? colors.primary : colors.mutedForeground + "4D",
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <View style={[styles.thumb, { transform: [{ translateX: checked ? 20 : 0 }] }]} />
    </Pressable>
  );
}

export function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const { colors } = useAppState();
  return (
    <View style={[styles.row, { borderBottomColor: colors.border }]}>
      <View style={{ flex: 1, minWidth: 0, paddingRight: 12 }}>
        <Text style={[styles.label, { color: colors.foreground }]}>{label}</Text>
        <Text style={[styles.hint, { color: colors.mutedForeground }]}>{description}</Text>
      </View>
      <ClayToggle checked={checked} onChange={onChange} />
    </View>
  );
}

export function SettingsCard({
  title,
  subtitle,
  children,
  danger,
}: {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  danger?: boolean;
}) {
  const { colors } = useAppState();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.card,
          borderColor: danger ? colors.destructive + "55" : colors.border,
        },
      ]}
    >
      {title ? (
        <Text style={[styles.cardTitle, { color: danger ? colors.destructive : colors.foreground }]}>
          {title}
        </Text>
      ) : null}
      {subtitle ? <Text style={[styles.cardSub, { color: colors.mutedForeground }]}>{subtitle}</Text> : null}
      <View style={{ marginTop: title || subtitle ? 12 : 0, width: "100%", maxWidth: "100%" }}>{children}</View>
    </View>
  );
}

export function ChoiceChip({
  label,
  active,
  onPress,
  icon,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  icon?: React.ReactNode;
}) {
  const { colors } = useAppState();
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: active ? colors.primary : colors.muted,
          borderColor: active ? colors.primary : colors.border,
        },
      ]}
    >
      {icon}
      <Text
        style={{
          fontFamily: "Nunito_700Bold",
          fontSize: 12,
          color: active ? colors.primaryForeground : colors.mutedForeground,
          flexShrink: 1,
          minWidth: 0,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function FieldLabel({ children }: { children: React.ReactNode }) {
  const { colors } = useAppState();
  return <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>{children}</Text>;
}

export function HelpLinkRow({
  icon,
  title,
  subtitle,
  onPress,
  iconBg,
  iconColor,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onPress?: () => void;
  iconBg: string;
  iconColor?: string;
}) {
  const { colors } = useAppState();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.helpRow, { backgroundColor: colors.muted + "99" }]}
    >
      <View style={[styles.helpIcon, { backgroundColor: iconBg }]}>{icon}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.label, { color: colors.foreground }]}>{title}</Text>
        <Text style={[styles.hint, { color: colors.mutedForeground }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    width: 44,
    height: 24,
    borderRadius: 999,
    padding: 2,
    justifyContent: "center",
    flexShrink: 0,
  },
  thumb: {
    width: 20,
    height: 20,
    borderRadius: 999,
    backgroundColor: "#fff",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  label: { fontFamily: "Nunito_700Bold", fontSize: 14, flexShrink: 1, minWidth: 0 },
  hint: { fontFamily: "Nunito_500Medium", fontSize: 12, marginTop: 2, flexShrink: 1, minWidth: 0 },
  card: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 18,
    marginBottom: 14,
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  cardTitle: { fontFamily: "Nunito_800ExtraBold", fontSize: 14, flexShrink: 1, minWidth: 0 },
  cardSub: { fontFamily: "Nunito_500Medium", fontSize: 12, marginTop: 2, flexShrink: 1, minWidth: 0 },
  chip: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    minWidth: 0,
  },
  fieldLabel: {
    fontFamily: "Nunito_700Bold",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.4,
    marginBottom: 8,
    flexShrink: 1,
    minWidth: 0,
  },
  helpRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    marginBottom: 8,
    width: "100%",
    maxWidth: "100%",
    boxSizing: "border-box",
  },
  helpIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
});
