import { EventExportService } from '../../src/lib/EventExportService';
import type { Event } from '../../src/lib/types';

const mockEvent: Event = {
  id: 'evt-1',
  name: 'Test Trip',
  createdAt: 1000,
  participants: [{ id: 'u1', name: 'Alice' }],
  expenses: [],
  payments: [],
};

function makeFile(content: string): File {
  const file = new Blob([content]) as File;
  // jsdom Blob has text(), but File may not — ensure it exists
  if (!file.text) {
    (file as { text: () => Promise<string> }).text = () => Promise.resolve(content);
  }
  return file;
}

describe('EventExportService', () => {
  let service: EventExportService;

  beforeEach(() => {
    service = new EventExportService();
    // Polyfill URL methods for jsdom
    if (!URL.createObjectURL) {
      URL.createObjectURL = jest.fn(() => 'blob:test');
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = jest.fn();
    }
  });

  describe('export', () => {
    it('creates a downloadable JSON blob', () => {
      const clickSpy = jest.fn();
      const createElementSpy = jest.spyOn(document, 'createElement').mockReturnValue({
        set href(_: string) {},
        set download(_: string) {},
        click: clickSpy,
      } as unknown as HTMLAnchorElement);

      service.export(mockEvent);

      expect(clickSpy).toHaveBeenCalled();
      createElementSpy.mockRestore();
    });
  });

  describe('import', () => {
    it('parses valid export file and returns event with new ID', async () => {
      const data = JSON.stringify({ version: 1, event: mockEvent });
      const file = makeFile(data);

      const result = await service.import(file);

      expect(result.name).toBe('Test Trip');
      expect(result.participants).toHaveLength(1);
      expect(result.id).not.toBe('evt-1'); // should get new ID
    });

    it('rejects invalid file format', async () => {
      const file = makeFile('{}');
      await expect(service.import(file)).rejects.toThrow('Invalid file format');
    });

    it('rejects file with missing participants', async () => {
      const data = JSON.stringify({ version: 1, event: { name: 'X' } });
      const file = makeFile(data);
      await expect(service.import(file)).rejects.toThrow('Invalid file format');
    });

    it('rejects non-JSON content', async () => {
      const file = makeFile('not json');
      await expect(service.import(file)).rejects.toThrow();
    });

    it('sanitizes malformed receiptBreakdown fields on import', async () => {
      const data = JSON.stringify({
        version: 1,
        event: {
          ...mockEvent,
          expenses: [
            {
              id: 'e1',
              description: 'Corrupt tax',
              amount: 10,
              paidBy: [{ userId: 'u1', amount: 10 }],
              splitType: 'itemized',
              splits: [{ userId: 'u1', amount: 10 }],
              receiptBreakdown: {
                items: [
                  { id: 'i1', name: 'Tea', amount: 10, assignedTo: ['u1', 42] },
                  { id: 'i2', name: 'Bad', amount: 'oops', assignedTo: [] },
                ],
                tax: 'not-a-number',
                taxSplitMode: 'weird',
                receiptTotal: 10,
              },
              createdAt: 1000,
            },
            {
              id: 'e2',
              description: 'Corrupt breakdown',
              amount: 5,
              paidBy: [{ userId: 'u1', amount: 5 }],
              splitType: 'equal',
              splits: [{ userId: 'u1', amount: 5 }],
              receiptBreakdown: { items: 'nope' },
              createdAt: 1000,
            },
          ],
        },
      });
      const result = await service.import(makeFile(data));
      expect(result.expenses[0].receiptBreakdown).toEqual({
        items: [{ id: 'i1', name: 'Tea', amount: 10, assignedTo: ['u1'] }],
        tax: 0,
        taxSplitMode: 'proportional',
        receiptTotal: 10,
      });
      expect(result.expenses[1].receiptBreakdown).toBeUndefined();
    });

    it('normalizes valid currency codes and strips invalid ones on import', async () => {
      const data = JSON.stringify({
        version: 1,
        event: {
          ...mockEvent,
          defaultCurrency: ' php ',
          expenses: [
            {
              id: 'e1',
              description: 'Hotel',
              amount: 100,
              currency: 'usd',
              paidBy: [{ userId: 'u1', amount: 100 }],
              splitType: 'equal',
              splits: [{ userId: 'u1', amount: 100 }],
              createdAt: 1000,
            },
            {
              id: 'e2',
              description: 'Bad currency',
              amount: 10,
              currency: '$$',
              paidBy: [{ userId: 'u1', amount: 10 }],
              splitType: 'equal',
              splits: [{ userId: 'u1', amount: 10 }],
              createdAt: 1001,
            },
          ],
          payments: [
            { id: 'p1', from: 'u2', to: 'u1', amount: 20, currency: 'eur', createdAt: 1002 },
            { id: 'p2', from: 'u2', to: 'u1', amount: 5, currency: '123', createdAt: 1003 },
          ],
        },
      });

      const result = await service.import(makeFile(data));
      expect(result.defaultCurrency).toBe('PHP');
      expect(result.expenses[0].currency).toBe('USD');
      expect(result.expenses[1].currency).toBeUndefined();
      expect(result.payments[0].currency).toBe('EUR');
      expect(result.payments[1].currency).toBeUndefined();
    });
  });
});
