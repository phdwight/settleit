import type { IReceiptScanner, ParsedReceipt, ReceiptScannerConfig } from './types';
import { normalizeCurrency } from './currency';
import { isMonetaryZero, roundCents } from './money';
import { DEFAULT_VISION_MODELS } from './scannerSettings';

export type ReceiptScanErrorCode =
  | 'noApiKey'
  | 'invalidKey'
  | 'modelNotFound'
  | 'rateLimited'
  | 'networkError'
  | 'invalidResponse'
  | 'unreadableReceipt'
  | 'invalidImage'
  | 'aborted'
  | 'apiError';

export class ReceiptScanError extends Error {
  readonly code: ReceiptScanErrorCode;

  constructor(code: ReceiptScanErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'ReceiptScanError';
    this.code = code;
  }
}

export const RECEIPT_EXTRACTION_PROMPT = [
  'Extract the structured data from this receipt image:',
  '- merchant: store or restaurant name if visible, otherwise empty string.',
  '- items: every purchased line item with its final line total amount (if a quantity > 1 is shown, use the line total, not the unit price). Include discounts or coupons listed separately as negative amounts. Do NOT include subtotal, tax, VAT, service charge, tip, cash tendered, change, or grand total as items.',
  '- tax: total tax, VAT, service charge, or extra fees that are NOT already included in the item prices. If the receipt is VAT-inclusive (meaning the listed item prices already sum to the printed grand total), set tax to 0.',
  '- total: the exact final grand total printed on the receipt.',
  '- currency: 3-letter ISO 4217 currency code (e.g. PHP, USD, EUR, JPY) if clearly indicated on the receipt, otherwise empty string.',
  '- If the image is unreadable, blurry, or not a receipt, return merchant "", items [], tax 0, total 0, and currency "" — do not guess or invent values.',
].join('\n');

/** Added to the prompt when one long receipt arrives as several photos. */
export const MULTI_PHOTO_PROMPT =
  'The images are consecutive photos of ONE long receipt, in order from top to bottom. Treat them as a single receipt. Neighbouring photos may overlap: if the same printed line appears in two photos, include it only once.';

function buildPrompt(imageCount: number): string {
  return imageCount > 1
    ? `${RECEIPT_EXTRACTION_PROMPT}\n${MULTI_PHOTO_PROMPT}`
    : RECEIPT_EXTRACTION_PROMPT;
}

export function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new ReceiptScanError('invalidImage', 'Invalid receipt image data.');
  }
  return { mimeType: match[1], base64: match[2] };
}

function stripJsonCodeFence(text: string): string {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

function parseJsonText(text: string): unknown {
  try {
    return JSON.parse(stripJsonCodeFence(text));
  } catch {
    throw new ReceiptScanError('invalidResponse', 'Could not parse JSON from vision response.');
  }
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const num = Number(value.trim());
    if (value.trim() !== '' && Number.isFinite(num)) return num;
  }
  return null;
}

export function normalizeParsedReceipt(raw: unknown): ParsedReceipt {
  if (!raw || typeof raw !== 'object') {
    throw new ReceiptScanError('invalidResponse', 'Receipt response must be an object.');
  }
  const data = raw as Record<string, unknown>;
  const merchant =
    typeof data.merchant === 'string' && data.merchant.trim() !== ''
      ? data.merchant.trim()
      : undefined;

  const rawItems = Array.isArray(data.items) ? data.items : [];
  const items: { name: string; amount: number }[] = [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim() : '';
    const amount = toFiniteNumber(rec.amount);
    if (!name || amount === null) continue;
    items.push({ name, amount: roundCents(amount) });
  }

  let tax = roundCents(Math.max(0, toFiniteNumber(data.tax) ?? 0));
  let total = roundCents(toFiniteNumber(data.total) ?? 0);
  const itemsSum = roundCents(items.reduce((sum, item) => sum + item.amount, 0));

  // VAT-inclusive receipts already fold tax into line items; avoid double counting.
  if (tax > 0 && items.length > 0 && total > 0 && isMonetaryZero(itemsSum - total)) {
    tax = 0;
  }

  if (total <= 0 && itemsSum + tax > 0) {
    total = roundCents(itemsSum + tax);
  }

  if (
    total <= 0 &&
    (items.length === 0 || items.every(item => isMonetaryZero(item.amount)))
  ) {
    throw new ReceiptScanError(
      'unreadableReceipt',
      'No receipt items or total could be extracted from this image.'
    );
  }

  const currency = normalizeCurrency(data.currency);

  return { merchant, items, tax, total, ...(currency ? { currency } : {}) };
}

/** JSON Schema for the extracted receipt, shared by the OpenAI and Anthropic requests. */
const RECEIPT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    merchant: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          amount: { type: 'number' },
        },
        required: ['name', 'amount'],
        additionalProperties: false,
      },
    },
    tax: { type: 'number' },
    total: { type: 'number' },
    currency: { type: 'string' },
  },
  required: ['merchant', 'items', 'tax', 'total', 'currency'],
  additionalProperties: false,
};

function classifyHttpError(status: number, bodyText: string): ReceiptScanError {
  let detail = '';
  let hasApiKeyInvalidReason = false;
  try {
    const parsed = JSON.parse(bodyText) as {
      error?: {
        message?: string;
        details?: Array<{ reason?: string }>;
      };
    };
    if (typeof parsed?.error?.message === 'string') detail = parsed.error.message;
    if (Array.isArray(parsed?.error?.details)) {
      hasApiKeyInvalidReason = parsed.error.details.some(
        entry => entry && entry.reason === 'API_KEY_INVALID'
      );
    }
  } catch {
    // Non-JSON error body; keep generic detail empty.
  }

  if (
    status === 401 ||
    status === 403 ||
    hasApiKeyInvalidReason ||
    (status === 400 && /api[_ ]?key/i.test(detail))
  ) {
    return new ReceiptScanError('invalidKey', detail || 'Invalid API key.');
  }
  if (status === 404) {
    return new ReceiptScanError('modelNotFound', detail || 'Model not found.');
  }
  if (status === 429) {
    return new ReceiptScanError('rateLimited', detail || 'Rate limit or quota exceeded.');
  }
  return new ReceiptScanError('apiError', detail || `HTTP ${status}`);
}

async function readJsonBody<T>(response: Response): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ReceiptScanError('invalidResponse', 'Vision provider returned a non-JSON response.');
  }
}

export class ReceiptScannerService implements IReceiptScanner {
  private readonly fetchImpl: typeof fetch;

  constructor(fetchImpl: typeof fetch = (input, init) => fetch(input, init)) {
    this.fetchImpl = fetchImpl;
  }

  async scan(
    images: string | string[],
    config: ReceiptScannerConfig,
    signal?: AbortSignal
  ): Promise<ParsedReceipt> {
    const imageDataUrls = Array.isArray(images) ? images : [images];
    const apiKey = config.apiKey.trim();
    if (!apiKey) {
      throw new ReceiptScanError('noApiKey', 'API key is required.');
    }
    const model = config.model.trim() || DEFAULT_VISION_MODELS[config.provider];

    try {
      let rawText: string;
      if (imageDataUrls.length === 0) {
        throw new ReceiptScanError('invalidImage', 'No receipt image to scan.');
      }
      if (config.provider === 'gemini') {
        rawText = await this.callGemini(imageDataUrls, apiKey, model, signal);
      } else if (config.provider === 'anthropic') {
        rawText = await this.callAnthropic(imageDataUrls, apiKey, model, signal);
      } else {
        rawText = await this.callOpenAI(imageDataUrls, apiKey, model, signal);
      }
      return normalizeParsedReceipt(parseJsonText(rawText));
    } catch (err) {
      if (err instanceof ReceiptScanError) throw err;
      if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) {
        throw new ReceiptScanError('aborted', 'Scan canceled.');
      }
      throw new ReceiptScanError(
        'networkError',
        err instanceof Error ? err.message : 'Network error.'
      );
    }
  }

  private async callGemini(
    imageDataUrls: string[],
    apiKey: string,
    model: string,
    signal?: AbortSignal
  ): Promise<string> {
    const images = imageDataUrls.map(parseDataUrl);
    const normalizedModel = model.replace(/^models\//i, '');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(normalizedModel)}:generateContent`;

    const response = await this.fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: buildPrompt(images.length) },
              ...images.map(({ mimeType, base64 }) => ({ inlineData: { mimeType, data: base64 } })),
            ],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              merchant: { type: 'STRING' },
              items: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    name: { type: 'STRING' },
                    amount: { type: 'NUMBER' },
                  },
                  required: ['name', 'amount'],
                },
              },
              tax: { type: 'NUMBER' },
              total: { type: 'NUMBER' },
              currency: { type: 'STRING' },
            },
            required: ['merchant', 'items', 'tax', 'total', 'currency'],
          },
        },
      }),
      signal,
    });

    if (!response.ok) {
      throw classifyHttpError(response.status, await response.text());
    }

    const payload = await readJsonBody<{
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string; thought?: boolean }> };
      }>;
    }>(response);

    const parts = payload.candidates?.[0]?.content?.parts ?? [];
    const text = parts
      .filter(part => part && part.thought !== true && typeof part.text === 'string')
      .map(part => part.text as string)
      .join('')
      .trim();

    if (!text) {
      throw new ReceiptScanError('invalidResponse', 'Empty response from Gemini.');
    }
    return text;
  }

  private async callOpenAI(
    imageDataUrls: string[],
    apiKey: string,
    model: string,
    signal?: AbortSignal
  ): Promise<string> {
    imageDataUrls.forEach(parseDataUrl);
    const response = await this.fetchImpl('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: buildPrompt(imageDataUrls.length) },
              ...imageDataUrls.map(url => ({
                type: 'image_url',
                image_url: { url, detail: 'high' },
              })),
            ],
          },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'receipt_extraction',
            strict: true,
            schema: RECEIPT_JSON_SCHEMA,
          },
        },
      }),
      signal,
    });

    if (!response.ok) {
      throw classifyHttpError(response.status, await response.text());
    }

    const payload = await readJsonBody<{
      choices?: Array<{ message?: { content?: string | null } }>;
    }>(response);

    const content = payload.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new ReceiptScanError('invalidResponse', 'Empty response from OpenAI.');
    }
    return content;
  }

  private async callAnthropic(
    imageDataUrls: string[],
    apiKey: string,
    model: string,
    signal?: AbortSignal
  ): Promise<string> {
    const images = imageDataUrls.map(parseDataUrl);
    const response = await this.fetchImpl('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2026-10-21',
        // Required for requests sent straight from a browser with the user's own key.
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model,
        max_tokens: 16000,
        messages: [
          {
            role: 'user',
            content: [
              ...images.map(({ mimeType, base64 }) => ({
                type: 'image',
                source: { type: 'base64', media_type: mimeType, data: base64 },
              })),
              { type: 'text', text: buildPrompt(images.length) },
            ],
          },
        ],
        output_config: { format: { type: 'json_schema', schema: RECEIPT_JSON_SCHEMA } },
      }),
      signal,
    });

    if (!response.ok) {
      throw classifyHttpError(response.status, await response.text());
    }

    const payload = await readJsonBody<{
      stop_reason?: string | null;
      content?: Array<{ type?: string; text?: string }>;
    }>(response);

    // Only a normal finish carries complete, schema-valid JSON. A refusal,
    // a cut-off (`max_tokens`) or `schema_enforcement_failed` must be discarded.
    if (payload.stop_reason !== 'end_turn') {
      throw new ReceiptScanError(
        'invalidResponse',
        `Anthropic stopped without a complete answer (${payload.stop_reason ?? 'unknown'}).`
      );
    }

    const textBlocks = (payload.content ?? []).filter(
      block => block && block.type === 'text' && typeof block.text === 'string'
    );
    const text = textBlocks[textBlocks.length - 1]?.text?.trim();
    if (!text) {
      throw new ReceiptScanError('invalidResponse', 'Empty response from Anthropic.');
    }
    return text;
  }
}
