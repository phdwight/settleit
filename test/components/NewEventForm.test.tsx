import '@testing-library/jest-dom';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppProvider } from '@/contexts/AppContext';
import { NewEventForm } from '@/components/NewEventForm';
import type { AppState } from '@/lib/types';

function getStoredEvents() {
  const raw = localStorage.getItem('settleit_state');
  const parsed = raw ? (JSON.parse(raw) as AppState) : null;
  return parsed?.events ?? [];
}

describe('NewEventForm', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('blocks submit on invalid pending custom currency and clears error on edit', async () => {
    const user = userEvent.setup();
    const onSubmitted = jest.fn();

    render(
      <AppProvider>
        <NewEventForm onSubmitted={onSubmitted} />
      </AppProvider>
    );

    await user.type(screen.getByLabelText('Event name'), 'Osaka');
    await user.selectOptions(screen.getByLabelText('Default currency'), '__custom__');
    const customInput = screen.getByLabelText('Custom 3-letter currency code');
    await user.type(customInput, '12');
    await user.click(screen.getByRole('button', { name: 'Create event' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter a 3-letter currency code (e.g. AED, CHF).'
    );
    expect(onSubmitted).not.toHaveBeenCalled();
    expect(getStoredEvents()).toHaveLength(0);

    // Editing clears the alert
    await user.type(customInput, 'x');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('applies valid pending custom currency matching DEFAULT_CURRENCY and resets custom mode', async () => {
    const user = userEvent.setup();
    const onSubmitted = jest.fn();

    render(
      <AppProvider>
        <NewEventForm onSubmitted={onSubmitted} />
      </AppProvider>
    );

    await user.type(screen.getByLabelText('Event name'), 'Manila Trip');
    await user.selectOptions(screen.getByLabelText('Default currency'), '__custom__');
    await user.type(screen.getByLabelText('Custom 3-letter currency code'), '  php  ');
    await user.click(screen.getByRole('button', { name: 'Create event' }));

    expect(onSubmitted).toHaveBeenCalledTimes(1);
    const events = getStoredEvents();
    expect(events).toHaveLength(1);
    expect(events[0].defaultCurrency).toBe('PHP');
    expect(screen.queryByLabelText('Custom 3-letter currency code')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Default currency')).toHaveValue('PHP');
  });
});
