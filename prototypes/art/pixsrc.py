# Pixel art source → src/pixeldata.js (and a preview sheet).
# Parts are small grids placed at (x, y) inside a frame; frames are lists of parts.
import json, sys

PALETTE = {
    'k': '#1b1626', 'T': '@T', 't': '@t', 'L': '@L',
    's': '#f2c29b', 'S': '#c98a68', 'h': '#5a3a26',
    'g': '#3d424d', 'G': '#8b94a5', 'b': '#7a5232', 'B': '#4e331f',
    'p': '#3a3f4a', 'P': '#575e6b', 'o': '#26211d',
    'w': '#f4f0e6', 'y': '#ffcf4a', 'Y': '#c48a1c',
    'f': '#fff6b0', 'F': '#ffa236', 'r': '#e3e9f0', 'R': '#9aa6b5',
    'c': '#4d473e', 'C': '#6e665a',
}
TEAMS = [
    {'T': '#3b7cf2', 't': '#1d4497', 'L': '#93c4ff'},
    {'T': '#e8452f', 't': '#8e2015', 'L': '#ffa08c'},
]

P = {}
def part(name, rows):
    w = max(len(r) for r in rows)
    P[name] = [r.ljust(w, '.') for r in rows]

# ---------- infantry (16x16, facing right) ----------
part('helmet', [
    '..kkkkk..',
    '.kTTTLLk.',
    'kTTTTTLLk',
    'kttttttttk',
])
part('face', [
    '.ksssksk',
    '.kSssssk',
    '..kkkkk.',
])
part('torso', [
    '.kkTTTTTkk.',
    'kTTTLLTTTtk',
    'ksTTTTTTTsk',
    'kkttTTTttkk',
    '.kbbbBbbbk.',
])
part('legs_stand', [
    'kppkkppk',
    'kppkkPpk',
    'kook.kook',
    '.kk...kk',
])
part('legs_a', [
    '.kppkkppk.',
    'kppk..kPpk',
    'kook...kook',
    '.kk.....kk.',
])
part('legs_b', [
    'kppkppk.',
    '.kpppk..',
    '.kookk..',
    '..kkk...',
])
part('rifle', [
    '.....kkkkkk',
    '....kgGGGGGk',
    '..kkgkkkkkk.',
    '.kbbk......',
    '.kk........',
])
part('flash', [
    '.f.',
    'fFf',
    '.fF',
])
part('flash_big', [
    '..f..',
    '.fFf.',
    'fFwFf',
    '.fFf.',
    '..f..',
])
part('knife', [
    '....kk',
    '...krk',
    '..krRk',
    '.krRk.',
    'kbbk..',
    'kkk...',
])
part('knife_swing', [
    'kkkkkkk..',
    'kbbrrrrk.',
    'kkkRRRrrk',
    '...kkkkk.',
])
part('vest', [
    'kTTTTTk',
    'kLtttLk',
])
part('corpse', [
    '...kkkk.kkkk....',
    '.kkttTTkTTTTkkk.',
    'kcCttTTTTTttkoo.',
    '.kkkkkkkkkkkkkk.',
])
part('fall', [
    '....kkkkk.',
    '...kTTTLLk',
    '..kttTTTLk',
    '.kTTTTTtk.',
    'kpkttTTtk.',
    'kook.kkk..',
    '.kk.......',
])

# ---------- heavy (20x20) ----------
part('h_helmet', [
    '...kkkkkk...',
    '..kTTTTLLk..',
    '.kTTTTTTLLk.',
    'kttttttttttk',
    'kgkssskssk..',
    '.kkSsssssk..',
    '...kkkkkk...',
])
part('h_torso', [
    '..kkkkkkkkkk..',
    '.kLLTTTTTTLLk.',
    'kBkTTTLLTTTTtk',
    'kBkTTTTTTTTTtk',
    'kBkttTTTTTTttk',
    'kBkkttttttttk.',
    '.kk.kbbbbbbk..',
])
part('h_legs', [
    'kpppkkpppk',
    'kpppk.kPpk',
    'koook.kook',
    '.kkk...kk.',
])
part('h_legs_a', [
    '.kpppkkpppk.',
    'kpppk...kPpk',
    'koook...koook',
    '.kkk.....kkk.',
])
part('cannon', [
    '...kkkkkkkkkk',
    '..kgGGGGGGGGGk',
    'kkkgggggggggkk',
    'kGGkkkkkkkkk..',
    'kgk...........',
])

# ---------- commander (20x20) ----------
part('cap', [
    '...kkkkkk...',
    '..kttttttk..',
    '.kTTTyTTTLk.',
    '.kTTTTTTTTkkk',
    '..kkkkkkkkkk.',
    '..kssskssk...',
    '..kSssssk....',
    '...kkkkk.....',
])
part('coat', [
    '..kkkkkkkk...',
    '.kTTyTTTTTkk.',
    'kTTTTTTTyTTtk',
    'ksTTTTTTTTTsk',
    'kttTTTTTTTttk',
    'kttTTkkTTTttk',
    '.kttk..kttk..',
])
part('cape', [
    'kk...',
    'ktk..',
    'kttk.',
    'kttk.',
    'ktttk',
    'kkkkk',
])
part('c_legs', [
    'kppk.kppk',
    'kppk.kPpk',
    'kook.kook',
    '.kk...kk.',
])
part('c_legs_a', [
    '.kppk..kppk.',
    'kppk....kPpk',
    'kook.....kook',
    '.kk.......kk.',
])
part('pistol', [
    '...kkkkk',
    'kkkgGGGk',
    'kbkkkkk.',
    'kk......',
])

# ---------- vanguard (20x20) ----------
part('v_helmet', [
    '...kkkkkk....',
    '..kTTTTLLk...',
    '.kTTTTTTLLk..',
    '.kttttttttk..',
    '.kkgkkgkkkk..',
    '..kssksssk...',
    '...kkkkkk....',
])
part('v_torso', [
    '.kkkkkkkkkkk.',
    'kLLTTTTTTTLLk',
    'kTTTLLTTTTTtk',
    'kTTTTTTTTTTtk',
    'kttTTTTTTTttk',
    '.kkttttttttk.',
    '..kbbbybbbk..',
])
part('shield', [
    '.kkkkk.',
    'kLLLLLk',
    'kLTTTLk',
    'kyTTTyk',
    'kTyTyTk',
    'kTTyTTk',
    'kTTTTtk',
    '.kTTtk.',
    '..kkk..',
])
part('sword', [
    '.......kk',
    '......krk',
    '.....krRk',
    '....krRk.',
    '...krRk..',
    'kkkrRk...',
    'kyykk....',
    'kkk......',
])
part('sword_swing', [
    'kkkkkkkkkkkk.',
    'kyykrrrrrrrRk',
    'kkkkRRRRRRkk.',
    '....kkkkkk...',
])

def F(*items):
    return [list(i) for i in items]

SPRITES = {
    'rifleman': {'size': [16, 16], 'anchor': [8, 14], 'anims': {
        'idle': {'fps': 2, 'frames': [
            F(('legs_stand', 4, 12), ('torso', 2, 7), ('helmet', 3, 1), ('face', 4, 4), ('rifle', 5, 7)),
            F(('legs_stand', 4, 12), ('torso', 2, 8), ('helmet', 3, 2), ('face', 4, 5), ('rifle', 5, 8)),
        ]},
        'move': {'fps': 8, 'frames': [
            F(('legs_a', 3, 12), ('torso', 2, 7), ('helmet', 3, 1), ('face', 4, 4), ('rifle', 5, 7)),
            F(('legs_b', 4, 12), ('torso', 2, 6), ('helmet', 3, 0), ('face', 4, 3), ('rifle', 5, 6)),
        ]},
        'attack': {'fps': 10, 'frames': [
            F(('legs_stand', 4, 12), ('torso', 2, 7), ('helmet', 3, 1), ('face', 4, 4), ('rifle', 4, 7), ('flash_big', 15, 6)),
            F(('legs_stand', 4, 12), ('torso', 2, 7), ('helmet', 3, 1), ('face', 4, 4), ('rifle', 5, 7), ('flash', 16, 7)),
            F(('legs_stand', 4, 12), ('torso', 2, 7), ('helmet', 3, 1), ('face', 4, 4), ('rifle', 5, 7)),
        ]},
        'dead': {'fps': 6, 'loop': False, 'frames': [
            F(('fall', 3, 8)),
            F(('corpse', 0, 11)),
        ]},
    }},
    'assault': {'size': [16, 16], 'anchor': [8, 14], 'anims': {
        'idle': {'fps': 2, 'frames': [
            F(('legs_stand', 4, 12), ('torso', 2, 7), ('vest', 4, 8), ('helmet', 3, 1), ('face', 4, 4), ('knife', 10, 5)),
            F(('legs_stand', 4, 12), ('torso', 2, 8), ('vest', 4, 9), ('helmet', 3, 2), ('face', 4, 5), ('knife', 10, 6)),
        ]},
        'move': {'fps': 10, 'frames': [
            F(('legs_a', 3, 12), ('torso', 2, 7), ('vest', 4, 8), ('helmet', 3, 1), ('face', 4, 4), ('knife', 10, 5)),
            F(('legs_b', 4, 12), ('torso', 2, 6), ('vest', 4, 7), ('helmet', 3, 0), ('face', 4, 3), ('knife', 10, 4)),
        ]},
        'attack': {'fps': 10, 'frames': [
            F(('legs_a', 3, 12), ('torso', 3, 7), ('vest', 5, 8), ('helmet', 4, 1), ('face', 5, 4), ('knife_swing', 10, 8)),
            F(('legs_a', 3, 12), ('torso', 3, 7), ('vest', 5, 8), ('helmet', 4, 1), ('face', 5, 4), ('knife', 11, 5)),
        ]},
        'dead': {'fps': 6, 'loop': False, 'frames': [F(('fall', 3, 8)), F(('corpse', 0, 11))]},
    }},
    'heavy': {'size': [20, 20], 'anchor': [10, 18], 'anims': {
        'idle': {'fps': 2, 'frames': [
            F(('h_legs', 5, 15), ('h_torso', 3, 9), ('h_helmet', 4, 2), ('cannon', 6, 10)),
            F(('h_legs', 5, 15), ('h_torso', 3, 10), ('h_helmet', 4, 3), ('cannon', 6, 11)),
        ]},
        'move': {'fps': 6, 'frames': [
            F(('h_legs_a', 4, 15), ('h_torso', 3, 9), ('h_helmet', 4, 2), ('cannon', 6, 10)),
            F(('h_legs', 5, 15), ('h_torso', 3, 8), ('h_helmet', 4, 1), ('cannon', 6, 9)),
        ]},
        'attack': {'fps': 8, 'frames': [
            F(('h_legs', 5, 15), ('h_torso', 3, 9), ('h_helmet', 4, 2), ('cannon', 4, 10), ('flash_big', 19, 9)),
            F(('h_legs', 5, 15), ('h_torso', 3, 9), ('h_helmet', 4, 2), ('cannon', 5, 10), ('flash', 20, 10)),
            F(('h_legs', 5, 15), ('h_torso', 3, 9), ('h_helmet', 4, 2), ('cannon', 6, 10)),
        ]},
        'dead': {'fps': 6, 'loop': False, 'frames': [F(('fall', 5, 11)), F(('corpse', 2, 15))]},
    }},
    'commander': {'size': [20, 20], 'anchor': [10, 18], 'anims': {
        'idle': {'fps': 2, 'frames': [
            F(('cape', 2, 9), ('c_legs', 6, 15), ('coat', 4, 8), ('cap', 4, 1), ('pistol', 12, 10)),
            F(('cape', 2, 10), ('c_legs', 6, 15), ('coat', 4, 9), ('cap', 4, 2), ('pistol', 12, 11)),
        ]},
        'move': {'fps': 8, 'frames': [
            F(('cape', 1, 9), ('c_legs_a', 5, 15), ('coat', 4, 8), ('cap', 4, 1), ('pistol', 12, 10)),
            F(('cape', 2, 8), ('c_legs', 6, 15), ('coat', 4, 7), ('cap', 4, 0), ('pistol', 12, 9)),
        ]},
        'attack': {'fps': 10, 'frames': [
            F(('cape', 2, 9), ('c_legs', 6, 15), ('coat', 4, 8), ('cap', 4, 1), ('pistol', 13, 9), ('flash', 20, 8)),
            F(('cape', 2, 9), ('c_legs', 6, 15), ('coat', 4, 8), ('cap', 4, 1), ('pistol', 12, 10)),
        ]},
        'dead': {'fps': 6, 'loop': False, 'frames': [F(('fall', 5, 11)), F(('corpse', 2, 15))]},
    }},
    'vanguard': {'size': [20, 20], 'anchor': [10, 18], 'anims': {
        'idle': {'fps': 2, 'frames': [
            F(('sword', 1, 4), ('h_legs', 5, 15), ('v_torso', 3, 9), ('v_helmet', 4, 2), ('shield', 12, 8)),
            F(('sword', 1, 5), ('h_legs', 5, 15), ('v_torso', 3, 10), ('v_helmet', 4, 3), ('shield', 12, 9)),
        ]},
        'move': {'fps': 8, 'frames': [
            F(('sword', 1, 4), ('h_legs_a', 4, 15), ('v_torso', 3, 9), ('v_helmet', 4, 2), ('shield', 12, 8)),
            F(('sword', 1, 3), ('h_legs', 5, 15), ('v_torso', 3, 8), ('v_helmet', 4, 1), ('shield', 12, 7)),
        ]},
        'attack': {'fps': 9, 'frames': [
            F(('h_legs_a', 4, 15), ('v_torso', 4, 9), ('v_helmet', 5, 2), ('shield', 13, 8), ('sword_swing', 8, 6)),
            F(('h_legs_a', 4, 15), ('v_torso', 4, 9), ('v_helmet', 5, 2), ('shield', 14, 8)),
            F(('sword', 1, 4), ('h_legs', 5, 15), ('v_torso', 3, 9), ('v_helmet', 4, 2), ('shield', 12, 8)),
        ]},
        'dead': {'fps': 6, 'loop': False, 'frames': [F(('fall', 5, 11)), F(('corpse', 2, 15))]},
    }},
}

data = {'format': 'proxy-war-pixel', 'version': 1, 'palette': PALETTE, 'teams': TEAMS, 'parts': {k: v for k, v in P.items()}, 'sprites': SPRITES}

for name, rows in P.items():
    for r in rows:
        for ch in r:
            if ch != '.' and ch not in PALETTE: sys.exit(f'{name}: unknown color {ch}')
for sn, sp in SPRITES.items():
    for an, a in sp['anims'].items():
        for fr in a['frames']:
            for it in fr:
                if it[0] not in P: sys.exit(f'{sn}.{an}: unknown part {it[0]}')

open('src/pixeldata.js', 'w').write('const PIXDATA = ' + json.dumps(data, ensure_ascii=False) + ';\n')

if '--sheet' in sys.argv:
    from PIL import Image
    def hexrgb(h): return tuple(int(h[i:i+2], 16) for i in (1, 3, 5))
    Z = 8
    rows = []
    for team in (0, 1):
        for sn, sp in SPRITES.items():
            rows.append((team, sn, sp))
    maxf = max(len(a['frames']) for sp in SPRITES.values() for a in sp['anims'].values())
    cw, chh = 26, 24
    img = Image.new('RGB', (cw * Z * 9, chh * Z * len(rows)), (200, 186, 146))
    for ri, (team, sn, sp) in enumerate(rows):
        col = 0
        for an, a in sp['anims'].items():
            for fr in a['frames']:
                ox, oy = col * cw * Z, ri * chh * Z
                for (pn, px, py) in fr:
                    for y, r in enumerate(P[pn]):
                        for x, ch in enumerate(r):
                            if ch == '.': continue
                            c = PALETTE[ch]
                            if c.startswith('@'): c = TEAMS[team][c[1]]
                            for yy in range(Z):
                                for xx in range(Z):
                                    X, Y = ox + (px + x + 2) * Z + xx, oy + (py + y + 2) * Z + yy
                                    if X < img.width and Y < img.height: img.putpixel((X, Y), hexrgb(c))
                col += 1
    img.save('sheet.png')
