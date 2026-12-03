const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('nz',{
 save:(j,k)=>ipcRenderer.invoke('bk:save',j,k),
 open:()=>ipcRenderer.invoke('bk:open'),
 bkGet:()=>ipcRenderer.invoke('bk:get'),
 bkPick:()=>ipcRenderer.invoke('bk:pick'),
 printers:()=>ipcRenderer.invoke('pr:list'),
 pdf:(html,name,w)=>ipcRenderer.invoke('doc:pdf',html,name,w),
 print:(html,w,o)=>ipcRenderer.invoke('doc:print',html,w,o)
});
