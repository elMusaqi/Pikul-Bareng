import type { CargoSkinId, PlayerEmojiId, PlayerProfileData, ProximityEmoteId, VictoryEmoteId } from '../types/game';

export interface CargoSkinDef {
  id: CargoSkinId;
  name: string;
  subtitle: string;
  milestoneLabel: string;
  swatchHex: string;
  accentHex: string;
  isUnlockedByStats: (stats: PlayerProfileData) => boolean;
}

export const CARGO_SKINS: CargoSkinDef[] = [
  {
    id: 'classic',
    name: 'Kargo Standar',
    subtitle: 'Bingkai industri baja & kayu standar pengiriman',
    milestoneLabel: 'Tersedia sejak awal',
    swatchHex: '#64748b',
    accentHex: '#f59e0b',
    isUnlockedByStats: () => true,
  },
  {
    id: 'gold_plate',
    name: 'Lapisan Emas Murni',
    subtitle: 'Bingkai emas sepuhan mengilap dengan kilau studio',
    milestoneLabel: 'Selesaikan 1 rute dengan Integritas ≥ 80%',
    swatchHex: '#f59e0b',
    accentHex: '#fef08a',
    isUnlockedByStats: (s) => s.completedRuns >= 1 && s.bestIntegrity >= 80,
  },
  {
    id: 'festive_gift',
    name: 'Kotak Pesta & Pita',
    subtitle: 'Balutan kado perayaan warna meriah dengan pita emas',
    milestoneLabel: 'Capai total ≥ 5 Lompat Sinkron atau 2 rute selesai',
    swatchHex: '#e11d48',
    accentHex: '#34d399',
    isUnlockedByStats: (s) => s.totalSyncJumps >= 5 || s.completedRuns >= 2,
  },
  {
    id: 'crystal_prism',
    name: 'Prisma Kristal Aurora',
    subtitle: 'Kilau kaca prismatik biru-violet tahan pantulan',
    milestoneLabel: 'Selesaikan rute dengan Integritas ≥ 90%',
    swatchHex: '#38bdf8',
    accentHex: '#a78bfa',
    isUnlockedByStats: (s) => s.completedRuns >= 1 && s.bestIntegrity >= 90,
  },
  {
    id: 'rune_forged',
    name: 'Ukiran Rune Magis',
    subtitle: 'Sabuk bercahaya energi rune kuno di sepanjang muatan',
    milestoneLabel: 'Selesaikan minimal 3 ekspedisi rute',
    swatchHex: '#14b8a6',
    accentHex: '#5eead4',
    isUnlockedByStats: (s) => s.completedRuns >= 3,
  },
  {
    id: 'royal_mahogany',
    name: 'Mahoni Kerajaan',
    subtitle: 'Finishing kayu mahoni gelap dengan sudut kuningan mewah',
    milestoneLabel: 'Raih Skor Gabungan ≥ 2.800 poin',
    swatchHex: '#7c2d12',
    accentHex: '#fbbf24',
    isUnlockedByStats: (s) => s.bestScore >= 2800,
  },
];

export const CARGO_SKIN_MAP: Record<CargoSkinId, CargoSkinDef> = Object.fromEntries(
  CARGO_SKINS.map((s) => [s.id, s]),
) as Record<CargoSkinId, CargoSkinDef>;

export interface VictoryEmoteDef {
  id: VictoryEmoteId;
  label: string;
  shortDesc: string;
  accentHex: string;
}

export const VICTORY_EMOTES: VictoryEmoteDef[] = [
  { id: 'spin_joy', label: 'Putar Gembira', shortDesc: 'Putaran 360° juara', accentHex: '#fbbf24' },
  { id: 'wave_cheer', label: 'Lambaian Juara', shortDesc: 'Sorak & lambaian ceria', accentHex: '#38bdf8' },
  { id: 'dab_pose', label: 'Pose Dab', shortDesc: 'Gaya dab selebrasi', accentHex: '#f43f5e' },
  { id: 'jump_disco', label: 'Dansa Disko', shortDesc: 'Goyang disko ritmis', accentHex: '#a855f7' },
  { id: 'bow_hero', label: 'Hormat Kurir', shortDesc: 'Hormat kemenangan', accentHex: '#10b981' },
];

export interface ProximityEmoteDef {
  id: ProximityEmoteId;
  label: string;
  shortLabel: string;
  shortDesc: string;
  accentHex: string;
  radialAngleDeg?: number;
}

export const RADIAL_PROXIMITY_EMOTES: ProximityEmoteDef[] = [
  {
    id: 'high_five',
    label: 'High-Five!',
    shortLabel: 'High-Five',
    shortDesc: 'Tepuk kompak! +3.5% Utuh & Stabil',
    accentHex: '#fbbf24',
    radialAngleDeg: -90,
  },
  {
    id: 'pat_back',
    label: 'Tepuk Bahu',
    shortLabel: 'Pat Back',
    shortDesc: 'Tenangkan goyangan! +4% Utuh & Redam Ayun',
    accentHex: '#34d399',
    radialAngleDeg: -150,
  },
  {
    id: 'panic_flail',
    label: 'Panik Kocak!',
    shortLabel: 'Panic Flail',
    shortDesc: 'Goyang panik sinkron +2% Utuh & Sinergi',
    accentHex: '#fb7185',
    radialAngleDeg: -30,
  },
];

export const PROXIMITY_EMOTES: ProximityEmoteDef[] = [
  ...RADIAL_PROXIMITY_EMOTES,
  {
    id: 'chest_bump',
    label: 'Adu Bahu!',
    shortLabel: 'Bahu',
    shortDesc: 'Lompat kompak (+4% Utuh & Stabil)',
    accentHex: '#fbbf24',
  },
  {
    id: 'sync_salute',
    label: 'Hormat Kompak',
    shortLabel: 'Hormat',
    shortDesc: 'Siap hadapi rintangan bersama',
    accentHex: '#38bdf8',
  },
  {
    id: 'spin_hug',
    label: 'Putar Sinergi',
    shortLabel: 'Putar',
    shortDesc: 'Putaran ritmis penyemangat tim',
    accentHex: '#a855f7',
  },
  {
    id: 'power_flex',
    label: 'Gaya Tangguh',
    shortLabel: 'Tangguh',
    shortDesc: 'Pose fokus angkat kargo berat',
    accentHex: '#10b981',
  },
];

export interface PlayerEmojiDef {
  id: PlayerEmojiId;
  emoji: string;
  label: string;
  bubbleText: string;
  accentHex: string;
}

export const PLAYER_EMOJIS: PlayerEmojiDef[] = [
  { id: 'wave', emoji: '👋', label: 'Sapa', bubbleText: 'HALO! 👋', accentHex: '#38bdf8' },
  { id: 'thumbs', emoji: '👍', label: 'Mantap', bubbleText: 'MANTAP! 👍', accentHex: '#10b981' },
  { id: 'fire', emoji: '🔥', label: 'Gas!', bubbleText: 'GAS POLL! 🔥', accentHex: '#f59e0b' },
  { id: 'laugh', emoji: '😂', label: 'Ngakak', bubbleText: 'WKWK! 😂', accentHex: '#ec4899' },
  { id: 'panic', emoji: '😱', label: 'Tolong!', bubbleText: 'AWAS!! 😱', accentHex: '#ef4444' },
  { id: 'dance', emoji: '💃', label: 'Joget', bubbleText: 'JOGET! 💃', accentHex: '#a855f7' },
];

export function evaluateUnlockedSkins(profile: PlayerProfileData): CargoSkinId[] {
  const set = new Set<CargoSkinId>(profile.unlockedSkins || ['classic']);
  set.add('classic');
  for (const skin of CARGO_SKINS) {
    if (skin.isUnlockedByStats(profile)) {
      set.add(skin.id);
    }
  }
  return CARGO_SKINS.map((s) => s.id).filter((id) => set.has(id));
}
