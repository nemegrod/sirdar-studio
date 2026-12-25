import { applyMiddleware, createStore } from 'redux';
import thunkMiddleware from 'redux-thunk';
import { emptyGraph } from '../model/Graph';
import { computeCanvasSize } from '../model/applicationLayout';
import { Point } from '../model/Point';
import { Vector } from '../model/Vector';
import reducer from '../reducers';
import { getSmallestScale, isAtSmallestScale } from '../selectors/zoom';
import { wheel } from './mouse';
import { gettingGraphSucceeded } from './storage';
import { fitView, panBy, zoomBySteps } from './zoom';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => ({
    measureText: (text) => ({ width: text.length * 10 }),
  });
});

const node = (id, x) => ({
  id,
  position: new Point(x, 0),
  caption: '',
  labels: [],
  properties: {},
  style: {},
});

const start = (width = 100) => {
  const store = createStore(reducer, applyMiddleware(thunkMiddleware));
  store.dispatch(
    gettingGraphSucceeded({
      ...emptyGraph(),
      nodes: [node('n0', 0), node('n1', width)],
    })
  );
  return store;
};
const view = (store) => store.getState().viewTransformation;

it('changes the size by 10 % a step, and as many steps back undo it', () => {
  const store = start();
  store.dispatch(zoomBySteps(1));
  expect(view(store).scale).toBeCloseTo(1.1, 10);
  for (let i = 0; i < 9; i++) store.dispatch(zoomBySteps(1));
  for (let i = 0; i < 10; i++) store.dispatch(zoomBySteps(-1));
  expect(view(store).scale).toBeCloseTo(1, 10);
});

it('keeps the pointer or the middle of the canvas in place', () => {
  const store = start();
  const { width, height } = computeCanvasSize(
    store.getState().applicationLayout
  );
  for (const [fixed, argument] of [
    [new Point(100, 200), new Point(100, 200)],
    [new Point(width / 2, height / 2), undefined],
  ]) {
    const under = view(store).inverse(fixed);
    store.dispatch(zoomBySteps(3, argument));
    expect(view(store).transform(under).x).toBeCloseTo(fixed.x, 8);
    expect(view(store).transform(under).y).toBeCloseTo(fixed.y, 8);
  }
});

it('stops at the size that fits the drawing, or 100 % for a small one', () => {
  const small = start();
  expect(getSmallestScale(small.getState())).toBe(1);
  const before = small.getState();
  small.dispatch(zoomBySteps(-1));
  expect(small.getState()).toBe(before);

  const large = start(3000);
  for (let i = 0; i < 40; i++) large.dispatch(zoomBySteps(-1));
  expect(view(large).scale).toBe(getSmallestScale(large.getState()));
  expect(view(large).scale).toBeLessThan(0.3);
  expect(isAtSmallestScale(large.getState())).toBe(true);
});

it('pans and scrolls beyond the edges, and a zoom does not come back', () => {
  const store = start();
  store.dispatch(panBy(new Vector(5000, -4000)));
  store.dispatch(wheel(new Vector(-100, 50)));
  expect(view(store).offset).toMatchObject({ dx: 5100, dy: -4050 });
  const under = view(store).inverse(new Point(0, 0));
  store.dispatch(zoomBySteps(2, new Point(0, 0)));
  expect(view(store).transform(under).x).toBeCloseTo(0, 8);
});

it('fits the whole drawing at no more than 100 %', () => {
  const store = start();
  store.dispatch(zoomBySteps(5));
  store.dispatch(fitView());
  expect(view(store).scale).toBe(1);
  expect(store.getState().viewPlacement.byUser).toBe(false);
});
