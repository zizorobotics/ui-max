"""Writes piece.json for arena-35125526 (the stacked-outline tube). The spines are read by eye off a gridded copy of the
reference (measure/grid.png, crop_loop.png); the square off its edges (pixel coverage). Everything else is data in the
document: two `stamp` systems (plugins/system/stamp) for the tube, the silhouette as a fat round-capped black stroke on
the spine moved up-left, ears as dots, the square, a stand-in cartoon face (ellipses and pen lines, not the character
of the reference), a stand-in logo.

python sketches/fourth-wall/35125526-stamp-tube/build.py
"""
import json
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))

# the tube's spine, tail (the top of the thin strip) to the head, and the exit tube left to right
SPINE_A = [[568, 378], [564, 420], [556, 470], [540, 530], [512, 580], [478, 612], [446, 606], [432, 560], [440, 500],
           [468, 430], [512, 350], [560, 270], [598, 205], [610, 160], [592, 128], [556, 118], [515, 135], [482, 175],
           [448, 235], [410, 300], [372, 365], [335, 425], [300, 472], [266, 506], [232, 522], [208, 506], [202, 462],
           [212, 400], [232, 330], [256, 265], [278, 222], [296, 192]]


def shares(points):
    """the share of the spine's length at every point (to place scale keys on sections)"""
    from math import hypot
    cum = [0.0]
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        cum.append(cum[-1] + hypot(x1 - x0, y1 - y0))
    return [c / cum[-1] for c in cum]
SPINE_B = [[490, 524], [560, 526], [640, 529], [715, 530], [784, 522]]
SIL_SHIFT = [-52, -52]


def notched_ellipse(rx, ry, depth, half, at_y, n=96):
    """an ellipse (rx along the spine, ry across) with a small V notch on its tail side (-x) at across-offset at_y:
    the chin of the head outline the reference stamps"""
    pts = []
    for k in range(n):
        a = 2 * math.pi * k / n
        x, y = rx * math.cos(a), ry * math.sin(a)
        if x < 0 and abs(y - at_y) < half:
            x += depth * (1 - abs(y - at_y) / half)
        pts.append([round(x, 3), round(y, 3)])
    return pts


def main():
    stamp = {"shape": "polygon", "points": notched_ellipse(22, 46, 7, 8, 16), "fill": "#ffffff", "stroke": "#000000", "strokeWidth": 3.4}
    doc = {
        "name": "35125526-stamp-tube",
        "ref": "arena-35125526",
        "label": "system/stamp (new plugin): one outline pressed every 8 px along a drawn spine, each copy over the last, so the line becomes a tube",
        "width": 886, "height": 694, "fps": 1, "loop": 1, "seed": 1,
        "plugins": ["system/stamp"],
        "background": "#ffffff",
        "systems": {
            "silhouette": {
                "type": "strokes",
                "paths": [
                    # the left lobe, the bump over the square and the bulb at the right: the parts that show; behind the
                    # square everything is black anyway (read off measure/grid.png: left edge x 88 at y 400, bump top y 32)
                    {"points": [[232, 150], [196, 210], [170, 275], [152, 340], [146, 400], [156, 448], [190, 476], [250, 470]], "smooth": "smooth", "width": 122},
                    {"points": [[392, 140], [432, 98], [494, 80], [556, 86], [600, 118], [612, 150]], "smooth": "smooth", "width": 100},
                    {"points": [[660, 442], [738, 440]], "smooth": "linear", "width": 64},
                ],
                "dots": [{"at": [207, 124], "size": 58}, {"at": [300, 79], "size": 56}],
                "cap": "round", "join": "round", "color": "#000000", "blend": "alpha", "gamma": "srgb",
            },
            "square": {"type": "shape", "gamma": "srgb", "shapes": [{"shape": "box", "rect": [244.24, 94.24, 450.0, 517.3], "fill": "#000000"}]},
            "tube": {
                "type": "stamp", "path": {"points": SPINE_A, "smooth": "smooth"}, "spacing": 8.0, "shape": stamp,
                "scale": [[0, 0.28], [0.07, 0.5], [0.12, 0.85], [0.2, 1.0], [0.4, 0.95], [0.47, 0.8], [0.55, 0.6], [0.72, 0.6],
                          [0.8, 0.9], [0.86, 1.0], [1, 1.0]],
                "gamma": "srgb",
            },
            "exit": {
                "type": "stamp", "path": {"points": SPINE_B, "smooth": "smooth"}, "spacing": 10.0, "shape": stamp,
                "scale": [0.85, 0.9], "gamma": "srgb",
            },
            "face": {
                "type": "shape", "gamma": "srgb",
                "shapes": [
                    {"shape": "ellipse", "at": [297, 165], "r": [54, 50], "rotate": -12, "fill": "#ffffff", "stroke": "#000000", "strokeWidth": 2.6},
                    {"shape": "ellipse", "at": [292, 152], "r": [8, 15], "rotate": -10, "fill": "#ffffff", "stroke": "#000000", "strokeWidth": 2.2},
                    {"shape": "ellipse", "at": [294, 160], "r": [3.6, 6], "fill": "#000000"},
                    {"shape": "ellipse", "at": [318, 187], "r": [16, 11], "rotate": -20, "fill": "#000000"},
                ],
            },
            "pen": {
                "type": "strokes", "width": 2.4, "cap": "round", "color": "#000000", "gamma": "srgb",
                "paths": [
                    {"points": [[310, 158], [318, 152], [327, 156]], "smooth": "smooth"},
                    {"points": [[262, 192], [280, 205], [303, 207], [322, 200]], "smooth": "smooth"},
                    {"points": [[704, 68], [718, 54], [732, 68], [718, 82]], "closed": True, "width": 1.8},
                    {"points": [[712, 62], [724, 74]], "width": 1.8},
                    {"points": [[724, 62], [712, 74]], "width": 1.8},
                    {"points": [[730, 56], [742, 68], [730, 80]], "width": 1.8},
                    {"points": [[735, 56], [747, 68], [735, 80]], "width": 1.8},
                ],
            },
        },
        "display": {"flat": True},
        "source": ["reference: the tube's two spines (37 points) and the silhouette's visible pieces, read by eye off a gridded copy",
                   "reference: the square's edges, measured from pixel coverage"],
        "note": "op & warp / process: an Illustrator blend. One outline (an ellipse with the small chin notch of the head it repeats) is pressed every 3.6 px along a drawn spine, turned with it, each copy white with a black edge over the one before, tail first, so the visible slivers are the tail-side edges and the line becomes a body (the system/stamp plugin, two spines: the main loop and the exit tube in front of the thin strip). Behind: the black square and a flat black silhouette, the same spine moved up-left and drawn as one fat round-capped stroke with two ear discs. A stand-in cartoon face (ellipses and pen lines) caps the head; the logo is a stand-in diamond. Refuses: grain, blur, shading.",
    }
    with open(os.path.join(HERE, 'piece.json'), 'w', encoding='utf-8') as fh:
        json.dump(doc, fh, indent=1)
    print('wrote piece.json')


if __name__ == '__main__':
    main()
