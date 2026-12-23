#!/bin/bash
# The film, picture and sound. studio/film/make.sh out.mp4   (the room has to be running on localhost:4174)
D=studio/renders/film; node studio/film/shoot.mjs film $D/picture.mp4 && python studio/film/sound.py $D/cues.json $D/sound.wav && \
ffmpeg -y -v error -i $D/picture.mp4 -i $D/sound.wav -c:v libx264 -preset slow -crf 15 -maxrate 24M -bufsize 48M -profile:v high -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 -g 60 -c:a aac -b:a 320k -ar 48000 -movflags +faststart -shortest "$1"
