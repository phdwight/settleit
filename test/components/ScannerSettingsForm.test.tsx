import '@testing-library/jest-dom';
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppProvider } from '@/contexts/AppContext';
import { ScannerSettingsForm } from '@/components/ScannerSettingsForm';
import { MoreMenu } from '@/components/MoreMenu';
import { ExpenseForm } from '@/components/ExpenseForm';
import { DEFAULT_VISION_MODELS, loadScannerConfig, saveScannerConfig } from '@/lib/scannerSettings';
import type { AppState } from '@/lib/types';

const SEEDED_STATE: AppState = {
  events: [
    {
      id: 'evt-1',
      name: 'Trip',
      createdAt: 1000,
      participants: [{ id: 'u1', name: 'Alice' }],
      expenses: [],
      payments: [],
    },
  ],
  activeEventId: 'evt-1',
};

describe('ScannerSettingsForm', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('validates missing key, toggles key visibility, switches default model, saves, and clears', async () => {
    const user = userEvent.setup();
    render(<ScannerSettingsForm />);

    await user.click(screen.getByRole('button', { name: 'Save scanner settings' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Please enter an API key.');

    const modelInput = screen.getByLabelText('Model');
    expect(modelInput).toHaveValue('gemini-3.8-flash');
    expect(modelInput).toHaveValue(DEFAULT_VISION_MODELS.gemini);

    await user.click(screen.getByRole('radio', { name: 'OpenAI' }));
    expect(modelInput).toHaveValue(DEFAULT_VISION_MODELS.openai);

    const keyInput = screen.getByLabelText('API key');
    expect(keyInput).toHaveAttribute('type', 'password');
    await user.type(keyInput, 'sk-test-key');

    await user.click(screen.getByRole('button', { name: 'Show key' }));
    expect(keyInput).toHaveAttribute('type', 'text');

    await user.click(screen.getByRole('button', { name: 'Save scanner settings' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Scanner settings saved locally.');

    await user.click(screen.getByRole('button', { name: 'Remove key' }));
    expect(await screen.findByRole('status')).toHaveTextContent('API key removed from this device.');
    expect(keyInput).toHaveValue('');
  });

  it('links to the selected provider\'s API key page and follows the provider choice', async () => {
    const user = userEvent.setup();
    render(<ScannerSettingsForm />);

    const geminiLink = screen.getByRole('link', { name: /Get your Google Gemini API key/ });
    expect(geminiLink).toHaveAttribute('href', 'https://aistudio.google.com/apikey');
    expect(geminiLink).toHaveAttribute('target', '_blank');
    expect(geminiLink).toHaveAttribute('rel', 'noopener noreferrer');

    await user.click(screen.getByRole('radio', { name: 'OpenAI' }));
    expect(screen.getByRole('link', { name: /Get your OpenAI API key/ })).toHaveAttribute(
      'href',
      'https://platform.openai.com/api-keys'
    );

    await user.click(screen.getByRole('radio', { name: 'Anthropic Claude' }));
    expect(screen.getByRole('link', { name: /Get your Anthropic Claude API key/ })).toHaveAttribute(
      'href',
      'https://platform.claude.com/settings/keys'
    );
  });

  it('offers Anthropic Claude, switches to its default model, and saves it', async () => {
    const user = userEvent.setup();
    render(<ScannerSettingsForm />);

    await user.click(screen.getByRole('radio', { name: 'Anthropic Claude' }));
    expect(screen.getByLabelText('Model')).toHaveValue('claude-opus-5-6');
    expect(screen.getByPlaceholderText('Enter Anthropic Claude API key')).toBeInTheDocument();

    await user.type(screen.getByLabelText('API key'), 'sk-ant-abc');
    await user.click(screen.getByRole('button', { name: 'Save scanner settings' }));
    expect(loadScannerConfig()).toEqual({
      provider: 'anthropic',
      apiKey: 'sk-ant-abc',
      model: 'claude-opus-5-6',
    });
  });

  it('reports an error instead of success when the key cannot be written', async () => {
    const user = userEvent.setup();
    const onSaved = jest.fn();
    render(<ScannerSettingsForm onSaved={onSaved} />);
    const setItem = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });

    await user.type(screen.getByLabelText('API key'), 'abc');
    await user.click(screen.getByRole('button', { name: 'Save scanner settings' }));
    setItem.mockRestore();

    expect(screen.getByRole('alert')).toHaveTextContent(/could not be saved/);
    expect(screen.queryByText('Scanner settings saved locally.')).not.toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(loadScannerConfig()).toBeNull();
  });

  it('restores gemini-3.8-flash on provider round-trip, preserves custom model, and defaults blank model on save', async () => {
    const user = userEvent.setup();
    render(<ScannerSettingsForm />);

    const modelInput = screen.getByLabelText('Model');
    expect(modelInput).toHaveValue('gemini-3.8-flash');

    await user.click(screen.getByRole('radio', { name: 'OpenAI' }));
    expect(modelInput).toHaveValue('gpt-4o-mini');

    await user.click(screen.getByRole('radio', { name: 'Google Gemini' }));
    expect(modelInput).toHaveValue('gemini-3.8-flash');

    await user.clear(modelInput);
    await user.type(modelInput, 'gemini-2.5-pro');
    await user.click(screen.getByRole('radio', { name: 'OpenAI' }));
    expect(modelInput).toHaveValue('gemini-2.5-pro');

    await user.click(screen.getByRole('radio', { name: 'Google Gemini' }));
    await user.clear(modelInput);
    await user.type(screen.getByLabelText('API key'), 'AIza-default-save');
    await user.click(screen.getByRole('button', { name: 'Save scanner settings' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Scanner settings saved locally.');
    expect(loadScannerConfig()).toEqual({
      provider: 'gemini',
      apiKey: 'AIza-default-save',
      model: 'gemini-3.8-flash',
    });
  });

  it('syncs MoreMenu scanner badge live when configured inline in ExpenseForm', async () => {
    localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
    const user = userEvent.setup();

    render(
      <AppProvider>
        <MoreMenu />
        <ExpenseForm />
      </AppProvider>
    );

    expect(screen.getByText('Not set')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Set up scanner' }));
    await user.type(screen.getByLabelText('API key'), 'AIza-live-sync');
    await user.click(screen.getByRole('button', { name: 'Save scanner settings' }));

    await waitFor(() => {
      expect(screen.getByText('Configured')).toBeInTheDocument();
    });
  });

  it('warns in MoreMenu clear-all dialog that saved scanner API keys will be deleted', async () => {
    localStorage.setItem('settleit_state', JSON.stringify(SEEDED_STATE));
    saveScannerConfig({ provider: 'gemini', apiKey: 'AIza-x', model: 'gemini-3.8-flash' });
    const user = userEvent.setup();

    render(
      <AppProvider>
        <MoreMenu />
      </AppProvider>
    );

    await user.click(screen.getByRole('button', { name: 'Clear all data' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(/AI scanner settings\/API keys/);
  });
});
