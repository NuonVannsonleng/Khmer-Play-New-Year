# Credits and licences

**Made for this project.** All characters, clothes, animation, courtyard, props, thumbnails and portraits come from the scripts in `tools/` and `src/scene/`. Sound effects are synthesized in `src/audio/engine.ts`; no songs are borrowed. The only recordings are the voices below. Every cue is listed in [sound-manifest.json](sound-manifest.json). The header mark and the interface icons are drawn in code.

**Voices of real people.** The narrators in “How to play” and at the offering table are native speakers from Cambodia, reading aloud. The 67 lines in `public/voice/` come from the **Khmer ASR Cultural Dataset** by **Digital Divide Data**, licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

- Official page: [Mozilla Data Collective](https://datacollective.mozillafoundation.org/datasets/cml9h5vgc01bxmn075sjeftek). Downloaded from the public copy [rinabuoy/khmer-speech-dataset](https://huggingface.co/datasets/rinabuoy/khmer-speech-dataset), which carries the same licence.
- **Changes:** we chose single sentences, trimmed silence, removed low rumble, matched loudness and saved them as MP3. The adapted clips stay under CC BY-SA 4.0. The English captions are our translation.
- Each line's number in the collection is in `src/tutorial/voices.ts`. The speakers are anonymous; please do not try to identify them. Neither they nor Digital Divide Data endorse this game.

**Computer voice.** The rules in the tutorial before each game (`public/voice/rule-*.mp3`) are **not** read by a person. We made them with [VoxCPM2](https://huggingface.co/openbmb/VoxCPM2) by OpenBMB (Apache-2.0), a speech model that knows Khmer. Two voices, a woman's and a man's, were designed from a written description. No recording of a real person was copied, and the speakers above were not imitated. A separate recogniser, [whisper-small-khmer-ct2](https://huggingface.co/PhanithLIM/whisper-small-khmer-ct2) (Apache-2.0), chose the clearest take of each line. The game labels this voice as a computer voice. The steps are in `tools/voice/rules.py`.

**Supplied by the project owner.** The Khmer Play – New Year emblem (`public/brand/`) is a resized copy of the owner's logo. The four concept pictures in `brief/Art` set the art direction. They are not used as textures or sprites. The pictures in `brief-upgrade/Visuals` were used the same way. Rights to both stay with the owner.

**Fonts.** Outfit and Kantumruy Pro, both under the SIL Open Font License 1.1. Texts: [Outfit](licences/Outfit-OFL.txt), [Kantumruy Pro](licences/Kantumruy-Pro-OFL.txt). They are bundled, not fetched from another site.

**Code libraries in the shipped game.** Next.js, React, Three.js, React Three Fiber, Zustand, meshoptimizer, PeerJS (MIT) and Rapier (Apache-2.0). Their licences ship in `node_modules`.

**References.** The pages listed in [research.md](research.md) were read, not copied. No text or pictures from them are included.

**Left out of the repository.** `brief-upgrade/References` holds preview images that belong to other publishers and is marked as private study material, so it is not uploaded.
