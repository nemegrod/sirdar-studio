// The Turtle import of the dialog and of the canvas (LLD 5.09). "Turtle" here
// also means N-Triples, TriG and N-Quads.
import { layoutNewNodes } from '../layout/liveLayout';
import { Point } from '../model/Point';
import { showLayers } from '../model/rdf/layers';
import { ImportRefusal, isRdf, refusalText } from '../model/rdf/notation';
import { nodeRadii, planTurtleImport } from '../model/rdf/planTurtleImport';
import {
  askAboveArrows,
  askAboveNodes,
  formatOfFile,
  isTooLarge,
  maxTurtleBytes,
  startsAsTurtle,
} from '../model/rdf/turtleText';
import { getPresentGraph } from '../selectors';
import { readTurtle, readTurtleFor } from '../storage/readTurtle';
import {
  hideImportDialog,
  hideTurtleImport,
  showPasteRefusedDialog,
  showTurtleImport,
} from './applicationDialogs';
import { handlePaste, isJsonOrSvg, tryImport } from './import';
import { setLayerShown } from './rdfLayers';

// The text, its format and the plan that wait for the user's answer
let waiting = null;

// What the user is asked about before the plan is applied, or null
const questionFor = ({ newNodeIds, newRelationshipIds }) =>
  newNodeIds.length > askAboveNodes ||
  newRelationshipIds.length > askAboveArrows
    ? { newNodes: newNodeIds.length, newArrows: newRelationshipIds.length }
    : null;

// The document, or null if the text is not Turtle with at least one statement.
// A text with too many statements is Turtle as far as it is read, so that
// refusal is passed on.
const readStatements = (read) => {
  try {
    const document = read();
    return document.statements.length > 0 ? document : null;
  } catch (e) {
    if (e instanceof ImportRefusal && e.case === 'bad-turtle') {
      return null;
    }
    throw e;
  }
};

const isValidTurtle = (read) => {
  try {
    return readStatements(read) !== null;
  } catch (e) {
    if (e.case === 'turtle-too-many-statements') {
      return true;
    }
    throw e;
  }
};

// The nodes of the plan, with the new ones placed by the force layout. An import
// that is large enough for the question keeps the grid of the plan. The nodes that
// were there are the same objects as before, and so stay exactly where they are.
const placeNewNodes = (plan, graph, density) => {
  const { nodes, relationships, rdf, newNodeIds } = plan;
  if (newNodeIds.length === 0 || questionFor(plan)) {
    return nodes;
  }
  const isNew = new Set(newNodeIds);
  const radii = nodeRadii({ ...graph, nodes, relationships, rdf });
  const places = layoutNewNodes({
    nodes: nodes.map(({ id, position: { x, y } }) => ({
      id,
      x,
      y,
      radius: radii.get(id),
      fixed: !isNew.has(id),
    })),
    links: relationships.map(({ fromId, toId }) => ({
      source: fromId,
      target: toId,
    })),
    density,
  });
  return nodes.map((node) => {
    const place = places.get(node.id);
    return place ? { ...node, position: new Point(place.x, place.y) } : node;
  });
};

const apply = (plan) => (dispatch, getState) => {
  const { viewMode } = getState();
  const nodes = placeNewNodes(
    plan,
    getPresentGraph(getState()),
    viewMode.density
  );
  const newNodeIds = new Set(plan.newNodeIds);
  new Set(
    plan.nodes.filter(({ id }) => newNodeIds.has(id)).map(({ layer }) => layer)
  ).forEach((layer) => dispatch(setLayerShown(layer, true)));

  const state = getState();
  // An arrow that is added in a hidden layer must not be selected
  const shownIds = new Set(
    showLayers(
      { ...getPresentGraph(state), ...plan },
      state.rdfLayers.shown
    ).relationships.map(({ id }) => id)
  );
  dispatch({
    category: 'GRAPH',
    type: 'IMPORT_TURTLE',
    nodes,
    relationships: plan.relationships,
    rdf: plan.rdf,
    newNodeIds: plan.newNodeIds,
    newRelationshipIds: plan.newRelationshipIds.filter((id) =>
      shownIds.has(id)
    ),
  });
};

// Asks, or applies the plan and shows the summary. `confirmed`: the user has
// been asked and has said yes.
const carryOut =
  ({ text, format, graph, plan, fromCanvas, confirmed }) =>
  (dispatch) => {
    waiting = null;
    if (plan.nothingNew) {
      dispatch(showTurtleImport({ summary: { nothingNew: true }, fromCanvas }));
      return;
    }
    const question = !confirmed && questionFor(plan);
    if (question) {
      waiting = { text, format, graph, plan };
      dispatch(showTurtleImport({ question, fromCanvas }));
      return;
    }
    dispatch(apply(plan));
    dispatch(showTurtleImport({ summary: plan.summary, fromCanvas }));
  };

const importDocument = (text, document, fromCanvas) => (dispatch, getState) => {
  const graph = getPresentGraph(getState());
  const plan = planTurtleImport(graph, document);
  const { format } = document;
  dispatch(carryOut({ text, format, graph, plan, fromCanvas }));
};

export const confirmTurtleImport = () => (dispatch, getState) => {
  const state = getState();
  const { turtleImport } = state.applicationDialogs;
  if (!waiting || !turtleImport?.question || state.viewMode.active) {
    return;
  }
  const { text, format } = waiting;
  let { graph, plan } = waiting;
  const present = getPresentGraph(state);
  // A plan holds complete lists, so it fits only the diagram it was made for.
  // What is read depends on the diagram too.
  if (present !== graph) {
    graph = present;
    plan = planTurtleImport(graph, readTurtleFor(graph, text, format));
  }
  const { fromCanvas } = turtleImport;
  dispatch(
    carryOut({ text, format, graph, plan, fromCanvas, confirmed: true })
  );
};

// Back to the form, or away altogether if there was no form
export const declineTurtleImport = () => (dispatch, getState) => {
  const { turtleImport } = getState().applicationDialogs;
  waiting = null;
  dispatch(turtleImport?.fromCanvas ? hideImportDialog() : hideTurtleImport());
};

// What the import dialog does with its text. Returns what `tryImport` returns.
export const importText =
  (text, separation, fileName) => (dispatch, getState) => {
    if (isJsonOrSvg(text)) {
      return dispatch(tryImport(text, separation));
    }
    const graph = getPresentGraph(getState());
    const rdf = isRdf(graph);
    const isTurtle = startsAsTurtle(text, { fileName, rdf });
    try {
      if (!rdf) {
        // Relative IRIs need some base to be read; nothing is kept here
        if (
          isTurtle ||
          (!isTooLarge(text) &&
            isValidTurtle(() => readTurtle(text, 'http://example.org/')))
        ) {
          throw new ImportRefusal('turtle-into-lpg');
        }
        return dispatch(tryImport(text, separation));
      }
      if (isTooLarge(text)) {
        throw new ImportRefusal('turtle-too-large');
      }
      const read = () => readTurtleFor(graph, text, formatOfFile(fileName));
      const document = isTurtle ? read() : readStatements(read);
      if (!document) {
        return dispatch(tryImport(text, separation));
      }
      dispatch(importDocument(text, document, false));
      return {};
    } catch (e) {
      return e instanceof ImportRefusal
        ? { errorMessage: refusalText(e, 'import'), refused: true }
        : { errorMessage: e.toString() };
    }
  };

// The refusal for a chosen file that is too large to be read, or null
export const fileRefusal = (file) => (dispatch, getState) =>
  isRdf(getPresentGraph(getState())) &&
  formatOfFile(file.name) &&
  file.size > maxTurtleBytes
    ? refusalText(new ImportRefusal('turtle-too-large'), 'import')
    : null;

// Takes the place of `handlePaste`: only Turtle in an RDF diagram in edit mode
// is taken care of here
export const pasteOnCanvas = (event) => (dispatch, getState) => {
  const state = getState();
  const graph = getPresentGraph(state);
  const { clipboardData } = event;
  const asBefore = () => dispatch(handlePaste(event));
  if (
    state.viewMode.active ||
    !isRdf(graph) ||
    !clipboardData.types.includes('text/plain')
  ) {
    return asBefore();
  }
  const text = clipboardData.getData('text/plain');
  if (isJsonOrSvg(text)) {
    return asBefore();
  }
  if (isTooLarge(text)) {
    dispatch(
      showPasteRefusedDialog(
        refusalText(new ImportRefusal('turtle-too-large'), 'paste')
      )
    );
    return;
  }
  let document;
  try {
    document = readStatements(() => readTurtleFor(graph, text));
  } catch (e) {
    if (!(e instanceof ImportRefusal)) {
      throw e;
    }
    dispatch(showPasteRefusedDialog(refusalText(e, 'paste')));
    return;
  }
  if (!document) {
    return asBefore();
  }
  dispatch(importDocument(text, document, true));
};
