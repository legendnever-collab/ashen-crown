"""Render a compact mono arrangement of each original score for native audio playback."""
import json
import math
import subprocess
from pathlib import Path

import numpy as np

root = Path(__file__).resolve().parent.parent
scores = json.loads(subprocess.check_output([
    "node", "--input-type=module", "-e",
    "import {SCORE} from './src/audio/score.js';console.log(JSON.stringify(SCORE))"
], cwd=root))
output = root / "src/assets/music"
output.mkdir(exist_ok=True)
rate = 24000
intervals = {"M": [0, 4, 7], "m": [0, 3, 7], "sus": [0, 5, 7], "7": [0, 4, 7, 10]}
for scene, score in scores.items():
    step = 30 / score["tempo"]
    melody = score["melody"]
    bars = score["chords"]
    beats = math.lcm(len(bars)*8, sum(d for _, d in melody))
    samples = round(beats * step * rate)
    mix = np.zeros(samples)
    def note(start, duration, pitch, level, overtone):
        n = round(duration*rate)
        t = np.arange(n)/rate
        phase = 2*np.pi*440*2**((pitch-69)/12)*t
        envelope = np.minimum(1,t/.025)*np.minimum(1,(duration-t)/.08)*np.exp(-1.2*t/duration)
        indices = (round(start*step*rate)+np.arange(n)) % samples
        mix[indices] += level*envelope*(np.sin(phase)+overtone*np.sin(phase*2))
    pos = 0
    while pos < beats:
        for pitch, length in melody:
            if pitch: note(pos, length*step*.96, pitch, .28, .18)
            pos += length
    for pos in range(0,beats,8):
        chord=bars[(pos//8)%len(bars)]
        for i,tone in enumerate(intervals[chord["q"]][:3]):
            note(pos,step*7.9,48+chord["root"]+tone,.055,.17)
            if score["arp"]: note(pos+i*2,step*1.65,60+chord["root"]+tone,.085,.3)
        for downbeat in (0,4): note(pos+downbeat,step*2.7,36+chord["root"],.18,.2)
    subprocess.run(["ffmpeg","-v","error","-y","-f","s16le","-ar",str(rate),"-ac","1","-i","pipe:0",
                    "-codec:a","libmp3lame","-b:a","48k",str(output/(scene+".mp3"))],
                   input=(np.clip(mix,-1,1)*32767).astype("<i2").tobytes(),check=True)
