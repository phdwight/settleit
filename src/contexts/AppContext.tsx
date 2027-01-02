'use client';

import React, { createContext, useContext, useReducer, useEffect, useCallback, useMemo } from 'react';
import type {
  AppState,
  CurrencySummaryGroup,
  Debt,
  Event,
  User,
  Expense,
  SplitType,
  PayerDetail,
  Payment,
  ReceiptBreakdown,
} from '@/lib/types';
import { StorageService, STORAGE_KEY } from '@/lib/StorageService';
import { SplitCalculator } from '@/lib/SplitCalculator';
import { DebtSimplifier } from '@/lib/DebtSimplifier';
import { EventExportService } from '@/lib/EventExportService';
import { normalizeCurrency } from '@/lib/currency';
import { generateId } from '@/lib/generateId';
import { isParticipantRemovalBlocked } from '@/lib/participantGuards';
import { distributeByWeights, roundCents } from '@/lib/money';

interface ExpenseInputParams {
  description: string;
  amount: number;
  currency?: string;
  paidBy: PayerDetail[];
  splitType: SplitType;
  manualAmounts?: Record<string, number>;
  percentages?: Record<string, number>;
  receiptBreakdown?: ReceiptBreakdown;
  participantIds: string[];
  receiptImage?: string;
  moreReceiptImages?: string[];
}

interface AppContextValue {
  // Event management
  events: Event[];
  activeEventId: string | null;
  activeEvent: Event | null;
  createEvent: (name: string, defaultCurrency?: string) => void;
  selectEvent: (id: string) => void;
  deleteEvent: (id: string) => void;
  goBack: () => void;
  exportEvent: () => void;
  importEvent: (file: File) => Promise<void>;
  // Active-event scoped
  participants: User[];
  expenses: Expense[];
  addParticipant: (name: string) => void;
  removeParticipant: (id: string) => void;
  /** Pass undefined to clear the address. */
  setParticipantEmail: (id: string, email: string | undefined) => void;
  addExpense: (params: ExpenseInputParams) => void;
  updateExpense: (id: string, params: ExpenseInputParams) => void;
  removeExpense: (id: string) => void;
  payments: Payment[];
  addPayment: (from: string, to: string, amount: number, note?: string, currency?: string) => void;
  removePayment: (id: string) => void;
  currencySummaries: CurrencySummaryGroup[];
  debts: Debt[];
  reset: () => void;
  /** True when the latest change could not be written to localStorage. */
  saveFailed: boolean;
  /** False until saved data has been read, so first-run UI can wait for it. */
  initialized: boolean;
}

type Action =
  | { type: 'SET_STATE'; payload: AppState }
  | { type: 'SYNC_EVENTS'; payload: Event[] }
  | { type: 'CREATE_EVENT'; payload: Event }
  | { type: 'SELECT_EVENT'; payload: string }
  | { type: 'DELETE_EVENT'; payload: string }
  | { type: 'GO_BACK' }
  | { type: 'ADD_PARTICIPANT'; payload: User }
  | { type: 'REMOVE_PARTICIPANT'; payload: string }
  | { type: 'SET_PARTICIPANT_EMAIL'; payload: { id: string; email?: string } }
  | { type: 'ADD_EXPENSE'; payload: Expense }
  | { type: 'UPDATE_EXPENSE'; payload: { id: string; changes: Partial<Expense> } }
  | { type: 'REMOVE_EXPENSE'; payload: string }
  | { type: 'ADD_PAYMENT'; payload: Payment }
  | { type: 'REMOVE_PAYMENT'; payload: string }
  | { type: 'RESET' };

export type { Action as AppAction };

const initialState: AppState = { events: [], activeEventId: null };

function updateActiveEvent(state: AppState, updater: (event: Event) => Event): AppState {
  if (!state.activeEventId) return state;
  return {
    ...state,
    events: state.events.map(e => e.id === state.activeEventId ? updater(e) : e),
  };
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'SET_STATE': return action.payload;
    case 'SYNC_EVENTS': {
      // Another tab saved. Adopt its events but keep this tab's own view;
      // ignoring identical data stops two tabs from echoing saves forever.
      if (JSON.stringify(action.payload) === JSON.stringify(state.events)) return state;
      return {
        events: action.payload,
        activeEventId: action.payload.some(e => e.id === state.activeEventId)
          ? state.activeEventId
          : null,
      };
    }
    case 'CREATE_EVENT': return { ...state, events: [...state.events, action.payload], activeEventId: action.payload.id };
    case 'SELECT_EVENT': return { ...state, activeEventId: action.payload };
    case 'DELETE_EVENT': {
      const events = state.events.filter(e => e.id !== action.payload);
      return { ...state, events, activeEventId: state.activeEventId === action.payload ? null : state.activeEventId };
    }
    case 'GO_BACK': return { ...state, activeEventId: null };
    case 'ADD_PARTICIPANT': return updateActiveEvent(state, e => ({
      ...e, participants: [...e.participants, action.payload],
    }));
    case 'REMOVE_PARTICIPANT': return updateActiveEvent(state, e => {
      // Guard: do not remove a participant who paid for an expense, owns an
      // exclusive non-zero itemized receipt item, or holds the sole remaining
      // percentage share. Rewriting those would lose debt or break totals.
      if (isParticipantRemovalBlocked(action.payload, e.expenses, e.participants.map(p => p.id))) return e;
      return {
        ...e,
        participants: e.participants.filter(p => p.id !== action.payload),
        payments: (e.payments ?? []).filter(p => p.from !== action.payload && p.to !== action.payload),
        expenses: e.expenses.map(ex => {
          const hadParticipantInSplits = ex.splits.some(s => s.userId === action.payload);
          const remainingSplits = ex.splits.filter(s => s.userId !== action.payload);
          const remainingSplitIds = remainingSplits.map(s => s.userId);

          if (ex.splitType === 'equal' && remainingSplitIds.length > 0) {
            return {
              ...ex,
              splits: calculator.calculate(ex.amount, remainingSplitIds, 'equal'),
            };
          }

          if (ex.splitType === 'percentage' && hadParticipantInSplits && remainingSplitIds.length > 0) {
            const weights = remainingSplits.map(s => ({
              key: s.userId,
              weight: ex.splitPercentages ? (ex.splitPercentages[s.userId] ?? 0) : s.amount,
            }));
            const renormalized = distributeByWeights(100, weights);
            return {
              ...ex,
              splitPercentages: renormalized,
              splits: calculator.calculate(ex.amount, remainingSplitIds, 'percentage', undefined, {
                percentages: renormalized,
              }),
            };
          }

          if (ex.splitType === 'itemized' && ex.receiptBreakdown) {
            const updatedItems = ex.receiptBreakdown.items.map(item => ({
              ...item,
              assignedTo: item.assignedTo.filter(id => id !== action.payload),
            }));
            const updatedBreakdown: ReceiptBreakdown = {
              ...ex.receiptBreakdown,
              items: updatedItems,
            };
            const assignedSet = new Set<string>();
            for (const item of updatedItems) {
              for (const id of item.assignedTo) assignedSet.add(id);
            }
            const remainingIncludedIds = e.participants
              .filter(p => p.id !== action.payload && assignedSet.has(p.id))
              .map(p => p.id);
            const splits =
              remainingIncludedIds.length > 0
                ? calculator.calculate(ex.amount, remainingIncludedIds, 'itemized', undefined, {
                    receiptBreakdown: updatedBreakdown,
                  })
                : remainingSplits;
            return {
              ...ex,
              splits,
              receiptBreakdown: updatedBreakdown,
            };
          }

          return {
            ...ex,
            splits: remainingSplits,
          };
        }),
      };
    });
    case 'SET_PARTICIPANT_EMAIL': return updateActiveEvent(state, e => ({
      ...e,
      participants: e.participants.map(p => {
        if (p.id !== action.payload.id) return p;
        if (action.payload.email) return { ...p, email: action.payload.email };
        const cleared = { ...p };
        delete cleared.email;
        return cleared;
      }),
    }));
    case 'ADD_EXPENSE': return updateActiveEvent(state, e => ({
      ...e, expenses: [...e.expenses, action.payload],
    }));
    case 'UPDATE_EXPENSE': return updateActiveEvent(state, e => ({
      ...e, expenses: e.expenses.map(ex => ex.id === action.payload.id ? { ...ex, ...action.payload.changes } : ex),
    }));
    case 'REMOVE_EXPENSE': return updateActiveEvent(state, e => ({
      ...e, expenses: e.expenses.filter(ex => ex.id !== action.payload),
    }));
    case 'ADD_PAYMENT': return updateActiveEvent(state, e => ({
      ...e, payments: [...(e.payments ?? []), action.payload],
    }));
    case 'REMOVE_PAYMENT': return updateActiveEvent(state, e => ({
      ...e, payments: (e.payments ?? []).filter(p => p.id !== action.payload),
    }));
    case 'RESET': return updateActiveEvent(state, e => ({
      ...e, participants: [], expenses: [], payments: [],
    }));
    default: return state;
  }
}

/** Extra photos only make sense alongside a first one; omit the field when empty. */
function extraReceiptImages(params: ExpenseInputParams): string[] | undefined {
  return params.receiptImage && params.moreReceiptImages?.length
    ? params.moreReceiptImages
    : undefined;
}

const AppContext = createContext<AppContextValue | null>(null);
const storage = new StorageService();
const calculator = new SplitCalculator();
const simplifier = new DebtSimplifier();
const exportService = new EventExportService();

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [initialized, setInitialized] = React.useState(false);

  useEffect(() => {
    const saved = storage.load();
    if (saved) dispatch({ type: 'SET_STATE', payload: saved });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setInitialized(true);
  }, []);

  const [saveFailed, setSaveFailed] = React.useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (initialized) setSaveFailed(!storage.save(state));
  }, [state, initialized]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      // `key` is null when another tab cleared all of localStorage.
      if (event.key !== null && event.key !== STORAGE_KEY) return;
      const saved = storage.load();
      if (saved) {
        dispatch({ type: 'SYNC_EVENTS', payload: saved.events });
      } else if (event.key === null || event.newValue === null) {
        dispatch({ type: 'SYNC_EVENTS', payload: [] });
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const activeEvent = useMemo(() => state.events.find(e => e.id === state.activeEventId) ?? null, [state]);

  const createEvent = useCallback((name: string, defaultCurrency?: string) => {
    const normalizedCurrency = normalizeCurrency(defaultCurrency);
    const event: Event = {
      id: generateId(),
      name: name.trim(),
      ...(normalizedCurrency ? { defaultCurrency: normalizedCurrency } : {}),
      createdAt: Date.now(),
      participants: [],
      expenses: [],
      payments: [],
    };
    dispatch({ type: 'CREATE_EVENT', payload: event });
  }, []);

  const selectEvent = useCallback((id: string) => {
    dispatch({ type: 'SELECT_EVENT', payload: id });
  }, []);

  const deleteEvent = useCallback((id: string) => {
    dispatch({ type: 'DELETE_EVENT', payload: id });
  }, []);

  const goBack = useCallback(() => {
    dispatch({ type: 'GO_BACK' });
  }, []);

  const addParticipant = useCallback((name: string) => {
    const user: User = { id: generateId(), name: name.trim() };
    dispatch({ type: 'ADD_PARTICIPANT', payload: user });
  }, []);

  const removeParticipant = useCallback((id: string) => {
    dispatch({ type: 'REMOVE_PARTICIPANT', payload: id });
  }, []);

  const setParticipantEmail = useCallback((id: string, email: string | undefined) => {
    dispatch({ type: 'SET_PARTICIPANT_EMAIL', payload: email ? { id, email } : { id } });
  }, []);

  const addExpense = useCallback((params: ExpenseInputParams) => {
    const splits = calculator.calculate(
      params.amount,
      params.participantIds,
      params.splitType,
      params.manualAmounts,
      {
        percentages: params.percentages,
        receiptBreakdown: params.receiptBreakdown,
      }
    );
    const normalizedCurrency = normalizeCurrency(params.currency);
    const expense: Expense = {
      id: generateId(),
      description: params.description,
      amount: params.amount,
      ...(normalizedCurrency ? { currency: normalizedCurrency } : {}),
      paidBy: params.paidBy,
      splitType: params.splitType,
      splits,
      receiptImage: params.receiptImage,
      moreReceiptImages: extraReceiptImages(params),
      receiptBreakdown: params.splitType === 'itemized' ? params.receiptBreakdown : undefined,
      splitPercentages: params.splitType === 'percentage' ? params.percentages : undefined,
      createdAt: Date.now(),
    };
    dispatch({ type: 'ADD_EXPENSE', payload: expense });
  }, []);

  const updateExpense = useCallback((id: string, params: ExpenseInputParams) => {
    const splits = calculator.calculate(
      params.amount,
      params.participantIds,
      params.splitType,
      params.manualAmounts,
      {
        percentages: params.percentages,
        receiptBreakdown: params.receiptBreakdown,
      }
    );
    dispatch({
      type: 'UPDATE_EXPENSE',
      payload: {
        id,
        changes: {
          description: params.description,
          amount: params.amount,
          currency: normalizeCurrency(params.currency),
          paidBy: params.paidBy,
          splitType: params.splitType,
          splits,
          receiptImage: params.receiptImage,
          moreReceiptImages: extraReceiptImages(params),
          receiptBreakdown: params.splitType === 'itemized' ? params.receiptBreakdown : undefined,
          splitPercentages: params.splitType === 'percentage' ? params.percentages : undefined,
        },
      },
    });
  }, []);

  const removeExpense = useCallback((id: string) => {
    dispatch({ type: 'REMOVE_EXPENSE', payload: id });
  }, []);

  const addPayment = useCallback((from: string, to: string, amount: number, note?: string, currency?: string) => {
    const normalizedCurrency = normalizeCurrency(currency);
    const payment: Payment = {
      id: generateId(),
      from,
      to,
      amount: roundCents(amount),
      ...(normalizedCurrency ? { currency: normalizedCurrency } : {}),
      note,
      createdAt: Date.now(),
    };
    dispatch({ type: 'ADD_PAYMENT', payload: payment });
  }, []);

  const removePayment = useCallback((id: string) => {
    dispatch({ type: 'REMOVE_PAYMENT', payload: id });
  }, []);

  const reset = useCallback(() => {
    dispatch({ type: 'RESET' });
  }, []);

  const exportEvent = useCallback(() => {
    const event = state.events.find(e => e.id === state.activeEventId);
    if (!event) return;
    exportService.export(event);
  }, [state.events, state.activeEventId]);

  const importEvent = useCallback(async (file: File) => {
    const imported = await exportService.import(file);
    dispatch({ type: 'CREATE_EVENT', payload: imported });
  }, []);

  const participants = useMemo(() => activeEvent?.participants ?? [], [activeEvent]);
  const expenses = useMemo(() => activeEvent?.expenses ?? [], [activeEvent]);
  const payments = useMemo(() => activeEvent?.payments ?? [], [activeEvent]);
  const defaultCurrency = activeEvent?.defaultCurrency;
  const currencySummaries = useMemo(
    () => simplifier.simplifyByCurrency(expenses, participants, payments, defaultCurrency),
    [expenses, participants, payments, defaultCurrency]
  );
  const debts = useMemo(
    () => currencySummaries.flatMap(group => group.debts),
    [currencySummaries]
  );

  return (
    <AppContext.Provider value={{
      events: state.events,
      activeEventId: state.activeEventId,
      activeEvent,
      createEvent,
      selectEvent,
      deleteEvent,
      goBack,
      exportEvent,
      importEvent,
      participants,
      expenses,
      addParticipant,
      removeParticipant,
      setParticipantEmail,
      addExpense,
      updateExpense,
      removeExpense,
      payments,
      addPayment,
      removePayment,
      currencySummaries,
      debts,
      reset,
      saveFailed,
      initialized,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
