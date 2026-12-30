// Track capture requests and their outcomes separately from the game score.
// Device-local journal, independent of whether a frame could be calibrated.
// Keep only request metadata, never store the camera address or image bytes here.
let opening;
function database(){
 // Share one database open request. The composite key keeps capture attempts from different games
 // separate.
 return opening??=new Promise((resolve,reject)=>{
  const req=indexedDB.open('go-capture-journal',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('requests',{keyPath:['game','key']});
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
 });
}
export async function journal(row){
 const db=await database();
 await new Promise((resolve,reject)=>{
  // Resolve only once the transaction completes. Repeated writes replace the row for this request
  // as it advances from requested to saved and observed.
  const t=db.transaction('requests','readwrite');
  t.oncomplete=resolve;t.onabort=()=>reject(t.error);
  t.objectStore('requests').put(row);
 });
}
// Remove a single game's request metadata. The original JPEGs live in native storage and are
// outside this transaction.
export async function dropJournal(game){
 const db=await database();
 await new Promise((resolve,reject)=>{
  const t=db.transaction('requests','readwrite');
  t.oncomplete=resolve;t.onabort=()=>reject(t.error);
  t.objectStore('requests').delete(IDBKeyRange.bound([game],[game,[]]));
 });
}
