import {LongGameClient,checkedObservation,linkedObservation} from './long-store.mjs';

const copy=value=>JSON.parse(JSON.stringify(value));
const need=(value,message)=>{if(!value)throw Error(message);};

/** Complete core plus a bounded observation page; page contents are never a full record. */
export class GameRepository {
 constructor(send,{pageSize=50}={}){
  need(Number.isInteger(pageSize)&&pageSize>=1&&pageSize<=100,'Photo page size must be 1..100.');
  this.client=new LongGameClient(send);this.pageSize=pageSize;this.generation=0;this.page=null;this.selected=null;this.switchRequest=0;this.switching=false;
 }
 get current(){
  const current=this.client.current;
  return current?{core:current.record,observation_count:current.observation_count,last_sequence:current.last_sequence,requires_reload:this.client.uncertain,selection_pending:this.switching}:null;
 }
 get observationPage(){return this.page?copy(this.page):null;}
 get selectedObservation(){return this.selected?copy(this.selected):null;}
 invalidatePage(){this.generation++;this.page=null;this.selected=null;}
 async create(record,observations=[]){
  const request=++this.switchRequest;this.switching=true;this.invalidatePage();
  try{const saved=await this.client.create(record,observations);return request===this.switchRequest?copy(saved):null;}
  finally{if(request===this.switchRequest)this.switching=false;}
 }
 async open(id){
  const request=++this.switchRequest;this.switching=true;this.invalidatePage();
  try{const saved=await this.client.open(id);return request===this.switchRequest?saved:null;}
  finally{if(request===this.switchRequest)this.switching=false;}
 }
 async update(change,observations=[]){
  need(!this.switching,'Wait for the selected game to finish opening.');
  const selected=this.current,request=this.switchRequest;
  need(selected,'Open a game before changing it.');
  need(typeof change==='function','A synchronous core change is required.');
  this.invalidatePage();
  return this.client.update(core=>{
   need(!this.switching&&request===this.switchRequest&&core.id===selected.core.id,'The selected game changed before this edit started.');
   return change(core);
  },observations);
 }
 async loadPage({afterSequence=0,confirmedTurn=null}={}){
  need(!this.switching,'Wait for the selected game to finish opening.');
  need(this.current,'Open a game before browsing its photos.');
  const before=this.current,requestGeneration=++this.generation;
  this.page=null;this.selected=null;
  try{
   const page=await this.client.page({afterSequence,confirmedTurn,limit:this.pageSize});
   const now=this.current;
   if(this.generation!==requestGeneration||!now||now.core.id!==before.core.id||now.core.revision!==before.core.revision)return null;
   this.page={...page,after_sequence:afterSequence,confirmed_turn:confirmedTurn};
   return copy(this.page);
  }catch(error){
   if(this.generation!==requestGeneration)return null;
   throw error;
  }
 }
 async nextPage(){
  const page=this.page;need(page?.has_more,'There is no next photo page.');
  return this.loadPage({afterSequence:page.next_after_sequence,confirmedTurn:page.confirmed_turn});
 }
 selectObservation(id){
  const state=this.current;
  need(!this.switching,'Wait for the selected game to finish opening.');
  need(state&&!state.requires_reload,'Reload the game before selecting an original.');
  need(this.page&&this.page.record_id===state.core.id&&this.page.record_revision===state.core.revision,'Photo page no longer matches the game.');
  const observation=this.page.items.find(row=>row.observation.id===id)?.observation;
  need(observation,'Photo is not in this page.');
  this.selected=checkedObservation(observation,state.core);
  return copy(this.selected);
 }
 selectedIsLinked(){
  const state=this.current;
  return Boolean(this.selected&&state&&!state.requires_reload&&linkedObservation(this.selected,state.core));
 }
}

/** Native replies preserve callback correlation in the existing bridge wrapper. */
export function nativeGameRepository(host=globalThis.window,options){
 need(typeof host?.GoNative?.longRecordStore==='function'&&typeof host.goRecordNativeCall==='function','Incremental game storage is unavailable in this build.');
 return new GameRepository(async command=>{
  const result=await host.goRecordNativeCall('longRecordStore',[JSON.stringify(command)]);
  need(result&&Object.prototype.hasOwnProperty.call(result,'storageResult'),'Native game storage returned no result.');
  return result.storageResult;
 },options);
}
