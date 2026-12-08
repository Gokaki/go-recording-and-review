# Camera hardware and integration status

The current hardware plan is a small external camera proposed by the team's camera hardware member. Its purpose is to leave the phone free for recording and reviewing a Go game. The December plan identifies an aitendo 20970 camera baseboard, the original ESP-WROOM-32 module listed as product 15730, an OV2640-F0524A camera listed as product 20977, and a USB-to-TTL programming adapter.

The plan proposes a 5 V supply input and an electronic assembly approximately 40 × 27 mm, probably below 30 mm high. These are planning estimates. The supply input refers to the proposed assembled circuit; the bare module's supply and signal levels require their own specifications and wiring checks. Hardware selection, wiring and firmware are the camera member's responsibility.

The software currently expects a complete single-JPEG HTTP response. Android saves the original image and its identity before the recognition result is used. A local computer performs automatic board-corner detection and stone recognition, and the app checks successive positions against the game history. The app sends legal game histories to a local KataGo service and saves the returned analysis for review. This describes the implemented software path; the December hardware document presents a higher-level camera-to-phone workflow.

Application checks have used controlled HTTP image sources and saved or generated board images. Integration with the proposed camera's actual firmware, power supply, optics and wireless behaviour remains a physical test. The snapshot URL, image dimensions and orientation, JPEG quality, acquisition timing, network mode and behaviour after a disconnection must be confirmed with the camera hardware member.

Earlier mechanical work includes editable camera mounts and enclosures, manufacturing exports and recorded geometric checks. The November white ROCK 3A assembly is a historical design. It does not establish the enclosure fit or completed assembly of the December ESP32 camera. Physical mounting, connector clearances, framing, movement and loaded operation remain to be checked against received parts.

## Responsibilities

The student project lead defined use and appearance requirements, made scope and priority decisions, and organised AI-assisted implementation and cross-review. AI assisted CAD modelling, code generation and recorded checks. The camera hardware member supplied the current electronics and firmware plan. Interface questions and physical test requirements have been documented for coordination.

## Hardware source references

The source is the two-page camera plan received on 1 December 2026 and reconfirmed by the user on 3 December: 402,015 bytes, SHA-256 `23425cad3a1510616abd1aa91392d0632ea1ff59e4e41dd0c1a96c6babd8afa0`. It is retained locally. Its photographs and drawings are not included in this repository candidate.

Component identifiers can be checked on the seller's public pages: [camera baseboard 20970](https://www.aitendo.com/product/20970), [ESP-WROOM-32 listing 15730](https://www.aitendo.com/product/15730), and [OV2640-F0524A listing 20977](https://www.aitendo.com/product/20977). These identify the proposed parts; availability and prices are outside this technical summary.
