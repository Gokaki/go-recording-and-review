[English](CURRENT_CHALLENGES.md) · [日本語](CURRENT_CHALLENGES.ja.md)

# Field observations

See [the annotated path](REVIEW.md) for code locations. The saved image, the pending observation and the accepted move are three separate records.

## What we saw in two games

1. The iPhone went from 15 to 17 visible stones between frames 71 and 72. Its frame 83 matched all 361 values of Android frame 86. Android recorded 20 moves and the iPhone stopped at 15. Android replay used frames 74, 75, 78 and 79. Check which intermediate evidence the iPhone lacked.
2. After move 18 the iPhone logged a network error between frames 109 and 110. Android had a 4.395-second request without the same network marker. Both missed the continuation. Two legal orders led to the same position in Android frame 89. Comparing frame 86 ruled out one under normal alternating play. By frame 129 the board had returned to move 18, then play resumed elsewhere. Treat the removed sequence separately from the final score.

The D4 test reproduces a stall with synthetic observations. Did either game stall at the same check? I would first trace the last confirmed reference, the first rejected observation and the reason for rejection. If two legal histories remain possible, preserve the uncertainty.

