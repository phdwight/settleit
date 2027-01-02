import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppProvider } from '@/contexts/AppContext';
import { DebtSummary } from '@/components/DebtSummary';
import type { AppState, Event } from '@/lib/types';

const event: Event = {
  id: 'evt-1',
  name: 'Boracay',
  defaultCurrency: 'PHP',
  createdAt: 1,
  participants: [
    { id: 'u1', name: 'Alice' },
    { id: 'u2', name: 'Bob', email: 'bob@example.com' },
  ],
  expenses: [
    {
      id: 'e1',
      description: 'Boat',
      amount: 800,
      currency: 'PHP',
      paidBy: [{ userId: 'u1', amount: 800 }],
      splitType: 'equal',
      splits: [
        { userId: 'u1', amount: 400 },
        { userId: 'u2', amount: 400 },
      ],
      createdAt: 1,
    },
  ],
  payments: [],
};

function renderSummary(evt: Event = event) {
  const state: AppState = { events: [evt], activeEventId: evt.id };
  localStorage.setItem('settleit_state', JSON.stringify(state));
  return render(
    <AppProvider>
      <DebtSummary />
    </AppProvider>
  );
}

const savedParticipants = () =>
  (JSON.parse(localStorage.getItem('settleit_state')!) as AppState).events[0].participants;

/** The decoded parts of a mailto link. */
function readMailto(link: HTMLElement) {
  const href = link.getAttribute('href')!;
  const [address, query] = href.replace(/^mailto:/, '').split('?');
  const params = new URLSearchParams(query.replace(/\+/g, '%2B'));
  return { address, subject: params.get('subject'), body: params.get('body') };
}

async function openSheet(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Email each person' }));
  return screen.getByRole('dialog', { name: 'Email each person' });
}

describe('Email each person', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('is not offered while the event has nothing to settle', () => {
    renderSummary({ ...event, expenses: [] });

    expect(screen.queryByRole('button', { name: 'Email each person' })).not.toBeInTheDocument();
  });

  it('links each person to an email holding only their own summary', async () => {
    const user = userEvent.setup();
    renderSummary();
    const sheet = await openSheet(user);

    const bob = readMailto(
      within(sheet).getByRole('link', { name: 'Open email to Bob with their summary' })
    );
    expect(bob.address).toBe('bob@example.com');
    expect(bob.subject).toBe('Boracay: your summary');
    expect(bob.body).toBe(
      'Hi Bob,\r\n\r\nHere is your summary for Boracay.\r\n\r\nYour share: ₱400.00\r\nYou owe Alice ₱400.00'
    );

    const alice = readMailto(
      within(sheet).getByRole('link', { name: 'Open email to Alice with their summary' })
    );
    expect(alice.address).toBe('');
    expect(alice.body).toBe(
      'Hi Alice,\r\n\r\nHere is your summary for Boracay.\r\n\r\nYour share: ₱400.00\r\nYou paid: ₱800.00\r\nBob owes you ₱400.00'
    );
    expect(within(sheet).getByRole('textbox', { name: 'Email address for Bob' })).toHaveValue(
      'bob@example.com'
    );
  });

  it('saves an address as soon as it is complete and uses it in the link', async () => {
    const user = userEvent.setup();
    renderSummary();
    const sheet = await openSheet(user);

    await user.type(
      within(sheet).getByRole('textbox', { name: 'Email address for Alice' }),
      'alice@example.com'
    );

    expect(
      readMailto(within(sheet).getByRole('link', { name: 'Open email to Alice with their summary' }))
        .address
    ).toBe('alice@example.com');
    expect(savedParticipants()).toEqual([
      { id: 'u1', name: 'Alice', email: 'alice@example.com' },
      { id: 'u2', name: 'Bob', email: 'bob@example.com' },
    ]);

    // The address is still there when the sheet is opened again.
    await user.click(within(sheet).getByRole('button', { name: 'Close' }));
    const reopened = await openSheet(user);
    expect(within(reopened).getByRole('textbox', { name: 'Email address for Alice' })).toHaveValue(
      'alice@example.com'
    );
  });

  it('flags a half-typed address without saving it, and never puts it in the link', async () => {
    const user = userEvent.setup();
    renderSummary();
    const sheet = await openSheet(user);
    const input = within(sheet).getByRole('textbox', { name: 'Email address for Alice' });

    await user.type(input, 'alice@');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.tab();

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Enter a valid email address, or leave it empty.'
    );
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(
      readMailto(within(sheet).getByRole('link', { name: 'Open email to Alice with their summary' }))
        .address
    ).toBe('');
    expect(savedParticipants()[0]).toEqual({ id: 'u1', name: 'Alice' });

    await user.type(input, 'example.com');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(savedParticipants()[0]).toEqual({ id: 'u1', name: 'Alice', email: 'alice@example.com' });
  });

  it('never keeps a cut-off address while a saved one is being edited', async () => {
    const user = userEvent.setup();
    renderSummary();
    const sheet = await openSheet(user);
    const input = within(sheet).getByRole('textbox', { name: 'Email address for Bob' });

    // bob@example.com -> bob@example.  (passing through bob@example.co and .c)
    await user.type(input, '{Backspace}{Backspace}{Backspace}');

    expect(input).toHaveValue('bob@example.');
    expect(savedParticipants()[1]).toEqual({ id: 'u2', name: 'Bob' });
    expect(
      readMailto(within(sheet).getByRole('link', { name: 'Open email to Bob with their summary' }))
        .address
    ).toBe('');

    await user.click(within(sheet).getByRole('button', { name: 'Close' }));
    const reopened = await openSheet(user);
    expect(within(reopened).getByRole('textbox', { name: 'Email address for Bob' })).toHaveValue('');
  });

  it('removes a saved address when the field is emptied', async () => {
    const user = userEvent.setup();
    renderSummary();
    const sheet = await openSheet(user);

    await user.clear(within(sheet).getByRole('textbox', { name: 'Email address for Bob' }));

    expect(savedParticipants()[1]).toEqual({ id: 'u2', name: 'Bob' });
    expect(
      readMailto(within(sheet).getByRole('link', { name: 'Open email to Bob with their summary' }))
        .address
    ).toBe('');
  });
});
