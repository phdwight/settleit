import '@testing-library/jest-dom';
import React from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppProvider, useApp } from '@/contexts/AppContext';
import { ExpenseForm } from '@/components/ExpenseForm';
import { ExpenseList } from '@/components/ExpenseList';
import { SCANNER_STORAGE_KEY, saveScannerConfig } from '@/lib/scannerSettings';
import { ReceiptScanError } from '@/lib/ReceiptScannerService';
import { roundCents } from '@/lib/money';
import type { AppState } from '@/lib/types';

const SEEDED_STATE: AppState = {
  events: [
    {
      id: 'evt-1',
      name: 'Dinner Night',
      createdAt: 1000,
      participants: [
        { id: 'u1', name: 'Alice' },
        { id: 'u2', name: 'Bob' },
        { id: 'u3', name: 'Carol' },
      ],
      expenses: [],
      payments: [],
    },
  ],
  activeEventId: 'evt-1',
};

function renderWithApp() {
  localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
  const onSubmitted = jest.fn();
  const utils = render(
    <AppProvider>
      <ExpenseForm onSubmitted={onSubmitted} />
      <ExpenseList />
    </AppProvider>
  );
  return { ...utils, onSubmitted };
}

function getStoredExpenses() {
  const raw = localStorage.getItem('settleit_state');
  const parsed = raw ? (JSON.parse(raw) as AppState) : null;
  return parsed?.events[0]?.expenses ?? [];
}

function mockImageProcessing() {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalImage = global.Image;
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  const originalToDataURL = HTMLCanvasElement.prototype.toDataURL;

  URL.createObjectURL = jest.fn(() => 'blob:receipt');
  URL.revokeObjectURL = jest.fn();

  class MockImage {
    width = 1200;
    height = 1600;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    set src(_value: string) {
      queueMicrotask(() => this.onload?.());
    }
  }
  global.Image = MockImage as unknown as typeof Image;

  HTMLCanvasElement.prototype.getContext = jest.fn(() => ({
    drawImage: jest.fn(),
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.toDataURL = jest.fn(
    () => 'data:image/jpeg;base64,aGVsbG8='
  );

  return () => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    global.Image = originalImage;
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    HTMLCanvasElement.prototype.toDataURL = originalToDataURL;
  };
}

describe('ExpenseForm', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('renders all four split mode tabs', () => {
    renderWithApp();
    expect(screen.getByRole('button', { name: 'Equal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'By item' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Amount' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Percent' })).toBeInTheDocument();
  });

  it('rejects negative manual amounts even when they add up, and trims the description', async () => {
    const user = userEvent.setup();
    const { onSubmitted } = renderWithApp();

    await user.type(screen.getByLabelText('Description'), '  Taxi  ');
    await user.type(screen.getByLabelText('Total Amount'), '100');
    const paidBy = screen.getByRole('group', { name: 'Paid By' });
    await user.click(within(paidBy).getByRole('button', { name: 'Alice' }));
    await user.click(screen.getByRole('button', { name: 'Amount' }));
    await user.type(screen.getByLabelText('Amount for Alice'), '-10');
    await user.type(screen.getByLabelText('Amount for Bob'), '110');
    await user.click(screen.getByRole('button', { name: 'Add Expense' }));

    expect(screen.getByText('Manual amounts cannot be negative.')).toBeInTheDocument();
    expect(onSubmitted).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Amount for Alice'));
    await user.clear(screen.getByLabelText('Amount for Bob'));
    await user.type(screen.getByLabelText('Amount for Bob'), '100');
    await user.click(screen.getByRole('button', { name: 'Add Expense' }));

    expect(onSubmitted).toHaveBeenCalledTimes(1);
    expect(getStoredExpenses()[0].description).toBe('Taxi');
  });

  it('saves the inline scanner key on Enter instead of submitting the expense form', async () => {
    const user = userEvent.setup();
    const { onSubmitted } = renderWithApp();

    await user.click(screen.getByRole('button', { name: 'Set up scanner' }));
    await user.type(screen.getByLabelText('API key'), 'test-key{Enter}');

    expect(JSON.parse(localStorage.getItem(SCANNER_STORAGE_KEY)!)).toMatchObject({ apiKey: 'test-key' });
    expect(screen.queryByText('Please enter a description.')).not.toBeInTheDocument();
    expect(onSubmitted).not.toHaveBeenCalled();
  });

  it('excludes the tapped person from Split Among when everyone starts selected', async () => {
    const user = userEvent.setup();
    renderWithApp();

    await user.type(screen.getByLabelText('Description'), 'Cab');
    await user.type(screen.getByLabelText('Total Amount'), '30');
    await user.click(
      within(screen.getByRole('group', { name: 'Paid By' })).getByRole('button', { name: 'Alice' })
    );
    const splitAmong = screen.getByRole('group', { name: 'Split Among' });
    await user.click(within(splitAmong).getByRole('button', { name: 'Carol' }));
    expect(within(splitAmong).getByRole('button', { name: 'Alice' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(splitAmong).getByRole('button', { name: 'Bob' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(splitAmong).getByRole('button', { name: 'Carol' })).toHaveAttribute('aria-pressed', 'false');

    await user.click(screen.getByRole('button', { name: 'Add Expense' }));
    expect(getStoredExpenses()[0].splits).toEqual([
      { userId: 'u1', amount: 15 },
      { userId: 'u2', amount: 15 },
    ]);
  });

  it('scrolls the top-level error into view on every rejected submit', async () => {
    const scrollIntoView = jest.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      const user = userEvent.setup();
      renderWithApp();
      await user.type(screen.getByLabelText('Description'), 'Cab');
      await user.type(screen.getByLabelText('Total Amount'), '30');

      await user.click(screen.getByRole('button', { name: 'Add Expense' }));
      expect(screen.getByRole('alert')).toHaveTextContent('Please select at least one payer.');
      expect(scrollIntoView).toHaveBeenCalledTimes(1);

      await user.click(screen.getByRole('button', { name: 'Add Expense' }));
      expect(scrollIntoView).toHaveBeenCalledTimes(2);
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });

  it('assigns an added discount only to people who already have items, so the expense can be saved', async () => {
    const user = userEvent.setup();
    const { onSubmitted } = renderWithApp();

    await user.type(screen.getByLabelText('Description'), 'Pizza');
    await user.type(screen.getByLabelText('Total Amount'), '25');
    await user.click(
      within(screen.getByRole('group', { name: 'Paid By' })).getByRole('button', { name: 'Alice' })
    );
    await user.click(screen.getByRole('button', { name: 'By item' }));
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await user.type(screen.getByLabelText('Item 1 name'), 'Pizza');
    await user.type(screen.getByLabelText('Item 1 price'), '30');
    const firstItem = screen.getByLabelText('Item 1 name').closest('li')!;
    await user.click(within(firstItem).getByRole('button', { name: 'Alice' }));
    await user.click(within(firstItem).getByRole('button', { name: 'Bob' }));

    await user.click(screen.getByRole('button', { name: /Add .*5\.00 discount/ }));
    const discount = screen.getByLabelText('Item 2 name').closest('li')!;
    expect(within(discount).getByRole('button', { name: 'Alice' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(discount).getByRole('button', { name: 'Bob' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(discount).getByRole('button', { name: 'Carol' })).toHaveAttribute('aria-pressed', 'false');

    await user.click(screen.getByRole('button', { name: 'Add Expense' }));
    expect(onSubmitted).toHaveBeenCalledTimes(1);
    expect(getStoredExpenses()[0].splits).toEqual([
      { userId: 'u1', amount: 12.5 },
      { userId: 'u2', amount: 12.5 },
    ]);
  });

  describe('camera capture and multi-photo receipts', () => {
    /** Gives every processed image its own data URL so photos can be told apart. */
    function distinctImages() {
      let n = 0;
      HTMLCanvasElement.prototype.toDataURL = jest.fn(() => `data:image/jpeg;base64,img${++n}`);
    }
    const photo = (name: string) => new File(['r'], name, { type: 'image/jpeg' });
    const okScan = {
      merchant: 'Long Mart',
      items: [{ name: 'Rice', amount: 30 }],
      tax: 0,
      total: 30,
    };

    it('offers a camera input and scans several photos together as one receipt', async () => {
      const restoreImage = mockImageProcessing();
      distinctImages();
      saveScannerConfig({ provider: 'gemini', apiKey: 'k', model: '' });
      const scanner = { scan: jest.fn().mockResolvedValue(okScan) };
      try {
        const user = userEvent.setup();
        localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
        const onSubmitted = jest.fn();
        render(
          <AppProvider>
            <ExpenseForm scanner={scanner} onSubmitted={onSubmitted} />
            <ExpenseList />
          </AppProvider>
        );

        const camera = screen.getByLabelText('Take a receipt photo with the camera');
        expect(camera).toHaveAttribute('capture', 'environment');
        expect(camera).toHaveAttribute('accept', 'image/*');
        expect(screen.getByRole('button', { name: 'Take photo' })).toBeInTheDocument();

        await user.upload(camera, photo('top.jpg'));
        expect(await screen.findByText(/Found 1 item/)).toBeInTheDocument();
        // One photo is still passed as a plain string (img1 stored, img2 for scanning).
        expect(scanner.scan.mock.calls[0][0]).toBe('data:image/jpeg;base64,img2');

        await user.upload(camera, photo('bottom.jpg'));
        await waitFor(() => expect(scanner.scan).toHaveBeenCalledTimes(2));
        expect(scanner.scan.mock.calls[1][0]).toEqual([
          'data:image/jpeg;base64,img2',
          'data:image/jpeg;base64,img4',
        ]);
        expect(screen.getByRole('button', { name: 'Add another photo' })).toBeInTheDocument();
        expect(screen.getByAltText('Receipt photo 1 of 2')).toBeInTheDocument();
        expect(screen.getByAltText('Receipt photo 2 of 2')).toBeInTheDocument();

        await screen.findByText(/Found 1 item/);
        await user.clear(screen.getByLabelText('Description'));
        await user.type(screen.getByLabelText('Description'), 'Groceries');
        await user.click(
          within(screen.getByRole('group', { name: 'Paid By' })).getByRole('button', { name: 'Alice' })
        );
        const item = screen.getByLabelText('Item 1 name').closest('li')!;
        await user.click(within(item).getByRole('button', { name: 'All' }));
        await user.click(screen.getByRole('button', { name: 'Add Expense' }));

        expect(onSubmitted).toHaveBeenCalledTimes(1);
        const saved = getStoredExpenses()[0];
        expect(saved.receiptImage).toBe('data:image/jpeg;base64,img1');
        expect(saved.moreReceiptImages).toEqual(['data:image/jpeg;base64,img3']);

        expect(screen.getByRole('button', { name: 'View receipt photo 1 of 2' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'View receipt photo 2 of 2' })).toBeInTheDocument();
        expect(screen.getByText('2 photos')).toBeInTheDocument();
      } finally {
        restoreImage();
      }
    });

    it('removes a single photo, caps the count, and stops offering more at the limit', async () => {
      const restoreImage = mockImageProcessing();
      distinctImages();
      try {
        const user = userEvent.setup();
        renderWithApp();
        const fileInput = screen.getByLabelText('Receipt (optional)');
        expect(fileInput).toHaveAttribute('multiple');

        await user.upload(fileInput, [photo('a.jpg'), photo('b.jpg')]);
        expect(await screen.findByAltText('Receipt photo 2 of 2')).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Remove receipt photo 1 of 2' }));
        expect(screen.getByAltText('Receipt preview')).toHaveAttribute('src', 'data:image/jpeg;base64,img3');
        expect(screen.getByRole('button', { name: 'Remove receipt' })).toBeInTheDocument();

        await user.upload(fileInput, ['c', 'd', 'e', 'f', 'g'].map(n => photo(`${n}.jpg`)));
        expect(await screen.findByAltText('Receipt photo 5 of 5')).toBeInTheDocument();
        expect(screen.queryByAltText(/of 6/)).not.toBeInTheDocument();
        expect(screen.getByRole('alert')).toHaveTextContent(
          'Only 5 photos fit on one expense; the extra photos were not added.'
        );
        expect(screen.getByText('Maximum of 5 photos reached.')).toBeInTheDocument();
        expect(fileInput).toBeDisabled();
        expect(screen.getByRole('button', { name: 'Add another photo' })).toBeDisabled();
      } finally {
        restoreImage();
      }
    });

    it('tells the user when repeated lines from overlapping photos were merged', async () => {
      const restoreImage = mockImageProcessing();
      distinctImages();
      saveScannerConfig({ provider: 'gemini', apiKey: 'k', model: '' });
      const scanner = { scan: jest.fn().mockResolvedValue({ ...okScan, mergedDuplicates: 2 }) };
      try {
        const user = userEvent.setup();
        localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
        render(
          <AppProvider>
            <ExpenseForm scanner={scanner} />
          </AppProvider>
        );
        await user.upload(screen.getByLabelText('Receipt (optional)'), [photo('a.jpg'), photo('b.jpg')]);
        expect(
          await screen.findByText(/Found 1 item.*Merged 2 repeated lines from overlapping photos\./)
        ).toBeInTheDocument();
      } finally {
        restoreImage();
      }
    });

    it('with several unreadable photos, adds rather than replaces, and lets one unclear photo be swapped', async () => {
      const restoreImage = mockImageProcessing();
      distinctImages();
      saveScannerConfig({ provider: 'gemini', apiKey: 'k', model: '' });
      const scanner = { scan: jest.fn().mockRejectedValue(new ReceiptScanError('unreadableReceipt')) };
      try {
        const user = userEvent.setup();
        localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
        render(
          <AppProvider>
            <ExpenseForm scanner={scanner} />
          </AppProvider>
        );
        const fileInput = screen.getByLabelText('Receipt (optional)');
        await user.upload(fileInput, ['a', 'b', 'c', 'd', 'e'].map(n => photo(`${n}.jpg`)));
        // The destructive choice says it removes every photo.
        expect(await screen.findByRole('button', { name: 'Delete all photos' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Delete image' })).not.toBeInTheDocument();

        // Recapture would throw away every photo, so it is not offered; the
        // user is told how to swap a single unclear one instead.
        expect(screen.queryByRole('button', { name: 'Recapture' })).not.toBeInTheDocument();
        expect(screen.getByText(/To retake an unclear photo, remove it with ✕/)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Add another photo' })).toBeDisabled();
        expect(fileInput).toBeDisabled();

        // Saving is blocked with a message that names only the choices on screen.
        await user.click(screen.getByRole('button', { name: 'Add Expense' }));
        expect(
          screen.getByText(/Remove an unclear photo with ✕ and add it again, or choose Delete all photos or Retain image/)
        ).toBeInTheDocument();
        expect(screen.queryByText(/Choose Recapture/)).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Remove receipt photo 5 of 5' }));
        await waitFor(() => expect(screen.getByRole('button', { name: 'Add another photo' })).toHaveFocus());

        // The replacement is added to the four good photos, not swapped for them.
        await user.upload(fileInput, photo('e2.jpg'));
        expect(await screen.findByAltText('Receipt photo 5 of 5')).toBeInTheDocument();
        await waitFor(() => expect(scanner.scan).toHaveBeenCalledTimes(2));
        expect(scanner.scan.mock.calls[1][0]).toHaveLength(5);
      } finally {
        restoreImage();
      }
    });

    it('keeps the good photo when one of two unreadable photos is removed and retaken', async () => {
      const restoreImage = mockImageProcessing();
      distinctImages();
      saveScannerConfig({ provider: 'gemini', apiKey: 'k', model: '' });
      const scanner = {
        scan: jest
          .fn()
          .mockRejectedValueOnce(new ReceiptScanError('unreadableReceipt'))
          .mockResolvedValue(okScan),
      };
      try {
        const user = userEvent.setup();
        localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
        render(
          <AppProvider>
            <ExpenseForm scanner={scanner} />
          </AppProvider>
        );
        const fileInput = screen.getByLabelText('Receipt (optional)');
        await user.upload(fileInput, [photo('top.jpg'), photo('blurry.jpg')]);
        expect(await screen.findByText(/To retake an unclear photo/)).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Remove receipt photo 2 of 2' }));
        // One photo left, but this is not the "retake the only photo" case.
        expect(screen.getByRole('button', { name: 'Add another photo' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Retake photo' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Recapture' })).not.toBeInTheDocument();

        await user.upload(fileInput, photo('sharp.jpg'));
        expect(await screen.findByAltText('Receipt photo 2 of 2')).toBeInTheDocument();
        expect(screen.getByAltText('Receipt photo 1 of 2')).toHaveAttribute('src', 'data:image/jpeg;base64,img1');
        await waitFor(() => expect(scanner.scan).toHaveBeenCalledTimes(2));
        expect(scanner.scan.mock.calls[1][0]).toEqual([
          'data:image/jpeg;base64,img2',
          'data:image/jpeg;base64,img6',
        ]);
      } finally {
        restoreImage();
      }
    });

    it('replaces the photos when recapturing an unreadable receipt', async () => {
      const restoreImage = mockImageProcessing();
      distinctImages();
      saveScannerConfig({ provider: 'gemini', apiKey: 'k', model: '' });
      const scanner = {
        scan: jest
          .fn()
          .mockRejectedValueOnce(new ReceiptScanError('unreadableReceipt'))
          .mockResolvedValue(okScan),
      };
      try {
        const user = userEvent.setup();
        localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
        render(
          <AppProvider>
            <ExpenseForm scanner={scanner} />
          </AppProvider>
        );
        const fileInput = screen.getByLabelText('Receipt (optional)');
        await user.upload(fileInput, photo('blurry.jpg'));
        expect(await screen.findByRole('button', { name: 'Recapture' })).toBeInTheDocument();
        // The camera button says what it will do in this state.
        expect(screen.getByRole('button', { name: 'Retake photo' })).toBeInTheDocument();
        expect(screen.getByText('The new photo replaces the unreadable one.')).toBeInTheDocument();

        await user.upload(fileInput, photo('sharp.jpg'));
        expect(await screen.findByText(/Found 1 item/)).toBeInTheDocument();
        expect(screen.getByAltText('Receipt preview')).toHaveAttribute('src', 'data:image/jpeg;base64,img3');
        expect(scanner.scan.mock.calls[1][0]).toBe('data:image/jpeg;base64,img4');
      } finally {
        restoreImage();
      }
    });
  });

  it('opens a legacy single-payer expense for editing without crashing', () => {
    const legacy = {
      id: 'old-1',
      description: 'Old dinner',
      amount: 60,
      paidBy: 'u2',
      splitType: 'equal',
      splits: [
        { userId: 'u1', amount: 30 },
        { userId: 'u2', amount: 30 },
      ],
      createdAt: 1,
    } as unknown as AppState['events'][number]['expenses'][number];
    localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
    render(
      <AppProvider>
        <ExpenseForm expense={legacy} />
      </AppProvider>
    );
    const paidBy = screen.getByRole('group', { name: 'Paid By' });
    expect(within(paidBy).getByRole('button', { name: 'Bob' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(paidBy).getByRole('button', { name: 'Alice' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('validates and submits a percentage split summing exactly to total', async () => {
    const user = userEvent.setup();
    const { onSubmitted } = renderWithApp();

    await user.type(screen.getByLabelText('Description'), 'Hotel');
    await user.type(screen.getByLabelText('Total Amount'), '100');
    await user.click(screen.getAllByRole('button', { name: 'Alice' })[0]); // Paid By Alice
    await user.click(screen.getByRole('button', { name: 'Percent' }));

    await user.type(screen.getByLabelText('Percentage for Alice'), '50');
    await user.type(screen.getByLabelText('Percentage for Bob'), '30');
    await user.click(screen.getByRole('button', { name: 'Add Expense' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Percentages total 80.00% and must equal 100%.'
    );
    expect(onSubmitted).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Percentage for Carol'), '20');
    await user.click(screen.getByRole('button', { name: 'Add Expense' }));

    expect(onSubmitted).toHaveBeenCalledTimes(1);
    const expenses = getStoredExpenses();
    expect(expenses).toHaveLength(1);
    expect(expenses[0].splitType).toBe('percentage');
    expect(expenses[0].splits).toEqual([
      { userId: 'u1', amount: 50 },
      { userId: 'u2', amount: 30 },
      { userId: 'u3', amount: 20 },
    ]);
    expect(screen.getByText(/Percentage/)).toBeInTheDocument();
  });

  it('validates unbalanced and unassigned itemized receipts, reconciles tax, and toggles tax mode', async () => {
    const user = userEvent.setup();
    const { onSubmitted } = renderWithApp();

    await user.type(screen.getByLabelText('Description'), 'Bistro');
    await user.type(screen.getByLabelText('Total Amount'), '44');
    await user.click(screen.getAllByRole('button', { name: 'Alice' })[0]); // Paid By Alice
    await user.click(screen.getByRole('button', { name: 'By item' }));

    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await user.type(screen.getByLabelText('Item 1 name'), 'Steak');
    await user.type(screen.getByLabelText('Item 1 price'), '30');

    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await user.type(screen.getByLabelText('Item 2 name'), 'Salad');
    await user.type(screen.getByLabelText('Item 2 price'), '10');

    // Unbalanced first (40 vs 44)
    await user.click(screen.getByRole('button', { name: 'Add Expense' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Items + tax (40.00) must equal the expense total (44.00).'
    );

    // One-tap reconcile adds 4.00 to tax
    await user.click(screen.getByRole('button', { name: 'Add 4.00 to tax' }));

    // Still unassigned
    await user.click(screen.getByRole('button', { name: 'Add Expense' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('2 unassigned items');

    const itemCards = screen.getAllByRole('listitem');
    await user.click(within(itemCards[0]).getByRole('button', { name: 'Alice' }));
    await user.click(within(itemCards[1]).getByRole('button', { name: 'Bob' }));

    // Default tax mode is Proportional: Alice 33, Bob 11
    expect(screen.getByText(/Split total: 44.00 \/ 44.00 ✓/)).toBeInTheDocument();

    // Switch tax mode to Equal: Alice 32, Bob 12
    await user.click(screen.getByRole('radio', { name: 'Equal' }));
    await user.click(screen.getByRole('button', { name: 'Add Expense' }));

    expect(onSubmitted).toHaveBeenCalledTimes(1);
    const expenses = getStoredExpenses();
    expect(expenses).toHaveLength(1);
    expect(expenses[0].splitType).toBe('itemized');
    expect(expenses[0].splits).toEqual([
      { userId: 'u1', amount: 32 },
      { userId: 'u2', amount: 12 },
    ]);
    expect(roundCents(expenses[0].splits.reduce((s, sp) => s + sp.amount, 0))).toBe(44);
    expect(screen.getByText(/2 items · Tax & fees: 4.00/)).toBeInTheDocument();
  });

  it('auto-scans an uploaded receipt with a saved key and submits exact cent splits', async () => {
    const restoreImage = mockImageProcessing();
    saveScannerConfig({ provider: 'gemini', apiKey: 'AIza-test', model: 'gemini-3.8-flash' });

    const geminiBody = {
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify({
                  merchant: 'Pasta Palace',
                  items: [
                    { name: 'Carbonara', amount: 18 },
                    { name: 'Lasagna', amount: 12 },
                  ],
                  tax: 3,
                  total: 33,
                }),
              },
            ],
          },
        },
      ],
    };
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(geminiBody),
      json: async () => geminiBody,
    }) as unknown as typeof fetch;

    try {
      const user = userEvent.setup();
      const { onSubmitted } = renderWithApp();

      const fileInput = screen.getByLabelText('Receipt (optional)');
      const file = new File(['receipt'], 'receipt.jpg', { type: 'image/jpeg' });
      await user.upload(fileInput, file);

      await waitFor(() => {
        expect(screen.getByLabelText('Description')).toHaveValue('Pasta Palace');
      });
      expect(screen.getByLabelText('Total Amount')).toHaveValue(33);
      expect(screen.getByLabelText('Item 1 name')).toHaveValue('Carbonara');
      expect(screen.getByLabelText('Item 2 name')).toHaveValue('Lasagna');
      expect(screen.getByLabelText('Tax & fees')).toHaveValue(3);

      await user.click(screen.getAllByRole('button', { name: 'Alice' })[0]); // Paid By Alice
      const itemCards = screen.getAllByRole('listitem');
      await user.click(within(itemCards[0]).getByRole('button', { name: 'Alice' }));
      await user.click(within(itemCards[1]).getByRole('button', { name: 'Bob' }));

      await user.click(screen.getByRole('button', { name: 'Add Expense' }));
      expect(onSubmitted).toHaveBeenCalledTimes(1);

      const expenses = getStoredExpenses();
      expect(expenses[0].amount).toBe(33);
      // Subtotals: Alice 18, Bob 12 (3:2), Tax 3 -> Alice +1.80 = 19.80, Bob +1.20 = 13.20
      expect(expenses[0].splits).toEqual([
        { userId: 'u1', amount: 19.8 },
        { userId: 'u2', amount: 13.2 },
      ]);
    } finally {
      restoreImage();
    }
  });

  it('shows inline scanner setup when no key is saved and scans after saving', async () => {
    const restoreImage = mockImageProcessing();
    const openaiBody = {
      choices: [
        {
          message: {
            content: JSON.stringify({
              merchant: 'Cafe Brew',
              items: [{ name: 'Latte', amount: 5 }],
              tax: 0.5,
              total: 5.5,
            }),
          },
        },
      ],
    };
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(openaiBody),
      json: async () => openaiBody,
    }) as unknown as typeof fetch;

    try {
      const user = userEvent.setup();
      const { container } = renderWithApp();

      // Ensure no nested <form> elements exist.
      const fileInput = screen.getByLabelText('Receipt (optional)');
      const file = new File(['receipt'], 'cafe.jpg', { type: 'image/jpeg' });
      await user.upload(fileInput, file);

      expect(await screen.findByText(/Enter your Google Gemini, OpenAI, or Anthropic API key/)).toBeInTheDocument();
      expect(container.querySelectorAll('form form')).toHaveLength(0);

      await user.click(screen.getByRole('radio', { name: 'OpenAI' }));
      await user.type(screen.getByLabelText('API key'), 'sk-inline-key');
      await user.click(screen.getByRole('button', { name: 'Save scanner settings' }));

      await waitFor(() => {
        expect(screen.getByLabelText('Description')).toHaveValue('Cafe Brew');
      });

      // Key is saved strictly in its own localStorage slot, never in settleit_state.
      expect(localStorage.getItem(SCANNER_STORAGE_KEY)).toContain('sk-inline-key');
      expect(localStorage.getItem('settleit_state')).not.toContain('sk-inline-key');
    } finally {
      restoreImage();
    }
  });

  it('shows unscaled percentage previews when incomplete and avoids negative auto-distribute', async () => {
    const user = userEvent.setup();
    renderWithApp();

    await user.type(screen.getByLabelText('Total Amount'), '100');
    await user.click(screen.getByRole('button', { name: 'Percent' }));

    await user.type(screen.getByLabelText('Percentage for Alice'), '50');
    // Partial preview must be 50.00 (not rescaled to 100.00).
    expect(screen.getByText('= 50.00')).toBeInTheDocument();

    // Tolerance edge case: 99.99% is already valid so auto-distribute bar stays hidden.
    await user.clear(screen.getByLabelText('Percentage for Alice'));
    await user.type(screen.getByLabelText('Percentage for Alice'), '99.99');
    expect(screen.getByText(/100% allocated/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Apply' })).not.toBeInTheDocument();

    // 99.98% across 2 empty users splits cleanly to 0.01 each (no negatives).
    await user.clear(screen.getByLabelText('Percentage for Alice'));
    await user.type(screen.getByLabelText('Percentage for Alice'), '99.98');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(screen.getByLabelText('Percentage for Bob')).toHaveValue(0.01);
    expect(screen.getByLabelText('Percentage for Carol')).toHaveValue(0.01);
  });

  it('hides fabricated split preview while itemized receipt is unbalanced', async () => {
    const user = userEvent.setup();
    renderWithApp();

    await user.type(screen.getByLabelText('Total Amount'), '100');
    await user.click(screen.getByRole('button', { name: 'By item' }));
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    await user.type(screen.getByLabelText('Item 1 name'), 'Steak');
    await user.type(screen.getByLabelText('Item 1 price'), '30');
    const itemCards = screen.getAllByRole('listitem');
    await user.click(within(itemCards[0]).getByRole('button', { name: 'Alice' }));

    expect(screen.queryByText(/Split preview/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Split total:/)).not.toBeInTheDocument();
  });

  it('strips stale receiptBreakdown when switching an edited itemized expense to equal and avoids false scan warning on manual itemized edits', async () => {
    const user = userEvent.setup();
    const onSubmitted = jest.fn();
    const existingExpense = {
      id: 'exp-edit',
      description: 'Lunch',
      amount: 44,
      paidBy: [{ userId: 'u1', amount: 44 }],
      splitType: 'itemized' as const,
      splits: [
        { userId: 'u1', amount: 33 },
        { userId: 'u2', amount: 11 },
      ],
      receiptBreakdown: {
        items: [
          { id: 'i1', name: 'Steak', amount: 30, assignedTo: ['u1'] },
          { id: 'i2', name: 'Salad', amount: 10, assignedTo: ['u2'] },
        ],
        tax: 4,
        taxSplitMode: 'proportional' as const,
        receiptTotal: 44,
      },
      createdAt: 2000,
    };

    localStorage.setItem(
      'settleit_state',
      JSON.stringify({
        ...SEEDED_STATE,
        events: [{ ...SEEDED_STATE.events[0], expenses: [existingExpense] }],
      })
    );

    render(
      <AppProvider>
        <ExpenseForm expense={existingExpense} onSubmitted={onSubmitted} />
        <ExpenseList />
      </AppProvider>
    );

    // Changing total on a manual itemized expense must NOT show "Differs from scanned receipt total".
    const amountInput = screen.getByLabelText('Total Amount');
    await user.clear(amountInput);
    await user.type(amountInput, '60');
    expect(screen.queryByText(/Differs from scanned receipt total/)).not.toBeInTheDocument();

    // Switching to Equal and saving drops the stale receiptBreakdown.
    await user.click(screen.getByRole('button', { name: 'Equal' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(onSubmitted).toHaveBeenCalledTimes(1);
    const updated = getStoredExpenses()[0];
    expect(updated.splitType).toBe('equal');
    expect(updated.receiptBreakdown).toBeUndefined();
    expect(screen.queryByText(/2 items/)).not.toBeInTheDocument();
  });

  it('disables scanning while offline and ignores stale scan cancellation', async () => {
    const restoreImage = mockImageProcessing();
    saveScannerConfig({ provider: 'gemini', apiKey: 'AIza-test', model: 'gemini-3.8-flash' });

    const originalOnLine = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });

    try {
      const user = userEvent.setup();
      const slowScanner = {
        scan: jest.fn(
          () =>
            new Promise<never>(() => {
              // Never resolves unless aborted
            })
        ),
      };

      localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
      const { rerender } = render(
        <AppProvider>
          <ExpenseForm scanner={slowScanner} />
        </AppProvider>
      );

      const fileInput = screen.getByLabelText('Receipt (optional)');
      await user.upload(fileInput, new File(['r'], 'r.jpg', { type: 'image/jpeg' }));

      expect(await screen.findByText(/You are offline/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Scan receipt' })).toBeDisabled();
      expect(slowScanner.scan).not.toHaveBeenCalled();

      // Come back online, trigger a scan, then remove receipt before completion.
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
      act(() => {
        window.dispatchEvent(new Event('online'));
      });
      rerender(
        <AppProvider>
          <ExpenseForm scanner={slowScanner} />
        </AppProvider>
      );

      await user.click(screen.getByRole('button', { name: 'Scan receipt' }));
      expect(screen.getByRole('button', { name: 'Cancel scan' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Remove receipt' }));
      expect(screen.queryByRole('button', { name: 'Cancel scan' })).not.toBeInTheDocument();
      expect(screen.queryByText('Receipt scan canceled.')).not.toBeInTheDocument();
    } finally {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value: originalOnLine });
      restoreImage();
    }
  });

  it('informs the user before upload that a Google Gemini, OpenAI, or Anthropic API key is required and hides notice after saving', async () => {
    const user = userEvent.setup();
    renderWithApp();

    const receiptInput = screen.getByLabelText('Receipt (optional)');
    const notice = screen.getByText(
      /To use receipt upload and automatic scanning, enter your Google Gemini, OpenAI, or Anthropic API key/
    );
    expect(notice).toBeInTheDocument();
    expect(receiptInput).toHaveAttribute('aria-describedby', notice.id);

    await user.click(screen.getByRole('button', { name: 'Enter API key' }));
    await user.type(screen.getByLabelText('API key'), 'AIza-upfront');
    await user.click(screen.getByRole('button', { name: 'Save scanner settings' }));

    expect(
      screen.queryByText(/To use receipt upload and automatic scanning/)
    ).not.toBeInTheDocument();
    expect(receiptInput).not.toHaveAttribute('aria-describedby');
  });

  it('prompts for recapture, delete, or retain on unreadable receipts, blocks save, and deletes cleanly', async () => {
    const restoreImage = mockImageProcessing();
    saveScannerConfig({ provider: 'gemini', apiKey: 'AIza-test', model: 'gemini-3.8-flash' });
    const unreadableScanner = {
      scan: jest.fn().mockRejectedValue(new ReceiptScanError('unreadableReceipt')),
    };

    try {
      const user = userEvent.setup();
      localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
      const onSubmitted = jest.fn();
      render(
        <AppProvider>
          <ExpenseForm scanner={unreadableScanner} onSubmitted={onSubmitted} />
        </AppProvider>
      );

      await user.type(screen.getByLabelText('Description'), 'Blurry dinner');
      await user.type(screen.getByLabelText('Total Amount'), '25');
      await user.click(screen.getAllByRole('button', { name: 'Alice' })[0]);

      const fileInput = screen.getByLabelText('Receipt (optional)');
      await user.upload(fileInput, new File(['blurry'], 'blurry.jpg', { type: 'image/jpeg' }));

      const alertPanel = await screen.findByRole('alert');
      expect(alertPanel).toHaveTextContent(/No data could be extracted from this receipt/);
      expect(screen.getByRole('button', { name: 'Recapture' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Delete image' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Retain image' })).toBeInTheDocument();

      // Saving is blocked while choice is unresolved.
      await user.click(screen.getByRole('button', { name: 'Add Expense' }));
      expect(onSubmitted).not.toHaveBeenCalled();
      expect(
        screen.getByText(/Choose Recapture, Delete image, or Retain image before saving/)
      ).toBeInTheDocument();

      // Deleting removes preview, prompt, and stale validation alert, allowing normal save.
      await user.click(screen.getByRole('button', { name: 'Delete image' }));
      expect(screen.queryByAltText('Receipt preview')).not.toBeInTheDocument();
      expect(
        screen.queryByText(/No data could be extracted from this receipt/)
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText(/Choose Recapture, Delete image, or Retain image before saving/)
      ).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Add Expense' }));
      expect(onSubmitted).toHaveBeenCalledTimes(1);
    } finally {
      restoreImage();
    }
  });

  it('recaptures an unreadable receipt and populates items when replacement scan succeeds', async () => {
    const restoreImage = mockImageProcessing();
    saveScannerConfig({ provider: 'gemini', apiKey: 'AIza-test', model: 'gemini-3.8-flash' });
    const clickSpy = jest.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    const scanner = {
      scan: jest
        .fn()
        .mockRejectedValueOnce(new ReceiptScanError('unreadableReceipt'))
        .mockResolvedValueOnce({
          merchant: 'Clear Cafe',
          items: [{ name: 'Bagel', amount: 6 }],
          tax: 0.6,
          total: 6.6,
        }),
    };

    try {
      const user = userEvent.setup();
      localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
      render(
        <AppProvider>
          <ExpenseForm scanner={scanner} />
        </AppProvider>
      );

      const fileInput = screen.getByLabelText('Receipt (optional)');
      await user.upload(fileInput, new File(['bad'], 'bad.jpg', { type: 'image/jpeg' }));
      expect(await screen.findByRole('button', { name: 'Recapture' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Recapture' }));
      expect(clickSpy).toHaveBeenCalledTimes(1);

      await user.upload(fileInput, new File(['good'], 'good.jpg', { type: 'image/jpeg' }));
      await waitFor(() => {
        expect(screen.getByLabelText('Description')).toHaveValue('Clear Cafe');
      });
      expect(screen.getByLabelText('Item 1 name')).toHaveValue('Bagel');
      expect(screen.getByLabelText('Total Amount')).toHaveValue(6.6);
      expect(
        screen.queryByText(/No data could be extracted from this receipt/)
      ).not.toBeInTheDocument();
    } finally {
      clickSpy.mockRestore();
      restoreImage();
    }
  });

  it('retains an unreadable receipt, enforces manual named items across re-scan cancel, and saves image with breakdown', async () => {
    const restoreImage = mockImageProcessing();
    saveScannerConfig({ provider: 'gemini', apiKey: 'AIza-test', model: 'gemini-3.8-flash' });
    const scanner = {
      scan: jest
        .fn()
        .mockRejectedValueOnce(new ReceiptScanError('unreadableReceipt'))
        .mockImplementationOnce(
          () =>
            new Promise<never>(() => {
              // Hang until canceled
            })
        ),
    };

    try {
      const user = userEvent.setup();
      localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
      const onSubmitted = jest.fn();
      render(
        <AppProvider>
          <ExpenseForm scanner={scanner} onSubmitted={onSubmitted} />
        </AppProvider>
      );

      const fileInput = screen.getByLabelText('Receipt (optional)');
      await user.upload(fileInput, new File(['faded'], 'faded.jpg', { type: 'image/jpeg' }));
      await user.click(await screen.findByRole('button', { name: 'Retain image' }));

      // Image stays attached, By item is active with a starter row.
      expect(screen.getByAltText('Receipt preview')).toBeInTheDocument();
      expect(screen.getByText(/Image retained\. Manually enter the items/)).toBeInTheDocument();
      expect(screen.getByLabelText('Item 1 name')).toHaveValue('');

      await user.type(screen.getByLabelText('Description'), 'Faded Receipt');
      await user.type(screen.getByLabelText('Total Amount'), '15');
      await user.click(screen.getAllByRole('button', { name: 'Alice' })[0]);

      // Blank starter item is rejected.
      await user.click(screen.getByRole('button', { name: 'Add Expense' }));
      expect(
        await screen.findByText('Enter the items from the retained receipt image before saving.')
      ).toBeInTheDocument();
      expect(onSubmitted).not.toHaveBeenCalled();

      // Switching to Equal shows hint and blocks saving.
      await user.click(screen.getByRole('button', { name: 'Equal' }));
      expect(screen.getByText(/Switch to By item to manually enter its items/)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Add Expense' }));
      expect(
        await screen.findByText(/Because you retained an unreadable receipt image/)
      ).toBeInTheDocument();
      expect(onSubmitted).not.toHaveBeenCalled();

      // Submitting mid-scan AND after canceling a re-scan must preserve the retained requirement.
      await user.click(screen.getByRole('button', { name: 'Re-scan' }));
      expect(screen.getByRole('button', { name: 'Cancel scan' })).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Add Expense' }));
      expect(
        await screen.findByText(/Because you retained an unreadable receipt image/)
      ).toBeInTheDocument();
      expect(onSubmitted).not.toHaveBeenCalled();

      await user.click(screen.getByRole('button', { name: 'Cancel scan' }));
      await user.click(screen.getByRole('button', { name: 'Add Expense' }));
      expect(
        await screen.findByText(/Because you retained an unreadable receipt image/)
      ).toBeInTheDocument();

      // Switch back via hint button, require item name, then fill valid item and save.
      await user.click(screen.getByRole('button', { name: 'Switch to By item' }));
      await user.type(screen.getByLabelText('Item 1 price'), '15');
      const itemCard = screen.getAllByRole('listitem')[0];
      await user.click(within(itemCard).getByRole('button', { name: 'Bob' }));
      await user.click(screen.getByRole('button', { name: 'Add Expense' }));
      expect(
        await screen.findByText('Enter a name for each receipt item before saving.')
      ).toBeInTheDocument();
      expect(onSubmitted).not.toHaveBeenCalled();

      await user.type(screen.getByLabelText('Item 1 name'), 'Sandwich');
      await user.click(screen.getByRole('button', { name: 'Add Expense' }));
      expect(onSubmitted).toHaveBeenCalledTimes(1);

      const expenses = getStoredExpenses();
      expect(expenses).toHaveLength(1);
      expect(expenses[0].receiptImage).toBe('data:image/jpeg;base64,aGVsbG8=');
      expect(expenses[0].splitType).toBe('itemized');
      expect(expenses[0].receiptBreakdown?.items).toHaveLength(1);
      expect(expenses[0].receiptBreakdown?.items[0].name).toBe('Sandwich');
      expect(expenses[0].splits).toEqual([{ userId: 'u2', amount: 15 }]);
    } finally {
      restoreImage();
    }
  });

  it('preserves unreadable prompt state when a replacement image fails to decode', async () => {
    const restoreImage = mockImageProcessing();
    saveScannerConfig({ provider: 'gemini', apiKey: 'AIza-test', model: 'gemini-3.8-flash' });
    const unreadableScanner = {
      scan: jest.fn().mockRejectedValue(new ReceiptScanError('unreadableReceipt')),
    };

    try {
      const user = userEvent.setup();
      localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
      const onSubmitted = jest.fn();
      render(
        <AppProvider>
          <ExpenseForm scanner={unreadableScanner} onSubmitted={onSubmitted} />
        </AppProvider>
      );

      await user.type(screen.getByLabelText('Description'), 'Cafe');
      await user.type(screen.getByLabelText('Total Amount'), '12');
      await user.click(screen.getAllByRole('button', { name: 'Alice' })[0]);

      const fileInput = screen.getByLabelText('Receipt (optional)');
      await user.upload(fileInput, new File(['bad'], 'bad.jpg', { type: 'image/jpeg' }));
      expect(await screen.findByRole('button', { name: 'Retain image' })).toBeInTheDocument();

      // Switch MockImage to fail decoding for the replacement upload.
      class FailingImage {
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_value: string) {
          queueMicrotask(() => this.onerror?.());
        }
      }
      global.Image = FailingImage as unknown as typeof Image;

      await user.upload(fileInput, new File(['corrupt'], 'corrupt.jpg', { type: 'image/jpeg' }));
      expect(await screen.findByText('Failed to process receipt image.')).toBeInTheDocument();
      expect(screen.getByAltText('Receipt preview')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Retain image' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Add Expense' }));
      expect(onSubmitted).not.toHaveBeenCalled();
      expect(
        screen.getByText(/Choose Recapture, Delete image, or Retain image before saving/)
      ).toBeInTheDocument();
    } finally {
      restoreImage();
    }
  });

  it('omits aria-describedby on receipt input when API key is removed during unreadable prompt', async () => {
    const restoreImage = mockImageProcessing();
    saveScannerConfig({ provider: 'gemini', apiKey: 'AIza-test', model: 'gemini-3.8-flash' });
    const unreadableScanner = {
      scan: jest.fn().mockRejectedValue(new ReceiptScanError('unreadableReceipt')),
    };

    try {
      const user = userEvent.setup();
      localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
      render(
        <AppProvider>
          <ExpenseForm scanner={unreadableScanner} />
        </AppProvider>
      );

      const fileInput = screen.getByLabelText('Receipt (optional)');
      await user.upload(fileInput, new File(['bad'], 'bad.jpg', { type: 'image/jpeg' }));
      expect(await screen.findByRole('button', { name: 'Recapture' })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Scanner settings' }));
      await user.click(screen.getByRole('button', { name: 'Remove key' }));

      expect(fileInput).not.toHaveAttribute('aria-describedby');
    } finally {
      restoreImage();
    }
  });

  it('supports selecting PHP/USD, adding a custom 3-letter currency with validation, and preserving selected currency after submit', async () => {
    const user = userEvent.setup();
    const { onSubmitted } = renderWithApp();

    const currencySelect = screen.getByLabelText('Currency');
    await user.selectOptions(currencySelect, 'PHP');

    await user.type(screen.getByLabelText('Description'), 'Manila Dinner');
    await user.type(screen.getByLabelText('Total Amount'), '500');
    await user.click(screen.getAllByRole('button', { name: 'Alice' })[0]);
    await user.click(screen.getByRole('button', { name: 'Add Expense' }));

    expect(onSubmitted).toHaveBeenCalledTimes(1);
    expect(getStoredExpenses()[0].currency).toBe('PHP');
    // Currency stays selected for rapid entry of subsequent expenses
    expect(currencySelect).toHaveValue('PHP');

    // Add a custom currency with invalid code check first
    await user.selectOptions(currencySelect, '__custom__');
    const customInput = screen.getByLabelText('Custom 3-letter currency code');
    await user.type(customInput, '12');
    await user.click(screen.getByRole('button', { name: 'Use' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter a 3-letter currency code (e.g. AED, CHF).'
    );

    await user.clear(customInput);
    await user.type(customInput, 'aed');
    await user.keyboard('{Enter}');
    expect(currencySelect).toHaveValue('AED');
    expect(currencySelect).toHaveFocus();

    await user.type(screen.getByLabelText('Description'), 'Dubai Coffee');
    await user.type(screen.getByLabelText('Total Amount'), '30');
    await user.click(screen.getAllByRole('button', { name: 'Bob' })[0]);
    await user.click(screen.getByRole('button', { name: 'Add Expense' }));

    const stored = getStoredExpenses();
    expect(stored).toHaveLength(2);
    expect(stored[1].currency).toBe('AED');
  });

  it('auto-selects the detected currency from a scanned receipt', async () => {
    const restoreImage = mockImageProcessing();
    saveScannerConfig({ provider: 'gemini', apiKey: 'AIza-test', model: 'gemini-3.8-flash' });
    const usdScanner = {
      scan: jest.fn().mockResolvedValue({
        merchant: 'NYC Diner',
        items: [{ name: 'Bagel', amount: 12 }],
        tax: 1,
        total: 13,
        currency: 'USD',
      }),
    };

    try {
      const user = userEvent.setup();
      localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
      render(
        <AppProvider>
          <ExpenseForm scanner={usdScanner} />
        </AppProvider>
      );

      await user.upload(
        screen.getByLabelText('Receipt (optional)'),
        new File(['usd'], 'usd.jpg', { type: 'image/jpeg' })
      );

      await waitFor(() => {
        expect(screen.getByLabelText('Currency')).toHaveValue('USD');
      });
      expect(screen.getByText(/tax \$1\.00, total \$13\.00/i)).toBeInTheDocument();
    } finally {
      restoreImage();
    }
  });

  it('handles Escape inside Sheet without closing Sheet, validates/applies pending custom currency on submit, accepts padded paste, and closes custom mode on scan', async () => {
    const user = userEvent.setup();
    const { Sheet } = await import('@/components/Sheet');
    const onClose = jest.fn();
    localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));

    render(
      <AppProvider>
        <Sheet open title="Add expense" onClose={onClose}>
          <ExpenseForm />
        </Sheet>
      </AppProvider>
    );

    const currencySelect = screen.getByLabelText('Currency');
    await user.selectOptions(currencySelect, '__custom__');
    const customInput = screen.getByLabelText('Custom 3-letter currency code');
    expect(customInput).toHaveFocus();
    await user.keyboard('{Escape}');

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Custom 3-letter currency code')).not.toBeInTheDocument();
    expect(currencySelect).toHaveFocus();

    // Invalid pending custom currency blocks submit instead of saving old currency
    await user.type(screen.getByLabelText('Description'), 'Test');
    await user.type(screen.getByLabelText('Total Amount'), '50');
    await user.click(screen.getAllByRole('button', { name: 'Alice' })[0]);
    await user.selectOptions(currencySelect, '__custom__');
    await user.type(screen.getByLabelText('Custom 3-letter currency code'), '12');
    await user.click(screen.getByRole('button', { name: 'Add Expense' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter a 3-letter currency code (e.g. AED, CHF).'
    );
    expect(getStoredExpenses()).toHaveLength(0);

    // Padded pasted valid code applies directly on submit without requiring Use click
    const pendingInput = screen.getByLabelText('Custom 3-letter currency code');
    await user.clear(pendingInput);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await user.type(pendingInput, '  sgd  ');
    await user.click(screen.getByRole('button', { name: 'Add Expense' }));
    expect(getStoredExpenses()).toHaveLength(1);
    expect(getStoredExpenses()[0].currency).toBe('SGD');
    expect(screen.queryByLabelText('Custom 3-letter currency code')).not.toBeInTheDocument();
  });

  it('closes custom currency mode when receipt scan detects a currency and honors allowEmpty on events with defaultCurrency', async () => {
    const restoreImage = mockImageProcessing();
    saveScannerConfig({ provider: 'gemini', apiKey: 'AIza-test', model: 'gemini-3.8-flash' });
    const phpScanner = {
      scan: jest.fn().mockResolvedValue({
        merchant: 'Bistro',
        items: [{ name: 'Pasta', amount: 200 }],
        tax: 0,
        total: 200,
        currency: 'PHP',
      }),
    };

    try {
      const user = userEvent.setup();
      const eventWithDefault: AppState = {
        events: [
          {
            ...SEEDED_STATE.events[0],
            defaultCurrency: 'PHP',
            expenses: [
              {
                id: 'e-tagged',
                description: 'Lunch',
                amount: 100,
                currency: 'PHP',
                paidBy: [{ userId: 'u1', amount: 100 }],
                splitType: 'equal',
                splits: [{ userId: 'u1', amount: 100 }],
                createdAt: 1,
              },
            ],
          },
        ],
        activeEventId: 'evt-1',
      };
      localStorage.setItem('settleit_state', JSON.stringify(eventWithDefault));
      const { unmount } = render(
        <AppProvider>
          <ExpenseForm scanner={phpScanner} />
        </AppProvider>
      );

      // Event has valid defaultCurrency and only tagged expenses -> No currency option hidden
      expect(screen.queryByRole('option', { name: 'No currency' })).not.toBeInTheDocument();

      // Open custom mode, then scan a receipt detecting PHP (same as current value!)
      await user.selectOptions(screen.getByLabelText('Currency'), '__custom__');
      expect(screen.getByLabelText('Custom 3-letter currency code')).toBeInTheDocument();
      await user.upload(
        screen.getByLabelText('Receipt (optional)'),
        new File(['php'], 'php.jpg', { type: 'image/jpeg' })
      );
      await waitFor(() => {
        expect(screen.queryByLabelText('Custom 3-letter currency code')).not.toBeInTheDocument();
      });
      expect(screen.getByLabelText('Currency')).toHaveValue('PHP');
      unmount();

      // Editing a tagged expense in an event without defaultCurrency still exposes No currency
      localStorage.setItem('settleit_state', JSON.stringify({
        events: [
          {
            ...SEEDED_STATE.events[0],
            defaultCurrency: '$$$',
            expenses: eventWithDefault.events[0].expenses,
          },
        ],
        activeEventId: 'evt-1',
      }));
      render(
        <AppProvider>
          <ExpenseForm expense={eventWithDefault.events[0].expenses[0]} />
        </AppProvider>
      );
      expect(screen.getByRole('option', { name: 'No currency' })).toBeInTheDocument();
    } finally {
      restoreImage();
    }
  });

  it('syncs currency when activeEvent switches while mounted and closes custom mode', async () => {
    const user = userEvent.setup();
    const state: AppState = {
      events: [
        { ...SEEDED_STATE.events[0], id: 'evt-a', name: 'Event A', defaultCurrency: 'PHP' },
        { ...SEEDED_STATE.events[0], id: 'evt-b', name: 'Event B', defaultCurrency: 'USD' },
      ],
      activeEventId: 'evt-a',
    };
    localStorage.setItem('settleit_state', JSON.stringify(state));

    function Harness() {
      const { selectEvent } = useApp();
      return (
        <>
          <button type="button" onClick={() => selectEvent('evt-b')}>Switch to B</button>
          <ExpenseForm />
        </>
      );
    }

    render(
      <AppProvider>
        <Harness />
      </AppProvider>
    );

    const currencySelect = screen.getByLabelText('Currency');
    expect(currencySelect).toHaveValue('PHP');
    await user.selectOptions(currencySelect, '__custom__');
    expect(screen.getByLabelText('Custom 3-letter currency code')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Switch to B' }));
    expect(screen.queryByLabelText('Custom 3-letter currency code')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Currency')).toHaveValue('USD');
  });

  it('uses latest currency from activeCurrencyRef when an in-flight scan resolves without currency', async () => {
    const restoreImage = mockImageProcessing();
    saveScannerConfig({ provider: 'gemini', apiKey: 'AIza-test', model: 'gemini-3.8-flash' });
    let resolveScan!: (value: {
      merchant: string;
      items: Array<{ name: string; amount: number }>;
      tax: number;
      total: number;
    }) => void;
    const delayedScanner = {
      scan: jest.fn(
        () =>
          new Promise<{
            merchant: string;
            items: Array<{ name: string; amount: number }>;
            tax: number;
            total: number;
          }>(resolve => {
            resolveScan = resolve;
          })
      ),
    };

    try {
      const user = userEvent.setup();
      localStorage.setItem(
        'settleit_state',
        JSON.stringify({
          events: [{ ...SEEDED_STATE.events[0], defaultCurrency: 'PHP' }],
          activeEventId: 'evt-1',
        })
      );

      render(
        <AppProvider>
          <ExpenseForm scanner={delayedScanner} />
        </AppProvider>
      );

      await user.upload(
        screen.getByLabelText('Receipt (optional)'),
        new File(['receipt'], 'receipt.jpg', { type: 'image/jpeg' })
      );
      await waitFor(() => expect(delayedScanner.scan).toHaveBeenCalledTimes(1));

      await user.selectOptions(screen.getByLabelText('Currency'), 'JPY');
      await act(async () => {
        resolveScan({
          merchant: 'Ramen Shop',
          items: [{ name: 'Ramen', amount: 1200 }],
          tax: 120,
          total: 1320,
        });
      });

      expect(await screen.findByText(/tax ¥120\.00, total ¥1320\.00/i)).toBeInTheDocument();
    } finally {
      restoreImage();
    }
  });
});
