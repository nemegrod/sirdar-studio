import { UnicodeRange } from '@japont/unicode-range'
import {selectableFonts} from "../../model/fonts";

const fontsCss = '/fonts/fonts.css'

// The @font-face rules that a picture with these characters needs, with the font files embedded.
// If a file cannot be loaded, the picture is made without them (LLD 5.14).
export const embeddedFontFaces = async (fontFamily, codePoints) => {
  if (!selectableFonts.some(font => font.fontFamily === fontFamily)) {
    return []
  }
  try {
    const response = await fetchOk(fontsCss)
    const neededRules = parseRules(await response.text())
      .filter(rule => familyOf(rule) === fontFamily && hasAny(rule, codePoints))
    return await Promise.all(neededRules.map(embedFont))
  } catch (e) {
    console.log(e)
    return []
  }
}

const fetchOk = async (url) => {
  const response = await fetch(url)
  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`)
  }
  return response
}

// In a separate document, so that the page itself is not changed
const parseRules = (cssText) => {
  const cssDocument = document.implementation.createHTMLDocument()
  const styleElement = cssDocument.createElement('style')
  styleElement.textContent = cssText
  cssDocument.head.appendChild(styleElement)
  return Array.from(styleElement.sheet.cssRules)
}

const familyOf = (rule) => rule.style.getPropertyValue('font-family').replace(/["']/g, '')

// A rule without a range covers all characters of its font
const hasAny = (rule, codePoints) => {
  const range = rule.style.getPropertyValue('unicode-range')
  if (!range) {
    return true
  }
  const fontCodePoints = new Set(UnicodeRange.parse(range.split(', ')))
  return Array.from(codePoints).some(codePoint => fontCodePoints.has(codePoint))
}

const embedFont = async (rule) => {
  const [, url] = rule.style.getPropertyValue('src').match(/url\("([^"]*)"/)
  const response = await fetchOk(url)
  return rule.cssText.replace(url, await dataUrl(await response.blob()))
}

const dataUrl = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.addEventListener('load', () => resolve(reader.result))
  reader.addEventListener('error', () => reject(reader.error))
  reader.readAsDataURL(blob)
})
