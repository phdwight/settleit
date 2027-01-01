'use client';

import { useState } from 'react';
import { useApp } from '@/contexts/AppContext';
import { CurrencySelect } from '@/components/CurrencySelect';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@/lib/currency';
import { messages } from '@/lib/messages';

interface NewEventFormProps {
  onSubmitted?: () => void;
}

export function NewEventForm({ onSubmitted }: NewEventFormProps) {
  const { createEvent } = useApp();
  const [name, setName] = useState('');
  const [defaultCurrency, setDefaultCurrency] = useState(DEFAULT_CURRENCY);
  const [pendingCustomCurrency, setPendingCustomCurrency] = useState<string | null>(null);
  const [currencyResetToken, setCurrencyResetToken] = useState(0);
  const [currencyError, setCurrencyError] = useState('');

  const handleCreate = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    let resolvedCurrency = defaultCurrency;
    if (pendingCustomCurrency !== null) {
      const normalized = normalizeCurrency(pendingCustomCurrency);
      if (!normalized) {
        setCurrencyError(messages.currency.invalidCodeError);
        return;
      }
      resolvedCurrency = normalized;
      setCurrencyResetToken(t => t + 1);
    }
    setCurrencyError('');
    setPendingCustomCurrency(null);
    createEvent(trimmed, resolvedCurrency);
    setName('');
    setDefaultCurrency(DEFAULT_CURRENCY);
    onSubmitted?.();
  };

  return (
    <div className="space-y-4">
      <div className="form-group">
        <label htmlFor="new-event-name" className="label">{messages.events.nameLabel}</label>
        <input
          id="new-event-name"
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              // Without this the same keystroke would activate whatever
              // control receives focus once the sheet closes.
              e.preventDefault();
              handleCreate();
            }
          }}
          placeholder={messages.events.namePlaceholder}
          className="input"
          maxLength={80}
          data-autofocus
        />
      </div>
      <CurrencySelect
        key={currencyResetToken}
        id="new-event-currency"
        label={messages.currency.defaultCurrencyLabel}
        value={defaultCurrency}
        onChange={code => {
          setDefaultCurrency(code);
          setCurrencyError('');
        }}
        onPendingCodeChange={raw => {
          setPendingCustomCurrency(raw);
          setCurrencyError('');
        }}
      />
      {currencyError && (
        <p role="alert" className="text-xs text-[var(--danger-text)]">
          {currencyError}
        </p>
      )}
      <button type="button" onClick={handleCreate} className="btn btn-primary w-full">{messages.events.createButton}</button>
    </div>
  );
}
