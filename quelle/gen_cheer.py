# Jubel: viele KI-Stimmen rufen durcheinander, dazu erzeugtes Klatschen
import numpy as np, soundfile as sf, subprocess, pathlib, base64, json
from kokoro_onnx import Kokoro
M = '/home/claude/tts-model/'
k = Kokoro(M + 'kokoro-v1.0.int8.onnx', M + 'voices-v1.0.bin')
R = pathlib.Path(__file__).parent; SR = 24000
rng = np.random.default_rng(180)
voices = ['bm_george','bm_lewis','bm_fable','bm_daniel','am_michael','am_puck','am_fenrir','bf_emma','af_bella','af_sarah']
words = ['Yeah!','Woo!','Yes!','Wahey!','Oh yes!','Whoa!','Come on!']
shouts = []
for i, v in enumerate(voices):
    for w in (words[i % 7], words[(i + 3) % 7]):
        a, sr = k.create(w, voice=v, speed=0.8, lang='en-gb')
        loud = np.flatnonzero(np.abs(a) > 0.01); a = a[loud[0]:loud[-1]]
        shouts.append(a / np.abs(a).max())
print(len(shouts), 'Rufe')

def place(mix, x, at, gain):
    i = int(at * SR); n = min(len(x), len(mix) - i)
    if n > 0: mix[i:i + n] += x[:n] * gain

def crowd(seconds, claps, calls):
    mix = np.zeros(int(seconds * SR))
    env = lambda t: np.interp(t, [0, 0.25, seconds * 0.55, seconds], [0.3, 1, 0.8, 0])
    for _ in range(claps):                       # einzelne Klatscher: kurze gefärbte Rauschimpulse
        n = int(SR * rng.uniform(0.008, 0.022))
        c = rng.standard_normal(n + 2); c = c[2:] - c[:-2] * rng.uniform(0.3, 0.9)
        c *= np.exp(-np.linspace(0, 6, n))
        t = rng.uniform(0, seconds - 0.05)
        place(mix, c, t, 0.05 * env(t) * rng.uniform(0.4, 1.3))
    for j in range(calls):
        s = shouts[rng.integers(len(shouts))]
        rate = rng.uniform(0.9, 1.18)            # Tonhöhe streuen
        s = np.interp(np.arange(0, len(s) - 1, rate), np.arange(len(s)), s)
        place(mix, s, rng.uniform(0.02, seconds * 0.5), rng.uniform(0.12, 0.3))
    noise = np.convolve(rng.standard_normal(len(mix)), np.ones(14) / 14, 'same')  # Raunen
    mix += noise * 0.07 * env(np.arange(len(mix)) / SR)
    fade = int(0.6 * SR); mix[-fade:] *= np.linspace(1, 0, fade)
    return np.tanh(mix * 1.6 / np.abs(mix).max() * 1.4) * 0.8

for name, args in dict(jubel=(2.2, 420, 18), jubel180=(3.6, 900, 48)).items():
    sf.write('/tmp/c.wav', crowd(*args), SR)
    out = R / 'audio-extra' / f'{name}.mp3'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', '/tmp/c.wav', '-ac', '1', '-b:a', '56k', str(out)], check=True)
    print(name, out.stat().st_size)
