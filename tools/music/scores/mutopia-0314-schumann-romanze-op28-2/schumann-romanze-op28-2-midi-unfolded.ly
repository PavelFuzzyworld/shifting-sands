% Shifting Sands (Q596): not from Mutopia. Mutopia's MIDI plays each repeated section once; this file makes the MIDI with the repeats
% played as written (\unfoldRepeats), same tempo. Made with: lilypond -s schumann-romanze-op28-2-midi-unfolded.ly (LilyPond 2.26),
% output renamed to ../mutopia-0314-schumann-romanze-op28-2-unfolded.mid.
\version "2.18.2"
\include "schumann-romanze-op28-2-notes.ly"
\score { \unfoldRepeats \thePianoStaff \midi { \tempo 8 = 100 } }
