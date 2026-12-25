import { applyMiddleware, createStore } from 'redux';
import thunkMiddleware from 'redux-thunk';
import { gettingGraphSucceeded } from '../actions/storage';
import { emptyGraph } from '../model/Graph';
import { Point } from '../model/Point';
import reducer from '../reducers';
import MouseHandler from './MouseHandler';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => ({
    measureText: (text) => ({ width: text.length * 10 }),
  });
});

const graph = () => ({
  ...emptyGraph(),
  nodes: [
    {
      id: 'n0',
      position: new Point(100, 100),
      caption: '',
      labels: [],
      properties: {},
      style: {},
    },
  ],
});

const start = () => {
  const store = createStore(reducer, applyMiddleware(thunkMiddleware));
  store.dispatch(gettingGraphSucceeded(graph()));
  const canvas = document.body.appendChild(document.createElement('canvas'));
  new MouseHandler(canvas).setDispatch(store.dispatch);
  return { store, canvas };
};

// True when the default was not prevented
const mouse = (target, type, x, y, more) =>
  target.dispatchEvent(
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      button: 2,
      buttons: 2,
      ...more,
    })
  );
const release = (target, x, y) =>
  mouse(target, 'mouseup', x, y, { buttons: 0 });
const offset = (store) => store.getState().viewTransformation.offset;

// A drag that ends, so that no listener of one test reaches the next
afterEach(() => {
  release(window, 0, 0);
  window.dispatchEvent(new MouseEvent('mousedown'));
  document.body.innerHTML = '';
});

it('pans from a node, also outside the canvas, and changes nothing else', () => {
  const { store, canvas } = start();
  const before = store.getState();
  mouse(canvas, 'mousedown', 100, 100);
  mouse(canvas, 'mousemove', 140, 130);
  mouse(document.body, 'mousemove', 900, 700);
  release(document.body, 900, 700);
  expect(offset(store)).toMatchObject({ dx: 800, dy: 600 });
  const after = store.getState();
  expect(after.graph).toBe(before.graph);
  expect(after.selection).toBe(before.selection);
  expect(after.mouse).toBe(before.mouse);
  expect(after.viewPlacement.byUser).toBe(true);
  // The menu of this release is stopped, and the drag is over
  expect(mouse(document.body, 'contextmenu', 900, 700)).toBe(false);
  mouse(document.body, 'mousemove', 10, 10);
  expect(offset(store)).toMatchObject({ dx: 800, dy: 600 });
});

it('does nothing at a right click, and opens no menu on the canvas', () => {
  const { store, canvas } = start();
  const before = store.getState();
  mouse(canvas, 'mousedown', 100, 100);
  mouse(canvas, 'mousemove', 101, 101);
  release(canvas, 101, 101);
  expect(mouse(canvas, 'contextmenu', 101, 101)).toBe(false);
  expect(store.getState()).toBe(before);
});

it('ends a drag whose release the page was not told about', () => {
  const { store, canvas } = start();
  mouse(canvas, 'mousedown', 0, 0);
  mouse(canvas, 'mousemove', 20, 0);
  mouse(canvas, 'mousemove', 50, 0, { buttons: 0 });
  mouse(canvas, 'mousemove', 90, 0);
  expect(offset(store)).toMatchObject({ dx: 20, dy: 0 });
});
