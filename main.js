const {app,BrowserWindow,ipcMain,shell,dialog,Menu}=require('electron');
const path=require('path'),fs=require('fs'),os=require('os');
function create(){
 const w=new BrowserWindow({width:1366,height:850,minWidth:900,minHeight:600,autoHideMenuBar:true,icon:path.join(__dirname,'icon.png'),title:'Naveed Zakir POS',
  webPreferences:{contextIsolation:true,preload:path.join(__dirname,'preload.js'),spellcheck:false}});
 w.webContents.setWindowOpenHandler(({url})=>{if(/^(https?|tel|mailto):/.test(url))shell.openExternal(url);return{action:'deny'}});
 w.maximize();w.loadFile(path.join(__dirname,'index.html'));
}
const dir=(n)=>{const d=path.join(app.getPath('documents'),n);fs.mkdirSync(d,{recursive:true});return d};
ipcMain.handle('bk:save',(e,j)=>{const d=dir('NZ-POS-Backups'),day=new Date().toISOString().slice(0,10);
 fs.writeFileSync(path.join(d,'latest.json'),j);fs.writeFileSync(path.join(d,'backup-'+day+'.json'),j);
 fs.readdirSync(d).filter(x=>/^backup-\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort().slice(0,-30).forEach(x=>fs.unlinkSync(path.join(d,x)));return d});
ipcMain.handle('bk:open',()=>shell.openPath(dir('NZ-POS-Backups')));
// render html in a hidden window (used for printing and PDF)
async function hidden(html){
 const tmp=path.join(os.tmpdir(),'nzpos-'+Date.now()+'.html');fs.writeFileSync(tmp,html,'utf8');
 const win=new BrowserWindow({show:false,webPreferences:{sandbox:true}});await win.loadFile(tmp);
 win.on('closed',()=>fs.unlink(tmp,()=>{}));return win}
ipcMain.handle('doc:print',async(e,html,wmm)=>{const win=await hidden(html);
 return new Promise(res=>win.webContents.print({silent:false,printBackground:true},(ok)=>{win.destroy();res(ok)}))});
ipcMain.handle('doc:pdf',async(e,html,name,wmm)=>{const win=await hidden(html);
 try{const opt={printBackground:true,preferCSSPageSize:false};
  if(wmm&&wmm<210){const px=await win.webContents.executeJavaScript('document.documentElement.scrollHeight');const hmm=Math.ceil(px*25.4/96)+8;opt.pageSize={width:wmm*1000,height:hmm*1000};opt.margins={top:0,bottom:0,left:0,right:0}}
  else{opt.pageSize='A4';opt.margins={top:0.4,bottom:0.4,left:0.4,right:0.4}}
  const buf=await win.webContents.printToPDF(opt);
  const def=path.join(dir('NZ-POS-PDF'),(name||'document')+'-'+Date.now().toString().slice(-5)+'.pdf');
  const r=await dialog.showSaveDialog({defaultPath:def,filters:[{name:'PDF',extensions:['pdf']}]});
  if(r.canceled||!r.filePath)return '';
  fs.writeFileSync(r.filePath,buf);shell.showItemInFolder(r.filePath);return r.filePath}
 finally{win.destroy()}});
app.whenReady().then(()=>{Menu.setApplicationMenu(null);create();app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)create()})});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
