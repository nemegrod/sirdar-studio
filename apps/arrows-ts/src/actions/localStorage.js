import {constructGraphFromFile} from "../storage/constructGraphFromFile"
import {gettingGraph, gettingGraphSucceeded} from "./storage";
import {gettingDiagramNameSucceeded} from "./diagramName";

const newKey = name => 'sirdar-studio.' + name
const oldKey = name => 'neo4j-arrows-app.' + name

const name_helpDismissed = 'helpDismissed'
const name_recentlyAccessedDiagrams = 'recentlyAccessedDiagrams'
const name_favoriteExportFormat = 'favoriteExportFormat'
const name_favoriteExportTab = 'favoriteExportTab'
const name_appData = 'appData'

export const rememberHelpDismissed = () => save(newKey(name_helpDismissed), true)

export const retrieveHelpDismissed = () => !!loadSetting(name_helpDismissed)

const isStorageFull = error =>
  ['QuotaExceededError', 'NS_ERROR_DOM_QUOTA_REACHED'].includes(error?.name) || [22, 1014].includes(error?.code)

// Returns whether it worked. When the storage is full, the old value remains.
const saveText = (key, text) => {
  try {
    localStorage.setItem(key, text)
    return true
  } catch (error) {
    if (isStorageFull(error)) return false
    throw error
  }
}

const save = (key, value) => saveText(key, JSON.stringify(value))

const load = key => {
  const serializedVal = localStorage.getItem(key)
  return JSON.parse(serializedVal)
}

// null without the key, undefined if the content cannot be read
const loadIfReadable = key => {
  try {
    return load(key)
  } catch (error) {
    if (error instanceof SyntaxError) return undefined
    throw error
  }
}

// An old key that could not be moved is still used (FR-040)
const loadSetting = name => loadIfReadable(newKey(name)) ?? loadIfReadable(oldKey(name))

export const loadLegacyAppData = () => {
  return loadSetting(name_appData)
}

export const loadGraphFromLocalStorage = (fileId) => {
  return function (dispatch) {
    dispatch(gettingGraph())

    const data = load('GRAPH|' + fileId)
    const graphData = constructGraphFromFile(data)

    if (data?.diagramName) {
      dispatch(gettingDiagramNameSucceeded(data.diagramName))
    }
    dispatch(gettingGraphSucceeded(graphData.graph))
  }
}

export const saveGraphToLocalStorage = (fileId, data) => save('GRAPH|' + fileId, data)

// Each diagram once, the latest first. The new list wins when the times are equal.
const mergeRecent = (newList, oldList) =>
  [...newList, ...oldList]
    .filter(entry => entry)
    .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
    .filter((entry, i, entries) =>
      i === entries.findIndex(({mode, fileId}) => mode === entry.mode && fileId === entry.fileId))

const loadRecent = () => {
  const newList = loadIfReadable(newKey(name_recentlyAccessedDiagrams))
  const oldList = loadIfReadable(oldKey(name_recentlyAccessedDiagrams))
  return newList && oldList ? mergeRecent(newList, oldList) : newList || oldList || []
}

export const loadRecentlyAccessedDiagrams = () =>
  loadRecent().filter(entry => entry?.mode === 'LOCAL_STORAGE')

export const saveRecentlyAccessedDiagrams = (data) => {
  save(newKey(name_recentlyAccessedDiagrams), data)
}

// What the tab numbers stored by older versions meant
const formatsByOldTab = ['png', 'svg', 'cypher', 'json', 'url', 'graphql']

export const loadFavoriteExportFormat = () =>
  loadSetting(name_favoriteExportFormat) ?? formatsByOldTab[loadSetting(name_favoriteExportTab)]

export const saveFavoriteExportFormat = (name) => {
  save(newKey(name_favoriteExportFormat), name)
}

const moveOldKey = name => {
  const from = oldKey(name)
  const to = newKey(name)
  const oldValue = loadIfReadable(from)
  // Nothing to move, or content that cannot be read, which stays where it is
  if (oldValue === null || oldValue === undefined) return

  const isMissing = (loadIfReadable(to) ?? null) === null
  if (isMissing || name === name_recentlyAccessedDiagrams) {
    const text = isMissing ? localStorage.getItem(from) : JSON.stringify(loadRecent())
    const moved = saveText(to, text) && localStorage.getItem(to) === text
    if (!moved) return
  }
  localStorage.removeItem(from)
}

// Moves what earlier versions stored under their own keys (LLD 5.01). An old key is removed only
// when its content is under the new one, so a move that fails is tried again at the next start.
export const moveOldKeys = () => {
  localStorage.removeItem(oldKey('rememberedConnectionParameters'))
  const names = [
    name_helpDismissed,
    name_favoriteExportFormat,
    name_favoriteExportTab,
    name_recentlyAccessedDiagrams,
    // Last, since it can be large
    name_appData
  ]
  names.forEach(moveOldKey)
}

// The reducers read the storage while they load, so the move is done here, before that
moveOldKeys()
