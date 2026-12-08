package org.gorecord.longstore;

import android.graphics.BitmapFactory;
import org.gorecord.longstore.archive.UstarArchive;
import org.json.*;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.*;

/** One-game snapshot preparation and validation. Never installs into an existing store. */
public final class LongGameBackup {
    private static final int CORE=4*1024*1024, MANIFEST=1024*1024, LINE=96*1024, IMAGE=8*1024*1024;
    private static final Set<String> BASE=new HashSet<>(Arrays.asList("manifest.json","core.json","observations.ndjson","photos.ndjson"));
    public static final class Limits {
        public final long archiveBytes,metadataBytes,originalBytes,reserveBytes;
        public final int members,observations,photos;
        public Limits(long archiveBytes,int members,int observations,int photos,long metadataBytes,long originalBytes,long reserveBytes)throws IOException{
            need(archiveBytes>=1024&&members>=4&&observations>=0&&photos>=0&&photos<=members-4&&metadataBytes>=0&&originalBytes>=0&&reserveBytes>=0,"Invalid resource limits");
            this.archiveBytes=archiveBytes;this.members=members;this.observations=observations;this.photos=photos;
            this.metadataBytes=metadataBytes;this.originalBytes=originalBytes;this.reserveBytes=reserveBytes;
        }
        UstarArchive.Limits container(){return new UstarArchive.Limits(archiveBytes,members);}
    }
    public static final class Prepared {
        public final File root,archive;
        public final JSONObject core,manifest;
        private Prepared(File root,File archive,JSONObject core,JSONObject manifest){this.root=root;this.archive=archive;this.core=core;this.manifest=manifest;}
        public JSONObject result()throws Exception{
            JSONObject r=new JSONObject().put("sourceID",core.getString("id")).put("revision",core.getLong("revision"))
                .put("observation_count",manifest.getJSONObject("observations").getLong("count"))
                .put("photo_count",manifest.getJSONObject("photos").getLong("count"))
                .put("unreferenced_photo_count",manifest.getLong("unreferenced_photo_count"))
                .put("original_bytes",manifest.getLong("original_bytes")).put("staging",root.getAbsolutePath());
            if(archive!=null)r.put("archive",archive.getAbsolutePath()).put("archive_bytes",archive.length()).put("archive_sha256",hash(archive));
            return r;
        }
    }
    static final class Photo {
        String id,path,sha,mime;long bytes,width,height;
        JSONObject json(boolean referenced)throws Exception{return new JSONObject().put("id",id).put("path",path).put("sha256",sha).put("bytes",bytes).put("mime",mime).put("width",width).put("height",height).put("referenced",referenced);}
        boolean same(Photo p){return p!=null&&id.equals(p.id)&&path.equals(p.path)&&sha.equals(p.sha)&&mime.equals(p.mime)&&bytes==p.bytes&&width==p.width&&height==p.height;}
    }
    private static void need(boolean c,String m)throws IOException{if(!c)throw new IOException("Long backup: "+m);}
    private static long add(long a,long b)throws IOException{try{return Math.addExact(a,b);}catch(ArithmeticException e){throw new IOException("Long backup: total overflow",e);}}
    private static long num(Object n,long lo,long hi)throws Exception{return LongRecordStore.integer(n,lo,hi);}
    private static byte[] bytes(JSONObject o){return LongRecordStore.encoded(o).getBytes(StandardCharsets.UTF_8);}
    private static JSONObject object(byte[] b)throws Exception{
        String s=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(b)).toString();
        JSONObject o=new JSONObject(s);LongRecordStore.json(o,0);return o;
    }
    static long regular(File f)throws Exception{
        need(Files.isRegularFile(f.toPath(),LinkOption.NOFOLLOW_LINKS)&&!Files.isSymbolicLink(f.toPath()),"Expected regular file: "+f.getName());return Files.size(f.toPath());
    }
    static JSONObject readObject(File f,int max)throws Exception{long n=regular(f);need(n>0&&n<=max,"Metadata byte limit");return object(Files.readAllBytes(f.toPath()));}
    private static String hex(byte[] d){StringBuilder s=new StringBuilder();for(byte b:d)s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();}
    static String hash(File f)throws Exception{
        long expected=regular(f),total=0;MessageDigest h=MessageDigest.getInstance("SHA-256");byte[] b=new byte[65536];
        try(InputStream in=Files.newInputStream(f.toPath(),LinkOption.NOFOLLOW_LINKS)){int n;while((n=in.read(b))!=-1){total=add(total,n);need(total<=expected,"File grew while hashing");h.update(b,0,n);}}need(total==expected,"File changed while hashing");return hex(h.digest());
    }
    private static JSONObject descriptor(File f,Integer count)throws Exception{
        JSONObject d=new JSONObject().put("path",f.getName()).put("bytes",regular(f)).put("sha256",hash(f));if(count!=null)d.put("count",count);return d;
    }
    private static void writeObject(File f,JSONObject o)throws Exception{Files.write(f.toPath(),bytes(o),StandardOpenOption.CREATE_NEW);}
    private static void writeLine(OutputStream out,JSONObject o)throws Exception{byte[] b=bytes(o);need(b.length+1<=LINE,"Metadata line exceeds 96 KiB");out.write(b);out.write(10);}
    private static final class BoundedOutput extends FilterOutputStream {
        final long[] total;final long limit;
        BoundedOutput(File file,long[] total,long limit)throws Exception{super(new BufferedOutputStream(Files.newOutputStream(file.toPath(),StandardOpenOption.CREATE_NEW)));this.total=total;this.limit=limit;}
        public void write(int b)throws IOException{need(add(total[0],1)<=limit,"Metadata total exceeds limit");out.write(b);total[0]++;}
        public void write(byte[] b,int offset,int n)throws IOException{need(add(total[0],n)<=limit,"Metadata total exceeds limit");out.write(b,offset,n);total[0]+=n;}
    }
    public static final class Lines implements AutoCloseable {
        private final InputStream in;
        public Lines(File f)throws Exception{regular(f);in=new BufferedInputStream(Files.newInputStream(f.toPath(),LinkOption.NOFOLLOW_LINKS),65536);}
        public JSONObject next()throws Exception{
            ByteArrayOutputStream out=new ByteArrayOutputStream(2048);int c;
            while((c=in.read())!=-1){need(out.size()+1<=LINE,"Metadata line exceeds 96 KiB");if(c==10){need(out.size()>0,"Blank metadata line");return object(out.toByteArray());}out.write(c);}
            need(out.size()==0,"Incomplete final metadata line");return null;
        }
        public void close()throws IOException{in.close();}
    }
    private static String extension(String mime)throws IOException{
        if("image/jpeg".equals(mime))return "jpg";if("image/png".equals(mime))return "png";if("image/webp".equals(mime))return "webp";throw new IOException("Long backup: Unsupported image MIME");
    }
    static Photo reference(JSONObject p)throws Exception{
        Photo r=new Photo();r.id=LongRecordStore.uuid(p.get("id"));r.mime=p.getString("mime");r.path="photos/"+r.id+"."+extension(r.mime);
        r.sha=p.getString("sha256");need(r.sha.matches("[0-9a-f]{64}"),"Invalid image SHA-256");r.bytes=num(p.get("bytes"),12,IMAGE);
        r.width=num(p.get("width"),2,16384);r.height=num(p.get("height"),2,16384);need(r.width*r.height<=100000000,"Image pixel limit");return r;
    }
    static Photo inspect(File f,String id)throws Exception{
        long n=regular(f);need(n>=12&&n<=IMAGE,"Image byte limit");
        BitmapFactory.Options o=new BitmapFactory.Options();o.inJustDecodeBounds=true;BitmapFactory.decodeFile(f.getAbsolutePath(),o);
        need(o.outMimeType!=null&&o.outWidth>=2&&o.outHeight>=2,"Image header cannot be decoded");
        return reference(new JSONObject().put("id",id).put("mime",o.outMimeType).put("width",o.outWidth).put("height",o.outHeight).put("bytes",n).put("sha256",hash(f)));
    }
    private static File fresh(File parent,String prefix)throws Exception{
        need(parent.isDirectory()&&!Files.isSymbolicLink(parent.toPath()),"Private staging parent is unavailable");return Files.createTempDirectory(parent.toPath(),prefix).toFile();
    }
    private static void space(File parent,long needBytes,Limits l)throws Exception{need(parent.getUsableSpace()>=add(needBytes,l.reserveBytes),"Insufficient staging space");}
    static void remove(File file)throws IOException{
        if(Files.isDirectory(file.toPath(),LinkOption.NOFOLLOW_LINKS)){File[] a=file.listFiles();if(a==null)throw new IOException("Cannot enumerate staging");for(File f:a)remove(f);}Files.deleteIfExists(file.toPath());
    }
    private static JSONObject load(LongRecordStore s,String id)throws Exception{return s.process(new JSONObject().put("op","load").put("recordId",id).toString());}
    private static Map<String,Photo> observations(File f,JSONObject core,int expected,Limits l)throws Exception{
        Map<String,Photo> refs=new LinkedHashMap<>();int sequence=0;
        try(Lines lines=new Lines(f)){JSONObject row;while((row=lines.next())!=null){need(sequence<l.observations&&num(row.get("sequence"),1,l.observations)==++sequence,"Observation sequence/count mismatch");JSONObject o=row.getJSONObject("observation");LongRecordStore.checkObservation(o,core);Photo p=reference(o.getJSONObject("photo"));need(!refs.containsKey(p.id),"Duplicate observation identity");refs.put(p.id,p);}}
        need(sequence==expected,"Observation count differs from manifest");return refs;
    }
    private static long projectedArchive(Map<String,Long> members)throws Exception{long n=1024;for(long b:members.values())n=add(n,add(512,add(b,(512-b%512)%512)));return n;}
    static void copyVerified(File source,File target,Photo expected)throws Exception{
        long total=0;byte[] buffer=new byte[65536];
        try(InputStream in=Files.newInputStream(source.toPath(),LinkOption.NOFOLLOW_LINKS);OutputStream out=Files.newOutputStream(target.toPath(),StandardOpenOption.CREATE_NEW)){
            int n;while((n=in.read(buffer))!=-1){total=add(total,n);need(total<=expected.bytes,"Original grew while staging");out.write(buffer,0,n);}
        }need(total==expected.bytes&&inspect(target,expected.id).same(expected),"Original changed while staging");
    }

    /** Copies a fixed SQLite revision and all originals into a new private operation directory. */
    public static Prepared prepareExport(LongRecordStore store,String sourceID,File originals,File workParent,Limits l)throws Exception{
        String id=LongRecordStore.uuid(sourceID);JSONObject loaded=load(store,id),core=loaded.getJSONObject("record");LongRecordStore.checkCore(core);
        long revision=core.getLong("revision");int count=(int)num(loaded.get("observation_count"),0,l.observations);
        boolean originalsExist=Files.exists(originals.toPath(),LinkOption.NOFOLLOW_LINKS);
        need(!originalsExist||(originals.isDirectory()&&!Files.isSymbolicLink(originals.toPath())),"Original directory is unavailable");
        File root=fresh(workParent,"export-"),snapshot=new File(root,"snapshot");boolean ok=false;
        try{
            need(snapshot.mkdir()&&new File(snapshot,"photos").mkdir(),"Cannot create snapshot directory");
            long[] metadataCounter={bytes(core).length};need(metadataCounter[0]<=l.metadataBytes,"Metadata total exceeds limit");space(root,metadataCounter[0],l);writeObject(new File(snapshot,"core.json"),core);
            long cursor=0;int written=0;
            try(OutputStream out=new BoundedOutput(new File(snapshot,"observations.ndjson"),metadataCounter,l.metadataBytes)){
                while(written<count){JSONObject page=store.process(new JSONObject().put("op","page").put("recordId",id).put("expectedRevision",revision).put("afterSequence",cursor).put("limit",100).toString());JSONArray rows=page.getJSONArray("items");need(rows.length()>0,"Missing observation page");for(int i=0;i<rows.length();i++){JSONObject row=rows.getJSONObject(i);need(row.getLong("sequence")==++cursor,"Stored sequence is not consecutive");writeLine(out,row);written++;}need(written<=count,"Observation count changed");}
            }
            Map<String,Photo> refs=observations(new File(snapshot,"observations.ndjson"),core,count,l);
            File[] files=originalsExist?originals.listFiles():new File[0];need(files!=null&&files.length<=l.photos,"Original count exceeds limit");Arrays.sort(files,Comparator.comparing(File::getName));
            Map<String,Photo> photos=new LinkedHashMap<>();Map<String,File> sources=new LinkedHashMap<>();long originalsBytes=0;int unlinked=0;
            try(OutputStream out=new BoundedOutput(new File(snapshot,"photos.ndjson"),metadataCounter,l.metadataBytes)){
                for(File file:files){String name=file.getName();need(name.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|webp)"),"Unexpected original file");Photo p=inspect(file,name.substring(0,36));need(p.path.equals("photos/"+name)&&!photos.containsKey(p.id),"Original filename or identity differs");Photo ref=refs.get(p.id);if(ref!=null)need(p.same(ref),"Observation and original differ");else unlinked++;photos.put(p.id,p);sources.put(p.id,file);originalsBytes=add(originalsBytes,p.bytes);need(originalsBytes<=l.originalBytes,"Original total exceeds limit");writeLine(out,p.json(ref!=null));}
            }
            need(photos.keySet().containsAll(refs.keySet()),"An observation original is missing");
            JSONObject manifest=new JSONObject().put("format","go-record-long-game-backup").put("schema_version",1).put("record_id",id).put("record_revision",revision).put("exported_at",Instant.now().toString())
                .put("core",descriptor(new File(snapshot,"core.json"),null)).put("observations",descriptor(new File(snapshot,"observations.ndjson"),count)).put("photos",descriptor(new File(snapshot,"photos.ndjson"),photos.size()))
                .put("original_bytes",originalsBytes).put("unreferenced_photo_count",unlinked).put("entry_count",photos.size()+4);
            byte[] manifestBytes=bytes(manifest);need(manifestBytes.length<=MANIFEST,"Manifest byte limit");
            need(add(metadataCounter[0],manifestBytes.length)<=l.metadataBytes,"Metadata total exceeds limit");
            writeObject(new File(snapshot,"manifest.json"),manifest);
            Map<String,Long> inventory=new LinkedHashMap<>();long metadata=0;for(String name:Arrays.asList("manifest.json","core.json","observations.ndjson","photos.ndjson")){long n=regular(new File(snapshot,name));inventory.put(name,n);metadata=add(metadata,n);}need(metadata<=l.metadataBytes,"Metadata total exceeds limit");
            for(Photo p:photos.values())inventory.put(p.path,p.bytes);long archiveSize=projectedArchive(inventory);need(archiveSize<=l.archiveBytes,"Archive exceeds limit");space(root,add(originalsBytes,archiveSize),l);
            for(Photo p:photos.values())copyVerified(sources.get(p.id),new File(snapshot,p.path),p);
            need(load(store,id).getJSONObject("record").getLong("revision")==revision,"Revision changed during export");
            List<UstarArchive.Source> entries=new ArrayList<>();for(String name:inventory.keySet())entries.add(UstarArchive.Source.file(name,new File(snapshot,name)));
            File archive=new File(root,"game.tar");UstarArchive.writeNew(archive,entries,l.container());need(archive.length()==archiveSize,"Archive size differs from projection");
            ok=true;return new Prepared(snapshot,archive,core,manifest);
        }finally{if(!ok)remove(root);}
    }

    /** Verifies all resources in private staging. No database or legacy directory is opened. */
    public static Prepared validateArchive(File archive,File workParent,Limits l)throws Exception{
        File root=null;boolean ok=false;
        try(UstarArchive.Reader r=UstarArchive.open(archive,l.container())){
            Map<String,Long> sizes=new LinkedHashMap<>();for(UstarArchive.Entry e:r.entries())sizes.put(e.name,e.size);
            need(sizes.keySet().containsAll(BASE),"Missing metadata member");byte[] manifestBytes=r.readSmall("manifest.json",MANIFEST);JSONObject manifest=object(manifestBytes);
            need("go-record-long-game-backup".equals(manifest.getString("format"))&&num(manifest.get("schema_version"),1,1)==1,"Unsupported backup");
            String id=LongRecordStore.uuid(manifest.get("record_id"));long revision=num(manifest.get("record_revision"),1,LongRecordStore.REV);LongRecordStore.time(manifest.get("exported_at"));
            int count=(int)num(manifest.getJSONObject("observations").get("count"),0,l.observations),photoCount=(int)num(manifest.getJSONObject("photos").get("count"),0,l.photos);
            need(num(manifest.get("entry_count"),4,l.members)==sizes.size()&&sizes.size()==photoCount+4,"Member count differs");
            long expectedOriginal=num(manifest.get("original_bytes"),0,l.originalBytes),metadata=manifestBytes.length,payload=0;
            for(String key:Arrays.asList("core","observations","photos")){String name=key.equals("core")?"core.json":key+".ndjson";JSONObject d=manifest.getJSONObject(key);long n=num(d.get("bytes"),0,USTARArchiveMax());need(name.equals(d.getString("path"))&&sizes.get(name)==n,"Metadata size/path differs before extraction");if(key.equals("core"))need(n>0&&n<=CORE,"Core byte limit");metadata=add(metadata,n);need(metadata<=l.metadataBytes,"Metadata total exceeds limit");need(d.getString("sha256").matches("[0-9a-f]{64}"),"Invalid metadata SHA-256");}
            for(Map.Entry<String,Long> e:sizes.entrySet()){if(!BASE.contains(e.getKey()))need(e.getKey().matches("photos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|webp)")&&e.getValue()>=12&&e.getValue()<=IMAGE,"Unexpected or oversized member");payload=add(payload,e.getValue());}
            need(payload==add(metadata,expectedOriginal),"Container byte total differs from manifest");space(workParent,payload,l);
            root=fresh(workParent,"validate-");need(new File(root,"photos").mkdir(),"Cannot create original staging");
            Files.write(new File(root,"manifest.json").toPath(),manifestBytes,StandardOpenOption.CREATE_NEW);
            for(String key:Arrays.asList("core","observations","photos")){String name=key.equals("core")?"core.json":key+".ndjson";File target=new File(root,name);r.copyToNewFile(name,target);need(hash(target).equals(manifest.getJSONObject(key).getString("sha256")),"Metadata SHA-256 differs");}
            JSONObject core=readObject(new File(root,"core.json"),CORE);LongRecordStore.checkCore(core);need(LongRecordStore.uuid(core.get("id")).equals(id)&&core.getLong("revision")==revision,"Core identity differs");
            Map<String,Photo> refs=observations(new File(root,"observations.ndjson"),core,count,l),photos=new LinkedHashMap<>();Set<String> names=new HashSet<>(BASE);long total=0;int unlinked=0;
            try(Lines lines=new Lines(new File(root,"photos.ndjson"))){JSONObject row;while((row=lines.next())!=null){need(photos.size()<l.photos,"Photo count limit");Photo p=reference(row);need(p.path.equals(row.getString("path"))&&!photos.containsKey(p.id)&&sizes.containsKey(p.path)&&sizes.get(p.path)==p.bytes,"Photo identity/path/size differs before extraction");need(row.get("referenced") instanceof Boolean,"Invalid reference flag");Photo ref=refs.get(p.id);need(row.getBoolean("referenced")== (ref!=null),"Reference flag differs");if(ref!=null)need(p.same(ref),"Observation and photo index differ");else unlinked++;photos.put(p.id,p);names.add(p.path);total=add(total,p.bytes);need(total<=l.originalBytes,"Original byte limit");}}
            need(photos.size()==photoCount&&photos.keySet().containsAll(refs.keySet())&&names.equals(sizes.keySet()),"Missing/extra original");need(total==expectedOriginal&&num(manifest.get("unreferenced_photo_count"),0,l.photos)==unlinked,"Original totals differ");
            for(Photo p:photos.values()){File target=new File(root,p.path);r.copyToNewFile(p.path,target);need(inspect(target,p.id).same(p),"Original image/SHA-256 differs");}
            ok=true;return new Prepared(root,null,core,manifest);
        }finally{if(!ok&&root!=null)remove(root);}
    }
    private static long USTARArchiveMax(){return UstarArchive.MAX_MEMBER_BYTES;}
}
