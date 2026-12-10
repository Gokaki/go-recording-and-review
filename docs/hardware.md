# Camera hardware and integration status

The team's camera hardware member proposed a small external camera to photograph ordinary Go boards while the phone displays the recording and review. The December plan identifies an aitendo 20970 camera baseboard, the original ESP-WROOM-32 module listed as product 15730, an OV2640-F0524A camera listed as product 20977, and a USB-to-TTL programming adapter.

The plan proposes a 5 V supply input and an electronic assembly approximately 40 × 27 mm, probably below 30 mm high. These are planning estimates. The supply input refers to the proposed assembled circuit; the bare module's supply and signal levels require their own specifications and wiring checks. Hardware selection, wiring and firmware are the camera member's responsibility.

The software receives one complete JPEG per HTTP request. Android saves the original image before the computer detects corners and recognises stones. The app checks successive positions against the game history, sends confirmed histories to the local KataGo service and saves the analysis for review. Confirm this JPEG interface with the camera member when preparing the firmware.

Application checks have used controlled HTTP image sources and saved or generated board images. Integration with the proposed camera's actual firmware, power supply, optics and wireless behaviour remains a physical test. The snapshot URL, image dimensions and orientation, JPEG quality, acquisition timing, network mode and behaviour after a disconnection must be confirmed with the camera hardware member.

Earlier mechanical work includes editable mounts and enclosures, manufacturing exports and geometric checks for a November ROCK 3A design. Measure the received ESP32 parts and connector clearances before adapting that CAD. Check framing, movement, power and wireless operation with the assembled camera in its mount.

## Responsibilities

The student project lead is responsible for needs discovery, the engineering workflow, interaction requirements, technical choices and checking improvements. AI helps with CAD modelling, writing and checking code, and recording checks. The camera hardware member supplied the current electronics and firmware plan. Interface questions and physical test requirements have been documented for coordination.

## Hardware source references

The hardware proposal is recorded in a two-page team camera plan received on 1 December 2026 and reconfirmed on 3 December. The plan and its drawings are retained privately.

Check component identifiers on the seller's pages: [camera baseboard 20970](https://www.aitendo.com/product/20970), [ESP-WROOM-32 listing 15730](https://www.aitendo.com/product/15730), and [OV2640-F0524A listing 20977](https://www.aitendo.com/product/20977). Confirm current stock and prices before ordering.
