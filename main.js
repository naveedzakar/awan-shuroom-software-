const {app,BrowserWindow,ipcMain,shell}=require('electron');const path=require('path'),fs=require('fs');
function create(){const w=new BrowserWindow({width:1280,height:800,autoHideMenuBar:true,icon:path.join(__dirname,'icon.png'),webPreferences:{contextIsolation:true,preload:path.join(__dirname,'preload.js')}});w.loadFile(path.join(__dirname,'index.html'))}
const dir=()=>{const d=path.join(app.getPath('documents'),'NZ-POS-Backups');fs.mkdirSync(d,{recursive:true});return d};
ipcMain.handle('bk:save',(e,j)=>{const d=dir(),day=new Date().toISOString().slice(0,10);
 fs.writeFileSync(path.join(d,'latest.json'),j);fs.writeFileSync(path.join(d,'backup-'+day+'.json'),j);
 fs.readdirSync(d).filter(x=>/^backup-\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort().slice(0,-30).forEach(x=>fs.unlinkSync(path.join(d,x)));return d});
ipcMain.handle('bk:open',()=>shell.openPath(dir()));
app.whenReady().then(()=>{create();app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)create()})});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
