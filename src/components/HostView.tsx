import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, Pause, Play, RotateCcw, Users, X } from 'lucide-react';
import {
  AutoSpeed,
  WinPattern,
  formatElapsedSeconds,
  getLetterForNumber,
  getPatternDisplayName,
} from '../utils/bingoEngine';
import { BingoBall } from './BingoBall';
import { MasterCallBoard } from './MasterCallBoard';
import { SamplePatternCard } from './SamplePatternCard';

export interface HostPlayerSummary {
  id: string;
  name: string;
  connected: boolean;
  closestRemaining: number;
  cardCount: number;
}

export interface HostWinSummary {
  playerId: string;
  playerName: string;
  cardId: string;
  cardNumber: number;
  patternLabel: string;
  winningCoords: string[];
}

export interface HostRoomState {
  roomCode: string;
  status: 'PLAYING' | 'PAUSED' | 'GAME_OVER';
  cardCount: number;
  winPattern: WinPattern;
  customPatternCoords: string[];
  autoDraw: boolean;
  autoSpeed: AutoSpeed;
  autoDaub: boolean;
  calledNumbers: number[];
  remainingBalls: number;
  elapsedSeconds: number;
  winResult: HostWinSummary | null;
  players: HostPlayerSummary[];
}

interface HostViewProps {
  state: HostRoomState;
  feedbackMessage: string | null;
  onDrawBall: () => void;
  onVerifyBingo: () => void;
  onToggleAutoDraw: () => void;
  onSetSpeed: (speed: AutoSpeed) => void;
  onToggleAutoDaub: () => void;
  onSetPaused: (paused: boolean) => void;
  onSetPattern: (pattern: WinPattern, customPatternCoords: string[]) => void;
  onNewRound: (options?: {
    cardCount?: number;
    winPattern?: WinPattern;
    customPatternCoords?: string[];
    autoDraw?: boolean;
    autoSpeed?: AutoSpeed;
    autoDaub?: boolean;
  }) => void;
  onLeaveRoom: () => void;
}

export function HostView({
  state,
  feedbackMessage,
  onDrawBall,
  onVerifyBingo,
  onToggleAutoDraw,
  onSetSpeed,
  onToggleAutoDaub,
  onSetPaused,
  onSetPattern,
  onNewRound,
  onLeaveRoom,
}: HostViewProps) {
  const [copiedLink, setCopiedLink] = useState(false);
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [dismissedWinRoundKey, setDismissedWinRoundKey] = useState<string | null>(null);

  // Live pattern editor state (allows Clear -> click squares before syncing non-empty custom pattern)
  const [livePattern, setLivePattern] = useState<WinPattern>(state.winPattern);
  const [liveCustomCoords, setLiveCustomCoords] = useState<string[]>(state.customPatternCoords);

  useEffect(() => {
    setLivePattern(state.winPattern);
    setLiveCustomCoords(state.customPatternCoords);
  }, [state.winPattern, state.customPatternCoords]);

  const [draftCardCount, setDraftCardCount] = useState(state.cardCount);
  const [draftPattern, setDraftPattern] = useState<WinPattern>(state.winPattern);
  const [draftCustomCoords, setDraftCustomCoords] = useState<string[]>(state.customPatternCoords);
  const [draftAutoDraw, setDraftAutoDraw] = useState(state.autoDraw);
  const [draftAutoDaub, setDraftAutoDaub] = useState(state.autoDaub);

  const winKey = state.winResult
    ? `${state.winResult.cardId}-${state.calledNumbers.length}`
    : null;
  const showWinModal = Boolean(
    state.status === 'GAME_OVER' && state.winResult && winKey !== dismissedWinRoundKey
  );

  const calledSet = new Set(state.calledNumbers);
  const lastCalled =
    state.calledNumbers.length > 0
      ? state.calledNumbers[state.calledNumbers.length - 1]
      : null;
  const recentBalls = state.calledNumbers
    .slice(Math.max(0, state.calledNumbers.length - 6), state.calledNumbers.length - 1)
    .reverse();

  const anyPlayerReady = state.players.some((p) => p.closestRemaining === 0);
  const joinUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?room=${state.roomCode}`
      : `/?room=${state.roomCode}`;

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleLivePatternChange = (nextPattern: WinPattern, nextCoords: string[]) => {
    setLivePattern(nextPattern);
    setLiveCustomCoords(nextCoords);
    if (nextPattern === 'custom' && nextCoords.length === 0) {
      // Wait for host to pick at least 1 square before broadcasting
      return;
    }
    onSetPattern(nextPattern, nextCoords);
  };

  const openSetupModal = () => {
    setDraftCardCount(state.cardCount);
    setDraftPattern(state.winPattern);
    setDraftCustomCoords(state.customPatternCoords);
    setDraftAutoDraw(state.autoDraw);
    setDraftAutoDaub(state.autoDaub);
    setShowSetupModal(true);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Sidebar: Master Caller Console */}
      <aside className="lg:col-span-5 xl:col-span-4 space-y-5 lg:sticky lg:top-6">
        <section
          aria-label="Master Caller Console"
          className="bg-[#082B1C]/90 border border-white/15 rounded-2xl p-5 shadow-lg space-y-5"
        >
          {/* Metadata Header */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-100/80">
            <span className="font-semibold text-white">
              {getPatternDisplayName(state.winPattern)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {state.calledNumbers.length} / 75 balls
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {formatElapsedSeconds(state.elapsedSeconds)}
            </span>
          </div>

          {/* Current Drawn Ball + Recent Trail */}
          <div className="flex items-center gap-5 py-1">
            <BingoBall number={lastCalled} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-emerald-200/75 mb-1">
                {lastCalled === null ? 'Ready to Draw' : 'Current Call'}
              </div>
              <div className="font-display text-2xl font-bold text-white mb-3">
                {lastCalled === null
                  ? 'Press Draw Ball'
                  : `${getLetterForNumber(lastCalled)} – ${lastCalled}`}
              </div>

              <div className="flex items-center gap-1.5 min-h-[44px]">
                {recentBalls.length > 0 ? (
                  recentBalls.map((num) => <BingoBall key={num} number={num} size="sm" />)
                ) : (
                  <span className="text-xs text-white/40">Recent calls appear here</span>
                )}
              </div>
            </div>
          </div>

          {/* Inline Feedback */}
          {feedbackMessage && (
            <div
              role="status"
              aria-live="polite"
              className="text-xs font-medium text-amber-200 bg-amber-950/60 border border-amber-400/30 rounded-lg px-3 py-2"
            >
              {feedbackMessage}
            </div>
          )}

          {/* Primary Buttons: Draw Ball & Call Bingo */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={state.status !== 'PLAYING' || state.remainingBalls === 0}
              onClick={onDrawBall}
              className="py-3 px-4 text-sm font-semibold rounded-xl bg-white text-zinc-950 hover:bg-emerald-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
            >
              Draw Ball
            </button>

            <button
              type="button"
              disabled={state.status !== 'PLAYING'}
              onClick={onVerifyBingo}
              className={`py-3 px-4 text-sm font-bold rounded-xl transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-45 disabled:cursor-not-allowed ${
                anyPlayerReady
                  ? 'bg-[#F59E0B] text-zinc-950 hover:bg-amber-400 shadow-md'
                  : 'bg-[#DC2626] text-white hover:bg-red-500'
              }`}
            >
              Call Bingo
            </button>
          </div>

          {/* Auto-Draw & Auto-Daub Controls */}
          <div className="border-t border-white/15 pt-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={state.status === 'GAME_OVER'}
                onClick={onToggleAutoDraw}
                className="inline-flex items-center gap-2 text-sm font-medium text-white hover:text-amber-300 disabled:opacity-45 transition-colors whitespace-nowrap cursor-pointer"
              >
                {state.autoDraw ? (
                  <Pause className="w-4 h-4 text-amber-300" aria-hidden="true" />
                ) : (
                  <Play className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                )}
                <span>{state.autoDraw ? 'Auto-Draw Active' : 'Auto-Draw Off'}</span>
              </button>

              <div className="flex items-center gap-1 p-0.5 bg-black/30 rounded-lg">
                {(['slow', 'normal', 'fast'] as const).map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => onSetSpeed(spd)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap cursor-pointer ${
                      state.autoSpeed === spd
                        ? 'bg-white/20 text-white'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {spd}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-emerald-100/85">Auto-Daub Squares</span>
              <button
                type="button"
                role="switch"
                aria-checked={state.autoDaub}
                onClick={onToggleAutoDaub}
                className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  state.autoDaub
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'bg-white/10 text-white/80 hover:bg-white/20'
                }`}
              >
                {state.autoDaub ? 'On' : 'Off'}
              </button>
            </div>

            <div className="flex items-center justify-between pt-1 text-xs text-white/55">
              <span>Space: Draw · B: Call Bingo</span>
              <button
                type="button"
                onClick={openSetupModal}
                className="inline-flex items-center gap-1 text-emerald-200/80 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Change Setup</span>
              </button>
            </div>
          </div>
        </section>

        {/* Winner Banner when Modal Dismissed */}
        {state.status === 'GAME_OVER' && state.winResult && !showWinModal && (
          <div className="bg-amber-400 text-zinc-950 rounded-2xl p-4 flex items-center justify-between gap-4 shadow-lg">
            <div>
              <div className="font-display font-bold text-base">
                {state.winResult.playerName} Won
              </div>
              <div className="text-xs font-medium text-zinc-800">
                Card {String(state.winResult.cardNumber).padStart(2, '0')} ·{' '}
                {state.winResult.patternLabel}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNewRound()}
              className="px-4 py-2 text-xs font-bold bg-zinc-950 text-white rounded-lg hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Play Again
            </button>
          </div>
        )}
      </aside>

      {/* Right Main Area: Room Invite, Players, Host Pattern Card & Master 75-Ball Board */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-6">
        {state.status === 'PAUSED' && (
          <div className="bg-[#082B1C] border border-amber-400/40 rounded-2xl p-5 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-white">Game Paused</h2>
              <p className="text-sm text-emerald-100/80">
                Timer and auto-draw are paused for all players.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSetPaused(false)}
              className="px-5 py-2.5 text-sm font-semibold bg-[#F59E0B] text-zinc-950 hover:bg-amber-400 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Resume Game
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
          {/* Room Code & Players Roster */}
          <section
            aria-label="Room Invite and Players"
            className="xl:col-span-7 bg-[#082B1C]/90 border border-white/15 rounded-2xl p-5 flex flex-col justify-between space-y-5"
          >
            <div className="space-y-4 border-b border-white/15 pb-4">
              <div>
                <div className="text-xs text-emerald-200/75 mb-1">
                  Host View · Share this code with players
                </div>
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-2xl sm:text-3xl font-bold tracking-widest text-amber-300">
                    {state.roomCode}
                  </span>
                  <span className="text-xs text-emerald-100/70">
                    {state.cardCount} {state.cardCount === 1 ? 'card' : 'cards'} per player
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyInvite}
                  className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold bg-white/10 hover:bg-white/20 text-white rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                      <span>Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy Join Link</span>
                    </>
                  )}
                </button>

                <a
                  href={`/?room=${state.roomCode}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#F59E0B] hover:bg-amber-400 text-zinc-950 rounded-lg transition-colors whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Open Player Tab</span>
                </a>

                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="px-3 py-2 text-xs font-semibold bg-red-950/60 hover:bg-red-900/80 text-red-100 border border-red-400/30 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  Close Room
                </button>
              </div>
            </div>

            {/* Connected Players List */}
            <div className="flex-1">
              <div className="flex items-center justify-between gap-4 mb-3">
                <h2 className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                  <Users className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                  <span>Players in Room</span>
                </h2>
                <span className="text-xs font-mono text-emerald-200/75 tabular-nums">
                  {state.players.length} joined
                </span>
              </div>

              {state.players.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-black/15 px-4 py-5 text-sm text-emerald-100/70">
                  No players have joined yet. Share room code{' '}
                  <span className="font-mono font-bold text-white">{state.roomCode}</span> or open
                  a player tab to test joining.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {state.players.map((player) => (
                    <div
                      key={player.id}
                      className="flex items-center justify-between gap-3 rounded-xl bg-white/5 border border-white/10 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">
                          {player.name}
                        </div>
                        <div className="text-xs text-emerald-100/65">
                          {player.connected ? 'Connected' : 'Reconnecting'}
                        </div>
                      </div>
                      <div className="text-xs font-mono tabular-nums shrink-0">
                        {state.winResult?.playerId === player.id ? (
                          <span className="font-bold text-amber-300">Winner</span>
                        ) : player.closestRemaining === 0 ? (
                          <span className="font-bold text-amber-300">Bingo Ready</span>
                        ) : (
                          <span className="text-emerald-200/80">
                            {player.closestRemaining} to go
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Host-Only Winning Pattern Builder on Sample Bingo Card */}
          <section
            aria-label="Winning Pattern Builder"
            className="xl:col-span-5 bg-[#FDFCF8] text-zinc-900 rounded-2xl border border-black/15 p-5 shadow-lg"
          >
            <div className="mb-3">
              <h2 className="font-display text-lg font-bold text-zinc-900">
                Winning Pattern
              </h2>
              <p className="text-xs text-zinc-600">
                Host only — click squares on the sample card to set the winning pattern.
              </p>
            </div>

            <SamplePatternCard
              winPattern={livePattern}
              customPatternCoords={liveCustomCoords}
              interactive
              size="sm"
              onChangePattern={handleLivePatternChange}
            />
          </section>
        </div>

        {/* Master 75-Ball Board */}
        <MasterCallBoard
          calledNumbers={state.calledNumbers}
          calledSet={calledSet}
          lastCalled={lastCalled}
        />
      </div>

      {/* Host Change Setup Modal */}
      {showSetupModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="host-setup-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
        >
          <div className="bg-[#FDFCF8] text-zinc-900 rounded-2xl border border-black/15 shadow-2xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-4 mb-5">
              <h2 id="host-setup-title" className="font-display text-2xl font-bold text-zinc-900">
                Room Setup
              </h2>
              <button
                type="button"
                aria-label="Close setup"
                onClick={() => setShowSetupModal(false)}
                className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-5">
              <div>
                <label className="block text-sm font-semibold text-zinc-800 mb-2">
                  Cards per Player
                </label>
                <div className="grid grid-cols-4 gap-2 p-1 bg-zinc-100 rounded-xl">
                  {[1, 2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setDraftCardCount(count)}
                      className={`py-2 text-sm font-mono font-semibold rounded-lg transition-colors cursor-pointer ${
                        draftCardCount === count
                          ? 'bg-white text-zinc-900 shadow-sm'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-zinc-800 mb-2">
                  Winning Pattern (Select on Sample Card)
                </label>
                <SamplePatternCard
                  winPattern={draftPattern}
                  customPatternCoords={draftCustomCoords}
                  interactive
                  size="sm"
                  onChangePattern={(nextPat, nextCoords) => {
                    setDraftPattern(nextPat);
                    setDraftCustomCoords(nextCoords);
                  }}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                    Caller Mode
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setDraftAutoDraw(false)}
                      className={`py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                        !draftAutoDraw ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600'
                      }`}
                    >
                      Manual
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftAutoDraw(true)}
                      className={`py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                        draftAutoDraw ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600'
                      }`}
                    >
                      Auto
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1.5">
                    Auto-Daub
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setDraftAutoDaub(false)}
                      className={`py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                        !draftAutoDaub ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600'
                      }`}
                    >
                      Off
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftAutoDaub(true)}
                      className={`py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                        draftAutoDaub ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-600'
                      }`}
                    >
                      On
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 pt-4 border-t border-zinc-200 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={onLeaveRoom}
                className="text-xs font-semibold text-red-700 hover:text-red-900 cursor-pointer"
              >
                Close Room
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowSetupModal(false)}
                  className="px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-100 rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={draftPattern === 'custom' && draftCustomCoords.length === 0}
                  onClick={() => {
                    setShowSetupModal(false);
                    setDismissedWinRoundKey(null);
                    onNewRound({
                      cardCount: draftCardCount,
                      winPattern: draftPattern,
                      customPatternCoords: draftCustomCoords,
                      autoDraw: draftAutoDraw,
                      autoDaub: draftAutoDaub,
                    });
                  }}
                  className="px-4 py-2 text-sm font-semibold text-white bg-[#0F5132] hover:bg-[#0B3B26] disabled:opacity-45 rounded-xl cursor-pointer"
                >
                  Apply &amp; Deal New Round
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Host Victory Modal */}
      {showWinModal && state.winResult && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="host-victory-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
        >
          <div className="bg-[#FDFCF8] text-zinc-900 rounded-2xl border border-black/15 shadow-2xl max-w-md w-full p-6 sm:p-7">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <p className="text-xs font-semibold text-[#B45309] uppercase tracking-wider mb-1">
                  Verified Winner
                </p>
                <h2 id="host-victory-title" className="font-display text-3xl font-bold text-zinc-900">
                  {state.winResult.playerName} Wins!
                </h2>
              </div>
              <button
                type="button"
                aria-label="Inspect board"
                onClick={() => setDismissedWinRoundKey(winKey)}
                className="p-2 text-zinc-500 hover:text-zinc-900 rounded-lg hover:bg-zinc-100 cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <p className="text-sm text-zinc-700 mb-6">
              Card {String(state.winResult.cardNumber).padStart(2, '0')} completed{' '}
              <span className="font-semibold text-zinc-900">{state.winResult.patternLabel}</span>{' '}
              under {getPatternDisplayName(state.winPattern)} rules.
            </p>

            <div className="grid grid-cols-3 gap-3 py-4 border-y border-zinc-200 mb-6 text-center">
              <div>
                <div className="font-mono text-xl font-bold text-zinc-900 tabular-nums">
                  {state.calledNumbers.length}
                </div>
                <div className="text-xs text-zinc-500">Balls Drawn</div>
              </div>
              <div>
                <div className="font-mono text-xl font-bold text-zinc-900 tabular-nums">
                  {formatElapsedSeconds(state.elapsedSeconds)}
                </div>
                <div className="text-xs text-zinc-500">Round Time</div>
              </div>
              <div>
                <div className="font-mono text-xl font-bold text-zinc-900 tabular-nums">
                  {state.players.length}
                </div>
                <div className="text-xs text-zinc-500">Players</div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setDismissedWinRoundKey(winKey);
                  openSetupModal();
                }}
                className="px-4 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-100 rounded-xl whitespace-nowrap cursor-pointer"
              >
                Change Setup
              </button>
              <button
                type="button"
                onClick={() => {
                  setDismissedWinRoundKey(null);
                  onNewRound();
                }}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#0F5132] hover:bg-[#0B3B26] rounded-xl whitespace-nowrap cursor-pointer"
              >
                Play Again
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
