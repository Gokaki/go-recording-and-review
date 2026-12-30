// Queue references to saved photos in arrival order. Keep at most one camera request in flight.
// A single camera producer. The native store owns the bytes before a
// reference is queued. The consumer may lag without reordering photos.
export function captureBuffer(active,reserve,limit=16){
 const ready=[];
 let inFlight=null,closed=false,frames=0,bytes=0;
 // The game budget and an optional shorter test run share the same counter. Whichever limit comes
 // first prevents another request.
 const cap=Math.min(active.maxFrames,active.testLimit||Infinity);
 function fill(){
  // Back pressure stops new requests when the queue is full. An error at its tail must reach the
  // consumer before the producer resumes.
  if(closed||active.stopped||inFlight||ready.length>=limit||frames>=cap||bytes>=active.maxBytes||ready.at(-1)?.error)return;
  inFlight=Promise.resolve().then(()=>reserve(active)).catch(error=>({error})).then(row=>{
   inFlight=null;
   // Queue the result even on failure. Only a successful photo advances the byte and frame totals
   // and immediately triggers the next request.
   ready.push(row);
   if(row.photo){frames++;bytes+=row.photo.bytes;fill();}
  });
 }
 return {
  // Count queued results only. An outstanding camera call and the image currently being classified
  // are outside this number.
  get pending(){return ready.length;},
  // Deliver the oldest completed result. Wait for the outstanding request only when there is
  // nothing buffered.
  async next(){
   fill();
   if(!ready.length)await inFlight;
   const row=ready.shift();
   // A successful dequeue frees a slot. Refill it while the caller works on the returned image.
   if(row?.photo)fill();
   return row;
  },
  // Prevent refills first, then wait for the outstanding request so its final result can be
  // returned with the remaining queue.
  async close(){closed=true;await inFlight;return ready.splice(0);}
 };
}
