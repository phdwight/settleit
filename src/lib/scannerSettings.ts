import type { ReceiptScannerConfig, VisionProvider } from './types';

export const SCANNER_STORAGE_KEY = 'settleit_scanner_config';

export const DEFAULT_VISION_MODELS: Record<VisionProvider, string> = {
  gemini: 'gemini-3.8-flash',
  openai: 'gpt-4o-mini',
  anthropic: 'claude-opus-5-6',
};

/** Where a user creates (and sets up billing for) an API key with each provider. */
export const API_KEY_URLS: Record<VisionProvider, string> = {
  gemini: 'https://aistudio.google.com/apikey',
  openai: 'https://platform.openai.com/api-keys',
  anthropic: 'https://platform.claude.com/settings/keys',
};

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedSnapshot: ReceiptScannerConfig | null = null;

function isVisionProvider(value: unknown): value is VisionProvider {
  return value === 'gemini' || value === 'openai' || value === 'anthropic';
}

function parseRawConfig(raw: string | null): ReceiptScannerConfig | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ReceiptScannerConfig> | null;
    if (!parsed || !isVisionProvider(parsed.provider)) return null;
    const apiKey = typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
    if (!apiKey) return null;
    const rawModel = typeof parsed.model === 'string' ? parsed.model.trim() : '';
    return {
      provider: parsed.provider,
      apiKey,
      model: rawModel || DEFAULT_VISION_MODELS[parsed.provider],
    };
  } catch {
    return null;
  }
}

function notifyListeners(): void {
  cachedRaw = undefined;
  listeners.forEach(listener => listener());
}

export function loadScannerConfig(): ReceiptScannerConfig | null {
  if (typeof window === 'undefined') return null;
  try {
    return parseRawConfig(localStorage.getItem(SCANNER_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function getScannerConfigSnapshot(): ReceiptScannerConfig | null {
  if (typeof window === 'undefined') return null;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SCANNER_STORAGE_KEY);
  } catch {
    return null;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedSnapshot = parseRawConfig(raw);
  }
  return cachedSnapshot;
}

export function getScannerConfigServerSnapshot(): null {
  return null;
}

export function subscribeScannerConfig(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof window === 'undefined') {
    return () => {
      listeners.delete(listener);
    };
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === SCANNER_STORAGE_KEY) {
      cachedRaw = undefined;
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Returns false when the settings could not be written to localStorage. */
export function saveScannerConfig(config: ReceiptScannerConfig): boolean {
  if (typeof window === 'undefined') return false;
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    clearScannerConfig();
    return true;
  }
  const normalized: ReceiptScannerConfig = {
    provider: config.provider,
    apiKey,
    model: config.model.trim() || DEFAULT_VISION_MODELS[config.provider],
  };
  try {
    localStorage.setItem(SCANNER_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    return false;
  }
  notifyListeners();
  return true;
}

export function clearScannerConfig(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(SCANNER_STORAGE_KEY);
  } catch {
    // Storage unavailable - silently fail
  }
  notifyListeners();
}
