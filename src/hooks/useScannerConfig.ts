'use client';

import { useSyncExternalStore } from 'react';
import type { ReceiptScannerConfig } from '@/lib/types';
import {
  getScannerConfigServerSnapshot,
  getScannerConfigSnapshot,
  subscribeScannerConfig,
} from '@/lib/scannerSettings';

export function useScannerConfig(): ReceiptScannerConfig | null {
  return useSyncExternalStore(
    subscribeScannerConfig,
    getScannerConfigSnapshot,
    getScannerConfigServerSnapshot
  );
}
