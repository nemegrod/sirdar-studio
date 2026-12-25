import { Vector } from '../model/Vector';

const wheelDeltaPerNotch = 120;
const pixelsPerNotch = 100;
const linesPerNotch = 3;
// One pinch event is much smaller than this, and one notch is larger
const smallestNotchPixels = 50;
const pinchPixels = 100;
const restLifetime = 200;
const roundingMargin = 0.01;

const notchesPerUnit = {
  [WheelEvent.DOM_DELTA_PIXEL]: 1 / pixelsPerNotch,
  [WheelEvent.DOM_DELTA_LINE]: 1 / linesPerNotch,
  [WheelEvent.DOM_DELTA_PAGE]: 1,
};

const notchesOf = ({ wheelDeltaY, deltaMode, deltaY }) =>
  wheelDeltaY === undefined
    ? -deltaY * notchesPerUnit[deltaMode]
    : wheelDeltaY / wheelDeltaPerNotch;

/**
 * Browsers report pinching as wheel events with `ctrlKey` set, although no key
 * is held. The reader tells it from a wheel turned with Ctrl held.
 */
export const createWheelReader = () => {
  let ctrlHeld = false;
  let direction = 0;
  let rest = 0;
  let lastTime = 0;

  const followCtrl = (held) => (event) => {
    if (event.key === 'Control') {
      ctrlHeld = held;
    }
  };
  window.addEventListener('keydown', followCtrl(true), true);
  window.addEventListener('keyup', followCtrl(false), true);
  window.addEventListener('blur', () => (ctrlHeld = false));

  // A wheel with high resolution sends many small parts of a notch
  const wholeNotches = (amount) => {
    const now = Date.now();
    if (Math.sign(amount) !== direction || now - lastTime > restLifetime) {
      rest = 0;
    }
    direction = Math.sign(amount);
    lastTime = now;
    rest += amount;
    const steps = Math.trunc(rest + direction * roundingMargin) || 0;
    rest -= steps;
    return steps;
  };

  return {
    /** `{pan: Vector}`, `{steps}` (0 for a part of a notch) or `{factor}` */
    read: (event) => {
      // Firefox gives the distance in lines once `deltaMode` has been read, and
      // in pixels otherwise. Scrolling needs pixels, so it must not read it.
      if (!event.ctrlKey) {
        return { pan: new Vector(event.deltaX, event.deltaY) };
      }
      const { deltaMode, deltaY } = event;
      if (
        ctrlHeld ||
        deltaMode !== WheelEvent.DOM_DELTA_PIXEL ||
        Math.abs(deltaY) >= smallestNotchPixels
      ) {
        return { steps: wholeNotches(notchesOf(event)) };
      }
      return { factor: Math.exp(-deltaY / pinchPixels) };
    },
  };
};
