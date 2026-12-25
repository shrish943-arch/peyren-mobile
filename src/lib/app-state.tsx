import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { palette, type Palette, type ThemeName } from "@/lib/theme";
import { withTimeout } from "@/lib/async";

const THEME_KEY = "peyren-mobile-theme";

interface Ctx {
  theme: ThemeName;
  colors: Palette;
  hydrated: boolean;
  setTheme: (theme: ThemeName) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<Ctx>({
  theme: "light",
  colors: palette("light"),
  hydrated: false,
  setTheme: () => {},
  toggleTheme: () => {},
});

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeName>("light");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    withTimeout(AsyncStorage.getItem(THEME_KEY), 2500, "Theme restore")
      .then((raw) => {
        if (raw === "dark" || raw === "light") setThemeState(raw);
      })
      .catch(() => {})
      .finally(() => setHydrated(true));
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    AsyncStorage.setItem(THEME_KEY, theme).catch(() => {});
  }, [theme, hydrated]);

  const setTheme = useCallback((next: ThemeName) => setThemeState(next), []);
  const toggleTheme = useCallback(
    () => setThemeState((t) => (t === "dark" ? "light" : "dark")),
    [],
  );

  const value = useMemo(
    () => ({ theme, colors: palette(theme), hydrated, setTheme, toggleTheme }),
    [theme, hydrated, setTheme, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Theme + palette. Auth lives in `useAuth`. */
export function useAppState() {
  return useContext(ThemeContext);
}

export { formatPhoneDisplay } from "@/lib/format";
