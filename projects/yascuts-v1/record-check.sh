# Measures whether the recorded videos move while the page is held on the hero (before the scroll starts at 6 s).
#   sh projects/yascuts-v1/record-check.sh
cd projects/yascuts-v1/videos || exit 1
for n in landscape mobile; do
  for t in 6.0 6.5 7.0; do ffmpeg -y -loglevel error -ss $t -i homepage-$n.mp4 -frames:v 1 m-$n-$t.png; done
  echo "== $n: 6.0 s vs 6.5 s"; python "$1" m-$n-6.0.png m-$n-6.5.png
  echo "== $n: 6.5 s vs 7.0 s"; python "$1" m-$n-6.5.png m-$n-7.0.png
done
