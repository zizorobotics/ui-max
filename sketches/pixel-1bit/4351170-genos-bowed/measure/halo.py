"""Is the figure's outline a halo (a 1-cell white line, a 1-cell black gap, then the mass)? Measured on measure/art.npy.
O = the black ground connected to the picture's border (4-connected); L = white cells touching O (the outline);
G = black cells not in O touching L (a gap behind the outline); M = white cells not in L touching G (the mass).
Prints the share of the outline with a gap behind it and the share of the gap with mass behind it.
usage: python halo.py <measure dir> (pixel-craft-2, 2026-11-09)"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage as ndi

M_DIR = Path(sys.argv[1])
art = np.load(M_DIR / 'art.npy').astype(bool)
black = ~art
lab, n = ndi.label(black)
border = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
O = np.isin(lab, list(border))
cross = ndi.generate_binary_structure(2, 1)
L = art & ndi.binary_dilation(O, cross)
G = black & ~O & ndi.binary_dilation(L, cross)
Mass = art & ~L & ndi.binary_dilation(G, cross)
L_gap = L & ndi.binary_dilation(G, cross)
G_mass = G & ndi.binary_dilation(Mass, cross)
out = {'outline_cells': int(L.sum()), 'outline_with_gap_behind': round(float(L_gap.sum() / max(1, L.sum())), 3),
       'gap_cells': int(G.sum()), 'gap_with_mass_behind': round(float(G_mass.sum() / max(1, G.sum())), 3),
       'ground_components': len(border)}
print(json.dumps(out))
