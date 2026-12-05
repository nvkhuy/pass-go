import { useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { CHARACTERS, characterById } from '../data/characters';
import type { BotDifficulty } from '../generated';
import { en } from '../i18n/en';

export function LobbyScreen() {
  const roomState = useGameStore((s) => s.roomState);
  const myPlayerId = useGameStore((s) => s.myPlayerId);
  const sendTransport = useGameStore((s) => s.sendTransport);
  const sendChat = useGameStore((s) => s.sendChat);
  const chatMessages = useGameStore((s) => s.chatMessages);
  const errorBanner = useGameStore((s) => s.errorBanner);
  const clearError = useGameStore((s) => s.clearError);
  const returnHome = useGameStore((s) => s.returnHome);

  const [botDiff, setBotDiff] = useState<BotDifficulty>('MEDIUM');
  const [copied, setCopied] = useState(false);
  const [chatText, setChatText] = useState('');

  if (!roomState) return null;

  const isHost = myPlayerId === roomState.hostId;
  const mySeat = roomState.seats.find((s) => s.playerId === myPlayerId);
  const isSpectator = !mySeat;
  const takenChars = new Set(
    roomState.seats
      .filter((s) => s.playerId !== myPlayerId)
      .map((s) => s.character),
  );
  const canStart =
    isHost &&
    roomState.seats.length >= 2 &&
    roomState.seats.every((s) => s.isBot || s.ready);

  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/r/${roomState.code}` : '';

  const handleCopy = () => {
    void navigator.clipboard?.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center p-3 sm:p-6">
      <div className="pointer-events-auto max-h-[94dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900/92 p-5 text-slate-100 shadow-2xl backdrop-blur-md">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-2xl font-black text-amber-400">{en.lobby.title}</h2>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-300">
              <span>{en.lobby.roomCode}:</span>
              <span
                data-testid="room-code"
                className="rounded-lg bg-slate-800 px-2.5 py-0.5 font-mono text-base font-black tracking-[0.2em] text-sky-300"
              >
                {roomState.code}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-sky-500"
              >
                {copied ? en.lobby.copied : en.lobby.copyLink}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={returnHome}
            className="rounded-xl bg-rose-900/80 px-3.5 py-2 text-xs font-bold text-rose-100 hover:bg-rose-800"
          >
            {en.lobby.leaveRoom}
          </button>
        </div>

        {isSpectator && (
          <div className="mt-3 rounded-xl border border-sky-500/40 bg-sky-950/60 px-3 py-2 text-xs font-semibold text-sky-200">
            👀 {en.lobby.spectatorBanner}
          </div>
        )}

        {errorBanner && (
          <div className="mt-3 flex items-center justify-between rounded-xl border border-rose-500/40 bg-rose-950/70 px-3 py-2 text-xs text-rose-200">
            <span>{errorBanner}</span>
            <button type="button" onClick={clearError} className="font-bold">
              ✕
            </button>
          </div>
        )}

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {/* Left: Seats + Character picker */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                {en.lobby.seats} ({roomState.seats.length}/6)
              </span>
              {isHost && roomState.seats.length < 6 && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={botDiff}
                    onChange={(e) => setBotDiff(e.target.value as BotDifficulty)}
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs"
                  >
                    <option value="EASY">Easy</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="HARD">Hard</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      sendTransport({ type: 'room.addBot', payload: { difficulty: botDiff } })
                    }
                    className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-emerald-500"
                  >
                    + {en.lobby.addBot}
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              {roomState.seats.map((seat) => {
                const ch = characterById(seat.character);
                const isSeatHost = seat.playerId === roomState.hostId;
                return (
                  <div
                    key={seat.seatId}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-5 w-5 rounded-full border border-white/30"
                        style={{ backgroundColor: ch.primary }}
                      />
                      <div>
                        <div className="font-bold text-white">
                          {seat.name}
                          {isSeatHost && (
                            <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 text-[10px] text-amber-300">
                              {en.lobby.hostBadge}
                            </span>
                          )}
                          {seat.isBot && (
                            <span className="ml-1.5 rounded bg-sky-500/20 px-1.5 text-[10px] text-sky-300">
                              {en.lobby.botBadge}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {ch.name} — {ch.species}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          seat.ready
                            ? 'bg-emerald-600/30 text-emerald-300'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {seat.ready ? en.lobby.ready : en.lobby.notReady}
                      </span>
                      {isHost && seat.isBot && (
                        <button
                          type="button"
                          onClick={() =>
                            sendTransport({
                              type: 'room.removeBot',
                              payload: { seatId: seat.seatId },
                            })
                          }
                          className="rounded bg-rose-800 px-2 py-0.5 text-[10px] font-bold text-white"
                        >
                          {en.lobby.removeBot}
                        </button>
                      )}
                      {isHost && !seat.isBot && !isSeatHost && seat.playerId !== null && (
                        <button
                          type="button"
                          onClick={() =>
                            sendTransport({
                              type: 'room.kick',
                              payload: { playerId: seat.playerId! },
                            })
                          }
                          className="rounded bg-rose-800 px-2 py-0.5 text-[10px] font-bold text-white"
                        >
                          {en.lobby.kick}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Character picker inside lobby */}
            {mySeat && (
              <div>
                <div className="text-xs font-semibold text-slate-400">{en.home.pickCharacter}</div>
                <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                  {CHARACTERS.map((ch) => {
                    const taken = takenChars.has(ch.id);
                    const mine = mySeat.character === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        disabled={taken}
                        onClick={() =>
                          sendTransport({
                            type: 'room.setCharacter',
                            payload: { character: ch.id },
                          })
                        }
                        className={`flex flex-col items-center rounded-xl border p-1.5 text-[11px] ${
                          mine
                            ? 'border-amber-400 bg-amber-500/20 font-bold'
                            : taken
                              ? 'border-slate-800 bg-slate-950/30 opacity-35'
                              : 'border-slate-800 bg-slate-950/60 hover:border-slate-600'
                        }`}
                      >
                        <span
                          className="h-5 w-5 rounded-full"
                          style={{ backgroundColor: ch.primary }}
                        />
                        <span className="mt-0.5">{ch.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right: House Rules + Lobby Chat */}
          <div className="flex flex-col justify-between gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs">
              <div className="mb-2 font-bold uppercase tracking-wider text-slate-400">
                {en.home.houseRules} {isHost ? '' : '(Read-only)'}
              </div>
              <div className="space-y-1.5">
                {(
                  [
                    ['freeParkingJackpot', en.rules.freeParkingJackpot],
                    ['doubleGoOnLand', en.rules.doubleGoOnLand],
                    ['auctionsEnabled', en.rules.auctionsEnabled],
                    ['evenBuild', en.rules.evenBuild],
                    ['noRentInJail', en.rules.noRentInJail],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between">
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      disabled={!isHost}
                      checked={roomState.config[key]}
                      onChange={(e) =>
                        sendTransport({
                          type: 'room.updateConfig',
                          payload: {
                            config: { ...roomState.config, [key]: e.target.checked },
                          },
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Lobby Chat */}
            <div className="flex h-40 flex-col rounded-xl border border-slate-800 bg-slate-950/60 text-xs">
              <div className="flex-1 space-y-1 overflow-y-auto p-2 text-[11px]">
                {chatMessages.map((m) => (
                  <div key={m.id}>
                    <strong className="text-sky-300">{m.from}: </strong>
                    <span>{m.text}</span>
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatText.trim()) return;
                  sendChat(chatText);
                  setChatText('');
                }}
                className="flex border-t border-slate-800 p-1.5"
              >
                <input
                  type="text"
                  maxLength={200}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder={en.hud.chatPlaceholder}
                  className="flex-1 rounded-l-lg bg-slate-900 px-2 py-1 text-xs outline-none"
                />
                <button
                  type="submit"
                  className="rounded-r-lg bg-sky-500 px-3 py-1 font-bold text-slate-950"
                >
                  {en.hud.sendChat}
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* Footer action */}
        <div className="mt-4 flex gap-3 border-t border-slate-800 pt-3">
          {!isHost && mySeat && (
            <button
              type="button"
              onClick={() =>
                sendTransport({ type: 'room.setReady', payload: { ready: !mySeat.ready } })
              }
              className={`flex-1 rounded-xl py-3 text-sm font-black ${
                mySeat.ready
                  ? 'bg-slate-700 text-white'
                  : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
              }`}
            >
              {mySeat.ready ? 'Cancel Ready' : en.lobby.ready}
            </button>
          )}
          {isHost ? (
            <button
              type="button"
              disabled={!canStart}
              onClick={() => sendTransport({ type: 'room.start' })}
              className="flex-1 rounded-xl bg-amber-500 py-3 text-sm font-black text-slate-950 shadow-lg hover:bg-amber-400 disabled:opacity-40"
            >
              {en.lobby.startGame}
            </button>
          ) : (
            <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
              {en.lobby.waitingForHost}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
