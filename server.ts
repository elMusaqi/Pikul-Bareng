import http from 'http';
import path from 'path';
import express from 'express';
import dotenv from 'dotenv';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);

type HairStyleId =
  | 'short_crop'
  | 'bob_cut'
  | 'ponytail'
  | 'curly_puff'
  | 'spiky'
  | 'hijab_wrap'
  | 'side_part';

type PlayerSlot = 1 | 2 | 3 | 4;
const MAX_PLAYERS_PER_ROOM = 4;

interface RoomMemberServer {
  playerId: string;
  rejoinToken: string;
  slot: PlayerSlot;
  avatar: Record<string, unknown>;
  ready: boolean;
  connected: boolean;
  disconnectTimeout: NodeJS.Timeout | null;
  ws: WebSocket | null;
}

interface RoomServer {
  code: string;
  seed: number;
  routeId: string;
  cargoType: string;
  cargoSkin: string;
  cargoModifier: string;
  status: 'waiting' | 'countdown' | 'playing' | 'finished';
  hostPlayerId: string;
  members: RoomMemberServer[];
  createdAt: number;
}

const rooms = new Map<string, RoomServer>();

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function serializeRoom(room: RoomServer) {
  return {
    code: room.code,
    seed: room.seed,
    routeId: room.routeId,
    cargoType: room.cargoType,
    cargoSkin: room.cargoSkin,
    cargoModifier: room.cargoModifier,
    status: room.status,
    hostPlayerId: room.hostPlayerId,
    members: room.members.map((m) => ({
      playerId: m.playerId,
      slot: m.slot,
      avatar: m.avatar,
      ready: m.ready,
      connected: m.connected,
    })),
  };
}

function broadcastRoom(room: RoomServer, payload: Record<string, unknown>, excludePlayerId?: string) {
  const raw = JSON.stringify(payload);
  for (const m of room.members) {
    if (m.playerId === excludePlayerId) continue;
    if (m.ws && m.ws.readyState === WebSocket.OPEN) {
      m.ws.send(raw);
    }
  }
}

function sendToPlayer(room: RoomServer, targetPlayerId: string, payload: Record<string, unknown>) {
  const target = room.members.find((m) => m.playerId === targetPlayerId);
  if (target?.ws && target.ws.readyState === WebSocket.OPEN) {
    target.ws.send(JSON.stringify(payload));
  }
}

function pickLowestFreeSlot(members: RoomMemberServer[]): PlayerSlot {
  const used = new Set(members.map((m) => m.slot));
  const candidates: PlayerSlot[] = [1, 2, 3, 4];
  for (const c of candidates) {
    if (!used.has(c)) return c;
  }
  return 4;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  // Gemini Vision Selfie-to-Chibi Trait Analyzer
  app.post('/api/avatar/analyze-selfie', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        error: 'GEMINI_API_KEY belum dikonfigurasi pada server. Silakan atur di Settings > Secrets atau sesuaikan avatar secara manual.',
      });
      return;
    }

    const { imageDataUrl } = req.body as { imageDataUrl?: string };
    if (!imageDataUrl || typeof imageDataUrl !== 'string') {
      res.status(400).json({ error: 'Data foto selfie tidak valid.' });
      return;
    }

    const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (!match) {
      res.status(400).json({ error: 'Format gambar harus berupa data URL base64.' });
      return;
    }

    const mimeType = match[1];
    const base64Data = match[2];

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            {
              text: [
                'Analisis foto selfie wajah ini untuk menghasilkan profil karakter 3D Chibi yang imut namun tetap mirip.',
                'Periksa apakah wajah terlihat jelas, cukup terang, menghadap depan, dan tidak terhalang.',
                'Ekstrak fitur wajah: gender presentation (male/female/neutral), hex warna kulit natural, gaya rambut yang paling cocok dari daftar: short_crop, bob_cut, ponytail, curly_puff, spiky, hijab_wrap, side_part, hex warna rambut, hex warna mata, bentuk mata (round/almond/bright), ketebalan alis (0.6-1.4), jenis kacamata (none/round/square), dan lebar senyum (0.7-1.3).',
              ].join(' '),
            },
          ],
        },
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              faceClear: { type: Type.BOOLEAN },
              qualityNote: { type: Type.STRING },
              gender: { type: Type.STRING },
              skinTone: { type: Type.STRING },
              blushColor: { type: Type.STRING },
              hairStyle: { type: Type.STRING },
              hairColor: { type: Type.STRING },
              eyeColor: { type: Type.STRING },
              eyeShape: { type: Type.STRING },
              eyebrowThick: { type: Type.NUMBER },
              glasses: { type: Type.STRING },
              smileWidth: { type: Type.NUMBER },
            },
            required: [
              'faceClear',
              'qualityNote',
              'gender',
              'skinTone',
              'blushColor',
              'hairStyle',
              'hairColor',
              'eyeColor',
              'eyeShape',
              'eyebrowThick',
              'glasses',
              'smileWidth',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as Record<string, unknown>;
      const validHair: HairStyleId[] = [
        'short_crop',
        'bob_cut',
        'ponytail',
        'curly_puff',
        'spiky',
        'hijab_wrap',
        'side_part',
      ];

      if (!validHair.includes(parsed.hairStyle as HairStyleId)) {
        parsed.hairStyle = parsed.gender === 'female' ? 'bob_cut' : 'short_crop';
      }

      res.json({ ok: true, traits: parsed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menganalisis foto selfie.';
      res.status(500).json({ error: `Analisis Gemini Vision gagal: ${msg}` });
    }
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    }
  });

  wss.on('connection', (ws) => {
    let attachedRoomCode: string | null = null;
    let attachedPlayerId: string | null = null;

    const sendSafe = (msg: Record<string, unknown>) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
      }
    };

    ws.on('message', (rawBuf) => {
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(rawBuf.toString());
      } catch {
        return;
      }

      const type = String(data.type || '');

      if (type === 'room:create') {
        const playerId = String(data.playerId || `p-${Math.random().toString(36).slice(2, 8)}`);
        const rejoinToken = `rt-${Math.random().toString(36).slice(2, 12)}`;
        const code = generateRoomCode();
        const seed = Math.floor(Math.random() * 999999) + 1;
        const avatar = (data.avatar as Record<string, unknown>) || {};

        const room: RoomServer = {
          code,
          seed,
          routeId: String(data.routeId || 'autumn'),
          cargoType: String(data.cargoType || 'glass'),
          cargoSkin: String(data.cargoSkin || 'classic'),
          cargoModifier: String(data.cargoModifier || 'balanced'),
          status: 'waiting',
          hostPlayerId: playerId,
          createdAt: Date.now(),
          members: [
            {
              playerId,
              rejoinToken,
              slot: 1,
              avatar,
              ready: true,
              connected: true,
              disconnectTimeout: null,
              ws,
            },
          ],
        };

        rooms.set(code, room);
        attachedRoomCode = code;
        attachedPlayerId = playerId;

        sendSafe({
          type: 'room:joined',
          room: serializeRoom(room),
          slot: 1,
          playerId,
          rejoinToken,
        });
        return;
      }

      if (type === 'room:join') {
        const code = String(data.code || '').trim().toUpperCase();
        const playerId = String(data.playerId || `p-${Math.random().toString(36).slice(2, 8)}`);
        const rejoinToken = data.rejoinToken ? String(data.rejoinToken) : null;
        const avatar = (data.avatar as Record<string, unknown>) || {};

        const room = rooms.get(code);
        if (!room) {
          sendSafe({ type: 'room:error', message: `Room "${code}" tidak ditemukan atau sudah berakhir.` });
          return;
        }

        // Check rejoin slot first
        const existingMember = room.members.find(
          (m) => (rejoinToken && m.rejoinToken === rejoinToken) || m.playerId === playerId,
        );
        if (existingMember) {
          if (existingMember.disconnectTimeout) {
            clearTimeout(existingMember.disconnectTimeout);
            existingMember.disconnectTimeout = null;
          }
          existingMember.ws = ws;
          existingMember.connected = true;
          if (Object.keys(avatar).length > 0) {
            existingMember.avatar = avatar;
          }
          attachedRoomCode = code;
          attachedPlayerId = existingMember.playerId;

          sendSafe({
            type: 'room:joined',
            room: serializeRoom(room),
            slot: existingMember.slot,
            playerId: existingMember.playerId,
            rejoinToken: existingMember.rejoinToken,
          });
          broadcastRoom(room, { type: 'room:updated', room: serializeRoom(room) });
          return;
        }

        // Enforce 2-4 player maximum per room
        if (room.members.length >= MAX_PLAYERS_PER_ROOM) {
          sendSafe({ type: 'room:error', message: `Room ${code} sudah penuh (maksimal ${MAX_PLAYERS_PER_ROOM} pemain).` });
          return;
        }

        const takenSlot = pickLowestFreeSlot(room.members);
        const newToken = `rt-${Math.random().toString(36).slice(2, 12)}`;
        room.members.push({
          playerId,
          rejoinToken: newToken,
          slot: takenSlot,
          avatar,
          ready: true,
          connected: true,
          disconnectTimeout: null,
          ws,
        });

        attachedRoomCode = code;
        attachedPlayerId = playerId;

        sendSafe({
          type: 'room:joined',
          room: serializeRoom(room),
          slot: takenSlot,
          playerId,
          rejoinToken: newToken,
        });
        broadcastRoom(room, { type: 'room:updated', room: serializeRoom(room) });
        return;
      }

      if (!attachedRoomCode || !attachedPlayerId) return;
      const room = rooms.get(attachedRoomCode);
      if (!room) return;

      if (type === 'room:config') {
        if (room.hostPlayerId !== attachedPlayerId) return;
        if (data.routeId) room.routeId = String(data.routeId);
        if (data.cargoType) room.cargoType = String(data.cargoType);
        if (data.cargoSkin) room.cargoSkin = String(data.cargoSkin);
        if (data.cargoModifier) room.cargoModifier = String(data.cargoModifier);
        broadcastRoom(room, { type: 'room:updated', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:leave') {
        room.members = room.members.filter((m) => m.playerId !== attachedPlayerId);
        if (room.members.length === 0) {
          rooms.delete(room.code);
        } else {
          if (room.hostPlayerId === attachedPlayerId) {
            room.hostPlayerId = room.members[0].playerId;
          }
          broadcastRoom(room, { type: 'room:updated', room: serializeRoom(room) });
        }
        attachedRoomCode = null;
        return;
      }

      if (type === 'room:ready') {
        const member = room.members.find((m) => m.playerId === attachedPlayerId);
        if (member) {
          member.ready = Boolean(data.ready);
          if (data.avatar) member.avatar = data.avatar as Record<string, unknown>;
          broadcastRoom(room, { type: 'room:updated', room: serializeRoom(room) });
        }
        return;
      }

      if (type === 'room:start') {
        if (room.hostPlayerId !== attachedPlayerId) return;
        if (room.members.length < 2) {
          sendSafe({ type: 'room:error', message: 'Butuh minimal 2 pemain (maks 4) di dalam room untuk memulai misi.' });
          return;
        }
        room.seed = Math.floor(Math.random() * 999999) + 1;
        room.status = 'playing';
        broadcastRoom(room, {
          type: 'room:started',
          room: serializeRoom(room),
          startAt: Date.now() + 250,
        });
        return;
      }

      if (type === 'room:restart') {
        if (room.hostPlayerId !== attachedPlayerId) return;
        room.seed = Math.floor(Math.random() * 999999) + 1;
        room.status = 'playing';
        broadcastRoom(room, {
          type: 'room:started',
          room: serializeRoom(room),
          startAt: Date.now() + 200,
        });
        return;
      }

      // Relay WebRTC SDP/ICE and fallback game packets directly to target or room peers
      if (
        type === 'rtc:offer' ||
        type === 'rtc:answer' ||
        type === 'rtc:ice' ||
        type === 'game:input' ||
        type === 'game:sim' ||
        type === 'game:ping' ||
        type === 'game:chat' ||
        type === 'game:highfive' ||
        type === 'game:emote' ||
        type === 'game:proximity_emote' ||
        type === 'game:player_emoji' ||
        type === 'game:voice_state' ||
        type === 'game:heartbeat'
      ) {
        if (type === 'game:heartbeat') {
          sendSafe({ type: 'game:heartbeat_ack', t: data.t });
          return;
        }
        const sender = room.members.find((m) => m.playerId === attachedPlayerId);
        const enriched = {
          ...data,
          fromPlayerId: attachedPlayerId,
          fromSlot: sender?.slot ?? 1,
        };
        if (typeof data.targetPlayerId === 'string' && data.targetPlayerId.length > 0) {
          sendToPlayer(room, data.targetPlayerId, enriched);
        } else {
          broadcastRoom(room, enriched, attachedPlayerId);
        }
      }
    });

    ws.on('close', () => {
      if (!attachedRoomCode || !attachedPlayerId) return;
      const room = rooms.get(attachedRoomCode);
      if (!room) return;
      const member = room.members.find((m) => m.playerId === attachedPlayerId);
      if (!member) return;

      member.connected = false;
      member.ws = null;
      broadcastRoom(room, { type: 'room:updated', room: serializeRoom(room) });

      // 15-second cellular grace period for rejoin
      member.disconnectTimeout = setTimeout(() => {
        const currentRoom = rooms.get(attachedRoomCode!);
        if (!currentRoom) return;
        currentRoom.members = currentRoom.members.filter((m) => m.playerId !== member.playerId);
        if (currentRoom.members.length === 0) {
          rooms.delete(currentRoom.code);
        } else {
          if (currentRoom.hostPlayerId === member.playerId) {
            currentRoom.hostPlayerId = currentRoom.members[0].playerId;
          }
          broadcastRoom(currentRoom, { type: 'room:updated', room: serializeRoom(currentRoom) });
        }
      }, 15000);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    if (process.env.DISABLE_HMR === 'true') {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`import "/@vite/env";
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== "undefined") {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
const cspNonce = typeof document !== "undefined" ? document.querySelector("meta[property=csp-nonce]")?.nonce : undefined;
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (cspNonce) style.setAttribute("nonce", cspNonce);
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`).forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return \`\${pathname}?\${queryToInject}\${search ? "&" + search.slice(1) : ""}\${hash || ""}\`;
}
export class ErrorOverlay {}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: process.env.DISABLE_HMR === 'true' ? false : { server },
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Pikul Bareng server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
