const {app,BrowserWindow,ipcMain,shell,dialog,Menu}=require('electron');
const path=require('path'),fs=require('fs'),os=require('os');
const {renderRaster,escpos,rawSend}=require('./slipraster');
function create(){
 const w=new BrowserWindow({width:1366,height:850,minWidth:900,minHeight:600,autoHideMenuBar:true,icon:path.join(__dirname,'icon.png'),title:'Naveed Zakir POS',
  webPreferences:{contextIsolation:true,preload:path.join(__dirname,'preload.js'),spellcheck:false}});
 w.webContents.setWindowOpenHandler(({url})=>{if(/^(https?|tel|mailto):/.test(url))shell.openExternal(url);return{action:'deny'}});
 w.maximize();w.loadFile(path.join(__dirname,'index.html'));
}
const docs=(n)=>{const d=path.join(app.getPath('documents'),n);fs.mkdirSync(d,{recursive:true});return d};
// ---------- backup folder (user can choose / change it) ----------
const cfgFile=()=>path.join(app.getPath('userData'),'nz-config.json');
const rdc=()=>{try{return JSON.parse(fs.readFileSync(cfgFile(),'utf8'))}catch(e){return{}}};
const wrc=o=>{fs.mkdirSync(path.dirname(cfgFile()),{recursive:true});fs.writeFileSync(cfgFile(),JSON.stringify({...rdc(),...o}))};
const bdir=()=>{const d=rdc().backupDir||path.join(app.getPath('documents'),'NZ-POS-Backups');fs.mkdirSync(d,{recursive:true});return d};
const p2=n=>String(n).padStart(2,'0');
const prune=(d,prefix,keep)=>{try{fs.readdirSync(d).filter(x=>x.startsWith(prefix)&&x.endsWith('.json')).sort().slice(0,-keep).forEach(x=>fs.unlinkSync(path.join(d,x)))}catch(e){}};
let lastAuto=0;
ipcMain.handle('bk:get',()=>{try{return{dir:bdir()}}catch(e){return{dir:'',error:e.message}}});
ipcMain.handle('bk:pick',async()=>{const r=await dialog.showOpenDialog({title:'Choose backup folder',defaultPath:(()=>{try{return bdir()}catch(e){return undefined}})(),properties:['openDirectory','createDirectory']});
 if(!r.canceled&&r.filePaths[0])wrc({backupDir:r.filePaths[0]});try{return{dir:bdir()}}catch(e){return{dir:'',error:e.message}}});
ipcMain.handle('bk:open',()=>{try{return shell.openPath(bdir())}catch(e){return e.message}});
ipcMain.handle('bk:save',(e,j,keep)=>{try{const d=bdir(),n=new Date(),day=n.getFullYear()+'-'+p2(n.getMonth()+1)+'-'+p2(n.getDate());
 fs.writeFileSync(path.join(d,'latest.json'),j);fs.writeFileSync(path.join(d,'backup-'+day+'.json'),j);
 if(Date.now()-lastAuto>=9*60*1000){lastAuto=Date.now();fs.writeFileSync(path.join(d,'auto-'+day.replace(/-/g,'')+'-'+p2(n.getHours())+p2(n.getMinutes())+'.json'),j);prune(d,'auto-',20)}
 if(keep>0){const lim=new Date(Date.now()-keep*864e5),ls=lim.getFullYear()+'-'+p2(lim.getMonth()+1)+'-'+p2(lim.getDate());fs.readdirSync(d).filter(x=>/^backup-\d{4}-\d{2}-\d{2}\.json$/.test(x)&&x.slice(7,17)<ls).forEach(x=>{try{fs.unlinkSync(path.join(d,x))}catch(e){}})}return{dir:d}}catch(err){return{dir:'',error:err.message}}});
// ---------- printers ----------
ipcMain.handle('pr:list',async e=>{try{const l=await e.sender.getPrintersAsync();return l.map(p=>({name:p.name,def:!!p.isDefault}))}catch(err){return[]}});
// render html in a hidden window (used for printing and PDF)
async function hidden(html,wmm){
 const tmp=path.join(os.tmpdir(),'nzpos-'+Date.now()+'.html');fs.writeFileSync(tmp,html,'utf8');
 const px=wmm&&wmm<210?Math.ceil(wmm*96/25.4)+24:900;
 const win=new BrowserWindow({show:false,width:px,height:1200,useContentSize:true,webPreferences:{sandbox:true}});await win.loadFile(tmp);
 win.on('closed',()=>fs.unlink(tmp,()=>{}));return win}
const heightMm=async(win)=>{const px=await win.webContents.executeJavaScript('Math.max(document.documentElement.scrollHeight,document.body.scrollHeight)');return Math.ceil(px*25.4/96)+6};
// ---- thermal slip printing ----
// Default "direct" method: the slip is drawn as a bitmap and sent to the printer as ESC/POS, so it prints at ANY length
// with nothing cut at the sides or bottom. If that fails (or method = "std") the normal Windows driver path is used.
const TAILMM=10;
async function stdHeightMm(win){
 const px=await win.webContents.executeJavaScript(`(async()=>{try{await document.fonts.ready}catch(e){}
  const b=document.body;let h=0;for(const c of b.children){h=Math.max(h,c.getBoundingClientRect().bottom+(window.scrollY||0))}
  const cs=getComputedStyle(b);return Math.ceil(h+(parseFloat(cs.paddingBottom)||0)+6)})()`);
 return Math.ceil(px*25.4/96)+TAILMM}
ipcMain.handle('doc:print',async(e,html,wmm,o)=>{o=o||{};
 if(wmm&&wmm<210&&o.method!=='std'){
  try{let pr=o.printer;
   if(!pr){const l=await e.sender.getPrintersAsync();const d=l.find(p=>p.isDefault);pr=d&&d.name}
   if(pr&&process.platform==='win32'){
    const r=await renderRaster(html,wmm,o.dots);
    const bytes=escpos(r,{feed:o.feed,cut:o.cut,copies:o.copies});
    const x=await rawSend(pr,bytes);
    if(x.ok)return{ok:true};
    console.warn('raw print failed, using driver:',x.err)}
  }catch(err){console.warn('raw print error, using driver:',err)}}
 const win=await hidden(html,wmm);
 try{const opt={silent:!!o.silent,printBackground:true,margins:{marginType:'none'},copies:Math.max(1,Math.min(9,+o.copies||1))};if(o.printer)opt.deviceName=o.printer;
  if(wmm&&wmm<210){opt.pageSize={width:Math.round(wmm*1000),height:Math.round((await stdHeightMm(win))*1000)}}else opt.pageSize='A4';
  return await new Promise(res=>win.webContents.print(opt,(ok,err)=>res({ok,err:err||''})))}
 catch(err){return{ok:false,err:String(err&&err.message||err)}}
 finally{setTimeout(()=>{try{win.destroy()}catch(e){}},1500)}});
ipcMain.handle('doc:pdf',async(e,html,name,wmm)=>{const win=await hidden(html,wmm);
 try{const opt={printBackground:true,preferCSSPageSize:false};
  if(wmm&&wmm<210){opt.pageSize={width:Math.round(wmm*1000),height:Math.round((await heightMm(win))*1000)};opt.margins={top:0,bottom:0,left:0,right:0}}
  else{opt.pageSize='A4';opt.margins={top:0.4,bottom:0.4,left:0.4,right:0.4}}
  const buf=await win.webContents.printToPDF(opt);
  const def=path.join(docs('NZ-POS-PDF'),(name||'document')+'-'+Date.now().toString().slice(-5)+'.pdf');
  const r=await dialog.showSaveDialog({defaultPath:def,filters:[{name:'PDF',extensions:['pdf']}]});
  if(r.canceled||!r.filePath)return '';
  fs.writeFileSync(r.filePath,buf);shell.showItemInFolder(r.filePath);return r.filePath}
 finally{win.destroy()}});
app.whenReady().then(()=>{Menu.setApplicationMenu(null);create();app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)create()})});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()});
