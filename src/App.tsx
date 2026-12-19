import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  AvatarConfig,
  CargoModifierId,
  CargoSkinId,
  CargoType,
  ChatMessageEvent,
  DailyChallengeConfig,
  DailyMissionProgress,
  GhostFrame,
  GhostRecording,
  HudTelemetry,
  MatchOutcome,
  PingType,
  PlayerEmojiId,
  PlayerProfileData,
  PlayerSlot,
  QualityTier,
  RoomInfo,
  RouteThemeId,
  ScreenPhase,
  VictoryEmoteId,
  VoiceState,
} from './types/game';
import { DEFAULT_AVATAR_P1, DEFAULT_AVATAR_P2, PING_OPTIONS } from './data/routes';
import {
  claimDailyReward,
  getDailyChallenge,
  loadDailyMissionProgress,
  recordDailyMissionVictory,
} from './data/dailyChallenge';
import { GameEngine } from './game/GameEngine';
import { MultiplayerClient } from './net/multiplayerClient';
import { soundEngine } from './audio/soundEngine';
import { hapticEngine } from './audio/hapticEngine';
import { voiceProximityEngine } from './audio/voiceChat';
import { computeCompositeScore, signInWithGoogle, subscribeAuth } from './services/leaderboardService';
import {
  loadLocalProfile,
  recordVictoryMilestones,
  saveEquippedCargoSkin,
  syncLoadFirestoreProfile,
} from './services/profileService';
import { TitleScreen } from './components/TitleScreen';
import { SelfieStudio } from './components/SelfieStudio';
import { RoomLobby } from './components/RoomLobby';
import { GameHUD } from './components/GameHUD';
import { ResultModal } from './components/ResultModal';
import { TutorialOverlay } from './components/TutorialOverlay';
import { ArchitectureModal } from './components/ArchitectureModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { OfflineIndicator } from './components/PWAInstallButton';

const INITIAL_TELEMETRY: HudTelemetry = {
  integrity: 100,
  crackStage: 0,
  stressRatio: 0,
  progressPct: 0,
  elapsedSec: 0,
  warningText: null,
  weather: { stage: 'sunny', label: 'Cerah', alertText: null },
  activeWeatherEvent: null,
  hasGhost: false,
  ghostProgressPct: 0,
  ghostDeltaSec: null,
  cinematicMode: false,
  cinematicActive: false,
  currentBiomeName: 'Taman Papan & Kain Felt',
  currentLevel: 1,
  totalLevels: 6,
  levelName: 'Taman Papan & Kain Felt',
  levelNotice: null,
  craftOrbs: 0,
  totalCraftOrbs: 0,
  isBracing: false,
  lastSyncJumpSec: -10,
  checkpointsReached: 0,
  totalCheckpoints: 6,
  checkpointNotice: null,
  canHighFive: true,
  proximityDist: 2.0,
  inProximityRange: true,
  proximityRewardReady: true,
  coordinationBoostSec: 0,
  proximityEmoteCount: 0,
  p1Expression: 'neutral',
  p2Expression: 'neutral',
  p1Hanging: false,
  p2Hanging: false,
  playerCount: 2,
  hangingSlot: null,
  hangingSlots: [],
  rescueProgress: 0,
  cargoModifier: 'balanced',
  comboMultiplier: 1,
  comboMax: 1,
  comboProgress: 0,
  weatherComboActive: false,
  fps: 60,
  activeQuality: 'high',
  pingMs: 24,
  partnerConnected: true,
  outcome: 'playing',
  maxStressPeak: 0,
  syncJumps: 0,
  integrityHistory: [{ progressPct: 0, integrity: 100, stressPct: 0, elapsedSec: 0 }],
  routeSegments: [],
};

function loadGhostRecording(routeId: RouteThemeId): GhostRecording | null {
  try {
    const raw = localStorage.getItem(`pikul_ghost_${routeId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GhostRecording;
    if (!parsed || !Array.isArray(parsed.frames) || parsed.frames.length < 2) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveGhostIfBest(
  routeId: RouteThemeId,
  cargoType: CargoType,
  tel: HudTelemetry,
  frames: GhostFrame[],
  segmentTimes?: number[],
): boolean {
  if (frames.length < 2) return false;
  const score = computeCompositeScore(
    tel.integrity,
    tel.elapsedSec,
    tel.syncJumps,
    tel.cargoModifier,
    tel.comboMax,
  );
  const prev = loadGhostRecording(routeId);
  if (prev && prev.compositeScore >= score) return false;
  try {
    const rec: GhostRecording = {
      routeId,
      cargoType,
      elapsedSec: tel.elapsedSec,
      integrity: tel.integrity,
      compositeScore: score,
      frames,
      segmentTimes,
    };
    localStorage.setItem(`pikul_ghost_${routeId}`, JSON.stringify(rec));
    return true;
  } catch {
    return false;
  }
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const netRef = useRef<MultiplayerClient | null>(null);

  const [initialRoomCode] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    return code ? code.trim().toUpperCase().slice(0, 4) : null;
  });

  const [screen, setScreen] = useState<ScreenPhase>('title');
  const [avatar, setAvatar] = useState<AvatarConfig>(DEFAULT_AVATAR_P1);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [mySlot, setMySlot] = useState<PlayerSlot>(1);
  const [myPlayerId, setMyPlayerId] = useState<string>('');
  const [isCoop, setIsCoop] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<HudTelemetry>(INITIAL_TELEMETRY);
  const [outcome, setOutcome] = useState<MatchOutcome>('playing');
  const [muted, setMuted] = useState(false);
  const [hapticsEnabled, setHapticsEnabled] = useState(true);
  const [qualityTier, setQualityTier] = useState<QualityTier>('high');
  const [chatMessages, setChatMessages] = useState<ChatMessageEvent[]>([]);
  const [roomChatMessages, setRoomChatMessages] = useState<ChatMessageEvent[]>([]);
  const [showArch, setShowArch] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [isNewGhostRecord, setIsNewGhostRecord] = useState(false);
  const [dailyChallenge] = useState<DailyChallengeConfig>(() => getDailyChallenge());
  const [dailyProgress, setDailyProgress] = useState<DailyMissionProgress>(() =>
    loadDailyMissionProgress(getDailyChallenge().dateKey),
  );
  const [profile, setProfile] = useState<PlayerProfileData>(() => loadLocalProfile());
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [usingWebRtc, setUsingWebRtc] = useState(false);
  const [newlyUnlockedSkins, setNewlyUnlockedSkins] = useState<CargoSkinId[]>([]);
  const [activeMyEmote, setActiveMyEmote] = useState<VictoryEmoteId | null>(null);
  const [activePartnerEmote, setActivePartnerEmote] = useState<VictoryEmoteId | null>(null);
  const [lobbyPreview, setLobbyPreview] = useState<{ cargoType: CargoType; cargoSkin: CargoSkinId }>({
    cargoType: 'glass',
    cargoSkin: 'classic',
  });
  const [showTutorial, setShowTutorial] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceState>({
    enabled: false,
    micMuted: false,
    partnerSpeaking: false,
    localSpeaking: false,
    proximityClarityPct: 100,
    error: null,
  });

  const profileRef = useRef<PlayerProfileData>(profile);
  profileRef.current = profile;

  const pushChatToast = (msg: ChatMessageEvent) => {
    setChatMessages((prev) => [...prev.slice(-2), msg]);
    window.setTimeout(() => {
      setChatMessages((prev) => prev.filter((m) => m.id !== msg.id));
    }, 4500);
  };

  const practiceConfigRef = useRef<{
    routeId: RouteThemeId;
    cargoType: CargoType;
    cargoModifier?: CargoModifierId;
    daily?: DailyChallengeConfig;
  }>({
    routeId: 'autumn',
    cargoType: 'glass',
    cargoModifier: 'balanced',
  });
  const activeMatchRef = useRef<{
    routeId: RouteThemeId;
    cargoType: CargoType;
    playerName: string;
    partnerName?: string;
    dailyDate?: string;
  }>({
    routeId: 'autumn',
    cargoType: 'glass',
    playerName: DEFAULT_AVATAR_P1.name,
  });
  const latestTelemetryRef = useRef<HudTelemetry>(INITIAL_TELEMETRY);

  // Initialize Three.js GameEngine once in isolated ref container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new GameEngine(mount, {
      onTelemetry: (t) => {
        latestTelemetryRef.current = t;
        setTelemetry(t);
      },
      onOutcome: (out) => {
        if (out === 'victory') {
          const tel = latestTelemetryRef.current;
          const isBest = saveGhostIfBest(
            activeMatchRef.current.routeId,
            activeMatchRef.current.cargoType,
            tel,
            engine.getRecordedGhostFrames(),
            engine.getRecordedSegmentTimes(),
          );
          setIsNewGhostRecord(isBest);
          setActiveMyEmote('wave_cheer');
          setActivePartnerEmote('spin_joy');

          const score = computeCompositeScore(
            tel.integrity,
            tel.elapsedSec,
            tel.syncJumps,
            tel.cargoModifier,
            tel.comboMax,
          );
          recordVictoryMilestones({
            currentProfile: profileRef.current,
            integrityPct: tel.integrity,
            syncJumps: tel.syncJumps,
            compositeScore: score,
          })
            .then(({ profile: nextProf, newlyUnlocked }) => {
              setProfile(nextProf);
              setNewlyUnlockedSkins(newlyUnlocked);
            })
            .catch(() => {
              // Offline fallback handled cleanly by local profile save inside recordVictoryMilestones
            });

          const isDailyObjective =
            activeMatchRef.current.dailyDate === dailyChallenge.dateKey ||
            (activeMatchRef.current.routeId === dailyChallenge.routeId &&
              activeMatchRef.current.cargoType === dailyChallenge.cargoType);
          if (isDailyObjective) {
            const updatedDaily = recordDailyMissionVictory(
              dailyChallenge,
              tel.integrity,
              tel.syncJumps,
              tel.elapsedSec,
            );
            setDailyProgress(updatedDaily);
          }
        } else {
          setIsNewGhostRecord(false);
          setNewlyUnlockedSkins([]);
        }
        setOutcome(out);
        setScreen('result');
      },
      onSendInput: (input) => {
        netRef.current?.sendInput(input);
      },
      onSendSimSync: (packet) => {
        netRef.current?.sendSimSync(packet);
      },
      onSendHighFive: (ev) => {
        netRef.current?.sendHighFive(ev);
      },
      onSendVictoryEmote: (ev) => {
        netRef.current?.sendVictoryEmote(ev);
      },
      onSendProximityEmote: (ev) => {
        netRef.current?.sendProximityEmote(ev);
      },
      onSendPlayerEmoji: (ev) => {
        netRef.current?.sendPlayerEmoji(ev);
      },
    });
    engineRef.current = engine;

    const net = new MultiplayerClient({
      onRoomUpdated: (updatedRoom, slot, playerId) => {
        setRoom(updatedRoom);
        setMySlot(slot);
        setMyPlayerId(playerId);
        setRoomError(null);
        const partnerConnected = updatedRoom.members.some((m) => m.slot !== slot && m.connected);
        engine.setConnectionMeta(24, partnerConnected);
      },
      onGameStarted: (startedRoom) => {
        setRoom(startedRoom);
        setIsCoop(true);
        setOutcome('playing');
        setIsNewGhostRecord(false);
        setNewlyUnlockedSkins([]);
        setActiveMyEmote(null);
        setActivePartnerEmote(null);
        latestTelemetryRef.current = INITIAL_TELEMETRY;
        setTelemetry(INITIAL_TELEMETRY);
        const sortedMembers = [...startedRoom.members].sort((a, b) => a.slot - b.slot);
        const localSlot = (sortedMembers.find((m) => m.playerId === net.getPlayerId())?.slot || 1) as PlayerSlot;
        const me = sortedMembers.find((m) => m.slot === localSlot)?.avatar || DEFAULT_AVATAR_P1;
        const teammateNames = sortedMembers
          .filter((m) => m.slot !== localSlot)
          .map((m) => m.avatar.name)
          .filter(Boolean);
        activeMatchRef.current = {
          routeId: startedRoom.routeId,
          cargoType: startedRoom.cargoType,
          playerName: me.name || `Kurir P${localSlot}`,
          partnerName: teammateNames.length > 0 ? teammateNames.join(', ').slice(0, 24) : undefined,
        };
        setMySlot(localSlot);
        const ghostRun = loadGhostRecording(startedRoom.routeId);
        engine.startSession({
          mode: 'coop',
          mySlot: localSlot,
          routeId: startedRoom.routeId,
          cargoType: startedRoom.cargoType,
          cargoSkin: startedRoom.cargoSkin || profileRef.current.equippedSkin,
          cargoModifier: startedRoom.cargoModifier || 'balanced',
          seed: startedRoom.seed,
          members: sortedMembers.map((m) => ({
            slot: m.slot,
            playerId: m.playerId,
            name: m.avatar.name,
            avatar: m.avatar,
          })),
          ghostRun,
        });
        const tutDone = localStorage.getItem('pikul_tutorial_done') === '1';
        if (!tutDone) {
          engine.setPaused(true);
          setShowTutorial(true);
        }
        setScreen('playing');
      },
      onRemoteInput: (input, fromSlot) => {
        engine.receiveRemoteInput(input, fromSlot);
      },
      onRemoteSimSync: (packet) => {
        engine.receiveRemoteSimSync(packet);
      },
      onRemotePing: (ping) => {
        soundEngine.playPing(ping.type);
        engine.showPingOnPlayer(ping);
      },
      onRemoteChat: (chat) => {
        soundEngine.playPing('turn_right');
        setRoomChatMessages((prev) => [...prev.slice(-39), chat]);
        if (chat.scope !== 'room') {
          pushChatToast(chat);
        }
      },
      onRemoteHighFive: (ev) => {
        engine.receiveRemoteHighFive(ev);
      },
      onRemoteEmote: (ev) => {
        setActivePartnerEmote(ev.emoteId);
        engine.receiveRemoteVictoryEmote(ev);
      },
      onRemoteProximityEmote: (ev) => {
        engine.receiveRemoteProximityEmote(ev);
      },
      onRemotePlayerEmoji: (ev) => {
        engine.receiveRemotePlayerEmoji(ev);
      },
      onRemoteVoiceStream: (stream, fromPlayerId) => {
        voiceProximityEngine.attachRemoteStream(stream, fromPlayerId);
      },
      onRemoteVoiceState: (s) => {
        voiceProximityEngine.setRemoteSpeakingHint(s.speaking && !s.muted, s.fromPlayerId);
      },
      onError: (msg) => {
        setRoomError(msg);
      },
      onLatencyUpdate: (pingMs, isRtc) => {
        setUsingWebRtc(isRtc);
        engine.setConnectionMeta(pingMs, true);
      },
    });
    netRef.current = net;
    setMyPlayerId(net.getPlayerId());

    const unsubAuth = subscribeAuth((user) => {
      setFirebaseUser(user);
      if (user) {
        syncLoadFirestoreProfile()
          .then((p) => setProfile(p))
          .catch(() => {});
      }
    });

    const handleFirstGesture = () => {
      soundEngine.unlock();
    };
    window.addEventListener('pointerdown', handleFirstGesture, { once: true, passive: true });
    window.addEventListener('keydown', handleFirstGesture, { once: true, passive: true });

    const voiceInterval = window.setInterval(() => {
      const snap = voiceProximityEngine.getSnapshot();
      setVoiceState(snap);
      if (snap.enabled) {
        net.sendVoiceState(snap.localSpeaking, snap.micMuted);
      }
    }, 350);

    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
      clearInterval(voiceInterval);
      unsubAuth();
      voiceProximityEngine.dispose();
      net.disconnect();
      engine.dispose();
    };
  }, []);

  // Keep 3D Squad Lobby stage synchronized while on lobby screen (1–4 joined players only)
  useEffect(() => {
    if (screen !== 'lobby' || !engineRef.current) return;
    const cargoType = room?.cargoType || lobbyPreview.cargoType;
    const cargoSkin = room?.cargoSkin || lobbyPreview.cargoSkin || profile.equippedSkin;
    const members = room
      ? [...room.members]
          .sort((a, b) => a.slot - b.slot)
          .map((m) => ({
            slot: m.slot,
            playerId: m.playerId,
            name: m.avatar.name,
            avatar: m.avatar,
            ready: m.ready,
          }))
      : [
          {
            slot: 1 as PlayerSlot,
            playerId: myPlayerId || 'local-1',
            name: avatar.name,
            avatar,
            ready: true,
          },
        ];
    engineRef.current.setupLobbySquad({
      members,
      cargoType,
      cargoSkin,
    });
  }, [screen, room, avatar, lobbyPreview, profile.equippedSkin, myPlayerId]);

  // Ensure returning to main menu (including RoomLobby -> Edit Avatar -> Back) restores the 3D diorama
  useEffect(() => {
    if (screen === 'title' && engineRef.current && engineRef.current.getMode() !== 'diorama') {
      engineRef.current.setupDiorama();
    }
  }, [screen]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleToggleHaptics = () => {
    const next = !hapticsEnabled;
    setHapticsEnabled(next);
    hapticEngine.setEnabled(next);
  };

  const handleToggleVoice = async () => {
    if (voiceProximityEngine.isEnabled()) {
      voiceProximityEngine.disableMic();
      await netRef.current?.detachVoiceTrack(true);
      setVoiceState(voiceProximityEngine.getSnapshot());
      return;
    }
    const stream = await voiceProximityEngine.enableMic();
    setVoiceState(voiceProximityEngine.getSnapshot());
    if (stream) {
      await netRef.current?.attachVoiceTrack(stream);
    }
  };

  const handleToggleVoiceMute = () => {
    const nextMuted = !voiceProximityEngine.isMuted();
    voiceProximityEngine.setMuted(nextMuted);
    setVoiceState(voiceProximityEngine.getSnapshot());
  };

  const startPracticeSession = (
    routeId: RouteThemeId,
    cargoType: CargoType,
    daily?: DailyChallengeConfig,
    cargoSkin?: CargoSkinId,
    cargoModifier: CargoModifierId = 'balanced',
  ) => {
    practiceConfigRef.current = { routeId, cargoType, cargoModifier, daily };
    activeMatchRef.current = {
      routeId,
      cargoType,
      playerName: avatar.name || DEFAULT_AVATAR_P1.name,
      dailyDate: daily?.dateKey,
    };
    setIsCoop(false);
    setOutcome('playing');
    setIsNewGhostRecord(false);
    setNewlyUnlockedSkins([]);
    setActiveMyEmote(null);
    setActivePartnerEmote(null);
    setChatMessages([]);
    latestTelemetryRef.current = INITIAL_TELEMETRY;
    setTelemetry(INITIAL_TELEMETRY);
    const ghostRun = loadGhostRecording(routeId);
    engineRef.current?.startSession({
      mode: 'practice',
      mySlot: 1,
      routeId,
      cargoType,
      cargoSkin: cargoSkin || profileRef.current.equippedSkin,
      cargoModifier,
      seed: daily ? daily.seed : Math.floor(Math.random() * 99999) + 1,
      p1Avatar: avatar,
      p2Avatar: DEFAULT_AVATAR_P2,
      ghostRun,
    });
    const tutDone = localStorage.getItem('pikul_tutorial_done') === '1';
    if (!tutDone) {
      engineRef.current?.setPaused(true);
      setShowTutorial(true);
    }
    setScreen('playing');
  };

  const handleSendPing = (type: PingType) => {
    const opt = PING_OPTIONS.find((p) => p.type === type);
    if (!opt) return;
    const pingEvent = {
      fromSlot: (isCoop ? mySlot : 1) as PlayerSlot,
      type,
      label: opt.label,
      timestamp: Date.now(),
    };
    soundEngine.playPing(type);
    engineRef.current?.showPingOnPlayer(pingEvent);
    if (isCoop) {
      netRef.current?.sendPing(pingEvent);
    }
  };

  const handleSendChat = (text: string, scope: 'room' | 'game' = 'game') => {
    const slot = (room || isCoop ? mySlot : 1) as PlayerSlot;
    const msg: ChatMessageEvent = {
      id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fromSlot: slot,
      senderName: avatar.name || `Kurir P${slot}`,
      text,
      timestamp: Date.now(),
      scope,
    };
    soundEngine.playPing('turn_right');
    setRoomChatMessages((prev) => [...prev.slice(-39), msg]);
    if (scope === 'game') {
      pushChatToast(msg);
    }
    if (room || isCoop) {
      netRef.current?.sendChat(msg);
    }
  };

  const handleExitToTitle = () => {
    voiceProximityEngine.disableMic();
    voiceProximityEngine.detachRemoteStream();
    netRef.current?.leaveRoom();
    netRef.current?.disconnect();
    setRoom(null);
    setRoomError(null);
    setIsCoop(false);
    setUsingWebRtc(false);
    setShowTutorial(false);
    setRoomChatMessages([]);
    setLobbyPreview({ cargoType: 'glass', cargoSkin: 'classic' });
    engineRef.current?.setupDiorama();
    setScreen('title');
  };

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#0e1e48]">
      <OfflineIndicator />
      {/* Isolated WebGL Viewport Container */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0" />

      {screen === 'title' && (
        <TitleScreen
          onStartSelfie={() => setScreen('avatar')}
          onQuickPractice={() => startPracticeSession('autumn', 'glass')}
          onStartDailyChallenge={(daily) => startPracticeSession(daily.routeId, daily.cargoType, daily)}
          onOpenArchitecture={() => setShowArch(true)}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
          initialRoomCode={initialRoomCode}
          muted={muted}
          onToggleMute={handleToggleMute}
        />
      )}

      {screen === 'avatar' && (
        <SelfieStudio
          initialAvatar={avatar}
          onBack={() => setScreen('title')}
          onConfirm={(confirmedAvatar) => {
            setAvatar(confirmedAvatar);
            if (room) {
              netRef.current?.setReady(true, confirmedAvatar);
            }
            setScreen('lobby');
          }}
        />
      )}

      {screen === 'lobby' && (
        <RoomLobby
          avatar={avatar}
          room={room}
          myPlayerId={myPlayerId}
          mySlot={mySlot}
          initialJoinCode={initialRoomCode}
          errorMsg={roomError}
          profile={profile}
          firebaseUser={firebaseUser}
          usingWebRtc={usingWebRtc}
          voiceState={voiceState}
          chatMessages={roomChatMessages}
          onToggleVoice={handleToggleVoice}
          onToggleVoiceMute={handleToggleVoiceMute}
          onSendRoomChat={(text) => handleSendChat(text, 'room')}
          onEquipSkin={(skinId) => {
            saveEquippedCargoSkin(skinId, profileRef.current)
              .then((p) => setProfile(p))
              .catch(() => {});
          }}
          onSignInGoogle={() => {
            signInWithGoogle().catch(() => {});
          }}
          onBackToAvatar={() => setScreen('avatar')}
          onExitTitle={handleExitToTitle}
          onCreateRoom={(routeId, cargoType, cargoSkin, cargoModifier) => {
            setRoomError(null);
            netRef.current?.createRoom(avatar, routeId, cargoType, cargoSkin, cargoModifier).catch((e) => {
              setRoomError(e instanceof Error ? e.message : 'Gagal membuat room.');
            });
          }}
          onJoinRoom={(code) => {
            setRoomError(null);
            netRef.current?.joinRoom(code, avatar).catch((e) => {
              setRoomError(e instanceof Error ? e.message : 'Gagal bergabung ke room.');
            });
          }}
          onUpdateConfig={(routeId, cargoType, cargoSkin, cargoModifier) => {
            netRef.current?.updateConfig(routeId, cargoType, cargoSkin, cargoModifier);
          }}
          onPreviewChange={(cargoType, cargoSkin) => {
            setLobbyPreview({ cargoType, cargoSkin });
          }}
          onStartMatch={() => {
            netRef.current?.startGame();
          }}
          onStartPractice={(routeId, cargoType, cargoSkin, cargoModifier) =>
            startPracticeSession(routeId, cargoType, undefined, cargoSkin, cargoModifier)
          }
        />
      )}

      {screen === 'playing' && (
        <GameHUD
          telemetry={telemetry}
          isCoop={isCoop}
          muted={muted}
          hapticsEnabled={hapticsEnabled}
          qualityTier={qualityTier}
          chatMessages={chatMessages}
          dailyChallenge={dailyChallenge}
          dailyProgress={dailyProgress}
          isDailyRun={
            Boolean(activeMatchRef.current.dailyDate) ||
            (activeMatchRef.current.routeId === dailyChallenge.routeId &&
              activeMatchRef.current.cargoType === dailyChallenge.cargoType)
          }
          voiceState={voiceState}
          onToggleMute={handleToggleMute}
          onToggleHaptics={handleToggleHaptics}
          onToggleVoice={handleToggleVoice}
          onToggleVoiceMute={handleToggleVoiceMute}
          onChangeQuality={(tier) => {
            setQualityTier(tier);
            engineRef.current?.setQualityPreference(tier);
          }}
          onTogglePause={(p) => engineRef.current?.setPaused(p)}
          onExit={handleExitToTitle}
          onTouchMove={(x, z) => engineRef.current?.setTouchMove(x, z)}
          onJumpPress={() => engineRef.current?.triggerTouchJump()}
          onJumpRelease={() => engineRef.current?.releaseTouchJump()}
          onBraceChange={(b) => {
            engineRef.current?.setTouchBracing(b);
          }}
          onCameraDrag={(dx, dy) => engineRef.current?.adjustCameraOrbit(dx, dy)}
          onCameraPreset={(preset) => engineRef.current?.setCameraPreset(preset)}
          onCameraNudge={(yaw, pitch) => engineRef.current?.nudgeCameraAngle(yaw, pitch)}
          onCameraZoom={(delta) => engineRef.current?.adjustCameraZoom(delta)}
          onToggleCinematic={() => engineRef.current?.setCinematicMode(!telemetry.cinematicMode)}
          onClaimDailyReward={() => setDailyProgress(claimDailyReward(dailyChallenge.dateKey))}
          onSendPing={handleSendPing}
          onSendChat={handleSendChat}
          onTriggerPlayerEmoji={(emojiId: PlayerEmojiId) =>
            engineRef.current?.triggerPlayerEmoji(emojiId, true)
          }
          onTriggerProximityEmote={(emoteId) =>
            engineRef.current?.triggerProximityEmote(emoteId, true)
          }
        />
      )}

      {screen === 'playing' && showTutorial && (
        <TutorialOverlay
          onComplete={() => {
            localStorage.setItem('pikul_tutorial_done', '1');
            setShowTutorial(false);
            engineRef.current?.setPaused(false);
          }}
        />
      )}

      {screen === 'result' && (
        <ResultModal
          outcome={outcome}
          telemetry={telemetry}
          isHost={room ? room.hostPlayerId === myPlayerId : true}
          isCoop={isCoop}
          usingWebRtc={usingWebRtc}
          routeId={activeMatchRef.current.routeId}
          cargoType={activeMatchRef.current.cargoType}
          playerName={activeMatchRef.current.playerName}
          partnerName={activeMatchRef.current.partnerName}
          dailyDate={activeMatchRef.current.dailyDate}
          dailyRewardStatus={
            activeMatchRef.current.dailyDate ||
            (activeMatchRef.current.routeId === dailyChallenge.routeId &&
              activeMatchRef.current.cargoType === dailyChallenge.cargoType)
              ? dailyProgress.rewardStatus
              : undefined
          }
          dailyRewardTitle={dailyChallenge.rewardTitle}
          onClaimDailyReward={() => setDailyProgress(claimDailyReward(dailyChallenge.dateKey))}
          isNewGhostRecord={isNewGhostRecord}
          newlyUnlockedSkins={newlyUnlockedSkins}
          activeMyEmote={activeMyEmote}
          activePartnerEmote={activePartnerEmote}
          onTriggerVictoryEmote={(emoteId) => {
            setActiveMyEmote(emoteId);
            engineRef.current?.triggerVictoryEmote(emoteId, true);
          }}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
          onReplay={() => {
            if (isCoop) {
              netRef.current?.restartGame();
            } else {
              startPracticeSession(
                practiceConfigRef.current.routeId,
                practiceConfigRef.current.cargoType,
                practiceConfigRef.current.daily,
                profileRef.current.equippedSkin,
                practiceConfigRef.current.cargoModifier || 'balanced',
              );
            }
          }}
          onBackToLobby={() => {
            setScreen('lobby');
          }}
          onExitTitle={handleExitToTitle}
        />
      )}

      {showArch && <ArchitectureModal onClose={() => setShowArch(false)} />}
      {showLeaderboard && <LeaderboardModal onClose={() => setShowLeaderboard(false)} />}
    </div>
  );
}
