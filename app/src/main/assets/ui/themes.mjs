export const DEFAULT_THEME='wood';
export const THEMES=Object.freeze({
 wood:Object.freeze({paper:'#fcf9f6',ink:'#3e332e',muted:'#6b5c50',accent:'#7b4e31',line:'#dfd0c4',surface:'#f2e9e1',chart:'#a34012',candidate:'#a34012',secondary:'#514238',board:'#e4cdb7',grid:'#72543e',white:'#fffdfa',black:'#252320',blackBorder:'#171614',whiteBorder:'#807468',error:'#a2342c',midline:'#938173'}),
 blue:Object.freeze({paper:'#f5f8fc',ink:'#283845',muted:'#536475',accent:'#285b85',line:'#cbd7e2',surface:'#e6edf5',chart:'#285b85',candidate:'#285b85',secondary:'#424e5c',board:'#dce3ea',grid:'#526477',white:'#fffdfa',black:'#252320',blackBorder:'#171614',whiteBorder:'#75808b',error:'#a2342c',midline:'#7c8b9a'}),
 plum:Object.freeze({paper:'#faf7fa',ink:'#3d303b',muted:'#70596b',accent:'#824263',line:'#dfd1dc',surface:'#f0e5ed',chart:'#824263',candidate:'#824263',secondary:'#51404d',board:'#e6d8df',grid:'#715866',white:'#fffdfa',black:'#252320',blackBorder:'#171614',whiteBorder:'#84717d',error:'#a2342c',midline:'#978291'}),
 ivory:Object.freeze({paper:'#fbfaf6',ink:'#36332f',muted:'#696358',accent:'#764b28',line:'#ded8cc',surface:'#f0ece3',chart:'#55504a',candidate:'#8b4b24',secondary:'#48453e',board:'#e9dfc9',grid:'#6d604a',white:'#fffdfa',black:'#252320',blackBorder:'#171614',whiteBorder:'#817967',error:'#a2342c',midline:'#918a7d'})
});
const LABELS={
 en:{label:'Color theme',wood:'Wood',blue:'Blue',plum:'Plum',ivory:'Ivory',error:'Theme could not be saved. Please try again.',scroll:'Swipe to review · one dot per move'}
};
export const themeText=language=>LABELS[language]??LABELS.en;
export const validTheme=id=>typeof id==='string'&&Object.prototype.hasOwnProperty.call(THEMES,id);
export function applyTheme(id,document){
 if(!validTheme(id))throw Error('Unknown color theme.');
 const root=document.documentElement;
 for(const [key,value] of Object.entries(THEMES[id]))root.style.setProperty('--'+key.replace(/[A-Z]/g,x=>'-'+x.toLowerCase()),value);
 root.dataset.theme=id;document.querySelector?.('meta[name="theme-color"]')?.setAttribute('content',THEMES[id].paper);
 return THEMES[id];
}

// This database contains UI preferences only, never game records or images.
function preferenceDatabase(factory){
 return new Promise((resolve,reject)=>{
  if(!factory){reject(Error('Theme storage unavailable.'));return;}
  let settled=false;const request=factory.open('go-record-appearance-v1',1);
  const timer=setTimeout(()=>fail(Error('Theme storage timed out.')),3000);
  function fail(error){if(!settled){settled=true;clearTimeout(timer);reject(error);}}
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('preferences'))request.result.createObjectStore('preferences');};
  request.onerror=()=>fail(request.error??Error('Theme storage unavailable.'));
  request.onblocked=()=>fail(Error('Theme storage is busy.'));
  request.onsuccess=()=>{if(settled){request.result.close();return;}settled=true;clearTimeout(timer);resolve(request.result);};
 });
}
export async function readThemePreference(factory){
 const db=await preferenceDatabase(factory);
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('preferences','readonly'),request=tx.objectStore('preferences').get('theme');let value;
  request.onsuccess=()=>{value=request.result;};tx.oncomplete=()=>resolve(validTheme(value)?value:DEFAULT_THEME);
  tx.onerror=tx.onabort=()=>reject(tx.error??Error('Theme could not be read.'));
 });}finally{db.close();}
}
export async function saveThemePreference(id,factory){
 if(!validTheme(id))throw Error('Unknown color theme.');const db=await preferenceDatabase(factory);
 try{await new Promise((resolve,reject)=>{
  const tx=db.transaction('preferences','readwrite');tx.objectStore('preferences').put(id,'theme');
  tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error??Error('Theme could not be saved.'));
 });return id;}finally{db.close();}
}

// Fixed 0–100% y axis. Long games keep every observed point, with room to pan.
export function trendGeometry(history,total,selectedTurn){
 const dense=total>40,width=dense?54+total*8:380,left=42,right=width-12,top=8,bottom=78;
 const x=t=>left+(right-left)*t/Math.max(1,total),y=w=>bottom-(bottom-top)*w;
 const segments=[];let points=[];
 for(let turn=0;turn<=total;turn++){
  const value=history.get(turn)?.blackWinrate;
  if(Number.isFinite(value)&&value>=0&&value<=1)points.push({turn,x:x(turn),y:y(value),value});
  else if(points.length){segments.push(points);points=[];}
 }
 if(points.length)segments.push(points);
 const value=history.get(selectedTurn)?.blackWinrate;
 const selected=Number.isFinite(value)&&value>=0&&value<=1?{turn:selectedTurn,x:x(selectedTurn),y:y(value),value}:null;
 return {width,left,right,top,bottom,dense,segments,selected,selectionX:x(selectedTurn)};
}
