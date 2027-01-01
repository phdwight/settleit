'use client';

import { useId, useState, useMemo, useRef, useEffect } from 'react';
import { useApp } from '@/contexts/AppContext';
import type {
  SplitType,
  Expense,
  ReceiptItem,
  ReceiptBreakdown,
  TaxSplitMode,
  ReceiptScannerConfig,
  IReceiptScanner,
} from '@/lib/types';
import { formatAmount, getEventCurrencyKeys, normalizeCurrency } from '@/lib/currency';
import { distributeByWeights, isMonetaryZero, roundCents } from '@/lib/money';
import { generateId } from '@/lib/generateId';
import { loadScannerConfig } from '@/lib/scannerSettings';
import { getReceiptImages, MAX_RECEIPT_PHOTOS } from '@/lib/receiptImages';
import { useScannerConfig } from '@/hooks/useScannerConfig';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { ReceiptScanError, ReceiptScannerService } from '@/lib/ReceiptScannerService';
import { validateItemizedBreakdown, validatePercentages } from '@/lib/receiptValidation';
import { messages } from '@/lib/messages';
import { CameraIcon, SparklesIcon } from '@/components/icons';
import { CurrencySelect } from '@/components/CurrencySelect';
import { ScannerSettingsForm } from '@/components/ScannerSettingsForm';
import { ItemizedSplitEditor } from '@/components/ItemizedSplitEditor';
import { PercentageSplitEditor } from '@/components/PercentageSplitEditor';

interface ExpenseFormProps {
  expense?: Expense;
  onSubmitted?: () => void;
  scanner?: IReceiptScanner;
}

type UnreadableReceiptState = 'none' | 'prompt' | 'retained';

/** One receipt photo: the small copy that is saved, and (for new uploads) a sharper one for scanning. */
interface ReceiptPhoto {
  stored: string;
  scan?: string;
}

const SPLIT_MODES: SplitType[] = ['equal', 'itemized', 'manual', 'percentage'];
const defaultScannerService = new ReceiptScannerService();

function downscaleImage(file: File, maxDim: number, quality: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) { reject(new Error('Canvas not supported')); return; }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Failed to load image')); };
    img.src = url;
  });
}

export function ExpenseForm({
  expense,
  onSubmitted,
  scanner = defaultScannerService,
}: ExpenseFormProps) {
  const { activeEvent, expenses, payments, participants, addExpense, updateExpense } = useApp();
  const scannerConfig = useScannerConfig();
  const isOnline = useOnlineStatus();
  const isEditing = expense !== undefined;
  const receiptNoticeId = `${useId()}-receipt-notice`;

  const [description, setDescription] = useState(expense?.description ?? '');
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '');
  const computeDefaultCurrency = (): string => {
    if (expense) return normalizeCurrency(expense.currency) ?? '';
    for (let i = expenses.length - 1; i >= 0; i--) {
      const code = normalizeCurrency(expenses[i].currency);
      if (code) return code;
    }
    return normalizeCurrency(activeEvent?.defaultCurrency) ?? '';
  };
  const [currency, setCurrency] = useState<string>(computeDefaultCurrency);
  const [pendingCustomCurrency, setPendingCustomCurrency] = useState<string | null>(null);
  const [currencyResetToken, setCurrencyResetToken] = useState(0);
  const currentEventId = activeEvent?.id ?? null;
  const [trackedEventId, setTrackedEventId] = useState<string | null>(currentEventId);
  if (!isEditing && trackedEventId !== currentEventId) {
    setTrackedEventId(currentEventId);
    setCurrency(computeDefaultCurrency());
    setPendingCustomCurrency(null);
    setCurrencyResetToken(t => t + 1);
  }
  const [payers, setPayers] = useState<Record<string, string>>(() =>
    {
      if (!expense) return {};
      // Legacy single-payer expenses stored `paidBy` as a bare user id.
      if (!Array.isArray(expense.paidBy)) return { [String(expense.paidBy)]: String(expense.amount) };
      return Object.fromEntries(expense.paidBy.map(p => [p.userId, String(p.amount)]));
    }
  );
  const [splitType, setSplitType] = useState<SplitType>(expense?.splitType ?? 'equal');
  const [manualAmounts, setManualAmounts] = useState<Record<string, string>>(() =>
    expense && expense.splitType === 'manual'
      ? Object.fromEntries(expense.splits.map(s => [s.userId, String(s.amount)]))
      : {}
  );
  const [percentages, setPercentages] = useState<Record<string, string>>(() =>
    expense?.splitPercentages
      ? Object.fromEntries(
          Object.entries(expense.splitPercentages).map(([id, pct]) => [id, String(pct)])
        )
      : {}
  );
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>(() =>
    expense ? expense.splits.map(s => s.userId) : []
  );

  // Receipt image + itemized breakdown state
  const [photos, setPhotos] = useState<ReceiptPhoto[]>(() =>
    expense ? getReceiptImages(expense).map(stored => ({ stored })) : []
  );
  // Mirror of `photos` for async handlers that must see the latest list.
  const photosRef = useRef(photos);
  const updatePhotos = (next: ReceiptPhoto[]) => {
    photosRef.current = next;
    setPhotos(next);
  };
  const receiptImage = photos[0]?.stored;
  const [receiptItems, setReceiptItems] = useState<ReceiptItem[]>(
    () => expense?.receiptBreakdown?.items ?? []
  );
  const [receiptTax, setReceiptTax] = useState<string>(() =>
    expense?.receiptBreakdown ? expense.receiptBreakdown.tax.toFixed(2) : ''
  );
  const [taxSplitMode, setTaxSplitMode] = useState<TaxSplitMode>(
    () => expense?.receiptBreakdown?.taxSplitMode ?? 'proportional'
  );
  const [scannedReceiptTotal, setScannedReceiptTotal] = useState<number | undefined>(
    () => expense?.receiptBreakdown?.scannedTotal
  );

  // Scanner UI state
  const [showScannerSetup, setShowScannerSetup] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanStatus, setScanStatus] = useState('');
  const [scanError, setScanError] = useState('');
  const [unreadableState, setUnreadableState] = useState<UnreadableReceiptState>('none');

  // Form validation errors
  const [error, setError] = useState('');
  const [manualError, setManualError] = useState('');
  const [percentError, setPercentError] = useState('');
  const [itemizedError, setItemizedError] = useState('');

  // The form scrolls inside its sheet and the submit button sits at the bottom,
  // so bring the top-level error into view each time a submit is rejected.
  const errorRef = useRef<HTMLParagraphElement>(null);
  const [submitAttempt, setSubmitAttempt] = useState(0);
  useEffect(() => {
    if (error) errorRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [error, submitAttempt]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const cameraButtonRef = useRef<HTMLButtonElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const uploadSeqRef = useRef(0);
  const mountedRef = useRef(true);

  const activeCurrency = normalizeCurrency(currency);
  const activeCurrencyRef = useRef<string | undefined>(activeCurrency);
  useEffect(() => {
    activeCurrencyRef.current = activeCurrency;
  }, [activeCurrency]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      uploadSeqRef.current += 1;
      const prev = abortRef.current;
      abortRef.current = null;
      prev?.abort();
    };
  }, []);

  const payerCount = Object.keys(payers).length;
  const totalAmount = parseFloat(amount) || 0;
  const eventCurrencies = useMemo(
    () =>
      getEventCurrencyKeys(expenses, payments, activeEvent?.defaultCurrency).filter(Boolean),
    [expenses, payments, activeEvent?.defaultCurrency]
  );

  const syncTotal = (nextTotal: string) => {
    setAmount(nextTotal);
    setPayers(prev => {
      const keys = Object.keys(prev);
      if (keys.length !== 1) return prev;
      return { [keys[0]]: nextTotal };
    });
  };

  const togglePayer = (id: string) => {
    setPayers(prev => {
      const next = { ...prev };
      if (id in next) {
        delete next[id];
        const remaining = Object.keys(next);
        if (remaining.length === 1) {
          next[remaining[0]] = amount;
        }
      } else {
        if (Object.keys(next).length === 0) {
          next[id] = amount;
        } else {
          next[id] = '';
          for (const key of Object.keys(next)) {
            next[key] = '';
          }
        }
      }
      return next;
    });
  };

  const toggleParticipant = (id: string) => {
    setSelectedParticipants(prev => {
      // An empty selection means "everyone", so the first tap deselects that person.
      const base = prev.length === 0 ? participants.map(p => p.id) : prev;
      return base.includes(id) ? base.filter(p => p !== id) : [...base, id];
    });
  };

  const runScan = async (images: string[], config: ReceiptScannerConfig) => {
    const prevController = abortRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    prevController?.abort();

    setScanning(true);
    setScanError('');
    setScanStatus('');

    try {
      // A single photo is passed as a plain string, several as a list in order.
      const parsed = await scanner.scan(
        images.length === 1 ? images[0] : images,
        config,
        controller.signal
      );
      if (!mountedRef.current || abortRef.current !== controller || controller.signal.aborted) {
        return;
      }

      setUnreadableState('none');
      if (parsed.currency) {
        setCurrency(parsed.currency);
        setPendingCustomCurrency(null);
        setCurrencyResetToken(t => t + 1);
      }
      const scanCurrency = parsed.currency ?? activeCurrencyRef.current;
      const totalStr = parsed.total.toFixed(2);
      if (parsed.total > 0) {
        setScannedReceiptTotal(parsed.total);
        syncTotal(totalStr);
      }

      if (parsed.merchant) {
        setDescription(prev => (prev.trim() === '' ? parsed.merchant! : prev));
      }

      setReceiptItems(
        parsed.items.map(item => ({
          id: generateId(),
          name: item.name,
          amount: item.amount,
          assignedTo: [],
        }))
      );
      setReceiptTax(parsed.tax.toFixed(2));
      setItemizedError('');

      if (parsed.items.length > 0) {
        setSplitType('itemized');
      }

      const summary = messages.receipt.scannedSummary(
        parsed.items.length,
        formatAmount(parsed.tax, scanCurrency),
        formatAmount(parsed.total > 0 ? parsed.total : totalAmount, scanCurrency)
      );
      setScanStatus(
        parsed.mergedDuplicates
          ? `${summary} ${messages.receipt.mergedDuplicates(parsed.mergedDuplicates)}`
          : summary
      );
    } catch (err) {
      if (!mountedRef.current || abortRef.current !== controller) return;
      if (err instanceof ReceiptScanError && err.code === 'aborted') {
        setScanStatus(messages.receipt.scanCanceled);
      } else if (
        err instanceof ReceiptScanError &&
        (err.code === 'unreadableReceipt' || err.code === 'invalidResponse')
      ) {
        setUnreadableState('prompt');
        setScanError('');
        setScanStatus('');
      } else {
        setScanError(
          err instanceof ReceiptScanError
            ? messages.scanner.errors[err.code]
            : messages.scanner.errors.apiError
        );
      }
    } finally {
      if (mountedRef.current && abortRef.current === controller) {
        abortRef.current = null;
        setScanning(false);
      }
    }
  };

  const handleCancelScan = () => {
    const controller = abortRef.current;
    abortRef.current = null;
    controller?.abort();
    setScanning(false);
    setScanError('');
    setScanStatus(messages.receipt.scanCanceled);
  };

  const clearFileInputs = () => {
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    // A new photo normally becomes the next part of the receipt. The one
    // exception is retaking a single unreadable photo, which replaces it; with
    // several photos the user removes the unclear one and adds it again.
    // Only a replacement invalidates uploads that are still being processed,
    // so two quick additions both land.
    const replace = unreadableState === 'prompt' && photosRef.current.length <= 1;
    if (replace) uploadSeqRef.current += 1;
    const seq = uploadSeqRef.current;
    const prevController = abortRef.current;
    abortRef.current = null;
    prevController?.abort();
    setScanning(false);
    setError('');

    try {
      const added = await Promise.all(
        files.map(async file => {
          const [stored, scan] = await Promise.all([
            downscaleImage(file, 800, 0.6),
            downscaleImage(file, 1600, 0.85),
          ]);
          return { stored, scan };
        })
      );
      if (!mountedRef.current || uploadSeqRef.current !== seq) return;

      const combined = replace ? added : [...photosRef.current, ...added];
      const nextPhotos = combined.slice(0, MAX_RECEIPT_PHOTOS);
      updatePhotos(nextPhotos);
      clearFileInputs();
      if (combined.length > MAX_RECEIPT_PHOTOS) {
        setError(messages.receipt.photosIgnored(MAX_RECEIPT_PHOTOS));
      }

      setUnreadableState('none');
      setScannedReceiptTotal(undefined);
      setScanError('');
      setScanStatus('');

      const activeConfig = loadScannerConfig();
      if (activeConfig) {
        setShowScannerSetup(false);
        if (isOnline) {
          void runScan(nextPhotos.map(photo => photo.scan ?? photo.stored), activeConfig);
        }
      } else {
        setShowScannerSetup(true);
      }
    } catch {
      if (!mountedRef.current || uploadSeqRef.current !== seq) return;
      setError(messages.receipt.errors.imageLoadFailed);
    }
  };

  const handleRemoveReceipt = () => {
    uploadSeqRef.current += 1;
    const prevController = abortRef.current;
    abortRef.current = null;
    prevController?.abort();
    setUnreadableState('none');
    setScanning(false);
    updatePhotos([]);
    setScannedReceiptTotal(undefined);
    setScanStatus('');
    setScanError('');
    setError('');
    setItemizedError('');
    setShowScannerSetup(false);
    clearFileInputs();
  };

  /** Removes one photo of several; the entered items stay until the user re-scans. */
  const handleRemovePhoto = (index: number) => {
    // The last thumbnail's remove button disappears with it; once the list has
    // re-rendered (the button may be disabled until then), keep keyboard focus nearby.
    if (index >= photos.length - 1) {
      setTimeout(() => cameraButtonRef.current?.focus());
    }
    if (photos.length <= 1) {
      handleRemoveReceipt();
      return;
    }
    const prevController = abortRef.current;
    abortRef.current = null;
    prevController?.abort();
    setScanning(false);
    setScanStatus('');
    setScanError('');
    setError('');
    // The unreadable verdict was about the old set of photos. Clearing it also
    // keeps the next photo an addition, even when only one photo is left.
    if (unreadableState === 'prompt') setUnreadableState('none');
    updatePhotos(photosRef.current.filter((_, i) => i !== index));
  };

  const handleRecaptureReceipt = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  const handleRetainUnreadableReceipt = () => {
    setUnreadableState('retained');
    setScanError('');
    setScanStatus('');
    setItemizedError('');
    setError('');
    setSplitType('itemized');
    setReceiptItems(prev =>
      prev.length > 0 ? prev : [{ id: generateId(), name: '', amount: 0, assignedTo: [] }]
    );
  };

  const splitParticipants = useMemo(
    () =>
      selectedParticipants.length > 0
        ? participants.filter(p => selectedParticipants.includes(p.id))
        : participants,
    [selectedParticipants, participants]
  );

  const manualTotal = useMemo(() => {
    return splitParticipants.reduce(
      (sum, p) => sum + (parseFloat(manualAmounts[p.id] ?? '') || 0),
      0
    );
  }, [manualAmounts, splitParticipants]);

  const remaining = roundCents(totalAmount - manualTotal);

  const canAutoDistribute = useMemo(() => {
    if (remaining <= 0 || totalAmount <= 0) return false;
    const filledCount = splitParticipants.filter(
      p => (parseFloat(manualAmounts[p.id] ?? '') || 0) > 0
    ).length;
    const emptyCount = splitParticipants.length - filledCount;
    return filledCount >= 1 && emptyCount >= 1;
  }, [remaining, totalAmount, splitParticipants, manualAmounts]);

  const handleAutoDistribute = () => {
    const emptyIds = splitParticipants
      .filter(p => !(parseFloat(manualAmounts[p.id] ?? '') > 0))
      .map(p => p.id);
    if (emptyIds.length === 0) return;
    const allocated = distributeByWeights(
      remaining,
      emptyIds.map(id => ({ key: id, weight: 1 }))
    );
    const updates: Record<string, string> = {};
    for (const id of emptyIds) {
      updates[id] = (allocated[id] ?? 0).toFixed(2);
    }
    setManualAmounts(prev => ({ ...prev, ...updates }));
  };

  const handleEqualizePayers = () => {
    const ids = Object.keys(payers);
    if (ids.length === 0) return;
    const allocated = distributeByWeights(
      totalAmount,
      ids.map(id => ({ key: id, weight: 1 }))
    );
    const updated: Record<string, string> = {};
    for (const id of ids) {
      updated[id] = (allocated[id] ?? 0).toFixed(2);
    }
    setPayers(updated);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitAttempt(n => n + 1);
    setError('');
    setManualError('');
    setPercentError('');
    setItemizedError('');

    if (unreadableState === 'prompt') {
      setError(
        photos.length > 1
          ? messages.receipt.errors.unreadableUnresolvedMulti
          : messages.receipt.errors.unreadableUnresolved
      );
      return;
    }

    let resolvedCurrency = activeCurrency;
    if (pendingCustomCurrency !== null) {
      const normalized = normalizeCurrency(pendingCustomCurrency);
      if (!normalized) {
        setError(messages.currency.invalidCodeError);
        return;
      }
      resolvedCurrency = normalized;
    }

    const amt = roundCents(parseFloat(amount));
    if (!description.trim()) { setError(messages.expenses.errors.missingDescription); return; }
    if (isNaN(amt) || amt <= 0) { setError(messages.expenses.errors.invalidAmount); return; }

    const payerIds = Object.keys(payers);
    if (payerIds.length === 0) { setError(messages.expenses.errors.missingPayer); return; }

    let payerDetails;
    if (payerIds.length === 1) {
      payerDetails = [{ userId: payerIds[0], amount: amt }];
    } else {
      payerDetails = payerIds.map(id => ({
        userId: id,
        amount: roundCents(parseFloat(payers[id]) || 0),
      }));
      if (payerDetails.some(p => p.amount < 0)) {
        setError(messages.expenses.errors.negativePayerAmount);
        return;
      }
      const payerTotal = roundCents(payerDetails.reduce((s, p) => s + p.amount, 0));
      if (!isMonetaryZero(payerTotal - amt)) {
        setError(
          messages.receipt.errors.payerMismatch(
            formatAmount(payerTotal, resolvedCurrency),
            formatAmount(amt, resolvedCurrency)
          )
        );
        return;
      }
    }

    const allParticipantIds = participants.map(p => p.id);
    let ids = splitParticipants.map(p => p.id);
    if (ids.length === 0) { setError(messages.expenses.errors.noParticipants); return; }

    if (unreadableState === 'retained' && splitType !== 'itemized') {
      setError(messages.receipt.errors.retainedRequiresItems);
      return;
    }

    const taxNum = roundCents(parseFloat(receiptTax) || 0);
    const savedBreakdown: ReceiptBreakdown | undefined =
      splitType === 'itemized'
        ? {
            items: receiptItems,
            tax: taxNum,
            taxSplitMode,
            receiptTotal: amt,
            ...(scannedReceiptTotal !== undefined ? { scannedTotal: scannedReceiptTotal } : {}),
          }
        : undefined;

    let manualMap: Record<string, number> | undefined;
    let pctMap: Record<string, number> | undefined;

    if (splitType === 'manual') {
      manualMap = Object.fromEntries(
        ids.map(id => [id, roundCents(parseFloat(manualAmounts[id] ?? '') || 0)])
      );
      if (Object.values(manualMap).some(value => value < 0)) {
        setManualError(messages.expenses.errors.negativeManualAmount);
        return;
      }
      const total = roundCents(Object.values(manualMap).reduce((a, b) => a + b, 0));
      if (!isMonetaryZero(total - amt)) {
        setManualError(
          messages.receipt.errors.manualMismatch(
            formatAmount(total, resolvedCurrency),
            formatAmount(amt, resolvedCurrency)
          )
        );
        return;
      }
    } else if (splitType === 'percentage') {
      pctMap = Object.fromEntries(
        ids.map(id => [id, parseFloat(percentages[id] ?? '') || 0])
      );
      const pctValidation = validatePercentages(pctMap, ids);
      if (pctValidation.hasNegative) {
        setPercentError(messages.receipt.errors.percentNegative);
        return;
      }
      if (!pctValidation.isValid) {
        setPercentError(messages.receipt.errors.percentMismatch(pctValidation.totalPercent.toFixed(2)));
        return;
      }
    } else if (splitType === 'itemized' && savedBreakdown) {
      if (
        unreadableState === 'retained' &&
        (receiptItems.length === 0 ||
          receiptItems.every(item => item.name.trim() === '' && isMonetaryZero(item.amount)))
      ) {
        setItemizedError(messages.receipt.errors.retainedNoItems);
        return;
      }
      if (
        unreadableState === 'retained' &&
        receiptItems.some(item => !isMonetaryZero(item.amount) && item.name.trim() === '')
      ) {
        setItemizedError(messages.receipt.errors.missingItemNames);
        return;
      }
      const itemValidation = validateItemizedBreakdown(amt, savedBreakdown, allParticipantIds);
      if (receiptItems.length === 0) {
        setItemizedError(messages.receipt.errors.noItems);
        return;
      }
      if (itemValidation.hasNegativeTax) {
        setItemizedError(messages.receipt.errors.negativeTax);
        return;
      }
      if (!itemValidation.isBalanced) {
        setItemizedError(
          messages.receipt.errors.totalMismatch(
            formatAmount(itemValidation.computedTotal, resolvedCurrency),
            formatAmount(itemValidation.targetTotal, resolvedCurrency)
          )
        );
        return;
      }
      if (itemValidation.unassignedItemIds.length > 0) {
        setItemizedError(
          messages.receipt.errors.unassignedItems(itemValidation.unassignedItemIds.length)
        );
        return;
      }
      if (itemValidation.hasNegativeShare) {
        setItemizedError(messages.receipt.errors.negativePersonShare);
        return;
      }
      if (itemValidation.includedParticipantIds.length === 0) {
        setItemizedError(messages.receipt.errors.noAssignees);
        return;
      }
      ids = itemValidation.includedParticipantIds;
    }

    const payload = {
      description: description.trim(),
      amount: amt,
      currency: resolvedCurrency,
      paidBy: payerDetails,
      splitType,
      manualAmounts: manualMap,
      percentages: pctMap,
      receiptBreakdown: savedBreakdown,
      participantIds: ids,
      receiptImage,
      moreReceiptImages: photos.slice(1).map(photo => photo.stored),
    };

    if (pendingCustomCurrency !== null) {
      setCurrency(resolvedCurrency ?? '');
      setPendingCustomCurrency(null);
      setCurrencyResetToken(t => t + 1);
    }

    if (isEditing) {
      updateExpense(expense.id, payload);
    } else {
      addExpense(payload);
    }

    uploadSeqRef.current += 1;
    const prevController = abortRef.current;
    abortRef.current = null;
    prevController?.abort();

    setUnreadableState('none');
    setDescription('');
    setAmount('');
    setPayers({});
    setSplitType('equal');
    setManualAmounts({});
    setPercentages({});
    setSelectedParticipants([]);
    updatePhotos([]);
    setReceiptItems([]);
    setReceiptTax('');
    setTaxSplitMode('proportional');
    setScannedReceiptTotal(undefined);
    setScanStatus('');
    setScanError('');
    setShowScannerSetup(false);
    setScanning(false);
    clearFileInputs();
    onSubmitted?.();
  };

  if (participants.length === 0) {
    return (
      <p className="empty-state">{messages.expenses.needParticipants}</p>
    );
  }

  const scanImages = photos.map(photo => photo.scan ?? photo.stored);
  const hasPhotos = photos.length > 0;
  const atPhotoLimit = photos.length >= MAX_RECEIPT_PHOTOS;
  // While a single unreadable photo awaits a decision, the next photo replaces it.
  const retakesPhoto = unreadableState === 'prompt' && photos.length === 1;
  const hasReceiptNotice =
    !scannerConfig && (!receiptImage || (!scanning && unreadableState !== 'prompt'));
  const showsReceiptDiff =
    scannedReceiptTotal !== undefined &&
    totalAmount > 0 &&
    !isMonetaryZero(totalAmount - scannedReceiptTotal);

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error && <p ref={errorRef} role="alert" className="error-msg">{error}</p>}

      <div className="form-group">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="receipt" className="label">{messages.receipt.uploadLabel}</label>
          <button
            type="button"
            onClick={() => setShowScannerSetup(prev => !prev)}
            className="btn btn-ghost btn-sm"
            aria-expanded={showScannerSetup}
          >
            <SparklesIcon className="w-3.5 h-3.5" />
            <span>
              {showScannerSetup
                ? messages.scanner.hideSetup
                : scannerConfig
                  ? messages.scanner.changeKeyCta
                  : messages.scanner.setupCta}
            </span>
          </button>
        </div>
        <input
          id="receipt"
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          disabled={atPhotoLimit}
          onChange={handleReceiptChange}
          aria-describedby={hasReceiptNotice ? receiptNoticeId : undefined}
          className="input text-sm"
        />
        {/* Opens the camera directly on phones; desktop browsers fall back to the file picker. */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleReceiptChange}
          aria-label={messages.receipt.cameraInputAria}
          className="hidden"
          tabIndex={-1}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            ref={cameraButtonRef}
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="btn btn-ghost btn-sm"
            disabled={atPhotoLimit}
          >
            <CameraIcon className="w-3.5 h-3.5" />
            <span>
              {retakesPhoto
                ? messages.receipt.retakePhotoButton
                : hasPhotos
                  ? messages.receipt.addPhotoButton
                  : messages.receipt.takePhotoButton}
            </span>
          </button>
          <p className="text-xs text-[var(--muted)] flex-1 min-w-[12rem]">
            {retakesPhoto
              ? messages.receipt.retakeHint
              : atPhotoLimit
                ? messages.receipt.photoLimitReached(MAX_RECEIPT_PHOTOS)
                : messages.receipt.multiPhotoHint(MAX_RECEIPT_PHOTOS)}
          </p>
        </div>

        {!scannerConfig && !receiptImage && (
          <div className="scanner-notice mt-2 flex flex-wrap items-center justify-between gap-2">
            <p id={receiptNoticeId} className="text-xs text-[var(--text-secondary)] flex-1 min-w-0">
              {messages.scanner.apiKeyRequiredNotice}
            </p>
            {!showScannerSetup && (
              <button
                type="button"
                onClick={() => setShowScannerSetup(true)}
                className="btn btn-ghost btn-sm flex-shrink-0"
              >
                {messages.scanner.setupApiKeyButton}
              </button>
            )}
          </div>
        )}

        {receiptImage && (
          <div className="mt-2 flex flex-wrap items-start gap-3">
            <div className="receipt-photo-list flex-shrink-0">
              {photos.map((photo, index) => (
                <div key={index} className="relative inline-block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.stored}
                    alt={
                      photos.length === 1
                        ? messages.receipt.previewAlt
                        : messages.receipt.photoAlt(index + 1, photos.length)
                    }
                    className="receipt-preview"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemovePhoto(index)}
                    className="icon-btn receipt-remove"
                    aria-label={
                      photos.length === 1
                        ? messages.receipt.removeReceiptAria
                        : messages.receipt.removePhotoAria(index + 1, photos.length)
                    }
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              {scanning ? (
                <div className="space-y-1.5">
                  <p role="status" aria-live="polite" className="text-xs text-[var(--text-secondary)]">
                    {messages.receipt.scanning(
                      messages.scanner.providerNames[scannerConfig?.provider ?? 'gemini']
                    )}
                  </p>
                  <progress
                    className="scan-progress"
                    aria-label={messages.receipt.scanning(
                      messages.scanner.providerNames[scannerConfig?.provider ?? 'gemini']
                    )}
                  />
                  <button
                    type="button"
                    onClick={handleCancelScan}
                    className="btn btn-ghost btn-sm"
                  >
                    {messages.receipt.cancelScanButton}
                  </button>
                </div>
              ) : unreadableState === 'prompt' ? (
                <div className="receipt-unreadable-panel space-y-2" role="alert">
                  <p className="text-xs text-[var(--text)]">
                    {messages.receipt.unreadableNotice}
                  </p>
                  {photos.length > 1 && (
                    <p className="text-xs text-[var(--text)]">
                      {messages.receipt.unreadableMultiHint}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {photos.length <= 1 && (
                      <button
                        type="button"
                        onClick={handleRecaptureReceipt}
                        className="btn btn-primary btn-sm"
                      >
                        {messages.receipt.recaptureButton}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleRemoveReceipt}
                      className="btn btn-ghost btn-sm"
                    >
                      {photos.length > 1
                        ? messages.receipt.deleteAllPhotosButton
                        : messages.receipt.deleteImageButton}
                    </button>
                    <button
                      type="button"
                      onClick={handleRetainUnreadableReceipt}
                      className="btn btn-ghost btn-sm"
                    >
                      {messages.receipt.retainImageButton}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {unreadableState === 'retained' && (
                    <p role="status" aria-live="polite" className="text-xs text-[var(--text-secondary)]">
                      {messages.receipt.retainedManualNotice}
                    </p>
                  )}
                  {scannerConfig && hasPhotos ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void runScan(scanImages, scannerConfig)}
                        className="btn btn-ghost btn-sm"
                        disabled={!isOnline}
                      >
                        <SparklesIcon className="w-3.5 h-3.5" />
                        <span>
                          {receiptItems.length > 0
                            ? messages.receipt.rescanButton
                            : messages.receipt.scanButton}
                        </span>
                      </button>
                      {!isOnline && (
                        <p className="text-xs text-[var(--text-secondary)]">
                          {messages.pwa.offlineScanHint}
                        </p>
                      )}
                    </>
                  ) : !scannerConfig ? (
                    <div className="space-y-1.5">
                      <p id={receiptNoticeId} className="text-xs text-[var(--text-secondary)]">
                        {messages.scanner.inlinePrompt}
                      </p>
                      {!showScannerSetup && (
                        <button
                          type="button"
                          onClick={() => setShowScannerSetup(true)}
                          className="btn btn-ghost btn-sm"
                        >
                          {messages.scanner.setupApiKeyButton}
                        </button>
                      )}
                    </div>
                  ) : null}
                  {scanStatus && (
                    <p role="status" aria-live="polite" className="scanner-status-ok">
                      {scanStatus}
                    </p>
                  )}
                  {scanError && (
                    <p role="alert" className="text-xs text-[var(--danger-text)]">
                      {scanError}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {showScannerSetup && (
          <div className="mt-2">
            <ScannerSettingsForm
              compact
              onSaved={config => {
                setShowScannerSetup(false);
                if (hasPhotos && isOnline) {
                  void runScan(scanImages, config);
                }
              }}
            />
          </div>
        )}
      </div>

      <div className="form-group">
        <label htmlFor="description" className="label">{messages.expenses.descriptionLabel}</label>
        <input
          id="description"
          type="text"
          value={description}
          onChange={e => setDescription(e.target.value)}
          placeholder={messages.expenses.descriptionPlaceholder}
          className="input"
          required
          maxLength={100}
        />
      </div>

      <CurrencySelect
        key={currencyResetToken}
        id="expense-currency"
        label={messages.currency.fieldLabel}
        value={currency}
        onChange={code => {
          setCurrency(code);
          setError(prev => (prev === messages.currency.invalidCodeError ? '' : prev));
        }}
        onPendingCodeChange={raw => {
          setPendingCustomCurrency(raw);
          setError(prev => (prev === messages.currency.invalidCodeError ? '' : prev));
        }}
        eventCurrencies={eventCurrencies}
        allowEmpty={
          !normalizeCurrency(activeEvent?.defaultCurrency) ||
          expenses.some(ex => !normalizeCurrency(ex.currency)) ||
          (isEditing && !normalizeCurrency(expense.currency))
        }
      />

      <div className="form-group">
        <label htmlFor="amount" className="label">{messages.expenses.amountLabel}</label>
        <div className="relative">
          <input
            id="amount"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            placeholder="0.00"
            className="input font-mono"
            required
          />
        </div>
        {showsReceiptDiff && scannedReceiptTotal !== undefined && (
          <div className="auto-distribute-bar">
            <span className="text-xs text-[var(--danger-text)]">
              {messages.receipt.differsFromReceipt(formatAmount(scannedReceiptTotal, activeCurrency))}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => syncTotal(scannedReceiptTotal.toFixed(2))}
            >
              {messages.receipt.restoreReceiptTotal(formatAmount(scannedReceiptTotal, activeCurrency))}
            </button>
          </div>
        )}
      </div>

      <div className="form-group" role="group" aria-label={messages.expenses.paidByLabel}>
        <span className="label">{messages.expenses.paidByLabel}</span>
        <div className="flex flex-wrap gap-2 mb-2">
          {participants.map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => togglePayer(p.id)}
              className={`participant-toggle ${p.id in payers ? 'active' : ''}`}
              aria-pressed={p.id in payers}
            >
              {p.name}
            </button>
          ))}
        </div>
        {payerCount > 1 && (
          <div className="space-y-2">
            <div className="auto-distribute-bar">
              <span className="text-xs text-[var(--text-secondary)]">
                {messages.expenses.equalizePayersPrompt(
                  formatAmount(totalAmount, activeCurrency),
                  payerCount
                )}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleEqualizePayers}
                disabled={totalAmount <= 0}
              >
                {messages.receipt.applyButton}
              </button>
            </div>
            {Object.keys(payers).map(id => {
              const p = participants.find(pp => pp.id === id);
              if (!p) return null;
              return (
                <div key={id} className="flex items-center gap-2">
                  <span className="w-24 text-sm truncate">{p.name}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={payers[id] ?? ''}
                    onChange={e => setPayers(prev => ({ ...prev, [id]: e.target.value }))}
                    placeholder="0.00"
                    className="input flex-1 font-mono"
                    aria-label={messages.expenses.payerAmountAria(p.name)}
                  />
                </div>
              );
            })}
            {(() => {
              const payerTotal = Object.values(payers).reduce((s, v) => s + (parseFloat(v) || 0), 0);
              const lacking = roundCents(totalAmount - payerTotal);
              return (
                <p className="text-xs text-[var(--muted)]">
                  {messages.expenses.payerTotalLabel} <span className="font-mono">{formatAmount(payerTotal, activeCurrency)}</span> / <span className="font-mono">{formatAmount(totalAmount, activeCurrency)}</span>
                  {!isMonetaryZero(lacking) && (
                    <span className="ml-2 font-mono text-[var(--danger-text)]">
                      {messages.expenses.payerLacking(formatAmount(lacking, activeCurrency))}
                    </span>
                  )}
                  {isMonetaryZero(lacking) && (
                    <span className="ml-2 text-[var(--success-text)]">✓</span>
                  )}
                </p>
              );
            })()}
          </div>
        )}
      </div>

      <div className="form-group" role="group" aria-label={messages.expenses.splitTypeLabelText}>
        <span className="label">{messages.expenses.splitTypeLabelText}</span>
        <div className="split-type-toggle">
          {SPLIT_MODES.map(mode => (
            <button
              key={mode}
              type="button"
              onClick={() => {
                setSplitType(mode);
                setManualError('');
                setPercentError('');
                setItemizedError('');
              }}
              className={`split-type-btn ${splitType === mode ? 'active' : ''}`}
              aria-pressed={splitType === mode}
            >
              {messages.receipt.splitTabLabels[mode]}
            </button>
          ))}
        </div>
      </div>

      {!scanning && unreadableState === 'retained' && splitType !== 'itemized' && (
        <div
          className="scanner-notice flex flex-wrap items-center justify-between gap-2"
          role="status"
          aria-live="polite"
        >
          <p className="text-xs text-[var(--text-secondary)] flex-1 min-w-0">
            {messages.receipt.retainedTabHint}
          </p>
          <button
            type="button"
            onClick={() => {
              setSplitType('itemized');
              setError('');
            }}
            className="btn btn-ghost btn-sm flex-shrink-0"
          >
            {messages.receipt.retainedSwitchToItemized}
          </button>
        </div>
      )}

      {splitType !== 'itemized' && (
        <div className="form-group" role="group" aria-label={messages.expenses.splitAmongLabel}>
          <span className="label">{messages.expenses.splitAmongLabel}</span>
          <div className="flex flex-wrap gap-2">
            {participants.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => toggleParticipant(p.id)}
                className={`participant-toggle ${selectedParticipants.length === 0 || selectedParticipants.includes(p.id) ? 'active' : ''}`}
                aria-pressed={selectedParticipants.length === 0 || selectedParticipants.includes(p.id)}
              >
                {p.name}
              </button>
            ))}
          </div>
          <p className="text-xs text-[var(--muted)] mt-1">
            {messages.receipt.splitAmongHint(splitType)}
          </p>
        </div>
      )}

      {splitType === 'itemized' && (
        <ItemizedSplitEditor
          participants={participants}
          totalAmount={totalAmount}
          currency={activeCurrency}
          items={receiptItems}
          tax={receiptTax}
          taxSplitMode={taxSplitMode}
          onItemsChange={items => {
            setReceiptItems(items);
            setItemizedError('');
          }}
          onTaxChange={nextTax => {
            setReceiptTax(nextTax);
            setItemizedError('');
          }}
          onTaxSplitModeChange={mode => {
            setTaxSplitMode(mode);
            setItemizedError('');
          }}
          onTotalChange={nextTotal => {
            syncTotal(nextTotal);
            setItemizedError('');
          }}
          error={itemizedError}
        />
      )}

      {splitType === 'manual' && (
        <div className="form-group">
          <div className="flex items-center justify-between">
            <span className="label">{messages.expenses.manualAmountsLabel}</span>
            <span className={`text-xs font-mono ${isMonetaryZero(remaining) ? 'text-[var(--success-text)]' : remaining < 0 ? 'text-[var(--danger-text)]' : 'text-[var(--muted)]'}`}>
              {messages.expenses.manualRemaining(formatAmount(remaining, activeCurrency))}
            </span>
          </div>
          <div className="space-y-2">
            {splitParticipants.map(p => (
              <div key={p.id} className="flex items-center gap-2">
                <span className="w-24 text-sm truncate">{p.name}</span>
                <div className="relative flex-1">
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.01"
                    value={manualAmounts[p.id] ?? ''}
                    onChange={e => {
                      setManualAmounts(prev => ({ ...prev, [p.id]: e.target.value }));
                      setManualError('');
                    }}
                    placeholder="0.00"
                    className="input font-mono"
                    aria-label={messages.expenses.manualAmountAria(p.name)}
                  />
                </div>
              </div>
            ))}
          </div>
          {canAutoDistribute && (
            <div className="auto-distribute-bar">
              <span className="text-xs text-[var(--text-secondary)]">
                {messages.expenses.manualAutoPrompt(
                  formatAmount(remaining, activeCurrency),
                  splitParticipants.filter(p => !(parseFloat(manualAmounts[p.id] ?? '') > 0)).length
                )}
              </span>
              <button type="button" onClick={handleAutoDistribute} className="btn btn-ghost btn-sm">
                {messages.receipt.applyButton}
              </button>
            </div>
          )}
          {manualError && <p role="alert" className="text-xs text-[var(--danger-text)] mt-1">{manualError}</p>}
        </div>
      )}

      {splitType === 'percentage' && (
        <PercentageSplitEditor
          participants={splitParticipants}
          totalAmount={totalAmount}
          currency={activeCurrency}
          percentages={percentages}
          onChange={next => {
            setPercentages(next);
            setPercentError('');
          }}
          error={percentError}
        />
      )}

      <button type="submit" className="btn btn-primary w-full">
        {isEditing ? messages.expenses.saveButton : messages.expenses.addButton}
      </button>
    </form>
  );
}
