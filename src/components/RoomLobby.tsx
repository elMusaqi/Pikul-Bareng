import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Home,
  Link2,
  Lock,
  LogIn,
  MessageSquare,
  Mic,
  MicOff,
  Package,
  Play,
  Send,
  Sparkles,
  UserPlus,
  Users,
  Wifi,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AvatarConfig,
  CargoModifierId,
  CargoSkinId,
  CargoType,
  ChatMessageEvent,
  PlayerProfileData,
  PlayerSlot,
  RoomInfo,
  RouteThemeId,
  VoiceState,
} from '../types/game';
import { CARGO_LIST, CARGO_MODIFIER_LIST, CARGO_MODIFIERS, ROUTE_LIST } from '../data/routes';
import { CARGO_SKINS } from '../data/skins';
import { RoutePreviewMap } from './RoutePreviewMap';

interface RoomLobbyProps {
  avatar: AvatarConfig;
  room: RoomInfo | null;
  myPlayerId: string;
  mySlot: PlayerSlot;
  initialJoinCode: string | null;
  errorMsg: string | null;
  profile: PlayerProfileData;
  firebaseUser: User | null;
  usingWebRtc: boolean;
  voiceState: VoiceState;
  chatMessages: ChatMessageEvent[];
  onToggleVoice: () => void;
  onToggleVoiceMute: () => void;
  onSendRoomChat: (text: string) => void;
  onEquipSkin: (skinId: CargoSkinId) => void;
  onSignInGoogle: () => void;
  onCreateRoom: (
    routeId: RouteThemeId,
    cargoType: CargoType,
    cargoSkin: CargoSkinId,
    cargoModifier: CargoModifierId,
  ) => void;
  onJoinRoom: (code: string) => void;
  onUpdateConfig: (
    routeId: RouteThemeId,
    cargoType: CargoType,
    cargoSkin?: CargoSkinId,
    cargoModifier?: CargoModifierId,
  ) => void;
  onPreviewChange?: (cargoType: CargoType, cargoSkin: CargoSkinId) => void;
  onStartMatch: () => void;
  onStartPractice: (
    routeId: RouteThemeId,
    cargoType: CargoType,
    cargoSkin: CargoSkinId,
    cargoModifier: CargoModifierId,
  ) => void;
  onBackToAvatar: () => void;
  onExitTitle: () => void;
}

type DockTab = 'cargo' | 'route' | 'skin' | 'chat';

const SLOT_THEME: Record<
  PlayerSlot,
  { bar: string; title: string; badgeText: string; label: string }
> = {
  1: { bar: 'bg-sky-400', title: 'text-sky-300', badgeText: 'text-sky-200', label: 'P1' },
  2: { bar: 'bg-rose-400', title: 'text-rose-300', badgeText: 'text-rose-200', label: 'P2' },
  3: { bar: 'bg-emerald-400', title: 'text-emerald-300', badgeText: 'text-emerald-200', label: 'P3' },
  4: { bar: 'bg-violet-400', title: 'text-violet-300', badgeText: 'text-violet-200', label: 'P4' },
};

const QUICK_ROOM_CHATS = ['Siap!', 'Ayo mulai', 'Tes mic?', 'Ganti rute yuk'];

export function RoomLobby({
  avatar,
  room,
  myPlayerId,
  mySlot,
  initialJoinCode,
  errorMsg,
  profile,
  firebaseUser,
  usingWebRtc,
  voiceState,
  chatMessages,
  onToggleVoice,
  onToggleVoiceMute,
  onSendRoomChat,
  onEquipSkin,
  onSignInGoogle,
  onCreateRoom,
  onJoinRoom,
  onUpdateConfig,
  onPreviewChange,
  onStartMatch,
  onStartPractice,
  onBackToAvatar,
  onExitTitle,
}: RoomLobbyProps) {
  const [joinCodeInput, setJoinCodeInput] = useState(initialJoinCode || '');
  const [localRoute, setLocalRoute] = useState<RouteThemeId>('autumn');
  const [localCargo, setLocalCargo] = useState<CargoType>('glass');
  const [localModifier, setLocalModifier] = useState<CargoModifierId>('balanced');
  const [dockTab, setDockTab] = useState<DockTab>('cargo');
  const [leftOpen, setLeftOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 860 : true,
  );
  const [rightOpen, setRightOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 860 : false,
  );
  const [unreadChat, setUnreadChat] = useState(0);
  const [copied, setCopied] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const prevChatCountRef = useRef(chatMessages.length);

  const activeRoute = room ? room.routeId : localRoute;
  const activeCargo = room ? room.cargoType : localCargo;
  const activeSkin: CargoSkinId = room?.cargoSkin || profile.equippedSkin || 'classic';
  const activeModifier: CargoModifierId = room?.cargoModifier || localModifier;
  const isHost = room ? room.hostPlayerId === myPlayerId : true;

  // Strictly show ONLY joined members so unjoined slots stay clean & hidden
  const displayedMembers = room
    ? [...room.members].sort((a, b) => a.slot - b.slot)
    : [
        {
          playerId: myPlayerId || 'local-1',
          slot: 1 as PlayerSlot,
          avatar,
          ready: true,
          connected: true,
        },
      ];

  useEffect(() => {
    const prevCount = prevChatCountRef.current;
    if (chatMessages.length > prevCount && (dockTab !== 'chat' || !rightOpen)) {
      setUnreadChat((c) => c + (chatMessages.length - prevCount));
    }
    prevChatCountRef.current = chatMessages.length;

    const el = chatScrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [chatMessages.length, dockTab, rightOpen]);

  const handleCopyInvite = async () => {
    if (!room) return;
    const url = `${window.location.origin}/?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    onSendRoomChat(trimmed);
    setChatInput('');
  };

  return (
    <div className="fixed inset-0 z-30 bg-transparent text-white overflow-hidden pointer-events-none">
      {/* TOP-LEFT EDGE CLUSTER: Navigation + Collapsible Squad Rail */}
      <div className="absolute top-[max(0.5rem,env(safe-area-inset-top))] left-[max(0.5rem,env(safe-area-inset-left))] z-20 flex flex-col items-start gap-1.5 pointer-events-auto max-h-[calc(100dvh-4.25rem)]">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onExitTitle}
            title="Kembali ke Beranda Utama"
            className="flex items-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-2 sm:px-2.5 rounded-xl bg-[#0e204f]/95 hover:bg-[#1a3478] border-2 border-[#080d1e] outline outline-1 outline-amber-300 text-xs font-bold text-amber-200 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Home className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Beranda</span>
          </button>
          <button
            type="button"
            onClick={onBackToAvatar}
            className="flex items-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-2 sm:px-2.5 rounded-xl bg-[#1f3d8a]/95 hover:bg-[#2a4fa8] border-2 border-[#080d1e] outline outline-1 outline-[#60a5fa] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span className="hidden md:inline">Avatar</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !leftOpen;
              setLeftOpen(next);
              if (next && typeof window !== 'undefined' && window.innerWidth < 768) {
                setRightOpen(false);
              }
            }}
            className="flex items-center gap-1 min-h-[38px] sm:min-h-[40px] px-2 sm:px-2.5 rounded-xl bg-[#142a63]/95 hover:bg-[#1d3b87] border-2 border-[#080d1e] outline outline-1 outline-[#60a5fa] text-[11px] font-extrabold text-sky-100 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Users className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>Skuad ({displayedMembers.length}/4)</span>
            {leftOpen ? <ChevronLeft className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
        </div>

        {leftOpen && (
          <div className="w-[208px] sm:w-[228px] unity-panel anime-halftone rounded-2xl p-2 space-y-2 shadow-xl overflow-y-auto">
            {/* Joined Members Only */}
            <div className="space-y-1">
              {displayedMembers.map((member) => {
                const theme = SLOT_THEME[member.slot];
                const isHostMember = room ? member.playerId === room.hostPlayerId : member.slot === 1;
                const isMe = room ? member.playerId === myPlayerId : member.slot === 1;
                return (
                  <div
                    key={`${member.slot}-${member.playerId}`}
                    className="flex items-center justify-between gap-1.5 rounded-xl bg-[#10204d] border border-[#3b66bf] px-2 py-1.5"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${theme.bar}`} />
                      <span className={`text-[10px] font-extrabold uppercase shrink-0 ${theme.title}`}>
                        {theme.label}
                      </span>
                      <span className="text-xs font-extrabold text-white truncate">
                        {member.avatar.name}
                      </span>
                    </div>
                    {(isHostMember || isMe) && (
                      <span className="text-[9px] font-bold text-amber-300 shrink-0">
                        {isHostMember ? 'Host' : 'Kamu'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Room Create / Join / Start CTA */}
            {!room ? (
              <div className="space-y-1.5 pt-1 border-t border-[#3b66bf]/50">
                <button
                  type="button"
                  onClick={() => onCreateRoom(localRoute, localCargo, profile.equippedSkin, localModifier)}
                  className="w-full flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl unity-cta-primary font-extrabold text-xs cursor-pointer whitespace-nowrap"
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <span>Buat Room (2–4P)</span>
                </button>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={4}
                    placeholder="KODE"
                    value={joinCodeInput}
                    onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                    className="flex-1 min-w-0 min-h-[40px] px-2 rounded-xl bg-[#0e1f4c] border-2 border-[#080d1e] outline outline-1 outline-[#60a5fa] text-xs font-mono-num font-bold tracking-widest uppercase text-center text-white focus:outline-amber-300"
                  />
                  <button
                    type="button"
                    disabled={joinCodeInput.trim().length < 4}
                    onClick={() => onJoinRoom(joinCodeInput.trim())}
                    className="min-h-[40px] px-3 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-40 text-slate-950 font-extrabold text-xs border-2 border-[#080d1e] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Gabung
                  </button>
                </div>
              </div>
            ) : isHost ? (
              <div className="space-y-1.5 pt-1 border-t border-[#3b66bf]/50">
                <div className="flex items-center justify-between text-[11px] text-sky-100">
                  <span className="font-bold">Muatan</span>
                  <span className="font-mono-num text-amber-300 font-extrabold truncate max-w-[120px]">
                    {CARGO_LIST.find((c) => c.id === activeCargo)?.name}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={room.members.length < 2}
                  onClick={onStartMatch}
                  className="w-full flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl unity-cta-primary disabled:bg-none disabled:bg-[#193275] disabled:text-sky-300/60 disabled:border-[#080d1e] disabled:shadow-none font-extrabold text-xs cursor-pointer transition-colors"
                >
                  <Play className="w-4 h-4 shrink-0" />
                  <span>
                    {room.members.length < 2
                      ? 'Tunggu P2...'
                      : `MULAI (${room.members.length}P)`}
                  </span>
                </button>
              </div>
            ) : (
              <div className="pt-1 border-t border-[#3b66bf]/50 text-center space-y-0.5">
                <div className="text-xs font-extrabold text-amber-300">
                  Siap sebagai P{mySlot}
                </div>
                <div className="text-[10px] text-sky-200 leading-snug">
                  Menunggu Host Mulai...
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* TOP-CENTER SLIM ROOM BADGE & OPTIONAL ERROR TOAST (NEVER COVERS AVATARS) */}
      <div className="absolute top-[calc(max(0.5rem,env(safe-area-inset-top))+2.85rem)] sm:top-[max(0.5rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-10 flex flex-col items-center gap-1.5 pointer-events-none">
        {room ? (
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <div className="flex items-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-2.5 rounded-xl bg-[#0e1f4c]/95 border-2 border-amber-400">
              <span className="text-[10px] text-sky-200 uppercase font-bold hidden lg:inline">Room</span>
              <span className="text-sm font-mono-num font-extrabold tracking-widest text-amber-300">
                {room.code}
              </span>
            </div>
            <span
              className={`hidden sm:inline-flex items-center gap-1 min-h-[40px] px-2 rounded-xl text-[11px] font-bold border-2 whitespace-nowrap shrink-0 ${
                usingWebRtc
                  ? 'bg-emerald-950 border-emerald-400 text-emerald-300'
                  : 'bg-[#0e2658] border-sky-400 text-sky-200'
              }`}
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>{usingWebRtc ? 'P2P' : 'WS'}</span>
            </span>
            <button
              type="button"
              onClick={handleCopyInvite}
              className="flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-xl bg-[#1f3d8a]/95 hover:bg-[#2a4fa8] border-2 border-[#080d1e] text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Link2 className="w-4 h-4 text-sky-300" />}
              <span className="hidden md:inline">{copied ? 'Disalin' : 'Link'}</span>
            </button>
          </div>
        ) : (
          <div className="hidden lg:flex items-center min-h-[40px] px-3 rounded-xl bg-[#10204d]/90 border border-[#60a5fa]/60 text-xs font-extrabold tracking-tight text-sky-100 whitespace-nowrap">
            Lobi Skuad 2–4 Kurir
          </div>
        )}

        {(errorMsg || voiceState.error) && (
          <div className="pointer-events-auto px-3 py-1.5 rounded-xl bg-rose-900 border-2 border-rose-400 text-xs text-rose-50 font-bold max-w-xs text-center shadow-lg">
            {errorMsg || voiceState.error}
          </div>
        )}
      </div>

      {/* TOP-RIGHT EDGE CLUSTER: Voice + Solo + Collapsible Setup/Chat Rail */}
      <div className="absolute top-[max(0.5rem,env(safe-area-inset-top))] right-[max(0.5rem,env(safe-area-inset-right))] z-20 flex flex-col items-end gap-1.5 pointer-events-auto max-h-[calc(100dvh-4.25rem)]">
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (!voiceState.enabled) onToggleVoice();
              else onToggleVoiceMute();
            }}
            title={
              !voiceState.enabled
                ? 'Aktifkan Obrolan Suara Room'
                : voiceState.micMuted
                  ? 'Mikrofon Bisu (Klik untuk buka)'
                  : 'Obrolan Suara Aktif (Klik untuk bisukan)'
            }
            className={`flex items-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-2 sm:px-2.5 rounded-xl border-2 text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
              voiceState.enabled && !voiceState.micMuted
                ? 'bg-emerald-400 text-slate-950 border-[#080d1e]'
                : voiceState.enabled
                  ? 'bg-amber-400 text-slate-950 border-[#080d1e]'
                  : 'bg-[#1f3d8a]/95 hover:bg-[#2a4fa8] border-[#60a5fa] text-white'
            }`}
          >
            {voiceState.enabled && !voiceState.micMuted ? (
              <Mic className="w-4 h-4 shrink-0" />
            ) : (
              <MicOff className="w-4 h-4 shrink-0" />
            )}
            <span className="hidden lg:inline">
              {!voiceState.enabled ? 'Mic Off' : voiceState.micMuted ? 'Mic Bisu' : 'Mic On'}
            </span>
          </button>

          {voiceState.enabled && (
            <button
              type="button"
              onClick={onToggleVoice}
              title="Matikan Voice"
              className="hidden sm:flex items-center justify-center min-h-[40px] px-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 border-2 border-[#080d1e] text-white text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              Putus
            </button>
          )}

          <button
            type="button"
            onClick={() => onStartPractice(activeRoute, activeCargo, profile.equippedSkin, activeModifier)}
            className="flex items-center gap-1.5 min-h-[38px] sm:min-h-[40px] px-2 sm:px-3 rounded-xl bg-[#1f3d8a]/95 hover:bg-[#2a4fa8] border-2 border-sky-400 text-sky-200 font-bold text-xs whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Uji Solo</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const next = !rightOpen;
              setRightOpen(next);
              if (next && typeof window !== 'undefined' && window.innerWidth < 768) {
                setLeftOpen(false);
              }
              if (next && dockTab === 'chat') setUnreadChat(0);
            }}
            className="flex items-center gap-1 min-h-[38px] sm:min-h-[40px] px-2 sm:px-2.5 rounded-xl bg-[#142a63]/95 hover:bg-[#1d3b87] border-2 border-[#080d1e] outline outline-1 outline-[#60a5fa] text-[11px] font-extrabold text-sky-100 cursor-pointer whitespace-nowrap shrink-0"
          >
            {rightOpen ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
            <span>Atur</span>
            {unreadChat > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-black leading-none">
                {unreadChat}
              </span>
            )}
          </button>
        </div>

        {rightOpen && (
          <div className="w-[232px] sm:w-[268px] unity-panel anime-halftone rounded-2xl p-2 space-y-2 shadow-xl max-h-[calc(100dvh-7.5rem)] flex flex-col">
            {/* Compact 4-Tab Bar */}
            <div className="grid grid-cols-4 gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setDockTab('cargo')}
                className={`flex items-center justify-center gap-1 min-h-[40px] px-1 rounded-xl text-[11px] font-extrabold border-2 border-[#080d1e] whitespace-nowrap cursor-pointer ${
                  dockTab === 'cargo'
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-[#102152] text-sky-100 hover:bg-[#1c3880]'
                }`}
              >
                <Package className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Muatan</span>
              </button>
              <button
                type="button"
                onClick={() => setDockTab('route')}
                className={`flex items-center justify-center gap-1 min-h-[40px] px-1 rounded-xl text-[11px] font-extrabold border-2 border-[#080d1e] whitespace-nowrap cursor-pointer ${
                  dockTab === 'route'
                    ? 'bg-sky-400 text-slate-950'
                    : 'bg-[#102152] text-sky-100 hover:bg-[#1c3880]'
                }`}
              >
                <Compass className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Rute</span>
              </button>
              <button
                type="button"
                onClick={() => setDockTab('skin')}
                className={`flex items-center justify-center gap-1 min-h-[40px] px-1 rounded-xl text-[11px] font-extrabold border-2 border-[#080d1e] whitespace-nowrap cursor-pointer ${
                  dockTab === 'skin'
                    ? 'bg-emerald-400 text-slate-950'
                    : 'bg-[#102152] text-sky-100 hover:bg-[#1c3880]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Skin</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDockTab('chat');
                  setUnreadChat(0);
                }}
                className={`relative flex items-center justify-center gap-1 min-h-[40px] px-1 rounded-xl text-[11px] font-extrabold border-2 border-[#080d1e] whitespace-nowrap cursor-pointer ${
                  dockTab === 'chat'
                    ? 'bg-violet-400 text-slate-950'
                    : 'bg-[#102152] text-sky-100 hover:bg-[#1c3880]'
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">Chat</span>
                {unreadChat > 0 && (
                  <span className="px-1 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black leading-none">
                    {unreadChat}
                  </span>
                )}
              </button>
            </div>

            {dockTab === 'cargo' && (
              <div className="space-y-2 overflow-y-auto pr-0.5 max-h-[40dvh]">
                <div className="space-y-1.5">
                  {CARGO_LIST.map((c) => {
                    const selected = activeCargo === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={!isHost}
                        onClick={() => {
                          if (room) onUpdateConfig(activeRoute, c.id, activeSkin, activeModifier);
                          else {
                            setLocalCargo(c.id);
                            onPreviewChange?.(c.id, activeSkin);
                          }
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded-xl border-2 transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#362c12] border-amber-400 text-white shadow-[0_2px_0_#080d1e]'
                            : 'unity-subpanel text-slate-100 hover:border-amber-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-extrabold truncate">{c.name}</span>
                          <span className="text-[10px] font-mono-num text-amber-300 font-bold shrink-0">
                            {c.massKg}kg
                          </span>
                        </div>
                        <p className="text-[10px] text-sky-200 leading-tight truncate">{c.subtitle}</p>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-1.5 border-t border-[#3b66bf]/60 space-y-1">
                  <div className="flex items-center justify-between px-0.5 text-[10px] font-extrabold uppercase tracking-wider text-sky-200">
                    <span>Loadout Modifikator</span>
                    <span className="text-amber-300">{CARGO_MODIFIERS[activeModifier].shortName}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {CARGO_MODIFIER_LIST.map((m) => {
                      const selected = activeModifier === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={!isHost}
                          onClick={() => {
                            if (room) onUpdateConfig(activeRoute, activeCargo, activeSkin, m.id);
                            else setLocalModifier(m.id);
                          }}
                          title={m.tagline}
                          style={{ borderColor: selected ? m.badgeHex : undefined }}
                          className={`px-1.5 py-1.5 rounded-xl border-2 text-center transition-colors cursor-pointer disabled:opacity-60 ${
                            selected
                              ? 'bg-[#10285e] text-white shadow-[0_2px_0_#080d1e]'
                              : 'unity-subpanel text-slate-200 hover:border-sky-300'
                          }`}
                        >
                          <div className="text-[10px] font-extrabold truncate">{m.shortName}</div>
                          <div className="text-[9px] font-mono-num text-sky-200 leading-tight mt-0.5">
                            {m.id === 'balanced'
                              ? '1.0x Skor'
                              : m.id === 'heavy_stability'
                                ? '-38% Goyang'
                                : '+35% Skor'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-sky-200/90 leading-snug px-0.5">
                    {CARGO_MODIFIERS[activeModifier].tagline}
                  </p>
                </div>
              </div>
            )}

            {dockTab === 'route' && (
              <div className="space-y-1.5 overflow-y-auto pr-0.5 max-h-[40dvh]">
                <div className="grid grid-cols-1 gap-1.5">
                  {ROUTE_LIST.map((r) => {
                    const selected = activeRoute === r.id;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        disabled={!isHost}
                        onClick={() => {
                          if (room) onUpdateConfig(r.id, activeCargo, activeSkin, activeModifier);
                          else setLocalRoute(r.id);
                        }}
                        className={`text-left px-2.5 py-1.5 rounded-xl border-2 transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#0e3268] border-amber-400 text-white shadow-[0_2px_0_#080d1e]'
                            : 'unity-subpanel text-slate-100 hover:border-sky-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-extrabold truncate">{r.name}</span>
                          <span className="text-[10px] font-mono-num text-sky-200 shrink-0">
                            {r.lengthMeters}m
                          </span>
                        </div>
                        <div className="text-[10px] text-sky-300 truncate">{r.category} · 6 Level</div>
                      </button>
                    );
                  })}
                </div>
                <RoutePreviewMap routeId={activeRoute} />
              </div>
            )}

            {dockTab === 'skin' && (
              <div className="space-y-1.5 overflow-y-auto pr-0.5 max-h-[38dvh]">
                {!firebaseUser && (
                  <button
                    type="button"
                    onClick={onSignInGoogle}
                    className="w-full flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 border-2 border-[#080d1e] text-xs font-extrabold cursor-pointer whitespace-nowrap"
                  >
                    <LogIn className="w-3.5 h-3.5 shrink-0" />
                    <span>Sinkron Skin Cloud</span>
                  </button>
                )}
                {CARGO_SKINS.map((skin) => {
                  const unlocked = profile.unlockedSkins.includes(skin.id);
                  const equipped = profile.equippedSkin === skin.id;
                  const roomActive = activeSkin === skin.id;
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => {
                        onEquipSkin(skin.id);
                        if (room && isHost) {
                          onUpdateConfig(activeRoute, activeCargo, skin.id, activeModifier);
                        } else {
                          onPreviewChange?.(activeCargo, skin.id);
                        }
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-xl border-2 transition-colors ${
                        !unlocked
                          ? 'bg-[#0c183c] border-[#26418a] text-sky-300/60 cursor-not-allowed'
                          : equipped || roomActive
                            ? 'bg-[#362c12] border-amber-400 text-white shadow-[0_2px_0_#080d1e] cursor-pointer'
                            : 'unity-subpanel text-slate-100 hover:border-amber-300 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0 border border-[#080d1e]"
                            style={{
                              background: `linear-gradient(135deg, ${skin.swatchHex}, ${skin.accentHex})`,
                            }}
                          />
                          <span className="text-[11px] font-extrabold truncate">{skin.name}</span>
                        </div>
                        {!unlocked ? (
                          <Lock className="w-3 h-3 text-sky-300/70 shrink-0" />
                        ) : equipped ? (
                          <span className="text-[10px] font-extrabold text-amber-300 shrink-0">Aktif</span>
                        ) : null}
                      </div>
                      <p className="text-[10px] leading-tight text-sky-200 truncate">
                        {unlocked ? skin.subtitle : skin.milestoneLabel}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {dockTab === 'chat' && (
              <div className="space-y-1.5 flex flex-col">
                <div className="flex items-center justify-between gap-1.5 text-[10px]">
                  <span
                    className={`font-bold truncate ${
                      voiceState.partnerSpeaking
                        ? 'text-emerald-300'
                        : voiceState.enabled
                          ? 'text-sky-200'
                          : 'text-slate-300'
                    }`}
                  >
                    {voiceState.partnerSpeaking
                      ? 'Partner bicara...'
                      : voiceState.enabled
                        ? voiceState.micMuted
                          ? 'Mic Bisu'
                          : 'Voice Aktif'
                        : 'Voice Off'}
                  </span>
                </div>

                <div className="flex gap-1 overflow-x-auto pb-0.5">
                  {QUICK_ROOM_CHATS.map((txt) => (
                    <button
                      key={txt}
                      type="button"
                      onClick={() => onSendRoomChat(txt)}
                      className="px-2 py-1 rounded-lg bg-[#1d3b87] hover:bg-[#274fb3] border border-[#60a5fa]/60 text-[10px] font-bold text-sky-100 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {txt}
                    </button>
                  ))}
                </div>

                <div
                  ref={chatScrollRef}
                  className="h-24 overflow-y-auto rounded-xl bg-[#0e1f4c] border border-[#3b66bf] px-2 py-1.5 space-y-1 text-[11px]"
                >
                  {chatMessages.length === 0 ? (
                    <p className="text-[10px] text-sky-300/80 italic">
                      {room
                        ? 'Kirim pesan atau nyalakan Mic untuk ngobrol...'
                        : 'Buat/gabung room untuk chat tim.'}
                    </p>
                  ) : (
                    chatMessages.map((msg) => (
                      <div key={msg.id} className="leading-snug break-words">
                        <span className={`font-extrabold mr-1 ${SLOT_THEME[msg.fromSlot].title}`}>
                          {msg.senderName}:
                        </span>
                        <span className="text-white">{msg.text}</span>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSubmitChat} className="flex gap-1.5">
                  <input
                    type="text"
                    maxLength={140}
                    placeholder="Ketik pesan..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    className="flex-1 min-w-0 min-h-[40px] px-2.5 rounded-xl bg-[#0e1f4c] border border-[#60a5fa] text-xs text-white placeholder:text-sky-300/60 focus:outline-none focus:border-amber-300"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim()}
                    aria-label="Kirim pesan"
                    className="flex items-center justify-center min-h-[40px] px-3 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 border border-[#080d1e] cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM-LEFT EDGE CTA WHEN SQUAD DRAWER COLLAPSED (MOBILE / COMPACT VIEWPORT) */}
      {!leftOpen && (
        <div className="absolute bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-[max(0.5rem,env(safe-area-inset-left))] pointer-events-auto">
          {!room ? (
            <button
              type="button"
              onClick={() => onCreateRoom(localRoute, localCargo, profile.equippedSkin, localModifier)}
              className="flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl unity-cta-primary font-extrabold text-xs cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>Buat Room</span>
            </button>
          ) : isHost ? (
            <button
              type="button"
              disabled={room.members.length < 2}
              onClick={onStartMatch}
              className="flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl unity-cta-primary disabled:bg-none disabled:bg-[#193275] disabled:text-sky-300/60 disabled:border-[#080d1e] disabled:shadow-none font-extrabold text-xs cursor-pointer whitespace-nowrap"
            >
              <Play className="w-4 h-4 shrink-0" />
              <span>{room.members.length < 2 ? 'Tunggu P2' : `MULAI (${room.members.length}P)`}</span>
            </button>
          ) : null}
        </div>
      )}

      {/* BOTTOM-CENTER / BOTTOM-RIGHT SAFE-AREA ROUTE & CARGO STATUS STRIP */}
      <div
        className={`absolute bottom-[max(0.5rem,env(safe-area-inset-bottom))] pointer-events-none ${
          !leftOpen
            ? 'right-[max(0.5rem,env(safe-area-inset-right))] sm:left-1/2 sm:right-auto sm:-translate-x-1/2'
            : 'left-1/2 -translate-x-1/2'
        }`}
      >
        <div className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#10204d]/95 border border-[#60a5fa]/60 text-[10px] sm:text-[11px] font-bold text-sky-100 whitespace-nowrap max-w-[54vw] sm:max-w-none truncate">
          {ROUTE_LIST.find((r) => r.id === activeRoute)?.name} ·{' '}
          {CARGO_LIST.find((c) => c.id === activeCargo)?.name} ·{' '}
          <span className="text-amber-300">{CARGO_MODIFIERS[activeModifier].shortName}</span>
        </div>
      </div>
    </div>
  );
}
