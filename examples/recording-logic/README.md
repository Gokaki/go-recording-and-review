# Go recording logic

Run the observation-to-move part of an Android Go recorder with Node.js. The example compares successive board states, waits for stable legal changes and keeps the resulting history.

## Run

From this directory:

```sh
node --test tests/minimal_recorder.test.mjs
```

The retained check used Node.js v24.22.3 and passed 7 tests. [Test output](test-output.txt), [run details](TEST_RESULT.json) and [source hashes](SOURCE_FILES.json) describe that run.

The inputs are constructed board states. The tests cover repeated images, occlusion, receipt gaps, a preexisting setup, missed moves and capture cleanup. A player may place a capturing stone before removing the captured stones; the recorder waits for the complete legal result.

## Application preview

<img src="assets/app-preview.png" width="420" alt="Android emulator showing four recorded moves and a numbered KataGo continuation">

This retained Android API 35 screen shows four played moves and a proposed engine continuation. The demonstrated app received controlled JPEGs, recognised the board on a computer, stored moves on the phone and requested real KataGo b18 analysis. The example above runs the recording logic with supplied states.

## Source files

`app/src/main/assets/ui/game.mjs` represents coordinates, positions, ordered moves and rules. `app/src/main/assets/ui/minimal-recorder.mjs` converts stable observations into moves. The source layout matches the full application.

The [full repository](../../README.md) contains the Android and desktop services. Physical-camera and target-phone trials are the next integration work. The current app reviews its latest saved game and has no pass-entry, saved-game-list or export button.

## Contributions

The project lead is responsible for identifying needs, the engineering workflow, interaction design, technical decisions and checking improvements. The lead also compares approaches and coordinates the team. AI assistants help write and check code and improve development efficiency. A teammate proposed the camera hardware. The full prototype uses upstream [Moku](https://github.com/kaya-go/moku) and [KataGo](https://github.com/lightvector/KataGo) models. See [component terms](../../THIRD_PARTY.md) before distribution.
