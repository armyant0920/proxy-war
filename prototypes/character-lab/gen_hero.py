"""Hero test area models: 突擊隊長 (the trooper hero) and a training dummy.

A hero is played up close by one person, so it gets far more than an RTS unit: about four times
the parts, a separate clip for each skill (aim, rifle shot, shotgun, grenade throw, concussion
punch with a wind-up), hit and stun reactions, a run cycle and a death. The game layers the
clips: legs from idle/run, upper body from the skill being used (docs/hero.md).

Same world as 未來戰爭 (gen_grim.py): gunmetal, brass, olive cloth, team colour on helmet,
shoulders and chest. Original design.

    python3 prototypes/character-lab/gen_hero.py   # writes src/art/models/heroes/*.json
"""
import json, os, copy

from gen_grim import PALETTE, P, breathe, death_fall, flash_track

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
OUT = os.path.join(ROOT, 'src', 'art', 'models', 'heroes')

PAL = copy.deepcopy(PALETTE) | {
    'visor': '#9ff3ff', 'cloth': '#4f5341', 'clothDark': '#3a3d30', 'strap': '#3f2e22',
    'pouch': '#5a5c46', 'shock': '#bfe9ff', 'nade': '#3f4a2e', 'straw': '#c9b26a', 'wood': '#7b5a39',
    'sack': '#b8a47c', 'paint': '#e9e2cf',
}


def trooper():
    """突擊隊長: armoured assault captain. Long rifle with an underslung shotgun, grenade belt,
    a shock gauntlet on the left arm, cloak tails and a comms pack with an antenna."""
    leg = 0.32
    bones = [
        {'id': 'hip', 'at': [0, 2 * leg + 0.03, 0]},
        {'id': 'torso', 'parent': 'hip', 'at': [0, 0.06, 0]},
        {'id': 'chest', 'parent': 'torso', 'at': [0, 0.26, 0]},
        {'id': 'head', 'parent': 'chest', 'at': [0, 0.38, 0.02]},
        {'id': 'armR', 'parent': 'chest', 'at': [-0.3, 0.27, 0]},
        {'id': 'foreR', 'parent': 'armR', 'at': [0, -0.27, 0]},
        {'id': 'handR', 'parent': 'foreR', 'at': [0, -0.22, 0]},
        {'id': 'armL', 'parent': 'chest', 'at': [0.3, 0.27, 0]},
        {'id': 'foreL', 'parent': 'armL', 'at': [0, -0.27, 0]},
        {'id': 'handL', 'parent': 'foreL', 'at': [0, -0.22, 0]},
        {'id': 'legR', 'parent': 'hip', 'at': [-0.14, -0.02, 0]},
        {'id': 'shinR', 'parent': 'legR', 'at': [0, -leg, 0]},
        {'id': 'footR', 'parent': 'shinR', 'at': [0, -leg + 0.04, 0]},
        {'id': 'legL', 'parent': 'hip', 'at': [0.14, -0.02, 0]},
        {'id': 'shinL', 'parent': 'legL', 'at': [0, -leg, 0]},
        {'id': 'footL', 'parent': 'shinL', 'at': [0, -leg + 0.04, 0]},
        # weapon in the right hand, along +z
        {'id': 'gun', 'parent': 'handR', 'at': [0, -0.02, 0], 'rot': [90, 0, 0]},
        {'id': 'muzzle', 'parent': 'gun', 'at': [0, 0.06, 0.86], 'scale': 0},
        {'id': 'blast', 'parent': 'gun', 'at': [0, -0.06, 0.62], 'scale': 0},
        {'id': 'pump', 'parent': 'gun', 'at': [0, -0.06, 0.42]},
        # left hand things: a grenade that appears for the throw, the gauntlet's shock ring
        {'id': 'nade', 'parent': 'handL', 'at': [0, -0.04, 0.02], 'scale': 0},
        {'id': 'shock', 'parent': 'handL', 'at': [0, -0.08, 0], 'scale': 0},
        {'id': 'coil', 'parent': 'foreL', 'at': [0, -0.1, 0]},
        # cloth and kit that sway
        {'id': 'cloakR', 'parent': 'torso', 'at': [-0.12, 0.02, -0.17]},
        {'id': 'cloakL', 'parent': 'torso', 'at': [0.12, 0.02, -0.17]},
        {'id': 'pack', 'parent': 'chest', 'at': [0, 0.08, -0.2]},
        {'id': 'antenna', 'parent': 'pack', 'at': [-0.12, 0.22, -0.03]},
    ]
    parts = [
        # --- legs: cloth thighs with team knee guards, armoured shins, heavy boots
        P('legR', 'capsule', (0.085, 0.17), (0, -0.16, 0), 'cloth', mirror='legL'),
        P('legR', 'box', (0.09, 0.12, 0.05), (-0.05, -0.15, 0.03), 'pouch', round=0.02, mirror='legL'),
        P('shinR', 'cyl', (0.08, 0.26, 0.09), (0, -0.14, 0), 'steel', seg=10, mirror='shinL'),
        P('shinR', 'box', (0.11, 0.14, 0.06), (0, -0.08, 0.06), 'steelDark', round=0.02, mirror='shinL'),
        P('shinR', 'sphere', (0.12, 0.1, 0.1), (0, 0, 0.05), 'team', mirror='shinL'),
        P('footR', 'box', (0.13, 0.09, 0.26), (0, -0.0, 0.05), 'steelDark', round=0.035, mirror='footL'),
        P('footR', 'box', (0.14, 0.03, 0.27), (0, -0.045, 0.05), 'strap', round=0.01, mirror='footL'),
        # --- hips: armoured belt, pouches, grenades, holster plates
        P('hip', 'box', (0.4, 0.14, 0.27), (0, -0.02, 0), 'clothDark', round=0.04),
        P('torso', 'box', (0.44, 0.07, 0.3), (0, 0.0, 0), 'strap', round=0.02),
        P('torso', 'box', (0.08, 0.08, 0.04), (0, 0.0, 0.16), 'brass', round=0.01),
        P('torso', 'box', (0.09, 0.1, 0.07), (-0.16, -0.02, 0.13), 'pouch', round=0.02, mirror=True),
        P('torso', 'sphere', (0.075, 0.09, 0.075), (-0.2, -0.03, -0.06), 'nade', mirror=True),
        P('torso', 'cyl', (0.012, 0.03, 0.012), (-0.2, 0.025, -0.06), 'brass', seg=6, mirror=True),
        P('torso', 'box', (0.12, 0.2, 0.05), (-0.17, -0.12, 0.11), 'steel', round=0.02, rot=[-8, 0, 6], mirror=True),
        # --- torso: cloth body, layered chest armour in team colour, collar
        P('torso', 'box', (0.4, 0.3, 0.27), (0, 0.16, 0), 'cloth', round=0.06),
        P('chest', 'box', (0.48, 0.32, 0.32), (0, 0.13, 0), 'steelDark', round=0.07),
        P('chest', 'box', (0.42, 0.22, 0.07), (0, 0.17, 0.15), 'team', round=0.03),
        P('chest', 'box', (0.34, 0.06, 0.03), (0, 0.06, 0.185), 'steel', round=0.01),
        P('chest', 'gem', (0.1, 0.11, 0.03), (0, 0.19, 0.19), 'brass'),
        P('chest', 'box', (0.08, 0.04, 0.02), (-0.13, 0.25, 0.19), 'visor', glow=True, mirror=True),
        P('chest', 'cyl', (0.15, 0.08, 0.17), (0, 0.32, 0), 'steel', seg=12),
        # bandolier across the chest
        P('chest', 'box', (0.06, 0.5, 0.03), (0, 0.12, 0.17), 'strap', rot=[0, 0, 38]),
        P('chest', 'box', (0.04, 0.05, 0.03), (-0.06, 0.18, 0.19), 'brass', rot=[0, 0, 38]),
        P('chest', 'box', (0.04, 0.05, 0.03), (0.04, 0.05, 0.19), 'brass', rot=[0, 0, 38]),
        # --- pack with comms antenna and a light
        P('pack', 'box', (0.36, 0.34, 0.15), (0, 0, 0), 'gunmetal', round=0.05),
        P('pack', 'box', (0.3, 0.08, 0.04), (0, 0.1, -0.08), 'team', round=0.02),
        P('pack', 'cyl', (0.05, 0.3, 0.05), (0.13, -0.05, -0.05), 'steel', seg=10),
        P('pack', 'box', (0.07, 0.07, 0.03), (-0.1, -0.08, -0.08), 'vent', glow=True, round=0.01),
        P('antenna', 'cyl', (0.007, 0.55, 0.007), (0, 0.27, 0), 'steelDark', seg=4),
        P('antenna', 'sphere', (0.03, 0.03, 0.03), (0, 0.55, 0), 'visor', glow=True, seg=6),
        # --- cloak tails behind the legs
        P('cloakR', 'extrude', (), (0, 0, 0), 'teamDark', points=[[-0.11, 0], [0.11, 0], [0.12, -0.5], [0.02, -0.46], [-0.1, -0.54]], depth=0.02),
        P('cloakL', 'extrude', (), (0, 0, 0), 'teamDark', points=[[-0.11, 0], [0.11, 0], [0.1, -0.54], [-0.02, -0.46], [-0.12, -0.5]], depth=0.02),
        # --- head: helmet in team colour with a brass crest line, visor slit, breather
        P('head', 'sphere', (0.29, 0.27, 0.31), (0, 0.08, 0), 'team', cut=0.6),
        P('head', 'box', (0.05, 0.04, 0.32), (0, 0.17, -0.01), 'brass', round=0.01),
        P('head', 'box', (0.26, 0.21, 0.24), (0, 0.0, 0.02), 'steel', round=0.07),
        P('head', 'box', (0.21, 0.035, 0.03), (0, 0.035, 0.14), 'visor', glow=True, round=0.01),
        P('head', 'box', (0.12, 0.08, 0.06), (0, -0.06, 0.14), 'steelDark', round=0.03),
        P('head', 'cyl', (0.03, 0.05, 0.03), (-0.05, -0.07, 0.17), 'gunmetal', rot=[90, 0, 0], seg=8, mirror=True),
        P('head', 'box', (0.04, 0.11, 0.1), (-0.14, 0.02, 0.0), 'steelDark', round=0.02, mirror=True),
        # --- right arm: big team pauldron, armoured forearm
        P('armR', 'sphere', (0.27, 0.2, 0.29), (-0.03, 0.03, 0), 'team', cut=0.55),
        P('armR', 'torus', (0.125, 0.02), (-0.03, 0.03, 0), 'brass', rot=[90, 0, 0]),
        P('armR', 'box', (0.2, 0.05, 0.22), (-0.05, -0.03, 0), 'steelDark', round=0.02),
        P('armR', 'capsule', (0.065, 0.15), (0, -0.14, 0), 'cloth'),
        P('foreR', 'cyl', (0.075, 0.18, 0.068), (0, -0.09, 0), 'steel', seg=10),
        P('handR', 'sphere', (0.1, 0.09, 0.11), (0, -0.02, 0), 'steelDark'),
        # --- left arm: smaller pauldron, the shock gauntlet (oversized, glowing coils)
        P('armL', 'sphere', (0.23, 0.17, 0.25), (0.02, 0.03, 0), 'team', cut=0.55),
        P('armL', 'capsule', (0.065, 0.15), (0, -0.14, 0), 'cloth'),
        P('foreL', 'cyl', (0.1, 0.2, 0.085), (0, -0.1, 0), 'gunmetal', seg=10),
        P('coil', 'torus', (0.1, 0.018), (0, 0.04, 0), 'shock', rot=[90, 0, 0], glow=True),
        P('coil', 'torus', (0.1, 0.018), (0, -0.04, 0), 'shock', rot=[90, 0, 0], glow=True),
        P('foreL', 'box', (0.05, 0.08, 0.08), (0.09, -0.1, 0), 'brass', round=0.01),
        P('handL', 'box', (0.14, 0.12, 0.14), (0, -0.03, 0), 'steelDark', round=0.03),
        P('handL', 'box', (0.12, 0.03, 0.03), (0, -0.07, 0.07), 'shock', glow=True),
        P('nade', 'sphere', (0.13, 0.15, 0.13), (0, 0, 0), 'nade'),
        P('nade', 'cyl', (0.015, 0.04, 0.015), (0, 0.065, 0), 'brass', seg=6),
        P('nade', 'box', (0.015, 0.06, 0.01), (0.03, 0.05, 0), 'steel'),
        P('shock', 'torus', (0.22, 0.03), (0, 0, 0.08), 'shock', glow=True),
        P('shock', 'torus', (0.34, 0.02), (0, 0, 0.14), 'shock', glow=True),
        # --- rifle: stock, receiver, scope, long barrel, underslung shotgun with a pump
        P('gun', 'box', (0.07, 0.12, 0.24), (0, 0.0, -0.18), 'leather', round=0.02),
        P('gun', 'box', (0.05, 0.05, 0.08), (0, 0.04, -0.32), 'steelDark', round=0.02),
        P('gun', 'box', (0.085, 0.13, 0.38), (0, 0.05, 0.12), 'gunmetal', round=0.025),
        P('gun', 'box', (0.088, 0.04, 0.3), (0, 0.1, 0.12), 'team', round=0.01),
        P('gun', 'box', (0.05, 0.16, 0.06), (0, -0.07, 0.04), 'steelDark', round=0.01),
        P('gun', 'cyl', (0.03, 0.2, 0.03), (0, 0.16, 0.1), 'steelDark', rot=[90, 0, 0], seg=8),
        P('gun', 'cyl', (0.034, 0.02, 0.034), (0, 0.16, 0.21), 'visor', rot=[90, 0, 0], seg=8, glow=True),
        P('gun', 'cyl', (0.024, 0.46, 0.024), (0, 0.06, 0.55), 'steelDark', rot=[90, 0, 0], seg=8),
        P('gun', 'cyl', (0.036, 0.08, 0.036), (0, 0.06, 0.8), 'brass', rot=[90, 0, 0], seg=8),
        P('gun', 'cyl', (0.04, 0.3, 0.04), (0, -0.06, 0.48), 'steel', rot=[90, 0, 0], seg=10),
        P('pump', 'cyl', (0.052, 0.12, 0.052), (0, 0, 0), 'strap', rot=[90, 0, 0], seg=10),
        P('gun', 'cyl', (0.048, 0.03, 0.048), (0, -0.06, 0.63), 'brass', rot=[90, 0, 0], seg=10),
        # flashes
        P('muzzle', 'gem', (0.13, 0.13, 0.3), (0, 0, 0.08), 'flash', glow=True),
        P('muzzle', 'gem', (0.24, 0.07, 0.07), (0, 0, 0.04), 'flash', glow=True, rot=[0, 0, 45]),
        P('blast', 'cone', (0.2, 0.42), (0, 0, 0.2), 'flash', rot=[90, 0, 0], glow=True, seg=10),
        P('blast', 'gem', (0.36, 0.1, 0.1), (0, 0, 0.06), 'flash', glow=True),
    ]

    # Arm poses. Right hand on the grip, left hand on the pump; the gun lies along +z.
    ready = {'armR.rot.x': [[0, -28]], 'armR.rot.z': [[0, 14]], 'foreR.rot.x': [[0, -62]],
             'armL.rot.x': [[0, -52]], 'armL.rot.z': [[0, -36]], 'foreL.rot.x': [[0, -52]],
             'handR.rot.x': [[0, 0]]}
    aim = {'armR.rot.x': [[0, -62]], 'armR.rot.z': [[0, 16]], 'foreR.rot.x': [[0, -32]],
           'armL.rot.x': [[0, -76]], 'armL.rot.z': [[0, -40]], 'foreL.rot.x': [[0, -28]],
           'head.rot.x': [[0, 6]], 'chest.rot.y': [[0, -6]]}

    def keep(pose, L):
        return {k: [[0, v[0][1]], [L, v[0][1]]] for k, v in pose.items()}

    def to_from(pose_a, pose_b, t_in, t_hold, L):
        """Move from pose a to pose b by t_in, hold to t_hold, back to a at L."""
        keys = set(pose_a) | set(pose_b)
        out = {}
        for k in keys:
            a = pose_a.get(k, [[0, 0]])[0][1]
            b = pose_b.get(k, [[0, 0]])[0][1]
            out[k] = [[0, a], [t_in, b, 'out'], [t_hold, b], [L, a]]
        return out

    run_len = 0.66
    run = {
        'legR.rot.x': [[0, 32], [run_len / 2, -34], [run_len, 32]],
        'legL.rot.x': [[0, -34], [run_len / 2, 32], [run_len, -34]],
        'shinR.rot.x': [[0, 8], [run_len * 0.28, 62], [run_len / 2, 10], [run_len, 8]],
        'shinL.rot.x': [[0, 10], [run_len / 2, 8], [run_len * 0.78, 62], [run_len, 10]],
        'footR.rot.x': [[0, -10], [run_len * 0.28, 20], [run_len / 2, 0], [run_len, -10]],
        'footL.rot.x': [[0, 0], [run_len / 2, -10], [run_len * 0.78, 20], [run_len, 0]],
        'hip.pos.y': [[0, -0.035], [run_len / 4, 0.03], [run_len / 2, -0.035], [run_len * 3 / 4, 0.03], [run_len, -0.035]],
        'torso.rot.x': [[0, 10]],
        'torso.rot.y': [[0, -7], [run_len / 2, 7], [run_len, -7]],
        'chest.rot.y': [[0, 5], [run_len / 2, -5], [run_len, 5]],
        'cloakR.rot.x': [[0, 30], [run_len / 2, 44], [run_len, 30]],
        'cloakL.rot.x': [[0, 44], [run_len / 2, 30], [run_len, 44]],
        'antenna.rot.x': [[0, -12], [run_len / 4, -24], [run_len / 2, -12], [run_len * 3 / 4, -24], [run_len, -12]],
    }
    run |= ready | {'armR.rot.x': [[0, -22]], 'armL.rot.x': [[0, -48]]}

    L_shot = 0.45
    shot = keep(aim, L_shot) | {
        'armR.rot.x': [[0, -62], [0.04, -74, 'out'], [0.25, -62]],
        'armL.rot.x': [[0, -76], [0.04, -86, 'out'], [0.25, -76]],
        'chest.rot.x': [[0, 0], [0.04, -6, 'out'], [0.3, 0]],
        'muzzle.scale.all': flash_track(0.0, 1.0),
    }

    L_sg = 0.8
    sg = keep(aim, L_sg) | {
        'armR.rot.x': [[0, -62], [0.05, -72, 'out'], [0.3, -62]],
        'armL.rot.x': [[0, -76], [0.05, -84, 'out'], [0.3, -76], [0.42, -66], [0.55, -76]],
        'foreL.rot.x': [[0, -28], [0.3, -28], [0.42, -46], [0.55, -28]],
        'pump.pos.z': [[0, 0], [0.3, 0], [0.42, -0.12], [0.55, 0]],
        'chest.rot.x': [[0, 0], [0.05, -14, 'out'], [0.4, 0]],
        'hip.pos.z': [[0, 0], [0.05, -0.06, 'out'], [0.5, 0]],
        'torso.rot.x': [[0, 0], [0.05, -6, 'out'], [0.45, 0]],
        'blast.scale.all': [[0, 0, 'linear'], [0.02, 1.3, 'linear'], [0.1, 1.0, 'linear'], [0.16, 0, 'linear']],
    }

    L_th = 0.75
    throw = keep(ready, L_th) | {
        'nade.scale.all': [[0, 0, 'linear'], [0.08, 1, 'linear'], [0.42, 1, 'linear'], [0.43, 0, 'linear'], [L_th, 0, 'linear']],
        'armL.rot.x': [[0, -52], [0.12, -20], [0.3, -175, 'in'], [0.42, -95, 'out'], [0.6, -60], [L_th, -52]],
        'armL.rot.z': [[0, -36], [0.3, -15], [0.42, -10], [L_th, -36]],
        'foreL.rot.x': [[0, -52], [0.3, -90], [0.42, -10, 'out'], [L_th, -52]],
        'chest.rot.y': [[0, 0], [0.3, -32], [0.45, 24, 'out'], [L_th, 0]],
        'chest.rot.x': [[0, 0], [0.3, -10], [0.45, 14, 'out'], [L_th, 0]],
        'armR.rot.x': [[0, -28], [0.3, -10], [L_th, -28]],
        'hip.pos.y': [[0, 0], [0.3, -0.03], [0.45, -0.05], [L_th, 0]],
    }

    L_sh = 0.85  # wind-up 0.2 s (matches the skill's windup), punch, recover
    shove = keep(ready, L_sh) | {
        'armL.rot.x': [[0, -52], [0.2, -40, 'in'], [0.27, -92, 'out'], [0.5, -92], [L_sh, -52]],
        'armL.rot.z': [[0, -36], [0.2, 10], [0.27, -8, 'out'], [0.5, -8], [L_sh, -36]],
        'foreL.rot.x': [[0, -52], [0.2, -120], [0.27, -2, 'out'], [0.5, -2], [L_sh, -52]],
        'chest.rot.y': [[0, 0], [0.2, 34], [0.27, -26, 'out'], [0.5, -26], [L_sh, 0]],
        'torso.rot.x': [[0, 0], [0.2, -6], [0.27, 14, 'out'], [0.5, 10], [L_sh, 0]],
        'hip.pos.y': [[0, 0], [0.2, -0.06], [0.3, -0.08], [L_sh, 0]],
        'legL.rot.x': [[0, 0], [0.27, -30, 'out'], [0.5, -30], [L_sh, 0]],
        'shinL.rot.x': [[0, 0], [0.27, 30, 'out'], [0.5, 30], [L_sh, 0]],
        'legR.rot.x': [[0, 0], [0.27, 18], [0.5, 18], [L_sh, 0]],
        'coil.scale.all': [[0, 1], [0.2, 1.5], [0.27, 1.2], [0.5, 1]],
        'shock.scale.all': [[0, 0, 'linear'], [0.26, 0, 'linear'], [0.28, 0.8, 'linear'], [0.45, 2.2, 'out'], [0.5, 0, 'linear']],
        'armR.rot.x': [[0, -28], [0.27, -10], [L_sh, -28]],
    }

    L_hit = 0.35
    hit = keep(ready, L_hit) | {
        'chest.rot.x': [[0, 0], [0.06, -18, 'out'], [L_hit, 0]],
        'head.rot.x': [[0, 0], [0.06, -16, 'out'], [L_hit, 0]],
        'hip.pos.z': [[0, 0], [0.06, -0.05, 'out'], [L_hit, 0]],
    }

    L_st = 1.4
    stun = {
        'armR.rot.x': [[0, -10]], 'armR.rot.z': [[0, 6]], 'foreR.rot.x': [[0, -30]],
        'armL.rot.x': [[0, -6]], 'armL.rot.z': [[0, -6]], 'foreL.rot.x': [[0, -12]],
        'head.rot.x': [[0, 22], [L_st / 2, 14], [L_st, 22]],
        'head.rot.z': [[0, -14], [L_st / 2, 14], [L_st, -14]],
        'chest.rot.z': [[0, -6], [L_st / 2, 6], [L_st, -6]],
        'chest.rot.x': [[0, 14]],
        'hip.pos.y': [[0, -0.06]],
        'shinR.rot.x': [[0, 18]], 'shinL.rot.x': [[0, 18]], 'legR.rot.x': [[0, -10]], 'legL.rot.x': [[0, -10]],
    }

    idle = breathe(2.2, ready | {
        'cloakR.rot.x': [[0, 6], [1.1, 10], [2.2, 6]], 'cloakL.rot.x': [[0, 10], [1.1, 6], [2.2, 10]],
        'antenna.rot.z': [[0, -4], [1.1, 4], [2.2, -4]], 'coil.scale.all': [[0, 1], [1.1, 1.12], [2.2, 1]],
        'head.rot.y': [[0, 0], [0.8, 0], [1.2, 14], [1.8, 14], [2.2, 0]],
    })
    anims = {
        'idle': idle,
        'walk': {'length': run_len, 'tracks': run},
        'aim': breathe(1.6, aim),
        'attack': {'length': L_shot, 'loop': False, 'tracks': shot},
        'rifle': {'length': L_shot, 'loop': False, 'tracks': shot},
        'shotgun': {'length': L_sg, 'loop': False, 'tracks': sg},
        'grenade': {'length': L_th, 'loop': False, 'tracks': throw},
        'concussion': {'length': L_sh, 'loop': False, 'tracks': shove},
        'hit': {'length': L_hit, 'loop': False, 'tracks': hit},
        'stun': {'length': L_st, 'tracks': stun},
    }
    anims['death'] = death_fall({k: v for k, v in ready.items()}, bones[0]['at'][1], 1.1)
    return {'name': '突擊隊長', 'palette': PAL, 'bones': bones, 'parts': parts, 'anims': anims,
            'notes': 'hero: clips per skill (rifle, shotgun, grenade, concussion), hit, stun; legs come from idle/walk while a skill plays'}


def dummy():
    """訓練假人: a straw sack on a post with a painted target and an old helmet."""
    bones = [
        {'id': 'post', 'at': [0, 0, 0]},
        {'id': 'body', 'parent': 'post', 'at': [0, 0.7, 0]},
        {'id': 'head', 'parent': 'body', 'at': [0, 0.48, 0]},
        {'id': 'armR', 'parent': 'body', 'at': [-0.22, 0.34, 0]},
        {'id': 'armL', 'parent': 'body', 'at': [0.22, 0.34, 0]},
    ]
    parts = [
        P('post', 'box', (0.5, 0.06, 0.5), (0, 0.03, 0), 'wood', round=0.02),
        P('post', 'box', (0.08, 0.06, 0.6), (0, 0.06, 0), 'wood', rot=[0, 45, 0]),
        P('post', 'cyl', (0.05, 0.8, 0.05), (0, 0.4, 0), 'wood', seg=8),
        P('body', 'capsule', (0.2, 0.3), (0, 0.18, 0), 'sack'),
        P('body', 'torus', (0.2, 0.025), (0, 0.02, 0), 'strap', rot=[90, 0, 0]),
        P('body', 'torus', (0.2, 0.025), (0, 0.34, 0), 'strap', rot=[90, 0, 0]),
        P('body', 'cyl', (0.15, 0.02, 0.15), (0, 0.2, 0.2), 'paint', rot=[90, 0, 0], seg=16),
        P('body', 'cyl', (0.1, 0.022, 0.1), (0, 0.2, 0.2), 'team', rot=[90, 0, 0], seg=16),
        P('body', 'cyl', (0.04, 0.024, 0.04), (0, 0.2, 0.2), 'paint', rot=[90, 0, 0], seg=12),
        P('armR', 'cyl', (0.035, 0.36, 0.035), (-0.12, 0, 0), 'wood', rot=[0, 0, 90], seg=6, mirror='armL'),
        P('armR', 'cone', (0.06, 0.14), (-0.3, 0, 0), 'straw', rot=[0, 0, 90], seg=6, mirror='armL'),
        P('head', 'sphere', (0.2, 0.2, 0.2), (0, 0, 0), 'sack'),
        P('head', 'sphere', (0.24, 0.2, 0.25), (0, 0.06, 0), 'steelDark', cut=0.55),
        P('head', 'cone', (0.05, 0.16), (0.06, 0.12, -0.04), 'straw', rot=[0, 0, -30], seg=5),
    ]
    anims = {
        'idle': {'length': 3.0, 'tracks': {'body.rot.z': [[0, -1.5], [1.5, 1.5], [3.0, -1.5]]}},
        'walk': {'length': 3.0, 'tracks': {'body.rot.z': [[0, -1.5], [1.5, 1.5], [3.0, -1.5]]}},
        'attack': {'length': 0.5, 'loop': False, 'tracks': {}},
        'hit': {'length': 0.6, 'loop': False, 'tracks': {
            'body.rot.x': [[0, 0], [0.06, -22, 'out'], [0.2, 10], [0.34, -5], [0.6, 0]],
            'head.rot.x': [[0, 0], [0.08, -16, 'out'], [0.3, 6], [0.6, 0]],
        }},
        'stun': {'length': 1.0, 'tracks': {'body.rot.z': [[0, -8], [0.5, 8], [1.0, -8]], 'head.rot.z': [[0, 10], [0.5, -10], [1.0, 10]]}},
        'death': {'length': 0.9, 'loop': False, 'tracks': {
            'post.rot.x': [[0, 0], [0.7, -88, 'in'], [0.9, -84]],
            'head.pos.y': [[0, 0], [0.3, 0.2, 'out'], [0.7, -0.3, 'in']],
        }},
    }
    return {'name': '訓練假人', 'palette': PAL, 'bones': bones, 'parts': parts, 'anims': anims}


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    for name, fn in [('trooper', trooper), ('dummy', dummy)]:
        d = fn()
        with open(os.path.join(OUT, name + '.json'), 'w') as f:
            json.dump(d, f, ensure_ascii=False, indent=1)
        print(name, len(d['parts']), 'parts', len(d['anims']), 'clips')
