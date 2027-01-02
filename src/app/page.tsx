'use client';

import { useState } from 'react';
import { useApp } from '@/contexts/AppContext';
import { EventManager } from '@/components/EventManager';
import { ParticipantManager } from '@/components/ParticipantManager';
import { ExpenseForm } from '@/components/ExpenseForm';
import { ExpenseList } from '@/components/ExpenseList';
import { DebtSummary } from '@/components/DebtSummary';
import { PersonItemBreakdown } from '@/components/PersonItemBreakdown';
import { MoreMenu } from '@/components/MoreMenu';
import { NewEventForm } from '@/components/NewEventForm';
import { BottomNav, type NavTab } from '@/components/BottomNav';
import { Sheet } from '@/components/Sheet';
import { messages } from '@/lib/messages';
import type { Expense } from '@/lib/types';

export default function Home() {
  const { activeEvent, currencySummaries, events, initialized } = useApp();
  const [tab, setTab] = useState<NavTab>('summary');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);

  // Close any open sheet when the active event changes underneath it (for
  // example when another tab deletes the event), so a stale form never lingers.
  const activeEventId = activeEvent?.id ?? null;
  const [trackedEventId, setTrackedEventId] = useState(activeEventId);
  if (trackedEventId !== activeEventId) {
    setTrackedEventId(activeEventId);
    setSheetOpen(false);
    setEditingExpense(null);
    // Back on the event list: the next event opened starts on Summary.
    if (activeEventId === null) setTab('summary');
  }

  // No active event: show the events list. The FAB creates a new event.
  if (!activeEvent) {
    // First run: the welcome banner's button is the one create action, so the fixed
    // + bar stays out of its way (it would cover the button on short screens).
    const firstRun = initialized && events.length === 0;
    return (
      <>
        <EventManager
          onEventImported={() => { setSheetOpen(false); setTab('summary'); }}
          onCreateEvent={() => setSheetOpen(true)}
        />
        {!firstRun && (
          <BottomNav
            active="summary"
            onSelect={() => {}}
            hideTabs
            onAdd={() => setSheetOpen(true)}
            addLabel={messages.events.newEvent}
          />
        )}
        <Sheet open={sheetOpen} title={messages.events.newEvent} onClose={() => setSheetOpen(false)}>
          <NewEventForm onSubmitted={() => { setSheetOpen(false); setTab('people'); }} />
        </Sheet>
      </>
    );
  }

  const openAdd = () => {
    setEditingExpense(null);
    setSheetOpen(true);
  };

  const openEdit = (expense: Expense) => {
    setEditingExpense(expense);
    setSheetOpen(true);
  };

  const closeSheet = () => {
    setSheetOpen(false);
    setEditingExpense(null);
  };

  // After a successful add/edit, show the expenses list so the entry is
  // visible even if the form was opened from another tab.
  const handleExpenseSubmitted = () => {
    closeSheet();
    setTab('expenses');
  };

  return (
    <>
      <div className="w-full mx-auto px-4 py-6 max-w-2xl page">
        <div className="page-heading">
          <h2 className="page-title">{activeEvent.name}</h2>
        </div>

        {tab === 'summary' && (
          <div className="space-y-4">
            <DebtSummary />
            {currencySummaries.length <= 1 && (
              <PersonItemBreakdown key={activeEvent.id} />
            )}
          </div>
        )}
        {tab === 'expenses' && <ExpenseList onEdit={openEdit} />}
        {tab === 'people' && <ParticipantManager />}
        {tab === 'more' && (
          <MoreMenu
            onEventCreated={() => setTab('people')}
            onEventImported={() => setTab('summary')}
          />
        )}
      </div>

      <BottomNav
        active={tab}
        onSelect={setTab}
        onAdd={openAdd}
        addLabel={messages.expenses.addTitle}
      />

      <Sheet
        open={sheetOpen}
        title={editingExpense ? messages.expenses.editTitle : messages.expenses.addTitle}
        onClose={closeSheet}
      >
        <ExpenseForm key={editingExpense?.id ?? 'new'} expense={editingExpense ?? undefined} onSubmitted={handleExpenseSubmitted} />
      </Sheet>
    </>
  );
}
