import Storage from 'expo-sqlite/kv-store';

/** Small JSON values kept on the device (iOS/Android: SQLite). */
export const kv = {
  async get<T>(key: string): Promise<T | null> {
    try {
      const raw = await Storage.getItemAsync(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  async set(key: string, value: unknown): Promise<void> {
    await Storage.setItemAsync(key, JSON.stringify(value));
  },
  async remove(key: string): Promise<void> {
    await Storage.removeItemAsync(key);
  },
};
