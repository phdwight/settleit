/**
 * Centralized user-facing strings.
 *
 * Structured to be ready for future i18n: keys are stable, values are either
 * plain strings or functions that accept parameters. Swap this module for a
 * locale-aware loader (e.g. `formatjs`, `i18next`) without touching call sites.
 */

import type { SplitType, TaxSplitMode, VisionProvider } from './types';
import type { ReceiptScanErrorCode } from './ReceiptScannerService';

const plural = (count: number, singular: string, pluralForm?: string) =>
  count === 1 ? singular : pluralForm ?? `${singular}s`;

const splitTypeLabels: Record<SplitType, string> = {
  equal: 'Equal',
  manual: 'Manual',
  percentage: 'Percentage',
  itemized: 'By item',
};

export const messages = {
  confirmDialog: {
    defaultConfirm: 'Delete',
    defaultCancel: 'Cancel',
  },

  app: {
    tagline: 'Split bills, not friendships.',
    closeAria: 'Close',
    unknownParticipant: 'Unknown',
  },

  nav: {
    ariaLabel: 'Primary',
    summary: 'Summary',
    expenses: 'Expenses',
    people: 'People',
    more: 'More',
  },

  theme: {
    groupAria: 'Select theme',
    light: 'Light',
    dark: 'Dark',
    highContrast: 'High Contrast',
    optionAria: (label: string) => `${label} theme`,
  },

  storage: {
    saveFailed:
      'Your latest changes could not be saved: this browser’s storage is full or unavailable. Export your events, then delete old events or receipt images to free up space.',
  },

  welcome: {
    ariaLabel: 'Welcome to Settle.It',
    headline: 'Split bills,',
    headlineEnd: 'not friendships.',
    body: 'Add who came and what was spent. Settle.It works out who owes whom.',
    cta: 'Create your first event',
    sampleNames: ['Sam', 'Alex', 'Jordan'],
    sampleShare: '$145.00',
  },
  events: {
    heading: 'Your Events',
    newEvent: 'New event',
    switchEvent: 'Switch event',
    exportEvent: 'Export this event',
    nameLabel: 'Event name',
    namePlaceholder: 'e.g. Summer Holiday',
    createButton: 'Create event',
    cardMeta: (people: number, expenses: number) =>
      `${people} ${plural(people, 'person', 'people')} · ${expenses} ${plural(expenses, 'expense')}`,
    deleteAria: (eventName: string) => `Delete event: ${eventName}`,
    importButton: 'Import event',
    importError: 'Failed to import: invalid file format.',
    emptyState: (
      <>
        No events yet. Tap the <strong>+</strong> button to create one, or import an exported event.
      </>
    ),
    deleteTitle: (eventName: string) => `Delete "${eventName}"?`,
    deleteConfirm: 'Delete event',
    deleteIntro: 'This action cannot be undone. Deleting this event will permanently remove:',
    deleteParticipantsItem: (count: number) =>
      `${count} ${plural(count, 'participant')}`,
    deleteExpensesItem: (count: number) =>
      `${count} ${plural(count, 'expense')} and any attached receipts`,
    deleteHistoryItem: 'All calculated balances and settlement history for this event',
  },

  participants: {
    heading: 'Participants',
    namePlaceholder: 'Add participant name',
    nameAria: 'Participant name',
    addAria: 'Add participant',
    addButton: 'Add',
    emptyState: 'No participants yet. Add someone to get started!',
    removeAria: (name: string) => `Remove ${name}`,
    removeDeletedPayments: (count: number) =>
      `${count} recorded ${plural(count, 'payment')} involving them will be deleted.`,
    removeTitle: (name: string) => `Remove ${name}?`,
    removeConfirm: 'Remove',
    removeIntro: (name: string) => (
      <>
        This will remove <strong>{name}</strong> from this event.
      </>
    ),
    removeDeletedExpenses: (count: number) =>
      `${count} ${plural(count, 'expense')} paid solely by them will be deleted.`,
    removeModifiedExpenses: (count: number) =>
      `${count} other ${plural(count, 'expense')} will be updated to drop their share.`,
    removeDebtsNote: 'Any debts involving this participant will be recalculated.',
    removeNoImpact: 'They have no expenses or payments recorded, so no other data will be affected.',
    removeBlockedTooltip:
      'This participant has paid for one or more expenses. Delete or reassign those expenses first.',
    removeBlockedHint:
      'Remove disabled: this participant has paid for one or more expenses. Delete or reassign those expenses first.',
    removeBlockedExclusiveItemTooltip:
      'This participant is the only person assigned to one or more receipt items. Edit or delete those expenses first.',
    removeBlockedExclusiveItemHint:
      'Remove disabled: this participant is the only person assigned to one or more receipt items. Edit or delete those expenses first.',
    removeBlockedSolePercentageTooltip:
      'This participant holds the only remaining percentage share on an expense. Edit or delete those expenses first.',
    removeBlockedSolePercentageHint:
      'Remove disabled: this participant holds the only remaining percentage share on an expense. Edit or delete those expenses first.',
  },

  expenses: {
    heading: 'Expenses',
    emptyState: 'No expenses yet.',
    addTitle: 'Add expense',
    editTitle: 'Edit expense',
    paidBy: 'Paid by',
    editAria: (description: string) => `Edit expense: ${description}`,
    removeAria: (description: string) => `Remove expense: ${description}`,
    receiptAlt: 'Receipt',
    viewReceipt: 'View receipt',
    viewReceiptPhoto: (index: number, total: number) => `View receipt photo ${index} of ${total}`,
    receiptPhotoCount: (count: number) => `${count} ${plural(count, 'photo')}`,
    receiptFullAlt: 'Receipt full view',
    closeReceiptAria: 'Close receipt',
    needParticipants: 'Add at least one participant before adding expenses.',
    descriptionLabel: 'Description',
    descriptionPlaceholder: 'e.g. Dinner at Mario\'s',
    amountLabel: 'Total Amount',
    paidByLabel: 'Paid By',
    equalizePayersPrompt: (amount: string, count: number) => (
      <>
        Split <strong className="font-mono">{amount}</strong> equally among {count}?
      </>
    ),
    payerAmountAria: (name: string) => `Amount paid by ${name}`,
    payerTotalLabel: 'Payer total:',
    payerLacking: (amount: string) => `(lacking: ${amount})`,
    splitTypeLabelText: 'Split Type',
    splitAmongLabel: 'Split Among',
    manualAmountsLabel: 'Manual Amounts',
    manualRemaining: (amount: string) => `Remaining: ${amount}`,
    manualAmountAria: (name: string) => `Amount for ${name}`,
    manualAutoPrompt: (amount: string, count: number) => (
      <>
        Split remaining <strong className="font-mono">{amount}</strong> equally among {count}{' '}
        {plural(count, 'other')}?
      </>
    ),
    saveButton: 'Save changes',
    addButton: 'Add Expense',
    errors: {
      missingDescription: 'Please enter a description.',
      invalidAmount: 'Please enter a valid amount.',
      missingPayer: 'Please select at least one payer.',
      noParticipants: 'Add participants first.',
      negativePayerAmount: 'Payer amounts cannot be negative.',
      negativeManualAmount: 'Manual amounts cannot be negative.',
    },
    removeTitle: (description: string) => `Delete "${description}"?`,
    removeConfirm: 'Delete expense',
    removeBody: (description: string, amount: string) => (
      <>
        This permanently removes <strong>{description}</strong>{' '}
        (<span style={{ fontFamily: 'monospace' }}>{amount}</span>) and updates the
        settlement summary. This action cannot be undone.
      </>
    ),
    splitTypeLabel: (type: SplitType) => splitTypeLabels[type] ?? splitTypeLabels.manual,
    itemsSummary: (count: number, tax: string) =>
      `${count} ${plural(count, 'item')} · Tax & fees: ${tax}`,
    taxLineLabel: 'Tax & fees',
    unassignedLabel: 'Unassigned',
  },

  receipt: {
    uploadLabel: 'Receipt (optional)',
    scanButton: 'Scan receipt',
    rescanButton: 'Re-scan',
    cancelScanButton: 'Cancel scan',
    removeReceiptAria: 'Remove receipt',
    removePhotoAria: (index: number, total: number) => `Remove receipt photo ${index} of ${total}`,
    photoAlt: (index: number, total: number) => `Receipt photo ${index} of ${total}`,
    takePhotoButton: 'Take photo',
    addPhotoButton: 'Add another photo',
    retakePhotoButton: 'Retake photo',
    retakeHint: 'The new photo replaces the unreadable one.',
    unreadableMultiHint:
      'To retake an unclear photo, remove it with ✕ and add it again; all photos are then scanned again.',
    cameraInputAria: 'Take a receipt photo with the camera',
    multiPhotoHint: (max: number) =>
      `Long receipt? Add up to ${max} photos from top to bottom, overlapping a little. They are scanned together as one receipt.`,
    photoLimitReached: (max: number) => `Maximum of ${max} photos reached.`,
    photosIgnored: (max: number) => `Only ${max} photos fit on one expense; the extra photos were not added.`,
    previewAlt: 'Receipt preview',
    applyButton: 'Apply',
    unknownParticipant: 'Unknown',
    splitAmongHint: (type: SplitType) =>
      type === 'equal'
        ? 'Leave all selected to split equally among everyone.'
        : 'Select everyone included in this split.',
    scanning: (providerName: string) => `Reading receipt with ${providerName}…`,
    scanCanceled: 'Receipt scan canceled.',
    scannedSummary: (itemCount: number, tax: string, total: string) =>
      `Found ${itemCount} ${plural(itemCount, 'item')}, tax ${tax}, total ${total}. Review and assign items below.`,
    mergedDuplicates: (count: number) =>
      `Merged ${count} repeated ${plural(count, 'line')} from overlapping photos.`,
    unreadableNotice:
      'No data could be extracted from this receipt. The image may be blurry, cut off, or unreadable. Choose what to do with it:',
    recaptureButton: 'Recapture',
    deleteImageButton: 'Delete image',
    deleteAllPhotosButton: 'Delete all photos',
    retainImageButton: 'Retain image',
    retainedManualNotice:
      'Image retained. Manually enter the items and prices from this receipt below.',
    retainedTabHint:
      'You retained an unreadable receipt image. Switch to By item to manually enter its items, or remove or recapture the image.',
    retainedSwitchToItemized: 'Switch to By item',
    differsFromReceipt: (scannedTotal: string) =>
      `Differs from scanned receipt total (${scannedTotal}).`,
    restoreReceiptTotal: (scannedTotal: string) => `Use ${scannedTotal}`,
    splitTabLabels: {
      equal: 'Equal',
      itemized: 'By item',
      manual: 'Amount',
      percentage: 'Percent',
    } as Record<SplitType, string>,
    itemsHeading: 'Receipt items',
    addItemButton: 'Add item',
    itemNameLabel: (index: number) => `Item ${index} name`,
    itemNamePlaceholder: 'Item name',
    itemPriceLabel: (index: number) => `Item ${index} price`,
    itemPricePlaceholder: '0.00',
    removeItemAria: (name: string) => `Remove item ${name || 'entry'}`,
    assignToLabel: 'Split between',
    assignAllButton: 'All',
    unassignedItemWarning: 'Assign at least one person',
    noItemsYet: 'No items yet. Scan a receipt above or add items manually.',
    taxLabel: 'Tax & fees',
    taxHint: 'Include VAT, service charge, tip, or fees not inside item prices.',
    taxSplitLegend: 'Tax & fees split',
    taxSplitProportional: 'Proportional',
    taxSplitProportionalHint: 'Weighted by each person’s item subtotal.',
    taxSplitEqual: 'Equal',
    taxSplitEqualHint: 'Split evenly among everyone with an assigned item.',
    reconciliationHeading: 'Receipt check',
    itemsSubtotalLabel: 'Items subtotal',
    computedVsTotalLabel: 'Items + tax',
    targetTotalLabel: 'Expense total',
    differenceLabel: 'Difference',
    matchesTotal: 'Matches expense total',
    negativeTaxWarning: 'Tax & fees cannot be negative',
    addDiffToTax: (diff: string) => `Add ${diff} to tax`,
    addDiffAsItem: (diff: string) => `Add ${diff} item`,
    addDiffAsDiscount: (diff: string) => `Add ${diff} discount`,
    updateTotalToComputed: (computed: string) => `Set total to ${computed}`,
    diffItemName: 'Unlisted charge',
    discountItemName: 'Discount',
    splitPreviewHeading: 'Split preview',
    splitPreviewTotal: (sum: string, target: string) => `Split total: ${sum} / ${target}`,
    percentagesHeading: 'Percentages',
    remainingPercent: (remaining: string) => `Remaining: ${remaining}%`,
    matchesPercent: '100% allocated',
    percentForAria: (name: string) => `Percentage for ${name}`,
    percentAutoPrompt: (remaining: string, count: number) =>
      `Split remaining ${remaining}% equally among ${count} ${plural(count, 'other')}?`,
    splitEquallyPercent: 'Split equally',
    errors: {
      unreadableUnresolved:
        'No data was extracted from the uploaded receipt. Choose Recapture, Delete image, or Retain image before saving.',
      unreadableUnresolvedMulti:
        'No data was extracted from the uploaded receipt photos. Remove an unclear photo with ✕ and add it again, or choose Delete all photos or Retain image before saving.',
      retainedRequiresItems:
        'Because you retained an unreadable receipt image, switch to By item and manually enter its items (or delete/recapture the image).',
      retainedNoItems: 'Enter the items from the retained receipt image before saving.',
      missingItemNames: 'Enter a name for each receipt item before saving.',
      imageLoadFailed: 'Failed to process receipt image.',
      noItems: 'Add at least one receipt item before saving.',
      noAssignees: 'Assign at least one item to a participant before saving.',
      negativeTax: 'Tax & fees cannot be negative. Add discounts as a negative item instead.',
      unassignedItems: (count: number) =>
        `Assign every non-zero item to at least one person (${count} unassigned ${plural(count, 'item')}).`,
      totalMismatch: (computed: string, target: string) =>
        `Items + tax (${computed}) must equal the expense total (${target}).`,
      negativePersonShare:
        'A participant’s item subtotal cannot be negative. Check any discount assignments.',
      percentMismatch: (sum: string) =>
        `Percentages total ${sum}% and must equal 100%.`,
      percentNegative: 'Percentages cannot be negative.',
      manualMismatch: (sum: string, target: string) =>
        `Manual amounts total ${sum} but expense is ${target}. They must match.`,
      payerMismatch: (sum: string, target: string) =>
        `Payer amounts total ${sum} but expense is ${target}. They must match.`,
    },
  },

  scanner: {
    menuLabel: 'Receipt scanner (AI)',
    statusConfigured: 'Configured',
    statusNotSet: 'Not set',
    sheetTitle: 'AI Receipt Scanner',
    providerLegend: 'AI Provider',
    providerNames: {
      gemini: 'Google Gemini',
      openai: 'OpenAI',
      anthropic: 'Anthropic Claude',
    } as Record<VisionProvider, string>,
    apiKeyLabel: 'API key',
    apiKeyPlaceholder: (providerName: string) => `Enter ${providerName} API key`,
    getKeyLink: (providerName: string) => `Get your ${providerName} API key`,
    getKeyLinkNewTab: '(opens in a new tab)',
    showKey: 'Show key',
    hideKey: 'Hide key',
    modelLabel: 'Model',
    modelHint: 'Leave default or enter any vision-capable model ID.',
    privacyNote:
      'Your API key is stored only in this browser (localStorage) and is never included in event exports. Uploaded receipt images are sent directly to your chosen provider.',
    saveButton: 'Save scanner settings',
    removeButton: 'Remove key',
    savedStatus: 'Scanner settings saved locally.',
    clearedStatus: 'API key removed from this device.',
    missingKeyError: 'Please enter an API key.',
    saveFailedError:
      'Scanner settings could not be saved: this browser’s storage is full or unavailable.',
    apiKeyRequiredNotice:
      'To use receipt upload and automatic scanning, enter your Google Gemini, OpenAI, or Anthropic API key.',
    setupApiKeyButton: 'Enter API key',
    inlinePrompt:
      'Enter your Google Gemini, OpenAI, or Anthropic API key below to scan this receipt and extract its total, items, and tax.',
    setupCta: 'Set up scanner',
    hideSetup: 'Hide setup',
    changeKeyCta: 'Scanner settings',
    errors: {
      noApiKey: 'Add an API key in Scanner settings to scan receipts.',
      invalidKey: 'API key was rejected. Double-check your key in Scanner settings.',
      modelNotFound: 'Configured model was not found. Update the model name in Scanner settings.',
      rateLimited: 'Rate limit or quota reached for this API key. Try again shortly.',
      networkError: 'Could not reach the AI provider. Check your connection or CORS/network settings.',
      invalidResponse: 'The AI response could not be parsed. Try again or enter items manually.',
      unreadableReceipt: 'No data could be extracted from this receipt image.',
      invalidImage: 'Could not read the uploaded image data.',
      aborted: 'Receipt scan canceled.',
      apiError: 'The AI provider returned an error. Try again or enter items manually.',
    } as Record<ReceiptScanErrorCode, string>,
  },

  more: {
    heading: 'More',
    /** The release number (semantic versioning) and, when known, when it was built. */
    version: (appVersion?: string, build?: string) =>
      [appVersion && `v${appVersion}`, build && `build ${build}`].filter(Boolean).join(' · '),
    clearButton: 'Clear all data',
    clearTitle: 'Clear all data?',
    clearConfirm: 'Clear everything',
    clearBody: (
      <p>
        This permanently deletes all events, participants, expenses, receipts, and
        saved AI scanner settings/API keys on this device. This cannot be undone.
      </p>
    ),
  },

  pwa: {
    installBannerAria: 'Install Settle.It',
    installMessage: 'Install Settle.It for fast offline access.',
    installIosMessage: 'Install Settle.It: tap Share, then "Add to Home Screen".',
    installButton: 'Install',
    dismissInstallAria: 'Dismiss install prompt',
    updateAvailable: 'A new version of Settle.It is available.',
    updateButton: 'Update',
    dismissUpdateAria: 'Dismiss update notice',
    offlineMessage:
      'Offline mode — expenses and settlements work locally; AI receipt scanning needs internet.',
    offlineScanHint: 'You are offline. Connect to the internet to scan receipts with AI.',
  },

  summary: {
    heading: 'Settlement Summary',
    resetButton: 'Reset',
    resetAria: 'Reset all data',
    noExpenses: 'No expenses to settle.',
    allSettled: 'All settled up! 🎉',
    totalSpent: 'Total Spent',
    expensesLabel: 'Expenses',
    peopleLabel: 'People',
    owes: 'owes',
    resetTitle: 'Reset this event?',
    resetConfirm: 'Reset event',
    resetBody: (participantCount: number, expenseCount: number) => (
      <>
        <p>This clears all data for the current event:</p>
        <ul>
          <li>
            {participantCount} {plural(participantCount, 'participant')} will be removed.
          </li>
          <li>
            {expenseCount} {plural(expenseCount, 'expense')} and any attached receipts
            will be deleted.
          </li>
          <li>All recorded payments and calculated balances will be cleared.</li>
        </ul>
        <p>The event itself will remain. This action cannot be undone.</p>
      </>
    ),
  },

  share: {
    button: 'Share summary',
    copied: 'Summary copied. Paste it into your group chat.',
    failed: 'This browser would not share or copy it. Select the text below and copy it yourself.',
    manualCopyLabel: 'Summary text',
    title: (eventName: string) => `${eventName}: who owes whom`,
    debtLine: (from: string, to: string, amount: string) => `${from} owes ${to} ${amount}`,
    totalSpent: (amount: string) => `Total spent: ${amount}`,
  },

  email: {
    button: 'Email each person',
    sheetTitle: 'Email each person',
    intro:
      'Opens your email app with that person\u2019s summary ready to send. Addresses are optional; they are saved with this event on this device and included if you export it.',
    addressLabel: (name: string) => `Email address for ${name}`,
    addressPlaceholder: 'Email address',
    invalidAddress: 'Enter a valid email address, or leave it empty.',
    open: 'Open email',
    openAria: (name: string) => `Open email to ${name} with their summary`,
    subject: (eventName: string) => `${eventName}: your summary`,
    greeting: (name: string) => `Hi ${name},`,
    opening: (eventName: string) => `Here is your summary for ${eventName}.`,
    share: (amount: string) => `Your share: ${amount}`,
    paid: (amount: string) => `You paid: ${amount}`,
    paymentsSent: (amount: string) => `Payments you sent: ${amount}`,
    paymentsReceived: (amount: string) => `Payments you received: ${amount}`,
    youOwe: (to: string, amount: string) => `You owe ${to} ${amount}`,
    owesYou: (from: string, amount: string) => `${from} owes you ${amount}`,
    settled: 'You are settled up.',
    nothingToSettle: 'You have nothing to pay or collect.',
  },

  settlements: {
    heading: 'Payments',
    empty: 'No payments recorded yet.',
    settleUp: 'Settle up',
    recordTitle: 'Record a payment',
    recordTitleWithCurrency: (currency: string) => `Record a payment (${currency})`,
    amountLabel: 'Amount',
    amountLabelWithCurrency: (currency: string) => `Amount (${currency})`,
    settleUpAria: (from: string, to: string, currency?: string) =>
      currency ? `Settle up (${currency}): ${from} to ${to}` : `Settle up: ${from} to ${to}`,
    deletePaymentAria: (from: string, to: string, amount?: string) =>
      amount ? `Delete payment: ${from} to ${to} (${amount})` : `Delete payment: ${from} to ${to}`,
    noteLabel: 'Note (optional)',
    notePlaceholder: 'e.g. cash, GCash',
    save: 'Record payment',
    invalidAmount: 'Enter an amount greater than zero.',
    deleteTitle: 'Delete this payment?',
    deleteConfirm: 'Delete payment',
    deleteBody: (from: string, to: string, amount: string) => (
      <>
        This removes the recorded payment of <strong>{amount}</strong> from{' '}
        {from} to {to}. Remaining balances will be recalculated.
      </>
    ),
  },

  currency: {
    fieldLabel: 'Currency',
    defaultCurrencyLabel: 'Default currency',
    noneOption: 'No currency',
    inEventGroup: 'In this event',
    commonGroup: 'Common currencies',
    customOption: 'Other currency…',
    customCodeLabel: 'Custom 3-letter currency code',
    customPlaceholder: 'e.g. AED',
    applyCustomButton: 'Use',
    cancelCustomButton: 'Cancel',
    invalidCodeError: 'Enter a 3-letter currency code (e.g. AED, CHF).',
    customCurrencyName: 'Custom currency',
    unspecifiedBadge: 'Other',
    unspecifiedName: 'No currency set',
    currencyCount: (count: number) => `${count} ${plural(count, 'currency', 'currencies')}`,
    noExpensesInCurrency: (label: string) => `No expenses in ${label}.`,
  },

  personBreakdown: {
    heading: 'Items by person',
    expandAll: 'Expand all',
    collapseAll: 'Collapse all',
    itemCount: (count: number) => `${count} ${plural(count, 'item')}`,
    expenseCount: (count: number) => `${count} ${plural(count, 'expense')}`,
    noItems: 'No items',
    emptyPerson: 'No items assigned to this person yet.',
    unnamedItem: 'Unnamed item',
    sharedItemMeta: (ways: number, fullAmount: string) =>
      `Split ${ways} ways · ${fullAmount}`,
    equalExpenseMeta: (ways: number, fullAmount: string) =>
      ways > 1 ? `Equal · ${ways} ways · ${fullAmount}` : 'Equal split',
    manualExpenseMeta: (fullAmount?: string) =>
      fullAmount ? `Manual share · ${fullAmount}` : 'Manual share',
    percentageExpenseMeta: (percent: string, fullAmount: string) =>
      `${percent}% · ${fullAmount}`,
    itemizedFallbackMeta: (fullAmount?: string) =>
      fullAmount ? `Itemized share · ${fullAmount}` : 'Itemized share',
    taxMeta: (mode: TaxSplitMode) =>
      mode === 'equal' ? 'Tax & fees (Equal)' : 'Tax & fees (Proportional)',
    adjustmentLabel: 'Split adjustment',
    totalShareLabel: 'Total share',
    paidLabel: 'Paid on expenses',
    settlementsPaidLabel: 'Payments sent',
    settlementsReceivedLabel: 'Payments received',
    balanceLabel: 'Remaining balance',
    owesStatus: (amount: string) => `Owes ${amount}`,
    owedStatus: (amount: string) => `Owed ${amount}`,
    settledStatus: 'Settled',
  },
} as const;
