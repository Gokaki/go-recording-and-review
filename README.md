# Go recording and review

A Go recording venture investigating what players need to record, keep and review over-the-board games. Market research and questionnaire work are ongoing alongside software and camera-hardware prototyping.

The demonstrated Android software receives JPEG images, confirms visible legal moves, saves originals and game history, and displays KataGo feedback. Recognition and analysis run on a separate computer; the camera hardware is still being prepared.

<img src="docs/assets/app-preview.png" width="300" alt="Android emulator showing a saved four-move game and a numbered KataGo continuation">

The screenshot shows the demonstrated Android app. Four moves were played in the controlled example; numbered stones show a proposed continuation. This repository includes the actual Android and desktop source as an English edition, along with a smaller model-free example.


## Intended use and a first review session

This venture is investigating whether Go players want a practical way to retain a game played on a physical board and return to important positions afterwards. Market and questionnaire research, and software/hardware prototyping, are ongoing. The repository lets a developer or technical collaborator inspect the existing software demonstration and the interfaces needed for a camera trial. It does not establish demand or a finished camera product.

For a player, the intended journey is to position a camera, start a recording, play, then step through the retained game and inspect suggested continuations. The controlled software demonstration exercises parts of this journey; the camera, mounting, target phone and full-game conditions still need to be tested together.

| Input and action | Software response and retained output | Current evidence |
| --- | --- | --- |
| Configure a complete-JPEG image URL and the local computer gateway | Android requests a frame and saves the original with its image identity | Controlled HTTP sources; proposed camera firmware is pending |
| Start recording and present successive board positions | Recognition runs on the computer; stable legal moves enter the native game record | Controlled image sequences, including captures |
| Select an earlier move | The app presents the saved position and its associated analysis | Emulator demonstration and rule/history checks |
| Select a suggested move | Numbered stones show a possible continuation; the win-rate trend is tied to the selected position | The screenshot above shows four played moves and a proposed continuation |
| Interrupt and reopen a recording | The saved record is recovered and recording is paused for review | Retained emulator force-stop/reopen checks |

A technical reader can follow the package in increasing order of setup effort:

1. Run the model-free recording checks below and open the [small example](examples/recording-logic/README.md). Inspect how observations become legal history before installing models.
2. Read [desktop setup](docs/backend-setup.md) and [Android build](docs/build-android.md). Provide the separate dependencies, models and test signing identity. A successful source build produces a signed APK and build receipts; this English-edition APK has not had a new installed-device run.
3. For an integration trial, configure the JPEG URL, gateway URL and local access token. Use the [camera contract](docs/camera-interface.md) to record actual endpoint, frame geometry, freshness and recovery behavior before interpreting a recording as a complete physical game.

### Why the implementation separates images, moves and analysis

```mermaid
flowchart LR
  C[Controlled JPEG source] --> P[Android: save original image]
  H[Proposed physical camera] -. integration pending .-> P
  P --> R[Computer: corners and stone recognition]
  R --> L[App: stable legal-position confirmation]
  L --> S[Native SQLite: game and observations]
  L --> K[Computer: KataGo history analysis]
  K --> V[App: replay, variations and trend]
  V --> S
```

Saving an original before using recognition keeps a disputed move traceable to the actual image. Legal-position confirmation prevents an unknown intersection from silently becoming an empty point. History and model identities keep late analysis from being attached to another move or game. Bounded observation pages and separate analysis queues make storage and network behavior inspectable without a new camera run for every interface change. These are implementation choices; no measured development-time saving is claimed.

The lead's work was to identify the recording/review need from feedback relayed by teammates, compare approaches, choose the first workflow, coordinate prototyping and review results. Camera electronics and firmware belong to the hardware teammate's plan. The fuller [contribution record](docs/contributions.md) distinguishes this coordination from substantial AI-assisted implementation and upstream model work.

## Try the recording logic

With Node.js installed, run from the repository root:

```sh
node tools/run_js_tests.mjs
```

The selected suite checks legal moves, captures, unknown observations, stale analysis, cache identity, themes and variation replay. It uses constructed inputs and retained engine replies. The [small recording example](examples/recording-logic/README.md) isolates the rule and recorder modules and needs no Android SDK or model files.

## Read the implementation

- [Architecture and source entry points](docs/architecture.md): capture, recognition, legal history, SQLite and per-turn analysis.
- [Android build](docs/build-android.md): command-line SDK build and isolated debug signing.
- [Desktop setup](docs/backend-setup.md): pinned Python dependencies, model identities, local gateway and phone connection.
- [Validation and remaining tests](docs/validation.md): checks on this edition and the demonstrated app's actual scope.
- [Source edition](docs/source-edition.md): differences from the retained, checked APK.
- [Current hardware](docs/hardware.md) and [first camera integration](docs/camera-interface.md).
- [Project decisions and contributions](docs/contributions.md) and [third-party components](THIRD_PARTY.md).

## Project role and current stage

The project lead turned player feedback into requirements, compared alternatives, narrowed the first interface, coordinated teammates and AI-assisted implementation, and reviewed real application results. A teammate proposed the current camera electronics and firmware. Substantial code and earlier CAD were produced with AI assistance; pretrained models are upstream work.

The demonstrated prototype passed controlled Android-emulator image-to-game-to-KataGo checks. The English edition compiles and its selected tests pass. The proposed camera awaits physical integration, and a complete real-game trial on the target phone remains open. There is no pass-entry control in the current single-screen flow; an unchanged board cannot identify a pass.

Large weights, credentials, private research data and hardware drawings stay outside the source package. Local generated builds are ignored. This candidate has not been published; redistribution terms and team permissions are recorded in [Third-party components](THIRD_PARTY.md).
