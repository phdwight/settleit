'use client';

import { useId, useState } from 'react';
import type { ReceiptScannerConfig, VisionProvider } from '@/lib/types';
import {
  API_KEY_URLS,
  DEFAULT_VISION_MODELS,
  clearScannerConfig,
  saveScannerConfig,
} from '@/lib/scannerSettings';
import { useScannerConfig } from '@/hooks/useScannerConfig';
import { messages } from '@/lib/messages';

interface ScannerSettingsFormProps {
  onSaved?: (config: ReceiptScannerConfig) => void;
  onCleared?: () => void;
  compact?: boolean;
}

const PROVIDERS: VisionProvider[] = ['gemini', 'openai', 'anthropic'];

export function ScannerSettingsForm({
  onSaved,
  onCleared,
  compact = false,
}: ScannerSettingsFormProps) {
  const baseId = useId();
  const savedConfig = useScannerConfig();
  const [provider, setProvider] = useState<VisionProvider>(
    () => savedConfig?.provider ?? 'gemini'
  );
  const [apiKey, setApiKey] = useState(() => savedConfig?.apiKey ?? '');
  const [model, setModel] = useState(
    () => savedConfig?.model ?? DEFAULT_VISION_MODELS.gemini
  );
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');

  const handleProviderChange = (next: VisionProvider) => {
    const prevDefault = DEFAULT_VISION_MODELS[provider];
    setProvider(next);
    if (!model.trim() || model.trim() === prevDefault) {
      setModel(DEFAULT_VISION_MODELS[next]);
    }
    setStatus('');
  };

  const handleSave = () => {
    const trimmedKey = apiKey.trim();
    if (!trimmedKey) {
      setError(messages.scanner.missingKeyError);
      setStatus('');
      return;
    }
    setError('');
    const nextConfig: ReceiptScannerConfig = {
      provider,
      apiKey: trimmedKey,
      model: model.trim() || DEFAULT_VISION_MODELS[provider],
    };
    if (!saveScannerConfig(nextConfig)) {
      setError(messages.scanner.saveFailedError);
      setStatus('');
      return;
    }
    setStatus(messages.scanner.savedStatus);
    onSaved?.(nextConfig);
  };

  const handleClear = () => {
    clearScannerConfig();
    setApiKey('');
    setError('');
    setStatus(messages.scanner.clearedStatus);
    onCleared?.();
  };

  const apiKeyInputId = `${baseId}-key`;
  const modelInputId = `${baseId}-model`;
  const modelHintId = `${baseId}-model-hint`;

  const fields = (
    <>
      {error && (
        <p role="alert" className="error-msg">
          {error}
        </p>
      )}
      {status && (
        <p role="status" aria-live="polite" className="scanner-status-ok">
          {status}
        </p>
      )}

      <fieldset className="form-group scanner-fieldset">
        <legend className="label">{messages.scanner.providerLegend}</legend>
        <div className="radio-group">
          {PROVIDERS.map(option => {
            const optionId = `${baseId}-provider-${option}`;
            return (
              <label key={option} htmlFor={optionId} className="radio-option">
                <input
                  id={optionId}
                  type="radio"
                  name={`${baseId}-provider`}
                  value={option}
                  checked={provider === option}
                  onChange={() => handleProviderChange(option)}
                />
                <span>{messages.scanner.providerNames[option]}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="form-group">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={apiKeyInputId} className="label">
            {messages.scanner.apiKeyLabel}
          </label>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-pressed={showKey}
            onClick={() => setShowKey(prev => !prev)}
          >
            {showKey ? messages.scanner.hideKey : messages.scanner.showKey}
          </button>
        </div>
        <input
          id={apiKeyInputId}
          type={showKey ? 'text' : 'password'}
          value={apiKey}
          onChange={e => {
            setApiKey(e.target.value);
            if (error) setError('');
          }}
          placeholder={messages.scanner.apiKeyPlaceholder(messages.scanner.providerNames[provider])}
          className="input font-mono"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={error ? 'true' : undefined}
        />
        <a
          href={API_KEY_URLS[provider]}
          target="_blank"
          rel="noopener noreferrer"
          className="self-start text-xs underline text-[var(--text-secondary)] hover:text-[var(--text)]"
        >
          {messages.scanner.getKeyLink(messages.scanner.providerNames[provider])}
          <span className="sr-only"> {messages.scanner.getKeyLinkNewTab}</span>
        </a>
      </div>

      <div className="form-group">
        <label htmlFor={modelInputId} className="label">
          {messages.scanner.modelLabel}
        </label>
        <input
          id={modelInputId}
          type="text"
          value={model}
          onChange={e => setModel(e.target.value)}
          className="input font-mono"
          aria-describedby={modelHintId}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
        />
        <span id={modelHintId} className="text-xs text-[var(--muted)]">
          {messages.scanner.modelHint}
        </span>
      </div>

      <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
        {messages.scanner.privacyNote}
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          type={compact ? 'button' : 'submit'}
          onClick={compact ? handleSave : undefined}
          className="btn btn-primary flex-1"
        >
          {messages.scanner.saveButton}
        </button>
        {savedConfig && (
          <button type="button" onClick={handleClear} className="btn btn-ghost">
            {messages.scanner.removeButton}
          </button>
        )}
      </div>
    </>
  );

  // Never nest a <form> inside another <form> (e.g. inline inside ExpenseForm).
  if (compact) {
    return (
      <div
        className="scanner-panel space-y-3"
        onKeyDown={e => {
          // Inline inside another form: Enter must save these settings rather
          // than submit the surrounding form.
          if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.type !== 'radio') {
            e.preventDefault();
            handleSave();
          }
        }}
      >
        {fields}
      </div>
    );
  }

  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        handleSave();
      }}
      className="space-y-4"
      noValidate
    >
      {fields}
    </form>
  );
}
