import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, KeyRound, ShieldCheck, Users, Volume2, VolumeX, X } from 'lucide-react';
import { HostRoomState, HostView } from './components/HostView';
import { PlayerRoomState, PlayerView } from './components/PlayerView';
import { SamplePatternCard } from './components/SamplePatternCard';
import { AutoSpeed, WinPattern } from './utils/bingoEngine';
import {
  playBallDrawSound,
  playBingoWinSound,
  playDaubSound,
  playInvalidTapSound,
} from './utils/soundEffects';

const FELT_BG_IMAGE = '/src/assets/images/bingo_hall_felt_table_1796176289388.jpg';

type RoleSession =
  | {
      role: 'host';
      roomCode: string;
      hostToken: string;
    }
  | {
      role: 'player';
      roomCode: string;
      playerId: string;
      playerSecret: string;
    };

function getInitialRoomCodeFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('room') ?? '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export default function App() {
  const initialRoomParam = getInitialRoomCodeFromUrl();

  // Role login selection: null = choose Host or Player
  const [loginRole, setLoginRole] = useState<'host' | 'player' | null>(
    initialRoomParam ? 'player' : null
  );
  const [hasActiveHost, setHasActiveHost] = useState<boolean>(false);

  // Host login & setup fields
  const [hostPassword, setHostPassword] = useState<string>('');
  const [cardCount, setCardCount] = useState<number>(1);
  const [winPattern, setWinPattern] = useState<WinPattern>('line');
  const [customPatternCoords, setCustomPatternCoords] = useState<string[]>([]);
  const [autoDraw, setAutoDraw] = useState<boolean>(false);
  const [autoSpeed, setAutoSpeed] = useState<AutoSpeed>('normal');
  const [autoDaub, setAutoDaub] = useState<boolean>(false);

  // Player join fields
  const [joinRoomCode, setJoinRoomCode] = useState<string>(initialRoomParam);
  const [joinPlayerName, setJoinPlayerName] = useState<string>('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [hostError, setHostError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Active multiplayer session
  const [activeRole, setActiveRole] = useState<'host' | 'player' | null>(null);
  const [hostState, setHostState] = useState<HostRoomState | null>(null);
  const [playerState, setPlayerState] = useState<PlayerRoomState | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [showRulesModal, setShowRulesModal] = useState<boolean>(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [shakingCellKey, setShakingCellKey] = useState<string | null>(null);
  const [feltLoaded, setFeltLoaded] = useState<boolean>(true);

  const sessionRef = useRef<RoleSession | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  const prevStatusRef = useRef<string | null>(null);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const refreshHostStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/host-status');
      if (!res.ok) return;
      const data = (await res.json()) as { hasActiveHost?: boolean };
      setHasActiveHost(Boolean(data.hasActiveHost));
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  useEffect(() => {
    if (activeRole !== null) return;
    refreshHostStatus();
    const timer = window.setInterval(refreshHostStatus, 4000);
    return () => window.clearInterval(timer);
  }, [activeRole, refreshHostStatus]);

  const showTransientFeedback = useCallback((msg: string) => {
    setFeedbackMessage(msg);
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedbackMessage(null);
    }, 2600);
  }, []);

  const triggerCellShake = useCallback((key: string) => {
    setShakingCellKey(key);
    if (shakeTimerRef.current) {
      window.clearTimeout(shakeTimerRef.current);
    }
    shakeTimerRef.current = window.setTimeout(() => {
      setShakingCellKey(null);
    }, 250);
  }, []);

  const disconnectSession = useCallback(async () => {
    const activeSession = sessionRef.current;
    sessionRef.current = null;

    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    if (activeSession?.role === 'host') {
      try {
        await fetch(`/api/rooms/${encodeURIComponent(activeSession.roomCode)}/close`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hostToken: activeSession.hostToken }),
        });
      } catch {
        // WS close below will also trigger grace cleanup
      }
    }

    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }

    prevStatusRef.current = null;
    setActiveRole(null);
    setHostState(null);
    setPlayerState(null);
    setFeedbackMessage(null);
    setHostPassword('');
    setLoginRole(null);
    refreshHostStatus();
  }, [refreshHostStatus]);

  const sendWsMessage = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const session = sessionRef.current;
    if (!session) return;

    if (session.role === 'host') {
      ws.send(JSON.stringify({ ...payload, hostToken: session.hostToken }));
    } else {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const connectSocket = useCallback(
    (session: RoleSession) => {
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }

      sessionRef.current = session;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', ...session }));
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data as string) as Record<string, unknown>;
        } catch {
          return;
        }

        if (msg.type === 'host:state' && msg.state) {
          const nextState = msg.state as HostRoomState;
          if (
            nextState.status === 'GAME_OVER' &&
            prevStatusRef.current !== 'GAME_OVER'
          ) {
            playBingoWinSound(soundEnabledRef.current);
          }
          prevStatusRef.current = nextState.status;
          setHostState(nextState);
          setActiveRole('host');
          return;
        }

        if (msg.type === 'player:state' && msg.state) {
          const nextState = msg.state as PlayerRoomState;
          if (
            nextState.status === 'GAME_OVER' &&
            prevStatusRef.current !== 'GAME_OVER'
          ) {
            playBingoWinSound(soundEnabledRef.current);
          }
          prevStatusRef.current = nextState.status;
          setPlayerState(nextState);
          setActiveRole('player');
          return;
        }

        if (msg.type === 'room:ball_drawn') {
          playBallDrawSound(soundEnabledRef.current);
          return;
        }

        if (msg.type === 'player:uncalled_mark') {
          playInvalidTapSound(soundEnabledRef.current);
          const cardId = typeof msg.cardId === 'string' ? msg.cardId : '';
          const row = Number(msg.row);
          const col = Number(msg.col);
          triggerCellShake(`${cardId}:${row}-${col}`);
          if (typeof msg.message === 'string') {
            showTransientFeedback(msg.message);
          }
          return;
        }

        if (msg.type === 'host:feedback' || msg.type === 'player:feedback') {
          playInvalidTapSound(soundEnabledRef.current);
          if (typeof msg.message === 'string') {
            showTransientFeedback(msg.message);
          }
          return;
        }

        if (msg.type === 'error') {
          const code = msg.code;
          if (
            code === 'ROOM_NOT_FOUND' ||
            code === 'UNAUTHORIZED' ||
            code === 'ROOM_CLOSED'
          ) {
            const errMsg =
              typeof msg.message === 'string'
                ? msg.message
                : 'Session expired or room closed.';
            sessionRef.current = null;
            if (wsRef.current) {
              wsRef.current.onclose = null;
              wsRef.current.close();
              wsRef.current = null;
            }
            prevStatusRef.current = null;
            setActiveRole(null);
            setHostState(null);
            setPlayerState(null);
            setLoginRole('player');
            setJoinError(errMsg);
            refreshHostStatus();
          } else if (typeof msg.message === 'string') {
            showTransientFeedback(msg.message);
          }
        }
      };

      ws.onclose = () => {
        if (!sessionRef.current) return;
        reconnectTimerRef.current = window.setTimeout(() => {
          if (sessionRef.current) {
            connectSocket(sessionRef.current);
          }
        }, 1200);
      };
    },
    [refreshHostStatus, showTransientFeedback, triggerCellShake]
  );

  // Host authenticates with password and creates the single active room
  const handleHostLogin = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (isSubmitting) return;

      if (!hostPassword) {
        setHostError('Host password is required.');
        return;
      }
      if (winPattern === 'custom' && customPatternCoords.length === 0) {
        setHostError('Select at least 1 square on the sample Bingo card.');
        return;
      }

      setHostError(null);
      setJoinError(null);
      setIsSubmitting(true);

      try {
        const res = await fetch('/api/rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            password: hostPassword,
            cardCount,
            winPattern,
            customPatternCoords,
            autoDraw,
            autoSpeed,
            autoDaub,
          }),
        });
        const data = (await res.json()) as {
          roomCode?: string;
          hostToken?: string;
          error?: string;
        };
        if (!res.ok || !data.roomCode || !data.hostToken) {
          setHostError(data.error ?? 'Could not log in as Host.');
          refreshHostStatus();
          return;
        }

        setHostPassword('');
        connectSocket({
          role: 'host',
          roomCode: data.roomCode,
          hostToken: data.hostToken,
        });
      } catch {
        setHostError('Unable to reach game server.');
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      autoDaub,
      autoDraw,
      autoSpeed,
      cardCount,
      connectSocket,
      customPatternCoords,
      hostPassword,
      isSubmitting,
      refreshHostStatus,
      winPattern,
    ]
  );

  // Player joins an existing room with Room Code and Name
  const handleJoinRoom = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (isSubmitting) return;

      const cleanCode = joinRoomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const cleanName = joinPlayerName.trim();

      if (cleanCode.length !== 6) {
        setJoinError('Enter the 6-character room code from the Host.');
        return;
      }
      if (!cleanName) {
        setJoinError('Enter your name to join the game.');
        return;
      }

      setJoinError(null);
      setHostError(null);
      setIsSubmitting(true);

      try {
        const res = await fetch(`/api/rooms/${encodeURIComponent(cleanCode)}/join`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ playerName: cleanName }),
        });
        const data = (await res.json()) as {
          roomCode?: string;
          playerId?: string;
          playerSecret?: string;
          error?: string;
        };
        if (!res.ok || !data.roomCode || !data.playerId || !data.playerSecret) {
          setJoinError(data.error ?? 'Could not join room.');
          return;
        }

        connectSocket({
          role: 'player',
          roomCode: data.roomCode,
          playerId: data.playerId,
          playerSecret: data.playerSecret,
        });
      } catch {
        setJoinError('Unable to reach game server.');
      } finally {
        setIsSubmitting(false);
      }
    },
    [connectSocket, isSubmitting, joinPlayerName, joinRoomCode]
  );

  // Player taps a square on their card
  const handlePlayerCellClick = useCallback(
    (cardId: string, row: number, col: number) => {
      if (!playerState || playerState.status !== 'PLAYING') return;

      const card = playerState.cards.find((c) => c.id === cardId);
      const cell = card?.grid[row]?.[col];
      if (!cell || cell.isFree || cell.value === null) return;

      const calledSet = new Set(playerState.calledNumbers);
      if (!calledSet.has(cell.value)) {
        playInvalidTapSound(soundEnabled);
        triggerCellShake(`${cardId}:${row}-${col}`);
        showTransientFeedback(`${cell.letter}-${cell.value} has not been called yet.`);
        return;
      }

      playDaubSound(soundEnabled);
      setPlayerState((prev) =>
        prev
          ? {
              ...prev,
              cards: prev.cards.map((c) =>
                c.id === cardId
                  ? {
                      ...c,
                      grid: c.grid.map((rCells, rIdx) =>
                        rIdx === row
                          ? rCells.map((item, cIdx) =>
                              cIdx === col ? { ...item, marked: !item.marked } : item
                            )
                          : rCells
                      ),
                    }
                  : c
              ),
            }
          : prev
      );
      sendWsMessage({ type: 'player:mark', cardId, row, col });
    },
    [playerState, sendWsMessage, showTransientFeedback, soundEnabled, triggerCellShake]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showRulesModal) {
        if (e.key === 'Escape') setShowRulesModal(false);
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (activeRole === 'host' && hostState) {
        if (e.code === 'Space' && hostState.status === 'PLAYING') {
          e.preventDefault();
          sendWsMessage({ type: 'host:draw' });
        } else if ((e.key === 'b' || e.key === 'B') && hostState.status === 'PLAYING') {
          e.preventDefault();
          sendWsMessage({ type: 'host:verify_bingo' });
        } else if ((e.key === 'p' || e.key === 'P') && hostState.status !== 'GAME_OVER') {
          e.preventDefault();
          sendWsMessage({
            type: 'host:set_paused',
            paused: hostState.status === 'PLAYING',
          });
        }
      } else if (activeRole === 'player' && playerState && playerState.status === 'PLAYING') {
        if (e.key === 'b' || e.key === 'B') {
          e.preventDefault();
          sendWsMessage({ type: 'player:claim_bingo' });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeRole, hostState, playerState, sendWsMessage, showRulesModal]);

  useEffect(() => {
    return () => {
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, []);

  return (
    <div className="min-h-screen relative flex flex-col bg-[#0B3B26] text-white overflow-x-hidden">
      {/* Felt Table Surface Backdrop */}
      {feltLoaded && (
        <img
          src={FELT_BG_IMAGE}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setFeltLoaded(false)}
          className="fixed inset-0 w-full h-full object-cover pointer-events-none select-none opacity-45"
        />
      )}
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-gradient-to-b from-[#072618]/80 via-[#0B3B26]/65 to-[#062115]/90 pointer-events-none"
      />

      {/* 3-Zone Top Navigation Bar */}
      <header className="relative z-20 border-b border-white/15 bg-[#072618]/80 backdrop-blur-sm">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              disconnectSession();
            }}
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300 rounded"
          >
            Grand Parlour Bingo
          </a>

          {/* Zone 2: Concise Navigation Links */}
          <nav className="flex items-center gap-6 text-sm font-medium text-emerald-100/85">
            <button
              type="button"
              onClick={() => setShowRulesModal(true)}
              className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300 rounded"
            >
              Rules
            </button>
            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
              className="inline-flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300 rounded"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4 text-white/50" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{soundEnabled ? 'Sound On' : 'Sound Off'}</span>
            </button>
            {activeRole === 'host' && hostState && hostState.status !== 'GAME_OVER' && (
              <button
                type="button"
                onClick={() =>
                  sendWsMessage({
                    type: 'host:set_paused',
                    paused: hostState.status === 'PLAYING',
                  })
                }
                className="hover:text-white hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300 rounded"
              >
                {hostState.status === 'PAUSED' ? 'Resume' : 'Pause'}
              </button>
            )}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            {activeRole === 'host' ? (
              <button
                type="button"
                onClick={() => sendWsMessage({ type: 'host:new_round' })}
                className="px-4 py-2 text-sm font-semibold text-zinc-950 bg-[#F59E0B] hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                New Round
              </button>
            ) : activeRole === 'player' ? (
              <button
                type="button"
                onClick={disconnectSession}
                className="px-4 py-2 text-sm font-semibold text-zinc-950 bg-[#F59E0B] hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Leave Room
              </button>
            ) : loginRole !== null ? (
              <button
                type="button"
                onClick={() => {
                  setLoginRole(null);
                  setHostError(null);
                  setJoinError(null);
                }}
                className="px-4 py-2 text-sm font-semibold text-white bg-white/10 hover:bg-white/20 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Switch Role
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setJoinError(null);
                  setLoginRole('player');
                }}
                className="px-4 py-2 text-sm font-semibold text-zinc-950 bg-[#F59E0B] hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Join Game
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="relative z-10 flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {activeRole === 'host' && hostState ? (
          <HostView
            state={hostState}
            feedbackMessage={feedbackMessage}
            onDrawBall={() => sendWsMessage({ type: 'host:draw' })}
            onVerifyBingo={() => sendWsMessage({ type: 'host:verify_bingo' })}
            onToggleAutoDraw={() => sendWsMessage({ type: 'host:toggle_auto_draw' })}
            onSetSpeed={(speed) => sendWsMessage({ type: 'host:set_speed', speed })}
            onToggleAutoDaub={() => sendWsMessage({ type: 'host:toggle_auto_daub' })}
            onSetPaused={(paused) => sendWsMessage({ type: 'host:set_paused', paused })}
            onSetPattern={(nextPattern, nextCoords) =>
              sendWsMessage({
                type: 'host:set_pattern',
                winPattern: nextPattern,
                customPatternCoords: nextCoords,
              })
            }
            onNewRound={(options) => sendWsMessage({ type: 'host:new_round', ...options })}
            onLeaveRoom={disconnectSession}
          />
        ) : activeRole === 'player' && playerState ? (
          <PlayerView
            state={playerState}
            feedbackMessage={feedbackMessage}
            shakingCellKey={shakingCellKey}
            onCellClick={handlePlayerCellClick}
            onClaimBingo={() => sendWsMessage({ type: 'player:claim_bingo' })}
          />
        ) : loginRole === null ? (
          /* STEP 1: ROLE LOGIN CHOICE (HOST OR PLAYER) */
          <div className="max-w-4xl mx-auto py-4 sm:py-10 space-y-8">
            <div className="max-w-2xl">
              <p className="text-xs font-medium text-amber-300 tracking-wide mb-2">
                75-Ball Multiplayer Table
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold text-white leading-tight [text-wrap:balance] mb-3">
                Choose how you want to enter the game.
              </h1>
              <p className="text-base text-emerald-100/85 leading-relaxed">
                Log in as the single Host to run the ball caller console, or join as a Player with
                your room code and name.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
              {/* Login as Host Card */}
              <button
                type="button"
                onClick={() => {
                  setHostError(null);
                  refreshHostStatus();
                  setLoginRole('host');
                }}
                className="text-left bg-[#FDFCF8] text-zinc-900 rounded-2xl border border-black/15 shadow-xl p-7 flex flex-col justify-between hover:border-amber-500 transition-colors cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
              >
                <div>
                  <div className="w-11 h-11 rounded-xl bg-[#0F5132] text-white flex items-center justify-center mb-5">
                    <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h2 className="font-display text-2xl font-bold text-zinc-900 mb-2">
                    Login as Host
                  </h2>
                  <p className="text-sm text-zinc-600 leading-relaxed mb-6">
                    Open the Master Caller console to draw numbers, configure winning patterns, and
                    monitor players. Requires the Host password.
                  </p>
                </div>

                <div className="pt-4 border-t border-zinc-200 flex items-center justify-between text-xs font-semibold">
                  <span className={hasActiveHost ? 'text-amber-700' : 'text-zinc-500'}>
                    {hasActiveHost ? '1 Host currently active' : 'Password required · 1 Host max'}
                  </span>
                  <span className="text-[#0F5132] group-hover:underline">Continue as Host</span>
                </div>
              </button>

              {/* Login as Player Card */}
              <button
                type="button"
                onClick={() => {
                  setJoinError(null);
                  setLoginRole('player');
                }}
                className="text-left bg-[#082B1C]/90 text-white rounded-2xl border border-white/15 shadow-xl p-7 flex flex-col justify-between hover:border-amber-400/70 transition-colors cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
              >
                <div>
                  <div className="w-11 h-11 rounded-xl bg-[#F59E0B] text-zinc-950 flex items-center justify-center mb-5">
                    <Users className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white mb-2">
                    Login as Player
                  </h2>
                  <p className="text-sm text-emerald-100/80 leading-relaxed mb-6">
                    Join an active game with the Host&apos;s room code and your name to receive
                    randomly generated Bingo cards.
                  </p>
                </div>

                <div className="pt-4 border-t border-white/15 flex items-center justify-between text-xs font-semibold">
                  <span className="text-emerald-100/70">Room code &amp; name required</span>
                  <span className="text-amber-300 group-hover:underline">Continue as Player</span>
                </div>
              </button>
            </div>
          </div>
        ) : loginRole === 'host' ? (
          /* HOST LOGIN + TABLE SETUP FORM */
          <div className="max-w-xl mx-auto py-2 sm:py-6">
            <button
              type="button"
              onClick={() => {
                setHostError(null);
                setLoginRole(null);
              }}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-100/80 hover:text-white mb-4 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to role selection</span>
            </button>

            <section
              aria-label="Host Login"
              className="bg-[#FDFCF8] text-zinc-900 rounded-2xl border border-black/15 shadow-xl p-6 sm:p-8"
            >
              <form onSubmit={handleHostLogin} className="space-y-5">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-zinc-900 mb-1">
                    Host Login
                  </h1>
                  <p className="text-sm text-zinc-600">
                    Enter the Host password to open the Master Caller console. Only 1 Host is
                    allowed during the game.
                  </p>
                </div>

                {hasActiveHost && (
                  <div
                    role="status"
                    className="text-xs font-medium text-amber-900 bg-amber-100 border border-amber-300 rounded-xl px-4 py-3"
                  >
                    A Host is currently active in this game. Only 1 Host is allowed at a time until
                    the current Host closes their room.
                  </div>
                )}

                <div>
                  <label
                    htmlFor="host-password-input"
                    className="block text-sm font-semibold text-zinc-800 mb-2"
                  >
                    Host Password
                  </label>
                  <div className="relative">
                    <KeyRound
                      className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="host-password-input"
                      type="password"
                      required
                      autoFocus
                      value={hostPassword}
                      onChange={(e) => setHostPassword(e.target.value)}
                      placeholder="Enter host password"
                      className="w-full pl-10 pr-4 py-3 rounded-xl bg-white border border-zinc-300 text-zinc-900 text-sm focus:outline-none focus:border-[#0F5132] focus:ring-2 focus:ring-[#0F5132]/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-zinc-800 mb-2">
                    Cards per Player
                  </label>
                  <div className="grid grid-cols-4 gap-2 p-1 bg-zinc-100 rounded-xl">
                    {[1, 2, 3, 4].map((count) => (
                      <button
                        key={count}
                        type="button"
                        onClick={() => setCardCount(count)}
                        className={`py-2 text-sm font-mono font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                          cardCount === count
                            ? 'bg-white text-zinc-900 shadow-sm'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        {count} {count === 1 ? 'Card' : 'Cards'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-zinc-800 mb-2">
                    Winning Pattern (Select on Sample Card)
                  </label>
                  <SamplePatternCard
                    winPattern={winPattern}
                    customPatternCoords={customPatternCoords}
                    interactive
                    size="sm"
                    onChangePattern={(nextPattern, nextCoords) => {
                      setWinPattern(nextPattern);
                      setCustomPatternCoords(nextCoords);
                    }}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-zinc-800 mb-2">
                      Caller Mode
                    </label>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setAutoDraw(false)}
                        className={`py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                          !autoDraw
                            ? 'bg-white text-zinc-900 shadow-sm'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        Manual
                      </button>
                      <button
                        type="button"
                        onClick={() => setAutoDraw(true)}
                        className={`py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                          autoDraw
                            ? 'bg-white text-zinc-900 shadow-sm'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        Auto-Draw
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-zinc-800 mb-2">
                      Auto-Daub Squares
                    </label>
                    <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setAutoDaub(false)}
                        className={`py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                          !autoDaub
                            ? 'bg-white text-zinc-900 shadow-sm'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        Off
                      </button>
                      <button
                        type="button"
                        onClick={() => setAutoDaub(true)}
                        className={`py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                          autoDaub
                            ? 'bg-white text-zinc-900 shadow-sm'
                            : 'text-zinc-600 hover:text-zinc-900'
                        }`}
                      >
                        On
                      </button>
                    </div>
                  </div>
                </div>

                {autoDraw && (
                  <div>
                    <label className="block text-sm font-semibold text-zinc-800 mb-2">
                      Auto-Draw Cadence
                    </label>
                    <div className="grid grid-cols-3 gap-2 p-1 bg-zinc-100 rounded-xl">
                      {(['slow', 'normal', 'fast'] as const).map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => setAutoSpeed(spd)}
                          className={`py-2 text-xs font-semibold rounded-lg capitalize transition-colors cursor-pointer ${
                            autoSpeed === spd
                              ? 'bg-white text-zinc-900 shadow-sm'
                              : 'text-zinc-600 hover:text-zinc-900'
                          }`}
                        >
                          {spd}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {hostError && (
                  <div
                    role="alert"
                    className="text-xs font-semibold text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
                  >
                    {hostError}
                  </div>
                )}

                <div className="pt-4 border-t border-zinc-200 flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      setHostError(null);
                      setLoginRole('player');
                    }}
                    className="text-xs font-semibold text-zinc-600 hover:text-zinc-900 cursor-pointer"
                  >
                    Join as Player instead
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || hasActiveHost}
                    className="px-5 py-3 text-sm font-semibold text-white bg-[#0F5132] hover:bg-[#0B3B26] disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isSubmitting ? 'Verifying...' : 'Login as Host'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        ) : (
          /* PLAYER JOIN FORM (ROOM CODE AND NAME ONLY) */
          <div className="max-w-md mx-auto py-2 sm:py-8">
            <button
              type="button"
              onClick={() => {
                setJoinError(null);
                setLoginRole(null);
              }}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-100/80 hover:text-white mb-4 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to role selection</span>
            </button>

            <section
              aria-label="Join as a Player"
              className="bg-[#082B1C]/90 border border-white/15 text-white rounded-2xl shadow-xl p-6 sm:p-8"
            >
              <form onSubmit={handleJoinRoom} className="space-y-5">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mb-1">
                    Join as Player
                  </h1>
                  <p className="text-sm text-emerald-100/75">
                    Enter the room code from the Host and your name to receive your randomly
                    generated cards.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="room-code-input"
                    className="block text-sm font-semibold text-emerald-100 mb-2"
                  >
                    Room Code
                  </label>
                  <input
                    id="room-code-input"
                    type="text"
                    required
                    maxLength={6}
                    autoFocus={!initialRoomParam}
                    value={joinRoomCode}
                    onChange={(e) =>
                      setJoinRoomCode(
                        e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')
                      )
                    }
                    placeholder="e.g. K7P3M9"
                    className="w-full px-4 py-3 rounded-xl bg-black/30 border border-white/20 text-white font-mono text-lg tracking-widest uppercase placeholder:text-white/35 focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label
                    htmlFor="player-name-input"
                    className="block text-sm font-semibold text-emerald-100 mb-2"
                  >
                    Name
                  </label>
                  <input
                    id="player-name-input"
                    type="text"
                    required
                    maxLength={24}
                    autoFocus={Boolean(initialRoomParam)}
                    value={joinPlayerName}
                    onChange={(e) => setJoinPlayerName(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full px-4 py-3 rounded-xl bg-black/30 border border-white/20 text-white text-sm placeholder:text-white/35 focus:outline-none focus:border-amber-400"
                  />
                </div>

                {joinError && (
                  <div
                    role="alert"
                    className="text-xs font-medium text-amber-200 bg-amber-950/60 border border-amber-400/30 rounded-lg px-3 py-2"
                  >
                    {joinError}
                  </div>
                )}

                <div className="pt-4 border-t border-white/15 flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      setJoinError(null);
                      refreshHostStatus();
                      setLoginRole('host');
                    }}
                    className="text-xs font-semibold text-emerald-200/80 hover:text-white cursor-pointer"
                  >
                    Host instead
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-3 text-sm font-semibold text-zinc-950 bg-[#F59E0B] hover:bg-amber-400 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {isSubmitting ? 'Joining...' : 'Join Game'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
      </main>

      {/* Rules Modal */}
      {showRulesModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rules-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
        >
          <div className="bg-[#FDFCF8] text-zinc-900 rounded-2xl border border-black/15 shadow-2xl max-w-lg w-full p-6 sm:p-7">
            <div className="flex items-center justify-between gap-4 mb-4">
              <h2 id="rules-title" className="font-display text-2xl font-bold text-zinc-900">
                How Two-Part Bingo Works
              </h2>
              <button
                type="button"
                aria-label="Close rules"
                onClick={() => setShowRulesModal(false)}
                className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-100 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 text-sm text-zinc-700 leading-relaxed">
              <p>
                <strong className="text-zinc-900">Part 1 — Host / Master:</strong> Log in with the
                Host password (only 1 Host is allowed per game), configure the table, draw balls
                manually or with Auto-Draw, and monitor the 75-number board.
              </p>
              <p>
                <strong className="text-zinc-900">Part 2 — Players:</strong> Select Player and
                enter the Host&apos;s room code and your name to receive randomly generated 5×5
                cards and mark numbers as they are drawn.
              </p>
              <ul className="space-y-2 list-disc pl-5">
                <li>
                  <strong className="text-zinc-900">Columns:</strong> B (1–15), I (16–30), N
                  (31–45), G (46–60), O (61–75), with a free center square.
                </li>
                <li>
                  <strong className="text-zinc-900">Winning:</strong> Complete a Standard Line
                  (row, column, or diagonal), Four Corners, or Blackout, then click{' '}
                  <em>Call Bingo</em> to verify against drawn numbers.
                </li>
              </ul>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0F5132] hover:bg-[#0B3B26] rounded-xl transition-colors cursor-pointer"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
