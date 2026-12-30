// Host the Android web interface and dispatch native requests for photos, games and engine analysis.
package org.gorecord.prototype;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Build;
import android.view.View;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.widget.Toast;
import android.widget.FrameLayout;
import android.util.Base64;
import org.json.JSONObject;
import org.gorecord.longstore.LongRecordStore;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.*;

/** Native shell for local bundled UI. Network requests are explicit, LAN-only operations. */
// Group the state and operations of MainActivity.
public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://gorecord.local";
    private static final int OPEN_IMAGE = 120, SAVE_FILE = 121, OPEN_WEB_FILE = 122,
        SAVE_GAME_BACKUP = 123, OPEN_GAME_BACKUP = 124, SAVE_LONG_FILE = 125, OPEN_LONG_BACKUP = 126;
    private static final int MAX_IMAGE = 8 * 1024 * 1024, MAX_JSON = 4 * 1024 * 1024;
    private WebView view;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newFixedThreadPool(2);
    private final CameraRequests cameraRequests = new CameraRequests(
        address -> connection(address, "GET", 12000),
        (id, ok, key, value) -> result(id, ok, key, value), MAX_IMAGE);
    private final PhotoRecognitionRequests photoRecognition=new PhotoRecognitionRequests(
        address->connection(address,"POST",20000),
        (game,photo)->{NativeRecordStore.PhotoFile original=this.recordStore.openPhoto(game,photo+".jpg");return bounded(original.stream,MAX_IMAGE);},
        (id,ok,key,value)->result(id,ok,key,value));
    private final ExecutorService recordExecutor = Executors.newSingleThreadExecutor();
    private NativeRecordStore recordStore;
    private LongRecordStore longRecordStore;
    private volatile LongNativeStorage longStorage;
    private String longRecordStoreError;
    private final Object longStoreLifecycle = new Object();
    private static final int MAX_LONG_COMMAND = 12 * 1024 * 1024;
    private String imageRequest;
    private byte[] exportBytes;
    private ValueCallback<Uri[]> fileCallback;
    private String backupExportRequest, backupExportRecordId;
    private String backupImportRequest, backupImportPolicy;
    private String longFileRequest,longImportRequest,longImportPolicy;
    private boolean longFileJSON;
    private LongNativeStorage.Export longExport;
    private volatile boolean activityResumed;
    private Object systemBackCallback;
    private boolean backPending;
    private long backGeneration;
    private Runnable backTimeout;

    // Handle the onCreate lifecycle callback in MainActivity.
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        java.io.File flag = new java.io.File(getFilesDir(),"lab-check.once");
        boolean labCheck = BuildConfig.DEBUG && Build.VERSION.SDK_INT >= 28 && flag.delete();
        if(labCheck)WebView.setDataDirectorySuffix("gr_local_check");
        cameraRequests.ble=new BoardBLE(this);

        try { recordStore = new NativeRecordStore(getFilesDir()); }
        catch (IOException error) {
            Toast.makeText(this, nativeText("Private game storage could not be opened"), Toast.LENGTH_LONG).show();
            finish(); return;
        }
        recordExecutor.execute(() -> {
            synchronized (longStoreLifecycle) {
                if(recordExecutor.isShutdown()) return;
                try { longRecordStore = new LongRecordStore(new File(getFilesDir(), "long-games.sqlite")); longStorage=new LongNativeStorage(getFilesDir(),recordStore,longRecordStore); }
                catch (Exception error) { longRecordStoreError = error.getMessage(); }
            }
        });
        view = new WebView(this);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true); // SAF-selected content URIs for backup import.
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setDefaultTextEncodingName("UTF-8");
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        view.addJavascriptInterface(new NativeBridge(), "GoNative");
        view.setWebChromeClient(new WebChromeClient() {
            // Calls from onShowFileChooser: onReceiveValue, addCategory, getAcceptTypes.
            @Override public boolean onShowFileChooser(WebView web, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT);pick.addCategory(Intent.CATEGORY_OPENABLE);
                String[] accept = params.getAcceptTypes();pick.setType(accept.length == 1 && accept[0].contains("/") ? accept[0] : "*/*");
                try {startActivityForResult(pick, OPEN_WEB_FILE);} catch(Exception e){fileCallback.onReceiveValue(null);fileCallback=null;}
                return true;
            }
        });
        view.setWebViewClient(new WebViewClient() {
            // Calls from shouldOverrideUrlLoading: isAsset, getUrl.
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                // Only the packaged page can retain access to the bridge.
                return !isAsset(req.getUrl());
            }
            // Calls from shouldInterceptRequest: getUrl, isPhoto, equals.
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (isPhoto(uri)) {
                    if (!"GET".equals(req.getMethod())) return response(405, "Method Not Allowed", "text/plain", "Photo requests use GET");
                    String[] parts = uri.getPath().split("/");
                    if (parts.length != 4) return response(404, "Not Found", "text/plain", "Photo not found");
                    try {
                        NativeRecordStore.PhotoFile photo = recordStore.openPhoto(parts[2], parts[3]);
                        Map<String,String> headers = new HashMap<>();
                        headers.put("Cache-Control", "no-store");
                        headers.put("X-Content-Type-Options", "nosniff");
                        return new WebResourceResponse(photo.mime, null, 200, "OK", headers, photo.stream);
                    } catch (Exception error) { return response(404, "Not Found", "text/plain", "Photo not found"); }
                }
                if (!isAsset(uri)) return response(403, "Forbidden", "text/plain", "External page blocked");
                String path = uri.getPath().substring("/assets/".length());
                if (path.contains("..") || path.contains("\\") || path.startsWith("/"))
                    return response(403, "Forbidden", "text/plain", "Invalid asset path");
                try {
                    String mime = path.endsWith(".mjs") || path.endsWith(".js") ? "application/javascript" :
                        path.endsWith(".css") ? "text/css" : path.endsWith(".json") ? "application/json" :
                        path.endsWith(".html") ? "text/html" : "application/octet-stream";
                    return new WebResourceResponse(mime, "UTF-8", getAssets().open(path));
                } catch (IOException e) { return response(404, "Not Found", "text/plain", "Asset not found"); }
            }
        });
        FrameLayout root = new FrameLayout(this);
        root.addView(view, new FrameLayout.LayoutParams(-1, -1));
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        setContentView(root);
        root.post(() -> {
            if(Build.VERSION.SDK_INT>=30&&getWindow().getInsetsController()!=null)getWindow().getInsetsController().setSystemBarsAppearance(WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS,WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS);
            else getWindow().getDecorView().setSystemUiVisibility(getWindow().getDecorView().getSystemUiVisibility()|View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        });
        view.loadUrl(ORIGIN + "/assets/desk/index.html"+(labCheck?"#local-check":""));
        if (Build.VERSION.SDK_INT >= 33) systemBackCallback = BackApi33.register(this);
    }
    // API 26–32 use Activity's legacy hook. API 33+ dispatches through BackApi33.
    // Calls from onBackPressed: handleSystemBack.
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() { handleSystemBack(); }

    // Cancel pending back. Uses removeCallbacks.
    private void cancelPendingBack() {
        backGeneration++;
        backPending = false;
        if (backTimeout != null) main.removeCallbacks(backTimeout);
        backTimeout = null;
    }
    // Calls from handleSystemBack: isFinishing, isDestroyed, getUrl.
    private void handleSystemBack() {
        if (!activityResumed || isFinishing() || isDestroyed() || backPending) return;
        final WebView current = view;
        if (current == null || current.getUrl() == null || !isAsset(Uri.parse(current.getUrl()))) {
            defaultSystemBack();
            return;
        }
        backPending = true;
        final long generation = ++backGeneration;
        backTimeout = () -> completeSystemBack(generation, current, false);
        main.postDelayed(backTimeout, 1500);
        try {
            current.evaluateJavascript(
                "(function(){try{return typeof window.goHandleBack==='function'&&window.goHandleBack()===true;}catch(e){return false;}})()",
                value -> completeSystemBack(generation, current, "true".equals(value)));
        } catch (RuntimeException error) {
            completeSystemBack(generation, current, false);
        }
    }
    // Calls from completeSystemBack: cancelPendingBack, isFinishing, isDestroyed.
    private void completeSystemBack(long generation, WebView current, boolean handled) {
        if (!backPending || generation != backGeneration || current != view) return;
        cancelPendingBack();
        if (!handled && activityResumed && !isFinishing() && !isDestroyed()) defaultSystemBack();
    }
    // Calls from defaultSystemBack: onBackPressed.
    @SuppressWarnings("deprecation")
    private void defaultSystemBack() { super.onBackPressed(); }

    // Keep API 33 class references out of the API 26–32 method and field signatures.
    // Group the state and operations of BackApi33.
    private static final class BackApi33 {
        // Calls from register: registerOnBackInvokedCallback, getOnBackInvokedDispatcher.
        static Object register(MainActivity activity) {
            android.window.OnBackInvokedCallback callback = activity::handleSystemBack;
            activity.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback);
            return callback;
        }
        // Calls from unregister: unregisterOnBackInvokedCallback, getOnBackInvokedDispatcher.
        static void unregister(MainActivity activity, Object callback) {
            activity.getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(
                (android.window.OnBackInvokedCallback) callback);
        }
    }
    // Calls from isAsset: equals, getScheme, getHost.
    private static boolean isAsset(Uri uri) {
        return "https".equals(uri.getScheme()) && "gorecord.local".equals(uri.getHost()) &&
            (uri.getPort() == -1 || uri.getPort() == 443) && uri.getPath() != null && uri.getPath().startsWith("/assets/");
    }
    // Calls from isPhoto: equals, getScheme, getHost.
    private static boolean isPhoto(Uri uri) {
        return "https".equals(uri.getScheme()) && "gorecord.local".equals(uri.getHost()) &&
            (uri.getPort() == -1 || uri.getPort() == 443) && uri.getPath() != null && uri.getPath().startsWith("/photos/");
    }
    // Calls from response: getBytes.
    private static WebResourceResponse response(int code, String reason, String mime, String text) {
        return new WebResourceResponse(mime, "UTF-8", code, reason, null,
            new ByteArrayInputStream(text.getBytes(StandardCharsets.UTF_8)));
    }
    // Calls from result: put, toString, post.
    private void result(String id, boolean ok, String key, Object value) {
        try {
            JSONObject r = new JSONObject();r.put("id", id);r.put("ok", ok);r.put(key, value);
            final String script = "window.NativeResult && window.NativeResult(" + r.toString() + ");";
            main.post(() -> { if (!isFinishing() && view != null) view.evaluateJavascript(script, null); });
        } catch (Exception ignored) { }
    }
    // Calls from error: result, getMessage.
    private void error(String id, Exception e) { result(id, false, "error", e.getMessage() == null ? "Request failed" : e.getMessage()); }
    // Calls from nativeText: getString, getSharedPreferences, equals.
    private String nativeText(String source){
        String language=getSharedPreferences("go-record-ui",MODE_PRIVATE).getString("language","");
        if("ko".equals(language)){switch(source){
            case "File saved":return "파일을 저장했습니다";
            case "Private game storage could not be opened":return "기기에 저장된 대국을 열 수 없습니다";
            case "Finish the current save first":return "저장이 끝날 때까지 기다려 주세요";
            case "File is too large":return "파일이 너무 큽니다";
        }}
        if("ja".equals(language)){switch(source){case "File saved":return "ファイルを保存しました";case "Private game storage could not be opened":return "端末内の対局データを開けませんでした";case "Finish the current save first":return "現在の保存を完了してください";case "File is too large":return "ファイルが大きすぎます";}}
        if("zh".equals(language)){switch(source){case "File saved":return "文件已保存";case "Private game storage could not be opened":return "无法打开本机对局资料";case "Finish the current save first":return "请先完成当前保存";case "File is too large":return "文件过大";}}return source;
    }
    // Failure case in longStorage: Incremental storage unavailable: 
    private LongNativeStorage longStorage()throws IOException{if(longStorage==null)throw new IOException("Incremental storage unavailable: "+longRecordStoreError);return longStorage;}
    // Handle backup busy in MainActivity.
    private boolean backupBusy(){return backupExportRequest!=null||backupImportRequest!=null||longFileRequest!=null||longImportRequest!=null;}
    // Calls from discardLongExport: remove, execute, start.
    private void discardLongExport(LongNativeStorage.Export snapshot){
        Runnable cleanup=()->{try{LongNativeStorage.remove(snapshot.operation);}catch(Exception ignored){}};
        try{recordExecutor.execute(cleanup);}catch(RejectedExecutionException stopped){new Thread(cleanup,"go-export-cleanup").start();}
    }
    // Start long export. Uses post, backupBusy, requireUuid.
    private void startLongExport(String recordId,String callback,boolean json){
        main.post(()->{
            try{if(backupBusy())throw new IOException("Finish the current game backup operation first");String canonical=NativeRecordStore.requireUuid(recordId,"record id");longFileRequest=callback;longFileJSON=json;
                recordExecutor.execute(()->{try{LongNativeStorage.Export snapshot=json?longStorage().exportJSON(canonical):longStorage().exportBackup(canonical);
                    main.post(()->{if(isFinishing()){discardLongExport(snapshot);return;}longExport=snapshot;Intent save=new Intent(Intent.ACTION_CREATE_DOCUMENT);save.addCategory(Intent.CATEGORY_OPENABLE);save.setType(json?"application/json":"application/x-tar");save.putExtra(Intent.EXTRA_TITLE,"go-game-"+canonical.substring(0,8)+(json?".json":".gorecord.tar"));try{startActivityForResult(save,SAVE_LONG_FILE);}catch(Exception e){longFileRequest=null;longExport=null;error(callback,e);discardLongExport(snapshot);}});
                }catch(Exception e){main.post(()->{longFileRequest=null;error(callback,e);});}});
            }catch(Exception e){error(callback,e);}
        });
    }
    // Failure case in bounded: Response exceeds size limit
    private static byte[] bounded(InputStream in, int limit) throws IOException {
        try (InputStream source = in; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] block = new byte[8192];int n;
            while ((n = source.read(block)) != -1) {
                if (out.size() + n > limit) throw new IOException("Response exceeds size limit");
                out.write(block, 0, n);
            }
            return out.toByteArray();
        }
    }
    // Failure case in connection: Use an HTTP or HTTPS local-network address without embedded credentials
    private static HttpURLConnection connection(String address, String method, int timeout) throws Exception {
        URL url = new URL(address);
        if (!("http".equals(url.getProtocol()) || "https".equals(url.getProtocol())) || url.getUserInfo() != null || url.getRef() != null)
            throw new IOException("Use an HTTP or HTTPS local-network address without embedded credentials");
        InetAddress[] hosts = InetAddress.getAllByName(url.getHost());
        if (hosts.length == 0) throw new IOException("Address could not be resolved");
        for (InetAddress ip : hosts)
            if (!(ip.isLoopbackAddress() || ip.isSiteLocalAddress() || ip.isLinkLocalAddress()) || ip.isMulticastAddress())
                throw new IOException("This prototype connects only to a camera or server on your local network");
        HttpURLConnection c = (HttpURLConnection) url.openConnection();
        c.setInstanceFollowRedirects(false);c.setConnectTimeout(8000);c.setReadTimeout(timeout);
        c.setRequestMethod(method);c.setUseCaches(false);return c;
    }
    // Handle gr analyze in MainActivity.
    private static native String grAnalyze(String model,String config,String query);

    // Serialize access to the process-wide native engine across Activity recreation.
    private static final ExecutorService localAnalysis = Executors.newSingleThreadExecutor();
    private static File engineDirectory;

    // Prepare engine. Uses loadLibrary, getNoBackupFilesDir, mkdirs.
    private File prepareEngine() throws IOException {
        if (engineDirectory != null) return engineDirectory;
        System.loadLibrary("grkatago");
        File dir = new File(getNoBackupFilesDir(), "engine");
        if (!dir.mkdirs() && !dir.isDirectory()) throw new IOException("Cannot create engine directory");
        for (String name : new String[]{"model.bin.gz", "analysis.cfg"}) {
            try (InputStream in = getAssets().open("engine/" + name);
                 OutputStream out = new FileOutputStream(new File(dir, name))) {
                byte[] buffer = new byte[65536];
                int count;
                while ((count = in.read(buffer)) != -1) out.write(buffer, 0, count);
            }
        }
        engineDirectory = dir;
        return dir;
    }

    private String blePermissionId;
    // Calls from onRequestPermissionsResult: result, allowed.
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] grants){
        super.onRequestPermissionsResult(code,names,grants);
        if(code==901 && blePermissionId!=null){
            String id=blePermissionId;
            blePermissionId=null;
            result(id,true,"allowed",cameraRequests.ble.allowed());
        }
    }
    // Group the state and operations of NativeBridge.
    private final class NativeBridge {
        // Calls from canUseBoardBLE: allowed.
        @JavascriptInterface public boolean canUseBoardBLE(){return cameraRequests.ble.allowed();}
        @JavascriptInterface public void askBoardBLE(String id){
            main.post(()->{
                if(isFinishing()||isDestroyed()||blePermissionId!=null){result(id,true,"allowed",false);return;}
                if(cameraRequests.ble.allowed()){result(id,true,"allowed",true);return;}
                blePermissionId=id;
                try{requestPermissions(cameraRequests.ble.permissions(),901);}
                catch(Exception e){blePermissionId=null;error(id,e);}
            });
        }
        // Cancel camera request. Uses cancel.
        @JavascriptInterface public void cancelCameraRequest(final String id) { cameraRequests.cancel(id); }
        private void recognizeLongPhoto(final String url,final String token,final String gameId,final String photoId,final String id){photoRecognition.start(url,token,gameId,photoId,id);}
        // Set camera awake. Uses post, isFinishing, addFlags.
        @JavascriptInterface public void setCameraAwake(final boolean awake){main.post(()->{if(awake&&activityResumed&&!isFinishing())getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);});}
        @JavascriptInterface public String getLanguage() {
            String value = getSharedPreferences("go-record-ui", MODE_PRIVATE).getString("language", "");
            return "ja".equals(value) || "zh".equals(value) || ("en".equals(value)||"ko".equals(value)) ? value : "";
        }
        // Set language. Uses equals, commit, putString.
        @JavascriptInterface public boolean setLanguage(final String value) {
            if (!("ja".equals(value) || "zh".equals(value) || ("en".equals(value)||"ko".equals(value)))) return false;
            // The UI receives success only after the setting has been written to disk.
            return getSharedPreferences("go-record-ui", MODE_PRIVATE).edit().putString("language", value).commit();
        }
        // Calls from canonicalGameId: length, equals, requireUuid.
        private boolean canonicalGameId(String value) {
            if (value == null || value.length() != 36) return false;
            try { return value.equals(NativeRecordStore.requireUuid(value, "game ID")); }
            catch (IOException failure) { return false; }
        }
        // Get last game id. Uses getString, getSharedPreferences, canonicalGameId.
        @JavascriptInterface public String getLastGameId() {
            String value = getSharedPreferences("go-record-ui", MODE_PRIVATE).getString("last_game_id", "");
            return canonicalGameId(value) ? value : "";
        }
        // Set last game id. Uses canonicalGameId, commit, putString.
        @JavascriptInterface public boolean setLastGameId(final String value) {
            if (!canonicalGameId(value)) return false;
            // Confirm the selected game only after its UUID has reached disk.
            return getSharedPreferences("go-record-ui", MODE_PRIVATE).edit().putString("last_game_id", value).commit();
        }
        // Calls from longRecordStore: length, getBytes, error.
        @JavascriptInterface public void longRecordStore(final String commandJson, final String id) {
            if (commandJson == null || commandJson.length() > MAX_LONG_COMMAND ||
                commandJson.getBytes(StandardCharsets.UTF_8).length > MAX_LONG_COMMAND) {
                error(id, new IOException("Incremental storage command exceeds 12 MiB")); return;
            }
            recordExecutor.execute(() -> {
                synchronized (longStoreLifecycle) {
                    try {
                        JSONObject response=longStorage().process(commandJson);
                        if(response.has("deleted") && response.getString("deleted").equals(getLastGameId())){
                            getSharedPreferences("go-record-ui",MODE_PRIVATE).edit().remove("last_game_id").commit();
                        }
                        result(id,true,"storageResult",response);
                    } catch (Exception failure) { error(id, failure); }
                }
            });
        }
        // Calls from longGameStorageInfo: execute, result, storageInfo.
        @JavascriptInterface public void longGameStorageInfo(final String gameId,final String id){recordExecutor.execute(()->{try{result(id,true,"storage",longStorage().storageInfo(gameId));}catch(Exception e){error(id,e);}});}
        @JavascriptInterface public void captureLongSaved(final String url,final String gameId,final String id){
            cameraRequests.start(url,id,(request,bytes)->recordExecutor.execute(()->{
                try{request.success("photo",longStorage().capture(bytes,gameId));}catch(Exception e){request.failure(e);}
            }));
        }
        // Calls from archiveLongPhoto: execute, result, archive.
        @JavascriptInterface public void archiveLongPhoto(final String dataUrl,final String gameId,final String id){recordExecutor.execute(()->{try{result(id,true,"photo",longStorage().archive(dataUrl,gameId));}catch(Exception e){error(id,e);}});}
        @JavascriptInterface public void exportLongGameBackup(final String gameId,final String id){startLongExport(gameId,id,false);}
        @JavascriptInterface public void exportLongGameJSON(final String gameId,final String id){startLongExport(gameId,id,true);}
        @JavascriptInterface public void importLongGameBackup(final String policy,final String id){main.post(()->{try{if(!("reject".equals(policy)||"copy".equals(policy)))throw new IOException("Backup conflict policy must be reject or copy");if(backupBusy())throw new IOException("Finish the current game backup operation first");longImportRequest=id;longImportPolicy=policy;Intent open=new Intent(Intent.ACTION_OPEN_DOCUMENT);open.addCategory(Intent.CATEGORY_OPENABLE);open.setType("*/*");open.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/x-tar","application/zip","application/octet-stream"});try{startActivityForResult(open,OPEN_LONG_BACKUP);}catch(Exception e){longImportRequest=null;longImportPolicy=null;error(id,e);}}catch(Exception e){error(id,e);}});}
        @JavascriptInterface public void recordStore(final String commandJson, final String id) {
            recordExecutor.execute(() -> {
                try {
                    JSONObject command = new JSONObject(commandJson);
                    String operation = command.getString("op");
                    switch (operation) {
                        case "allocateId": result(id, true, "uuid", NativeRecordStore.allocateId()); break;
                        case "save": result(id, true, "record", recordStore.save(command.getJSONObject("record"), NativeRecordStore.requiredInteger(command.get("expectedRevision"), "expected revision"))); break;
                        case "load": result(id, true, "record", recordStore.load(command.getString("recordId"))); break;
                        case "list": result(id, true, "records", recordStore.list()); break;
                        case "storageInfo": result(id, true, "storage", recordStore.storageInfo(command.getString("recordId"))); break;
                        default: throw new IOException("Unsupported record storage operation");
                    }
                } catch (Exception error) { error(id, error); }
            });
        }
        // Calls from captureSaved: start, execute, success.
        @JavascriptInterface public void captureSaved(final String url, final String sessionId, final String id) {
            cameraRequests.start(url,id,(request,bytes)->recordExecutor.execute(()->{
                try{request.success("photo",recordStore.savePhoto(bytes,sessionId));}catch(Exception e){request.failure(e);}
            }));
        }
        // Calls from archivePhoto: execute, result, error.
        @JavascriptInterface public void archivePhoto(final String dataUrl, final String sessionId, final String id) {
            recordExecutor.execute(() -> {
                try { result(id, true, "photo", recordStore.archivePhoto(dataUrl, sessionId)); }
                catch (Exception error) { error(id, error); }
            });
        }
        // Export game backup. Uses post, backupBusy, requireUuid.
        @JavascriptInterface public void exportGameBackup(final String recordId, final String id) {
            main.post(() -> {
                try {
                    if (backupBusy())
                        throw new IOException("Finish the current game backup operation first");
                    String canonical = NativeRecordStore.requireUuid(recordId, "record id");
                    backupExportRequest = id;
                    backupExportRecordId = canonical;
                    Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    save.addCategory(Intent.CATEGORY_OPENABLE);
                    save.setType("application/zip");
                    save.putExtra(Intent.EXTRA_TITLE, "go-game-" + canonical.substring(0, 8) + ".gorecord.zip");
                    try { startActivityForResult(save, SAVE_GAME_BACKUP); }
                    catch (Exception error) {
                        backupExportRequest = null; backupExportRecordId = null; error(id, error);
                    }
                } catch (Exception error) { error(id, error); }
            });
        }
        // Import game backup. Uses post, equals, backupBusy.
        @JavascriptInterface public void importGameBackup(final String conflictPolicy, final String id) {
            main.post(() -> {
                try {
                    if (!("reject".equals(conflictPolicy) || "copy".equals(conflictPolicy)))
                        throw new IOException("Backup conflict policy must be reject or copy");
                    if (backupBusy())
                        throw new IOException("Finish the current game backup operation first");
                    backupImportRequest = id;
                    backupImportPolicy = conflictPolicy;
                    Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    open.addCategory(Intent.CATEGORY_OPENABLE);
                    open.setType("application/zip");
                    open.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/zip", "application/octet-stream"});
                    try { startActivityForResult(open, OPEN_GAME_BACKUP); }
                    catch (Exception error) {
                        backupImportRequest = null; backupImportPolicy = null; error(id, error);
                    }
                } catch (Exception error) { error(id, error); }
            });
        }
        // Failure case in capture: Camera must return a JPEG snapshot, not an MJPEG stream or HTML page
        @JavascriptInterface public void capture(final String url, final String id) {
            cameraRequests.start(url,id,(request,bytes)->{
                NativeRecordStore.ImageInfo image=NativeRecordStore.inspectImage(bytes);
                if(!"image/jpeg".equals(image.mime))throw new IOException("Camera must return a JPEG snapshot, not an MJPEG stream or HTML page");
                request.success("dataUrl","data:image/jpeg;base64,"+Base64.encodeToString(bytes,Base64.NO_WRAP));
            });
        }
        // Calls from chooseImage: post, result, addCategory.
        @JavascriptInterface public void chooseImage(final String id) {
            main.post(() -> {
                if (imageRequest != null) { result(id, false, "error", "An image picker is already open");return; }
                imageRequest = id;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);pick.setType("image/*");
                try { startActivityForResult(pick, OPEN_IMAGE); } catch (Exception e) { imageRequest = null;error(id,e); }
            });
        }
        // Calls from analyseLocal: execute, setThreadPriority, isDestroyed.
        @JavascriptInterface public void analyseLocal(final String rawQuery, final String id) {
            localAnalysis.execute(() -> {
                android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
                if (isDestroyed() || isFinishing()) return;
                try {
                    new JSONObject(rawQuery);
                    File dir = prepareEngine();
                    String reply = grAnalyze(new File(dir, "model.bin.gz").getAbsolutePath(),
                        new File(dir, "analysis.cfg").getAbsolutePath(), rawQuery);
                    result(id, true, "body", new JSONObject(reply));
                } catch (LinkageError e) {
                    error(id, new IOException("KataGo JNI unavailable: " + e.getMessage(), e));
                } catch (Exception e) {
                    error(id, e);
                }
            });
        }
        // Failure case in analyse: Invalid analysis request
        private void analyse(final String url, final String token, final String body, final String id) {
            executor.execute(() -> {
                HttpURLConnection c = null;
                try {
                    if (body.length() > 512 * 1024 || token.length() > 256 || token.contains("\r") || token.contains("\n"))
                        throw new IOException("Invalid analysis request");
                    new JSONObject(body);
                    c = connection(url, "POST", 45000);
                    c.setDoOutput(true);c.setRequestProperty("Content-Type", "application/json");
                    c.setRequestProperty("Authorization", "Bearer " + token);
                    byte[] request = body.getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(request.length);
                    try (OutputStream out = c.getOutputStream()) { out.write(request); }
                    int status = c.getResponseCode();
                    InputStream stream = status >= 200 && status < 300 ? c.getInputStream() : c.getErrorStream();
                    if (stream == null) throw new IOException("Analysis HTTP " + status);
                    String text = new String(bounded(stream, MAX_JSON), StandardCharsets.UTF_8);
                    JSONObject reply = new JSONObject(text);
                    if (status < 200 || status >= 300) throw new IOException(reply.optString("error", "Analysis HTTP " + status));
                    result(id, true, "body", reply);
                } catch (Exception e) { error(id, e); } finally { if (c != null) c.disconnect(); }
            });
        }
        // Export file. Uses post, show, makeText.
        @JavascriptInterface public void exportFile(final String filename, final String mime, final String text) {
            main.post(() -> {
                if (exportBytes != null) { Toast.makeText(MainActivity.this,nativeText("Finish the current save first"),Toast.LENGTH_SHORT).show();return; }
                if (text.length() > 16 * 1024 * 1024) { Toast.makeText(MainActivity.this,nativeText("File is too large"),Toast.LENGTH_SHORT).show();return; }
                exportBytes = text.getBytes(StandardCharsets.UTF_8);
                Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT);save.addCategory(Intent.CATEGORY_OPENABLE);
                save.setType(mime);save.putExtra(Intent.EXTRA_TITLE, filename.replaceAll("[^a-zA-Z0-9._-]", "_"));
                try { startActivityForResult(save, SAVE_FILE); } catch(Exception e) {exportBytes = null;Toast.makeText(MainActivity.this,e.getMessage(),Toast.LENGTH_LONG).show();}
            });
        }
    }
    // Handle the onActivityResult lifecycle callback in MainActivity.
    @Override protected void onActivityResult(int requestCode, int status, Intent data) {
        super.onActivityResult(requestCode, status, data);
        if (requestCode == OPEN_WEB_FILE) {
            if (fileCallback != null) {fileCallback.onReceiveValue(status == RESULT_OK && data != null && data.getData() != null ? new Uri[]{data.getData()} : null);fileCallback=null;}
        } else if (requestCode == OPEN_IMAGE) {
            final String id = imageRequest;imageRequest = null;
            if (id == null) return;
            if (status != RESULT_OK || data == null || data.getData() == null) {result(id,false,"error","Image selection cancelled");return;}
            final Uri uri=data.getData();
            executor.execute(() -> {
                try {
                    byte[] bytes=bounded(getContentResolver().openInputStream(uri),MAX_IMAGE);
                    String mime=getContentResolver().getType(uri);
                    if (mime==null || !mime.startsWith("image/")) throw new IOException("Select an image file");
                    result(id,true,"dataUrl","data:"+mime+";base64,"+Base64.encodeToString(bytes,Base64.NO_WRAP));
                } catch(Exception e){error(id,e);}
            });
        } else if (requestCode == SAVE_FILE) {
            final byte[] bytes=exportBytes;exportBytes=null;
            if(status==RESULT_OK && data!=null && data.getData()!=null && bytes!=null) {
                final Uri uri=data.getData();executor.execute(() -> {
                    try {
                        try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")) {if(out==null)throw new IOException("Cannot open selected file");out.write(bytes);}
                        main.post(() -> Toast.makeText(this,nativeText("File saved"),Toast.LENGTH_SHORT).show());
                    }catch(Exception e){main.post(() -> Toast.makeText(this,e.getMessage(),Toast.LENGTH_LONG).show());}
                });
            }
        } else if(requestCode==SAVE_LONG_FILE){
            final String id=longFileRequest;final LongNativeStorage.Export snapshot=longExport;final boolean json=longFileJSON;longFileRequest=null;longExport=null;if(id==null||snapshot==null)return;
            if(status!=RESULT_OK||data==null||data.getData()==null){error(id,new IOException(json?"Game JSON export cancelled":"Game backup export cancelled"));recordExecutor.execute(()->{try{LongNativeStorage.remove(snapshot.operation);}catch(Exception ignored){}});return;}
            final Uri uri=data.getData();executor.execute(()->{
                try{try(InputStream in=new FileInputStream(snapshot.file);OutputStream out=getContentResolver().openOutputStream(uri,"wt")){if(out==null)throw new IOException("Cannot open the selected backup file");byte[] buffer=new byte[65536];int n;while((n=in.read(buffer))!=-1)out.write(buffer,0,n);}result(id,true,json?"export":"backup",snapshot.info);}
                catch(Exception e){error(id,e);}finally{try{LongNativeStorage.remove(snapshot.operation);}catch(Exception ignored){}}
            });
        } else if(requestCode==OPEN_LONG_BACKUP){
            final String id=longImportRequest,policy=longImportPolicy;longImportRequest=null;longImportPolicy=null;if(id==null)return;if(status!=RESULT_OK||data==null||data.getData()==null){error(id,new IOException("Game backup import cancelled"));return;}final Uri uri=data.getData();
            executor.execute(()->{File operation=null;try{
                LongNativeStorage nativeStore=longStorage();
                try(android.database.Cursor declared=getContentResolver().query(uri,new String[]{android.provider.OpenableColumns.SIZE},null,null,null)){
                    if(declared!=null&&declared.moveToFirst()&&!declared.isNull(0)){long bytes=declared.getLong(0);if(bytes>nativeStore.limits.archiveBytes)throw new IOException("Backup exceeds archive input limit");if(bytes>=0&&bytes>nativeStore.work.getUsableSpace()-nativeStore.limits.reserveBytes)throw new IOException("Insufficient staging space");}
                }
                operation=java.nio.file.Files.createTempDirectory(nativeStore.work.toPath(),"input-").toFile();final File folder=operation,archive=new File(folder,"input.backup");long size=0;
                try(InputStream in=getContentResolver().openInputStream(uri);FileOutputStream out=new FileOutputStream(archive)){if(in==null)throw new IOException("Cannot open the selected backup file");byte[] buffer=new byte[65536];int n;while((n=in.read(buffer))!=-1){size=Math.addExact(size,n);if(size>nativeStore.limits.archiveBytes)throw new IOException("Backup exceeds archive input limit");if(nativeStore.work.getUsableSpace()<nativeStore.limits.reserveBytes+n)throw new IOException("Insufficient staging space");out.write(buffer,0,n);}out.getFD().sync();}
                recordExecutor.execute(()->{try{result(id,true,"backup",longStorage().importBackup(archive,policy));}catch(Exception e){error(id,e);}finally{try{LongNativeStorage.remove(folder);}catch(Exception ignored){}}});
            }catch(Exception e){error(id,e);if(operation!=null)try{LongNativeStorage.remove(operation);}catch(Exception ignored){}}});
        } else if (requestCode == SAVE_GAME_BACKUP) {
            final String id = backupExportRequest, recordId = backupExportRecordId;
            backupExportRequest = null; backupExportRecordId = null;
            if (id == null || recordId == null) return;
            if (status != RESULT_OK || data == null || data.getData() == null) {
                result(id, false, "error", "Game backup export cancelled"); return;
            }
            final Uri uri = data.getData();
            recordExecutor.execute(() -> {
                JSONObject backup;
                try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                    if (out == null) throw new IOException("Cannot open the selected backup file");
                    backup = recordStore.exportBackup(recordId, out);
                } catch (Exception error) {
                    error(id, error);
                    return;
                }
                result(id, true, "backup", backup);
            });
        } else if (requestCode == OPEN_GAME_BACKUP) {
            final String id = backupImportRequest, policy = backupImportPolicy;
            backupImportRequest = null; backupImportPolicy = null;
            if (id == null || policy == null) return;
            if (status != RESULT_OK || data == null || data.getData() == null) {
                result(id, false, "error", "Game backup import cancelled"); return;
            }
            final Uri uri = data.getData();
            recordExecutor.execute(() -> {
                try (InputStream in = getContentResolver().openInputStream(uri)) {
                    if (in == null) throw new IOException("Cannot open the selected backup file");
                    result(id, true, "backup", recordStore.importBackup(in, policy));
                } catch (Exception error) { error(id, error); }
            });
        }
    }
    // Handle the onPause lifecycle callback in MainActivity.
    @Override protected void onPause(){activityResumed=false;cancelPendingBack();getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);super.onPause();view.evaluateJavascript("window.dispatchEvent(new Event('appPaused'))",null);view.onPause();}
    @Override protected void onResume(){super.onResume();activityResumed=true;if(view!=null)view.onResume();}
    @Override protected void onDestroy(){cameraRequests.close();photoRecognition.close();executor.shutdownNow();
        cancelPendingBack();
        if(Build.VERSION.SDK_INT>=33&&systemBackCallback!=null){BackApi33.unregister(this,systemBackCallback);systemBackCallback=null;}
        activityResumed=false;getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        recordExecutor.execute(() -> { synchronized(longStoreLifecycle) { if(longRecordStore!=null){longRecordStore.close();longRecordStore=null;} } });
        recordExecutor.shutdown();
        if(view!=null){view.removeJavascriptInterface("GoNative");view.destroy();view=null;}super.onDestroy();}
}
