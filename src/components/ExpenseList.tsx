'use client';

import { useState } from 'react';
import { useApp } from '@/contexts/AppContext';
import { TrashIcon, PencilIcon } from '@/components/icons';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { messages } from '@/lib/messages';
import type { Expense } from '@/lib/types';

interface ExpenseListProps {
  onEdit?: (expense: Expense) => void;
}

export function ExpenseList({ onEdit }: ExpenseListProps) {
  const { expenses, participants, removeExpense } = useApp();
  const [viewingReceipt, setViewingReceipt] = useState<string | null>(null);
  const [pendingRemoval, setPendingRemoval] = useState<string | null>(null);

  const getName = (id: string) => participants.find(p => p.id === id)?.name ?? 'Unknown';

  const getPaidByLabel = (paidBy: unknown) => {
    if (Array.isArray(paidBy)) {
      return paidBy.map(p => `${getName(p.userId)}: ${p.amount.toFixed(2)}`).join(' · ');
    }
    return getName(paidBy as string);
  };

  const pendingExpense = expenses.find(e => e.id === pendingRemoval) ?? null;
  const confirmRemove = () => {
    if (pendingRemoval) removeExpense(pendingRemoval);
    setPendingRemoval(null);
  };

  if (expenses.length === 0) {
    return (
      <section className="card" aria-labelledby="expenses-heading">
        <h2 id="expenses-heading" className="section-title">Expenses</h2>
        <p className="empty-state">No expenses yet.</p>
      </section>
    );
  }

  return (
    <section className="card" aria-labelledby="expenses-heading">
      <h2 id="expenses-heading" className="section-title">
        Expenses
        <span className="badge ml-2">{expenses.length}</span>
      </h2>
      <ul className="space-y-3" role="list">
        {[...expenses].reverse().map(expense => (
          <li key={expense.id} className="expense-item">
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{expense.description}</p>
                <p className="text-xs text-[var(--muted)]">
                  Paid by <strong>{getPaidByLabel(expense.paidBy)}</strong> · {messages.expenses.splitTypeLabel(expense.splitType)}
                </p>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0">
                <span className="amount-display">{expense.amount.toFixed(2)}</span>
                <button onClick={() => onEdit?.(expense)} className="icon-btn text-[var(--muted)] hover:text-[var(--primary)]"
                  aria-label={`Edit expense: ${expense.description}`}>
                  <PencilIcon className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => setPendingRemoval(expense.id)} className="icon-btn text-red-500 hover:text-red-700"
                  aria-label={`Remove expense: ${expense.description}`}>
                  <TrashIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              {expense.splits.map(split => (
                <span key={split.userId} className="split-chip">
                  {getName(split.userId)}: <span className="font-mono">{split.amount.toFixed(2)}</span>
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
                  <summary className="text-xs text-[var(--text-secondary)] cursor-pointer">
                    {messages.expenses.itemsSummary(
                      expense.receiptBreakdown.items.length,
                      taxValue.toFixed(2)
                    )}
                  </summary>
                  <ul className="mt-1.5 space-y-1 text-xs" role="list">
                    {expense.receiptBreakdown.items.map(item => (
                      <li key={item.id} className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate">
                          {item.name}{' '}
                          <span className="text-[var(--muted)]">
                            ({item.assignedTo.length > 0
                              ? item.assignedTo.map(getName).join(', ')
                              : messages.expenses.unassignedLabel})
                          </span>
                        </span>
                        <span className="font-mono flex-shrink-0">
                          {(typeof item.amount === 'number' && Number.isFinite(item.amount) ? item.amount : 0).toFixed(2)}
                        </span>
                      </li>
                    ))}
                    {taxValue !== 0 && (
                      <li className="flex items-baseline justify-between gap-2 text-[var(--text-secondary)] border-t border-[var(--border)] pt-1">
                        <span>{messages.expenses.taxLineLabel}</span>
                        <span className="font-mono">{taxValue.toFixed(2)}</span>
                      </li>
                    )}
                  </ul>
                </details>
              );
            })()}
            {expense.receiptImage && (
              <button type="button" className="mt-2 receipt-thumb" onClick={() => setViewingReceipt(expense.receiptImage!)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={expense.receiptImage} alt="Receipt" className="receipt-thumb-img" />
                <span className="text-xs text-[var(--muted)]">View receipt</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {viewingReceipt && (
        <div className="receipt-overlay" onClick={() => setViewingReceipt(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={viewingReceipt} alt="Receipt full view" className="receipt-overlay-img" />
        </div>
      )}
      <ConfirmDialog
        open={pendingExpense !== null}
        title={pendingExpense ? messages.expenses.removeTitle(pendingExpense.description) : ''}
        confirmLabel={messages.expenses.removeConfirm}
        message={
          pendingExpense &&
          messages.expenses.removeBody(pendingExpense.description, pendingExpense.amount.toFixed(2))
        }
        onConfirm={confirmRemove}
        onCancel={() => setPendingRemoval(null)}
      />
    </section>
  );
}
