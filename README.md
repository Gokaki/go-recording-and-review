# Go recording and review

An Android prototype that turns successive photographs of a Go board into a saved game for replay and KataGo review. The phone stores original images and game history; a separate computer recognises the board and runs KataGo.

The project began with requests relayed by a teammate from a Go club: save records of games played on physical boards, correct those records and return to particular moves afterwards. We are comparing existing recording methods and planning a portable-camera trial with an ordinary board. The app provides the recording and review workflow for that trial.

<img src="docs/assets/app-preview.png" width="300" alt="Android emulator showing a saved four-move game and a numbered KataGo continuation">

The demonstrated game has four played moves. The numbered stones show a suggested continuation. Controlled JPEG sequences have exercised capture, recognition, recording and analysis together on an Android emulator. The next integration trial connects the proposed portable camera and a physical phone.

## Try the recording logic

With Node.js installed, run from the repository root:

```sh
node tools/run_js_tests.mjs
```

The checks cover legal moves, capture cleanup, unclear observations, interrupted recording, analysis replies, themes and variations. They use constructed board states and retained engine replies. For a smaller starting point, run the [recording example](examples/recording-logic/README.md), which needs Node.js and the included files.

## Prepare a camera integration trial

Follow [desktop setup](docs/backend-setup.md) to install the Python dependencies and supply the recorded model files and a compatible KataGo executable. Run `tools/check_setup.py` in that environment to inspect the prerequisites before starting the services.

Build a test app with the [Android instructions](docs/build-android.md). In its connection settings, enter the complete-JPEG camera address, computer gateway address and connection token. Use [camera integration](docs/camera-interface.md) to check the actual firmware, framing and frame timing. The [photo checker](docs/input-checks.md) inspects a saved JPEG; [troubleshooting](docs/troubleshooting.md) covers startup failures and paused recordings.

## Record and review

| Action | Result |
| --- | --- |
| Start a game | The phone receives and saves complete JPEGs. The computer finds board corners and recognises stones. |
| Play a move | Stable observations of a legal new position add a move to the saved history. An unchanged board leaves the move count unchanged. |
| Select an earlier move | The board and its saved analysis appear together. Incoming moves preserve the position being reviewed. |
| Select A, B or C | Numbered stones show KataGo's proposed continuation. The recorded game stays available through Back to game. |
| End or reopen a game | The saved game and analysis remain available. An interrupted recording reopens paused. |

The screen displays score lead, Black's win-rate history, candidate moves and changes from the preceding position. It supports wood, blue, plum and ivory themes. This repository contains the English source edition; the demonstrated app also supports Chinese and Japanese.

## How a photograph becomes a move

```mermaid
flowchart LR
  C[Camera JPEG] --> P[Phone: save original]
  P --> R[Computer: corners and stones]
  R --> L[App: confirm legal position]
  L --> S[Native SQLite: game and observations]
  L --> K[Computer: KataGo history analysis]
  K --> V[App: replay, variations and trend]
  V --> S
```

Each recognition reply identifies its original image and game. The recorder waits for stable legal positions, including the removal of captured stones, and preserves unclear intersections. Analysis results are associated with the relevant game history, so a late reply cannot replace another position's feedback. See [architecture](docs/architecture.md) for source entry points and storage details.

## Development and next trials

The project is investigating who would benefit from carrying a separate camera and using their phone for other tasks during play. The current prototype uses the phone's foreground app for capture and recording; phone use during a real game is part of the next trial.

By 9 December 2026, we had reviewed six questionnaire responses. Respondents requested easier sharing and review, and some gave the external-camera concept higher suitability ratings than a phone camera. None chose it as their preferred method under the displayed equipment and fee conditions. [Project background](docs/project-background.md) describes the findings, existing alternatives and follow-up questions.

The project lead defined the workflow, compared alternatives, coordinated teammates and AI-assisted development, and reviewed demonstrations and player feedback. A teammate proposed the camera electronics and firmware. AI assistants produced substantial implementation and test code; KataGo, Moku and the other upstream components retain their authorship. [Contributions](docs/contributions.md) describes the decisions and responsibilities.

The English source edition compiles and its selected tests pass. The [validation record](docs/validation.md) covers those checks and the earlier emulator demonstration. Physical-camera integration and a complete game on the target phone remain the next trials. The current screen has no pass control; an unchanged photograph cannot identify a pass.

Model weights are supplied separately. See [third-party terms](THIRD_PARTY.md) for component notices and distribution questions. [Source edition](docs/source-edition.md) records the packaging changes and demonstrated APK identity.
