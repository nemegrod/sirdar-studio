import {ViewTransformation} from "../../state/ViewTransformation";
import {getBackgroundImage, getVisualGraph} from "../../selectors/index";
import {Vector} from "../../model/Vector";
import CanvasAdaptor from "./CanvasAdaptor";
import {pictureBounds} from "./BoundingBox";

export const renderPngAtScaleFactor = (graph, cachedImages, scaleFactor, maxPixels, transparentBackground) => {
  const renderState = {
    graph,
    cachedImages,
    selection: {
      entities: []
    }
  }
  const visualGraph = getVisualGraph(renderState)
  const backgroundImage = getBackgroundImage(renderState)

  const boundingBox = pictureBounds(visualGraph)

  const canvas = window.document.createElement('canvas')
  const width = Math.ceil(scaleFactor * boundingBox.width);
  const height = Math.ceil(scaleFactor * boundingBox.height);

  if (width * height > maxPixels) {
    throw new Error('Too Big to render safely.')
  }

  const viewTransformation = new ViewTransformation(scaleFactor,
    new Vector(-scaleFactor * boundingBox.left, -scaleFactor * boundingBox.top))
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const canvasAdaptor = new CanvasAdaptor(ctx);
  if (!transparentBackground) {
    ctx.fillStyle = visualGraph.style['background-color']
    ctx.fillRect(0, 0, width, height)
  }
  backgroundImage.draw(canvasAdaptor, {
    viewTransformation
  })
  visualGraph.draw(canvasAdaptor, {
    viewTransformation
  })
  return {
    width,
    height,
    dataUrl: canvas.toDataURL()
  }
}
