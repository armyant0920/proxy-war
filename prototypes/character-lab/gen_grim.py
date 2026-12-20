"""Generate the 未來戰爭 (grim future war) test set: one palette, one skeleton, shared motions.

Every unit is built from the same pieces so the set reads as one army: chunky armour with the
team colour on helmet, shoulders and chest; gunmetal, brass trim, olive cloth, pale cyan lenses.
Original designs (no existing franchise's emblems or helmets).

    python3 prototypes/character-lab/gen_grim.py   # writes chars/grim-*.json
"""
import json, math, os, copy

OUT = os.path.join(os.path.dirname(__file__), 'chars')

PALETTE = {
    'steel': '#5f646b', 'steelDark': '#34383d', 'gunmetal': '#474b51', 'brass': '#b8913f',
    'coat': '#5c5f4b', 'coatDark': '#424536', 'leather': '#5b4130', 'parchment': '#d8ccaa',
    'lens': '#c4f4ff', 'flash': '#ffe9a6', 'vent': '#ffb04a', 'skin': '#d8b39a',
    'concrete': '#8e8a80', 'concreteDark': '#6a675f', 'ore': '#9ef0d0',
}


def P(bone, shape, size, at=(0, 0, 0), color='steel', **kw):
    p = {'bone': bone, 'shape': shape, 'size': list(size), 'at': list(at), 'color': color}
    p.update(kw)
    return p


# ---------- shared humanoid ----------
def skeleton(bulk=1.0, height=1.0):
    """Hip, torso, head, two-segment arms and legs; bulk widens shoulders, height scales legs."""
    leg = 0.3 * height
    sh = 0.34 * bulk
    return [
        {'id': 'hip', 'at': [0, 2 * leg + 0.02, 0]},
        {'id': 'torso', 'parent': 'hip', 'at': [0, 0.05, 0]},
        {'id': 'head', 'parent': 'torso', 'at': [0, 0.6 * height + 0.02 * bulk, 0.02]},
        {'id': 'armR', 'parent': 'torso', 'at': [-sh, 0.5 * height, 0]},
        {'id': 'foreR', 'parent': 'armR', 'at': [0, -0.26, 0]},
        {'id': 'armL', 'parent': 'torso', 'at': [sh, 0.5 * height, 0]},
        {'id': 'foreL', 'parent': 'armL', 'at': [0, -0.26, 0]},
        {'id': 'legR', 'parent': 'hip', 'at': [-0.15 * bulk, -0.02, 0]},
        {'id': 'shinR', 'parent': 'legR', 'at': [0, -leg, 0]},
        {'id': 'legL', 'parent': 'hip', 'at': [0.15 * bulk, -0.02, 0]},
        {'id': 'shinL', 'parent': 'legL', 'at': [0, -leg, 0]},
    ]


def armoured_body(bulk=1.0, height=1.0, cloth='coat', plates='team', skirt=True):
    """Torso, legs, arms and boots in the army's shared cut."""
    b, h = bulk, height
    leg = 0.3 * h
    parts = [
        # torso: cloth body, team chest plate, belt
        P('torso', 'box', (0.46 * b, 0.5 * h, 0.32 * b), (0, 0.27 * h, 0), cloth, round=0.06),
        P('torso', 'box', (0.4 * b, 0.26 * h, 0.08), (0, 0.34 * h, 0.15 * b), plates, round=0.03),
        P('torso', 'box', (0.12 * b, 0.04, 0.02), (0, 0.4 * h, 0.2 * b), 'brass'),
        P('torso', 'box', (0.48 * b, 0.07, 0.34 * b), (0, 0.03, 0), 'leather', round=0.02),
        P('torso', 'box', (0.07, 0.07, 0.04), (0, 0.03, 0.18 * b), 'brass'),
        P('torso', 'box', (0.08, 0.09, 0.06), (-0.14 * b, 0.02, 0.17 * b), 'leather', mirror=True),
        # shoulders: big team pauldrons with a brass rim
        P('armR', 'sphere', (0.24 * b, 0.17 * b, 0.26 * b), (-0.02 * b, 0.02, 0), plates, cut=0.55, mirror='armL'),
        P('armR', 'torus', (0.11 * b, 0.018), (-0.02 * b, 0.02, 0), 'brass', rot=[90, 0, 0], mirror='armL'),
        P('armR', 'capsule', (0.065 * b, 0.14), (0, -0.13, 0), cloth, mirror='armL'),
        P('foreR', 'cyl', (0.07 * b, 0.17, 0.065 * b), (0, -0.09, 0), 'steel', mirror='foreL'),
        P('foreR', 'sphere', (0.11 * b, 0.1 * b, 0.11 * b), (0, -0.21, 0), 'steelDark', mirror='foreL'),
        # legs: cloth thighs, steel shins with knee caps, heavy boots
        P('legR', 'capsule', (0.08 * b, 0.16 * h), (0, -leg / 2, 0), cloth, mirror='legL'),
        P('shinR', 'cyl', (0.08 * b, leg * 0.8, 0.09 * b), (0, -leg * 0.45, 0), 'steel', mirror='shinL'),
        P('shinR', 'sphere', (0.1 * b, 0.09, 0.08), (0, -0.02, 0.05), plates, mirror='shinL'),
        P('shinR', 'box', (0.14 * b, 0.08, 0.22 * b), (0, -leg + 0.04, 0.04), 'steelDark', round=0.03, mirror='shinL'),
    ]
    if skirt:
        parts.append(P('hip', 'cyl', (0.2 * b, 0.26 * h, 0.27 * b), (0, -0.08, 0), cloth, seg=10))
    return parts


def helmet(kind='trooper', b=1.0):
    """The army's helmet family: same shell, different face."""
    parts = [P('head', 'sphere', (0.27 * b, 0.25 * b, 0.29 * b), (0, 0.07, 0), 'team', cut=0.58),
             P('head', 'box', (0.04, 0.03, 0.3 * b), (0, 0.15 * b, 0), 'brass')]
    if kind == 'trooper':  # gas mask with two round lenses and a rebreather
        parts += [P('head', 'box', (0.2 * b, 0.17 * b, 0.16), (0, -0.01, 0.06), 'steelDark', round=0.05),
                  P('head', 'cyl', (0.035, 0.02, 0.035), (-0.05, 0.03, 0.14), 'lens', rot=[90, 0, 0], glow=True, mirror=True),
                  P('head', 'cyl', (0.04, 0.08, 0.05), (0, -0.07, 0.15), 'steel', rot=[90, 0, 0], seg=8),
                  P('head', 'cyl', (0.13 * b, 0.08, 0.15 * b), (0, -0.12, 0), 'coatDark', seg=10)]
    elif kind == 'visor':  # closed armour helm with a slit visor
        parts += [P('head', 'box', (0.24 * b, 0.2 * b, 0.22 * b), (0, 0.0, 0.03), 'steel', round=0.06),
                  P('head', 'box', (0.18 * b, 0.03, 0.02), (0, 0.03, 0.145 * b), 'lens', glow=True),
                  P('head', 'extrude', (), (0, -0.06, 0.13 * b), 'steelDark',
                    points=[[-0.08 * b, 0], [0.08 * b, 0], [0.05 * b, -0.07], [-0.05 * b, -0.07]], depth=0.04)]
    elif kind == 'officer':  # bare face under a peaked cap
        parts = [P('head', 'sphere', (0.2, 0.22, 0.21), (0, 0.02, 0.02), 'skin'),
                 P('head', 'box', (0.12, 0.03, 0.02), (0, 0.05, 0.12), 'steelDark'),
                 P('head', 'cyl', (0.13, 0.08, 0.12), (0, 0.15, 0), 'team', seg=12),
                 P('head', 'cyl', (0.155, 0.02, 0.155), (0, 0.11, 0.02), 'steelDark', seg=12),
                 P('head', 'box', (0.16, 0.03, 0.08), (0, 0.11, 0.13), 'steelDark', round=0.01),
                 P('head', 'gem', (0.06, 0.06, 0.02), (0, 0.16, 0.13), 'brass'),
                 P('head', 'cyl', (0.12, 0.08, 0.14), (0, -0.12, 0), 'coatDark', seg=10)]
    return parts


def walk(length=0.8, stride=24, bob=0.025, arms=None):
    t = {
        'legR.rot.x': [[0, stride], [length / 2, -stride], [length, stride]],
        'legL.rot.x': [[0, -stride], [length / 2, stride], [length, -stride]],
        'shinR.rot.x': [[0, 5], [length * 0.3, 35], [length / 2, 5], [length, 5]],
        'shinL.rot.x': [[0, 5], [length / 2, 5], [length * 0.8, 35], [length, 5]],
        'hip.pos.y': [[0, -bob], [length / 4, bob], [length / 2, -bob], [length * 3 / 4, bob], [length, -bob]],
        'torso.rot.y': [[0, -5], [length / 2, 5], [length, -5]],
    }
    t.update(arms or {})
    return {'length': length, 'tracks': t}


def hold(**angles):
    """A fixed arm pose as one-key tracks, e.g. hold(armR_x=-30)."""
    return {k.replace('_', '.rot.'): [[0, v]] for k, v in angles.items()}


def breathe(length=1.8, extra=None):
    t = {'hip.pos.y': [[0, 0], [length / 2, -0.012], [length, 0]], 'torso.rot.x': [[0, 0], [length / 2, 2], [length, 0]]}
    t.update(extra or {})
    return {'length': length, 'tracks': t}


def death_fall(stance=None, hip_y=0.62, length=1.0):
    """Shot down: knees buckle, the body topples onto its back, arms fall open; ends lying still."""
    L = length
    t = {
        'hip.pos.y': [[0, 0], [0.3 * L, -0.1, 'in'], [0.75 * L, -(hip_y - 0.13), 'in'], [L, -(hip_y - 0.15)]],
        'hip.rot.x': [[0, 0], [0.3 * L, -8], [0.75 * L, -86, 'in'], [L, -82]],
        'shinR.rot.x': [[0, 0], [0.3 * L, 45], [0.75 * L, 12], [L, 8]],
        'shinL.rot.x': [[0, 0], [0.3 * L, 35], [0.75 * L, 6], [L, 4]],
        'head.rot.x': [[0, 0], [0.75 * L, 10], [L, 20]],
    }
    for k, keys in (stance or {}).items():  # let go of the weapon pose
        if '.rot.' in k and k.split('.')[0] in ('armR', 'armL', 'foreR', 'foreL'):
            t[k] = [[0, keys[0][1]], [0.6 * L, keys[0][1] * 0.3]]
    t['armR.rot.z'] = [[0, (stance or {}).get('armR.rot.z', [[0, 0]])[0][1]], [0.75 * L, -55]]
    t['armL.rot.z'] = [[0, (stance or {}).get('armL.rot.z', [[0, 0]])[0][1]], [0.75 * L, 55]]
    return {'length': L, 'loop': False, 'tracks': t}


def muzzle(bone, at, size=0.16):
    """A flash that is hidden until the attack clip scales it up."""
    return [P(bone, 'gem', (size, size, size * 1.8), at, 'flash', glow=True),
            P(bone, 'gem', (size * 1.6, size * 0.5, size * 0.5), at, 'flash', glow=True, rot=[0, 0, 45])]


def flash_track(t0=0.0, peak=1.0):
    return [[0, 0, 'linear'], [t0, 0, 'linear'], [t0 + 0.02, peak, 'linear'], [t0 + 0.09, peak * 0.6, 'linear'], [t0 + 0.13, 0, 'linear']]


def with_death(bones, anims, stance_clip='idle'):
    """Add the shared death to a humanoid that has none yet (its hip height comes from the skeleton)."""
    if 'death' in anims or not any(b['id'] == 'hip' for b in bones):
        return anims
    hip_y = next(b for b in bones if b['id'] == 'hip')['at'][1]
    stance = {k: v for k, v in anims[stance_clip]['tracks'].items() if len(v) == 1}
    return anims | {'death': death_fall(stance, hip_y)}


def model(name, bones, parts, anims):
    return {'name': name, 'palette': copy.deepcopy(PALETTE), 'bones': bones, 'parts': parts, 'anims': with_death(bones, anims)}


# ---------- units ----------
def rifleman():
    """步槍兵: gas-masked line trooper in a greatcoat, long rifle held at the ready."""
    bones = skeleton(1.0, 1.0) + [
        {'id': 'gun', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [90, 0, 0]},
        {'id': 'muzzle', 'parent': 'gun', 'at': [0, 0.04, 0.62], 'scale': 0},
    ]
    parts = armoured_body(1.0, 1.0, cloth='coat') + helmet('trooper') + [
        # long greatcoat tails, backpack with bedroll
        P('hip', 'cyl', (0.24, 0.34, 0.32), (0, -0.14, -0.02), 'coat', seg=10, cut=1),
        P('torso', 'box', (0.32, 0.3, 0.14), (0, 0.3, -0.21), 'steelDark', round=0.03),
        P('torso', 'cyl', (0.06, 0.38, 0.06), (0, 0.5, -0.21), 'parchment', rot=[0, 0, 90], seg=8),
        # rifle along gun +z
        P('gun', 'box', (0.06, 0.1, 0.2), (0, -0.02, -0.14), 'leather', round=0.02),
        P('gun', 'box', (0.075, 0.1, 0.3), (0, 0.02, 0.1), 'gunmetal', round=0.02),
        P('gun', 'box', (0.05, 0.13, 0.06), (0, -0.07, 0.12), 'steelDark'),
        P('gun', 'cyl', (0.024, 0.34, 0.024), (0, 0.04, 0.42), 'steelDark', rot=[90, 0, 0], seg=8),
        P('gun', 'cyl', (0.034, 0.06, 0.034), (0, 0.04, 0.58), 'brass', rot=[90, 0, 0], seg=8),
        P('gun', 'box', (0.03, 0.05, 0.12), (0, 0.09, 0.1), 'steel'),
    ] + muzzle('muzzle', (0, 0, 0.05), 0.12)
    aim = hold(armR_x=-32, foreR_x=-58, armL_x=-58, foreL_x=-42) | {'armR.rot.z': [[0, 12]], 'armL.rot.z': [[0, -38]]}
    anims = {
        'idle': breathe(1.8, aim),
        'walk': walk(0.8, 22, 0.022, aim),
        'attack': {'length': 0.6, 'loop': False, 'tracks': aim | {
            'armR.rot.x': [[0, -32], [0.05, -42, 'out'], [0.3, -32]],
            'armL.rot.x': [[0, -62], [0.05, -70, 'out'], [0.3, -62]],
            'torso.rot.x': [[0, 0], [0.05, -5, 'out'], [0.35, 0]],
            'muzzle.scale.all': flash_track(0.0, 1.0),
        }},
    }
    return model('鐵衛步槍兵', bones, parts, anims)


def assault():
    """突擊兵: power-armoured breacher with a jump pack and a chain cleaver."""
    b = 1.12
    bones = skeleton(b, 1.0) + [
        {'id': 'blade', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [90, 0, 0]},
        {'id': 'pack', 'parent': 'torso', 'at': [0, 0.36, -0.24]},
        {'id': 'fire', 'parent': 'pack', 'at': [0, -0.26, 0], 'scale': 0.6},
    ]
    teeth = [[0, 0]] + [[(i % 2) * 0.03 + 0.06, 0.07 * i / 2] for i in range(1, 15)] + [[0, 0.5]]
    parts = armoured_body(b, 1.0, cloth='steelDark', skirt=False) + helmet('visor', b) + [
        P('hip', 'box', (0.4, 0.16, 0.3), (0, -0.04, 0), 'steelDark', round=0.04),
        P('hip', 'box', (0.16, 0.2, 0.04), (0, -0.12, 0.17), 'team', round=0.02),
        # jump pack: twin thrusters with glowing vents
        P('pack', 'box', (0.42, 0.34, 0.16), (0, 0, 0), 'gunmetal', round=0.05),
        P('pack', 'cyl', (0.07, 0.36, 0.09), (0.15, -0.08, -0.04), 'steel', seg=10, mirror=True),
        P('pack', 'cyl', (0.06, 0.03, 0.06), (0.15, -0.27, -0.04), 'vent', seg=10, glow=True, mirror=True),
        P('pack', 'box', (0.06, 0.12, 0.04), (0, 0.05, -0.09), 'brass'),
        P('fire', 'cone', (0.07, 0.3), (0.15, -0.1, -0.04), 'vent', rot=[180, 0, 0], glow=True, seg=8, mirror=True),
        # chain cleaver: grip, guard, long toothed blade along +z
        P('blade', 'cyl', (0.03, 0.16, 0.03), (0, 0, -0.02), 'leather', rot=[90, 0, 0], seg=8),
        P('blade', 'box', (0.1, 0.12, 0.05), (0, 0, 0.08), 'brass', round=0.02),
        P('blade', 'box', (0.05, 0.13, 0.52), (0, 0.02, 0.36), 'gunmetal', round=0.02),
        P('blade', 'extrude', (), (0, 0.08, 0.1), 'steel', points=[[p[1], p[0]] for p in teeth], depth=0.03, rot=[0, -90, 0]),
        P('blade', 'box', (0.04, 0.06, 0.08), (0, -0.07, 0.1), 'steelDark'),
        # pistol in the left hand
        P('foreL', 'box', (0.05, 0.1, 0.16), (0, -0.24, 0.06), 'gunmetal', round=0.02),
    ]
    guard = hold(armR_x=-18, foreR_x=-55, armL_x=-25, foreL_x=-45) | {'armR.rot.z': [[0, 8]], 'armL.rot.z': [[0, -10]]}
    anims = {
        'idle': breathe(1.6, guard | {'fire.scale.all': [[0, 0.5], [0.8, 0.7], [1.6, 0.5]]}),
        'walk': walk(0.62, 30, 0.035, guard | {'torso.rot.x': [[0, 8]], 'fire.scale.all': [[0, 0.8], [0.31, 1.1], [0.62, 0.8]]}),
        'attack': {'length': 0.75, 'loop': False, 'tracks': guard | {
            'armR.rot.x': [[0, -18], [0.25, -165, 'out'], [0.33, -165], [0.43, 15, 'in'], [0.75, -18]],
            'foreR.rot.x': [[0, -55], [0.25, -20], [0.43, -5, 'in'], [0.75, -55]],
            'torso.rot.x': [[0, 0], [0.25, -10, 'out'], [0.43, 18, 'in'], [0.75, 0]],
            'torso.rot.y': [[0, 0], [0.25, 20], [0.43, -20, 'in'], [0.75, 0]],
            'hip.pos.y': [[0, 0], [0.25, 0.04], [0.43, -0.05, 'in'], [0.75, 0]],
            'fire.scale.all': [[0, 0.5], [0.2, 1.4], [0.43, 0.6], [0.75, 0.5]],
        }},
    }
    return model('鐵衛突擊兵', bones, parts, anims)


def heavy():
    """重裝兵: exo-suited gunner with a shoulder cannon and an ammo drum on the back."""
    b = 1.35
    bones = skeleton(b, 0.95) + [
        {'id': 'cannon', 'parent': 'torso', 'at': [-0.2, 0.66, 0.0]},
        {'id': 'muzzle', 'parent': 'cannon', 'at': [0, 0.0, 0.78], 'scale': 0},
    ]
    parts = armoured_body(b, 0.95, cloth='gunmetal', skirt=False) + helmet('visor', 1.05) + [
        P('hip', 'box', (0.52, 0.18, 0.36), (0, -0.04, 0), 'steelDark', round=0.04),
        P('torso', 'box', (0.62, 0.36, 0.4), (0, 0.36, -0.02), 'steel', round=0.08),
        P('torso', 'box', (0.5, 0.22, 0.06), (0, 0.4, 0.2), 'team', round=0.03),
        P('torso', 'cyl', (0.2, 0.34, 0.2), (0.06, 0.38, -0.3), 'gunmetal', rot=[0, 0, 90], seg=12),
        P('torso', 'cyl', (0.21, 0.04, 0.21), (0.06, 0.38, -0.3), 'brass', rot=[0, 0, 90], seg=12),
        P('torso', 'torus', (0.18, 0.03), (-0.14, 0.58, -0.12), 'steelDark', rot=[0, 90, 0], arc=180, seg=10),
        # shoulder cannon: housing, long barrel, brass muzzle brake
        P('cannon', 'box', (0.2, 0.2, 0.42), (0, 0, 0.12), 'gunmetal', round=0.04),
        P('cannon', 'box', (0.21, 0.06, 0.3), (0, 0.1, 0.1), 'team', round=0.02),
        P('cannon', 'cyl', (0.05, 0.5, 0.06), (0, 0, 0.5), 'steelDark', rot=[90, 0, 0], seg=10),
        P('cannon', 'cyl', (0.08, 0.1, 0.08), (0, 0, 0.74), 'brass', rot=[90, 0, 0], seg=8),
        P('cannon', 'box', (0.06, 0.06, 0.1), (0.1, 0.06, 0.2), 'lens', glow=True),
    ] + muzzle('muzzle', (0, 0, 0.05), 0.2)
    braced = hold(armR_x=-35, foreR_x=-50, armL_x=-30, foreL_x=-50) | {'armR.rot.z': [[0, 12]], 'armL.rot.z': [[0, -12]]}
    anims = {
        'idle': breathe(2.2, braced | {'cannon.rot.y': [[0, -6], [1.1, 6], [2.2, -6]]}),
        'walk': walk(1.0, 18, 0.03, braced | {'torso.rot.z': [[0, -4], [0.5, 4], [1.0, -4]]}),
        'attack': {'length': 1.2, 'loop': False, 'tracks': braced | {
            'cannon.pos.z': [[0, 0], [0.05, -0.14, 'out'], [0.6, 0]],
            'cannon.rot.x': [[0, 0], [0.05, -8, 'out'], [0.6, 0]],
            'torso.rot.x': [[0, 0], [0.06, -6, 'out'], [0.7, 0]],
            'hip.pos.z': [[0, 0], [0.06, -0.04, 'out'], [0.8, 0]],
            'muzzle.scale.all': flash_track(0.0, 1.3),
        }},
    }
    return model('鐵衛重砲兵', bones, parts, anims)


def commander():
    """指揮官: officer in a long coat and cape, banner on the back, sword and pistol, vox antenna."""
    bones = skeleton(1.08, 1.05) + [
        {'id': 'sword', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [90, 0, 0]},
        {'id': 'muzzle', 'parent': 'foreL', 'at': [0, -0.24, 0.22], 'scale': 0},
        {'id': 'banner', 'parent': 'torso', 'at': [0.12, 0.9, -0.26]},
        {'id': 'cape', 'parent': 'torso', 'at': [0, 0.52, -0.18]},
    ]
    parts = armoured_body(1.08, 1.05, cloth='teamDark', plates='steel', skirt=False) + helmet('officer') + [
        # long coat tails, brass buttons, sash
        P('hip', 'cyl', (0.25, 0.5, 0.36), (0, -0.2, -0.02), 'teamDark', seg=12),
        P('torso', 'box', (0.03, 0.4, 0.02), (0, 0.27, 0.19), 'brass'),
        P('torso', 'box', (0.5, 0.07, 0.36), (0, 0.18, 0), 'brass', rot=[0, 0, 25]),
        P('torso', 'sphere', (0.36, 0.12, 0.3), (0, 0.52, 0), 'parchment', cut=0.5),
        P('cape', 'extrude', (), (0, 0, 0), 'team', points=[[-0.24, 0], [0.24, 0], [0.32, -0.86], [0, -0.8], [-0.32, -0.86]], depth=0.03, rot=[8, 0, 0]),
        # banner pole on the back: rally point of the army
        P('torso', 'cyl', (0.018, 1.0, 0.018), (0.12, 0.55, -0.26), 'brass', seg=6),
        P('banner', 'box', (0.34, 0.02, 0.02), (-0.14, 0.02, 0), 'brass'),
        P('banner', 'box', (0.3, 0.42, 0.015), (-0.14, -0.22, 0), 'team', round=0.005),
        P('banner', 'gem', (0.14, 0.18, 0.02), (-0.14, -0.2, 0.012), 'parchment'),
        P('banner', 'extrude', (), (-0.14, -0.43, 0), 'team', points=[[-0.15, 0], [0.15, 0], [0, -0.1]], depth=0.015),
        # vox antenna
        P('torso', 'box', (0.18, 0.2, 0.1), (-0.1, 0.32, -0.22), 'gunmetal', round=0.03),
        P('torso', 'cyl', (0.008, 0.5, 0.008), (-0.15, 0.62, -0.24), 'steelDark', seg=4),
        P('torso', 'sphere', (0.03, 0.03, 0.03), (-0.15, 0.88, -0.24), 'lens', glow=True, seg=6),
        # power sword (glowing edge) and pistol
        P('sword', 'cyl', (0.025, 0.14, 0.025), (0, 0, -0.03), 'leather', rot=[90, 0, 0], seg=8),
        P('sword', 'box', (0.16, 0.04, 0.04), (0, 0, 0.05), 'brass'),
        P('sword', 'box', (0.02, 0.07, 0.6), (0, 0, 0.36), 'steel'),
        P('sword', 'box', (0.024, 0.02, 0.58), (0, 0.04, 0.36), 'lens', glow=True),
        P('foreL', 'box', (0.05, 0.1, 0.18), (0, -0.24, 0.07), 'gunmetal', round=0.02),
        P('foreL', 'cyl', (0.02, 0.1, 0.02), (0, -0.22, 0.18), 'brass', rot=[90, 0, 0], seg=6),
    ] + muzzle('muzzle', (0, 0, 0.03), 0.09)
    stance = hold(armR_x=-10, foreR_x=-70, armL_x=-15, foreL_x=-20) | {'armR.rot.z': [[0, 12]], 'armL.rot.z': [[0, -8]]}
    anims = {
        'idle': breathe(2.0, stance | {'banner.rot.y': [[0, -12], [1.0, 12], [2.0, -12]], 'cape.rot.x': [[0, 8], [1.0, 12], [2.0, 8]]}),
        'walk': walk(0.82, 22, 0.022, stance | {'banner.rot.y': [[0, -20], [0.41, 20], [0.82, -20]], 'cape.rot.x': [[0, 18], [0.41, 26], [0.82, 18]]}),
        'attack': {'length': 0.7, 'loop': False, 'tracks': stance | {
            'armL.rot.x': [[0, -15], [0.12, -85, 'out'], [0.45, -85], [0.7, -15]],
            'foreL.rot.x': [[0, -20], [0.12, -5, 'out'], [0.45, -5], [0.7, -20]],
            'armR.rot.x': [[0, -10], [0.12, -60, 'out'], [0.5, -60], [0.7, -10]],
            'muzzle.scale.all': flash_track(0.14, 1.0),
        }},
    }
    return model('鐵衛指揮官', bones, parts, anims)


def vanguard():
    """先鋒: towering champion in heavy plate with a tower shield and a power hammer."""
    b = 1.45
    bones = skeleton(b, 1.08) + [
        {'id': 'hammer', 'parent': 'foreR', 'at': [0, -0.22, 0], 'rot': [70, 0, 0]},
        {'id': 'shield', 'parent': 'foreL', 'at': [0.06, -0.16, 0.1]},
    ]
    parts = armoured_body(b, 1.08, cloth='steel', skirt=False) + helmet('visor', 1.15) + [
        P('hip', 'box', (0.56, 0.2, 0.4), (0, -0.05, 0), 'steelDark', round=0.05),
        P('hip', 'box', (0.22, 0.28, 0.04), (0, -0.16, 0.21), 'team', round=0.02),
        P('torso', 'box', (0.72, 0.42, 0.46), (0, 0.38, -0.02), 'steel', round=0.1),
        P('torso', 'box', (0.56, 0.28, 0.06), (0, 0.42, 0.22), 'team', round=0.04),
        P('torso', 'extrude', (), (0, 0.42, 0.25), 'brass', points=[[-0.12, 0.06], [0.12, 0.06], [0, -0.12]], depth=0.03),
        P('head', 'box', (0.04, 0.14, 0.3), (0, 0.27, -0.02), 'team', round=0.02),
        P('torso', 'cyl', (0.07, 0.3, 0.08), (0.18, 0.7, -0.24), 'gunmetal', seg=8, mirror=True),
        P('torso', 'cyl', (0.04, 0.03, 0.04), (0.18, 0.86, -0.24), 'vent', glow=True, seg=8, mirror=True),
        # power hammer: haft, head with glowing core
        P('hammer', 'cyl', (0.035, 0.8, 0.035), (0, 0, 0.18), 'leather', rot=[90, 0, 0], seg=8),
        P('hammer', 'box', (0.34, 0.24, 0.24), (0, 0, 0.6), 'gunmetal', round=0.04),
        P('hammer', 'box', (0.36, 0.08, 0.26), (0, 0, 0.6), 'brass', round=0.02),
        P('hammer', 'box', (0.1, 0.1, 0.27), (0, 0, 0.6), 'lens', glow=True),
        # tower shield with an original emblem (a chevron and a star)
        P('shield', 'box', (0.07, 0.86, 0.52), (0.04, 0, 0.08), 'team', round=0.04, rot=[0, -10, 0]),
        P('shield', 'box', (0.08, 0.88, 0.04), (0.04, 0, -0.18), 'brass', rot=[0, -10, 0]),
        P('shield', 'box', (0.08, 0.04, 0.54), (0.04, 0.42, 0.08), 'brass', rot=[0, -10, 0]),
        P('shield', 'extrude', (), (0.085, 0.05, 0.08), 'parchment', points=[[-0.16, 0.08], [0, -0.06], [0.16, 0.08], [0.16, -0.02], [0, -0.16], [-0.16, -0.02]], depth=0.02, rot=[0, 80, 0]),
        P('shield', 'gem', (0.04, 0.12, 0.12), (0.085, 0.24, 0.08), 'brass', rot=[0, -10, 0]),
    ]
    stance = hold(armR_x=-20, foreR_x=-40, armL_x=-30, foreL_x=-60) | {'armR.rot.z': [[0, 10]], 'armL.rot.z': [[0, -6]]}
    anims = {
        'idle': breathe(2.2, stance),
        'walk': walk(0.9, 20, 0.035, stance | {'torso.rot.z': [[0, -4], [0.45, 4], [0.9, -4]]}),
        'attack': {'length': 1.0, 'loop': False, 'tracks': stance | {
            'armR.rot.x': [[0, -20], [0.4, -170, 'out'], [0.5, -170], [0.62, 10, 'in'], [1.0, -20]],
            'foreR.rot.x': [[0, -40], [0.4, -10], [0.62, -5, 'in'], [1.0, -40]],
            'torso.rot.x': [[0, 0], [0.4, -10, 'out'], [0.62, 20, 'in'], [1.0, 0]],
            'hip.pos.y': [[0, 0], [0.4, 0.03], [0.62, -0.08, 'in'], [1.0, 0]],
            'shinR.rot.x': [[0, 0], [0.62, 25, 'in'], [1.0, 0]], 'shinL.rot.x': [[0, 0], [0.62, 25, 'in'], [1.0, 0]],
        }},
    }
    return model('鐵衛先鋒', bones, parts, anims)


# ---------- buildings (1 unit = 1 tile, footprint centred) ----------
def stripes(at, w, color='team'):
    return [P(None, 'box', (w, 0.05, 0.02), at, color)]


def hq():
    """主堡: stepped command bastion with buttresses, a spire mast, blast doors and searchlights."""
    bones = [{'id': 'light', 'at': [0, 2.1, 0]}, {'id': 'beacon', 'at': [0, 3.05, 0]}]
    parts = [
        P(None, 'box', (2.92, 0.18, 2.92), (0, 0.09, 0), 'concreteDark', round=0.05),
        P(None, 'box', (2.5, 0.75, 2.5), (0, 0.55, 0), 'concrete', round=0.08),
        P(None, 'box', (2.56, 0.08, 2.56), (0, 0.92, 0), 'steelDark', round=0.02),
        P(None, 'box', (1.7, 0.6, 1.7), (0, 1.26, 0), 'steel', round=0.06),
        P(None, 'box', (1.76, 0.08, 1.76), (0, 1.56, 0), 'team', round=0.02),
        P(None, 'box', (1.0, 0.45, 1.0), (0, 1.82, 0), 'gunmetal', round=0.05),
        P(None, 'cone', (0.42, 0.9), (0, 2.5, 0), 'team', seg=4, rot=[0, 45, 0]),
        P(None, 'cyl', (0.02, 0.5, 0.02), (0, 2.85, 0), 'steelDark', seg=4),
        # corner buttresses
        *[P(None, 'extrude', (), (sx * 1.2, 0.18, sz * 1.2), 'concreteDark', points=[[-0.2, 0], [0.2, 0], [0.05, 0.9], [-0.05, 0.9]], depth=0.36, rot=[0, 45 if sx * sz > 0 else -45, 0])
          for sx in (-1, 1) for sz in (-1, 1)],
        # blast door, hazard frame, team banners
        P(None, 'box', (0.7, 0.62, 0.06), (0, 0.5, 1.26), 'steelDark', round=0.03),
        P(None, 'box', (0.04, 0.62, 0.02), (0, 0.5, 1.3), 'gunmetal'),
        P(None, 'box', (0.82, 0.08, 0.08), (0, 0.84, 1.26), 'brass'),
        P(None, 'box', (0.34, 0.6, 0.02), (0.72, 0.6, 1.27), 'team', round=0.01, mirror=True),
        P(None, 'gem', (0.14, 0.18, 0.02), (0.72, 0.66, 1.29), 'parchment', mirror=True),
        P(None, 'box', (0.12, 0.08, 0.04), (0.6, 1.24, 0.86), 'lens', glow=True, mirror=True),
        # exhaust stacks at the back
        P(None, 'cyl', (0.12, 0.7, 0.14), (0.55, 1.45, -0.95), 'gunmetal', seg=10, mirror=True),
        P(None, 'cyl', (0.13, 0.05, 0.13), (0.55, 1.82, -0.95), 'brass', seg=10, mirror=True),
        # searchlight and beacon
        P('light', 'cyl', (0.1, 0.12, 0.12), (0, 0, 0.5), 'steelDark', rot=[90, 0, 0], seg=10),
        P('light', 'cyl', (0.09, 0.02, 0.09), (0, 0, 0.57), 'lens', rot=[90, 0, 0], seg=10, glow=True),
        P('beacon', 'sphere', (0.08, 0.08, 0.08), (0, 0, 0), 'vent', glow=True, seg=8),
    ]
    anims = {'idle': {'length': 4.0, 'tracks': {'light.rot.y': [[0, -50], [2.0, 50], [4.0, -50]], 'beacon.scale.all': [[0, 1], [0.3, 1.6], [0.6, 1], [4.0, 1]]}}}
    return model('鐵衛主堡', bones, parts, anims)


def barracks():
    """兵營: prefab arched barracks with sandbags, crates and a flag."""
    arch = [[math.cos(math.pi * i / 10) * 0.82, math.sin(math.pi * i / 10) * 0.82] for i in range(11)]
    bones = [{'id': 'flag', 'at': [1.2, 1.35, 0.7]}]
    parts = [
        P(None, 'box', (2.92, 0.14, 1.92), (0, 0.07, 0), 'concreteDark', round=0.04),
        P(None, 'extrude', (), (0, 0.14, -0.15), 'steel', points=arch, depth=2.5, rot=[0, 90, 0]),
        P(None, 'extrude', (), (0, 0.15, -0.15), 'team', points=[[x * 1.03, y * 1.03] for x, y in arch], depth=0.16, rot=[0, 90, 0]),
        *[P(None, 'extrude', (), (x, 0.15, -0.15), 'steelDark', points=[[px * 1.02, py * 1.02] for px, py in arch], depth=0.05, rot=[0, 90, 0]) for x in (-0.8, -0.4, 0.4, 0.8)],
        # front wall with door
        P(None, 'extrude', (), (0, 0.14, 0.66), 'gunmetal', points=arch, depth=0.06),
        P(None, 'box', (0.46, 0.52, 0.04), (0, 0.4, 0.7), 'steelDark', round=0.02),
        P(None, 'box', (0.56, 0.06, 0.05), (0, 0.68, 0.7), 'team'),
        P(None, 'box', (0.1, 0.08, 0.03), (0.4, 0.55, 0.7), 'lens', glow=True, mirror=True),
        # sandbag wall, crates
        *[P(None, 'capsule', (0.07, 0.14), (x, 0.21, 0.85), 'parchment', rot=[0, 0, 90]) for x in (-1.3, -1.05, -0.8)],
        *[P(None, 'capsule', (0.07, 0.14), (x, 0.33, 0.85), 'parchment', rot=[0, 0, 90]) for x in (-1.17, -0.92)],
        P(None, 'box', (0.28, 0.24, 0.24), (1.15, 0.26, 0.7), 'coat', round=0.02),
        P(None, 'box', (0.22, 0.2, 0.2), (0.9, 0.24, 0.75), 'coatDark', round=0.02),
        P(None, 'cyl', (0.02, 1.25, 0.02), (1.2, 0.76, 0.7), 'steelDark', seg=6),
        P('flag', 'box', (0.34, 0.24, 0.015), (-0.18, -0.12, 0), 'team', round=0.005),
    ]
    anims = {'idle': {'length': 2.4, 'tracks': {'flag.rot.y': [[0, -14], [1.2, 14], [2.4, -14]]}}}
    return model('鐵衛兵營', bones, parts, anims)


def collector():
    """採集點: drilling extractor over a glowing seam, with tanks and pipes."""
    bones = [{'id': 'drill', 'at': [0, 0.9, 0.1]}]
    parts = [
        P(None, 'box', (1.92, 0.14, 1.92), (0, 0.07, 0), 'concreteDark', round=0.04),
        P(None, 'cyl', (0.42, 0.04, 0.42), (0, 0.15, 0.1), 'ore', seg=10, glow=True),
        P(None, 'torus', (0.44, 0.05), (0, 0.17, 0.1), 'steelDark', rot=[90, 0, 0], seg=12),
        # derrick: four slanted legs and a top frame
        *[P(None, 'box', (0.06, 1.5, 0.06), (sx * 0.42, 0.8, 0.1 + sz * 0.42), 'gunmetal', rot=[-sz * 12, 0, sx * 12]) for sx in (-1, 1) for sz in (-1, 1)],
        P(None, 'box', (0.62, 0.08, 0.62), (0, 1.52, 0.1), 'team', round=0.02),
        P(None, 'box', (0.66, 0.04, 0.04), (0, 1.0, 0.42), 'brass'),
        P(None, 'box', (0.04, 0.04, 0.66), (0.33, 1.0, 0.1), 'brass', mirror=True),
        P('drill', 'cyl', (0.06, 0.9, 0.06), (0, 0.2, 0), 'steel', seg=8),
        P('drill', 'cone', (0.14, 0.34), (0, -0.4, 0), 'steelDark', rot=[180, 0, 0], seg=8),
        P('drill', 'box', (0.24, 0.16, 0.24), (0, 0.5, 0), 'gunmetal', round=0.03),
        # storage tanks with team bands, pipe to the seam
        P(None, 'cyl', (0.22, 0.6, 0.22), (-0.62, 0.44, -0.6), 'steel', seg=12),
        P(None, 'cyl', (0.23, 0.08, 0.23), (-0.62, 0.52, -0.6), 'team', seg=12),
        P(None, 'sphere', (0.44, 0.2, 0.44), (-0.62, 0.74, -0.6), 'steel', cut=0.5, seg=12),
        P(None, 'cyl', (0.17, 0.46, 0.17), (0.66, 0.37, -0.62), 'steel', seg=12),
        P(None, 'cyl', (0.18, 0.07, 0.18), (0.66, 0.42, -0.62), 'team', seg=12),
        P(None, 'torus', (0.32, 0.04), (-0.32, 0.2, -0.25), 'brass', rot=[0, 45, 0], arc=180, seg=10),
        P(None, 'box', (0.24, 0.2, 0.2), (0.68, 0.24, 0.66), 'ore', glow=True, round=0.02),
        P(None, 'box', (0.28, 0.22, 0.24), (0.68, 0.22, 0.66), 'coatDark', round=0.02),
    ]
    anims = {'idle': {'length': 1.6, 'tracks': {'drill.pos.y': [[0, 0], [0.8, -0.18], [1.6, 0]], 'drill.rot.y': [[0, 0], [1.6, 360, 'linear']]}}}
    return model('鐵衛採礦井', bones, parts, anims)


def tower():
    """防禦塔: armoured bunker with a twin-barrel turret on top."""
    bones = [{'id': 'turret', 'at': [0, 1.3, 0]}, {'id': 'barrels', 'parent': 'turret', 'at': [0, 0.08, 0.2]},
             {'id': 'muzzle', 'parent': 'barrels', 'at': [0, 0, 0.72], 'scale': 0}]
    parts = [
        P(None, 'box', (1.9, 0.16, 1.9), (0, 0.08, 0), 'concreteDark', round=0.04),
        P(None, 'extrude', (), (0, 0.16, 0), 'concrete', points=[[-0.8, 0], [0.8, 0], [0.62, 0.95], [-0.62, 0.95]], depth=1.4),
        P(None, 'box', (1.28, 0.1, 1.28), (0, 1.12, 0), 'team', round=0.02),
        P(None, 'box', (0.9, 0.08, 0.04), (0, 0.6, 0.71), 'steelDark'),
        P(None, 'box', (0.7, 0.05, 0.02), (0, 0.6, 0.73), 'lens', glow=True),
        P(None, 'box', (0.3, 0.5, 0.05), (0, 0.4, 0.72), 'steelDark', round=0.02),
        P('turret', 'cyl', (0.38, 0.22, 0.44), (0, 0, 0), 'gunmetal', seg=8),
        P('turret', 'box', (0.5, 0.2, 0.46), (0, 0.16, 0.02), 'steel', round=0.05),
        P('turret', 'box', (0.52, 0.05, 0.3), (0, 0.27, -0.04), 'team', round=0.02),
        P('turret', 'box', (0.1, 0.06, 0.04), (0.12, 0.2, 0.25), 'lens', glow=True),
        P('barrels', 'cyl', (0.045, 0.66, 0.05), (0.09, 0, 0.34), 'steelDark', rot=[90, 0, 0], seg=8, mirror=True),
        P('barrels', 'cyl', (0.065, 0.08, 0.065), (0.09, 0, 0.66), 'brass', rot=[90, 0, 0], seg=8, mirror=True),
    ] + muzzle('muzzle', (0.09, 0, 0.05), 0.14) + muzzle('muzzle', (-0.09, 0, 0.05), 0.14)
    anims = {
        'idle': {'length': 5.0, 'tracks': {'turret.rot.y': [[0, -35], [2.5, 35], [5.0, -35]]}},
        'attack': {'length': 0.5, 'loop': False, 'tracks': {
            'barrels.pos.z': [[0, 0], [0.04, -0.12, 'out'], [0.4, 0]],
            'muzzle.scale.all': flash_track(0.0, 1.2),
        }},
    }
    return model('鐵衛防禦砲塔', bones, parts, anims)


def clean(m):
    for p in m['parts']:
        if p.get('bone') is None:
            p.pop('bone', None)
        if p['shape'] in ('extrude', 'lathe'):
            p.pop('size', None)
        if p.get('at') == [0, 0, 0]:
            p.pop('at')
        for k in ('size', 'at', 'rot', 'points'):
            if k in p:
                p[k] = json.loads(json.dumps(p[k]), parse_float=lambda s: round(float(s), 3))
    return m


SET = {'rifleman': rifleman, 'assault': assault, 'heavy': heavy, 'commander': commander, 'vanguard': vanguard,
       'hq': hq, 'barracks': barracks, 'collector': collector, 'tower': tower}

if __name__ == '__main__':
    for k, f in SET.items():
        m = clean(f())
        with open(os.path.join(OUT, f'grim-{k}.json'), 'w') as fh:
            json.dump(m, fh, ensure_ascii=False, separators=(',', ':'))
        print(k, len(m['parts']), 'parts')
