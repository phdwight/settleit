import '@testing-library/jest-dom';
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Sheet } from '@/components/Sheet';

function Harness({ preferred }: { preferred: boolean }) {
  const [open, setOpen] = React.useState(false);
  // Inside the page's main region, as in the app: closing must return focus to
  // the opener, not to the region that stands in when the opener is gone.
  return (
    <main id="main-content" tabIndex={-1}>
      <button onClick={() => setOpen(true)}>Open</button>
      <Sheet open={open} title="Form" onClose={() => setOpen(false)}>
        {preferred ? <input aria-label="Name" data-autofocus /> : <input aria-label="Name" />}
        <button>Save</button>
      </Sheet>
      <button>Behind</button>
    </main>
  );
}

describe('Sheet', () => {
  it('focuses the dialog, keeps Tab inside it, and restores focus on Escape', async () => {
    const user = userEvent.setup();
    render(<Harness preferred={false} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('dialog', { name: 'Form' })).toHaveFocus();

    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
  });

  it('focuses the field marked data-autofocus and still restores focus to the opener', async () => {
    const user = userEvent.setup();
    render(<Harness preferred />);
    await user.click(screen.getByRole('button', { name: 'Open' }));
    expect(screen.getByLabelText('Name')).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus();
  });

  it('pulls Tab back into the sheet after the focused control disappears', async () => {
    function Vanishing() {
      const [shown, setShown] = React.useState(true);
      return (
        <>
          <Sheet open title="Form" onClose={() => {}}>
            {shown && <button onClick={() => setShown(false)}>Remove me</button>}
            <button>Save</button>
          </Sheet>
          <button>Behind</button>
        </>
      );
    }
    const user = userEvent.setup();
    render(<Vanishing />);
    await user.click(screen.getByRole('button', { name: 'Remove me' }));
    expect(document.body).toHaveFocus();

    await user.tab();
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
  });

  it('hands focus to the page when the button that opened it is gone on close', async () => {
    function Vanishing() {
      const [open, setOpen] = React.useState(false);
      const [done, setDone] = React.useState(false);
      return (
        <main id="main-content" tabIndex={-1}>
          {!done && <button onClick={() => setOpen(true)}>Open</button>}
          <Sheet open={open} title="Form" onClose={() => setOpen(false)}>
            <button onClick={() => { setDone(true); setOpen(false); }}>Save</button>
          </Sheet>
        </main>
      );
    }
    const user = userEvent.setup();
    render(<Vanishing />);
    const focusMain = jest.spyOn(screen.getByRole('main'), 'focus');
    await user.click(screen.getByRole('button', { name: 'Open' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
    // Through restoreFocus, which must not scroll the page to the region's top.
    expect(focusMain).toHaveBeenCalledWith({ preventScroll: true });
  });
});
