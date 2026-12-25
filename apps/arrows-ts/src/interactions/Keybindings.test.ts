import { ignoreTarget, isTextTarget, ownsKey } from './Keybindings';

const press = (selector: string, init: KeyboardEventInit = {}) => {
  let event = new KeyboardEvent('keydown', { ...init, bubbles: true });
  document.addEventListener('keydown', (ev) => (event = ev), { once: true });
  document.querySelector(selector)?.dispatchEvent(event);
  return event;
};
const isShortcut = (event: KeyboardEvent) =>
  !ownsKey(event) && !isTextTarget(event);

beforeEach(() => {
  document.body.innerHTML = `
    <button id="outside"></button>
    <input id="text">
    <input id="old-range" type="range">
    <div data-own-keys>
      <button id="inside"></button>
      <input id="slider" type="range">
      <input id="own-text">
    </div>`;
});

it.each(['Enter', 'Delete'])('keeps %s in a new control only', (key) => {
  expect(isShortcut(press('#inside', { key }))).toBe(false);
  expect(isShortcut(press('#slider', { key }))).toBe(false);
  expect(isShortcut(press('#outside', { key }))).toBe(true);
});

it('lets Ctrl+Z work from the slider but not from a text field', () => {
  const undo = { key: 'z', ctrlKey: true };
  expect(isShortcut(press('#slider', undo))).toBe(true);
  expect(isShortcut(press('#inside', undo))).toBe(true);
  expect(isShortcut(press('#own-text', undo))).toBe(false);
  expect(isShortcut(press('#text', undo))).toBe(false);
  expect(isShortcut(press('#old-range', undo))).toBe(false);
  expect(ignoreTarget(press('#slider', undo))).toBe(true);
});
