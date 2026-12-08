package org.gorecord.prototype;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.DigestInputStream;
import java.security.DigestOutputStream;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;
import java.util.zip.CRC32;
import java.util.zip.CheckedInputStream;

/** Streams one game record and its private original photos to and from a checked ZIP backup. */
final class GameBackup {
    private static final String FORMAT = "go-record-game-backup";
    private static final int FORMAT_VERSION = 1;
    private static final int MAX_MANIFEST_BYTES = NativeRecordStore.MAX_MANIFEST_BYTES;
    private static final int MAX_PHOTOS = NativeRecordStore.MAX_BACKUP_PHOTOS;
    private static final long MAX_TOTAL_BYTES = NativeRecordStore.MAX_BACKUP_BYTES;
    private static final int MAX_ENTRIES = MAX_PHOTOS + 2;
    private static final String RECORD_ENTRY = "record.json";
    private static final String MANIFEST_ENTRY = "manifest.json";
    private static final String IOS_PHOTO_ORIGIN = "http://127.0.0.1:17876";
    private final NativeRecordStore store;
    private final File imports;

    private static final class PhotoRef {
        final String session;
        final String fileName;
        final String entryPath;
        final String url;
        final File file;
        String sha256;
        long bytes;
        String mime;
        int width;
        int height;
        long crc32;
        boolean referenced;

        PhotoRef(String session, String fileName, File file) {
            this.session = session;
            this.fileName = fileName;
            this.entryPath = "photos/" + session + "/" + fileName;
            this.url = NativeRecordStore.PHOTO_ORIGIN + "/photos/" + session + "/" + fileName;
            this.file = file;
        }
    }

    GameBackup(NativeRecordStore store, File filesDir) throws IOException {
        this.store = store;
        imports = new File(filesDir, "backup-imports");
        NativeRecordStore.ensureDirectory(imports);
    }

    JSONObject exportGame(String recordId, OutputStream destination) throws Exception {
        File temporary = new File(imports, "export-" + UUID.randomUUID().toString() + ".zip");
        try {
            JSONObject result;
            try (FileOutputStream output = new FileOutputStream(temporary)) {
                result = writeArchive(recordId, output);
                output.getFD().sync();
            }
            long archiveBytes = temporary.length();
            if (archiveBytes <= 0 || archiveBytes > MAX_TOTAL_BYTES)
                throw new IOException("Game backup archive exceeds size limit");
            try (InputStream input = new FileInputStream(temporary)) {
                byte[] buffer = new byte[64 * 1024];
                int count;
                while ((count = input.read(buffer)) != -1) destination.write(buffer, 0, count);
                destination.flush();
            }
            result.put("archive_bytes", archiveBytes);
            return result;
        } finally {
            temporary.delete();
        }
    }

    private JSONObject writeArchive(String recordId, OutputStream destination) throws Exception {
        String id = NativeRecordStore.requireUuid(recordId, "record id").toLowerCase(Locale.ROOT);
        JSONObject record = store.load(id);
        byte[] recordBytes = record.toString().getBytes(StandardCharsets.UTF_8);
        if (recordBytes.length > NativeRecordStore.MAX_RECORD_BYTES) throw new IOException("Game record exceeds size limit");
        LinkedHashMap<String, PhotoRef> photos = photosForExport(record, id);

        MessageDigest archiveDigest = MessageDigest.getInstance("SHA-256");
        DigestOutputStream digestStream = new DigestOutputStream(destination, archiveDigest);
        ZipOutputStream zip = new ZipOutputStream(digestStream, StandardCharsets.UTF_8);
        JSONObject manifest = new JSONObject();
        manifest.put("format", FORMAT);
        manifest.put("schema_version", FORMAT_VERSION);
        manifest.put("exported_at", Instant.now().toString());
        manifest.put("record_id", id);
        manifest.put("record_revision", NativeRecordStore.requiredInteger(record.get("revision"), "record revision"));

        MessageDigest recordDigest = MessageDigest.getInstance("SHA-256");
        writeBytes(zip, RECORD_ENTRY, recordBytes, recordDigest);
        JSONObject recordItem = new JSONObject();
        recordItem.put("path", RECORD_ENTRY);
        recordItem.put("bytes", recordBytes.length);
        recordItem.put("sha256", hex(recordDigest.digest()));
        recordItem.put("crc32", crc32(recordBytes));
        manifest.put("record", recordItem);

        JSONArray photoItems = new JSONArray();
        long uncompressedBytes = recordBytes.length;
        int unreferenced = 0;
        for (PhotoRef photo : photos.values()) {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long written = writeFile(zip, photo.entryPath, photo.file, NativeRecordStore.MAX_PHOTO_BYTES, photo.crc32, digest);
            String actualDigest = hex(digest.digest());
            if (written != photo.bytes || !actualDigest.equals(photo.sha256))
                throw new IOException("Original photo changed while the backup was being written");
            uncompressedBytes += written;
            if (uncompressedBytes - recordBytes.length > NativeRecordStore.MAX_BACKUP_PHOTO_BYTES)
                throw new IOException("Game backup exceeds the original-photo storage limit");
            JSONObject item = photoObject(photo);
            photoItems.put(item);
            if (!photo.referenced) unreferenced++;
        }
        manifest.put("photos", photoItems);
        manifest.put("unreferenced_photo_count", unreferenced);
        manifest.put("uncompressed_content_bytes", uncompressedBytes);
        byte[] manifestBytes = manifest.toString(2).getBytes(StandardCharsets.UTF_8);
        if (manifestBytes.length > MAX_MANIFEST_BYTES) throw new IOException("Backup manifest exceeds size limit");
        if (uncompressedBytes + manifestBytes.length > MAX_TOTAL_BYTES) throw new IOException("Game backup exceeds size limit");
        writeBytes(zip, MANIFEST_ENTRY, manifestBytes, MessageDigest.getInstance("SHA-256"));
        zip.finish();
        zip.flush();

        JSONObject result = new JSONObject();
        result.put("record_id", id);
        result.put("record_revision", manifest.getInt("record_revision"));
        result.put("photo_count", photos.size());
        result.put("unreferenced_photo_count", unreferenced);
        result.put("uncompressed_content_bytes", uncompressedBytes);
        result.put("archive_sha256", hex(archiveDigest.digest()));
        return result;
    }

    JSONObject importGame(InputStream source, String conflictPolicy) throws Exception {
        return importGame(source,conflictPolicy,id->false);
    }
    interface Occupied {boolean contains(String id)throws Exception;}
    JSONObject importGame(InputStream source, String conflictPolicy,Occupied additionalOccupied) throws Exception {
        if (!("reject".equals(conflictPolicy) || "copy".equals(conflictPolicy)))
            throw new IOException("Backup conflict policy must be reject or copy");
        File temporary = new File(imports, UUID.randomUUID().toString());
        NativeRecordStore.ensureDirectory(temporary);
        try {
            File archive = new File(temporary, ".archive.zip");
            copyBounded(source, archive, (int)MAX_TOTAL_BYTES);
            Set<String> extracted = extract(archive, temporary);
            File manifestFile = new File(temporary, MANIFEST_ENTRY);
            File recordFile = new File(temporary, RECORD_ENTRY);
            if (!extracted.contains(MANIFEST_ENTRY) || !extracted.contains(RECORD_ENTRY))
                throw new IOException("Backup is missing its manifest or game record");
            JSONObject manifest = new JSONObject(new String(NativeRecordStore.readBounded(manifestFile, MAX_MANIFEST_BYTES), StandardCharsets.UTF_8));
            if (!FORMAT.equals(manifest.getString("format")) || manifest.getInt("schema_version") != FORMAT_VERSION)
                throw new IOException("Unsupported game backup format");

            byte[] recordBytes = NativeRecordStore.readBounded(recordFile, NativeRecordStore.MAX_RECORD_BYTES);
            verifyFileItem(manifest.getJSONObject("record"), RECORD_ENTRY, recordBytes);
            JSONObject record = new JSONObject(new String(recordBytes, StandardCharsets.UTF_8));
            NativeRecordStore.validateRecord(record);
            String originalId = NativeRecordStore.requireUuid(record.getString("id"), "record id").toLowerCase(Locale.ROOT);
            if (!originalId.equals(NativeRecordStore.requireUuid(manifest.getString("record_id"), "record id").toLowerCase(Locale.ROOT)) ||
                manifest.getInt("record_revision") != NativeRecordStore.requiredInteger(record.get("revision"), "record revision"))
                throw new IOException("Backup manifest does not match the game record");

            LinkedHashMap<String, PhotoRef> referenced = referencedPhotos(record, originalId);
            LinkedHashMap<String, PhotoRef> importedPhotos = verifyImportedPhotos(manifest, temporary, extracted, originalId, referenced);
            long declaredContentBytes = requirePositiveLong(manifest.get("uncompressed_content_bytes"),
                "uncompressed content bytes", MAX_TOTAL_BYTES);
            long actualContentBytes = recordBytes.length;
            for (PhotoRef photo : importedPhotos.values()) actualContentBytes += photo.bytes;
            if (declaredContentBytes != actualContentBytes)
                throw new IOException("Backup uncompressed byte count does not match its contents");
            if (actualContentBytes - recordBytes.length > NativeRecordStore.MAX_BACKUP_PHOTO_BYTES)
                throw new IOException("Game backup exceeds the original-photo storage limit");
            int unreferenced = 0;
            for (PhotoRef photo : importedPhotos.values()) if (!photo.referenced) unreferenced++;
            if (manifest.optInt("unreferenced_photo_count", -1) != unreferenced)
                throw new IOException("Backup unreferenced photo count does not match its contents");

            JSONObject normalizedRecord = new JSONObject(record.toString());
            rewritePhotoURLs(normalizedRecord, originalId, originalId);
            NativeRecordStore.validateRecord(normalizedRecord);

            File existingRecord = store.recordFile(originalId);
            File existingPhotos = new File(store.photos, originalId);
            boolean otherOccupied=additionalOccupied.contains(originalId);
            if (!otherOccupied && existingRecord.isFile() && identicalExisting(normalizedRecord, importedPhotos, originalId)) {
                JSONObject result = importResult("already-present", originalId, originalId, store.load(originalId), importedPhotos.size(), unreferenced);
                return result;
            }

            String targetId = originalId;
            JSONObject targetRecord = normalizedRecord;
            String status = "imported";
            if (otherOccupied || existingRecord.exists() || existingPhotos.exists()) {
                if (!"copy".equals(conflictPolicy))
                    throw new IOException("A game or photo directory with this backup record id already exists; import it as a copy to keep both");
                do{targetId=NativeRecordStore.allocateId().toLowerCase(Locale.ROOT);}while(additionalOccupied.contains(targetId)||store.recordFile(targetId).exists()||new File(store.photos,targetId).exists());
                targetRecord = new JSONObject(normalizedRecord.toString());
                targetRecord.put("id", targetId);
                targetRecord.put("revision", 1);
                targetRecord.put("updated_at", Instant.now().toString());
                rewritePhotoURLs(targetRecord, originalId, targetId);
                NativeRecordStore.validateRecord(targetRecord);
                status = "imported-copy";
            }

            install(targetRecord, targetId, importedPhotos, temporary);
            return importResult(status, originalId, targetId, targetRecord, importedPhotos.size(), unreferenced);
        } finally {
            deleteTree(temporary);
        }
    }

    private LinkedHashMap<String, PhotoRef> photosForExport(JSONObject record, String recordId) throws Exception {
        LinkedHashMap<String, PhotoRef> result = referencedPhotos(record, recordId);
        File directory = new File(store.photos, recordId);
        File[] files = directory.listFiles(File::isFile);
        if (files != null) {
            ArrayList<File> sorted = new ArrayList<>();
            Collections.addAll(sorted, files);
            Collections.sort(sorted, (a, b) -> a.getName().compareTo(b.getName()));
            for (File file : sorted) {
                PhotoRef photo = photoFromPath(recordId, file.getName());
                PhotoRef known = result.get(photo.entryPath);
                if (known == null) result.put(photo.entryPath, photo);
            }
        }
        if (result.size() > MAX_PHOTOS) throw new IOException("Game backup contains too many original photos");
        for (PhotoRef photo : result.values()) verifyStoredPhoto(photo);
        return result;
    }

    private LinkedHashMap<String, PhotoRef> referencedPhotos(JSONObject record, String recordId) throws Exception {
        LinkedHashMap<String, PhotoRef> result = new LinkedHashMap<>();
        collectReferences(record, recordId, result);
        return result;
    }

    private void collectReferences(Object value, String recordId, LinkedHashMap<String, PhotoRef> result) throws Exception {
        if (value instanceof JSONObject) {
            JSONObject object = (JSONObject)value;
            String url = object.optString("url", "");
            if (isPrivatePhotoURL(url)) {
                PhotoRef photo = photoFromURL(url, recordId);
                photo.referenced = true;
                if (!object.has("sha256") || !object.has("bytes") || !object.has("mime") ||
                    !object.has("width") || !object.has("height"))
                    throw new IOException("A game photo reference is missing required metadata");
                photo.sha256 = requireDigest(object.getString("sha256"));
                photo.bytes = requirePositiveLong(object.get("bytes"), "photo bytes", NativeRecordStore.MAX_PHOTO_BYTES);
                photo.mime = object.getString("mime");
                photo.width = NativeRecordStore.requiredInteger(object.get("width"), "photo width");
                photo.height = NativeRecordStore.requiredInteger(object.get("height"), "photo height");
                if (photo.width <= 0 || photo.height <= 0)
                    throw new IOException("A game photo reference has invalid dimensions");
                PhotoRef prior = result.putIfAbsent(photo.entryPath, photo);
                if (prior != null && !sameReferenceMetadata(prior, photo))
                    throw new IOException("Game record contains conflicting metadata for one photo");
            }
            Iterator<String> keys = object.keys();
            while (keys.hasNext()) collectReferences(object.get(keys.next()), recordId, result);
        } else if (value instanceof JSONArray) {
            JSONArray array = (JSONArray)value;
            for (int i = 0; i < array.length(); i++) collectReferences(array.get(i), recordId, result);
        }
    }

    private PhotoRef photoFromURL(String url, String recordId) throws Exception {
        String prefix = privatePhotoPrefix(url);
        if (prefix == null || url.indexOf('?', prefix.length()) >= 0 || url.indexOf('#', prefix.length()) >= 0)
            throw new IOException("Game record contains an invalid private photo URL");
        String[] parts = url.substring(prefix.length()).split("/", -1);
        if (parts.length != 2) throw new IOException("Game record contains an invalid private photo URL");
        String session = NativeRecordStore.requireUuid(parts[0], "photo session id").toLowerCase(Locale.ROOT);
        if (!session.equals(recordId)) throw new IOException("Game photo session does not match its record id");
        return photoFromPath(session, parts[1]);
    }

    private PhotoRef photoFromPath(String session, String fileName) throws Exception {
        int dot = fileName.lastIndexOf('.');
        if (dot <= 0 || dot == fileName.length() - 1) throw new IOException("Invalid backup photo filename");
        String photoId = NativeRecordStore.requireUuid(fileName.substring(0, dot), "photo id").toLowerCase(Locale.ROOT);
        String extension = fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
        if (!("jpg".equals(extension) || "png".equals(extension) || "webp".equals(extension)))
            throw new IOException("Invalid backup photo type");
        String canonical = photoId + "." + extension;
        return new PhotoRef(session, canonical, new File(new File(store.photos, session), canonical));
    }

    private void verifyStoredPhoto(PhotoRef photo) throws Exception {
        if (!photo.file.isFile() || photo.file.length() <= 0 || photo.file.length() > NativeRecordStore.MAX_PHOTO_BYTES)
            throw new IOException("A game photo is missing or exceeds the size limit");
        byte[] data = NativeRecordStore.readBounded(photo.file, NativeRecordStore.MAX_PHOTO_BYTES);
        NativeRecordStore.ImageInfo info = NativeRecordStore.inspectImage(data);
        String digest = NativeRecordStore.sha256(data);
        if (photo.sha256 != null && !photo.sha256.equals(digest)) throw new IOException("A game photo no longer matches its recorded SHA-256");
        if (photo.bytes > 0 && photo.bytes != data.length) throw new IOException("A game photo no longer matches its recorded byte count");
        if (photo.mime != null && !photo.mime.equals(info.mime)) throw new IOException("A game photo no longer matches its recorded MIME type");
        if (photo.width > 0 && photo.width != info.width || photo.height > 0 && photo.height != info.height)
            throw new IOException("A game photo no longer matches its recorded dimensions");
        photo.sha256 = digest;
        photo.bytes = data.length;
        photo.mime = info.mime;
        photo.width = info.width;
        photo.height = info.height;
        photo.crc32 = crc32(data);
    }

    private Set<String> extract(File archive, File temporary) throws Exception {
        Set<String> names = new HashSet<>();
        long total = 0;
        int count = 0;
        try (ZipFile zip = new ZipFile(archive, StandardCharsets.UTF_8)) {
            Enumeration<? extends ZipEntry> entries = zip.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                if (entry.isDirectory() || ++count > MAX_ENTRIES) throw new IOException("Backup contains unsupported entries");
                String name = entry.getName();
                int limit = entryLimit(name);
                if (!names.add(name)) throw new IOException("Backup contains a duplicate entry");
                long declared = entry.getSize();
                if (declared <= 0 || declared > limit) throw new IOException("Backup entry exceeds size limit");
                File target = new File(temporary, name);
                NativeRecordStore.ensureDirectory(target.getParentFile());
                long written;
                CRC32 entryCRC = new CRC32();
                try (CheckedInputStream input = new CheckedInputStream(zip.getInputStream(entry), entryCRC)) {
                    written = copyBounded(input, target, limit);
                }
                if (written != declared) throw new IOException("Backup entry size does not match its ZIP directory");
                if (entryCRC.getValue() != entry.getCrc()) throw new IOException("Backup entry CRC-32 does not match its ZIP directory");
                total += written;
                if (total > MAX_TOTAL_BYTES) throw new IOException("Backup expands beyond the size limit");
            }
        }
        return names;
    }

    private int entryLimit(String name) throws Exception {
        if (RECORD_ENTRY.equals(name)) return NativeRecordStore.MAX_RECORD_BYTES;
        if (MANIFEST_ENTRY.equals(name)) return MAX_MANIFEST_BYTES;
        String[] parts = name.split("/", -1);
        if (parts.length != 3 || !"photos".equals(parts[0])) throw new IOException("Backup contains an unsupported entry path");
        String session = NativeRecordStore.requireUuid(parts[1], "photo session id").toLowerCase(Locale.ROOT);
        if (!session.equals(parts[1])) throw new IOException("Backup photo path is not canonical");
        PhotoRef parsed = photoFromPath(session, parts[2]);
        if (!parsed.entryPath.equals(name)) throw new IOException("Backup photo path is not canonical");
        return NativeRecordStore.MAX_PHOTO_BYTES;
    }

    private LinkedHashMap<String, PhotoRef> verifyImportedPhotos(JSONObject manifest, File temporary, Set<String> extracted,
                                                                  String recordId, LinkedHashMap<String, PhotoRef> referenced) throws Exception {
        JSONArray items = manifest.getJSONArray("photos");
        if (items.length() > MAX_PHOTOS) throw new IOException("Backup contains too many photos");
        LinkedHashMap<String, PhotoRef> result = new LinkedHashMap<>();
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.getJSONObject(i);
            String path = item.getString("path");
            if (!extracted.contains(path) || RECORD_ENTRY.equals(path) || MANIFEST_ENTRY.equals(path))
                throw new IOException("Backup manifest points to a missing photo");
            String[] parts = path.split("/", -1);
            if (parts.length != 3 || !parts[1].equals(recordId)) throw new IOException("Backup photo session does not match the record id");
            PhotoRef pathPhoto = photoFromPath(recordId, parts[2]);
            PhotoRef manifestPhoto = photoFromURL(item.getString("url"), recordId);
            if (!pathPhoto.entryPath.equals(path) || !manifestPhoto.entryPath.equals(path))
                throw new IOException("Backup photo path and URL do not match");
            PhotoRef photo = new PhotoRef(pathPhoto.session, pathPhoto.fileName, new File(temporary, path));
            photo.sha256 = requireDigest(item.getString("sha256"));
            photo.bytes = requirePositiveLong(item.get("bytes"), "photo bytes", NativeRecordStore.MAX_PHOTO_BYTES);
            photo.mime = item.getString("mime");
            photo.width = NativeRecordStore.requiredInteger(item.get("width"), "photo width");
            photo.height = NativeRecordStore.requiredInteger(item.get("height"), "photo height");
            photo.referenced = item.getBoolean("referenced");
            if (photo.width <= 0 || photo.height <= 0) throw new IOException("Invalid backup photo dimensions");
            verifyStoredPhoto(photo);
            // Early Android backups did not repeat the ZIP directory CRC in the manifest.
            if (item.has("crc32") && photo.crc32 != requireCRC32(item.get("crc32")))
                throw new IOException("Backup photo CRC-32 does not match its manifest");
            PhotoRef prior = result.putIfAbsent(path, photo);
            if (prior != null) throw new IOException("Backup manifest repeats a photo");
        }
        Set<String> expectedEntries = new HashSet<>();
        expectedEntries.add(RECORD_ENTRY);
        expectedEntries.add(MANIFEST_ENTRY);
        expectedEntries.addAll(result.keySet());
        if (!expectedEntries.equals(extracted)) throw new IOException("Backup contains a photo not listed in its manifest");
        for (Map.Entry<String, PhotoRef> item : referenced.entrySet()) {
            PhotoRef included = result.get(item.getKey());
            if (included == null || !included.referenced) throw new IOException("Backup omits a photo referenced by the game record");
            PhotoRef expected = item.getValue();
            if (expected.sha256 != null && !expected.sha256.equals(included.sha256))
                throw new IOException("Backup photo does not match the game record SHA-256");
            if (expected.bytes != included.bytes || !expected.mime.equals(included.mime) ||
                expected.width != included.width || expected.height != included.height)
                throw new IOException("Backup photo metadata does not match the game record");
        }
        for (PhotoRef photo : result.values()) if (photo.referenced && !referenced.containsKey(photo.entryPath))
            throw new IOException("Backup marks an unreferenced photo as referenced");
        return result;
    }

    private boolean identicalExisting(JSONObject importedRecord, LinkedHashMap<String, PhotoRef> importedPhotos, String recordId) throws Exception {
        byte[] storedRecord = NativeRecordStore.readBounded(store.recordFile(recordId), NativeRecordStore.MAX_RECORD_BYTES);
        JSONObject left = new JSONObject(new String(storedRecord, StandardCharsets.UTF_8));
        if (!jsonEquivalent(left, importedRecord)) return false;
        File directory = new File(store.photos, recordId);
        File[] files = directory.listFiles(File::isFile);
        int storedCount = files == null ? 0 : files.length;
        if (storedCount != importedPhotos.size()) return false;
        for (PhotoRef imported : importedPhotos.values()) {
            File target = new File(directory, imported.fileName);
            if (!target.isFile() || target.length() != imported.bytes || !sha256(target).equals(imported.sha256)) return false;
        }
        return true;
    }

    private void install(JSONObject record, String targetId, LinkedHashMap<String, PhotoRef> importedPhotos, File temporary) throws Exception {
        File targetRecord = store.recordFile(targetId);
        if (targetRecord.exists()) throw new IOException("Game record already exists");
        File targetDirectory = new File(store.photos, targetId);
        if (targetDirectory.exists()) throw new IOException("A photo directory already exists for this game id");
        File staged = new File(store.photos, ".import-" + UUID.randomUUID().toString());
        boolean installedPhotos = false;
        try {
            if (!importedPhotos.isEmpty()) {
                NativeRecordStore.ensureDirectory(staged);
                for (PhotoRef photo : importedPhotos.values()) {
                    File target = new File(staged, photo.fileName);
                    copyFile(photo.file, target, NativeRecordStore.MAX_PHOTO_BYTES);
                    if (!sha256(target).equals(photo.sha256)) throw new IOException("Imported photo SHA-256 changed while copying");
                }
                if (!staged.renameTo(targetDirectory)) throw new IOException("Could not install imported photos");
                installedPhotos = true;
            }
            byte[] bytes = record.toString().getBytes(StandardCharsets.UTF_8);
            NativeRecordStore.writeAtomic(targetRecord, bytes, NativeRecordStore.MAX_RECORD_BYTES);
        } catch (Exception error) {
            if (installedPhotos) deleteTree(targetDirectory); else deleteTree(staged);
            throw error;
        }
    }

    private JSONObject importResult(String status, String originalId, String targetId, JSONObject record, int photoCount, int unreferenced) throws Exception {
        JSONObject result = new JSONObject();
        result.put("status", status);
        result.put("original_record_id", originalId);
        result.put("record_id", targetId);
        result.put("record", record);
        result.put("photo_count", photoCount);
        result.put("unreferenced_photo_count", unreferenced);
        return result;
    }

    private static JSONObject photoObject(PhotoRef photo) throws Exception {
        JSONObject item = new JSONObject();
        item.put("path", photo.entryPath);
        item.put("url", photo.url);
        item.put("sha256", photo.sha256);
        item.put("bytes", photo.bytes);
        item.put("mime", photo.mime);
        item.put("width", photo.width);
        item.put("height", photo.height);
        item.put("crc32", photo.crc32);
        item.put("referenced", photo.referenced);
        return item;
    }

    private static void verifyFileItem(JSONObject item, String path, byte[] bytes) throws Exception {
        if (!path.equals(item.getString("path")) || item.getLong("bytes") != bytes.length ||
            (item.has("crc32") && requireCRC32(item.get("crc32")) != crc32(bytes)) ||
            !requireDigest(item.getString("sha256")).equals(NativeRecordStore.sha256(bytes)))
            throw new IOException("Backup game record does not match its manifest");
    }

    private static void rewritePhotoURLs(Object value, String oldId, String newId) throws Exception {
        String newPrefix = NativeRecordStore.PHOTO_ORIGIN + "/photos/" + newId + "/";
        if (value instanceof JSONObject) {
            JSONObject object = (JSONObject)value;
            Iterator<String> keys = object.keys();
            ArrayList<String> names = new ArrayList<>();
            while (keys.hasNext()) names.add(keys.next());
            for (String key : names) {
                Object child = object.get(key);
                if (child instanceof String) {
                    String text = (String)child;
                    String prefix = privatePhotoPrefix(text);
                    if (prefix != null) {
                        String[] parts = text.substring(prefix.length()).split("/", -1);
                        if (parts.length == 2 && parts[0].equals(oldId)) {
                            object.put(key, newPrefix + parts[1]);
                            continue;
                        }
                    }
                    rewritePhotoURLs(child, oldId, newId);
                }
                else rewritePhotoURLs(child, oldId, newId);
            }
        } else if (value instanceof JSONArray) {
            JSONArray array = (JSONArray)value;
            for (int i = 0; i < array.length(); i++) {
                Object child = array.get(i);
                if (child instanceof String) {
                    String text = (String)child;
                    String prefix = privatePhotoPrefix(text);
                    if (prefix != null) {
                        String[] parts = text.substring(prefix.length()).split("/", -1);
                        if (parts.length == 2 && parts[0].equals(oldId)) {
                            array.put(i, newPrefix + parts[1]);
                            continue;
                        }
                    }
                    rewritePhotoURLs(child, oldId, newId);
                }
                else rewritePhotoURLs(child, oldId, newId);
            }
        }
    }

    private static boolean isPrivatePhotoURL(String url) {
        return privatePhotoPrefix(url) != null;
    }

    private static boolean sameReferenceMetadata(PhotoRef left, PhotoRef right) {
        return left.sha256.equals(right.sha256) && left.bytes == right.bytes &&
            left.mime.equals(right.mime) && left.width == right.width && left.height == right.height;
    }

    private static boolean jsonEquivalent(Object left, Object right) throws Exception {
        if (left instanceof JSONObject && right instanceof JSONObject) {
            JSONObject a = (JSONObject)left, b = (JSONObject)right;
            Set<String> aKeys = new HashSet<>(), bKeys = new HashSet<>();
            Iterator<String> aIterator = a.keys(), bIterator = b.keys();
            while (aIterator.hasNext()) aKeys.add(aIterator.next());
            while (bIterator.hasNext()) bKeys.add(bIterator.next());
            if (!aKeys.equals(bKeys)) return false;
            for (String key : aKeys) if (!jsonEquivalent(a.get(key), b.get(key))) return false;
            return true;
        }
        if (left instanceof JSONArray && right instanceof JSONArray) {
            JSONArray a = (JSONArray)left, b = (JSONArray)right;
            if (a.length() != b.length()) return false;
            for (int i = 0; i < a.length(); i++) if (!jsonEquivalent(a.get(i), b.get(i))) return false;
            return true;
        }
        return left == right || (left != null && left.equals(right));
    }

    private static String privatePhotoPrefix(String url) {
        String android = NativeRecordStore.PHOTO_ORIGIN + "/photos/";
        if (url.startsWith(android)) return android;
        String ios = IOS_PHOTO_ORIGIN + "/photos/";
        if (url.startsWith(ios)) return ios;
        return null;
    }

    private static long writeFile(ZipOutputStream zip, String name, File file, int limit, long crc, MessageDigest digest) throws Exception {
        ZipEntry entry = new ZipEntry(name);
        entry.setTime(0L);
        entry.setMethod(ZipEntry.STORED);
        entry.setSize(file.length());
        entry.setCompressedSize(file.length());
        entry.setCrc(crc);
        zip.putNextEntry(entry);
        long total = 0;
        byte[] buffer = new byte[64 * 1024];
        try (InputStream input = new FileInputStream(file)) {
            int count;
            while ((count = input.read(buffer)) != -1) {
                total += count;
                if (total > limit) throw new IOException("Backup photo exceeds size limit");
                digest.update(buffer, 0, count);
                zip.write(buffer, 0, count);
            }
        }
        zip.closeEntry();
        return total;
    }

    private static void writeBytes(ZipOutputStream zip, String name, byte[] bytes, MessageDigest digest) throws Exception {
        ZipEntry entry = new ZipEntry(name);
        entry.setTime(0L);
        entry.setMethod(ZipEntry.STORED);
        entry.setSize(bytes.length);
        entry.setCompressedSize(bytes.length);
        entry.setCrc(crc32(bytes));
        zip.putNextEntry(entry);
        digest.update(bytes);
        zip.write(bytes);
        zip.closeEntry();
    }

    private static long copyBounded(InputStream input, File target, int limit) throws Exception {
        byte[] buffer = new byte[64 * 1024];
        long total = 0;
        try (FileOutputStream output = new FileOutputStream(target)) {
            int count;
            while ((count = input.read(buffer)) != -1) {
                total += count;
                if (total > limit) throw new IOException("Backup entry exceeds size limit");
                output.write(buffer, 0, count);
            }
            output.getFD().sync();
        }
        if (total <= 0) throw new IOException("Backup contains an empty entry");
        return total;
    }

    private static void copyFile(File source, File target, int limit) throws Exception {
        try (InputStream input = new FileInputStream(source)) { copyBounded(input, target, limit); }
    }

    private static String sha256(File file) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (DigestInputStream input = new DigestInputStream(new FileInputStream(file), digest)) {
            byte[] buffer = new byte[64 * 1024];
            while (input.read(buffer) != -1) { }
        }
        return hex(digest.digest());
    }

    private static String requireDigest(String value) throws IOException {
        if (!value.matches("[0-9a-f]{64}")) throw new IOException("Invalid SHA-256 in backup");
        return value;
    }

    private static long requirePositiveLong(Object value, String label, long maximum) throws IOException {
        if (!(value instanceof Number)) throw new IOException("Invalid " + label);
        double number = ((Number)value).doubleValue();
        long integer = ((Number)value).longValue();
        if (!Double.isFinite(number) || number != integer || integer <= 0 || integer > maximum) throw new IOException("Invalid " + label);
        return integer;
    }

    private static long requireCRC32(Object value) throws IOException {
        if (!(value instanceof Number)) throw new IOException("Invalid CRC-32 in backup");
        double number = ((Number)value).doubleValue();
        long integer = ((Number)value).longValue();
        if (!Double.isFinite(number) || number != integer || integer < 0 || integer > 0xffffffffL)
            throw new IOException("Invalid CRC-32 in backup");
        return integer;
    }

    private static long crc32(byte[] bytes) {
        CRC32 crc = new CRC32();
        crc.update(bytes);
        return crc.getValue();
    }

    private static String hex(byte[] bytes) {
        StringBuilder result = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) result.append(String.format(Locale.ROOT, "%02x", value & 255));
        return result.toString();
    }

    private static void deleteTree(File file) {
        if (file == null || !file.exists()) return;
        File[] children = file.listFiles();
        if (children != null) for (File child : children) deleteTree(child);
        file.delete();
    }
}
