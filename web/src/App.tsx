import { useEffect } from 'react';
import { GameScene } from './scene/GameScene';
import { MobileShell } from './hud/MobileShell';
import { HomeScreen } from './hud/HomeScreen';
import { LobbyScreen } from './hud/LobbyScreen';
import { GameHud } from './hud/GameHud';
import { ResultsScreen } from './hud/ResultsScreen';
import { useGameStore } from './store/gameStore';
import { WsTransport } from './net/wsTransport';
import type { GameConfig } from './generated';
import { sfx } from './audio/sfx';

function extractRouteRoomCode(): string {
  if (typeof window === 'undefined') return '';
  const match = window.location.pathname.match(/^\/r\/([A-Za-z0-9]{4,8})/);
  return match ? match[1].toUpperCase() : '';
}

export function App() {
  const screen = useGameStore((s) => s.screen);
  const initLocalBoot = useGameStore((s) => s.initLocalBoot);
  const initialJoinCode = extractRouteRoomCode();

  useEffect(() => {
    initLocalBoot();
  }, [initLocalBoot]);

  const connectMultiplayer = (onOpenMsg: (ws: WsTransport) => void) => {
    sfx.unlock();
    const { playerName, selectedCharacter, attachTransport, setConnectionStatus } =
      useGameStore.getState();
    const savedSession =
      typeof localStorage !== 'undefined' ? localStorage.getItem('pass-go-session') : null;

    const ws = new WsTransport({
      name: playerName.trim() || 'Captain Alex',
      character: selectedCharacter,
      sessionToken: savedSession,
      onStatus: setConnectionStatus,
      onInitialOpen: (t) => onOpenMsg(t),
    });
    attachTransport(ws);
  };

  const handleCreateRoom = (config: GameConfig) => {
    connectMultiplayer((ws) => {
      ws.send({ type: 'room.create', payload: { config } });
    });
  };

  const handleJoinRoom = (code: string) => {
    connectMultiplayer((ws) => {
      ws.send({ type: 'room.join', payload: { code: code.toUpperCase() } });
    });
  };

  return (
    <MobileShell>
      <GameScene />
      {screen === 'home' && (
        <HomeScreen
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          initialJoinCode={initialJoinCode}
        />
      )}
      {screen === 'lobby' && <LobbyScreen />}
      {screen === 'game' && <GameHud />}
      {screen === 'results' && <ResultsScreen />}
    </MobileShell>
  );
}
