import { useState } from 'react';
import { CHARACTERS, characterById } from '../data/characters';
import { DEFAULT_CONFIG, useGameStore } from '../store/gameStore';
import type { BotDifficulty, GameConfig } from '../generated';
import { en } from '../i18n/en';
import { requestLandscapeLock } from './orientation';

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
      <div className="pointer-events-auto max-h-[94dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-slate-900/90 p-5 text-slate-100 shadow-2xl backdrop-blur-md sm:p-6">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-amber-400">
              {en.appTitle}
              <span className="ml-2 text-base font-semibold text-sky-300">{en.subtitle}</span>
            </h1>
            <p className="text-xs text-slate-400">{en.tagline}</p>
          </div>
          {savedGame && (
            <button
              type="button"
              onClick={handleResume}
              className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow hover:bg-emerald-500 active:scale-95"
            >
              {en.home.resumeGame} (Turn {savedGame.turnNumber})
            </button>
          )}
        </div>

        {errorBanner && (
          <div className="mt-3 flex items-center justify-between rounded-xl border border-rose-500/40 bg-rose-950/70 px-3 py-2 text-xs text-rose-200">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={clearError}
              className="ml-2 font-bold text-rose-300 hover:text-white"
            >
              ✕
            </button>
          </div>
        )}

        {/* Identity + Character Picker */}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="player-name"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-400"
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
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
            />
            <div className="mt-3 flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-lg font-black text-slate-950 shadow-inner"
                style={{ backgroundColor: activeChar.rimColor }}
              >
                {activeChar.name[0]}
              </div>
              <div>
                <div className="text-sm font-bold text-white">{activeChar.name}</div>
                <div className="text-xs text-slate-400">{activeChar.species}</div>
              </div>
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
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
                    className={`flex flex-col items-center rounded-xl border p-2 text-center transition ${
                      active
                        ? 'border-amber-400 bg-amber-500/20 shadow'
                        : 'border-slate-800 bg-slate-950/50 hover:border-slate-600'
                    }`}
                  >
                    <span
                      className="h-6 w-6 rounded-full border border-white/30"
                      style={{ backgroundColor: ch.primary }}
                    />
                    <span className="mt-1 text-[11px] font-semibold text-slate-200">{ch.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="mt-5 flex gap-2 rounded-xl bg-slate-950/80 p-1">
          <button
            type="button"
            onClick={() => setTab('solo')}
            className={`flex-1 rounded-lg py-2 text-sm font-bold transition ${
              tab === 'solo'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {en.home.playSolo}
          </button>
          <button
            type="button"
            onClick={() => setTab('multi')}
            className={`flex-1 rounded-lg py-2 text-sm font-bold transition ${
              tab === 'multi'
                ? 'bg-sky-500 text-slate-950 shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {en.home.multiplayer}
          </button>
        </div>

        {tab === 'solo' ? (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className="text-xs font-semibold text-slate-400">{en.home.botsCount}</label>
                <select
                  value={botCount}
                  onChange={(e) => setBotCount(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} {hotSeat ? 'Humans' : n === 1 ? 'Bot' : 'Bots'} ({n + 1}P)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-400">{en.home.difficulty}</label>
                <select
                  value={difficulty}
                  disabled={hotSeat}
                  onChange={(e) => setDifficulty(e.target.value as BotDifficulty)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-40"
                >
                  <option value="EASY">Easy</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HARD">Hard</option>
                </select>
              </div>
              <div className="col-span-2 flex items-end sm:col-span-1">
                <label className="flex w-full cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-200">
                  <input
                    type="checkbox"
                    checked={hotSeat}
                    onChange={(e) => setHotSeat(e.target.checked)}
                    className="h-4 w-4 accent-amber-500"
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
                className="text-xs font-semibold text-sky-400 hover:text-sky-300"
              >
                {showRules ? '▾' : '▸'} {en.home.houseRules}
              </button>
              {showRules && (
                <div className="mt-2 grid grid-cols-1 gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs sm:grid-cols-2">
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
                      className="w-20 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-right"
                    />
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.freeParkingJackpot}
                      onChange={(e) =>
                        setConfig({ ...config, freeParkingJackpot: e.target.checked })
                      }
                    />
                    {en.rules.freeParkingJackpot}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.doubleGoOnLand}
                      onChange={(e) => setConfig({ ...config, doubleGoOnLand: e.target.checked })}
                    />
                    {en.rules.doubleGoOnLand}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.auctionsEnabled}
                      onChange={(e) => setConfig({ ...config, auctionsEnabled: e.target.checked })}
                    />
                    {en.rules.auctionsEnabled}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.evenBuild}
                      onChange={(e) => setConfig({ ...config, evenBuild: e.target.checked })}
                    />
                    {en.rules.evenBuild}
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={config.noRentInJail}
                      onChange={(e) => setConfig({ ...config, noRentInJail: e.target.checked })}
                    />
                    {en.rules.noRentInJail}
                  </label>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleStartSolo}
              className="w-full rounded-xl bg-amber-500 py-3 text-base font-black text-slate-950 shadow-lg shadow-amber-500/20 hover:bg-amber-400 active:scale-[0.99]"
            >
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
              className="w-full rounded-xl bg-sky-500 py-3 text-base font-black text-slate-950 shadow-lg hover:bg-sky-400 disabled:opacity-50"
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
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-center font-mono text-base font-bold tracking-[0.25em] text-white uppercase outline-none focus:border-sky-400"
              />
              <button
                type="button"
                disabled={joinCode.length < 4 || connectionStatus === 'connecting'}
                onClick={() => {
                  void requestLandscapeLock();
                  onJoinRoom(joinCode);
                }}
                className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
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
