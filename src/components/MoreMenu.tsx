'use client';

import { useRef, useState } from 'react';
import { useApp } from '@/contexts/AppContext';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Sheet } from '@/components/Sheet';
import { NewEventForm } from '@/components/NewEventForm';
import { ScannerSettingsForm } from '@/components/ScannerSettingsForm';
import {
  DownloadIcon,
  UploadIcon,
  TrashIcon,
  ArrowLeftIcon,
  PlusIcon,
  SparklesIcon,
} from '@/components/icons';
import { useScannerConfig } from '@/hooks/useScannerConfig';
import { messages } from '@/lib/messages';

interface MoreMenuProps {
  onEventCreated?: () => void;
  onEventImported?: () => void;
}

export function MoreMenu({ onEventCreated, onEventImported }: MoreMenuProps) {
  const { exportEvent, importEvent, goBack } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [creatingEvent, setCreatingEvent] = useState(false);
  const [editingScanner, setEditingScanner] = useState(false);
  const [importError, setImportError] = useState('');
  const scannerConfigured = useScannerConfig() !== null;

  const clearStorage = async () => {
    localStorage.clear();
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
      const regs = await navigator.serviceWorker?.getRegistrations();
      if (regs) await Promise.all(regs.map(r => r.unregister()));
    } finally {
      // Always reload: the in-memory state would otherwise be re-saved.
      window.location.reload();
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError('');
    try {
      await importEvent(file);
      onEventImported?.();
    } catch {
      setImportError(messages.events.importError);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <section className="card" aria-labelledby="more-heading">
      <h2 id="more-heading" className="section-title">{messages.more.heading}</h2>
      {importError && (
        <p role="alert" className="error-msg mb-3">
          {importError}
        </p>
      )}
      <div className="space-y-2">
        <button onClick={() => setCreatingEvent(true)} className="more-row">
          <PlusIcon className="w-5 h-5" />
          <span>{messages.events.newEvent}</span>
        </button>
        <button onClick={goBack} className="more-row">
          <ArrowLeftIcon className="w-5 h-5" />
          <span>{messages.events.switchEvent}</span>
        </button>
        <button onClick={() => setEditingScanner(true)} className="more-row">
          <SparklesIcon className="w-5 h-5" />
          <span className="flex-1">{messages.scanner.menuLabel}</span>
          <span className={`scanner-badge ${scannerConfigured ? 'configured' : ''}`}>
            {scannerConfigured
              ? messages.scanner.statusConfigured
              : messages.scanner.statusNotSet}
          </span>
        </button>
        <button onClick={exportEvent} className="more-row">
          <DownloadIcon className="w-5 h-5" />
          <span>{messages.events.exportEvent}</span>
        </button>
        <button onClick={() => fileInputRef.current?.click()} className="more-row">
          <UploadIcon className="w-5 h-5" />
          <span>{messages.events.importButton}</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImport}
          aria-label={messages.events.importButton}
          className="hidden"
        />
        <button onClick={() => setConfirmingClear(true)} className="more-row more-row-danger">
          <TrashIcon className="w-5 h-5" />
          <span>{messages.more.clearButton}</span>
        </button>
      </div>

      <p className="text-center text-[10px] text-[var(--muted)] mt-6">
        {messages.more.version(
          process.env.NEXT_PUBLIC_APP_VERSION,
          process.env.NEXT_PUBLIC_BUILD_VERSION
        )}
      </p>

      <ConfirmDialog
        open={confirmingClear}
        title={messages.more.clearTitle}
        confirmLabel={messages.more.clearConfirm}
        message={messages.more.clearBody}
        onConfirm={clearStorage}
        onCancel={() => setConfirmingClear(false)}
      />

      <Sheet open={creatingEvent} title={messages.events.newEvent} onClose={() => setCreatingEvent(false)}>
        <NewEventForm onSubmitted={() => { setCreatingEvent(false); onEventCreated?.(); }} />
      </Sheet>

      <Sheet
        open={editingScanner}
        title={messages.scanner.sheetTitle}
        onClose={() => setEditingScanner(false)}
      >
        <ScannerSettingsForm />
      </Sheet>
    </section>
  );
}
