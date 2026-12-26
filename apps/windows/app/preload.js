// What the page may ask the program to do.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('MiranApp', { print: () => ipcRenderer.send('print'), save: (name, text) => ipcRenderer.send('save', name, text), retry: () => ipcRenderer.send('retry'), note: (list) => ipcRenderer.send('note', list) });
