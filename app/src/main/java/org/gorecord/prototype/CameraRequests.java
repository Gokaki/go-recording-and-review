package org.gorecord.prototype;

import android.os.SystemClock;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.*;

/** Camera-only request identities, one network queue and an acceptance-time deadline. */
final class CameraRequests implements AutoCloseable {
    static final long TOTAL_MILLIS = 20_000;
    static final String DEADLINE = "Camera request exceeded its total time limit";
    static final String CANCELLED = "Camera request cancelled";
    interface Connections { HttpURLConnection open(String address) throws Exception; }
    interface Results { void send(String id, boolean ok, String key, Object value); }
    interface Images { void received(Request request, byte[] bytes) throws Exception; }

    private final Object gate = new Object();
    private final Map<String, Request> active = new HashMap<>();
    // A callback identity is used at most once during this Activity's lifetime.
    private final Set<String> accepted = new HashSet<>();
    private final ThreadPoolExecutor network = new ThreadPoolExecutor(1, 1, 0, TimeUnit.MILLISECONDS,
        new LinkedBlockingQueue<>(), task -> new Thread(task, "GoCameraNetwork"));
    private final ScheduledThreadPoolExecutor deadlines = new ScheduledThreadPoolExecutor(1,
        task -> new Thread(task, "GoCameraDeadline"));
    private final ExecutorService disconnects = Executors.newSingleThreadExecutor(
        task -> new Thread(task, "GoCameraDisconnect"));
    private final Connections connections;
    private final Results results;
    private final int maximumBytes;
    private boolean closed;

    CameraRequests(Connections connections, Results results, int maximumBytes) {
        this.connections = connections; this.results = results; this.maximumBytes = maximumBytes;
        deadlines.setRemoveOnCancelPolicy(true);
    }

    void start(String address, String id, Images receiver) {
        final long acceptedAt = SystemClock.elapsedRealtime();
        synchronized (gate) {
            if (id == null || !id.matches("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")) {
                results.send(id, false, "error", "Invalid camera callback id"); return;
            }
            if (!accepted.add(id)) return;
            if (closed) { results.send(id, false, "error", CANCELLED); return; }
            Request request = new Request(address, id, acceptedAt + TOTAL_MILLIS, receiver);
            active.put(id, request);
            request.task = new FutureTask<Void>(() -> { run(request); return null; });
            try {
                request.timer = deadlines.schedule(() -> request.abort(DEADLINE),
                    Math.max(0, request.endsAt - SystemClock.elapsedRealtime()), TimeUnit.MILLISECONDS);
                network.execute(request.task);
            } catch (RejectedExecutionException stopped) { request.abort(CANCELLED); }
        }
    }

    void cancel(String id) {
        synchronized (gate) {
            Request request = active.get(id);
            if (request != null) request.abort(CANCELLED);
        }
    }

    final class Request {
        private static final int NETWORK = 0, STORAGE = 1, FINISHED = 2;
        final String address, id;
        final long endsAt;
        final Images receiver;
        private int state = NETWORK;
        private String cancellation;
        private HttpURLConnection connection;
        private FutureTask<Void> task;
        private ScheduledFuture<?> timer;
        Request(String address, String id, long endsAt, Images receiver) {
            this.address = address; this.id = id; this.endsAt = endsAt; this.receiver = receiver;
        }
        private int remaining(int ceiling) throws IOException {
            synchronized (gate) {
                if (state != NETWORK) throw new IOException(cancellation == null ? CANCELLED : cancellation);
                long left = endsAt - SystemClock.elapsedRealtime();
                if (left <= 0) throw new IOException(DEADLINE);
                return (int)Math.max(1, Math.min(ceiling, left));
            }
        }
        private void abort(String reason) {
            synchronized (gate) {
                // Complete bytes handed to the storage queue must finish saving.
                if (state != NETWORK) return;
                cancellation = reason;
                HttpURLConnection toClose = connection; connection = null;
                if (task != null) { task.cancel(true); network.remove(task); }
                finish(false, "error", reason);
                if (toClose != null) {
                    try { disconnects.execute(() -> toClose.disconnect()); }
                    catch (RejectedExecutionException stopped) { toClose.disconnect(); }
                }
            }
        }
        private void finish(boolean ok, String key, Object value) {
            if (state == FINISHED) return;
            state = FINISHED;
            active.remove(id);
            if (timer != null) timer.cancel(false);
            results.send(id, ok, key, value);
        }
        void success(String key, Object value) {
            synchronized (gate) { if (state == STORAGE) finish(true, key, value); }
        }
        void failure(Exception failure) {
            synchronized (gate) {
                if (state == FINISHED) return;
                String message = failure.getMessage() == null ? "Request failed" : failure.getMessage();
                if (state == NETWORK && SystemClock.elapsedRealtime() >= endsAt) message = DEADLINE;
                finish(false, "error", message);
            }
        }
        private void handToStorage(byte[] bytes) {
            synchronized (gate) {
                try {
                    remaining(Integer.MAX_VALUE);
                    state = STORAGE;
                    if (timer != null) timer.cancel(false);
                    // This enqueues storage before close() can shut down its owner.
                    receiver.received(this, bytes);
                } catch (Exception failure) { failure(failure); }
            }
        }
    }

    private void run(Request request) {
        HttpURLConnection connection = null;
        byte[] complete;
        try {
            request.remaining(8000);
            connection = connections.open(request.address);
            synchronized (gate) {
                request.remaining(8000);
                request.connection = connection;
            }
            connection.setConnectTimeout(request.remaining(8000));
            connection.setReadTimeout(request.remaining(12000));
            int status = connection.getResponseCode();
            request.remaining(12000);
            if (status != 200) throw new IOException("Camera HTTP " + status + "; check the JPEG snapshot address");
            if (connection.getContentLengthLong() > maximumBytes) throw new IOException("Response exceeds size limit");
            try (InputStream source = connection.getInputStream(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] block = new byte[8192];
                while (true) {
                    connection.setReadTimeout(request.remaining(12000));
                    int count = source.read(block);
                    request.remaining(12000);
                    if (count == -1) break;
                    if (bytes.size() + count > maximumBytes) throw new IOException("Response exceeds size limit");
                    bytes.write(block, 0, count);
                }
                complete = bytes.toByteArray();
            }
        } catch (Exception failure) {
            request.failure(failure); return;
        } finally {
            synchronized (gate) { request.connection = null; }
            if (connection != null) connection.disconnect();
        }
        request.handToStorage(complete);
    }

    @Override public void close() {
        synchronized (gate) {
            if (closed) return;
            closed = true;
            for (Request request : new ArrayList<>(active.values())) request.abort(CANCELLED);
            network.shutdownNow();
            deadlines.shutdownNow();
            disconnects.shutdown();
        }
    }
}
