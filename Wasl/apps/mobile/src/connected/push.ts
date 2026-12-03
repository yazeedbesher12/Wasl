import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';

type Api = { call: <T>(path: string, method?: string, body?: unknown) => Promise<T> };
let registered: string | undefined;

/**
 * Registers this device's Expo push token for the signed-in member.
 * Push needs the user's permission and an EAS project id (app.json extra.eas.projectId);
 * without either, the app keeps working and simply receives in-app notifications only.
 */
export async function registerPush(api: Api) {
  if (Platform.OS === 'web') return;
  try {
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return;
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await api.call('devices', 'POST', { token, platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID' });
    registered = token;
  } catch {
    // Push is optional; never block the session on it.
  }
}

/** Called before sign-out so the next person on this device does not receive this member's alerts. */
export async function unregisterPush(api: Api) {
  if (!registered) return;
  const token = registered;
  registered = undefined;
  try { await api.call('devices/unregister', 'POST', { token }); } catch { /* The session may already be gone. */ }
}
