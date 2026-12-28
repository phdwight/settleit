'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { useApp } from '@/contexts/AppContext';
import { isMonetaryZero, roundCents } from '@/lib/money';
import { messages } from '@/lib/messages';
import {
  buildPersonBreakdowns,
  type PersonBreakdown,
  type PersonBreakdownLine,
} from '@/lib/personBreakdown';

function formatPercent(value: number): string {
  return Number(roundCents(value).toFixed(2)).toString();
}

function formatExpenseMeta(line: PersonBreakdownLine): string {
  const hasFullAmount =
    typeof line.fullAmount === 'number' && Number.isFinite(line.fullAmount);
  const fullFormatted = hasFullAmount ? line.fullAmount!.toFixed(2) : undefined;
  const differsFromFull =
    hasFullAmount && !isMonetaryZero(line.amount - line.fullAmount!);

  if (line.splitType === 'equal') {
    return messages.personBreakdown.equalExpenseMeta(
      line.sharedCount ?? 1,
      fullFormatted ?? line.amount.toFixed(2)
    );
  }

  if (line.splitType === 'percentage' && line.percentage !== undefined) {
    return messages.personBreakdown.percentageExpenseMeta(
      formatPercent(line.percentage),
      fullFormatted ?? line.amount.toFixed(2)
    );
  }

  if (line.splitType === 'itemized') {
    return messages.personBreakdown.itemizedFallbackMeta(
      differsFromFull ? fullFormatted : undefined
    );
  }

  return messages.personBreakdown.manualExpenseMeta(
    differsFromFull ? fullFormatted : undefined
  );
}

function getSummarySubtitle(person: PersonBreakdown): string {
  if (person.expenses.length === 0) {
    return messages.personBreakdown.noItems;
  }
  if (person.itemCount > 0) {
    return messages.personBreakdown.itemCount(person.itemCount);
  }
  return messages.personBreakdown.expenseCount(person.expenses.length);
}

interface PersonItemBreakdownListProps {
  breakdowns: PersonBreakdown[];
}

function PersonItemBreakdownList({ breakdowns }: PersonItemBreakdownListProps) {
  const baseId = useId();
  const detailsRefs = useRef<Map<string, HTMLDetailsElement>>(new Map());
  const currentIdsKey = breakdowns.map(person => person.userId).join('\0');
  const [trackedIdsKey, setTrackedIdsKey] = useState(currentIdsKey);
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());

  if (trackedIdsKey !== currentIdsKey) {
    const activeIds = new Set(breakdowns.map(person => person.userId));
    setTrackedIdsKey(currentIdsKey);
    setOpenIds(prev => {
      const next = new Set<string>();
      for (const id of prev) {
        if (activeIds.has(id)) next.add(id);
      }
      return next;
    });
  }

  const allOpen = breakdowns.every(person => openIds.has(person.userId));
  const panelIds = breakdowns.map((_, index) => `${baseId}-panel-${index}`).join(' ');

  const handleToggleAll = () => {
    const nextOpen = !allOpen;
    const nextIds = new Set<string>();
    for (const person of breakdowns) {
      const el = detailsRefs.current.get(person.userId);
      if (el) el.open = nextOpen;
      if (nextOpen) nextIds.add(person.userId);
    }
    setOpenIds(nextIds);
  };

  const handleItemToggle = (userId: string, isOpen: boolean) => {
    setOpenIds(prev => {
      if (prev.has(userId) === isOpen) return prev;
      const next = new Set(prev);
      if (isOpen) {
        next.add(userId);
      } else {
        next.delete(userId);
      }
      return next;
    });
  };

  return (
    <section className="card" aria-labelledby="person-breakdown-heading">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h2
          id="person-breakdown-heading"
          className="section-title min-w-0"
          style={{ marginBottom: 0 }}
        >
          {messages.personBreakdown.heading}
        </h2>
        {breakdowns.length > 1 && (
          <button
            type="button"
            onClick={handleToggleAll}
            className="btn btn-sm btn-ghost flex-shrink-0"
            aria-expanded={allOpen}
            aria-controls={panelIds}
          >
            {allOpen
              ? messages.personBreakdown.collapseAll
              : messages.personBreakdown.expandAll}
          </button>
        )}
      </div>

      <div className="person-breakdown-list">
        {breakdowns.map((person, index) => {
          const displayName = person.name ?? messages.receipt.unknownParticipant;
          const subtitle = getSummarySubtitle(person);
          const hasTotalPaid = !isMonetaryZero(person.totalPaid);
          const hasSettlementsPaid = !isMonetaryZero(person.settlementsPaid);
          const hasSettlementsReceived = !isMonetaryZero(person.settlementsReceived);
          const hasReconciliation =
            hasTotalPaid || hasSettlementsPaid || hasSettlementsReceived;
          const balanceState =
            person.netBalance < 0
              ? 'owes'
              : person.netBalance > 0
                ? 'owed'
                : 'settled';
          const balanceLabel =
            balanceState === 'owes'
              ? messages.personBreakdown.owesStatus(Math.abs(person.netBalance).toFixed(2))
              : balanceState === 'owed'
                ? messages.personBreakdown.owedStatus(person.netBalance.toFixed(2))
                : messages.personBreakdown.settledStatus;

          return (
            <details
              key={person.userId}
              id={`${baseId}-panel-${index}`}
              className="person-breakdown-details"
              ref={el => {
                if (el) {
                  detailsRefs.current.set(person.userId, el);
                } else {
                  detailsRefs.current.delete(person.userId);
                }
              }}
              onToggle={e => handleItemToggle(person.userId, e.currentTarget.open)}
            >
              <summary className="person-breakdown-summary">
                <span className="person-breakdown-summary-main">
                  <span className="person-breakdown-name">{displayName}</span>
                  <span className="person-breakdown-subtitle">{subtitle}</span>
                </span>
                <span className="person-breakdown-total">
                  {person.totalShare.toFixed(2)}
                </span>
              </summary>

              <div className="person-breakdown-body">
                {person.expenses.length === 0 ? (
                  <p className="person-breakdown-empty">
                    {messages.personBreakdown.emptyPerson}
                  </p>
                ) : (
                  <ul className="person-breakdown-expenses" role="list">
                    {[...person.expenses].reverse().map(group => {
                      const singleExpenseLine =
                        group.lines.length === 1 && group.lines[0].kind === 'expense'
                          ? group.lines[0]
                          : null;

                      if (singleExpenseLine) {
                        return (
                          <li
                            key={group.expenseId}
                            className="person-breakdown-expense-row"
                          >
                            <div className="person-breakdown-line-main">
                              <span className="person-breakdown-expense-name">
                                {group.expenseDescription}
                              </span>
                              <span className="person-breakdown-line-meta">
                                {formatExpenseMeta(singleExpenseLine)}
                              </span>
                            </div>
                            <span className="person-breakdown-amount">
                              {group.totalShare.toFixed(2)}
                            </span>
                          </li>
                        );
                      }

                      return (
                        <li
                          key={group.expenseId}
                          className="person-breakdown-expense-group"
                        >
                          <div className="person-breakdown-expense-header">
                            <span className="person-breakdown-expense-name">
                              {group.expenseDescription}
                            </span>
                            <span className="person-breakdown-amount person-breakdown-group-total">
                              {group.totalShare.toFixed(2)}
                            </span>
                          </div>
                          <ul className="person-breakdown-lines" role="list">
                            {group.lines.map(line => {
                              if (line.kind === 'tax') {
                                return (
                                  <li
                                    key={line.id}
                                    className="person-breakdown-line person-breakdown-line-tax"
                                  >
                                    <span className="person-breakdown-line-main">
                                      <span className="person-breakdown-line-label">
                                        {messages.personBreakdown.taxMeta(
                                          line.taxSplitMode ?? 'proportional'
                                        )}
                                      </span>
                                    </span>
                                    <span className="person-breakdown-amount person-breakdown-amount-subtle">
                                      {line.amount.toFixed(2)}
                                    </span>
                                  </li>
                                );
                              }

                              if (line.kind === 'adjustment') {
                                return (
                                  <li
                                    key={line.id}
                                    className="person-breakdown-line person-breakdown-line-adjustment"
                                  >
                                    <span className="person-breakdown-line-main">
                                      <span className="person-breakdown-line-label">
                                        {messages.personBreakdown.adjustmentLabel}
                                      </span>
                                    </span>
                                    <span className="person-breakdown-amount person-breakdown-amount-subtle">
                                      {line.amount.toFixed(2)}
                                    </span>
                                  </li>
                                );
                              }

                              const itemLabel =
                                line.label || messages.personBreakdown.unnamedItem;
                              const isShared = (line.sharedCount ?? 1) > 1;
                              return (
                                <li key={line.id} className="person-breakdown-line">
                                  <div className="person-breakdown-line-main">
                                    <span className="person-breakdown-line-label">
                                      {itemLabel}
                                    </span>
                                    {isShared &&
                                      typeof line.fullAmount === 'number' &&
                                      Number.isFinite(line.fullAmount) && (
                                        <span className="person-breakdown-line-meta">
                                          {messages.personBreakdown.sharedItemMeta(
                                            line.sharedCount!,
                                            line.fullAmount.toFixed(2)
                                          )}
                                        </span>
                                      )}
                                  </div>
                                  <span className="person-breakdown-amount">
                                    {line.amount.toFixed(2)}
                                  </span>
                                </li>
                              );
                            })}
                          </ul>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {(person.expenses.length > 0 || hasReconciliation) && (
                  <dl className="person-breakdown-footer">
                    <div className="person-breakdown-footer-row">
                      <dt>{messages.personBreakdown.totalShareLabel}</dt>
                      <dd className="person-breakdown-amount">
                        {person.totalShare.toFixed(2)}
                      </dd>
                    </div>
                    {hasReconciliation && (
                      <>
                        {hasTotalPaid && (
                          <div className="person-breakdown-footer-row">
                            <dt>{messages.personBreakdown.paidLabel}</dt>
                            <dd className="person-breakdown-amount">
                              {person.totalPaid.toFixed(2)}
                            </dd>
                          </div>
                        )}
                        {hasSettlementsPaid && (
                          <div className="person-breakdown-footer-row">
                            <dt>{messages.personBreakdown.settlementsPaidLabel}</dt>
                            <dd className="person-breakdown-amount">
                              {person.settlementsPaid.toFixed(2)}
                            </dd>
                          </div>
                        )}
                        {hasSettlementsReceived && (
                          <div className="person-breakdown-footer-row">
                            <dt>{messages.personBreakdown.settlementsReceivedLabel}</dt>
                            <dd className="person-breakdown-amount">
                              {person.settlementsReceived.toFixed(2)}
                            </dd>
                          </div>
                        )}
                        <div
                          className={`person-breakdown-footer-row is-balance is-${balanceState}`}
                        >
                          <dt>{messages.personBreakdown.balanceLabel}</dt>
                          <dd className="person-breakdown-amount person-breakdown-balance-value">
                            {balanceLabel}
                          </dd>
                        </div>
                      </>
                    )}
                  </dl>
                )}
              </div>
            </details>
          );
        })}
      </div>
    </section>
  );
}

export function PersonItemBreakdown() {
  const { participants, expenses, payments } = useApp();

  const breakdowns = useMemo(
    () => buildPersonBreakdowns(participants, expenses, payments),
    [participants, expenses, payments]
  );

  if (expenses.length === 0 || breakdowns.length === 0) {
    return null;
  }

  return <PersonItemBreakdownList breakdowns={breakdowns} />;
}
