# Khmer Play: New Year · ល្បែងប្រជាប្រិយខ្មែរ

Eight Khmer New Year games in one 3D village, in English and Khmer. Pick a friend, walk around, step into a circle and play. Alone against a bot, or passing one phone or laptop between friends. Everything runs in the browser; nothing is sent anywhere.

**Play it: https://nuonvannsonleng.github.io/Khmer-Play-New-Year/**

![The village](docs/evidence/hub-join.jpg)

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

**All games** lists the eight and can walk you to one.

## The games and their keys

Escape pauses. Every control also has an on-screen button. **Classic** follows one documented way of playing and is the default. **Arcade** keeps version 1, with timers, meters and combos.

| Game (Classic)             | Goal                                                      | Keyboard                                     |
| -------------------------- | --------------------------------------------------------- | -------------------------------------------- |
| Chol Chhoung ចោលឈូង         | Catch the high throw, then throw back and touch someone   | A/D move and aim, Space catch and throw      |
| Bos Angkunh បោះអង្គញ់        | Side seeds first, the middle one last                     | A/D turn, hold and release Space             |
| Teanh Proat ទាញព្រ័ត្រ        | Wait for the drum, then pull the ribbon over your line    | Alternate A and D on the beat                |
| Leak Kanseng លាក់កន្សែង      | Hide the cloth and get home; sitting, notice it and chase | Shift tiptoe, Space drop or call, A/D to run |
| Chab Kon Khlaeng ចាប់កូនខ្លែង | Guard the last chick, then catch the last chick           | WASD, Space block or dash                    |
| Sdaech Chong ស្ដេចចង់        | Whisper who the other side will send                      | 1, 2, 3                                      |
| Kouh Traloak គោះត្រឡោក      | Seven slow shell claps, or a race on corded shells        | Space, or alternate A and D                  |
| Lort Antaek លោតអន្ទាក់       | Jump into the ring over low arms; then guard the ring     | A/D move, Space jump or raise arms           |

Also inside: **King's Challenges** (Sdaech Chong; 2–6 people) and **Shell Claps to the beat** (Kouh Traloak).

## What is in the repository

| Path                                               | What it holds                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/games/<mode>/rules.ts`, `sim.ts`              | The rules, with no graphics in them. 60 steps a second, seeded, same result every time                                                                                                                                                         |
| `src/games/<mode>/classic.ts`, `race.ts`           | The Classic rules, where they differ enough to need their own file                                                                                                                                                                             |
| `src/village/`, `src/scene/village.ts`             | Walking, collisions, circles, signs and the follow camera                                                                                                                                                                                      |
| `src/games/<mode>/scene.ts`                        | How that game looks: staging, acting, camera                                                                                                                                                                                                   |
| `src/games/core/loop.ts`                           | Turns display frames and key presses into fixed steps                                                                                                                                                                                          |
| `src/scene/`                                       | Characters, pose clips, hand and foot IK, cloth, the courtyard, the director                                                                                                                                                                   |
| `src/store/`, `src/audio/`, `src/ui/`, `src/i18n/` | Session and preferences, synthesized sound, interface, the two dictionaries                                                                                                                                                                    |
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
npx tsx tests/browser/measure.ts                # payload and frame times
npx tsx tools/thumbs.ts public/thumbs           # takes the game pictures again
npx tsx tools/publish.ts                        # builds the web version and puts it online
```

Browser scripts use the Chrome already installed on the computer. Set `BASE` to test another address. Adding `?debug` to the page address exposes the camera and session in the console.

## Playing with friends

**One device.** "With a friend" passes one phone or computer between two people (up to six in King's Challenges).

**Separate phones.** Press **Play online**, make a room, and send the link or the five-letter code. Up to six people walk around the same village. Whoever steps into a circle and presses **Play together** invites the others.

- The browsers connect directly to each other ([PeerJS](https://peerjs.com), WebRTC). The free PeerJS service only introduces them, and public STUN servers help them find a route. There is no game server and nothing is stored.
- Because the connection is direct, devices in a room can learn each other's internet address, as in a call. Share room codes with people you know.
- Some mobile networks block direct connections. A relay (TURN) server fixes that. Set `NEXT_PUBLIC_RELAY` to a JSON ICE server entry when building if you have one.
- The room lives on the phone of whoever made it, and closes when that page closes.
- Every phone runs the same fixed-step game and only button presses travel. Chol Chhoung, Teanh Proat, Chab Kon Khlaeng and Lort Antaek (Classic) and every shell game are played at the same moment. The others take turns while friends watch.
