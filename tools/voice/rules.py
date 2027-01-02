"""Speaks the rules in Khmer and writes src/tutorial/rules.ts.

The voice is made by a computer: VoxCPM2 by OpenBMB (Apache-2.0), given only a description of a voice, so it is nobody's
real voice. Every take is then listened to by a separate Khmer speech recogniser, and the take it understands best is kept.
  npx tsx tools/voice/lines.ts > work/lines.json
  python tools/voice/rules.py <work folder> voices          try a few designed voices
  python tools/voice/rules.py <work folder> speak <takes> [files]   several takes of every line
  python tools/voice/rules.py <work folder> check <part> <of>  score the new takes (in an environment with faster-whisper)
  python tools/voice/rules.py <work folder> save            keep the best ones as MP3
"""
import json, os, re, subprocess, sys, unicodedata

import numpy as np

W, DO = sys.argv[1], sys.argv[2]
sys.stdout.reconfigure(encoding='utf8')
LINES = json.load(open(f'{W}/lines.json', encoding='utf8'))
ONES = 'សូន្យ មួយ ពីរ បី បួន ប្រាំ ប្រាំមួយ ប្រាំពីរ ប្រាំបី ប្រាំបួន'.split()
TENS = {1: 'ដប់', 2: 'ម្ភៃ', 3: 'សាមសិប', 4: 'សែសិប', 5: 'ហាសិប', 6: 'ហុកសិប'}
KM_DIGITS = str.maketrans('០១២៣៤៥៦៧៨៩', '0123456789')


def number(m):
    n = int(m[0])
    return ONES[n] if n < 10 else TENS[n // 10] + (ONES[n % 10] if n % 10 else '') if n < 70 else m[0]


def spoken(t):
    """What the screen says, as it is read out."""
    t = t.translate(KM_DIGITS).replace('×4', 'បួនដង').replace('«', ' ').replace('»', ' ').replace('៖', ' ')
    return re.sub(r'\s+', ' ', re.sub(r'[0-9]+', number, t)).strip()


def letters(t):
    return re.sub(r'[^\u1780-\u17d3]', '', unicodedata.normalize('NFC', spoken(t))).replace('្ត', '្ដ')


def wrong(a, b):
    """Share of letters the listener got wrong."""
    a, b = letters(a), letters(b)
    d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        p, d[0] = d[0], i
        for j, y in enumerate(b, 1):
            p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (x != y))
    return d[-1] / max(1, len(a))


# pauses that the eye does not need but the ear does
SAY = {
    'rule-kham-classic-1': 'ដៃ នៅក្រោយខ្នង។ ប៉ិគក់ យោលនៅចុងខ្សែ។',
    'rule-kham-classic-2': 'ចុច, ខាំ! ពេលវាយោល មកចំមាត់។',
}
DESIGNS = {
    'aunt': '(A warm, friendly Cambodian woman in her thirties, clear and lively, like a teacher explaining a game to children)',
    'girl': '(A cheerful young Cambodian woman, bright and clear voice, speaking a little slowly)',
    'uncle': '(A friendly Cambodian man in his forties, warm clear voice, storyteller, speaking a little slowly)',
}
unique = list({l['file']: l['km'] for l in LINES}.items())
if DO in ('voices', 'speak'):
    import soundfile as sf
    import torch
    from voxcpm import VoxCPM

    model = VoxCPM.from_pretrained(f'{W}/model', load_denoiser=False, optimize=False)
    sr = model.tts_model.sample_rate
    os.makedirs(f'{W}/takes', exist_ok=True)
    if DO == 'voices':
        for name, d in DESIGNS.items():
            for k in range(3):
                torch.manual_seed(100 + k)
                text = 'សួស្ដី! ខ្ញុំនឹងប្រាប់អ្នកពីរបៀបលេងល្បែងប្រជាប្រិយខ្មែរ។ ស្ដាប់ឱ្យច្បាស់ រួចយើងលេងជាមួយគ្នា។'
                a = model.generate(text=d + text, cfg_value=2.0, inference_timesteps=10)
                sf.write(f'{W}/takes/voice-{name}-{k}.wav', a, sr)
                print(name, k, round(len(a) / sr, 1), 's', flush=True)
    else:
        # the two voices kept from the designed ones: both were understood without a mistake
        refs = {'aunt': f'{W}/takes/voice-aunt-1.wav', 'uncle': f'{W}/takes/voice-uncle-2.wav'}
        n, only = int(sys.argv[3]), sys.argv[4].split(',') if len(sys.argv) > 4 else None
        for file, km in unique:
            if only and file not in only:
                continue
            ref = refs[next(l['voice'] for l in LINES if l['file'] == file)]
            for k in range(n):
                out = f'{W}/takes/{file}-{k}.wav'
                if os.path.exists(out):
                    continue
                torch.manual_seed(7 + k)
                a = model.generate(text=spoken(SAY.get(file, km)), reference_wav_path=ref, cfg_value=2.0, inference_timesteps=10)
                sf.write(out, a, sr)
            print(file, flush=True)
if DO == 'check':
    import glob
    import soundfile as sf
    from faster_whisper import WhisperModel

    part, of = int(sys.argv[3]), int(sys.argv[4])
    ear = WhisperModel(f'{W}/asr', device='cpu', compute_type='int8', cpu_threads=4)
    want = dict(unique)
    known = set()
    for p in glob.glob(f'{W}/score-*.json'):
        known |= set(json.load(open(p, encoding='utf8')))
    res = {}
    for i, p in enumerate(sorted(glob.glob(f'{W}/takes/*.wav'))):
        if i % of != part:
            continue
        name = os.path.basename(p)[:-4]
        if name in known:
            continue
        km = want.get(name.rsplit('-', 1)[0], 'សួស្ដី! ខ្ញុំនឹងប្រាប់អ្នកពីរបៀបលេងល្បែងប្រជាប្រិយខ្មែរ។ ស្ដាប់ឱ្យច្បាស់ រួចយើងលេងជាមួយគ្នា។')
        a, sr = sf.read(p, dtype='float32')
        a = a if a.ndim == 1 else a.mean(1)
        n = int(len(a) * 16000 / sr)
        b = np.interp(np.arange(n) * sr / 16000, np.arange(len(a)), a).astype(np.float32)
        s, _ = ear.transcribe(b, language='km', beam_size=1, without_timestamps=True, condition_on_previous_text=False)
        heard = ''.join(x.text for x in s)
        res[name] = {'wrong': round(wrong(km, heard), 3), 'sec': round(len(a) / sr, 2), 'heard': heard}
    json.dump(res, open(f'{W}/score-{os.getpid()}.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1)
if DO == 'save':
    import glob
    import imageio_ffmpeg

    FF, OUT = imageio_ffmpeg.get_ffmpeg_exe(), 'public/voice'
    score = {}
    for p in glob.glob(f'{W}/score-*.json'):
        score |= json.load(open(p, encoding='utf8'))
    limit, rows = float(sys.argv[3]), {}
    for file, km in unique:
        takes = {k: v for k, v in score.items() if k.rsplit('-', 1)[0] == file}
        best = min(takes, key=lambda k: takes[k]['wrong'])
        if takes[best]['wrong'] > limit:
            print('NOT CLEAR', file, takes[best]['wrong'], spoken(km), '| heard:', takes[best]['heard'])
            continue
        dst = f'{OUT}/{file}.mp3'
        trim = 'silenceremove=start_periods=1:start_threshold=-46dB:start_silence=0.08'
        f = f'highpass=f=70,{trim},areverse,{trim},areverse,afade=t=in:d=0.02,loudnorm=I=-18:TP=-2:LRA=9,apad=pad_dur=0.12'
        subprocess.run([FF, '-v', 'error', '-y', '-i', f'{W}/takes/{best}.wav', '-af', f, '-ar', '24000', '-ac', '1', '-b:a', '48k', '-map_metadata', '-1', dst], check=True)
        h, mi, s = re.search(r'Duration: (\d+):(\d+):([\d.]+)', subprocess.run([FF, '-i', dst], capture_output=True, text=True).stderr).groups()
        rows[file] = round(int(mi) * 60 + float(s), 1)
    with open('src/tutorial/rules.ts', 'w', encoding='utf8', newline='\n') as f:
        f.write("/** Written by tools/voice/rules.py. A computer voice, made with VoxCPM2 by OpenBMB (Apache-2.0). It is nobody's real voice. */\n")
        f.write('export const RULES: Partial<Record<string, { file: string; sec: number }>> = {\n')
        for l in LINES:
            if l['file'] in rows:
                f.write(f"  '{l['key']}': {{ file: '{l['file']}', sec: {rows[l['file']]} }},\n")
        f.write('};\n')
    print(len(rows), 'of', len(unique), 'lines kept')
