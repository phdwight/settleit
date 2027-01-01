import type { AppState, IStorageService } from './types';
import { generateId } from './generateId';

export const STORAGE_KEY = 'settleit_state';

export class StorageService implements IStorageService {
  load(): AppState | null {
    if (typeof window === 'undefined') return null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      // Migrate legacy data (pre-events format)
      if (parsed && Array.isArray(parsed.participants) && !parsed.events) {
        const event = {
          id: generateId(),
          name: 'My Event',
          createdAt: Date.now(),
          participants: parsed.participants,
          expenses: parsed.expenses ?? [],
          payments: [],
        };
        return { events: [event], activeEventId: event.id };
      }
      if (!parsed || !Array.isArray(parsed.events)) return null;
      return parsed as AppState;
    } catch {
      return null;
    }
  }

  /** Returns false when the write failed (storage full or unavailable). */
  save(state: AppState): boolean {
    if (typeof window === 'undefined') return true;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch {
      return false;
    }
  }

  clear(): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(STORAGE_KEY);
  }
}
