import { MAIN_CONTENT_ID, restoreFocus } from '@/lib/focus';

describe('restoreFocus', () => {
  let main: HTMLElement;
  let opener: HTMLButtonElement;

  beforeEach(() => {
    document.body.innerHTML = '';
    main = document.createElement('main');
    main.id = MAIN_CONTENT_ID;
    main.tabIndex = -1;
    opener = document.createElement('button');
    main.appendChild(opener);
    document.body.appendChild(main);
  });

  it('returns focus to the opener while it is still on the page', () => {
    restoreFocus(opener);
    expect(document.activeElement).toBe(opener);
  });

  it('falls back to the main region, without scrolling, when the opener has left the page', () => {
    const focus = jest.spyOn(main, 'focus');
    opener.remove();

    restoreFocus(opener);

    expect(document.activeElement).toBe(main);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('leaves focus on <body> when the opener is there but was never focused', () => {
    // Some browsers do not focus a tapped button; the recorded opener is then <body>.
    const focus = jest.spyOn(main, 'focus');

    restoreFocus(document.body);

    expect(document.activeElement).toBe(document.body);
    expect(focus).not.toHaveBeenCalled();
  });

  it('does not scroll when the recorded opener is the main region itself', () => {
    const focus = jest.spyOn(main, 'focus');

    restoreFocus(main);

    expect(document.activeElement).toBe(main);
    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('falls back to the main region when nothing opened the dialog', () => {
    restoreFocus(null);
    expect(document.activeElement).toBe(main);
  });

  it('leaves focus alone when another control has already taken it', () => {
    const field = document.createElement('input');
    main.appendChild(field);
    opener.remove();
    field.focus();

    restoreFocus(opener);

    expect(document.activeElement).toBe(field);
  });

  it('does nothing when the page has no main region', () => {
    main.remove();
    expect(() => restoreFocus(opener)).not.toThrow();
    expect(document.activeElement).toBe(document.body);
  });
});
