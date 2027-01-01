# Khmer Play: New Year
## ល្បែងប្រជាប្រិយខ្មែរ

**Master prompt for a coding agent with visual design and browser testing tools**

Act as the game director, gameplay engineer, Cambodian visual researcher, character animator, bilingual UX writer and QA lead. Build a working, responsive, real-time 3D Next.js game at `/`. Deliver the source, original assets, test evidence and run instructions. Continue from research through implementation and playtesting. A design plan alone is incomplete.

**Creative direction.** Four friends meet in one Cambodian village courtyard for Khmer New Year. The first thing the visitor sees is a knotted indigo scarf sailing across the courtyard. One friend finishes her throw, another catches it, and the group reacts. Within two taps a new visitor can try that exact throw. The same friends, cloth, sounds and courtyard return across eight distinct games. Make the cast feel like friends who know each other. Let a near miss earn a sympathetic grin and a great catch surprise the thrower.

**The game is fully 3D.** Use real mesh characters, skeletal animations, modeled props, a navigable camera in development, world-space collision and real-time lighting. Gameplay uses directed cameras. Only the interface, icons, typography and accessibility layer are flat. The PNGs are design targets. Never turn them into sprites, cutouts, animated backdrops or a substitute for a scene. Demonstrate the running scene from a second camera angle in development.

**Rules companion.** Read [How to play](How-to-Play.md) for the original project sources, documented variants, draft bilingual teaching cues and three possible future games. Keep the launch roster at eight. Treat the notes as starting research and verify disputed details.

**Reference priority.** Read the files in this package before generating assets.

| File | Use |
| --- | --- |
| [Cast](Art/01-Cast-3D.png) | Primary reference for proportions, faces, hairstyle, clothing, materials and personality. |
| [Lead turnaround](Art/02-Lead-Turnaround-3D.png) | Front, three-quarter, profile and rear studies. Resolve minor AI inconsistencies in a single mesh. Keep the sash knot on the character’s anatomical left. |
| [Courtyard](Art/03-Courtyard-3D.png) | Mood, depth, composition and camera target for the opening match. Build the scene in 3D. |
| [Early pose study](Art/04-Throw-Poses-Only.png) | Lower row only for the line of action. Disregard its flat rendering. Follow the 3D cast for every final asset. |

If an attachment is missing use the written art direction below. Record any unavailable references. All four pictures are original generated concepts, not measured model plans or evidence of a custom.

## 1. Work in this order

1. Inspect the repository and preserve compatible work. Scaffold Next.js App Router, strict TypeScript, Tailwind CSS, shared types, the English and Khmer dictionaries, the mode registry and a functional Village Hub. Keep temporary development screens out of the finished app.
2. Complete the embedded research brief before locking character art or rules. Save decisions in `docs/research.md`. If another researcher already supplied the brief’s output, verify gaps and reuse it.
3. Build **Chol Chhoung** first, from opening the game to retrying it. Prove the character rig, release timing, bilingual instructions, touch controls, AI, handoff and results on this game. Record a desktop and phone playthrough. Fix poor readability or input lag before reusing the components.
4. Implement the remaining seven games. Share infrastructure while giving each mode its own physical action, camera, decisions, goal and failure feedback. Test a complete match after each addition. Finish all eight before adding online extras.
5. Tune and test the whole experience. Deliver the build and a factual handoff. Where tools are missing, implement the best usable fallback, identify the gap and continue independent work.

## 2. Embedded research assignment

Research Khmer New Year games and contemporary Cambodian character design for **Khmer Play: New Year** (ល្បែងប្រជាប្រិយខ្មែរ), a bilingual, 3D browser arcade. Use public sources in Khmer and English. The audience includes Cambodian players who know the games from home, families sharing a phone and first-time visitors. Give the artist and gameplay programmer observations they can act on.

### Research method

1. Search each Khmer title below verbatim, then add របៀបលេង (how to play), ចូលឆ្នាំខ្មែរ (Khmer New Year), or សង្ក្រាន្ត (Sangkranta). Compare alternate English spellings. Look for the Cambodian Ministry of Culture and Fine Arts, Buddhist Institute publications, Cambodian newsrooms, credited Cambodian photographers, community groups and footage of actual play. Distinguish place, era, staged performances and living practice. Record what you can verify.
2. Study people in motion. Look for the hand gripping the knotted cloth, the catcher’s stance, how the rope crosses the hands, seed scale, the gap between linked players, the direction of a glance, and how each shell is attached to its cord. Record a timestamp for video observations. For clothing, compare everyday New Year gatherings and staged festival outfits. Choose garments that leave the relevant joints and game objects clear.
3. Use Pinterest, Behance, public illustrator portfolios and public videos for visual discovery. Try “Khmer Sangkranta illustration Cambodian artist”, “Khmer New Year traditional games character design”, “Khmer krama waist knot”, “Cambodia Bonn Phum games”, “ល្បែងប្រជាប្រិយខ្មែរ គំនូរ”, “ក្រមាខ្មែរ” and “សម្លៀកបំពាក់ចូលឆ្នាំខ្មែរ”. Trace pins to the original creator. If an image cannot be traced, discard it as evidence. Treat generated art as a design exploration only. Do not bypass sign-ins. When a source is inaccessible, record that and search elsewhere.
4. Collect 12–18 useful, distinct references across the eight games, including contemporary photos, movement sequences and textile details. Seek two independent accounts where rules differ. For each entry record the author or institution, title, direct page URL, date and location if available, rights or “reference only”, observation and design consequence. Do not imply you watched a video or saw an image if only a caption was accessible. Credit references without copying distinctive characters, tracing photos or shipping found art, recordings, fonts or textures without suitable permission.
5. Check all eight names, the wordmark, short commands, result messages and party prompts with a fluent Khmer speaker when available. Mark any unreviewed text as draft in the handoff. Preserve the supplied names until a correction is supported. Never claim community approval without it.

### Starting references

| Source | What to check and how to use it |
| --- | --- |
| [Agence Kampuchea Presse, Khmer-language overview](https://akp.gov.kh/kh/post/detail/367588) | Start with the Khmer descriptions of all eight. Compare the tied cloth, seed targets, seated players, whispered prediction and shell footwork. Note the article’s recognition of regional variation. |
| [UNESCO, Krama and the Cambodian Ministry of Culture and Fine Arts film](https://ich.unesco.org/en/RL/cultural-practices-and-expressions-linked-to-krama-a-traditional-woven-textile-in-cambodia-02115) | Study grid motifs and the range of everyday uses. Distinguish a waist sash from the prop released by the thrower. |
| [Kiripost, Traditional Games for Khmer New Year Celebrations](https://kiripost.com/stories/traditional-games-for-khmer-new-year-celebrations) | Look for Siv Channa’s school celebration photo. Follow the different sight lines toward the flying cloth. Check how contemporary clothing moves. |
| [Southeast Asian Digital Archive, George Chigas, 1989](https://umlseada.omeka.net/items/show/789) | A Cambodian celebration in the Philippines. Use as historical evidence for formation and anticipation. Keep the location and rights context with the reference. |
| [IntoCambodia, Lout An Taek](https://intocambodia.org/content/lout-an-taek-or-jumping-the-trap-game) | A seated circle lifts linked arms. Compare this account to footage before drawing the jumping obstacle. |
| [IntoCambodia, Sdech Jang](https://intocambodia.org/content/sdech-jang-game-king-game) | Compare the seated King and the team structure with AKP’s description. Preserve the secret choice, and label the party challenges as a new variation. |
| [UNESCO, Tugging rituals and games](https://ich.unesco.org/en/RL/tugging-rituals-and-games-01080) | Distinguish the Cambodian examples from other participating countries. Study how teams move together. |

### Return usable decisions

Create a concise source log and one eight-row table with the columns **Khmer title**, **observed action**, **variation or uncertainty**, **arcade change**, **one pose or prop to get right**, and **source**. Cover ចោលឈូង, បោះអង្គញ់, ទាញព្រ័ត្រ, លាក់កន្សែង, ចាប់កូនខ្លែង, ស្ដេចចង់, គោះត្រឡោក and លោតអន្ទាក់.

Then deliver a character reference board by linking to credited material and making original 3D studies. Include four distinct young adults, three views of the lead, a close-up of the knotted throwing cloth, a grip study for both rope and shell cord, and four readable action silhouettes. Give each player a posture and a personality. Avoid reducing identity to costume, complexion or a facial stereotype. Include one visual decision you changed because of the evidence and one question for a Cambodian playtester.

If browsing or 3D rendering is unavailable, say which step is unverified, supply precise search or drawing instructions, and proceed with the available evidence. Keep any uncertainty visible to the team.

## 3. Build a cast that can act

Match the reference’s expressive, athletic young adults, roughly 5½ to 6 heads tall. Sculpt brows, noses, lips, cheeks and chunky black hair locks. Use distinct warm brown complexions, heights, builds, strides and face shapes. Keep the hands large enough to read on a phone. Use matte cloth, restrained skin highlights, soft hair highlights and visible shoe soles. Give the checked fabric enough scale to avoid shimmer. No black contour shader, toy plastic, ceremonial costumes by default or generic fantasy props. Everyone can play every role with equal reach and speed. Names are working names for localization review.

| Player | Silhouette and outfit | Idle and emotional detail |
| --- | --- | --- |
| Dara | High black ponytail, yellow tee, indigo joggers, checked red-and-ivory krama at left hip, cream trainers with red soles | Rolls the scarf in one hand, leans into a dare, follows the catch with her eyes. |
| Vannak | Tall and lean, sweeping forelock, open red overshirt, ivory tee, navy shorts | Rolls up a sleeve, overcommits on a feint, gives a sheepish smile. |
| Sreypov | Athletic, short bob, gold hair clip, indigo polo, sage culottes, red shoes | Rocks onto the balls of her feet, opens her palms, snaps her gaze to the next throw. |
| Rith | Broad shoulders, cropped curls, white tee with jade stripe, navy track pants, ochre shoes | Checks his grip, braces low, gives a quick teammate fist pump. |

**Asset pipeline.** Model original skinned meshes in Blender or an equivalent tool. Work in meters, Y up at runtime. Match the cast lineup first, then test a squat, arm raise and full twist. Prepare UVs, skin weights, joint limits, eyes and facial controls, shared skeleton naming and individual bind poses. Use named hand sockets, feet, spine, clavicles, fingers, head and accessory bones. Export glTF 2.0 GLBs with animation clips. Include editable source or reproducible generator scripts. If no modeling tool exists, build articulated 3D characters with custom shaped geometry, hair, facial features, hands, clothing and bone animation in code. Maintain the character brief and document quality gaps. Capsules and boxes belong in collision debugging.

**Movement.** Blend idle, anticipation, commitment, contact, recovery and contextual reaction. Make feet plant on the ground with foot locks or IK. Drive the pelvis with the shift of weight. Turn the eyes, then head, then shoulders toward a target. Give the ponytail and sash damped follow-through using two or three linked bones. Limit swing against the body. Use varied blink intervals and small pose offsets for crowds. Blend locomotion by measured speed. Match footfall to distance and hand positions to prop sockets. No sliding, repeated clones in perfect sync or arm clipping through a torso.

### Signature move • the scarf toss

Treat these timings as initial tuning values for a 60 Hz simulation. The illustration describes poses. The game state determines contact.

| Moment | Body action and event |
| --- | --- |
| Aim, variable duration | Hold a separate indigo knotted cloth in the throwing hand. Lower hips and draw the elbow back as power increases. Show the possible flight arc. The waist sash stays tied. |
| Release input, 0–100 ms | Lock aim and power, make the wrist respond on the first rendered frame, transfer weight rear to front. Drive hips before shoulder and elbow. |
| 100 ms, launch tick | Detach the prop exactly once at the sampled hand socket. Inherit its position and apply the computed velocity. Play a short cloth flick. Preview and live flight use the same launch transform and solver. |
| 100–360 ms | Follow through over the planted front foot. Rear heel lifts. Cloth tail drags behind the knot, ponytail settles. Receiver tracks the arc and shifts toward the landing marker. |
| Catch or miss | Test the swept ball against open hands, then torso, then ground. On a catch, absorb with elbows and knees. On a miss, look back at the bounce. Show a readable cause such as “Too early” or “Out of reach”. |
| Recovery, 250–450 ms | Return to ready, transfer possession once and let the teammate respond. Never steal the next player’s input during recovery. |

The other clip families are crouch/flick/skid, brace/pull/stumble, tiptoe/drop/glance/sprint, protect/pivot/dodge, whisper/reveal/perform, shell-step left/right/wobble, and crouch/jump/land. Share base clips and tailor the acting. Give each action a visible tell, one authoritative contact event and a recoverable end state.

## 4. Direct the village and the interface

**Stage.** Build one reusable sunlit clay courtyard. A raised timber house and stairs anchor the left. A stall, bicycle, jars and shade tree anchor the right. Sugar palms and fields separate the horizon. Keep the middle open. Hang sparse pennants above the play area. A breeze moves flags in the actual wind direction. Use a warm directional key, blue skylight, soft contact shadows and baked indirect light for static scenery. At night switch to dark blue ambient light and warm stall practicals. Preserve skin tones, arc and target contrast. Avoid large bloom, blur during play, overexposure and busy ornament.

**Composition.** Start on a wide three-quarter view at player height or slightly above. At 1440 × 900, reserve about 68 px for the header and 38–44% of the viewport for the live scene. Put the featured game’s title and actions directly below it. Show the first row of choices immediately. The default is Chol Chhoung. The thrower winds up, throws, the receiver catches, a teammate grins. Let the group rest between cycles. Avoid an intro gate. On mobile, move the camera back and rotate the court diagonally so both teams fit. Keep the primary action above the fold and options within thumb reach.

**Hub.** A compact knotted-cloth symbol beside “Khmer Play: New Year” and ល្បែងប្រជាប្រិយខ្មែរ. Put EN | ខ្មែរ, theme, sound and How to Play in the header, with a labeled compact settings drawer if space is tight. Use one live 3D preview and eight lightweight choices with original action thumbnails rendered from the scenes. Four columns on wide screens, two on tablets, compact rows on small phones. Each choice has both names, one short action line, human count, difficulty, estimated round time, Play Solo and Pass & Play. Selecting a title changes the preview. Both play actions launch their flow directly. No hover requirement. Keep scores and badges one action away.

**Visual system.** Warm ivory #FAF6F0, ink #1A1817, night #111214, terracotta #C83E37 for the main action, indigo #1F3A5F for structure, muted gold #C49A3A for earned highlights. Use gold with dark ink. Thin 1 px keylines, 12–16 px radii, generous space on an 8 px grid. Use a short checked strip on the active choice or winning pennant. Let the 3D scene carry the detail. Avoid glass effects, giant marketing headlines, heavy shadows, generic emoji icons and repeating temple motifs. Pair locally bundled geometric sans type such as Outfit with Kantumruy Pro or Noto Sans Khmer. Preserve font licenses. Start Khmer line height at 1.65 with no forced letter spacing. Let labels wrap naturally.

**Feedback.** Buttons depress 2 px in 80 ms and settle in 160 ms. Selecting a game animates the underline and eases the camera to the new staging in 350–500 ms. Cancel obsolete transitions on fast changes. A score flips once when confirmed. A win earns a tiny burst of cloth-colored paper and a unique reaction. During live input lock the play camera, preserve target visibility and never interrupt rhythm with hit stop. Reduced motion removes camera travel, shake, automatic previews and decorative particles while keeping essential movement readable.

**Match.** Show Exit to Hub, Restart, Pause, Rules, round, score and current player. Keep the playfield full-bleed and touch pads clear of feet and targets. The rules drawer pauses time, shows the goal, a short 3D demonstration, controls, scoring and one sourced “How people play” note beside “Our arcade version”. A result view states winner or draw, a useful stat, one improvement tip, Play Again, Next Game and Hub. Preserve players and preferences where compatible. Confirm an exit or restart only when it loses active progress.

## 5. Make all eight games playable

These are proposed arcade rules and test values. Keep cultural notes separate from invented scoring, controls and power-ups. Allow mixed teams. Use friendly celebrations in place of physical penalties. Show real human player counts separately from characters on the field. Estimate times below per round or run, excluding handoff. Replace estimates with playtest results.

| Game | Card copy | Humans | Difficulty | Time |
| --- | --- | --- | --- | --- |
| Chol Chhoung · ចោលឈូង | Bend a scarf toss past the catcher. | 1–2 | Easy | 20–40 s |
| Bos Angkunh · បោះអង្គញ់ | Line up a shot and scatter the seeds. | 1–2 | Medium | 30–50 s |
| Teanh Proat · ទាញព្រ័ត្រ | Pull together and save a surge. | 1–2 | Easy | 20 s |
| Leak Kanseng · លាក់កន្សែង | Drop the scarf unseen and race home. | 1–2 | Medium | 20–35 s |
| Chab Kon Khlaeng · ចាប់កូនខ្លែង | Keep the last chick out of reach. | 1–2 | Hard | 30 s |
| Sdaech Chong · ស្ដេចចង់ | Keep a secret and take the King’s challenge. | 1–6 | Easy | 20–40 s |
| Kouh Traloak · គោះត្រឡោក | Match the beat on coconut shells. | 1–2 | Medium | 40 s |
| Lort Antaek · លោតអន្ទាក់ | Read the rising arms and time your jump. | 1–2 | Hard | 30–45 s |

### 01 • Chol Chhoung

Frame both lines from the sideline with depth between teammates. Play three pairs of throws, one per side per pair. Choose a lane with A/D, adjust elevation with W/S or arrows, hold Space for power and release. On touch drag to aim and set strength, release to throw, drag back to the origin to cancel. Offer separate aim and throw controls as an alternative. Draw a dotted 3D preview and landing shadow. Use a gentle signed crosswind fixed per pair, indicated by flags. Begin with still air. Teach an unscored high opening toss and an aimed return before the timed exchange. A body tag scores the thrower 2, a clean hand catch scores the receiver 1, a miss scores neither. Only one event can score per throw.

In solo, play both attack and defense. Move the receiver left or right and tap Catch or Space inside a visible window. The bot has limited reach and reaction delay. In pass-and-play, freeze after locking the throw, hide aim, hand over to the catcher, wait for Ready and show a short windup replay before live flight. Alternate roles. Use original short call-and-response captions between throws. Show the reason for the result and a useful aim adjustment.

### 02 • Bos Angkunh

Use a low three-quarter camera looking down the target line, with a quick higher view available before aiming. Model flattened, polished brown seeds resting upright in packed earth. Start with three targets in practice and five per side in a match. Place the center seed forward of the flanking pairs in a shallow V. A crouched player lines up a seed and flicks it in a shallow arc that skips along the ground. Drag back and release or adjust yaw and strength with arrows and Space. Simulate friction, glancing collisions, tipping and chain reactions. Give the preview only the initial direction. An opponent target that tips far enough or leaves its marked spot scores once. Award 100 for the first and then 150, 200, up to 250 per additional target on the same shot. End on a cleared row or after three attempts per side with equal turns. Alternate shots. The bot samples legal angles with difficulty-dependent error. Local players face matching layouts. Show the point where the shot deflected.

### 03 • Teanh Proat

Wide lateral perspective. Frame the two teams, planted feet, rope knot and finish lines. Alternate A/D, left/right arrows or large left/right pads in a visible pulse. Start at roughly 3 pulls per second. Reward rhythm over speed. Ignore key repeat. Rapid misses drain stamina, resting replenishes it. Six clean pulls arm a one-second surge triggered with Space or a dedicated pad. Offer a hold-to-pull assist. Apply opposing impulses to a damped rope marker with inertia and a center ribbon. Solve hand grips along the curve, stagger knee bends down the line and kick up dust at slipping heels. Finish on crossing a line or compare marker position at 20 seconds. Call a draw within a small dead zone. Use crowd swells and visual pennant motion for momentum. In local turns each team faces the same recorded bot pattern from the same side. Rank win over draw over loss, then earlier crossing or greater final progress.

### 04 • Leak Kanseng

A high oblique view keeps the whole seated circle visible. Walk around eight friends. Hold to tiptoe or release to jog, using Shift or a Sneak pad. Space or Drop leaves the scarf behind the nearest eligible sitter. Signal suspicion with posture, a friend’s glance and a listening cue. Reserve explicit look-backs for an arcade assist. Moving quickly close to an alert sitter increases notice. Give a readable warning before each look-back. Early discovery starts pursuit sooner. After the drop, alternate left/right pads or arrows at footfalls to reach the vacated place before a gentle tag. Follow the circular path automatically. Set a two-lap limit to choose a target. If undetected for a lap, reclaim the scarf for 150. Otherwise award 100 for reaching the seat and up to 50 for the lead, or zero on a tag. Show when the sitter first noticed. Three runs per player. Compare totals against a bot runner or a local friend with the same alert schedule.

### 05 • Chab Kon Khlaeng

Use an elevated arena view and human players acting as the mother hen, chicks and chasing Khlaeng. Use the Khmer role name in cultural notes when bird translations differ. The player guides the leader with WASD, arrows or a virtual stick. Turn toward an incoming feint and use Space or Block for a short defensive stance with clear cooldown. Followers track the prior path with limited spacing, turn radius and separation. Prevent the chain folding through itself or catching on scenery. The attacker circles, telegraphs a direction using shoulders, commits and recovers. A tag counts only on the final follower with a clear reach past the leader. Survive 30 seconds or end at the tag. Rank survival time, then successful blocks. Use matched bot attack plans for local turns. A later live second player may steer the attacker. Keep the tail and attacker in frame even in portrait.

### 06 • Sdaech Chong

Move the camera into a semicircle around a seated King. Use a hand-to-ear whisper, a concealed portrait and a reveal. For a short prediction round one player secretly selects a portrait from three, the other chooses who steps forward without seeing it, and the King reveals both. A match earns the predictor 1, otherwise the chooser earns 1. Swap roles fairly. In solo use a bot with its choice committed before the reveal. With two humans the King can be an animated referee.

Add the requested **King’s Challenges** party variation. Rotate the King every turn. Choose between two bilingual, family-friendly decrees. Give the next player 15 seconds to perform, swap or skip without penalty. Examples include “Mime a perfect catch”, “Clap a pattern for the group to echo” and “Balance like a shell racer”. Supply at least 16 distinct prompts. Hide earlier votes on handoff. Every nonperformer including the King gets one vote. A strict majority earns the performer 1, otherwise 0. Give everyone one performance per cycle. End after two cycles. Solo replaces human judging with a bot showing a short gesture sequence for the player to repeat using arrow keys or pose buttons. Score exact matches. Never pretend to observe real-world actions. No camera or microphone is needed.

### 07 • Kouh Traloak

Set a trailing three-quarter race camera that always shows the feet. Model two coconut halves under the racer’s feet, each linked by a cord to a hand. Guide the matching hand and foot together. A foot lifts as the cord tightens. The race is the visible outcome of the rhythm game. Overlay two scrolling beat lanes with large left and right targets. Use A/D, arrows or two thumb pads. A short playable count-in teaches the pattern. Start with alternating footsteps, then rests and syncopation. Use original hollow shell percussion and a stable audio clock. Begin with ±55 ms Perfect, ±120 ms Good and Miss outside. Score 100/60/0 and increase the multiplier every eight successes up to ×4. Award each note once, break streaks on a miss and show early/late guidance. Compare score then accuracy over a 40-second pattern against a visible bot or a local replay on the same chart. Provide latency calibration and equally legible silent cues.

Under the same card include a **Shell Claps** rhythm variation. Follow the [handheld-shell account](https://intocambodia.org/content/kuos-tro-loak-or-hit-the-coconut-shell-game) separately from the AKP race. Change to a front three-quarter view and remove foot shells and cords. Model the seven hand positions in the companion guide. Tap Space or the clap target at shell contact through three seven-beat phrases, increasing tempo between phrases. Preserve the timing grades and use separate records. Play the same sequence against a bot or friend. Confirm terminology with Cambodian players before release.

### 08 • Lort Antaek

A seated ring of players raises linked hands. Frame the active pair and the jumper from a slightly elevated side angle. Make the trap a human movement with readable elbows and wrists. Show the runner approaching a marked crossing. A shoulder dip warns of rising arms. Tap Jump or Space to leap over the linked hands. Simulate vertical flight and test feet against the moving arm segment in 3D. Provide a 120 ms input buffer before landing and about 80 ms grace after the ideal takeoff boundary where a jump is still possible. Prevent double jumps. Accelerate across three tiers of six crossings. Use honest advance cues even on the fastest tier. Award 100 per clear plus 25 for a clean center landing. A gentle touch costs one of three hearts. Recover the player before the next attempt. Finish after 18 crossings or loss of hearts. Compare with a bot or a local friend on the same pattern. A miss replay indicates early, late or low clearance.

## 6. Shared engine and multiplayer

Use Next.js App Router, TypeScript strict mode and Tailwind for the interface. Use Three.js with React Three Fiber and selective Drei helpers for WebGL 3D. Prefer simple deterministic equations for arcs and timing. Use Rapier or equivalent rigid bodies where contacts justify it, particularly for seeds. Verify package compatibility and lock versions. Avoid simulating an object in two systems.

- Place routes in `src/app/`, the registry and common types in `src/games/`, and each mode in `src/games/<mode>/` with rules, simulation, bot, scene, bilingual copy keys and tests. Separate pure game logic from rendering, audio, storage and network adapters. Put shared rigs and environments under `src/scene/`. Keep `src/i18n/en.ts` and `src/i18n/km.ts` key-compatible at compile time.
- Define `GameModeId` as a union of eight stable slugs. Define `Player` with id, displayName, avatar, team, human/bot status and readiness. Define `RoundResult` with matchId, roundId, modeId, ordered player scores, winnerIds, tie state, stats, seed and duration. Give each mode create, input, fixedStep, snapshot, outcome, reset and dispose functions. The shared session owns lobby, ready, countdown, active, paused, handoff, round result and match result.
- Use one WebGL renderer and one clock. Step at 60 Hz with bounded catch-up, interpolate presentation and queue timestamped actions. Trigger score and sound from unique events. Isolate predictable random seeds for bot errors, environmental effects and gameplay. Bots must obey the same input and collision limits as players. Pass-and-play uses a private Ready curtain, frozen timers, cleared held inputs and equal conditions. Resolve exact ties as shared wins or draws.
- Provide working Solo vs Bot and local Pass & Play from day one. Local setup defaults to two people and supports up to six for the party mode. Show a name and portrait at handoff. Use a local transport for commands and snapshots so a room server can be added later. Online room codes are optional. Only expose them if two independent browsers can create, join, synchronize, reconnect and finish a match using an authoritative server. Never simulate online availability with localStorage.
- Persist versioned language, theme, sound, motion preference, badges and best results per mode, difficulty and assist setting in localStorage behind a replaceable store. Validate on read, recover from invalid data and survive disabled storage. Award meaningful badges such as first catch, perfect seed clear and eight modes completed. Let players see how each was earned.

## 7. Input, sound and accessibility

Map keyboard, pointer and touch into the same semantic actions. Show appropriate prompts on device changes. Keep essential touch targets at least 44 × 44 CSS px, ideally 56 px. Support multi-touch, pointer capture and cancel. Restrict scroll prevention to the active control area. Provide arrow and button alternatives for precise dragging. Never intercept keyboard input in name fields. Tab through the interface with visible focus. Escape closes the top layer or pauses. Restore focus and pause on hidden tabs. Resume via a deliberate count-in.

Localize every screen, including handoff, settings, errors, rules, tips, score units, character names, accessible labels, badges and party content. Keep both game names visible. Switch language instantly without clearing a round, scoring again or changing a hidden choice. Set document and inline language attributes. Test Khmer glyph shaping and above/below marks on actual buttons. Use live DOM text over the 3D stage, status announcements at useful intervals and redundant shape, color and movement cues. Target WCAG AA text contrast. Provide slower practice and lower-input alternatives.

Use Web Audio after a user gesture. Synthesize short dry cloth flutters, seed clicks, rope strain, applause, shell knocks, soft drum hits and restrained result chimes. Pan sparingly. Give every important cue a visible counterpart. Use one master mute and avoid autoplay. Use no copied songs or pulled recordings. Pause rhythm scheduling and rebuild pending notes on resume. Test mute mid-round and audio initialization failure.

## 8. Performance and evidence of completion

Load the 3D client boundary lazily. Preload the courtyard and first pair, stream optional assets and share geometries, textures and skeleton-compatible clips. Instance foliage and spectators, use simplified distant meshes and cap device pixel ratio on phones. Start with one shadow-casting light, baked shading and texture compression. Aim for a first playable payload under 8 MB compressed. Profile before cutting quality. Target 60 fps on a typical laptop and 30 fps or better on a midrange phone. Lower pixel ratio, crowd detail and shadows first. Preserve simulation rate, readable hands and game cues. Dispose unused resources, listeners and audio nodes. If WebGL is unavailable, provide a localized diagnosis, Retry and accessible rules.

Consult [Next.js client loading](https://nextjs.org/docs/app/guides/lazy-loading), [React Three Fiber performance](https://r3f.docs.pmnd.rs/advanced/scaling-performance) and [Three.js GLTFLoader](https://threejs.org/docs/pages/GLTFLoader.html) against the installed versions.

### Acceptance tests

- Run clean install, typecheck, lint, simulation tests, production build and browser smoke tests. Document commands and actual results. Test one complete solo match and one complete local match per game, including replay, next game, restart and exit. Exercise two and six players in the party flow.
- Verify catches cannot double-score, a tipped seed counts once, key repeat cannot win tugging, suspicion affects pursuit, the leader actually blocks, votes stay hidden, rhythm notes cannot be farmed and jump buffering never triggers twice. Compare identical inputs at 30 and 60 fps. Check that the toss arc reaches its predicted point under wind and that reset clears old events.
- Test 360 × 800, 390 × 844, 844 × 390, 768 × 1024 and 1440 × 900. Inspect both locales, both themes and reduced motion. Verify no clipped Khmer vowels, controls covering targets, unintended page scrolling, or background timers after switching tabs. Test refresh, storage loss and repeated scene changes. Separate physical device results from emulation.
- Record a live 3D turntable and at least one clean playthrough with the hand release, airborne cloth and catch visible. Capture each game, the mobile hub and dark Khmer interface. Include one alternate debug camera view proving the models have volume. Check feet, fingers, grip, ponytail and shadows frame by frame. Report observed frame times, device, payload, test coverage, accessibility gaps and pending Khmer review.
- Ask first-time players to start solo, explain a miss and hand over a local match without instructions when testers are available. Report actual observations. Never invent a playtest, endorsement, measured performance or completed artwork.

**Handoff.** Provide a runnable repository with lockfile, README, original meshes and animations or their editable generators, source log, asset credits and license notes, bilingual dictionary, controls, tests, evidence and a concise known-issues list. Distinguish implemented local play from any future networking. Start building now.
