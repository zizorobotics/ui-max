"""Sticks whose middle lies in the title band, with their colours: python measure/undertitle.py <caps.json>"""
import json
import sys

caps = json.load(open(sys.argv[1]))['capsules']
for i, c in enumerate(caps):
    mx, my = (c['from'][0] + c['to'][0]) / 2, (c['from'][1] + c['to'][1]) / 2
    if 95 <= mx <= 445 and 262 <= my <= 306:
        print(i, c['from'], c['to'], c['r'], c['c1'], c['c2'])
