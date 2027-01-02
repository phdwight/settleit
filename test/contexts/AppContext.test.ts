/**
 * Tests for the AppContext reducer logic.
 * Imports the real reducer (single source of truth — handoff.md DRY rule).
 */
import type { AppState, Event, Expense } from '@/lib/types';
import { reducer } from '@/contexts/AppContext';
import { DebtSimplifier } from '@/lib/DebtSimplifier';
import { hasPaidAnyExpense } from '@/lib/participantGuards';

const makeEvent = (overrides: Partial<Event> = {}): Event => ({
  id: 'evt-1',
  name: 'Test Event',
  createdAt: 1000,
  participants: [],
  expenses: [],
  payments: [],
  ...overrides,
});

const makeExpense = (overrides: Partial<Expense> = {}): Expense => ({
  id: 'exp-1',
  description: 'Pizza',
  amount: 30,
  paidBy: [{ userId: 'u1', amount: 30 }],
  splitType: 'equal',
  splits: [
    { userId: 'u1', amount: 15 },
    { userId: 'u2', amount: 15 },
  ],
  createdAt: 2000,
  ...overrides,
});

describe('AppContext reducer', () => {
  const emptyState: AppState = { events: [], activeEventId: null };

  describe('SET_STATE', () => {
    it('replaces the entire state', () => {
      const newState: AppState = { events: [makeEvent()], activeEventId: 'evt-1' };
      expect(reducer(emptyState, { type: 'SET_STATE', payload: newState })).toEqual(newState);
    });
  });

  describe('CREATE_EVENT', () => {
    it('adds event and sets it as active', () => {
      const event = makeEvent();
      const state = reducer(emptyState, { type: 'CREATE_EVENT', payload: event });
      expect(state.events).toHaveLength(1);
      expect(state.activeEventId).toBe('evt-1');
    });
  });

  describe('SELECT_EVENT', () => {
    it('sets activeEventId', () => {
      const state: AppState = { events: [makeEvent()], activeEventId: null };
      const next = reducer(state, { type: 'SELECT_EVENT', payload: 'evt-1' });
      expect(next.activeEventId).toBe('evt-1');
    });
  });

  describe('DELETE_EVENT', () => {
    it('removes event and clears active if it was active', () => {
      const state: AppState = { events: [makeEvent()], activeEventId: 'evt-1' };
      const next = reducer(state, { type: 'DELETE_EVENT', payload: 'evt-1' });
      expect(next.events).toHaveLength(0);
      expect(next.activeEventId).toBeNull();
    });

    it('keeps active if a different event is deleted', () => {
      const state: AppState = {
        events: [makeEvent({ id: 'evt-1' }), makeEvent({ id: 'evt-2' })],
        activeEventId: 'evt-1',
      };
      const next = reducer(state, { type: 'DELETE_EVENT', payload: 'evt-2' });
      expect(next.events).toHaveLength(1);
      expect(next.activeEventId).toBe('evt-1');
    });
  });

  describe('GO_BACK', () => {
    it('clears activeEventId', () => {
      const state: AppState = { events: [makeEvent()], activeEventId: 'evt-1' };
      expect(reducer(state, { type: 'GO_BACK' }).activeEventId).toBeNull();
    });
  });

  describe('ADD_PARTICIPANT', () => {
    it('adds participant to active event', () => {
      const state: AppState = { events: [makeEvent()], activeEventId: 'evt-1' };
      const next = reducer(state, { type: 'ADD_PARTICIPANT', payload: { id: 'u1', name: 'Alice' } });
      expect(next.events[0].participants).toHaveLength(1);
      expect(next.events[0].participants[0].name).toBe('Alice');
    });

    it('does nothing if no active event', () => {
      const state: AppState = { events: [makeEvent()], activeEventId: null };
      const next = reducer(state, { type: 'ADD_PARTICIPANT', payload: { id: 'u1', name: 'Alice' } });
      expect(next.events[0].participants).toHaveLength(0);
    });
  });

  describe('SET_PARTICIPANT_EMAIL', () => {
    const state: AppState = {
      events: [
        makeEvent({
          participants: [
            { id: 'u1', name: 'Alice' },
            { id: 'u2', name: 'Bob', email: 'bob@example.com' },
          ],
        }),
      ],
      activeEventId: 'evt-1',
    };

    it('sets and replaces one participant\'s email without touching the others', () => {
      const withAlice = reducer(state, {
        type: 'SET_PARTICIPANT_EMAIL',
        payload: { id: 'u1', email: 'alice@example.com' },
      });
      expect(withAlice.events[0].participants).toEqual([
        { id: 'u1', name: 'Alice', email: 'alice@example.com' },
        { id: 'u2', name: 'Bob', email: 'bob@example.com' },
      ]);

      const changed = reducer(withAlice, {
        type: 'SET_PARTICIPANT_EMAIL',
        payload: { id: 'u2', email: 'robert@example.com' },
      });
      expect(changed.events[0].participants[1]).toEqual({
        id: 'u2',
        name: 'Bob',
        email: 'robert@example.com',
      });
    });

    it('removes the field when the email is cleared', () => {
      const cleared = reducer(state, { type: 'SET_PARTICIPANT_EMAIL', payload: { id: 'u2' } });
      expect(cleared.events[0].participants[1]).toEqual({ id: 'u2', name: 'Bob' });
      expect('email' in cleared.events[0].participants[1]).toBe(false);
    });

    it('does nothing if no active event', () => {
      const idle = { ...state, activeEventId: null };
      expect(
        reducer(idle, { type: 'SET_PARTICIPANT_EMAIL', payload: { id: 'u1', email: 'a@b.co' } })
      ).toBe(idle);
    });
  });

  describe('ADD_EXPENSE', () => {
    it('adds expense to active event', () => {
      const state: AppState = { events: [makeEvent()], activeEventId: 'evt-1' };
      const expense = makeExpense();
      const next = reducer(state, { type: 'ADD_EXPENSE', payload: expense });
      expect(next.events[0].expenses).toHaveLength(1);
    });
  });

  describe('REMOVE_EXPENSE', () => {
    it('removes expense from active event', () => {
      const state: AppState = {
        events: [makeEvent({ expenses: [makeExpense()] })],
        activeEventId: 'evt-1',
      };
      const next = reducer(state, { type: 'REMOVE_EXPENSE', payload: 'exp-1' });
      expect(next.events[0].expenses).toHaveLength(0);
    });

    it('unblocks a participant once their last paid expense is removed', () => {
      const state: AppState = {
        events: [makeEvent({
          participants: [
            { id: 'u1', name: 'Alice' },
            { id: 'u2', name: 'Bob' },
          ],
          expenses: [makeExpense()], // u1 is the payer
        })],
        activeEventId: 'evt-1',
      };
      const before = state.events[0].expenses;
      expect(hasPaidAnyExpense('u1', before)).toBe(true);

      const next = reducer(state, { type: 'REMOVE_EXPENSE', payload: 'exp-1' });
      const after = next.events[0].expenses;
      expect(hasPaidAnyExpense('u1', after)).toBe(false);
    });

    it('recomputes settlement debts after an expense is removed', () => {
      const simplifier = new DebtSimplifier();
      const participants = [
        { id: 'u1', name: 'Alice' },
        { id: 'u2', name: 'Bob' },
      ];
      const state: AppState = {
        events: [makeEvent({ participants, expenses: [makeExpense()] })],
        activeEventId: 'evt-1',
      };
      // Before: u2 owes u1 15
      const debtsBefore = simplifier.simplify(state.events[0].expenses, participants);
      expect(debtsBefore).toEqual([{ from: 'u2', to: 'u1', amount: 15 }]);

      const next = reducer(state, { type: 'REMOVE_EXPENSE', payload: 'exp-1' });
      const debtsAfter = simplifier.simplify(next.events[0].expenses, participants);
      expect(debtsAfter).toEqual([]);
    });
  });

  describe('REMOVE_PARTICIPANT', () => {
    it('removes participant and cleans up their expenses/splits', () => {
      const state: AppState = {
        events: [makeEvent({
          participants: [{ id: 'u1', name: 'Alice' }, { id: 'u2', name: 'Bob' }],
          expenses: [makeExpense()],
        })],
        activeEventId: 'evt-1',
      };
      const next = reducer(state, { type: 'REMOVE_PARTICIPANT', payload: 'u2' });
      expect(next.events[0].participants).toHaveLength(1);
      // Expense still exists (u1 is still a payer) but u2's split is removed
      expect(next.events[0].expenses).toHaveLength(1);
      expect(next.events[0].expenses[0].splits).toHaveLength(1);
      expect(next.events[0].expenses[0].splits[0].userId).toBe('u1');
    });

    it('recomputes equal splits so remaining shares add up to the total', () => {
      // Three-way equal split of $30 → $10 each.
      const expense: Expense = {
        id: 'exp-1',
        description: 'Pizza',
        amount: 30,
        paidBy: [{ userId: 'u1', amount: 30 }],
        splitType: 'equal',
        splits: [
          { userId: 'u1', amount: 10 },
          { userId: 'u2', amount: 10 },
          { userId: 'u3', amount: 10 },
        ],
        createdAt: 2000,
      };
      const state: AppState = {
        events: [makeEvent({
          participants: [
            { id: 'u1', name: 'Alice' },
            { id: 'u2', name: 'Bob' },
            { id: 'u3', name: 'Carol' },
          ],
          expenses: [expense],
        })],
        activeEventId: 'evt-1',
      };
      const next = reducer(state, { type: 'REMOVE_PARTICIPANT', payload: 'u3' });
      const updated = next.events[0].expenses[0];
      expect(updated.splits).toHaveLength(2);
      const total = updated.splits.reduce((s, x) => s + x.amount, 0);
      expect(Math.abs(total - updated.amount)).toBeLessThan(0.01);
    });

    it('leaves manual split amounts untouched for surviving participants', () => {
      const expense: Expense = {
        id: 'exp-1',
        description: 'Dinner',
        amount: 50,
        paidBy: [{ userId: 'u1', amount: 50 }],
        splitType: 'manual',
        splits: [
          { userId: 'u1', amount: 20 },
          { userId: 'u2', amount: 30 },
        ],
        createdAt: 2000,
      };
      const state: AppState = {
        events: [makeEvent({
          participants: [
            { id: 'u1', name: 'Alice' },
            { id: 'u2', name: 'Bob' },
          ],
          expenses: [expense],
        })],
        activeEventId: 'evt-1',
      };
      const next = reducer(state, { type: 'REMOVE_PARTICIPANT', payload: 'u2' });
      const updated = next.events[0].expenses[0];
      expect(updated.splits).toEqual([{ userId: 'u1', amount: 20 }]);
    });

    it('blocks removal of a participant who has paid for any expense', () => {
      const state: AppState = {
        events: [makeEvent({
          participants: [
            { id: 'u1', name: 'Alice' },
            { id: 'u2', name: 'Bob' },
          ],
          expenses: [makeExpense()], // u1 is the payer
        })],
        activeEventId: 'evt-1',
      };
      const next = reducer(state, { type: 'REMOVE_PARTICIPANT', payload: 'u1' });
      // State should be unchanged for the active event
      expect(next.events[0].participants).toHaveLength(2);
      expect(next.events[0].expenses).toHaveLength(1);
      expect(next.events[0].expenses[0].paidBy).toEqual([{ userId: 'u1', amount: 30 }]);
    });

    it('drops recorded payments that involve the removed participant', () => {
      const state: AppState = {
        events: [makeEvent({
          participants: [{ id: 'u1', name: 'Alice' }, { id: 'u2', name: 'Bob' }],
          payments: [{ id: 'pay-1', from: 'u2', to: 'u1', amount: 10, createdAt: 3000 }],
        })],
        activeEventId: 'evt-1',
      };
      const next = reducer(state, { type: 'REMOVE_PARTICIPANT', payload: 'u2' });
      expect(next.events[0].payments).toEqual([]);
    });

    it('renormalizes percentage splits to 100% when a non-sole participant is removed', () => {
      const expense: Expense = {
        id: 'exp-pct',
        description: 'Dinner',
        amount: 100,
        paidBy: [{ userId: 'u1', amount: 100 }],
        splitType: 'percentage',
        splits: [
          { userId: 'u1', amount: 50 },
          { userId: 'u2', amount: 30 },
          { userId: 'u3', amount: 20 },
        ],
        splitPercentages: { u1: 50, u2: 30, u3: 20 },
        createdAt: 2000,
      };
      const state: AppState = {
        events: [makeEvent({
          participants: [
            { id: 'u1', name: 'Alice' },
            { id: 'u2', name: 'Bob' },
            { id: 'u3', name: 'Carol' },
          ],
          expenses: [expense],
        })],
        activeEventId: 'evt-1',
      };
      const next = reducer(state, { type: 'REMOVE_PARTICIPANT', payload: 'u2' });
      const updated = next.events[0].expenses[0];
      expect(updated.splitPercentages).toEqual({ u1: 71.43, u3: 28.57 });
      expect(updated.splits).toEqual([
        { userId: 'u1', amount: 71.43 },
        { userId: 'u3', amount: 28.57 },
      ]);
      expect(updated.splits.reduce((s, sp) => s + sp.amount, 0)).toBeCloseTo(100, 2);
    });

    it('recalculates shared itemized splits when a non-exclusive participant is removed', () => {
      const expense: Expense = {
        id: 'exp-item',
        description: 'Cafe',
        amount: 22,
        paidBy: [{ userId: 'u1', amount: 22 }],
        splitType: 'itemized',
        splits: [
          { userId: 'u1', amount: 11 },
          { userId: 'u2', amount: 11 },
        ],
        receiptBreakdown: {
          items: [
            { id: 'i1', name: 'Latte', amount: 20, assignedTo: ['u1', 'u2'] },
          ],
          tax: 2,
          taxSplitMode: 'proportional',
          receiptTotal: 22,
        },
        createdAt: 2000,
      };
      const state: AppState = {
        events: [makeEvent({
          participants: [{ id: 'u1', name: 'Alice' }, { id: 'u2', name: 'Bob' }],
          expenses: [expense],
        })],
        activeEventId: 'evt-1',
      };
      const next = reducer(state, { type: 'REMOVE_PARTICIPANT', payload: 'u2' });
      const updated = next.events[0].expenses[0];
      expect(updated.splits).toEqual([{ userId: 'u1', amount: 22 }]);
      expect(updated.receiptBreakdown?.items).toEqual([
        { id: 'i1', name: 'Latte', amount: 20, assignedTo: ['u1'] },
      ]);
    });

    it('blocks removing a participant who exclusively owns a non-zero itemized item', () => {
      const expense: Expense = {
        id: 'exp-item-excl',
        description: 'Cafe',
        amount: 22,
        paidBy: [{ userId: 'u1', amount: 22 }],
        splitType: 'itemized',
        splits: [
          { userId: 'u1', amount: 11 },
          { userId: 'u2', amount: 11 },
        ],
        receiptBreakdown: {
          items: [
            { id: 'i1', name: 'Latte', amount: 10, assignedTo: ['u1', 'u2'] },
            { id: 'i2', name: 'Muffin', amount: 10, assignedTo: ['u2'] },
          ],
          tax: 2,
          taxSplitMode: 'proportional',
          receiptTotal: 22,
        },
        createdAt: 2000,
      };
      const state: AppState = {
        events: [makeEvent({
          participants: [{ id: 'u1', name: 'Alice' }, { id: 'u2', name: 'Bob' }],
          expenses: [expense],
        })],
        activeEventId: 'evt-1',
      };
      const next = reducer(state, { type: 'REMOVE_PARTICIPANT', payload: 'u2' });
      expect(next.events[0].participants).toHaveLength(2);
      expect(next.events[0].expenses[0]).toEqual(expense);
    });
  });

  describe('SYNC_EVENTS', () => {
    const state: AppState = {
      events: [makeEvent(), makeEvent({ id: 'evt-2', name: 'Other' })],
      activeEventId: 'evt-2',
    };

    it('returns the same state object when the other tab saved identical events', () => {
      const copy = JSON.parse(JSON.stringify(state.events));
      expect(reducer(state, { type: 'SYNC_EVENTS', payload: copy })).toBe(state);
    });

    it('adopts changed events and keeps this tab on its own event', () => {
      const changed = [makeEvent({ name: 'Renamed' }), makeEvent({ id: 'evt-2', name: 'Other' })];
      const next = reducer(state, { type: 'SYNC_EVENTS', payload: changed });
      expect(next.events).toBe(changed);
      expect(next.activeEventId).toBe('evt-2');
    });

    it('returns to the event list when the other tab deleted the open event', () => {
      const next = reducer(state, { type: 'SYNC_EVENTS', payload: [makeEvent()] });
      expect(next.activeEventId).toBeNull();
    });
  });

  describe('RESET', () => {
    it('clears participants and expenses of active event', () => {
      const state: AppState = {
        events: [makeEvent({
          participants: [{ id: 'u1', name: 'Alice' }],
          expenses: [makeExpense()],
          payments: [{ id: 'pay-1', from: 'u2', to: 'u1', amount: 15, createdAt: 3000 }],
        })],
        activeEventId: 'evt-1',
      };
      const next = reducer(state, { type: 'RESET' });
      expect(next.events[0].participants).toEqual([]);
      expect(next.events[0].expenses).toEqual([]);
      expect(next.events[0].payments).toEqual([]);
    });
  });

  describe('ADD_PAYMENT / REMOVE_PAYMENT', () => {
    const payment = { id: 'pay-1', from: 'u2', to: 'u1', amount: 15, createdAt: 3000 };

    it('records a payment on the active event', () => {
      const state: AppState = { events: [makeEvent()], activeEventId: 'evt-1' };
      const next = reducer(state, { type: 'ADD_PAYMENT', payload: payment });
      expect(next.events[0].payments).toEqual([payment]);
    });

    it('removes a payment by id', () => {
      const state: AppState = {
        events: [makeEvent({ payments: [payment] })],
        activeEventId: 'evt-1',
      };
      const next = reducer(state, { type: 'REMOVE_PAYMENT', payload: 'pay-1' });
      expect(next.events[0].payments).toEqual([]);
    });

    it('does nothing when there is no active event', () => {
      const state: AppState = { events: [makeEvent()], activeEventId: null };
      const next = reducer(state, { type: 'ADD_PAYMENT', payload: payment });
      expect(next.events[0].payments).toEqual([]);
    });
  });
});
