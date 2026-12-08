import {singleMoveCandidates} from './game.mjs';

export function cameraCapacity(storage,recordId,{sessionFrames=500,sessionBytes=100*1024*1024}={}){
 const names=['record_bytes','photo_count','photo_bytes','max_record_bytes','max_photo_bytes','max_backup_photos','max_backup_bytes','max_backup_photo_bytes','remaining_photo_slots','remaining_photo_bytes'];
 if(storage?.record_id!==recordId||names.some(k=>!Number.isSafeInteger(storage[k])||storage[k]<0))throw Error('Camera storage capacity could not be verified.');
 if(storage.max_record_bytes<=0||storage.max_photo_bytes<12||storage.max_backup_photos<=0||storage.max_backup_photo_bytes>storage.max_backup_bytes||storage.remaining_photo_slots!==Math.max(0,storage.max_backup_photos-storage.photo_count)||storage.remaining_photo_bytes!==Math.max(0,storage.max_backup_photo_bytes-storage.photo_bytes))throw Error('Camera storage capacity is inconsistent.');
 if(!Number.isSafeInteger(sessionFrames)||sessionFrames<1||!Number.isSafeInteger(sessionBytes)||sessionBytes<12)throw Error('Camera session capacity could not be verified.');
 if(storage.record_bytes===0||storage.max_record_bytes-storage.record_bytes<16*1024)throw Error('This game record is nearly full. Recording is stopped.');
 const maxFrames=Math.min(sessionFrames,storage.remaining_photo_slots),maxBytes=Math.min(sessionBytes,storage.remaining_photo_bytes);
 if(maxFrames<1||maxBytes<12)throw Error('This game has reached its photo storage limit. Recording is stopped.');
 return {maxFrames,maxBytes,remainingPhotoSlots:storage.remaining_photo_slots,remainingPhotoBytes:storage.remaining_photo_bytes};
}

export class StableMoveFilter {
 constructor({samples=3,minStableMs=100,maxGapMs=5000,startedAt=null,startedWallAt=null}={}){this.samples=samples;this.minStableMs=minStableMs;this.maxGapMs=maxGapMs;this.pending=null;this.lastUsable=null;this.startedAt=startedAt;this.startedWallAt=startedWallAt;this.lastReceivedAt=startedWallAt;this.lastUsableReceivedAt=null;this.aligned=false;this.seenFingerprints=new Set();}
 checkReceipt(receivedAtMs){
  const review=reason=>{this.pending=null;return {kind:'review',reason};};
  if(!Number.isFinite(receivedAtMs))return review('Local photo time is unavailable. Check the board before restarting the camera.');
  if(this.startedWallAt===null)this.startedWallAt=receivedAtMs;
  if(!Number.isFinite(this.startedWallAt))return review('Local photo time is unavailable. Check the board before restarting the camera.');
  if(receivedAtMs<(this.lastReceivedAt??this.startedWallAt))return review('Local photo times moved backwards. Check the board before restarting the camera.');
  if(receivedAtMs-(this.lastUsableReceivedAt??this.startedWallAt)>this.maxGapMs)return review('The interval between locally received photos exceeds the recording limit. Check the board before restarting the camera.');
  this.lastReceivedAt=receivedAtMs;return null;
 }
 feed(game,states,time,{fingerprint=null,receivedAtMs=null}={}){
  if(!Number.isFinite(time))throw Error('Frame time is unavailable.');
  if(this.startedAt===null)this.startedAt=time;
  const previous=this.lastUsable??this.startedAt;
  if(time<previous||time-previous>this.maxGapMs){this.pending=null;return {kind:'review',reason:'The interval between usable frames exceeds the recording limit.'};}
  if(receivedAtMs!==null||this.startedWallAt!==null){const timing=this.checkReceipt(receivedAtMs);if(timing)return timing;}
  const duplicate=fingerprint!==null&&this.seenFingerprints.has(fingerprint);
  if(fingerprint!==null)this.seenFingerprints.add(fingerprint);
  if(!Array.isArray(states)||states.length!==game.board_size**2||!states.every(x=>[0,1,2].includes(x))){this.pending=null;return {kind:'unknown'};}
  this.lastUsable=time;
  if(receivedAtMs!==null)this.lastUsableReceivedAt=receivedAtMs;
  if(states.every((v,i)=>v===game.current_states[i])){this.aligned=true;this.pending=null;return {kind:duplicate?'duplicate':'unchanged'};}
  if(!this.aligned)return {kind:'review',reason:'The first clear camera position differs from the recorded game. Check missing moves before restarting.'};
  const candidates=singleMoveCandidates(game,states);
  if(candidates.length!==1){this.pending=null;return {kind:'review',reason:'The observed board is not one unambiguous legal move after the record.'};}
  const key=JSON.stringify([game.id,game.moves,game.current_states,game.player_to_move,states]);
  if(this.pending?.key!==key)this.pending={key,count:0,first:time};
  // A repeated original can reset or contradict a candidate. It cannot add
  // another automatic confirmation sample for that candidate.
  if(duplicate)return {kind:'duplicate'};
  if(this.pending.count===0)this.pending.first=time;
  this.pending.count++;
  if(this.pending.count<this.samples||time-this.pending.first<this.minStableMs)return {kind:'pending',move:candidates[0]};
  this.pending=null;return {kind:'move',move:candidates[0]};
 }
}

/** One request, one stored original, one recognition job. No frame queue. */
export class CameraSession {
 constructor({capture,storeOriginal,recognize,storeRecognition,onFailure,onState=()=>{},intervalMs=200,maxFrames=500,maxBytes=100*1024*1024,clock=()=>performance.now()}){
  Object.assign(this,{capture,storeOriginal,recognize,storeRecognition,onFailure,onState,intervalMs,maxFrames,maxBytes,clock});
  this.running=false;this.frames=0;this.bytes=0;this.done=null;this.wake=null;
 }
 start(){if(this.done)throw Error('This camera session has already started.');this.running=true;this.done=this.run();return this.done;}
 stop(){this.running=false;if(this.wake)this.wake();return this.done??Promise.resolve();}
 async run(){
  try{
   while(this.running){
    if(this.frames>=this.maxFrames||this.bytes>=this.maxBytes){this.onState('Storage limit reached. Recording stopped.');break;}
    const start=this.clock(),photo=await this.capture();
    // Even a request already in flight at Stop must retain its original identity.
    const frame=await this.storeOriginal(photo);this.frames++;this.bytes+=photo.bytes;
    if(!this.running)break;
    if(this.bytes>this.maxBytes){this.onState('Storage limit reached after saving the final original.');break;}
    const result=await this.recognize(photo);
    if(!this.running)break;
    await this.storeRecognition(frame,result,this.clock());
    if(!this.running)break;
    const wait=Math.max(0,this.intervalMs-(this.clock()-start));
    if(wait)await new Promise(resolve=>{const timer=setTimeout(()=>{this.wake=null;resolve();},wait);this.wake=()=>{clearTimeout(timer);this.wake=null;resolve();};});
   }
  }catch(error){await this.onFailure(error);}
  finally{this.running=false;this.onState('stopped');}
 }
}
