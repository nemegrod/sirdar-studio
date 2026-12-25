import { createWheelReader } from './wheelReader';

// Like Firefox: the distance is in lines once `deltaMode` has been read, and in
// pixels otherwise
const firefoxWheel = (ctrlKey) => {
  let inLines = false;
  return {
    ctrlKey,
    wheelDeltaY: -120,
    deltaX: 0,
    get deltaMode() {
      inLines = true;
      return WheelEvent.DOM_DELTA_LINE;
    },
    get deltaY() {
      return inLines ? 3 : 57;
    },
  };
};

it('scrolls by pixels where reading deltaMode changes the unit', () => {
  const { pan } = createWheelReader().read(firefoxWheel(false));
  expect(pan).toMatchObject({ dx: 0, dy: 57 });
});

it('gives one step for a notch in lines with Ctrl', () => {
  expect(createWheelReader().read(firefoxWheel(true))).toEqual({ steps: -1 });
});

const wheelEvent = (more) => ({
  ctrlKey: true,
  deltaMode: WheelEvent.DOM_DELTA_PIXEL,
  deltaX: 0,
  deltaY: 120,
  wheelDeltaY: -120,
  ...more,
});
const ctrl = (type) =>
  window.dispatchEvent(new KeyboardEvent(type, { key: 'Control' }));

it('gives one step for a notch reported as 120 or as 100', () => {
  const reader = createWheelReader();
  expect(reader.read(wheelEvent())).toEqual({ steps: -1 });
  const in100 = wheelEvent({ wheelDeltaY: undefined, deltaY: -100 });
  expect(reader.read(in100)).toEqual({ steps: 1 });
});

it('adds up the small parts of a notch and drops the rest on a turn', () => {
  const reader = createWheelReader();
  ctrl('keydown');
  const part = (sign) =>
    wheelEvent({ deltaY: -sign * 30, wheelDeltaY: sign * 30 });
  const steps = [1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1].map(
    (sign) => reader.read(part(sign)).steps
  );
  expect(steps).toEqual([0, 0, 0, 1, 0, 0, 0, 0, 0, 0, -1]);
  ctrl('keyup');
});

it('gives a factor for a pinch and steps only while Ctrl is held', () => {
  const reader = createWheelReader();
  const small = wheelEvent({ deltaY: -5, wheelDeltaY: 15 });
  expect(reader.read(small)).toEqual({ factor: Math.exp(0.05) });
  ctrl('keydown');
  expect(reader.read(small)).toEqual({ steps: 0 });
  window.dispatchEvent(new Event('blur'));
  expect(reader.read(small)).toHaveProperty('factor');
});

it('takes a notch as a wheel when Ctrl was pressed outside the window', () => {
  expect(createWheelReader().read(wheelEvent())).toEqual({ steps: -1 });
});
