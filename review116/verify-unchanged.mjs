// Recheck a frame that looks unchanged to catch a missed single move.
import {sameGrid} from './local-board.mjs';
import {singleMoveCandidates} from './game.mjs';
export async function verifyUnchanged(game,rec,photo,prior,first,read){
 // This check matters only when the first fit agrees with the recorded board despite outstanding
 // recent observations. Leave an explicit gap to its own recovery path.
 if(!prior||!game.minimal_initialized||rec.gap||rec.recent.length<=rec.afterConfirmed||
    first.status!=='recognized'||first.states?.length!==361||
    !first.states.every((v,i)=>v===game.current_states[i]))return first;
 let next;
 // Drop the previous corners for this retry. If decoding fails, retain the original reading
 // instead of inventing a change.
 try{next=await read(photo,undefined,'replay')}catch{return first}
 // Accept a replacement only for the same photo, aligned grid and a fully known board explained
 // by one legal move. Multi-move jumps need separate evidence.
 if(next?.status!=='recognized'||next.photo_id!==photo.id||next.sha256!==photo.sha256||
    !next.corners||!sameGrid(prior.corners,next.corners)||next.states?.length!==361||
    next.states.includes(-1)||singleMoveCandidates(game,next.states).length!==1)return first;
 return next;
}
