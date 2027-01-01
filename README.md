# Khmer Play: New Year · ល្បែងប្រជាប្រិយខ្មែរ

Eight Khmer New Year games in one 3D village courtyard, in English and Khmer. Play alone against a bot, or pass one phone or laptop between friends. Everything runs in the browser; nothing is sent anywhere.

![The hub](docs/evidence/hub-desktop.jpg)

## Run it

Needs Node 20.9 or newer.

```
npm ci
npm run dev        # http://localhost:3210
```

For the production version: `npm run build`, then `npm start`. Set `NEXT_PUBLIC_SITE_URL` before building if the page will be shared, so link previews find their picture.

## The games and their keys

Escape pauses. Every control also has an on-screen button. Chol Chhoung and Bos Angkunh offer a short practice the first time.

| Game                       | Goal                                                   | Keyboard                                                                      | Touch                                                 |
| -------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------- | ----------------------------------------------------- |
| Chol Chhoung ចោលឈូង         | Throw the knotted cloth past the catcher; catch theirs | A/D lane, W/S angle, hold and release Space. Defending: A/D move, Space catch | Drag back on the court and let go, or use the buttons |
| Bos Angkunh បោះអង្គញ់        | Knock down five standing seeds in three flicks         | A/D turn, hold and release Space                                              | Drag back and let go                                  |
| Teanh Proat ទាញព្រ័ត្រ        | Pull the ribbon over your line in 20 seconds           | Alternate A/D on the pulse, Space to surge                                    | Two big pads and Surge                                |
| Leak Kanseng លាក់កន្សែង      | Drop the scarf unseen, then get back to the seat       | Shift tiptoe, Space drop, alternate A/D to sprint                             | Tiptoe, Drop, two sprint pads                         |
| Chab Kon Khlaeng ចាប់កូនខ្លែង | Keep the last chick safe for 30 seconds                | WASD or arrows, Space block                                                   | Stick and Block                                       |
| Sdaech Chong ស្ដេចចង់        | Guess who the other side will send                     | 1, 2, 3                                                                       | Tap a face                                            |
| Kouh Traloak គោះត្រឡោក      | Step on the beat on coconut shells                     | A/D on the beat                                                               | Two pads                                              |
| Lort Antaek លោតអន្ទាក់       | Jump the linked arms 18 times                          | Space                                                                         | Jump, or tap the court                                |

Two variations sit inside their parent game: **King's Challenges** (Sdaech Chong; party prompts and votes for 2–6 people, or a memory game alone) and **Shell Claps** (Kouh Traloak).

## What is in the repository

| Path                                               | What it holds                                                                                                                       |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `src/games/<mode>/rules.ts`, `sim.ts`              | The rules, with no graphics in them. 60 steps a second, seeded, same result every time                                              |
| `src/games/<mode>/scene.ts`                        | How that game looks: staging, acting, camera                                                                                        |
| `src/games/core/loop.ts`                           | Turns display frames and key presses into fixed steps                                                                               |
| `src/scene/`                                       | Characters, pose clips, hand and foot IK, cloth, the courtyard, the director                                                        |
| `src/store/`, `src/audio/`, `src/ui/`, `src/i18n/` | Session and preferences, synthesized sound, interface, the two dictionaries                                                         |
| `tools/`                                           | Generators for every mesh, plus the capture scripts                                                                                 |
| `art/export/`                                      | The four leads as ordinary glTF files with 57 named animation clips each, for Blender and similar tools                             |
| `tests/`                                           | Rule tests, browser checks and an autopilot that plays full matches with real key presses                                           |
| `docs/`                                            | [Research](docs/research.md), [test report and known issues](docs/report.md), [credits](docs/credits.md), [evidence](docs/evidence) |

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
```

Browser scripts use the Chrome already installed on the computer. Set `BASE` to test another address. Adding `?debug` to the page address exposes the camera and session in the console.

## Local play now, online play later

There is no online play. "Pass & play" means one shared device. The rules already take plain command objects and return plain snapshots, so a room server could drive them, but no server, room code or sync exists and the interface does not pretend otherwise.
