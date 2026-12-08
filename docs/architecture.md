# Implementation and data flow

```mermaid
flowchart LR
  Camera[External camera or controlled JPEG source] -->|HTTP JPEG| Native[Android Java: bounded acquisition]
  Native --> Originals[Private original-image files]
  Native -->|JPEG with game ID, photo ID and SHA-256| Gateway[Computer phone gateway]
  Gateway --> Recognition[Computer: automatic corners and Moku recognition]
  Recognition -->|States, corners and source identity| Recorder[WebView: legal-position confirmation]
  Recorder --> SQLite[Native SQLite: core and paged observations]
  Recorder -->|Legal move history| Gateway
  Gateway --> Engine[Computer: KataGo b18]
  Engine -->|Black-perspective analysis| Review[WebView: saved per-turn review]
  Review --> SQLite
```

The current phone stores originals, maintains the game history and presents feedback. Recognition and KataGo run on a separate computer. The proposed ESP32 camera still needs firmware and physical integration testing.

## Code entry points

| Responsibility | Files |
| --- | --- |
| Single-screen interface, recording lifecycle, recovery and analysis retry | `app/src/main/assets/ui/minimal-app.mjs` |
| Stable observations and legal move detection | `ui/minimal-recorder.mjs`, `ui/game.mjs` |
| Analysis queue, prefix identity, model validation and cache | `ui/minimal-analysis.mjs`, `ui/history-analysis.mjs` |
| Candidate variations and per-move explanations | `ui/analysis-insights.mjs` |
| Colours, contrast and long-game trend geometry | `ui/themes.mjs` |
| Native bridge, preferences and file selection | `app/src/main/java/org/gorecord/prototype/MainActivity.java` |
| Network deadlines and cancellation | `CameraRequests.java`, `PhotoRecognitionRequests.java` |
| Originals, capacity and application storage | `LongNativeStorage.java` |
| Transactional core and observation storage | `tools/long_record_store/android/LongRecordStore.java` |
| Streaming archive and restore support | `tools/long_record_store/archive/java/`, `tools/long_record_store/backup/java/` |
| Authenticated phone-facing HTTP API | `tools/phone_gateway.py` |
| Validated KataGo histories and persistent process | `tools/history_gateway.py`, `backend/acquisition/integration_round/katago_session.py` |
| Photo-to-recognition adapter | `tools/photo_recognition_gateway.py` |
| Corner and image-recognition routes | `backend/acquisition/integration_round/local_server.py` |

The abbreviated `ui/` paths in this table are under `app/src/main/assets/`. Java names without a directory are in the same package as MainActivity.

## Identity and failure handling

An original is saved before its recognition result is applied. Game UUID, photo UUID and SHA-256 associate recognition with the actual image. Unknown intersections and unresolved corners retain their status. A stable legal position is needed before a move is appended; several missed moves are not reconstructed from one final photograph.

The native SQLite transaction checks the expected revision. Observations are stored as individual rows and read in bounded pages; the core record has an empty observation array. Analyses identify the game, revision, move prefix, query, engine model and value perspective. A late reply cannot replace feedback for another game or history. Reopening an interrupted recording preserves the record and presents a paused state.

Distinct image fingerprints are part of stable-position confirmation. A real camera that repeatedly serves identical JPEG bytes needs explicit integration testing. An unchanged board alone cannot reveal a pass.

## Interface scope

The current screen provides Start/End, replay, per-position feedback, suggested moves and variations, a win-rate trend and colour themes. Storage and archive APIs also exist in the source, but their presence does not add backup/export buttons to the current single-screen interface. This English source edition retains the original protocols and English UI; its packaging differences are listed in [Source edition](source-edition.md).

