import { useState } from 'react';
import { CHARACTERS, characterById } from '../data/characters';
import { DEFAULT_CONFIG, useGameStore } from '../store/gameStore';
import type { BotDifficulty, GameConfig } from '../generated';
import { en } from '../i18n/en';
import { requestLandscapeLock } from './orientation';
import { CharacterAvatar } from '../components/CharacterAvatar';
import { DiceIcon } from '../components/Icons';

interface HomeScreenProps {
  onCreateRoom: (config: GameConfig) => void;
  onJoinRoom: (code: string) => void;
  initialJoinCode?: string;
}

export function HomeScreen({ onCreateRoom, onJoinRoom, initialJoinCode = '' }: HomeScreenProps) {
  const playerName = useGameStore((s) => s.playerName);
  const setPlayerName = useGameStore((s) => s.setPlayerName);
  const selectedCharacter = useGameStore((s) => s.selectedCharacter);
  const setSelectedCharacter = useGameStore((s) => s.setSelectedCharacter);
  const savedGame = useGameStore((s) => s.savedGame);
  const startSolo = useGameStore((s) => s.startSolo);
  const resumeSaved = useGameStore((s) => s.resumeSaved);
  const errorBanner = useGameStore((s) => s.errorBanner);
  const clearError = useGameStore((s) => s.clearError);
  const connectionStatus = useGameStore((s) => s.connectionStatus);

  const [tab, setTab] = useState<'solo' | 'multi'>(initialJoinCode ? 'multi' : 'solo');
  const [botCount, setBotCount] = useState(3);
  const [difficulty, setDifficulty] = useState<BotDifficulty>('MEDIUM');
  const [hotSeat, setHotSeat] = useState(false);
  const [joinCode, setJoinCode] = useState(initialJoinCode.toUpperCase());
  const [showRules, setShowRules] = useState(false);
  const [config, setConfig] = useState<GameConfig>({ ...DEFAULT_CONFIG });

  const activeChar = characterById(selectedCharacter);

  const handleStartSolo = () => {
    void requestLandscapeLock();
    startSolo({ botCount, difficulty, config, hotSeat });
  };

  const handleResume = () => {
    void requestLandscapeLock();
    resumeSaved();
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center p-3 sm:p-6">
      <div className="toy-panel animate-soft-pop pointer-events-auto max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-[28px] p-5 text-slate-800 sm:p-6">
        {/* Joyful Red Board-Game Crest Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-emerald-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex flex-col items-start">
              <div className="rounded-2xl border-[3px] border-white bg-gradient-to-b from-rose-500 to-red-600 px-4 py-1.5 shadow-[0_5px_0_#991b1b,0_10px_18px_rgba(185,28,28,0.28)]">
                <h1 className="font-display text-2xl font-black tracking-wide text-white drop-shadow-sm sm:text-3xl">
                  {en.appTitle}
                </h1>
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <span className="rounded-full bg-teal-600 px-2.5 py-0.5 text-[11px] font-extrabold tracking-wider text-amber-200 uppercase shadow-sm">
                  {en.subtitle}
                </span>
                <span className="text-xs font-bold text-slate-500">{en.tagline}</span>
              </div>
            </div>
          </div>

          {savedGame && (
            <button
              type="button"
              onClick={handleResume}
              className="btn-3d rounded-2xl border-b-4 border-emerald-700 bg-gradient-to-b from-emerald-400 to-emerald-500 px-4 py-2.5 font-display text-xs font-black text-white shadow-md"
            >
              {en.home.resumeGame} (Turn {savedGame.turnNumber})
            </button>
          )}
        </div>

        {errorBanner && (
          <div className="mt-3 flex items-center justify-between rounded-2xl border-2 border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={clearError}
              className="ml-2 rounded-full bg-rose-200 px-2 py-0.5 font-black text-rose-700 hover:bg-rose-300"
            >
              ✕
            </button>
          </div>
        )}

        {/* Identity + Chibi Character Picker */}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="player-name"
              className="block text-[11px] font-extrabold tracking-wider text-slate-500 uppercase"
            >
              {en.home.yourName}
            </label>
            <input
              id="player-name"
              type="text"
              maxLength={20}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              placeholder={en.home.namePlaceholder}
              className="mt-1.5 w-full rounded-2xl border-2 border-slate-200 bg-white px-3.5 py-2.5 text-sm font-extrabold text-slate-800 shadow-inner outline-none focus:border-sky-400"
            />
            <div className="mt-3 flex items-center gap-3 rounded-2xl border-2 border-amber-200/80 bg-gradient-to-r from-amber-50 to-orange-50/70 p-3 shadow-sm">
              <CharacterAvatar characterId={activeChar.id} size="lg" />
              <div>
                <div className="font-display text-base font-black text-slate-800">
                  {activeChar.name}
                </div>
                <div className="text-xs font-bold text-amber-700">{activeChar.species}</div>
              </div>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-extrabold tracking-wider text-slate-500 uppercase">
              {en.home.pickCharacter}
            </div>
            <div className="mt-1.5 grid grid-cols-4 gap-2">
              {CHARACTERS.map((ch) => {
                const active = ch.id === selectedCharacter;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setSelectedCharacter(ch.id)}
                    className={`flex flex-col items-center rounded-2xl border-2 p-1.5 text-center transition ${
                      active
                        ? 'scale-[1.03] border-amber-400 bg-amber-100/90 shadow-md ring-2 ring-amber-300/60'
                        : 'border-slate-200/90 bg-white/90 hover:border-sky-300 hover:bg-sky-50/70'
                    }`}
                  >
                    <CharacterAvatar characterId={ch.id} size="sm" />
                    <span className="mt-1 text-[11px] font-extrabold text-slate-700">{ch.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="mt-5 flex gap-2 rounded-2xl bg-slate-200/75 p-1.5 shadow-inner">
          <button
            type="button"
            onClick={() => setTab('solo')}
            className={`btn-3d flex-1 rounded-xl py-2 font-display text-sm font-black transition ${
              tab === 'solo'
                ? 'border-b-4 border-amber-600 bg-gradient-to-b from-amber-400 to-amber-500 text-amber-950 shadow'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {en.home.playSolo}
          </button>
          <button
            type="button"
            onClick={() => setTab('multi')}
            className={`btn-3d flex-1 rounded-xl py-2 font-display text-sm font-black transition ${
              tab === 'multi'
                ? 'border-b-4 border-sky-700 bg-gradient-to-b from-sky-400 to-sky-500 text-white shadow'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {en.home.multiplayer}
          </button>
        </div>

        {tab === 'solo' ? (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className="text-[11px] font-extrabold text-slate-500 uppercase">
                  {en.home.botsCount}
                </label>
                <select
                  value={botCount}
                  onChange={(e) => setBotCount(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-extrabold text-slate-800"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} {hotSeat ? 'Humans' : n === 1 ? 'Bot' : 'Bots'} ({n + 1}P)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] font-extrabold text-slate-500 uppercase">
                  {en.home.difficulty}
                </label>
                <select
                  value={difficulty}
                  disabled={hotSeat}
                  onChange={(e) => setDifficulty(e.target.value as BotDifficulty)}
                  className="mt-1 w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-extrabold text-slate-800 disabled:opacity-45"
                >
                  <option value="EASY">Easy</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HARD">Hard</option>
                </select>
              </div>
              <div className="col-span-2 flex items-end sm:col-span-1">
                <label className="flex w-full cursor-pointer items-center gap-2 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-xs font-extrabold text-slate-700">
                  <input
                    type="checkbox"
                    checked={hotSeat}
                    onChange={(e) => setHotSeat(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  {en.home.hotSeat}
                </label>
              </div>
            </div>

            {/* House rules toggle */}
            <div>
              <button
                type="button"
                onClick={() => setShowRules((v) => !v)}
                className="text-xs font-extrabold text-sky-600 hover:text-sky-700"
              >
                {showRules ? '▾' : '▸'} {en.home.houseRules}
              </button>
              {showRules && (
                <div className="mt-2 grid grid-cols-1 gap-2 rounded-2xl border-2 border-emerald-100 bg-emerald-50/60 p-3 text-xs font-bold text-slate-700 sm:grid-cols-2">
                  <label className="flex items-center justify-between gap-2">
                    <span>{en.rules.startingCash}</span>
                    <input
                      type="number"
                      min={500}
                      max={5000}
                      step={100}
                      value={config.startingCash}
                      onChange={(e) =>
                        setConfig({ ...config, startingCash: Number(e.target.value) || 1500 })
                      }
                      className="w-20 rounded-lg border-2 border-slate-200 bg-white px-2 py-1 text-right font-mono font-black"
                    />
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.freeParkingJackpot}
                      onChange={(e) =>
                        setConfig({ ...config, freeParkingJackpot: e.target.checked })
                      }
                      className="accent-emerald-500"
                    />
                    {en.rules.freeParkingJackpot}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.doubleGoOnLand}
                      onChange={(e) => setConfig({ ...config, doubleGoOnLand: e.target.checked })}
                      className="accent-emerald-500"
                    />
                    {en.rules.doubleGoOnLand}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.auctionsEnabled}
                      onChange={(e) => setConfig({ ...config, auctionsEnabled: e.target.checked })}
                      className="accent-emerald-500"
                    />
                    {en.rules.auctionsEnabled}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.evenBuild}
                      onChange={(e) => setConfig({ ...config, evenBuild: e.target.checked })}
                      className="accent-emerald-500"
                    />
                    {en.rules.evenBuild}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.noRentInJail}
                      onChange={(e) => setConfig({ ...config, noRentInJail: e.target.checked })}
                      className="accent-emerald-500"
                    />
                    {en.rules.noRentInJail}
                  </label>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleStartSolo}
              className="btn-3d flex w-full items-center justify-center gap-2 rounded-2xl border-b-[5px] border-emerald-700 bg-gradient-to-b from-lime-400 via-emerald-500 to-emerald-600 py-3.5 font-display text-lg font-black tracking-wide text-white shadow-lg shadow-emerald-600/25"
            >
              <DiceIcon className="h-6 w-6" />
              {en.home.startSolo}
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <button
              type="button"
              disabled={connectionStatus === 'connecting'}
              onClick={() => {
                void requestLandscapeLock();
                onCreateRoom(config);
              }}
              className="btn-3d w-full rounded-2xl border-b-[5px] border-sky-700 bg-gradient-to-b from-sky-400 to-sky-600 py-3.5 font-display text-base font-black text-white shadow-lg disabled:opacity-50"
            >
              {connectionStatus === 'connecting' ? en.home.connecting : en.home.createRoom}
            </button>

            <div className="flex gap-2">
              <input
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder={en.home.roomCodePlaceholder}
                className="flex-1 rounded-2xl border-2 border-slate-200 bg-white px-3 py-2.5 text-center font-mono text-base font-black tracking-[0.25em] text-slate-800 uppercase shadow-inner outline-none focus:border-sky-400"
              />
              <button
                type="button"
                disabled={joinCode.length < 4 || connectionStatus === 'connecting'}
                onClick={() => {
                  void requestLandscapeLock();
                  onJoinRoom(joinCode);
                }}
                className="btn-3d rounded-2xl border-b-4 border-emerald-700 bg-gradient-to-b from-emerald-400 to-emerald-500 px-6 py-2.5 font-display text-sm font-black text-white shadow disabled:opacity-40"
              >
                {en.home.joinRoom}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
