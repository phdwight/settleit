'use client';

import { WalletIcon, ReceiptIcon, UsersIcon, MenuIcon, PlusIcon } from '@/components/icons';
import { messages } from '@/lib/messages';

export type NavTab = 'summary' | 'expenses' | 'people' | 'more';

const LEFT_ITEMS: { tab: NavTab; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { tab: 'summary', label: messages.nav.summary, Icon: WalletIcon },
  { tab: 'expenses', label: messages.nav.expenses, Icon: ReceiptIcon },
];

const RIGHT_ITEMS: { tab: NavTab; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { tab: 'people', label: messages.nav.people, Icon: UsersIcon },
  { tab: 'more', label: messages.nav.more, Icon: MenuIcon },
];

interface BottomNavProps {
  active: NavTab;
  onSelect: (tab: NavTab) => void;
  onAdd: () => void;
  addLabel: string;
  /** Hide the tabs when there is no active event to navigate within. */
  hideTabs?: boolean;
}

export function BottomNav({ active, onSelect, onAdd, addLabel, hideTabs = false }: BottomNavProps) {
  const renderItem = ({ tab, label, Icon }: { tab: NavTab; label: string; Icon: React.ComponentType<{ className?: string }> }) => (
    <button
      key={tab}
      type="button"
      className={`nav-item ${active === tab ? 'active' : ''}`}
      onClick={() => onSelect(tab)}
      aria-current={active === tab ? 'page' : undefined}
    >
      <Icon />
      <span>{label}</span>
    </button>
  );

  return (
    <nav className="bottom-nav" aria-label={messages.nav.ariaLabel}>
      <div className="bottom-nav-inner">
        {!hideTabs && LEFT_ITEMS.map(renderItem)}
        <div className="nav-spacer" aria-hidden="true" />
        {!hideTabs && RIGHT_ITEMS.map(renderItem)}
        <button type="button" className="fab" onClick={onAdd} aria-label={addLabel} title={addLabel}>
          <PlusIcon />
        </button>
      </div>
    </nav>
  );
}
