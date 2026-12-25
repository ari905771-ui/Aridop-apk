export type GameModelKind =
  | 'player_bot'
  | 'hover_car'
  | 'crystal_coin'
  | 'pine_tree'
  | 'watch_tower'
  | 'cyber_crate'
  | 'speed_pad'
  | 'sentinel_drone'
  | 'portal_gate'
  | 'custom_glb';

export type SceneObjectRole =
  | 'prop'
  | 'player'
  | 'collectible'
  | 'obstacle'
  | 'enemy'
  | 'goal'
  | 'boost';

export type EnvironmentPreset = 'studio' | 'sunset' | 'cyber' | 'forest';

export type TransformMode = 'translate' | 'rotate' | 'scale';

export interface StudioObjectData {
  id: string;
  name: string;
  kind: GameModelKind;
  role: SceneObjectRole;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  color: string;
  metalness: number;
  roughness: number;
  fileName?: string;
  format?: string;
  templateId?: string;
}

export interface GameLevelData {
  title: string;
  environment: EnvironmentPreset;
  gravity: number;
  playerSpeed: number;
  objects: StudioObjectData[];
}

export interface ModelCatalogItem {
  kind: Exclude<GameModelKind, 'custom_glb'>;
  label: string;
  defaultRole: SceneObjectRole;
  defaultColor: string;
  defaultMetalness: number;
  defaultRoughness: number;
  collisionRadius: number;
  description: string;
}

export interface GameHudState {
  mode: 'edit' | 'play' | 'won' | 'lost';
  score: number;
  collected: number;
  totalCollectibles: number;
  health: number;
  elapsed: number;
  bestTime: number | null;
}
