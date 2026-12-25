import { saveFavoriteExportFormat } from '../actions/localStorage';
import { exportFormats, openingFormat } from './exportFormats';

const formatKey = 'sirdar-studio.favoriteExportFormat';
const oldTabKey = 'sirdar-studio.favoriteExportTab';

beforeEach(() => localStorage.clear());

test('each notation has its own formats', () => {
  expect(exportFormats('LPG')).toEqual([
    'png',
    'svg',
    'cypher',
    'json',
    'url',
    'graphql',
  ]);
  expect(exportFormats('RDF')).toEqual(['png', 'svg', 'turtle', 'json', 'url']);
});

test('opens on PNG the first time, and then on the format used last', () => {
  expect(openingFormat('RDF')).toBe('png');
  saveFavoriteExportFormat('json');
  expect(openingFormat('RDF')).toBe('json');
  expect(openingFormat('LPG')).toBe('json');
});

test('a format that the notation lacks gives PNG and stays stored', () => {
  saveFavoriteExportFormat('turtle');
  expect(openingFormat('LPG')).toBe('png');
  expect(openingFormat('RDF')).toBe('turtle');
});

test('an old tab number counts until a format is stored by name', () => {
  localStorage.setItem(oldTabKey, '3');
  expect(openingFormat('LPG')).toBe('json');
  localStorage.setItem(oldTabKey, '5');
  expect(openingFormat('LPG')).toBe('graphql');
  expect(openingFormat('RDF')).toBe('png');
  saveFavoriteExportFormat('svg');
  expect(openingFormat('LPG')).toBe('svg');
  expect(localStorage.getItem(formatKey)).toBe('"svg"');
  expect(localStorage.getItem(oldTabKey)).toBe('5');
});

test('an unusable old value gives PNG', () => {
  localStorage.setItem(oldTabKey, '17');
  expect(openingFormat('LPG')).toBe('png');
});
