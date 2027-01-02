import '@testing-library/jest-dom';
import React from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppProvider } from '@/contexts/AppContext';
import Home from '@/app/page';
import type { AppState, Event } from '@/lib/types';

const makeEvent = (id: string, name: string): Event => ({
  id,
  name,
  createdAt: id === 'e1' ? 1 : 2,
  participants: [{ id: 'u1', name: 'Alice' }],
  expenses: [],
  payments: [],
});

// Rendered inside the main region the root layout provides, which is where
// focus lands when a closed dialog's opener is gone.
function renderHome(state: AppState) {
  localStorage.setItem('settleit_state', JSON.stringify(state));
  return render(
    <AppProvider>
      <main id="main-content" tabIndex={-1}>
        <Home />
      </main>
    </AppProvider>
  );
}

describe('Home page', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('opens the next event on Summary after switching events from More', async () => {
    const user = userEvent.setup();
    renderHome({ events: [makeEvent('e1', 'One'), makeEvent('e2', 'Two')], activeEventId: 'e1' });

    await user.click(screen.getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: 'Switch event' }));
    // The event list has no tabs to navigate.
    expect(screen.queryByRole('button', { name: 'Summary' })).not.toBeInTheDocument();

    await user.click(screen.getByText('Two'));
    expect(screen.getByRole('button', { name: 'Summary' })).toHaveAttribute('aria-current', 'page');
  });

  it('closes an open expense sheet when another tab deletes the event', async () => {
    const user = userEvent.setup();
    renderHome({ events: [makeEvent('e1', 'One')], activeEventId: 'e1' });

    await user.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(screen.getByRole('dialog', { name: 'Add expense' })).toBeInTheDocument();

    const emptied: AppState = { events: [], activeEventId: null };
    act(() => {
      localStorage.setItem('settleit_state', JSON.stringify(emptied));
      window.dispatchEvent(new StorageEvent('storage', { key: 'settleit_state' }));
    });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Your Events')).toBeInTheDocument();
  });

  it('drops its events when another tab clears all data', () => {
    renderHome({ events: [makeEvent('e1', 'One')], activeEventId: 'e1' });
    expect(screen.getByRole('heading', { name: 'One' })).toBeInTheDocument();

    act(() => {
      localStorage.clear();
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
    });

    expect(screen.getByText('Your Events')).toBeInTheDocument();
    expect(screen.queryByText('One')).not.toBeInTheDocument();
  });

  it('offers the + button on the events list once there is an event', async () => {
    const user = userEvent.setup();
    renderHome({ events: [makeEvent('e1', 'One')], activeEventId: null });

    expect(screen.queryByRole('button', { name: 'Create your first event' })).not.toBeInTheDocument();
    const add = screen.getByRole('button', { name: 'New event' });
    await user.click(add);

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText('Event name')).toBeInTheDocument();

    // Closing without creating returns focus to the + button, not to the page.
    await user.keyboard('{Escape}');
    expect(add).toHaveFocus();
  });

  it('creates an event with Enter and lands on People without opening another sheet', async () => {
    const user = userEvent.setup();
    renderHome({ events: [], activeEventId: null });

    // First run: the welcome banner's button is the only way in; the + bar is
    // left out so it cannot cover that button.
    expect(screen.queryByRole('button', { name: 'New event' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Create your first event' }));
    await user.type(screen.getByLabelText('Event name'), 'Trip{Enter}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'People' })).toHaveAttribute('aria-current', 'page');
    // The banner button that opened the form is gone; focus lands on the page.
    expect(screen.getByRole('main')).toHaveFocus();
  });
});
