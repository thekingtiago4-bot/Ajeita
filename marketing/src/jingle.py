"""Original Ajeita jingle, synthesized from scratch (no samples, no third-party material).

Writes: <out>/ajeita-trilha-30s.wav, <out>/ajeita-vinheta-3s.wav
Tempo 112 BPM, A major, progression I–V–vi–IV; the "a-jei-ta" motif is three rising notes.
"""
import sys, wave
import numpy as np

SR = 44100
BPM = 112
BEAT = 60 / BPM
BAR = 4 * BEAT
rng = np.random.default_rng(7)

def hz(n):  # MIDI → Hz
    return 440.0 * 2 ** ((n - 69) / 12)

def env(n, a=0.005, d=0.3):
    t = np.arange(n) / SR
    e = np.minimum(1, t / a) * np.exp(-t / d)
    return e

def kick(n=int(0.35 * SR)):
    t = np.arange(n) / SR
    f = 45 + 95 * np.exp(-t * 30)
    ph = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(ph) * np.exp(-t * 9)

def clap(n=int(0.22 * SR)):
    t = np.arange(n) / SR
    x = rng.standard_normal(n)
    x = np.diff(np.concatenate([[0], x]))  # crude high-pass
    e = np.exp(-t * 28) + 0.6 * np.exp(-((t - 0.012) % 0.011) * 400) * (t < 0.03)
    # soften: 3-tap smoothing keeps the clap body, cuts the hiss
    x = np.convolve(x * e, np.ones(3) / 3, mode='same')
    return x * 0.28

def shaker(n=int(0.06 * SR)):
    t = np.arange(n) / SR
    x = np.diff(np.concatenate([[0], rng.standard_normal(n)]))
    return x * np.exp(-t * 90) * 0.035

def pluck(freq, dur, bright=0.5):
    n = int(dur * SR)
    p = max(2, int(SR / freq))
    buf = rng.uniform(-1, 1, p)
    out = np.empty(n)
    for i in range(n):
        out[i] = buf[i % p]
        buf[i % p] = 0.5 * (buf[i % p] + buf[(i + 1) % p]) * (0.992 + 0.006 * bright)
    return out * env(n, 0.002, dur * 0.6)

def marimba(freq, dur):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(2 * np.pi * freq * 4 * t) * np.exp(-t * 18)
    return x * env(n, 0.003, 0.35)

def bass(freq, dur):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = np.sin(2 * np.pi * freq * t) + 0.3 * np.sin(2 * np.pi * 2 * freq * t) + 0.12 * np.sign(np.sin(2 * np.pi * freq * t))
    return x * env(n, 0.004, dur * 0.7)

def pad(freqs, dur):
    n = int(dur * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for f in freqs:
        for det in (-0.12, 0.0, 0.12):
            ff = f * 2 ** (det / 12)
            x += ((t * ff) % 1.0) * 2 - 1
    # one-pole low-pass
    y = np.empty(n); a = 0.045; s = 0.0
    for i in range(n):
        s += a * (x[i] - s); y[i] = s
    att = np.minimum(1, t / 0.25); rel = np.minimum(1, (dur - t) / 0.3)
    return y * att * np.clip(rel, 0, 1) / (len(freqs) * 3)

def add(buf, x, at, g=1.0):
    i = int(at * SR)
    if i >= len(buf): return
    x = x[: len(buf) - i]
    buf[i : i + len(x)] += g * x

# A major: I A, V E, vi F#m, IV D (MIDI roots)
CHORDS = [(57, [69, 73, 76]), (52, [68, 71, 76]), (54, [69, 73, 78]), (50, [69, 74, 78])]
MOTIF = [76, 81, 85]  # E5 → A5 → C#6: "a-jei-ta"

def melody_for(bar):
    # per-bar melody (beat offset, midi, beats)
    phrases = [
        [(0, 76, 0.5), (0.5, 81, 0.5), (1, 85, 1.5), (3, 83, 1)],
        [(0, 83, 1), (1, 80, 0.5), (1.5, 76, 1.5), (3, 78, 1)],
        [(0, 81, 0.5), (0.5, 78, 0.5), (1, 81, 1), (2, 85, 1), (3, 83, 1)],
        [(0, 81, 1.5), (1.5, 78, 0.5), (2, 76, 2)],
    ]
    return phrases[bar % 4]

def track(seconds=30.0):
    n = int(seconds * SR)
    drums = np.zeros(n); music = np.zeros(n); padbus = np.zeros(n)
    bars = int(np.ceil(seconds / BAR))
    for b in range(bars):
        t0 = b * BAR
        root, chord = CHORDS[b % 4]
        intro = b < 2
        outro = b >= bars - 1
        if not outro:
            for beat in range(4):
                at = t0 + beat * BEAT
                if not intro or beat in (0, 2):
                    if beat in (0, 2): add(drums, kick(), at, 0.9)
                if not intro and beat in (1, 3): add(drums, clap(), at, 0.55)
                for s in range(4):
                    if not intro or s % 2 == 0:
                        add(drums, shaker(), at + s * BEAT / 4, 0.8 if s % 2 else 0.5)
            # bass 8ths
            if not intro:
                for e in range(8):
                    add(music, bass(hz(root - 12 + (12 if e % 4 == 3 else 0)), BEAT / 2), t0 + e * BEAT / 2, 0.42)
            # arpeggio 8ths
            arp = chord + [chord[1] + 12]
            for e in range(8):
                add(music, pluck(hz(arp[e % 4]), 0.5, 0.4), t0 + e * BEAT / 2, 0.16)
            if b >= 4:
                for (off, m, ln) in melody_for(b):
                    add(music, marimba(hz(m), ln * BEAT + 0.3), t0 + off * BEAT, 0.3)
        add(padbus, pad([hz(x - 12) for x in chord], BAR + (1.5 if outro else 0.05)), t0, 0.5)
    # motif on bar 2 (reveal) and at the end
    for k, m in enumerate(MOTIF):
        add(music, marimba(hz(m), 0.9), 2 * BAR + k * BEAT / 2, 0.42)
        add(music, marimba(hz(m), 1.4), (bars - 1) * BAR + k * BEAT / 2, 0.45)
    add(music, marimba(hz(93), 2.2), (bars - 1) * BAR + 1.5 * BEAT, 0.35)
    # sidechain pumping from kick on pad + music
    t = np.arange(n) / SR
    phase = (t % (2 * BEAT)) / (2 * BEAT)
    duck = 1 - 0.35 * np.exp(-phase * 2 * BEAT * 9)
    mix = drums * 0.6 + music * duck * 1.15 + padbus * duck
    # simple stereo: slap delay on the right
    d = int(0.018 * SR)
    left = mix
    right = np.concatenate([np.zeros(d), mix[:-d]]) * 0.9 + mix * 0.1
    st = np.stack([left, right], 1)
    fade = np.clip((seconds - t) / 1.2, 0, 1)[:, None]
    st = np.tanh(st * 0.9) * fade
    return st / np.max(np.abs(st)) * 0.89

def sonic_logo():
    seconds = 3.2
    n = int(seconds * SR)
    music = np.zeros(n)
    for k, m in enumerate(MOTIF):
        add(music, marimba(hz(m), 1.2), 0.1 + k * 0.17, 0.5)
        add(music, pluck(hz(m - 12), 0.8, 0.6), 0.1 + k * 0.17, 0.2)
    add(music, pad([hz(57), hz(61), hz(64), hz(69)], 2.6), 0.55, 0.9)
    add(music, marimba(hz(93), 2.2), 0.62, 0.3)
    t = np.arange(n) / SR
    music *= np.clip((seconds - t) / 0.8, 0, 1)
    st = np.stack([music, np.concatenate([np.zeros(700), music[:-700]])], 1)
    st = np.tanh(st * 1.2)
    return st / np.max(np.abs(st)) * 0.89

def write(path, st):
    data = (st * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(data.tobytes())

if __name__ == '__main__':
    out = sys.argv[1]
    write(f'{out}/ajeita-trilha-30s.wav', track(14 * BAR))
    write(f'{out}/ajeita-trilha-15s.wav', track(7 * BAR))
    write(f'{out}/ajeita-trilha-19s.wav', track(9 * BAR))
    write(f'{out}/ajeita-vinheta-3s.wav', sonic_logo())
    print('ok')
