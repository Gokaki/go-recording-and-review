# Project decisions and contributions

A teammate relayed Go-club requests to retain games, correct records and study them afterwards. The student project lead organised comparisons of phone recorders, dedicated cameras and electronic boards, and discussed the idea with people with startup experience. Those conversations led to questions about who needs records, their current alternatives and willingness to add equipment or cost. The lead also organised questionnaire design and collection; the [current findings](project-background.md) inform further interviews and trials.

When survey collection was difficult, the lead proposed making one prototype for the team's own use while continuing customer research. The initial app was narrowed to starting and ending a game, automatic recording, replay and per-position feedback. Player feedback then informed the presentation of suggested moves, numbered continuations and win-rate changes.

| Contributor | Documented role |
| --- | --- |
| Student project lead | Organised requirements, market comparisons and questionnaires; selected scope and priorities; compared procurement options; coordinated hardware teammates and AI-assisted implementation; requested real engine feedback inside the app; reviewed demonstrations and translated player comments into interface changes. |
| Camera hardware teammate | Proposed the December ESP32 electronics and firmware plan; physical camera assembly and interface confirmation remain pending. |
| Other teammates | Gathered player feedback and contributed to customer research and project discussions. |
| AI-assisted implementation and review | Produced substantial application, adapter, storage, test and earlier CAD work under the lead's requirements; separate checks compared source, runtime replies, saved data and screenshots. |
| Upstream authors | Developed KataGo, Moku/Kaya, OpenCV Zoo and the runtime libraries; their code, models and licences retain their own authorship. |

## Decisions available for technical discussion

- Why the first interface was reduced to a single recording and review screen after direct user feedback.
- Why a photograph, recognised position, confirmed move and engine result have separate identities and storage steps.
- How unknown intersections, capture cleanup, stale replies and interrupted recording affect the saved history.
- What should be tested when moving from controlled JPEG sources to the actual camera and a physical phone.
- How to continue customer research before interpreting a working prototype as market demand.

