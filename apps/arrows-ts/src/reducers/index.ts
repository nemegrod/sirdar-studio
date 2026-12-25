import { combineReducers } from 'redux'
import recentStorage from "./recentStorage";
import storage from "./storage";
import diagramName from "./diagramName";
import graph from "./graph";
import selection from "./selection";
import mouse from "./mouse";
import guides from "./guides";
import applicationLayout from "./applicationLayout";
import viewTransformation from "./viewTransformation";
import viewPlacement from "./viewPlacement";
import gestures from "./gestures";
import actionMemos from "./actionMemos";
import applicationDialogs from "./applicationDialogs";
import gangs from './gangs'
import cachedImages from "./cachedImages";
import viewMode from "./viewMode";
import rdfLayers from "./rdfLayers";
import quickPick from "./quickPick";
import hiddenContentNotice from "./hiddenContentNotice";

const arrowsApp = combineReducers({
  recentStorage,
  storage,
  diagramName,
  graph,
  selection,
  mouse,
  gestures,
  guides,
  applicationLayout,
  viewTransformation,
  viewPlacement,
  actionMemos,
  applicationDialogs,
  gangs,
  cachedImages,
  viewMode,
  rdfLayers,
  quickPick,
  hiddenContentNotice
})

export default arrowsApp
