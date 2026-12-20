"""設定稿「同世界觀 A｜廢土拾荒軍團」→ 九個模型（.cache/spec.md 的對應段落）。

Same skeleton and motions as the 未來戰爭 set (the spec keeps the same world); only the
material language changes: rusted plates, rivets, cloth strips, salvaged parts.

    python3 prototypes/character-lab/gen_waste.py   # writes chars/waste-*.json
"""
import json, math, os, copy
from gen_grim import P, skeleton, walk, hold, breathe, muzzle, flash_track, clean, OUT, with_death

PALETTE = {
    'rust': '#8a5a3c', 'rustDark': '#5e3d2a', 'scrap': '#6e6a62', 'scrapDark': '#45423d', 'coal': '#2b2927',
    'leather': '#4f3a2a', 'dust': '#9a8f7b', 'dustDark': '#6f6656', 'bone': '#d9d0bb', 'lens': '#d9e6e0',
    'flash': '#ffe9a6', 'vent': '#ffb04a', 'concrete': '#8b877d', 'concreteDark': '#67645c', 'oil': '#2e2a24', 'ore': '#c9a46a',
}


def model(name, bones, parts, anims):
    return {'name': name, 'palette': copy.deepcopy(PALETTE), 'bones': bones, 'parts': parts, 'anims': with_death(bones, anims)}


def body(b=1.0, h=1.0, cloth='dust', plate='rust', team_pad='R', skirt=True):
    """Patched, mismatched kit: one team pauldron (the other side bare cloth), rusted plates, strips."""
    leg = 0.3 * h
    side = {'R': ('armR', -1), 'L': ('armL', 1)}
    parts = [
        P('torso', 'box', (0.44 * b, 0.5 * h, 0.3 * b), (0, 0.27 * h, 0), cloth, round=0.05),
        P('torso', 'box', (0.3 * b, 0.22 * h, 0.07), (0.04, 0.34 * h, 0.15 * b), plate, round=0.02, rot=[0, 0, 6]),
        P('torso', 'box', (0.04, 0.04, 0.02), (-0.06, 0.42 * h, 0.19 * b), 'scrap'),
        P('torso', 'box', (0.04, 0.04, 0.02), (0.13, 0.26 * h, 0.19 * b), 'scrap'),
        P('torso', 'box', (0.46 * b, 0.06, 0.32 * b), (0, 0.03, 0), 'leather', round=0.02),
        P('torso', 'box', (0.5 * b, 0.07, 0.04), (0, 0.32 * h, 0.17 * b), 'team', rot=[0, 0, -32]),  # team sash
        P('armR', 'capsule', (0.065 * b, 0.14), (0, -0.13, 0), cloth, mirror='armL'),
        P('foreR', 'cyl', (0.068 * b, 0.17, 0.062 * b), (0, -0.09, 0), 'dustDark', mirror='foreL'),
        P('foreR', 'box', (0.05, 0.06, 0.14), (0, -0.05, 0.03), 'bone', rot=[0, 0, 40], mirror='foreL'),  # cloth wraps
        P('foreR', 'sphere', (0.1 * b, 0.1 * b, 0.1 * b), (0, -0.21, 0), 'leather', mirror='foreL'),
        P('legR', 'capsule', (0.078 * b, 0.16 * h), (0, -leg / 2, 0), 'dustDark', mirror='legL'),
        P('shinR', 'cyl', (0.076 * b, leg * 0.8, 0.086 * b), (0, -leg * 0.45, 0), 'leather', mirror='shinL'),
        P('shinR', 'box', (0.1 * b, 0.12, 0.05), (0, -0.04, 0.06), plate, rot=[-8, 0, 0], mirror='shinL'),
        P('shinR', 'box', (0.14 * b, 0.08, 0.22 * b), (0, -leg + 0.04, 0.04), 'coal', round=0.03, mirror='shinL'),
    ]
    arm, s = side[team_pad]
    parts += [
        P(arm, 'box', (0.24 * b, 0.12, 0.26 * b), (s * 0.03 * b, 0.04, 0), 'team', round=0.03, rot=[0, 0, -s * 18]),
        P(arm, 'box', (0.06, 0.05, 0.27 * b), (s * 0.1 * b, 0.0, 0), 'scrap', rot=[0, 0, -s * 18]),
    ]
    if skirt:
        parts.append(P('hip', 'cyl', (0.2 * b, 0.24 * h, 0.26 * b), (0, -0.08, 0), cloth, seg=8))
    return parts


def mask_head(b=1.0):
    """Hood and a cracked gas mask with one round lens and one patched plate."""
    return [
        P('head', 'sphere', (0.29 * b, 0.27 * b, 0.3 * b), (0, 0.06, -0.01), 'dust', cut=0.62),
        P('head', 'box', (0.2 * b, 0.17 * b, 0.15), (0, -0.01, 0.07), 'scrapDark', round=0.05),
        P('head', 'cyl', (0.04, 0.02, 0.04), (-0.05, 0.03, 0.145), 'lens', rot=[90, 0, 0], glow=True),
        P('head', 'box', (0.07, 0.05, 0.02), (0.055, 0.03, 0.145), 'rust', rot=[0, 0, 15]),
        P('head', 'cyl', (0.05, 0.09, 0.06), (0, -0.08, 0.15), 'scrap', rot=[90, 0, 0], seg=6),
        P('head', 'box', (0.34 * b, 0.05, 0.05), (0.02, 0.1, -0.12), 'team', rot=[0, 0, 10]),  # headband tail
    ]


def welder_head(b=1.0):
    """Closed scrap helm: welded plates and a single slit."""
    return [
        P('head', 'box', (0.27 * b, 0.25 * b, 0.27 * b), (0, 0.05, 0.01), 'rust', round=0.04),
        P('head', 'box', (0.29 * b, 0.05, 0.29 * b), (0, 0.17 * b, 0.01), 'scrapDark', round=0.01),
        P('head', 'box', (0.2 * b, 0.03, 0.02), (0, 0.06, 0.145 * b), 'vent', glow=True),
        P('head', 'box', (0.03, 0.22 * b, 0.02), (0.06, 0.03, 0.145 * b), 'scrap'),
        P('head', 'box', (0.04, 0.12, 0.25 * b), (0, 0.24 * b, 0), 'team', round=0.01),
    ]


def rifleman():
    """拾荒步槍手: cracked gas mask, makeshift short rifle, one team pauldron, cloth strips, salvaged mags."""
    bones = skeleton(1.0, 1.0) + [
        {'id': 'gun', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [90, 0, 0]},
        {'id': 'muzzle', 'parent': 'gun', 'at': [0, 0.04, 0.56], 'scale': 0},
    ]
    parts = body(1.0, 1.0, team_pad='L') + mask_head() + [
        P('torso', 'box', (0.07, 0.11, 0.05), (-0.1, 0.36, -0.17), 'scrap', rot=[0, 0, 10]),
        P('torso', 'box', (0.07, 0.11, 0.05), (0.0, 0.33, -0.17), 'scrap', rot=[0, 0, 10]),
        P('torso', 'box', (0.04, 0.5, 0.02), (0.0, 0.3, -0.16), 'leather', rot=[0, 0, 35]),
        P('hip', 'box', (0.06, 0.3, 0.02), (0.16, -0.15, 0.12), 'bone', rot=[0, 0, 8]),
        P('hip', 'box', (0.06, 0.24, 0.02), (-0.12, -0.15, 0.13), 'dustDark', rot=[0, 0, -10]),
        # makeshift rifle: pipe barrel, box receiver, wire stock, taped magazine
        P('gun', 'box', (0.04, 0.12, 0.16), (0, -0.03, -0.13), 'scrap'),
        P('gun', 'box', (0.08, 0.11, 0.24), (0, 0.02, 0.08), 'rustDark', round=0.02),
        P('gun', 'box', (0.05, 0.14, 0.06), (0, -0.08, 0.1), 'scrap', rot=[12, 0, 0]),
        P('gun', 'box', (0.055, 0.03, 0.065), (0, -0.07, 0.1), 'bone'),
        P('gun', 'cyl', (0.03, 0.3, 0.03), (0, 0.04, 0.35), 'coal', rot=[90, 0, 0], seg=6),
        P('gun', 'cyl', (0.045, 0.05, 0.045), (0, 0.04, 0.5), 'scrap', rot=[90, 0, 0], seg=6),
    ] + muzzle('muzzle', (0, 0, 0.04), 0.12)
    aim = hold(armR_x=-32, foreR_x=-58, armL_x=-58, foreL_x=-42) | {'armR.rot.z': [[0, 12]], 'armL.rot.z': [[0, -38]]}
    anims = {
        'idle': breathe(1.8, aim),
        'walk': walk(0.8, 22, 0.022, aim),
        'attack': {'length': 0.6, 'loop': False, 'tracks': aim | {
            'armR.rot.x': [[0, -32], [0.05, -42, 'out'], [0.3, -32]],
            'armL.rot.x': [[0, -58], [0.05, -66, 'out'], [0.3, -58]],
            'torso.rot.x': [[0, 0], [0.05, -5, 'out'], [0.35, 0]],
            'muzzle.scale.all': flash_track(0.0, 1.0),
        }},
    }
    return model('拾荒步槍手', bones, parts, anims)


def assault():
    """破門突擊手: forearm breaching blade, two fuel tanks on the back, leaning forward, low centre."""
    b = 1.12
    bones = skeleton(b, 0.95) + [
        {'id': 'blade', 'parent': 'foreR', 'at': [0, -0.2, 0.02]},
        {'id': 'burn', 'parent': 'torso', 'at': [0, 0.18, -0.36], 'scale': 0.5},
    ]
    parts = body(b, 0.95, cloth='dustDark', plate='rust', team_pad='R', skirt=False) + welder_head(1.05) + [
        P('hip', 'box', (0.4, 0.14, 0.28), (0, -0.04, 0), 'leather', round=0.03),
        P('hip', 'box', (0.18, 0.2, 0.03), (0, -0.12, 0.16), 'team', round=0.02),
        # two exposed fuel tanks, a pipe to the blade arm
        P('torso', 'capsule', (0.09, 0.26), (0.11, 0.36, -0.24), 'rust', mirror=True),
        P('torso', 'cyl', (0.095, 0.04, 0.095), (0.11, 0.42, -0.24), 'team', mirror=True),
        P('torso', 'cyl', (0.03, 0.06, 0.03), (0.11, 0.6, -0.24), 'scrapDark', mirror=True),
        P('torso', 'torus', (0.2, 0.02), (-0.18, 0.4, -0.1), 'coal', rot=[0, 90, 0], arc=150, seg=8),
        P('burn', 'cone', (0.08, 0.24), (0.11, -0.02, 0), 'vent', rot=[180, 0, 0], glow=True, seg=6, mirror=True),
        # forearm breaching blade: a big wedge of scrap strapped along the forearm, edge forward
        P('foreR', 'box', (0.14, 0.2, 0.14), (0, -0.12, 0), 'scrap', round=0.03),
        P('blade', 'extrude', (), (0, 0, 0), 'scrap', points=[[0.0, 0.08], [0.62, 0.02], [0.66, -0.1], [0.0, -0.16]], depth=0.05, rot=[0, -90, 0]),
        P('blade', 'extrude', (), (0, 0, 0.004), 'bone', points=[[0.1, -0.12], [0.62, -0.06], [0.66, -0.1], [0.05, -0.17]], depth=0.055, rot=[0, -90, 0]),
        P('blade', 'box', (0.07, 0.06, 0.06), (0, -0.02, 0.18), 'rustDark'),
    ]
    lean = hold(armR_x=-25, foreR_x=-60, armL_x=-10, foreL_x=-35) | {'armR.rot.z': [[0, 8]], 'armL.rot.z': [[0, -8]], 'torso.rot.x': [[0, 14]]}
    anims = {
        'idle': breathe(1.5, lean | {'burn.scale.all': [[0, 0.4], [0.75, 0.6], [1.5, 0.4]]}),
        'walk': walk(0.58, 32, 0.04, lean | {'torso.rot.x': [[0, 18]], 'burn.scale.all': [[0, 0.9], [0.29, 1.2], [0.58, 0.9]]}),
        'attack': {'length': 0.75, 'loop': False, 'tracks': lean | {
            'armR.rot.x': [[0, -25], [0.28, -150, 'out'], [0.36, -150], [0.46, 10, 'in'], [0.75, -25]],
            'foreR.rot.x': [[0, -60], [0.28, -30], [0.46, -5, 'in'], [0.75, -60]],
            'torso.rot.x': [[0, 14], [0.28, -2, 'out'], [0.46, 30, 'in'], [0.75, 14]],
            'hip.pos.y': [[0, 0], [0.28, 0.04], [0.46, -0.06, 'in'], [0.75, 0]],
            'burn.scale.all': [[0, 0.4], [0.25, 1.4], [0.46, 0.5], [0.75, 0.4]],
        }},
    }
    return model('破門突擊手', bones, parts, anims)


def heavy():
    """廢鐵重火力手: shoulder-carried scrap heavy MG, hanging ammo belt, thick scrap chest plate."""
    b = 1.4
    bones = skeleton(b, 0.95) + [
        {'id': 'cannon', 'parent': 'torso', 'at': [-0.22, 0.64, 0.0]},
        {'id': 'muzzle', 'parent': 'cannon', 'at': [0, 0.0, 0.66], 'scale': 0},
    ]
    parts = body(b, 0.95, cloth='leather', plate='scrap', team_pad='L', skirt=False) + welder_head(1.1) + [
        P('hip', 'box', (0.54, 0.18, 0.36), (0, -0.04, 0), 'leather', round=0.04),
        P('torso', 'box', (0.62, 0.38, 0.4), (0, 0.36, -0.02), 'rustDark', round=0.06),
        P('torso', 'box', (0.52, 0.3, 0.07), (0.02, 0.38, 0.21), 'scrap', round=0.02, rot=[0, 0, -4]),
        P('torso', 'box', (0.28, 0.16, 0.03), (-0.08, 0.44, 0.25), 'team', round=0.01, rot=[0, 0, -4]),
        P('torso', 'box', (0.3, 0.26, 0.2), (0.04, 0.36, -0.3), 'scrapDark', round=0.03),
        P('torso', 'box', (0.31, 0.04, 0.21), (0.04, 0.4, -0.3), 'team'),
        # scrap heavy MG: short fat receiver, cooling jacket barrel, drooping ammo belt
        P('cannon', 'box', (0.22, 0.22, 0.4), (0, 0, 0.1), 'rustDark', round=0.03),
        P('cannon', 'cyl', (0.09, 0.36, 0.09), (0, 0, 0.44), 'scrap', rot=[90, 0, 0], seg=8),
        P('cannon', 'cyl', (0.1, 0.03, 0.1), (0, 0, 0.36), 'coal', rot=[90, 0, 0], seg=8),
        P('cannon', 'cyl', (0.1, 0.03, 0.1), (0, 0, 0.5), 'coal', rot=[90, 0, 0], seg=8),
        P('cannon', 'cyl', (0.06, 0.06, 0.06), (0, 0, 0.64), 'coal', rot=[90, 0, 0], seg=8),
        P('cannon', 'torus', (0.16, 0.03), (0.12, -0.12, 0.05), 'bone', rot=[0, 90, 0], arc=200, seg=10),
        P('cannon', 'box', (0.06, 0.08, 0.1), (0, 0.15, 0.06), 'scrap'),
    ] + muzzle('muzzle', (0, 0, 0.03), 0.2)
    braced = hold(armR_x=-60, foreR_x=-70, armL_x=-30, foreL_x=-50) | {'armR.rot.z': [[0, 24]], 'armL.rot.z': [[0, -12]]}
    anims = {
        'idle': breathe(2.2, braced | {'cannon.rot.y': [[0, -5], [1.1, 5], [2.2, -5]]}),
        'walk': walk(1.0, 16, 0.025, braced | {'torso.rot.z': [[0, -4], [0.5, 4], [1.0, -4]]}),
        'attack': {'length': 1.0, 'loop': False, 'tracks': braced | {
            'cannon.pos.z': [[0, 0], [0.04, -0.08, 'out'], [0.12, 0], [0.16, -0.08, 'out'], [0.24, 0], [0.28, -0.08, 'out'], [0.5, 0]],
            'torso.rot.x': [[0, 0], [0.06, -5, 'out'], [0.6, 0]],
            'muzzle.scale.all': [[0, 0, 'linear'], [0.02, 1.2, 'linear'], [0.08, 0, 'linear'], [0.14, 1.2, 'linear'], [0.2, 0, 'linear'], [0.26, 1.2, 'linear'], [0.32, 0, 'linear']],
        }},
    }
    return model('廢鐵重火力手', bones, parts, anims)


def commander():
    """戰團旗官: long tattered coat, scrap epaulettes, irregular war banner on the back, short blade, flare pistol."""
    bones = skeleton(1.05, 1.05) + [
        {'id': 'sword', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [90, 0, 0]},
        {'id': 'muzzle', 'parent': 'foreL', 'at': [0, -0.24, 0.24], 'scale': 0},
        {'id': 'banner', 'parent': 'torso', 'at': [-0.1, 1.0, -0.24]},
    ]
    parts = body(1.05, 1.05, cloth='teamDark', plate='scrap', team_pad='R', skirt=False) + mask_head(1.02) + [
        P('hip', 'cyl', (0.24, 0.52, 0.36), (0, -0.21, -0.02), 'teamDark', seg=8),
        P('hip', 'box', (0.1, 0.16, 0.02), (0.2, -0.44, 0.2), 'teamDark', rot=[0, 0, 20]),
        P('hip', 'box', (0.12, 0.14, 0.02), (-0.18, -0.45, 0.22), 'teamDark', rot=[0, 0, -15]),
        P('armL', 'box', (0.2, 0.06, 0.22), (0.04, 0.05, 0), 'scrap', rot=[0, 0, 15]),
        P('armL', 'box', (0.22, 0.02, 0.02), (0.04, 0.02, 0.12), 'bone', rot=[0, 0, 15]),
        # irregular war banner on a bent pole
        P('torso', 'cyl', (0.02, 1.1, 0.02), (-0.1, 0.55, -0.24), 'scrapDark', seg=6),
        P('banner', 'extrude', (), (0, 0, 0), 'team', points=[[0, 0], [0.44, 0.02], [0.38, -0.16], [0.46, -0.3], [0.3, -0.36], [0.34, -0.5], [0, -0.46]], depth=0.015),
        P('banner', 'extrude', (), (0.1, -0.2, 0.012), 'bone', points=[[0, 0.06], [0.12, 0.06], [0.06, -0.08]], depth=0.01),
        # short blade and fat-barrelled flare pistol
        P('sword', 'cyl', (0.025, 0.12, 0.025), (0, 0, -0.03), 'leather', rot=[90, 0, 0], seg=6),
        P('sword', 'box', (0.12, 0.03, 0.03), (0, 0, 0.04), 'scrap'),
        P('sword', 'extrude', (), (0, 0, 0.05), 'bone', points=[[0, 0.03], [0.4, 0.02], [0.46, -0.02], [0, -0.03]], depth=0.02, rot=[0, -90, 0]),
        P('foreL', 'box', (0.05, 0.1, 0.1), (0, -0.25, 0.04), 'rustDark', round=0.02),
        P('foreL', 'cyl', (0.04, 0.16, 0.04), (0, -0.23, 0.14), 'vent', rot=[90, 0, 0], seg=8),
    ] + muzzle('muzzle', (0, 0, 0.02), 0.12)
    stance = hold(armR_x=-10, foreR_x=-60, armL_x=-15, foreL_x=-20) | {'armR.rot.z': [[0, 10]], 'armL.rot.z': [[0, -8]]}
    anims = {
        'idle': breathe(2.0, stance | {'banner.rot.y': [[0, -14], [1.0, 14], [2.0, -14]]}),
        'walk': walk(0.82, 22, 0.022, stance | {'banner.rot.y': [[0, -24], [0.41, 20], [0.82, -24]]}),
        'attack': {'length': 0.7, 'loop': False, 'tracks': stance | {
            'armL.rot.x': [[0, -15], [0.12, -120, 'out'], [0.45, -120], [0.7, -15]],
            'foreL.rot.x': [[0, -20], [0.12, -10, 'out'], [0.45, -10], [0.7, -20]],
            'muzzle.scale.all': flash_track(0.14, 1.2),
        }},
    }
    return model('戰團旗官', bones, parts, anims)


def vanguard():
    """鐵壁破陣者: patched thick plate, a huge rectangular shield painted in team colour, short heavy hammer."""
    b = 1.45
    bones = skeleton(b, 1.08) + [
        {'id': 'hammer', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [70, 0, 0]},
        {'id': 'shield', 'parent': 'foreL', 'at': [0.02, -0.12, 0.12]},
    ]
    parts = body(b, 1.08, cloth='scrapDark', plate='rust', team_pad='R', skirt=False) + welder_head(1.2) + [
        P('hip', 'box', (0.56, 0.2, 0.4), (0, -0.05, 0), 'leather', round=0.04),
        P('torso', 'box', (0.72, 0.44, 0.46), (0, 0.38, -0.02), 'rust', round=0.06),
        P('torso', 'box', (0.4, 0.24, 0.06), (-0.08, 0.46, 0.22), 'scrap', rot=[0, 0, 8]),
        P('torso', 'box', (0.3, 0.2, 0.06), (0.14, 0.28, 0.22), 'rustDark', rot=[0, 0, -6]),
        # short heavy hammer
        P('hammer', 'cyl', (0.035, 0.46, 0.035), (0, 0, 0.12), 'leather', rot=[90, 0, 0], seg=6),
        P('hammer', 'box', (0.28, 0.22, 0.24), (0, 0, 0.38), 'scrapDark', round=0.03),
        P('hammer', 'box', (0.3, 0.06, 0.26), (0, 0.06, 0.38), 'rust'),
        # huge rectangular shield: team paint over riveted plates
        P('shield', 'box', (0.07, 1.0, 0.66), (0.06, 0.02, 0.1), 'team', round=0.02, rot=[0, -12, 0]),
        P('shield', 'box', (0.08, 0.06, 0.68), (0.06, 0.3, 0.1), 'scrap', rot=[0, -12, 0]),
        P('shield', 'box', (0.08, 0.06, 0.68), (0.06, -0.26, 0.1), 'scrap', rot=[0, -12, 0]),
        P('shield', 'box', (0.085, 0.3, 0.05), (0.06, 0.02, 0.17), 'bone', rot=[28, -12, 0]),
        P('shield', 'box', (0.085, 0.3, 0.05), (0.06, 0.02, 0.03), 'bone', rot=[-28, -12, 0]),
    ]
    stance = hold(armR_x=-20, foreR_x=-40, armL_x=-35, foreL_x=-55) | {'armR.rot.z': [[0, 10]], 'armL.rot.z': [[0, -10]]}
    anims = {
        'idle': breathe(2.2, stance),
        'walk': walk(0.95, 18, 0.03, stance | {'torso.rot.z': [[0, -4], [0.47, 4], [0.95, -4]]}),
        'attack': {'length': 1.0, 'loop': False, 'tracks': stance | {
            'armR.rot.x': [[0, -20], [0.4, -165, 'out'], [0.5, -165], [0.62, 10, 'in'], [1.0, -20]],
            'foreR.rot.x': [[0, -40], [0.4, -10], [0.62, -5, 'in'], [1.0, -40]],
            'torso.rot.x': [[0, 0], [0.4, -10, 'out'], [0.62, 20, 'in'], [1.0, 0]],
            'hip.pos.y': [[0, 0], [0.4, 0.03], [0.62, -0.07, 'in'], [1.0, 0]],
        }},
    }
    return model('鐵壁破陣者', bones, parts, anims)


def container(at, size, color, rot=0, rib='scrapDark'):
    x, y, z = at
    w, h, d = size
    out = [P(None, 'box', size, at, color, round=0.02, rot=[0, rot, 0])]
    for i in range(1, 4):
        out.append(P(None, 'box', (0.03, h * 1.01, d * 1.02), (x - w / 2 + w * i / 4 if rot == 0 else x, y, z if rot == 0 else z - w / 2 + w * i / 4), rib, rot=[0, rot, 0]))
    return out


def hq():
    """拾荒軍團堡壘: stepped fortress of shipping containers and concrete blocks, tall comm mast and searchlight."""
    bones = [{'id': 'light', 'at': [0.2, 2.35, 0.2]}, {'id': 'beacon', 'at': [-0.35, 3.25, -0.2]}]
    parts = [
        P(None, 'box', (2.92, 0.16, 2.92), (0, 0.08, 0), 'concreteDark', round=0.04),
        *container((-0.7, 0.5, 0.2), (1.2, 0.68, 0.6), 'rust'),
        *container((0.7, 0.5, 0.2), (1.2, 0.68, 0.6), 'team'),
        *container((0, 0.5, -0.75), (2.4, 0.68, 0.7), 'rustDark'),
        P(None, 'box', (0.62, 0.62, 0.6), (0, 0.47, 0.95), 'concrete', round=0.03),
        P(None, 'box', (0.4, 0.44, 0.04), (0, 0.4, 1.26), 'coal', round=0.02),
        P(None, 'box', (0.5, 0.06, 0.05), (0, 0.66, 1.26), 'team'),
        *container((0.1, 1.18, -0.35), (1.5, 0.66, 0.6), 'scrap', rot=90),
        P(None, 'box', (0.9, 0.5, 0.9), (0.1, 1.76, -0.2), 'concrete', round=0.04),
        P(None, 'box', (0.94, 0.06, 0.94), (0.1, 2.03, -0.2), 'team'),
        # comm mast: lattice of two thin poles and cross bars
        P(None, 'cyl', (0.025, 1.3, 0.03), (-0.35, 2.6, -0.2), 'scrapDark', seg=4),
        P(None, 'cyl', (0.02, 1.0, 0.025), (-0.22, 2.48, -0.2), 'scrapDark', seg=4),
        *[P(None, 'box', (0.16, 0.02, 0.02), (-0.28, 2.1 + 0.25 * i, -0.2), 'scrap') for i in range(4)],
        P(None, 'extrude', (), (-0.2, 3.05, -0.2), 'team', points=[[0, 0], [0.34, -0.04], [0.3, -0.14], [0.36, -0.22], [0, -0.2]], depth=0.01),
        # searchlight on a post
        P(None, 'cyl', (0.03, 0.32, 0.03), (0.2, 2.2, 0.2), 'scrapDark', seg=4),
        P('light', 'cyl', (0.12, 0.16, 0.14), (0, 0, 0.1), 'scrapDark', rot=[90, 0, 0], seg=8),
        P('light', 'cyl', (0.11, 0.02, 0.11), (0, 0, 0.19), 'lens', rot=[90, 0, 0], seg=8, glow=True),
        P('beacon', 'sphere', (0.08, 0.08, 0.08), (0, 0, 0), 'vent', glow=True, seg=6),
        # sandbags along the front
        *[P(None, 'capsule', (0.07, 0.14), (x, 0.22, 1.25), 'dust', rot=[0, 0, 90]) for x in (-1.2, -0.95, 0.95, 1.2)],
    ]
    anims = {'idle': {'length': 4.0, 'tracks': {'light.rot.y': [[0, -60], [2.0, 50], [4.0, -60]], 'beacon.scale.all': [[0, 1], [0.3, 1.7], [0.6, 1], [4.0, 1]]}}}
    return model('拾荒軍團堡壘', bones, parts, anims)


def barracks():
    """拼裝兵站: half-round tin shed, sandbags and a weapon rack, a wide open entrance."""
    arch = [[math.cos(math.pi * i / 10) * 0.85, math.sin(math.pi * i / 10) * 0.85] for i in range(11)]
    bones = [{'id': 'flag', 'at': [-1.25, 1.3, 0.72]}]
    parts = [
        P(None, 'box', (2.92, 0.12, 1.92), (0, 0.06, 0), 'concreteDark', round=0.03),
        P(None, 'extrude', (), (0, 0.12, -0.2), 'scrap', points=arch, depth=2.4, rot=[0, 90, 0]),
        *[P(None, 'extrude', (), (x, 0.13, -0.2), c, points=[[px * 1.02, py * 1.02] for px, py in arch], depth=0.4, rot=[0, 90, 0])
          for x, c in ((-0.8, 'rust'), (0.0, 'team'), (0.8, 'rustDark'))],
        P(None, 'extrude', (), (0, 0.12, 0.62), 'scrapDark', points=arch, depth=0.05),
        P(None, 'box', (0.9, 0.62, 0.08), (0, 0.43, 0.64), 'coal', round=0.02),
        P(None, 'box', (1.0, 0.07, 0.1), (0, 0.76, 0.64), 'team'),
        # weapon rack
        P(None, 'box', (0.5, 0.05, 0.05), (0.95, 0.56, 0.82), 'leather'),
        P(None, 'box', (0.05, 0.48, 0.05), (0.72, 0.36, 0.82), 'leather', mirror=False),
        P(None, 'box', (0.05, 0.48, 0.05), (1.18, 0.36, 0.82), 'leather'),
        *[P(None, 'box', (0.03, 0.42, 0.03), (0.8 + 0.1 * i, 0.38, 0.86), 'scrapDark', rot=[8, 0, 0]) for i in range(4)],
        # sandbags and the flag
        *[P(None, 'capsule', (0.07, 0.14), (x, 0.19, 0.86), 'dust', rot=[0, 0, 90]) for x in (-0.95, -0.7)],
        *[P(None, 'capsule', (0.07, 0.14), (x, 0.31, 0.86), 'dust', rot=[0, 0, 90]) for x in (-0.82,)],
        P(None, 'cyl', (0.02, 1.2, 0.02), (-1.25, 0.72, 0.72), 'scrapDark', seg=4),
        P('flag', 'extrude', (), (0, 0, 0), 'team', points=[[0, 0], [0.32, -0.02], [0.26, -0.12], [0.33, -0.22], [0, -0.22]], depth=0.01),
    ]
    anims = {'idle': {'length': 2.4, 'tracks': {'flag.rot.y': [[0, -14], [1.2, 14], [2.4, -14]]}}}
    return model('拼裝兵站', bones, parts, anims)


def collector():
    """廢脈抽取架: a drill rod into a crack in the ground, oil drums, pipes and salvaged tanks."""
    bones = [{'id': 'drill', 'at': [0, 1.0, 0.1]}]
    parts = [
        P(None, 'box', (1.92, 0.12, 1.92), (0, 0.06, 0), 'concreteDark', round=0.03),
        P(None, 'extrude', (), (0, 0.13, 0.1), 'ore', points=[[-0.5, 0.05], [-0.1, 0.12], [0.2, 0.0], [0.55, 0.1], [0.5, -0.05], [0.15, -0.12], [-0.2, -0.02], [-0.5, -0.08]], depth=0.02, rot=[90, 0, 0], glow=True),
        # tripod frame of scrap girders, team cap
        *[P(None, 'box', (0.07, 1.6, 0.07), (0.42 * math.cos(a), 0.82, 0.1 + 0.42 * math.sin(a)), 'rust', rot=[-12 * math.sin(a), 0, 12 * math.cos(a)])
          for a in (0.3, 2.4, 4.4)],
        P(None, 'cyl', (0.24, 0.12, 0.26), (0, 1.6, 0.1), 'team', seg=6),
        P('drill', 'cyl', (0.06, 1.0, 0.06), (0, 0.1, 0), 'scrap', seg=6),
        P('drill', 'cone', (0.13, 0.3), (0, -0.52, 0), 'scrapDark', rot=[180, 0, 0], seg=6),
        P('drill', 'box', (0.22, 0.16, 0.22), (0, 0.4, 0), 'rustDark', round=0.02),
        # oil drums (team bands), a salvaged tank, pipes
        P(None, 'cyl', (0.15, 0.4, 0.15), (-0.66, 0.32, 0.62), 'rust', seg=10),
        P(None, 'cyl', (0.155, 0.05, 0.155), (-0.66, 0.38, 0.62), 'team', seg=10),
        P(None, 'cyl', (0.15, 0.4, 0.15), (-0.66, 0.32, 0.28), 'oil', seg=10),
        P(None, 'cyl', (0.15, 0.4, 0.15), (0.7, 0.32, 0.66), 'rustDark', seg=10, rot=[0, 0, 80]),
        P(None, 'capsule', (0.22, 0.6), (0.55, 0.36, -0.6), 'scrap', rot=[0, 0, 90]),
        P(None, 'cyl', (0.23, 0.08, 0.23), (0.55, 0.36, -0.6), 'team', rot=[0, 0, 90], seg=10),
        P(None, 'torus', (0.3, 0.035), (0.25, 0.18, -0.3), 'coal', rot=[0, 40, 0], arc=180, seg=10),
    ]
    anims = {'idle': {'length': 1.8, 'tracks': {'drill.pos.y': [[0, 0], [0.9, -0.2], [1.8, 0]], 'drill.rot.y': [[0, 0], [1.8, 360, 'linear']]}}}
    return model('廢脈抽取架', bones, parts, anims)


def tower():
    """回收砲台: thick concrete bunker with a rotating scrap gun mount, protruding barrel, ammo boxes."""
    bones = [{'id': 'turret', 'at': [0, 1.15, 0]}, {'id': 'barrel', 'parent': 'turret', 'at': [0, 0.1, 0.18]},
             {'id': 'muzzle', 'parent': 'barrel', 'at': [0, 0, 0.82], 'scale': 0}]
    parts = [
        P(None, 'box', (1.92, 0.14, 1.92), (0, 0.07, 0), 'concreteDark', round=0.03),
        P(None, 'extrude', (), (0, 0.14, 0), 'concrete', points=[[-0.82, 0], [0.82, 0], [0.66, 0.9], [-0.66, 0.9]], depth=1.5),
        *[P(None, 'capsule', (0.08, 0.16), (x, 0.24, 0.84), 'dust', rot=[0, 0, 90]) for x in (-0.55, -0.27, 0.27, 0.55)],
        P(None, 'box', (1.36, 0.1, 1.36), (0, 1.07, 0), 'team', round=0.02),
        P(None, 'box', (0.6, 0.06, 0.04), (0, 0.66, 0.76), 'coal'),
        P('turret', 'cyl', (0.42, 0.2, 0.46), (0, 0, 0), 'scrapDark', seg=6),
        P('turret', 'box', (0.5, 0.26, 0.5), (0, 0.18, -0.02), 'rust', round=0.04, rot=[0, 6, 0]),
        P('turret', 'box', (0.14, 0.2, 0.3), (0.34, 0.12, -0.1), 'rustDark', round=0.02),
        P('turret', 'box', (0.15, 0.05, 0.31), (0.34, 0.2, -0.1), 'team'),
        P('turret', 'box', (0.1, 0.06, 0.06), (-0.14, 0.32, 0.2), 'lens', glow=True),
        P('barrel', 'cyl', (0.06, 0.76, 0.075), (0, 0, 0.42), 'scrap', rot=[90, 0, 0], seg=6),
        P('barrel', 'cyl', (0.085, 0.1, 0.085), (0, 0, 0.78), 'coal', rot=[90, 0, 0], seg=6),
        P('barrel', 'cyl', (0.09, 0.05, 0.09), (0, 0, 0.3), 'bone', rot=[90, 0, 0], seg=6),
    ] + muzzle('muzzle', (0, 0, 0.04), 0.17)
    anims = {
        'idle': {'length': 5.0, 'tracks': {'turret.rot.y': [[0, -35], [2.5, 35], [5.0, -35]]}},
        'attack': {'length': 0.55, 'loop': False, 'tracks': {'barrel.pos.z': [[0, 0], [0.04, -0.16, 'out'], [0.45, 0]], 'muzzle.scale.all': flash_track(0.0, 1.3)}},
    }
    return model('回收砲台', bones, parts, anims)


SET = {'rifleman': rifleman, 'assault': assault, 'heavy': heavy, 'commander': commander, 'vanguard': vanguard,
       'hq': hq, 'barracks': barracks, 'collector': collector, 'tower': tower}

if __name__ == '__main__':
    for k, f in SET.items():
        m = clean(f())
        with open(os.path.join(OUT, f'waste-{k}.json'), 'w') as fh:
            json.dump(m, fh, ensure_ascii=False, separators=(',', ':'))
        print(k, len(m['parts']), 'parts')
