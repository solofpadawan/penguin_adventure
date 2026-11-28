#!/usr/bin/env python3
"""Generate penguin_web/js/stage1Data.js from data/stage1_rom_extract.json (self-contained web copy)."""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
d = json.loads((root / 'data/stage1_rom_extract.json').read_text())
s1 = d['stage1']
spawns = []
for i, sp in enumerate(s1['spawns_level1']):
    code = int(sp['code'], 16)
    o = {
        'id': i,
        'spawnDist': sp['spawn_dist'],
        'hitDist': sp['collision_dist'],
        'type': sp['type_hex'],
        'kind': sp['type'],
        'code': sp['code'],
        'aimed': 0x27 <= code <= 0x2F,
        'xNorm': sp['x_range_norm'],
    }
    if 'inner_x_range_norm' in sp: o['innerNorm'] = sp['inner_x_range_norm']
    if 'fish_launch_dist' in sp: o['fishLaunchDist'] = sp['fish_launch_dist']
    if 'secret' in sp:
        sec = sp['secret']
        o['secret'] = {'room': sec['room_E0A2'], 'desc': sec['room']}
    spawns.append(o)

types = s1['object_types']
def norm(r): return [round((r[0] - 0x70) / 92, 4), round((r[1] - 0x70) / 92, 4)]
out = {
    'source': 'Penguin Adventure (MSX, Konami 1986) RC-743 — extracted from ROM, verified in openMSX (59/59 spawns)',
    'stage': 1,
    'level': 1,
    'header': s1['stage_header'],
    'metersPerDist': d['conversion_3d']['proposal_m_per_DIST_unit'],
    'ticksPerTimeUnit': d['timing']['TIME']['ticks_per_unit'],
    'speed': {
        'start': d['speed']['start_value'], 'min': d['speed']['min_value'],
        'minWithItem': d['speed']['min_value_with_speed_item_E160'], 'max': d['speed']['max_value'],
        'upEveryTicks': 6, 'downEveryTicks': 4,
    },
    'jump': {
        'airborneTicks': d['jump']['airborne_ticks'],
        'profileTicksToPx': d['jump']['measured_profile_ticks_to_offset'],
        'peakPx': d['jump']['peak_height_px'],
    },
    'stumbleTicks': d['stumble']['duration_ticks_approx'],
    'crevasseWaitTicks': 32,
    'objectVisibleUnits': s1['object_motion']['visible_units_before_collision'],
    'fishLaunchAfterUnits': 6,
    'fish': {
        'lifeTicks': 80,
        'arcTicksXoffY': s1['fish']['arc_ticks_xoffset_y'],
        'startPx': s1['fish']['start_xy_px'],
        'direction': s1['fish']['direction'],
    },
    'hitRangesNorm': {
        'fish_crater': [norm(r) for r in types['01/02']['x_px']],
        'crack': [norm(r) for r in types['06/07']['x_px']],
        'secret_hole': [norm(r) for r in types['0A/0B']['x_px']],
        'secret_hole_inner': [norm(r) for r in types['0A/0B']['inner_px']],
        'crevasse': [norm(r) for r in types['0C/0D']['x_px']],
        'crevasse_inner': [norm(r) for r in types['0C/0D']['inner_px']],
    },
    'aimedCodes': {'2B': ['0C', '0D'], '2F': ['0D', '0C']},
    'capsuleDists': s1['floating_capsule']['trigger_dists'],
    'endOfStage': {'spawnStopDist': 50, 'jumpDisabledDist': 30, 'goalDist': 0},
    'curves': [],  # Stage 1 has no curves in the ROM (pointer 0D:AE18 = FFFF)
    'elevation': {
        'invented': True,
        'controlPoints': d['elevation_profile_proposed']['control_points_dist_height_m'],
        'maxGradePercent': d['elevation_profile_proposed']['max_grade_percent'],
    },
    'spawns': spawns,
}
js = '// AUTO-GERADO por tools/build_stage1_data.py a partir de data/stage1_rom_extract.json — não editar à mão.\n'
js += 'export const STAGE1 = ' + json.dumps(out, ensure_ascii=False, indent=1) + ';\n'
(root / 'penguin_web/js/stage1Data.js').write_text(js)
print('spawns', len(spawns))
