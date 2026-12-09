import { useState } from 'react';
import { useGameStore } from '../store/gameStore';
import { CHARACTERS, characterById } from '../data/characters';
import type { BotDifficulty } from '../generated';
import { en } from '../i18n/en';
import { CharacterAvatar } from '../components/CharacterAvatar';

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
      <div className="toy-panel animate-soft-pop pointer-events-auto max-h-[94dvh] w-full max-w-3xl overflow-y-auto rounded-[28px] p-5 text-slate-800">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-emerald-100 pb-3.5">
          <div>
            <h2 className="font-display text-2xl font-black text-slate-800">{en.lobby.title}</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500">
              <span>{en.lobby.roomCode}:</span>
              <span
                data-testid="room-code"
                className="rounded-xl border-2 border-amber-300 bg-amber-100 px-3 py-0.5 font-mono text-base font-black tracking-[0.2em] text-amber-900"
              >
                {roomState.code}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="btn-3d rounded-xl border-b-2 border-sky-700 bg-sky-500 px-3 py-1 text-xs font-extrabold text-white"
              >
                {copied ? en.lobby.copied : en.lobby.copyLink}
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={returnHome}
            className="btn-3d rounded-xl border-b-3 border-rose-700 bg-rose-500 px-3.5 py-2 text-xs font-black text-white"
          >
            {en.lobby.leaveRoom}
          </button>
        </div>

        {isSpectator && (
          <div className="mt-3 rounded-2xl border-2 border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-extrabold text-sky-800">
            {en.lobby.spectatorBanner}
          </div>
        )}

        {errorBanner && (
          <div className="mt-3 flex items-center justify-between rounded-2xl border-2 border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
            <span>{errorBanner}</span>
            <button type="button" onClick={clearError} className="font-black">
              ✕
            </button>
          </div>
        )}

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {/* Left: Seats + Character picker */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold tracking-wider text-slate-500 uppercase">
                {en.lobby.seats} ({roomState.seats.length}/6)
              </span>
              {isHost && roomState.seats.length < 6 && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={botDiff}
                    onChange={(e) => setBotDiff(e.target.value as BotDifficulty)}
                    className="rounded-xl border-2 border-slate-200 bg-white px-2 py-1 text-xs font-extrabold text-slate-700"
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
                    className="btn-3d rounded-xl border-b-2 border-emerald-700 bg-emerald-500 px-2.5 py-1 text-xs font-black text-white"
                  >
                    + {en.lobby.addBot}
                  </button>
                </div>
              )}
            </div>

            <div className="space-y-2">
              {roomState.seats.map((seat) => {
                const ch = characterById(seat.character);
                const isSeatHost = seat.playerId === roomState.hostId;
                return (
                  <div
                    key={seat.seatId}
                    className="flex items-center justify-between rounded-2xl border-2 border-slate-200/80 bg-white px-3 py-2 text-xs shadow-sm"
                  >
                    <div className="flex items-center gap-2.5">
                      <CharacterAvatar characterId={ch.id} size="sm" />
                      <div>
                        <div className="font-extrabold text-slate-800">
                          {seat.name}
                          {isSeatHost && (
                            <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-800">
                              {en.lobby.hostBadge}
                            </span>
                          )}
                          {seat.isBot && (
                            <span className="ml-1.5 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-black text-sky-700">
                              {en.lobby.botBadge}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-semibold text-slate-500">
                          {ch.name} — {ch.species}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                          seat.ready
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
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
                          className="rounded-lg bg-rose-500 px-2 py-0.5 text-[10px] font-black text-white hover:bg-rose-600"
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
                          className="rounded-lg bg-rose-500 px-2 py-0.5 text-[10px] font-black text-white hover:bg-rose-600"
                        >
                          {en.lobby.kick}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {mySeat && (
              <div>
                <div className="text-[11px] font-extrabold tracking-wider text-slate-500 uppercase">
                  {en.home.pickCharacter}
                </div>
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
                        className={`flex flex-col items-center rounded-2xl border-2 p-1.5 text-[11px] font-extrabold ${
                          mine
                            ? 'border-amber-400 bg-amber-100 text-slate-900 shadow-sm'
                            : taken
                              ? 'border-slate-200 bg-slate-100 opacity-35'
                              : 'border-slate-200 bg-white hover:border-sky-300'
                        }`}
                      >
                        <CharacterAvatar characterId={ch.id} size="xs" />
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
            <div className="rounded-2xl border-2 border-emerald-100 bg-emerald-50/60 p-3.5 text-xs">
              <div className="mb-2 font-extrabold tracking-wider text-emerald-800 uppercase">
                {en.home.houseRules} {isHost ? '' : '(Read-only)'}
              </div>
              <div className="space-y-2 font-bold text-slate-700">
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
                      className="h-4 w-4 accent-emerald-500"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Lobby Chat */}
            <div className="flex h-40 flex-col rounded-2xl border-2 border-slate-200 bg-white text-xs shadow-inner">
              <div className="flex-1 space-y-1 overflow-y-auto p-2.5 text-[11px] font-semibold text-slate-700">
                {chatMessages.map((m) => (
                  <div key={m.id}>
                    <strong className="text-sky-600">{m.from}: </strong>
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
                className="flex border-t-2 border-slate-100 p-1.5"
              >
                <input
                  type="text"
                  maxLength={200}
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder={en.hud.chatPlaceholder}
                  className="flex-1 rounded-l-xl bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-800 outline-none"
                />
                <button
                  type="submit"
                  className="rounded-r-xl bg-sky-500 px-3 py-1.5 font-extrabold text-white hover:bg-sky-600"
                >
                  {en.hud.sendChat}
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* Footer action */}
        <div className="mt-4 flex gap-3 border-t-2 border-emerald-100 pt-3.5">
          {!isHost && mySeat && (
            <button
              type="button"
              onClick={() =>
                sendTransport({ type: 'room.setReady', payload: { ready: !mySeat.ready } })
              }
              className={`btn-3d flex-1 rounded-2xl border-b-4 py-3 font-display text-sm font-black ${
                mySeat.ready
                  ? 'border-slate-500 bg-slate-400 text-white'
                  : 'border-emerald-700 bg-gradient-to-b from-emerald-400 to-emerald-500 text-white'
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
              className="btn-3d flex-1 rounded-2xl border-b-[5px] border-emerald-700 bg-gradient-to-b from-lime-400 via-emerald-500 to-emerald-600 py-3 font-display text-base font-black text-white shadow-lg disabled:opacity-40"
            >
              {en.lobby.startGame}
            </button>
          ) : (
            <div className="flex flex-1 items-center justify-center text-xs font-bold text-slate-500">
              {en.lobby.waitingForHost}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
