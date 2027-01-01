import {
  ReceiptScanError,
  ReceiptScannerService,
  mergeOverlapDuplicates,
  normalizeParsedReceipt,
  parseDataUrl,
} from '@/lib/ReceiptScannerService';

const SAMPLE_IMAGE = 'data:image/jpeg;base64,aGVsbG8=';

function mockResponse(status: number, body: unknown): Response {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => JSON.parse(text),
  } as Response;
}

describe('ReceiptScannerService', () => {
  describe('parseDataUrl', () => {
    it('extracts mimeType and base64 payload', () => {
      expect(parseDataUrl(SAMPLE_IMAGE)).toEqual({
        mimeType: 'image/jpeg',
        base64: 'aGVsbG8=',
      });
    });

    it('throws ReceiptScanError for malformed data URLs', () => {
      expect(() => parseDataUrl('https://example.com/r.jpg')).toThrow(ReceiptScanError);
    });
  });

  describe('normalizeParsedReceipt', () => {
    it('rounds amounts and drops malformed items', () => {
      const result = normalizeParsedReceipt({
        merchant: '  Mario Diner  ',
        items: [
          { name: 'Burger', amount: 12.345 },
          { name: '', amount: 5 },
          { name: 'Bad', amount: 'nope' },
          { name: 'Discount', amount: -2 },
        ],
        tax: 1.234,
        total: 11.58,
      });
      expect(result).toEqual({
        merchant: 'Mario Diner',
        items: [
          { name: 'Burger', amount: 12.35 },
          { name: 'Discount', amount: -2 },
        ],
        tax: 1.23,
        total: 11.58,
      });
    });

    it('zeroes tax on VAT-inclusive receipts where items already equal total', () => {
      const result = normalizeParsedReceipt({
        merchant: 'Cafe Manila',
        items: [
          { name: 'Latte', amount: 180 },
          { name: 'Pasta', amount: 320 },
        ],
        tax: 53.57,
        total: 500,
      });
      expect(result.tax).toBe(0);
      expect(result.total).toBe(500);
    });

    it('falls back total to items + tax when total is missing or zero', () => {
      const result = normalizeParsedReceipt({
        items: [{ name: 'Tea', amount: 4.5 }],
        tax: 0.45,
        total: 0,
      });
      expect(result.total).toBe(4.95);
    });

    it('normalizes valid detected currency codes and omits empty or invalid ones', () => {
      expect(
        normalizeParsedReceipt({
          merchant: 'Cafe',
          items: [{ name: 'Coffee', amount: 5 }],
          tax: 0,
          total: 5,
          currency: ' usd ',
        }).currency
      ).toBe('USD');

      const withoutCurrency = normalizeParsedReceipt({
        merchant: 'Cafe',
        items: [{ name: 'Coffee', amount: 5 }],
        tax: 0,
        total: 5,
        currency: 'pesos',
      });
      expect('currency' in withoutCurrency).toBe(false);
    });
  });

  describe('scan (Gemini)', () => {
    it('sends generateContent request with x-goog-api-key and skips thought parts', async () => {
      const fetchMock = jest.fn().mockResolvedValue(
        mockResponse(200, {
          candidates: [
            {
              content: {
                parts: [
                  { text: 'thinking...', thought: true },
                  {
                    text: '```json\n{"merchant":"Bistro","items":[{"name":"Soup","amount":8.5}],"tax":0.85,"total":9.35}\n```',
                  },
                ],
              },
            },
          ],
        })
      );

      const service = new ReceiptScannerService(fetchMock);
      const parsed = await service.scan(SAMPLE_IMAGE, {
        provider: 'gemini',
        apiKey: 'AIza-123',
        model: 'gemini-3.8-flash',
      });

      expect(parsed).toEqual({
        merchant: 'Bistro',
        items: [{ name: 'Soup', amount: 8.5 }],
        tax: 0.85,
        total: 9.35,
      });

      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent'
      );
      expect(init.headers['x-goog-api-key']).toBe('AIza-123');
      const sentBody = JSON.parse(init.body);
      expect(sentBody.contents[0].parts[1].inlineData).toEqual({
        mimeType: 'image/jpeg',
        data: 'aGVsbG8=',
      });
    });

    it('strips leading models/ prefix from model ID', async () => {
      const fetchMock = jest.fn().mockResolvedValue(
        mockResponse(200, {
          candidates: [
            {
              content: {
                parts: [
                  { text: JSON.stringify({ merchant: 'Deli', items: [{ name: 'Sub', amount: 10 }], tax: 0, total: 10 }) },
                ],
              },
            },
          ],
        })
      );

      const service = new ReceiptScannerService(fetchMock);
      await service.scan(SAMPLE_IMAGE, {
        provider: 'gemini',
        apiKey: 'AIza-123',
        model: 'models/gemini-3.8-flash',
      });

      expect(fetchMock.mock.calls[0][0]).toBe(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent'
      );
    });

    it('falls back to gemini-3.8-flash when model is blank', async () => {
      const fetchMock = jest.fn().mockResolvedValue(
        mockResponse(200, {
          candidates: [
            {
              content: {
                parts: [
                  { text: JSON.stringify({ merchant: 'Cafe', items: [{ name: 'Coffee', amount: 5 }], tax: 0, total: 5 }) },
                ],
              },
            },
          ],
        })
      );

      const service = new ReceiptScannerService(fetchMock);
      await service.scan(SAMPLE_IMAGE, {
        provider: 'gemini',
        apiKey: 'AIza-123',
        model: '   ',
      });

      expect(fetchMock.mock.calls[0][0]).toBe(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent'
      );
    });
  });

  describe('scan (OpenAI)', () => {
    it('sends chat/completions request with Bearer header and json_schema', async () => {
      const fetchMock = jest.fn().mockResolvedValue(
        mockResponse(200, {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  merchant: 'Taco Spot',
                  items: [{ name: 'Tacos', amount: 14 }],
                  tax: 1.4,
                  total: 15.4,
                }),
              },
            },
          ],
        })
      );

      const service = new ReceiptScannerService(fetchMock);
      const parsed = await service.scan(SAMPLE_IMAGE, {
        provider: 'openai',
        apiKey: 'sk-test',
        model: 'gpt-4o-mini',
      });

      expect(parsed).toEqual({
        merchant: 'Taco Spot',
        items: [{ name: 'Tacos', amount: 14 }],
        tax: 1.4,
        total: 15.4,
      });

      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.openai.com/v1/chat/completions');
      expect(init.headers.Authorization).toBe('Bearer sk-test');
      const sentBody = JSON.parse(init.body);
      expect(sentBody.model).toBe('gpt-4o-mini');
      expect(sentBody.response_format.type).toBe('json_schema');
    });
  });

  describe('scan (Anthropic)', () => {
    const anthropicBody = (overrides: Record<string, unknown> = {}) => ({
      stop_reason: 'end_turn',
      content: [
        { type: 'thinking', thinking: '' },
        {
          type: 'text',
          text: JSON.stringify({
            merchant: 'Cafe',
            items: [{ name: 'Latte', amount: 5 }],
            tax: 0.5,
            total: 5.5,
            currency: 'usd',
          }),
        },
      ],
      ...overrides,
    });

    it('sends a Messages request with x-api-key, browser-access header, image block and json_schema', async () => {
      const fetchMock = jest.fn().mockResolvedValue(mockResponse(200, anthropicBody()));
      const service = new ReceiptScannerService(fetchMock as unknown as typeof fetch);

      const result = await service.scan(SAMPLE_IMAGE, {
        provider: 'anthropic',
        apiKey: ' sk-ant-test ',
        model: '',
      });

      expect(result).toEqual({
        merchant: 'Cafe',
        items: [{ name: 'Latte', amount: 5 }],
        tax: 0.5,
        total: 5.5,
        currency: 'USD',
      });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://api.anthropic.com/v1/messages');
      expect(init.headers).toMatchObject({
        'x-api-key': 'sk-ant-test',
        'anthropic-version': '2026-10-21',
        'anthropic-dangerous-direct-browser-access': 'true',
      });
      const body = JSON.parse(init.body);
      expect(body.model).toBe('claude-opus-5-6');
      expect(body.messages[0].content[0]).toEqual({
        type: 'image',
        source: { type: 'base64', media_type: 'image/jpeg', data: 'aGVsbG8=' },
      });
      expect(body.output_config.format.type).toBe('json_schema');
      expect(body.output_config.format.schema.additionalProperties).toBe(false);
    });

    it('discards refusals, truncated output and schema failures as invalidResponse', async () => {
      for (const stop_reason of ['refusal', 'max_tokens', 'schema_enforcement_failed']) {
        const fetchMock = jest.fn().mockResolvedValue(mockResponse(200, anthropicBody({ stop_reason })));
        const service = new ReceiptScannerService(fetchMock as unknown as typeof fetch);
        await expect(
          service.scan(SAMPLE_IMAGE, { provider: 'anthropic', apiKey: 'k', model: 'claude-opus-5-6' })
        ).rejects.toMatchObject({ code: 'invalidResponse' });
      }
      const empty = jest.fn().mockResolvedValue(mockResponse(200, anthropicBody({ content: [] })));
      await expect(
        new ReceiptScannerService(empty as unknown as typeof fetch).scan(SAMPLE_IMAGE, {
          provider: 'anthropic',
          apiKey: 'k',
          model: 'claude-opus-5-6',
        })
      ).rejects.toMatchObject({ code: 'invalidResponse' });
    });

    it('maps Anthropic HTTP errors to specific error codes', async () => {
      const cases: Array<[number, string, string]> = [
        [401, 'authentication_error', 'invalidKey'],
        [403, 'permission_error', 'invalidKey'],
        [404, 'not_found_error', 'modelNotFound'],
        [429, 'rate_limit_error', 'rateLimited'],
        [529, 'overloaded_error', 'apiError'],
      ];
      for (const [status, type, code] of cases) {
        const fetchMock = jest
          .fn()
          .mockResolvedValue(mockResponse(status, { type: 'error', error: { type, message: 'nope' } }));
        const service = new ReceiptScannerService(fetchMock as unknown as typeof fetch);
        await expect(
          service.scan(SAMPLE_IMAGE, { provider: 'anthropic', apiKey: 'k', model: 'm' })
        ).rejects.toMatchObject({ code });
      }
    });
  });

  describe('scan (several photos of one long receipt)', () => {
    const SECOND_IMAGE = 'data:image/png;base64,d29ybGQ=';
    const receipt = { merchant: 'M', items: [{ name: 'A', amount: 1 }], tax: 0, total: 1, currency: '' };
    const overlapNote = /consecutive photos of ONE long receipt.*list it once, never twice/;

    it('sends every image plus the overlap instruction to Gemini', async () => {
      const fetchMock = jest.fn().mockResolvedValue(
        mockResponse(200, { candidates: [{ content: { parts: [{ text: JSON.stringify(receipt) }] } }] })
      );
      await new ReceiptScannerService(fetchMock as unknown as typeof fetch).scan(
        [SAMPLE_IMAGE, SECOND_IMAGE],
        { provider: 'gemini', apiKey: 'k', model: 'm' }
      );
      const parts = JSON.parse(fetchMock.mock.calls[0][1].body).contents[0].parts;
      expect(parts[0].text).toMatch(overlapNote);
      expect(parts.slice(1)).toEqual([
        { inlineData: { mimeType: 'image/jpeg', data: 'aGVsbG8=' } },
        { inlineData: { mimeType: 'image/png', data: 'd29ybGQ=' } },
      ]);
    });

    it('sends every image plus the overlap instruction to OpenAI', async () => {
      const fetchMock = jest.fn().mockResolvedValue(
        mockResponse(200, { choices: [{ message: { content: JSON.stringify(receipt) } }] })
      );
      await new ReceiptScannerService(fetchMock as unknown as typeof fetch).scan(
        [SAMPLE_IMAGE, SECOND_IMAGE],
        { provider: 'openai', apiKey: 'k', model: 'm' }
      );
      const content = JSON.parse(fetchMock.mock.calls[0][1].body).messages[0].content;
      expect(content[0].text).toMatch(overlapNote);
      expect(content.slice(1).map((c: { image_url: { url: string } }) => c.image_url.url)).toEqual([
        SAMPLE_IMAGE,
        SECOND_IMAGE,
      ]);
    });

    it('sends every image plus the overlap instruction to Anthropic', async () => {
      const fetchMock = jest.fn().mockResolvedValue(
        mockResponse(200, { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(receipt) }] })
      );
      await new ReceiptScannerService(fetchMock as unknown as typeof fetch).scan(
        [SAMPLE_IMAGE, SECOND_IMAGE],
        { provider: 'anthropic', apiKey: 'k', model: 'm' }
      );
      const content = JSON.parse(fetchMock.mock.calls[0][1].body).messages[0].content;
      expect(content.map((c: { type: string }) => c.type)).toEqual(['image', 'image', 'text']);
      expect(content[1].source).toEqual({ type: 'base64', media_type: 'image/png', data: 'd29ybGQ=' });
      expect(content[2].text).toMatch(overlapNote);
    });

    it('keeps the single-photo prompt unchanged and rejects an empty list', async () => {
      const fetchMock = jest.fn().mockResolvedValue(
        mockResponse(200, { choices: [{ message: { content: JSON.stringify(receipt) } }] })
      );
      const service = new ReceiptScannerService(fetchMock as unknown as typeof fetch);
      await service.scan([SAMPLE_IMAGE], { provider: 'openai', apiKey: 'k', model: 'm' });
      const content = JSON.parse(fetchMock.mock.calls[0][1].body).messages[0].content;
      expect(content).toHaveLength(2);
      expect(content[0].text).not.toMatch(overlapNote);

      await expect(
        service.scan([], { provider: 'openai', apiKey: 'k', model: 'm' })
      ).rejects.toMatchObject({ code: 'invalidImage' });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('mergeOverlapDuplicates', () => {
    const item = (name: string, amount: number) => ({ name, amount });

    it('drops the repeated line when that makes items + tax equal the printed total', () => {
      const result = mergeOverlapDuplicates({
        items: [item('Rice', 30), item('Eggs', 12), item('Eggs', 12), item('Milk', 8)],
        tax: 5,
        total: 55,
      });
      expect(result.items).toEqual([item('Rice', 30), item('Eggs', 12), item('Milk', 8)]);
      expect(result.tax).toBe(5);
      expect(result.mergedDuplicates).toBe(1);
    });

    it('matches names regardless of case and spacing, and can drop several repeats', () => {
      const result = mergeOverlapDuplicates({
        items: [item('Rice', 30), item('Eggs', 12), item(' eggs ', 12), item('RICE', 30), item('Tea', 3)],
        tax: 0,
        total: 45,
      });
      expect(result.items).toEqual([item('Rice', 30), item('Eggs', 12), item('Tea', 3)]);
      expect(result.mergedDuplicates).toBe(2);
    });

    it('keeps genuine identical lines when the items already match the total', () => {
      const receipt = { items: [item('Coffee', 3.5), item('Coffee', 3.5)], tax: 0, total: 7 };
      expect(mergeOverlapDuplicates(receipt)).toBe(receipt);
    });

    it('removes only as many repeats as the total proves', () => {
      // Three coffees listed, the printed total covers two: one was an overlap.
      const result = mergeOverlapDuplicates({
        items: [item('Coffee', 3.5), item('Coffee', 3.5), item('Coffee', 3.5)],
        tax: 0,
        total: 7,
      });
      expect(result.items).toHaveLength(2);
      expect(result.mergedDuplicates).toBe(1);
    });

    it('leaves the receipt alone when no set of repeats explains the excess', () => {
      const overByOther = { items: [item('A', 10), item('A', 10), item('B', 5)], tax: 0, total: 22 };
      expect(mergeOverlapDuplicates(overByOther)).toBe(overByOther);
      const noRepeats = { items: [item('A', 10), item('B', 5)], tax: 0, total: 12 };
      expect(mergeOverlapDuplicates(noRepeats)).toBe(noRepeats);
      const sameNameOtherPrice = { items: [item('A', 10), item('A', 9)], tax: 0, total: 10 };
      expect(mergeOverlapDuplicates(sameNameOtherPrice)).toBe(sameNameOtherPrice);
      const noTotal = { items: [item('A', 10), item('A', 10)], tax: 0, total: 0 };
      expect(mergeOverlapDuplicates(noTotal)).toBe(noTotal);
    });

    it('handles tax that is already inside the prices', () => {
      // Items alone should equal the total; the reported tax is informational.
      const result = mergeOverlapDuplicates({
        items: [item('Rice', 30), item('Eggs', 12), item('Eggs', 12)],
        tax: 4.5,
        total: 42,
      });
      expect(result.items).toEqual([item('Rice', 30), item('Eggs', 12)]);
      expect(result.tax).toBe(0);
      expect(result.mergedDuplicates).toBe(1);
    });

    it('catches a repeat hidden by tax charged on top', () => {
      // 100 of items (one 10 repeated) + 15 tax vs a printed total of 105.
      const result = mergeOverlapDuplicates({
        items: [item('A', 80), item('B', 10), item('B', 10)],
        tax: 15,
        total: 105,
      });
      expect(result.items).toEqual([item('A', 80), item('B', 10)]);
      expect(result.tax).toBe(15);
    });

    it('leaves the receipt alone when more than one set of repeats would explain the excess', () => {
      // Either Cola or Fries could be the overlap; guessing would mis-assign items.
      const ambiguous = {
        items: [item('Cola', 5), item('Cola', 5), item('Burger', 10), item('Fries', 5), item('Fries', 5)],
        tax: 0,
        total: 25,
      };
      expect(mergeOverlapDuplicates(ambiguous)).toBe(ambiguous);
      // Tax-on-top (drop A and B) and tax-inclusive (drop A) both fit.
      const twoReadings = {
        items: [item('A', 10), item('A', 10), item('B', 2), item('B', 2)],
        tax: 2,
        total: 14,
      };
      expect(mergeOverlapDuplicates(twoReadings)).toBe(twoReadings);
    });

    it('merges a repeated discount line together with the item it overlaps with', () => {
      const result = mergeOverlapDuplicates({
        items: [item('A', 10), item('Disc', -2), item('A', 10), item('Disc', -2), item('B', 4)],
        tax: 0,
        total: 12,
      });
      expect(result.items).toEqual([item('A', 10), item('Disc', -2), item('B', 4)]);
      expect(result.mergedDuplicates).toBe(2);
    });

    it('gives up quickly, unchanged, on inputs too large to search', () => {
      const many = {
        items: Array.from({ length: 80 }, (_, i) => item(`Item ${i % 40}`, 1 + (i % 40) * 1.37)),
        tax: 0,
        total: 3.33,
      };
      const started = Date.now();
      expect(mergeOverlapDuplicates(many)).toBe(many);
      expect(Date.now() - started).toBeLessThan(500);
    });

    it('is applied to multi-photo scans but never to a single photo', async () => {
      const dup = { merchant: 'M', items: [item('Eggs', 12), item('Eggs', 12)], tax: 0, total: 12, currency: '' };
      const reply = () => mockResponse(200, { choices: [{ message: { content: JSON.stringify(dup) } }] });
      const config = { provider: 'openai' as const, apiKey: 'k', model: 'm' };

      const multi = new ReceiptScannerService(jest.fn().mockResolvedValue(reply()) as unknown as typeof fetch);
      const merged = await multi.scan([SAMPLE_IMAGE, SAMPLE_IMAGE], config);
      expect(merged.items).toEqual([item('Eggs', 12)]);
      expect(merged.mergedDuplicates).toBe(1);

      const single = new ReceiptScannerService(jest.fn().mockResolvedValue(reply()) as unknown as typeof fetch);
      const untouched = await single.scan(SAMPLE_IMAGE, config);
      expect(untouched.items).toHaveLength(2);
      expect(untouched.mergedDuplicates).toBeUndefined();
    });
  });

  describe('error handling', () => {
    it('throws noApiKey when API key is blank', async () => {
      const service = new ReceiptScannerService(jest.fn());
      await expect(
        service.scan(SAMPLE_IMAGE, { provider: 'gemini', apiKey: '  ', model: '' })
      ).rejects.toMatchObject({ code: 'noApiKey' });
    });

    it('rejects empty or zero-amount unreadable receipts with unreadableReceipt and clamps negative tax', () => {
      try {
        normalizeParsedReceipt({ merchant: '', items: [], tax: 0, total: 0 });
        throw new Error('Expected unreadableReceipt error');
      } catch (err) {
        expect(err).toBeInstanceOf(ReceiptScanError);
        expect((err as ReceiptScanError).code).toBe('unreadableReceipt');
      }

      try {
        normalizeParsedReceipt({
          items: [{ name: 'Unreadable', amount: 0 }],
          tax: 0,
          total: 0,
        });
        throw new Error('Expected unreadableReceipt error');
      } catch (err) {
        expect(err).toBeInstanceOf(ReceiptScanError);
        expect((err as ReceiptScanError).code).toBe('unreadableReceipt');
      }

      expect(
        normalizeParsedReceipt({
          items: [{ name: 'Tea', amount: 5 }],
          tax: -2,
          total: 5,
        })
      ).toEqual({
        merchant: undefined,
        items: [{ name: 'Tea', amount: 5 }],
        tax: 0,
        total: 5,
      });
    });

    it('maps HTTP 400 API_KEY_INVALID, 401/403, 404, 429 to specific error codes', async () => {
      const run = async (status: number, body: unknown = { error: { message: 'boom' } }) => {
        const service = new ReceiptScannerService(
          jest.fn().mockResolvedValue(mockResponse(status, body))
        );
        return service
          .scan(SAMPLE_IMAGE, { provider: 'openai', apiKey: 'sk-x', model: 'gpt-4o-mini' })
          .catch((e: ReceiptScanError) => e.code);
      };
      expect(
        await run(400, {
          error: {
            message: 'API key not valid.',
            details: [{ reason: 'API_KEY_INVALID' }],
          },
        })
      ).toBe('invalidKey');
      expect(await run(401)).toBe('invalidKey');
      expect(await run(403)).toBe('invalidKey');
      expect(await run(404)).toBe('modelNotFound');
      expect(await run(429)).toBe('rateLimited');
      expect(await run(500)).toBe('apiError');
    });

    it('maps non-JSON HTTP 200 responses to invalidResponse', async () => {
      const service = new ReceiptScannerService(
        jest.fn().mockResolvedValue(mockResponse(200, '<html>captive portal</html>'))
      );
      await expect(
        service.scan(SAMPLE_IMAGE, { provider: 'gemini', apiKey: 'k', model: 'm' })
      ).rejects.toMatchObject({ code: 'invalidResponse' });
    });

    it('maps network errors, AbortError, and aborted signals', async () => {
      const netService = new ReceiptScannerService(
        jest.fn().mockRejectedValue(new TypeError('Failed to fetch'))
      );
      await expect(
        netService.scan(SAMPLE_IMAGE, { provider: 'gemini', apiKey: 'k', model: 'm' })
      ).rejects.toMatchObject({ code: 'networkError' });

      const abortErr = new Error('aborted');
      abortErr.name = 'AbortError';
      const abortService = new ReceiptScannerService(jest.fn().mockRejectedValue(abortErr));
      await expect(
        abortService.scan(SAMPLE_IMAGE, { provider: 'gemini', apiKey: 'k', model: 'm' })
      ).rejects.toMatchObject({ code: 'aborted' });

      const controller = new AbortController();
      controller.abort('custom');
      const customAbortService = new ReceiptScannerService(
        jest.fn().mockRejectedValue('custom')
      );
      await expect(
        customAbortService.scan(
          SAMPLE_IMAGE,
          { provider: 'gemini', apiKey: 'k', model: 'm' },
          controller.signal
        )
      ).rejects.toMatchObject({ code: 'aborted' });
    });
  });
});
