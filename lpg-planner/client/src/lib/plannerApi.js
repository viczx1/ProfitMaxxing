/**
 * Saves the workbook as one JSON document in this browser's localStorage.
 * Methods are async so a shared remote store could replace this file
 * without touching the rest of the app.
 */
import { buildSampleWorkbook } from './sampleWorkbook';
import {
  buildWorkbook, withMaster, withLanes, withRoutes, withScenario, withScenarioCopy,
} from './plannerStore';

const STORAGE_KEY = 'lpg-planner-workbook';

function write(wb) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(wb));
  } catch {
    const err = new Error('This browser refused to save the workbook (storage is full or blocked). Download a Backup to keep your changes.');
    err.storageFailed = true;
    throw err;
  }
  return wb;
}

function read() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return write(buildWorkbook(buildSampleWorkbook()));
  try {
    return buildWorkbook(JSON.parse(raw));
  } catch (err) {
    // Leave the stored text alone: overwriting it would destroy the only copy
    throw new Error(`The workbook saved in this browser could not be read (${err.message}). Import a backup, or press Sample to start over.`);
  }
}

export const plannerApi = {
  load: async () => read(),
  saveMaster: async (payload) => write(withMaster(read(), payload)),
  saveLanes: async (lanes, autoCreateRoutes = true) => write(withLanes(read(), lanes, autoCreateRoutes)),
  saveRoutes: async (routes) => write(withRoutes(read(), routes)),
  saveScenario: async (code, scenario) => write(withScenario(read(), code, scenario)),
  copyScenario: async (fromCode, toCode) => write(withScenarioCopy(read(), fromCode, toCode)),
  resetSample: async () => write(buildWorkbook(buildSampleWorkbook())),
  importBackup: async (data) => write(buildWorkbook(data)),
  buildBackup: (wb) => ({ version: 2, exportedAt: new Date().toISOString(), ...wb }),
};
