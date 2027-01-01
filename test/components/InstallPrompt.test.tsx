import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { InstallPrompt } from '@/components/InstallPrompt';
import { OfflineBanner } from '@/components/OfflineBanner';

describe('InstallPrompt & OfflineBanner', () => {
  const originalMatchMedia = window.matchMedia;
  const originalUserAgent = navigator.userAgent;
  const originalOnLine = navigator.onLine;

  beforeEach(() => {
    localStorage.clear();
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: jest.fn().mockReturnValue({ matches: false }),
    });
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Linux; Android 14) Chrome/130.0.0.0 Mobile',
    });
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: originalMatchMedia,
    });
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: originalUserAgent,
    });
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: originalOnLine,
    });
  });

  it('shows install banner on beforeinstallprompt and persists dismissal', async () => {
    const user = userEvent.setup();
    render(<InstallPrompt />);

    const promptEvent = Object.assign(new Event('beforeinstallprompt'), {
      preventDefault: jest.fn(),
      prompt: jest.fn().mockResolvedValue(undefined),
      userChoice: Promise.resolve({ outcome: 'dismissed' as const }),
    });

    act(() => {
      window.dispatchEvent(promptEvent);
    });

    expect(screen.getByRole('complementary', { name: 'Install Settle.It' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Dismiss install prompt' }));
    expect(screen.queryByRole('complementary', { name: 'Install Settle.It' })).not.toBeInTheDocument();
    expect(localStorage.getItem('settleit_install_dismissed')).toBe('true');
  });

  it('hides install banner on appinstalled and when running standalone', () => {
    const { unmount } = render(<InstallPrompt />);
    const promptEvent = Object.assign(new Event('beforeinstallprompt'), {
      preventDefault: jest.fn(),
      prompt: jest.fn().mockResolvedValue(undefined),
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    });
    act(() => {
      window.dispatchEvent(promptEvent);
    });
    expect(screen.getByRole('button', { name: 'Install' })).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument();
    unmount();

    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: jest.fn().mockReturnValue({ matches: true }),
    });
    render(<InstallPrompt />);
    act(() => {
      window.dispatchEvent(promptEvent);
    });
    expect(screen.queryByRole('complementary', { name: 'Install Settle.It' })).not.toBeInTheDocument();
  });

  it('shows iOS Safari Add to Home Screen hint when not standalone', () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
    });
    render(<InstallPrompt />);
    expect(screen.getByText(/Add to Home Screen/)).toBeInTheDocument();
  });

  it('shows OfflineBanner when offline and hides when back online', () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      value: false,
    });
    render(<OfflineBanner />);
    expect(screen.getByRole('status')).toHaveTextContent(/Offline mode/);

    act(() => {
      Object.defineProperty(navigator, 'onLine', {
        configurable: true,
        value: true,
      });
      window.dispatchEvent(new Event('online'));
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('handles prompt() rejection without crashing and prevents double invocation', async () => {
    const user = userEvent.setup();
    const promptMock = jest.fn().mockRejectedValue(new Error('Prompt unavailable'));
    render(<InstallPrompt />);

    const promptEvent = Object.assign(new Event('beforeinstallprompt'), {
      preventDefault: jest.fn(),
      prompt: promptMock,
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    });
    act(() => {
      window.dispatchEvent(promptEvent);
    });

    await user.click(screen.getByRole('button', { name: 'Install' }));
    expect(promptMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Install' })).not.toBeInTheDocument();
  });

  // Keep last: the in-memory dismissal is module state and outlives this test.
  it('stays dismissed for the visit when the dismissal cannot be stored', async () => {
    const user = userEvent.setup();
    render(<InstallPrompt />);
    act(() => {
      const event = new Event('beforeinstallprompt') as Event & {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
      };
      event.prompt = () => Promise.resolve();
      event.userChoice = Promise.resolve({ outcome: 'dismissed' });
      window.dispatchEvent(event);
    });
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    await user.click(screen.getByRole('button', { name: 'Dismiss install prompt' }));
    setItem.mockRestore();

    expect(screen.queryByRole('button', { name: 'Dismiss install prompt' })).not.toBeInTheDocument();
  });
});
