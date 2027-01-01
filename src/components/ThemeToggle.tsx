'use client';

import { useTheme, type Theme } from '@/contexts/ThemeContext';
import { SunIcon, MoonIcon, EyeIcon } from '@/components/icons';
import { messages } from '@/lib/messages';

const themes: { value: Theme; label: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 'light', label: messages.theme.light, Icon: SunIcon },
  { value: 'dark', label: messages.theme.dark, Icon: MoonIcon },
  { value: 'high-contrast', label: messages.theme.highContrast, Icon: EyeIcon },
];

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  return (
    <div className="flex items-center gap-1 bg-[var(--surface)] rounded-full p-1" role="group" aria-label={messages.theme.groupAria}>
      {themes.map(({ value, label, Icon }) => (
        <button
          key={value}
          onClick={() => setTheme(value)}
          aria-label={messages.theme.optionAria(label)}
          aria-pressed={theme === value}
          title={label}
          className={`theme-btn ${theme === value ? 'active' : ''}`}
        >
          <Icon className="w-4 h-4" />
        </button>
      ))}
    </div>
  );
}
