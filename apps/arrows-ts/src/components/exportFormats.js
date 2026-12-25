import { loadFavoriteExportFormat } from '../actions/localStorage';
import { RDF } from '../model/rdf/notation';

export const exportFormats = (notation) =>
  notation === RDF
    ? ['png', 'svg', 'turtle', 'json', 'url']
    : ['png', 'svg', 'cypher', 'json', 'url', 'graphql'];

export const openingFormat = (notation) => {
  const lastFormat = loadFavoriteExportFormat();
  return exportFormats(notation).includes(lastFormat) ? lastFormat : 'png';
};
