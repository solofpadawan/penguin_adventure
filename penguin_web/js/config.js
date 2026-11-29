export const COLORS = {
  sky: 0x6db8f0,
  skyZenith: 0x1368cf,
  skyHorizon: 0xc8e4f7,
  fog: 0xbcdcf2,
  roadA: 0xc85a32,
  roadB: 0xb94d2b,
  roadShade: 0x9c3a1d,
  vergeA: 0x4f6a22,
  vergeB: 0x6b7a2c,
  pineLight: 0x1ea826,
  pineMid: 0x0d7a1a,
  pineDark: 0x064010,
  forestFloor: 0x3a4a1c,
  forestFloorLit: 0x56692a,
  trunk: 0x3a2416,
  trunkDark: 0x24160c,
  cloud: 0xffffff,
  cloudShade: 0xe7f6ff,
  shadow: 0x3a1408,
};

export const TRACK_CFG = {
  dish: 0, // lateral concavity cancelled by Saulo (Stage 1 already has slopes up/down); roadSurfaceY(x) ≡ 0
  sampleStep: 0.5,
  length: 5000,
  // Saulo (MSX side-by-side): the road flares so wide near the camera that its edges leave the LEFT/RIGHT
  // screen sides ≈ 72–80% down (1280×720 … 1920×940) — the bottom corners are open terracotta, no grass.
  roadHalf: 12.0, // was 7.6
  roadTile: 15.2, // metres per dirt-texture tile (keeps pebbles/ruts at the old texel density)
  vergeWidth: 2.2,
  floorWidth: 34,
  segmentLength: 1.25,
  drawDistance: 250,
  backPad: 16,
};

// MSX-faithful tuning that is not a raw ROM number (ROM values live in js/stage1Data.js)
export const MSX_CFG = {
  jumpPeakMeters: 1.7, // ROM peak = 11 px on a 16 px tall penguin; scaled to Penta's 1.68 m
  boostTicks: 600, // shop speed item E160 only (not a heart). speedVal may drop to 4 for 10 s
  // Yellow heart (ROM 03:B35E / 02:929F): 0x0400 ticks of "star" power. In the ROM it only protects against enemy objects
  // (01:7170/726B/73CB/759F/767D); Stage 1 craters, cracks, holes and crevasses never read E1F1, so it does NOT protect
  // against them. Set true to make the yellow heart shield Penta from those Stage 1 hazards as well (not ROM-faithful).
  yellowTicks: 1024,
  yellowShield: false,
  // Cyan heart flight (ROM 03:B331 / 02:9EAD): E1F4 = 0x0400 ticks; Penta starts 32 px above the road, flap ceiling 80 px,
  // the jump key flaps (table 02:9C74), otherwise he sinks 1 px/tick and lands at 0. Craters still hit at <= 8 px.
  cyanTicks: 1024,
  cyanStartPx: 32,
  cyanCeilPx: 80,
  cyanCraterPx: 8,
  cyanMetersPerPx: 0.05, // model units per ROM pixel (start 1.6, ceiling 4.0)
};

export const STEER_CFG = {
  accel: 28,
  damping: 7.5,
  maxOffset: 6.42, // ROM lane X 0x14..0xCC mapped to the screen at Penta's row (camera unchanged), so it stays put on the wider road
};

export const CAMERA_CFG = {
  fov: 56,
  near: 0.1,
  far: 1400,
  height: 4.8, // calibrated vs ref-crater-msx.png: Penta ≈ 16.5% of screen height, feet ≈ 11% from the bottom
  back: 8.8,
  lookAhead: 22,
  lookHeight: 1.5,
  follow: 6.5,
  followX: 0.45, // camera X follows Penta's X by this factor (was 0.72) so the far road edge still clears the corner at the lane limit
  lookX: 0.55, // look-at X factor (was 0.85)
};

/** PAM-36c: finish/celebration framing — a little further back than the follow cam,
 *  looking at the platform so the whole top, both statues and Penta sit under the
 *  desktop results panel. Gameplay CAMERA_CFG is unchanged. */
export const CELEBRATE_CAM = {
  height: 5.5,
  back: 12.2,
  lookAhead: 2.4,
  lookHeight: 1.55,
};

/**
 * Height of the ground above the track centre line at lateral offset x (m): a gentle parabolic dish
 * y = k·(x/half)² across the road that keeps rising through the grass verge and levels off at the forest floor.
 */
const DISH_CAP = TRACK_CFG.roadHalf + TRACK_CFG.vergeWidth;
export function roadSurfaceY(x) {
  const a = Math.min(Math.abs(x), DISH_CAP) / TRACK_CFG.roadHalf;
  return TRACK_CFG.dish * a * a;
}
/** d(roadSurfaceY)/dx — for normals and Penta's subtle roll. */
export function roadSurfaceSlope(x) {
  if (Math.abs(x) >= DISH_CAP) return 0;
  return (2 * TRACK_CFG.dish * x) / (TRACK_CFG.roadHalf * TRACK_CFG.roadHalf);
}
