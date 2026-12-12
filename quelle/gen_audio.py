import numpy as np, soundfile as sf, subprocess, pathlib, base64, json
from kokoro_onnx import Kokoro
M = '/home/claude/tts-model/'
k = Kokoro(M + 'kokoro-v1.0.int8.onnx', M + 'voices-v1.0.bin')
R = pathlib.Path(__file__).parent; A = R / 'audio'
ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = '_ _ twenty thirty forty fifty sixty seventy eighty ninety'.split()
def word(n):
    if n < 20: return ONES[n]
    if n < 100: return TENS[n // 10] + ('-' + ONES[n % 10] if n % 10 else '')
    return ONES[n // 100] + ' hundred' + (' and ' + word(n % 100) if n % 100 else '')
clips = {f'n{n}': (word(n).capitalize() + ('!' if n >= 100 else '.'), 0.85 if n >= 140 else 0.95) for n in range(181)}
clips.update({f'r{n}': (f'You require {word(n)}.', 1.0) for n in range(1, 171)})
for key, text in dict(noscore='No score.', bust='Bust! No score.', leg='Game shot, and the leg!', set='Game shot, and the set!',
        match='Game shot, and the match!', draw="Game over. It's a draw.", gameon='Game on!', checkout='Checkout!', nocheckout='No checkout.',
        hit='hit.', hits='hits.', minus='Minus', points='points.', winner='We have a winner!').items():
    clips[key] = (text, 0.85 if key in ('leg', 'set', 'match', 'gameon') else 0.95)
for key, (text, speed) in clips.items():
    out = A / f'{key}.mp3'
    if out.exists(): continue
    a, sr = k.create(text, voice='bm_george', speed=speed, lang='en-gb')
    loud = np.flatnonzero(np.abs(a) > 0.008)
    a = a[max(0, loud[0] - 300): loud[-1] + 1800]
    a = a * (0.95 / max(0.01, np.abs(a).max()))
    sf.write('/tmp/clip.wav', a, sr)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', '/tmp/clip.wav', '-ac', '1', '-b:a', '40k', str(out)], check=True)
data = {key: base64.b64encode((A / f'{key}.mp3').read_bytes()).decode() for key in clips}
(R / 'clips.js').write_text('const CLIPS=' + json.dumps(data, separators=(',', ':')) + ';\n')
print(len(data), 'Aufnahmen', (R / 'clips.js').stat().st_size // 1024, 'KB')
