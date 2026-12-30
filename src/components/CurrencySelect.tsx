'use client';

import { useRef, useState } from 'react';
import { COMMON_CURRENCIES, getCurrencyInfo, normalizeCurrency } from '@/lib/currency';
import { messages } from '@/lib/messages';

const CUSTOM_OPTION = '__custom__';

interface CurrencySelectProps {
  id: string;
  label: string;
  value: string;
  onChange: (code: string) => void;
  onPendingCodeChange?: (raw: string | null) => void;
  eventCurrencies?: string[];
  allowEmpty?: boolean;
  disabled?: boolean;
}

function formatOptionLabel(code: string): string {
  const info = getCurrencyInfo(code);
  if (!info) return `${code} — ${messages.currency.customCurrencyName}`;
  return info.symbol === info.code
    ? `${info.code} — ${info.name}`
    : `${info.code} (${info.symbol}) — ${info.name}`;
}

export function CurrencySelect({
  id,
  label,
  value,
  onChange,
  onPendingCodeChange,
  eventCurrencies = [],
  allowEmpty = false,
  disabled = false,
}: CurrencySelectProps) {
  const selectRef = useRef<HTMLSelectElement>(null);
  const normalizedValue = normalizeCurrency(value) ?? '';
  const [trackedValue, setTrackedValue] = useState(normalizedValue);
  const [customMode, setCustomMode] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const [customError, setCustomError] = useState('');

  if (trackedValue !== normalizedValue) {
    setTrackedValue(normalizedValue);
    if (customMode) {
      setCustomMode(false);
      setCustomInput('');
      setCustomError('');
    }
  }

  const showEmptyOption = allowEmpty || normalizedValue === '';

  const inEventSet = new Set<string>();
  const inEventCodes: string[] = [];
  for (const raw of eventCurrencies) {
    const code = normalizeCurrency(raw);
    if (code && !inEventSet.has(code)) {
      inEventSet.add(code);
      inEventCodes.push(code);
    }
  }
  if (normalizedValue && !getCurrencyInfo(normalizedValue) && !inEventSet.has(normalizedValue)) {
    inEventSet.add(normalizedValue);
    inEventCodes.push(normalizedValue);
  }

  const remainingCommon = COMMON_CURRENCIES.filter(option => !inEventSet.has(option.code));

  const customInputId = `${id}-custom`;
  const customErrorId = `${id}-custom-error`;

  const applyCustomCode = () => {
    const code = normalizeCurrency(customInput);
    if (!code) {
      setCustomError(messages.currency.invalidCodeError);
      return;
    }
    onChange(code);
    onPendingCodeChange?.(null);
    setCustomMode(false);
    setCustomInput('');
    setCustomError('');
    selectRef.current?.focus();
  };

  const cancelCustomMode = () => {
    onPendingCodeChange?.(null);
    setCustomMode(false);
    setCustomInput('');
    setCustomError('');
    selectRef.current?.focus();
  };

  return (
    <div className="form-group">
      <label htmlFor={id} className="label">{label}</label>
      <select
        ref={selectRef}
        id={id}
        name={id}
        value={customMode ? CUSTOM_OPTION : normalizedValue}
        disabled={disabled}
        onChange={e => {
          const next = e.target.value;
          if (next === CUSTOM_OPTION) {
            setCustomMode(true);
            setCustomInput('');
            setCustomError('');
            onPendingCodeChange?.('');
            return;
          }
          setCustomMode(false);
          setCustomInput('');
          setCustomError('');
          onPendingCodeChange?.(null);
          onChange(next);
        }}
        className="input"
      >
        {showEmptyOption && (
          <option value="">{messages.currency.noneOption}</option>
        )}
        {inEventCodes.length > 0 && (
          <optgroup label={messages.currency.inEventGroup}>
            {inEventCodes.map(code => (
              <option key={code} value={code}>
                {formatOptionLabel(code)}
              </option>
            ))}
          </optgroup>
        )}
        <optgroup label={messages.currency.commonGroup}>
          {remainingCommon.map(option => (
            <option key={option.code} value={option.code}>
              {formatOptionLabel(option.code)}
            </option>
          ))}
        </optgroup>
        <option value={CUSTOM_OPTION}>{messages.currency.customOption}</option>
      </select>

      {customMode && (
        <div className="currency-custom-wrap">
          <div className="currency-custom-row">
            <input
              id={customInputId}
              name={customInputId}
              type="text"
              value={customInput}
              onChange={e => {
                const next = e.target.value;
                setCustomInput(next);
                onPendingCodeChange?.(next);
                if (customError) setCustomError('');
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  if (e.nativeEvent.isComposing) return;
                  e.preventDefault();
                  applyCustomCode();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.nativeEvent.stopPropagation();
                  cancelCustomMode();
                }
              }}
              placeholder={messages.currency.customPlaceholder}
              aria-label={messages.currency.customCodeLabel}
              aria-invalid={customError ? 'true' : undefined}
              aria-describedby={customError ? customErrorId : undefined}
              className="input font-mono currency-custom-input"
              maxLength={12}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              disabled={disabled}
              autoFocus
            />
            <button
              type="button"
              onClick={applyCustomCode}
              className="btn btn-primary btn-sm flex-shrink-0"
              disabled={disabled}
            >
              {messages.currency.applyCustomButton}
            </button>
            <button
              type="button"
              onClick={cancelCustomMode}
              className="btn btn-ghost btn-sm flex-shrink-0"
              disabled={disabled}
            >
              {messages.currency.cancelCustomButton}
            </button>
          </div>
          {customError && (
            <p id={customErrorId} role="alert" className="text-xs text-[var(--danger-text)]">
              {customError}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
