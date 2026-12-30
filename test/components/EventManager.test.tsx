import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppProvider } from '@/contexts/AppContext';
import { EventManager } from '@/components/EventManager';
import type { AppState, Event } from '@/lib/types';

function makeJsonFile(content: string, name = 'trip.json'): File {
  const file = new File([content], name, { type: 'application/json' });
  if (typeof file.text !== 'function') {
    Object.defineProperty(file, 'text', {
      value: () => Promise.resolve(content),
    });
  }
  return file;
}

const SAMPLE_EVENT: Event = {
  id: 'evt-exported',
  name: 'Boracay Trip',
  createdAt: 2000,
  participants: [
    { id: 'u1', name: 'Alice' },
    { id: 'u2', name: 'Bob' },
  ],
  expenses: [],
  payments: [],
};

describe('EventManager', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows the Import event action even when there are no events yet and imports a valid file', async () => {
    const user = userEvent.setup();
    const onEventImported = jest.fn();

    render(
      <AppProvider>
        <EventManager onEventImported={onEventImported} />
      </AppProvider>
    );

    expect(screen.getByText(/No events yet\./)).toBeInTheDocument();
    expect(screen.getByText(/import an exported event/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import event' })).toBeInTheDocument();

    const fileInput = screen.getByLabelText('Import event') as HTMLInputElement;
    const clickSpy = jest.spyOn(fileInput, 'click');
    await user.click(screen.getByRole('button', { name: 'Import event' }));
    expect(clickSpy).toHaveBeenCalledTimes(1);

    const file = makeJsonFile(JSON.stringify({ version: 1, event: SAMPLE_EVENT }));
    await user.upload(fileInput, file);

    await waitFor(() => {
      expect(onEventImported).toHaveBeenCalledTimes(1);
    });

    const stored = JSON.parse(localStorage.getItem('settleit_state') || '{}') as AppState;
    expect(stored.events).toHaveLength(1);
    expect(stored.events[0].name).toBe('Boracay Trip');
    expect(stored.activeEventId).toBe(stored.events[0].id);
    expect(fileInput.value).toBe('');
  });

  it('shows an inline alert on invalid import files and recovers on a valid file', async () => {
    const user = userEvent.setup();
    const onEventImported = jest.fn();

    render(
      <AppProvider>
        <EventManager onEventImported={onEventImported} />
      </AppProvider>
    );

    const fileInput = screen.getByLabelText('Import event') as HTMLInputElement;
    await user.upload(fileInput, makeJsonFile('{ "bad": true }', 'bad.json'));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Failed to import: invalid file format.'
    );
    expect(onEventImported).not.toHaveBeenCalled();
    expect(fileInput.value).toBe('');

    await user.upload(
      fileInput,
      makeJsonFile(JSON.stringify({ version: 1, event: SAMPLE_EVENT }), 'good.json')
    );

    await waitFor(() => {
      expect(onEventImported).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps Import event available when existing events are listed', () => {
    const seeded: AppState = {
      events: [SAMPLE_EVENT],
      activeEventId: null,
    };
    localStorage.setItem('settleit_state', JSON.stringify(seeded));

    render(
      <AppProvider>
        <EventManager />
      </AppProvider>
    );

    expect(screen.getByText('Boracay Trip')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import event' })).toBeInTheDocument();
  });

  it('shows defaultCurrency only on empty events and does not crash when legacy events omit payments', () => {
    const emptyWithDefault: Event = {
      id: 'evt-empty',
      name: 'Tokyo Trip',
      defaultCurrency: 'JPY',
      createdAt: 3000,
      participants: [],
      expenses: [],
      payments: [],
    };
    const untaggedWithDefault: Event = {
      id: 'evt-untagged',
      name: 'Legacy Dinner',
      defaultCurrency: 'PHP',
      createdAt: 2000,
      participants: [{ id: 'u1', name: 'Alice' }],
      expenses: [
        {
          id: 'e1',
          description: 'Food',
          amount: 100,
          paidBy: [{ userId: 'u1', amount: 100 }],
          splitType: 'equal',
          splits: [{ userId: 'u1', amount: 100 }],
          createdAt: 1,
        },
      ],
      payments: [],
    };
    const missingPayments = {
      id: 'evt-no-payments',
      name: 'Old Event',
      defaultCurrency: 'USD',
      createdAt: 1000,
      participants: [],
      expenses: [],
    } as unknown as Event;

    localStorage.setItem(
      'settleit_state',
      JSON.stringify({
        events: [emptyWithDefault, untaggedWithDefault, missingPayments],
        activeEventId: null,
      })
    );

    render(
      <AppProvider>
        <EventManager />
      </AppProvider>
    );

    expect(screen.getByText('Tokyo Trip').closest('button')).toHaveTextContent(
      '0 people · 0 expenses · JPY'
    );
    expect(screen.getByText('Legacy Dinner').closest('button')).toHaveTextContent(
      /^Legacy Dinner1 people · 1 expenses$/
    );
    expect(screen.getByText('Old Event').closest('button')).toHaveTextContent(
      '0 people · 0 expenses · USD'
    );
  });
});
