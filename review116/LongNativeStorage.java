// Route long-game storage operations from the Android interface.
package org.gorecord.prototype;

import org.gorecord.longstore.LongRecordStore;
import org.gorecord.longstore.LongGameBackup;
import org.gorecord.longstore.LongGameRestore;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;

/** Record-queue host for the complete incremental candidate. Legacy limits remain unchanged. */
// Group the state and operations of LongNativeStorage.
final class LongNativeStorage {
    static final long MiB=1024L*1024, GiB=1024L*MiB;
    static final LongGameBackup.Limits CANDIDATE;
    static {try{CANDIDATE=new LongGameBackup.Limits(5*GiB,65540,65536,65536,256*MiB,4*GiB,512*MiB);}catch(Exception e){throw new ExceptionInInitializerError(e);}}
    final File work;
    final LongGameBackup.Limits limits;
    private static final Set<String> RECOVERED_WORK=new HashSet<>();
    private static final Object CAPTURE_STAGING_LOCK=new Object();
    private final NativeRecordStore legacy;
    private final LongRecordStore store;
    private final LongGameRestore restore;
    // Group the state and operations of Export.
    static final class Export {
        final File file,operation;
        final JSONObject info;
        // Handle export in LongNativeStorage.
        Export(File file,File operation,JSONObject info){this.file=file;this.operation=operation;this.info=info;}
    }
    // Handle long native storage in LongNativeStorage.
    LongNativeStorage(File files,NativeRecordStore legacy,LongRecordStore store)throws Exception{this(files,legacy,store,CANDIDATE);}
    // Calls from LongNativeStorage: ensure, getCanonicalFile, exists.
    LongNativeStorage(File files,NativeRecordStore legacy,LongRecordStore store,LongGameBackup.Limits limits)throws Exception{
        this.legacy=legacy;this.store=store;this.limits=limits;File privateWork=new File(files,"long-work");ensure(privateWork);work=privateWork.getCanonicalFile();
        restore=new LongGameRestore(store,legacy.photos,new File(files,"long-imports"),id->legacy.recordFile(id).exists(),limits);restore.recoverPending();
        synchronized(RECOVERED_WORK){if(!RECOVERED_WORK.contains(work.getPath())){reclaimInterruptedWork();RECOVERED_WORK.add(work.getPath());}}
        recoverCaptureStaging();
    }
    // Failure case in reclaimInterruptedWork: Cannot read private staging directory
    private void reclaimInterruptedWork()throws Exception{
        File[] files=work.listFiles();if(files==null)throw new IOException("Cannot read private staging directory");
        for(File file:files){if(file.getName().equals("capture-staging"))continue;
            if(!file.getName().matches("(json|input|export|validate)-[0-9]+")||!Files.isDirectory(file.toPath(),LinkOption.NOFOLLOW_LINKS))throw new IOException("Unrecognized private staging operation");
            remove(file);
        }
    }
    // Failure case in recoverCaptureStaging: Cannot read capture staging
    private void recoverCaptureStaging()throws Exception{
        synchronized(CAPTURE_STAGING_LOCK){
            File directory=new File(work,"capture-staging");ensure(directory);File[] entries=directory.listFiles();if(entries==null)throw new IOException("Cannot read capture staging");
            for(File file:entries){if(!file.getName().matches("[0-9a-f-]{36}\\.part")||!Files.isRegularFile(file.toPath(),LinkOption.NOFOLLOW_LINKS))throw new IOException("Unrecognized capture staging entry");Files.delete(file.toPath());}
        }
    }
    // Install original. Uses toString, randomUUID, write.
    private void installOriginal(File target,byte[] bytes)throws Exception{
        synchronized(CAPTURE_STAGING_LOCK){
            File staging=new File(new File(work,"capture-staging"),UUID.randomUUID().toString()+".part");
            try{
                try(FileOutputStream out=new FileOutputStream(staging)){out.write(bytes);out.getFD().sync();}
                // No REPLACE_EXISTING; both directories are on this app's filesystem.
                Files.move(staging.toPath(),target.toPath());
                java.io.FileDescriptor directory=android.system.Os.open(target.getParent(),android.system.OsConstants.O_RDONLY,0);
                try{android.system.Os.fsync(directory);}finally{android.system.Os.close(directory);}
            }finally{
                // A finished but unreferenced original stays in the inventory.
                Files.deleteIfExists(staging.toPath());
            }
        }
    }
    // Failure case in ensure: Private game storage is unavailable
    private static void ensure(File f)throws Exception{Files.createDirectories(f.toPath());if(!Files.isDirectory(f.toPath(),LinkOption.NOFOLLOW_LINKS))throw new IOException("Private game storage is unavailable");}
    // Failure case in id: Use the legacy storage method for this game
    private String id(String raw,boolean existing)throws Exception{
        String id=NativeRecordStore.requireUuid(raw,"record id").toLowerCase(Locale.ROOT);if(legacy.recordFile(id).exists())throw new IOException("Use the legacy storage method for this game");
        if(existing)store.process(new JSONObject().put("op","load").put("recordId",id).toString());return id;
    }
    // Failure case in originals: Game photo storage is not a directory
    private long[] originals(String id)throws Exception{
        File dir=new File(legacy.photos,id);try {
            Files.readAttributes(dir.toPath(), java.nio.file.attribute.BasicFileAttributes.class, LinkOption.NOFOLLOW_LINKS);
        } catch(NoSuchFileException absent) { return new long[]{0,0}; }
        if(!Files.isDirectory(dir.toPath(),LinkOption.NOFOLLOW_LINKS))throw new IOException("Game photo storage is not a directory");
        File[] files=dir.listFiles();if(files==null)throw new IOException("Game photo storage could not be read");long count=0,bytes=0;
        for(File f:files){if(!Files.isRegularFile(f.toPath(),LinkOption.NOFOLLOW_LINKS)||!f.getName().matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|webp)"))throw new IOException("Game photo storage contains an unsupported entry");long n=f.length();if(n<12||n>NativeRecordStore.MAX_PHOTO_BYTES)throw new IOException("Image exceeds size limit");count=Math.addExact(count,1);bytes=Math.addExact(bytes,n);}
        if(count>limits.photos||bytes>limits.originalBytes)throw new IOException("Game photo storage exceeds the backup capacity");return new long[]{count,bytes};
    }
    // Calls from metadataReservation: addExact, multiplyExact.
    private long metadataReservation(long observationLines,long count)throws Exception{return Math.addExact(observationLines,Math.addExact(5*MiB,Math.multiplyExact(count,512L)));}
    // Calls from storageInfo: recoverPending, nanoTime, originals.
    JSONObject storageInfo(String raw)throws Exception{
        restore.recoverPending();String id=id(raw,false);long start=System.nanoTime();long[] usage=originals(id);JSONObject meta=store.projectedUsage(id,new JSONArray());long free=work.getUsableSpace();
        long reserved=metadataReservation(meta.getLong("observation_jsonl_bytes"),Math.max(usage[0],meta.getLong("observation_count")));
        return new JSONObject().put("record_id",id).put("record_bytes",meta.getLong("core_bytes")).put("photo_count",usage[0]).put("photo_bytes",usage[1])
            .put("max_record_bytes",4*MiB).put("max_photo_bytes",8*MiB).put("max_backup_photos",limits.photos).put("max_backup_bytes",limits.archiveBytes).put("max_backup_photo_bytes",limits.originalBytes)
            .put("remaining_photo_slots",Math.max(0,limits.photos-usage[0])).put("remaining_photo_bytes",Math.max(0,limits.originalBytes-usage[1]))
            .put("max_session_frames",limits.photos).put("max_session_bytes",limits.originalBytes).put("free_bytes",free).put("minimum_free_reserve_bytes",limits.reserveBytes)
            .put("max_metadata_bytes",limits.metadataBytes).put("observation_jsonl_bytes",meta.getLong("observation_jsonl_bytes")).put("metadata_reserved_bytes",reserved).put("remaining_metadata_bytes",Math.max(0,limits.metadataBytes-reserved)).put("scan_ms",(System.nanoTime()-start)/1e6);
    }
    // Failure case in process: Incremental command exceeds size limit
    JSONObject process(String text)throws Exception{
        if(text==null||text.length()>12*MiB||text.getBytes(StandardCharsets.UTF_8).length>12*MiB)throw new IOException("Incremental command exceeds size limit");
        restore.recoverPending();JSONObject c=new JSONObject(text);
        if("unlinkedOriginals".equals(c.optString("op"))){
            String game=id(c.getString("recordId"),true);
            long[] usage=originals(game);
            Set<String> seen=store.observationIds(game);
            List<String> names=new ArrayList<>();
            if(usage[0]>0){
                File[] files=new File(legacy.photos,game).listFiles();
                if(files==null)throw new IOException("Cannot read saved photos");
                for(File file:files){
                    String name=file.getName();
                    if(name.length()>36&&!seen.contains(name.substring(0,36)))names.add(name);
                }
            }
            Collections.sort(names);
            return new JSONObject().put("names",new JSONArray(names)).put("game",game);
        }
        if("deleteGame".equals(c.optString("op"))){
            String key=NativeRecordStore.requireUuid(c.getString("recordId"),"record id").toLowerCase(Locale.ROOT);
            JSONObject result;
            if("legacy".equals(c.getString("storageKind"))){
                JSONArray rows=store.process("{\"op\":\"list\"}").getJSONArray("records");
                for(int i=0;i<rows.length();i++)if(key.equals(rows.getJSONObject(i).getString("id")))throw new IOException("Conflicting game ID");
                synchronized(legacy){
                    JSONObject core=legacy.load(key);
                    if(!"go-game".equals(core.getString("kind")) || "recording".equals(core.getString("status")) ||
                       core.getLong("revision")!=c.getLong("expectedRevision"))throw new IOException("Game changed");
                    Files.delete(legacy.recordFile(key).toPath());
                }
                result=new JSONObject().put("deleted",key);
            }else{
                if(!"incremental".equals(c.getString("storageKind")))throw new IOException("Unknown storage");
                id(key,false);
                result=store.process(text);
            }
            try {remove(new File(legacy.photos,key));}
            catch(Exception failure){result.put("cleanupFailed",true);}
            return result;
        }
        if("commit".equals(c.optString("op"))){JSONObject core=c.getJSONObject("record");String id=id(core.getString("id"),false);JSONArray incoming=c.getJSONArray("observations");long[] photos=originals(id);JSONObject projected=store.projectedUsage(id,incoming);
            if(projected.getLong("observation_count")>limits.observations||metadataReservation(projected.getLong("observation_jsonl_bytes"),Math.max(photos[0],projected.getLong("observation_count")))>limits.metadataBytes)throw new IOException("Game observation metadata exceeds the backup capacity");
            for(int i=0;i<incoming.length();i++)verifyReference(id,incoming.getJSONObject(i).getJSONObject("photo"));
        }return store.process(text);
    }
    // Verify reference. Uses toLowerCase, requireUuid, getString.
    private void verifyReference(String id,JSONObject photo)throws Exception{
        String pid=NativeRecordStore.requireUuid(photo.getString("id"),"photo id").toLowerCase(Locale.ROOT),mime=photo.getString("mime"),extension=mime.equals("image/jpeg")?"jpg":mime.equals("image/png")?"png":mime.equals("image/webp")?"webp":null;
        if(extension==null)throw new IOException("Invalid image MIME");File f=new File(new File(legacy.photos,id),pid+"."+extension);
        if(!Files.isRegularFile(f.toPath(),LinkOption.NOFOLLOW_LINKS)||f.length()!=photo.getLong("bytes")||!hash(f).equals(photo.getString("sha256")))throw new IOException("Saved original does not match its observation");
        android.graphics.BitmapFactory.Options info=new android.graphics.BitmapFactory.Options();info.inJustDecodeBounds=true;android.graphics.BitmapFactory.decodeFile(f.getPath(),info);
        if(!mime.equals(info.outMimeType)||info.outWidth!=photo.getInt("width")||info.outHeight!=photo.getInt("height"))throw new IOException("Saved original dimensions or MIME differ");
    }
    // Calls from capture: save.
    JSONObject capture(byte[] bytes,String raw)throws Exception{return save(bytes,raw,"image/jpeg",true);}
    // Calls from archive: decodeImportedImage, save.
    JSONObject archive(String dataUrl,String raw)throws Exception{NativeRecordStore.ImportedImage image=NativeRecordStore.decodeImportedImage(dataUrl);return save(image.bytes,raw,image.mime,false);}
    // Failure case in save: Image exceeds size limit
    private JSONObject save(byte[] bytes,String raw,String mime,boolean existing)throws Exception{
        restore.recoverPending();String id=id(raw,existing);if(bytes.length<12||bytes.length>NativeRecordStore.MAX_PHOTO_BYTES)throw new IOException("Image exceeds size limit");NativeRecordStore.ImageInfo info=NativeRecordStore.inspectImage(bytes);if(!mime.equals(info.mime)||info.width<2||info.height<2)throw new IOException("Image data does not match its declared type");
        long[] used=originals(id);if(used[0]>=limits.photos)throw new IOException("This game has reached the original-photo count limit; export a backup before continuing");if(Math.addExact(used[1],bytes.length)>limits.originalBytes)throw new IOException("This game has reached the original-photo storage limit; export a backup before continuing");
        if(work.getUsableSpace()<Math.addExact(limits.reserveBytes,bytes.length))throw new IOException("Insufficient storage space for another original photo");JSONObject meta=store.projectedUsage(id,new JSONArray());if(metadataReservation(meta.getLong("observation_jsonl_bytes"),used[0]+1)>limits.metadataBytes)throw new IOException("Game observation metadata exceeds the backup capacity");
        File dir=new File(legacy.photos,id);ensure(dir);String pid;File f;do{pid=UUID.randomUUID().toString();f=new File(dir,pid+"."+info.extension);}while(f.exists());installOriginal(f,bytes);
        return new JSONObject().put("id",pid).put("url",NativeRecordStore.PHOTO_ORIGIN+"/photos/"+id+"/"+f.getName()).put("sha256",NativeRecordStore.sha256(bytes)).put("bytes",bytes.length).put("mime",info.mime).put("width",info.width).put("height",info.height).put("received_at",Instant.now().toString()).put("source_timestamp",JSONObject.NULL);
    }
    // Export backup. Uses recoverPending, prepareExport, result.
    Export exportBackup(String raw)throws Exception{
        restore.recoverPending();String id=id(raw,true);LongGameBackup.Prepared p=LongGameBackup.prepareExport(store,id,new File(legacy.photos,id),work,limits);JSONObject summary=p.result();
        summary.put("record_id",summary.getString("sourceID")).put("record_revision",summary.getLong("revision")).put("storage_kind","incremental");summary.remove("archive");summary.remove("staging");return new Export(p.archive,p.archive.getParentFile(),summary);
    }
    // Export json. Uses recoverPending, process, toString.
    Export exportJSON(String raw)throws Exception{
        restore.recoverPending();String id=id(raw,true);JSONObject load=store.process(new JSONObject().put("op","load").put("recordId",id).toString()),core=load.getJSONObject("record");long revision=core.getLong("revision"),count=load.getLong("observation_count"),seen=0,after=0;File operation=Files.createTempDirectory(work.toPath(),"json-").toFile(),target=new File(operation,"game.json");boolean ok=false;
        try{try(OutputStream out=new BudgetOutput(new BufferedOutputStream(Files.newOutputStream(target.toPath(),StandardOpenOption.CREATE_NEW),65536),limits.metadataBytes,limits.reserveBytes,work)){
            out.write('{');boolean comma=false;for(Iterator<String> keys=core.keys();keys.hasNext();){String key=keys.next();if(key.equals("observations"))continue;if(comma)out.write(',');comma=true;out.write(JSONObject.quote(key).getBytes(StandardCharsets.UTF_8));out.write(':');String wrapped=new JSONObject().put("v",core.get(key)).toString();out.write(wrapped.substring(5,wrapped.length()-1).getBytes(StandardCharsets.UTF_8));}
            if(comma)out.write(',');out.write("\"observations\":[".getBytes(StandardCharsets.UTF_8));
            while(seen<count){JSONObject p=store.process(new JSONObject().put("op","page").put("recordId",id).put("expectedRevision",revision).put("afterSequence",after).put("limit",100).toString());JSONArray rows=p.getJSONArray("items");if(rows.length()==0)throw new IOException("Missing observation export page");for(int i=0;i<rows.length();i++){JSONObject row=rows.getJSONObject(i);if(row.getLong("sequence")!=++after)throw new IOException("Observation export sequence differs");if(seen++>0)out.write(',');out.write(row.getJSONObject("observation").toString().getBytes(StandardCharsets.UTF_8));}}
            out.write("]}\n".getBytes(StandardCharsets.UTF_8));out.flush();if(target.length()>limits.metadataBytes||work.getUsableSpace()<limits.reserveBytes)throw new IOException("JSON export exceeds available storage");
        }ok=true;}finally{if(!ok)remove(operation);}
        JSONObject summary=new JSONObject().put("record_id",id).put("record_revision",revision).put("observation_count",seen).put("bytes",target.length()).put("sha256",hash(target)).put("storage_kind","incremental");return new Export(target,operation,summary);
    }
    // Group the state and operations of BudgetOutput.
    private static final class BudgetOutput extends FilterOutputStream{
        private long written;private final long maximum,reserve;private final File filesystem;
        // Handle budget output in LongNativeStorage.
        BudgetOutput(OutputStream out,long maximum,long reserve,File filesystem){super(out);this.maximum=maximum;this.reserve=reserve;this.filesystem=filesystem;}
        // Failure case in check: JSON export exceeds metadata limit
        private void check(int n)throws IOException{if(n<0||written>maximum-n)throw new IOException("JSON export exceeds metadata limit");if(filesystem.getUsableSpace()<reserve+n)throw new IOException("Insufficient staging space");}
        // Calls from write: check.
        @Override public void write(int value)throws IOException{check(1);out.write(value);written++;}
        @Override public void write(byte[] bytes,int offset,int length)throws IOException{check(length);out.write(bytes,offset,length);written+=length;}
    }
    // Import backup. Uses recoverPending, read, put.
    JSONObject importBackup(File archive,String policy)throws Exception{
        restore.recoverPending();try(InputStream in=new FileInputStream(archive)){byte[] signature=new byte[4];if(in.read(signature)==4&&signature[0]=='P'&&signature[1]=='K'){try(InputStream old=new FileInputStream(archive)){return new GameBackup(legacy,legacy.photos.getParentFile()).importGame(old,policy,target->{try{store.process(new JSONObject().put("op","load").put("recordId",target).toString());return true;}catch(Exception e){if("Game not found".equals(e.getMessage()))return false;throw e;}}).put("storage_kind","legacy");}}}
        LongGameBackup.Prepared p=LongGameBackup.validateArchive(archive,work,limits);try{return restore.restore(p,policy,hash(archive)).put("storage_kind","incremental");}finally{remove(p.root);}
    }
    // Calls from hash: getInstance, read, update.
    static String hash(File file)throws Exception{MessageDigest digest=MessageDigest.getInstance("SHA-256");byte[] block=new byte[65536];try(InputStream in=new FileInputStream(file)){int n;while((n=in.read(block))!=-1)digest.update(block,0,n);}StringBuilder out=new StringBuilder();for(byte b:digest.digest())out.append(String.format(Locale.ROOT,"%02x",b&255));return out.toString();}
    // Failure case in remove: Cannot enumerate private temporary files
    static void remove(File file)throws Exception{if(Files.isDirectory(file.toPath(),LinkOption.NOFOLLOW_LINKS)){File[] children=file.listFiles();if(children==null)throw new IOException("Cannot enumerate private temporary files");for(File child:children)remove(child);}Files.deleteIfExists(file.toPath());}
}
