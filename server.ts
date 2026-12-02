import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  AUTO_SPEED_MS,
  checkCardWin,
  createShuffledBallPool,
  generateBingoCard,
  getRemainingToWin,
  sanitizePatternCoords,
} from './src/utils/bingoEngine.ts';
import type {
  AutoSpeed,
  BingoCardData,
  WinPattern,
} from './src/utils/bingoEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type RoomStatus = 'PLAYING' | 'PAUSED' | 'GAME_OVER';

interface ServerWinResult {
  playerId: string;
  playerName: string;
  cardId: string;
  cardNumber: number;
  patternLabel: string;
  winningCoords: string[];
}

interface ServerPlayer {
  id: string;
  secret: string;
  name: string;
  connected: boolean;
  cards: BingoCardData[];
  ws: WebSocket | null;
}

interface ServerRoom {
  code: string;
  hostToken: string;
  hostWs: WebSocket | null;
  status: RoomStatus;
  cardCount: number;
  winPattern: WinPattern;
  customPatternCoords: string[];
  autoDraw: boolean;
  autoSpeed: AutoSpeed;
  autoDaub: boolean;
  ballPool: number[];
  calledNumbers: number[];
  calledSet: Set<number>;
  elapsedSeconds: number;
  winResult: ServerWinResult | null;
  players: Map<string, ServerPlayer>;
  autoDrawTimer: ReturnType<typeof setInterval> | null;
  elapsedTimer: ReturnType<typeof setInterval> | null;
  hostDisconnectTimer: ReturnType<typeof setTimeout> | null;
  lastActivityAt: number;
}

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const HOST_DISCONNECT_GRACE_MS = 10_000;
const DEFAULT_HOST_PASSCODE_HASH =
  '3ecffa2c89a0ec11ce8542c49a00ddd81fa257c853c8d8a81b42d6ff36c22025';

const rooms = new Map<string, ServerRoom>();
let activeHostRoomCode: string | null = null;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function verifyHostPasscode(rawPassword: unknown): boolean {
  if (typeof rawPassword !== 'string' || rawPassword.length === 0 || rawPassword.length > 128) {
    return false;
  }
  const configured = process.env.HOST_PASSCODE?.trim();
  const expectedHex = configured ? sha256Hex(configured) : DEFAULT_HOST_PASSCODE_HASH;
  const candidateHex = sha256Hex(rawPassword);

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const candidateBuf = Buffer.from(candidateHex, 'hex');
  if (expectedBuf.length !== candidateBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, candidateBuf);
}

function hasActiveHostRoom(): boolean {
  return Boolean(activeHostRoomCode && rooms.has(activeHostRoomCode));
}

function closeRoom(code: string, reason = 'The Host ended the game.'): void {
  const room = rooms.get(code);
  if (!room) return;

  stopAutoDrawTimer(room);
  stopElapsedTimer(room);
  if (room.hostDisconnectTimer) {
    clearTimeout(room.hostDisconnectTimer);
    room.hostDisconnectTimer = null;
  }

  for (const player of room.players.values()) {
    sendJson(player.ws, {
      type: 'error',
      code: 'ROOM_CLOSED',
      message: reason,
    });
    if (player.ws && player.ws.readyState === WebSocket.OPEN) {
      player.ws.close();
    }
  }

  if (room.hostWs && room.hostWs.readyState === WebSocket.OPEN) {
    room.hostWs.close();
  }

  rooms.delete(code);
  if (activeHostRoomCode === code) {
    activeHostRoomCode = null;
  }
}

function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    const idx = crypto.randomInt(0, ROOM_CODE_CHARS.length);
    code += ROOM_CODE_CHARS[idx];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function isValidPattern(value: unknown): value is WinPattern {
  return (
    value === 'line' ||
    value === 'four_corners' ||
    value === 'blackout' ||
    value === 'custom'
  );
}

function isValidSpeed(value: unknown): value is AutoSpeed {
  return value === 'slow' || value === 'normal' || value === 'fast';
}

function sanitizePlayerName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 24);
}

function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function sendJson(ws: WebSocket | null, payload: unknown): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function buildHostStatePayload(room: ServerRoom) {
  const players = Array.from(room.players.values()).map((player) => {
    const closestRemaining = player.cards.reduce(
      (min, card) =>
        Math.min(min, getRemainingToWin(card, room.winPattern, room.customPatternCoords)),
      25
    );
    return {
      id: player.id,
      name: player.name,
      connected: player.connected,
      closestRemaining,
      cardCount: player.cards.length,
    };
  });

  return {
    type: 'host:state',
    state: {
      roomCode: room.code,
      status: room.status,
      cardCount: room.cardCount,
      winPattern: room.winPattern,
      customPatternCoords: room.customPatternCoords,
      autoDraw: room.autoDraw,
      autoSpeed: room.autoSpeed,
      autoDaub: room.autoDaub,
      calledNumbers: room.calledNumbers,
      remainingBalls: room.ballPool.length,
      elapsedSeconds: room.elapsedSeconds,
      winResult: room.winResult,
      players,
    },
  };
}

function buildPlayerStatePayload(room: ServerRoom, player: ServerPlayer) {
  return {
    type: 'player:state',
    state: {
      roomCode: room.code,
      status: room.status,
      winPattern: room.winPattern,
      customPatternCoords: room.customPatternCoords,
      autoDaub: room.autoDaub,
      playerId: player.id,
      playerName: player.name,
      calledNumbers: room.calledNumbers,
      elapsedSeconds: room.elapsedSeconds,
      cards: player.cards,
      winResult: room.winResult,
    },
  };
}

function broadcastRoomState(room: ServerRoom): void {
  sendJson(room.hostWs, buildHostStatePayload(room));
  for (const player of room.players.values()) {
    sendJson(player.ws, buildPlayerStatePayload(room, player));
  }
}

function stopAutoDrawTimer(room: ServerRoom): void {
  if (room.autoDrawTimer) {
    clearInterval(room.autoDrawTimer);
    room.autoDrawTimer = null;
  }
}

function stopElapsedTimer(room: ServerRoom): void {
  if (room.elapsedTimer) {
    clearInterval(room.elapsedTimer);
    room.elapsedTimer = null;
  }
}

function syncRoomTimers(room: ServerRoom): void {
  stopAutoDrawTimer(room);
  stopElapsedTimer(room);

  if (room.status === 'PLAYING') {
    room.elapsedTimer = setInterval(() => {
      if (room.status === 'PLAYING') {
        room.elapsedSeconds += 1;
        // Broadcast elapsed every second to keep host & players synced
        broadcastRoomState(room);
      }
    }, 1000);

    if (room.autoDraw && room.ballPool.length > 0) {
      room.autoDrawTimer = setInterval(() => {
        drawBallInRoom(room);
      }, AUTO_SPEED_MS[room.autoSpeed]);
    }
  }
}

function drawBallInRoom(room: ServerRoom): boolean {
  if (room.status !== 'PLAYING') return false;
  if (room.ballPool.length === 0) {
    room.autoDraw = false;
    syncRoomTimers(room);
    broadcastRoomState(room);
    return false;
  }

  const nextBall = room.ballPool.shift();
  if (nextBall === undefined) return false;

  room.calledNumbers.push(nextBall);
  room.calledSet.add(nextBall);
  room.lastActivityAt = Date.now();

  if (room.autoDaub) {
    for (const player of room.players.values()) {
      player.cards = player.cards.map((card) => ({
        ...card,
        grid: card.grid.map((row) =>
          row.map((cell) =>
            cell.value === nextBall && !cell.marked ? { ...cell, marked: true } : cell
          )
        ),
      }));
    }
  }

  if (room.ballPool.length === 0) {
    room.autoDraw = false;
    syncRoomTimers(room);
  }

  broadcastRoomState(room);
  sendJson(room.hostWs, { type: 'room:ball_drawn', ball: nextBall });
  for (const player of room.players.values()) {
    sendJson(player.ws, { type: 'room:ball_drawn', ball: nextBall });
  }
  return true;
}

function applyAutoDaubToAllPlayers(room: ServerRoom): void {
  for (const player of room.players.values()) {
    player.cards = player.cards.map((card) => ({
      ...card,
      grid: card.grid.map((row) =>
        row.map((cell) =>
          cell.value !== null && room.calledSet.has(cell.value) && !cell.marked
            ? { ...cell, marked: true }
            : cell
        )
      ),
    }));
  }
}

function generateCardsForPlayer(cardCount: number): BingoCardData[] {
  const cards: BingoCardData[] = [];
  for (let i = 1; i <= cardCount; i++) {
    cards.push(generateBingoCard(i));
  }
  return cards;
}

function startFreshRound(
  room: ServerRoom,
  options?: {
    cardCount?: number;
    winPattern?: WinPattern;
    customPatternCoords?: string[];
    autoDraw?: boolean;
    autoSpeed?: AutoSpeed;
    autoDaub?: boolean;
  }
): void {
  if (options?.cardCount !== undefined) room.cardCount = options.cardCount;
  if (options?.winPattern !== undefined) room.winPattern = options.winPattern;
  if (options?.customPatternCoords !== undefined) {
    room.customPatternCoords = options.customPatternCoords;
  }
  if (options?.autoDraw !== undefined) room.autoDraw = options.autoDraw;
  if (options?.autoSpeed !== undefined) room.autoSpeed = options.autoSpeed;
  if (options?.autoDaub !== undefined) room.autoDaub = options.autoDaub;

  room.ballPool = createShuffledBallPool();
  room.calledNumbers = [];
  room.calledSet = new Set();
  room.elapsedSeconds = 0;
  room.winResult = null;
  room.status = 'PLAYING';
  room.lastActivityAt = Date.now();

  for (const player of room.players.values()) {
    player.cards = generateCardsForPlayer(room.cardCount);
  }

  syncRoomTimers(room);
  broadcastRoomState(room);
}

// Cleanup stale rooms periodically
setInterval(() => {
  const cutoff = Date.now() - ROOM_TTL_MS;
  for (const [code, room] of rooms.entries()) {
    if (room.lastActivityAt < cutoff) {
      closeRoom(code, 'Room expired due to inactivity.');
    }
  }
}, 5 * 60 * 1000);

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/host-status', (_req, res) => {
    res.json({ hasActiveHost: hasActiveHostRoom() });
  });

  // Create a new hosted Bingo room (single host enforced, password required)
  app.post('/api/rooms', (req, res) => {
    if (!verifyHostPasscode(req.body?.password)) {
      res.status(401).json({ error: 'Invalid host password.' });
      return;
    }

    if (hasActiveHostRoom()) {
      res.status(409).json({
        error: 'A Host is already active in this game. Only 1 host is allowed at a time.',
      });
      return;
    }

    const rawCount = Number(req.body?.cardCount ?? 1);
    const cardCount = Number.isInteger(rawCount) && rawCount >= 1 && rawCount <= 4 ? rawCount : 1;
    const winPattern: WinPattern = isValidPattern(req.body?.winPattern)
      ? req.body.winPattern
      : 'line';
    const customPatternCoords = sanitizePatternCoords(req.body?.customPatternCoords);
    if (winPattern === 'custom' && customPatternCoords.length === 0) {
      res.status(400).json({ error: 'Select at least 1 square on the sample Bingo card.' });
      return;
    }
    const autoDraw = Boolean(req.body?.autoDraw);
    const autoSpeed: AutoSpeed = isValidSpeed(req.body?.autoSpeed)
      ? req.body.autoSpeed
      : 'normal';
    const autoDaub = Boolean(req.body?.autoDaub);

    const code = generateRoomCode();
    const hostToken = crypto.randomBytes(24).toString('hex');

    const room: ServerRoom = {
      code,
      hostToken,
      hostWs: null,
      status: 'PLAYING',
      cardCount,
      winPattern,
      customPatternCoords,
      autoDraw,
      autoSpeed,
      autoDaub,
      ballPool: createShuffledBallPool(),
      calledNumbers: [],
      calledSet: new Set(),
      elapsedSeconds: 0,
      winResult: null,
      players: new Map(),
      autoDrawTimer: null,
      elapsedTimer: null,
      hostDisconnectTimer: setTimeout(() => {
        const current = rooms.get(code);
        if (current && !current.hostWs) {
          closeRoom(code, 'Host did not connect.');
        }
      }, HOST_DISCONNECT_GRACE_MS),
      lastActivityAt: Date.now(),
    };

    rooms.set(code, room);
    activeHostRoomCode = code;
    syncRoomTimers(room);

    res.status(201).json({
      roomCode: code,
      hostToken,
    });
  });

  // Explicitly close hosted room (frees single-host lock immediately)
  app.post('/api/rooms/:code/close', (req, res) => {
    const code = sanitizeRoomCode(req.params.code);
    const room = rooms.get(code);
    if (!room) {
      res.json({ ok: true });
      return;
    }
    if (typeof req.body?.hostToken !== 'string' || req.body.hostToken !== room.hostToken) {
      res.status(401).json({ error: 'Unauthorized host token.' });
      return;
    }
    closeRoom(code);
    res.json({ ok: true });
  });

  // Check if a room exists
  app.get('/api/rooms/:code', (req, res) => {
    const code = sanitizeRoomCode(req.params.code);
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ error: 'Room not found. Check the 6-character room code.' });
      return;
    }

    res.json({
      roomCode: room.code,
      status: room.status,
      winPattern: room.winPattern,
      cardCount: room.cardCount,
      playerCount: room.players.size,
    });
  });

  // Join an existing room as a player and generate their random cards
  app.post('/api/rooms/:code/join', (req, res) => {
    const code = sanitizeRoomCode(req.params.code);
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ error: 'Room not found. Check the 6-character room code.' });
      return;
    }

    const name = sanitizePlayerName(req.body?.playerName);
    if (name.length < 1) {
      res.status(400).json({ error: 'Please enter a player name.' });
      return;
    }

    const playerId = crypto.randomUUID();
    const playerSecret = crypto.randomBytes(16).toString('hex');
    const cards = generateCardsForPlayer(room.cardCount);

    // If autoDaub is active, mark any already-called numbers on the newly dealt cards
    if (room.autoDaub && room.calledNumbers.length > 0) {
      for (const card of cards) {
        for (const row of card.grid) {
          for (const cell of row) {
            if (cell.value !== null && room.calledSet.has(cell.value)) {
              cell.marked = true;
            }
          }
        }
      }
    }

    const player: ServerPlayer = {
      id: playerId,
      secret: playerSecret,
      name,
      connected: false,
      cards,
      ws: null,
    };

    room.players.set(playerId, player);
    room.lastActivityAt = Date.now();
    sendJson(room.hostWs, buildHostStatePayload(room));

    res.status(201).json({
      roomCode: room.code,
      playerId,
      playerSecret,
    });
  });

  const httpServer = http.createServer(app);

  // WebSocket server mounted strictly at /ws
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: 64 * 1024,
  });

  wss.on('connection', (ws) => {
    let boundRoomCode: string | null = null;
    let boundRole: 'host' | 'player' | null = null;
    let boundPlayerId: string | null = null;

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawData.toString()) as Record<string, unknown>;
      } catch {
        sendJson(ws, { type: 'error', message: 'Invalid message format.' });
        return;
      }

      const type = msg.type;
      if (typeof type !== 'string') return;

      if (type === 'auth') {
        const roomCode = sanitizeRoomCode(msg.roomCode);
        const room = rooms.get(roomCode);
        if (!room) {
          sendJson(ws, { type: 'error', code: 'ROOM_NOT_FOUND', message: 'Room not found.' });
          return;
        }

        if (msg.role === 'host') {
          if (typeof msg.hostToken !== 'string' || msg.hostToken !== room.hostToken) {
            sendJson(ws, { type: 'error', code: 'UNAUTHORIZED', message: 'Invalid host credentials.' });
            return;
          }
          if (room.hostDisconnectTimer) {
            clearTimeout(room.hostDisconnectTimer);
            room.hostDisconnectTimer = null;
          }
          boundRoomCode = roomCode;
          boundRole = 'host';
          room.hostWs = ws;
          room.lastActivityAt = Date.now();
          sendJson(ws, buildHostStatePayload(room));
          return;
        }

        if (msg.role === 'player') {
          const playerId = typeof msg.playerId === 'string' ? msg.playerId : '';
          const playerSecret = typeof msg.playerSecret === 'string' ? msg.playerSecret : '';
          const player = room.players.get(playerId);
          if (!player || player.secret !== playerSecret) {
            sendJson(ws, { type: 'error', code: 'UNAUTHORIZED', message: 'Invalid player session.' });
            return;
          }
          boundRoomCode = roomCode;
          boundRole = 'player';
          boundPlayerId = playerId;
          player.ws = ws;
          player.connected = true;
          room.lastActivityAt = Date.now();
          sendJson(ws, buildPlayerStatePayload(room, player));
          sendJson(room.hostWs, buildHostStatePayload(room));
          return;
        }
        return;
      }

      if (!boundRoomCode || !boundRole) {
        sendJson(ws, { type: 'error', message: 'Not authenticated in a room.' });
        return;
      }

      const room = rooms.get(boundRoomCode);
      if (!room) {
        sendJson(ws, { type: 'error', code: 'ROOM_NOT_FOUND', message: 'Room closed.' });
        return;
      }

      room.lastActivityAt = Date.now();

      // HOST ACTIONS
      if (boundRole === 'host') {
        if (typeof msg.hostToken !== 'string' || msg.hostToken !== room.hostToken) {
          sendJson(ws, { type: 'error', message: 'Unauthorized host action.' });
          return;
        }

        switch (type) {
          case 'host:draw': {
            if (room.status !== 'PLAYING') return;
            drawBallInRoom(room);
            break;
          }

          case 'host:toggle_auto_draw': {
            if (room.status === 'GAME_OVER') return;
            room.autoDraw = !room.autoDraw;
            syncRoomTimers(room);
            broadcastRoomState(room);
            break;
          }

          case 'host:set_speed': {
            if (!isValidSpeed(msg.speed)) return;
            room.autoSpeed = msg.speed;
            syncRoomTimers(room);
            broadcastRoomState(room);
            break;
          }

          case 'host:toggle_auto_daub': {
            room.autoDaub = !room.autoDaub;
            if (room.autoDaub) {
              applyAutoDaubToAllPlayers(room);
            }
            broadcastRoomState(room);
            break;
          }

          case 'host:set_paused': {
            if (room.status === 'GAME_OVER') return;
            const paused = Boolean(msg.paused);
            room.status = paused ? 'PAUSED' : 'PLAYING';
            syncRoomTimers(room);
            broadcastRoomState(room);
            break;
          }

          case 'host:set_pattern': {
            if (!isValidPattern(msg.winPattern)) return;
            const coords = sanitizePatternCoords(msg.customPatternCoords);
            if (msg.winPattern === 'custom' && coords.length === 0) {
              sendJson(ws, {
                type: 'host:feedback',
                message: 'Select at least 1 square on the sample Bingo card.',
              });
              return;
            }
            room.winPattern = msg.winPattern;
            room.customPatternCoords = msg.winPattern === 'custom' ? coords : [];
            broadcastRoomState(room);
            break;
          }

          case 'host:new_round': {
            const rawCount = msg.cardCount !== undefined ? Number(msg.cardCount) : undefined;
            const cardCount =
              rawCount !== undefined && Number.isInteger(rawCount) && rawCount >= 1 && rawCount <= 4
                ? rawCount
                : undefined;
            const winPattern = isValidPattern(msg.winPattern) ? msg.winPattern : undefined;
            const customPatternCoords =
              msg.customPatternCoords !== undefined
                ? sanitizePatternCoords(msg.customPatternCoords)
                : undefined;
            if (
              winPattern === 'custom' &&
              (!customPatternCoords || customPatternCoords.length === 0)
            ) {
              sendJson(ws, {
                type: 'host:feedback',
                message: 'Select at least 1 square on the sample Bingo card.',
              });
              return;
            }
            const autoDraw = typeof msg.autoDraw === 'boolean' ? msg.autoDraw : undefined;
            const autoSpeed = isValidSpeed(msg.autoSpeed) ? msg.autoSpeed : undefined;
            const autoDaub = typeof msg.autoDaub === 'boolean' ? msg.autoDaub : undefined;

            startFreshRound(room, {
              cardCount,
              winPattern,
              customPatternCoords:
                winPattern && winPattern !== 'custom' ? [] : customPatternCoords,
              autoDraw,
              autoSpeed,
              autoDaub,
            });
            break;
          }

          case 'host:verify_bingo': {
            if (room.status !== 'PLAYING') return;
            for (const player of room.players.values()) {
              for (const card of player.cards) {
                const win = checkCardWin(
                  card,
                  room.winPattern,
                  room.calledSet,
                  room.customPatternCoords
                );
                if (win) {
                  room.winResult = {
                    playerId: player.id,
                    playerName: player.name,
                    cardId: win.cardId,
                    cardNumber: win.cardNumber,
                    patternLabel: win.patternLabel,
                    winningCoords: Array.from(win.winningCoords),
                  };
                  room.status = 'GAME_OVER';
                  room.autoDraw = false;
                  syncRoomTimers(room);
                  broadcastRoomState(room);
                  return;
                }
              }
            }

            if (room.players.size === 0) {
              sendJson(ws, {
                type: 'host:feedback',
                message: 'No players have joined this room yet.',
              });
              return;
            }

            let closest = 25;
            for (const player of room.players.values()) {
              for (const card of player.cards) {
                closest = Math.min(
                  closest,
                  getRemainingToWin(card, room.winPattern, room.customPatternCoords)
                );
              }
            }
            sendJson(ws, {
              type: 'host:feedback',
              message: `No winning cards yet — closest player needs ${closest} more ${
                closest === 1 ? 'square' : 'squares'
              }.`,
            });
            break;
          }

          case 'host:close_room': {
            closeRoom(room.code);
            break;
          }

          default:
            break;
        }
        return;
      }

      // PLAYER ACTIONS
      if (boundRole === 'player' && boundPlayerId) {
        const player = room.players.get(boundPlayerId);
        if (!player) return;

        switch (type) {
          case 'player:mark': {
            if (room.status !== 'PLAYING') return;
            const cardId = typeof msg.cardId === 'string' ? msg.cardId : '';
            const row = Number(msg.row);
            const col = Number(msg.col);
            if (
              !Number.isInteger(row) ||
              !Number.isInteger(col) ||
              row < 0 ||
              row > 4 ||
              col < 0 ||
              col > 4
            ) {
              return;
            }

            const card = player.cards.find((c) => c.id === cardId);
            if (!card) return;
            const cell = card.grid[row][col];
            if (cell.isFree || cell.value === null) return;

            if (!room.calledSet.has(cell.value)) {
              sendJson(ws, {
                type: 'player:uncalled_mark',
                cardId,
                row,
                col,
                message: `${cell.letter}-${cell.value} has not been called yet.`,
              });
              return;
            }

            cell.marked = !cell.marked;
            sendJson(ws, buildPlayerStatePayload(room, player));
            sendJson(room.hostWs, buildHostStatePayload(room));
            break;
          }

          case 'player:claim_bingo': {
            if (room.status !== 'PLAYING') return;

            for (const card of player.cards) {
              const win = checkCardWin(
                card,
                room.winPattern,
                room.calledSet,
                room.customPatternCoords
              );
              if (win) {
                room.winResult = {
                  playerId: player.id,
                  playerName: player.name,
                  cardId: win.cardId,
                  cardNumber: win.cardNumber,
                  patternLabel: win.patternLabel,
                  winningCoords: Array.from(win.winningCoords),
                };
                room.status = 'GAME_OVER';
                room.autoDraw = false;
                syncRoomTimers(room);
                broadcastRoomState(room);
                return;
              }
            }

            const closest = player.cards.reduce(
              (min, card) =>
                Math.min(min, getRemainingToWin(card, room.winPattern, room.customPatternCoords)),
              25
            );
            sendJson(ws, {
              type: 'player:feedback',
              message: `Not quite yet — closest card needs ${closest} more ${
                closest === 1 ? 'square' : 'squares'
              }.`,
            });
            break;
          }

          default:
            break;
        }
      }
    });

    ws.on('close', () => {
      if (!boundRoomCode) return;
      const room = rooms.get(boundRoomCode);
      if (!room) return;

      if (boundRole === 'host' && room.hostWs === ws) {
        room.hostWs = null;
        if (room.hostDisconnectTimer) {
          clearTimeout(room.hostDisconnectTimer);
        }
        const closingCode = room.code;
        room.hostDisconnectTimer = setTimeout(() => {
          const current = rooms.get(closingCode);
          if (current && !current.hostWs) {
            closeRoom(closingCode, 'Host disconnected.');
          }
        }, HOST_DISCONNECT_GRACE_MS);
      } else if (boundRole === 'player' && boundPlayerId) {
        const player = room.players.get(boundPlayerId);
        if (player && player.ws === ws) {
          player.ws = null;
          player.connected = false;
          sendJson(room.hostWs, buildHostStatePayload(room));
        }
      }
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path === '/ws') {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);

    // Fallback index.html if needed
    app.use('*', async (req, res, next) => {
      if (req.originalUrl.startsWith('/api/') || req.originalUrl.startsWith('/ws')) {
        next();
        return;
      }
      try {
        const template = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
        const html = await vite.transformIndexHtml(req.originalUrl, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  }

  const PORT = Number(process.env.PORT ?? 3000);
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Grand Parlour Bingo server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
