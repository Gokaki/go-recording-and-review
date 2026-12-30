[English](REVIEW.md) · [日本語](REVIEW.ja.md)

# Where a photo becomes a move

The paths below use the annotated line numbers in this ZIP. Both platforms share the same recognition code. The Android and iOS sections show where each phone saves the original before handing it to the shared reader.

## 1. Read an image

Start in [local-board.mjs](local-board.mjs#L730). All short filenames below are in source/app/src/main/assets/ui.

| Lines | What happens |
|---|---|
| local-board.mjs 653–718 | createFrameReader owns the decoded pixel cache. recognizeSaved checks photo identity and dimensions, scales the image to fit 320 × 320, keeps at most two decoded entries and maps the prior corners into working coordinates. |
| local-board.mjs 730–772 | readPixels classifies with the previous grid when available. If support is weak it checks a previous refit or tries a fresh fit. readFrame packages the result. |
| local-board.mjs 772–809 and board-worker.mjs 1–6 | Dispatch work by lane. The worker runs readFrame. The caller can fall back to the main thread. |
| local-board.mjs 16–143 | Fit two families of grid lines and locate the board corners. The projective mapping is in ../vendor/portable/geometry.mjs. |
| local-board.mjs 168–411 | Inspect projected intersections and nearby pixels for evidence about each stone and its background. |
| local-board.mjs 411–542 and 542–637 | Classify the points and check lighting. A value of −1 means unknown, 0 empty, 1 black and 2 white. |
| minimal-app.mjs 796–837 and verify-unchanged.mjs 7–19 | Read the saved image, check its identity and grid, and pass the result to the recorder. A separate second reading can challenge an apparently unchanged board under strict conditions. |

## 2. Save first, recognize later

| Platform and file | Lines | Responsibility |
|---|---|---|
| [ESP32 sketch](CameraDual.ino#L108) | 90–94, 108–159, 390–391 | A different client can receive a recently encoded JPEG under the sharing rules. The cache expires after 450 ms. Otherwise the camera takes a fresh frame. Two similar phone receipt times do not guarantee a common exposure. |
| [Android MainActivity.java](MainActivity.java#L400) | 400–404 | captureLongSaved hands the bytes to the record executor and returns the saved photo metadata. |
| [Android LongNativeStorage.java](LongNativeStorage.java#L160) | 160–170, 60–74 | Check storage limits, install the original in the game directory, and return an ID, URL and digest. |
| [iOS GoViewController.swift](GoViewController.swift#L1039) | 773, 1039–1055 | Forward the web request to the native handler and choose saveLongPhoto for a long game. |
| [iOS NativeRecordStore.swift](NativeRecordStore.swift#L613) | 613–615, 657–678, 754–796 | Serialize the save, validate the image and install the original before handing back its metadata. |
| [minimal-app.mjs](minimal-app.mjs#L639) | 639–668, 742–768 | Journal each request. The live loop explicitly passes 600 to captureBuffer and takes saved photo references from the queue. |
| [capture-buffer.mjs](capture-buffer.mjs#L4) | 4–40 | Keep one native request in flight. After a successful save, enqueue the reference and request another image without waiting for recognition to finish. |

The two decoded images, the 600 queued references and the 600 recent observations serve different purposes. None of those numbers sets the total number of original JPEGs in a game.

## 3. Recover missed moves

| File | Lines | Existing attempt and limit |
|---|---|---|
| game.mjs and minimal-recorder.mjs | 88–96 and 207–226 respectively | Try legal single moves and compare the whole board. Repeated observations help reject noise. A jump of two added stones cannot pass the single-move check. |
| buffered-recorder.mjs | 250–265 | Reject out-of-order receipts, mask possible hand occlusion and keep the latest 600 observations with point-level evidence. |
| buffered-recorder.mjs | 431–453 | Try multiple sequence checks when a single move does not explain the board. |
| sequence-proof.mjs | 7–181, 181–258, 258–305, 305–410 | Check chronological runs, local evidence, sustained placement and stable sequences. At 374–389 a tied onset can require an earlier partial observation. |
| minimal-app.mjs | 857–867, 912–915 | Store timing and confirmation information. If the current decision qualifies, call recoverCachedMoves. |
| idle-replay.mjs | 148–165 | Require a confirmed frame with corners and at least three later observations. Reject intervals over five seconds. Try cachedSequence and cachedTriple first. |
| idle-replay.mjs | 166–198 | Resume from a time cursor. Re-read saved photos in order and verify image identity, grid alignment and the prior position. |
| minimal-app.mjs | 671–740 | Yield when live work is queued. Verify that the proposed sequence extends the same game and unchanged prefix before writing it. Advance the confirmed boundary after a successful commit. |

## 4. Two questions I cannot yet answer

**Which evidence survives a break?** At minimal-app.mjs 778 a failed camera request calls interrupt. At buffered-recorder.mjs 163–168 and 255–257 the live history and cursor are cleared on a network interruption or a long gap. A separate pending-move record can survive. In the existing case at tests/live_buffer.test.mjs 36–52, two observations before and three after the gap produced a ready candidate but the caller still waited. At buffered-recorder.mjs 360–371 the final check also asks for the prior board and a continuous evidence window. Could we preserve enough context without joining unrelated positions?

**Does replay see the same grid?** At idle-replay.mjs 172–183 the reader passes the earlier corners to the callback. At minimal-app.mjs 693 the callback instead supplies undefined to the decoder. It then checks the new grid against the old one. I do not know whether that rejected a useful frame in either game. The first field case had no recorded network interruption at the point where the phones diverged.

The synthetic D4 case in tests/live_buffer.test.mjs (36–52) illustrates the distinction. The candidate has two frames before the break and three afterwards. At the end it is ready for review, while the returned action is still waiting. The recent window contains only the last three frames. Check the first rejected frame in each game to see whether the same condition applied.

A correct final position can still have several legal histories. Please flag any place where we discard useful intermediate evidence or accept an order the photos cannot establish.
