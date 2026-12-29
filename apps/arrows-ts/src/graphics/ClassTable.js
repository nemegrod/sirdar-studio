import { selectionBorder, selectionHandle } from '../model/colors';
import { Point } from '../model/Point';
import { classTableSize, nodeShape } from '../model/rdf/classTable';
import { adaptForBackground, mixColors } from './backgroundColorAdaption';
import { drawShape, drawTextLine } from './canvasRenderer';
import BoundingBox from './utils/BoundingBox';

const selectionWidth = 10;

// A class drawn as a table (LLD 5.15, UX-T2), in place of `NodeBackground`.
// Sizes and texts are worked out here, relative to the centre of the node.
export class ClassTable {
  constructor(node, graph, editing, style, textMeasurement) {
    const {
      rows,
      nameFontSize,
      rowFontSize,
      padding,
      hairline,
      corner,
      headerHeight,
      rowHeight,
      rdfsRows,
      rdfsHeight,
      lineHeight,
      linePadding,
      strongLine,
      halfWidth,
      halfHeight,
    } = classTableSize(node, graph);
    this.position = node.position;
    this.editing = editing;
    this.shape = nodeShape(node, graph);
    this.selectionColor = adaptForBackground(
      editing ? selectionHandle : selectionBorder,
      style
    );

    const borderWidth = style('border-width');
    const backgroundColor = style('background-color');
    const propertyColor = style('property-color');
    const nameColor = style('caption-color');
    const rangeColor = mixColors(propertyColor, backgroundColor, 0.65);
    const nameFont = {
      fontFamily: style('font-family'),
      fontWeight: style('caption-font-weight'),
      fontSize: nameFontSize,
    };
    const rowFont = {
      fontFamily: style('font-family'),
      fontWeight: style('property-font-weight'),
      fontSize: rowFontSize,
    };

    const left = -halfWidth + borderWidth;
    const top = -halfHeight + borderWidth;
    const innerWidth = 2 * (halfWidth - borderWidth);
    const innerCorner = Math.max(0, corner - borderWidth);
    const gap = padding;
    const available = innerWidth - 2 * padding;
    // Rows and any empty area below them
    const rowsTop = top + headerHeight;
    const bodyHeight = 2 * (halfHeight - borderWidth) - headerHeight;

    const rectangle = (x, y, width, height, radius, color) => ({
      x,
      y,
      width,
      height,
      radius,
      color,
    });

    this.rectangles = [];
    if (borderWidth > 0) {
      this.rectangles.push(
        rectangle(
          -halfWidth,
          -halfHeight,
          2 * halfWidth,
          2 * halfHeight,
          corner,
          style('border-color')
        )
      );
    }
    this.rectangles.push(
      rectangle(
        left,
        top,
        innerWidth,
        2 * (halfHeight - borderWidth),
        innerCorner,
        style('node-color')
      )
    );
    if (bodyHeight > 0) {
      this.rectangles.push(
        rectangle(
          left,
          rowsTop,
          innerWidth,
          bodyHeight,
          Math.min(innerCorner, bodyHeight / 2),
          backgroundColor
        ),
        // Only the lower corners are round
        rectangle(left, rowsTop, innerWidth, bodyHeight / 2, 0, backgroundColor)
      );
    }
    // Where each `rdfs` row starts, and after them the datatype rows
    let rdfsBottom = 0;
    const rdfsTops = rdfsRows.map(({ height }) => {
      const y = rdfsBottom;
      rdfsBottom += height;
      return y;
    });
    const datatypeTop = rowsTop + rdfsHeight;

    // A line at the top of each row, and one that closes the last row when
    // empty area follows it. A stronger one parts the two kinds of rows.
    const hairlineColor = mixColors(propertyColor, backgroundColor, 0.18);
    const strongColor = mixColors(propertyColor, backgroundColor, 0.45);
    const lines = [
      ...rdfsTops,
      ...rows.map((row, i) => rdfsHeight + i * rowHeight),
    ];
    const rowsHeight = rdfsHeight + rows.length * rowHeight;
    if (lines.length > 0 && bodyHeight - rowsHeight > hairline) {
      lines.push(rowsHeight);
    }
    this.rectangles.push(
      ...lines.map((y, i) => {
        const strong =
          rdfsRows.length > 0 && rows.length > 0 && i === rdfsRows.length;
        return rectangle(
          left,
          rowsTop + y,
          innerWidth,
          strong ? strongLine : hairline,
          0,
          strong ? strongColor : hairlineColor
        );
      })
    );

    const measure = (text, font) => {
      textMeasurement.font = font;
      return textMeasurement.measureText(text).width;
    };
    // The share of its size at which a text of this width fits
    const fit = (width, room) => (width > room ? room / width : 1);
    const sized = (font, factor) => ({
      ...font,
      fontSize: font.fontSize * factor,
    });

    // The fields of the editors show `texts`; the `rdfs` rows have no fields and
    // stay drawn while the node is edited
    this.texts = [];
    this.rdfsTexts = [];
    const addText = (text, font, color, x, y, alignment, texts = this.texts) =>
      texts.push({
        text,
        font,
        color,
        position: new Point(x, y),
        alignment,
      });

    const nameFactor = (text) => fit(measure(text, nameFont), available);
    const name = node.caption ?? '';
    if (name && available > 0) {
      addText(
        name,
        sized(nameFont, nameFactor(name)),
        nameColor,
        left + padding,
        top + headerHeight / 2,
        'start'
      );
    }

    // The lines are finished: nothing is measured or broken here
    if (available > 0) {
      rdfsRows.forEach(({ name, beside, lines }, i) => {
        const add = (text, color, line, alignment) => {
          if (!text) return;
          const x = alignment === 'end' ? -left - padding : left + padding;
          const y =
            rowsTop + rdfsTops[i] + linePadding + (line + 0.5) * lineHeight;
          addText(text, rowFont, color, x, y, alignment, this.rdfsTexts);
        };
        add(name, rangeColor, 0, 'start');
        add(beside, propertyColor, 0, 'end');
        lines.forEach((text, line) =>
          add(text, propertyColor, line + 1, 'start')
        );
      });
    }

    rows.forEach(({ key, value }, i) => {
      const keyText = key.trimEnd();
      const keyWidth = keyText ? measure(keyText, rowFont) : 0;
      const valueWidth = value ? measure(value, rowFont) : 0;
      const both = keyWidth > 0 && valueWidth > 0;
      const room = both ? available - gap : available;
      if (room <= 0) return;
      // The two share the factor, so each gets width in proportion to its own
      const font = sized(rowFont, fit(keyWidth + valueWidth, room));
      const y = datatypeTop + (i + 0.5) * rowHeight;
      if (keyWidth > 0) {
        addText(keyText, font, propertyColor, left + padding, y, 'start');
      }
      if (valueWidth > 0) {
        addText(value, font, rangeColor, -left - padding, y, 'end');
      }
    });

    // The fields of the editors lie where the texts are (UX-T5)
    const field = (x, y, width, height, textAlign, color, font) => ({
      left: x,
      top: y,
      width,
      height,
      lineHeight: `${height}px`,
      textAlign,
      color,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      ...font,
    });
    const writtenName = node.writtenCaption ?? node.caption ?? '';
    const writtenNameFont = sized(nameFont, nameFactor(writtenName));
    const fieldWidth = Math.max(0, (available - gap) / 2);
    const fieldFont = (text) =>
      sized(rowFont, fit(measure(text, rowFont), fieldWidth));
    this.fields = {
      name: {
        layout: { lines: [writtenName] },
        orientation: { horizontal: 'start' },
        font: writtenNameFont,
        boundingBox: () =>
          new BoundingBox(
            left + padding,
            left + padding + available,
            top,
            top + headerHeight
          ),
        fieldStyle: field(
          left + padding,
          top,
          available,
          headerHeight,
          'left',
          nameColor,
          writtenNameFont
        ),
      },
      rows: rows.map(({ key, value }, i) => {
        const y = datatypeTop + i * rowHeight;
        return {
          key,
          value,
          keyStyle: field(
            left + padding,
            y,
            fieldWidth,
            rowHeight,
            'left',
            propertyColor,
            fieldFont(key)
          ),
          valueStyle: field(
            left + padding + fieldWidth + gap,
            y,
            fieldWidth,
            rowHeight,
            'right',
            rangeColor,
            fieldFont(value)
          ),
        };
      }),
    };
  }

  movedTo(position) {
    return Object.assign(Object.create(ClassTable.prototype), this, {
      position,
    });
  }

  // Only filled rectangles: the SVG export does not carry the width of a line
  draw(ctx) {
    const { x: centreX, y: centreY } = this.position;
    ctx.save();
    this.rectangles.forEach(({ x, y, width, height, radius, color }) => {
      ctx.fillStyle = color;
      ctx.rect(centreX + x, centreY + y, width, height, radius, true, false);
    });
    ctx.restore();

    // The fields show the name and the datatype rows while the node is edited
    const texts = this.editing
      ? this.rdfsTexts
      : [...this.texts, ...this.rdfsTexts];
    texts.forEach(({ text, font, color, position, alignment }) => {
      ctx.save();
      ctx.font = font;
      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      drawTextLine(
        ctx,
        text,
        new Point(centreX + position.x, centreY + position.y),
        alignment
      );
      ctx.restore();
    });
  }

  // Below the opaque table, so that half of the outline shows
  drawSelectionIndicator(ctx) {
    ctx.save();
    ctx.fillStyle = this.selectionColor;
    drawShape(ctx, this.shape.grow(selectionWidth / 2), this.position);
    ctx.restore();
  }
}
