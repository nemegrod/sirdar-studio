import { Vector } from '../model/Vector';

const leftButton = 1;
const rightButton = 2;
const dragThreshold = 3;

const preventMenu = (evt) => evt.preventDefault();

/** Dragging with the right button held, also on outside the canvas */
export default class RightButtonPan {
  constructor(canvas, onPan) {
    this.canvas = canvas;
    this.onPan = onPan;
    this.active = false;
    this.canvas.addEventListener('contextmenu', preventMenu);
  }

  start(evt) {
    if (this.active || evt.buttons & leftButton) {
      return;
    }
    this.active = true;
    this.dragged = false;
    this.last = evt;
    window.addEventListener('mousemove', this.handleMouseMove, true);
    window.addEventListener('mouseup', this.handleMouseUp, true);
    window.addEventListener('blur', this.end);
  }

  handleMouseMove = (evt) => {
    // The page is not always told about a release outside the window
    if (!(evt.buttons & rightButton)) {
      this.end();
      return;
    }
    const vector = new Vector(
      evt.clientX - this.last.clientX,
      evt.clientY - this.last.clientY
    );
    if (!this.dragged) {
      if (vector.distance() < dragThreshold) {
        return;
      }
      this.dragged = true;
      this.cursorBefore = this.canvas.style.cursor;
      this.canvas.style.cursor = 'grabbing';
    }
    this.last = evt;
    this.onPan(vector);
  };

  handleMouseUp = (evt) => {
    if (evt.button === 2) {
      this.end();
    }
  };

  end = () => {
    this.active = false;
    window.removeEventListener('mousemove', this.handleMouseMove, true);
    window.removeEventListener('mouseup', this.handleMouseUp, true);
    window.removeEventListener('blur', this.end);
    if (this.dragged) {
      this.canvas.style.cursor = this.cursorBefore;
      this.preventNextMenu();
    }
  };

  // The menu of a release outside the canvas comes after the release
  preventNextMenu() {
    const stop = () => {
      window.removeEventListener('contextmenu', prevent, true);
      window.removeEventListener('mousedown', stop, true);
    };
    const prevent = (evt) => {
      evt.preventDefault();
      stop();
    };
    window.addEventListener('contextmenu', prevent, true);
    window.addEventListener('mousedown', stop, true);
  }
}
