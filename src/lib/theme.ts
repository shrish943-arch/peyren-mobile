export type ThemeName = "light" | "dark";

export interface Palette {
  background: string;
  foreground: string;
  card: string;
  primary: string;
  primaryForeground: string;
  secondary: string;
  secondaryForeground: string;
  muted: string;
  mutedForeground: string;
  accent: string;
  accentForeground: string;
  destructive: string;
  success: string;
  warning: string;
  warningForeground: string;
  border: string;
  gradClay1: string;
  gradClay2: string;
  gradPri1: string;
  gradPri2: string;
  gradAcc1: string;
  gradAcc2: string;
  shadow: string;
}

export const light: Palette = {
  background: "#F9F3E9",
  foreground: "#39271A",
  card: "#FEFAF2",
  primary: "#E06B39",
  primaryForeground: "#FFFBF4",
  secondary: "#EFE3CF",
  secondaryForeground: "#4E3829",
  muted: "#F0E9DC",
  mutedForeground: "#7E6E61",
  accent: "#36BABA",
  accentForeground: "#001C25",
  destructive: "#E2484F",
  success: "#4AB074",
  warning: "#EEBC4A",
  warningForeground: "#412805",
  border: "#E6DDCE",
  gradClay1: "#FFFFFB",
  gradClay2: "#F2EADD",
  gradPri1: "#F2874C",
  gradPri2: "#D85734",
  gradAcc1: "#5ECBCB",
  gradAcc2: "#00A6B5",
  shadow: "#8B7355",
};

export const dark: Palette = {
  background: "#271D15",
  foreground: "#F0EAE1",
  card: "#34291F",
  primary: "#E97C48",
  primaryForeground: "#21110A",
  secondary: "#42352B",
  secondaryForeground: "#EDE7DE",
  muted: "#3E332A",
  mutedForeground: "#ADA397",
  accent: "#41B2B2",
  accentForeground: "#01151B",
  destructive: "#E85856",
  success: "#59B47D",
  warning: "#E4B750",
  warningForeground: "#2E1A01",
  border: "#4B4037",
  gradClay1: "#3F3327",
  gradClay2: "#2F241C",
  gradPri1: "#F49157",
  gradPri2: "#DB633C",
  gradAcc1: "#50BFBE",
  gradAcc2: "#0099A6",
  shadow: "#0A0705",
};

export function palette(theme: ThemeName): Palette {
  return theme === "dark" ? dark : light;
}

export function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");
}

export function toneColor(t: Palette, tone: "success" | "warning" | "accent" | "default" | "danger") {
  if (tone === "success") return t.success;
  if (tone === "warning") return t.warning;
  if (tone === "accent") return t.accent;
  if (tone === "danger") return t.destructive;
  return t.mutedForeground;
}
