import AsyncStorage from "@react-native-async-storage/async-storage";

const RESET_PASSWORD_URL_KEY = "peyren-reset-password-url";

export function redirectSystemPath(event: {
  path: string;
  initial: boolean;
}): string | null {
  // Preserve the full URL (including the #fragment with session tokens)
  // when Expo Router handles the native deep link, so the reset-password
  // screen can read the session tokens even if Expo Router drops the fragment.
  if (event.path.includes("peyren://reset-password")) {
    void AsyncStorage.setItem(RESET_PASSWORD_URL_KEY, event.path);
    return "/reset-password";
  }
  return null;
}
