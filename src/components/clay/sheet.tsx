import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ClaySurface, IconWell } from "@/components/clay/clay";
import { useAppState } from "@/lib/app-state";

export function ClaySheet({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const { colors } = useAppState();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <ClaySurface radius={40} style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 24) }]}>
          <View style={[styles.handle, { backgroundColor: colors.mutedForeground + "4D" }]} />
          <View style={styles.head}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={[styles.sub, { color: colors.mutedForeground }]} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            <Pressable onPress={onClose}>
              <IconWell>
                <X size={16} color={colors.foreground} />
              </IconWell>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">{children}</ScrollView>
        </ClaySurface>
      </View>
    </Modal>
  );
}

export function SheetRow({ label, value }: { label: string; value: React.ReactNode }) {
  const { colors } = useAppState();
  return (
    <View style={styles.row}>
      <Text style={[styles.rowLabel, { color: colors.mutedForeground }]}>{label}</Text>
      {typeof value === "string" ? (
        <Text style={[styles.rowValue, { color: colors.foreground }]}>{value}</Text>
      ) : (
        value
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(40, 28, 18, 0.35)",
  },
  sheet: {
    maxHeight: "88%",
    padding: 24,
  },
  handle: {
    alignSelf: "center",
    width: 48,
    height: 6,
    borderRadius: 999,
    marginBottom: 16,
  },
  head: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    marginBottom: 16,
  },
  title: {
    fontFamily: "Baloo2_800ExtraBold",
    fontSize: 20,
  },
  sub: {
    fontFamily: "Nunito_500Medium",
    fontSize: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  rowLabel: {
    fontFamily: "Nunito_500Medium",
    fontSize: 13,
  },
  rowValue: {
    fontFamily: "Nunito_800ExtraBold",
    fontSize: 13,
  },
});
