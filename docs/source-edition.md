# Source edition and demonstrated APK

The demonstrated Android prototype was checked on 7 December 2026. Its APK is retained in local review material. Identity:

| Item | Value |
| --- | --- |
| APK size | 273,647 bytes |
| APK SHA-256 | `96c087a8799d6cd1b5c5cfc82951ad621da31b3552d7dc080344f86d31c9b1e6` |
| DEX SHA-256 | `7398119ec9cabbbbe53672a9d61fcfa1d9717702931c9f4ce9a90a5ec37155f5` |
| Platform evidence | Android API 35 ARM64 emulator |
| Original fixed build-input set | 52 files; source hashes were compared with the retained fixed-source manifest |

This repository is an English source edition derived from those Android inputs and the current desktop adapters. Its independently compiled APK has a different identity and test key. The retained screenshot shows the demonstrated app, which supports Chinese, Japanese and English. The source edition includes English text only.

## Packaging changes

- Keep the minimal-screen runtime and its actual ES-module dependency closure. Omit inactive legacy pages, dictionaries and unused browser recognition assets from the new source package. The original files remain in local review storage.
- Translate the HTML labels and native fixed messages to English; retain element IDs and bridge method signatures. Remove the Chinese and Japanese message dictionaries. Set the remaining insight formatter and fallback to English.
- Point `tools/history_gateway.py` at `backend/acquisition/` within the repository. Preserve the selected backend's relative layout and keep model weights separate.
- Restrict the copied local server to its current analyse, recognise and corner routes. Its obsolete bookmark routes are disabled; use the retained trained configuration as its default configuration path.
- Give the Android build script a new output directory and independent debug key per invocation, unless an existing test keystore is explicitly supplied.
- Adapt the insight tests' text expectations to English. Keep the remaining selected tests and retained controlled-game engine receipt unchanged.
- Add project, configuration and validation documents.
- Keep the upstream hand-model README text and redirect its relative references to the pinned upstream tree. Example media are linked rather than copied.

The selected-source hashes are recorded in `SOURCE_MANIFEST.json`. Full original absolute paths and intermediate versions remain outside the candidate repository in local review material.

## Source selection

The Android tree includes capture and cancellation, original-image storage, legacy and incremental storage support, preferences, and the Java SQLite, archive and restore implementations used by the build.

The desktop source includes the mobile HTTP gateway, history adapter, automatic corner and recognition routes, Moku adapters, hand detection wrappers, OpenCV Zoo Python adapters and recorded model configuration. Start it with the commands in [desktop setup](backend-setup.md). The local server provides the mobile API routes; older browser pages and bookmark modules remain in the original project.

The camera PDF, historical CAD assembly, real questionnaire responses, local credentials, large model weights and private photographs stay outside this candidate. Current hardware status is described in [Hardware](hardware.md).

