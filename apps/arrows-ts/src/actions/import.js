import {importNodesAndRelationships, setArrowsProperty, setGraphStyle} from "./graph";
import {setLayerShown} from "./rdfLayers";
import {checkImport, ImportRefusal, isRdf, refusalText} from "../model/rdf/notation";
import {Point} from "../model/Point";
import {getPresentGraph} from "../selectors";
import {constructGraphFromFile} from "../storage/constructGraphFromFile";
import {translate} from "../model/Node";
import {Vector} from "../model/Vector";
import {hideImportDialog, showPasteRefusedDialog} from "./applicationDialogs";
import {shrinkImageUrl} from "../graphics/utils/resizeImage";
import {Base64} from "js-base64";

// Throws ImportRefusal before anything is dispatched
const importGraph = ({plainText, ...imported}) => (dispatch, getState) => {
  const state = getState()
  const present = getPresentGraph(state)

  let graph = imported
  if (!plainText) {
    // The node ids in the file's own part change with its nodes
    graph = {...imported, ...checkImport(present, imported), importedRdf: imported.rdf}
  } else if (isRdf(present)) {
    const layer = state.rdfLayers.active
    graph = {...imported, nodes: imported.nodes.map(node => ({...node, layer}))}
  }

  if (isRdf(present)) {
    new Set(graph.nodes.map(node => node.layer))
      .forEach(layer => dispatch(setLayerShown(layer, true)))
  }
  dispatch(importNodesAndRelationships(graph))
}

export const tryImport = (text, separation) => {
  return function (dispatch) {
    const format = formats.find(format => format.recognise(text))
    if (!format || format.outputType !== 'graph') {
      return {
        errorMessage: 'No format found'
      }
    }

    try {
      dispatch(importGraph(format.parse(text, separation)))
    } catch (e) {
      return e instanceof ImportRefusal
        ? {errorMessage: refusalText(e, 'import'), refused: true}
        : {errorMessage: e.toString()}
    }

    dispatch(hideImportDialog())
    return {}
  }
}

export const interpretClipboardData = (clipboardData, nodeSpacing, handlers) => {
  const textPlainMimeType = 'text/plain'
  if (clipboardData.types.includes(textPlainMimeType)) {
    const text = clipboardData.getData(textPlainMimeType)
    const format = formats.find(format => format.recognise(text))
    if (format) {
      try {
        switch (format.outputType) {
          case 'graph':
            // eslint-disable-next-line no-case-declarations
            const importedGraph = format.parse(text, nodeSpacing)
            handlers.onGraph && handlers.onGraph(importedGraph)
            break

          case 'svg':
            // eslint-disable-next-line no-case-declarations
            const svgImageUrl = format.parse(text)
            handlers.onSvgImageUrl && handlers.onSvgImageUrl(svgImageUrl)
            break
        }
      } catch (e) {
        if (e instanceof ImportRefusal && handlers.onRefusal) {
          handlers.onRefusal(e)
        } else {
          console.error(e)
        }
      }
    }
  } else if (clipboardData.types.includes('Files')) {
    const reader = new FileReader()
    reader.readAsDataURL(clipboardData.files[0]);
    reader.onloadend = function() {
      const imageUrl = reader.result
      handlers.onPngImageUrl && handlers.onPngImageUrl(imageUrl)
    }
  }
}

export const handlePaste = (pasteEvent) => {
  return function (dispatch, getState) {
    const state = getState()
    // A pasted picture would otherwise become a style change
    if (state.viewMode.active) return

    const separation = nodeSeparation(state)
    const selection = state.selection

    const clipboardData = pasteEvent.clipboardData
    interpretClipboardData(clipboardData, separation, {
      onGraph: (graph) => {
        dispatch(importGraph(graph))
      },
      onRefusal: (refusal) => {
        dispatch(showPasteRefusedDialog(refusalText(refusal, 'paste')))
      },
      onPngImageUrl: (imageUrl) => {
        if (selection.entities.length > 0) {
          shrinkImageUrl(imageUrl, 1024 * 10).then(shrunkenImageUrl => {
            dispatch(setArrowsProperty(selection, 'node-background-image', shrunkenImageUrl))
          })
        } else {
          shrinkImageUrl(imageUrl, 1024 * 100).then(shrunkenImageUrl => {
            dispatch(setGraphStyle('background-image', shrunkenImageUrl))
          })
        }
      },
      onSvgImageUrl: (imageUrl) => {
        if (selection.entities.length > 0) {
          dispatch(setArrowsProperty(selection, 'node-icon-image', imageUrl))
        } else {
          dispatch(setGraphStyle('background-image', imageUrl))
        }
      }
    })
  }
}

const formats = [
  {
    // JSON
    recognise: (plainText) => new RegExp('^{.*}$', 's').test(plainText.trim()),
    outputType: 'graph',
    parse: (plainText) => {
      const object = JSON.parse(plainText)
      const graphData = constructGraphFromFile(object)
      const { nodes, relationships, notation, rdf } = graphData.graph
      const left = Math.min(...nodes.map(node => node.position.x))
      const top = Math.min(...nodes.map(node => node.position.y))
      const vector = new Vector(-left, -top)
      const originNodes = nodes.map(node => translate(node, vector))
      return {
        nodes: originNodes, relationships, notation, rdf
      }
    }
  },
  {
    // SVG
    recognise: (plainText) => {
      const xmlDocument = new DOMParser().parseFromString(plainText.trim(), "image/svg+xml")
      return xmlDocument.documentElement.tagName === 'svg'
    },
    outputType: 'svg',
    parse: (plainText) => {
      return 'data:image/svg+xml;base64,' + Base64.encode(plainText.trim())
    }
  },
  {
    // plain text
    recognise: (plainText) => plainText && plainText.length < 10000,
    outputType: 'graph',
    parse: (plainText, separation) => {
      const lines = plainText.split('\n').filter(line => line && line.trim().length > 0)

      const nodes = lines.flatMap((line, row) => {
        const cells = line.split('\t')
        return cells.map((cell, column) => {
          return {
            id: 'n' + lines.length * column + row,
            position: new Point(separation * column, separation * row),
            caption: cell,
            style: {},
            labels: [],
            properties: {}
          }
        })
      })
      return {
        nodes,
        relationships: [],
        plainText: true
      }
    }
  }
]

// The formats that are recognised before Turtle (LLD 5.09)
export const isJsonOrSvg = (text) =>
  formats.slice(0, 2).some(format => format.recognise(text))

export const nodeSeparation = (state) => {
  const graph = getPresentGraph(state)
  return graph.style.radius * 2.5
}