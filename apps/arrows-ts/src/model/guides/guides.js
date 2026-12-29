export const byAscendingError = (a, b) => a.error - b.error

export class Guides {
  constructor(guidelines = [], naturalPosition, naturalShape) {
    this.guidelines = guidelines
    this.naturalPosition = naturalPosition
    this.naturalShape = naturalShape
  }
}