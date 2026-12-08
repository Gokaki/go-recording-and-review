package org.gorecord.prototype;

import org.json.*;
import java.io.*;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import android.os.SystemClock;

/** Bounded original-photo upload; no JavaScript Base64 or mutable game state. */
final class PhotoRecognitionRequests implements AutoCloseable {
    interface Connection { HttpURLConnection open(String url)throws Exception; }
    interface Original { byte[] read(String game,String photo)throws Exception; }
    interface Deliver { void send(String id,boolean ok,String key,Object value); }
    private final Connection connections;private final Original originals;private final Deliver deliver;
    private final ThreadPoolExecutor worker=new ThreadPoolExecutor(1,1,0,TimeUnit.MILLISECONDS,new ArrayBlockingQueue<Runnable>(1));
    private final ScheduledThreadPoolExecutor timer=new ScheduledThreadPoolExecutor(1);
    private final ExecutorService disconnects=Executors.newSingleThreadExecutor();
    private final ConcurrentHashMap<String,Request> pending=new ConcurrentHashMap<>();
    private volatile boolean closed;
    PhotoRecognitionRequests(Connection c,Original o,Deliver d){connections=c;originals=o;deliver=d;timer.setRemoveOnCancelPolicy(true);}
    private final class Request {
        final String id;final long endsAt=SystemClock.elapsedRealtime()+30000;final AtomicBoolean done=new AtomicBoolean();final AtomicReference<HttpURLConnection> connection=new AtomicReference<>();
        volatile Future<?> task;volatile ScheduledFuture<?> timeout;
        Request(String id){this.id=id;}
        void finish(boolean ok,Object value){if(!done.compareAndSet(false,true))return;pending.remove(id,this);if(timeout!=null)timeout.cancel(false);if(ok&&SystemClock.elapsedRealtime()>=endsAt){ok=false;value="Automatic recognition exceeded the 30 second limit";}deliver.send(id,ok,ok?"recognition":"error",value);}
        void stop(String message){finish(false,message);HttpURLConnection c=connection.get();if(c!=null){try{disconnects.execute(c::disconnect);}catch(RejectedExecutionException ignored){}}Future<?> f=task;if(f!=null){f.cancel(true);if(f instanceof Runnable)worker.remove((Runnable)f);}}
    }
    void start(String url,String token,String game,String photo,String id){
        if(id==null||id.length()>128||!id.matches("[A-Za-z0-9_.:-]+")){deliver.send(id,false,"error","Invalid recognition request ID");return;}
        Request r=new Request(id);
        if(closed){r.finish(false,"Recognition service is closed");return;}
        Request existing=pending.putIfAbsent(id,r);if(existing!=null){existing.stop("Recognition request ID is already active");return;}
        try{
            r.timeout=timer.schedule(()->r.stop("Automatic recognition exceeded the 30 second limit"),30,TimeUnit.SECONDS);
            r.task=worker.submit(()->run(r,url,token,game,photo));
        }catch(RejectedExecutionException e){r.stop("Automatic recognition is busy; wait for the current photo");}
    }
    private static byte[] read(InputStream input,int limit)throws IOException{
        try(InputStream in=input;ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] block=new byte[65536];int n;while((n=in.read(block))!=-1){if(out.size()+n>limit)throw new IOException("Recognition reply exceeds size limit");out.write(block,0,n);}return out.toByteArray();
        }
    }
    private void run(Request r,String url,String token,String game,String photo){
        HttpURLConnection c=null;
        try{
            if(r.done.get())return;
            game=NativeRecordStore.requireUuid(game,"game id").toLowerCase(java.util.Locale.ROOT);photo=NativeRecordStore.requireUuid(photo,"photo id").toLowerCase(java.util.Locale.ROOT);
            if(token==null||token.length()>256||token.contains("\r")||token.contains("\n"))throw new IOException("Invalid recognition token");
            byte[] bytes=originals.read(game,photo);if(r.done.get())return;
            NativeRecordStore.ImageInfo image=NativeRecordStore.inspectImage(bytes);
            if(!"image/jpeg".equals(image.mime))throw new IOException("Automatic camera recognition requires a JPEG original");
            String sha=NativeRecordStore.sha256(bytes);
            c=connections.open(url);r.connection.set(c);if(r.done.get()){c.disconnect();return;}
            c.setDoOutput(true);c.setRequestProperty("Content-Type","image/jpeg");c.setRequestProperty("Authorization","Bearer "+token);
            c.setRequestProperty("X-Go-Photo-Id",photo);c.setRequestProperty("X-Go-Game-Id",game);c.setRequestProperty("X-Go-Photo-SHA256",sha);c.setFixedLengthStreamingMode(bytes.length);
            try(OutputStream out=c.getOutputStream()){for(int offset=0;offset<bytes.length;offset+=65536){if(r.done.get())return;out.write(bytes,offset,Math.min(65536,bytes.length-offset));}}
            int status=c.getResponseCode();InputStream in=status>=200&&status<300?c.getInputStream():c.getErrorStream();if(in==null)throw new IOException("Recognition HTTP "+status);
            JSONObject reply=new JSONObject(new String(read(in,256*1024),StandardCharsets.UTF_8));
            if(status<200||status>=300)throw new IOException(reply.optString("error","Recognition HTTP "+status));
            if(!photo.equals(reply.getString("photo_id"))||!game.equals(reply.getString("game_id"))||!sha.equals(reply.getString("sha256"))||reply.getInt("board_size")!=19)throw new IOException("Recognition belongs to another original photo");
            JSONArray states=reply.getJSONArray("states");if(states.length()!=361)throw new IOException("Recognition must contain 361 intersections");
            for(int i=0;i<361;i++){Object v=states.get(i);if(!(v instanceof Integer)||((Integer)v)<-1||((Integer)v)>2)throw new IOException("Recognition contains invalid intersection states");}
            if("unresolved".equals(reply.optString("status"))){
                if(!reply.has("corners")||!reply.isNull("corners"))throw new IOException("Unresolved recognition must not contain board corners");
                for(int i=0;i<361;i++)if(states.getInt(i)!=-1)throw new IOException("Unresolved recognition must retain unknown intersections");
                reply.put("width",image.width).put("height",image.height);r.finish(true,reply);return;
            }
            JSONArray corners=reply.getJSONArray("corners");if(corners.length()!=4)throw new IOException("Automatic board corners were not found");
            for(int i=0;i<4;i++){JSONArray p=corners.getJSONArray(i);if(p.length()!=2)throw new IOException("Invalid automatic corners");for(int j=0;j<2;j++){Object v=p.get(j);if(!(v instanceof Number))throw new IOException("Invalid automatic corners");double n=((Number)v).doubleValue();if(!Double.isFinite(n)||n<0||n>(j==0?image.width-1:image.height-1))throw new IOException("Automatic corners lie outside the original image");}}
            reply.put("width",image.width).put("height",image.height);r.finish(true,reply);
        }catch(Exception e){r.finish(false,e.getMessage()==null?"Automatic recognition failed":e.getMessage());}
        finally{if(c!=null)c.disconnect();}
    }
    @Override public void close(){closed=true;for(Request r:pending.values())r.stop("Automatic recognition cancelled");worker.shutdownNow();timer.shutdownNow();disconnects.shutdown();}
}
