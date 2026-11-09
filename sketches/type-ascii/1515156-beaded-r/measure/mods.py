"""Which optional Python modules are installed here (cv2, matplotlib, skimage)."""
import importlib

for m in ["cv2", "matplotlib", "skimage", "shapely"]:
    try:
        importlib.import_module(m)
        print(m, "yes")
    except Exception as e:
        print(m, "no", type(e).__name__)
