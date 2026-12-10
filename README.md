# Go recording and review

An Android prototype that turns successive photographs of a Go board into a saved game for replay and KataGo review. The phone stores original images and game history; a separate computer recognises the board and runs KataGo.

The project began with requests relayed by a teammate from a Go club: save records of games played on physical boards, correct those records and return to particular moves afterwards. We are comparing existing recording methods and preparing a portable-camera trial with an ordinary board.

## My role

I planned how board photographs, recognised positions, saved moves and analysis would fit together. To reduce interruptions during play, I narrowed the first app to Start/End, automatic recording and replay, with automatic board-corner detection. For review, I chose larger A/B/C markers, numbered continuations and a win-rate graph with visible points. I also compared existing products, organised the questionnaire and compared camera procurement options.

I asked for four played moves, each receiving real KataGo feedback through the app, and reviewed the demonstration before directing further changes. AI helps me write and check code and run checks. Teammates contribute Go-playing experience and the camera electronics plan.

The [project decisions and contributions](docs/contributions.md) explain how I approached setup effort, readable analysis, supplier choices and testing. The [questionnaire findings](docs/project-background.md) guide the next interviews and hardware trial.

<p><img src="docs/assets/saved-game.png" width="300" alt="Wood theme: four saved moves, A/B/C suggestions and per-move win-rate points"> <img src="docs/assets/app-preview.png" width="300" alt="Blue theme: numbered KataGo continuation and Back to game control"></p>

These emulator screens show the same saved four-move game: the wood theme displays the recorded position and candidates; the blue theme displays a proposed continuation. Controlled JPEG sequences have exercised capture, recognition, recording and real desktop KataGo analysis together. Connecting the portable camera and a physical phone is the next integration trial.

## Interaction choices

| Player task or feedback | Choice in the prototype |
| --- | --- |
| Record a physical game with few interruptions | Start/End controls, automatic board-corner detection and stable-move recording after the initial device connection. |
| Understand where a suggestion leads | Larger A/B/C markers; selecting a candidate shows numbered moves, with Back to game to return to the recorded position. |
| See how the evaluation changes | A point for each completed analysis, a ring on the selected move and a lighter connecting line; missing results leave gaps. |
| Review an earlier position while recording continues | Incoming moves preserve the selected review position. |

These choices are implemented; ease of use through a complete physical game still needs a target-phone trial. The [design discussion](docs/contributions.md#making-analysis-easier-to-read) links the visible controls to their source and checks.

## Try the recording logic

With Node.js installed, run from the repository root:

```sh
node tools/run_js_tests.mjs
```

The checks cover legal moves, capture cleanup, unclear observations, interrupted recording, analysis replies, themes and variations. They use constructed board states and retained engine replies. For a smaller starting point, run the [recording example](examples/recording-logic/README.md), which needs Node.js and the included files.

## Prepare a camera integration trial

Follow [desktop setup](docs/backend-setup.md) to install the Python dependencies and supply the recorded model files and a compatible KataGo executable. Run `tools/check_setup.py` in that environment to inspect the prerequisites before starting the services.

Build a test app with the [Android instructions](docs/build-android.md). In its connection settings, enter the complete-JPEG camera address, computer gateway address and connection token. Use [camera integration](docs/camera-interface.md) to check the actual firmware, framing and frame timing. The [photo checker](docs/input-checks.md) inspects a saved JPEG; [troubleshooting](docs/troubleshooting.md) covers startup failures and paused recordings.

## Review a saved game

End a game to keep its history and analysis for replay. Reopening an interrupted recording preserves the game in a paused state.

The screen displays score lead, Black's win-rate history, candidate moves and changes from the preceding position. It supports wood, blue, plum and ivory themes. This repository contains the English source edition; the demonstrated app also supports Chinese and Japanese.

## How a photograph becomes a move

Each recognition reply identifies its original image and game. The recorder waits for stable legal positions, including the removal of captured stones, and preserves unclear intersections. Analysis results are associated with the relevant game history, so a late reply cannot replace another position's feedback. See [architecture](docs/architecture.md) for source entry points and storage details.

## Development and next trials

The project is investigating who would benefit from carrying a separate camera and using their phone for other tasks during play. The current prototype uses the phone's foreground app for capture and recording; phone use during a real game is part of the next trial.

By 9 December 2026, we had reviewed six questionnaire responses. Respondents requested easier sharing and review, and some gave the external-camera concept higher suitability ratings than a phone camera. None chose it as their preferred method under the displayed equipment and fee conditions. [Project background](docs/project-background.md) describes the findings, existing alternatives and follow-up questions.

The English source edition compiles and its selected tests pass. The [validation record](docs/validation.md) covers those checks and the earlier emulator demonstration. Physical-camera integration and a complete game on the target phone remain the next trials. The current screen has no pass control; an unchanged photograph cannot identify a pass.

Model weights are supplied separately. See [third-party terms](THIRD_PARTY.md) for component notices and distribution questions. [Source edition](docs/source-edition.md) records the packaging changes and demonstrated APK identity.
