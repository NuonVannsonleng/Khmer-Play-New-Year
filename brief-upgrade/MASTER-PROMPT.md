# Khmer Play: New Year · ល្បែងប្រជាប្រិយខ្មែរ
## Master prompt for the existing 3D game

**Read order** — First complete the blind pass in [01-INDEPENDENT-RESEARCH.md](01-INDEPENDENT-RESEARCH.md). Then compare that file’s findings with this brief and the actual repository before changing rules.

You are the lead game designer and developer responsible for improving the existing **Khmer Play: New Year** browser game. Work directly in the current repository. Implement the redesign, correct the game logic, create original sound effects, animate the characters, playtest, fix defects and deliver a working build. Continue past the design proposal.

**The experience to aim for** — A player opens the game and sees a friend in the courtyard toss a tied krama. Another friend catches it and immediately prepares a return. The player can tell what to do from that short exchange, choose a game in either language and start playing within two actions. Each mini-game should still be recognizable with the UI hidden and understandable with the audio muted.

### 1. Establish what is actually running

- Run the current app. Locate its setup instructions, dependencies, GLB files, animation clips, cameras, audio, game state, dictionary, saves, input handlers and scoring. Preserve working functionality, user changes and existing data. Keep the current Next.js, TypeScript, Tailwind and real-time 3D architecture where present. Reuse good models and scenes. Avoid a speculative rewrite.
- Use the two original hub screenshots if available, otherwise capture the running game as the baseline. If available, inspect the earlier Khmer Play 3D package for the cast and village references. This brief takes precedence over earlier arcade assumptions. The screenshots show the selector, so play each mode before drawing conclusions about its behavior.
- Capture the current hub, lobby, tutorial, live play, pause, settings, handoff and results on desktop and phone. Play both sides of each relevant mode. Record what actually happens when someone succeeds, misses, ties, pauses or resumes. Identify every discrepancy between the code, the displayed rules, the bot and the chosen source.
- Keep a short change log in the project. For each issue record observed behavior, intended behavior, relevant file, source or design reason, and a repeatable acceptance test. If the repository is missing, request access to it. Screenshots alone cannot establish that a mechanic works.

### 2. Establish the rules before polishing the animations

Research in Khmer and English. Read the source pages linked in section 8. Search each exact Khmer game name with របៀបលេង, ល្បែងប្រជាប្រិយខ្មែរ and ចូលឆ្នាំខ្មែរ. Seek Cambodian cultural publications, the Buddhist Institute’s folk-game material where available, Khmer-language reporting and clearly attributed footage of real play. For disputed rules seek two independent accounts. Check whether websites repeat the same underlying text. A video is particularly useful for hand positions, formation, when people react and how a turn ends. Record its timestamp only if you watched it.

In `docs/rules-audit.md`, document each game’s formation, props, start signal, legal actions, turn transfer, victory or loss, regional differences, current implementation, corrections, remaining uncertainty and source URLs. Verify the Khmer names with a fluent Cambodian reviewer if available. Distinguish confirmed observations, local variations and design choices. Never invent a source or call an unreviewed rule official.

**Use one internally consistent version per match.** Default to a documented form of play under “Classic”. Include a short local-variation note where appropriate. Timers, artificial wind, multipliers, super moves, lives, simplified team sizes, scoring and controls are digital adaptations wherever unsupported by the chosen account. Put substantive changes under “Arcade” and label them clearly. Do not add empty variant switches. Use inclusive teams and friendly reactions instead of physical forfeits. Describe those substitutions accurately. Keep the existing arcade options accessible.

Create one versioned rules configuration per game and variant. Drive simulations, bots, tutorial demonstrations, bilingual copy, HUD and tests from the same decisions. Save records separately by variant. Preserve legacy scores under their original rules. Avoid mixing incompatible scores.

#### 01 · Chol Chhoung / ចោលឈូង

- **Play.** Stage two facing lines. A participant throws the tied scarf high by its tail. A successful catcher earns the aimed return toward the opposite line. Distinguish a dropped high toss, a clean catch, a missed return and a valid body tag. Choose and document the next thrower after each outcome. Published descriptions differ on when the group sings, dances or resets. Use one version consistently. [1, 2]
- **Controls and animation.** Let the player move into the catch lane, time the catch, then aim and release the return. On a shared device freeze before a role change. Use a crouch, planted step, hip rotation, wrist release, airborne trailing cloth and elbow compression on reception. Keep the player's waist sash separate from the prop.
- **Test.** A missed opening catch never grants an aimed return. A hand catch cannot simultaneously score a torso hit. Verify that player and bot use identical catch windows.

#### 02 · Bos Angkunh / បោះអង្គញ់

- **Play.** The thrown seeds are distinct from planted targets. Use flat brown angkunh seeds standing in small earth depressions. For the documented center-last variant, place three or five targets in a shallow V with the central seed forward. Clear the sides before the center. Knocking down the center first loses the round in this version. Verify the chosen rule for an early center after a partial clear, a simultaneous collision and a miss. State how ambiguous ties are resolved digitally. [1, 3]
- **Controls and animation.** Aim, set strength and throw with a low arc. Show fingertip release, edge strikes, seed rotation, tipping and dust. Make the protected center identifiable by position and a subtle ground mark. Use a three-seed practice demonstration. Reserve free scattering and combo bonuses for Arcade.
- **Test.** Compare center first, center last, miss, double contact and a seed wobbling back upright. A prohibited hit must never be rewarded by a combo. Show the reason for a loss.

#### 03 · Teanh Proat / ទាញព្រ័ត្រ

- **Play.** Two teams brace on one continuous rope. Show the agreed boundary, the start signal and the exact reference point that must cross the boundary. Verify the chosen win condition with a Cambodian account. A fixed timer, stamina meter and surge are optional arcade adaptations. [1, 4]
- **Controls and animation.** A coordinated pulse or accessible hold input makes the team lean and pull together. Show weight on the heels, hands gripping the rope, a lag down the line and a recovery step under strain. Keep the midpoint visible. Use matched opponent conditions for local turns.
- **Test.** Ignore input before the start and held-key repeats. The visible crossing and awarded result occur on the same simulation step, including at low frame rates.

#### 04 · Leak Kanseng / លាក់កន្សែង

- **Play.** Seat the circle facing inward. One person walks around the outside, discreetly leaves the cloth behind a sitter and continues. If unnoticed, the walker can complete the lap and reclaim it. In the chase version, a sitter who discovers it takes the cloth and pursues the walker, who tries to sit in the open place. Some accounts restrict looking or reaching behind. Keep the default consistent with the chosen version. Do not merge incompatible chase targets or teach unrestricted looking as universal. [1, 5]
- **Controls and animation.** Control pace and the moment of release. Animate a concealed hand, small shoulder turn, dropped cloth, discovery, rising to run and settling into the seat. Give the player an honest way to anticipate detection. Avoid an alert icon that discloses a hidden choice to the next player.
- **Test.** Run unnoticed recovery, discovery and escape, discovery and tag. The original sitter cannot still occupy the seat during a chase. Transfer the next turn once.

#### 05 · Chab Kon Khlaeng / ចាប់កូនខ្លែង

- **Play.** Human players take the roles of mother hen, pursuing Khlaeng and linked chicks. Followers hold the waist of the person ahead. The leader shields the line. Use the last-chick version and say whether a tag ends a short round or removes a follower before continuing. Keep the local role name where English bird translations vary. [1, 6]
- **Controls and animation.** Steer and pivot the leader, using a short defensive step to close a gap. The attacker feints, commits and recovers. Use constrained following, planted sidesteps and hand targets on the waist ahead. Keep the tail visible. Avoid stretching limbs or followers sliding through one another.
- **Test.** The attacker cannot win by touching the leader, passing through the line or tagging a middle follower. Confirm all reachable paths on small screens.

#### 06 · Sdaech Chong / ស្ដេចចង់

- **Play.** A seated King receives a whispered choice from one side. Someone from the other side steps forward independently. The King announces whether the name matches. Exchange roles. Preserve the concealed prediction as the main game. Put decrees, timed dares and voting inside an explicitly separate “King’s Challenges” party mode. [1, 7]
- **Controls and animation.** Pick privately, hide the selection, pass the device, then choose who steps forward. The King leans in, listens, looks between groups and reveals the result. Use a short celebration in place of a physical forfeit. Solo uses an independently committed bot choice.
- **Test.** Neither side can learn the choice from the camera, sound, highlighted control, screen-reader output, Back action or language switch. Both roles get an equal number of turns.

#### 07 · Kouh Traloak / គោះត្រឡោក

- **Resolve the naming conflict.** Sources describe two distinct activities. IntoCambodia describes a handheld sequence associated particularly with weddings. AKP uses the name for racing on corded coconut shells. Do not combine the two props or assert one national rule. Provisionally feature “Shell Claps” and keep “Shell Race” separately selectable. Verify the preferred local titles and occasion with Cambodian players. If unresolved, describe both activities plainly in Help and identify the festival adaptation. [1, 8]
- **Shell Claps.** One shell in each hand. Demonstrate contacts overhead, in front, under the right arm, under the left arm, under the right leg, under the left leg and behind the back. Repeat in order. Use the performer's right and left. Give the player a deliberate beat to match each pose. Pose timing scores are digital. Use a front three-quarter view that makes contact legible.
- **Shell Race.** Feet stand on two halves. Cords connect the shells to the hands. Alternate matching hand tension and foot lift to advance. Show a finish line. Keep balance, speed and footfalls separate from clap accuracy.
- **Test.** Verify seven distinct contact poses, seven correctly timed sounds and no eighth phantom strike at loop boundaries. Verify no floating shells, crossed cords or hand claps during the race.

#### 08 · Lort Antaek / លោតអន្ទាក់

- **Play.** The seated group holds hands in a circle. Outside players move around it looking for an opening to jump inside. The seated group can lift joined arms to intercept a jumper’s legs. A touch and a clear entry have different outcomes. Include the appropriate role exchange. Keep an endless repeating obstacle course under Arcade. [9]
- **Controls and animation.** Choose a gap and time a jump. Offer a turn controlling when the seated pair raises its arms. Frame the ring first, then the active pair, feet and landing area. Show a believable bend, push, airborne tuck and bent-knee landing. Use limited input buffering without reversing a resolved collision.
- **Test.** A clean crossing must reach the inside. A mistimed jump, a real arm touch and a near miss must not all yield the same result. Check both roles and prevent repeated midair jumps.

### 3. Redesign the whole interface around one live courtyard

The supplied screenshots show a wide, shallow scene with cropped characters, a narrow grid, a lot of similar clay-colored thumbnails, small Khmer type, duplicated descriptions and a pair of play buttons on every card. The current selected game is too easy to overlook. Retain the recognizable cast, village and daylight palette while changing the composition.

**Desktop direction**

1. Use a consistent content width of roughly 1200–1360 px with generous responsive gutters. A compact header holds the scarf symbol, bilingual wordmark, EN | ខ្មែរ, audio, How to Play and a labeled settings control. Put less frequent options, day/night and awards in an accessible drawer. Keep all previous functions available.
2. Below the header build a single featured area. Give about two-thirds of the width to a live 3D preview and the rest to the selected game's bilingual title, one verb-led objective, human player range, difficulty, typical time, variant and the two main controls. “Play Solo” is solid terracotta. “Pass & Play” is outlined indigo. A small “Watch how” button demonstrates the actual rule. Avoid covering the court with text.
3. Put a compact two-row, four-column game selector directly beneath it. Each tile is one selectable control containing an intentionally framed key pose and both names. Move extra information to the selected detail panel. Use an inset border, checked krama tab and visible selection symbol. When a game changes, update the preview, title, metadata, variant, rules and actions together. Keep the selection stable until the player changes it.
4. At 1280 × 620, prioritize the selected scene, objective, both play actions and a visible first row of choices. Allow normal scrolling. At 1440 × 900 aim to show all eight choices without shrinking text. Reframe the camera for each aspect ratio. Never crop an active face, catching hand, foot or target to force a layout.

**Mobile direction**

Use a compact header, a responsive preview, title and two large actions, then two columns or a clearly labeled list. Give people a quick route to all eight modes. If actions would scroll away, move the same controls into a safe-area-aware dock. Prevent overlapping the last tile or keyboard. On short landscape phones, use a split stage and action panel. Support portrait play. Use at least 44 px hit areas and larger primary game pads. No hover-only content or forced orientation.

**Eight thumbnails, eight different actions.** Render purposeful stills from the actual 3D scene. For Chol Chhoung frame a reaching catcher and airborne cloth. For Bos Angkunh show the V from seed height. For Teanh Proat use a diagonal rope under tension. For Leak Kanseng use a high angle with the hidden drop visible. For Chab Kon Khlaeng show the curving line and attacker. For Sdaech Chong frame a hand whispering beside the King. For Kouh Traloak feature two raised shell halves. For Lort Antaek show the instant feet clear joined wrists. Use art-directed contrast and distinct camera angles. Check each thumbnail at 140 px wide.

**Visual language.** Use ivory #FAF6F0, ink #1A1817, charcoal #111214, terracotta #C83E37, indigo #1F3A5F and muted gold #C49A3A. Use gold sparingly with dark text. Use subtle 1 px borders, an 8 px spacing scale, 12–18 px radii and minimal shadows. Keep the krama pattern for selection and celebration. Use a single family of custom icons with consistent weight. Avoid fake 3D gradients, neon outlines, glass panels and ornamental borders.

**Typography.** Pair Outfit or an equivalent geometric sans with Kantumruy Pro or Noto Sans Khmer. Start at 32–44 px for the main title, 18–22 px for tile names, 16–18 px for body text and at least 14 px for metadata. Give Khmer comparable visual weight, enough line height for marks and natural wrapping. Put the selected language first. Keep both game names. Test every Khmer label, numeral, prompt and status at 200% zoom. Set language attributes and maintain keyboard focus when switching.

**Finish every state.** Give the lobby a character lineup, clear player slots and Ready action. Use a private handoff curtain between players. During play keep the active player, objective, score, turn and pause visible without hiding targets. Pause simulation and timed audio when Help opens. Show a brief demonstration and a practice attempt. Results should show the decisive action, score, one useful tip and Replay, Next Game and Village controls. Preserve player names and preferences. Design loading, slow connection, unavailable audio, empty records, interrupted play and recovery states in both languages.

![Desktop selection concept](Visuals/01-Hub.png)

![Landscape phone catch concept](Visuals/02-Mobile.png)

These are layout studies. Reframe live cameras, especially where the left movement pad overlaps a background figure. Replace sample duration, player counts and round numbers with measured values for the selected version. Provide a visible “Your turn” marker on the controlled character. Keep the court stable as prompts change.

### 4. Direct characters and motion in real 3D

Build on the installed engine. In Three.js use skinned GLB rigs, authored clips, an AnimationMixer per active rig where appropriate, sockets and additive adjustments. Keep simulation state authoritative over root position, ownership and scoring. Use responsive HTML for the HUD. All characters, playable props, terrain and interactions belong in the 3D scene. Never use the boards as animated planes.

**Cast and setting.** Give friends different faces, hair, stature, skin tones, clothing, posture, idle habits and running styles. Use ordinary festive clothes and varied checked cotton krama where appropriate [11]. Keep the throw prop recognizable in any team color. Choose one coherent Cambodian location from references. Use shade under a timber house, a fence, foliage and a few watchers as framing. Preserve a clear clay court, legible shadows and uncluttered ground near seeds and feet. Avoid defaulting to palace dress, sacred motifs or a generic temple backdrop. Let a Cambodian reviewer check names, gestures and context.

![Cast exploration](Visuals/07-Cast.png)
![Model reference](Visuals/08-Turnaround.png)
![Courtyard framing](Visuals/06-Courtyard.png)

**Chol Chhoung timing study.** Treat the milliseconds as first tuning values. A player can hold aim. Move the anticipation loop while waiting and launch immediately on committed release. Rotate pelvis before shoulders, keep the wrist joint aligned with the tied tail, detach once, inherit hand velocity and finish over the planted foot.

| Phase | Example fixed demo | Animation and event |
|---|---|---|
| Read | 0–160 ms | Eyes find the other line. Shift weight to rear foot. |
| Load | 160–340 | Lower hips and wind up. Keep cloth clear of the sash. |
| Step | 340–465 | Plant the lead foot. Chest follows turning hips. |
| Release | 465 | Transfer prop to free flight on one simulation tick. Play the swish once. |
| Follow-through | 465–710 | Wrist leads, cloth tail trails. Track trajectory with the head. |
| Recover | 710–980 | Rebalance and prepare for the return. |
| Receiver | Relative to contact | Prepare hands about 180 ms before arrival. On a valid catch close fingers, attach once, absorb for 100–160 ms. On a miss let the prop continue. |

![Illustrated pose study](Visuals/03-Throw-Key-Poses.png)

Use form and gesture from the studies. Inspect fingers, cloth, shell positions and limb continuity against real references. The studies do not establish how a turn works.

**Other motion signatures.** Give a seed a quick axial spin, a noisy wobble and a final rest. Lock gripping hands to points on the same deforming rope and ease its tension after a pull. In the circle, contrast a quiet drop with a sudden rise and sprint. Stagger follower turns by distance along a curved path while maintaining hand contact. In the King game keep eye direction neutral until reveal. Make every shell strike meet physically and audibly. For the ring use swept tests between legs and moving forearms. Give feet a contact shadow and correct landing height. Use jump buffering around 90 ms and a short take-off grace period only while the approach remains valid. Never undo an interception.

![Games one through four](Visuals/04-Games-1-4.png)
![Games five through eight](Visuals/05-Games-5-8.png)

**Motion system.** Respond to pointer down immediately. Compress a button to 0.98 for 70 ms, settle in 130 ms, move selection over 160 ms and blend preview poses over 220–320 ms. Cancel stale transitions on rapid selection. Keep the camera still during precision input. Blend locomotion by speed and direction with phase-matched steps. Use 80–150 ms action blends, foot locking, eye tracking and sparse secondary movement. Drive collision cues from simulation events. Permit short skips of repeated celebrations. Reduced motion removes pans, bounce, screen shake and autoplay loops while retaining timing signals. Pause offscreen previews. Match the night theme with soft local lights while preserving player visibility.

### 5. Research, make and integrate the sound effects

Create the actual playable SFX, cue mappings and mix controls. Keep original recordings or synthesis recipes and a manifest with cue ID, event, author, rights, source, duration, variants, gain and approval status. Research Cambodian sound context in Khmer as well as English. Use local performers or recordings with explicit permission if available. Otherwise create original foley and procedural Web Audio effects. No ripped tracks, unattributed clips, sampled videos, cloned voices, copied melodies or ceremonial music as menu decoration. Keep music optional and independent of timing.

**A restrained sound identity.** A Cambodian account describes a caller, group responses and drum, gong or bell for tug-of-war [4]. Try a single drum cue with a visual pulse there. The contrasting open ring and damped closure of chhing [10] suggest a brief confirmation and softer cancel. Audition this as a designed interaction sound. Keep the mechanical sounds distinct from instruments. Ask a musician before labeling a synthesized effect the sound of a specific Khmer instrument.

| Game | Make and trigger | Protect the gameplay |
|---|---|---|
| Scarf | Cloth wind-up, short airy release, padded catch, dry ground flop, shared cheer | Spatialize the prop. A miss must sound different from a catch. |
| Seeds | Finger release, hard edge tick, rolling scrape, earth settle | Gate extra impacts by speed. Signal a foul once after settling. |
| Rope | Grip creak, heel scuff, optional caller and three responses, start hit, effort and release | Crowd falls back during cues. No scoring on readiness calls. |
| Hidden cloth | Footsteps, ambient clapping if verified, cloth pickup and accelerating steps | No hidden-location audio, subtitle or spatial leak during a private choice. |
| Chicks | Shuffling feet, pivot skid, quick breath, gentle tag | Vary feet across the line. Keep the attacker readable without constant squawks. |
| King | Quiet cloth, neutral murmur, distinct reveal and group reaction | Same murmur, duration and focus for every secret choice. |
| Shells | Record two cleaned dry coconut halves in several positions. Make hollow clacks for hits and earth taps for the race. | One cue per physical impact. Keep cues audible above the crowd. |
| Ring | Approach scuff, take-off, light sleeve brush and soft landing | Separate a clean landing from interception. Pair each with a visible sign. |

**Production recipe.** Record three to five clean takes per recurring action in a quiet location. Trim leading silence, use short click-free fades and preserve transients. For a procedural fallback filter a short noise burst for cloth, excite two or three short decaying resonances for shells and combine a low pitch drop with a brief impact for a drum. Compare on a phone. Keep alternate hits close in level. Do not randomize rhythm onset. Use a quiet optional breeze and distant conversation with original or cleared material. Avoid canned “Asian” effects and continuous cheering.

**Khmer voice direction, pending review.** Try “ត្រៀមខ្លួន” (Get ready), “ចាប់ផ្ដើម” (Start), “វេនអ្នក” (Your turn) and “ម្ដងទៀត” (Again). These are draft UI lines, separate from traditional calls. Record only with a consenting fluent speaker after checking natural phrasing, dialect, context and performance rights. Provide captions and a voice-off setting. Use text and nonverbal cues while voice approval is pending.

**Mix and sync.** Unlock audio on a gesture. Route interface, effects, voice, ambience and optional music to independent gain buses and a master limiter. Honor master mute immediately, persist levels, and never restart sounds after exit. Use the audio clock for beat targets, scheduling roughly 100 ms ahead on a 25 ms update. Map input timestamps to that clock and estimate device offset through a calibration exercise. Avoid timer-driven beat judgments [12]. Start with ±60 ms for excellent, ±120 ms for good and a wider assist setting, then playtest. Pause, resync and clear scheduled cues on backgrounding. Test Bluetooth delay, speakers, headphones, repeated replay, interruptions and muted play.

### 6. Build and verify complete rounds

- Keep or adapt shared TypeScript types `GameModeId`, `Player`, `RoundResult`, versioned `RuleSet` and a per-mode module under `src/games/<mode>/`. Separate pure update, rendering, input, bot, localization and audio. Store an ordered input log with seed and rules version for reproducible runs. Use a local session adapter now and a room transport boundary for later. Show Room Code only if a functioning service exists.
- Use fixed simulation steps and render interpolation. Resolve contact order once per tick with a defined priority. Cap catch-up after tab suspension. Make input work with WASD, arrows, Space, Enter, Escape, pointer and touch. Clear held keys and captured pointers on blur, cancel and mode changes. Add a hold alternative for rapid taps.
- Pass & Play means genuinely sequential play. For simultaneous roles use mirrored trials against the same seeded bot, with a private handoff and matching attempts. Explain what is being compared. Alternate equal attempts, disclose tie rules and allow a replay. Do not make two people fight over one timing button. Bots use legal knowledge and bounded reaction time. Vary anticipation and consistency instead of changing collision geometry.
- Keep the hub responsive while loading one 3D scene. Use cached stills for tiles, instanced scenery, shared textures, adjustable pixel ratio, simplified shadows and lower-detail spectators. Target smooth 60 fps on desktop and sustained 30 fps on a representative midrange phone. Measure frame time and loading on named devices. Avoid per-frame React renders and dispose of mixers, GPU resources, listeners and sound nodes on teardown.
- Maintain `en.ts` and `km.ts` with key parity. Persist language, theme, badges, high scores, audio and motion preferences with schema migration and graceful storage failure. Verify readable focus, contrast, keyboard drawer navigation, focus restoration, announcements, safe areas and large text. Include restart, exit, help, replay and next game everywhere appropriate.
- For each mode automate one valid round, one loss, one boundary condition, restart and handoff. Assert both visible and recorded outcomes. Run timing tests at 30, 60 and 120 fps. Play all eight in both solo and local modes. Check touch and keyboard at 360×800, 390×844, 844×390, 1280×620 and 1440×900. Verify EN and Khmer in day and night. Repeat a game switch ten times and check memory, focus, score, stale audio and input duplication. Run available lint, type, unit, browser and production build commands.

### 7. Deliver a working revision

First establish the audit and one end-to-end court, release, catch, response, results and replay loop. Apply the proven components to all remaining games. Finish each before declaring the project complete. Deliver changes, run instructions, working scripts, both research documents, source and rights manifests, before/after screen captures, short actual gameplay recordings with audio, test results by mode and a concise list of unresolved questions. Label simulated devices and unrun tests. Separate work actually completed from proposals. If a reference cannot be verified, preserve its uncertainty in the handoff and in the app where relevant.

### 8. First research pass · evidence and proposed decisions

Read these sources in context during comparison. Citations in brackets above point here. This pass used written accounts, catalogue metadata and visual references. It did not include a field interview, video adjudication, repository inspection or native-speaker sign-off. Multiple sites may derive from one text. A locally documented version can coexist with a different version. The following proposed digital decisions are starting points to test.

1. **Scope and variation.** [Agence Kampuchea Presse, Khmer overview](https://akp.gov.kh/kh/post/detail/367588) surveys group games and explicitly describes the corded-shell race and whispered prediction. [Newsroom Cambodia interview](https://newsroomcambodia.com/newsroom/2024/04/10/qa-khmer-traditional-game/) gives context on variation. [Sala Digital, Ministry of Education](https://sala.moeys.gov.kh/kh/library/00002629) catalogues the Buddhist Institute’s 1964 Khmer collection. [Cornell record](https://ecommons.cornell.edu/entities/publication/555d1200-f32f-4fc7-8fb2-2d4e1656951d) is a further discovery lead. The catalogue records alone were consulted for these books. Seek the original pages.
2. **High throw and return.** [IntoCambodia, Chhoung](https://intocambodia.org/content/chhoung-game) describes throws by the cloth tail and different singing, dancing and release forms. [Khmer account](https://km.wikipedia.org/wiki/ល្បែងចោលឈូង) distinguishes ឈូងច្រៀងរាំ and ឈូងលោះខ្ញុំ. Accounts differ on consequences of a drop and tagging. [George Chigas archive photograph](https://umlseada.omeka.net/items/show/789) offers historical formation context from a Cambodian community in the Philippines. **Proposed short match** — a dropped opener gives the retrieving side a new high toss. Only a clean catch unlocks the targeted return. An escaped return restarts high with the receiving side. A clean tag earns one point and triggers a short group response before the tagged side opens. First to three. No elimination. Identify this scoring as adapted.
3. **Seed order.** [IntoCambodia, Bos Angkunh](https://intocambodia.org/content/bos-angkunh) describes center last, early loss for center first, switching on a miss and a points account. [Sabay](https://social.sabay.com.kh/article/1325672) and [Khmer overview](https://km.wikipedia.org/wiki/ល្បែងបោះអង្គញ់) provide further context on formation and stages. Do not assume every variant uses the same order, distance or forfeit. **Proposed decision** — alternate throwers on the active team after a legal hit, change teams on a miss, retain fallen targets. Award a win on a legal clear. For this strict version the center must fall on a later throw than the final flank. A center and flank falling together is a foul even on different ticks of one throw. Resolve after settling. Teach this tie rule beforehand.
4. **Rope start.** [ThmeyThmey](https://thmeythmey.com/detail/63628) describes designated pullers, a caller and three group responses before the start. [AMS Khmer Civilization](https://khmercivilization.ams.com.kh/detail/19452) describes a specific ritual context involving rattan. Preserve its locality. **Proposed decision** — mark a center ribbon and symmetrical ground lines. The first crossing toward one side awards that side the pull. Use the marked boundary as an explicit game convention.
5. **Who chases whom.** [AMS](https://central.ams.com.kh/detail/1088194) describes facing inward and restrictions on checking behind. [Khmer account](https://km.wikipedia.org/wiki/ល្បែងលាក់កន្សែង) describes pursuing the hider and taking the vacated seat. [IntoCambodia](https://intocambodia.org/content/leak-kon-saeng-scarf-hidden-game) also describes play involving another neighbor. **Proposed decision** — use the hider chase. Allow a deliberate discovery response to a subtle cue without free peeking. Unnoticed recovery lets the hider repeat. Discovery puts the finder in pursuit. On safe seating the finder hides next. On a tag, award the finder the point, seat the original walker and give the finder the cloth. The tag and scoring replace physical consequences.
6. **Protecting the line.** [AMS](https://central.ams.com.kh/detail/1092632) includes the lead-in dialogue, waist-linked line and end player. [IntoCambodia](https://intocambodia.org/content/jarb-kon-khlaeng-or-catching-the-chicks-game) uses a different English bird label from “hawk”. Keep Khlaeng. **Proposed decision** — single tag of the current tail ends a timed trial. Swap roles and compare survival time. Disclose the shortened format. Avoid inventing ritual dialogue.
7. **The King's decision.** [AMS](https://central.ams.com.kh/detail/1092633), [IntoCambodia](https://intocambodia.org/content/sdech-jang-game-king-game) and the AKP account describe secret identification. A match can entail carrying another participant. **Proposed decision** — the King is an impartial listener. Team A privately names someone from B. B selects its representative without learning that name. On a match A gains one point. Otherwise no point. Swap predicting teams, rotate the listener fairly and compare after equal attempts.
8. **Two shell activities.** [ThmeyThmey](https://thmeythmey.com/detail/63779) and [IntoCambodia](https://intocambodia.org/content/kuos-tro-loak-or-hit-the-coconut-shell-game) present the seven handheld contacts and a wedding connection. Treat their similar accounts as potentially related. AKP [1] describes moving on two shells with cords. **Proposed decision** — complete two seven-contact cycles in the hand version. Compare accuracy on equal sequences. In the foot version compare elapsed times over the same distance. Separate records. Confirm both names before release.
9. **Moving trap.** [IntoCambodia](https://intocambodia.org/content/lout-an-taek-or-jumping-the-trap-game) and [Khmer account](https://km.wikipedia.org/wiki/ល្បែងលោតអន្ទាក់) show the seated ring and entry attempt. IntoCambodia says the winner jumps next after interception. **Proposed decision** — if joined arms touch the legs before entry completes, the seated side wins and jumps next. A clean landing inside retains the jumping role. A canceled approach gives no point. Declare the clean-entry, tie and match-length conventions in the tutorial.
10. **Timbre.** [Pinpeat musicians and instrument descriptions](https://www.jiras.se/oldsite/pinpeatmusicians/info.html) and [Cambodian music reference, Sam and Campbell](https://hslb.org/wp-content/uploads/Cambodian-American-Collection/History-and-Culture/Arts/Music/Silent_Temples_Sam_Campbell.pdf#page=42) are listening and terminology leads. Instrument descriptions alone do not establish their use in every game.
11. **Textile.** [UNESCO on krama practice in Cambodia](https://ich.unesco.org/en/RL/cultural-practices-and-expressions-linked-to-krama-a-traditional-woven-textile-in-cambodia-02115) describes the woven textile and varied everyday uses. Match scale, folds and function. [Photographs and drawings with publisher links](References/INDEX.md) are for inspection only.
12. **Development references.** Check the installed versions against [Web Audio practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices), [audio scheduling](https://web.dev/articles/audio-scheduling) and [Three.js AnimationMixer](https://threejs.org/docs/pages/AnimationMixer.html). These guide implementation only.
