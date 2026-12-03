// Renders a slip (HTML) to a 1-bit raster and builds ESC/POS bytes, so the WHOLE slip prints
// at any length (no driver page-length limit) and nothing is cut at the sides or bottom.
const {BrowserWindow}=require('electron');
const fs=require('fs'),os=require('os'),path=require('path');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// returns {width,rows,bits(Uint8Array, rows*width/8)}
async function renderRaster(html,wmm,dots){
 const paperDots=Math.round(wmm*8);               // 203 dpi ~ 8 dots per mm
 dots=Math.min(paperDots,Math.max(8,(+dots||(wmm>=80?576:384))))&~7;
 const off=Math.floor((paperDots-dots)/2);
 const cssW=wmm*96/25.4,k=paperDots/cssW,HT=700;
 const tmp=path.join(os.tmpdir(),'nzraster-'+Date.now()+'.html');fs.writeFileSync(tmp,html,'utf8');
 const win=new BrowserWindow({show:false,width:paperDots,height:HT,useContentSize:true,frame:false,
  webPreferences:{sandbox:true,backgroundThrottling:false,offscreen:false}});
 try{
  await win.loadFile(tmp);
  await win.webContents.executeJavaScript(`(async()=>{try{await document.fonts.ready}catch(e){}
   const d=document.documentElement,dr=getComputedStyle(d).direction;d.setAttribute('dir','ltr');document.body.setAttribute('dir',dr);d.style.width='${cssW}px';d.style.transformOrigin='0 0';d.style.transform='scale(${k})';
   d.style.background='#fff';document.body.style.background='#fff';
   await new Promise(r=>requestAnimationFrame(r));{const l=d.getBoundingClientRect().left;if(Math.abs(l)>0.5){d.style.position='relative';d.style.left=(-l)+'px'}}
   await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return 1})()`);
  await wait(150);
  const total=Math.max(HT,await win.webContents.executeJavaScript('Math.ceil(document.scrollingElement.scrollHeight)'))+16;
  const rowBytes=dots/8,bits=new Uint8Array(total*rowBytes),POP=new Uint8Array(256);
  for(let i=0;i<256;i++){let c=0;for(let b=i;b;b>>=1)c+=b&1;POP[i]=c}
  let filled=0,nominal=0,guard=0,lastTop=-1;
  while(guard++<400){
   const top=await win.webContents.executeJavaScript(`(async()=>{document.scrollingElement.scrollTop=${nominal};
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return Math.round(document.scrollingElement.scrollTop)})()`);
   // capture until two consecutive frames are identical (so tiles that were still being painted are never used)
   let img,prev=null;
   for(let t=0;t<10;t++){await wait(t?80:100);img=await win.webContents.capturePage();const cur=img.toBitmap();
    if(prev&&prev.length===cur.length&&Buffer.compare(prev,cur)===0)break;prev=cur}
   let sz=img.getSize();
   if(sz.width!==paperDots){img=img.resize({width:paperDots,quality:'best'});sz=img.getSize()}
   const buf=img.toBitmap(),W=sz.width,H=sz.height,sb=new Uint8Array(H*rowBytes);
   for(let r=0;r<H;r++)for(let x=0;x<dots;x++){const p=(r*W+off+x)*4;
    const a=buf[p+3]/255,lum=(0.114*buf[p]+0.587*buf[p+1]+0.299*buf[p+2])*a+255*(1-a);
    if(lum<165)sb[r*rowBytes+(x>>3)]|=0x80>>(x&7)}
   // some platforms scroll a few pixels differently from what is reported: align this strip with what is already filled
   let at=top;
   if(filled>0){let best=1e12;const ovMax=Math.min(H,Math.max(0,filled-(top-48)));
    for(let sft=-48;sft<=48;sft++){const T=top+sft;if(T<0)continue;const ov=Math.min(H-28,filled-T,110);if(ov<34)continue;
     let diff=0;for(let r=10;r<ov&&diff<best;r++){const o1=r*rowBytes,o2=(T+r)*rowBytes;for(let i=0;i<rowBytes;i++)diff+=POP[sb[o1+i]^bits[o2+i]]}
     diff=diff*(1+Math.abs(sft)*0.002)/(ov-10);if(diff<best){best=diff;at=T}}}
   const isLast=top+H>=total-16||top===lastTop,r0=filled>0?10:0,r1=isLast?H:H-28;   // edge rows of a capture can be unreliable: keep the middle only
   for(let r=r0;r<r1&&at+r<total;r++)bits.set(sb.subarray(r*rowBytes,(r+1)*rowBytes),(at+r)*rowBytes);
   filled=Math.max(filled,Math.min(total,at+r1));
   if(isLast)break;
   lastTop=top;nominal=top+H-130}
  let last=total-1;const empty=r=>{for(let i=0;i<rowBytes;i++)if(bits[r*rowBytes+i])return false;return true};
  while(last>0&&empty(last))last--;
  return{width:dots,rows:last+1,bits:bits.subarray(0,(last+1)*rowBytes)}
 }finally{try{win.destroy()}catch(e){}fs.unlink(tmp,()=>{})}}
// ESC/POS bytes: init + raster bands + feed + cut
function escpos(r,o){o=o||{};const rb=r.width/8,out=[Buffer.from([0x1b,0x40])];
 const tail=Math.max(0,Math.round(+o.feed||0));
 for(let c=0;c<Math.max(1,Math.min(9,+o.copies||1));c++){
  for(let y=0;y<r.rows;y+=128){const h=Math.min(128,r.rows-y);
   out.push(Buffer.from([0x1d,0x76,0x30,0x00,rb&255,rb>>8,h&255,h>>8]),Buffer.from(r.bits.subarray(y*rb,(y+h)*rb)))}
  out.push(Buffer.from([0x1b,0x64,Math.min(255,tail+1)]));            // feed (incl. clearance above cutter)
  if(o.cut!==false)out.push(Buffer.from([0x1d,0x56,0x42,0x00]));}      // feed to cutter + partial cut
 return Buffer.concat(out)}
// raw write to a Windows printer (works with any installed printer, no sharing needed)
const PS1=`param([string]$Printer,[string]$File)
$src=@"
using System;using System.Runtime.InteropServices;
public class NZRaw{
[StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)]public class DI{[MarshalAs(UnmanagedType.LPWStr)]public string n;[MarshalAs(UnmanagedType.LPWStr)]public string o;[MarshalAs(UnmanagedType.LPWStr)]public string t;}
[DllImport("winspool.drv",EntryPoint="OpenPrinterW",SetLastError=true,CharSet=CharSet.Unicode)]static extern bool OpenPrinter(string n,out IntPtr h,IntPtr d);
[DllImport("winspool.drv",SetLastError=true)]static extern bool ClosePrinter(IntPtr h);
[DllImport("winspool.drv",EntryPoint="StartDocPrinterW",SetLastError=true,CharSet=CharSet.Unicode)]static extern bool StartDocPrinter(IntPtr h,int l,[In,MarshalAs(UnmanagedType.LPStruct)]DI d);
[DllImport("winspool.drv",SetLastError=true)]static extern bool EndDocPrinter(IntPtr h);
[DllImport("winspool.drv",SetLastError=true)]static extern bool StartPagePrinter(IntPtr h);
[DllImport("winspool.drv",SetLastError=true)]static extern bool EndPagePrinter(IntPtr h);
[DllImport("winspool.drv",SetLastError=true)]static extern bool WritePrinter(IntPtr h,IntPtr b,int c,out int w);
public static string Send(string p,byte[] d){IntPtr h;if(!OpenPrinter(p,out h,IntPtr.Zero))return "OpenPrinter failed "+Marshal.GetLastWin32Error();
 DI di=new DI();di.n="Slip";di.o=null;di.t="RAW";
 if(!StartDocPrinter(h,1,di)){ClosePrinter(h);return "StartDoc failed "+Marshal.GetLastWin32Error();}
 StartPagePrinter(h);string res="OK";int pos=0;
 while(pos<d.Length){int n=Math.Min(8192,d.Length-pos);IntPtr b=Marshal.AllocCoTaskMem(n);Marshal.Copy(d,pos,b,n);int w;bool ok=WritePrinter(h,b,n,out w);Marshal.FreeCoTaskMem(b);if(!ok||w!=n){res="Write failed "+Marshal.GetLastWin32Error();break;}pos+=n;}
 EndPagePrinter(h);EndDocPrinter(h);ClosePrinter(h);return res;}}
"@
Add-Type -TypeDefinition $src
$r=[NZRaw]::Send($Printer,[IO.File]::ReadAllBytes($File))
Write-Output $r
if($r -ne "OK"){exit 1}
`;
function rawSend(printer,bytes){return new Promise(res=>{
 const t=Date.now(),f=path.join(os.tmpdir(),'nzraw-'+t+'.bin'),s=path.join(os.tmpdir(),'nzraw-'+t+'.ps1');
 try{fs.writeFileSync(f,bytes);fs.writeFileSync(s,'\ufeff'+PS1,'utf8')}catch(e){return res({ok:false,err:String(e.message||e)})}
 require('child_process').execFile('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',s,printer,f],{windowsHide:true,timeout:60000},(err,so,se)=>{
  fs.unlink(f,()=>{});fs.unlink(s,()=>{});
  const out=String(so||'').trim();
  res(out.endsWith('OK')&&!err?{ok:true}:{ok:false,err:(out||String(se||'')||String(err&&err.message||'raw print failed')).slice(0,200)})})})}
module.exports={renderRaster,escpos,rawSend};
