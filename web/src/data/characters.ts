export interface CharacterDef {
  id: string;
  name: string;
  species: string;
  primary: string;
  accent: string;
  rimColor: string;
  modelUrl: string;
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: 'pip',
    name: 'Pip',
    species: 'Clockwork Owl',
    primary: '#d97706',
    accent: '#fef3c7',
    rimColor: '#f59e0b',
    modelUrl: '/assets/models/char-pip.glb',
  },
  {
    id: 'mochi',
    name: 'Mochi',
    species: 'Space Otter',
    primary: '#0ea5e9',
    accent: '#e0f2fe',
    rimColor: '#38bdf8',
    modelUrl: '/assets/models/char-mochi.glb',
  },
  {
    id: 'bram',
    name: 'Bram',
    species: 'Acorn Knight',
    primary: '#16a34a',
    accent: '#dcfce7',
    rimColor: '#22c55e',
    modelUrl: '/assets/models/char-bram.glb',
  },
  {
    id: 'zuzu',
    name: 'Zuzu',
    species: 'Paper Crane',
    primary: '#ec4899',
    accent: '#fce7f3',
    rimColor: '#f472b6',
    modelUrl: '/assets/models/char-zuzu.glb',
  },
  {
    id: 'koda',
    name: 'Koda',
    species: 'Teapot Fox',
    primary: '#ef4444',
    accent: '#fee2e2',
    rimColor: '#f87171',
    modelUrl: '/assets/models/char-koda.glb',
  },
  {
    id: 'vesper',
    name: 'Vesper',
    species: 'Lantern Moth',
    primary: '#8b5cf6',
    accent: '#ede9fe',
    rimColor: '#a78bfa',
    modelUrl: '/assets/models/char-vesper.glb',
  },
  {
    id: 'tango',
    name: 'Tango',
    species: 'Compass Frog',
    primary: '#14b8a6',
    accent: '#ccfbf1',
    rimColor: '#2dd4bf',
    modelUrl: '/assets/models/char-tango.glb',
  },
  {
    id: 'nori',
    name: 'Nori',
    species: 'Cloud Cat',
    primary: '#6366f1',
    accent: '#e0e7ff',
    rimColor: '#818cf8',
    modelUrl: '/assets/models/char-nori.glb',
  },
];

export function characterById(id: string): CharacterDef {
  return CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
}
