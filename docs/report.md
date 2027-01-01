# Test report and known issues

1 January 2027. Windows 11 laptop, RTX 4060, Chrome, production build. Phone sizes were **emulated**. No physical phone, other browser or human playtester has been involved yet.

## Results

| Check                                       | Result                                                                                                                             |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Typecheck, lint, production build           | Pass                                                                                                                               |
| Rule tests (`npm test`)                     | 57 of 57                                                                                                                           |
| Interface and resilience (`npm run smoke`)  | 203 of 203                                                                                                                         |
| Full matches by autopilot, real key presses | All 8 games and both variations, solo and shared, each with replay, pause and confirmed exit. Also King's Challenges with 6 people |
| First playable download                     | 3.75 MB (target: under 8)                                                                                                          |

**What the rule tests cover.** One payout per throw. A seed counts once. Mashing or holding a key cannot win the tug. Suspicion brings the chaser sooner. The hen's position matters. Secret names and votes stay hidden. One verdict per beat. One buffered jump. A throw lands where the closed-form arc says, in still air and wind. Seven games give identical events and scores at 30, 60 and 144 frames a second. Reset clears everything.

**What the smoke run covers.** 360×800, 390×844, 844×390, 768×1024 and 1440×900 in both languages and both themes: no overflow, no target under 44 px, main button above the fold. Escape and focus return, hidden-tab pause with a deliberate resume, mute mid-round, two thumbs at once, cancelled touch, blocked or damaged storage, no sound device, no WebGL, a lost and restored graphics context, reduced motion, and 33 scene changes with no growth in the number of 3D shapes held in memory.

**Frame times** in milliseconds over about two seconds of each game:

|                  | Laptop, 1440×900, high: median / p95 | 390×844, low, processor slowed 4×: median / p95 |
| ---------------- | ------------------------------------ | ----------------------------------------------- |
| Chol Chhoung     | 13.8 / 14.0                          | 7.0 / 14.0                                      |
| Bos Angkunh      | 7.1 / 14.0                           | 6.9 / 13.7                                      |
| Teanh Proat      | 13.8 / 14.0                          | 7.0 / 13.9                                      |
| Leak Kanseng     | 13.8 / 14.0                          | 6.9 / 13.9                                      |
| Chab Kon Khlaeng | 7.1 / 13.9                           | 6.9 / 7.1                                       |
| Sdaech Chong     | 13.7 / 14.0                          | 6.9 / 7.1                                       |
| Kouh Traloak     | 13.7 / 14.0                          | 6.9 / 7.0                                       |
| Lort Antaek      | 7.1 / 13.9                           | 6.9 / 7.1                                       |

The worst single frame was 62 ms, in the first two seconds of Chol Chhoung. In the phone column the game lowered its own detail setting from medium to low during the run. That column slows the processor, not the graphics chip, so it does not predict a real phone.

## Bugs the tests found, now fixed

- Anything a person triggered by pressing a key (jump, block, catch, drop) never reached the animation or sound. Only bots' actions did. The ×4 rhythm badge could not be earned.
- A private handoff could freeze the match.
- The seed-game bot planned its shot in one go and could stall a frame for 200 ms. Now 7 ms at worst.
- When the second player won Bos Angkunh, they celebrated with their back to the camera.
- Tailwind scanned the recordings and models, which used up the computer's memory during a build. It now reads only `src`.
- Each scene change left a few meshes in graphics memory.

## Known issues

1. **Khmer text is an unreviewed draft.** All of it needs a fluent reader, above all the party prompts, tips and the word for "surge". Settings says so too.
2. **No real phone yet.** Heat, graphics speed, audio delay and thumb comfort are unknown. Safari and Firefox are untested.
3. **No real players yet.** Difficulty is tuned against bots and a script. The script, which never misses the pulse, wins Teanh Proat in about 14 seconds. Round times on the cards are design values that the scripted matches roughly agree with.
4. **Screen readers.** Menus, rules, scores and captions are labelled and announced, but the action games still depend on sight or timing. Not tested with an actual screen reader.
5. **Art gaps.** Cloth is skinned or simulated per strand, not full cloth, so wide trousers can crease sharply in deep squats. Distant trees are simple shapes. Bystanders use a lower-detail version of their model, and everyone does on the low setting. The thrower's hand poses are our own reading, since no source describes them closely.
6. **Recordings** are made from page captures at roughly 30 frames a second and have no sound.
7. The shell race has one source we could not open. See [research.md](research.md).

## Evidence

Full matches: [desktop](evidence/playthrough-desktop.webm), [phone size](evidence/playthrough-phone.webm). [Turntable](evidence/turntable.webm). Hub: [desktop](evidence/hub-desktop.jpg), [phone](evidence/hub-phone.jpg), [Khmer at night](evidence/hub-khmer-night.jpg). [Khmer night match](evidence/match-khmer-night-phone.jpg). [Second camera, from behind](evidence/debug-camera.jpg). Every game: `evidence/game-*.jpg`.
