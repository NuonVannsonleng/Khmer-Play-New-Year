# Test report and known issues

2 January 2027. Windows 11 laptop, Chrome, production build. Phone sizes were **emulated**. The owner tried version 3 on an iPhone 16 Pro Max and an unplugged laptop and found it slow; versions 3.1 to 6 have not been tried on either yet, as far as we know.

## Results, version 6

| Check                                       | Result                                                                                                                                                                                |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Typecheck, lint, production build           | Pass                                                                                                                                                                                  |
| Rule tests (`npm test`)                     | 346 of 346. New: prices, pay, saved purses that are broken or edited, and what friends' phones send                                                                                   |
| Interface checks (`npm run smoke`)          | All pass. New: try on, buy, reload, take off and furnish, on four screen shapes. One tutorial check failed once while the computer was busy with other tests and passed when repeated |
| Alone at computer size, shared at 440×956   | All 26 games and versions finished and paid coins, both ways                                                                                                                          |
| Online, three separate browsers in one room | All 26 finished, and everybody in a match agreed on the result                                                                                                                        |
| Online session                              | Pass. New: a bought hat is seen on the other screens, in the village and in the match                                                                                                 |

**Speed.** The village takes 11.9 ms a frame at 1920×1080 on the built-in Intel graphics. With 19 friends in one place it takes 19.4 ms, and 19.6 ms when all of them wear four things from the shop. At Auto the game lowers detail when frames get slow.

**New known issues**

1. Prices and pay are our guess. Nobody has played long enough to say if they feel right.
2. The purse is an ordinary saved value in the browser. Anybody who knows how can change their own; it gives no advantage in a game.
3. Hair moves on its own and can poke through a hat or a kite for a moment.

## Results, version 5

| Check                                       | Result                                                                                                   |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Typecheck, lint, production build           | Pass                                                                                                     |
| Rule tests (`npm test`)                     | 337 of 337. New: places are not in rows, paths are clear, and every game can be reached by its map point |
| Interface checks (`npm run smoke`)          | All pass, after teaching two checks about the new menu and dancers                                       |
| Alone at computer size, shared at 440×956   | All 26 games and versions finished, both ways                                                            |
| Online, three separate browsers in one room | All 26 finished, and everybody in a match agreed on the result                                           |
| Online session: joins, drops, reload, leave | Pass. New: a friend who joins the dance is seen in the same place on the other screens                   |

**Speed.** The village takes 11.2 ms a frame at 1920×1080 on the built-in Intel graphics with the dancers in view. Sixty frames a second needs 16.7 ms or less. The seven dancers and fuller distant buildings add to the first download.

**Found and fixed in version 5**

- Light copies of buildings had lost flat boards: houses without roofs or walls, bridges without decks. Phones showed them everywhere.
- Positions of friends were cut off 40 m from the green.
- With a phone held sideways, the map point card covered buttons and the second row of characters was hidden.

**New known issues**

1. The romvong follows written descriptions. Nobody who dances it has checked the steps, the direction or the drum.
2. Dancers keep step by each device's own clock. A device whose clock is wrong shows its dancers at another point of the circle.

## Results, version 4

| Check                                        | Result                                                                        |
| -------------------------------------------- | ----------------------------------------------------------------------------- |
| Typecheck, lint, production build            | Pass                                                                          |
| Rule tests (`npm test`)                      | 333 of 333, with up to 20 pretend phones in one match                         |
| Interface checks (`npm run smoke`)           | 354 of 354, after correcting one check that counted too early                 |
| Online, three separate browsers in one room  | All 26 games and versions finished, everybody in a match agrees on the result |
| A friend leaves in the middle                | The computer takes the place and the others finish                            |
| Dropped connection, reload, closing the room | Pass                                                                          |
| Alone and shared, real key presses           | All 26 finished, both ways                                                    |

**Speed with a full room.** At 1920×1080 on the built-in Intel graphics, five games took 12.3 to 13.3 ms a frame with 2 people and 11.9 to 13.5 ms with 20. Sixty frames a second needs 16.7 ms or less.

**The rule voice.** The nine new lines were misheard by 0 to 2% of letters, except the last Bos Angkunh line (11%).

**Found and fixed in version 4**

- Two friends with the same name could not be told apart. The second is now called "Dara 2".
- Passing a turn on in the same moment it was taken could freeze an online match.
- King's Challenges waited for ever when somebody left.

**New known issues**

1. Twenty people were only tried as pretend phones inside one program, and three as separate browsers on one computer. Nobody has tried a big room on real phones and real networks.
2. The room lives on the phone of whoever made it. It closes when that page closes, and that phone sends to everybody, so the best connection should be the host.
3. Everybody in a room needs the same version. Reload the page after an update.

## Results, version 3.1

| Check                                             | Result                                                                                     |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Typecheck, lint, production build                 | Pass                                                                                       |
| Rule tests (`npm test`)                           | 307 of 307                                                                                 |
| Interface checks (`npm run smoke`)                | 354 of 354, including all 26 tutorials on two small screens                                |
| Alone, laptop size, real key presses              | All 26 games and versions finished                                                         |
| Shared, iPhone 16 Pro Max size, in Khmer at night | All 26 finished                                                                            |
| Online, two separate browsers                     | Chol Chhoung, Kham Pekuok and Ram Kaoey agree; two new friends each get the tutorial first |
| First playable download                           | 3.04 MB (version 3: 5.65 MB)                                                               |

**Why it was slow.** Chrome on this laptop draws with the built-in Intel graphics, not the RTX card, so it is a fair stand-in for a weak device. The village took 27 ms a frame at 1920×1080 and drew 2.35 million triangles.

| Cost of one frame, no frame limit    | Before       | Now, automatic (Medium) | Now, High |
| ------------------------------------ | ------------ | ----------------------- | --------- |
| Village, 1920×1080                   | 27 ms        | 9.6 ms                  | 14.5 ms   |
| Village, iPhone 16 Pro Max size      | not measured | 7.8 ms                  |           |
| Five games, first seconds, 1920×1080 | not measured | 11 to 15 ms             |           |

Sixty frames a second needs 16.7 ms or less. In normal running, every game has a median of 7 ms at laptop size. With the processor slowed four times the medians are 7 to 14 ms, and the worst single frame was 76 ms, in the village.

**The rule voice.** 75 lines by a computer voice. A Khmer speech recogniser misheard 4% of the letters on average, against 5% for six of our real recordings. The two lines about the jicama are the least clear (16% and 23%).

**Found and fixed in version 3.1**

- A tap before the first picture was drawn could send your friend to a place that does not exist.
- The tutorial was too tall for small phones held sideways.

**New known issues**

1. An iPhone in Low Power Mode limits Safari to 30 frames a second. No web page can change that.
2. Nobody who speaks Khmer has listened to the rule voice yet.

## Results, version 3

| Check                                      | Result                                                                                               |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Typecheck, lint, production build          | Pass                                                                                                 |
| Rule tests (`npm test`)                    | 299 of 299                                                                                           |
| Interface checks (`npm run smoke`)         | All pass. One check pressed the wrong button after the map was added; it was corrected and run again |
| Alone, laptop size, real key presses       | All 26 games and versions finished                                                                   |
| Shared, phone size, in Khmer               | The seven new games and Chol Chhoung finished                                                        |
| Online, two separate browsers, same result | The seven new games, Chol Chhoung, and Arcade Bos, Leak, Chab, Sdaech and Kouh                       |
| The house                                  | Climb in, sit, lamp, add a stool, kept after saving: pass                                            |
| Lessons                                    | Recordings play to the end; the offering table's story stops when you walk away                      |
| Voice files                                | 67 files, even loudness (2 dB apart), no clipping, no long gaps. Measured, **not listened to**       |
| First playable download                    | 5.65 MB (version 2: 4.96 MB; target: under 8). Voices load only when played                          |

**Frame times.** On the laptop (1440×900, high) every game has a median of 7 to 14 ms; 95 of 100 frames take 21 ms or less. At 390×844 on the low setting with the processor slowed four times, games have a median of 7 to 14 ms and the village 14 ms. The slowest single frames come just after the village loads: 118 ms and 235 ms. In the games the slowest was 42 ms. A real phone may differ.

**Found and fixed in version 3**

- Online, the chair dance and the leaf game never ended if both friends stopped playing. Now they do, and a rule test watches for it.
- After standing up with E, your friend stayed in the sitting pose.
- The offering table's story kept talking after you walked away.

**New known issues**

1. Four games have no recorded explanation: Kham Pekuok, Boum Teuk, Pongrat and Lout Bav. Their lesson opens with a spoken New Year line, then written steps.
2. The narration is Khmer only. The English captions are our own translation and need a check.
3. Nobody who speaks Khmer has listened to the finished lessons yet.
4. The narrators describe Sdaech Chong and Dandeum Sloek a little differently from our versions. See [rules-audit.md](rules-audit.md).

## Results, version 2

| Check                                    | Result                                           |
| ---------------------------------------- | ------------------------------------------------ |
| Typecheck, lint, production build        | Pass                                             |
| Rule tests (`npm test`)                  | 123 of 123                                       |
| Layouts, both languages and themes       | 270 of 270                                       |
| Controls, sound and resilience           | Pass, including 5 no-3D and lost-graphics checks |
| Full matches by script, real key presses | Every game and every version, solo and shared    |
| First playable download                  | 4.96 MB (version 1: 3.75 MB; target: under 8)    |

**How the matches were run.** Most ran at three times normal speed, solo at laptop size and shared Classic at phone size in Khmer. Each walks to the circle, joins from the card and plays to the result. The recordings below run at normal speed. King's Challenges was also played by six people: 12 turns and 72 hand-overs.

**What the rule tests cover.** Everything from version 1, plus the Classic rules, walking and collisions, and that control only changes hands through the "pass it on" screen.

**What the browser checks cover.** 360×800, 390×844, 844×390, 768×1024, 1280×620 and 1440×900: no overflow, no target under 44 px, game buttons at least 76 px on phone sizes, main button in view. Walking by keys and by thumb. Hidden-tab pause, mute, two thumbs at once, cancelled touch, damaged storage, no sound device, no WebGL, a lost graphics context, reduced motion and repeated scene changes.

**How often the script beats the bot.** Small samples of 8 to 24 matches, so read them loosely.

| Classic          | Relaxed | Lively | Fierce |
| ---------------- | ------- | ------ | ------ |
| Chol Chhoung     | 100%    | 100%   | 50%    |
| Bos Angkunh      | 75%     | 75%    | 25%    |
| Teanh Proat      | 100%    | 100%   | 38%    |
| Leak Kanseng     | 100%    | 100%   | 75%    |
| Chab Kon Khlaeng | 100%    | 88%    | 100%   |
| Kouh Traloak     | 100%    | 83%    | 8%     |
| Lort Antaek      | 100%    | 88%    | 88%    |

**Frame times** in milliseconds over about two seconds of each:

|                        | Laptop, 1440×900, high: median / p95 | 390×844, low, processor slowed 4×: median / p95 |
| ---------------------- | ------------------------------------ | ----------------------------------------------- |
| Walking in the village | 13.8 / 14.1                          | 13.8 / 20.9                                     |
| Chol Chhoung           | 13.8 / 14.0                          | 7.0 / 13.9                                      |
| Bos Angkunh            | 7.1 / 14.0                           | 6.9 / 13.9                                      |
| Teanh Proat            | 13.8 / 14.0                          | 7.0 / 13.9                                      |
| Leak Kanseng           | 13.8 / 14.0                          | 7.0 / 13.9                                      |
| Chab Kon Khlaeng       | 7.2 / 14.0                           | 6.9 / 7.1                                       |
| Sdaech Chong           | 13.7 / 14.0                          | 6.9 / 7.1                                       |
| Kouh Traloak           | 7.1 / 14.0                           | 6.9 / 7.1                                       |
| Lort Antaek            | 13.7 / 14.0                          | 6.9 / 13.9                                      |

The worst frames are in the village, just after it loads: 111 ms on the laptop and 277 ms with the slowed processor. In the games the worst was 21 ms. Slowing the processor does not slow the graphics chip, so the second column does not predict a real phone.

## Bugs the tests found, now fixed

- Anything a person triggered by pressing a key (jump, block, catch, drop) never reached the animation or sound. Only bots' actions did. The ×4 rhythm badge could not be earned.
- A private handoff could freeze the match.
- The seed-game bot planned its shot in one go and could stall a frame for 200 ms. Now 7 ms at worst.
- When the second player won Bos Angkunh, they celebrated with their back to the camera.
- Tailwind scanned the recordings and models, which used up the computer's memory during a build. It now reads only `src`.
- Each scene change left a few meshes in graphics memory.
- Version 2: two people sharing could both be given control at once in Chol Chhoung. Friends opposite now dodge by themselves until the device is passed.
- Version 2: on phones, the gate ribbons hung in front of the camera on the first screen.
- Version 2: a seed row could be replayed forever when both sides kept missing; an idle jumper could stall the ring game.
- Version 2: the seed game's buttons ran off the side of narrow phones.

## Known issues

1. **Khmer text is an unreviewed draft.** All of it needs a fluent reader, above all the party prompts, tips and the word for "surge". Settings says so too.
2. **No real phone yet.** Heat, graphics speed, audio delay and thumb comfort are unknown. Safari and Firefox are untested.
3. **No real players yet.** Difficulty is tuned against bots and a script. Chab Kon Khlaeng and Lort Antaek may still be easy on Fierce. Round times on the cards are design values that the scripted matches roughly agree with.
4. **Screen readers.** Menus, rules, scores and captions are labelled and announced, but the action games still depend on sight or timing. Not tested with an actual screen reader.
5. **Art gaps.** Cloth is skinned or simulated per strand, not full cloth, so wide trousers can crease sharply in deep squats. Distant trees are simple shapes. Bystanders use a lower-detail version of their model, and everyone does on the low setting. The thrower's hand poses are our own reading, since no source describes them closely.
6. **Recordings** are made from page captures at roughly 30 frames a second, with the game's own sound.
7. The shell race has one source we could not open. See [research.md](research.md).
8. **Calls during play** are still wordless sounds with captions. Only the lessons and the offering table use recorded voices.
9. **Lort Antaek** has the thinnest evidence of the eight. Who jumps next is one reading.

## Evidence

Full matches with sound: [desktop](evidence/playthrough-desktop.webm), [phone size](evidence/playthrough-phone.webm). Version 1 to version 2: [old hub](evidence/before-hub-desktop.jpg), [new village](evidence/hub-join.jpg); [old phone hub](evidence/before-hub-phone.jpg), [new phone village](evidence/hub-phone.jpg); [old match](evidence/before-match.jpg), [new match](evidence/game-chol-chhoung.jpg). [First visit](evidence/hub-first-visit.jpg), [all games](evidence/hub-games.jpg), [steps before a game](evidence/setup-phone.jpg), [Khmer at night](evidence/hub-khmer-night.jpg). Every game: `evidence/game-*.jpg`. Characters: [turntable](evidence/turntable.webm).
