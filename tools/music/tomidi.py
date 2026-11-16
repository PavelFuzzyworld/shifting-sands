"""MusicXML (.mxl / .musicxml) -> MIDI for tools/music/render-music.sh (Q333).

The Reverie score has text-only tempo marks (no number: music21 cannot write those) and a key signature with no sharps count;
both are repaired here. Usage: python3 tomidi.py score.mxl out.mid
"""
import sys
from music21 import converter, key, tempo

s = converter.parse(sys.argv[1])
last = 80
for m in s.recurse().getElementsByClass(tempo.MetronomeMark):
    n = m.number or m.numberSounding
    if n is None:
        m.number = last  # a text-only mark keeps the tempo before it
    else:
        last = m.number = n
for k in list(s.recurse().getElementsByClass(key.KeySignature)):
    if k.sharps is None:
        k.activeSite.remove(k)  # (MIDI cannot express it; the notes already carry their pitches)
secs = sum(float(b - a) * 60 / m.getQuarterBPM() for a, b, m in s.metronomeMarkBoundaries())
print('length (s):', round(secs, 1))
s.write('midi', fp=sys.argv[2])
