import type {
  AvatarConfig,
  CargoModifierId,
  CargoSkinId,
  CargoType,
  ChatMessageEvent,
  ExpressionState,
  HighFiveEvent,
  PingEvent,
  PlayerEmojiEvent,
  PlayerInputState,
  PlayerSlot,
  ProximityEmoteEvent,
  RandomWeatherEvent,
  RoomInfo,
  RoomMember,
  RouteThemeId,
  VictoryEmoteEvent,
} from '../types/game';

export interface SimPlayerSyncState {
  slot: PlayerSlot;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  grounded: boolean;
  bracing: boolean;
  hanging: boolean;
  pulling: boolean;
  resisting?: boolean;
  expr?: ExpressionState;
}

export interface SimSyncPacket {
  elapsedSec: number;
  p1: { x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; grounded: boolean; bracing: boolean };
  p2: { x: number; y: number; z: number; vx: number; vy: number; vz: number; yaw: number; grounded: boolean; bracing: boolean };
  players?: SimPlayerSyncState[];
  p1H?: boolean;
  p2H?: boolean;
  p1Pull?: boolean;
  p2Pull?: boolean;
  hangingSlot?: PlayerSlot | null;
  rProg?: number;
  pivot?: { x: number; y: number; z: number } | null;
  pivotTension?: number;
  cargo: {
    x: number;
    y: number;
    z: number;
    pitch: number;
    roll: number;
    yaw: number;
    integrity: number;
    crackStage: 0 | 1 | 2 | 3;
    stress: number;
    springX?: number;
    springY?: number;
    springZ?: number;
    springPitch?: number;
    springRoll?: number;
    wobblePitch?: number;
    wobbleRoll?: number;
    wobbleIntensity?: number;
  };
  weatherEvent?: RandomWeatherEvent | null;
  outcome: 'playing' | 'victory' | 'broken' | 'dropped';
}

export interface MultiplayerCallbacks {
  onRoomUpdated: (room: RoomInfo, mySlot: PlayerSlot, myPlayerId: string) => void;
  onGameStarted: (room: RoomInfo) => void;
  onRemoteInput: (input: PlayerInputState, fromSlot: PlayerSlot) => void;
  onRemoteSimSync: (packet: SimSyncPacket) => void;
  onRemotePing: (ping: PingEvent) => void;
  onRemoteChat?: (chat: ChatMessageEvent) => void;
  onRemoteHighFive?: (ev: HighFiveEvent) => void;
  onRemoteEmote?: (ev: VictoryEmoteEvent) => void;
  onRemoteProximityEmote?: (ev: ProximityEmoteEvent) => void;
  onRemotePlayerEmoji?: (ev: PlayerEmojiEvent) => void;
  onRemoteVoiceStream?: (stream: MediaStream, fromPlayerId: string) => void;
  onRemoteVoiceState?: (state: { fromPlayerId?: string; speaking: boolean; muted: boolean }) => void;
  onError: (message: string) => void;
  onLatencyUpdate: (pingMs: number, usingWebRtc: boolean) => void;
}

interface PeerEntry {
  remotePlayerId: string;
  slot: PlayerSlot;
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  dcOpen: boolean;
  voiceSenders: RTCRtpSender[];
  makingOffer: boolean;
  isInitiator: boolean;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private peers = new Map<string, PeerEntry>();
  private callbacks: MultiplayerCallbacks;

  private playerId: string;
  private roomCode: string | null = null;
  private rejoinToken: string | null = null;
  private mySlot: PlayerSlot = 1;
  private currentMembers: RoomMember[] = [];
  private heartbeatInterval: number | null = null;
  private reconnectTimeout: number | null = null;
  private intentionallyClosed = false;

  // WebRTC Voice state
  private pendingVoiceStream: MediaStream | null = null;
  private pendingWsQueue: string[] = [];

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
    const savedId = sessionStorage.getItem('pikul_player_id');
    if (savedId) {
      this.playerId = savedId;
    } else {
      this.playerId = `kurir-${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem('pikul_player_id', this.playerId);
    }
  }

  public getPlayerId(): string {
    return this.playerId;
  }

  public hasAnyDataChannelOpen(): boolean {
    for (const p of this.peers.values()) {
      if (p.dcOpen) return true;
    }
    return false;
  }

  public connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }

    this.intentionallyClosed = false;
    return new Promise((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.startHeartbeat();
        if (this.roomCode && this.rejoinToken) {
          this.sendWs({
            type: 'room:join',
            code: this.roomCode,
            playerId: this.playerId,
            rejoinToken: this.rejoinToken,
          });
        }
        while (this.pendingWsQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
          const item = this.pendingWsQueue.shift();
          if (item) ws.send(item);
        }
        resolve();
      };

      ws.onerror = () => {
        reject(new Error('Koneksi WebSocket gagal.'));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          this.handleMessage(msg);
        } catch {
          // ignore malformed packet
        }
      };

      ws.onclose = () => {
        this.stopHeartbeat();
        for (const p of this.peers.values()) {
          p.dcOpen = false;
        }
        if (!this.intentionallyClosed && this.roomCode) {
          this.reconnectTimeout = window.setTimeout(() => {
            this.connect().catch(() => {});
          }, 1200);
        }
      };
    });
  }

  public disconnect() {
    this.intentionallyClosed = true;
    this.roomCode = null;
    this.rejoinToken = null;
    this.currentMembers = [];
    this.pendingWsQueue = [];
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    this.stopHeartbeat();
    this.closeAllPeers();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.heartbeatInterval = window.setInterval(() => {
      this.sendWs({ type: 'game:heartbeat', t: performance.now() });
    }, 3000);
  }

  private stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  private sendWs(payload: Record<string, unknown>) {
    const raw = JSON.stringify(payload);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(raw);
    } else if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      if (this.pendingWsQueue.length < 32) this.pendingWsQueue.push(raw);
    }
  }

  private sendFast(payload: Record<string, unknown>) {
    const raw = JSON.stringify(payload);
    let sentAllOverDc = this.peers.size > 0;
    for (const peer of this.peers.values()) {
      if (peer.dc && peer.dcOpen && peer.dc.readyState === 'open') {
        try {
          peer.dc.send(raw);
        } catch {
          sentAllOverDc = false;
        }
      } else {
        sentAllOverDc = false;
      }
    }
    if (!sentAllOverDc) {
      this.sendWs(payload);
    }
  }

  public async createRoom(
    avatar: AvatarConfig,
    routeId: RouteThemeId,
    cargoType: CargoType,
    cargoSkin: CargoSkinId = 'classic',
    cargoModifier: CargoModifierId = 'balanced',
  ) {
    await this.connect();
    this.sendWs({
      type: 'room:create',
      playerId: this.playerId,
      avatar,
      routeId,
      cargoType,
      cargoSkin,
      cargoModifier,
    });
  }

  public async joinRoom(code: string, avatar: AvatarConfig) {
    await this.connect();
    const savedToken = sessionStorage.getItem(`pikul_rejoin_${code.toUpperCase()}`);
    this.sendWs({
      type: 'room:join',
      code: code.toUpperCase(),
      playerId: this.playerId,
      rejoinToken: savedToken || undefined,
      avatar,
    });
  }

  public leaveRoom() {
    this.sendWs({ type: 'room:leave' });
    this.roomCode = null;
    this.rejoinToken = null;
    this.currentMembers = [];
    this.pendingVoiceStream = null;
    this.closeAllPeers();
  }

  public updateConfig(
    routeId: RouteThemeId,
    cargoType: CargoType,
    cargoSkin?: CargoSkinId,
    cargoModifier?: CargoModifierId,
  ) {
    this.sendWs({ type: 'room:config', routeId, cargoType, cargoSkin, cargoModifier });
  }

  public setReady(ready: boolean, avatar: AvatarConfig) {
    this.sendWs({ type: 'room:ready', ready, avatar });
  }

  public startGame() {
    this.sendWs({ type: 'room:start' });
  }

  public restartGame() {
    this.sendWs({ type: 'room:restart' });
  }

  public sendInput(input: PlayerInputState) {
    this.sendFast({ type: 'game:input', input, fromSlot: this.mySlot });
  }

  public sendSimSync(packet: SimSyncPacket) {
    this.sendFast({ type: 'game:sim', packet });
  }

  public sendPing(ping: PingEvent) {
    this.sendFast({ type: 'game:ping', ping });
  }

  public sendChat(chat: ChatMessageEvent) {
    this.sendWs({ type: 'game:chat', chat });
  }

  public sendHighFive(ev: HighFiveEvent) {
    this.sendFast({ type: 'game:highfive', highFive: ev });
  }

  public sendVictoryEmote(ev: VictoryEmoteEvent) {
    this.sendFast({ type: 'game:emote', emote: ev });
  }

  public sendProximityEmote(ev: ProximityEmoteEvent) {
    this.sendFast({ type: 'game:proximity_emote', proximityEmote: ev });
  }

  public sendPlayerEmoji(ev: PlayerEmojiEvent) {
    this.sendFast({ type: 'game:player_emoji', playerEmoji: ev });
  }

  public sendVoiceState(speaking: boolean, muted: boolean) {
    this.sendFast({ type: 'game:voice_state', speaking, muted, fromPlayerId: this.playerId });
  }

  public async attachVoiceTrack(stream: MediaStream) {
    this.pendingVoiceStream = stream;
    for (const peer of this.peers.values()) {
      for (const sender of peer.voiceSenders) {
        try {
          peer.pc.removeTrack(sender);
        } catch {
          // ignore
        }
      }
      peer.voiceSenders = [];
      for (const track of stream.getAudioTracks()) {
        peer.voiceSenders.push(peer.pc.addTrack(track, stream));
      }
      await this.renegotiatePeer(peer);
    }
  }

  public async detachVoiceTrack(renegotiate = true) {
    for (const peer of this.peers.values()) {
      if (peer.voiceSenders.length > 0) {
        for (const sender of peer.voiceSenders) {
          try {
            peer.pc.removeTrack(sender);
          } catch {
            // ignore
          }
        }
        peer.voiceSenders = [];
        if (renegotiate) {
          await this.renegotiatePeer(peer);
        }
      }
    }
    if (renegotiate) {
      this.pendingVoiceStream = null;
    }
  }

  private async renegotiatePeer(peer: PeerEntry) {
    if (peer.makingOffer) return;
    try {
      peer.makingOffer = true;
      const offer = await peer.pc.createOffer();
      if (peer.pc.signalingState !== 'stable') return;
      await peer.pc.setLocalDescription(offer);
      this.sendWs({
        type: 'rtc:offer',
        targetPlayerId: peer.remotePlayerId,
        sdp: offer,
      });
    } catch {
      // ignore transient negotiation conflict
    } finally {
      peer.makingOffer = false;
    }
  }

  private syncPeersFromRoom(members: RoomMember[]) {
    this.currentMembers = members;
    const activeIds = new Set(members.filter((m) => m.playerId !== this.playerId && m.connected).map((m) => m.playerId));

    // Prune peers who left
    for (const id of Array.from(this.peers.keys())) {
      if (!activeIds.has(id)) {
        this.closePeer(id);
      }
    }

    // Create WebRTC connections for new or broken peers
    for (const member of members) {
      if (member.playerId === this.playerId || !member.connected) continue;
      const existing = this.peers.get(member.playerId);
      if (
        !existing ||
        existing.pc.iceConnectionState === 'failed' ||
        existing.pc.iceConnectionState === 'closed'
      ) {
        const isInitiator = this.playerId < member.playerId;
        this.setupPeerRtc(member.playerId, member.slot, isInitiator);
      }
    }
  }

  private async setupPeerRtc(remotePlayerId: string, slot: PlayerSlot, isInitiator: boolean) {
    this.closePeer(remotePlayerId);
    try {
      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun2.l.google.com:19302' },
          { urls: 'stun:stun3.l.google.com:19302' },
          { urls: 'stun:stun.cloudflare.com:3478' },
        ],
      });

      const entry: PeerEntry = {
        remotePlayerId,
        slot,
        pc,
        dc: null,
        dcOpen: false,
        voiceSenders: [],
        makingOffer: false,
        isInitiator,
      };
      this.peers.set(remotePlayerId, entry);

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          this.sendWs({
            type: 'rtc:ice',
            targetPlayerId: remotePlayerId,
            candidate: e.candidate,
          });
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'disconnected') {
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
          if (entry.isInitiator) {
            this.renegotiatePeer(entry);
          }
        }
      };

      pc.ontrack = (e) => {
        const stream = e.streams?.[0] || new MediaStream([e.track]);
        this.callbacks.onRemoteVoiceStream?.(stream, remotePlayerId);
      };

      const bindChannel = (channel: RTCDataChannel) => {
        entry.dc = channel;
        channel.onopen = () => {
          entry.dcOpen = true;
          this.callbacks.onLatencyUpdate(18, true);
        };
        channel.onclose = () => {
          entry.dcOpen = false;
          this.callbacks.onLatencyUpdate(36, this.hasAnyDataChannelOpen());
        };
        channel.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
            this.handleMessage(msg);
          } catch {
            // ignore
          }
        };
      };

      if (this.pendingVoiceStream) {
        for (const track of this.pendingVoiceStream.getAudioTracks()) {
          entry.voiceSenders.push(pc.addTrack(track, this.pendingVoiceStream));
        }
      }

      if (isInitiator) {
        const dc = pc.createDataChannel('pikul-sync', { ordered: false, maxRetransmits: 0 });
        bindChannel(dc);
        entry.makingOffer = true;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        entry.makingOffer = false;
        this.sendWs({
          type: 'rtc:offer',
          targetPlayerId: remotePlayerId,
          sdp: offer,
        });
      } else {
        pc.ondatachannel = (ev) => {
          bindChannel(ev.channel);
        };
      }
      return entry;
    } catch {
      return null;
    }
  }

  private closePeer(remotePlayerId: string) {
    const entry = this.peers.get(remotePlayerId);
    if (!entry) return;
    entry.dcOpen = false;
    if (entry.dc) {
      entry.dc.close();
    }
    entry.pc.close();
    this.peers.delete(remotePlayerId);
  }

  private closeAllPeers() {
    for (const id of Array.from(this.peers.keys())) {
      this.closePeer(id);
    }
  }

  private async handleMessage(msg: Record<string, unknown>) {
    const type = String(msg.type || '');

    if (type === 'room:joined') {
      const room = msg.room as RoomInfo;
      this.roomCode = room.code;
      this.mySlot = (msg.slot as PlayerSlot) || 1;
      this.rejoinToken = String(msg.rejoinToken || '');
      sessionStorage.setItem(`pikul_rejoin_${room.code}`, this.rejoinToken);
      this.callbacks.onRoomUpdated(room, this.mySlot, this.playerId);
      this.syncPeersFromRoom(room.members);
      return;
    }

    if (type === 'room:updated') {
      const room = msg.room as RoomInfo;
      const me = room.members.find((m) => m.playerId === this.playerId);
      if (me) this.mySlot = me.slot;
      this.callbacks.onRoomUpdated(room, this.mySlot, this.playerId);
      this.syncPeersFromRoom(room.members);
      return;
    }

    if (type === 'room:started') {
      const room = msg.room as RoomInfo;
      this.callbacks.onGameStarted(room);
      return;
    }

    if (type === 'room:error') {
      this.callbacks.onError(String(msg.message || 'Terjadi kesalahan room.'));
      return;
    }

    if (type === 'rtc:offer') {
      const fromPlayerId = String(msg.fromPlayerId || '');
      if (!fromPlayerId) return;
      let peer = this.peers.get(fromPlayerId);
      if (!peer) {
        const slot = (msg.fromSlot as PlayerSlot) || (this.currentMembers.find((m) => m.playerId === fromPlayerId)?.slot ?? 2);
        peer = (await this.setupPeerRtc(fromPlayerId, slot, false)) ?? undefined;
      }
      if (peer) {
        const offerCollision = peer.makingOffer || peer.pc.signalingState !== 'stable';
        const polite = this.playerId > fromPlayerId;
        if (offerCollision && !polite) {
          return;
        }
        if (offerCollision) {
          await peer.pc.setLocalDescription({ type: 'rollback' });
        }
        await peer.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
        const answer = await peer.pc.createAnswer();
        await peer.pc.setLocalDescription(answer);
        this.sendWs({
          type: 'rtc:answer',
          targetPlayerId: fromPlayerId,
          sdp: answer,
        });
      }
      return;
    }

    if (type === 'rtc:answer') {
      const fromPlayerId = String(msg.fromPlayerId || '');
      const peer = this.peers.get(fromPlayerId);
      if (peer && peer.pc.signalingState === 'have-local-offer') {
        await peer.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp as RTCSessionDescriptionInit));
      }
      return;
    }

    if (type === 'rtc:ice') {
      const fromPlayerId = String(msg.fromPlayerId || '');
      const peer = this.peers.get(fromPlayerId);
      if (peer && msg.candidate) {
        try {
          await peer.pc.addIceCandidate(new RTCIceCandidate(msg.candidate as RTCIceCandidateInit));
        } catch {
          // ignore stale ICE
        }
      }
      return;
    }

    if (type === 'game:input') {
      const fromSlot = (msg.fromSlot as PlayerSlot) || 2;
      this.callbacks.onRemoteInput(msg.input as PlayerInputState, fromSlot);
      return;
    }

    if (type === 'game:sim') {
      this.callbacks.onRemoteSimSync(msg.packet as SimSyncPacket);
      return;
    }

    if (type === 'game:ping') {
      this.callbacks.onRemotePing(msg.ping as PingEvent);
      return;
    }

    if (type === 'game:chat') {
      this.callbacks.onRemoteChat?.(msg.chat as ChatMessageEvent);
      return;
    }

    if (type === 'game:highfive') {
      this.callbacks.onRemoteHighFive?.(msg.highFive as HighFiveEvent);
      return;
    }

    if (type === 'game:emote') {
      this.callbacks.onRemoteEmote?.(msg.emote as VictoryEmoteEvent);
      return;
    }

    if (type === 'game:proximity_emote') {
      this.callbacks.onRemoteProximityEmote?.(msg.proximityEmote as ProximityEmoteEvent);
      return;
    }

    if (type === 'game:player_emoji') {
      this.callbacks.onRemotePlayerEmoji?.(msg.playerEmoji as PlayerEmojiEvent);
      return;
    }

    if (type === 'game:voice_state') {
      this.callbacks.onRemoteVoiceState?.({
        fromPlayerId: typeof msg.fromPlayerId === 'string' ? msg.fromPlayerId : undefined,
        speaking: Boolean(msg.speaking),
        muted: Boolean(msg.muted),
      });
      return;
    }

    if (type === 'game:heartbeat_ack') {
      const rtt = Math.max(4, Math.round(performance.now() - Number(msg.t || 0)));
      this.callbacks.onLatencyUpdate(rtt, this.hasAnyDataChannelOpen());
    }
  }
}
