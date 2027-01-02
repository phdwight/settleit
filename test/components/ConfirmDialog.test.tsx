import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { ConfirmDialog } from '@/components/ConfirmDialog';

describe('ConfirmDialog', () => {
  const baseProps = {
    title: 'Delete thing?',
    message: 'This cannot be undone.',
    onConfirm: jest.fn(),
    onCancel: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders nothing when closed', () => {
    const { container } = render(<ConfirmDialog open={false} {...baseProps} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders title and message when open', () => {
    render(<ConfirmDialog open {...baseProps} />);
    expect(screen.getByText('Delete thing?')).toBeInTheDocument();
    expect(screen.getByText('This cannot be undone.')).toBeInTheDocument();
  });

  it('uses default Delete / Cancel labels', () => {
    render(<ConfirmDialog open {...baseProps} />);
    expect(screen.getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('uses custom labels when provided', () => {
    render(
      <ConfirmDialog
        open
        {...baseProps}
        confirmLabel="Remove"
        cancelLabel="Keep"
      />
    );
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep' })).toBeInTheDocument();
  });

  it('calls onConfirm when confirm button clicked', () => {
    render(<ConfirmDialog open {...baseProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(baseProps.onConfirm).toHaveBeenCalledTimes(1);
  });

  it('calls onCancel when cancel button clicked', () => {
    render(<ConfirmDialog open {...baseProps} />);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(baseProps.onCancel).toHaveBeenCalledTimes(1);
  });

  it('calls onCancel when overlay is clicked', () => {
    render(<ConfirmDialog open {...baseProps} />);
    fireEvent.click(screen.getByRole('dialog'));
    expect(baseProps.onCancel).toHaveBeenCalledTimes(1);
  });

  it('does not call onCancel when clicking inside the dialog body', () => {
    render(<ConfirmDialog open {...baseProps} />);
    fireEvent.click(screen.getByText('This cannot be undone.'));
    expect(baseProps.onCancel).not.toHaveBeenCalled();
  });

  it('calls onCancel when Escape is pressed', () => {
    render(<ConfirmDialog open {...baseProps} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(baseProps.onCancel).toHaveBeenCalledTimes(1);
  });

  it('autofocuses the confirm button when opened', () => {
    render(<ConfirmDialog open {...baseProps} />);
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();
  });

  it('exposes dialog role and aria-modal', () => {
    render(<ConfirmDialog open {...baseProps} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('aria-labelledby', 'confirm-dialog-title');
  });

  it('keeps Tab on its two buttons and returns focus to the opener on close', () => {
    function Harness() {
      const [open, setOpen] = React.useState(false);
      // Inside the page's main region, as in the app: cancelling must return
      // focus to the opener, not to the region.
      return (
        <main id="main-content" tabIndex={-1}>
          <button onClick={() => setOpen(true)}>Open</button>
          <ConfirmDialog open={open} {...baseProps} onCancel={() => setOpen(false)} />
        </main>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();

    fireEvent.keyDown(window, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    fireEvent.keyDown(window, { key: 'Tab' });
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(opener).toHaveFocus();
  });

  it('hands focus to the page when confirming removes the button that opened it', () => {
    function Harness() {
      const [open, setOpen] = React.useState(false);
      const [deleted, setDeleted] = React.useState(false);
      return (
        <main id="main-content" tabIndex={-1}>
          {!deleted && <button onClick={() => setOpen(true)}>Delete row</button>}
          <ConfirmDialog
            open={open}
            {...baseProps}
            onConfirm={() => { setDeleted(true); setOpen(false); }}
            onCancel={() => setOpen(false)}
          />
        </main>
      );
    }
    render(<Harness />);
    const focusMain = jest.spyOn(screen.getByRole('main'), 'focus');
    const opener = screen.getByRole('button', { name: 'Delete row' });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
    // Through restoreFocus, which must not scroll the page to the region's top.
    expect(focusMain).toHaveBeenCalledWith({ preventScroll: true });
  });
});
