import { fitTextToCircle } from './circleWordWrap';

const fixed = (s) => s.length;

it('keeps everything on one line if there is enough space', () => {
  expect(fitTextToCircle('caption', 4, fixed, 1)).toEqual({
    top: -0.5,
    lines: ['caption'],
    allTextFits: true,
  });
  expect(fitTextToCircle('two words', 5, fixed, 1)).toEqual({
    top: -0.5,
    lines: ['two words'],
    allTextFits: true,
  });
});

it('splits on space', () => {
  expect(fitTextToCircle('two words', 4, fixed, 1)).toEqual({
    top: -1,
    lines: ['two', 'words'],
    allTextFits: true,
  });
});
