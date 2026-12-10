# Player needs and prototype decisions

## Where the requirements came from

A teammate relayed Go-club requests to save records of games played on physical boards, correct those records and return to a selected move for later study. The project lead organised market research into phone recorders, dedicated cameras, electronic boards and review software. These comparisons raised a question for the prototype: when would a separate portable camera make recording easier than the player's current method?

The app reproduces and refines familiar recording and review functions. The camera proposal aims to work with ordinary boards, fit into a player's bag and let players use their phone for other tasks during play. Players' carrying, setup and phone-use requirements are still being investigated. The current Android app stays in the foreground while recording, with recognition and KataGo running on a computer.

## Questionnaire findings

As of 9 December 2026, the reviewed material comprised six responses: three paper questionnaires and three Google Forms responses. The questionnaire presented a phone camera with Baduk Cap, an external-camera concept and a dedicated recorder, with equipment and fee information. The camera concept used a hypothetical JPY 7,120 kit price, the player's own phone and an external power supply; optional AI analysis fees were undecided.

- Sharing records was selected in three responses. Automatic recording, reopening saved games, checking the score, understanding a move and tracking recurring mistakes were each selected in two. This question allowed multiple selections; one response was blank. It asked what respondents wanted added or improved in software.
- Four responses supplied numeric ratings for both methods. Phone-camera / external-camera ratings were 0/4, 0/7, 6/8 and 4/7 on a 0–10 suitability scale. Another respondent could not rate the phone method and rated the camera concept 10; one could rate neither.
- In the preferred-method question, two chose the phone method, one a dedicated recorder, one another method, one needed more information and one declined to answer. None chose the external-camera concept.
- Fitting equipment into a daily bag and reducing stand adjustment were each selected in three responses. Using the phone for other purposes appeared as a choice factor in one response. For total recurring software and service spending, three selected JPY 0/month, two JPY 1–299/month and one declined to answer.

These responses came from a small convenience sample. The contrast between ratings and choices guides the next conversations: ask players to show how they record and share a recent game, what the extra camera would change, and which equipment and price conditions affect their choice. Trials should compare preparation, carrying and reopening a saved game with each player's existing method.

## What feedback changed

The lead is responsible for identifying needs, defining the engineering workflow, designing the interaction and checking improvements. The lead narrowed the first app to Start/End, automatic recording, replay and per-position feedback, and requested automatic board-corner detection. Later player comments about faint colours, small candidate labels and hard-to-follow continuations led to larger A/B/C markers, numbered variations, selectable themes and more visible win-rate points.

The team has demonstrated the software with controlled JPEG sequences and real desktop KataGo analysis on an Android emulator. The portable camera still needs assembly and integration with a physical phone. The next trial will check frame freshness, framing, hands and captures through a complete game, alongside the practical setup and carrying questions. [Contributions](contributions.md) identifies the lead, teammates, AI assistance and upstream components.
