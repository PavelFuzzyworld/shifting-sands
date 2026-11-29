#!/bin/sh
# Q333: renders a MusicXML score (or a ready MIDI file) to the game's music files (public/assets/music/<name>.ogg + .m4a), "plain" (as written, no added pedal).
# Usage: tools/music/render-music.sh score.mxl|score.mid soundfont.sf2 name   (the game's: tools/music/scores/musescore-4157506-debussy-reverie.mxl -> reverie,
#        tools/music/scores/mutopia-1510-beethoven-sonata17-adagio.mid -> beethoven-sonata17-adagio)
# Needs: python3 with music21 + mido (a venv: python3 -m venv v && v/bin/pip install music21 mido; set PY=v/bin/python),
#        fluidsynth and ffmpeg with libopus (brew install fluid-synth ffmpeg).
# Soundfont used for the piano pieces (reverie, beethoven-sonata17-adagio): FreePats Upright Piano KW SF2 (CC0), https://freepats.zenvoid.org/Piano/UprightPianoKW/UprightPianoKW-SF2-20220221.7z
# Also copies the MIDI it used to public/assets/music/<name>.mid: the live piano (Q349, src/audio/liveMusic.ts) plays that file; the recorded .ogg / .m4a stay as the fallback.
# Q774 (the fight music): PROGRAM=48 (a General MIDI program) renders the piece on that instrument instead (soundfont = FluidR3_GM.sf2, MIT, never committed): the recorded fallback of a piece that plays on one instrument only
#        (Scherzo on strings); the MIDI shipped beside it stays the plain one. set-tempo.mjs (a tempo into a Mutopia MIDI that has none) runs on the score before this: tools/music/set-tempo.mjs in.mid scores-tempo.mid 160.
# Steps: score -> MIDI (tomidi.py; a .mid is used as it is) -> WAV (fluidsynth, 44.1 kHz) -> leading and trailing silence trimmed (so the loop runs straight on),
# one fixed gain to a -2 dB peak (dynamics as written) -> Opus 96k .ogg and AAC 128k .m4a (iOS Safari before 17 cannot play Ogg; the game tries .ogg first).
set -e
[ $# -eq 3 ] || { echo "usage: $0 score.mxl|score.mid soundfont.sf2 name" >&2; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd); OUT="$HERE/../../public/assets/music"; TMP=$(mktemp -d)
case "$1" in
  *.mid|*.midi) cp "$1" "$TMP/x.mid" ;;  # a ready MIDI (e.g. Mutopia's, made by LilyPond from the .ly beside it)
  *) "${PY:-python3}" "$HERE/tomidi.py" "$1" "$TMP/x.mid" ;;
esac
if [ -n "$PROGRAM" ]; then node "$HERE/force-program.mjs" "$TMP/x.mid" "$TMP/f.mid" "$PROGRAM" >/dev/null; RMID="$TMP/f.mid"; else RMID="$TMP/x.mid"; fi
fluidsynth -ni -q -F "$TMP/x.wav" -r 44100 -g 0.6 "$2" "$RMID"
TRIM="silenceremove=start_periods=1:start_threshold=-60dB,areverse,silenceremove=start_periods=1:start_threshold=-60dB,areverse"
ffmpeg -y -loglevel error -i "$TMP/x.wav" -af "$TRIM" "$TMP/s.wav"
# one fixed gain so the loudest peak is -2 dB (a dynamic loudnorm would flatten the written pp / f contrast)
PEAK=$(ffmpeg -i "$TMP/s.wav" -af volumedetect -f null - 2>&1 | sed -n 's/.*max_volume: \(-*[0-9.]*\) dB.*/\1/p')
ffmpeg -y -loglevel error -i "$TMP/s.wav" -af "volume=$(echo "-2 - ($PEAK)" | bc)dB" -ar 48000 "$TMP/t.wav"
mkdir -p "$OUT"
cp "$TMP/x.mid" "$OUT/$3.mid"
ffmpeg -y -loglevel error -i "$TMP/t.wav" -c:a libopus -b:a 96k "$OUT/$3.ogg"
ffmpeg -y -loglevel error -i "$TMP/t.wav" -c:a aac -b:a 128k -movflags +faststart "$OUT/$3.m4a"
rm -rf "$TMP"
ls -l "$OUT/$3.ogg" "$OUT/$3.m4a"
