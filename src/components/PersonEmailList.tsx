'use client';

import { useId, useState } from 'react';
import { useApp } from '@/contexts/AppContext';
import { EnvelopeIcon } from '@/components/icons';
import { messages } from '@/lib/messages';
import { buildMailtoUrl, buildPersonSummaryText, normalizeEmail } from '@/lib/personEmail';
import type { User } from '@/lib/types';

interface PersonEmailRowProps {
  person: User;
  subject: string;
  body: string;
  onEmailChange: (email: string | undefined) => void;
}

function PersonEmailRow({ person, subject, body, onEmailChange }: PersonEmailRowProps) {
  const errorId = useId();
  const [draft, setDraft] = useState(person.email ?? '');
  const [showError, setShowError] = useState(false);
  const email = normalizeEmail(draft);
  const isInvalid = draft.trim() !== '' && !email;

  const handleChange = (value: string) => {
    setDraft(value);
    setShowError(false);
    // Keep what is stored equal to what the field holds, so closing the sheet
    // never loses an address. A half-typed one is stored as "no address".
    const next = normalizeEmail(value);
    if (next !== person.email) onEmailChange(next);
  };

  return (
    <li className="space-y-1.5">
      <p className="text-sm font-semibold [overflow-wrap:anywhere]">{person.name}</p>
      <div className="flex items-center gap-2">
        <input
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          value={draft}
          onChange={e => handleChange(e.target.value)}
          onBlur={() => setShowError(isInvalid)}
          placeholder={messages.email.addressPlaceholder}
          aria-label={messages.email.addressLabel(person.name)}
          aria-invalid={showError && isInvalid ? 'true' : undefined}
          aria-describedby={showError && isInvalid ? errorId : undefined}
          className="input flex-1 min-w-0"
        />
        <a
          href={buildMailtoUrl(email, subject, body)}
          className="btn btn-primary btn-sm flex-shrink-0"
          aria-label={messages.email.openAria(person.name)}
        >
          <EnvelopeIcon className="w-4 h-4" />
          {messages.email.open}
        </a>
      </div>
      {showError && isInvalid && (
        <p id={errorId} role="alert" className="text-xs text-[var(--danger-text)]">
          {messages.email.invalidAddress}
        </p>
      )}
    </li>
  );
}

/** One row per participant: an optional address and a link that opens the mail app. */
export function PersonEmailList() {
  const { activeEvent, participants, currencySummaries, setParticipantEmail } = useApp();
  if (!activeEvent) return null;
  const subject = messages.email.subject(activeEvent.name);

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--text-secondary)]">{messages.email.intro}</p>
      <ul className="space-y-4" role="list">
        {participants.map(person => (
          <PersonEmailRow
            key={person.id}
            person={person}
            subject={subject}
            body={buildPersonSummaryText(activeEvent.name, person, currencySummaries, participants)}
            onEmailChange={email => setParticipantEmail(person.id, email)}
          />
        ))}
      </ul>
    </div>
  );
}
