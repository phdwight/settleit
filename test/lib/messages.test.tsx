import { render } from '@testing-library/react';
import { messages } from '@/lib/messages';

describe('messages', () => {
  describe('confirmDialog', () => {
    it('exposes default labels', () => {
      expect(messages.confirmDialog.defaultConfirm).toBe('Delete');
      expect(messages.confirmDialog.defaultCancel).toBe('Cancel');
    });
  });

  describe('events', () => {
    it('formats the delete title with the event name', () => {
      expect(messages.events.deleteTitle('Trip')).toBe('Delete "Trip"?');
    });

    it('uses singular for one participant', () => {
      expect(messages.events.deleteParticipantsItem(1)).toBe('1 participant');
    });

    it('uses plural for more than one participant', () => {
      expect(messages.events.deleteParticipantsItem(3)).toBe('3 participants');
    });

    it('uses singular for one expense', () => {
      expect(messages.events.deleteExpensesItem(1)).toBe(
        '1 expense and any attached receipts'
      );
    });

    it('uses plural for more than one expense', () => {
      expect(messages.events.deleteExpensesItem(5)).toBe(
        '5 expenses and any attached receipts'
      );
    });

    it('uses plural for zero', () => {
      expect(messages.events.deleteParticipantsItem(0)).toBe('0 participants');
    });

    it('exposes heading, import labels, and empty-state copy', () => {
      expect(messages.events.heading).toBe('Your Events');
      expect(messages.events.importButton).toBe('Import event');
      expect(messages.events.importError).toContain('invalid file format');
      const { container } = render(<>{messages.events.emptyState}</>);
      expect(container.textContent).toContain('import an exported event');
    });
  });

  describe('more', () => {
    it('shows the release version and the build stamp, or whichever is known', () => {
      expect(messages.more.version('0.2.0', '2027.01.02-120000GMT+8')).toBe(
        'v0.2.0 · build 2027.01.02-120000GMT+8'
      );
      expect(messages.more.version('0.2.0')).toBe('v0.2.0');
      expect(messages.more.version(undefined, '2027.01.02-120000GMT+8')).toBe(
        'build 2027.01.02-120000GMT+8'
      );
      expect(messages.more.version()).toBe('');
    });
  });

  describe('participants', () => {
    it('formats the remove title with the participant name', () => {
      expect(messages.participants.removeTitle('Alice')).toBe('Remove Alice?');
    });

    it('pluralizes deleted expenses correctly', () => {
      expect(messages.participants.removeDeletedExpenses(1)).toBe(
        '1 expense paid solely by them will be deleted.'
      );
      expect(messages.participants.removeDeletedExpenses(4)).toBe(
        '4 expenses paid solely by them will be deleted.'
      );
    });

    it('pluralizes deleted payments correctly', () => {
      expect(messages.participants.removeDeletedPayments(1)).toBe(
        '1 recorded payment involving them will be deleted.'
      );
      expect(messages.participants.removeDeletedPayments(0)).toBe(
        '0 recorded payments involving them will be deleted.'
      );
      expect(messages.participants.removeDeletedPayments(3)).toBe(
        '3 recorded payments involving them will be deleted.'
      );
    });

    it('pluralizes the event card summary', () => {
      expect(messages.events.cardMeta(1, 1)).toBe('1 person · 1 expense');
      expect(messages.events.cardMeta(0, 0)).toBe('0 people · 0 expenses');
      expect(messages.events.cardMeta(3, 2)).toBe('3 people · 2 expenses');
    });

    it('pluralizes modified expenses correctly', () => {
      expect(messages.participants.removeModifiedExpenses(1)).toBe(
        '1 other expense will be updated to drop their share.'
      );
      expect(messages.participants.removeModifiedExpenses(2)).toBe(
        '2 other expenses will be updated to drop their share.'
      );
    });
  });

  describe('expenses', () => {
    it('pluralizes the merged-duplicates note', () => {
      expect(messages.receipt.mergedDuplicates(1)).toBe('Merged 1 repeated line from overlapping photos.');
      expect(messages.receipt.mergedDuplicates(0)).toBe('Merged 0 repeated lines from overlapping photos.');
      expect(messages.receipt.mergedDuplicates(3)).toBe('Merged 3 repeated lines from overlapping photos.');
    });

    it('pluralizes the receipt photo count', () => {
      expect(messages.expenses.receiptPhotoCount(1)).toBe('1 photo');
      expect(messages.expenses.receiptPhotoCount(0)).toBe('0 photos');
      expect(messages.expenses.receiptPhotoCount(3)).toBe('3 photos');
    });

    it('formats the remove title with the description', () => {
      expect(messages.expenses.removeTitle('Pizza')).toBe('Delete "Pizza"?');
    });

    it('exposes a confirm label', () => {
      expect(messages.expenses.removeConfirm).toBe('Delete expense');
    });
  });

  describe('summary', () => {
    it('exposes labels for reset', () => {
      expect(messages.summary.resetButton).toBe('Reset');
      expect(messages.summary.resetTitle).toBe('Reset this event?');
      expect(messages.summary.resetConfirm).toBe('Reset event');
    });
  });

  describe('JSX message bodies', () => {
    it('renders the participant remove intro with the name emphasized', () => {
      const { getByText } = render(<>{messages.participants.removeIntro('Alice')}</>);
      expect(getByText('Alice').tagName).toBe('STRONG');
    });

    it('renders the expense remove body with description and amount', () => {
      const { container } = render(
        <>{messages.expenses.removeBody('Pizza', '$30.00')}</>
      );
      expect(container.textContent).toContain('Pizza');
      expect(container.textContent).toContain('$30.00');
    });

    it('renders the reset body with pluralized counts', () => {
      const { container } = render(<>{messages.summary.resetBody(1, 3)}</>);
      expect(container.textContent).toContain('1 participant will be removed');
      expect(container.textContent).toContain('3 expenses');
    });
  });

  describe('settlements', () => {
    it('exposes settlement labels', () => {
      expect(messages.settlements.settleUp).toBe('Settle up');
      expect(messages.settlements.recordTitle).toBe('Record a payment');
    });

    it('renders the delete body with names and amount', () => {
      const { container } = render(
        <>{messages.settlements.deleteBody('Bob', 'Alice', '15.00')}</>
      );
      expect(container.textContent).toContain('Bob');
      expect(container.textContent).toContain('Alice');
      expect(container.textContent).toContain('15.00');
    });
  });

  describe('receipt and split messages', () => {
    it('maps split types to readable labels', () => {
      expect(messages.expenses.splitTypeLabel('equal')).toBe('Equal');
      expect(messages.expenses.splitTypeLabel('manual')).toBe('Manual');
      expect(messages.expenses.splitTypeLabel('percentage')).toBe('Percentage');
      expect(messages.expenses.splitTypeLabel('itemized')).toBe('By item');
    });

    it('pluralizes itemsSummary for 0, 1, and multiple items', () => {
      expect(messages.expenses.itemsSummary(0, '0.00')).toBe('0 items · Tax & fees: 0.00');
      expect(messages.expenses.itemsSummary(1, '2.00')).toBe('1 item · Tax & fees: 2.00');
      expect(messages.expenses.itemsSummary(3, '4.50')).toBe('3 items · Tax & fees: 4.50');
    });

    it('pluralizes scannedSummary and unassignedItems errors', () => {
      expect(messages.receipt.scannedSummary(0, '0.00', '0.00')).toContain('0 items');
      expect(messages.receipt.scannedSummary(1, '1.00', '11.00')).toContain('1 item');
      expect(messages.receipt.scannedSummary(4, '2.00', '22.00')).toContain('4 items');

      expect(messages.receipt.errors.unassignedItems(1)).toContain('1 unassigned item');
      expect(messages.receipt.errors.unassignedItems(2)).toContain('2 unassigned items');
      expect(messages.receipt.percentAutoPrompt('50.00', 1)).toContain('1 other');
      expect(messages.receipt.percentAutoPrompt('50.00', 2)).toContain('2 others');
      expect(messages.receipt.applyButton).toBe('Apply');
      expect(messages.receipt.splitAmongHint('equal')).toContain('equally');
      expect(messages.receipt.splitAmongHint('manual')).not.toContain('equally');
      expect(messages.participants.removeBlockedExclusiveItemHint).toContain('receipt items');
      expect(messages.participants.removeBlockedSolePercentageHint).toContain('percentage');
      expect(messages.pwa.installButton).toBe('Install');
      expect(messages.scanner.apiKeyRequiredNotice).toContain('Google Gemini, OpenAI, or Anthropic API key');
      expect(messages.scanner.errors.unreadableReceipt).toContain('No data could be extracted');
      expect(messages.receipt.unreadableNotice).toContain('No data could be extracted');
      expect(messages.receipt.recaptureButton).toBe('Recapture');
      expect(messages.receipt.deleteImageButton).toBe('Delete image');
      expect(messages.receipt.retainImageButton).toBe('Retain image');
    });
  });

  describe('personBreakdown', () => {
    it('pluralizes itemCount and expenseCount for 0, 1, and multiple entries', () => {
      expect(messages.personBreakdown.itemCount(0)).toBe('0 items');
      expect(messages.personBreakdown.itemCount(1)).toBe('1 item');
      expect(messages.personBreakdown.itemCount(4)).toBe('4 items');

      expect(messages.personBreakdown.expenseCount(0)).toBe('0 expenses');
      expect(messages.personBreakdown.expenseCount(1)).toBe('1 expense');
      expect(messages.personBreakdown.expenseCount(3)).toBe('3 expenses');
    });

    it('formats shared, split-mode, tax, and status strings accurately', () => {
      expect(messages.personBreakdown.heading).toBe('Items by person');
      expect(messages.personBreakdown.sharedItemMeta(2, '635.00')).toBe('Split 2 ways · 635.00');
      expect(messages.personBreakdown.equalExpenseMeta(1, '20.00')).toBe('Equal split');
      expect(messages.personBreakdown.equalExpenseMeta(3, '30.00')).toBe('Equal · 3 ways · 30.00');
      expect(messages.personBreakdown.manualExpenseMeta()).toBe('Manual share');
      expect(messages.personBreakdown.manualExpenseMeta('50.00')).toBe('Manual share · 50.00');
      expect(messages.personBreakdown.percentageExpenseMeta('25', '100.00')).toBe('25% · 100.00');
      expect(messages.personBreakdown.itemizedFallbackMeta()).toBe('Itemized share');
      expect(messages.personBreakdown.itemizedFallbackMeta('80.00')).toBe('Itemized share · 80.00');
      expect(messages.personBreakdown.taxMeta('equal')).toBe('Tax & fees (Equal)');
      expect(messages.personBreakdown.taxMeta('proportional')).toBe('Tax & fees (Proportional)');
      expect(messages.personBreakdown.owesStatus('15.50')).toBe('Owes 15.50');
      expect(messages.personBreakdown.owedStatus('20.00')).toBe('Owed 20.00');
      expect(messages.personBreakdown.settledStatus).toBe('Settled');
    });
  });

  describe('currency and currency-aware settlements', () => {
    it('pluralizes currencyCount for 0, 1, and multiple currencies', () => {
      expect(messages.currency.currencyCount(0)).toBe('0 currencies');
      expect(messages.currency.currencyCount(1)).toBe('1 currency');
      expect(messages.currency.currencyCount(2)).toBe('2 currencies');
    });

    it('formats currency-aware settlement titles, labels, and accessible names', () => {
      expect(messages.currency.noExpensesInCurrency('JPY')).toBe('No expenses in JPY.');
      expect(messages.settlements.recordTitleWithCurrency('PHP')).toBe('Record a payment (PHP)');
      expect(messages.settlements.amountLabelWithCurrency('USD')).toBe('Amount (USD)');
      expect(messages.settlements.settleUpAria('Bob', 'Alice')).toBe('Settle up: Bob to Alice');
      expect(messages.settlements.settleUpAria('Bob', 'Alice', 'USD')).toBe(
        'Settle up (USD): Bob to Alice'
      );
      expect(messages.settlements.deletePaymentAria('Bob', 'Alice')).toBe(
        'Delete payment: Bob to Alice'
      );
      expect(messages.settlements.deletePaymentAria('Bob', 'Alice', '₱500.00')).toBe(
        'Delete payment: Bob to Alice (₱500.00)'
      );
    });
  });
});
