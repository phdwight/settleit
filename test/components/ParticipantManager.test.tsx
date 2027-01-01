import '@testing-library/jest-dom';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppProvider } from '@/contexts/AppContext';
import { ParticipantManager } from '@/components/ParticipantManager';
import { SaveErrorBanner } from '@/components/SaveErrorBanner';
import type { AppState } from '@/lib/types';

const STATE: AppState = {
  events: [
    {
      id: 'evt-1',
      name: 'Trip',
      createdAt: 1,
      participants: [
        { id: 'u1', name: 'Alice' },
        { id: 'u2', name: 'Bob' },
        { id: 'u3', name: 'Carol' },
      ],
      expenses: [
        {
          id: 'e1',
          description: 'Lunch',
          amount: 90,
          paidBy: [{ userId: 'u1', amount: 90 }],
          splitType: 'equal',
          splits: [
            { userId: 'u1', amount: 30 },
            { userId: 'u2', amount: 30 },
            { userId: 'u3', amount: 30 },
          ],
          createdAt: 1,
        },
      ],
      payments: [{ id: 'p1', from: 'u2', to: 'u1', amount: 30, createdAt: 2 }],
    },
  ],
  activeEventId: 'evt-1',
};

function storedEvent() {
  return (JSON.parse(localStorage.getItem('settleit_state')!) as AppState).events[0];
}

describe('ParticipantManager', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('settleit_state', JSON.stringify(STATE));
  });

  it('disables removal for a participant who paid for an expense', () => {
    render(<AppProvider><ParticipantManager /></AppProvider>);
    expect(screen.getByRole('button', { name: /Remove disabled: this participant has paid/ })).toBeDisabled();
    // The reason is visible text, not only a hover tooltip.
    expect(
      screen.getByText('This participant has paid for one or more expenses. Delete or reassign those expenses first.')
    ).toBeInTheDocument();
  });

  it('spells out affected expenses and payments, and cancel changes nothing', async () => {
    const user = userEvent.setup();
    render(<AppProvider><ParticipantManager /></AppProvider>);

    await user.click(screen.getByRole('button', { name: 'Remove Bob' }));
    expect(screen.getByText('1 other expense will be updated to drop their share.')).toBeInTheDocument();
    expect(screen.getByText('1 recorded payment involving them will be deleted.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(storedEvent().participants).toHaveLength(3);
    expect(storedEvent().payments).toHaveLength(1);
  });

  it('removes the participant, their share, and their payments on confirm', async () => {
    const user = userEvent.setup();
    render(<AppProvider><ParticipantManager /></AppProvider>);

    await user.click(screen.getByRole('button', { name: 'Remove Bob' }));
    await user.click(screen.getByRole('button', { name: 'Remove' }));

    const event = storedEvent();
    expect(event.participants.map(p => p.name)).toEqual(['Alice', 'Carol']);
    expect(event.payments).toEqual([]);
    expect(event.expenses[0].splits).toEqual([
      { userId: 'u1', amount: 45 },
      { userId: 'u3', amount: 45 },
    ]);
  });

  it('keeps focus in the name field after adding with the button or Enter', async () => {
    const user = userEvent.setup();
    render(<AppProvider><ParticipantManager /></AppProvider>);
    const input = screen.getByLabelText('Participant name');

    await user.type(input, 'Dave');
    await user.click(screen.getByRole('button', { name: 'Add participant' }));
    expect(input).toHaveFocus();
    expect(input).toHaveValue('');

    await user.keyboard('Erin{Enter}');
    expect(input).toHaveFocus();
    expect(storedEvent().participants.map(p => p.name)).toEqual(['Alice', 'Bob', 'Carol', 'Dave', 'Erin']);
  });

  it('warns when a change cannot be written to storage and clears once saving works again', async () => {
    const user = userEvent.setup();
    render(
      <AppProvider>
        <SaveErrorBanner />
        <ParticipantManager />
      </AppProvider>
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await user.type(screen.getByLabelText('Participant name'), 'Dave{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent(/could not be saved/);

    setItem.mockRestore();
    await user.type(screen.getByLabelText('Participant name'), 'Erin{Enter}');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
