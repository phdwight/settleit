'use client';

import { useId, useMemo, useState } from 'react';
import type { ReceiptBreakdown, ReceiptItem, TaxSplitMode, User } from '@/lib/types';
import { generateId } from '@/lib/generateId';
import { formatAmount } from '@/lib/currency';
import { isMonetaryZero, roundCents } from '@/lib/money';
import { validateItemizedBreakdown } from '@/lib/receiptValidation';
import { ItemizedSplitStrategy } from '@/lib/strategies/ItemizedSplitStrategy';
import { TrashIcon, PlusIcon } from '@/components/icons';
import { messages } from '@/lib/messages';

interface ItemizedSplitEditorProps {
  participants: User[];
  totalAmount: number;
  currency?: string;
  items: ReceiptItem[];
  tax: string;
  taxSplitMode: TaxSplitMode;
  onItemsChange: (items: ReceiptItem[]) => void;
  onTaxChange: (tax: string) => void;
  onTaxSplitModeChange: (mode: TaxSplitMode) => void;
  onTotalChange: (total: string) => void;
  error?: string;
}

const strategy = new ItemizedSplitStrategy();

export function ItemizedSplitEditor({
  participants,
  totalAmount,
  currency,
  items,
  tax,
  taxSplitMode,
  onItemsChange,
  onTaxChange,
  onTaxSplitModeChange,
  onTotalChange,
  error,
}: ItemizedSplitEditorProps) {
  const baseId = useId();
  // Keep raw text while a user is editing a price input (supports "", "-", "12.").
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});

  const participantIds = useMemo(() => participants.map(p => p.id), [participants]);
  const taxAmount = parseFloat(tax) || 0;

  const breakdown: ReceiptBreakdown = useMemo(
    () => ({
      items,
      tax: taxAmount,
      taxSplitMode,
      receiptTotal: totalAmount,
    }),
    [items, taxAmount, taxSplitMode, totalAmount]
  );

  const validation = useMemo(
    () => validateItemizedBreakdown(totalAmount, breakdown, participantIds),
    [totalAmount, breakdown, participantIds]
  );

  const unassignedSet = useMemo(
    () => new Set(validation.unassignedItemIds),
    [validation.unassignedItemIds]
  );

  const previewSplits = useMemo(() => {
    if (!validation.isValid) return [];
    return strategy.calculate(totalAmount, validation.includedParticipantIds, undefined, {
      receiptBreakdown: breakdown,
    });
  }, [validation.isValid, validation.includedParticipantIds, totalAmount, breakdown]);

  const previewSum = useMemo(
    () => roundCents(previewSplits.reduce((sum, s) => sum + s.amount, 0)),
    [previewSplits]
  );

  const getName = (id: string) =>
    participants.find(p => p.id === id)?.name ?? messages.receipt.unknownParticipant;

  const handleAddItem = () => {
    onItemsChange([...items, { id: generateId(), name: '', amount: 0, assignedTo: [] }]);
  };

  const handleUpdateItem = (id: string, patch: Partial<ReceiptItem>) => {
    onItemsChange(items.map(item => (item.id === id ? { ...item, ...patch } : item)));
  };

  const handleRemoveItem = (id: string) => {
    setDraftPrices(prev => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    onItemsChange(items.filter(item => item.id !== id));
  };

  const handleToggleAssignee = (itemId: string, userId: string) => {
    const item = items.find(i => i.id === itemId);
    if (!item) return;
    const next = item.assignedTo.includes(userId)
      ? item.assignedTo.filter(id => id !== userId)
      : [...item.assignedTo, userId];
    handleUpdateItem(itemId, { assignedTo: next });
  };

  const handleToggleAll = (itemId: string) => {
    const item = items.find(i => i.id === itemId);
    if (!item) return;
    const allSelected =
      participantIds.length > 0 && participantIds.every(id => item.assignedTo.includes(id));
    handleUpdateItem(itemId, { assignedTo: allSelected ? [] : [...participantIds] });
  };

  const handlePriceChange = (itemId: string, value: string) => {
    setDraftPrices(prev => ({ ...prev, [itemId]: value }));
    const parsed = parseFloat(value);
    handleUpdateItem(itemId, { amount: Number.isFinite(parsed) ? roundCents(parsed) : 0 });
  };

  const handlePriceBlur = (itemId: string) => {
    setDraftPrices(prev => {
      if (!(itemId in prev)) return prev;
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  };

  const handleAddDiffToTax = () => {
    onTaxChange(roundCents(taxAmount + validation.difference).toFixed(2));
  };

  const handleAddDiffAsItem = (label: string) => {
    // A discount given to someone with no items would make their share
    // negative, so it goes to the people who already have items.
    const assignees =
      validation.difference < 0 && validation.includedParticipantIds.length > 0
        ? validation.includedParticipantIds
        : participantIds;
    onItemsChange([
      ...items,
      {
        id: generateId(),
        name: label,
        amount: validation.difference,
        assignedTo: [...assignees],
      },
    ]);
  };

  const taxInputId = `${baseId}-tax`;
  const taxHintId = `${baseId}-tax-hint`;

  return (
    <div className="space-y-4">
      <div className="form-group">
        <div className="flex items-center justify-between gap-2">
          <span className="label">{messages.receipt.itemsHeading}</span>
          <button
            type="button"
            onClick={handleAddItem}
            className="btn btn-ghost btn-sm"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            <span>{messages.receipt.addItemButton}</span>
          </button>
        </div>

        {items.length === 0 ? (
          <p className="text-xs text-[var(--muted)] py-2">{messages.receipt.noItemsYet}</p>
        ) : (
          <ul className="space-y-2" role="list">
            {items.map((item, idx) => {
              const isUnassigned = unassignedSet.has(item.id);
              const allSelected =
                participantIds.length > 0 &&
                participantIds.every(id => item.assignedTo.includes(id));
              const priceValue =
                item.id in draftPrices ? draftPrices[item.id] : item.amount === 0 ? '' : String(item.amount);
              return (
                <li
                  key={item.id}
                  className={`receipt-item-card ${isUnassigned ? 'unassigned' : ''}`}
                >
                  <div className="receipt-item-row">
                    <input
                      type="text"
                      value={item.name}
                      onChange={e => handleUpdateItem(item.id, { name: e.target.value })}
                      placeholder={messages.receipt.itemNamePlaceholder}
                      aria-label={messages.receipt.itemNameLabel(idx + 1)}
                      className="input"
                      maxLength={80}
                    />
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      value={priceValue}
                      onChange={e => handlePriceChange(item.id, e.target.value)}
                      onBlur={() => handlePriceBlur(item.id)}
                      placeholder={messages.receipt.itemPricePlaceholder}
                      aria-label={messages.receipt.itemPriceLabel(idx + 1)}
                      className="input font-mono receipt-item-price"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item.id)}
                      className="icon-btn icon-btn-danger"
                      aria-label={messages.receipt.removeItemAria(item.name)}
                    >
                      <TrashIcon className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-[var(--muted)] mr-1">
                      {messages.receipt.assignToLabel}:
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleAll(item.id)}
                      className={`participant-toggle participant-toggle-sm ${allSelected ? 'active' : ''}`}
                      aria-pressed={allSelected}
                    >
                      {messages.receipt.assignAllButton}
                    </button>
                    {participants.map(p => {
                      const assigned = item.assignedTo.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleToggleAssignee(item.id, p.id)}
                          className={`participant-toggle participant-toggle-sm ${assigned ? 'active' : ''}`}
                          aria-pressed={assigned}
                        >
                          {p.name}
                        </button>
                      );
                    })}
                  </div>

                  {isUnassigned && (
                    <p className="text-xs text-[var(--danger-text)] mt-1.5">
                      ! {messages.receipt.unassignedItemWarning}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="form-group">
          <label htmlFor={taxInputId} className="label">
            {messages.receipt.taxLabel}
          </label>
          <input
            id={taxInputId}
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            value={tax}
            onChange={e => onTaxChange(e.target.value)}
            placeholder={messages.receipt.itemPricePlaceholder}
            className="input font-mono"
            aria-describedby={taxHintId}
            aria-invalid={validation.hasNegativeTax ? 'true' : undefined}
          />
          <span id={taxHintId} className="text-xs text-[var(--muted)]">
            {messages.receipt.taxHint}
          </span>
          {validation.hasNegativeTax && (
            <p className="text-xs text-[var(--danger-text)]">
              ! {messages.receipt.negativeTaxWarning}
            </p>
          )}
        </div>

        <fieldset className="form-group scanner-fieldset">
          <legend className="label">{messages.receipt.taxSplitLegend}</legend>
          <div className="radio-group">
            {(['proportional', 'equal'] as TaxSplitMode[]).map(mode => {
              const modeId = `${baseId}-tax-mode-${mode}`;
              return (
                <label key={mode} htmlFor={modeId} className="radio-option">
                  <input
                    id={modeId}
                    type="radio"
                    name={`${baseId}-tax-mode`}
                    value={mode}
                    checked={taxSplitMode === mode}
                    onChange={() => onTaxSplitModeChange(mode)}
                  />
                  <span>
                    {mode === 'proportional'
                      ? messages.receipt.taxSplitProportional
                      : messages.receipt.taxSplitEqual}
                  </span>
                </label>
              );
            })}
          </div>
          <span className="text-xs text-[var(--muted)]">
            {taxSplitMode === 'proportional'
              ? messages.receipt.taxSplitProportionalHint
              : messages.receipt.taxSplitEqualHint}
          </span>
        </fieldset>
      </div>

      <div className={`reconciliation-box ${validation.isBalanced && !validation.hasNegativeTax ? 'balanced' : 'mismatch'}`}>
        <div className="flex items-center justify-between gap-2 text-xs font-semibold mb-1.5">
          <span>{messages.receipt.reconciliationHeading}</span>
          <span>
            {validation.hasNegativeTax
              ? `! ${messages.receipt.negativeTaxWarning}`
              : validation.isBalanced
                ? `✓ ${messages.receipt.matchesTotal}`
                : `${messages.receipt.differenceLabel}: ${validation.difference > 0 ? '+' : ''}${formatAmount(validation.difference, currency)}`}
          </span>
        </div>
        <div className="reconciliation-grid">
          <div>
            <span className="text-[var(--muted)]">{messages.receipt.itemsSubtotalLabel}</span>
            <span className="font-mono">{formatAmount(validation.itemsSubtotal, currency)}</span>
          </div>
          <div>
            <span className="text-[var(--muted)]">{messages.receipt.taxLabel}</span>
            <span className="font-mono">{formatAmount(validation.tax, currency)}</span>
          </div>
          <div>
            <span className="text-[var(--muted)]">{messages.receipt.computedVsTotalLabel}</span>
            <span className="font-mono">{formatAmount(validation.computedTotal, currency)}</span>
          </div>
          <div>
            <span className="text-[var(--muted)]">{messages.receipt.targetTotalLabel}</span>
            <span className="font-mono">{formatAmount(validation.targetTotal, currency)}</span>
          </div>
        </div>

        {!validation.isBalanced && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {validation.difference > 0 ? (
              <>
                <button
                  type="button"
                  onClick={handleAddDiffToTax}
                  className="btn btn-ghost btn-sm"
                >
                  {messages.receipt.addDiffToTax(formatAmount(validation.difference, currency))}
                </button>
                <button
                  type="button"
                  onClick={() => handleAddDiffAsItem(messages.receipt.diffItemName)}
                  className="btn btn-ghost btn-sm"
                >
                  {messages.receipt.addDiffAsItem(formatAmount(validation.difference, currency))}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => handleAddDiffAsItem(messages.receipt.discountItemName)}
                className="btn btn-ghost btn-sm"
              >
                {messages.receipt.addDiffAsDiscount(formatAmount(validation.difference, currency))}
              </button>
            )}
            {validation.computedTotal > 0 && (
              <button
                type="button"
                onClick={() => onTotalChange(validation.computedTotal.toFixed(2))}
                className="btn btn-ghost btn-sm"
              >
                {messages.receipt.updateTotalToComputed(formatAmount(validation.computedTotal, currency))}
              </button>
            )}
          </div>
        )}
      </div>

      {previewSplits.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span className="font-semibold">{messages.receipt.splitPreviewHeading}</span>
            <span className="font-mono">
              {messages.receipt.splitPreviewTotal(
                formatAmount(previewSum, currency),
                formatAmount(totalAmount, currency)
              )}
              {isMonetaryZero(previewSum - roundCents(totalAmount)) && ' ✓'}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {previewSplits.map(split => (
              <span key={split.userId} className="split-chip">
                {getName(split.userId)}: <span className="font-mono">{formatAmount(split.amount, currency)}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-[var(--danger-text)]">
          {error}
        </p>
      )}
    </div>
  );
}
