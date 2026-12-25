/**
 * MSG91 OTP client for mobile app.
 * Uses MSG91 React Native Widget SDK for OTP delivery and verification.
 * Server-side verification of widget access token via Supabase Edge Function.
 * 
 * SECURITY:
 * - All requests include the user's session JWT for authentication
 * - User ID is derived from JWT on server, never from client input
 * - MSG91 Auth Key stays server-side in Edge Function secrets
 * - Phone number is validated before sending to Edge Functions
 */

import { supabase } from '@/lib/supabase';

export interface VerifyWidgetResult {
  success: boolean;
  phone?: string;
  phone_verified?: boolean;
  error?: string;
  code?: string;
}

/**
 * Gets the current session token for authenticated requests.
 */
async function getSessionToken(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.access_token ?? null;
}

/**
 * Verifies the MSG91 widget access token server-side and updates user profile.
 * Called after the MSG91 Widget SDK completes OTP verification.
 * Requires authenticated user session.
 */
export async function verifyWidgetAccessToken(
  accessToken: string,
  phone: string
): Promise<VerifyWidgetResult> {
  try {
    const token = await getSessionToken();
    if (!token) {
      return { success: false, error: 'Authentication required.', code: 'AUTH_REQUIRED' };
    }

    const { data, error } = await supabase.functions.invoke('verify-mobile-widget-token', {
      body: { accessToken, phone },
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (error) {
      let serverDetails = 'No response body available';
      try {
        if (error.context instanceof Response) {
          serverDetails = await error.context.clone().text();
        }
      } catch {
        serverDetails = 'Could not read error response';
      }
      if (__DEV__) {
        console.error('[verifyWidgetAccessToken] Edge function error:', {
          message: error.message,
          details: serverDetails,
        });
      }
      return { success: false, error: error.message || 'Server verification failed.', code: 'EDGE_FUNCTION_ERROR' };
    }

    return data as VerifyWidgetResult;
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Network error. Please try again.';
    if (__DEV__) console.error('[verifyWidgetAccessToken] Unexpected error:', e);
    return { success: false, error: message, code: 'NETWORK_ERROR' };
  }
}

/**
 * Formats a phone number for display (with + prefix).
 */
export function formatPhoneDisplay(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return phone;
}

/**
 * Validates an Indian phone number format.
 */
export function isValidIndianPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  let number = digits;
  if (digits.length === 12 && digits.startsWith('91')) number = digits.slice(2);
  if (digits.length === 13 && digits.startsWith('091')) number = digits.slice(3);
  return /^[6-9]\d{9}$/.test(number);
}