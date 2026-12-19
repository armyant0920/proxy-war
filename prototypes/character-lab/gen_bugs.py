"""設定稿「異世界 C｜外星蟲族」→ 九個模型（.cache/spec.md 的對應段落）。

A different body plan from every other set: no humanoid skeleton. Chitin, bone spines,
sacs and membranes; team colour on the big carapace plates; acid glow only where they shoot.

    python3 prototypes/character-lab/gen_bugs.py   # writes chars/bugs-*.json
"""
import json, math, os, copy
from gen_grim import P, clean, flash_track, OUT

PALETTE = {
    'chitin': '#2a2530', 'chitinLight': '#4a4152', 'bone': '#d8cfbd', 'boneDark': '#a89f8c',
    'flesh': '#5a3a4a', 'fleshDark': '#3d2734', 'acid': '#8affe0', 'ore': '#c7b8ff', 'ground': '#5b5249',
}


def death_curl(bones, length=0.9):
    """Dying bug: legs curl up under it, the body drops to the ground and rolls a little onto its side."""
    body = next(b for b in bones if b['id'] == 'body')
    h = body['at'][1]
    t = {'body.pos.y': [[0, 0], [0.15 * length, 0.05, 'out'], [0.7 * length, -(h - 0.14), 'in'], [length, -(h - 0.16)]],
         'body.rot.z': [[0, 0], [0.7 * length, 16, 'in'], [length, 14]]}
    for b in bones:
        if b['id'][:1] in 'lr' and b['id'][1:].isdigit():
            s = 1 if b['id'][0] == 'l' else -1
            t[f"{b['id']}.rot.z"] = [[0, 0], [0.25 * length, s * -15], [0.7 * length, s * 62, 'in'], [length, s * 58]]
    return {'length': length, 'loop': False, 'tracks': t}


def model(name, bones, parts, anims):
    if any(b['id'] == 'body' for b in bones) and 'death' not in anims and 'walk' in anims:
        anims = anims | {'death': death_curl(bones)}
    return {'name': name, 'palette': copy.deepcopy(PALETTE), 'bones': bones, 'parts': parts, 'anims': anims}


def leg_parts(bone, mirror, hip_h, reach=0.3, rise=0.16, thick=0.035, color='chitin', tip='boneDark'):
    """A two-segment insect leg on `bone` (on the +x side): femur up and out, tibia down to the ground."""
    kx, ky = reach * 0.85, rise
    fl = math.hypot(kx, ky)
    fa = math.degrees(math.atan2(kx, ky))           # tilt of the femur from +y toward +x
    tx, ty = reach * 0.45, -hip_h - ky              # tibia from the knee to the foot
    tl = math.hypot(tx, ty)
    ta = math.degrees(math.atan2(tx, -ty))
    return [
        P(bone, 'capsule', (thick * 1.3, fl), (kx / 2, ky / 2, 0), color, rot=[0, 0, -fa], mirror=mirror),
        P(bone, 'capsule', (thick, tl), (kx + tx / 2, ky + ty / 2, 0), color, rot=[0, 0, ta], mirror=mirror),
        P(bone, 'cone', (thick * 1.1, 0.08), (kx + tx, ky + ty + 0.04, 0), tip, rot=[180, 0, 0], mirror=mirror, seg=6),
    ]


def legs(n, spread_z, side_x, hip_h, parent='body', **kw):
    """n legs per side, front to back; bones l1.., mirrored to r1.."""
    bones, parts = [], []
    for i in range(n):
        z = spread_z * (1 - 2 * i / max(1, n - 1)) if n > 1 else 0
        bones += [{'id': f'l{i + 1}', 'parent': parent, 'at': [side_x, 0, z], 'rot': [0, (1 - 2 * i / max(1, n - 1)) * -25, 0]},
                  {'id': f'r{i + 1}', 'parent': parent, 'at': [-side_x, 0, z], 'rot': [0, (1 - 2 * i / max(1, n - 1)) * 25, 0]}]
        parts += leg_parts(f'l{i + 1}', f'r{i + 1}', hip_h, **kw)
    return bones, parts


def gait(n, length, swing=18, lift=0.05, bob=0.02):
    """Alternating tripod-style gait: legs in the two groups move half a cycle apart."""
    t = {'body.pos.y': [[0, 0], [length / 4, bob], [length / 2, 0], [length * 3 / 4, bob], [length, 0]]}
    for i in range(n):
        for side, s in (('l', 1), ('r', -1)):
            g = (i + (0 if side == 'l' else 1)) % 2
            a, b = (swing, -swing) if g == 0 else (-swing, swing)
            t[f'{side}{i + 1}.rot.y'] = [[0, s * a], [length / 2, s * b], [length, s * a]]
            up = [[0, 0], [length / 4, lift], [length / 2, 0], [length, 0]] if g == 0 else [[0, 0], [length / 2, 0], [length * 3 / 4, lift], [length, 0]]
            t[f'{side}{i + 1}.pos.y'] = up
    return {'length': length, 'tracks': t}


def flash(bone, at, size, color='acid'):
    return [P(bone, 'sphere', (size, size, size * 1.4), at, color, glow=True, seg=8)]


# ---------- units ----------
def rifleman():
    """酸液噴射蟲: thin legs, acid sac on the back, two forward spray nozzles under a small head."""
    bones = [{'id': 'body', 'at': [0, 0.5, 0], 'rot': [-18, 0, 0]},
             {'id': 'abd', 'parent': 'body', 'at': [0, -0.04, -0.28]},
             {'id': 'sac', 'parent': 'body', 'at': [0, 0.2, -0.1]},
             {'id': 'head', 'parent': 'body', 'at': [0, 0.2, 0.22]},
             {'id': 'muzzle', 'parent': 'head', 'at': [0, -0.1, 0.36], 'scale': 0}]
    lb, lp = legs(2, 0.14, 0.12, 0.5, reach=0.5, rise=0.14, thick=0.025)
    bones += lb
    parts = lp + [
        P('abd', 'sphere', (0.4, 0.34, 0.56), (0, 0, -0.08), 'team', rot=[10, 0, 0]),
        P('abd', 'sphere', (0.36, 0.2, 0.5), (0, -0.07, -0.08), 'fleshDark', rot=[10, 0, 0]),
        P('abd', 'box', (0.42, 0.03, 0.06), (0, 0.1, -0.2), 'chitin'),
        P('abd', 'box', (0.4, 0.03, 0.06), (0, 0.07, 0.04), 'chitin'),
        P('body', 'sphere', (0.3, 0.34, 0.34), (0, 0.05, 0), 'chitinLight'),
        P('body', 'sphere', (0.28, 0.2, 0.3), (0, 0.14, 0.02), 'teamDark', cut=0.5),
        P('sac', 'sphere', (0.2, 0.24, 0.24), (0, 0.04, 0), 'acid', glow=True, seg=10),
        P('sac', 'torus', (0.1, 0.025), (0, 0.0, 0), 'bone', rot=[90, 0, 0], seg=10),
        P('head', 'sphere', (0.2, 0.17, 0.22), (0, 0, 0.04), 'chitin'),
        P('head', 'sphere', (0.05, 0.05, 0.05), (0.07, 0.04, 0.12), 'acid', glow=True, mirror=True, seg=6),
        P('head', 'cone', (0.045, 0.26), (0.06, -0.08, 0.22), 'bone', rot=[90, 0, 0], mirror=True, seg=6),
        P('head', 'cone', (0.06, 0.08), (0.06, -0.08, 0.1), 'boneDark', rot=[90, 0, 0], mirror=True, seg=6),
    ] + flash('muzzle', (0, 0, 0), 0.16)
    anims = {
        'idle': {'length': 1.6, 'tracks': {'body.pos.y': [[0, 0], [0.8, -0.015], [1.6, 0]], 'sac.scale.all': [[0, 1], [0.8, 1.12], [1.6, 1]], 'head.rot.y': [[0, -8], [0.8, 8], [1.6, -8]]}},
        'walk': gait(2, 0.6, 22, 0.06, 0.02) | {},
        'attack': {'length': 0.6, 'loop': False, 'tracks': {
            'body.rot.x': [[0, 0], [0.06, -10, 'out'], [0.35, 0]],
            'sac.scale.all': [[0, 1], [0.05, 0.8, 'out'], [0.4, 1]],
            'muzzle.scale.all': flash_track(0.03, 1.1),
        }},
    }
    return model('酸液噴射蟲', bones, parts, anims)


def scythe(bone, mirror):
    # a hooked blade in the bone's y/z plane: out along +y, curling forward (+z) at the tip
    blade = [[0.0, 0.0], [0.08, 0.06], [0.2, 0.12], [0.36, 0.16], [0.5, 0.12], [0.58, 0.02], [0.46, 0.06], [0.3, 0.04], [0.14, -0.02], [0.02, -0.06]]
    return [
        P(bone, 'capsule', (0.045, 0.24), (0, 0.14, 0), 'chitinLight', mirror=mirror),
        P(bone, 'extrude', (), (0, 0.26, 0), 'bone', points=[[z, y] for y, z in blade], depth=0.05, rot=[0, -90, 0], mirror=mirror),
    ]


def assault():
    """鐮刃突襲蟲: low six legs, two scythe forelimbs, a springy segmented abdomen."""
    bones = [{'id': 'body', 'at': [0, 0.34, 0]},
             {'id': 'abd', 'parent': 'body', 'at': [0, 0.02, -0.26]},
             {'id': 'abd2', 'parent': 'abd', 'at': [0, 0.02, -0.24]},
             {'id': 'head', 'parent': 'body', 'at': [0, 0.08, 0.24]},
             {'id': 'sL', 'parent': 'body', 'at': [0.14, 0.06, 0.2], 'rot': [-60, 0, -18]},
             {'id': 'sR', 'parent': 'body', 'at': [-0.14, 0.06, 0.2], 'rot': [-60, 0, 18]}]
    lb, lp = legs(3, 0.18, 0.14, 0.34, reach=0.5, rise=0.12, thick=0.024)
    bones += lb
    parts = lp + scythe('sL', 'sR') + [
        P('body', 'sphere', (0.36, 0.26, 0.44), (0, 0.02, 0), 'chitinLight'),
        P('body', 'sphere', (0.34, 0.16, 0.42), (0, 0.08, 0), 'team', cut=0.5),
        P('abd', 'sphere', (0.4, 0.26, 0.32), (0, 0, 0), 'team'),
        P('abd', 'box', (0.42, 0.03, 0.05), (0, 0.1, 0.08), 'chitin'),
        P('abd2', 'sphere', (0.3, 0.2, 0.3), (0, 0, -0.04), 'teamDark'),
        P('abd2', 'cone', (0.06, 0.16), (0, 0.0, -0.24), 'bone', rot=[-80, 0, 0], seg=6),
        P('head', 'sphere', (0.24, 0.18, 0.24), (0, 0, 0.06), 'chitin'),
        P('head', 'sphere', (0.06, 0.05, 0.06), (0.08, 0.04, 0.15), 'acid', glow=True, mirror=True, seg=6),
        P('head', 'cone', (0.03, 0.12), (0.05, -0.06, 0.2), 'bone', rot=[70, 0, 0], mirror=True, seg=6),
    ]
    raise_ = {'sL.rot.x': [[0, 0]], 'sR.rot.x': [[0, 0]]}
    anims = {
        'idle': {'length': 1.2, 'tracks': raise_ | {'body.pos.y': [[0, 0], [0.6, -0.02], [1.2, 0]], 'abd2.rot.x': [[0, 0], [0.6, 10], [1.2, 0]]}},
        'walk': gait(3, 0.45, 24, 0.06, 0.03) | {} ,
        'attack': {'length': 0.6, 'loop': False, 'tracks': {
            'sL.rot.x': [[0, 0], [0.22, -50, 'out'], [0.32, 60, 'in'], [0.6, 0]],
            'sR.rot.x': [[0, 0], [0.26, -50, 'out'], [0.36, 60, 'in'], [0.6, 0]],
            'body.pos.z': [[0, 0], [0.22, -0.06], [0.32, 0.12, 'in'], [0.6, 0]],
            'body.rot.x': [[0, 0], [0.22, -8], [0.32, 10, 'in'], [0.6, 0]],
        }},
    }
    anims['walk']['tracks'] |= raise_
    return model('鐮刃突襲蟲', bones, parts, anims)


def heavy():
    """甲殼重砲蟲: a huge carapace, a bio-cannon sac on the shoulder, spore sacs on the back."""
    bones = [{'id': 'body', 'at': [0, 0.6, 0]},
             {'id': 'gun', 'parent': 'body', 'at': [-0.12, 0.32, 0.18]},
             {'id': 'muzzle', 'parent': 'gun', 'at': [0, 0.02, 0.62], 'scale': 0},
             {'id': 'head', 'parent': 'body', 'at': [0, -0.06, 0.46]}]
    lb, lp = legs(2, 0.28, 0.3, 0.6, reach=0.4, rise=0.08, thick=0.055)
    bones += lb
    parts = lp + [
        P('body', 'sphere', (1.0, 0.7, 1.12), (0, 0.02, -0.06), 'team', cut=0.62),
        P('body', 'sphere', (0.92, 0.4, 1.02), (0, -0.08, -0.06), 'fleshDark'),
        *[P('body', 'box', (0.9 - abs(z) * 0.4, 0.04, 0.08), (0, 0.27 - abs(z) * 0.3, z), 'chitin', rot=[z * 60, 0, 0]) for z in (-0.3, -0.05, 0.2)],
        P('body', 'sphere', (0.18, 0.2, 0.18), (0.24, 0.32, -0.3), 'flesh'),
        P('body', 'sphere', (0.16, 0.18, 0.16), (0.08, 0.34, -0.42), 'flesh'),
        P('body', 'sphere', (0.12, 0.12, 0.12), (0.3, 0.28, -0.46), 'acid', glow=True, seg=8),
        P('head', 'sphere', (0.34, 0.24, 0.3), (0, 0, 0), 'chitinLight'),
        P('head', 'cone', (0.05, 0.22), (0.1, -0.08, 0.14), 'bone', rot=[80, 0, 0], mirror=True, seg=6),
        P('head', 'sphere', (0.06, 0.05, 0.06), (0.1, 0.05, 0.13), 'acid', glow=True, mirror=True, seg=6),
        # bio-cannon: a fat ribbed tube with a fleshy lip and a glowing throat
        P('gun', 'cyl', (0.15, 0.6, 0.18), (0, 0.02, 0.28), 'chitinLight', rot=[90, 0, 0], seg=10),
        *[P('gun', 'torus', (0.165, 0.025), (0, 0.02, 0.12 + 0.14 * i), 'bone', seg=12) for i in range(3)],
        P('gun', 'torus', (0.13, 0.05), (0, 0.02, 0.58), 'flesh', seg=12),
        P('gun', 'cyl', (0.1, 0.02, 0.1), (0, 0.02, 0.56), 'acid', rot=[90, 0, 0], seg=10, glow=True),
        P('gun', 'sphere', (0.3, 0.3, 0.3), (0, 0, -0.06), 'teamDark'),
    ] + flash('muzzle', (0, 0, 0), 0.26)
    anims = {
        'idle': {'length': 2.4, 'tracks': {'body.pos.y': [[0, 0], [1.2, -0.02], [2.4, 0]], 'gun.rot.y': [[0, -6], [1.2, 6], [2.4, -6]]}},
        'walk': gait(2, 1.0, 14, 0.05, 0.015),
        'attack': {'length': 1.1, 'loop': False, 'tracks': {
            'gun.pos.z': [[0, 0], [0.05, -0.16, 'out'], [0.6, 0]],
            'gun.rot.x': [[0, 0], [0.05, -10, 'out'], [0.6, 0]],
            'body.pos.y': [[0, 0], [0.06, -0.05, 'out'], [0.5, 0]],
            'muzzle.scale.all': flash_track(0.02, 1.3),
        }},
    }
    return model('甲殼重砲蟲', bones, parts, anims)


def commander():
    """母巢意識體: a tall node creature with a crown of sensors and two tentacle spines carrying a glowing membrane."""
    bones = [{'id': 'body', 'at': [0, 0.5, 0]},
             {'id': 'neck', 'parent': 'body', 'at': [0, 0.14, 0.1], 'rot': [-14, 0, 0]},
             {'id': 'head', 'parent': 'neck', 'at': [0, 0.6, 0.04]},
             {'id': 'muzzle', 'parent': 'head', 'at': [0, 0.02, 0.3], 'scale': 0},
             {'id': 'sail', 'parent': 'neck', 'at': [0, 0.3, -0.2], 'rot': [20, 0, 0]}]
    lb, lp = legs(2, 0.16, 0.16, 0.5, reach=0.42, rise=0.12, thick=0.03)
    bones += lb
    parts = lp + [
        P('body', 'sphere', (0.46, 0.32, 0.5), (0, 0.02, -0.06), 'chitinLight'),
        P('body', 'sphere', (0.44, 0.2, 0.48), (0, 0.1, -0.06), 'teamDark', cut=0.5),
        P('neck', 'capsule', (0.12, 0.44), (0, 0.3, 0), 'chitin'),
        *[P('neck', 'torus', (0.13, 0.025), (0, 0.15 + 0.12 * i, 0), 'bone', rot=[90, 0, 0], seg=10) for i in range(3)],
        P('head', 'sphere', (0.3, 0.24, 0.3), (0, 0, 0.04), 'chitinLight'),
        P('head', 'sphere', (0.12, 0.1, 0.06), (0, 0.0, 0.18), 'acid', glow=True, seg=8),
        # crown of sensor spines
        *[P('head', 'cone', (0.035, 0.3), (0.12 * math.sin(a), 0.18, -0.02 + 0.08 * math.cos(a)), 'bone', rot=[-20 * math.cos(a), 0, -25 * math.sin(a)], seg=6)
          for a in (-1.2, -0.6, 0, 0.6, 1.2)],
        # command tentacles: two spines carrying the team membrane (the banner)
        P('sail', 'capsule', (0.03, 0.7), (0.24, 0.32, 0), 'chitin', rot=[0, 0, -18], mirror=True),
        P('sail', 'cone', (0.04, 0.14), (0.36, 0.72, 0), 'bone', rot=[0, 0, -18], mirror=True, seg=6),
        P('sail', 'extrude', (), (0, 0, -0.01), 'team', points=[[-0.12, 0.05], [0.12, 0.05], [0.34, 0.62], [0.16, 0.5], [0, 0.66], [-0.16, 0.5], [-0.34, 0.62]], depth=0.02),
        P('sail', 'box', (0.02, 0.5, 0.025), (0, 0.34, -0.01), 'acid', glow=True),
    ] + flash('muzzle', (0, 0, 0), 0.2)
    anims = {
        'idle': {'length': 2.2, 'tracks': {'sail.rot.x': [[0, 0], [1.1, 10], [2.2, 0]], 'sail.rot.y': [[0, -6], [1.1, 6], [2.2, -6]], 'neck.rot.x': [[0, 0], [1.1, 4], [2.2, 0]]}},
        'walk': gait(2, 0.8, 20, 0.05, 0.02),
        'attack': {'length': 0.8, 'loop': False, 'tracks': {
            'neck.rot.x': [[0, 0], [0.2, -12, 'out'], [0.32, 18, 'in'], [0.8, 0]],
            'sail.rot.x': [[0, 0], [0.2, 20], [0.32, -10, 'in'], [0.8, 0]],
            'muzzle.scale.all': flash_track(0.3, 1.3),
        }},
    }
    anims['walk']['tracks'] |= {'sail.rot.x': [[0, 6], [0.4, 14], [0.8, 6]]}
    return model('母巢意識體', bones, parts, anims)


def vanguard():
    """巨顎守衛: the widest four-legged carapace guard, a huge bone frill-shield in front, giant mandibles."""
    bones = [{'id': 'body', 'at': [0, 0.55, 0]},
             {'id': 'head', 'parent': 'body', 'at': [0, 0.06, 0.46]},
             {'id': 'jawL', 'parent': 'head', 'at': [0.16, -0.12, 0.2]},
             {'id': 'jawR', 'parent': 'head', 'at': [-0.16, -0.12, 0.2]}]
    lb, lp = legs(2, 0.3, 0.36, 0.55, reach=0.4, rise=0.06, thick=0.075)
    bones += lb
    jaw = [[0, 0], [0.05, 0.16], [0.02, 0.34], [-0.08, 0.46], [-0.06, 0.32], [-0.06, 0.12], [-0.03, 0]]
    parts = lp + [
        P('body', 'sphere', (1.1, 0.7, 1.0), (0, 0.04, -0.12), 'chitinLight', cut=0.62),
        P('body', 'sphere', (1.0, 0.4, 0.92), (0, -0.06, -0.12), 'fleshDark'),
        P('body', 'sphere', (0.9, 0.5, 0.8), (0, 0.12, -0.18), 'teamDark', cut=0.5),
        # the frill-shield: a tall curved bone plate painted in team colour
        P('head', 'extrude', (), (0, 0.32, -0.04), 'team', points=[[0.55 * math.cos(math.pi * i / 12), 0.55 * math.sin(math.pi * i / 12)] for i in range(13)] + [[-0.3, -0.18], [0.3, -0.18]], depth=0.07, rot=[-12, 0, 0]),
        P('head', 'torus', (0.55, 0.045), (0, 0.32, -0.04), 'bone', rot=[-12, 0, 0], arc=180, seg=14),
        *[P('head', 'cone', (0.05, 0.2), (0.5 * math.cos(a), 0.32 + 0.5 * math.sin(a), -0.04), 'bone', rot=[0, 0, math.degrees(a) - 90], seg=6)
          for a in (0.35, 0.95, 1.57, 2.19, 2.79)],
        P('head', 'sphere', (0.44, 0.3, 0.36), (0, 0, 0.08), 'chitin'),
        P('head', 'sphere', (0.06, 0.05, 0.05), (0.12, 0.06, 0.24), 'acid', glow=True, mirror=True, seg=6),
        P('jawL', 'extrude', (), (0, 0, 0), 'bone', points=[[x, y] for x, y in jaw], depth=0.06, rot=[90, 0, 0]),
        P('jawR', 'extrude', (), (0, 0, 0), 'bone', points=[[-x, y] for x, y in jaw], depth=0.06, rot=[90, 0, 0]),
    ]
    anims = {
        'idle': {'length': 2.4, 'tracks': {'body.pos.y': [[0, 0], [1.2, -0.02], [2.4, 0]], 'jawL.rot.y': [[0, 0], [1.2, -8], [2.4, 0]], 'jawR.rot.y': [[0, 0], [1.2, 8], [2.4, 0]]}},
        'walk': gait(2, 1.0, 12, 0.05, 0.02),
        'attack': {'length': 0.9, 'loop': False, 'tracks': {
            'body.pos.z': [[0, 0], [0.3, -0.08, 'out'], [0.42, 0.22, 'in'], [0.9, 0]],
            'head.rot.x': [[0, 0], [0.3, -14, 'out'], [0.42, 14, 'in'], [0.9, 0]],
            'jawL.rot.y': [[0, 0], [0.3, -30, 'out'], [0.44, 22, 'in'], [0.9, 0]],
            'jawR.rot.y': [[0, 0], [0.3, 30, 'out'], [0.44, -22, 'in'], [0.9, 0]],
        }},
    }
    return model('巨顎守衛', bones, parts, anims)


# ---------- buildings ----------
def ribs(cx, cz, r, h, n, color='bone', phase=0.0):
    out = []
    for i in range(n):
        a = phase + 2 * math.pi * i / n
        out.append(P(None, 'torus', (r, 0.05), (cx, 0.1, cz), color, rot=[90, 0, math.degrees(a)], arc=180, seg=12, scale=[1, h / r, 1]))
    return out


def hq():
    """主母巢: a layered bone hive, a big hatching chamber in the middle and a tall nerve spine."""
    bones = [{'id': 'heart', 'at': [0, 1.45, 0.1]}, {'id': 'tip', 'at': [0, 3.15, -0.3]}]
    parts = [
        P(None, 'sphere', (2.9, 0.9, 2.9), (0, 0.0, 0), 'ground', cut=0.5),
        P(None, 'sphere', (2.5, 1.4, 2.5), (0, 0.06, 0), 'chitinLight', cut=0.5),
        P(None, 'sphere', (1.7, 1.6, 1.7), (0, 0.6, -0.05), 'chitin', cut=0.55),
        *[P(None, 'cone', (0.09, 0.9), (1.1 * math.cos(a), 0.6, 1.1 * math.sin(a)), 'bone', rot=[math.degrees(math.sin(a)) * 0.45, 0, -math.degrees(math.cos(a)) * 0.45], seg=6)
          for a in [i * math.pi / 4 + 0.3 for i in range(8)]],
        P('heart', 'sphere', (0.9, 0.8, 0.9), (0, 0, 0), 'team', seg=14),
        *[P('heart', 'box', (0.05, 0.6, 0.9), (0, 0, 0), 'teamDark', rot=[0, a, 0]) for a in (0, 60, 120)],
        P('heart', 'sphere', (0.4, 0.4, 0.4), (0, 0.04, 0.34), 'acid', glow=True, seg=10),
        # nerve spine
        P(None, 'cone', (0.22, 2.0), (0, 2.2, -0.3), 'bone', seg=8),
        *[P(None, 'cone', (0.07, 0.5), (0.18 * s, 1.9 + 0.3 * i, -0.3), 'boneDark', rot=[0, 0, -s * 40], seg=6) for i in range(3) for s in (-1, 1)],
        P('tip', 'sphere', (0.12, 0.12, 0.12), (0, 0, 0), 'acid', glow=True, seg=8),
        # entrance on the +z side
        P(None, 'sphere', (0.7, 0.7, 0.3), (0, 0.1, 1.15), 'fleshDark', cut=0.5),
        P(None, 'sphere', (0.5, 0.5, 0.2), (0, 0.1, 1.22), 'chitin', cut=0.5),
        P(None, 'torus', (0.36, 0.05), (0, 0.1, 1.2), 'bone', arc=180, seg=12),
    ]
    anims = {'idle': {'length': 2.0, 'tracks': {'heart.scale.all': [[0, 1], [0.3, 1.08], [0.6, 1], [0.9, 1.06], [2.0, 1]], 'tip.scale.all': [[0, 1], [1.0, 1.6], [2.0, 1]]}}}
    return model('主母巢', bones, parts, anims)


def barracks():
    """孵化巢: a long organic hatching gallery, a row of egg sacs and a wide entrance."""
    bones = [{'id': f'egg{i}', 'at': [-1.0 + 0.5 * i, 0.26, 0.72]} for i in range(5)]
    parts = [
        P(None, 'sphere', (2.95, 0.5, 1.95), (0, 0, 0), 'ground', cut=0.5),
        P(None, 'capsule', (0.62, 1.5), (0, 0.5, -0.2), 'chitinLight', rot=[0, 0, 90]),
        P(None, 'capsule', (0.5, 1.6), (0, 0.72, -0.24), 'team', rot=[0, 0, 90], scale=[1, 1, 0.9]),
        *[P(None, 'torus', (0.66, 0.05), (x, 0.5, -0.2), 'bone', rot=[0, 90, 0], arc=200, seg=12) for x in (-0.9, -0.3, 0.3, 0.9)],
        P(None, 'sphere', (0.8, 0.7, 0.3), (0, 0.18, 0.4), 'fleshDark', cut=0.5),
        P(None, 'sphere', (0.6, 0.56, 0.2), (0, 0.18, 0.47), 'chitin', cut=0.5),
        *[P(f'egg{i}', 'sphere', (0.24, 0.32, 0.24), (0, 0, 0), 'flesh', seg=10) for i in range(5) if i != 2],
        *[P(f'egg{i}', 'sphere', (0.12, 0.16, 0.12), (0, 0.04, 0.06), 'acid', glow=True, seg=8) for i in range(5) if i != 2],
    ]
    anims = {'idle': {'length': 2.0, 'tracks': {f'egg{i}.scale.all': [[0, 1], [0.5 + 0.3 * i % 1.4, 1.12], [2.0, 1]] for i in range(5) if i != 2}}}
    return model('孵化巢', bones, parts, anims)


def collector():
    """晶礦寄生體: a parasitic root driven into the vein, crystallised sacs and feeding tentacles around it."""
    bones = [{'id': 'bulb', 'at': [0, 1.1, 0]}]
    parts = [
        P(None, 'sphere', (1.95, 0.4, 1.95), (0, 0, 0), 'ground', cut=0.5),
        *[P(None, 'gem', (0.24, 0.5 + 0.1 * i, 0.24), (0.62 * math.cos(a), 0.22, 0.62 * math.sin(a)), 'ore', rot=[0, 0, 20 * math.cos(a)], glow=True)
          for i, a in enumerate([0.4, 1.9, 3.4, 4.8])],
        P(None, 'cone', (0.3, 1.2), (0, 0.6, 0), 'fleshDark', seg=8),
        *[P(None, 'torus', (0.4, 0.05), (0.3 * math.cos(a), 0.2, 0.3 * math.sin(a)), 'flesh', rot=[0, -math.degrees(a), 0], arc=150, seg=10)
          for a in (0.4, 1.9, 3.4, 4.8)],
        P('bulb', 'sphere', (0.6, 0.56, 0.6), (0, 0, 0), 'team', seg=12),
        P('bulb', 'sphere', (0.62, 0.2, 0.62), (0, -0.1, 0), 'teamDark', seg=12),
        *[P('bulb', 'cone', (0.05, 0.3), (0.24 * math.cos(a), 0.22, 0.24 * math.sin(a)), 'bone', rot=[math.degrees(math.sin(a)) * 0.6, 0, -math.degrees(math.cos(a)) * 0.6], seg=6) for a in (0.5, 2.6, 4.7)],
        P('bulb', 'sphere', (0.16, 0.16, 0.16), (0, 0.24, 0.12), 'acid', glow=True, seg=8),
    ]
    anims = {'idle': {'length': 1.6, 'tracks': {'bulb.scale.all': [[0, 1], [0.8, 1.1], [1.6, 1]], 'bulb.rot.y': [[0, 0], [1.6, 40]]}}}
    return model('晶礦寄生體', bones, parts, anims)


def tower():
    """骨刺防禦蟲: a bone mound with a turning spine launcher on top."""
    bones = [{'id': 'turret', 'at': [0, 1.2, 0]}, {'id': 'tube', 'parent': 'turret', 'at': [0, 0.1, 0.1]},
             {'id': 'muzzle', 'parent': 'tube', 'at': [0, 0, 0.72], 'scale': 0}]
    parts = [
        P(None, 'sphere', (1.95, 0.5, 1.95), (0, 0, 0), 'ground', cut=0.5),
        P(None, 'cyl', (0.48, 1.0, 0.8), (0, 0.6, 0), 'chitinLight', seg=8),
        *[P(None, 'cone', (0.12, 0.8), (0.7 * math.cos(a), 0.4, 0.7 * math.sin(a)), 'bone', rot=[math.degrees(math.sin(a)) * 0.35, 0, -math.degrees(math.cos(a)) * 0.35], seg=6)
          for a in [i * math.pi / 3 + 0.5 for i in range(6)]],
        P(None, 'cyl', (0.52, 0.1, 0.52), (0, 1.1, 0), 'team', seg=10),
        P('turret', 'sphere', (0.6, 0.44, 0.6), (0, 0.06, -0.05), 'team', seg=12),
        P('turret', 'sphere', (0.62, 0.2, 0.62), (0, -0.04, -0.05), 'teamDark', seg=12),
        P('turret', 'sphere', (0.12, 0.12, 0.12), (0, 0.24, 0.1), 'acid', glow=True, seg=8),
        P('tube', 'cyl', (0.09, 0.62, 0.12), (0, 0, 0.36), 'bone', rot=[90, 0, 0], seg=8),
        *[P('tube', 'cone', (0.03, 0.22), (0.08 * math.cos(a), 0.08 * math.sin(a), 0.66), 'boneDark', rot=[90, 0, 0], seg=5) for a in (0.0, 2.1, 4.2)],
        P('tube', 'torus', (0.11, 0.03), (0, 0, 0.6), 'flesh', seg=10),
    ] + flash('muzzle', (0, 0, 0), 0.2)
    anims = {
        'idle': {'length': 5.0, 'tracks': {'turret.rot.y': [[0, -35], [2.5, 35], [5.0, -35]]}},
        'attack': {'length': 0.6, 'loop': False, 'tracks': {'tube.pos.z': [[0, 0], [0.05, -0.14, 'out'], [0.45, 0]], 'muzzle.scale.all': flash_track(0.02, 1.2)}},
    }
    return model('骨刺防禦蟲', bones, parts, anims)


SET = {'rifleman': rifleman, 'assault': assault, 'heavy': heavy, 'commander': commander, 'vanguard': vanguard,
       'hq': hq, 'barracks': barracks, 'collector': collector, 'tower': tower}

if __name__ == '__main__':
    for k, f in SET.items():
        m = clean(f())
        with open(os.path.join(OUT, f'bugs-{k}.json'), 'w') as fh:
            json.dump(m, fh, ensure_ascii=False, separators=(',', ':'))
        print(k, len(m['parts']), 'parts')
