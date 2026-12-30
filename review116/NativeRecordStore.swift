// Read and write records through the platform storage layer.
import Foundation
import CryptoKit
import CoreFoundation
import ImageIO
import Darwin

/// Serial, application-private storage for versioned games and captured JPEGs.
// Group the state and operations of NativeRecordStore.
final class NativeRecordStore {
    let maximumRecordBytes = 4 * 1024 * 1024
    let maximumPhotoBytes = 8 * 1024 * 1024
    let maximumBackupPhotos = 1024
    let maximumManifestBytes = 512 * 1024
    let maximumBackupBytes = 512 * 1024 * 1024
    var maximumBackupPhotoBytes: Int { maximumBackupBytes - maximumRecordBytes - maximumManifestBytes - 1024 * 1024 }
    private let queue = DispatchQueue(label: "org.gorecord.record-store")
    private let queueKey = DispatchSpecificKey<UInt8>()
    private let support: URL
    private let incrementalEnabled: Bool
    private let longBudget: LongPhotoBudget
    private let availableSpace: (URL) throws -> Int64
    private var incremental: LongRecordStore?
    private var restoreCoordinator: LongGameRestore?
    private var incrementalError: String?
    private var recoveryResults = [[String: Any]]()
    private var captureRecoveryWarnings=[String]()
    // Native probe only; never exposed through WebKit or a JSON storage command.
    var captureFaultHook:((String)throws->Void)?
    private var longUsageCache = [String: (stamp: String, count: Int, bytes: Int64)]()
    private var originalCache = [String: [String: Any]]()
    private var originalCacheOrder = [String]()
    private var originalStamps = [String: String]()
    let records: URL
    let photos: URL

    // Group the state and operations of ImageInfo.
    struct ImageInfo {
        let mime: String
        let fileExtension: String
        let width: Int
        let height: Int
    }

    init(rootDirectory: URL? = nil, longPhotoBudget: LongPhotoBudget = .candidate,
         availableSpace: ((URL) throws -> Int64)? = nil, enableIncremental: Bool = true) throws {
        self.longBudget = longPhotoBudget
        self.incrementalEnabled = enableIncremental
        self.availableSpace = availableSpace ?? { directory in
            let values = try FileManager.default.attributesOfFileSystem(forPath: directory.path)
            guard let free = values[.systemFreeSize] as? NSNumber else { throw LongGameBackup.failure("Cannot measure free storage") }
            return free.int64Value
        }
        let manager = FileManager.default
        let support: URL
        if let rootDirectory {
            support = rootDirectory
        } else {
            support = try manager.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                      appropriateFor: nil, create: true)
                .appendingPathComponent("GoRecord", isDirectory: true)
        }
        self.support = support
        records = support.appendingPathComponent("records", isDirectory: true)
        photos = support.appendingPathComponent("photos", isDirectory: true)
        try manager.createDirectory(at: records, withIntermediateDirectories: true)
        try manager.createDirectory(at: photos, withIntermediateDirectories: true)
        queue.setSpecific(key: queueKey, value: 1)
        if enableIncremental { queue.async { [weak self] in self?.initializeIncremental() } }
    }

    // Calls from perform: async.
    func perform(_ block: @escaping () -> Void) { queue.async(execute: block) }

    // Failure case in process: Missing record storage operation
    func process(_ command: [String: Any]) throws -> (String, Any) {
        guard let operation = command["op"] as? String else { throw storeError("Missing record storage operation") }
        switch operation {
        case "allocateId": return ("uuid", UUID().uuidString.lowercased())
        case "save":
            guard let record = command["record"] as? [String: Any], let expected = command["expectedRevision"] as? Int else {
                throw storeError("Invalid save request")
            }
            return ("record", try save(record, expectedRevision: expected))
        case "load":
            guard let id = command["recordId"] as? String else { throw storeError("Missing record id") }
            return ("record", try load(id))
        case "list": return ("records", try list())
        case "storageInfo":
            guard let id = command["recordId"] as? String else { throw storeError("Missing record id") }
            return ("storage", try storageInfo(id))
        default: throw storeError("Unsupported record storage operation")
        }
    }

    // Save photo. Uses saveImage.
    func savePhoto(_ jpeg: Data, sessionId: String, origin: String) throws -> [String: Any] {
        try saveImage(jpeg, sessionId: sessionId, origin: origin, declaredMime: "image/jpeg")
    }

    // Failure case in archivePhoto: Imported image exceeds size limit
    func archivePhoto(_ dataUrl: String, sessionId: String, origin: String) throws -> [String: Any] {
        guard dataUrl.utf8.count <= ((maximumPhotoBytes + 2) / 3) * 4 + 64,
              let comma = dataUrl.firstIndex(of: ","), comma != dataUrl.startIndex else {
            throw storeError("Imported image exceeds size limit")
        }
        let header = String(dataUrl[..<comma])
        let declared: String
        switch header {
        case "data:image/jpeg;base64": declared = "image/jpeg"
        case "data:image/png;base64": declared = "image/png"
        case "data:image/webp;base64": declared = "image/webp"
        default: throw storeError("Import a JPEG, PNG or WebP image")
        }
        let encoded = String(dataUrl[dataUrl.index(after: comma)...])
        guard !encoded.isEmpty, let bytes = Data(base64Encoded: encoded), bytes.count <= maximumPhotoBytes else {
            throw storeError("Invalid imported image data")
        }
        return try saveImage(bytes, sessionId: sessionId, origin: origin, declaredMime: declared)
    }

    // Export backup. Uses exportGame, GameBackupStore.
    func exportBackup(recordId: String, to destination: URL, origin: String) throws -> [String: Any] {
        try GameBackupStore(store: self, origin: origin).exportGame(recordId: recordId, to: destination)
    }

    // Import backup. Uses serialized, importLegacySafely, importGame.
    func importBackup(from source: URL, conflictPolicy: String, origin: String) throws -> [String: Any] {
        if incrementalEnabled { return try serialized { try importLegacySafely(from: source, policy: conflictPolicy, origin: origin) } }
        return try GameBackupStore(store: self, origin: origin).importGame(from: source, conflictPolicy: conflictPolicy)
    }

    // Save image. Uses canonicalUUID, storeError, inspectImage.
    private func saveImage(_ jpeg: Data, sessionId: String, origin: String, declaredMime: String) throws -> [String: Any] {
        let session = try canonicalUUID(sessionId, label: "session id")
        guard jpeg.count >= 12, jpeg.count <= maximumPhotoBytes else { throw storeError("Image exceeds size limit") }
        let info = try inspectImage(jpeg)
        guard info.mime == declaredMime else { throw storeError("Image data does not match its declared type") }
        let directory = photos.appendingPathComponent(session, isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let usage = try photoUsage(directory)
        guard usage.count < maximumBackupPhotos else {
            throw storeError("This game has reached the original-photo count limit; export a backup before continuing")
        }
        guard usage.bytes + jpeg.count <= maximumBackupPhotoBytes else {
            throw storeError("This game has reached the original-photo storage limit; export a backup before continuing")
        }
        let photoId = UUID().uuidString.lowercased()
        let target = directory.appendingPathComponent(photoId + "." + info.fileExtension)
        try jpeg.write(to: target, options: .atomic)
        let digest = SHA256.hash(data: jpeg).map { String(format: "%02x", $0) }.joined()
        return [
            "id": photoId,
            "url": origin + "/photos/" + session + "/" + photoId + "." + info.fileExtension,
            "sha256": digest,
            "bytes": jpeg.count,
            "mime": info.mime,
            "width": info.width,
            "height": info.height,
            "received_at": Self.timestamp(),
            "source_timestamp": NSNull()
        ]
    }

    // Failure case in inspectImage: Import a complete JPEG, PNG or WebP image
    func inspectImage(_ data: Data) throws -> ImageInfo {
        let mime: String
        let fileExtension: String
        if Self.isJPEG(data) { mime = "image/jpeg"; fileExtension = "jpg" }
        else if Self.isPNG(data) { mime = "image/png"; fileExtension = "png" }
        else if Self.isWebP(data) { mime = "image/webp"; fileExtension = "webp" }
        else { throw storeError("Import a complete JPEG, PNG or WebP image") }
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              CGImageSourceGetCount(source) == 1,
              CGImageSourceGetStatusAtIndex(source, 0) == .statusComplete,
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
              let width = (properties[kCGImagePropertyPixelWidth] as? NSNumber)?.intValue,
              let height = (properties[kCGImagePropertyPixelHeight] as? NSNumber)?.intValue,
              width > 0, height > 0, width <= 16384, height <= 16384,
              Int64(width) * Int64(height) <= 100_000_000 else {
            throw storeError("Image dimensions are invalid or too large")
        }
        return ImageInfo(mime: mime, fileExtension: fileExtension, width: width, height: height)
    }

    // Calls from isJPEG: data.
    private static func isJPEG(_ data: Data) -> Bool {
        data.count >= 4 && data[0] == 0xff && data[1] == 0xd8 &&
            data[data.count - 2] == 0xff && data[data.count - 1] == 0xd9
    }

    // Calls from isPNG: elementsEqual, prefix, suffix.
    private static func isPNG(_ data: Data) -> Bool {
        let start: [UInt8] = [137, 80, 78, 71, 13, 10, 26, 10]
        let end: [UInt8] = [0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]
        return data.count >= 33 && data.prefix(start.count).elementsEqual(start) && data.suffix(end.count).elementsEqual(end)
    }

    // Calls from isWebP: data, Int.
    private static func isWebP(_ data: Data) -> Bool {
        guard data.count >= 20,
              data[0] == 82, data[1] == 73, data[2] == 70, data[3] == 70,
              data[8] == 87, data[9] == 69, data[10] == 66, data[11] == 80 else { return false }
        let declared = Int(data[4]) | (Int(data[5]) << 8) | (Int(data[6]) << 16) | (Int(data[7]) << 24)
        return declared + 8 == data.count
    }

    // Failure case in save: The record revision does not match the save request
    private func save(_ input: [String: Any], expectedRevision: Int) throws -> [String: Any] {
        var record = input
        try validate(record)
        guard expectedRevision >= 0, record["revision"] as? Int == expectedRevision else {
            throw storeError("The record revision does not match the save request")
        }
        let id = try canonicalUUID(record["id"] as? String ?? "", label: "record id")
        let target = recordURL(id)
        if FileManager.default.fileExists(atPath: target.path) {
            let stored = try readRecord(target)
            guard stored["revision"] as? Int == expectedRevision else {
                throw storeError("This game changed on the device; reload it before saving")
            }
        } else if expectedRevision != 0 {
            throw storeError("The saved game does not exist at the requested revision")
        }
        record["revision"] = expectedRevision + 1
        record["updated_at"] = Self.timestamp()
        try validate(record)
        let data = try encoded(record)
        try data.write(to: target, options: .atomic)
        return record
    }

    // Failure case in load: Saved game not found
    func load(_ recordId: String) throws -> [String: Any] {
        let id = try canonicalUUID(recordId, label: "record id")
        let target = recordURL(id)
        guard FileManager.default.fileExists(atPath: target.path) else { throw storeError("Saved game not found") }
        return try readRecord(target)
    }

    // Calls from list: contentsOfDirectory, readRecord, record.
    private func list() throws -> [[String: Any]] {
        let keys: [URLResourceKey] = [.isRegularFileKey, .fileSizeKey]
        let urls = try FileManager.default.contentsOfDirectory(at: records, includingPropertiesForKeys: keys)
        var result: [[String: Any]] = []
        for url in urls where url.pathExtension == "json" {
            let record = try readRecord(url)
            result.append([
                "id": record["id"] as? String ?? "",
                "title": record["title"] as? String ?? "",
                "kind": record["kind"] as? String ?? "",
                "revision": record["revision"] as? Int ?? -1,
                "updated_at": record["updated_at"] as? String ?? "",
                "board_size": record["board_size"] as? Int ?? 0,
                "status": record["status"] as? String ?? ""
            ])
        }
        return result.sorted { ($0["updated_at"] as? String ?? "") > ($1["updated_at"] as? String ?? "") }
    }

    // Calls from storageInfo: canonicalUUID, recordURL, resourceValues.
    private func storageInfo(_ recordId: String) throws -> [String: Any] {
        let id = try canonicalUUID(recordId, label: "record id")
        let record = recordURL(id)
        let recordBytes = (try? record.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        let usage = try photoUsage(photos.appendingPathComponent(id, isDirectory: true))
        return [
            "record_id": id, "record_bytes": recordBytes,
            "photo_count": usage.count, "photo_bytes": usage.bytes,
            "max_record_bytes": maximumRecordBytes, "max_photo_bytes": maximumPhotoBytes,
            "max_backup_photos": maximumBackupPhotos, "max_backup_bytes": maximumBackupBytes,
            "max_backup_photo_bytes": maximumBackupPhotoBytes,
            "remaining_photo_slots": max(0, maximumBackupPhotos - usage.count),
            "remaining_photo_bytes": max(0, maximumBackupPhotoBytes - usage.bytes)
        ]
    }

    // Failure case in photoUsage: Game photo storage contains an unsupported entry
    private func photoUsage(_ directory: URL) throws -> (count: Int, bytes: Int) {
        guard FileManager.default.fileExists(atPath: directory.path) else { return (0, 0) }
        let urls = try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: [.isRegularFileKey, .fileSizeKey])
        var count = 0, bytes = 0
        for url in urls {
            let values = try url.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
            guard values.isRegularFile == true, let size = values.fileSize else {
                throw storeError("Game photo storage contains an unsupported entry")
            }
            count += 1; bytes += size
            guard count <= maximumBackupPhotos, bytes <= maximumBackupPhotoBytes else {
                throw storeError("Game photo storage exceeds the backup capacity")
            }
        }
        return (count, bytes)
    }

    // Read record. Uses resourceValues, storeError, Data.
    func readRecord(_ url: URL) throws -> [String: Any] {
        let values = try url.resourceValues(forKeys: [.isRegularFileKey, .fileSizeKey])
        guard values.isRegularFile == true, let size = values.fileSize, size > 0, size <= maximumRecordBytes else {
            throw storeError("Saved game exceeds size limit")
        }
        let data = try Data(contentsOf: url, options: .mappedIfSafe)
        guard let record = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
            throw storeError("Saved game is not a JSON object")
        }
        try validate(record)
        let id = try canonicalUUID(record["id"] as? String ?? "", label: "record id")
        guard url.lastPathComponent == id + ".json" else { throw storeError("Saved game filename does not match its id") }
        return record
    }

    // Failure case in validate: Unsupported game record format
    func validate(_ record: [String: Any]) throws {
        guard record["schema_version"] as? Int == 2, record["kind"] as? String == "go-game" else {
            throw storeError("Unsupported game record format")
        }
        _ = try canonicalUUID(record["id"] as? String ?? "", label: "record id")
        guard let revision = record["revision"] as? Int, revision >= 0 else { throw storeError("Invalid record revision") }
        guard let boardSize = record["board_size"] as? Int, [9, 13, 19].contains(boardSize) else {
            throw storeError("Invalid board size")
        }
        guard record["coordinate_system"] as? String == "top-left-row-major" else {
            throw storeError("Unsupported coordinate system")
        }
        try validateStates(record["initial_states"], boardSize: boardSize)
        try validateStates(record["current_states"], boardSize: boardSize)
        try requireColour(record["initial_player"])
        try requireColour(record["player_to_move"])
        guard let rules = record["rules"] as? String, !rules.isEmpty, rules.count <= 64 else { throw storeError("Invalid rules name") }
        guard let komi = record["komi"] as? NSNumber, CFGetTypeID(komi) != CFBooleanGetTypeID(),
              komi.doubleValue.isFinite, abs(komi.doubleValue) <= 400,
              (komi.doubleValue * 2).rounded() == komi.doubleValue * 2 else { throw storeError("Invalid komi") }
        try validateMoves(record["moves"], boardSize: boardSize)
        guard record["reviewed"] is Bool else { throw storeError("Invalid reviewed state") }
        guard let status = record["status"] as? String, ["recording", "paused", "ended"].contains(status) else {
            throw storeError("Invalid game status")
        }
        for key in ["observations", "bookmarks", "corrections", "gaps"] where !(record[key] is [Any]) {
            throw storeError("Missing \(key)")
        }
        try requireTimestamp(record["created_at"], label: "created_at")
        try requireTimestamp(record["updated_at"], label: "updated_at")
        guard (record["title"] as? String ?? "").count <= 200 else { throw storeError("Game title is too long") }
        _ = try encoded(record)
    }

    // Validate states. Uses allSatisfy, contains, storeError.
    private func validateStates(_ value: Any?, boardSize: Int) throws {
        guard let states = value as? [Int], states.count == boardSize * boardSize,
              states.allSatisfy({ (0...2).contains($0) }) else { throw storeError("Invalid board state") }
    }

    // Validate moves. Uses storeError, requireColour, move.
    private func validateMoves(_ value: Any?, boardSize: Int) throws {
        guard let moves = value as? [[Any]] else { throw storeError("Invalid moves") }
        let columns = Array("ABCDEFGHJKLMNOPQRST")
        for move in moves {
            guard move.count == 2 else { throw storeError("Invalid move entry") }
            try requireColour(move[0])
            guard let text = move[1] as? String else { throw storeError("Invalid move coordinate") }
            if text.lowercased() == "pass" { continue }
            guard text.count >= 2, text.count <= 3, let column = text.first.flatMap({ columns.firstIndex(of: Character(String($0).uppercased())) }),
                  let row = Int(text.dropFirst()), column < boardSize, row >= 1, row <= boardSize else {
                throw storeError("Move coordinate is outside the board")
            }
        }
    }

    // Failure case in requireColour: Invalid player colour
    private func requireColour(_ value: Any?) throws {
        guard let colour = value as? String, colour == "B" || colour == "W" else { throw storeError("Invalid player colour") }
    }

    // Failure case in requireTimestamp: Invalid /(label)
    private func requireTimestamp(_ value: Any?, label: String) throws {
        guard let text = value as? String, Self.parseTimestamp(text) != nil else { throw storeError("Invalid \(label)") }
    }

    // Failure case in encoded: Game record is not valid JSON
    func encoded(_ object: [String: Any]) throws -> Data {
        guard JSONSerialization.isValidJSONObject(object) else { throw storeError("Game record is not valid JSON") }
        let data = try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys])
        guard data.count > 0, data.count <= maximumRecordBytes else { throw storeError("Game record exceeds size limit") }
        return data
    }

    // Calls from recordURL: appendingPathComponent, lowercased.
    func recordURL(_ id: String) -> URL { records.appendingPathComponent(id.lowercased() + ".json") }

    // Failure case in canonicalUUID: Invalid /(label)
    func canonicalUUID(_ value: String, label: String) throws -> String {
        guard let uuid = UUID(uuidString: value) else { throw storeError("Invalid \(label)") }
        return uuid.uuidString.lowercased()
    }

    // Calls from storeError: NSError.
    func storeError(_ message: String) -> Error {
        NSError(domain: "GoRecordStore", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }

    // Calls from timestamp: ISO8601DateFormatter, string, Date.
    static func timestamp() -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.string(from: Date())
    }

    // Parse timestamp. Uses ISO8601DateFormatter, date.
    private static func parseTimestamp(_ value: String) -> Date? {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return fractional.date(from: value) ?? ISO8601DateFormatter().date(from: value)
    }
}

// Group the state and operations of NativeRecordStore.
extension NativeRecordStore {
    /// Candidate values. Smaller values are accepted only by native isolated probes.
    // Group the state and operations of LongPhotoBudget.
    struct LongPhotoBudget {
        let photos: Int
        let originalBytes: Int64
        let metadataBytes: Int64
        let archiveBytes: Int64
        let reserveBytes: Int64
        static let candidate = LongPhotoBudget(photos: 65_536, originalBytes: 4*1024*1024*1024,
            metadataBytes: 256*1024*1024, archiveBytes: 5*1024*1024*1024, reserveBytes: 512*1024*1024)
    }
    // Calls from serialized: getSpecific, body, sync.
    private func serialized<T>(_ body: () throws -> T) rethrows -> T {
        if DispatchQueue.getSpecific(key: queueKey) != nil { return try body() }
        return try queue.sync(execute: body)
    }
    // Failure case in initializeIncremental: Invalid incremental native budget
    private func initializeIncremental() {
        do {
            try recoverCaptureStaging()
            guard longBudget.photos >= 1, longBudget.photos <= 65_536, longBudget.originalBytes >= 12,
                  longBudget.originalBytes <= 4*1024*1024*1024, longBudget.metadataBytes >= 1024,
                  longBudget.metadataBytes <= 256*1024*1024, longBudget.archiveBytes >= 1024,
                  longBudget.archiveBytes <= 5*1024*1024*1024, longBudget.reserveBytes >= 0 else {
                throw storeError("Invalid incremental native budget")
            }
            let opened = try LongRecordStore(file: support.appendingPathComponent("long-games.sqlite"))
            let coordinator = try LongGameRestore(store: opened, photosRoot: photos,
                operationsRoot: support.appendingPathComponent("long-restore-operations"),
                origin: "http://127.0.0.1:17876", legacyOccupied: { [weak self] id in
                    guard let self else { throw LongGameBackup.failure("Legacy storage unavailable") }
                    return try self.pathExists(self.recordURL(id))
                }, limits: longLimits())
            let recovered = try coordinator.recoverPending()
            recoveryResults = recovered
            if let failed = recovered.first(where: { $0["status"] as? String == "preserved-error" }) {
                throw storeError("Incremental recovery requires attention: \(failed["error"] ?? "preserved operation")")
            }
            incremental = opened; restoreCoordinator = coordinator
        } catch { incrementalError = error.localizedDescription; incremental = nil; restoreCoordinator = nil }
    }
    // Calls from longReadiness: serialized.
    func longReadiness() -> (available: Bool, error: String?) {
        serialized { (incremental != nil && restoreCoordinator != nil, incrementalError) }
    }
    // Calls from longLimits: init.
    private func longLimits() throws -> LongGameBackup.Limits {
        try .init(archiveBytes: longBudget.archiveBytes, members: longBudget.photos+4,
                  observations: longBudget.photos, photos: longBudget.photos,
                  metadataBytes: longBudget.metadataBytes, originalBytes: longBudget.originalBytes)
    }
    // Failure case in requireIncremental: Incremental storage unavailable: /(incrementalError ?? 
    private func requireIncremental() throws -> LongRecordStore {
        guard let incremental, restoreCoordinator != nil else {
            throw storeError("Incremental storage unavailable: \(incrementalError ?? "initialization incomplete")")
        }
        return incremental
    }
    // Failure case in pathExists: Cannot determine private path occupancy
    private func pathExists(_ url: URL) throws -> Bool {
        var info = stat()
        if url.path.withCString({ lstat($0,&info) }) == 0 { return true }
        if errno == ENOENT { return false }
        throw storeError("Cannot determine private path occupancy")
    }
    // Failure case in noLegacy: This ID belongs to a legacy game; use its existing photo and record methods
    private func noLegacy(_ id: String) throws {
        guard !(try pathExists(recordURL(id))) else { throw storeError("This ID belongs to a legacy game; use its existing photo and record methods") }
    }
    // Calls from longLoad: uuid, noLegacy, process.
    private func longLoad(_ raw: String) throws -> [String: Any] {
        let id = try LongRecordStore.uuid(raw); try noLegacy(id)
        return try requireIncremental().process(JSONSerialization.data(withJSONObject: ["op":"load","recordId":id]))
    }
    // Calls from longExists: process, requireIncremental, Data.
    private func longExists(_ id: String) throws -> Bool {
        let result = try requireIncremental().process(Data("{\"op\":\"list\"}".utf8))
        return try LongRecordStore.array(result["records"]).contains { ($0 as? [String:Any])?["id"] as? String == id }
    }
    // Failure case in processLong: Incremental command exceeds 12 MiB
    func processLong(_ data: Data) throws -> [String: Any] {
        try serialized {
            guard data.count <= LongRecordStore.commandLimit else { throw storeError("Incremental command exceeds 12 MiB") }
            let store = try requireIncremental(), command = try LongRecordStore.object(data)
            if command["op"] as? String == "unlinkedOriginals" {
                let id=try LongRecordStore.uuid(command["recordId"])
                _=try longLoad(id)
                let usage=try longUsage(id,refresh:true)
                let seen=try store.observationIds(id)
                var names=[String]()
                if usage.count>0 {
                    for file in try FileManager.default.contentsOfDirectory(at:photos.appendingPathComponent(id),includingPropertiesForKeys:nil) {
                        let key=try LongRecordStore.uuid(file.deletingPathExtension().lastPathComponent)
                        if !seen.contains(key){names.append(file.lastPathComponent)}
                    }
                }
                return ["game":id,"names":names.sorted()]
            }
            if command["op"] as? String == "deleteGame" {
                let id = try LongRecordStore.uuid(command["recordId"])
                var result: [String:Any]
                switch command["storageKind"] as? String {
                case "legacy":
                    let core = try load(id)
                    guard try !longExists(id), core["kind"] as? String == "go-game",
                          core["status"] as? String != "recording",
                          LongRecordStore.equal(core["revision"], command["expectedRevision"])
                    else { throw storeError("Game changed") }
                    try FileManager.default.removeItem(at:recordURL(id))
                    result = ["deleted":id]
                case "incremental":
                    try noLegacy(id)
                    result = try store.process(data)
                default: throw storeError("Unknown storage")
                }
                let dir = photos.appendingPathComponent(id)
                do { if try pathExists(dir) { try FileManager.default.removeItem(at:dir) } }
                catch { result["cleanupFailed"] = true }
                originalCache = originalCache.filter { !$0.key.hasPrefix(id+"/") }
                originalStamps = originalStamps.filter { !$0.key.hasPrefix(id+"/") }
                return result
            }
            if command["op"] as? String == "commit" {
                let core = try LongRecordStore.dictionary(command["record"]), id = try LongRecordStore.uuid(core["id"])
                try noLegacy(id)
                let upserts = try LongRecordStore.array(command["observations"])
                guard upserts.count <= 100 else { throw storeError("At most 100 observation upserts") }
                for item in upserts {
                    let observation = try LongRecordStore.dictionary(item), photo = try LongRecordStore.dictionary(observation["photo"])
                    let photoID = try LongRecordStore.uuid(photo["id"])
                    guard let ext = ["image/jpeg":"jpg","image/png":"png","image/webp":"webp"][photo["mime"] as? String ?? ""] else { throw storeError("Invalid original MIME") }
                    let file = photos.appendingPathComponent(id).appendingPathComponent(photoID+"."+ext)
                    let actual = try measuredOriginal(file, game: id, photoID: photoID)
                    for key in ["id","sha256","bytes","mime","width","height"] {
                        guard LongRecordStore.equal(actual[key],photo[key]) else { throw storeError("Observation differs from retained original: \(key)") }
                    }
                }
            }
            return try store.process(data)
        }
    }
    // Calls from measuredOriginal: originalStamp, originalCache, originalStamps.
    private func measuredOriginal(_ file: URL, game: String, photoID: String) throws -> [String:Any] {
        let key = game+"/"+photoID
        let stamp=try originalStamp(file)
        if let cached = originalCache[key], originalStamps[key]==stamp { return cached }
        let value = try LongGameBackup.originalMetadata(file,id:photoID)
        cacheOriginal(value, key:key);originalStamps[key]=stamp;return value
    }
    // Failure case in originalStamp: Retained original must be a regular file
    private func originalStamp(_ file:URL)throws->String {
        var s=stat()
        guard file.path.withCString({lstat($0,&s)})==0,(s.st_mode & mode_t(S_IFMT))==mode_t(S_IFREG) else{throw storeError("Retained original must be a regular file")}
        return "\(s.st_dev):\(s.st_ino):\(s.st_size):\(s.st_mtimespec.tv_sec):\(s.st_mtimespec.tv_nsec)"
    }
    // Calls from cacheOriginal: originalCache, removeFirst, removeValue.
    private func cacheOriginal(_ value:[String:Any],key:String) {
        if originalCache[key] == nil { originalCacheOrder.append(key) }
        originalCache[key] = value
        while originalCacheOrder.count > 128 {let key=originalCacheOrder.removeFirst();originalCache.removeValue(forKey:key);originalStamps.removeValue(forKey:key)}
    }
    // Failure case in directoryStamp: Cannot inspect original directory
    private func directoryStamp(_ directory: URL) throws -> String? {
        var info = stat()
        if directory.path.withCString({ lstat($0,&info) }) != 0 {
            if errno == ENOENT { return nil }; throw storeError("Cannot inspect original directory")
        }
        guard (info.st_mode & mode_t(S_IFMT)) == mode_t(S_IFDIR) else { throw storeError("Original directory must not be a link or file") }
        return "\(info.st_dev):\(info.st_ino):\(info.st_mtimespec.tv_sec):\(info.st_mtimespec.tv_nsec)"
    }
    // Failure case in longUsage: Unsupported entry in incremental originals
    private func longUsage(_ id:String,refresh:Bool=false) throws -> (count:Int,bytes:Int64) {
        let directory=photos.appendingPathComponent(id), stamp=try directoryStamp(directory)
        guard let stamp else { longUsageCache.removeValue(forKey:id);return (0,0) }
        if !refresh,let cached=longUsageCache[id],cached.stamp==stamp {return (cached.count,cached.bytes)}
        var count=0,total:Int64=0
        for file in try FileManager.default.contentsOfDirectory(at:directory,includingPropertiesForKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey]) {
            let info=try file.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey])
            guard info.isRegularFile==true,info.isSymbolicLink != true,let size=info.fileSize,size>=12,size<=maximumPhotoBytes,
                  ["jpg","png","webp"].contains(file.pathExtension),file.lastPathComponent==file.lastPathComponent.lowercased() else {
                throw storeError("Unsupported entry in incremental originals")
            }
            _=try LongRecordStore.uuid(file.deletingPathExtension().lastPathComponent)
            let (next,overflow)=total.addingReportingOverflow(Int64(size));guard !overflow else{throw storeError("Original byte count overflow")}
            total=next;count+=1
            guard count<=longBudget.photos,total<=longBudget.originalBytes else{throw storeError("Incremental original capacity exceeded")}
        }
        longUsageCache[id]=(stamp,count,total);return (count,total)
    }
    // Failure case in space: Insufficient free space; retain the native free-space reserve
    private func space(_ required:Int64) throws {
        let (total,overflow)=required.addingReportingOverflow(longBudget.reserveBytes)
        guard required>=0,!overflow,try availableSpace(support)>=total else{throw storeError("Insufficient free space; retain the native free-space reserve")}
    }
    // Save long photo. Uses serialized, saveLongImage.
    func saveLongPhoto(_ data:Data,recordId:String,origin:String) throws -> [String:Any] {
        try serialized {try saveLongImage(data,recordId:recordId,origin:origin,declaredMime:"image/jpeg",requireExisting:true)}
    }
    // Read long jpeg. Uses serialized, uuid, appendingPathComponent.
    func readLongJPEG(recordId:String,photoId:String) throws -> (data:Data,info:ImageInfo,sha:String) {
        try serialized {
            let game=try LongRecordStore.uuid(recordId),photo=try LongRecordStore.uuid(photoId)
            let directory=photos.appendingPathComponent(game,isDirectory:true)
            guard try directoryStamp(directory) != nil else{throw storeError("Saved original is missing")}
            let file=directory.appendingPathComponent(photo+".jpg")
            let fd=file.path.withCString{open($0,O_RDONLY|O_NOFOLLOW|O_CLOEXEC)}
            guard fd>=0 else{throw storeError("Cannot open saved JPEG original")}
            defer{close(fd)}
            var state=stat()
            guard fstat(fd,&state)==0,(state.st_mode & mode_t(S_IFMT))==mode_t(S_IFREG),
                  state.st_size>=12,state.st_size<=Int64(maximumPhotoBytes) else{throw storeError("Saved JPEG original is invalid")}
            let length=Int(state.st_size)
            var data=Data(count:length)
            try data.withUnsafeMutableBytes{raw in
                var offset=0
                while offset<length {
                    let count=read(fd,raw.baseAddress!.advanced(by:offset),length-offset)
                    if count<0 && errno==EINTR{continue}
                    guard count>0 else{throw storeError("Saved JPEG original changed while reading")}
                    offset+=count
                }
            }
            let info=try inspectImage(data)
            guard info.mime=="image/jpeg" else{throw storeError("Automatic camera recognition requires a JPEG original")}
            let sha=SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()
            return (data,info,sha)
        }
    }
    // Failure case in archiveLongPhoto: Imported image exceeds size limit
    func archiveLongPhoto(_ dataURL:String,recordId:String,origin:String) throws -> [String:Any] {
        try serialized {
            guard dataURL.utf8.count<=((maximumPhotoBytes+2)/3)*4+64,let comma=dataURL.firstIndex(of:",") else{throw storeError("Imported image exceeds size limit")}
            let header=String(dataURL[..<comma])
            guard let mime=["data:image/jpeg;base64":"image/jpeg","data:image/png;base64":"image/png","data:image/webp;base64":"image/webp"][header],
                  let data=Data(base64Encoded:String(dataURL[dataURL.index(after:comma)...])),!data.isEmpty,data.count<=maximumPhotoBytes else{throw storeError("Invalid imported original")}
            return try saveLongImage(data,recordId:recordId,origin:origin,declaredMime:mime,requireExisting:false)
        }
    }
    // Save long image. Uses uuid, noLegacy, requireIncremental.
    private func saveLongImage(_ data:Data,recordId:String,origin:String,declaredMime:String,requireExisting:Bool) throws -> [String:Any] {
        let id=try LongRecordStore.uuid(recordId);try noLegacy(id);_=try requireIncremental()
        if requireExisting {_=try longLoad(id)}
        guard data.count>=12,data.count<=maximumPhotoBytes else{throw storeError("Original exceeds 8 MiB")}
        let info=try inspectImage(data)
        guard info.mime==declaredMime,info.width>=2,info.height>=2 else{throw storeError("Original MIME or dimensions differ")}
        let usage=try longUsage(id)
        guard usage.count<longBudget.photos,usage.bytes<=longBudget.originalBytes-Int64(data.count) else{throw storeError("Incremental original count or byte limit reached")}
        try space(Int64(data.count))
        let photoID=UUID().uuidString.lowercased(),directory=photos.appendingPathComponent(id)
        let file=directory.appendingPathComponent(photoID+"."+info.fileExtension)
        let digest=SHA256.hash(data:data).map{String(format:"%02x",$0)}.joined()
        try installCapturedOriginal(data,game:id,photoID:photoID,extensionName:info.fileExtension,sha:digest)
        let photo:[String:Any]=["id":photoID,"url":origin+"/photos/"+id+"/"+file.lastPathComponent,
            "sha256":digest,"bytes":data.count,"mime":info.mime,"width":info.width,"height":info.height,
            "received_at":Self.timestamp(),"source_timestamp":NSNull()]
        var metadata=photo;metadata.removeValue(forKey:"url");metadata.removeValue(forKey:"received_at");metadata.removeValue(forKey:"source_timestamp")
        metadata["path"]="photos/"+file.lastPathComponent;cacheOriginal(metadata,key:id+"/"+photoID)
        originalStamps[id+"/"+photoID]=try originalStamp(file)
        longUsageCache[id]=(try directoryStamp(directory)!,usage.count+1,usage.bytes+Int64(data.count))
        return photo
    }
    // Failure case in captureIdentity: Capture staging ownership requires a regular /(directory ? 
    private func captureIdentity(_ file:URL,directory:Bool=false)throws->String {
        var info=stat()
        guard file.path.withCString({lstat($0,&info)})==0,
              (info.st_mode & mode_t(S_IFMT))==mode_t(directory ? S_IFDIR:S_IFREG) else{
            throw storeError("Capture staging ownership requires a regular \(directory ? "directory":"file")")
        }
        return "\(info.st_dev):\(info.st_ino)"
    }
    // Failure case in captureSyncDirectory: Cannot open capture directory for sync
    private func captureSyncDirectory(_ directory:URL)throws {
        let fd=directory.path.withCString{open($0,O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_CLOEXEC)}
        guard fd>=0 else{throw storeError("Cannot open capture directory for sync")};defer{close(fd)}
        guard fsync(fd)==0 else{throw storeError("Cannot sync capture directory")}
    }
    // Calls from captureRoot: appendingPathComponent, pathExists, createDirectory.
    private func captureRoot()throws->URL {
        let root=support.appendingPathComponent("capture-staging",isDirectory:true)
        if !(try pathExists(root)) {try FileManager.default.createDirectory(at:root,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])}
        _=try captureIdentity(root,directory:true);return root
    }
    // Handle warn capture in NativeRecordStore.
    private func warnCapture(_ text:String) {if captureRecoveryWarnings.count<32{captureRecoveryWarnings.append(text)}}
    /// Only a bounded, regular app-format marker plus matching device/inode identities
    /// authorizes removing this staging directory. No final original is ever removed here.
    // Failure case in cleanCaptureOperation: Unknown capture staging name; preserved
    private func cleanCaptureOperation(_ op:URL)throws {
        let name=op.lastPathComponent
        guard name.hasPrefix("capture-"),try LongRecordStore.uuid(String(name.dropFirst(8)))==String(name.dropFirst(8)) else{throw storeError("Unknown capture staging name; preserved")}
        let identity=try captureIdentity(op,directory:true),markerFile=op.appendingPathComponent("marker.json")
        _=try captureIdentity(markerFile)
        let marker=try LongGameBackup.readJSON(markerFile,maximum:8192)
        guard marker["format"] as? String=="go-record-capture-staging",try LongRecordStore.integer(marker["schema_version"],1,1)==1,
              marker["operation_id"] as? String==String(name.dropFirst(8)),marker["operation_identity"] as? String==identity,
              let temporaryIdentity=marker["temporary_identity"] as? String,
              temporaryIdentity.range(of:"^-?[0-9]+:[0-9]+$",options:.regularExpression) != nil,
              let ext=marker["extension"] as? String,["jpg","png","webp"].contains(ext),
              let sha=marker["sha256"] as? String,sha.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil else{
            throw storeError("Unknown capture staging marker or ownership; preserved")
        }
        let game=try LongRecordStore.uuid(marker["record_id"]),photoID=try LongRecordStore.uuid(marker["photo_id"])
        let bytes=try LongRecordStore.integer(marker["bytes"],12,maximumPhotoBytes)
        for child in try FileManager.default.contentsOfDirectory(at:op,includingPropertiesForKeys:nil) {
            guard ["marker.json","original.tmp"].contains(child.lastPathComponent) else{throw storeError("Unknown capture staging content; preserved")}
            _=try captureIdentity(child)
        }
        let temporary=op.appendingPathComponent("original.tmp")
        if try pathExists(temporary) {
            guard try captureIdentity(temporary)==temporaryIdentity else{throw storeError("Unknown staged original ownership; preserved")}
            // An exclusive rename may have been refused because another final file exists.
            // Only our still-staged file is removed; the occupied final path is untouched.
        }else{
            _=try captureIdentity(photos,directory:true)
            let directory=photos.appendingPathComponent(game)
            if try pathExists(directory) {
                _=try captureIdentity(directory,directory:true)
                let installed=directory.appendingPathComponent(photoID+"."+ext)
                if try pathExists(installed) {
                    guard try captureIdentity(installed)==temporaryIdentity else{throw storeError("Installed original ownership unknown; staging preserved")}
                    let actual=try LongGameBackup.fileDigest(installed)
                    guard actual.bytes==Int64(bytes),actual.sha==sha else{throw storeError("Installed original content differs; staging preserved")}
                }
            }
        }
        guard try captureIdentity(op,directory:true)==identity else{throw storeError("Capture staging directory changed; preserved")}
        try FileManager.default.removeItem(at:op);try captureSyncDirectory(op.deletingLastPathComponent())
    }
    // Calls from recoverCaptureStaging: captureRoot, sorted, contentsOfDirectory.
    private func recoverCaptureStaging()throws {
        let root=try captureRoot()
        for op in try FileManager.default.contentsOfDirectory(at:root,includingPropertiesForKeys:nil).sorted(by:{$0.lastPathComponent<$1.lastPathComponent}) {
            do{try cleanCaptureOperation(op)}catch{warnCapture(op.lastPathComponent+": "+error.localizedDescription)}
        }
    }
    // Install captured original. Uses captureRoot, lowercased, UUID.
    private func installCapturedOriginal(_ data:Data,game:String,photoID:String,extensionName:String,sha:String)throws {
        let root=try captureRoot(),operationID=UUID().uuidString.lowercased(),op=root.appendingPathComponent("capture-"+operationID)
        try FileManager.default.createDirectory(at:op,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        let identity=try captureIdentity(op,directory:true),temporary=op.appendingPathComponent("original.tmp")
        let fd=temporary.path.withCString{open($0,O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW|O_CLOEXEC,0o600)}
        guard fd>=0 else{throw storeError("Cannot create staged original")}
        let handle=FileHandle(fileDescriptor:fd,closeOnDealloc:true);defer{try? handle.close()}
        do {
            let marker:[String:Any]=["format":"go-record-capture-staging","schema_version":1,"operation_id":operationID,
                "operation_identity":identity,"temporary_identity":try captureIdentity(temporary),"record_id":game,
                "photo_id":photoID,"extension":extensionName,"bytes":data.count,"sha256":sha]
            let markerFile=op.appendingPathComponent("marker.json")
            let markerFD=markerFile.path.withCString{open($0,O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW|O_CLOEXEC,0o600)}
            guard markerFD>=0 else{throw storeError("Cannot create capture staging marker")}
            let markerHandle=FileHandle(fileDescriptor:markerFD,closeOnDealloc:true)
            do{try markerHandle.write(contentsOf:JSONSerialization.data(withJSONObject:marker,options:[.sortedKeys]));try markerHandle.synchronize();try markerHandle.close()}
            catch{try? markerHandle.close();throw error}
            try captureSyncDirectory(op);try captureSyncDirectory(root)
            try captureFaultHook?("after-capture-marker")
            var offset=0
            while offset<data.count {
                try autoreleasepool {
                    let end=min(data.count,offset+65536)
                    try handle.write(contentsOf:data.subdata(in:offset..<end));offset=end
                }
                if offset==min(data.count,65536){try captureFaultHook?("during-capture-write")}
            }
            try handle.synchronize();try handle.close();try captureSyncDirectory(op)
            try captureFaultHook?("before-capture-install")
            try space(0)
            _=try captureIdentity(photos,directory:true)
            let directory=photos.appendingPathComponent(game),file=directory.appendingPathComponent(photoID+"."+extensionName)
            if try directoryStamp(directory)==nil {try FileManager.default.createDirectory(at:directory,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])}
            guard temporary.path.withCString({a in file.path.withCString{b in renameatx_np(AT_FDCWD,a,AT_FDCWD,b,UInt32(RENAME_EXCL))}})==0 else{throw storeError("Cannot exclusively install completed original")}
            try captureSyncDirectory(directory);try captureSyncDirectory(photos);try captureSyncDirectory(op)
            try captureFaultHook?("after-capture-install")
            do{try cleanCaptureOperation(op)}catch{warnCapture(op.lastPathComponent+": "+error.localizedDescription)}
        }catch{
            let original=error;try? handle.close()
            do{try cleanCaptureOperation(op)}catch{warnCapture(op.lastPathComponent+": "+error.localizedDescription)}
            throw original
        }
    }
    // Calls from longGameStorageInfo: serialized, uuid, longLoad.
    func longGameStorageInfo(_ recordId:String) throws -> [String:Any] {
        try serialized {
            let id=try LongRecordStore.uuid(recordId),loaded=try longLoad(id),core=try LongRecordStore.dictionary(loaded["record"])
            let usage=try longUsage(id,refresh:true),free=try availableSpace(support)
            return ["record_id":id,"storage_kind":"incremental","record_bytes":try JSONSerialization.data(withJSONObject:core).count,
                "photo_count":usage.count,"photo_bytes":usage.bytes,"observation_count":loaded["observation_count"]!,
                "max_record_bytes":maximumRecordBytes,"max_photo_bytes":maximumPhotoBytes,
                "max_backup_photos":longBudget.photos,"max_backup_bytes":longBudget.archiveBytes,
                "max_backup_photo_bytes":longBudget.originalBytes,"max_metadata_bytes":longBudget.metadataBytes,
                "max_archive_members":longBudget.photos+4,"remaining_photo_slots":max(0,longBudget.photos-usage.count),
                "remaining_photo_bytes":max(0,longBudget.originalBytes-usage.bytes),
                "max_session_frames":longBudget.photos,"max_session_bytes":longBudget.originalBytes,
                "free_bytes":max(0,free),"minimum_free_reserve_bytes":longBudget.reserveBytes,
                "capture_staging_warnings":captureRecoveryWarnings]
        }
    }
    // Export long game json. Uses serialized, uuid, longLoad.
    func exportLongGameJSON(recordId:String,to destination:URL) throws -> [String:Any] {
        try serialized {
            let id=try LongRecordStore.uuid(recordId),loaded=try longLoad(id),core=try LongRecordStore.dictionary(loaded["record"])
            let count=try LongRecordStore.integer(loaded["observation_count"],0,longBudget.photos),revision=try LongRecordStore.integer(core["revision"],1,LongRecordStore.revisionLimit)
            try space(longBudget.metadataBytes)
            let fd=destination.path.withCString{open($0,O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW|O_CLOEXEC,0o600)}
            guard fd>=0 else{throw storeError("Export destination must be a new file")}
            let output=FileHandle(fileDescriptor:fd,closeOnDealloc:true);var complete=false
            defer{try? output.close();if !complete{try? FileManager.default.removeItem(at:destination)}}
            var bytes:Int64=0
            // Failure case in write: Complete JSON exceeds native metadata budget
            func write(_ data:Data)throws {
                let (next,overflow)=bytes.addingReportingOverflow(Int64(data.count))
                guard !overflow,next<=longBudget.metadataBytes else{throw storeError("Complete JSON exceeds native metadata budget")}
                try output.write(contentsOf:data);bytes=next
            }
            try write(Data("{".utf8))
            for key in core.keys.sorted() where key != "observations" {
                let encodedKey=try JSONSerialization.data(withJSONObject:key,options:[.fragmentsAllowed])
                let encodedValue=try JSONSerialization.data(withJSONObject:core[key]!,options:[.fragmentsAllowed,.sortedKeys])
                try write(encodedKey);try write(Data(":".utf8));try write(encodedValue);try write(Data(",".utf8))
            }
            try write(Data("\"observations\":[".utf8));var cursor=0
            while cursor<count {
                try autoreleasepool {
                    let page=try requireIncremental().process(JSONSerialization.data(withJSONObject:["op":"page","recordId":id,"expectedRevision":revision,"afterSequence":cursor,"limit":100]))
                    let rows=try LongRecordStore.array(page["items"])
                    guard rows.count==min(100,count-cursor) else{throw storeError("Observation page omitted rows")}
                    for value in rows {
                        let row=try LongRecordStore.dictionary(value)
                        guard try LongRecordStore.integer(row["sequence"],1,longBudget.photos)==cursor+1 else{throw storeError("Observation sequence changed")}
                        if cursor>0 {try write(Data(",".utf8))}
                        try write(JSONSerialization.data(withJSONObject:LongRecordStore.dictionary(row["observation"]),options:[.sortedKeys]));cursor+=1
                    }
                }
            }
            try write(Data("]}\n".utf8))
            let final=try longLoad(id),finalCore=try LongRecordStore.dictionary(final["record"])
            guard LongRecordStore.equal(finalCore["revision"],revision),LongRecordStore.equal(final["observation_count"],count) else{throw storeError("Game changed during JSON export")}
            try output.synchronize();try output.close()
            let digest=try LongGameBackup.fileDigest(destination);guard digest.bytes==bytes else{throw storeError("JSON export byte count differs")}
            complete=true
            return ["record_id":id,"record_revision":revision,"observation_count":count,"bytes":bytes,"sha256":digest.sha,"storage_kind":"incremental"]
        }
    }
    // Export long game backup. Uses serialized, uuid, longLoad.
    func exportLongGameBackup(recordId:String,to destination:URL,origin:String) throws -> [String:Any] {
        try serialized {
            let id=try LongRecordStore.uuid(recordId),loaded=try longLoad(id),core=try LongRecordStore.dictionary(loaded["record"])
            let usage=try longUsage(id,refresh:true)
            let reserve=try checkedLongAdd(longBudget.metadataBytes,usage.bytes)
            try space(reserve)
            let root=support.appendingPathComponent("long-export-"+UUID().uuidString)
            defer{try? FileManager.default.removeItem(at:root)}
            let p=try LongGameBackup.prepareExport(core:core,page:{after,revision in
                try self.requireIncremental().process(JSONSerialization.data(withJSONObject:["op":"page","recordId":id,"expectedRevision":revision,"afterSequence":after,"limit":100]))
            },photosDirectory:photos.appendingPathComponent(id),root:root,limits:longLimits())
            let sources=["manifest.json","core.json","observations.ndjson","photos.ndjson"].map{USTARArchive.Source(name:$0,file:p.root.appendingPathComponent($0))}
                + p.originals.keys.sorted().map{USTARArchive.Source(name:$0,file:p.originals[$0]!)}
            var archiveTotal:Int64=1024
            for source in sources {
                if case .file(let file)=source.content {
                    let size=try file.resourceValues(forKeys:[.fileSizeKey]).fileSize ?? -1
                    guard size>=0 else{throw storeError("Cannot size staged archive member")}
                    let padded=try checkedLongAdd(Int64(size),Int64((512-size%512)%512))
                    archiveTotal=try checkedLongAdd(archiveTotal,checkedLongAdd(512,padded))
                }
            }
            try space(archiveTotal)
            let written=try USTARArchive.write(to:destination,sources:sources,limits:longLimits().container())
            let digest=try LongGameBackup.fileDigest(destination)
            guard digest.bytes==written.archiveBytes else{throw storeError("Archive byte count differs")}
            return ["record_id":id,"record_revision":core["revision"]!,"observation_count":p.observationCount,
                "photo_count":p.photoCount,"unreferenced_photo_count":p.unreferencedCount,"original_bytes":p.originalBytes,
                "archive_bytes":written.archiveBytes,"archive_sha256":digest.sha,"storage_kind":"incremental"]
        }
    }
    // Failure case in checkedLongAdd: Native storage byte overflow
    private func checkedLongAdd(_ a:Int64,_ b:Int64)throws->Int64 {
        let (v,overflow)=a.addingReportingOverflow(b);guard a>=0,b>=0,!overflow else{throw storeError("Native storage byte overflow")};return v
    }
    // Import long game backup. Uses serialized, requireIncremental, Policy.
    func importLongGameBackup(from source:URL,conflictPolicy:String,origin:String) throws -> [String:Any] {
        try serialized {
            _=try requireIncremental()
            guard let policy=LongGameRestore.Policy(rawValue:conflictPolicy) else{throw storeError("Invalid conflict policy")}
            let peek=try FileHandle(forReadingFrom:source);let head=try peek.read(upToCount:512) ?? Data();try peek.close()
            if head.starts(with:[0x50,0x4b,0x03,0x04]) {
                var result=try importLegacySafely(from:source,policy:conflictPolicy,origin:origin);result["storage_kind"]="legacy";return result
            }
            let sourceInfo=try source.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey])
            guard sourceInfo.isRegularFile==true,sourceInfo.isSymbolicLink != true,let size=sourceInfo.fileSize,Int64(size)<=longBudget.archiveBytes else{throw storeError("Archive exceeds candidate limit")}
            let reader=try USTARArchive.Reader(url:source,limits:longLimits().container())
            let manifest=try LongRecordStore.object(reader.readSmall(named:"manifest.json",maxBytes:1024*1024));reader.close()
            let originals=try LongRecordStore.integer(manifest["original_bytes"],0,LongRecordStore.safe)
            let observationBytes=try LongRecordStore.integer(LongRecordStore.dictionary(manifest["observations"])["bytes"],0,LongRecordStore.safe)
            // Extracted input plus independent operation originals and SQLite/metadata allowance.
            var staging=try checkedLongAdd(Int64(originals),Int64(originals))
            staging=try checkedLongAdd(staging,checkedLongAdd(longBudget.metadataBytes,longBudget.metadataBytes))
            staging=try checkedLongAdd(staging,Int64(observationBytes));try space(staging)
            let root=support.appendingPathComponent("long-input-"+UUID().uuidString)
            defer{try? FileManager.default.removeItem(at:root);longUsageCache.removeAll();originalCache.removeAll();originalCacheOrder.removeAll();originalStamps.removeAll()}
            let digest=try LongGameBackup.fileDigest(source)
            let prepared=try LongGameBackup.validateArchive(source,root:root,limits:longLimits())
            guard let restoreCoordinator else{throw storeError("Incremental restore unavailable")}
            var result=try restoreCoordinator.restore(prepared,policy:policy,archiveSHA256:digest.sha)
            result["storage_kind"]="incremental";return result
        }
    }

    /// ZIP validation stays on the existing legacy implementation and existing quotas.
    /// A fresh legacy-only staging store prevents cross-store ID collisions during installation.
    // Import legacy safely. Uses storeError, requireIncremental, space.
    private func importLegacySafely(from source:URL,policy:String,origin:String) throws -> [String:Any] {
        guard policy=="reject" || policy=="copy" else{throw storeError("Invalid legacy conflict policy")}
        if incrementalEnabled {_=try requireIncremental()}
        try space(Int64(maximumBackupBytes))
        let temporary=support.appendingPathComponent("legacy-input-"+UUID().uuidString)
        defer{try? FileManager.default.removeItem(at:temporary);longUsageCache.removeAll();originalCache.removeAll();originalCacheOrder.removeAll();originalStamps.removeAll()}
        let staged=try NativeRecordStore(rootDirectory:temporary,enableIncremental:false)
        let imported=try GameBackupStore(store:staged,origin:origin).importGame(from:source,conflictPolicy:"reject")
        var record=try LongRecordStore.dictionary(imported["record"])
        let original=try canonicalUUID(record["id"] as? String ?? "",label:"legacy record id")
        let stagedPhotos=staged.photos.appendingPathComponent(original)
        // Calls from equalExisting: pathExists, recordURL, load.
        func equalExisting()throws->Bool {
            guard try pathExists(recordURL(original)) else{return false}
            let current=try load(original)
            guard LongRecordStore.equal(rewriteLegacy(current,old:original,new:original,origin:origin),record) else{return false}
            let existing=photos.appendingPathComponent(original)
            let a=FileManager.default.fileExists(atPath:existing.path) ? try FileManager.default.contentsOfDirectory(at:existing,includingPropertiesForKeys:nil):[]
            let b=FileManager.default.fileExists(atPath:stagedPhotos.path) ? try FileManager.default.contentsOfDirectory(at:stagedPhotos,includingPropertiesForKeys:nil):[]
            guard Set(a.map{$0.lastPathComponent})==Set(b.map{$0.lastPathComponent}) else{return false}
            for file in b {guard try LongGameBackup.fileDigest(file).sha==LongGameBackup.fileDigest(existing.appendingPathComponent(file.lastPathComponent)).sha else{return false}}
            return true
        }
        if try equalExisting(){var value=imported;value["status"]="already-present";value["record"]=try load(original);value["storage_kind"]="legacy";return value}
        // Calls from taken: pathExists, recordURL, appendingPathComponent.
        func taken(_ id:String)throws->Bool {
            if try pathExists(recordURL(id)) || pathExists(photos.appendingPathComponent(id)){return true}
            return incrementalEnabled ? try longExists(id):false
        }
        var target=original,status="imported"
        if try taken(original) {
            guard policy=="copy" else{throw storeError("Legacy backup ID is occupied; import as copy")}
            repeat{target=UUID().uuidString.lowercased()}while try taken(target)
            record=try LongRecordStore.dictionary(rewriteLegacy(record,old:original,new:target,origin:origin))
            record["id"]=target;record["revision"]=1;record["updated_at"]=Self.timestamp();status="imported-copy"
        }
        try validate(record)
        let output=photos.appendingPathComponent(target),recordFile=recordURL(target)
        let preparedRecord=temporary.appendingPathComponent("install-record.json")
        try encoded(record).write(to:preparedRecord,options:.withoutOverwriting)
        let preparedHandle=try FileHandle(forWritingTo:preparedRecord)
        do{try preparedHandle.synchronize();try preparedHandle.close()}catch{try? preparedHandle.close();throw error}
        var moved=false
        do {
            if try pathExists(stagedPhotos) {
                guard stagedPhotos.path.withCString({a in output.path.withCString{b in renameatx_np(AT_FDCWD,a,AT_FDCWD,b,UInt32(RENAME_EXCL))}})==0 else{throw storeError("Cannot install new legacy originals")}
                moved=true
            }
            guard preparedRecord.path.withCString({a in recordFile.path.withCString{b in renameatx_np(AT_FDCWD,a,AT_FDCWD,b,UInt32(RENAME_EXCL))}})==0 else{throw storeError("Cannot exclusively install completed legacy record")}
        }catch{if moved{try? FileManager.default.removeItem(at:output)};throw error}
        var value=imported;value["status"]=status;value["original_record_id"]=original;value["record_id"]=target;value["record"]=record;value["storage_kind"]="legacy";return value
    }
    // Calls from rewriteLegacy: mapValues, URLComponents, contains.
    private func rewriteLegacy(_ value:Any,old:String,new:String,origin:String)->Any {
        if let object=value as? [String:Any] {return object.mapValues{rewriteLegacy($0,old:old,new:new,origin:origin)}}
        if let array=value as? [Any] {return array.map{rewriteLegacy($0,old:old,new:new,origin:origin)}}
        if let text=value as? String,let u=URLComponents(string:text),["http","https"].contains(u.scheme ?? ""),
           ["gorecord.local","127.0.0.1","localhost"].contains(u.host ?? ""),u.path.hasPrefix("/photos/"+old+"/") {
            return origin+"/photos/"+new+"/"+String(u.path.dropFirst(("/photos/"+old+"/").count))
        }
        return value
    }
    /// Called on the file-I/O queue before import reaches the record queue. Provider reads
    /// may block or use the network; only the completed private file is queued for validation.
    // Failure case in stageIncomingBackup: Selected backup exceeds its archive limit
    func stageIncomingBackup(from source:URL,long:Bool) throws -> URL {
        let maximum=long ? longBudget.archiveBytes:Int64(maximumBackupBytes)
        let info=try source.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey])
        guard info.isRegularFile==true,info.isSymbolicLink != true,let size=info.fileSize,size>0,Int64(size)<=maximum else{throw storeError("Selected backup exceeds its archive limit")}
        try space(Int64(size))
        let folder=support.appendingPathComponent("incoming-"+UUID().uuidString)
        try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        var success=false;defer{if !success{try? FileManager.default.removeItem(at:folder)}}
        let target=folder.appendingPathComponent("input.backup")
        let input=try FileHandle(forReadingFrom:source);defer{try? input.close()}
        let fd=target.path.withCString{open($0,O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW|O_CLOEXEC,0o600)}
        guard fd>=0 else{throw storeError("Cannot create private archive input")}
        let output=FileHandle(fileDescriptor:fd,closeOnDealloc:true);defer{try? output.close()}
        var count:Int64=0
        while true {
            let read=try autoreleasepool { ()throws->Int in
                let data=try input.read(upToCount:65536) ?? Data()
                let total=try checkedLongAdd(count,Int64(data.count));guard total<=maximum,total<=Int64(size) else{throw storeError("Selected backup changed or exceeds its limit")}
                if !data.isEmpty {try output.write(contentsOf:data)};count=total;return data.count
            }
            if read==0{break}
        }
        guard count==Int64(size) else{throw storeError("Selected backup was truncated")}
        try output.synchronize();try output.close();success=true;return target
    }
}
