import {
  DEFAULT_VISION_MODELS,
  SCANNER_STORAGE_KEY,
  clearScannerConfig,
  getScannerConfigSnapshot,
  loadScannerConfig,
  saveScannerConfig,
  subscribeScannerConfig,
} from '@/lib/scannerSettings';

describe('scannerSettings', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns null when nothing is saved', () => {
    expect(loadScannerConfig()).toBeNull();
  });

  it('saves and loads trimmed gemini config under a dedicated key', () => {
    saveScannerConfig({ provider: 'gemini', apiKey: '  AIza-test  ', model: '  ' });
    expect(localStorage.getItem('settleit_state')).toBeNull();
    expect(localStorage.getItem(SCANNER_STORAGE_KEY)).toBeTruthy();
    expect(loadScannerConfig()).toEqual({
      provider: 'gemini',
      apiKey: 'AIza-test',
      model: DEFAULT_VISION_MODELS.gemini,
    });
  });

  it('saves and loads an anthropic config with its default model', () => {
    saveScannerConfig({ provider: 'anthropic', apiKey: 'sk-ant-test', model: '' });
    expect(loadScannerConfig()).toEqual({
      provider: 'anthropic',
      apiKey: 'sk-ant-test',
      model: 'claude-opus-5-6',
    });
  });

  it('saves and loads custom openai model', () => {
    saveScannerConfig({ provider: 'openai', apiKey: 'sk-test', model: 'gpt-4.1-mini' });
    expect(loadScannerConfig()).toEqual({
      provider: 'openai',
      apiKey: 'sk-test',
      model: 'gpt-4.1-mini',
    });
  });

  it('defaults Gemini model to gemini-3.8-flash and falls back on omitted or blank stored model', () => {
    expect(DEFAULT_VISION_MODELS.gemini).toBe('gemini-3.8-flash');

    localStorage.setItem(
      SCANNER_STORAGE_KEY,
      JSON.stringify({ provider: 'gemini', apiKey: 'AIza-omitted' })
    );
    expect(loadScannerConfig()).toEqual({
      provider: 'gemini',
      apiKey: 'AIza-omitted',
      model: 'gemini-3.8-flash',
    });

    localStorage.setItem(
      SCANNER_STORAGE_KEY,
      JSON.stringify({ provider: 'gemini', apiKey: 'AIza-blank', model: '   ' })
    );
    expect(loadScannerConfig()).toEqual({
      provider: 'gemini',
      apiKey: 'AIza-blank',
      model: 'gemini-3.8-flash',
    });

    localStorage.setItem(
      SCANNER_STORAGE_KEY,
      JSON.stringify({ provider: 'gemini', apiKey: 'AIza-custom', model: 'gemini-2.5-pro' })
    );
    expect(loadScannerConfig()).toEqual({
      provider: 'gemini',
      apiKey: 'AIza-custom',
      model: 'gemini-2.5-pro',
    });
  });

  it('clears config when saving an empty API key', () => {
    saveScannerConfig({ provider: 'gemini', apiKey: 'AIza-test', model: 'gemini-3.8-flash' });
    saveScannerConfig({ provider: 'gemini', apiKey: '   ', model: 'gemini-3.8-flash' });
    expect(loadScannerConfig()).toBeNull();
  });

  it('handles corrupt or invalid stored values gracefully', () => {
    localStorage.setItem(SCANNER_STORAGE_KEY, 'not-json');
    expect(loadScannerConfig()).toBeNull();

    localStorage.setItem(
      SCANNER_STORAGE_KEY,
      JSON.stringify({ provider: 'unknown', apiKey: 'abc', model: 'x' })
    );
    expect(loadScannerConfig()).toBeNull();

    localStorage.setItem(
      SCANNER_STORAGE_KEY,
      JSON.stringify({ provider: 'openai', apiKey: '  ', model: 'gpt-4o-mini' })
    );
    expect(loadScannerConfig()).toBeNull();
  });

  it('clears saved config explicitly', () => {
    saveScannerConfig({ provider: 'openai', apiKey: 'sk-test', model: 'gpt-4o-mini' });
    clearScannerConfig();
    expect(loadScannerConfig()).toBeNull();
  });

  it('returns referentially stable snapshots and notifies subscribers on save/clear', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeScannerConfig(listener);

    saveScannerConfig({ provider: 'gemini', apiKey: 'AIza-1', model: 'gemini-3.8-flash' });
    expect(listener).toHaveBeenCalledTimes(1);
    const snap1 = getScannerConfigSnapshot();
    const snap2 = getScannerConfigSnapshot();
    expect(snap1).toBe(snap2);

    clearScannerConfig();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(getScannerConfigSnapshot()).toBeNull();

    unsubscribe();
    saveScannerConfig({ provider: 'openai', apiKey: 'sk-2', model: 'gpt-4o-mini' });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
