import { Buffer } from "buffer";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View, Text, Pressable, StyleSheet } from "react-native";
import {
  useFonts,
  Nunito_400Regular,
  Nunito_500Medium,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
} from "@expo-google-fonts/nunito";
import { Baloo2_700Bold, Baloo2_800ExtraBold } from "@expo-google-fonts/baloo-2";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState, Component, ErrorInfo, ReactNode } from "react";
import { AppStateProvider, useAppState } from "@/lib/app-state";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { usePushRegistration, usePushTapHandler } from "@/lib/push-notifications";

// react-native-svg imports Node's `buffer`; provide the polyfill for Expo Go.
if (typeof (globalThis as unknown as { Buffer?: typeof Buffer }).Buffer === "undefined") {
  (globalThis as unknown as { Buffer: typeof Buffer }).Buffer = Buffer;
}

SplashScreen.preventAutoHideAsync().catch(() => {});

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    if (__DEV__) {
      console.error("ErrorBoundary caught:", error, errorInfo);
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      const { colors } = useAppState();
      return (
        <View style={[styles.errorContainer, { backgroundColor: colors.background }]}>
          <Text style={[styles.errorTitle, { color: colors.foreground }]}>Something went wrong</Text>
          <Text style={[styles.errorMessage, { color: colors.mutedForeground }]}>
            {this.state.error?.message ?? "An unexpected error occurred"}
          </Text>
          <Pressable style={[styles.retryButton, { backgroundColor: colors.primary }]} onPress={this.handleRetry}>
            <Text style={styles.retryButtonText}>Retry</Text>
          </Pressable>
        </View>
      );
    }

    return this.props.children;
  }
}

function ThemedStack() {
  const { colors, theme, hydrated } = useAppState();
  const { loading: authLoading, user } = useAuth();

  useEffect(() => {
    // Keep native splash visible until local state and Supabase auth/profile finish.
    if (hydrated && !authLoading) SplashScreen.hideAsync().catch(() => {});
  }, [hydrated, authLoading]);

  usePushTapHandler();
  usePushRegistration();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, width: "100%", maxWidth: "100%" }}>
      <StatusBar style={theme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background, width: "100%", maxWidth: "100%" } }} />
    </View>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  errorTitle: {
    fontFamily: "Nunito_800ExtraBold",
    fontSize: 20,
    marginBottom: 8,
    textAlign: "center",
  },
  errorMessage: {
    fontFamily: "Nunito_500Medium",
    fontSize: 14,
    marginBottom: 24,
    textAlign: "center",
  },
  retryButton: {
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 12,
  },
  retryButtonText: {
    fontFamily: "Nunito_700Bold",
    fontSize: 16,
    color: "#fff",
  },
});

export default function RootLayout() {
  const [loaded, fontError] = useFonts({
    Nunito_400Regular,
    Nunito_500Medium,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
    Baloo2_700Bold,
    Baloo2_800ExtraBold,
  });

  const [fontFallback, setFontFallback] = useState(false);
  const fontsReady = loaded || Boolean(fontError) || fontFallback;

  useEffect(() => {
    const timer = setTimeout(() => setFontFallback(true), 4000);
    return () => clearTimeout(timer);
  }, []);

  if (!fontsReady) return null;

  return (
    <AppStateProvider>
      <AuthProvider>
        <ErrorBoundary>
          <ThemedStack />
        </ErrorBoundary>
      </AuthProvider>
    </AppStateProvider>
  );
}
