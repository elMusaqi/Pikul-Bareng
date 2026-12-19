export type ScreenPhase =
  | 'title'
  | 'avatar'
  | 'lobby'
  | 'playing'
  | 'result';

export type PlayerSlot = 1 | 2 | 3 | 4;

export type GenderStyle = 'male' | 'female' | 'neutral';

export type HairStyleId =
  | 'short_crop'
  | 'bob_cut'
  | 'ponytail'
  | 'curly_puff'
  | 'spiky'
  | 'hijab_wrap'
  | 'side_part'
  | 'twin_tails'
  | 'wolf_cut'
  | 'messy_bun';

export type GlassesStyle = 'none' | 'round' | 'square';

export type AccessoryStyle =
  | 'none'
  | 'scarf'
  | 'explorer_cap'
  | 'headband'
  | 'capelet'
  | 'mini_wings'
  | 'cat_ears'
  | 'wizard_hat'
  | 'visor_goggles';

export type FaceMarkStyle = 'none' | 'freckles' | 'cheek_star' | 'bandaid';

export type OutfitStyle = 'jacket' | 'hoodie' | 'vest_adventurer';

export type ExpressionState =
  | 'neutral'
  | 'focus'
  | 'panic'
  | 'shock'
  | 'celebrate';

export interface AvatarConfig {
  id: string;
  name: string;
  gender: GenderStyle;
  skinTone: string;
  blushColor: string;
  hairStyle: HairStyleId;
  hairColor: string;
  eyeColor: string;
  eyeShape: 'round' | 'almond' | 'bright';
  eyebrowThick: number; // 0.6 to 1.4
  glasses: GlassesStyle;
  accessory?: AccessoryStyle;
  faceMark?: FaceMarkStyle;
  outfitStyle?: OutfitStyle;
  smileWidth: number; // 0.7 to 1.3
  faceAnimStyle?: 'lively' | 'calm' | 'expressive';
  outfitColor: string;
  accentColor: string;
  pantsColor?: string;
  hasSelfiePhoto: boolean;
  selfieDataUrl?: string;
  shirtPatternDataUrl?: string;
}

export type CargoType = 'glass' | 'timber' | 'furniture' | 'rope' | 'barrel' | 'crystal';

export type CargoSkinId =
  | 'classic'
  | 'gold_plate'
  | 'festive_gift'
  | 'crystal_prism'
  | 'rune_forged'
  | 'royal_mahogany';

export type VictoryEmoteId =
  | 'spin_joy'
  | 'wave_cheer'
  | 'dab_pose'
  | 'jump_disco'
  | 'bow_hero';

export type CargoModifierId = 'balanced' | 'heavy_stability' | 'high_value';

export interface CargoModifierProfile {
  id: CargoModifierId;
  name: string;
  shortName: string;
  tagline: string;
  speedMult: number;
  wobbleSensMult: number;
  impactThresholdMult: number;
  damageTakenMult: number;
  scoreMult: number;
  badgeHex: string;
}

export type ProximityEmoteId =
  | 'high_five'
  | 'pat_back'
  | 'panic_flail'
  | 'chest_bump'
  | 'sync_salute'
  | 'spin_hug'
  | 'power_flex';

export type PlayerEmojiId =
  | 'wave'
  | 'laugh'
  | 'fire'
  | 'thumbs'
  | 'panic'
  | 'dance';

export interface PlayerEmojiEvent {
  fromSlot: PlayerSlot;
  emojiId: PlayerEmojiId;
  timestamp: number;
}

export interface PlayerProfileData {
  uid?: string;
  unlockedSkins: CargoSkinId[];
  equippedSkin: CargoSkinId;
  completedRuns: number;
  bestIntegrity: number;
  totalSyncJumps: number;
  bestScore: number;
}

export type RouteThemeId =
  | 'rain'
  | 'summer'
  | 'autumn'
  | 'snow'
  | 'floating_ruins'
  | 'rune_bridge'
  | 'magic_forest';

export interface RouteConfig {
  id: RouteThemeId;
  category: 'Musim' | 'Fantasi';
  name: string;
  subtitle: string;
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  groundPrimary: string;
  groundSecondary: string;
  accentHex: string;
  gravityScale: number;
  friction: number;
  windStrength: number;
  windFrequency: number;
  weatherEffect: 'rain' | 'dust' | 'leaves' | 'snow' | 'spores' | 'runes' | 'none';
  difficulty: 1 | 2 | 3;
  lengthMeters: number;
}

export interface CargoProfile {
  id: CargoType;
  name: string;
  subtitle: string;
  massKg: number;
  gripSpan: number; // distance between carrier grip handles
  dimensions: [number, number, number]; // width, height, depth
  maxTiltRad: number;
  maxTwistRad: number;
  impactThreshold: number; // impulse threshold before damage
  inertiaFactor: number; // rotational lag & swing
  slopePushFactor: number; // gravity slide on slopes
  forgivingBuffer: number; // recovery forgiveness
  colorHex: string;
}

export type PingType = 'ready_jump' | 'hold_steady' | 'turn_left' | 'turn_right';

export type QualityTier = 'auto' | 'low' | 'medium' | 'high';

export interface PlayerInputState {
  moveX: number; // -1 to 1
  moveZ: number; // -1 to 1
  jumpHeld: boolean;
  jumpJustPressed: boolean;
  isBracing: boolean;
  seq: number;
  camYaw: number;
}

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface PlayerSimState {
  slot: PlayerSlot;
  pos: Vec3Tuple;
  vel: Vec3Tuple;
  yaw: number;
  grounded: boolean;
  isBracing: boolean;
  isHanging: boolean;
  isPulling: boolean;
  isResisting?: boolean;
  ledgePos: Vec3Tuple | null;
  expression: ExpressionState;
  slipTimer: number;
  coyoteTimer: number;
  jumpBufferTimer: number;
}

export interface CargoSimState {
  pos: Vec3Tuple;
  tiltPitch: number; // forward/back tilt rad
  tiltRoll: number; // left/right height diff rad
  twistYaw: number; // yaw misalignment rad
  angularVelYaw: number;
  integrity: number; // 0..100
  crackStage: 0 | 1 | 2 | 3;
  stressRatio: number; // 0..1 normalized warning meter
  isRecovering: boolean;
  springOffsetX?: number;
  springOffsetY?: number;
  springOffsetZ?: number;
  springPitch?: number;
  springRoll?: number;
  wobblePitch?: number;
  wobbleRoll?: number;
  wobbleIntensity?: number;
}

export type MatchOutcome = 'playing' | 'victory' | 'broken' | 'dropped' | 'paused';

export interface IntegritySample {
  progressPct: number;
  integrity: number;
  stressPct: number;
  elapsedSec: number;
  impact?: boolean;
}

export interface RouteSegmentStat {
  index: number;
  startPct: number;
  endPct: number;
  biomeName: string;
  playerSec: number;
  ghostSec: number | null;
  deltaSec: number; // positive = lost time vs ghost (or vs team average pace), negative = gained time
  integrityLoss: number;
}

export type WeatherStage = 'sunny' | 'windy' | 'rainy' | 'snowy' | 'storm';

export type CameraPreset = 'follow' | 'side' | 'top' | 'front';

export type RandomWeatherEventId =
  | 'crosswind_gale'
  | 'sandstorm_fog'
  | 'monsoon_squall'
  | 'blizzard_whiteout'
  | 'updraft_turbulence'
  | 'arcane_fog'
  | 'spore_haze';

export interface RandomWeatherEvent {
  id: RandomWeatherEventId;
  biomeId: RouteThemeId;
  title: string;
  description: string;
  phase: 'telegraph' | 'active';
  remainingSec: number;
  durationSec: number;
  windDir: 'left' | 'right' | 'swirl' | 'fog';
  windMult: number;
  fogScale: number;
}

export interface WeatherStatus {
  stage: WeatherStage;
  label: string;
  alertText: string | null;
}

export interface GhostFrame {
  t: number;
  p1x: number;
  p1y: number;
  p1z: number;
  p2x: number;
  p2y: number;
  p2z: number;
  cx: number;
  cy: number;
  cz: number;
  cpitch: number;
  cyaw: number;
  croll: number;
}

export interface GhostRecording {
  routeId: RouteThemeId;
  cargoType: CargoType;
  elapsedSec: number;
  integrity: number;
  compositeScore: number;
  frames: GhostFrame[];
  segmentTimes?: number[];
}

export interface LeaderboardEntry {
  id?: string;
  authorUid: string;
  playerName: string;
  partnerName?: string;
  routeId: RouteThemeId;
  cargoType: CargoType;
  mode: 'coop' | 'practice';
  elapsedSec: number;
  integrityPct: number;
  syncJumps: number;
  compositeScore: number;
  dailyDate?: string;
  createdAt?: unknown;
}

export type DailyRewardStatus = 'in_progress' | 'unlocked' | 'claimed';

export interface DailyChallengeConfig {
  dateKey: string;
  routeId: RouteThemeId;
  cargoType: CargoType;
  seed: number;
  routeName: string;
  cargoName: string;
  targetIntegrity: number;
  targetSyncJumps: number;
  rewardTitle: string;
}

export interface DailyMissionProgress {
  dateKey: string;
  completedRun: boolean;
  bestIntegrity: number;
  bestSyncJumps: number;
  bestTimeSec: number | null;
  rewardStatus: DailyRewardStatus;
}

export interface HighFiveEvent {
  fromSlot: PlayerSlot;
  timestamp: number;
}

export interface VictoryEmoteEvent {
  fromSlot: PlayerSlot;
  emoteId: VictoryEmoteId;
  timestamp: number;
}

export interface ProximityEmoteEvent {
  fromSlot: PlayerSlot;
  emoteId: ProximityEmoteId;
  rewarded: boolean;
  timestamp: number;
}

export interface LevelStageDef {
  level: 1 | 2 | 3 | 4 | 5 | 6;
  name: string;
  biomeId: RouteThemeId;
  trimHex: string;
  grassHex: string;
  woodHex: string;
  fogHex: string;
  skyHex: string;
  startPct: number;
  endPct: number;
}

export interface VoiceState {
  enabled: boolean;
  micMuted: boolean;
  partnerSpeaking: boolean;
  localSpeaking: boolean;
  proximityClarityPct: number;
  error: string | null;
}

export interface HudTelemetry {
  integrity: number;
  crackStage: 0 | 1 | 2 | 3;
  stressRatio: number;
  progressPct: number;
  elapsedSec: number;
  warningText: string | null;
  weather: WeatherStatus;
  activeWeatherEvent: RandomWeatherEvent | null;
  hasGhost: boolean;
  ghostProgressPct: number;
  ghostDeltaSec: number | null; // positive = ahead of ghost, negative = behind ghost
  cinematicMode: boolean;
  cinematicActive: boolean;
  currentBiomeName: string;
  currentLevel: number;
  totalLevels: number;
  levelName: string;
  levelNotice: string | null;
  craftOrbs: number;
  totalCraftOrbs: number;
  isBracing: boolean;
  lastSyncJumpSec: number;
  checkpointsReached: number;
  totalCheckpoints: number;
  checkpointNotice: string | null;
  canHighFive: boolean;
  proximityDist: number;
  inProximityRange: boolean;
  proximityRewardReady: boolean;
  coordinationBoostSec: number;
  proximityEmoteCount: number;
  p1Expression: ExpressionState;
  p2Expression: ExpressionState;
  p1Hanging: boolean;
  p2Hanging: boolean;
  playerCount: number;
  hangingSlot: PlayerSlot | null;
  hangingSlots: PlayerSlot[];
  rescueProgress: number;
  isResistingEdge?: boolean;
  pivotDragTension?: number;
  wobbleIntensity?: number;
  cargoModifier: CargoModifierId;
  comboMultiplier: number;
  comboMax: number;
  comboProgress: number;
  weatherComboActive: boolean;
  fps: number;
  activeQuality: 'low' | 'medium' | 'high';
  pingMs: number;
  partnerConnected: boolean;
  outcome: MatchOutcome;
  maxStressPeak: number;
  syncJumps: number;
  integrityHistory: IntegritySample[];
  routeSegments: RouteSegmentStat[];
}

export interface RoomMember {
  playerId: string;
  slot: PlayerSlot;
  avatar: AvatarConfig;
  ready: boolean;
  connected: boolean;
}

export interface RoomInfo {
  code: string;
  seed: number;
  routeId: RouteThemeId;
  cargoType: CargoType;
  cargoSkin?: CargoSkinId;
  cargoModifier?: CargoModifierId;
  status: 'waiting' | 'countdown' | 'playing' | 'finished';
  members: RoomMember[];
  hostPlayerId: string;
}

export interface PingEvent {
  fromSlot: PlayerSlot;
  type: PingType;
  label: string;
  timestamp: number;
}

export interface ChatMessageEvent {
  id: string;
  fromSlot: PlayerSlot;
  senderName: string;
  text: string;
  timestamp: number;
  scope?: 'room' | 'game';
}
