import { textWidth, wrapText } from './textMeasurement';

// No canvas in jsdom: every character is half the font size wide, so a line of
// 50 at size 10 holds ten characters
vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
});
const font = { fontFamily: 'sans-serif', fontWeight: 'normal', fontSize: 10 };
const wrap = (text) => wrapText(text, 50, font);

it('fills each line with words', () => {
  expect(textWidth('abcd', font)).toBe(20);
  expect(wrap('one two three four five')).toEqual([
    'one two',
    'three four',
    'five',
  ]);
});

it('keeps line breaks and an empty line', () => {
  expect(wrap('one\n\ntwo\r\nsix')).toEqual(['one', '', 'two', 'six']);
});

it('starts a word that is too wide on a new line and breaks it without loss', () => {
  const iri = 'https://example.org/a';
  const lines = wrap(`see ${iri}`);
  expect(lines).toEqual(['see', 'https://ex', 'ample.org/', 'a']);
  expect(lines.slice(1).join('')).toBe(iri);
});
