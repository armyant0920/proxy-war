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


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name, fn in [('tower', tower), ('fort', fort), ('base', base)]:
        write(name, fn())
    print('wrote', sorted(os.listdir(OUT)))
