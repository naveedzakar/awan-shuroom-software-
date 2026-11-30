const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('nz',{save:j=>ipcRenderer.invoke('bk:save',j),open:()=>ipcRenderer.invoke('bk:open')});
