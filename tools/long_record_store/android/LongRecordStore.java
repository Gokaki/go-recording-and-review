package org.gorecord.longstore;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteStatement;
import org.json.*;
import java.io.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.*;
import java.math.BigDecimal;

/** Isolated incremental store. Does not open the application's legacy directories. */
public final class LongRecordStore implements AutoCloseable {
    static final int CORE = 4*1024*1024, OBS = 64*1024, COMMAND = 12*1024*1024;
    static final long SAFE = 9007199254740991L, REV = 2147483647L;
    private static final Map<String,Integer> OPEN_FILES=new HashMap<>();
    private final SQLiteDatabase db;
    private final File databaseFile;
    private boolean closed;
    public LongRecordStore(File file) throws Exception {
        File parent=file.getAbsoluteFile().getParentFile();
        if(!parent.isDirectory()&&!parent.mkdirs())throw new IOException("Cannot create probe database directory");
        databaseFile=file.getCanonicalFile();
        synchronized(OPEN_FILES){
        // These are user records, not disposable cache files. Preserve files on corruption.
        db=SQLiteDatabase.openOrCreateDatabase(databaseFile.getPath(),null,damaged -> {});
        try{
        db.execSQL("PRAGMA foreign_keys=ON");
        String mode=scalar("PRAGMA journal_mode=DELETE",null);
        if(!"delete".equalsIgnoreCase(mode))throw new IOException("Rollback journal unavailable");
        db.execSQL("PRAGMA synchronous=FULL");
        number("PRAGMA busy_timeout=5000",null);
        db.execSQL("CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,updated_at TEXT NOT NULL,core_json TEXT NOT NULL,title TEXT NOT NULL,kind TEXT NOT NULL,board_size INTEGER NOT NULL,status TEXT NOT NULL)");
        db.execSQL("CREATE TABLE IF NOT EXISTS observations(record_id TEXT NOT NULL,sequence INTEGER NOT NULL CHECK(sequence>0),id TEXT NOT NULL,confirmed_turn INTEGER,payload_json TEXT NOT NULL,PRIMARY KEY(record_id,id),UNIQUE(record_id,sequence),FOREIGN KEY(record_id) REFERENCES games(id))");
        db.execSQL("CREATE INDEX IF NOT EXISTS observation_turn ON observations(record_id,confirmed_turn,sequence)");
        OPEN_FILES.put(databaseFile.getPath(),OPEN_FILES.getOrDefault(databaseFile.getPath(),0)+1);
        }catch(Exception e){db.close();throw e;}
        }
    }
    public synchronized void close(){if(closed)return;synchronized(OPEN_FILES){db.close();closed=true;int n=OPEN_FILES.get(databaseFile.getPath());if(n==1)OPEN_FILES.remove(databaseFile.getPath());else OPEN_FILES.put(databaseFile.getPath(),n-1);}}
    public synchronized JSONObject settings()throws Exception{return new JSONObject().put("sqlite_version",scalar("SELECT sqlite_version()",null)).put("journal_mode",scalar("PRAGMA journal_mode",null)).put("synchronous",number("PRAGMA synchronous",null));}
    private String scalar(String sql,String[] args){SQLiteStatement s=db.compileStatement(sql);try{if(args!=null)for(int i=0;i<args.length;i++)s.bindString(i+1,args[i]);return s.simpleQueryForString();}finally{s.close();}}
    private long number(String sql,String[] args){SQLiteStatement s=db.compileStatement(sql);try{if(args!=null)for(int i=0;i<args.length;i++)s.bindString(i+1,args[i]);return s.simpleQueryForLong();}finally{s.close();}}
    /** Internal installation of a closed database created through this app's validated commits. */
    synchronized JSONObject installPreparedGame(File stagingDatabase,String recordId,long expectedObservationCount,JSONObject committedCore)throws Exception{
        String id=uuid(recordId);need(expectedObservationCount>=0&&expectedObservationCount<=SAFE,"Invalid prepared observation count");
        need(encoded(committedCore).getBytes(StandardCharsets.UTF_8).length<=CORE,"Core exceeds 4 MiB");json(committedCore,0);checkCore(committedCore);
        need(id.equals(uuid(committedCore.get("id")))&&integer(committedCore.get("revision"),1,1)==1,"Invalid installed core identity/revision");
        need(!closed&&!db.inTransaction(),"Destination is closed or already in a transaction");
        synchronized(OPEN_FILES){
            need(Files.isRegularFile(stagingDatabase.toPath(),LinkOption.NOFOLLOW_LINKS)&&!Files.isSymbolicLink(stagingDatabase.toPath()),"Prepared database must be a regular non-symlink file");
            File source=stagingDatabase.getCanonicalFile();need(!Files.isSameFile(source.toPath(),databaseFile.toPath()),"Prepared database is the destination");
            need(!OPEN_FILES.containsKey(source.getPath()),"Prepared database is still open");
            for(String suffix:new String[]{"-journal","-wal","-shm"})need(!Files.exists(new File(source.getPath()+suffix).toPath(),LinkOption.NOFOLLOW_LINKS),"Prepared database has an active or residual journal");
            // A bad ATTACH can invoke Android's corruption handler on the destination.
            // Verify only the private source on a separately closed read-only connection first.
            byte[] header=new byte[16];try(InputStream in=new FileInputStream(source)){need(in.read(header)==16&&Arrays.equals(header,"SQLite format 3\u0000".getBytes(StandardCharsets.US_ASCII)),"Prepared file is not a database");}
            SQLiteDatabase checked=SQLiteDatabase.openDatabase(source.getPath(),null,SQLiteDatabase.OPEN_READONLY,damaged -> {});
            try(Cursor c=checked.rawQuery("PRAGMA integrity_check",null)){need(c.moveToNext()&&"ok".equals(c.getString(0))&&!c.moveToNext(),"Prepared database integrity check failed");}
            finally{checked.close();}
            try(Cursor c=db.rawQuery("PRAGMA database_list",null)){while(c.moveToNext())need(!"prepared_install".equals(c.getString(1)),"Prepared alias is already attached");}
            boolean attached=false,committed=false;Exception failure=null,cleanup=null;JSONObject result=null;
            try{
                db.execSQL("ATTACH DATABASE ? AS prepared_install",new Object[]{source.getPath()});attached=true;
                db.beginTransaction();
                try{
                    need(number("SELECT count(*) FROM prepared_install.games",null)==1&&number("SELECT count(*) FROM prepared_install.games WHERE id=?",new String[]{id})==1,"Prepared database contains a different game");
                    need(number("SELECT length(CAST(core_json AS BLOB)) FROM prepared_install.games WHERE id=?",new String[]{id})<=CORE,"Prepared core exceeds 4 MiB");
                    JSONObject sourceCore=new JSONObject(scalar("SELECT core_json FROM prepared_install.games WHERE id=?",new String[]{id}));json(sourceCore,0);checkCore(sourceCore);
                    need(number("SELECT revision FROM prepared_install.games WHERE id=?",new String[]{id})==integer(sourceCore.get("revision"),1,REV),"Prepared revision differs");
                    JSONObject a=new JSONObject(encoded(sourceCore)),b=new JSONObject(encoded(committedCore));for(String key:new String[]{"revision","updated_at"}){a.remove(key);b.remove(key);}need(equal(a,b),"Prepared core differs from committed content");
                    need(number("SELECT count(*) FROM prepared_install.observations",null)==expectedObservationCount&&number("SELECT count(*) FROM prepared_install.observations WHERE record_id=?",new String[]{id})==expectedObservationCount,"Prepared observation count differs");
                    need(number("SELECT coalesce(min(sequence),0) FROM prepared_install.observations",null)==(expectedObservationCount==0?0:1)&&number("SELECT coalesce(max(sequence),0) FROM prepared_install.observations",null)==expectedObservationCount&&number("SELECT count(DISTINCT sequence) FROM prepared_install.observations",null)==expectedObservationCount,"Prepared sequences are not consecutive");
                    need(number("SELECT count(*) FROM games WHERE id=?",new String[]{id})==0,"Destination game already exists");
                    db.execSQL("INSERT INTO games(id,revision,updated_at,core_json,title,kind,board_size,status) VALUES(?,?,?,?,?,?,?,?)",new Object[]{id,1,committedCore.getString("updated_at"),encoded(committedCore),committedCore.optString("title",""),committedCore.getString("kind"),committedCore.getInt("board_size"),committedCore.getString("status")});
                    db.execSQL("INSERT INTO observations(record_id,sequence,id,confirmed_turn,payload_json) SELECT record_id,sequence,id,confirmed_turn,payload_json FROM prepared_install.observations WHERE record_id=? ORDER BY sequence",new Object[]{id});
                    result=reply(id,committedCore).put("status","installed");db.setTransactionSuccessful();
                }finally{db.endTransaction();}
                committed=true;
            }catch(Exception e){failure=e;}
            finally{if(attached)try{db.execSQL("DETACH DATABASE prepared_install");}catch(Exception e){cleanup=e;}}
            if(failure!=null){if(cleanup!=null)failure.addSuppressed(cleanup);throw failure;}
            need(committed&&result!=null,"Prepared installation did not commit");if(cleanup!=null)result.put("cleanup_error",cleanup.toString());return result;
        }
    }
    public synchronized JSONObject process(String text)throws Exception{
        need(text.getBytes(StandardCharsets.UTF_8).length<=COMMAND,"Command exceeds 12 MiB");
        JSONObject c=new JSONObject(text);json(c,0);
        switch(c.getString("op")){
            case "commit":return commit(c);
            case "load":return load(uuid(c.get("recordId")));
            case "list":return list();
            case "page":return page(c);
            default:throw new IOException("Unsupported operation");
        }
    }
    private JSONObject stored(String id)throws Exception{
        if(number("SELECT count(*) FROM games WHERE id=?",new String[]{id})==0)throw new IOException("Game not found");
        // A 4 MiB core must not depend on CursorWindow's per-row capacity.
        return new JSONObject(scalar("SELECT core_json FROM games WHERE id=?",new String[]{id}));
    }
    private JSONObject reply(String id,JSONObject core)throws Exception{
        return new JSONObject().put("record",core).put("observation_count",number("SELECT count(*) FROM observations WHERE record_id=?",new String[]{id})).put("last_sequence",number("SELECT coalesce(max(sequence),0) FROM observations WHERE record_id=?",new String[]{id}));
    }
    private JSONObject load(String id)throws Exception{db.beginTransaction();try{JSONObject r=reply(id,stored(id));db.setTransactionSuccessful();return r;}finally{db.endTransaction();}}
    synchronized JSONObject loadIfPresent(String recordId)throws Exception{String id=uuid(recordId);return number("SELECT count(*) FROM games WHERE id=?",new String[]{id})==0?null:load(id);}
    /** Native resource accounting only; no additional JSON command or JavaScript exposure. */
    public synchronized JSONObject projectedUsage(String recordId,JSONArray incoming)throws Exception{
        String id=uuid(recordId);need(incoming.length()<=100,"At most 100 upserts");
        long count=number("SELECT count(*) FROM observations WHERE record_id=?",new String[]{id});
        long lines=number("SELECT coalesce(sum(length(CAST(payload_json AS BLOB))+length(CAST(sequence AS TEXT))+29),0) FROM observations WHERE record_id=?",new String[]{id});
        long sequence=number("SELECT coalesce(max(sequence),0) FROM observations WHERE record_id=?",new String[]{id});Set<String> seen=new HashSet<>();
        for(int i=0;i<incoming.length();i++){JSONObject o=incoming.getJSONObject(i);String oid=uuid(o.get("id"));need(seen.add(oid),"Duplicate observation ID");int bytes=encoded(o).getBytes(StandardCharsets.UTF_8).length;need(bytes<=OBS,"Observation exceeds 64 KiB");
            boolean exists=number("SELECT count(*) FROM observations WHERE record_id=? AND id=?",new String[]{id,oid})!=0;
            if(exists){long previous=number("SELECT length(CAST(payload_json AS BLOB)) FROM observations WHERE record_id=? AND id=?",new String[]{id,oid});lines=Math.addExact(lines,bytes-previous);}
            else{sequence=Math.addExact(sequence,1);count=Math.addExact(count,1);lines=Math.addExact(lines,bytes+Long.toString(sequence).length()+29L);}
        }
        long core=number("SELECT coalesce(sum(length(CAST(core_json AS BLOB))),0) FROM games WHERE id=?",new String[]{id});
        return new JSONObject().put("core_bytes",core).put("observation_count",count).put("observation_jsonl_bytes",lines);
    }
    private JSONObject commit(JSONObject c)throws Exception{
        JSONObject core=c.getJSONObject("record");
        need(encoded(core).getBytes(StandardCharsets.UTF_8).length<=CORE,"Core exceeds 4 MiB");
        JSONArray observations=c.getJSONArray("observations");need(observations.length()<=100,"At most 100 upserts");
        for(int i=0;i<observations.length();i++)need(encoded(observations.getJSONObject(i)).getBytes(StandardCharsets.UTF_8).length<=OBS,"Observation exceeds 64 KiB");
        checkCore(core);
        long expected=integer(c.get("expectedRevision"),0,REV-1);need(integer(core.get("revision"),0,REV)==expected,"Revision mismatch");
        String id=uuid(core.get("id"));
        Set<String> ids=new HashSet<>();
        for(int i=0;i<observations.length();i++){JSONObject o=observations.getJSONObject(i);checkObservation(o,core);need(ids.add(uuid(o.get("id"))),"Duplicate observation ID");}
        db.beginTransaction();try{
            boolean exists=number("SELECT count(*) FROM games WHERE id=?",new String[]{id})!=0;
            need(exists?integer(stored(id).get("revision"),0,REV)==expected:expected==0,"Stale revision");
            long sequence=number("SELECT coalesce(max(sequence),0) FROM observations WHERE record_id=?",new String[]{id});
            core.put("revision",expected+1);core.put("updated_at",Instant.now().toString());checkCore(core);
            Object[] values={expected+1,core.getString("updated_at"),encoded(core),core.optString("title",""),core.getString("kind"),core.getInt("board_size"),core.getString("status"),id};
            if(exists)db.execSQL("UPDATE games SET revision=?,updated_at=?,core_json=?,title=?,kind=?,board_size=?,status=? WHERE id=?",values);
            else db.execSQL("INSERT INTO games(revision,updated_at,core_json,title,kind,board_size,status,id) VALUES(?,?,?,?,?,?,?,?)",values);
            for(int i=0;i<observations.length();i++){
                JSONObject o=observations.getJSONObject(i);String oid=uuid(o.get("id"));
                boolean update=number("SELECT count(*) FROM observations WHERE record_id=? AND id=?",new String[]{id,oid})!=0;
                if(update){JSONObject previous=new JSONObject(scalar("SELECT payload_json FROM observations WHERE record_id=? AND id=?",new String[]{id,oid}));for(String key:new String[]{"photo","calibration","at","source","source_timestamp"})need(previous.has(key)==o.has(key)&&equal(previous.opt(key),o.opt(key)),"Original identity changed: "+key);}
                Object turn=o.has("confirmed_turn")?integer(o.get("confirmed_turn"),0,SAFE):null;
                if(update)db.execSQL("UPDATE observations SET confirmed_turn=?,payload_json=? WHERE record_id=? AND id=?",new Object[]{turn,encoded(o),id,oid});
                else {need(sequence<SAFE,"Sequence exhausted");db.execSQL("INSERT INTO observations(record_id,sequence,id,confirmed_turn,payload_json) VALUES(?,?,?,?,?)",new Object[]{id,++sequence,oid,turn,encoded(o)});}
            }
            JSONObject result=reply(id,core);db.setTransactionSuccessful();return result;
        }finally{db.endTransaction();}
    }
    private JSONObject list()throws Exception{
        JSONArray rows=new JSONArray();try(Cursor c=db.rawQuery("SELECT g.id,g.title,g.kind,g.revision,g.updated_at,g.board_size,g.status,(SELECT count(*) FROM observations o WHERE o.record_id=g.id) FROM games g ORDER BY g.updated_at DESC,g.id",null)){
            while(c.moveToNext())rows.put(new JSONObject().put("id",c.getString(0)).put("title",c.getString(1)).put("kind",c.getString(2)).put("revision",c.getLong(3)).put("updated_at",c.getString(4)).put("board_size",c.getInt(5)).put("status",c.getString(6)).put("observation_count",c.getLong(7)));
        }return new JSONObject().put("records",rows);
    }
    private JSONObject page(JSONObject c)throws Exception{
        String id=uuid(c.get("recordId"));long expected=integer(c.get("expectedRevision"),0,REV),after=integer(c.get("afterSequence"),0,SAFE),limit=integer(c.get("limit"),1,100);
        Object filter=c.opt("confirmedTurn");boolean filtered=filter!=null&&filter!=JSONObject.NULL;long turn=filtered?integer(filter,0,SAFE):0;
        db.beginTransaction();try{
            need(integer(stored(id).get("revision"),0,REV)==expected,"Stale revision");
            ArrayList<String> args=new ArrayList<>(Arrays.asList(id,Long.toString(after)));String where="record_id=? AND sequence>?";
            if(filtered){where+=" AND confirmed_turn=?";args.add(Long.toString(turn));}args.add(Long.toString(limit+1));
            JSONArray items=new JSONArray();long next=after;boolean more=false;
            try(Cursor rows=db.rawQuery("SELECT sequence,payload_json FROM observations WHERE "+where+" ORDER BY sequence LIMIT ?",args.toArray(new String[0]))){while(rows.moveToNext()){if(items.length()==limit){more=true;break;}next=rows.getLong(0);items.put(new JSONObject().put("sequence",next).put("observation",new JSONObject(rows.getString(1))));}}
            JSONObject r=new JSONObject().put("record_id",id).put("record_revision",expected).put("items",items).put("next_after_sequence",next).put("has_more",more).put("observation_count",number("SELECT count(*) FROM observations WHERE record_id=?",new String[]{id}));
            db.setTransactionSuccessful();return r;
        }finally{db.endTransaction();}
    }
    static void need(boolean value,String message)throws IOException{if(!value)throw new IOException(message);}
    static String uuid(Object value)throws Exception{need(value instanceof String&&((String)value).matches("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"),"Invalid UUID");return ((String)value).toLowerCase(Locale.ROOT);}
    static long integer(Object value,long min,long max)throws Exception{need(value instanceof Number,"Expected integer");double n=((Number)value).doubleValue();need(Double.isFinite(n)&&n==Math.rint(n)&&n>=min&&n<=max,"Invalid integer");return (long)n;}
    static double real(Object value)throws Exception{need(value instanceof Number,"Expected number");double n=((Number)value).doubleValue();need(Double.isFinite(n),"Invalid number");return n;}
    static void time(Object value)throws Exception{need(value instanceof String&&((String)value).matches("\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,9})?(Z|[+-]\\d{2}:\\d{2})"),"Invalid timestamp");OffsetDateTime.parse((String)value);}
    static String encoded(JSONObject o){return o.toString().replace("\\/","/");}
    static void json(Object v,int depth)throws Exception{need(depth<=48,"JSON nesting exceeds limit");if(v instanceof JSONObject){JSONObject o=(JSONObject)v;for(Iterator<String> k=o.keys();k.hasNext();)json(o.get(k.next()),depth+1);}else if(v instanceof JSONArray){JSONArray a=(JSONArray)v;for(int i=0;i<a.length();i++)json(a.get(i),depth+1);}else if(v instanceof Number)real(v);}
    static boolean equal(Object a,Object b)throws Exception{
        if(a==null||b==null)return a==b;if(a==JSONObject.NULL||b==JSONObject.NULL)return a==b;
        if(a instanceof JSONObject&&b instanceof JSONObject){JSONObject x=(JSONObject)a,y=(JSONObject)b;if(x.length()!=y.length())return false;for(Iterator<String> k=x.keys();k.hasNext();){String key=k.next();if(!y.has(key)||!equal(x.get(key),y.get(key)))return false;}return true;}
        if(a instanceof JSONArray&&b instanceof JSONArray){JSONArray x=(JSONArray)a,y=(JSONArray)b;if(x.length()!=y.length())return false;for(int i=0;i<x.length();i++)if(!equal(x.get(i),y.get(i)))return false;return true;}
        if(a instanceof Number&&b instanceof Number)return new BigDecimal(a.toString()).compareTo(new BigDecimal(b.toString()))==0;
        return a.getClass()==b.getClass()&&a.equals(b);
    }
    static int[] states(JSONArray a,int n,boolean unknown)throws Exception{need(a.length()==n*n,"Invalid state length");int[] b=new int[a.length()];for(int i=0;i<b.length;i++)b[i]=(int)integer(a.get(i),unknown?-1:0,2);return b;}
    static void checkCore(JSONObject g)throws Exception{
        need(encoded(g).getBytes(StandardCharsets.UTF_8).length<=CORE,"Core exceeds 4 MiB");
        need(integer(g.get("schema_version"),2,2)==2&&"go-game".equals(g.get("kind"))&&"top-left-row-major".equals(g.get("coordinate_system")),"Invalid core schema");uuid(g.get("id"));integer(g.get("revision"),0,REV);
        int n=(int)integer(g.get("board_size"),9,19);need(n==9||n==13||n==19,"Unsupported board");
        int[] initial=states(g.getJSONArray("initial_states"),n,false),current=states(g.getJSONArray("current_states"),n,false);
        int colour=colour(g.get("initial_player"));Replay r=replay(initial,g.getJSONArray("moves"),n,colour,g.getString("rules"));need(Arrays.equals(r.board,current)&&r.next==colour(g.get("player_to_move")),"History differs from position");
        double komi=real(g.get("komi"));need(Math.abs(komi)<=400&&komi*2==Math.rint(komi*2),"Invalid komi");need(g.get("reviewed") instanceof Boolean&&Arrays.asList("paused","recording","ended").contains(g.getString("status")),"Invalid status");
        for(String k:new String[]{"observations","bookmarks","corrections","gaps"})g.getJSONArray(k);need(g.getJSONArray("observations").length()==0,"Core observations must be empty");time(g.get("created_at"));time(g.get("updated_at"));
    }
    static void checkObservation(JSONObject o,JSONObject g)throws Exception{
        need(encoded(o).getBytes(StandardCharsets.UTF_8).length<=OBS,"Observation exceeds 64 KiB");
        String id=uuid(o.get("id"));JSONObject p=o.getJSONObject("photo");need(id.equals(uuid(p.get("id")))&&!p.has("data_url"),"Invalid photo identity");need(p.get("sha256") instanceof String&&p.getString("sha256").matches("[0-9a-f]{64}"),"Invalid SHA-256");integer(p.get("bytes"),12,8*1024*1024);
        long w=integer(p.get("width"),2,16384),h=integer(p.get("height"),2,16384);need(w*h<=100000000,"Image dimensions too large");time(p.get("received_at"));time(o.get("at"));
        String mime=p.getString("mime"),ext=mime.equals("image/jpeg")?"jpg":mime.equals("image/png")?"png":mime.equals("image/webp")?"webp":null;need(ext!=null,"Invalid image MIME");URI url=new URI(p.getString("url"));
        need(Arrays.asList("http","https").contains(url.getScheme())&&Arrays.asList("gorecord.local","127.0.0.1","localhost").contains(url.getHost())&&url.getRawUserInfo()==null&&url.getRawQuery()==null&&url.getRawFragment()==null&&("/photos/"+uuid(g.get("id"))+"/"+id+"."+ext).equals(url.getRawPath()),"Invalid private photo path");
        JSONObject c=o.getJSONObject("calibration");double rw=integer(c.get("raster_width"),2,16384),rh=integer(c.get("raster_height"),2,16384);JSONArray corners=c.getJSONArray("corners");need(corners.length()==4,"Invalid corners");double[][] xy=new double[4][2];for(int i=0;i<4;i++){JSONArray a=corners.getJSONArray(i);need(a.length()==2,"Invalid corner");xy[i][0]=real(a.get(0));xy[i][1]=real(a.get(1));need(xy[i][0]>=0&&xy[i][0]<rw&&xy[i][1]>=0&&xy[i][1]<rh,"Corner outside photo");}for(int i=0;i<4;i++){double[] a=xy[i],b=xy[(i+1)%4],d=xy[(i+2)%4];need((b[0]-a[0])*(d[1]-b[1])-(b[1]-a[1])*(d[0]-b[0])>1e-8,"Corners not clockwise convex");}
        int n=g.getInt("board_size");if(o.has("board_size"))need(integer(o.get("board_size"),n,n)==n,"Observation board mismatch");if(o.has("states"))states(o.getJSONArray("states"),n,true);
        if(o.has("confirmed_turn")){long t=integer(o.get("confirmed_turn"),0,SAFE);JSONArray moves=o.getJSONArray("confirmed_moves");need(moves.length()==t,"Confirmed turn mismatch");replay(states(g.getJSONArray("initial_states"),n,false),moves,n,colour(g.get("initial_player")),g.getString("rules"));}else need(!o.has("confirmed_moves"),"Confirmed moves require turn");
    }
    static int colour(Object v)throws Exception{need("B".equals(v)||"W".equals(v),"Invalid player");return "B".equals(v)?1:2;}
    static int[] neighbours(int p,int n){int r=p/n,c=p%n;int[] a=new int[4];int k=0;if(r>0)a[k++]=p-n;if(r<n-1)a[k++]=p+n;if(c>0)a[k++]=p-1;if(c<n-1)a[k++]=p+1;return Arrays.copyOf(a,k);}
    static Set<Integer> group(int[] b,int p,int n,Set<Integer> liberties){Set<Integer> s=new HashSet<>();ArrayDeque<Integer> q=new ArrayDeque<>();q.add(p);while(!q.isEmpty()){int x=q.pop();if(!s.add(x))continue;for(int y:neighbours(x,n))if(b[y]==0)liberties.add(y);else if(b[y]==b[p]&&!s.contains(y))q.add(y);}return s;}
    static class Replay{int[] board;int next;Replay(int[] b,int n){board=b;next=n;}}
    static Replay replay(int[] initial,JSONArray moves,int n,int next,String rules)throws Exception{
        need(moves.length()<=4096,"History exceeds 4096 moves");
        need(Arrays.asList("japanese","chinese","korean","chinese-kgs","chinese-ogs","aga").contains(rules),"Unsupported rules");String koRule=rules.equals("aga")?"situational":rules.startsWith("chinese-")?"positional":"simple";
        int[] board=initial.clone();Set<Integer> checked=new HashSet<>();for(int i=0;i<board.length;i++)if(board[i]!=0&&!checked.contains(i)){Set<Integer> libs=new HashSet<>();checked.addAll(group(board,i,n,libs));need(!libs.isEmpty(),"Initial stones without liberties");}
        Set<String> positions=new HashSet<>(),situations=new HashSet<>();positions.add(Arrays.toString(board));situations.add(Arrays.toString(board)+next);int ko=-1;
        for(int i=0;i<moves.length();i++){JSONArray m=moves.getJSONArray(i);need(m.length()==2&&colour(m.get(0))==next&&m.get(1) instanceof String,"Invalid move player");String s=m.getString(1);int opponent=3-next;if(s.equals("pass"))ko=-1;else{
            need(s.matches("[A-HJ-T][1-9][0-9]?"),"Invalid move");int col="ABCDEFGHJKLMNOPQRST".indexOf(s.charAt(0)),row=n-Integer.parseInt(s.substring(1));need(col>=0&&col<n&&row>=0&&row<n,"Move outside board");int p=row*n+col;need(board[p]==0&&(!koRule.equals("simple")||p!=ko),"Occupied or ko move");int[] b=board.clone();b[p]=next;Set<Integer> taken=new HashSet<>();for(int q:neighbours(p,n))if(b[q]==opponent){Set<Integer> libs=new HashSet<>();Set<Integer> stones=group(b,q,n,libs);if(libs.isEmpty())taken.addAll(stones);}for(int q:taken)b[q]=0;Set<Integer> libs=new HashSet<>(),own=group(b,p,n,libs);need(!libs.isEmpty(),"Suicide");need(!koRule.equals("positional")||!positions.contains(Arrays.toString(b)),"Positional superko");need(!koRule.equals("situational")||!situations.contains(Arrays.toString(b)+opponent),"Situational superko");ko=taken.size()==1&&own.size()==1&&libs.size()==1?taken.iterator().next():-1;board=b;
        }next=opponent;positions.add(Arrays.toString(board));situations.add(Arrays.toString(board)+next);}return new Replay(board,next);
    }
}
