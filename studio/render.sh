#!/bin/bash
# Paints every plate. About half an hour on a laptop RTX 4060.
#   studio/render.sh [out] [samples]
cd "$(dirname "$0")/.."
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.2/blender.exe}"; OUT="${1:-studio/renders}"; S="${2:-320}"
for L in wide tall; do
  "$B" -b --factory-startup --python studio/room.py -- --layout $L --samples $S --out "$OUT" \
    --plate depth,sash_lamp,sash_night,sash_morning,latch_lamp,latch_night,latch_morning,room_lamp,room_night,room_morning,cat_lamp,cat_night,cat_morning,paper_lamp,paper_night,paper_morning,keys0_lamp,keys0_night,keys0_morning,keys1_lamp,keys1_night,keys1_morning,keys2_lamp,keys2_night,keys2_morning | grep -E "PLATE|Error|Traceback"
  "$B" -b --factory-startup --python studio/street.py -- --layout $L --out "$OUT" | grep -E "PLATE|Error|Traceback"
done
"$B" -b --factory-startup --python studio/street.py -- --layout front --out "$OUT" | grep -E "PLATE|Error|Traceback"
python studio/encode.py "$OUT" assets/room
