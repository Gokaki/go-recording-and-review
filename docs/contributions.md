# Project decisions and contributions

I lead this student project and am responsible for identifying needs, defining the engineering workflow, designing the interaction, making technical decisions and checking improvements. I organise customer research, decide the initial scope and coordinate development with teammates. AI assistants help me write and check code and work more efficiently. My work includes translating player comments into interface requirements and comparing procurement options for a first camera prototype.

## From player requests to a prototype

A teammate relayed Go-club requests to save physical-game records, correct them and return to particular moves for later study. I organised comparisons of phone recorders, dedicated cameras and electronic boards, then discussed the idea with people with startup experience. Their questions led us to look more closely at players' current methods, when an extra camera would help and what equipment or fees they would accept.

The app reproduces and refines familiar recording and review functions. The proposed portable camera is a way to investigate carrying, setup and phone use during play. Our [six questionnaire responses](project-background.md) contain requests for sharing and review, but no respondent selected the external-camera concept as their preferred method under the shown conditions. The next conversations will ask why some respondents rated it highly and still chose another method.

When questionnaire collection was slow, I proposed building one prototype for the team's own use while continuing the investigation. This gave us a concrete workflow to discuss and a reason to compare components, shipping and assembly requirements.

## Reducing work during recording

The early workflow required the user to identify board corners and confirm recognition results. I asked for automatic board detection and narrowed the first app to Start/End, automatic move recording, previous/next review and feedback for each position. The initial connection dialog stores the camera and computer addresses for later use.

The implementation compares successive recognised positions with the legal game history. Hands and capture cleanup can temporarily make the picture unclear, so it waits for stable observations or pauses when it cannot follow the game. The [recording example](../examples/recording-logic/README.md) lets a reader run those cases with constructed inputs. A real camera trial still needs to establish how often players must intervene.

## Making analysis easier to read

A player reported that the colours were faint, candidate labels were small and the suggested continuation was difficult to follow. I requested larger A/B/C markers and numbered continuation moves. I later asked for selectable colour schemes and a win-rate graph that emphasised individual points with a lighter connecting line.

| Interaction | Implemented response | Where to inspect it |
| --- | --- | --- |
| Choose a suggested move | A candidate opens its numbered continuation on the board. Back to game restores the recorded position. | [Variation generation and checks](../tests/analysis_insights.test.mjs), [screen rendering](../app/src/main/assets/ui/minimal-app.mjs) |
| Compare positions | The screen shows the selected position's score and win rate, alongside the change from the preceding analysed position. | [Position insights](../app/src/main/assets/ui/analysis-insights.mjs), [analysis tests](../tests/analysis_insights.test.mjs) |
| Read the win-rate history | Completed results have visible points; the selected move has a ring and exact value. Missing results remain gaps, and long graphs scroll within the chart. | [Theme and chart geometry](../app/src/main/assets/ui/themes.mjs), [theme tests](../tests/themes.test.mjs) |
| Choose a comfortable appearance | Wood, blue, plum and ivory themes change the board, page, candidate and chart colours together. Letters, move numbers and selection outlines accompany colour. | [Styles](../app/src/main/assets/ui/minimal.css), [theme persistence tests](../tests/themes.test.mjs) |

<img src="assets/saved-game.png" width="280" alt="Saved four-move game with larger A/B/C labels and individual win-rate points"> <img src="assets/app-preview.png" width="280" alt="The same saved game showing a numbered candidate variation">

The screens are retained emulator captures from the demonstrated app. They show the implemented recording and variation views. The original app supports Chinese, Japanese and English; this repository supplies the English source edition. These presentation changes still need feedback from people using the camera and phone through an actual game.

## Checking the connected workflow

I requested a demonstration of at least four played moves, with each move receiving actual KataGo feedback through the app. I reviewed the displayed results and requested further changes to the presentation. I set the demonstration requirements and reviewed the results. AI assistants helped write and run the checks, retaining requests, replies, original-image identities and saved-game comparisons.

The [validation record](validation.md) distinguishes the earlier emulator workflow from source compilation, constructed-state tests and retained engine replies. The public [reply-validation check](../tests/history_response.mjs) exercises accepted and altered replies without loading a model. The software keeps the selected review position when a new move arrives and associates analysis with its game and move history.

## Coordinating the camera trial

I compared procurement routes with attention to components, quantities and shipping, and proposed making the first unit for the team's own use while research continued. A teammate supplied the current camera electronics and firmware plan. The [hardware notes](hardware.md) identify the planned parts; the [camera interface](camera-interface.md) records what must be confirmed before connection.

The existing app requires foreground recording and uses a computer for recognition and KataGo. Testing how the camera changes carrying, preparation and phone use is part of the physical trial. Camera assembly, a full game on the target phone and the agreed distribution terms remain pending.

## Responsibilities

| Contributor | Role |
| --- | --- |
| Me, the student project lead | Needs discovery, engineering workflow, interaction design, technical decisions, product and market comparisons, questionnaires, scope and priorities, procurement comparisons, coordination, checking results and directing improvements. |
| Camera hardware teammate | Current electronics and firmware proposal; physical assembly and interface confirmation are the next stage. |
| Other teammates | Go-playing knowledge, player feedback, customer research and project discussions. |
| AI assistants | Help with writing and checking application, adapter, storage and test code, earlier CAD modelling and documentation, working to my engineering decisions and review. |
| Upstream authors | KataGo, Moku/Kaya, OpenCV Zoo and runtime libraries, with their original authorship and [component terms](../THIRD_PARTY.md). |
