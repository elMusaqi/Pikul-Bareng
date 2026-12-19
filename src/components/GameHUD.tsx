import { useEffect, useRef, useState } from 'react';
import {
  Pause,
  Play,
  Volume2,
  VolumeX,
  Shield,
  ArrowUp,
  LogOut,
  MessageSquare,
  X,
  Vibrate,
  Sun,
  Wind,
  CloudRain,
  Snowflake,
  CloudLightning,
  Ghost,
  Camera,
  RotateCcw,
  RotateCw,
  ZoomIn,
  ZoomOut,
  Clapperboard,
  ScrollText,
  Flag,
  CheckCircle2,
  Gift,
  TrendingUp,
  Clock,
  Smile,
  Mic,
  MicOff,
  AlertTriangle,
  ChevronDown,
  Radio,
  LifeBuoy,
  Send,
  Users,
  Zap,
} from 'lucide-react';
import type {
  CameraPreset,
  ChatMessageEvent,
  DailyChallengeConfig,
  DailyMissionProgress,
  HudTelemetry,
  PingType,
  PlayerEmojiId,
  ProximityEmoteId,
  QualityTier,
  RandomWeatherEvent,
  VoiceState,
  WeatherStage,
} from '../types/game';
import { PING_OPTIONS, PRESET_CHAT_MESSAGES } from '../data/routes';
import { PLAYER_EMOJIS, RADIAL_PROXIMITY_EMOTES } from '../data/skins';

interface GameHUDProps {
  telemetry: HudTelemetry;
  isCoop: boolean;
  muted: boolean;
  hapticsEnabled: boolean;
  qualityTier: QualityTier;
  chatMessages: ChatMessageEvent[];
  dailyChallenge: DailyChallengeConfig;
  dailyProgress: DailyMissionProgress;
  isDailyRun: boolean;
  voiceState: VoiceState;
  onToggleMute: () => void;
  onToggleHaptics: () => void;
  onToggleVoice: () => void;
  onToggleVoiceMute: () => void;
  onChangeQuality: (tier: QualityTier) => void;
  onTogglePause: (paused: boolean) => void;
  onExit: () => void;
  onTouchMove: (x: number, z: number) => void;
  onJumpPress: () => void;
  onJumpRelease: () => void;
  onBraceChange: (bracing: boolean) => void;
  onCameraDrag: (dx: number, dy: number) => void;
  onCameraPreset: (preset: CameraPreset) => void;
  onCameraNudge: (yawDeltaRad: number, pitchDeltaRad: number) => void;
  onCameraZoom: (delta: number) => void;
  onToggleCinematic: () => void;
  onClaimDailyReward: () => void;
  onSendPing: (type: PingType) => void;
  onSendChat: (text: string) => void;
  onTriggerPlayerEmoji: (emojiId: PlayerEmojiId) => void;
  onTriggerProximityEmote: (emoteId: ProximityEmoteId) => void;
}

const CAMERA_PRESETS: { id: CameraPreset; label: string }[] = [
  { id: 'follow', label: 'Belakang' },
  { id: 'side', label: 'Samping' },
  { id: 'top', label: 'Atas' },
  { id: 'front', label: 'Depan' },
];

type ActiveDrawer = 'none' | 'camera' | 'comms' | 'mission';

function WeatherIcon({ stage }: { stage: WeatherStage }) {
  if (stage === 'windy') return <Wind className="w-3.5 h-3.5 text-amber-300" />;
  if (stage === 'rainy') return <CloudRain className="w-3.5 h-3.5 text-sky-300" />;
  if (stage === 'snowy') return <Snowflake className="w-3.5 h-3.5 text-cyan-200" />;
  if (stage === 'storm') return <CloudLightning className="w-3.5 h-3.5 text-violet-300" />;
  return <Sun className="w-3.5 h-3.5 text-amber-300" />;
}

function SlimWeatherChip({ ev }: { ev: RandomWeatherEvent }) {
  const isTelegraph = ev.phase === 'telegraph';
  const ratio = Math.max(0, Math.min(1, ev.remainingSec / Math.max(0.5, ev.durationSec)));
  const dirLabel =
    ev.windDir === 'left'
      ? 'Angin Kiri'
      : ev.windDir === 'right'
        ? 'Angin Kanan'
        : ev.windDir === 'swirl'
          ? 'Pusaran'
          : 'Kabut';

  return (
    <div
      className={`max-w-[260px] px-2.5 py-1 rounded-lg border-2 shadow text-[11px] pointer-events-none ${
        isTelegraph
          ? 'bg-amber-950 border-amber-400 text-amber-100'
          : 'bg-slate-950 border-sky-400 text-white'
      }`}
    >
      <div className="flex items-center justify-between gap-2 font-bold">
        <span className="flex items-center gap-1 truncate">
          <AlertTriangle className={`w-3 h-3 shrink-0 ${isTelegraph ? 'text-amber-300' : 'text-sky-300'}`} />
          <span className="truncate">{isTelegraph ? `Siaga: ${ev.title}` : `${dirLabel} · ${ev.title}`}</span>
        </span>
        <span className="font-mono-num text-amber-300 shrink-0">{ev.remainingSec.toFixed(0)}s</span>
      </div>
      <div className="w-full h-0.5 rounded-full bg-slate-800 mt-1 overflow-hidden">
        <div
          className={isTelegraph ? 'h-full bg-amber-400' : 'h-full bg-sky-400'}
          style={{ width: `${Math.round(ratio * 100)}%` }}
        />
      </div>
    </div>
  );
}

export function GameHUD({
  telemetry,
  isCoop,
  muted,
  hapticsEnabled,
  qualityTier,
  chatMessages,
  dailyChallenge,
  dailyProgress,
  isDailyRun,
  voiceState,
  onToggleMute,
  onToggleHaptics,
  onToggleVoice,
  onToggleVoiceMute,
  onChangeQuality,
  onTogglePause,
  onExit,
  onTouchMove,
  onJumpPress,
  onJumpRelease,
  onBraceChange,
  onCameraDrag,
  onCameraPreset,
  onCameraNudge,
  onCameraZoom,
  onToggleCinematic,
  onClaimDailyReward,
  onSendPing,
  onSendChat,
  onTriggerPlayerEmoji,
  onTriggerProximityEmote,
}: GameHUDProps) {
  const [paused, setPaused] = useState(false);
  const [drawer, setDrawer] = useState<ActiveDrawer>('none');
  const [hudExpanded, setHudExpanded] = useState(false);
  const [emojiMenuOpen, setEmojiMenuOpen] = useState(false);
  const [radialWheelOpen, setRadialWheelOpen] = useState(false);
  const [customChatInput, setCustomChatInput] = useState('');
  const [camPresetIdx, setCamPresetIdx] = useState(0);
  const [stickUi, setStickUi] = useState<{
    active: boolean;
    originX: number;
    originY: number;
    dx: number;
    dy: number;
  }>({ active: false, originX: 0, originY: 0, dx: 0, dy: 0 });

  const stickPointerId = useRef<number | null>(null);
  const stickOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const camDragRef = useRef<{ pointerId: number | null; lastX: number; lastY: number }>({
    pointerId: null,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    const resetStick = () => {
      if (stickPointerId.current !== null) {
        stickPointerId.current = null;
        setStickUi({ active: false, originX: 0, originY: 0, dx: 0, dy: 0 });
        onTouchMove(0, 0);
      }
    };
    window.addEventListener('blur', resetStick);
    return () => window.removeEventListener('blur', resetStick);
  }, [onTouchMove]);

  const maxRadius = 46;
  const activePreset = CAMERA_PRESETS[camPresetIdx];

  const ghostDelta = telemetry.ghostDeltaSec;
  const ghostAhead = ghostDelta !== null && ghostDelta >= 0.05;
  const ghostBehind = ghostDelta !== null && ghostDelta <= -0.05;
  const ghostDeltaText =
    ghostDelta === null
      ? 'Sinkron'
      : ghostAhead
        ? `+${ghostDelta.toFixed(1)}s`
        : ghostBehind
          ? `${ghostDelta.toFixed(1)}s`
          : '0.0s';

  const liveIntegrity = isDailyRun ? telemetry.integrity : dailyProgress.bestIntegrity;
  const liveSyncJumps = isDailyRun ? telemetry.syncJumps : dailyProgress.bestSyncJumps;
  const integrityMet = liveIntegrity >= dailyChallenge.targetIntegrity;
  const syncJumpsMet = liveSyncJumps >= dailyChallenge.targetSyncJumps;
  const routeGoalMet = dailyProgress.completedRun || (isDailyRun && telemetry.outcome === 'victory');

  const integrityColor =
    telemetry.integrity > 60
      ? 'bg-emerald-400'
      : telemetry.integrity > 30
        ? 'bg-amber-400'
        : 'bg-rose-500';

  const hangingSlots =
    telemetry.hangingSlots && telemetry.hangingSlots.length > 0
      ? telemetry.hangingSlots
      : ([
          ...(telemetry.p1Hanging ? [1] : []),
          ...(telemetry.p2Hanging ? [2] : []),
        ] as number[]);
  const anyoneHanging = hangingSlots.length > 0;
  const hangingLabel =
    hangingSlots.length > 1
      ? hangingSlots.map((s) => `P${s}`).join(' & ')
      : hangingSlots.length === 1
        ? `Pemain ${hangingSlots[0]}`
        : 'Partner';
  const isCriticalTelemetry =
    telemetry.integrity < 40 ||
    telemetry.stressRatio > 0.72 ||
    Boolean(telemetry.activeWeatherEvent) ||
    anyoneHanging ||
    (isCoop && !telemetry.partnerConnected);
  const showSecondary = hudExpanded || isCriticalTelemetry;

  const toggleDrawer = (target: ActiveDrawer) => {
    setDrawer((cur) => (cur === target ? 'none' : target));
    setEmojiMenuOpen(false);
    setRadialWheelOpen(false);
  };

  useEffect(() => {
    if (!telemetry.inProximityRange || anyoneHanging) {
      setRadialWheelOpen(false);
    }
  }, [telemetry.inProximityRange, anyoneHanging]);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none overflow-hidden">
      {/* Subtle Cinematic Edge Bars */}
      {telemetry.cinematicActive && (
        <>
          <div className="fixed inset-x-0 top-0 h-1 bg-slate-950/95 z-10 pointer-events-none" />
          <div className="fixed inset-x-0 bottom-0 h-1 bg-slate-950/95 z-10 pointer-events-none" />
        </>
      )}

      {/* TOP BAR */}
      <div className="flex items-start justify-between px-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:px-3 pt-[max(0.5rem,env(safe-area-inset-top))] gap-1.5 sm:gap-2">
        {/* Top-Left Adaptive Minimalist Telemetry Deck */}
        <div className="flex flex-col gap-1 pointer-events-auto max-w-[54vw] sm:max-w-none">
          <div className="unity-hud-chip rounded-xl px-2 sm:px-3 py-1.5 text-white">
            <div className="flex items-center gap-2 text-[11px] sm:text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400 font-medium">Utuh</span>
                <div className="w-12 h-1.5 rounded-full bg-slate-800 overflow-hidden hidden sm:block">
                  <div
                    className={`h-full transition-all duration-150 ${integrityColor}`}
                    style={{ width: `${Math.max(0, Math.min(100, telemetry.integrity))}%` }}
                  />
                </div>
                <span
                  className={`font-mono-num font-bold ${
                    telemetry.integrity > 60
                      ? 'text-emerald-400'
                      : telemetry.integrity > 30
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                >
                  {telemetry.integrity}%
                </span>
              </div>

              <span className="text-slate-600">·</span>

              <span className="font-mono-num font-extrabold text-amber-300">
                Lv {telemetry.currentLevel}/{telemetry.totalLevels}
              </span>

              <span className="text-slate-600">·</span>

              <span className="font-mono-num font-bold text-sky-300">{telemetry.progressPct}%</span>

              <button
                type="button"
                onClick={() => setHudExpanded((v) => !v)}
                aria-label={showSecondary ? 'Ringkas HUD' : 'Detail HUD'}
                title={showSecondary ? 'Ringkas info' : 'Tampilkan detail'}
                className="flex items-center justify-center w-6 h-6 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer ml-0.5"
              >
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${hudExpanded ? 'rotate-180' : ''}`} />
              </button>
            </div>

            {/* Adaptive Secondary Row: revealed on expand or critical state */}
            {showSecondary && (
              <div className="flex items-center gap-2 mt-1 pt-1 border-t border-slate-700 text-[10px] flex-wrap text-slate-300">
                <span className="font-mono-num font-semibold text-slate-100">
                  {telemetry.elapsedSec.toFixed(0)}s
                </span>
                {telemetry.totalCraftOrbs > 0 && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className="font-mono-num text-emerald-300 font-semibold">
                      Orb {telemetry.craftOrbs}
                    </span>
                  </>
                )}
                {isCoop && !telemetry.partnerConnected && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className="font-bold text-amber-300">Partner Rejoin...</span>
                  </>
                )}
                <span className="text-slate-600">·</span>
                <span className="flex items-center gap-1 text-slate-200 truncate max-w-[140px]">
                  <WeatherIcon stage={telemetry.weather.stage} />
                  <span className="truncate">{telemetry.weather.label}</span>
                </span>
                {telemetry.hasGhost && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span
                      className={`flex items-center gap-1 font-mono-num font-bold ${
                        ghostAhead ? 'text-emerald-300' : ghostBehind ? 'text-rose-300' : 'text-sky-200'
                      }`}
                    >
                      <Ghost className="w-3 h-3" />
                      {ghostAhead ? <TrendingUp className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                      <span>{ghostDeltaText}</span>
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {(telemetry.weatherComboActive || telemetry.comboMultiplier > 1.01) && (
            <div className="unity-hud-chip rounded-xl px-2.5 py-1 text-white flex items-center gap-2 border-amber-400">
              <Zap
                className={`w-3.5 h-3.5 shrink-0 ${
                  telemetry.weatherComboActive ? 'text-amber-300' : 'text-sky-300'
                }`}
              />
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold">
                <span className="text-amber-300 font-mono-num">
                  Combo x{telemetry.comboMultiplier.toFixed(1)}
                </span>
                <span className="text-[10px] font-semibold text-sky-200 hidden sm:inline">
                  {telemetry.weatherComboActive ? 'Sinkron Cuaca' : 'Bertahan'}
                </span>
              </div>
              <div className="w-12 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all duration-150"
                  style={{ width: `${Math.round(Math.max(0, Math.min(1, telemetry.comboProgress)) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {chatMessages.length > 0 && (
            <div className="flex flex-col gap-1 max-w-[230px] pointer-events-none">
              {chatMessages.map((msg) => {
                const slotColor =
                  msg.fromSlot === 1
                    ? 'text-sky-300'
                    : msg.fromSlot === 2
                      ? 'text-rose-300'
                      : msg.fromSlot === 3
                        ? 'text-emerald-300'
                        : 'text-amber-300';
                return (
                  <div key={msg.id} className="unity-hud-chip px-2 py-1 rounded-lg text-[11px] text-white">
                    <span className={`font-bold mr-1 ${slotColor}`}>{msg.senderName}:</span>
                    <span className="text-slate-100">{msg.text}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Top-Right Single-Row Utility Strip */}
        <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto shrink-0">

          {isCoop && (
            <button
              type="button"
              onClick={() => {
                if (!voiceState.enabled) onToggleVoice();
                else onToggleVoiceMute();
              }}
              aria-label="Voice Proximity"
              title={
                !voiceState.enabled
                  ? 'Aktifkan Voice Chat Proximity'
                  : voiceState.micMuted
                    ? `Mikrofon Dibisukan · Kejernihan ${voiceState.proximityClarityPct}%`
                    : `Voice Aktif · Kejernihan ${voiceState.proximityClarityPct}%`
              }
              className={`flex items-center gap-1 min-h-[44px] px-2.5 rounded-xl border-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                voiceState.enabled && !voiceState.micMuted
                  ? 'bg-emerald-950 border-emerald-400 text-emerald-300'
                  : voiceState.enabled
                    ? 'bg-amber-950 border-amber-400 text-amber-300'
                    : 'unity-hud-chip text-slate-300 hover:text-white'
              }`}
            >
              {voiceState.enabled && !voiceState.micMuted ? (
                <Mic className="w-4 h-4 shrink-0" />
              ) : (
                <MicOff className="w-4 h-4 shrink-0" />
              )}
              {voiceState.enabled && (
                <span className="hidden sm:inline font-mono-num text-[11px]">
                  {voiceState.proximityClarityPct}%
                </span>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => toggleDrawer('camera')}
            aria-label="Sudut Pandang Kamera"
            className={`flex items-center gap-1 min-h-[40px] sm:min-h-[44px] px-2 sm:px-2.5 rounded-xl border-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              drawer === 'camera' || telemetry.cinematicActive
                ? 'bg-amber-400 text-slate-950 border-[#050812]'
                : 'unity-hud-chip text-white hover:border-amber-400'
            }`}
          >
            <Camera className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{activePreset.label}</span>
            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
          </button>

          <button
            type="button"
            onClick={() => toggleDrawer('comms')}
            aria-label="Ping & Chat Cepat"
            className={`flex items-center gap-1 min-h-[40px] sm:min-h-[44px] px-2 sm:px-2.5 rounded-xl border-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              drawer === 'comms'
                ? 'bg-sky-400 text-slate-950 border-[#050812]'
                : 'unity-hud-chip text-white hover:border-sky-400'
            }`}
          >
            <Radio className="w-4 h-4 shrink-0" />
            <span className="hidden md:inline">Komms</span>
          </button>

          <button
            type="button"
            onClick={() => toggleDrawer('mission')}
            aria-label="Log Misi Harian"
            className={`flex items-center gap-1 min-h-[40px] sm:min-h-[44px] px-2 sm:px-2.5 rounded-xl border-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              drawer === 'mission'
                ? 'bg-emerald-400 text-slate-950 border-[#050812]'
                : dailyProgress.rewardStatus === 'unlocked'
                  ? 'bg-emerald-900 text-emerald-200 border-emerald-400'
                  : 'unity-hud-chip text-white hover:border-emerald-400'
            }`}
          >
            <ScrollText className="w-4 h-4 shrink-0" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Nyalakan suara' : 'Matikan suara'}
            className="flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-xl unity-hud-chip text-white cursor-pointer shrink-0"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !paused;
              setPaused(next);
              onTogglePause(next);
            }}
            aria-label="Jeda"
            className="flex items-center justify-center w-10 h-10 sm:w-11 sm:h-11 rounded-xl unity-hud-chip text-white cursor-pointer shrink-0"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Slim Non-Blocking Top Alert Ribbon & Animated Coop Rescue Gauge */}
      <div className="flex flex-col items-center gap-1.5 mt-1.5 px-3 pointer-events-none">
        {anyoneHanging && (
          <div className="w-full max-w-xs px-3.5 py-2 rounded-xl bg-rose-950 border-2 border-rose-400 text-white shadow-xl">
            <div className="flex items-center justify-between gap-2 text-xs font-extrabold mb-1">
              <span className="flex items-center gap-1.5 text-amber-300">
                <LifeBuoy className="w-4 h-4 shrink-0" />
                <span>{hangingLabel} Bergantung!</span>
              </span>
              <span className="font-mono-num text-emerald-300">{telemetry.rescueProgress}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-900 border border-slate-700 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-100 ease-out"
                style={{ width: `${Math.max(4, Math.min(100, telemetry.rescueProgress))}%` }}
              />
            </div>
            <div className="text-[10px] text-rose-100 mt-1 text-center font-medium">
              Gerakkan Arah / Tahan [Shift] / Lompat untuk Tarik &amp; Naik!
            </div>
          </div>
        )}

        {!anyoneHanging && telemetry.activeWeatherEvent && (
          <SlimWeatherChip ev={telemetry.activeWeatherEvent} />
        )}

        {!anyoneHanging && telemetry.warningText && (
          <div className="max-w-[280px] truncate bg-rose-700 border border-rose-400 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-lg shadow">
            {telemetry.warningText}
          </div>
        )}

        {!anyoneHanging && !telemetry.warningText && (telemetry.levelNotice || telemetry.checkpointNotice) && (
          <div className="max-w-[300px] truncate flex items-center gap-1.5 bg-emerald-700 border border-emerald-400 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-lg shadow">
            <Flag className="w-3 h-3 shrink-0" />
            <span className="truncate">{telemetry.levelNotice || telemetry.checkpointNotice}</span>
          </div>
        )}

        {!anyoneHanging &&
          !telemetry.activeWeatherEvent &&
          !telemetry.warningText &&
          !telemetry.levelNotice &&
          !telemetry.checkpointNotice &&
          telemetry.weather.alertText && (
            <div className="max-w-[280px] truncate flex items-center gap-1.5 bg-amber-400 border border-[#050812] text-slate-950 text-[11px] font-bold px-2.5 py-0.5 rounded-lg shadow">
              <WeatherIcon stage={telemetry.weather.stage} />
              <span className="truncate">{telemetry.weather.alertText}</span>
            </div>
          )}
      </div>

      {/* Camera Drawer */}
      {drawer === 'camera' && (
        <div className="fixed right-[max(0.5rem,env(safe-area-inset-right))] top-[calc(max(0.5rem,env(safe-area-inset-top))+3.15rem)] z-30 w-72 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-4.5rem)] overflow-y-auto unity-panel rounded-2xl p-3.5 pointer-events-auto text-white space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <Camera className="w-4 h-4" />
              <span>Kontrol Sudut Kamera</span>
            </div>
            <button
              type="button"
              onClick={() => setDrawer('none')}
              aria-label="Tutup panel kamera"
              className="flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {CAMERA_PRESETS.map((preset, idx) => {
              const active = camPresetIdx === idx;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setCamPresetIdx(idx);
                    onCameraPreset(preset.id);
                  }}
                  className={`min-h-[38px] rounded-xl text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                    active ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => onCameraNudge(0.45, 0)}
              className="flex items-center justify-center gap-1 min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Kiri</span>
            </button>
            <button
              type="button"
              onClick={() => onCameraNudge(-0.45, 0)}
              className="flex items-center justify-center gap-1 min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Kanan</span>
            </button>
            <button
              type="button"
              onClick={() => onCameraZoom(-0.14)}
              aria-label="Perdekat kamera"
              className="flex items-center justify-center min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onCameraZoom(0.14)}
              aria-label="Perjauh kamera"
              className="flex items-center justify-center min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleCinematic}
            className={`w-full flex items-center justify-between min-h-[42px] px-3 rounded-xl text-xs font-bold border cursor-pointer transition-colors ${
              telemetry.cinematicActive
                ? 'bg-rose-500 text-white border-rose-400'
                : telemetry.cinematicMode
                  ? 'bg-amber-400 text-slate-950 border-amber-300'
                  : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
            }`}
          >
            <span className="flex items-center gap-2">
              <Clapperboard className="w-4 h-4" />
              <span>Mode Sinematik</span>
            </span>
            <span>{telemetry.cinematicMode ? 'ON' : 'OFF'}</span>
          </button>
        </div>
      )}

      {/* Comms Drawer */}
      {drawer === 'comms' && (
        <div className="fixed right-[max(0.5rem,env(safe-area-inset-right))] top-[calc(max(0.5rem,env(safe-area-inset-top))+3.15rem)] z-30 w-72 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-4.5rem)] overflow-y-auto unity-panel rounded-2xl p-3.5 pointer-events-auto text-white space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-sky-300">
              <MessageSquare className="w-4 h-4" />
              <span>Komunikasi Tim Cepat</span>
            </div>
            <button
              type="button"
              onClick={() => setDrawer('none')}
              aria-label="Tutup komunikasi"
              className="flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Ping Sinyal 3D</div>
            <div className="grid grid-cols-2 gap-1.5">
              {PING_OPTIONS.map((p) => (
                <button
                  key={p.type}
                  type="button"
                  onClick={() => {
                    onSendPing(p.type);
                    setDrawer('none');
                  }}
                  style={{ borderColor: p.color }}
                  className="min-h-[40px] px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold border cursor-pointer"
                >
                  {p.short}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-200 mb-1.5">Pesan Instan</div>
            <div className="flex flex-col gap-1.5 max-h-36 overflow-y-auto">
              {PRESET_CHAT_MESSAGES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSendChat(item.text);
                    setDrawer('none');
                  }}
                  className="text-left min-h-[36px] px-3 py-1.5 rounded-xl bg-[#10204b] hover:bg-[#19306b] border border-[#3b66bf] text-xs font-medium text-slate-100 cursor-pointer"
                >
                  {item.text}
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = customChatInput.trim();
              if (!trimmed) return;
              onSendChat(trimmed);
              setCustomChatInput('');
              setDrawer('none');
            }}
            className="flex gap-1.5 pt-1 border-t border-[#3b66bf]"
          >
            <input
              type="text"
              maxLength={140}
              placeholder="Ketik pesan ke tim..."
              value={customChatInput}
              onChange={(e) => setCustomChatInput(e.target.value)}
              className="flex-1 min-w-0 min-h-[38px] px-2.5 rounded-xl bg-[#0e1f4c] border border-[#60a5fa] text-xs text-white placeholder:text-sky-300/60 focus:outline-none focus:border-amber-300"
            />
            <button
              type="submit"
              disabled={!customChatInput.trim()}
              aria-label="Kirim pesan tim"
              className="flex items-center justify-center min-h-[38px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 border border-[#080d1e] cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Daily Mission Log Drawer */}
      {drawer === 'mission' && (
        <div className="fixed right-[max(0.5rem,env(safe-area-inset-right))] top-[calc(max(0.5rem,env(safe-area-inset-top))+3.15rem)] z-30 w-72 sm:w-80 max-w-[calc(100vw-1rem)] max-h-[calc(100dvh-4.5rem)] overflow-y-auto unity-panel rounded-2xl p-3.5 pointer-events-auto text-white">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-300">
                <ScrollText className="w-4 h-4" />
                <span>Log Misi Harian</span>
              </div>
              <div className="text-[11px] font-mono-num text-slate-400">{dailyChallenge.dateKey}</div>
            </div>
            <button
              type="button"
              onClick={() => setDrawer('none')}
              aria-label="Tutup log misi harian"
              className="flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-2.5 rounded-xl unity-subpanel mb-2.5">
            <div className="text-[11px] text-slate-400">Target Tantangan Hari Ini</div>
            <div className="text-xs font-bold text-amber-300">
              {dailyChallenge.routeName} · {dailyChallenge.cargoName}
            </div>
          </div>

          <div className="space-y-1.5 mb-3 text-xs">
            <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl unity-subpanel">
              <span className="text-slate-200">Progres 6 Level</span>
              <span className={`font-mono-num font-bold ${routeGoalMet ? 'text-emerald-400' : 'text-amber-300'}`}>
                {routeGoalMet ? 'Tercapai ✓' : `Lv ${telemetry.currentLevel}/6 · ${telemetry.progressPct}%`}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl unity-subpanel">
              <span className="text-slate-200">Integritas &ge; {dailyChallenge.targetIntegrity}%</span>
              <span className={`font-mono-num font-bold ${integrityMet ? 'text-emerald-400' : 'text-slate-300'}`}>
                {liveIntegrity}% {integrityMet ? '✓' : ''}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl unity-subpanel">
              <span className="text-slate-200">Lompat Sinkron &ge; {dailyChallenge.targetSyncJumps}x</span>
              <span className={`font-mono-num font-bold ${syncJumpsMet ? 'text-emerald-400' : 'text-slate-300'}`}>
                {liveSyncJumps}x {syncJumpsMet ? '✓' : ''}
              </span>
            </div>
          </div>

          <div className="p-2.5 rounded-xl unity-subpanel">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
                <Gift className="w-3.5 h-3.5" />
                <span>Hadiah Hari Ini</span>
              </span>
              <span className="text-[10px] font-extrabold uppercase text-slate-300">
                {dailyProgress.rewardStatus === 'claimed'
                  ? 'Terklaim ✓'
                  : dailyProgress.rewardStatus === 'unlocked'
                    ? 'Siap Diklaim'
                    : 'Dalam Progres'}
              </span>
            </div>
            <div className="text-[11px] text-slate-200 mb-2">{dailyChallenge.rewardTitle}</div>
            {dailyProgress.rewardStatus === 'unlocked' && (
              <button
                type="button"
                onClick={onClaimDailyReward}
                className="w-full min-h-[40px] rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-extrabold cursor-pointer"
              >
                Klaim Hadiah
              </button>
            )}
            {dailyProgress.rewardStatus === 'claimed' && (
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Hadiah harian aktif.</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Left Thumbstick Zone */}
      <div
        className="fixed left-0 bottom-0 z-20 w-[40vw] max-w-[260px] h-[46dvh] pointer-events-auto touch-none"
        onPointerDown={(e) => {
          if (stickPointerId.current !== null) return;
          stickPointerId.current = e.pointerId;
          stickOriginRef.current = { x: e.clientX, y: e.clientY };
          try {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          } catch {
            // Fallback gracefully if capture is declined
          }
          setStickUi({ active: true, originX: e.clientX, originY: e.clientY, dx: 0, dy: 0 });
          onTouchMove(0, 0);
        }}
        onPointerMove={(e) => {
          if (stickPointerId.current !== e.pointerId) return;
          const rawDx = e.clientX - stickOriginRef.current.x;
          const rawDy = e.clientY - stickOriginRef.current.y;
          const dist = Math.hypot(rawDx, rawDy);
          const clamped = Math.min(dist, maxRadius);
          const angle = Math.atan2(rawDy, rawDx);
          const dx = dist > 0.001 ? Math.cos(angle) * clamped : 0;
          const dy = dist > 0.001 ? Math.sin(angle) * clamped : 0;
          setStickUi((s) => ({ ...s, dx, dy }));
          const normX = dx / maxRadius;
          const normZ = dy / maxRadius;
          onTouchMove(Math.abs(normX) < 0.12 ? 0 : normX, Math.abs(normZ) < 0.12 ? 0 : normZ);
        }}
        onPointerUp={(e) => {
          if (stickPointerId.current !== e.pointerId) return;
          stickPointerId.current = null;
          setStickUi({ active: false, originX: 0, originY: 0, dx: 0, dy: 0 });
          onTouchMove(0, 0);
        }}
        onPointerCancel={(e) => {
          if (stickPointerId.current !== e.pointerId) return;
          stickPointerId.current = null;
          setStickUi({ active: false, originX: 0, originY: 0, dx: 0, dy: 0 });
          onTouchMove(0, 0);
        }}
        onLostPointerCapture={(e) => {
          if (stickPointerId.current !== e.pointerId) return;
          stickPointerId.current = null;
          setStickUi({ active: false, originX: 0, originY: 0, dx: 0, dy: 0 });
          onTouchMove(0, 0);
        }}
      >
        {!stickUi.active && (
          <div className="absolute left-[max(0.75rem,env(safe-area-inset-left))] bottom-[max(0.75rem,env(safe-area-inset-bottom))] sm:left-5 sm:bottom-5 w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 border-[#050812] outline outline-2 outline-slate-600 bg-[#0e162e] flex items-center justify-center shadow-[0_4px_0_#040711]">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-slate-200 border-2 border-[#050812]" />
          </div>
        )}
        {stickUi.active && (
          <div
            style={{ transform: `translate3d(${stickUi.originX - 52}px, ${stickUi.originY - 52}px, 0)` }}
            className="fixed top-0 left-0 w-[104px] h-[104px] rounded-full border-2 border-amber-400 bg-[#0e162e] flex items-center justify-center pointer-events-none shadow-lg"
          >
            <div
              style={{ transform: `translate3d(${stickUi.dx}px, ${stickUi.dy}px, 0)` }}
              className="w-11 h-11 rounded-full bg-amber-400 border-2 border-[#050812] shadow-lg"
            />
          </div>
        )}
      </div>

      {/* Camera Orbit Drag Zone */}
      <div
        className="fixed right-0 top-14 w-[48vw] h-[44dvh] pointer-events-auto touch-none"
        onPointerDown={(e) => {
          camDragRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (camDragRef.current.pointerId !== e.pointerId) return;
          const dx = e.clientX - camDragRef.current.lastX;
          const dy = e.clientY - camDragRef.current.lastY;
          camDragRef.current.lastX = e.clientX;
          camDragRef.current.lastY = e.clientY;
          onCameraDrag(dx, dy);
        }}
        onPointerUp={(e) => {
          if (camDragRef.current.pointerId === e.pointerId) {
            camDragRef.current.pointerId = null;
          }
        }}
      />

      {/* Bottom-Right Action Cluster: Player 2D Anime Stickers + Tahan + Lompat */}
      <div className="fixed right-[max(0.65rem,env(safe-area-inset-right))] bottom-[max(0.65rem,env(safe-area-inset-bottom))] sm:right-4 sm:bottom-4 z-20 flex flex-col items-end gap-2 pointer-events-auto">
        {emojiMenuOpen && (
          <div className="unity-panel rounded-2xl p-2 max-w-[90vw] max-h-[46dvh] overflow-y-auto space-y-1.5">
            <div className="flex items-center justify-between px-1 text-[10px] font-extrabold text-amber-300 uppercase tracking-wider">
              <span>Stiker Reaksi 2D</span>
              <span className="text-sky-200 font-mono-num">Tombol 1–6</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {PLAYER_EMOJIS.map((em, idx) => (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => {
                    onTriggerPlayerEmoji(em.id);
                    setEmojiMenuOpen(false);
                  }}
                  style={{ borderColor: em.accentHex }}
                  className="flex items-center justify-between gap-1.5 min-h-[38px] sm:min-h-[42px] px-2 sm:px-2.5 rounded-xl border-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                >
                  <span className="flex items-center gap-1">
                    <span>{em.emoji}</span>
                    <span>{em.label}</span>
                  </span>
                  <span className="text-[10px] font-mono-num text-slate-400">{idx + 1}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-end gap-1.5 sm:gap-2.5">
          {/* Radial Proximity Emote Wheel Trigger (visible when partners are close) */}
          {telemetry.inProximityRange && !anyoneHanging && (
            <div className="relative flex items-center justify-center">
              {radialWheelOpen && (
                <div className="pointer-events-none absolute inset-0 z-30">
                  {RADIAL_PROXIMITY_EMOTES.map((em, idx) => {
                    const deg = em.radialAngleDeg ?? (-148 + idx * 52);
                    const rad = (deg * Math.PI) / 180;
                    const radius = 78;
                    const dx = Math.round(Math.cos(rad) * radius);
                    const dy = Math.round(Math.sin(rad) * radius);
                    return (
                      <button
                        key={em.id}
                        type="button"
                        title={em.shortDesc}
                        onClick={() => {
                          onTriggerProximityEmote(em.id);
                          setRadialWheelOpen(false);
                        }}
                        style={{
                          transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`,
                          borderColor: em.accentHex,
                        }}
                        className="pointer-events-auto absolute left-1/2 top-1/2 flex flex-col items-center justify-center min-w-[68px] px-2 py-1.5 rounded-2xl bg-[#0e1f4c] hover:bg-[#19357c] text-white border-2 shadow-[0_4px_0_#040711] cursor-pointer whitespace-nowrap"
                      >
                        <span className="text-[11px] font-extrabold leading-tight">{em.shortLabel}</span>
                        <span className="text-[9px] text-emerald-300 font-bold leading-tight">
                          {telemetry.proximityRewardReady ? '+Utuh' : 'Aksi'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setRadialWheelOpen((v) => !v);
                  setEmojiMenuOpen(false);
                }}
                title="Roda Emote Ko-op Dekat (High-Five / Tepuk Bahu / Panik)"
                className={`flex flex-col items-center justify-center w-12 h-12 sm:w-[60px] sm:h-[60px] rounded-full font-extrabold border-2 border-[#050812] transition-transform active:translate-y-0.5 cursor-pointer ${
                  radialWheelOpen
                    ? 'bg-emerald-400 text-slate-950 shadow-[inset_0_2px_0_rgba(255,255,255,0.6),0_4px_0_#065f46]'
                    : telemetry.coordinationBoostSec > 0
                      ? 'bg-emerald-950 text-emerald-300 border-emerald-400 shadow-[0_4px_0_#040711]'
                      : 'bg-[#10265c] hover:bg-[#193885] text-emerald-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_4px_0_#040711]'
                }`}
              >
                <Users className="w-4 h-4 sm:w-5 sm:h-5" />
                <span className="text-[9px] sm:text-[10px] leading-none mt-0.5">
                  {telemetry.coordinationBoostSec > 0
                    ? `${telemetry.coordinationBoostSec.toFixed(0)}s`
                    : 'KOMPAK'}
                </span>
              </button>
            </div>
          )}

          {/* Player 2D Anime Sticker & Gesture Button */}
          <button
            type="button"
            onClick={() => {
              setEmojiMenuOpen((v) => !v);
              setRadialWheelOpen(false);
            }}
            title="Stiker Anime & Gerak Ekspresif (1-6)"
            className={`flex flex-col items-center justify-center w-12 h-12 sm:w-[60px] sm:h-[60px] rounded-2xl font-extrabold border-2 border-[#050812] transition-transform active:translate-y-0.5 cursor-pointer ${
              emojiMenuOpen
                ? 'bg-amber-400 text-slate-950 shadow-[inset_0_2px_0_rgba(255,255,255,0.6),0_4px_0_#92400e]'
                : 'bg-slate-900 hover:bg-slate-800 text-amber-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_4px_0_#040711]'
            }`}
          >
            <Smile className="w-4 h-4 sm:w-5 sm:h-5" />
            <span className="text-[9px] sm:text-[10px] leading-none mt-0.5">STIKER</span>
          </button>

          {/* Brace / Pull Partner (Shift) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onBraceChange(true);
            }}
            onPointerUp={() => onBraceChange(false)}
            onPointerLeave={() => onBraceChange(false)}
            onPointerCancel={() => onBraceChange(false)}
            className="flex flex-col items-center justify-center w-14 h-14 sm:w-[68px] sm:h-[68px] rounded-2xl bg-sky-400 active:bg-sky-300 active:translate-y-0.5 text-slate-950 font-extrabold border-2 border-[#050812] shadow-[inset_0_2px_0_rgba(255,255,255,0.55),0_4px_0_#0369a1] cursor-pointer"
          >
            <Shield className="w-5 h-5 sm:w-6 sm:h-6" />
            <span className="text-[9px] sm:text-[10px] leading-none mt-0.5">TAHAN</span>
          </button>

          {/* Jump (Space) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onJumpPress();
            }}
            onPointerUp={() => onJumpRelease()}
            onPointerCancel={() => onJumpRelease()}
            className="flex flex-col items-center justify-center w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-amber-400 active:bg-amber-300 active:translate-y-0.5 text-slate-950 font-extrabold border-[3px] border-[#050812] shadow-[inset_0_2px_0_rgba(255,255,255,0.65),0_5px_0_#92400e] cursor-pointer"
          >
            <ArrowUp className="w-6 h-6 sm:w-7 sm:h-7" />
            <span className="text-[10px] sm:text-[11px] leading-none">LOMPAT</span>
          </button>
        </div>
      </div>

      {/* Pause Modal */}
      {paused && (
        <div className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-4 bg-[#0f204b] pointer-events-auto">
          <div className="w-full max-w-sm max-h-[90dvh] overflow-y-auto unity-panel text-white rounded-2xl p-4 sm:p-5 space-y-3.5 sm:space-y-4">
            <h2 className="text-lg font-bold">Permainan Dijeda</h2>

            <div>
              <div className="text-xs text-slate-400 mb-1.5">Skala Kualitas Grafis</div>
              <div className="grid grid-cols-4 gap-1.5">
                {(['auto', 'low', 'medium', 'high'] as QualityTier[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onChangeQuality(q)}
                    className={`min-h-[40px] rounded-xl text-xs font-bold uppercase cursor-pointer ${
                      qualityTier === q ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleHaptics}
              className="w-full flex items-center justify-between min-h-[44px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Vibrate className="w-4 h-4 text-sky-400" />
                <span>Getar Haptik (Mobile)</span>
              </span>
              <span className={hapticsEnabled ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                {hapticsEnabled ? 'Aktif' : 'Nonaktif'}
              </span>
            </button>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  onTogglePause(false);
                }}
                className="flex-1 flex items-center justify-center gap-2 min-h-[46px] rounded-xl unity-cta-primary font-bold text-sm cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>Lanjutkan</span>
              </button>
              <button
                type="button"
                onClick={onExit}
                className="flex items-center justify-center gap-1.5 min-h-[46px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-rose-300 font-semibold text-sm cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Keluar</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
