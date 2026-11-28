// AUTO-GERADO por tools/build_stage1_data.py a partir de data/stage1_rom_extract.json — não editar à mão.
export const STAGE1 = {
 "source": "Penguin Adventure (MSX, Konami 1986) RC-743 — extracted from ROM, verified in openMSX (59/59 spawns)",
 "stage": 1,
 "level": 1,
 "header": {
  "table": "bank 0x0D 0xACBA (ROM 0x1ACBA), 4 bytes/stage",
  "loader": "bank 1 0x6200-0x6233",
  "TIME": 200,
  "scenery_theme_E0A1": 3,
  "DIST": 600
 },
 "metersPerDist": 4.0,
 "ticksPerTimeUnit": 32,
 "speed": {
  "start": 23,
  "min": 6,
  "minWithItem": 4,
  "max": 25,
  "upEveryTicks": 6,
  "downEveryTicks": 4
 },
 "jump": {
  "airborneTicks": 44,
  "profileTicksToPx": [
   [
    0,
    0
   ],
   [
    3,
    -4
   ],
   [
    7,
    -7
   ],
   [
    11,
    -9
   ],
   [
    15,
    -10
   ],
   [
    19,
    -11
   ],
   [
    27,
    -10
   ],
   [
    31,
    -9
   ],
   [
    35,
    -7
   ],
   [
    39,
    -4
   ],
   [
    43,
    0
   ]
  ],
  "peakPx": 11
 },
 "stumbleTicks": 80,
 "crevasseWaitTicks": 32,
 "objectVisibleUnits": 13,
 "fishLaunchAfterUnits": 6,
 "fish": {
  "lifeTicks": 80,
  "arcTicksXoffY": [
   [
    2,
    2,
    93
   ],
   [
    4,
    4,
    90
   ],
   [
    6,
    6,
    88
   ],
   [
    8,
    8,
    86
   ],
   [
    10,
    10,
    84
   ],
   [
    12,
    12,
    82
   ],
   [
    14,
    14,
    80
   ],
   [
    16,
    16,
    79
   ],
   [
    18,
    18,
    78
   ],
   [
    20,
    20,
    77
   ],
   [
    22,
    22,
    76
   ],
   [
    24,
    24,
    75
   ],
   [
    26,
    26,
    74
   ],
   [
    28,
    28,
    73
   ],
   [
    30,
    30,
    72
   ],
   [
    32,
    32,
    72
   ],
   [
    34,
    34,
    72
   ],
   [
    36,
    36,
    72
   ],
   [
    38,
    38,
    72
   ],
   [
    40,
    40,
    75
   ],
   [
    42,
    42,
    78
   ],
   [
    44,
    44,
    81
   ],
   [
    46,
    46,
    84
   ],
   [
    48,
    48,
    89
   ],
   [
    50,
    50,
    94
   ],
   [
    52,
    52,
    99
   ],
   [
    54,
    54,
    104
   ],
   [
    56,
    56,
    111
   ],
   [
    58,
    58,
    118
   ],
   [
    60,
    60,
    125
   ],
   [
    62,
    62,
    132
   ],
   [
    64,
    64,
    139
   ],
   [
    66,
    66,
    146
   ],
   [
    68,
    68,
    153
   ],
   [
    70,
    70,
    160
   ],
   [
    72,
    72,
    167
   ],
   [
    74,
    74,
    174
   ],
   [
    76,
    76,
    181
   ],
   [
    78,
    78,
    188
   ],
   [
    80,
    80,
    195
   ]
  ],
  "startPx": {
   "left_crater": [
    102,
    96
   ],
   "right_crater": [
    138,
    96
   ]
  },
  "direction": "left crater: dx=-2 if penguin X<0x46 else +2; right crater: dx=-2 if X<0xAA else +2 (towards the penguin / centre)"
 },
 "hitRangesNorm": {
  "fish_crater": [
   [
    -0.8696,
    -0.3478
   ],
   [
    0.3478,
    0.8696
   ]
  ],
  "crack": [
   [
    -0.9565,
    -0.2609
   ],
   [
    0.2609,
    0.9565
   ]
  ],
  "secret_hole": [
   [
    -1.2065,
    -0.2609
   ],
   [
    0.3478,
    1.3043
   ]
  ],
  "secret_hole_inner": [
   [
    -1.0,
    -0.5652
   ],
   [
    0.5652,
    1.0
   ]
  ],
  "crevasse": [
   [
    -1.0435,
    0.4348
   ],
   [
    -0.3478,
    1.1304
   ]
  ],
  "crevasse_inner": [
   [
    -0.8261,
    0.1304
   ],
   [
    -0.1304,
    0.8261
   ]
  ]
 },
 "aimedCodes": {
  "2B": [
   "0C",
   "0D"
  ],
  "2F": [
   "0D",
   "0C"
  ]
 },
 "capsuleDists": [
  510,
  300
 ],
 "endOfStage": {
  "spawnStopDist": 50,
  "jumpDisabledDist": 30,
  "goalDist": 0
 },
 "curves": [],
 "elevation": {
  "invented": true,
  "controlPoints": [
   [
    600,
    0
   ],
   [
    570,
    0
   ],
   [
    530,
    3.0
   ],
   [
    505,
    3.0
   ],
   [
    470,
    -1.0
   ],
   [
    440,
    -1.0
   ],
   [
    410,
    0.5
   ],
   [
    310,
    7.0
   ],
   [
    295,
    7.0
   ],
   [
    245,
    1.0
   ],
   [
    205,
    2.0
   ],
   [
    185,
    3.5
   ],
   [
    160,
    1.5
   ],
   [
    135,
    3.0
   ],
   [
    110,
    1.0
   ],
   [
    60,
    0
   ],
   [
    0,
    0
   ]
  ],
  "maxGradePercent": 4.71
 },
 "spawns": [
  {
   "id": 0,
   "spawnDist": 568,
   "hitDist": 555,
   "type": "01",
   "kind": "fish_crater_left",
   "code": "01",
   "aimed": false,
   "xNorm": [
    -0.8696,
    -0.3478
   ],
   "fishLaunchDist": 562
  },
  {
   "id": 1,
   "spawnDist": 562,
   "hitDist": 549,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 556
  },
  {
   "id": 2,
   "spawnDist": 556,
   "hitDist": 543,
   "type": "01",
   "kind": "fish_crater_left",
   "code": "01",
   "aimed": false,
   "xNorm": [
    -0.8696,
    -0.3478
   ],
   "fishLaunchDist": 550
  },
  {
   "id": 3,
   "spawnDist": 550,
   "hitDist": 537,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 544
  },
  {
   "id": 4,
   "spawnDist": 544,
   "hitDist": 531,
   "type": "01",
   "kind": "fish_crater_left",
   "code": "01",
   "aimed": false,
   "xNorm": [
    -0.8696,
    -0.3478
   ],
   "fishLaunchDist": 538
  },
  {
   "id": 5,
   "spawnDist": 538,
   "hitDist": 525,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 532
  },
  {
   "id": 6,
   "spawnDist": 520,
   "hitDist": 507,
   "type": "01",
   "kind": "fish_crater_left",
   "code": "01",
   "aimed": false,
   "xNorm": [
    -0.8696,
    -0.3478
   ],
   "fishLaunchDist": 514
  },
  {
   "id": 7,
   "spawnDist": 514,
   "hitDist": 501,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 508
  },
  {
   "id": 8,
   "spawnDist": 508,
   "hitDist": 495,
   "type": "01",
   "kind": "fish_crater_left",
   "code": "01",
   "aimed": false,
   "xNorm": [
    -0.8696,
    -0.3478
   ],
   "fishLaunchDist": 502
  },
  {
   "id": 9,
   "spawnDist": 502,
   "hitDist": 489,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 496
  },
  {
   "id": 10,
   "spawnDist": 496,
   "hitDist": 483,
   "type": "0A",
   "kind": "secret_hole_left",
   "code": "0A",
   "aimed": false,
   "xNorm": [
    -1.2065,
    -0.2609
   ],
   "innerNorm": [
    -1.0,
    -0.5652
   ],
   "secret": {
    "room": 3,
    "desc": "BARTER shop, normal prices (shoes 19, propeller hat 15, gun 10, bell 17, feather 23 fish)"
   }
  },
  {
   "id": 11,
   "spawnDist": 490,
   "hitDist": 477,
   "type": "07",
   "kind": "crack_right",
   "code": "07",
   "aimed": false,
   "xNorm": [
    0.2609,
    0.9565
   ]
  },
  {
   "id": 12,
   "spawnDist": 484,
   "hitDist": 471,
   "type": "06",
   "kind": "crack_left",
   "code": "06",
   "aimed": false,
   "xNorm": [
    -0.9565,
    -0.2609
   ]
  },
  {
   "id": 13,
   "spawnDist": 478,
   "hitDist": 465,
   "type": "07",
   "kind": "crack_right",
   "code": "07",
   "aimed": false,
   "xNorm": [
    0.2609,
    0.9565
   ]
  },
  {
   "id": 14,
   "spawnDist": 472,
   "hitDist": 459,
   "type": "06",
   "kind": "crack_left",
   "code": "06",
   "aimed": false,
   "xNorm": [
    -0.9565,
    -0.2609
   ]
  },
  {
   "id": 15,
   "spawnDist": 466,
   "hitDist": 453,
   "type": "07",
   "kind": "crack_right",
   "code": "07",
   "aimed": false,
   "xNorm": [
    0.2609,
    0.9565
   ]
  },
  {
   "id": 16,
   "spawnDist": 448,
   "hitDist": 435,
   "type": "06",
   "kind": "crack_left",
   "code": "06",
   "aimed": false,
   "xNorm": [
    -0.9565,
    -0.2609
   ]
  },
  {
   "id": 17,
   "spawnDist": 442,
   "hitDist": 429,
   "type": "07",
   "kind": "crack_right",
   "code": "07",
   "aimed": false,
   "xNorm": [
    0.2609,
    0.9565
   ]
  },
  {
   "id": 18,
   "spawnDist": 436,
   "hitDist": 423,
   "type": "06",
   "kind": "crack_left",
   "code": "06",
   "aimed": false,
   "xNorm": [
    -0.9565,
    -0.2609
   ]
  },
  {
   "id": 19,
   "spawnDist": 430,
   "hitDist": 417,
   "type": "07",
   "kind": "crack_right",
   "code": "07",
   "aimed": false,
   "xNorm": [
    0.2609,
    0.9565
   ]
  },
  {
   "id": 20,
   "spawnDist": 424,
   "hitDist": 411,
   "type": "06",
   "kind": "crack_left",
   "code": "06",
   "aimed": false,
   "xNorm": [
    -0.9565,
    -0.2609
   ]
  },
  {
   "id": 21,
   "spawnDist": 418,
   "hitDist": 405,
   "type": "07",
   "kind": "crack_right",
   "code": "07",
   "aimed": false,
   "xNorm": [
    0.2609,
    0.9565
   ]
  },
  {
   "id": 22,
   "spawnDist": 400,
   "hitDist": 387,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 394
  },
  {
   "id": 23,
   "spawnDist": 388,
   "hitDist": 375,
   "type": "0D",
   "kind": "crevasse_wide_right",
   "code": "2B",
   "aimed": true,
   "xNorm": [
    -0.3478,
    1.1304
   ],
   "innerNorm": [
    -0.1304,
    0.8261
   ]
  },
  {
   "id": 24,
   "spawnDist": 376,
   "hitDist": 363,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 370
  },
  {
   "id": 25,
   "spawnDist": 364,
   "hitDist": 351,
   "type": "0D",
   "kind": "crevasse_wide_right",
   "code": "2B",
   "aimed": true,
   "xNorm": [
    -0.3478,
    1.1304
   ],
   "innerNorm": [
    -0.1304,
    0.8261
   ]
  },
  {
   "id": 26,
   "spawnDist": 352,
   "hitDist": 339,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 346
  },
  {
   "id": 27,
   "spawnDist": 340,
   "hitDist": 327,
   "type": "0B",
   "kind": "secret_hole_right",
   "code": "0B",
   "aimed": false,
   "xNorm": [
    0.3478,
    1.3043
   ],
   "innerNorm": [
    0.5652,
    1.0
   ],
   "secret": {
    "room": 3,
    "desc": "BARTER shop, normal prices (shoes 19, propeller hat 15, gun 10, bell 17, feather 23 fish)"
   }
  },
  {
   "id": 28,
   "spawnDist": 328,
   "hitDist": 315,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 322
  },
  {
   "id": 29,
   "spawnDist": 316,
   "hitDist": 303,
   "type": "0D",
   "kind": "crevasse_wide_right",
   "code": "2B",
   "aimed": true,
   "xNorm": [
    -0.3478,
    1.1304
   ],
   "innerNorm": [
    -0.1304,
    0.8261
   ]
  },
  {
   "id": 30,
   "spawnDist": 304,
   "hitDist": 291,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 298
  },
  {
   "id": 31,
   "spawnDist": 298,
   "hitDist": 285,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 292
  },
  {
   "id": 32,
   "spawnDist": 286,
   "hitDist": 273,
   "type": "0D",
   "kind": "crevasse_wide_right",
   "code": "2B",
   "aimed": true,
   "xNorm": [
    -0.3478,
    1.1304
   ],
   "innerNorm": [
    -0.1304,
    0.8261
   ]
  },
  {
   "id": 33,
   "spawnDist": 274,
   "hitDist": 261,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 268
  },
  {
   "id": 34,
   "spawnDist": 262,
   "hitDist": 249,
   "type": "0D",
   "kind": "crevasse_wide_right",
   "code": "2B",
   "aimed": true,
   "xNorm": [
    -0.3478,
    1.1304
   ],
   "innerNorm": [
    -0.1304,
    0.8261
   ]
  },
  {
   "id": 35,
   "spawnDist": 250,
   "hitDist": 237,
   "type": "0C",
   "kind": "crevasse_wide_left",
   "code": "2F",
   "aimed": true,
   "xNorm": [
    -1.0435,
    0.4348
   ],
   "innerNorm": [
    -0.8261,
    0.1304
   ],
   "secret": {
    "room": 2,
    "desc": "WARP ice cave (enter by falling into the crevasse middle, then press DOWN)"
   }
  },
  {
   "id": 36,
   "spawnDist": 238,
   "hitDist": 225,
   "type": "0D",
   "kind": "crevasse_wide_right",
   "code": "2B",
   "aimed": true,
   "xNorm": [
    -0.3478,
    1.1304
   ],
   "innerNorm": [
    -0.1304,
    0.8261
   ]
  },
  {
   "id": 37,
   "spawnDist": 226,
   "hitDist": 213,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 220
  },
  {
   "id": 38,
   "spawnDist": 214,
   "hitDist": 201,
   "type": "0D",
   "kind": "crevasse_wide_right",
   "code": "2B",
   "aimed": true,
   "xNorm": [
    -0.3478,
    1.1304
   ],
   "innerNorm": [
    -0.1304,
    0.8261
   ]
  },
  {
   "id": 39,
   "spawnDist": 202,
   "hitDist": 189,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 196
  },
  {
   "id": 40,
   "spawnDist": 196,
   "hitDist": 183,
   "type": "0B",
   "kind": "secret_hole_right",
   "code": "0B",
   "aimed": false,
   "xNorm": [
    0.3478,
    1.3043
   ],
   "innerNorm": [
    0.5652,
    1.0
   ],
   "secret": {
    "room": 4,
    "desc": "BARTER shop, \"you must buy\" variant (38/30/20/32/46 fish)"
   }
  },
  {
   "id": 41,
   "spawnDist": 190,
   "hitDist": 177,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 184
  },
  {
   "id": 42,
   "spawnDist": 184,
   "hitDist": 171,
   "type": "01",
   "kind": "fish_crater_left",
   "code": "01",
   "aimed": false,
   "xNorm": [
    -0.8696,
    -0.3478
   ],
   "fishLaunchDist": 178
  },
  {
   "id": 43,
   "spawnDist": 178,
   "hitDist": 165,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 172
  },
  {
   "id": 44,
   "spawnDist": 172,
   "hitDist": 159,
   "type": "01",
   "kind": "fish_crater_left",
   "code": "01",
   "aimed": false,
   "xNorm": [
    -0.8696,
    -0.3478
   ],
   "fishLaunchDist": 166
  },
  {
   "id": 45,
   "spawnDist": 166,
   "hitDist": 153,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 160
  },
  {
   "id": 46,
   "spawnDist": 148,
   "hitDist": 135,
   "type": "01",
   "kind": "fish_crater_left",
   "code": "01",
   "aimed": false,
   "xNorm": [
    -0.8696,
    -0.3478
   ],
   "fishLaunchDist": 142
  },
  {
   "id": 47,
   "spawnDist": 142,
   "hitDist": 129,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 136
  },
  {
   "id": 48,
   "spawnDist": 136,
   "hitDist": 123,
   "type": "01",
   "kind": "fish_crater_left",
   "code": "01",
   "aimed": false,
   "xNorm": [
    -0.8696,
    -0.3478
   ],
   "fishLaunchDist": 130
  },
  {
   "id": 49,
   "spawnDist": 130,
   "hitDist": 117,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 124
  },
  {
   "id": 50,
   "spawnDist": 124,
   "hitDist": 111,
   "type": "01",
   "kind": "fish_crater_left",
   "code": "01",
   "aimed": false,
   "xNorm": [
    -0.8696,
    -0.3478
   ],
   "fishLaunchDist": 118
  },
  {
   "id": 51,
   "spawnDist": 118,
   "hitDist": 105,
   "type": "02",
   "kind": "fish_crater_right",
   "code": "02",
   "aimed": false,
   "xNorm": [
    0.3478,
    0.8696
   ],
   "fishLaunchDist": 112
  },
  {
   "id": 52,
   "spawnDist": 100,
   "hitDist": 87,
   "type": "06",
   "kind": "crack_left",
   "code": "06",
   "aimed": false,
   "xNorm": [
    -0.9565,
    -0.2609
   ]
  },
  {
   "id": 53,
   "spawnDist": 94,
   "hitDist": 81,
   "type": "07",
   "kind": "crack_right",
   "code": "07",
   "aimed": false,
   "xNorm": [
    0.2609,
    0.9565
   ]
  },
  {
   "id": 54,
   "spawnDist": 88,
   "hitDist": 75,
   "type": "06",
   "kind": "crack_left",
   "code": "06",
   "aimed": false,
   "xNorm": [
    -0.9565,
    -0.2609
   ]
  },
  {
   "id": 55,
   "spawnDist": 82,
   "hitDist": 69,
   "type": "07",
   "kind": "crack_right",
   "code": "07",
   "aimed": false,
   "xNorm": [
    0.2609,
    0.9565
   ]
  },
  {
   "id": 56,
   "spawnDist": 76,
   "hitDist": 63,
   "type": "06",
   "kind": "crack_left",
   "code": "06",
   "aimed": false,
   "xNorm": [
    -0.9565,
    -0.2609
   ]
  },
  {
   "id": 57,
   "spawnDist": 70,
   "hitDist": 57,
   "type": "07",
   "kind": "crack_right",
   "code": "07",
   "aimed": false,
   "xNorm": [
    0.2609,
    0.9565
   ]
  },
  {
   "id": 58,
   "spawnDist": 52,
   "hitDist": 39,
   "type": "06",
   "kind": "crack_left",
   "code": "06",
   "aimed": false,
   "xNorm": [
    -0.9565,
    -0.2609
   ]
  }
 ]
};
