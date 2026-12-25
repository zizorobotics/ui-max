# After record.mjs: cuts the blank seconds before the page appears off the start of each video (so both run 15-18 s),
# brings the phone video to 780 x 1688, and makes a strip of three moments of the landscape one to look at.
#   sh projects/yascuts-v1/record-trim.sh <seconds off landscape> <seconds off mobile>
cd projects/yascuts-v1/videos || exit 1
rm -f m-*.png
ffmpeg -y -loglevel error -ss "$1" -i homepage-landscape.mp4 -c:v libx264 -pix_fmt yuv420p -crf 19 -movflags +faststart l.mp4 && mv l.mp4 homepage-landscape.mp4
ffmpeg -y -loglevel error -ss "$2" -i homepage-mobile.mp4 -vf scale=780:1688 -c:v libx264 -pix_fmt yuv420p -crf 19 -movflags +faststart m.mp4 && mv m.mp4 homepage-mobile.mp4
for n in landscape mobile; do
  echo "$n: $(ffprobe -v error -show_entries format=duration,size -of csv=p=0 homepage-$n.mp4)"
done
for t in 0.5 2.0 4.0; do ffmpeg -y -loglevel error -ss $t -i homepage-landscape.mp4 -frames:v 1 -vf scale=640:-1 c-$t.png; done
ffmpeg -y -loglevel error -i c-0.5.png -i c-2.0.png -i c-4.0.png -filter_complex hstack=inputs=3 strip.png
rm c-*.png
