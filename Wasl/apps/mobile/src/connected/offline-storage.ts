import AsyncStorage from '@react-native-async-storage/async-storage';
import { OFFLINE_OWNER_KEY, offlineKey, offlineOwner, type Locale, type MeDto, type OfflineDraft, type OfflineOwner } from '@wasl/shared';

export async function rememberOfflineOwner(user: MeDto | null, locale: Locale) {
  const owner = offlineOwner(user, locale);
  try {
    if (owner) await AsyncStorage.setItem(OFFLINE_OWNER_KEY, JSON.stringify(owner));
    else await AsyncStorage.removeItem(OFFLINE_OWNER_KEY);
  } catch { /* Connected access still works if local storage is unavailable. */ }
}

export async function savedOfflineOwner(): Promise<OfflineOwner | null> {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_OWNER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export async function loadOfflinePacks(owner: OfflineOwner): Promise<OfflineDraft[]> {
  const raw = await AsyncStorage.getItem(offlineKey(owner));
  const rows: OfflineDraft[] = raw ? JSON.parse(raw) : [];
  return rows.filter(row => row.pack.studentId === owner.studentId && row.pack.schoolId === owner.schoolId);
}

let tail = Promise.resolve<unknown>(undefined);
export function changeOfflinePacks(owner: OfflineOwner, update: (rows: OfflineDraft[]) => OfflineDraft[]) {
  const operation = tail.then(async () => {
    const current = await savedOfflineOwner();
    if (current?.studentId !== owner.studentId || current.schoolId !== owner.schoolId) throw new Error('Offline account changed');
    const next = update(await loadOfflinePacks(owner));
    const text = JSON.stringify(next);
    if (text.length > 850_000) throw new Error('Remove an old pack before saving another');
    await AsyncStorage.setItem(offlineKey(owner), text);
    return next;
  });
  tail = operation.catch(() => undefined);
  return operation;
}
