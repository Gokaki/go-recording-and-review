// Read board pixels off the UI thread and post a result or error to the caller.
import {readFrame} from './local-board.mjs';
self.onmessage=({data:{pixels,w,h,prior}})=>{
 try{self.postMessage({value:readFrame(pixels,w,h,prior)});}
 catch(e){self.postMessage({error:String(e)});}
};
