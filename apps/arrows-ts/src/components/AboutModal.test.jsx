import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { combineReducers, createStore } from 'redux';
import { Provider } from 'react-redux';
import applicationDialogs from '../reducers/applicationDialogs';
import { showAboutDialog } from '../actions/applicationDialogs';
import AboutModal from './AboutModal';

vi.hoisted(() => {
  HTMLCanvasElement.prototype.getContext = () => null;
});

const renderOpen = () => {
  const store = createStore(combineReducers({ applicationDialogs }));
  store.dispatch(showAboutDialog());
  render(
    <Provider store={store}>
      <AboutModal />
    </Provider>
  );
  return store;
};

afterEach(cleanup);

it('is closed at start', () => {
  const store = createStore(combineReducers({ applicationDialogs }));
  render(
    <Provider store={store}>
      <AboutModal />
    </Provider>
  );
  expect(screen.queryByText('About Sirdar Studio')).toBeNull();
});

it.each([
  'Sirdar Studio is based on arrows.app from Neo4j Labs and has been modified.',
  'arrows.app is Copyright 2017-2023 by Neo4j, Inc.',
  'Sirdar Studio is not affiliated with or endorsed by Neo4j.',
  'Sirdar Studio is maintained by Niklas Emegård. Comments and issues are welcome on GitHub.',
  'Issues are public, so do not include confidential diagrams.',
  'Licensed under the Apache License, Version 2.0 (Apache-2.0).',
])('states: %s', (statement) => {
  renderOpen();
  const paragraphs = Array.from(document.querySelectorAll('.modal p'))
    .map((p) => p.textContent)
    .join('\n');
  expect(paragraphs).toContain(statement);
});

it('does not name Google', () => {
  renderOpen();
  const paragraphs = document.querySelectorAll('.modal p');
  expect(Array.from(paragraphs, (p) => p.textContent).join()).not.toContain(
    'Google'
  );
});

it('shows the whole root LICENSE', () => {
  renderOpen();
  const license = readFileSync(
    resolve(__dirname, '../../../../LICENSE'),
    'utf8'
  );
  expect(document.querySelector('.modal pre').textContent).toEqual(license);
});

it('links to the maintainer and the repository only, in a new tab', () => {
  renderOpen();
  const links = Array.from(document.querySelectorAll('.modal [href]'));
  expect(links.map((link) => [link.textContent, link.href])).toEqual([
    ['Niklas Emegård', 'https://www.linkedin.com/in/niklasemegard/'],
    ['GitHub', 'https://github.com/nemegrod/sirdar-studio/'],
  ]);
  expect(links.every((link) => link.target === '_blank')).toBe(true);
});

it('closes with Done', () => {
  const store = renderOpen();
  fireEvent.click(screen.getByText('Done'));
  expect(store.getState().applicationDialogs.showAboutDialog).toBe(false);
  expect(screen.queryByText('About Sirdar Studio')).toBeNull();
});
