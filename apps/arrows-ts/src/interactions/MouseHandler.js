import {Point} from "../model/Point";
import {doubleClick, endDrag, mouseDown, mouseMove, mouseUp, wheel} from "../actions/mouse";
import {panBy, zoomByFactor, zoomBySteps} from "../actions/zoom";
import {isMac} from "./Keybindings";
import RightButtonPan from "./RightButtonPan";
import {createWheelReader} from "./wheelReader";

export default class MouseHandler {
  constructor(canvas) {
    this.canvas = canvas
    this.wheelReader = createWheelReader()
    this.rightButtonPan = new RightButtonPan(canvas, vector => this.dispatch(panBy(vector)))

    this.canvas.addEventListener('wheel', this.handleWheel.bind(this))
    this.canvas.addEventListener('dblclick', this.handleDoubleClick.bind(this))
    this.canvas.addEventListener('mousemove', this.handleMouseMove.bind(this))
    this.canvas.addEventListener('mousedown', this.handleMouseDown.bind(this))
    this.canvas.addEventListener('mouseup', this.handleMouseUp.bind(this))
    this.canvas.addEventListener('mouseleave', this.handleMouseLeave.bind(this))
  }

  setDispatch(dispatch) {
    this.dispatch = dispatch
  }

  handleWheel (evt) {
    const {pan, steps, factor} = this.wheelReader.read(evt)
    if (pan) {
      this.dispatch(wheel(pan))
    } else if (factor) {
      this.dispatch(zoomByFactor(factor, this.canvasPosition(evt)))
    } else if (steps) {
      this.dispatch(zoomBySteps(steps, this.canvasPosition(evt)))
    }
    evt.preventDefault()
  }

  isPanning () {
    return this.rightButtonPan.active
  }

  handleDoubleClick (evt) {
    if (this.isPanning()) return

    this.dispatch(doubleClick(this.canvasPosition(evt)))
    evt.preventDefault()
  }

  handleMouseMove (evt) {
    if (evt.button !== 0 || this.isPanning()) {
      return
    }
    this.dispatch(mouseMove(this.canvasPosition(evt)))
    evt.preventDefault()
  }

  handleMouseDown (evt) {
    const startsPan = evt.button === 2
    if ((evt.button !== 0 && !startsPan) || this.isPanning()) {
      return
    }

    // Preventing the default below also keeps the focus where it is
    const focused = document.activeElement
    if (focused && focused.closest('[data-own-keys]')) {
      focused.blur()
    }

    if (startsPan) {
      this.rightButtonPan.start(evt)
      evt.preventDefault()
      return
    }

    this.dispatch(mouseDown(this.canvasPosition(evt), isMac ? evt.metaKey : evt.ctrlKey))
    evt.preventDefault()
  }

  handleMouseUp (evt) {
    if (evt.button !== 0) {
      return
    }

    this.dispatch(mouseUp(this.canvasPosition(evt)))
    evt.preventDefault()
  }

  handleMouseLeave (evt) {
    if (this.isPanning()) return

    this.dispatch(endDrag())
    evt.preventDefault()
  }

  canvasPosition(event) {
    let rect = this.canvas.getBoundingClientRect()
    // TODO Origin of right / bottom ISSUE ???
    return new Point(
      event.clientX - rect.left,
      event.clientY - rect.top
    )
  }
}

