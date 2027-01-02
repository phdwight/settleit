export interface User {
  id: string;
  name: string;
  /** Optional; only used to address the per-person summary email. */
  email?: string;
}

export interface SplitDetail {
  userId: string;
  amount: number;
}

export type SplitType = 'equal' | 'manual' | 'percentage' | 'itemized';

export type TaxSplitMode = 'proportional' | 'equal';

export interface ReceiptItem {
  id: string;
  name: string;
  amount: number;        // total line price (negative allowed for discounts)
  assignedTo: string[];  // participant userIds sharing this item
}

export interface ReceiptBreakdown {
  items: ReceiptItem[];
  tax: number;
  taxSplitMode: TaxSplitMode;
  receiptTotal: number;
  scannedTotal?: number;
}

export interface ParsedReceipt {
  merchant?: string;
  items: { name: string; amount: number }[];
  tax: number;
  total: number;
  currency?: string;
  /** Lines removed because overlapping photos of one receipt repeated them. */
  mergedDuplicates?: number;
}

export type VisionProvider = 'gemini' | 'openai' | 'anthropic';

export interface ReceiptScannerConfig {
  provider: VisionProvider;
  apiKey: string;
  model: string;
}

export interface SplitOptions {
  percentages?: Record<string, number>;
  receiptBreakdown?: ReceiptBreakdown;
}

export interface PayerDetail {
  userId: string;
  amount: number;
}

export interface Expense {
  id: string;
  description: string;
  amount: number;
  currency?: string;
  paidBy: PayerDetail[]; // one or more payers
  splitType: SplitType;
  splits: SplitDetail[]; // computed splits
  receiptImage?: string; // base64 data URL (downscaled); the first photo
  moreReceiptImages?: string[]; // further photos of the same (long) receipt, in order
  receiptBreakdown?: ReceiptBreakdown;
  splitPercentages?: Record<string, number>;
  createdAt: number;
}

export interface Debt {
  from: string; // userId
  to: string;   // userId
  amount: number;
  currency?: string;
}

export interface Payment {
  id: string;
  from: string; // userId who paid the money
  to: string;   // userId who received the money
  amount: number;
  currency?: string;
  note?: string;
  createdAt: number;
}

export interface CurrencySummaryGroup {
  currencyKey: string;
  currency: string | undefined;
  expenses: Expense[];
  payments: Payment[];
  totalSpent: number;
  debts: Debt[];
}

export interface Event {
  id: string;
  name: string;
  defaultCurrency?: string;
  createdAt: number;
  participants: User[];
  expenses: Expense[];
  payments: Payment[]; // recorded settlements between participants
}

export interface AppState {
  events: Event[];
  activeEventId: string | null;
}

/** Convenience projection of the active event's data */
export interface EventData {
  participants: User[];
  expenses: Expense[];
}

// Dependency Inversion: SplitStrategy interface
export interface SplitStrategy {
  readonly type: SplitType;
  calculate(
    totalAmount: number,
    participantIds: string[],
    manualAmounts?: Record<string, number>,
    options?: SplitOptions
  ): SplitDetail[];
}

// Dependency Inversion: Receipt scanner interface
export interface IReceiptScanner {
  /** Pass several images when one long receipt was photographed in parts, top to bottom. */
  scan(
    images: string | string[],
    config: ReceiptScannerConfig,
    signal?: AbortSignal
  ): Promise<ParsedReceipt>;
}

// Dependency Inversion: Storage interface
export interface IStorageService {
  load(): AppState | null;
  save(state: AppState): boolean;
  clear(): void;
}
