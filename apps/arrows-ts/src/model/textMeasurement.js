// Text widths and line breaks that decide the height of a class drawn as a table
// (LLD 5.15). The same answer for everyone who asks for the shape of a node.

let context;

const getContext = () => {
  if (context === undefined) {
    context = document.createElement('canvas').getContext('2d');
  }
  return context;
};

export const textWidth = (text, { fontFamily, fontWeight, fontSize }) => {
  const ctx = getContext();
  // Without a 2D context, as in jsdom
  if (!ctx) return (Array.from(text).length * fontSize) / 2;
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  return ctx.measureText(text).width;
};

export const wrapText = (text, maxWidth, font) => {
  const fits = (line) => textWidth(line, font) <= maxWidth;
  return text.split(/\r\n|\r|\n/).flatMap((paragraph) => {
    const lines = [];
    let current = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const joined = current ? `${current} ${word}` : word;
      if (fits(joined)) {
        current = joined;
        continue;
      }
      if (current) lines.push(current);
      // Whole characters, so that no surrogate pair is split
      let rest = Array.from(word);
      while (rest.length > 1 && !fits(rest.join(''))) {
        let count = 1;
        while (count < rest.length && fits(rest.slice(0, count + 1).join(''))) {
          count++;
        }
        lines.push(rest.slice(0, count).join(''));
        rest = rest.slice(count);
      }
      current = rest.join('');
    }
    lines.push(current);
    return lines;
  });
};
