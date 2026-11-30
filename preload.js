const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('nz',{
 save:j=>ipcRenderer.invoke('bk:save',j),
 open:()=>ipcRenderer.invoke('bk:open'),
 pdf:(html,name,w)=>ipcRenderer.invoke('doc:pdf',html,name,w),
 print:(html,w)=>ipcRenderer.invoke('doc:print',html,w)
});
