'use client';

import { useMemo } from 'react';
import type { User } from '@/lib/types';
import { formatAmount } from '@/lib/currency';
import { distributeByWeights, roundCents } from '@/lib/money';
import { PercentageSplitStrategy } from '@/lib/strategies/PercentageSplitStrategy';
import { validatePercentages } from '@/lib/receiptValidation';
import { messages } from '@/lib/messages';

interface PercentageSplitEditorProps {
  participants: User[];
  totalAmount: number;
  currency?: string;
  percentages: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
  error?: string;
}

const strategy = new PercentageSplitStrategy();

export function PercentageSplitEditor({
  participants,
  totalAmount,
  currency,
  percentages,
  onChange,
  error,
}: PercentageSplitEditorProps) {
  const participantIds = useMemo(() => participants.map(p => p.id), [participants]);

  const numericPercentages = useMemo(
    () =>
      Object.fromEntries(
        participantIds.map(id => [id, parseFloat(percentages[id] ?? '') || 0])
      ),
    [participantIds, percentages]
  );

  const validation = useMemo(
    () => validatePercentages(numericPercentages, participantIds),
    [numericPercentages, participantIds]
  );

  const previewByUser = useMemo(() => {
    const map: Record<string, number> = {};
    if (totalAmount > 0 && participantIds.length > 0) {
      if (validation.isValid) {
        const splits = strategy.calculate(totalAmount, participantIds, undefined, {
          percentages: numericPercentages,
        });
        for (const s of splits) map[s.userId] = s.amount;
      } else {
        for (const id of participantIds) {
          map[id] = roundCents(totalAmount * (Math.max(0, numericPercentages[id] ?? 0) / 100));
        }
      }
    }
    return map;
  }, [totalAmount, participantIds, numericPercentages, validation.isValid]);

  const emptyParticipants = useMemo(
    () => participants.filter(p => !(parseFloat(percentages[p.id] ?? '') > 0)),
    [participants, percentages]
  );

  const canAutoDistribute =
    !validation.isValid &&
    validation.remainingPercent > 0 &&
    emptyParticipants.length >= 1 &&
    emptyParticipants.length < participants.length;

  const distributeAcross = (ids: string[], targetPercent: number) => {
    if (ids.length === 0) return;
    const allocated = distributeByWeights(
      targetPercent,
      ids.map(id => ({ key: id, weight: 1 }))
    );
    const updates: Record<string, string> = {};
    for (const id of ids) {
      updates[id] = (allocated[id] ?? 0).toFixed(2);
    }
    onChange({ ...percentages, ...updates });
  };

  return (
    <div className="form-group">
      <div className="flex items-center justify-between gap-2">
        <span className="label">{messages.receipt.percentagesHeading}</span>
        <div className="flex items-center gap-2">
          <span
            className={`text-xs font-mono ${
              validation.isValid
                ? 'text-[var(--success-text)]'
                : validation.remainingPercent < 0 || validation.hasNegative
                  ? 'text-[var(--danger-text)]'
                  : 'text-[var(--muted)]'
            }`}
          >
            {validation.isValid
              ? `✓ ${messages.receipt.matchesPercent}`
              : messages.receipt.remainingPercent(validation.remainingPercent.toFixed(2))}
          </span>
          {participants.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => distributeAcross(participantIds, 100)}
            >
              {messages.receipt.splitEquallyPercent}
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2">
        {participants.map(p => (
          <div key={p.id} className="flex items-center gap-2">
            <span className="w-20 shrink-0 text-sm truncate">{p.name}</span>
            <div className="relative flex-1 min-w-0">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                max="100"
                step="0.01"
                value={percentages[p.id] ?? ''}
                onChange={e => onChange({ ...percentages, [p.id]: e.target.value })}
                placeholder="0"
                className="input font-mono percent-input"
                aria-label={messages.receipt.percentForAria(p.name)}
                aria-invalid={error ? 'true' : undefined}
              />
              <span className="percent-suffix" aria-hidden="true">
                %
              </span>
            </div>
            <span className="shrink-0 whitespace-nowrap min-w-[4.5rem] text-right text-xs font-mono text-[var(--text-secondary)]">
              = {formatAmount(previewByUser[p.id] ?? 0, currency)}
            </span>
          </div>
        ))}
      </div>

      {canAutoDistribute && (
        <div className="auto-distribute-bar">
          <span className="text-xs text-[var(--text-secondary)]">
            {messages.receipt.percentAutoPrompt(
              validation.remainingPercent.toFixed(2),
              emptyParticipants.length
            )}
          </span>
          <button
            type="button"
            onClick={() =>
              distributeAcross(
                emptyParticipants.map(p => p.id),
                validation.remainingPercent
              )
            }
            className="btn btn-ghost btn-sm"
          >
            {messages.receipt.applyButton}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-[var(--danger-text)] mt-1">
          {error}
        </p>
      )}
    </div>
  );
}
