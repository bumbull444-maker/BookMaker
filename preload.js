const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  readProject: (filePath) => ipcRenderer.invoke('project:read', filePath),
  writeProject: (data, filePath) => ipcRenderer.invoke('project:write', { data, filePath }),
  openProjectDialog: () => ipcRenderer.invoke('dialog:openProject'),
  saveProjectDialog: (data) => ipcRenderer.invoke('dialog:saveProject', data),
  exportTextDialog: (options) => ipcRenderer.invoke('dialog:exportText', options),
  exportImageDialog: (options) => ipcRenderer.invoke('dialog:exportImage', options),
  defaultPath: () => ipcRenderer.invoke('app:defaultPath'),
  onMenuAction: (callback) => {
    ipcRenderer.on('menu:action', (_event, action) => callback(action));
    return () => ipcRenderer.removeAllListeners('menu:action');
  },
  exportDocx: (payload) => ipcRenderer.invoke('export:docx', payload),
  exportPdf: (payload) => ipcRenderer.invoke('export:pdf', payload),
  importFileDialog: () => ipcRenderer.invoke('import:file'),
  openImageDialog: () => ipcRenderer.invoke('dialog:openImage'),
  aiConfig: () => ipcRenderer.invoke('ai:config:get'),
  aiSaveConfig: (config) => ipcRenderer.invoke('ai:config:save', config),
  aiTest: (config) => ipcRenderer.invoke('ai:test', config),
  aiGenerate: (payload) => ipcRenderer.invoke('ai:generate', payload),
  aiCancel: (requestId) => ipcRenderer.invoke('ai:cancel', requestId),
  appVersion: () => ipcRenderer.invoke('app:version'),
  checkForUpdates: () => ipcRenderer.invoke('update:check'),
  onUpdateStatus: (callback) => {
    ipcRenderer.on('update:status', (_event, status) => callback(status));
    return () => ipcRenderer.removeAllListeners('update:status');
  }
});
