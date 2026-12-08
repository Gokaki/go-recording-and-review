package org.gorecord.prototype;

import android.graphics.BitmapFactory;
import android.util.Base64;
import android.util.AtomicFile;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Locale;
import java.util.UUID;

/** Owns versioned game records and captured JPEGs in application-private storage. */
final class NativeRecordStore {
    static final int MAX_RECORD_BYTES = 4 * 1024 * 1024;
    static final int MAX_PHOTO_BYTES = 8 * 1024 * 1024;
    static final int MAX_BACKUP_PHOTOS = 1024;
    static final int MAX_MANIFEST_BYTES = 512 * 1024;
    static final long MAX_BACKUP_BYTES = 512L * 1024 * 1024;
    static final long MAX_BACKUP_PHOTO_BYTES = MAX_BACKUP_BYTES - MAX_RECORD_BYTES - MAX_MANIFEST_BYTES - 1024L * 1024;
    static final String PHOTO_ORIGIN = "https://gorecord.local";
    final File records;
    final File photos;
    private final GameBackup backup;

    static final class PhotoFile {
        final InputStream stream;
        final String mime;
        PhotoFile(InputStream stream, String mime) { this.stream = stream; this.mime = mime; }
    }

    static final class ImageInfo {
        final String mime;
        final String extension;
        final int width;
        final int height;
        ImageInfo(String mime, String extension, int width, int height) {
            this.mime = mime; this.extension = extension; this.width = width; this.height = height;
        }
    }

    NativeRecordStore(File filesDir) throws IOException {
        records = new File(filesDir, "records");
        photos = new File(filesDir, "photos");
        ensureDirectory(records);
        ensureDirectory(photos);
        backup = new GameBackup(this, filesDir);
    }

    static String allocateId() { return UUID.randomUUID().toString(); }

    synchronized JSONObject save(JSONObject input, int expectedRevision) throws Exception {
        JSONObject record = new JSONObject(input.toString());
        validateRecord(record);
        if (expectedRevision < 0 || requiredInteger(record.get("revision"), "record revision") != expectedRevision)
            throw new IOException("The record revision does not match the save request");
        String id = requireUuid(record.getString("id"), "record id");
        File target = recordFile(id);
        if (target.exists()) {
            JSONObject stored = readRecord(target);
            if (requiredInteger(stored.get("revision"), "record revision") != expectedRevision)
                throw new IOException("This game changed on the device; reload it before saving");
        } else if (expectedRevision != 0) {
            throw new IOException("The saved game does not exist at the requested revision");
        }
        record.put("revision", expectedRevision + 1);
        record.put("updated_at", Instant.now().toString());
        validateRecord(record);
        writeAtomic(target, record.toString().getBytes(StandardCharsets.UTF_8), MAX_RECORD_BYTES);
        return record;
    }

    synchronized JSONObject load(String recordId) throws Exception {
        String id = requireUuid(recordId, "record id");
        File target = recordFile(id);
        if (!target.isFile()) throw new IOException("Saved game not found");
        return readRecord(target);
    }

    synchronized JSONArray list() throws Exception {
        File[] files = records.listFiles((dir, name) -> name.endsWith(".json"));
        ArrayList<JSONObject> items = new ArrayList<>();
        if (files != null) for (File file : files) {
            JSONObject record = readRecord(file);
            JSONObject item = new JSONObject();
            item.put("id", record.getString("id"));
            item.put("title", record.optString("title", ""));
            item.put("kind", record.getString("kind"));
            item.put("revision", requiredInteger(record.get("revision"), "record revision"));
            item.put("updated_at", record.getString("updated_at"));
            item.put("board_size", requiredInteger(record.get("board_size"), "board size"));
            item.put("status", record.getString("status"));
            items.add(item);
        }
        Collections.sort(items, Comparator.comparing((JSONObject value) -> value.optString("updated_at", "")).reversed());
        JSONArray result = new JSONArray();
        for (JSONObject item : items) result.put(item);
        return result;
    }

    synchronized JSONObject storageInfo(String recordId) throws Exception {
        String id = requireUuid(recordId, "record id").toLowerCase(Locale.ROOT);
        File record = recordFile(id);
        long[] usage = photoUsage(new File(photos, id));
        JSONObject result = new JSONObject();
        result.put("record_id", id);
        result.put("record_bytes", record.isFile() ? record.length() : 0);
        result.put("photo_count", usage[0]);
        result.put("photo_bytes", usage[1]);
        result.put("max_record_bytes", MAX_RECORD_BYTES);
        result.put("max_photo_bytes", MAX_PHOTO_BYTES);
        result.put("max_backup_photos", MAX_BACKUP_PHOTOS);
        result.put("max_backup_bytes", MAX_BACKUP_BYTES);
        result.put("max_backup_photo_bytes", MAX_BACKUP_PHOTO_BYTES);
        result.put("remaining_photo_slots", Math.max(0, MAX_BACKUP_PHOTOS - usage[0]));
        result.put("remaining_photo_bytes", Math.max(0, MAX_BACKUP_PHOTO_BYTES - usage[1]));
        return result;
    }

    synchronized JSONObject exportBackup(String recordId, java.io.OutputStream output) throws Exception {
        return backup.exportGame(recordId, output);
    }

    synchronized JSONObject importBackup(java.io.InputStream input, String conflictPolicy) throws Exception {
        return backup.importGame(input, conflictPolicy);
    }

    synchronized JSONObject savePhoto(byte[] jpeg, String sessionId) throws Exception {
        return saveImage(jpeg, sessionId, "image/jpeg");
    }

    synchronized JSONObject archivePhoto(String dataUrl, String sessionId) throws Exception {
        ImportedImage imported = decodeImportedImage(dataUrl);
        return saveImage(imported.bytes, sessionId, imported.mime);
    }

    static final class ImportedImage {
        final byte[] bytes; final String mime;
        ImportedImage(byte[] bytes, String mime) { this.bytes = bytes; this.mime = mime; }
    }

    static ImportedImage decodeImportedImage(String dataUrl) throws Exception {
        if (dataUrl == null || dataUrl.length() > ((MAX_PHOTO_BYTES + 2) / 3) * 4 + 64)
            throw new IOException("Imported image exceeds size limit");
        int comma = dataUrl.indexOf(',');
        if (comma <= 0 || comma + 1 >= dataUrl.length()) throw new IOException("Invalid imported image data");
        String declared;
        switch (dataUrl.substring(0, comma)) {
            case "data:image/jpeg;base64": declared = "image/jpeg"; break;
            case "data:image/png;base64": declared = "image/png"; break;
            case "data:image/webp;base64": declared = "image/webp"; break;
            default: throw new IOException("Import a JPEG, PNG or WebP image");
        }
        String encoded = dataUrl.substring(comma + 1);
        if (!validBase64(encoded)) throw new IOException("Invalid imported image data");
        byte[] bytes;
        try { bytes = Base64.decode(encoded, Base64.NO_WRAP); }
        catch (IllegalArgumentException error) { throw new IOException("Invalid imported image data"); }
        return new ImportedImage(bytes, declared);
    }

    private JSONObject saveImage(byte[] bytes, String sessionId, String declaredMime) throws Exception {
        String session = requireUuid(sessionId, "session id");
        if (bytes.length < 12 || bytes.length > MAX_PHOTO_BYTES) throw new IOException("Image exceeds size limit");
        ImageInfo info = inspectImage(bytes);
        if (!declaredMime.equals(info.mime)) throw new IOException("Image data does not match its declared type");
        File sessionDirectory = new File(photos, session.toLowerCase(Locale.ROOT));
        ensureDirectory(sessionDirectory);
        long[] usage = photoUsage(sessionDirectory);
        if (usage[0] >= MAX_BACKUP_PHOTOS) throw new IOException("This game has reached the original-photo count limit; export a backup before continuing");
        if (usage[1] + bytes.length > MAX_BACKUP_PHOTO_BYTES) throw new IOException("This game has reached the original-photo storage limit; export a backup before continuing");
        String photoId = allocateId();
        File target = new File(sessionDirectory, photoId + "." + info.extension);
        String digest = sha256(bytes);
        writeAtomic(target, bytes, MAX_PHOTO_BYTES);
        JSONObject photo = new JSONObject();
        photo.put("id", photoId);
        photo.put("url", PHOTO_ORIGIN + "/photos/" + session.toLowerCase(Locale.ROOT) + "/" + photoId + "." + info.extension);
        photo.put("sha256", digest);
        photo.put("bytes", bytes.length);
        photo.put("mime", info.mime);
        photo.put("width", info.width);
        photo.put("height", info.height);
        photo.put("received_at", Instant.now().toString());
        photo.put("source_timestamp", JSONObject.NULL);
        return photo;
    }

    synchronized PhotoFile openPhoto(String sessionId, String fileName) throws Exception {
        String session = requireUuid(sessionId, "session id").toLowerCase(Locale.ROOT);
        int dot = fileName.lastIndexOf('.');
        if (dot <= 0) throw new IOException("Invalid photo path");
        String photoId = requireUuid(fileName.substring(0, dot), "photo id");
        String extension = fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
        String mime;
        switch (extension) {
            case "jpg": mime = "image/jpeg"; break;
            case "png": mime = "image/png"; break;
            case "webp": mime = "image/webp"; break;
            default: throw new IOException("Invalid photo path");
        }
        File target = new File(new File(photos, session), photoId.toLowerCase(Locale.ROOT) + "." + extension);
        if (!target.isFile() || target.length() <= 0 || target.length() > MAX_PHOTO_BYTES)
            throw new IOException("Photo not found");
        return new PhotoFile(new FileInputStream(target), mime);
    }

    private static long[] photoUsage(File directory) throws IOException {
        if (!directory.exists()) return new long[]{0, 0};
        if (!directory.isDirectory()) throw new IOException("Game photo storage is not a directory");
        File[] files = directory.listFiles();
        if (files == null) throw new IOException("Game photo storage could not be read");
        long count = 0, bytes = 0;
        for (File file : files) {
            if (!file.isFile()) throw new IOException("Game photo storage contains an unsupported entry");
            count++;
            bytes += file.length();
            if (count > MAX_BACKUP_PHOTOS || bytes > MAX_BACKUP_PHOTO_BYTES)
                throw new IOException("Game photo storage exceeds the backup capacity");
        }
        return new long[]{count, bytes};
    }

    static ImageInfo inspectImage(byte[] bytes) throws IOException {
        String expected;
        if (isJpeg(bytes)) expected = "image/jpeg";
        else if (isPng(bytes)) expected = "image/png";
        else if (isWebp(bytes)) expected = "image/webp";
        else throw new IOException("Import a complete JPEG, PNG or WebP image");
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
        if (options.outWidth <= 0 || options.outHeight <= 0 || options.outWidth > 16384 || options.outHeight > 16384 ||
            (long)options.outWidth * options.outHeight > 100_000_000L)
            throw new IOException("Image dimensions are invalid or too large");
        if (!expected.equals(options.outMimeType)) throw new IOException("Image header could not be verified");
        String extension = "image/jpeg".equals(expected) ? "jpg" : "image/png".equals(expected) ? "png" : "webp";
        return new ImageInfo(expected, extension, options.outWidth, options.outHeight);
    }

    private static boolean isJpeg(byte[] bytes) {
        return bytes.length >= 4 && (bytes[0] & 255) == 255 && (bytes[1] & 255) == 216 &&
            (bytes[bytes.length - 2] & 255) == 255 && (bytes[bytes.length - 1] & 255) == 217;
    }

    private static boolean isPng(byte[] bytes) {
        byte[] start = {(byte)137, 80, 78, 71, 13, 10, 26, 10};
        byte[] end = {0, 0, 0, 0, 73, 69, 78, 68, (byte)174, 66, 96, (byte)130};
        if (bytes.length < 33) return false;
        for (int i = 0; i < start.length; i++) if (bytes[i] != start[i]) return false;
        for (int i = 0; i < end.length; i++) if (bytes[bytes.length - end.length + i] != end[i]) return false;
        return true;
    }

    private static boolean isWebp(byte[] bytes) {
        if (bytes.length < 20 || bytes[0] != 'R' || bytes[1] != 'I' || bytes[2] != 'F' || bytes[3] != 'F' ||
            bytes[8] != 'W' || bytes[9] != 'E' || bytes[10] != 'B' || bytes[11] != 'P') return false;
        long declared = ((long)bytes[4] & 255) | (((long)bytes[5] & 255) << 8) |
            (((long)bytes[6] & 255) << 16) | (((long)bytes[7] & 255) << 24);
        return declared + 8 == bytes.length;
    }

    private static boolean validBase64(String value) {
        if (value.isEmpty() || value.length() % 4 != 0) return false;
        int padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
        for (int i = 0; i < value.length() - padding; i++) {
            char c = value.charAt(i);
            if (!(c >= 'A' && c <= 'Z') && !(c >= 'a' && c <= 'z') && !(c >= '0' && c <= '9') && c != '+' && c != '/') return false;
        }
        for (int i = value.length() - padding; i < value.length(); i++) if (value.charAt(i) != '=') return false;
        return true;
    }

    File recordFile(String id) { return new File(records, id.toLowerCase(Locale.ROOT) + ".json"); }

    private JSONObject readRecord(File file) throws Exception {
        JSONObject record = new JSONObject(new String(readBounded(file, MAX_RECORD_BYTES), StandardCharsets.UTF_8));
        validateRecord(record);
        String expectedName = record.getString("id").toLowerCase(Locale.ROOT) + ".json";
        if (!file.getName().equals(expectedName)) throw new IOException("Saved game filename does not match its id");
        return record;
    }

    static void validateRecord(JSONObject record) throws Exception {
        if (requiredInteger(record.get("schema_version"), "schema version") != 2 || !"go-game".equals(record.getString("kind")))
            throw new IOException("Unsupported game record format");
        requireUuid(record.getString("id"), "record id");
        int revision = requiredInteger(record.get("revision"), "record revision");
        if (revision < 0) throw new IOException("Invalid record revision");
        int boardSize = requiredInteger(record.get("board_size"), "board size");
        if (boardSize != 9 && boardSize != 13 && boardSize != 19) throw new IOException("Invalid board size");
        if (!"top-left-row-major".equals(record.getString("coordinate_system")))
            throw new IOException("Unsupported coordinate system");
        validateStates(record.getJSONArray("initial_states"), boardSize);
        validateStates(record.getJSONArray("current_states"), boardSize);
        requireColour(record.getString("initial_player"));
        requireColour(record.getString("player_to_move"));
        String rules = record.getString("rules");
        if (rules.isEmpty() || rules.length() > 64) throw new IOException("Invalid rules name");
        double komi = record.getDouble("komi");
        if (!Double.isFinite(komi) || Math.abs(komi) > 400 || Math.rint(komi * 2) != komi * 2)
            throw new IOException("Invalid komi");
        validateMoves(record.getJSONArray("moves"), boardSize);
        Object reviewed = record.get("reviewed");
        if (!(reviewed instanceof Boolean)) throw new IOException("Invalid reviewed state");
        String status = record.getString("status");
        if (!("recording".equals(status) || "paused".equals(status) || "ended".equals(status)))
            throw new IOException("Invalid game status");
        for (String key : new String[]{"observations", "bookmarks", "corrections", "gaps"}) record.getJSONArray(key);
        requireInstant(record.getString("created_at"), "created_at");
        requireInstant(record.getString("updated_at"), "updated_at");
        if (record.optString("title", "").length() > 200) throw new IOException("Game title is too long");
        if (record.toString().getBytes(StandardCharsets.UTF_8).length > MAX_RECORD_BYTES)
            throw new IOException("Game record exceeds size limit");
    }

    private static void validateStates(JSONArray states, int boardSize) throws Exception {
        if (states.length() != boardSize * boardSize) throw new IOException("Invalid board state length");
        for (int i = 0; i < states.length(); i++) {
            int value = requiredInteger(states.get(i), "board state value");
            if (value < 0 || value > 2) throw new IOException("Invalid board state value");
        }
    }

    private static void validateMoves(JSONArray moves, int boardSize) throws Exception {
        String columns = "ABCDEFGHJKLMNOPQRST";
        for (int i = 0; i < moves.length(); i++) {
            JSONArray move = moves.getJSONArray(i);
            if (move.length() != 2) throw new IOException("Invalid move entry");
            requireColour(move.getString(0));
            String coordinate = move.getString(1);
            if ("pass".equalsIgnoreCase(coordinate)) continue;
            if (coordinate.length() < 2 || coordinate.length() > 3) throw new IOException("Invalid move coordinate");
            int column = columns.indexOf(Character.toUpperCase(coordinate.charAt(0)));
            int row;
            try { row = Integer.parseInt(coordinate.substring(1)); }
            catch (NumberFormatException error) { throw new IOException("Invalid move coordinate"); }
            if (column < 0 || column >= boardSize || row < 1 || row > boardSize)
                throw new IOException("Move coordinate is outside the board");
        }
    }

    private static void requireColour(String value) throws IOException {
        if (!("B".equals(value) || "W".equals(value))) throw new IOException("Invalid player colour");
    }

    static String requireUuid(String value, String label) throws IOException {
        try { return UUID.fromString(value).toString(); }
        catch (Exception error) { throw new IOException("Invalid " + label); }
    }

    static int requiredInteger(Object value, String label) throws IOException {
        if (!(value instanceof Number)) throw new IOException("Invalid " + label);
        double number = ((Number)value).doubleValue();
        if (!Double.isFinite(number) || number != Math.rint(number) || number < Integer.MIN_VALUE || number > Integer.MAX_VALUE)
            throw new IOException("Invalid " + label);
        return (int)number;
    }

    private static void requireInstant(String value, String label) throws IOException {
        try { Instant.parse(value); }
        catch (Exception error) { throw new IOException("Invalid " + label); }
    }

    static void ensureDirectory(File directory) throws IOException {
        if (!(directory.isDirectory() || directory.mkdirs())) throw new IOException("Cannot create private storage directory");
    }

    static byte[] readBounded(File file, int limit) throws IOException {
        if (!file.isFile() || file.length() <= 0 || file.length() > limit) throw new IOException("Saved game exceeds size limit");
        try (InputStream in = new FileInputStream(file); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] block = new byte[8192]; int count;
            while ((count = in.read(block)) != -1) {
                if (out.size() + count > limit) throw new IOException("Saved game exceeds size limit");
                out.write(block, 0, count);
            }
            return out.toByteArray();
        }
    }

    static void writeAtomic(File target, byte[] bytes, int limit) throws IOException {
        if (bytes.length <= 0 || bytes.length > limit) throw new IOException("Data exceeds size limit");
        AtomicFile atomic = new AtomicFile(target);
        FileOutputStream stream = null;
        try {
            stream = atomic.startWrite();
            stream.write(bytes);
            stream.getFD().sync();
            atomic.finishWrite(stream);
        } catch (IOException error) {
            if (stream != null) atomic.failWrite(stream);
            throw error;
        }
    }

    static String sha256(byte[] bytes) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(bytes);
        StringBuilder result = new StringBuilder(64);
        for (byte value : digest) result.append(String.format(Locale.ROOT, "%02x", value & 255));
        return result.toString();
    }
}
