"""Turns the chosen recordings into small files for the game, and writes src/tutorial/voices.ts.

Source: Khmer ASR Cultural Dataset, Digital Divide Data, CC BY-SA 4.0. People reading aloud; nothing here is synthetic.
Input folder: <clip>-<n>-<speaker>.wav with a .json beside each (transcript, speaker_id, sentence_id, duration).
Run: python tools/voice/build.py <input folder>   (needs numpy and imageio-ffmpeg)
Changes made to the recordings: silence trimmed, low rumble removed, loudness matched, saved as MP3.
"""
import glob, json, os, re, subprocess, sys, wave

import imageio_ffmpeg
import numpy as np

SRC = sys.argv[1]
OUT = 'public/voice'
FF = imageio_ffmpeg.get_ffmpeg_exe()
EN = json.load(open(os.path.join(os.path.dirname(__file__), 'english.json'), encoding='utf8'))


def measure(path):
    w = wave.open(path)
    a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float) / 32768
    sr = w.getframerate()
    n = sr // 50
    e = 20 * np.log10(np.sqrt((a[: len(a) // n * n].reshape(-1, n) ** 2).mean(1)) + 1e-6)
    return np.percentile(e, 90) - np.percentile(e, 8), float((np.abs(a) > 0.985).mean())


takes = {}
for p in glob.glob(os.path.join(SRC, '*.wav')):
    m = re.match(r'(.+)-(\d+)-([fm]-adt\d-\d+)\.wav$', os.path.basename(p))
    takes.setdefault(m[1], {}).setdefault(m[3], {})[int(m[2])] = p

os.makedirs(OUT, exist_ok=True)
rows = []
for key in sorted(takes):
    want = len(EN[key])
    full = {s: t for s, t in takes[key].items() if len(t) == want}
    assert full, f'{key}: no speaker has all {want} lines, {[(s, len(t)) for s, t in takes[key].items()]}'
    score = {s: np.mean([measure(p)[0] - 2000 * measure(p)[1] for p in t.values()]) for s, t in full.items()}
    who = max(score, key=score.get)
    print(key, {s: round(float(v), 1) for s, v in score.items()}, '->', who)
    for i in range(want):
        src = full[who][i]
        meta = json.load(open(src[:-4] + '.json', encoding='utf8'))
        name = f'{key}-{i + 1}'
        dst = f'{OUT}/{name}.mp3'
        trim = 'silenceremove=start_periods=1:start_threshold=-46dB:start_silence=0.08'
        f = f'highpass=f=70,{trim},areverse,{trim},areverse,afade=t=in:d=0.03,loudnorm=I=-18:TP=-2:LRA=9,apad=pad_dur=0.12'
        subprocess.run([FF, '-v', 'error', '-y', '-i', src, '-af', f, '-ar', '22050', '-ac', '1', '-b:a', '48k', '-map_metadata', '-1', dst], check=True)
        info = subprocess.run([FF, '-i', dst], capture_output=True, text=True).stderr
        h, mi, s = re.search(r'Duration: (\d+):(\d+):([\d.]+)', info).groups()
        km = re.sub(r'\s+', ' ', meta['transcript'].replace('\u200b', '')).strip()
        rows.append((key, name, km, EN[key][i], round(int(mi) * 60 + float(s), 1), meta['sentence_id'], who))

q = lambda s: "'" + s.replace('\\', '\\\\').replace("'", "\\'") + "'"
with open('src/tutorial/voices.ts', 'w', encoding='utf8', newline='\n') as f:
    f.write('/** Written by tools/voice/build.py. Real people reading aloud, from the Khmer ASR Cultural Dataset by Digital Divide Data, CC BY-SA 4.0. */\n')
    f.write('export interface Spoken {\n  file: string;\n  /** what is said, word for word */ km: string;\n  /** our translation */ en: string;\n  sec: number;\n  /** sentence number in the collection */ from: string;\n}\n')
    f.write('export const VOICES = {\n')
    for key in sorted(takes):
        f.write(f'  {q(key)}: [\n')
        for k, name, km, en, sec, sid, who in rows:
            if k == key:
                f.write(f'    {{ file: {q(name)}, km: {q(km)}, en: {q(en)}, sec: {sec}, from: {q(sid)} }},\n')
        f.write('  ],\n')
    f.write('} satisfies Record<string, Spoken[]>;\n')
print(len(rows), 'lines', sum(r[4] for r in rows), 's', sum(os.path.getsize(f'{OUT}/{r[1]}.mp3') for r in rows) // 1024, 'KB')
