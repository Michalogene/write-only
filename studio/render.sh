#!/bin/bash
# Paints every plate. About half an hour on a laptop RTX 4060.
#   studio/render.sh [out] [samples]
cd "$(dirname "$0")/.."
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.2/blender.exe}"; OUT="${1:-studio/renders}"; S="${2:-320}"
for L in wide tall; do
  "$B" -b --factory-startup --python studio/room.py -- --layout $L --samples $S --out "$OUT" \
    --plate room_lamp,room_night,room_morning,cat_lamp,cat_night,cat_morning,paper_lamp,paper_night,paper_morning,keys_lamp,keys_night,keys_morning | grep -E "PLATE|Error|Traceback"
  "$B" -b --factory-startup --python studio/street.py -- --layout $L --out "$OUT" | grep -E "PLATE|Error|Traceback"
done
python studio/encode.py "$OUT" assets/room
