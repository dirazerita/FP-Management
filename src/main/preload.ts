import { contextBridge, ipcRenderer } from 'electron';
import type { Api, AppState } from '../shared/types';

const call = (name: string) => (...args: unknown[]) => ipcRenderer.invoke(name, ...args);
const names = ['getState', 'startLogin', 'cancelLogin', 'useToken', 'openDemo', 'disconnect', 'refresh', 'stop', 'saveNote', 'exportCsv', 'openLink'];
const api = Object.fromEntries(names.map((n) => [n, call(n)])) as unknown as Api;
api.onState = (cb) => {
  const h = (_e: unknown, s: AppState) => cb(s);
  ipcRenderer.on('state', h);
  return () => ipcRenderer.removeListener('state', h);
};
contextBridge.exposeInMainWorld('fp', api);
