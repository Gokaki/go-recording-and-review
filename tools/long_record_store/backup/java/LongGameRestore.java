package org.gorecord.longstore;

import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;

/** Private, serialized import coordinator. Does not expose picker or JavaScript methods. */
public final class LongGameRestore {
    public interface LegacyOccupied { boolean contains(String id)throws Exception; }
    interface Checkpoint { void reached(String name)throws Exception; }
    private static final String OWNER=".import-operation.json", MARKER="operation.json";
    private final LongRecordStore store;
    private final File photosRoot,operationsRoot;
    private final LegacyOccupied legacy;
    private final LongGameBackup.Limits limits;
    private final Checkpoint checkpoint;
    public LongGameRestore(LongRecordStore store,File photosRoot,File operationsRoot,LegacyOccupied legacy,LongGameBackup.Limits limits)throws Exception{
        this(store,photosRoot,operationsRoot,legacy,limits,null);
    }
    LongGameRestore(LongRecordStore store,File photosRoot,File operationsRoot,LegacyOccupied legacy,LongGameBackup.Limits limits,Checkpoint checkpoint)throws Exception{
        this.store=store;this.photosRoot=directory(photosRoot);this.operationsRoot=directory(operationsRoot);this.legacy=legacy;this.limits=limits;this.checkpoint=checkpoint;
        need(store!=null&&legacy!=null&&limits!=null,"Restore dependencies are required");
        need(!this.photosRoot.equals(this.operationsRoot)&&!this.photosRoot.toPath().startsWith(this.operationsRoot.toPath())&&!this.operationsRoot.toPath().startsWith(this.photosRoot.toPath()),"Photo and operation roots must be separate");
        need(android.system.Os.stat(this.photosRoot.getPath()).st_dev==android.system.Os.stat(this.operationsRoot.getPath()).st_dev,"Import directories must share a filesystem");
    }
    private static File directory(File file)throws Exception{if(!Files.exists(file.toPath(),LinkOption.NOFOLLOW_LINKS))Files.createDirectories(file.toPath());need(file.isDirectory()&&!Files.isSymbolicLink(file.toPath()),"Invalid private import root");return file.getCanonicalFile();}
    private static void need(boolean b,String text)throws IOException{if(!b)throw new IOException("Long restore: "+text);}
    private static boolean exists(File f){return Files.exists(f.toPath(),LinkOption.NOFOLLOW_LINKS);}
    private static String identity(File directory)throws Exception{
        need(Files.isDirectory(directory.toPath(),LinkOption.NOFOLLOW_LINKS)&&!Files.isSymbolicLink(directory.toPath()),"Directory identity is unavailable");
        android.system.StructStat stat=android.system.Os.lstat(directory.getPath());return Long.toString(stat.st_dev)+":"+Long.toString(stat.st_ino);
    }
    private static JSONObject copy(JSONObject o)throws Exception{return new JSONObject(LongRecordStore.encoded(o));}
    private static byte[] bytes(JSONObject o){return LongRecordStore.encoded(o).getBytes(StandardCharsets.UTF_8);}
    private static JSONObject normalizedCore(JSONObject o)throws Exception{JSONObject n=copy(o);n.remove("revision");n.remove("updated_at");return n;}
    private static JSONObject observation(JSONObject o,String gameID)throws Exception{
        JSONObject n=copy(o),p=n.getJSONObject("photo");LongGameBackup.Photo ref=LongGameBackup.reference(p);
        p.put("url","https://gorecord.local/photos/"+gameID+"/"+ref.path.substring(7));return n;
    }
    private static void writeNew(File file,JSONObject o)throws Exception{
        byte[] data=bytes(o);try(FileOutputStream out=new FileOutputStream(Files.createFile(file.toPath()).toFile())){out.write(data);out.getFD().sync();}
    }
    private static void marker(File root,JSONObject value)throws Exception{
        File pending=new File(root,MARKER+".pending");Files.deleteIfExists(pending.toPath());writeNew(pending,value);
        Files.move(pending.toPath(),new File(root,MARKER).toPath(),StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE);
    }
    private static JSONObject descriptor(File file)throws Exception{return new JSONObject().put("bytes",LongGameBackup.regular(file)).put("sha256",LongGameBackup.hash(file));}
    private static void checkDescriptor(File file,JSONObject descriptor,long max)throws Exception{
        long size=LongRecordStore.integer(descriptor.get("bytes"),0,Math.min(max,LongRecordStore.SAFE));need(LongGameBackup.regular(file)==size&&LongGameBackup.hash(file).equals(descriptor.getString("sha256")),"Operation metadata changed: "+file.getName());
    }
    private static Map<String,LongGameBackup.Photo> index(File file,int count,LongGameBackup.Limits limits)throws Exception{
        Map<String,LongGameBackup.Photo> result=new LinkedHashMap<>();long total=0;
        try(LongGameBackup.Lines lines=new LongGameBackup.Lines(file)){JSONObject row;while((row=lines.next())!=null){need(result.size()<limits.photos,"Photo limit");LongGameBackup.Photo p=LongGameBackup.reference(row);need(p.path.equals(row.getString("path"))&&!result.containsKey(p.id),"Invalid original index");result.put(p.id,p);total=Math.addExact(total,p.bytes);need(total<=limits.originalBytes,"Original byte limit");}}
        need(result.size()==count,"Photo count differs");return result;
    }
    private static boolean inventory(File directory,Map<String,LongGameBackup.Photo> expected,String operation)throws Exception{
        if(!exists(directory))return expected.isEmpty();
        if(!directory.isDirectory()||Files.isSymbolicLink(directory.toPath()))return false;
        File[] files=directory.listFiles();if(files==null)return false;int seen=0;
        for(File f:files){
            if(f.getName().equals(OWNER)&&operation!=null){JSONObject owner=LongGameBackup.readObject(f,4096);if(!operation.equals(owner.optString("operation_id")))return false;continue;}
            String name=f.getName();if(!name.matches("[0-9a-f-]{36}\\.(jpg|png|webp)"))return false;
            LongGameBackup.Photo p=expected.get(name.substring(0,36));if(p==null||!p.path.equals("photos/"+name))return false;
            try{if(!LongGameBackup.inspect(f,p.id).same(p))return false;}catch(Exception e){return false;}seen++;
        }return seen==expected.size();
    }
    private boolean sameRows(JSONObject existing,File observations,String id,int count)throws Exception{
        if(existing.getLong("observation_count")!=count)return false;long rev=existing.getJSONObject("record").getLong("revision"),after=0;int seen=0;
        try(LongGameBackup.Lines lines=new LongGameBackup.Lines(observations)){
            while(seen<count){JSONObject page=store.process(new JSONObject().put("op","page").put("recordId",id).put("expectedRevision",rev).put("afterSequence",after).put("limit",100).toString());JSONArray items=page.getJSONArray("items");if(items.length()==0)return false;
                for(int i=0;i<items.length();i++){JSONObject row=lines.next(),actual=items.getJSONObject(i);if(row==null||row.getLong("sequence")!=actual.getLong("sequence")||!LongRecordStore.equal(observation(row.getJSONObject("observation"),id),observation(actual.getJSONObject("observation"),id)))return false;after=actual.getLong("sequence");seen++;}
            }return lines.next()==null&&seen==count;
        }
    }
    private boolean same(JSONObject existing,JSONObject core,File observations,int count,File originals,Map<String,LongGameBackup.Photo> expected,String op)throws Exception{
        return LongRecordStore.equal(normalizedCore(existing.getJSONObject("record")),normalizedCore(core))&&sameRows(existing,observations,core.getString("id"),count)&&inventory(originals,expected,op);
    }
    private boolean occupied(String id)throws Exception{return store.loadIfPresent(id)!=null||legacy.contains(id)||exists(new File(photosRoot,id));}
    private JSONObject receipt(String status,JSONObject marker,JSONObject actual)throws Exception{
        return new JSONObject().put("status",status).put("original_record_id",marker.getString("original_record_id")).put("record_id",marker.getString("record_id")).put("record",actual.getJSONObject("record"))
            .put("source_record_revision",marker.getLong("source_record_revision")).put("observation_count",marker.getLong("observation_count")).put("photo_count",marker.getLong("photo_count")).put("unreferenced_photo_count",marker.getLong("unreferenced_photo_count"));
    }
    private void checkpoint(String name)throws Exception{if(checkpoint!=null)checkpoint.reached(name);}
    /** The operation marker is removed last; a cleanup state no longer depends on removed metadata. */
    private void cleanupOperation(File operation,JSONObject m)throws Exception{
        need(identity(operation).equals(m.getString("operation_identity")),"Operation directory identity changed; retained");
        Set<String> allowed=new HashSet<>(Arrays.asList(MARKER,MARKER+".pending","prepared.sqlite","prepared.sqlite-journal","committed-core.json","observations.ndjson","photos.ndjson","photos"));
        File[] files=operation.listFiles();need(files!=null,"Cannot enumerate operation cleanup");Arrays.sort(files,Comparator.comparing(File::getName));
        for(File child:files)need(allowed.contains(child.getName()),"Unknown operation file retained");
        for(File child:files){
            if(child.getName().equals(MARKER)||child.getName().equals(MARKER+".pending"))continue;
            if(child.getName().equals("photos")){
                File[] images=child.listFiles();need(images!=null,"Unexpected staged photo entry");
                if(m.has("photo_directory_identity"))need(identity(child).equals(m.getString("photo_directory_identity")),"Staged photo directory identity changed; retained");
                else need(images.length==0,"Unidentified staged photo directory retained");
                for(File image:images)need(!Files.isSymbolicLink(image.toPath())&&Files.isRegularFile(image.toPath(),LinkOption.NOFOLLOW_LINKS)&&(image.getName().equals(OWNER)||image.getName().matches("[0-9a-f-]{36}\\.(jpg|png|webp)")),"Unknown staged image retained");
                LongGameBackup.remove(child);
            }else{need(Files.isRegularFile(child.toPath(),LinkOption.NOFOLLOW_LINKS),"Unexpected operation metadata retained");Files.delete(child.toPath());}
            checkpoint("during-operation-cleanup");
        }
        Files.deleteIfExists(new File(operation,MARKER+".pending").toPath());Files.delete(new File(operation,MARKER).toPath());Files.delete(operation.toPath());
    }
    private void removeUncommittedPhotos(File directory,JSONObject m,Map<String,LongGameBackup.Photo> expected)throws Exception{
        need(identity(directory).equals(m.getString("photo_directory_identity")),"Original directory identity changed; retained");
        File[] files=directory.listFiles();need(files!=null,"Cannot enumerate original cleanup");Arrays.sort(files,Comparator.comparing(File::getName));
        for(File f:files){
            if(f.getName().equals(OWNER)){need(m.getString("operation_id").equals(LongGameBackup.readObject(f,4096).getString("operation_id")),"Original owner differs");continue;}
            String name=f.getName();need(name.matches("[0-9a-f-]{36}\\.(jpg|png|webp)"),"Unknown original retained");LongGameBackup.Photo photo=expected.get(name.substring(0,36));need(photo!=null&&photo.path.equals("photos/"+name)&&LongGameBackup.inspect(f,photo.id).same(photo),"Changed original retained during cleanup");
        }
        for(File f:files)if(!f.getName().equals(OWNER)){Files.delete(f.toPath());checkpoint("during-original-cleanup");}
        Files.deleteIfExists(new File(directory,OWNER).toPath());Files.delete(directory.toPath());
    }
    public synchronized JSONArray recoverPending()throws Exception{synchronized(store){return recoverPendingLocked();}}
    private JSONArray recoverPendingLocked()throws Exception{
        JSONArray results=new JSONArray();File[] operations=operationsRoot.listFiles();need(operations!=null,"Cannot read pending imports");Arrays.sort(operations,Comparator.comparing(File::getName));
        for(File operation:operations){LongRecordStore.uuid(operation.getName());need(operation.isDirectory()&&!Files.isSymbolicLink(operation.toPath()),"Unexpected import entry retained");JSONObject result=recoverOne(operation);if(result!=null)results.put(result);}return results;
    }
    private JSONObject recoverOne(File operation)throws Exception{
        File file=new File(operation,MARKER);
        if(!exists(file)){File[] files=operation.listFiles();need(files!=null&&(files.length==0||(files.length==1&&files[0].getName().equals(MARKER+".pending")&&Files.isRegularFile(files[0].toPath(),LinkOption.NOFOLLOW_LINKS))),"Import marker is missing; files retained");LongGameBackup.remove(operation);return new JSONObject().put("recovery_action","incomplete-marker-removed");}
        JSONObject m=LongGameBackup.readObject(file,1024*1024);LongRecordStore.json(m,0);
        need("go-record-long-game-import".equals(m.getString("format"))&&m.getInt("schema_version")==2&&operation.getName().equals(m.getString("operation_id")),"Invalid import operation retained");
        need(identity(operation).equals(m.getString("operation_identity")),"Operation directory identity changed; retained");
        String id=LongRecordStore.uuid(m.get("record_id"));File installedPhotos=new File(photosRoot,id);JSONObject actual=store.loadIfPresent(id);
        if(m.getString("state").equals("cleanup-committed")){
            need(actual!=null&&identity(installedPhotos).equals(m.getString("photo_directory_identity")),"Committed cleanup ownership is uncertain; retained");
            JSONObject result=receipt(m.getString("result_status"),m,actual).put("recovery_action","committed-import-retained");
            try{File owner=new File(installedPhotos,OWNER);if(exists(owner)){need(operation.getName().equals(LongGameBackup.readObject(owner,4096).getString("operation_id")),"Original owner differs");Files.delete(owner.toPath());}cleanupOperation(operation,m);}catch(Exception e){result.put("cleanup_error",e.toString());}return result;
        }
        if(m.getString("state").equals("cleanup-uncommitted")){
            need(actual==null&&!legacy.contains(id),"Uncommitted cleanup encountered an existing game; retained");
            if(exists(installedPhotos)){File photoIndex=new File(operation,"photos.ndjson");checkDescriptor(photoIndex,m.getJSONObject("photos"),limits.metadataBytes);removeUncommittedPhotos(installedPhotos,m,index(photoIndex,(int)LongRecordStore.integer(m.get("photo_count"),0,limits.photos),limits));}
            cleanupOperation(operation,m);return new JSONObject().put("record_id",id).put("recovery_action","uncommitted-import-removed");
        }
        if(m.getString("state").equals("staging")){
            need(actual==null&&!exists(installedPhotos),"Uncertain staging operation retained");m.put("state","cleanup-uncommitted");marker(operation,m);cleanupOperation(operation,m);return new JSONObject().put("record_id",id).put("recovery_action","uncommitted-import-removed");
        }
        need(Arrays.asList("ready","photos-installed","database-committed").contains(m.getString("state")),"Unknown import state retained");
        int count=(int)LongRecordStore.integer(m.get("observation_count"),0,limits.observations),photoCount=(int)LongRecordStore.integer(m.get("photo_count"),0,limits.photos);
        File coreFile=new File(operation,"committed-core.json"),rows=new File(operation,"observations.ndjson"),photoIndex=new File(operation,"photos.ndjson");
        checkDescriptor(coreFile,m.getJSONObject("core"),4*1024*1024);checkDescriptor(rows,m.getJSONObject("observations"),limits.metadataBytes);checkDescriptor(photoIndex,m.getJSONObject("photos"),limits.metadataBytes);
        JSONObject committed=LongGameBackup.readObject(coreFile,4*1024*1024);LongRecordStore.checkCore(committed);need(id.equals(committed.getString("id"))&&committed.getLong("revision")==1,"Operation core differs");
        Map<String,LongGameBackup.Photo> photos=index(photoIndex,photoCount,limits);
        if(actual!=null){
            need(identity(installedPhotos).equals(m.getString("photo_directory_identity")),"Committed original directory identity changed; retained");
            need(same(actual,committed,rows,count,installedPhotos,photos,operation.getName()),"Committed import differs; record and originals retained");
            JSONObject result=receipt(m.getString("result_status"),m,actual).put("recovery_action","committed-import-retained");
            try{m.put("state","cleanup-committed");marker(operation,m);return recoverOne(operation);}catch(Exception e){result.put("cleanup_error",e.toString());}return result;
        }
        need(!legacy.contains(id),"Legacy occupation appeared; uncommitted files retained");
        if(exists(installedPhotos)){
            need(identity(installedPhotos).equals(m.getString("photo_directory_identity")),"Original directory identity changed; retained");
            File owner=new File(installedPhotos,OWNER);need(exists(owner)&&operation.getName().equals(LongGameBackup.readObject(owner,4096).getString("operation_id"))&&inventory(installedPhotos,photos,operation.getName()),"Uncertain original ownership; files retained");
        }
        m.put("state","cleanup-uncommitted");marker(operation,m);return recoverOne(operation);
    }

    /** archiveSHA256 is the digest of the container already validated into prepared. */
    public synchronized JSONObject restore(LongGameBackup.Prepared prepared,String policy,String archiveSHA256)throws Exception{synchronized(store){
        recoverPendingLocked();need(Arrays.asList("reject","copy").contains(policy),"Unsupported conflict policy");need(archiveSHA256!=null&&archiveSHA256.matches("[0-9a-f]{64}"),"Archive identity is required");
        JSONObject manifest=LongGameBackup.readObject(new File(prepared.root,"manifest.json"),1024*1024),sourceCore=LongGameBackup.readObject(new File(prepared.root,"core.json"),4*1024*1024);LongRecordStore.checkCore(sourceCore);
        need(LongRecordStore.equal(manifest,prepared.manifest)&&LongRecordStore.equal(sourceCore,prepared.core),"Validated prepared metadata changed");
        String sourceID=LongRecordStore.uuid(sourceCore.get("id"));long sourceRevision=sourceCore.getLong("revision");need(sourceID.equals(manifest.getString("record_id"))&&sourceRevision==manifest.getLong("record_revision"),"Prepared identity differs");
        for(String key:Arrays.asList("core","observations","photos")){String name=key.equals("core")?"core.json":key+".ndjson";checkDescriptor(new File(prepared.root,name),manifest.getJSONObject(key),key.equals("core")?4*1024*1024:limits.metadataBytes);}
        int count=(int)LongRecordStore.integer(manifest.getJSONObject("observations").get("count"),0,limits.observations),photoCount=(int)LongRecordStore.integer(manifest.getJSONObject("photos").get("count"),0,limits.photos);
        Map<String,LongGameBackup.Photo> photos=index(new File(prepared.root,"photos.ndjson"),photoCount,limits);need(inventory(new File(prepared.root,"photos"),photos,null),"Validated prepared originals changed");JSONObject existing=store.loadIfPresent(sourceID);
        JSONObject provenance=new JSONObject().put("original_record_id",sourceID).put("source_record_revision",sourceRevision).put("observation_count",count).put("photo_count",photoCount).put("unreferenced_photo_count",manifest.getLong("unreferenced_photo_count"));
        if(existing!=null&&same(existing,sourceCore,new File(prepared.root,"observations.ndjson"),count,new File(photosRoot,sourceID),photos,null))return receipt("already-present",provenance.put("record_id",sourceID),existing);
        String id=sourceID,status="imported";
        if(occupied(id)){need(policy.equals("copy"),"Record ID or original directory is occupied");boolean selected=false;for(int i=0;i<32;i++){String next=UUID.randomUUID().toString();if(!occupied(next)){id=next;selected=true;break;}}need(selected,"Cannot allocate an unused destination ID");status="imported-copy";}
        File operation=new File(operationsRoot,UUID.randomUUID().toString());Files.createDirectory(operation.toPath());File stagedPhotos=new File(operation,"photos"),destinationPhotos=new File(photosRoot,id);
        JSONObject m=copy(provenance).put("format","go-record-long-game-import").put("schema_version",2).put("operation_id",operation.getName()).put("operation_identity",identity(operation)).put("record_id",id).put("result_status",status).put("archive_sha256",archiveSHA256).put("snapshot_manifest_sha256",LongGameBackup.hash(new File(prepared.root,"manifest.json"))).put("state","staging");
        try{
            marker(operation,m);Files.createDirectory(stagedPhotos.toPath());m.put("photo_directory_identity",identity(stagedPhotos));marker(operation,m);
            JSONObject core=copy(sourceCore).put("id",id).put("revision",0);JSONObject last=null;int seen=0;long sequence=0,metadataWritten=0;
            try(LongRecordStore staging=new LongRecordStore(new File(operation,"prepared.sqlite"));LongGameBackup.Lines lines=new LongGameBackup.Lines(new File(prepared.root,"observations.ndjson"));OutputStream out=new BufferedOutputStream(Files.newOutputStream(new File(operation,"observations.ndjson").toPath(),StandardOpenOption.CREATE_NEW))){
                JSONArray batch=new JSONArray();JSONObject row;
                while((row=lines.next())!=null){need(row.getLong("sequence")==++sequence&&seen<count,"Prepared sequence/count changed");JSONObject o=observation(row.getJSONObject("observation"),id);byte[] raw=bytes(new JSONObject().put("sequence",sequence).put("observation",o));need(raw.length+1<=96*1024,"Observation line byte limit");metadataWritten=Math.addExact(metadataWritten,raw.length+1);need(metadataWritten<=limits.metadataBytes,"Observation metadata total limit");out.write(raw);out.write(10);batch.put(o);seen++;
                    if(batch.length()==100){last=staging.process(new JSONObject().put("op","commit").put("record",core).put("expectedRevision",core.getLong("revision")).put("observations",batch).toString());core=last.getJSONObject("record");batch=new JSONArray();}
                }
                need(seen==count,"Prepared observation count differs");if(batch.length()>0||last==null)last=staging.process(new JSONObject().put("op","commit").put("record",core).put("expectedRevision",core.getLong("revision")).put("observations",batch).toString());
                core=copy(last.getJSONObject("record")).put("revision",1).put("updated_at",Instant.now().toString());
            }
            need(Math.addExact(metadataWritten,Math.addExact(bytes(core).length,LongGameBackup.regular(new File(prepared.root,"photos.ndjson"))))<=limits.metadataBytes,"Prepared metadata total limit");
            writeNew(new File(operation,"committed-core.json"),core);Files.copy(new File(prepared.root,"photos.ndjson").toPath(),new File(operation,"photos.ndjson").toPath());
            long originals=manifest.getLong("original_bytes");need(originals>=0&&originals<=limits.originalBytes&&operation.getUsableSpace()>=Math.addExact(originals,limits.reserveBytes),"Insufficient original staging space");
            for(LongGameBackup.Photo photo:photos.values())LongGameBackup.copyVerified(new File(prepared.root,photo.path),new File(stagedPhotos,photo.path.substring(7)),photo);
            writeNew(new File(stagedPhotos,OWNER),new JSONObject().put("operation_id",operation.getName()));
            m.put("core",descriptor(new File(operation,"committed-core.json"))).put("observations",descriptor(new File(operation,"observations.ndjson"))).put("photos",descriptor(new File(operation,"photos.ndjson"))).put("prepared_database",descriptor(new File(operation,"prepared.sqlite"))).put("state","ready");marker(operation,m);checkpoint("after-marker");
            need(!occupied(id),"Destination became occupied");need(!exists(destinationPhotos),"Original directory already exists");Files.move(stagedPhotos.toPath(),destinationPhotos.toPath());checkpoint("after-photos-move");m.put("state","photos-installed");marker(operation,m);
            checkDescriptor(new File(operation,"prepared.sqlite"),m.getJSONObject("prepared_database"),LongRecordStore.SAFE);
            JSONObject installed=store.installPreparedGame(new File(operation,"prepared.sqlite"),id,count,core);checkpoint("after-database-commit");m.put("state","database-committed");marker(operation,m);
            JSONObject result=recoverOne(operation);if(installed.has("cleanup_error"))result.put("database_cleanup_error",installed.get("cleanup_error"));return result;
        }catch(Exception e){
            try{if(exists(operation)){JSONObject recovered=recoverOne(operation);if(recovered!=null&&recovered.optString("recovery_action").equals("committed-import-retained"))return recovered.put("recovered_after_error",e.toString());}}
            catch(Exception recovery){e.addSuppressed(recovery);}throw e;
        }
    }}
}
