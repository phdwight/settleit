'use client';

import { useRef, useState } from 'react';
import { useApp } from '@/contexts/AppContext';
import { TrashIcon, PencilIcon } from '@/components/icons';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { formatAmount, normalizeCurrency } from '@/lib/currency';
import { getReceiptImages } from '@/lib/receiptImages';
import { messages } from '@/lib/messages';
import type { Expense } from '@/lib/types';

interface ExpenseListProps {
  onEdit?: (expense: Expense) => void;
}

export function ExpenseList({ onEdit }: ExpenseListProps) {
  const { expenses, participants, removeExpense } = useApp();
  const [viewingReceipt, setViewingReceipt] = useState<string | null>(null);
  const receiptOpenerRef = useRef<HTMLButtonElement | null>(null);
  const closeReceipt = () => {
    setViewingReceipt(null);
    receiptOpenerRef.current?.focus();
  };
  const [pendingRemoval, setPendingRemoval] = useState<string | null>(null);

  const getName = (id: string) =>
    participants.find(p => p.id === id)?.name ?? messages.receipt.unknownParticipant;

  const getPaidByLabel = (paidBy: unknown, currency?: string) => {
    if (Array.isArray(paidBy)) {
      return paidBy.map(p => `${getName(p.userId)}: ${formatAmount(p.amount, currency)}`).join(' · ');
    }
    return getName(paidBy as string);
  };

  const pendingExpense = expenses.find(e => e.id === pendingRemoval) ?? null;
  const pendingCurrency = pendingExpense ? normalizeCurrency(pendingExpense.currency) : undefined;
  const confirmRemove = () => {
    if (pendingRemoval) removeExpense(pendingRemoval);
    setPendingRemoval(null);
  };

  if (expenses.length === 0) {
    return (
      <section className="card" aria-labelledby="expenses-heading">
        <h2 id="expenses-heading" className="section-title">{messages.expenses.heading}</h2>
        <p className="empty-state">{messages.expenses.emptyState}</p>
      </section>
    );
  }

  return (
    <section className="card" aria-labelledby="expenses-heading">
      <h2 id="expenses-heading" className="section-title">
        {messages.expenses.heading}
        <span className="badge ml-2">{expenses.length}</span>
      </h2>
      <ul className="space-y-3" role="list">
        {[...expenses].reverse().map(expense => {
          const currency = normalizeCurrency(expense.currency);
          return (
            <li key={expense.id} className="expense-item">
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold truncate">{expense.description}</p>
                  <p className="text-xs text-[var(--muted)]">
                    {messages.expenses.paidBy} <strong>{getPaidByLabel(expense.paidBy, currency)}</strong> · {messages.expenses.splitTypeLabel(expense.splitType)}
                    {currency && (
                      <>
                        {' · '}
                        <span className="currency-badge currency-badge-sm">{currency}</span>
                      </>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <span className="amount-display">{formatAmount(expense.amount, currency)}</span>
                  <button onClick={() => onEdit?.(expense)} className="icon-btn text-[var(--text-secondary)] hover:text-[var(--text)]"
                    aria-label={messages.expenses.editAria(expense.description)}>
                    <PencilIcon className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => setPendingRemoval(expense.id)} className="icon-btn icon-btn-danger"
                    aria-label={messages.expenses.removeAria(expense.description)}>
                    <TrashIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                {expense.splits.map(split => (
                  <span key={split.userId} className="split-chip">
                    {getName(split.userId)}: <span className="font-mono">{formatAmount(split.amount, currency)}</span>
                  </span>
                ))}
              </div>
              {expense.receiptBreakdown && Array.isArray(expense.receiptBreakdown.items) && expense.receiptBreakdown.items.length > 0 && (() => {
                const taxValue =
                  typeof expense.receiptBreakdown.tax === 'number' &&
                  Number.isFinite(expense.receiptBreakdown.tax)
                    ? expense.receiptBreakdown.tax
                    : 0;
                return (
                  <details className="receipt-breakdown-details mt-2">
                    <summary className="receipt-breakdown-summary">
                      <span className="min-w-0 truncate">
                        {messages.expenses.itemsSummary(
                          expense.receiptBreakdown.items.length,
                          formatAmount(taxValue, currency)
                        )}
                      </span>
                    </summary>
                    <ul className="receipt-breakdown-list" role="list">
                      {expense.receiptBreakdown.items.map(item => {
                        const uniqueAssignees = Array.isArray(item.assignedTo)
                          ? Array.from(
                              new Set(
                                item.assignedTo.filter(
                                  (id): id is string => typeof id === 'string'
                                )
                              )
                            )
                          : [];
                        const itemAmount =
                          typeof item.amount === 'number' && Number.isFinite(item.amount)
                            ? item.amount
                            : 0;
                        return (
                          <li key={item.id} className="receipt-breakdown-item">
                            <div className="receipt-breakdown-item-main">
                              <span className="receipt-breakdown-item-name">{item.name}</span>
                              <div className="receipt-breakdown-assignees">
                                {uniqueAssignees.length > 0 ? (
                                  uniqueAssignees.map(userId => (
                                    <span key={userId} className="receipt-assignee-tag">
                                      {getName(userId)}
                                    </span>
                                  ))
                                ) : (
                                  <span className="receipt-assignee-tag unassigned">
                                    {messages.expenses.unassignedLabel}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className="receipt-breakdown-amount">
                              {formatAmount(itemAmount, currency)}
                            </span>
                          </li>
                        );
                      })}
                      {taxValue !== 0 && (
                        <li className="receipt-breakdown-tax">
                          <span>{messages.expenses.taxLineLabel}</span>
                          <span className="receipt-breakdown-amount receipt-breakdown-tax-amount">
                            {formatAmount(taxValue, currency)}
                          </span>
                        </li>
                      )}
                    </ul>
                  </details>
                );
              })()}
              {(() => {
                const images = getReceiptImages(expense);
                if (images.length === 0) return null;
                const open = (image: string) => (e: React.MouseEvent<HTMLButtonElement>) => {
                  receiptOpenerRef.current = e.currentTarget;
                  setViewingReceipt(image);
                };
                if (images.length === 1) {
                  return (
                    <button type="button" className="mt-2 receipt-thumb" onClick={open(images[0])}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={images[0]} alt={messages.expenses.receiptAlt} className="receipt-thumb-img" />
                      <span className="text-xs text-[var(--muted)]">{messages.expenses.viewReceipt}</span>
                    </button>
                  );
                }
                return (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {images.map((image, index) => (
                      <button
                        key={index}
                        type="button"
                        className="receipt-thumb"
                        onClick={open(image)}
                        aria-label={messages.expenses.viewReceiptPhoto(index + 1, images.length)}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={image} alt="" className="receipt-thumb-img" />
                      </button>
                    ))}
                    <span className="text-xs text-[var(--muted)]">
                      {messages.expenses.receiptPhotoCount(images.length)}
                    </span>
                  </div>
                );
              })()}
            </li>
          );
        })}
      </ul>
      {viewingReceipt && (
        <button
          type="button"
          className="receipt-overlay"
          onClick={closeReceipt}
          onKeyDown={e => {
            if (e.key === 'Escape') closeReceipt();
            // The viewer is the only focusable element while it is open.
            if (e.key === 'Tab') e.preventDefault();
          }}
          aria-label={messages.expenses.closeReceiptAria}
          autoFocus
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={viewingReceipt} alt={messages.expenses.receiptFullAlt} className="receipt-overlay-img" />
        </button>
      )}
      <ConfirmDialog
        open={pendingExpense !== null}
        title={pendingExpense ? messages.expenses.removeTitle(pendingExpense.description) : ''}
        confirmLabel={messages.expenses.removeConfirm}
        message={
          pendingExpense &&
          messages.expenses.removeBody(
            pendingExpense.description,
            formatAmount(pendingExpense.amount, pendingCurrency)
          )
        }
        onConfirm={confirmRemove}
        onCancel={() => setPendingRemoval(null)}
      />
    </section>
  );
}
