const pending=new Map();
let counter=0;
const identifier=()=>globalThis.crypto?.randomUUID?.()??`request-${Date.now()}-${++counter}`;
export function nativeCall(method,args=[],timeout=45000){
 const id=identifier();
 return new Promise((resolve,reject)=>{
  if(typeof window.GoNative?.[method]!=='function'){reject(Error('This build does not support '+method));return;}
  const timer=setTimeout(()=>{
   pending.delete(id);
   if(['capture','captureSaved','captureLongSaved'].includes(method))try{window.GoNative.cancelCameraRequest?.(id);}catch{}
   reject(Error('Request timed out.'));
  },timeout);
  pending.set(id,{resolve,reject,timer});
  try{window.GoNative[method](...args,id);}catch(error){clearTimeout(timer);pending.delete(id);reject(error);}
 });
}
window.NativeResult=result=>{
 try{
  if(typeof result==='string')result=JSON.parse(result);
  const request=pending.get(result?.id);if(!request)return;
  pending.delete(result.id);clearTimeout(request.timer);
  if(result.ok===true)request.resolve(result);else request.reject(Error(String(result.error||'Request failed.')));
 }catch(error){console.error('Native result',error);}
};
window.goRecordNativeCall=nativeCall;
export function setAwake(value){try{window.GoNative?.setCameraAwake?.(value);}catch{}}
