# Settleit

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react)](https://react.dev/)
[![PWA](https://img.shields.io/badge/PWA-offline--ready-5a0fc8)](https://web.dev/progressive-web-apps/)

A privacy-first, offline-capable expense splitter built with Next.js. Track
who paid for what across shared events — trips, dinners, household bills —
including **multiple currencies per event** with strictly separated summaries,
and get back the **minimum practical set of settlement transactions** needed to
clear everyone's debts ("Alex owes Sam $12").

Everything runs in the browser: there is **no account, no server, and no
telemetry**. Your data lives in `localStorage` on your device, and the app
works offline as an installable PWA.

**▶ [Live demo](https://phdwight.github.io/settleit/)** — open on a phone and
"Add to Home Screen" to install it.

## Contents

- [Screenshots](#screenshots)
- [Features](#features)
- [Use cases](#use-cases)
- [How it works](#how-it-works)
- [Architecture](#architecture)
  - [System & layered architecture](#system--layered-architecture)
  - [Domain data model](#domain-data-model)
  - [Receipt scan, splitting & settlement flow](#receipt-scan-splitting--settlement-flow)
  - [PWA offline & service worker lifecycle](#pwa-offline--service-worker-lifecycle)
- [Architectural decisions](#architectural-decisions)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Scripts](#scripts)
- [Project structure](#project-structure)
- [Confirmations for destructive actions](#confirmations-for-destructive-actions)
- [Internationalization](#internationalization)
- [Testing](#testing)
- [Data & privacy](#data--privacy)
- [Deployment](#deployment)
- [Known limitations & roadmap](#known-limitations--roadmap)
- [Contributing](#contributing)
- [License](#license)

## Screenshots

| Events | Add expense | Debt summary | Settle up |
| --- | --- | --- | --- |
| ![Events list](docs/screenshots/events.png) | ![Add expense](docs/screenshots/add-expense.png) | ![Debt summary](docs/screenshots/summary.png) | ![Recording a settlement](docs/screenshots/settle.png) |

## Features

- **Welcome banner** — the empty **Your Events** screen opens with a brand
  panel ([`WelcomeBanner`](src/components/WelcomeBanner.tsx)): a pie that
  splits into three equal shares, the tagline, and a **Create your first
  event** button. On that first-run screen it is the one create action: the
  fixed **+** bar is left out so it cannot cover it. The banner appears only
  after saved data has been read, so it never flashes for returning users. The
  animation runs once, ends within five seconds, and is skipped when the
  device asks for reduced motion.
- **Multiple events** — keep trips, dinners, and household bills separate, each
  with its own participants, expenses, recorded settlements, and default
  currency (defaults to `PHP` in [`NewEventForm`](src/components/NewEventForm.tsx);
  optional on stored/imported `Event` records).
- **Multi-currency events with separate summaries** — pick from 19 common
  ISO 4217 presets led by `PHP` and `USD` or enter any custom 3-letter currency
  code via [`CurrencySelect`](src/components/CurrencySelect.tsx). When an event
  uses two or more currencies, **Summary** renders a dedicated card per
  currency with its own totals bar, simplified debts, currency-scoped
  settlements, and embedded per-person breakdown — never mixing or netting
  currencies together. Existing untagged legacy records remain supported.
- **Multi-payer expenses** — a single expense can be paid by several people,
  each contributing their own amount (`paidBy: PayerDetail[]`).
- **Flexible splitting (4 modes)** — divide an expense equally (`equal`), by
  receipt line item (`itemized`, with `proportional` or `equal` tax splitting),
  by per-person amounts (`manual`, validated against the total inside
  [`ExpenseForm`](src/components/ExpenseForm.tsx)), or by percentage
  (`percentage`) — reconciling rounded splits to the exact cent.
- **Per-person itemized breakdown** — collapsible **Items by person** view
  ([`PersonItemBreakdown`](src/components/PersonItemBreakdown.tsx) backed by
  [`buildPersonBreakdowns`](src/lib/personBreakdown.ts)) shows each person's
  assigned items, tax share, explicit rounding adjustment (when needed), and
  paid / owed / settlement reconciliation. Rendered standalone for
  single-currency events and embedded inside each currency card for
  multi-currency events.
- **AI receipt scanning (BYOK)** — upload a receipt and use your own **Google
  Gemini** (default `gemini-3.8-flash`), **OpenAI** (default `gpt-4o-mini`), or
  **Anthropic Claude** (default `claude-opus-5-6`) API key via [`ReceiptScannerService`](src/lib/ReceiptScannerService.ts) to
  extract the merchant, line items, tax, total, and currency directly from the
  browser. Shows an up-front API key setup notice when unconfigured. If a scan
  returns unreadable or invalid data, the user must choose **Recapture**,
  **Delete image**, or **Retain image** (which keeps the image, switches to
  `itemized`, and requires at least one non-blank/non-zero item with names on
  every non-zero item before saving).
- **Debt simplification** — computes each participant's net balance per
  currency and runs a greedy simplifier
  ([`DebtSimplifier.simplifyByCurrency`](src/lib/DebtSimplifier.ts)) to emit a
  compact list of settlement transactions.
- **Separate recorded settlements** — tap **Settle up** on a debt row in
  [`DebtSummary`](src/components/DebtSummary.tsx) to log a full or partial
  `Payment`. Settlements net against outstanding balances without inflating
  **Total Spent**.
- **Share summary** — one button on the Summary tab turns the outstanding
  debts into plain text ("Sam owes Alex $55.00", one block per currency;
  [`summaryShare`](src/lib/summaryShare.ts)) and opens the device's share
  sheet, or copies the text to the clipboard where the browser has none (and
  shows it for copying by hand if the clipboard is blocked too). Nothing
  leaves the device until you pick an app to send it with.
- **Email each person** — a sheet on the Summary tab lists every participant
  with an optional email address and an **Open email** link. The link is a
  plain `mailto:` ([`personEmail`](src/lib/personEmail.ts)) that opens the
  device's mail app with that person's own summary filled in (share, amount
  paid, payments, and what they owe or are owed, per currency); you review it
  and press send. Without an address the draft opens with an empty "To".
- **Receipt attachments** — take a photo with the camera ("Take photo") or pick
  one from the library. A long receipt can be captured as up to five photos,
  top to bottom, which are scanned together as one receipt; a line repeated by
  overlapping photos is merged into one item. Uploads are
  downscaled twice: `800px / 0.6` JPEG/data URL for `localStorage` storage and
  JSON export, and `1600px / 0.85` in memory for OCR/vision clarity.
- **Export / import** — back up or share an event as a self-contained JSON file
  via [`EventExportService`](src/lib/EventExportService.ts) (which sanitizes
  currencies, participant email addresses and `receiptBreakdown` data on
  import). Import is available both
  on the **Your Events** screen (even before creating an event) and under
  **More**.
- **Offline-first PWA** — [`public/sw.js`](public/sw.js) (`settleit-v17`)
  precaches the app shell and hashed `/_next/static/` bundles for offline
  launch, [`ServiceWorkerRegistration`](src/components/ServiceWorkerRegistration.tsx)
  prompts cleanly on updates via `SKIP_WAITING`,
  [`OfflineBanner`](src/components/OfflineBanner.tsx) tracks connectivity, and
  [`InstallPrompt`](src/components/InstallPrompt.tsx) supports
  `beforeinstallprompt` plus iOS Safari Add-to-Home-Screen guidance.
- **Light, dark, and high-contrast themes** —
  [`ThemeContext`](src/contexts/ThemeContext.tsx) and
  [`ThemeToggle`](src/components/ThemeToggle.tsx) switch between `light`,
  `dark`, and `high-contrast`, auto-detecting `prefers-color-scheme: dark` on
  first load when no preference is saved and syncing `<meta name="theme-color">`.
- **Safe destructive actions & removal guards** — every destructive flow uses
  [`ConfirmDialog`](src/components/ConfirmDialog.tsx), and
  [`participantGuards`](src/lib/participantGuards.ts) blocks removing anyone
  who paid an expense, exclusively owns a non-zero itemized line item (or would
  leave zero assignees across an itemized receipt), or holds the sole remaining
  percentage share.

## Use cases

- **Group trips** — hotels, flights, and meals paid by different people,
  including trips spanning multiple currencies (e.g., `PHP` and `USD`).
- **Shared dinners / nights out** — scan an itemized receipt, assign line items
  and tax per person, and split to the exact cent.
- **Households / roommates** — recurring groceries, utilities, and rent shares.
- **Events** — parties or group gifts where several people chip in.

Anywhere a group needs to answer "who owes whom, and how little money has to
change hands to settle it?"

## How it works

1. **Create an event** (defaulting to `PHP` in `NewEventForm`, changeable to
   any preset or custom 3-letter ISO currency) and add its **participants**.
2. **Log expenses** with a currency, one or more payers, and one of four split
   modes (`equal`, `itemized`, `manual`, or `percentage`), optionally uploading
   a receipt to extract merchant, items, tax, total, and currency via Gemini,
   OpenAI or Anthropic.
3. The app groups expenses and recorded settlements by currency (without
   cross-currency summing or conversion), computes each participant's **net
   balance** (paid − owed + settlements sent − settlements received), and runs
   a greedy **debt simplifier** per currency.
4. All state is persisted to `localStorage` on every change after initial
   hydration; export an event to JSON at any time for backup or sharing.

The debt simplifier is deterministic and fast — not the (NP-hard) globally
optimal minimum, but typically optimal for realistic group sizes.

## Architecture

Settleit is a client-only static Next.js SPA organized into strict layers:
thin `'use client'` UI components, a single exported reducer + Context store
for event state (paired with `useSyncExternalStore` for browser-owned external
state), and pure framework-free domain modules under `src/lib/`.

### System & layered architecture

```mermaid
flowchart TB
  subgraph UI["UI Layer (src/app & src/components, 'use client')"]
    Shell["layout.tsx & page.tsx (Header, OfflineBanner, InstallPrompt, BottomNav, Sheet)"]
    Events["EventManager & NewEventForm"]
    People["ParticipantManager"]
    Expenses["ExpenseForm (ItemizedSplitEditor, PercentageSplitEditor, CurrencySelect, ScannerSettingsForm) & ExpenseList"]
    Summary["DebtSummary & PersonItemBreakdown"]
    Shared["MoreMenu, ConfirmDialog, ThemeToggle, ServiceWorkerRegistration"]
  end

  subgraph State["State & External Store Layer (src/contexts & src/hooks)"]
    AppCtx["AppContext (exported reducer + useReducer, initialized guard)"]
    ThemeCtx["ThemeContext (light / dark / high-contrast)"]
    Hooks["useOnlineStatus & useScannerConfig (useSyncExternalStore)"]
  end

  subgraph Domain["Pure Domain & Service Layer (src/lib)"]
    SplitCalc["SplitCalculator + Equal / Manual / Percentage / Itemized Strategies"]
    Debt["DebtSimplifier (simplifyByCurrency)"]
    Breakdown["personBreakdown (buildPersonBreakdowns)"]
    MoneyCurr["money (roundCents, distributeByWeights) & currency (ISO 4217 helpers)"]
    Guards["receiptValidation & participantGuards"]
    Copy["messages.tsx (centralized copy + plural helper)"]
    Services["StorageService, EventExportService, ReceiptScannerService, scannerSettings, generateId"]
  end

  subgraph Platform["Browser Runtime, Storage & External APIs"]
    LS["localStorage: settleit_state, settleit_scanner_config, settleit_theme, settleit_install_dismissed"]
    SW["public/sw.js (settleit-v17) & Cache Storage"]
    AI["HTTPS BYOK: Google Gemini, OpenAI & Anthropic APIs"]
  end

  Shell --> Events
  Shell --> People
  Shell --> Expenses
  Shell --> Summary
  Shell --> Shared

  Events --> AppCtx
  People --> AppCtx
  Expenses --> AppCtx
  Summary --> AppCtx
  Shared --> AppCtx
  Shared --> ThemeCtx
  Shell --> Hooks
  Expenses --> Hooks
  Shared --> Hooks

  AppCtx --> SplitCalc
  AppCtx --> Debt
  AppCtx --> Guards
  AppCtx --> MoneyCurr
  AppCtx --> Services
  Summary --> Breakdown
  Expenses --> Guards
  Expenses --> Services
  UI --> Copy

  Services --> LS
  ThemeCtx --> LS
  Shell --> LS
  Shared --> SW
  Services --> AI
```

### Domain data model

All types live in [`src/lib/types.ts`](src/lib/types.ts). Solid stored entities
live in `localStorage` under `settleit_state`; `CurrencySummaryGroup` and `Debt`
are derived at runtime by `DebtSimplifier.simplifyByCurrency`.

```mermaid
erDiagram
  AppState ||--o{ Event : contains
  Event ||--o{ User : has_participants
  Event ||--o{ Expense : records
  Event ||--o{ Payment : settles
  Expense ||--|{ PayerDetail : paid_by
  Expense ||--o{ SplitDetail : precomputed_splits
  Expense ||--o| ReceiptBreakdown : optional_breakdown
  ReceiptBreakdown ||--o{ ReceiptItem : line_items
  Event ||..o{ CurrencySummaryGroup : derives_per_currency
  CurrencySummaryGroup ||..o{ Debt : emits

  AppState {
    string activeEventId "nullable"
  }
  Event {
    string id
    string name
    string defaultCurrency "optional ISO 4217"
    number createdAt
  }
  User {
    string id
    string name
    string email "optional"
  }
  Expense {
    string id
    string description
    number amount
    string currency "optional ISO 4217"
    string splitType "equal|manual|percentage|itemized"
    Record splitPercentages "optional userId->pct map"
    string receiptImage "optional base64 data URL (first photo)"
    string[] moreReceiptImages "optional further photos of a long receipt"
    number createdAt
  }
  PayerDetail {
    string userId
    number amount
  }
  SplitDetail {
    string userId
    number amount
  }
  ReceiptBreakdown {
    number tax
    string taxSplitMode "proportional|equal"
    number receiptTotal
    number scannedTotal "optional"
  }
  ReceiptItem {
    string id
    string name
    number amount "negative allowed for discounts"
    string_array assignedTo
  }
  Payment {
    string id
    string from "userId"
    string to "userId"
    number amount
    string currency "optional ISO 4217"
    string note "optional"
    number createdAt
  }
  CurrencySummaryGroup {
    string currencyKey "ISO code or empty string"
    string currency "optional ISO 4217"
    array expenses "filtered Expense subset"
    array payments "filtered Payment subset"
    number totalSpent
  }
  Debt {
    string from "userId"
    string to "userId"
    number amount
    string currency "optional ISO 4217"
  }
```

### Receipt scan, splitting & settlement flow

```mermaid
sequenceDiagram
  actor U as User
  participant F as ExpenseForm
  participant S as ReceiptScannerService
  participant API as Gemini, OpenAI or Anthropic API
  participant V as receiptValidation
  participant C as AppContext + SplitCalculator
  participant ST as StorageService
  participant D as DebtSimplifier
  participant P as PersonItemBreakdown

  U->>F: Upload receipt image
  F->>F: Downscale twice (800px/0.6 stored, 1600px/0.85 scan)
  alt Scanner key configured & online
    F->>S: scan(highResDataUrl, config, signal)
    S->>API: POST structured JSON schema request
    alt Readable receipt JSON
      API-->>S: merchant, items, tax, total, currency
      S-->>F: normalizeParsedReceipt (VAT-inclusive tax guard)
      F->>F: Populate items/tax, currency (if present), total (if > 0), itemized (if items > 0)
    else Unreadable or invalid response
      API-->>S: empty/zero/invalid payload
      S-->>F: ReceiptScanError (unreadableReceipt | invalidResponse)
      F-->>U: Require choice (Recapture, Delete image, or Retain image)
      Note over U,F: Retaining forces itemized mode, >=1 non-blank/non-zero item, and names on non-zero items
    end
  else Scanner key configured & offline
    F-->>U: Keep image & show offline notice (no scan call)
  else No API key saved
    F-->>U: Show API key setup notice & inline ScannerSettingsForm
  end

  U->>F: Assign items/splits & submit
  F->>F: Validate payer & manual totals (isMonetaryZero)
  F->>V: Validate itemized / percentage splits
  F->>C: addExpense or updateExpense
  C->>C: SplitCalculator computes equal/percentage/itemized splits (manual rounded to cents)
  C->>ST: Persist AppState to localStorage (settleit_state)
  C->>D: simplifyByCurrency(expenses, participants, payments, defaultCurrency)
  D-->>C: CurrencySummaryGroup[]
  C-->>U: Render per-currency DebtSummary
  P->>P: buildPersonBreakdowns(participants, scopedExpenses, scopedPayments) (useMemo)
  U->>P: Expand Items by person
```

### PWA offline & service worker lifecycle

```mermaid
flowchart LR
  subgraph Install["Install & Update (public/sw.js: settleit-v17)"]
    I1["Register sw.js with scope ${basePath}/"] --> I2["Best-effort CORE_ASSETS (allSettled); required ./ & scope"]
    I2 --> I3["extractAppAssetUrls scrapes /_next/static/*"]
    I3 --> I4{"Existing active SW?"}
    I4 -- No --> I5["First install: skipWaiting() immediately"]
    I5 --> I9
    I4 -- Yes --> I6["Wait in installed state"]
    I6 --> I7["ServiceWorkerRegistration shows update banner"]
    I7 --> I8["User clicks Update: postMessage SKIP_WAITING"]
    I8 --> I9["activate deletes old caches & claims clients"]
    I9 --> I10["controllerchange reloads once (updates only)"]
  end

  subgraph Fetch["Fetch Routing (same-origin GET only)"]
    F1["Incoming GET request"] --> F2{"Same origin?"}
    F2 -- No --> F3["Pass through (Gemini / OpenAI / Anthropic APIs)"]
    F2 -- Yes --> F4{"Request kind?"}
    F4 -- "mode: navigate" --> F5["Network-first, update cache; fallback: request, ./, scope, error"]
    F4 -- "/_next/static/*" --> F6["Cache-first for immutable hashed bundles"]
    F4 -- "Other assets" --> F7["Network-first with cache fallback"]
  end
```

## Architectural decisions

Each decision below reflects what is implemented in the current codebase.

| ADR | Decision | Implementation & Rationale | Trade-off |
| --- | --- | --- | --- |
| **ADR-01** | Static export SPA (`output: 'export'`) with `localStorage` persistence | [`next.config.ts`](next.config.ts) exports static files to `./out` with GitHub Actions-scoped `basePath: '/settleit'`, LAN `allowedDevOrigins`, and colon-free `NEXT_PUBLIC_BUILD_VERSION`. [`StorageService`](src/lib/StorageService.ts) persists `AppState` to `localStorage` (`settleit_state`), migrates legacy pre-events data (`{ participants, expenses }`) with `payments: []`, and reports a failed write (quota exceeded) so the app can show a warning banner. | Zero backend cost, instant offline startup, and complete device-local privacy; no cross-device sync and bounded by browser `localStorage` quotas. |
| **ADR-02** | Single exported `useReducer` store + `useSyncExternalStore` for browser state | All event mutations flow through one exported `reducer` in [`src/contexts/AppContext.tsx`](src/contexts/AppContext.tsx) (imported directly by [`test/contexts/AppContext.test.ts`](test/contexts/AppContext.test.ts)). Persistence waits for an `initialized` hydration flag so initial mount never overwrites stored data; the same flag is exposed to components so first-run UI (the welcome banner) waits for stored data too. Browser-external state uses `useSyncExternalStore` in [`useOnlineStatus`](src/hooks/useOnlineStatus.ts), [`useScannerConfig`](src/hooks/useScannerConfig.ts), and [`InstallPrompt`](src/components/InstallPrompt.tsx). | Single source of truth with zero extra state libraries and SSR-safe hydration; derived summaries recompute inside `useMemo`. |
| **ADR-03** | Pure `src/lib/` layering, Dependency Inversion & Strategy pattern | Domain code in `src/lib/` has no React imports. Service boundaries (`SplitStrategy`, `IStorageService`, `IReceiptScanner`) live in [`src/lib/types.ts`](src/lib/types.ts). [`SplitCalculator`](src/lib/SplitCalculator.ts) registers `EqualSplitStrategy`, `ManualSplitStrategy`, `PercentageSplitStrategy`, and `ItemizedSplitStrategy` in a `Map` so new split modes plug in without modifying existing switch branches. | Easy unit testing under `jsdom` and clean extensibility (OCP/DIP); slightly more boilerplate for small single-implementation services. |
| **ADR-04** | Cent-precision money helpers & exact-sum reconciliation | [`src/lib/money.ts`](src/lib/money.ts) defines `MONEY_EPSILON = 0.005`, `roundCents`, `isMonetaryZero`, and `distributeByWeights` (largest-remainder / Hamilton cent allocation) used by percentage and itemized strategies. [`EqualSplitStrategy`](src/lib/strategies/EqualSplitStrategy.ts) uses the same allocation with equal weights, so leftover cents go one each to the earliest participants. In [`personBreakdown.ts`](src/lib/personBreakdown.ts), `reconcileLineCents` absorbs rounding only across fractional lines, keeping solo integer-cent items untouched and surfacing any irreducible delta as an explicit `'adjustment'` line. | Split amounts and itemized breakdowns always sum exactly to the expense total; equal shares never differ by more than `$0.01`. |
| **ADR-05** | Strict per-currency isolation with no FX conversion | [`src/lib/currency.ts`](src/lib/currency.ts) normalizes 3-letter ISO 4217 codes (19 presets plus custom codes) and orders currencies deterministically via `getEventCurrencyKeys`: event `defaultCurrency` first (if used), secondary ISO codes by first appearance across expenses and payments, and untagged `UNSPECIFIED_CURRENCY` (`''`) last. [`DebtSimplifier.simplifyByCurrency`](src/lib/DebtSimplifier.ts) partitions expenses and payments by currency key before balancing, and [`DebtSummary`](src/components/DebtSummary.tsx) renders one isolated card per currency (each embedding a `useId()`-scoped [`PersonItemBreakdown`](src/components/PersonItemBreakdown.tsx)). | Zero silent FX errors or distorted totals, and 100% backwards compatibility for legacy untagged records (`currency: undefined`); users settle each currency separately rather than converting across rates. |
| **ADR-06** | Precomputed splits, separate `Payment` settlements & participant guards | `Expense.paidBy` is an array (`PayerDetail[]`) to support multi-payer bills while preserving legacy single-payer string handling in `DebtSimplifier`, `ExpenseList`, `participantGuards`, and `personBreakdown`. Settlements are stored in `Event.payments` separately from `expenses` so logging a payback reduces debt without inflating **Total Spent**. [`participantGuards.ts`](src/lib/participantGuards.ts) blocks removing anyone with reason `'payer'`, `'exclusiveItem'`, or `'solePercentage'`; removing a shared member drops their payments and recalculates/renormalizes affected equal, percentage (via `distributeByWeights(100, ...)`), and itemized splits inside the reducer. | Fast live balance calculation and intact expense invariants; editing history requires keeping precomputed `splits` and `receiptBreakdown` synchronized in the reducer. |
| **ADR-07** | BYOK direct-to-provider AI receipt scanning & unreadable recovery | [`ReceiptScannerService`](src/lib/ReceiptScannerService.ts) posts directly from the browser using structured JSON schemas to Gemini (`default: gemini-3.8-flash`), OpenAI (`default: gpt-4o-mini`) or Anthropic (`default: claude-opus-5-6`). API keys stay isolated in `settleit_scanner_config` (never exported in event JSON). [`ExpenseForm`](src/components/ExpenseForm.tsx) downscales uploads twice (`800px / 0.6` stored as base64, `1600px / 0.85` for scanning), strips duplicate VAT when line items already sum to the printed grand total, and enforces an explicit choice (**Recapture**, **Delete image**, or **Retain image**) when no readable receipt data is returned. | No proxy server or developer API cost, and clear error recovery instead of silent garbage data; scanning requires internet access and a user-supplied key, and base64 images increase `localStorage` usage. |
| **ADR-08** | Hand-written service worker with user-confirmed updates | [`public/sw.js`](public/sw.js) (`CACHE_NAME = 'settleit-v17'`) avoids Workbox/Next.js plugin friction under `output: 'export'` and GitHub Pages' dynamic `/settleit` `basePath`. It dynamically scrapes `/_next/static/` URLs from `./`, activates immediately only on first install, checks for updates on `visibilitychange` in [`ServiceWorkerRegistration`](src/components/ServiceWorkerRegistration.tsx), and waits for explicit user confirmation (`SKIP_WAITING`) before claiming clients and reloading once. Cross-origin API calls pass straight through to the network. | Predictable offline launches with no mid-form reloads during active editing; `CACHE_NAME` must be bumped manually whenever app-shell assets change. |
| **ADR-09** | Mobile-first bottom-tab shell, theme tokens & centralized copy | [`page.tsx`](src/app/page.tsx) switches between [`EventManager`](src/components/EventManager.tsx) and the active event's 4-tab [`BottomNav`](src/components/BottomNav.tsx) (**Summary**, **Expenses**, **People**, **More**) plus a bottom [`Sheet`](src/components/Sheet.tsx) for add/edit forms (where `Escape` inside [`CurrencySelect`](src/components/CurrencySelect.tsx)'s custom code input stops propagation so it closes only the inline editor, not the sheet). [`ThemeContext`](src/contexts/ThemeContext.tsx) supports `light`, `dark`, and `high-contrast`, and [`globals.css`](src/app/globals.css) uses explicit theme-scoped `rgba()` tokens where needed (e.g. `--totals-bar-bg`, `--danger-hover-bg`) instead of `color-mix()` to avoid LightningCSS emitting low-contrast fallbacks. Newer UI copy routes through [`src/lib/messages.tsx`](src/lib/messages.tsx) (plain strings/JSX for static copy and functions for dynamic copy). | Consistent mobile UX, resilient contrast across themes/engines, and a clear path to future localization; no URL sub-routes or deep links per event/tab. |

## Tech stack

- **[Next.js 16](https://nextjs.org/)** (App Router, `output: 'export'`) with Turbopack builds.
- **[React 19](https://react.dev/)** with TypeScript 6.
- **[Tailwind CSS v4](https://tailwindcss.com/)** and CSS custom properties across `light`, `dark`, and `high-contrast` themes.
- **State**: single exported `useReducer` + React Context store ([`AppContext`](src/contexts/AppContext.tsx)), [`ThemeContext`](src/contexts/ThemeContext.tsx), and `useSyncExternalStore` hooks.
- **Persistence**: browser `localStorage` (4 dedicated keys; automatic migration of legacy pre-events state).
- **PWA**: hand-written service worker ([`public/sw.js`](public/sw.js)) and web manifest ([`public/manifest.json`](public/manifest.json)).
- **Testing**: [Jest](https://jestjs.io/) 30 + ts-jest with `jsdom` and [Testing Library](https://testing-library.com/).
- **Tooling**: ESLint 9 (flat config) and `tsc --noEmit`.
- **Hosting**: deployed to GitHub Pages via GitHub Actions.

## Getting started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Running on a different port

The dev server defaults to port `3000`. To use another port, pass the flag
through to `next dev` (the `--` forwards it) or set the `PORT` env var:

```bash
npm run dev -- -p 4000      # one-off, then open http://localhost:4000
PORT=4000 npm run dev       # same, via environment variable
```

To test the dev server from a phone on the same LAN, see
[`allowedDevOrigins`](next.config.ts) and
[lessons/dev-lan-testing-allowed-origins.md](lessons/dev-lan-testing-allowed-origins.md)
(Next.js 16 blocks cross-origin dev hydration chunks by default).

### Previewing the production build

`npm run dev` does not run the service worker or static export the way
production does. Because `next.config.ts` sets `output: 'export'`, `next start`
is unavailable — serve `./out` with a static server instead:

```bash
npm run build         # static export to ./out (output: 'export')
npx serve@latest out  # serve the exported static app locally
```

The `/settleit` base path is only applied when `GITHUB_ACTIONS === 'true'`, so a
local build still serves from `/`.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js dev server |
| `npm run build` | Production build (static export to `./out`) |
| `npm start` | Defined in `package.json`, but unsupported with `output: 'export'` (use `npx serve@latest out`) |
| `npm run lint` | Lint with ESLint (flat config) |
| `npm test` | Run the Jest test suite |
| `npx jest --coverage` | Run tests with a coverage report |
| `npx tsc --noEmit` | Run strict TypeScript type-checking |
| `node --check public/sw.js` | Syntax-check the hand-written service worker |

## Project structure

```
.github/workflows/
  deploy.yml                GitHub Pages build + deploy workflow
docs/screenshots/           README screenshots (events, add-expense, summary, settle)
lessons/                    Durable repo-specific engineering lessons
public/
  icons/                    icon-192.png, icon-512.png, icon-maskable-192.png, icon-maskable-512.png, apple-touch-icon.png
  manifest.json             PWA manifest (standalone, any + maskable icons, relative scope)
  sw.js                     Service worker (settleit-v17: precache + SKIP_WAITING updates)
  (unused starter SVGs: file.svg, globe.svg, next.svg, vercel.svg, window.svg)
src/
  app/
    favicon.ico             App favicon
    globals.css             Design system tokens (light, dark, high-contrast) and layout CSS
    layout.tsx              Root layout (metadata, viewport, providers, SW/PWA chrome)
    page.tsx                SPA shell: EventManager or active event 4-tab view + Sheet
  components/
    BottomNav.tsx           4-tab bottom navigation bar + center FAB
    ConfirmDialog.tsx       Reusable accessible confirmation modal
    CurrencySelect.tsx      ISO 4217 currency select with custom 3-letter code input
    DebtSummary.tsx         Single- or multi-currency summary cards, debts, settlements, Share summary & Email each person
    EventManager.tsx        Event list, delete, and import entry point (welcome banner when empty)
    ExpenseForm.tsx         Add/edit expense (receipt scan, multi-payer, currency, 4 split modes)
    ExpenseList.tsx         Expense list with receipt preview and itemized dropdown
    Header.tsx              Top app bar with brand mark and ThemeToggle
    InstallPrompt.tsx       beforeinstallprompt & iOS Safari A2HS banner
    ItemizedSplitEditor.tsx Line-item editor, tax split mode, live reconciliation & preview
    MoreMenu.tsx            New/switch event, scanner settings, export/import, clear all data
    NewEventForm.tsx        Create event with default currency (defaults to PHP; optional on stored/imported Event)
    OfflineBanner.tsx       Offline status bar backed by useOnlineStatus
    ParticipantManager.tsx  Add/remove participants with removal guards
    PercentageSplitEditor.tsx Percentage inputs with cent-exact live preview
    SaveErrorBanner.tsx     Warning shown when a change could not be saved to localStorage
    PersonEmailList.tsx     "Email each person" sheet: optional address + mailto link per participant
    PersonItemBreakdown.tsx Collapsible per-person itemized expense & balance breakdown
    ScannerSettingsForm.tsx BYOK Gemini/OpenAI/Anthropic API key and model configuration
    ServiceWorkerRegistration.tsx SW registration, visibility update checks, update banner
    Sheet.tsx               Modal bottom sheet for event and expense forms
    ThemeToggle.tsx         Light / dark / high-contrast toggle group
    WelcomeBanner.tsx       First-run brand panel with the splitting pie and "Create your first event"
    icons.tsx               Inline SVG icons
  contexts/
    AppContext.tsx          Exported reducer + AppProvider + useApp()
    ThemeContext.tsx        Theme state, prefers-color-scheme init, theme-color meta sync
  hooks/
    useOnlineStatus.ts      SSR-safe navigator.onLine subscription
    useScannerConfig.ts     SSR-safe scanner config subscription
  lib/
    DebtSimplifier.ts       Per-currency net balances & greedy debt settlement
    EventExportService.ts   Self-contained JSON export/import with sanitization
    ReceiptScannerService.ts BYOK Gemini, OpenAI & Anthropic REST client + receipt normalization
    SplitCalculator.ts      SplitStrategy registry and dispatcher
    StorageService.ts       SSR-safe localStorage adapter + legacy pre-events migration
    currency.ts             ISO normalization, formatting, and event currency ordering
    focus.ts                restoreFocus(): hand focus back to a dialog's opener, or to the page when it is gone
    generateId.ts           crypto.randomUUID() with crypto.getRandomValues() fallback
    messages.tsx            Centralized user-facing copy + plural() helper
    money.ts                MONEY_EPSILON, roundCents, isMonetaryZero, distributeByWeights
    participantGuards.ts    Participant removal guards (payer, exclusiveItem, solePercentage)
    personBreakdown.ts      Per-person itemized breakdown with exact cent reconciliation
    personEmail.ts          Per-person summary text, email validation and mailto link builder
    receiptImages.ts        Receipt photo list helper and the five-photo limit
    receiptValidation.ts    Pure validators for itemized receipts and percentage splits
    scannerSettings.ts      localStorage persistence/snapshots (settleit_scanner_config)
    summaryShare.ts         Plain-text "who owes whom" + share sheet with clipboard fallback
    types.ts                Shared domain types & DIP interfaces
    strategies/
      EqualSplitStrategy.ts
      ItemizedSplitStrategy.ts
      ManualSplitStrategy.ts
      PercentageSplitStrategy.ts
test/                       Jest test suites mirroring src/
```

## Confirmations for destructive actions

Every destructive action opens [`ConfirmDialog`](src/components/ConfirmDialog.tsx)
(`role="dialog"`, `aria-modal="true"`, autofocuses the confirm button, closes on
`Escape` or overlay click; on close, focus returns to the control that opened
it, or to the page's main region when that control was just deleted):

- **Delete event** ([`EventManager`](src/components/EventManager.tsx)) —
  confirms event deletion with affected counts.
- **Remove participant** ([`ParticipantManager`](src/components/ParticipantManager.tsx)) —
  blocked upfront when [`getParticipantBlockReason`](src/lib/participantGuards.ts)
  returns `'payer'`, `'exclusiveItem'` (exclusive non-zero item or removing
  would leave zero assignees across an itemized receipt), or
  `'solePercentage'`; otherwise shows how many expenses will be rewritten and
  how debts update.
- **Delete expense** ([`ExpenseList`](src/components/ExpenseList.tsx)) —
  confirms removing the named expense and its formatted amount.
- **Reset event** ([`DebtSummary`](src/components/DebtSummary.tsx)) — warns
  before clearing all participants, expenses, and payments in the active event.
- **Delete recorded payment** ([`DebtSummary`](src/components/DebtSummary.tsx)) —
  confirms removing the specific settlement and formatted currency amount.
- **Clear all data** ([`MoreMenu`](src/components/MoreMenu.tsx)) — warns that
  events, receipts, and saved AI scanner API keys will be wiped before clearing
  `localStorage`, deleting Cache Storage entries, unregistering service workers,
  and reloading.

## Internationalization

User-facing copy for confirmations, participants, expenses, currencies, receipts,
split modes, scanner settings, settlements, per-person breakdowns, and PWA
prompts lives in [src/lib/messages.tsx](src/lib/messages.tsx). Dynamic strings
are exposed as functions, and a `plural()` helper handles English plural forms.

To adopt a full i18n library later, swap the `messages` export for a hook
(e.g. `useMessages()`) returning the same shape sourced from the active locale.

## Testing

Tests live under `test/` mirroring `src/` and run on Jest 30 + ts-jest with
`jsdom` and `@testing-library/react`.

```bash
npm test                 # run all 38 suites (401 tests) once
npx jest --watch         # re-run affected tests on change
npx jest AppProvider     # run a single suite by name
npx jest --coverage      # full run with coverage report
```

Current coverage (`npx jest --coverage`, 38 suites / 401 tests), rounded to whole percentages. Only files imported by a test are counted, so `Header`, `ThemeToggle`, `ServiceWorkerRegistration`, `ThemeContext` and `app/layout.tsx` are not in these figures:

- **Overall:** ~91% statements / ~93% lines / ~85% branches / ~88% functions.
- **Core domain (`src/lib/`):** ~96% statements / ~97% lines.
- **Split strategies (`src/lib/strategies/`):** ~99% statements / 100% lines.
- **State (`src/contexts/`):** ~99% statements / ~99% lines.
- **Hooks (`src/hooks/`):** ~93% statements / ~93% lines.
- **Components (`src/components/`):** ~88% statements / ~90% lines.

## Data & privacy

Settleit stores everything **locally in your browser** — there is no backend,
no account, and no analytics. Four `localStorage` keys are used:

| Key | Purpose | Included in event export? |
| --- | --- | --- |
| `settleit_state` | Events, participants (with any email addresses you entered), expenses, splits, payments, and base64 receipt images | Selected event only |
| `settleit_scanner_config` | BYOK AI vision provider, API key, and model ID | **No** |
| `settleit_theme` | Active theme (`light`, `dark`, or `high-contrast`) | No |
| `settleit_install_dismissed` | Persists dismissal of the PWA install prompt | No |

- When you scan a receipt, the downscaled image is sent directly from your
  browser over HTTPS to the Gemini, OpenAI or Anthropic endpoint you configured.
- Exported event JSON embeds downscaled receipt images so backups stay
  self-contained.
- **Back up or move data** with **More → Export this event** (JSON), and
  restore it with **Import event** on **Your Events** or under **More**.
- **Clear everything** with **More → Clear all data**, which calls
  `localStorage.clear()`, deletes Cache Storage entries, unregisters service
  workers, and reloads the page.

Because data is device-local, it is **not synced across devices or browsers** —
use export/import to move it.

## Deployment

The app is a fully static export (`output: 'export'`) hosted on **GitHub Pages**
via [.github/workflows/deploy.yml](.github/workflows/deploy.yml):

- Pushing to `main` (or triggering `workflow_dispatch`) builds on Node 22 with
  `FORCE_JAVASCRIPT_ACTIONS_TO_NODE24: true` and `npm ci` wrapped in
  `nick-fields/retry` (3 attempts), uploads `./out`, and deploys to Pages.
- Under GitHub Actions (`GITHUB_ACTIONS === 'true'`),
  [next.config.ts](next.config.ts) sets `basePath: '/settleit'`,
  `assetPrefix: '/settleit/'`, and `NEXT_PUBLIC_BASE_PATH: '/settleit'`; local
  builds serve from `/`.
- See [lessons/deploy-github-pages-ci.md](lessons/deploy-github-pages-ci.md)
  before modifying the workflow or `next.config.ts`.

To deploy elsewhere, run `npm run build` and serve `out/` as static files.

## Known limitations & roadmap

- **No cross-device sync.** Data is local to one browser; use export/import to
  move it.
- **`localStorage` limits.** Events with many receipt images can approach
  browser storage quotas; if the quota is exceeded the save fails and a warning banner asks the user to export and free up space.
- **No automatic exchange-rate conversion.** By design, each currency is
  summarized and settled independently.
- **Debt simplification is greedy**, not the (NP-hard) globally minimal set —
  deterministic and usually optimal for realistic group sizes.
- **English only** for now, though copy is centralized and i18n-ready in
  [`src/lib/messages.tsx`](src/lib/messages.tsx).
- **AI receipt scanning requires internet access and a BYOK API key** (Google
  Gemini, OpenAI or Anthropic); manual entry works completely offline.

## Contributing

Issues and pull requests are welcome. Before opening a PR:

- Run `node --check public/sw.js`, `npx tsc --noEmit`, `npm test`,
  `npm run lint`, and `npm run build` — all must pass.
- Follow the conventions in [handoff.md](handoff.md) and [AGENTS.md](AGENTS.md)
  (layering rules, one source of truth for state, and routing new user-facing
  copy through [src/lib/messages.tsx](src/lib/messages.tsx)).
- Add or update tests for any non-trivial logic.

### Versioning

Settle.It follows [Semantic Versioning](https://semver.org/). The release
number is the `version` field in [package.json](package.json); it is shown
under **More** next to the build stamp. Bump it in the same change that ships
to `main`:

- **Patch** (`0.2.0` → `0.2.1`) — bug fixes and internal changes with no new
  behaviour.
- **Minor** (`0.2.0` → `0.3.0`) — new features that keep existing data and
  exported files working.
- **Major** (`0.x` → `1.0.0`, then `1.x` → `2.0.0`) — changes that break saved
  data or the export format.

Use `npm version <patch|minor|major> --no-git-tag-version` so
`package-lock.json` stays in step. After the change is merged and deployed,
tag the merge commit on `main` as `vX.Y.Z` and publish a GitHub release with
the same name.

## License

Licensed under the **Apache License 2.0**. See [LICENSE](LICENSE) for details.
