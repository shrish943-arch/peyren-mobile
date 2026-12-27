import { Platform } from "react-native";
import { useEffect, useRef } from "react";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { useAppState } from "@/lib/app-state";

const PUSH_TOKEN_KEY = "@peyren_push_token";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export type PushRoute = {
  route?: string;
  id?: string;
};

export function parsePushData(data: unknown): PushRoute {
  if (!data || typeof data !== "object") return {};
  const d = data as Record<string, unknown>;
  return {
    route: typeof d.route === "string" ? d.route : undefined,
    id: typeof d.id === "string" ? d.id : undefined,
  };
}

export function isAllowedRoute(role: string, route: string): boolean {
  return role === "owner" ? route.startsWith("/owner") : route.startsWith("/tenant");
}

export async function registerPushToken(userId: string): Promise<string | null> {
  if (!Device.isDevice) {
    if (__DEV__) console.warn("[push] must use a physical device for push notifications");
    return null;
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (finalStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== "granted") {
    if (__DEV__) console.warn("[push] notification permission not granted");
    return null;
  }

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Default",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#023c69",
      sound: "default",
    });
  }

  let token: string | null = null;
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({
      projectId: "2b40559e-dbb9-49bc-b137-25723c343979",
    });
    token = data;
  } catch (e) {
    if (__DEV__) console.warn("[push] getExpoPushTokenAsync failed", e);
    return null;
  }

  if (!token) return null;

  const { error } = await supabase.rpc("register_push_token", { p_token: token });
  if (error) {
    if (__DEV__) console.warn("[push] register_push_token failed", error);
    return null;
  }
  await AsyncStorage.setItem(PUSH_TOKEN_KEY, token);
  return token;
}

export async function getStoredPushToken(): Promise<string | null> {
  try {
    return await AsyncStorage.getItem(PUSH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function unregisterPushToken(token?: string | null): Promise<void> {
  const t = token ?? (await getStoredPushToken());
  if (!t) return;
  const { error } = await supabase.rpc("unregister_push_token", { p_token: t });
  if (error && __DEV__) console.warn("[push] unregister_push_token failed", error);
  await AsyncStorage.removeItem(PUSH_TOKEN_KEY).catch(() => {});
}

export function usePushRegistration() {
  const { user } = useAuth();

  useEffect(() => {
    if (!user) return;
    void registerPushToken(user.id).catch(() => {});
  }, [user]);
}

export function usePushTapHandler() {
  const router = useRouter();
  const { profile, loading: authLoading } = useAuth();
  const { colors } = useAppState();
  const role = profile?.role ?? "tenant";
  const handled = useRef(false);

  const handleResponse = (response: Notifications.NotificationResponse) => {
    const data = parsePushData(response.notification.request.content.data);
    if (!data.route) return;
    if (!isAllowedRoute(role, data.route)) return;
    if (data.id) {
      void supabase
        .from("notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("id", data.id)
        .is("read_at", null);
    }
    void router.push(data.route);
  };

  useEffect(() => {
    // Wait until the user profile has loaded before routing.
    if (authLoading || !profile) return;

    // Foreground / background (app already open)
    const responseListener = Notifications.addNotificationResponseReceivedListener(handleResponse);

    // Closed / killed (app launched from notification) — handle only once.
    if (!handled.current) {
      handled.current = true;
      Notifications.getLastNotificationResponseAsync().then((response) => {
        if (response) handleResponse(response);
      });
    }

    return () => {
      responseListener.remove();
    };
  }, [authLoading, profile, role, handleResponse]);

  return () => {};
}
