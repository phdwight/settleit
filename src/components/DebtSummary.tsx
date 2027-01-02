'use client';

import { useId, useState } from 'react';
import { useApp } from '@/contexts/AppContext';
import { ArrowRightIcon, CheckCircleIcon, EnvelopeIcon, ShareIcon, TrashIcon } from '@/components/icons';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { PersonEmailList } from '@/components/PersonEmailList';
import { PersonItemBreakdown } from '@/components/PersonItemBreakdown';
import { Sheet } from '@/components/Sheet';
import { formatAmount, getCurrencyInfo, normalizeCurrency } from '@/lib/currency';
import { roundCents } from '@/lib/money';
import { messages } from '@/lib/messages';
import { buildSummaryText, shareText } from '@/lib/summaryShare';
import type { CurrencySummaryGroup } from '@/lib/types';

function getCurrencyDisplayName(currency: string | undefined): string {
  if (!currency) return messages.currency.unspecifiedName;
  return getCurrencyInfo(currency)?.name ?? messages.currency.customCurrencyName;
}

export function DebtSummary() {
  const {
    activeEvent,
    currencySummaries,
    participants,
    expenses,
    payments,
    reset,
    addPayment,
    removePayment,
  } = useApp();
  const baseId = useId();
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [settling, setSettling] = useState<{
    from: string;
    to: string;
    amount: number;
    currency?: string;
  } | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState('');
  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(null);
  const [emailing, setEmailing] = useState(false);
  const [shareResult, setShareResult] = useState<{
    outcome: 'copied' | 'failed';
    text: string;
  } | null>(null);

  const getName = (id: string) => participants.find(p => p.id === id)?.name ?? messages.app.unknownParticipant;

  const resetButton = (participants.length > 0 || expenses.length > 0 || payments.length > 0) ? (
    <button
      onClick={() => setConfirmingReset(true)}
      className="btn btn-sm btn-ghost flex-shrink-0"
      aria-label={messages.summary.resetAria}
    >
      {messages.summary.resetButton}
    </button>
  ) : undefined;

  const handleReset = () => {
    reset();
    setConfirmingReset(false);
  };

  const openSettle = (from: string, to: string, amount: number, currency?: string) => {
    setSettling({ from, to, amount, ...(currency ? { currency } : {}) });
    setPayAmount(amount.toFixed(2));
    setPayNote('');
    setPayError('');
  };

  const closeSettle = () => {
    setSettling(null);
    setPayAmount('');
    setPayNote('');
    setPayError('');
  };

  const handleRecordPayment = () => {
    if (!settling) return;
    const amount = roundCents(Number(payAmount));
    if (!Number.isFinite(amount) || amount <= 0) {
      setPayError(messages.settlements.invalidAmount);
      return;
    }
    addPayment(
      settling.from,
      settling.to,
      amount,
      payNote.trim() || undefined,
      settling.currency
    );
    closeSettle();
  };

  const deletingPayment = payments.find(p => p.id === deletingPaymentId) ?? null;
  const deletingPaymentCurrency = deletingPayment
    ? normalizeCurrency(deletingPayment.currency)
    : undefined;

  const renderGroupContent = (group: CurrencySummaryGroup | null, isMulti: boolean) => {
    const groupCurrency = group?.currency;
    const groupExpenses = group?.expenses ?? [];
    const groupPayments = group?.payments ?? [];
    const groupDebts = group?.debts ?? [];
    const totalSpent = group?.totalSpent ?? 0;
    const paymentsHeading = isMulti ? (
      <h4 className="text-sm font-semibold mb-2 text-[var(--muted)]">
        {messages.settlements.heading}
      </h4>
    ) : (
      <h3 className="text-sm font-semibold mb-2 text-[var(--muted)]">
        {messages.settlements.heading}
      </h3>
    );

    const emptyText =
      groupExpenses.length === 0
        ? isMulti
          ? messages.currency.noExpensesInCurrency(
              groupCurrency ?? messages.currency.unspecifiedName
            )
          : messages.summary.noExpenses
        : messages.summary.allSettled;

    return (
      <>
        {groupExpenses.length > 0 && (
          <div className="totals-bar mb-4">
            <div className="total-item">
              <span className="total-label">{messages.summary.totalSpent}</span>
              <span className="total-value font-mono">
                {formatAmount(totalSpent, groupCurrency)}
              </span>
            </div>
            <div className="total-item">
              <span className="total-label">{messages.summary.expensesLabel}</span>
              <span className="total-value">{groupExpenses.length}</span>
            </div>
            <div className="total-item">
              <span className="total-label">{messages.summary.peopleLabel}</span>
              <span className="total-value">{participants.length}</span>
            </div>
          </div>
        )}

        {groupDebts.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-[var(--muted)]">
            <CheckCircleIcon className="w-12 h-12 text-green-500" />
            <p className="font-medium text-center">{emptyText}</p>
          </div>
        ) : (
          <ul className="space-y-3" role="list">
            {groupDebts.map((debt, i) => (
              <li key={i} className="debt-item">
                <div className="debt-parties">
                  <span className="debt-name from">{getName(debt.from)}</span>
                  <div className="flex items-center gap-1 text-[var(--muted)]">
                    <span className="text-xs">{messages.summary.owes}</span>
                    <ArrowRightIcon className="w-4 h-4" />
                  </div>
                  <span className="debt-name to">{getName(debt.to)}</span>
                  <span className="debt-amount font-mono">
                    {formatAmount(debt.amount, debt.currency ?? groupCurrency)}
                  </span>
                </div>
                <div className="debt-actions">
                  <button
                    type="button"
                    onClick={() => openSettle(debt.from, debt.to, debt.amount, groupCurrency)}
                    className="btn btn-sm btn-ghost"
                    aria-label={messages.settlements.settleUpAria(
                      getName(debt.from),
                      getName(debt.to),
                      groupCurrency
                    )}
                    title={messages.settlements.settleUp}
                  >
                    {messages.settlements.settleUp}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {groupPayments.length > 0 && (
          <div className="mt-6">
            {paymentsHeading}
            <ul className="space-y-2" role="list">
              {groupPayments.map(p => {
                const paymentCurrency = normalizeCurrency(p.currency) ?? groupCurrency;
                const formattedPayment = formatAmount(p.amount, paymentCurrency);
                return (
                  <li key={p.id} className="debt-item">
                    <div className="debt-parties">
                      <span className="debt-name from">{getName(p.from)}</span>
                      <ArrowRightIcon className="w-4 h-4 text-[var(--muted)]" />
                      <span className="debt-name to">{getName(p.to)}</span>
                      <span className="debt-amount font-mono">{formattedPayment}</span>
                      {p.note && (
                        <span className="w-full text-xs text-[var(--muted)] [overflow-wrap:anywhere]">{p.note}</span>
                      )}
                    </div>
                    <div className="debt-actions">
                      <button
                        type="button"
                        onClick={() => setDeletingPaymentId(p.id)}
                        className="icon-btn"
                        aria-label={messages.settlements.deletePaymentAria(
                          getName(p.from),
                          getName(p.to),
                          paymentCurrency ? formattedPayment : undefined
                        )}
                      >
                        <TrashIcon className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </>
    );
  };

  const isMultiCurrency = currencySummaries.length > 1;
  const singleGroup = currencySummaries[0] ?? null;

  const summaryText =
    activeEvent && currencySummaries.length > 0
      ? buildSummaryText(activeEvent.name, currencySummaries, participants)
      : null;

  const handleShare = async () => {
    if (!activeEvent || summaryText === null) return;
    const outcome = await shareText(activeEvent.name, summaryText);
    setShareResult(
      outcome === 'copied' || outcome === 'failed' ? { outcome, text: summaryText } : null
    );
  };

  // The notice describes the text that was shared, so it is dropped for good
  // as soon as the summary changes (it must not return if the change is undone).
  if (shareResult && shareResult.text !== summaryText) setShareResult(null);
  const shareNotice = shareResult?.outcome ?? null;

  const shareControls = summaryText !== null && (
    <div className="space-y-2">
      <button type="button" onClick={handleShare} className="btn btn-primary w-full">
        <ShareIcon className="w-4 h-4" />
        {messages.share.button}
      </button>
      {shareNotice === 'copied' && (
        <p role="status" aria-live="polite" className="scanner-status-ok text-center">
          {messages.share.copied}
        </p>
      )}
      {shareNotice === 'failed' && (
        <>
          <p role="alert" className="text-xs text-[var(--text-secondary)]">
            {messages.share.failed}
          </p>
          <textarea
            readOnly
            className="input font-mono text-xs"
            rows={summaryText.split('\n').length}
            value={summaryText}
            aria-label={messages.share.manualCopyLabel}
            onFocus={e => e.currentTarget.select()}
          />
        </>
      )}
      {participants.length > 0 && (
        <button type="button" onClick={() => setEmailing(true)} className="btn btn-ghost w-full">
          <EnvelopeIcon className="w-4 h-4" />
          {messages.email.button}
        </button>
      )}
    </div>
  );

  return (
    <>
      {!isMultiCurrency ? (
        <section className="card" aria-labelledby="summary-heading">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2
              id="summary-heading"
              className="section-title min-w-0"
              style={{ marginBottom: 0 }}
            >
              <span>{messages.summary.heading}</span>
              {singleGroup?.currency && (
                <span className="currency-badge ml-2">{singleGroup.currency}</span>
              )}
            </h2>
            {resetButton}
          </div>
          {renderGroupContent(singleGroup, false)}
          {shareControls && <div className="mt-6">{shareControls}</div>}
        </section>
      ) : (
        <div className="space-y-4">
          <div className="summary-multi-header">
            <h2
              id="summary-heading"
              className="section-title summary-multi-title min-w-0"
              style={{ marginBottom: 0 }}
            >
              <span>{messages.summary.heading}</span>
              <span className="badge">
                {messages.currency.currencyCount(currencySummaries.length)}
              </span>
            </h2>
            {resetButton}
          </div>

          {shareControls}

          {currencySummaries.map((group, index) => {
            const sectionHeadingId = `${baseId}-currency-${index}`;
            const badgeText = group.currency ?? messages.currency.unspecifiedBadge;
            const displayName = getCurrencyDisplayName(group.currency);

            return (
              <section
                key={group.currencyKey || 'unspecified'}
                className="card currency-summary-card"
                aria-labelledby={sectionHeadingId}
              >
                <div className="currency-summary-header">
                  <h3 id={sectionHeadingId} className="currency-summary-heading">
                    <span className="currency-badge">{badgeText}</span>
                    <span className="currency-summary-name">{displayName}</span>
                  </h3>
                </div>
                {renderGroupContent(group, true)}
                <PersonItemBreakdown
                  key={`${activeEvent?.id ?? ''}-${group.currencyKey}`}
                  currency={group.currencyKey}
                  embedded
                />
              </section>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={confirmingReset}
        title={messages.summary.resetTitle}
        confirmLabel={messages.summary.resetConfirm}
        message={messages.summary.resetBody(participants.length, expenses.length)}
        onConfirm={handleReset}
        onCancel={() => setConfirmingReset(false)}
      />

      <ConfirmDialog
        open={deletingPayment !== null}
        title={messages.settlements.deleteTitle}
        confirmLabel={messages.settlements.deleteConfirm}
        message={deletingPayment
          ? messages.settlements.deleteBody(
              getName(deletingPayment.from),
              getName(deletingPayment.to),
              formatAmount(deletingPayment.amount, deletingPaymentCurrency)
            )
          : null}
        onConfirm={() => {
          if (deletingPaymentId) removePayment(deletingPaymentId);
          setDeletingPaymentId(null);
        }}
        onCancel={() => setDeletingPaymentId(null)}
      />

      <Sheet open={emailing} title={messages.email.sheetTitle} onClose={() => setEmailing(false)}>
        <PersonEmailList />
      </Sheet>

      <Sheet
        open={settling !== null}
        title={
          settling?.currency
            ? messages.settlements.recordTitleWithCurrency(settling.currency)
            : messages.settlements.recordTitle
        }
        onClose={closeSettle}
      >
        {settling && (
          <div className="space-y-4">
            <div className="flex items-center justify-center gap-2 text-sm">
              <span className="debt-name from">{getName(settling.from)}</span>
              <ArrowRightIcon className="w-4 h-4 text-[var(--muted)]" />
              <span className="debt-name to">{getName(settling.to)}</span>
            </div>
            <div className="form-group">
              <label htmlFor="settle-amount" className="label">
                {settling.currency
                  ? messages.settlements.amountLabelWithCurrency(settling.currency)
                  : messages.settlements.amountLabel}
              </label>
              <input
                id="settle-amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={payAmount}
                onChange={e => {
                  setPayAmount(e.target.value);
                  setPayError('');
                }}
                className="input"
                aria-invalid={payError ? 'true' : undefined}
                data-autofocus
              />
              {payError && (
                <p role="alert" className="text-xs text-[var(--danger-text)]">{payError}</p>
              )}
            </div>
            <div className="form-group">
              <label htmlFor="settle-note" className="label">{messages.settlements.noteLabel}</label>
              <input
                id="settle-note"
                type="text"
                value={payNote}
                onChange={e => setPayNote(e.target.value)}
                placeholder={messages.settlements.notePlaceholder}
                className="input"
                maxLength={80}
              />
            </div>
            <button type="button" onClick={handleRecordPayment} className="btn btn-primary w-full">
              {messages.settlements.save}
            </button>
          </div>
        )}
      </Sheet>
    </>
  );
}
