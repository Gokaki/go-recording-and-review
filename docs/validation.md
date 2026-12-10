# Validation and remaining device work

## Checks on this English source edition

The source edition was checked on the preparation Mac with Node.js v24.22.3, Python's standard-library test runner, Android build-tools 35.0.0, platform 35 and a local JDK.

| Check | Actual result and scope |
| --- | --- |
| JavaScript module syntax | The selected minimal-screen module closure parsed successfully. |
| Rules, recorder, analysis queue, theme and insight tests | 33 Node tests passed. They use constructed states, preference mocks and retained engine replies. |
| Retained history reply validation | Existing controlled-game b18 replies were accepted; altered input, model, perspective and final statistics were rejected. |
| Gateway protocol tests | 18 Python tests passed, using real loopback HTTP and a controlled Python engine process. They cover validation, cancellation, incomplete bodies, route/authentication checks and browser request projection. |
| Android compilation and signing | Resource compilation, Java compilation, DEX generation, alignment and signature verification passed for an isolated debug build. This source-edition APK was not installed. |

`VALIDATION.json` records the commands, versions and build identity. Generated logs and APKs are local build output and are excluded from the source manifest.

## Usage checks on 8 December 2026

The combined Python suite passed 64 tests. It checks offline prerequisite discovery, generated JPEGs, build startup, request validation, search-thread forwarding, cancellation and setup advice. The fixtures use package stubs, loopback HTTP and a controlled Python child process. The run used Python 3.15 with Pillow; the backend's recorded Python environment remains as described in [desktop setup](backend-setup.md).

The 33 JavaScript tests and retained-reply validation passed again, and the standalone recording example passed its 7 tests. Android source and assets remained unchanged during these usage improvements. Build checks exercised help, missing tools and output preservation; the earlier compilation result above belongs to the previous source check.

## Repository checks on 10 December 2026

From the release checkout, 71 Python tests, 33 JavaScript tests, retained-reply validation and the 7-test recording example passed. The added gateway checks cover invalid ports and backend URLs, unreadable or invalid token files, bind/save failures and non-ASCII authentication headers. All 15 application modules passed Node's syntax check. The Python fixtures used Python 3.15 with Pillow, loopback HTTP and a controlled engine process; full backend setup still uses the supported environment in the desktop guide.

Android source and assets are unchanged from the previous edition. This review ran no new inference, APK build or device trial. The preview remains the earlier emulator screenshot.

Source review also found that exhausting a game's photo allowance can produce the camera/computer connection warning. Distinguishing that capacity error in the app and checking the pause/recovery message on a device remain follow-up work.

## Existing application evidence

The original prototype was run on an Android API 35 ARM64 emulator. Controlled JPEG sequences passed through HTTP capture, automatic corners, Moku recognition, native SQLite, the app's analysis queue and real desktop KataGo b18. Saved four-move and capture-sequence games supplied per-turn results. Tests covered replay, stale replies, bounded analysis retry, interruption recovery and theme persistence. Source-image identities were retained with those checks.

The screenshot shows four played moves and a numbered KataGo continuation. The original theme build was checked with Android screenshots, saved-data comparisons and a force-stop/reopen cycle.

Earlier storage work checked a 3,390-observation empty-board record. Its timing log contains host-time gaps; continuous camera operation still needs a timed hardware trial.

## Next physical checks

- Assemble and identify the actual December camera parts; verify supply, firmware, endpoint, geometry, timing and disconnection behaviour in [Camera interface](camera-interface.md).
- Install a deliberately signed test build on the target physical phone. Confirm WebView capabilities, permissions, local network routing and memory behaviour while recording.
- Check JPEG freshness and stable-confirmation behaviour using the actual firmware. Repeated byte-identical responses may not satisfy distinct-fingerprint confirmation.
- Record a real complete game with hands, captures, glare and temporary missed views; compare saved moves and pauses against an independent reference. Report exact conditions and errors.
- Review the component terms before distributing a combined application and model package.

iPhone installation needs a separate iOS build and device trial.

