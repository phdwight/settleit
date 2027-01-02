'use client';

import { useRef, useState } from 'react';
import { useApp } from '@/contexts/AppContext';
import { TrashIcon, UploadIcon } from '@/components/icons';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { WelcomeBanner } from '@/components/WelcomeBanner';
import { getEventCurrencyKeys, normalizeCurrency } from '@/lib/currency';
import { messages } from '@/lib/messages';

interface EventManagerProps {
  onEventImported?: () => void;
  /** Opens the new-event form. With it, the empty screen shows the welcome banner in place of the plain hint. */
  onCreateEvent?: () => void;
}

export function EventManager({ onEventImported, onCreateEvent }: EventManagerProps) {
  const { events, selectEvent, deleteEvent, importEvent, initialized } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingDeletion, setPendingDeletion] = useState<string | null>(null);
  const [importError, setImportError] = useState('');

  const pendingEvent = events.find(e => e.id === pendingDeletion) ?? null;

  const confirmDelete = () => {
    if (pendingDeletion) deleteEvent(pendingDeletion);
    setPendingDeletion(null);
    setImportError('');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    try {
      await importEvent(file);
      onEventImported?.();
    } catch {
      setImportError(messages.events.importError);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="w-full mx-auto px-4 py-6 max-w-lg">
      <div className="flex items-center justify-between gap-2 mb-4">
        <h2 className="page-title">{messages.events.heading}</h2>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="btn btn-ghost btn-sm flex-shrink-0"
        >
          <UploadIcon className="w-4 h-4" />
          <span>{messages.events.importButton}</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImport}
          aria-label={messages.events.importButton}
          className="hidden"
        />
      </div>

      {importError && (
        <p role="alert" className="error-msg mb-4">
          {importError}
        </p>
      )}

      {events.length === 0 ? (
        // Wait for saved data: a returning user must not see the welcome flash by.
        initialized && onCreateEvent ? (
          <WelcomeBanner onCreateEvent={onCreateEvent} />
        ) : (
          <p className="empty-state">{messages.events.emptyState}</p>
        )
      ) : (
        <ul className="space-y-3" role="list">
          {[...events].sort((a, b) => b.createdAt - a.createdAt).map(event => {
            const eventPayments = event.payments ?? [];
            const eventCodes = getEventCurrencyKeys(
              event.expenses,
              eventPayments,
              event.defaultCurrency
            ).filter(Boolean);
            const defaultCode = normalizeCurrency(event.defaultCurrency);
            const displayedCodes =
              eventCodes.length > 0
                ? eventCodes
                : event.expenses.length === 0 && eventPayments.length === 0 && defaultCode
                  ? [defaultCode]
                  : [];

            return (
              <li key={event.id} className="event-card">
                <button
                  className="event-card-body"
                  onClick={() => {
                    setImportError('');
                    selectEvent(event.id);
                  }}
                >
                  <span className="event-name">{event.name}</span>
                  <span className="event-meta">
                    {messages.events.cardMeta(event.participants.length, event.expenses.length)}
                    {displayedCodes.length > 0 && ` · ${displayedCodes.join(', ')}`}
                  </span>
                </button>
              <button
                onClick={() => setPendingDeletion(event.id)}
                className="icon-btn icon-btn-danger flex-shrink-0"
                aria-label={messages.events.deleteAria(event.name)}
              >
                <TrashIcon className="w-4 h-4" />
              </button>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={pendingEvent !== null}
        title={pendingEvent ? messages.events.deleteTitle(pendingEvent.name) : ''}
        confirmLabel={messages.events.deleteConfirm}
        message={
          pendingEvent && (
            <>
              <p>{messages.events.deleteIntro}</p>
              <ul>
                <li>{messages.events.deleteParticipantsItem(pendingEvent.participants.length)}</li>
                <li>{messages.events.deleteExpensesItem(pendingEvent.expenses.length)}</li>
                <li>{messages.events.deleteHistoryItem}</li>
              </ul>
            </>
          )
        }
        onConfirm={confirmDelete}
        onCancel={() => setPendingDeletion(null)}
      />
    </div>
  );
}
