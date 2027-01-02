# Khmer Play: New Year · ល្បែងប្រជាប្រិយខ្មែរ

Fifteen Khmer New Year games across one open 3D village, in English and Khmer. Pick a friend, walk around, climb into the house, step into a circle and play: alone against a bot, passing one phone between friends, or online from separate phones. Every game begins with a short tutorial that says its rules in Khmer, and real Khmer speakers explain eleven of them in more depth. Everything runs in the browser and nothing is stored online.

**Play it: https://nuonvannsonleng.github.io/Khmer-Play-New-Year/**

![The village](docs/evidence/menu-desktop.jpg)

## Run it

Needs Node 20.9 or newer.

```
npm ci
npm run dev        # http://localhost:3210
```

For the production version: `npm run build`, then `npm start`. Set `NEXT_PUBLIC_SITE_URL` before building if the page will be shared, so link previews find their picture.

## Walking around

|             | Computer                            | Phone                  |
| ----------- | ----------------------------------- | ---------------------- |
| Walk        | WASD or arrows, or click the ground | Slide your left thumb  |
| Look        | Drag                                | Slide your right thumb |
| Jump        | Space                               | Jump button            |
| Join a game | Step into its circle, then E        | Step in, then tap Play |
| Dance       | E near the fruit table              | Join the dance         |

Every game has its own place: the green, the pagoda, the school yard, the river beach, the market, the farm and more. **All games** lists the fifteen. **Show me the way** puts a map point on one, with arrows on the ground to follow, and **Take me there now** jumps to it. The small **map** (M) does the same.

**The dance.** You arrive by a round table of fruit with villagers dancing romvong around it. Join in, and walk off whenever you like.

**Coins and the shop.** Every finished game pays coins, and winning pays more. Spend them on hats, kramas, things for your back, trails and furniture, at the stall with the blue sign, with the coin button, or from the menu. Everything is kept on this device; there is no real money. Prices and pay are in `src/shop/goods.ts`.

![The shop](docs/evidence/shop-desktop.jpg)

**The menu.** The game opens with Play, Play online, Character, Shop and Settings. Press the logo to come back to it.

**The house.** Climb the steps. Sit on the stool, bed or hammock, switch the lamp and fan, and press **Arrange the house** to add, move, turn (R) or put away furniture. It is remembered on your device.

**The table for the New Year Devada** stands on the green, with another in the house. Light incense and a speaker tells you what is on it.

**The tutorial.** The first time you start a game, a friend tells you its rules in Khmer with captions in your language, while the game is shown behind. Press **Skip** to go straight in, or **Hear the rules in Khmer** to listen again.

**Smoothness.** Picture detail is on Auto: the game measures your device and lowers detail by itself when it needs to. You can choose Low, Medium or High in settings.

**Listen to real people.** “How to play” is a narrated lesson: a person explains, captions follow in your language, and the game plays behind it.

## The games and their keys

Escape pauses. Every control also has an on-screen button. **Classic** follows one documented way of playing and is the default. **Arcade** keeps version 1, with timers, meters and combos.

| Game (Classic)               | Goal                                                                           | Keyboard                                |
| ---------------------------- | ------------------------------------------------------------------------------ | --------------------------------------- |
| Chol Chhoung ចោលឈូង           | Catch the high throw, then throw back and touch someone                        | A/D move and aim, Space catch and throw |
| Bos Angkunh បោះអង្គញ់          | Two rows of five: knock down the other team's, then count them on their knees  | A/D turn, hold and release Space        |
| Teanh Proat ទាញព្រ័ត្រ          | Wait for the drum, then pull the ribbon over your line                         | Alternate A and D on the beat           |
| Leak Kanseng លាក់កន្សែង        | Leave the scarf behind anybody; find it, chase and beat the walker to the seat | Space drop or look behind, A/D to run   |
| Chab Kon Khlaeng ចាប់កូនខ្លែង   | Guard the last chick, then catch the last chick                                | WASD, Space block or dash               |
| Sdaech Chong ស្ដេចចង់          | Whisper who the other side will send                                           | 1, 2, 3                                 |
| Kouh Traloak គោះត្រឡោក        | Seven slow shell claps, or a race on corded shells                             | Space, or alternate A and D             |
| Lort Antaek លោតអន្ទាក់         | Jump into the ring over low arms; then guard the ring                          | A/D move, Space jump or raise arms      |
| Kham Pekuok ខាំប៉ិគក់            | Bite the jicama on a string, no hands                                          | Space when it swings to your mouth      |
| Ram Kaoey រាំកៅអី              | Dance, then sit when the music stops                                           | Space sit, A/D pace                     |
| Boum Teuk បូមទឹកដាក់ដប          | Carry water in your mouth and fill the bottle                                  | Hold Space, then alternate A and D      |
| Pongrat Kon Kramom ពង្រត់កូនក្រមុំ | Cut between any couple, run round, swap partners                               | Space cut and swap, A/D run             |
| Lout Bav លោតបាវ              | Hop to the line in a sack without falling                                      | Space hop, A/D balance                  |
| Dandeum Sloek ដណ្ដើមស្លឹកឈើ     | Snatch the leaves when your number is called                                   | WASD, Space grab                        |
| Veay Kaom វាយក្អម             | Blindfolded: follow the voices and break the pot                               | WASD, Space hit                         |

Also inside: **King's Challenges** (Sdaech Chong; 2–6 people on one device, up to 20 online) and **Shell Claps to the beat** (Kouh Traloak).

## What is in the repository

| Path                                               | What it holds                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/games/<mode>/rules.ts`, `sim.ts`              | The rules, with no graphics in them. 60 steps a second, seeded, same result every time                                                                                                                                                         |
| `src/games/<mode>/classic.ts`, `race.ts`           | The Classic rules, where they differ enough to need their own file                                                                                                                                                                             |
| `src/village/`, `src/scene/village.ts`             | Walking, collisions, circles, signs and the follow camera                                                                                                                                                                                      |
| `src/games/<mode>/scene.ts`                        | How that game looks: staging, acting, camera                                                                                                                                                                                                   |
| `src/games/core/loop.ts`                           | Turns display frames and key presses into fixed steps                                                                                                                                                                                          |
| `src/scene/`                                       | Characters, pose clips, hand and foot IK, cloth, the courtyard, the director                                                                                                                                                                   |
| `src/shop/`, `src/scene/wear.ts`                   | What the shop sells and what playing pays; the things themselves, made in code                                                                                                                                                                 |
| `src/store/`, `src/audio/`, `src/ui/`, `src/i18n/` | Session and preferences, synthesized sound, interface, the two dictionaries                                                                                                                                                                    |
| `src/tutorial/`, `public/voice/`, `tools/voice/`   | Tutorials and narrated lessons: the words, the recordings and how they were prepared                                                                                                                                                           |
| `tools/`                                           | Generators for every mesh, plus the capture scripts                                                                                                                                                                                            |
| `art/export/`                                      | The four leads as ordinary glTF files with 58 named animation clips each, for Blender and similar tools                                                                                                                                        |
| `tests/`                                           | Rule tests, browser checks and an autopilot that plays full matches with real key presses                                                                                                                                                      |
| `docs/`                                            | [Research](docs/research.md), [rules audit](docs/rules-audit.md), [change log](docs/changes.md), [sound list](docs/sound-manifest.json), [test report and known issues](docs/report.md), [credits](docs/credits.md), [evidence](docs/evidence) |

Characters and village are built by code: change `tools/character.ts` or `tools/world.ts`, then `npm run assets`. `npx tsx tools/bake-clips.ts` rewrites `art/export`.

## Checks

```
npm run typecheck
npm run lint
npm test
npm run smoke                                   # needs the site running
npx tsx tests/browser/play.ts solo              # plays every game; also: local
npx tsx tests/browser/play.ts local sdaech-chong:challenges --party 6
npx tsx tests/browser/crowd.ts 3 all            # three browsers in one room, every game
npx tsx tests/browser/measure.ts                # payload and frame times
npx tsx tools/thumbs.ts public/thumbs           # takes the game pictures again
npx tsx tools/goodshots.ts public/goods         # takes the shop pictures again
npx tsx tools/publish.ts                        # builds the web version and puts it online
```

Browser scripts use the Chrome already installed on the computer. Set `BASE` to test another address. Adding `?debug` to the page address exposes the camera and session in the console.

## Playing with friends

**One device.** "With a friend" passes one phone or computer between two people (up to six in King's Challenges).

**Separate phones.** Press **Play online**, make a room, and send the link or the five-letter code. Up to 20 people walk around the same village. Whoever steps into a circle and presses **Play together** invites everybody, and the match starts when all have answered or when they press **Start**.

- **Everybody in one match:** Bos Angkunh, Teanh Proat, Leak Kanseng (Classic), Kham Pekuok, Ram Kaoey, Boum Teuk, Pongrat, Lout Bav, Dandeum Sloek and King's Challenges.
- **Pairs at the same time, wins added up:** all the others and every Arcade version. With an odd number, one person plays a computer friend.
- If somebody leaves a match of three or more, the computer takes their place.

- The browsers connect directly to each other ([PeerJS](https://peerjs.com), WebRTC). The free PeerJS service only introduces them, and public STUN servers help them find a route. There is no game server and nothing is stored.
- Because the connection is direct, devices in a room can learn each other's internet address, as in a call. Share room codes with people you know.
- Some mobile networks block direct connections. A relay (TURN) server fixes that. Set `NEXT_PUBLIC_RELAY` to a JSON ICE server entry when building if you have one.
- The room lives on the phone of whoever made it, and closes when that page closes.
- Every phone runs the same fixed-step game and only button presses travel. Chol Chhoung, Teanh Proat, Chab Kon Khlaeng and Lort Antaek (Classic) every shell game and six of the seven new games are played at the same moment (the blindfold game goes in turns). The others take turns while friends watch.
