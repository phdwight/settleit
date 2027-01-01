import type { CurrencySummaryGroup, Debt, Expense, Payment, User } from './types';
import { getCurrencyKey, getEventCurrencyKeys } from './currency';
import { isMonetaryZero, MONEY_EPSILON, roundCents } from './money';

export class DebtSimplifier {
  simplifyByCurrency(
    expenses: Expense[],
    participants: User[],
    payments: Payment[] = [],
    defaultCurrency?: string
  ): CurrencySummaryGroup[] {
    const currencyKeys = getEventCurrencyKeys(expenses, payments, defaultCurrency);
    if (currencyKeys.length === 0) return [];

    return currencyKeys.map(currencyKey => {
      const groupExpenses = expenses.filter(
        expense => getCurrencyKey(expense.currency) === currencyKey
      );
      const groupPayments = payments.filter(
        payment => getCurrencyKey(payment.currency) === currencyKey
      );
      const rawTotal = groupExpenses.reduce(
        (sum, expense) =>
          sum + (typeof expense.amount === 'number' && Number.isFinite(expense.amount) ? expense.amount : 0),
        0
      );
      const totalSpent = isMonetaryZero(rawTotal) ? 0 : roundCents(rawTotal);
      const currency = currencyKey || undefined;
      const debts = this.simplifySingleCurrency(
        groupExpenses,
        participants,
        groupPayments,
        currency
      );

      return {
        currencyKey,
        currency,
        expenses: groupExpenses,
        payments: groupPayments,
        totalSpent,
        debts,
      };
    });
  }

  simplify(
    expenses: Expense[],
    participants: User[],
    payments: Payment[] = [],
    defaultCurrency?: string
  ): Debt[] {
    return this.simplifyByCurrency(expenses, participants, payments, defaultCurrency).flatMap(
      group => group.debts
    );
  }

  private simplifySingleCurrency(
    expenses: Expense[],
    participants: User[],
    payments: Payment[],
    currency?: string
  ): Debt[] {
    if (!participants?.length || (!expenses?.length && !payments?.length)) return [];
    // Compute net balance for each user (positive = owed money, negative = owes money)
    const balance: Record<string, number> = {};
    participants.forEach(p => { balance[p.id] = 0; });

    expenses.forEach(expense => {
      // Each payer is owed back their contribution
      if (Array.isArray(expense.paidBy)) {
        expense.paidBy.forEach(payer => {
          balance[payer.userId] = (balance[payer.userId] ?? 0) + payer.amount;
        });
      } else {
        // Legacy single-payer format
        balance[expense.paidBy as string] = (balance[expense.paidBy as string] ?? 0) + expense.amount;
      }
      expense.splits.forEach(split => {
        balance[split.userId] = (balance[split.userId] ?? 0) - split.amount;
      });
    });

    // Apply recorded settlements: paying back reduces what the payer owes
    // (balance up) and reduces what the payee is owed (balance down).
    payments.forEach(payment => {
      balance[payment.from] = (balance[payment.from] ?? 0) + payment.amount;
      balance[payment.to] = (balance[payment.to] ?? 0) - payment.amount;
    });

    // Convert to arrays of creditors and debtors
    const creditors: { id: string; amount: number }[] = [];
    const debtors: { id: string; amount: number }[] = [];

    Object.entries(balance).forEach(([id, amt]) => {
      const rounded = roundCents(amt);
      if (rounded > MONEY_EPSILON) creditors.push({ id, amount: rounded });
      else if (rounded < -MONEY_EPSILON) debtors.push({ id, amount: -rounded });
    });

    const debts: Debt[] = [];

    // Greedy settlement
    let ci = 0, di = 0;
    while (ci < creditors.length && di < debtors.length) {
      const credit = creditors[ci];
      const debt = debtors[di];
      const settled = Math.min(credit.amount, debt.amount);
      const roundedSettled = roundCents(settled);

      if (roundedSettled > MONEY_EPSILON) {
        debts.push({
          from: debt.id,
          to: credit.id,
          amount: roundedSettled,
          ...(currency ? { currency } : {}),
        });
      }

      credit.amount = roundCents(credit.amount - settled);
      debt.amount = roundCents(debt.amount - settled);

      if (credit.amount < MONEY_EPSILON) ci++;
      if (debt.amount < MONEY_EPSILON) di++;
    }

    return debts;
  }
}
