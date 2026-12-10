import React from "react";
import { View } from "react-native";
import Svg, { Circle, Polyline, Defs, LinearGradient, Stop } from "react-native-svg";
import { useAppState } from "@/lib/app-state";

export function BarPairChart({
  data,
}: {
  data: { month: string; collected: number; due: number }[];
}) {
  const { colors } = useAppState();
  const max = Math.max(...data.map((d) => Math.max(d.collected, d.due)), 1);
  return (
    <View style={{ height: 160, flexDirection: "row", alignItems: "flex-end", gap: 10, paddingTop: 8 }}>
      {data.map((d) => (
        <View key={d.month} style={{ flex: 1, alignItems: "center", gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 3, height: 120 }}>
            <View
              style={{
                width: 10,
                height: (d.due / max) * 120,
                borderRadius: 8,
                backgroundColor: colors.muted,
              }}
            />
            <View
              style={{
                width: 10,
                height: (d.collected / max) * 120,
                borderRadius: 8,
                backgroundColor: colors.primary,
              }}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

export function LineTrend({ data, color }: { data: { month: string; value: number }[]; color: string }) {
  const { colors } = useAppState();
  const w = 320;
  const h = 120;
  const max = Math.max(...data.map((d) => d.value), 1);
  const min = Math.min(...data.map((d) => d.value), 0);
  const pts = data
    .map((d, i) => {
      const x = (i / Math.max(data.length - 1, 1)) * (w - 16) + 8;
      const y = h - 12 - ((d.value - min) / Math.max(max - min, 1)) * (h - 28);
      return `${x},${y}`;
    })
    .join(" ");
  return (
    <Svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`}>
      <Defs>
        <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={color} stopOpacity={0.45} />
          <Stop offset="1" stopColor={color} stopOpacity={0.02} />
        </LinearGradient>
      </Defs>
      <Polyline points={`8,${h - 12} ${pts} ${w - 8},${h - 12}`} fill="url(#fill)" stroke="none" />
      <Polyline points={pts} fill="none" stroke={color} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
      {data.map((d, i) => {
        const x = (i / Math.max(data.length - 1, 1)) * (w - 16) + 8;
        const y = h - 12 - ((d.value - min) / Math.max(max - min, 1)) * (h - 28);
        return <Circle key={d.month} cx={x} cy={y} r={4} fill={color} />;
      })}
    </Svg>
  );
}

export function AreaTrend({ data }: { data: { month: string; units: number }[] }) {
  const { colors } = useAppState();
  return <LineTrend data={data.map((d) => ({ month: d.month, value: d.units }))} color={colors.primary} />;
}
