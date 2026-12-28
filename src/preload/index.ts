import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Api, Progress } from '../shared/types'

const call = (channel: string) => (...args: unknown[]) => ipcRenderer.invoke(channel, ...args)

const listen = <T>(channel: string) => (cb: (v: T) => void) => {
  const fn = (_e: unknown, v: T): void => cb(v)
  ipcRenderer.on(channel, fn)
  return () => { ipcRenderer.off(channel, fn) }
}

const api: Api = {
  pathForFile: (file) => webUtils.getPathForFile(file),
  pickFile: call('pickFile'),
  convert: call('convert'),
  fix: call('fix'),
  openIssue: call('openIssue'),
  cancel: call('cancel'),
  onProgress: listen<Progress>('progress'),
  preview: call('preview'),
  save: call('save'),
  reveal: call('reveal'),
  getSettings: call('getSettings'),
  setKey: call('setKey'),
  setOptions: call('setOptions'),
  ollamaStatus: call('ollamaStatus'),
  pullModel: call('pullModel'),
  cancelPull: call('cancelPull'),
  onPullProgress: listen<number>('pull-progress')
}

contextBridge.exposeInMainWorld('api', api)
