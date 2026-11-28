#!/bin/sh
# Q350 regional music (Pavel, 2026-11-27): renders the AREA versions of a piece for the recorded fallback: the same MIDI on another instrument, as public/assets/music/<name>.<instrument>.ogg (Opus 96k, Ogg ONLY: no .m4a;
# a browser that cannot play Ogg keeps the piano everywhere).
# Usage: tools/music/render-area.sh name fluidr3.sf2 piano.sf2 [instrument ...]     (instruments: harp 46, choir 52, flute 73, oboe 68; default all four)
#   name = the stem of an existing public/assets/music/<name>.mid (and <name>.ogg, the piano recording made by render-music.sh from the same MIDI with piano.sf2)
#   fluidr3.sf2 = FluidR3_GM.sf2 (MIT, Debian package fluid-soundfont-gm 3.1-6: usr/share/sounds/sf2/FluidR3_GM.sf2; 148 MB, never committed)
#   piano.sf2 = the CC0 FreePats Upright Piano KW SF2 that rendered the piano recordings (render-music.sh)
# Needs: node (this repo's node_modules), fluidsynth and ffmpeg with libopus (brew install fluid-synth ffmpeg).
# SAMPLE-ALIGNED with the piano recording (the live crossfade between two <audio> elements starts both at the same currentTime): the piano is rendered and trimmed here exactly as render-music.sh does, the
# frame where its trim starts and its length are found (area-offset.mjs), and every instrument is cut at THAT frame for THAT many frames (padded with silence at the tail, never trimmed by its own silence), then one
# fixed gain that makes its INTEGRATED LOUDNESS (EBU R128, ffmpeg ebur128) equal to the shipped piano recording's (public/assets/music/<name>.ogg) of the same piece (one gain per file, so the written dynamics stay; Pavel's crossfade must not jump in level),
# but never above -1 dBTP true peak: a file that would need more stops at the limit and is reported ("limited"), -> Opus 96k .ogg.
set -e
[ $# -ge 3 ] || { echo "usage: $0 name fluidr3.sf2 piano.sf2 [harp|choir|flute|oboe ...]" >&2; exit 1; }
NAME=$1; FLUID=$2; PIANO=$3; shift 3
[ $# -gt 0 ] || set -- harp choir flute oboe
HERE=$(cd "$(dirname "$0")" && pwd); OUT="$HERE/../../public/assets/music"; TMP=$(mktemp -d)
MID="$OUT/$NAME.mid"; [ -f "$MID" ] || { echo "no $MID" >&2; exit 1; }
TRIM="silenceremove=start_periods=1:start_threshold=-60dB,areverse,silenceremove=start_periods=1:start_threshold=-60dB,areverse"
# the piano, as render-music.sh makes it (same fluidsynth gain, same trim), and where its trim starts
fluidsynth -ni -q -F "$TMP/p.wav" -r 44100 -g 0.6 "$PIANO" "$MID"
ffmpeg -y -loglevel error -i "$TMP/p.wav" -af "$TRIM" "$TMP/ps.wav"
ffmpeg -y -loglevel error -i "$TMP/p.wav" -f s16le -ac 2 -ar 44100 "$TMP/p.s16"
ffmpeg -y -loglevel error -i "$TMP/ps.wav" -f s16le -ac 2 -ar 44100 "$TMP/ps.s16"
# integrated loudness (LUFS) or true peak (dBTP) of a file
loud() { ffmpeg -nostats -hide_banner -i "$1" -af ebur128=peak=true -f null - 2>&1 | awk -v k="$2" '$1=="I:"&&k=="I"{v=$2} $1=="Peak:"&&k=="TP"{v=$2} END{print v}'; }
LP=$(loud "$OUT/$NAME.ogg" I) # (the SHIPPED piano recording: render-music.sh gave it its own fixed gain to a -2 dB peak, which a raw render does not have)
set -- $(node "$HERE/area-offset.mjs" "$TMP/p.s16" "$TMP/ps.s16") "$@"
START=$1; LEN=$2; shift 2
echo "$NAME: piano trim starts at frame $START, $LEN frames"
for INST in "$@"; do
  case "$INST" in harp) PROG=46 ;; choir) PROG=52 ;; flute) PROG=73 ;; oboe) PROG=68 ;; *) echo "unknown instrument $INST" >&2; exit 1 ;; esac
  node "$HERE/force-program.mjs" "$MID" "$TMP/$INST.mid" "$PROG" >/dev/null
  fluidsynth -ni -q -F "$TMP/$INST.wav" -r 44100 -g 0.6 "$FLUID" "$TMP/$INST.mid"
  ffmpeg -y -loglevel error -i "$TMP/$INST.wav" -af "atrim=start_sample=$START:end_sample=$((START + LEN)),asetpts=N/SR/TB,apad=whole_len=$LEN,atrim=end_sample=$LEN" "$TMP/$INST-s.wav"
  LI=$(loud "$TMP/$INST-s.wav" I); TP=$(loud "$TMP/$INST-s.wav" TP)
  G=$(echo "$LP - ($LI)" | bc -l); MAXG=$(echo "-1 - ($TP)" | bc -l)
  LIM=""; if [ "$(echo "$G > $MAXG" | bc -l)" = 1 ]; then G=$MAXG; LIM=" LIMITED by the -1 dBTP peak"; fi
  echo "$NAME.$INST: integrated $LI LUFS (piano $LP), gain $(printf %.2f "$G") dB$LIM"
  ffmpeg -y -loglevel error -i "$TMP/$INST-s.wav" -af "volume=${G}dB" -ar 48000 "$TMP/$INST-t.wav"
  ffmpeg -y -loglevel error -i "$TMP/$INST-t.wav" -c:a libopus -b:a 96k "$OUT/$NAME.$INST.ogg"
done
rm -rf "$TMP"
ls -l "$OUT/$NAME".*.ogg
