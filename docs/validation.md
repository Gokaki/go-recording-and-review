# Validation and remaining device work

## Checks on this English source edition

The source edition was checked on the preparation Mac with Node.js v24.22.3, Python's standard-library test runner, Android build-tools 35.0.0, platform 35 and a local JDK.

| Check | Actual result and scope |
| --- | --- |
| JavaScript module syntax | The selected minimal-screen module closure parsed successfully. |
| Rules, recorder, analysis queue, theme and insight tests | 33 Node tests passed. They use constructed states, preference mocks and retained engine replies. |
| Retained history reply validation | Existing controlled-game b18 receipts were accepted; altered input, model, perspective and final statistics were rejected. No new engine inference was performed by this test. |
| Gateway protocol tests | 18 Python tests passed, using real loopback HTTP and a controlled Python engine process. They cover validation, cancellation, incomplete bodies, route/authentication checks and browser request projection. |
| Android compilation and signing | Resource compilation, Java compilation, DEX generation, alignment and signature verification passed for an isolated debug build. This source-edition APK was not installed. |

`VALIDATION.json` records the final commands, versions, exit status and build identity. Generated logs and APKs are local build output and are excluded from the candidate's selected-source manifest.

## Existing application evidence

The original prototype was run on an Android API 35 ARM64 emulator. A controlled JPEG source passed through actual HTTP capture, automatic corners, Moku recognition, native SQLite, the app's analysis queue and real desktop KataGo b18. Saved four-move and capture-sequence games supplied per-turn results. Tests covered replay, stale replies, bounded analysis retry, interruption recovery and theme persistence. These were generated or controlled image sequences, with source identities retained locally; they are not a field accuracy study on human games.

The representative screenshot shows four played moves. The numbered stones in a displayed continuation are KataGo's proposed variation, not additional played moves. The original theme build was checked with actual Android screenshots, preserved saved data and a force-stop/reopen cycle.

Earlier storage work included a 3,390-observation empty-board record and complete data checks. Its timing log contains host-time gaps, so it is not described as uninterrupted 90-minute camera operation. The current small tests do not repeat that run.

## Next physical checks

- Assemble and identify the actual December camera parts; verify supply, firmware, endpoint, geometry, timing and disconnection behaviour in [Camera interface](camera-interface.md).
- Install a deliberately signed test build on the target physical phone. Confirm WebView capabilities, permissions, local network routing and memory behaviour while recording.
- Check JPEG freshness and stable-confirmation behaviour using the actual firmware. Repeated byte-identical responses may not satisfy distinct-fingerprint confirmation.
- Record a real complete game with hands, captures, glare and temporary missed views; compare saved moves and pauses against an independent reference. Report exact conditions and errors.
- Confirm rights for each proposed public asset and the combined source distribution before publication. Model files and team-supplied hardware drawings are not bundled here.

The Android emulator and desktop checks do not establish an assembled-camera or iPhone test.

