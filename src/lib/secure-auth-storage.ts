import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

const secureOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED,
};

const metadataKey = (key: string) => `${key}.session-metadata`;
const accessTokenKey = (key: string) => `${key}.access-token`;
const refreshTokenKey = (key: string) => `${key}.refresh-token`;

function parseSession(value: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function isSession(value: Record<string, unknown> | null): value is Record<string, unknown> & {
  access_token: string;
  refresh_token: string;
} {
  return typeof value?.access_token === "string" &&
    typeof value.refresh_token === "string" &&
    value.access_token.length > 0 &&
    value.refresh_token.length > 0;
}

function withoutTokens(session: Record<string, unknown>) {
  const metadata = { ...session };
  delete metadata.access_token;
  delete metadata.refresh_token;
  return metadata;
}

/**
 * Keep Supabase access/refresh tokens in Android Keystore-backed SecureStore.
 * Non-secret session metadata remains in AsyncStorage so large user payloads
 * do not hit SecureStore's platform payload limits.
 *
 * Existing plaintext AsyncStorage sessions are migrated on first read. The
 * legacy value is deleted only after both tokens and metadata are persisted.
 */
export const secureAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    // Supabase PKCE verifiers are credentials too; store them directly in Keystore.
    if (key.endsWith("-code-verifier")) {
      return SecureStore.getItemAsync(key, secureOptions);
    }

    const metadata = await AsyncStorage.getItem(metadataKey(key));
    if (metadata !== null) {
      const parsedMetadata = parseSession(metadata);
      if (!parsedMetadata) {
        await AsyncStorage.removeItem(metadataKey(key));
        return null;
      }

      const [accessToken, refreshToken] = await Promise.all([
        SecureStore.getItemAsync(accessTokenKey(key), secureOptions),
        SecureStore.getItemAsync(refreshTokenKey(key), secureOptions),
      ]);

      // Fail closed. Never fall back to a plaintext token if secure storage
      // has been cleared or invalidated.
      if (!accessToken || !refreshToken) return null;

      return JSON.stringify({
        ...parsedMetadata,
        access_token: accessToken,
        refresh_token: refreshToken,
      });
    }

    // One-time migration from the previous AsyncStorage-only configuration.
    const legacyValue = await AsyncStorage.getItem(key);
    if (legacyValue !== null) {
      const legacySession = parseSession(legacyValue);

      if (isSession(legacySession)) {
        await SecureStore.setItemAsync(accessTokenKey(key), legacySession.access_token, secureOptions);
        await SecureStore.setItemAsync(refreshTokenKey(key), legacySession.refresh_token, secureOptions);
        await AsyncStorage.setItem(metadataKey(key), JSON.stringify(withoutTokens(legacySession)));
        await AsyncStorage.removeItem(key);

        return JSON.stringify({
          ...withoutTokens(legacySession),
          access_token: legacySession.access_token,
          refresh_token: legacySession.refresh_token,
        });
      }

      // Non-session auth values (if introduced by Supabase) are also moved
      // out of plaintext storage and fail closed if they cannot be secured.
      await SecureStore.setItemAsync(key, legacyValue, secureOptions);
      await AsyncStorage.removeItem(key);
      return legacyValue;
    }

    return SecureStore.getItemAsync(key, secureOptions);
  },

  async setItem(key: string, value: string): Promise<void> {
    if (key.endsWith("-code-verifier")) {
      await SecureStore.setItemAsync(key, value, secureOptions);
      return;
    }

    const session = parseSession(value);
    if (isSession(session)) {
      // Persist credentials first. Metadata is committed only after both
      // secure writes succeed, preventing partially written sessions.
      await SecureStore.setItemAsync(accessTokenKey(key), session.access_token, secureOptions);
      await SecureStore.setItemAsync(refreshTokenKey(key), session.refresh_token, secureOptions);
      await AsyncStorage.setItem(metadataKey(key), JSON.stringify(withoutTokens(session)));
      await AsyncStorage.removeItem(key);
      return;
    }

    await SecureStore.setItemAsync(key, value, secureOptions);
  },

  async removeItem(key: string): Promise<void> {
    await Promise.all([
      AsyncStorage.removeItem(key),
      AsyncStorage.removeItem(metadataKey(key)),
      SecureStore.deleteItemAsync(accessTokenKey(key)),
      SecureStore.deleteItemAsync(refreshTokenKey(key)),
      SecureStore.deleteItemAsync(key),
    ]);
  },
};
