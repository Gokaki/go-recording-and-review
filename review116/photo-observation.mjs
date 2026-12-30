// Check the identity and shape of a saved photo before attaching recognition results.
import {checkCorners,validDataUrl} from './core.mjs';
// Make a separate copy before changing the value.
const copy=x=>JSON.parse(JSON.stringify(x));
// Validate saved photo. Uses test, some, toLowerCase.
export function validateSavedPhoto(photo,sessionId,knownIds=[]){
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 if(!photo||!uuid.test(photo.id)||!uuid.test(sessionId)||knownIds.some(id=>typeof id==='string'&&id.toLowerCase()===photo.id.toLowerCase()))throw Error('Invalid or repeated saved photo identity.');
 if(!/^[a-f0-9]{64}$/.test(photo.sha256)||!Number.isInteger(photo.bytes)||photo.bytes<12||photo.bytes>8*1024*1024||!Number.isInteger(photo.width)||!Number.isInteger(photo.height)||photo.width<2||photo.height<2||!Number.isFinite(Date.parse(photo.received_at)))throw Error('Invalid saved photo metadata.');
 const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'},extension=extensions[photo.mime];
 const url=new URL(photo.url),expected=`/photos/${sessionId.toLowerCase()}/${photo.id.toLowerCase()}.${extension}`;
 if(!extension||!['http:','https:'].includes(url.protocol)||!['gorecord.local','127.0.0.1','localhost'].includes(url.hostname)||url.pathname!==expected||url.search||url.hash||url.username||url.password)throw Error('Invalid private photo address.');
 if(globalThis.location?.origin&&url.origin!==globalThis.location.origin)throw Error('Saved photo is outside this app.');
 return photo;
}
// Failure case in snapshotObservation: The original photo is required to confirm this move.
export function snapshotObservation(position,at){
 const p=position.photo;
 if(!p||!validDataUrl(p.data_url))throw Error('The original photo is required to confirm this move.');
 checkCorners(position.corners,p.width,p.height);
 return {at,board_size:position.board_size,states:[...position.states],corners:copy(position.corners),photo:copy(p),recognition:copy(position.recognition??null),corrections:copy(position.corrections??[])};
}
// Failure case in archiveObservation: The original photo was not confirmed by storage.
export async function archiveObservation(observation,sessionId,archive){
 const p=observation.photo,saved=await archive(p.data_url,sessionId);
 validateSavedPhoto(saved,sessionId);
 if(!saved||typeof saved.id!=='string'||typeof saved.url!=='string'||!/^([a-f0-9]{64})$/.test(saved.sha256)||!Number.isInteger(saved.bytes)||saved.bytes<=0)throw Error('The original photo was not confirmed by storage.');
 if(p.sha256&&p.sha256!==saved.sha256)throw Error('The saved original photo differs from the recognized photo.');
 return {id:saved.id,at:observation.at,board_size:observation.board_size,states:[...observation.states],photo:copy(saved),calibration:{corners:copy(observation.corners),raster_width:p.width,raster_height:p.height,encoded_width:p.encoded_width,encoded_height:p.encoded_height,raster_processing:p.raster_processing},recognition:copy(observation.recognition),corrections:copy(observation.corrections),source:copy(p.source??{}),source_timestamp:saved.source_timestamp??null};
}
