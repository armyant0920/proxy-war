"""The lane game's own models (英雄對抗, v0.64): three heroes, three troops, three buildings.

What a hero lane game needs from its figures (docs/hero-lanes.md, "外觀"): a hero is known by
its outline alone (one oversized feature that says where its power comes from and which way it
faces, big head and shoulders, something that trails), lightest and most saturated at the top;
troops are small, plain, two-tone, every one of a kind alike; buildings are tall with a glowing
top. Original designs: no existing game's characters, buildings or emblems.

    python3 prototypes/character-lab/gen_lanes.py   # writes src/art/models/lanes/*.json
"""
import json, os

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
OUT = os.path.join(ROOT, 'src', 'art', 'models', 'lanes')
BY, DATE = 'Claude Fable 5.2', '2026-12-25'

STONE = {'stone': '#948d7e', 'stoneDark': '#6a655b', 'stoneLight': '#b3ac9b', 'metal': '#3f444b', 'brass': '#c29a45', 'core': '#f4fbff'}


def P(bone, shape, size, at=(0, 0, 0), color='stone', **kw):
    p = {'shape': shape, 'size': list(size), 'at': list(at), 'color': color}
    if bone:
        p['bone'] = bone
    p.update(kw)
    return p


def write(name, m):
    m = {'name': m['name'], 'by': BY, 'date': DATE, **{k: v for k, v in m.items() if k != 'name'}}
    with open(os.path.join(OUT, name + '.json'), 'w', encoding='utf-8') as f:
        json.dump(m, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')


def ring(n, r, fn):
    """n parts round the y axis at radius r: fn(x, z, degrees) for each."""
    import math
    out = []
    for i in range(n):
        a = 360.0 * i / n
        out.append(fn(round(r * math.sin(math.radians(a)), 3), round(r * math.cos(math.radians(a)), 3), a))
    return out


# ---------- buildings (1 unit = 1 tile; the parts listed last fall off first as it is worn down) ----------
def tower():
    """哨塔: a slim six-sided pylon on a stepped foot; a collar with hanging team plates, three
    prongs cradling a tall crystal that glows in its side's colour. About 7.6 tiles tall on a 2x2 foot."""
    parts = [
        P(None, 'box', (1.9, 0.3, 1.9), (0, 0.15, 0), 'stoneDark', round=0.05),
        P(None, 'cyl', (0.4, 4.3, 0.64), (0, 2.75, 0), 'stone', seg=6, shade='stoneDark'),
        P(None, 'gem', (0.95, 1.9, 0.95), (0, 6.55, 0), 'team', glow=True),
        P(None, 'box', (1.5, 0.36, 1.5), (0, 0.46, 0), 'stone', round=0.05),
        P(None, 'cyl', (0.8, 0.26, 0.62), (0, 4.98, 0), 'stoneDark', seg=6),
        P(None, 'cyl', (0.56, 0.2, 0.56), (0, 5.2, 0), 'metal', seg=6),
        P(None, 'gem', (0.4, 0.8, 0.4), (0, 6.55, 0), 'core', glow=True, outline=False),
        P(None, 'cyl', (0.6, 0.16, 0.63), (0, 1.5, 0), 'team', seg=6),
        P(None, 'cyl', (0.48, 0.14, 0.5), (0, 3.6, 0), 'team', seg=6),
    ]
    parts += ring(3, 0.62, lambda x, z, a: P(None, 'box', (0.16, 1.5, 0.2), (x, 5.95, z), 'metal', rot=[0, a, 0], round=0.04))
    parts += ring(3, 0.5, lambda x, z, a: P(None, 'cone', (0.13, 0.5), (x * 0.92, 6.95, z * 0.92), 'brass', seg=5))
    parts += ring(6, 0.78, lambda x, z, a: P(None, 'box', (0.34, 0.9, 0.06), (x, 4.42, z), 'team', rot=[0, a, 0], shade='teamDark'))
    parts += ring(4, 0.98, lambda x, z, a: P(None, 'box', (0.3, 0.5, 0.3), (x, 0.55, z), 'stoneLight', rot=[0, a + 45, 0], round=0.04))
    return {'name': '哨塔', 'palette': STONE, 'parts': parts, 'style': {'outline': 0.03}}


def fort():
    """堡壘: a broad eight-sided keep with four buttresses, a second tier, and two horns holding a
    large glowing orb. About 8.6 tiles tall on a 3x3 foot."""
    parts = [
        P(None, 'box', (2.95, 0.4, 2.95), (0, 0.2, 0), 'stoneDark', round=0.06),
        P(None, 'cyl', (1.02, 3.6, 1.32), (0, 2.2, 0), 'stone', seg=8, shade='stoneDark'),
        P(None, 'sphere', (1.35, 1.35, 1.35), (0, 7.75, 0), 'team', glow=True, seg=12),
        P(None, 'cyl', (0.66, 2.0, 0.86), (0, 5.0, 0), 'stoneLight', seg=8, shade='stone'),
        P(None, 'cyl', (1.2, 0.3, 1.05), (0, 4.1, 0), 'stoneDark', seg=8),
        P(None, 'cyl', (0.95, 0.28, 0.7), (0, 6.1, 0), 'metal', seg=8),
        P(None, 'sphere', (0.6, 0.6, 0.6), (0, 7.75, 0), 'core', glow=True, outline=False, seg=8),
        P(None, 'cyl', (1.14, 0.24, 1.2), (0, 1.7, 0), 'team', seg=8),
        P(None, 'cyl', (0.76, 0.2, 0.8), (0, 5.3, 0), 'team', seg=8),
        P(None, 'box', (0.3, 2.3, 0.34), (-0.82, 7.2, 0), 'metal', rot=[0, 0, 14], round=0.06, mirror=True),
        P(None, 'cone', (0.2, 0.8), (-1.1, 8.6, 0), 'brass', rot=[0, 0, 14], seg=5, mirror=True),
    ]
    parts += ring(4, 1.38, lambda x, z, a: P(None, 'box', (0.62, 2.6, 0.62), (x, 1.5, z), 'stoneDark', rot=[0, a + 45, 0], round=0.06))
    parts += ring(4, 1.38, lambda x, z, a: P(None, 'box', (0.7, 0.3, 0.7), (x, 2.95, z), 'team', rot=[0, a + 45, 0], round=0.05))
    parts += ring(8, 1.26, lambda x, z, a: P(None, 'box', (0.4, 1.0, 0.07), (x * 0.93, 3.45, z * 0.93), 'team', rot=[0, a, 0], shade='teamDark'))
    return {'name': '堡壘', 'palette': STONE, 'parts': parts, 'style': {'outline': 0.03}}


def base():
    """主堡: the biggest thing on the map: a stepped platform wider than its foot, four corner
    pylons with lit tips, a spire, and a great crystal inside a tilted ring. About 10.5 tiles tall."""
    parts = [
        P(None, 'box', (4.1, 0.5, 4.1), (0, 0.25, 0), 'stoneDark', round=0.08),
        P(None, 'box', (3.2, 1.0, 3.2), (0, 1.0, 0), 'stone', round=0.08, shade='stoneDark'),
        P(None, 'gem', (1.7, 3.0, 1.7), (0, 8.7, 0), 'team', glow=True),
        P(None, 'box', (2.3, 1.3, 2.3), (0, 2.15, 0), 'stoneLight', round=0.08, shade='stone'),
        P(None, 'cyl', (0.5, 3.9, 0.82), (0, 4.75, 0), 'stone', seg=8, shade='stoneDark'),
        P(None, 'cyl', (0.95, 0.3, 0.6), (0, 6.8, 0), 'metal', seg=8),
        P(None, 'gem', (0.7, 1.3, 0.7), (0, 8.7, 0), 'core', glow=True, outline=False),
        P(None, 'torus', (1.5, 0.11), (0, 8.5, 0), 'brass', rot=[72, 0, 18], seg=20),
        P(None, 'box', (3.3, 0.22, 3.3), (0, 1.55, 0), 'team', round=0.04),
        P(None, 'box', (2.4, 0.2, 2.4), (0, 2.85, 0), 'team', round=0.04),
        P(None, 'cyl', (0.62, 0.2, 0.66), (0, 4.3, 0), 'team', seg=8),
    ]
    parts += ring(4, 2.05, lambda x, z, a: P(None, 'cyl', (0.24, 3.6, 0.34), (x, 2.3, z), 'stoneDark', rot=[0, a + 45, 0], seg=6))
    parts += ring(4, 2.05, lambda x, z, a: P(None, 'gem', (0.5, 0.9, 0.5), (x, 4.55, z), 'team', glow=True))
    parts += ring(4, 2.05, lambda x, z, a: P(None, 'cyl', (0.36, 0.2, 0.36), (x, 4.0, z), 'brass', seg=6))
    parts += ring(4, 1.2, lambda x, z, a: P(None, 'box', (0.9, 1.3, 0.08), (x, 2.2, z), 'team', rot=[0, a, 0], shade='teamDark'))
    parts += ring(3, 0.8, lambda x, z, a: P(None, 'box', (0.2, 1.9, 0.24), (x, 7.6, z), 'metal', rot=[0, a, 0], round=0.05))
    return {'name': '主堡', 'palette': STONE, 'parts': parts, 'style': {'outline': 0.03}}



# ---------- troops: small, plain, two-tone (their side's colour and one grey), every one of a kind alike ----------
GREY = {'grey': '#8a8780', 'greyDark': '#5d5b56', 'pale': '#d9d5c8', 'core': '#f4fbff'}


def troop_walk(L=0.6, stride=30):
    return {'length': L, 'tracks': {
        'legR.rot.x': [[0, stride], [L / 2, -stride], [L, stride]],
        'legL.rot.x': [[0, -stride], [L / 2, stride], [L, -stride]],
        'hip.pos.y': [[0, -0.02], [L / 4, 0.02], [L / 2, -0.02], [L * 3 / 4, 0.02], [L, -0.02]],
        'body.rot.x': [[0, 8]],
    }}


def troop_death(L=0.7):
    return {'length': L, 'loop': False, 'tracks': {
        'hip.rot.x': [[0, 0], [L * 0.7, -84, 'in'], [L, -80]],
        'hip.pos.y': [[0, 0], [L * 0.7, -0.3, 'in'], [L, -0.32]],
    }}


def blade():
    """近戰兵: a squat foot soldier: body in its side's colour, grey helmet with a crest, a round
    shield on the left arm, a short blade in the right hand. The front row of a wave."""
    bones = [
        {'id': 'hip', 'at': [0, 0.36, 0]},
        {'id': 'body', 'parent': 'hip', 'at': [0, 0.02, 0]},
        {'id': 'head', 'parent': 'body', 'at': [0, 0.5, 0.02]},
        {'id': 'armR', 'parent': 'body', 'at': [-0.24, 0.4, 0]},
        {'id': 'armL', 'parent': 'body', 'at': [0.24, 0.4, 0], 'rot': [-50, 0, 0]},
        {'id': 'legR', 'parent': 'hip', 'at': [-0.12, 0, 0]},
        {'id': 'legL', 'parent': 'hip', 'at': [0.12, 0, 0]},
    ]
    parts = [
        P('legR', 'capsule', (0.09, 0.2), (0, -0.18, 0), 'greyDark', mirror='legL'),
        P('body', 'box', (0.4, 0.46, 0.3), (0, 0.24, 0), 'team', round=0.12, shade='teamDark'),
        P('body', 'box', (0.42, 0.08, 0.32), (0, 0.04, 0), 'greyDark', round=0.03),
        P('head', 'sphere', (0.3, 0.3, 0.3), (0, 0.1, 0), 'grey'),
        P('head', 'box', (0.06, 0.08, 0.28), (0, 0.25, -0.02), 'team', round=0.03),
        P('armR', 'capsule', (0.07, 0.2), (0, -0.14, 0), 'grey'),
        P('armR', 'box', (0.05, 0.5, 0.1), (0, -0.5, 0.02), 'pale', round=0.02),
        P('armL', 'capsule', (0.07, 0.2), (0, -0.14, 0), 'grey'),
        P('armL', 'cyl', (0.26, 0.06, 0.26), (0.04, -0.3, 0), 'teamDark', rot=[0, 0, 0], seg=10),
        P('armL', 'cyl', (0.09, 0.09, 0.09), (0.04, -0.34, 0), 'pale', seg=8),
    ]
    anims = {
        'idle': {'length': 1.6, 'tracks': {'hip.pos.y': [[0, 0], [0.8, -0.015], [1.6, 0]], 'armR.rot.x': [[0, -30]]}},
        'walk': troop_walk() | {},
        'attack': {'length': 0.5, 'loop': False, 'tracks': {
            'armR.rot.x': [[0, -30], [0.1, 40, 'in'], [0.2, -110, 'out'], [0.5, -30]],
            'body.rot.x': [[0, 0], [0.1, -8], [0.2, 16, 'out'], [0.5, 0]],
        }},
        'death': troop_death(),
    }
    anims['walk']['tracks']['armR.rot.x'] = [[0, -30]]
    return {'name': '近戰兵', 'palette': GREY, 'bones': bones, 'parts': parts, 'anims': anims, 'style': {'outline': 0.03}}


def gunner():
    """遠程兵: slimmer, a flat cap and a chest band in its side's colour, a short bolt-thrower held in both hands whose
    tip glows in its side's colour. The back row of a wave."""
    bones = [
        {'id': 'hip', 'at': [0, 0.4, 0]},
        {'id': 'body', 'parent': 'hip', 'at': [0, 0.02, 0]},
        {'id': 'head', 'parent': 'body', 'at': [0, 0.5, 0.02]},
        {'id': 'arms', 'parent': 'body', 'at': [0, 0.36, 0.1]},
        {'id': 'tip', 'parent': 'arms', 'at': [-0.1, -0.06, 0.62]},
        {'id': 'legR', 'parent': 'hip', 'at': [-0.1, 0, 0]},
        {'id': 'legL', 'parent': 'hip', 'at': [0.1, 0, 0]},
    ]
    parts = [
        P('legR', 'capsule', (0.075, 0.24), (0, -0.2, 0), 'greyDark', mirror='legL'),
        P('body', 'box', (0.3, 0.46, 0.24), (0, 0.24, 0), 'grey', round=0.1, shade='greyDark'),
        P('body', 'box', (0.32, 0.2, 0.26), (0, 0.36, 0), 'team', round=0.06),
        P('head', 'sphere', (0.26, 0.26, 0.26), (0, 0.08, 0), 'pale'),
        P('head', 'cyl', (0.2, 0.07, 0.2), (0, 0.2, 0), 'team', seg=8),
        P('arms', 'capsule', (0.06, 0.2), (-0.2, -0.06, 0.08), 'grey', rot=[70, 0, -20], mirror=True),
        P('arms', 'box', (0.11, 0.11, 0.6), (-0.1, -0.06, 0.28), 'greyDark', round=0.03),
        P('arms', 'box', (0.34, 0.04, 0.06), (-0.1, -0.06, 0.46), 'pale', round=0.02),
        P('tip', 'gem', (0.17, 0.17, 0.24), (0, 0, 0), 'team', glow=True),
    ]
    anims = {
        'idle': {'length': 1.6, 'tracks': {'hip.pos.y': [[0, 0], [0.8, -0.015], [1.6, 0]], 'tip.scale.all': [[0, 1], [0.8, 0.8], [1.6, 1]]}},
        'walk': troop_walk(0.56, 32),
        'attack': {'length': 0.5, 'loop': False, 'tracks': {
            'arms.pos.z': [[0, 0], [0.05, -0.12, 'out'], [0.4, 0]],
            'body.rot.x': [[0, 0], [0.05, -8, 'out'], [0.4, 0]],
            'tip.scale.all': [[0, 1, 'linear'], [0.03, 2.4, 'linear'], [0.14, 0.3, 'linear'], [0.5, 1]],
        }},
        'death': troop_death(),
    }
    return {'name': '遠程兵', 'palette': GREY, 'bones': bones, 'parts': parts, 'anims': anims, 'style': {'outline': 0.03}}


def siege():
    """攻城車: a machine, low and wide: a grey hull on four wheels with plates in its side's
    colour, and a fat tube that lobs a glowing shell. Comes with every third wave."""
    bones = [
        {'id': 'hull', 'at': [0, 0.3, 0]},
        {'id': 'tube', 'parent': 'hull', 'at': [0, 0.3, -0.1], 'rot': [-38, 0, 0]},
        {'id': 'shell', 'parent': 'tube', 'at': [0, 0, 0.86], 'scale': 0.6},
    ]
    parts = [
        P('hull', 'box', (0.96, 0.34, 1.5), (0, 0.06, 0), 'grey', round=0.08, shade='greyDark'),
        P('hull', 'cyl', (0.26, 0.2, 0.26), (-0.56, -0.08, 0.46), 'greyDark', rot=[0, 0, 90], seg=10, mirror=True),
        P('hull', 'cyl', (0.26, 0.2, 0.26), (-0.56, -0.08, -0.46), 'greyDark', rot=[0, 0, 90], seg=10, mirror=True),
        P('hull', 'box', (0.1, 0.3, 1.2), (-0.5, 0.16, 0), 'team', round=0.03, shade='teamDark', mirror=True),
        P('hull', 'box', (0.8, 0.14, 0.3), (0, 0.26, 0.56), 'team', round=0.04),
        P('hull', 'cyl', (0.34, 0.2, 0.4), (0, 0.3, -0.1), 'greyDark', seg=10),
        P('tube', 'cyl', (0.2, 0.9, 0.24), (0, 0, 0.42), 'greyDark', rot=[90, 0, 0], seg=10),
        P('tube', 'cyl', (0.25, 0.14, 0.25), (0, 0, 0.84), 'pale', rot=[90, 0, 0], seg=10),
        P('shell', 'sphere', (0.36, 0.36, 0.36), (0, 0, 0), 'team', glow=True, seg=8),
        P('hull', 'box', (0.5, 0.3, 0.3), (0, 0.2, -0.62), 'greyDark', round=0.05),
    ]
    anims = {
        'idle': {'length': 2.0, 'tracks': {'shell.scale.all': [[0, 0.6], [1.0, 0.75], [2.0, 0.6]]}},
        'walk': {'length': 0.5, 'tracks': {'hull.pos.y': [[0, 0], [0.12, 0.025], [0.25, 0], [0.37, 0.02], [0.5, 0]], 'hull.rot.x': [[0, -1.5], [0.25, 1.5], [0.5, -1.5]]}},
        'attack': {'length': 0.7, 'loop': False, 'tracks': {
            'tube.pos.z': [[0, 0], [0.05, -0.22, 'out'], [0.6, 0]],
            'hull.rot.x': [[0, 0], [0.05, -7, 'out'], [0.5, 0]],
            'shell.scale.all': [[0, 0.6, 'linear'], [0.03, 2.0, 'linear'], [0.15, 0, 'linear'], [0.5, 0, 'linear'], [0.7, 0.6]],
        }},
        'death': {'length': 0.7, 'loop': False, 'tracks': {'hull.rot.z': [[0, 0], [0.5, 24, 'in'], [0.7, 20]], 'hull.pos.y': [[0, 0], [0.5, -0.12, 'in']], 'tube.rot.x': [[0, -38], [0.6, 10, 'in']]}},
    }
    return {'name': '攻城車', 'palette': GREY, 'bones': bones, 'parts': parts, 'anims': anims, 'style': {'outline': 0.03}}


# ---------- heroes ----------
# Each: one oversized feature that says where its power comes from and which way it faces,
# big head and shoulders, something that trails; lightest and most saturated on top, darker
# toward the feet. Their own colours are neutral (steel, cream, plum, brass, white light): the
# side's colour is what tells friend from foe.
def humanoid(leg, hip_w, sh, chest_y=0.24, head_y=0.38):
    return [
        {'id': 'hip', 'at': [0, 2 * leg + 0.03, 0]},
        {'id': 'torso', 'parent': 'hip', 'at': [0, 0.06, 0]},
        {'id': 'chest', 'parent': 'torso', 'at': [0, chest_y, 0]},
        {'id': 'head', 'parent': 'chest', 'at': [0, head_y, 0.02]},
        {'id': 'armR', 'parent': 'chest', 'at': [-sh, 0.27, 0]},
        {'id': 'foreR', 'parent': 'armR', 'at': [0, -0.27, 0]},
        {'id': 'handR', 'parent': 'foreR', 'at': [0, -0.22, 0]},
        {'id': 'armL', 'parent': 'chest', 'at': [sh, 0.27, 0]},
        {'id': 'foreL', 'parent': 'armL', 'at': [0, -0.27, 0]},
        {'id': 'handL', 'parent': 'foreL', 'at': [0, -0.22, 0]},
        {'id': 'legR', 'parent': 'hip', 'at': [-hip_w, -0.02, 0]},
        {'id': 'shinR', 'parent': 'legR', 'at': [0, -leg, 0]},
        {'id': 'legL', 'parent': 'hip', 'at': [hip_w, -0.02, 0]},
        {'id': 'shinL', 'parent': 'legL', 'at': [0, -leg, 0]},
    ]


def keep(pose, L):
    return {k: [[0, v[0][1]], [L, v[0][1]]] for k, v in pose.items()}


def stride(L, swing, bend, bob, lean):
    return {
        'legR.rot.x': [[0, swing], [L / 2, -swing], [L, swing]],
        'legL.rot.x': [[0, -swing], [L / 2, swing], [L, -swing]],
        'shinR.rot.x': [[0, 8], [L * 0.28, bend], [L / 2, 10], [L, 8]],
        'shinL.rot.x': [[0, 10], [L / 2, 8], [L * 0.78, bend], [L, 10]],
        'hip.pos.y': [[0, -bob], [L / 4, bob], [L / 2, -bob], [L * 3 / 4, bob], [L, -bob]],
        'torso.rot.x': [[0, lean]],
        'torso.rot.y': [[0, -6], [L / 2, 6], [L, -6]],
    }


def fall(hip_y, L=1.1, extra=None):
    t = {
        'hip.pos.y': [[0, 0], [0.3 * L, -0.1, 'in'], [0.75 * L, -(hip_y - 0.16), 'in'], [L, -(hip_y - 0.18)]],
        'hip.rot.x': [[0, 0], [0.3 * L, -8], [0.75 * L, -86, 'in'], [L, -82]],
        'shinR.rot.x': [[0, 0], [0.3 * L, 45], [0.75 * L, 12], [L, 8]],
        'shinL.rot.x': [[0, 0], [0.3 * L, 35], [0.75 * L, 6], [L, 4]],
        'armR.rot.z': [[0, 0], [0.75 * L, -55]], 'armL.rot.z': [[0, 0], [0.75 * L, 55]],
        'armR.rot.x': [[0, -20], [0.6 * L, -5]], 'armL.rot.x': [[0, -20], [0.6 * L, -5]],
        'foreR.rot.x': [[0, -40], [0.6 * L, -10]], 'foreL.rot.x': [[0, -40], [0.6 * L, -10]],
    }
    t.update(extra or {})
    return {'length': L, 'loop': False, 'tracks': t}


STUN = {
    'head.rot.x': [[0, 22], [0.7, 14], [1.4, 22]], 'head.rot.z': [[0, -14], [0.7, 14], [1.4, -14]],
    'chest.rot.z': [[0, -6], [0.7, 6], [1.4, -6]], 'chest.rot.x': [[0, 14]], 'hip.pos.y': [[0, -0.06]],
}


def bulwark():
    """鋼脊: the bulky one that takes the hits. Short thick legs, a barrel of armour, pauldrons
    as wide as the body is tall, and a hammer whose head is bigger than its helmet, carried on
    the right shoulder. A split cape hangs to the heels. Dark steel, darker toward the boots."""
    pal = {'steel': '#6d737b', 'steelDark': '#3b4046', 'iron': '#2a2d31', 'brass': '#c9a046', 'cloth': '#4a4540', 'core': '#fff3c4', 'bone': '#e4dcc6'}
    leg = 0.27
    bones = humanoid(leg, 0.19, 0.44, 0.26, 0.4) + [
        {'id': 'hammer', 'parent': 'handR', 'at': [0, -0.02, 0], 'rot': [90, 0, 0]},
        {'id': 'burst', 'parent': 'hammer', 'at': [0, 0, 1.12], 'scale': 0},
        {'id': 'arc', 'at': [0, 0.95, 0], 'rot': [0, -25, 0], 'scale': 0},
        {'id': 'capeR', 'parent': 'chest', 'at': [-0.16, 0.2, -0.24]},
        {'id': 'capeL', 'parent': 'chest', 'at': [0.16, 0.2, -0.24]},
    ]
    parts = [
        # legs: thick, dark; big boots
        P('legR', 'capsule', (0.12, 0.14), (0, -0.13, 0), 'cloth', mirror='legL'),
        P('shinR', 'box', (0.24, 0.26, 0.3), (0, -0.13, 0.03), 'steelDark', round=0.07, mirror='shinL'),
        P('shinR', 'box', (0.26, 0.09, 0.38), (0, -0.25, 0.06), 'iron', round=0.04, mirror='shinL'),
        P('shinR', 'sphere', (0.2, 0.16, 0.16), (0, 0.0, 0.09), 'team', mirror='shinL'),
        # hips and tabard
        P('hip', 'box', (0.58, 0.2, 0.4), (0, 0.0, 0), 'steelDark', round=0.07),
        P('hip', 'extrude', (), (0, -0.04, 0.21), 'team', points=[[-0.13, 0], [0.13, 0], [0.11, -0.4], [0, -0.48], [-0.11, -0.4]], depth=0.03, shade='teamDark'),
        P('torso', 'box', (0.6, 0.3, 0.42), (0, 0.14, 0), 'steelDark', round=0.1),
        # chest: a barrel, team plate, brass boss
        P('chest', 'box', (0.8, 0.5, 0.56), (0, 0.14, 0), 'steel', round=0.16, shade='steelDark'),
        P('chest', 'box', (0.5, 0.3, 0.1), (0, 0.16, 0.26), 'team', round=0.05, shade='teamDark'),
        P('chest', 'gem', (0.16, 0.18, 0.06), (0, 0.18, 0.32), 'brass'),
        P('chest', 'cyl', (0.26, 0.12, 0.32), (0, 0.4, 0), 'steelDark', seg=10),
        # pauldrons: huge, team colour, brass rim and a stud
        P('armR', 'sphere', (0.52, 0.4, 0.56), (-0.05, 0.06, 0), 'team', cut=0.56, shade='teamDark', mirror='armL'),
        P('armR', 'torus', (0.25, 0.035), (-0.05, 0.05, 0), 'brass', rot=[90, 0, 0], mirror='armL'),
        P('armR', 'cone', (0.08, 0.2), (-0.12, 0.26, 0), 'bone', rot=[0, 0, 22], seg=6, mirror='armL'),
        P('armR', 'capsule', (0.11, 0.12), (0, -0.14, 0), 'cloth', mirror='armL'),
        P('foreR', 'cyl', (0.13, 0.2, 0.11), (0, -0.1, 0), 'steel', seg=10, mirror='foreL'),
        P('handR', 'sphere', (0.2, 0.18, 0.2), (0, -0.02, 0), 'iron', mirror='handL'),
        # helm: a low dome in team colour with a tall fin, a slit of light
        P('head', 'box', (0.36, 0.3, 0.36), (0, 0.06, 0), 'steel', round=0.1),
        P('head', 'sphere', (0.42, 0.34, 0.44), (0, 0.14, -0.01), 'team', cut=0.55),
        P('head', 'extrude', (), (0, 0.2, -0.02), 'bone', points=[[-0.2, 0], [0.16, 0], [0.2, 0.1], [0.02, 0.26], [-0.22, 0.2]], depth=0.05, rot=[0, 90, 0]),
        P('head', 'box', (0.26, 0.045, 0.04), (0, 0.06, 0.185), 'core', glow=True, round=0.01),
        P('head', 'box', (0.2, 0.12, 0.08), (0, -0.06, 0.16), 'steelDark', round=0.03),
        # the hammer: long haft, a head bigger than the helm, a core of light
        P('hammer', 'cyl', (0.045, 1.5, 0.045), (0, 0, 0.42), 'iron', rot=[90, 0, 0], seg=8),
        P('hammer', 'box', (0.4, 0.66, 0.42), (0, 0, 1.12), 'steelDark', round=0.07, rot=[0, 0, 90]),
        P('hammer', 'box', (0.46, 0.14, 0.46), (-0.3, 0, 1.12), 'brass', round=0.04, rot=[0, 0, 90], mirror=True),
        P('hammer', 'box', (0.2, 0.2, 0.44), (0, 0, 1.12), 'core', glow=True, round=0.04),
        P('hammer', 'sphere', (0.13, 0.13, 0.13), (0, 0, -0.34), 'brass'),
        P('hammer', 'cyl', (0.07, 0.16, 0.07), (0, 0, 0.78), 'brass', rot=[90, 0, 0], seg=8),
        # effects, hidden until a clip grows them: the swing's arc, the burst at the hammer's head
        P('arc', 'torus', (1.75, 0.07), (0, 0, 0), 'core', glow=True, rot=[90, 0, 0], arc=130, seg=14, outline=False),
        P('arc', 'torus', (1.45, 0.16), (0, 0, 0), 'bone', glow=True, rot=[90, 0, 0], arc=130, seg=14, outline=False),
        P('burst', 'sphere', (0.9, 0.9, 0.9), (0, 0, 0), 'core', glow=True, seg=8, outline=False),
        # the split cape
        P('capeR', 'extrude', (), (0, 0, 0), 'teamDark', points=[[-0.17, 0], [0.15, 0], [0.18, -0.86], [0.02, -0.78], [-0.2, -0.92]], depth=0.03),
        P('capeL', 'extrude', (), (0, 0, 0), 'teamDark', points=[[-0.15, 0], [0.17, 0], [0.2, -0.92], [-0.02, -0.78], [-0.18, -0.86]], depth=0.03),
    ]
    # Carried: the hammer upright over the right shoulder; the left fist low and forward.
    ready = {
        'armR.rot.x': [[0, -20]], 'armR.rot.z': [[0, 10]], 'foreR.rot.x': [[0, -128]],
        'armL.rot.x': [[0, -18]], 'armL.rot.z': [[0, -10]], 'foreL.rot.x': [[0, -40]],
        'capeR.rot.x': [[0, 8]], 'capeL.rot.x': [[0, 8]],
    }
    L = 0.78
    walk = stride(L, 26, 46, 0.04, 9) | ready | {
        'chest.rot.y': [[0, 6], [L / 2, -6], [L, 6]],
        'capeR.rot.x': [[0, 28], [L / 2, 40], [L, 28]], 'capeL.rot.x': [[0, 40], [L / 2, 28], [L, 40]],
        'foreR.rot.x': [[0, -124], [L / 2, -132], [L, -124]],
    }
    # The basic attack: hammer out to the right, a flat sweep across the front (lands at 0.15 s), follow through.
    Ls = 0.6
    swing = {
        'chest.rot.y': [[0, 0], [0.1, -62, 'out'], [0.2, 58, 'in'], [0.32, 70, 'out'], [Ls, 0]],
        'torso.rot.y': [[0, 0], [0.1, -18], [0.2, 16, 'in'], [Ls, 0]],
        'armR.rot.x': [[0, -20], [0.1, -84, 'out'], [0.32, -84], [Ls, -20]],
        'armR.rot.z': [[0, 10], [0.1, 0], [0.32, 0], [Ls, 10]],
        'foreR.rot.x': [[0, -128], [0.1, -8, 'out'], [0.32, -8], [Ls, -128]],
        'armL.rot.x': [[0, -18], [0.1, 30], [0.2, -50, 'out'], [Ls, -18]],
        'hip.pos.y': [[0, 0], [0.1, -0.03], [0.22, -0.07], [Ls, 0]],
        'arc.scale.all': [[0, 0, 'linear'], [0.11, 0, 'linear'], [0.14, 1, 'linear'], [0.24, 1.08, 'linear'], [0.3, 0, 'linear'], [Ls, 0, 'linear']],
    }
    # An overhead blow into the ground (the shockwave and the great blow): up, a held beat, down hard.
    Lm = 0.95
    slam = {
        'armR.rot.x': [[0, -20], [0.2, -170, 'out'], [0.3, -172], [0.4, -60, 'in'], [0.7, -60], [Lm, -20]],
        'armL.rot.x': [[0, -18], [0.2, -150, 'out'], [0.3, -152], [0.4, -55, 'in'], [0.7, -55], [Lm, -18]],
        'armL.rot.z': [[0, -10], [0.2, -22], [0.7, -22], [Lm, -10]],
        'foreR.rot.x': [[0, -128], [0.2, -30], [0.4, -6, 'in'], [0.7, -6], [Lm, -128]],
        'foreL.rot.x': [[0, -40], [0.2, -30], [0.4, -20], [Lm, -40]],
        'chest.rot.x': [[0, 0], [0.2, -22, 'out'], [0.3, -24], [0.4, 30, 'in'], [0.7, 26], [Lm, 0]],
        'hip.pos.y': [[0, 0], [0.2, 0.05], [0.4, -0.14, 'in'], [0.7, -0.12], [Lm, 0]],
        'burst.scale.all': [[0, 0, 'linear'], [0.38, 0, 'linear'], [0.42, 1.5, 'linear'], [0.6, 0.4, 'linear'], [0.66, 0, 'linear'], [Lm, 0, 'linear']],
    }
    # The stun around itself: one leg up, then foot and hammer butt down together (lands at 0.3 s).
    Lq = 0.8
    stomp = {
        'legR.rot.x': [[0, 0], [0.18, -70, 'out'], [0.3, 6, 'in'], [Lq, 0]],
        'shinR.rot.x': [[0, 0], [0.18, 80, 'out'], [0.3, 0, 'in'], [Lq, 0]],
        'hip.pos.y': [[0, 0], [0.18, 0.06], [0.3, -0.12, 'in'], [0.55, -0.08], [Lq, 0]],
        'chest.rot.x': [[0, 0], [0.18, -14], [0.3, 18, 'in'], [Lq, 0]],
        'armL.rot.z': [[0, -10], [0.18, 60, 'out'], [0.3, 30], [Lq, -10]],
        'armR.rot.z': [[0, 10], [0.18, -40, 'out'], [0.3, -20], [Lq, 10]],
        'foreR.rot.x': [[0, -128], [0.18, -150], [0.3, -100], [Lq, -128]],
    }
    # The charge: shoulder first, low, cape flat out behind.
    Lc = 0.5
    charge = {
        'torso.rot.x': [[0, 0], [0.06, 36, 'out'], [0.34, 36], [Lc, 0]],
        'chest.rot.y': [[0, 0], [0.06, -34, 'out'], [0.34, -34], [Lc, 0]],
        'armL.rot.x': [[0, -18], [0.06, -70, 'out'], [0.34, -70], [Lc, -18]],
        'foreL.rot.x': [[0, -40], [0.06, -100], [0.34, -100], [Lc, -40]],
        'hip.pos.y': [[0, 0], [0.06, -0.1], [0.34, -0.1], [Lc, 0]],
        'capeR.rot.x': [[0, 8], [0.06, 80, 'out'], [0.34, 76], [Lc, 8]], 'capeL.rot.x': [[0, 8], [0.06, 76, 'out'], [0.34, 80], [Lc, 8]],
    }
    hit = {'chest.rot.x': [[0, 0], [0.06, -14, 'out'], [0.3, 0]], 'head.rot.x': [[0, 0], [0.06, -12, 'out'], [0.3, 0]], 'hip.pos.z': [[0, 0], [0.06, -0.04, 'out'], [0.3, 0]]}
    anims = {
        'idle': {'length': 2.4, 'tracks': ready | {'hip.pos.y': [[0, 0], [1.2, -0.015], [2.4, 0]], 'chest.rot.x': [[0, 0], [1.2, 2.5], [2.4, 0]],
                                                'capeR.rot.x': [[0, 6], [1.2, 11], [2.4, 6]], 'capeL.rot.x': [[0, 11], [1.2, 6], [2.4, 11]], 'head.rot.y': [[0, 0], [0.9, 0], [1.3, -16], [2.0, -16], [2.4, 0]]}},
        'walk': {'length': L, 'tracks': walk},
        'swing': {'length': Ls, 'loop': False, 'tracks': swing},
        'attack': {'length': Ls, 'loop': False, 'tracks': swing},
        'slam': {'length': Lm, 'loop': False, 'tracks': slam},
        'stomp': {'length': Lq, 'loop': False, 'tracks': stomp},
        'charge': {'length': Lc, 'loop': False, 'tracks': charge},
        'hit': {'length': 0.3, 'loop': False, 'tracks': hit},
        'stun': {'length': 1.4, 'tracks': STUN | {'armR.rot.x': [[0, -10]], 'foreR.rot.x': [[0, -60]], 'armL.rot.x': [[0, -6]], 'foreL.rot.x': [[0, -12]]}},
        'death': fall(2 * leg + 0.03, 1.1, {'foreR.rot.x': [[0, -128], [0.6, -20]]}),
    }
    return {'name': '鋼脊', 'palette': pal, 'bones': bones, 'parts': parts, 'anims': anims, 'style': {'outline': 0.03, 'rim': 0.5},
            'notes': 'lane hero, melee: clips swing (basic attack), slam, stomp, charge; hit, stun, death'}


def longshot():
    """遠望: the slim one that shoots. Long legs, narrow shoulders, a pale coat, and a rifle longer
    than it is tall that always points where it looks. A hood with one bright lens, a short
    shoulder cape, and two scarf tails that stream out behind when it runs."""
    pal = {'coat': '#d6ccb4', 'coatDark': '#9c917a', 'leather': '#5a4636', 'steel': '#4a4f56', 'steelLight': '#8c9198', 'brass': '#c9a046', 'lens': '#f2ffff', 'flash': '#fff0b8', 'boot': '#3a332c'}
    leg = 0.38
    bones = humanoid(leg, 0.11, 0.25, 0.24, 0.36) + [
        {'id': 'gun', 'parent': 'handR', 'at': [0, -0.02, 0], 'rot': [90, 0, 0]},
        {'id': 'muzzle', 'parent': 'gun', 'at': [0, 0.05, 1.7], 'scale': 0},
        {'id': 'snare', 'parent': 'handL', 'at': [0, -0.05, 0.02], 'scale': 0},
        {'id': 'scarfR', 'parent': 'chest', 'at': [-0.07, 0.3, -0.14]},
        {'id': 'scarfL', 'parent': 'chest', 'at': [0.07, 0.3, -0.14]},
    ]
    parts = [
        # long legs, dark boots
        P('legR', 'capsule', (0.075, 0.28), (0, -0.2, 0), 'coatDark', mirror='legL'),
        P('shinR', 'cyl', (0.07, 0.34, 0.085), (0, -0.18, 0), 'boot', seg=8, mirror='shinL'),
        P('shinR', 'box', (0.12, 0.08, 0.24), (0, -0.34, 0.05), 'boot', round=0.03, mirror='shinL'),
        # the coat: narrow, flaring to the knees
        P('hip', 'lathe', (), (0, -0.3, 0), 'coat', points=[[0.3, 0], [0.24, 0.16], [0.19, 0.36]], seg=8, shade='coatDark'),
        P('torso', 'box', (0.34, 0.3, 0.24), (0, 0.14, 0), 'coat', round=0.08),
        P('torso', 'box', (0.36, 0.06, 0.26), (0, 0.0, 0), 'leather', round=0.02),
        P('chest', 'box', (0.4, 0.3, 0.27), (0, 0.13, 0), 'coat', round=0.09),
        P('chest', 'box', (0.07, 0.34, 0.03), (0.06, 0.12, 0.14), 'leather', rot=[0, 0, 30]),
        # shoulder cape and hood in team colour
        P('chest', 'lathe', (), (0, 0.2, -0.01), 'team', points=[[0.38, 0], [0.33, 0.06], [0.16, 0.2]], seg=8, shade='teamDark'),
        P('head', 'sphere', (0.36, 0.36, 0.38), (0, 0.1, -0.02), 'team', cut=0.66),
        P('head', 'cone', (0.13, 0.4), (0, 0.2, -0.26), 'team', rot=[-112, 0, 0], seg=6),
        P('head', 'sphere', (0.25, 0.26, 0.25), (0, 0.06, 0.05), 'coatDark'),
        P('head', 'cyl', (0.07, 0.06, 0.07), (-0.06, 0.08, 0.17), 'lens', glow=True, rot=[90, 0, 0], seg=8),
        P('head', 'box', (0.3, 0.035, 0.2), (0, 0.17, 0.12), 'teamDark', round=0.01, rot=[14, 0, 0]),
        # arms: thin, gloved
        P('armR', 'capsule', (0.055, 0.17), (0, -0.14, 0), 'coat', mirror='armL'),
        P('foreR', 'cyl', (0.055, 0.2, 0.05), (0, -0.1, 0), 'leather', seg=8, mirror='foreL'),
        P('handR', 'sphere', (0.09, 0.09, 0.09), (0, -0.02, 0), 'boot', mirror='handL'),
        # the rifle: stock, body, a barrel that goes on and on, a scope, a brass muzzle
        P('gun', 'box', (0.06, 0.12, 0.34), (0, -0.03, -0.2), 'leather', round=0.02),
        P('gun', 'box', (0.075, 0.13, 0.5), (0, 0, 0.2), 'steel', round=0.02),
        P('gun', 'cyl', (0.028, 1.2, 0.034), (0, 0.03, 1.04), 'steel', rot=[90, 0, 0], seg=6),
        P('gun', 'cyl', (0.05, 0.16, 0.05), (0, 0.03, 1.62), 'brass', rot=[90, 0, 0], seg=6),
        P('gun', 'cyl', (0.045, 0.36, 0.045), (0, 0.12, 0.2), 'steelLight', rot=[90, 0, 0], seg=8),
        P('gun', 'cyl', (0.05, 0.03, 0.05), (0, 0.12, 0.39), 'lens', glow=True, rot=[90, 0, 0], seg=8),
        P('gun', 'box', (0.05, 0.2, 0.05), (0, -0.12, 0.62), 'steel', rot=[24, 0, 0]),
        P('muzzle', 'gem', (0.3, 0.3, 0.6), (0, 0, 0), 'flash', glow=True, outline=False),
        P('muzzle', 'gem', (0.6, 0.14, 0.14), (0, 0, -0.05), 'flash', glow=True, rot=[0, 0, 45], outline=False),
        P('snare', 'cyl', (0.1, 0.07, 0.1), (0, 0, 0), 'steel', seg=8),
        P('snare', 'sphere', (0.07, 0.07, 0.07), (0, 0.05, 0), 'lens', glow=True, seg=6),
        # scarf tails
        P('scarfR', 'extrude', (), (0, 0, 0), 'team', points=[[-0.06, 0], [0.06, 0], [0.08, -0.72], [0, -0.86], [-0.08, -0.72]], depth=0.02, shade='teamDark'),
        P('scarfL', 'extrude', (), (0, 0, 0), 'teamDark', points=[[-0.06, 0], [0.06, 0], [0.07, -0.56], [0, -0.68], [-0.07, -0.56]], depth=0.02),
    ]
    # Carried: the rifle level at the hip, pointing ahead, the left hand under the barrel.
    ready = {
        'armR.rot.x': [[0, -8]], 'armR.rot.z': [[0, 8]], 'foreR.rot.x': [[0, -80]],
        'armL.rot.x': [[0, -48]], 'armL.rot.z': [[0, -30]], 'foreL.rot.x': [[0, -44]],
        'scarfR.rot.x': [[0, 14]], 'scarfL.rot.x': [[0, 20]],
    }
    # Shouldered: the rifle up to the eye.
    aim = {
        'armR.rot.x': [[0, -62]], 'armR.rot.z': [[0, 12]], 'foreR.rot.x': [[0, -30]],
        'armL.rot.x': [[0, -80]], 'armL.rot.z': [[0, -26]], 'foreL.rot.x': [[0, -14]],
        'chest.rot.y': [[0, -14]], 'head.rot.y': [[0, 12]],
    }
    L = 0.6
    walk = stride(L, 34, 64, 0.035, 12) | ready | {
        'chest.rot.y': [[0, 5], [L / 2, -5], [L, 5]],
        'scarfR.rot.x': [[0, 62], [L / 2, 76], [L, 62]], 'scarfL.rot.x': [[0, 78], [L / 2, 64], [L, 78]],
        'scarfR.rot.z': [[0, -6], [L / 2, 6], [L, -6]], 'scarfL.rot.z': [[0, 6], [L / 2, -6], [L, 6]],
    }

    def to(pose, t_in, t_hold, Lx, extra=None):
        out = {}
        for k in set(ready) | set(pose):
            a = ready.get(k, [[0, 0]])[0][1]
            b = pose.get(k, [[0, 0]])[0][1]
            out[k] = [[0, a], [t_in, b, 'out'], [t_hold, b], [Lx, a]]
        out.update(extra or {})
        return out

    # The basic attack: up to the shoulder in a blink, the shot, a hard kick back, down again.
    Ls = 0.55
    shoot = to(aim, 0.04, 0.36, Ls, {
        'gun.pos.z': [[0, 0], [0.04, 0], [0.07, -0.34, 'out'], [0.32, 0]],
        'chest.rot.x': [[0, 0], [0.04, 0], [0.08, -20, 'out'], [0.36, 0]],
        'torso.rot.x': [[0, 0], [0.04, 0], [0.08, -10, 'out'], [0.36, 0]],
        'hip.pos.z': [[0, 0], [0.04, 0], [0.09, -0.12, 'out'], [0.38, 0]],
        'head.rot.x': [[0, 0], [0.08, -14, 'out'], [0.34, 0]],
        'scarfR.rot.x': [[0, 14], [0.08, 70, 'out'], [0.4, 14]], 'scarfL.rot.x': [[0, 20], [0.08, 62, 'out'], [0.4, 20]],
        'muzzle.scale.all': [[0, 0, 'linear'], [0.03, 0, 'linear'], [0.05, 2.0, 'linear'], [0.12, 1.1, 'linear'], [0.2, 0, 'linear'], [Ls, 0, 'linear']],
    })
    # A charged shot (the piercing round at 0.25 s, the long shot at 0.7 s): kneel, hold, a bigger kick when it leaves.
    def charged(wind, Lx):
        k = wind
        return to(aim, 0.1, k + 0.3, Lx, {
            'hip.pos.y': [[0, 0], [0.1, -0.16, 'out'], [k + 0.3, -0.16], [Lx, 0]],
            'legR.rot.x': [[0, 0], [0.1, -50, 'out'], [k + 0.3, -50], [Lx, 0]], 'shinR.rot.x': [[0, 0], [0.1, 84, 'out'], [k + 0.3, 84], [Lx, 0]],
            'legL.rot.x': [[0, 0], [0.1, 22, 'out'], [k + 0.3, 22], [Lx, 0]], 'shinL.rot.x': [[0, 0], [0.1, 30, 'out'], [k + 0.3, 30], [Lx, 0]],
            'gun.pos.z': [[0, 0], [k, 0], [k + 0.04, -0.26, 'out'], [k + 0.3, 0]],
            'chest.rot.x': [[0, 0], [k, 4], [k + 0.05, -18, 'out'], [k + 0.34, 0]],
            'muzzle.scale.all': [[0, 0, 'linear'], [k, 0, 'linear'], [k + 0.02, 2.0, 'linear'], [k + 0.12, 0.8, 'linear'], [k + 0.18, 0, 'linear'], [Lx, 0, 'linear']],
        })
    # The snare: the left arm back, over, and thrown.
    Lt = 0.6
    toss = {
        'snare.scale.all': [[0, 0, 'linear'], [0.05, 1, 'linear'], [0.26, 1, 'linear'], [0.27, 0, 'linear'], [Lt, 0, 'linear']],
        'armL.rot.x': [[0, -48], [0.1, 10], [0.2, -170, 'in'], [0.3, -90, 'out'], [0.45, -60], [Lt, -48]],
        'armL.rot.z': [[0, -30], [0.2, -8], [Lt, -30]],
        'foreL.rot.x': [[0, -44], [0.2, -90], [0.3, -8, 'out'], [Lt, -44]],
        'chest.rot.y': [[0, 0], [0.2, -30], [0.32, 22, 'out'], [Lt, 0]],
    }
    # The slide: low, leaning back, one leg out, scarf flat out.
    Ld = 0.36
    slide = {
        'torso.rot.x': [[0, 0], [0.05, -30, 'out'], [0.26, -30], [Ld, 0]],
        'hip.pos.y': [[0, 0], [0.05, -0.34, 'out'], [0.26, -0.34], [Ld, 0]],
        'legR.rot.x': [[0, 0], [0.05, -80, 'out'], [0.26, -80], [Ld, 0]],
        'legL.rot.x': [[0, 0], [0.05, -40, 'out'], [0.26, -40], [Ld, 0]], 'shinL.rot.x': [[0, 0], [0.05, 100, 'out'], [0.26, 100], [Ld, 0]],
        'scarfR.rot.x': [[0, 14], [0.05, 96, 'out'], [0.26, 92], [Ld, 14]], 'scarfL.rot.x': [[0, 20], [0.05, 92, 'out'], [0.26, 96], [Ld, 20]],
    }
    hit = {'chest.rot.x': [[0, 0], [0.06, -18, 'out'], [0.3, 0]], 'head.rot.x': [[0, 0], [0.06, -16, 'out'], [0.3, 0]], 'hip.pos.z': [[0, 0], [0.06, -0.05, 'out'], [0.3, 0]]}
    anims = {
        'idle': {'length': 2.2, 'tracks': ready | {'hip.pos.y': [[0, 0], [1.1, -0.012], [2.2, 0]], 'chest.rot.x': [[0, 0], [1.1, 2], [2.2, 0]],
                                                'scarfR.rot.x': [[0, 12], [1.1, 18], [2.2, 12]], 'scarfL.rot.x': [[0, 20], [1.1, 14], [2.2, 20]], 'head.rot.y': [[0, 0], [0.8, 0], [1.2, 18], [1.8, 18], [2.2, 0]]}},
        'walk': {'length': L, 'tracks': walk},
        'shoot': {'length': Ls, 'loop': False, 'tracks': shoot},
        'attack': {'length': Ls, 'loop': False, 'tracks': shoot},
        'aim': {'length': 1.1, 'loop': False, 'tracks': charged(0.25, 0.8)},
        'snipe': {'length': 1.3, 'loop': False, 'tracks': charged(0.7, 1.3)},
        'toss': {'length': Lt, 'loop': False, 'tracks': toss},
        'slide': {'length': Ld, 'loop': False, 'tracks': slide},
        'hit': {'length': 0.3, 'loop': False, 'tracks': hit},
        'stun': {'length': 1.4, 'tracks': STUN | {'armR.rot.x': [[0, -10]], 'foreR.rot.x': [[0, -30]], 'armL.rot.x': [[0, -6]], 'foreL.rot.x': [[0, -12]]}},
        'death': fall(2 * leg + 0.03, 1.1, {'foreR.rot.x': [[0, -80], [0.6, -10]]}),
    }
    anims['aim']['length'] = 0.8
    return {'name': '遠望', 'palette': pal, 'bones': bones, 'parts': parts, 'anims': anims, 'style': {'outline': 0.03, 'rim': 0.5},
            'notes': 'lane hero, ranged: clips shoot (basic attack), aim and snipe (charged shots), toss, slide; hit, stun, death'}


def emberseer():
    """燼語者: the caster. No legs to see: a long plum robe that floats a hand above the ground,
    a wide mantle in its side's colour, a ring of light standing behind its head, a tall staff
    with a crescent, and an orb of white fire the size of its head that hangs by its left hand."""
    pal = {'robe': '#4a3f50', 'robeDark': '#2c2531', 'bone': '#e8e0cc', 'brass': '#c9a046', 'core': '#fff6dc', 'halo': '#fff0c0', 'skin': '#cdb9a0'}
    bones = [
        {'id': 'hip', 'at': [0, 0.84, 0]},
        {'id': 'torso', 'parent': 'hip', 'at': [0, 0.04, 0]},
        {'id': 'chest', 'parent': 'torso', 'at': [0, 0.24, 0]},
        {'id': 'head', 'parent': 'chest', 'at': [0, 0.36, 0.02]},
        {'id': 'halo', 'parent': 'head', 'at': [0, 0.14, -0.16]},
        {'id': 'armR', 'parent': 'chest', 'at': [-0.27, 0.24, 0]},
        {'id': 'foreR', 'parent': 'armR', 'at': [0, -0.25, 0]},
        {'id': 'armL', 'parent': 'chest', 'at': [0.27, 0.24, 0]},
        {'id': 'foreL', 'parent': 'armL', 'at': [0, -0.25, 0]},
        {'id': 'staff', 'parent': 'foreR', 'at': [0, -0.22, 0]},
        {'id': 'orb', 'at': [0.46, 1.16, 0.3]},
        {'id': 'ring', 'parent': 'orb', 'at': [0, 0, 0]},
        {'id': 'tailR', 'parent': 'chest', 'at': [-0.12, 0.16, -0.18]},
        {'id': 'tailL', 'parent': 'chest', 'at': [0.12, 0.16, -0.18]},
        {'id': 'hem', 'parent': 'hip', 'at': [0, -0.1, 0]},
    ]
    parts = [
        # the robe: one long bell, darker at the hem, with a trailing tail
        P('hem', 'lathe', (), (0, -0.62, 0), 'robe', points=[[0.4, 0], [0.36, 0.12], [0.26, 0.4], [0.2, 0.72]], seg=9, shade='robeDark'),
        P('hem', 'extrude', (), (0, -0.1, -0.2), 'robeDark', points=[[-0.2, 0], [0.2, 0], [0.26, -0.5], [0, -0.74], [-0.26, -0.5]], depth=0.03, rot=[24, 0, 0]),
        P('torso', 'box', (0.34, 0.3, 0.24), (0, 0.14, 0), 'robe', round=0.08),
        P('torso', 'box', (0.38, 0.07, 0.28), (0, 0.0, 0), 'team', round=0.02),
        P('torso', 'extrude', (), (0, -0.02, 0.15), 'team', points=[[-0.07, 0], [0.07, 0], [0.06, -0.5], [0, -0.58], [-0.06, -0.5]], depth=0.02, shade='teamDark'),
        P('chest', 'box', (0.38, 0.3, 0.26), (0, 0.12, 0), 'robe', round=0.09),
        # the mantle: wide, team colour, with a high collar
        P('chest', 'lathe', (), (0, 0.16, 0), 'team', points=[[0.5, 0], [0.44, 0.07], [0.2, 0.2], [0.16, 0.24]], seg=9, shade='teamDark'),
        P('chest', 'cyl', (0.2, 0.16, 0.16), (0, 0.4, -0.02), 'bone', seg=8),
        P('chest', 'gem', (0.12, 0.14, 0.05), (0, 0.22, 0.21), 'brass'),
        # head: a pale mask under a cowl; the ring of light behind it
        P('head', 'sphere', (0.3, 0.32, 0.32), (0, 0.08, -0.02), 'robeDark'),
        P('head', 'sphere', (0.22, 0.25, 0.14), (0, 0.06, 0.1), 'bone'),
        P('head', 'box', (0.16, 0.025, 0.03), (0, 0.08, 0.17), 'core', glow=True),
        P('halo', 'torus', (0.3, 0.035), (0, 0, 0), 'halo', glow=True, seg=18),
        P('halo', 'cone', (0.045, 0.2), (0, 0.4, 0), 'halo', glow=True, seg=5, outline=False),
        P('halo', 'cone', (0.04, 0.16), (-0.26, 0.28, 0), 'halo', glow=True, rot=[0, 0, 42], seg=5, outline=False, mirror=True),
        # sleeves: wide bells
        P('armR', 'capsule', (0.06, 0.16), (0, -0.12, 0), 'robe', mirror='armL'),
        P('foreR', 'lathe', (), (0, -0.26, 0), 'robe', points=[[0.15, 0], [0.11, 0.1], [0.06, 0.26]], seg=7, shade='robeDark', mirror='foreL'),
        P('foreR', 'sphere', (0.09, 0.09, 0.09), (0, -0.25, 0), 'skin', mirror='foreL'),
        # the staff: tall, a crescent and a spark on top
        P('staff', 'cyl', (0.03, 1.9, 0.03), (0, 0.25, 0), 'bone', seg=6),
        P('staff', 'torus', (0.19, 0.04), (0, 1.3, 0), 'brass', arc=250, rot=[0, 0, -35], seg=14),
        P('staff', 'gem', (0.13, 0.22, 0.13), (0, 1.3, 0), 'core', glow=True),
        P('staff', 'sphere', (0.07, 0.07, 0.07), (0, -0.7, 0), 'brass'),
        # the orb: white fire, a ring in team colour turning round it
        P('orb', 'sphere', (0.4, 0.4, 0.4), (0, 0, 0), 'core', glow=True, seg=10),
        P('ring', 'torus', (0.31, 0.035), (0, 0, 0), 'team', glow=True, rot=[70, 0, 0], seg=16),
        P('ring', 'gem', (0.1, 0.16, 0.1), (0, 0.38, 0), 'team', glow=True),
        # ribbons
        P('tailR', 'extrude', (), (0, 0, 0), 'teamDark', points=[[-0.05, 0], [0.05, 0], [0.07, -0.74], [0, -0.9], [-0.07, -0.74]], depth=0.02),
        P('tailL', 'extrude', (), (0, 0, 0), 'team', points=[[-0.05, 0], [0.05, 0], [0.07, -0.6], [0, -0.74], [-0.07, -0.6]], depth=0.02, shade='teamDark'),
    ]
    # Carried: the staff upright in the right hand; the left hand open under the orb.
    ready = {
        'armR.rot.x': [[0, -34]], 'armR.rot.z': [[0, 14]], 'foreR.rot.x': [[0, -52]], 'staff.rot.x': [[0, 86]],
        'armL.rot.x': [[0, -40]], 'armL.rot.z': [[0, -16]], 'foreL.rot.x': [[0, -50]],
        'tailR.rot.x': [[0, 12]], 'tailL.rot.x': [[0, 18]],
    }
    Li = 2.6
    idle = ready | {
        'hip.pos.y': [[0, 0], [Li / 2, 0.06], [Li, 0]],
        'hem.rot.x': [[0, 2], [Li / 2, -2], [Li, 2]],
        'orb.pos.y': [[0, 0.04], [Li / 2, -0.04], [Li, 0.04]],
        'ring.rot.y': [[0, 0, 'linear'], [Li, 360, 'linear']],
        'halo.rot.z': [[0, 0, 'linear'], [Li, 60, 'linear']],
        'tailR.rot.x': [[0, 10], [Li / 2, 18], [Li, 10]], 'tailL.rot.x': [[0, 18], [Li / 2, 10], [Li, 18]],
    }
    L = 0.9
    walk = ready | {
        'hip.pos.y': [[0, 0.02], [L / 2, 0.07], [L, 0.02]],
        'torso.rot.x': [[0, 14]],
        'hem.rot.x': [[0, -26], [L / 2, -34], [L, -26]],
        'orb.pos.y': [[0, 0.03], [L / 2, -0.03], [L, 0.03]], 'orb.pos.z': [[0, -0.1]],
        'ring.rot.y': [[0, 0, 'linear'], [L, 360, 'linear']],
        'tailR.rot.x': [[0, 64], [L / 2, 78], [L, 64]], 'tailL.rot.x': [[0, 78], [L / 2, 64], [L, 78]],
        'staff.rot.x': [[0, 74]],
    }
    # The basic attack: the left hand pushes, the orb darts forward, flares, and comes back.
    Lb = 0.55
    bolt = {
        'armL.rot.x': [[0, -40], [0.06, -20], [0.12, -96, 'out'], [0.3, -90], [Lb, -40]],
        'foreL.rot.x': [[0, -50], [0.06, -100], [0.12, -6, 'out'], [0.3, -10], [Lb, -50]],
        'chest.rot.y': [[0, 0], [0.06, 14], [0.12, -16, 'out'], [Lb, 0]],
        'orb.pos.z': [[0, 0], [0.06, -0.12], [0.12, 0.6, 'out'], [0.3, 0.3], [Lb, 0]],
        'orb.pos.x': [[0, 0], [0.12, -0.3, 'out'], [0.3, -0.16], [Lb, 0]],
        'orb.scale.all': [[0, 1], [0.08, 1.25], [0.13, 0.45, 'linear'], [0.3, 0.7], [Lb, 1]],
    }
    # Thrown magic (the fireball, the rain of stars): both arms up with the staff, then cast down and forward.
    Lh = 0.75
    hurl = {
        'armR.rot.x': [[0, -34], [0.22, -160, 'out'], [0.34, -80, 'in'], [0.5, -80], [Lh, -34]],
        'armL.rot.x': [[0, -40], [0.22, -150, 'out'], [0.34, -84, 'in'], [0.5, -84], [Lh, -40]],
        'foreR.rot.x': [[0, -52], [0.22, -20], [0.34, -10], [Lh, -52]], 'foreL.rot.x': [[0, -50], [0.22, -20], [0.34, -8], [Lh, -50]],
        'chest.rot.x': [[0, 0], [0.22, -16, 'out'], [0.34, 16, 'in'], [0.5, 12], [Lh, 0]],
        'hip.pos.y': [[0, 0], [0.22, 0.14, 'out'], [0.34, -0.02, 'in'], [Lh, 0]],
        'orb.pos.y': [[0, 0], [0.22, 0.6, 'out'], [0.34, 0.2], [Lh, 0]],
        'orb.scale.all': [[0, 1], [0.22, 1.5], [0.34, 0.3, 'linear'], [0.55, 0.6], [Lh, 1]],
        'halo.scale.all': [[0, 1], [0.22, 1.5], [0.5, 1]],
    }
    # The frost: the staff swept flat across the front.
    Lw = 0.7
    sweep = {
        'armR.rot.x': [[0, -34], [0.12, -86, 'out'], [0.45, -86], [Lw, -34]],
        'foreR.rot.x': [[0, -52], [0.12, -10, 'out'], [0.45, -10], [Lw, -52]],
        'staff.rot.x': [[0, 86], [0.12, 6, 'out'], [0.45, 6], [Lw, 86]],
        'chest.rot.y': [[0, 0], [0.12, -50, 'out'], [0.3, 55, 'in'], [0.45, 60], [Lw, 0]],
        'hip.pos.y': [[0, 0], [0.12, 0.05], [0.3, -0.03], [Lw, 0]],
    }
    # The blink: folds to nothing where it stood, opens again where it arrives.
    Lk = 0.34
    blink = {
        'hip.scale.all': [[0, 1, 'linear'], [0.06, 0.08, 'linear'], [0.12, 0.08, 'linear'], [0.22, 1.12, 'out'], [Lk, 1]],
        'orb.scale.all': [[0, 1, 'linear'], [0.06, 0.1, 'linear'], [0.12, 0.1, 'linear'], [0.22, 1.3, 'out'], [Lk, 1]],
    }
    hit = {'chest.rot.x': [[0, 0], [0.06, -18, 'out'], [0.3, 0]], 'head.rot.x': [[0, 0], [0.06, -14, 'out'], [0.3, 0]], 'hip.pos.z': [[0, 0], [0.06, -0.06, 'out'], [0.3, 0]], 'orb.scale.all': [[0, 1], [0.06, 0.7], [0.3, 1]]}
    death = {'length': 1.0, 'loop': False, 'tracks': {
        'hip.pos.y': [[0, 0], [0.7, -0.66, 'in'], [1.0, -0.68]], 'hip.rot.x': [[0, 0], [0.7, -80, 'in'], [1.0, -76]],
        'orb.scale.all': [[0, 1], [0.3, 1.4], [0.6, 0, 'in']], 'halo.scale.all': [[0, 1], [0.5, 0, 'in']],
        'armR.rot.z': [[0, 14], [0.7, -50]], 'armL.rot.z': [[0, -16], [0.7, 50]], 'staff.rot.x': [[0, 86], [0.7, 20]],
    }}
    anims = {
        'idle': {'length': Li, 'tracks': idle},
        'walk': {'length': L, 'tracks': walk},
        'bolt': {'length': Lb, 'loop': False, 'tracks': bolt},
        'attack': {'length': Lb, 'loop': False, 'tracks': bolt},
        'hurl': {'length': Lh, 'loop': False, 'tracks': hurl},
        'sweep': {'length': Lw, 'loop': False, 'tracks': sweep},
        'blink': {'length': Lk, 'loop': False, 'tracks': blink},
        'hit': {'length': 0.3, 'loop': False, 'tracks': hit},
        'stun': {'length': 1.4, 'tracks': {'head.rot.x': [[0, 22], [0.7, 14], [1.4, 22]], 'head.rot.z': [[0, -14], [0.7, 14], [1.4, -14]], 'chest.rot.x': [[0, 14]], 'hip.pos.y': [[0, -0.1]], 'orb.pos.y': [[0, -0.3]], 'armR.rot.x': [[0, -10]], 'armL.rot.x': [[0, -10]]}},
        'death': death,
    }
    return {'name': '燼語者', 'palette': pal, 'bones': bones, 'parts': parts, 'anims': anims, 'style': {'outline': 0.03, 'rim': 0.5},
            'notes': 'lane hero, caster: clips bolt (basic attack), hurl, sweep, blink; hit, stun, death; it floats (no legs)'}


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name, fn in [('tower', tower), ('fort', fort), ('base', base), ('lane_blade', blade), ('lane_gunner', gunner), ('lane_siege', siege),
                     ('bulwark', bulwark), ('longshot', longshot), ('emberseer', emberseer)]:
        write(name, fn())
    print('wrote', sorted(os.listdir(OUT)))
