# Go recording logic

A small, runnable part of a student prototype for recording and reviewing physical Go games. Go is the board game; this example is JavaScript.

The full Android prototype receives board photographs, saves originals and records, and displays per-move KataGo feedback. Recognition and KataGo run on a Mac. This repository candidate extracts the rules and observation-to-move logic so that an engineering reader can inspect and run it without a camera or a model download.

## Prototype preview

<img src="assets/app-preview.png" width="420" alt="English Android emulator screen showing a saved four-move game, a numbered engine continuation and per-move win-rate points">

The screen is from an Android API 35 emulator. The saved game was formed from controlled, program-drawn JPEG inputs processed by the actual board recognizer and KataGo b18. It contains four played moves; the additional numbered stones show an engine continuation. This is a retained application result, not a live engine run performed by the logic example below.

## Run the example

Use Node.js from this directory:

```sh
node --test tests/minimal_recorder.test.mjs
```

The checked environment is Node.js v24.22.3. The actual run in this local copy passed 7 tests with no failures. See [test output](test-output.txt), [run details](TEST_RESULT.json) and [source hashes](SOURCE_FILES.json).

## What the code does

`game.mjs` represents board coordinates, setup positions, ordered moves and supported Go rules. `minimal-recorder.mjs` compares observations with that history. It waits for stable evidence of a legal new stone placement, leaves an unchanged board unchanged, and pauses when changes cannot be followed.

The existing tests cover repeated images, short and long occlusions, receipt-time gaps, a preexisting setup, missed moves and capture cleanup. Their inputs are constructed board states. They do not execute image recognition, native storage, Android or KataGo.

```text
app/src/main/assets/ui/game.mjs
app/src/main/assets/ui/minimal-recorder.mjs
tests/minimal_recorder.test.mjs
```

The original relative layout is retained to keep the selected source and tests unchanged.

## Engineering decisions

A photograph gives a position, while a game record needs move order, the next player and rules. During a capture, a player may place the new stone before removing captured stones. The recorder waits for the complete legal result instead of treating that intermediate image as a completed move.

The current full application's single-screen workflow records visible legal placements and reviews the current saved game. It has no user-facing pass entry, arbitrary saved-game list or game export button. Physical-camera integration and full-game trials on a target phone remain to be completed.

## Contributions and sources

The project initiator defined use requirements, compared approaches, organised teammates and AI-assisted implementation, and reviewed results. AI assistants implemented and checked the selected code under separate assignments. A teammate owns the current camera hardware proposal. These files are not presented as independently handwritten by the student.

The complete prototype reuses [Moku](https://github.com/kaya-go/moku) and [KataGo](https://github.com/lightvector/KataGo), including existing pretrained networks. Neither model nor engine is included in this extracted logic example.

The source files and screenshot were copied without changing the original project. This is a local portfolio candidate. Team attribution and release permissions must be confirmed before future publication; no new open-source licence is assigned here.
