'use client';

import { useRef, useState } from 'react';
import { useApp } from '@/contexts/AppContext';
import { UserPlusIcon, XMarkIcon } from '@/components/icons';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { messages } from '@/lib/messages';
import { getParticipantBlockReason } from '@/lib/participantGuards';

const BLOCK_MESSAGES = {
  payer: {
    hint: messages.participants.removeBlockedHint,
    tooltip: messages.participants.removeBlockedTooltip,
  },
  exclusiveItem: {
    hint: messages.participants.removeBlockedExclusiveItemHint,
    tooltip: messages.participants.removeBlockedExclusiveItemTooltip,
  },
  solePercentage: {
    hint: messages.participants.removeBlockedSolePercentageHint,
    tooltip: messages.participants.removeBlockedSolePercentageTooltip,
  },
} as const;

export function ParticipantManager() {
  const { participants, expenses, payments, addParticipant, removeParticipant } = useApp();
  const [name, setName] = useState('');
  const [pendingRemoval, setPendingRemoval] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement>(null);

  const handleAdd = () => {
    // Keep the cursor in the name field (tapping Add would otherwise move
    // focus to the button) so several people can be added in a row.
    nameInputRef.current?.focus();
    const trimmed = name.trim();
    if (!trimmed) return;
    addParticipant(trimmed);
    setName('');
  };

  const pendingParticipant = participants.find(p => p.id === pendingRemoval) ?? null;

  const affectedExpenses = pendingParticipant
    ? expenses.filter(ex => ex.splits.some(s => s.userId === pendingParticipant.id)).length
    : 0;
  const affectedPayments = pendingParticipant
    ? payments.filter(p => p.from === pendingParticipant.id || p.to === pendingParticipant.id).length
    : 0;

  const confirmRemove = () => {
    if (pendingRemoval) removeParticipant(pendingRemoval);
    setPendingRemoval(null);
  };

  return (
    <section className="card" aria-labelledby="participants-heading">
      <h2 id="participants-heading" className="section-title">
        {messages.participants.heading}
        {participants.length > 0 && <span className="badge ml-2">{participants.length}</span>}
      </h2>
      <div className="flex gap-2 mb-4">
        <input
          ref={nameInputRef}
          type="text"
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleAdd()}
          placeholder={messages.participants.namePlaceholder}
          className="input flex-1"
          aria-label={messages.participants.nameAria}
          maxLength={50}
        />
        <button onClick={handleAdd} className="btn btn-primary" aria-label={messages.participants.addAria}>
          <UserPlusIcon className="w-5 h-5" />
          <span className="ml-1 hidden sm:inline">{messages.participants.addButton}</span>
        </button>
      </div>
      {participants.length === 0 ? (
        <p className="empty-state">{messages.participants.emptyState}</p>
      ) : (
        <ul className="space-y-2" role="list">
          {participants.map(p => {
            const blockReason = getParticipantBlockReason(
              p.id,
              expenses,
              participants.map(member => member.id)
            );
            const blocked = blockReason !== null;
            return (
              <li key={p.id} className="participant-chip">
                <span className="participant-avatar">{p.name.charAt(0).toUpperCase()}</span>
                <span className="flex-1 min-w-0">
                  <span className="block font-medium [overflow-wrap:anywhere]">{p.name}</span>
                  {blockReason && (
                    <span className="block text-xs text-[var(--text-secondary)]">
                      {BLOCK_MESSAGES[blockReason].tooltip}
                    </span>
                  )}
                </span>
                <button
                  onClick={() => setPendingRemoval(p.id)}
                  className="icon-btn icon-btn-danger disabled:opacity-40 disabled:cursor-not-allowed"
                  aria-label={
                    blockReason ? BLOCK_MESSAGES[blockReason].hint : messages.participants.removeAria(p.name)
                  }
                  disabled={blocked}
                >
                  <XMarkIcon className="w-4 h-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog
        open={pendingParticipant !== null}
        title={pendingParticipant ? messages.participants.removeTitle(pendingParticipant.name) : ''}
        confirmLabel={messages.participants.removeConfirm}
        message={
          <>
            <p>{pendingParticipant && messages.participants.removeIntro(pendingParticipant.name)}</p>
            {affectedExpenses > 0 || affectedPayments > 0 ? (
              <ul>
                {affectedExpenses > 0 && (
                  <li>{messages.participants.removeModifiedExpenses(affectedExpenses)}</li>
                )}
                {affectedPayments > 0 && (
                  <li>{messages.participants.removeDeletedPayments(affectedPayments)}</li>
                )}
                <li>{messages.participants.removeDebtsNote}</li>
              </ul>
            ) : (
              <p>{messages.participants.removeNoImpact}</p>
            )}
          </>
        }
        onConfirm={confirmRemove}
        onCancel={() => setPendingRemoval(null)}
      />
    </section>
  );
}
