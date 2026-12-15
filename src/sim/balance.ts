export const ARENA_W = 18;
export const ARENA_H = 32;
export const RIVER_Y = 16;
export const RIVER_HALF = 1.0;
export const BRIDGES = [3.5, 14.5];
export const BRIDGE_HALF = 1.5;

export const TICK = 1 / 30;
export const MATCH_TIME = 180;
export const DOUBLE_AT = 120;
export const OVERTIME = 60;

export const ELIXIR_MAX = 10;
export const ELIXIR_START = 5;
export const ELIXIR_REGEN = 1 / 2.8;

export type CardId =
  | 'knight'
  | 'colossus'
  | 'bowmen'
  | 'bones'
  | 'wyrm'
  | 'bomber'
  | 'fireball'
  | 'cannon'
  | 'rats'
  | 'raider';

export interface UnitDef {
  hp: number;
  dmg: number;
  hitSpeed: number;
  windup: number;
  speed: number;
  range: number;
  sight: number;
  radius: number;
  mass: number;
  flying: boolean;
  hitsAir: boolean;
  hitsGround: boolean;
  bldOnly: boolean;
  splash: number;
  projSpeed: number;
  deploy: number;
  life: number;
}

export interface CardDef {
  id: CardId;
  name: string;
  cost: number;
  kind: 'troop' | 'building' | 'spell';
  count: number;
  spread: number;
  blurb: string;
  tags: string[];
  unit?: UnitDef;
  spell?: { radius: number; dmg: number; towerMul: number; delay: number; knock: number };
}

const base = (o: Partial<UnitDef>): UnitDef => ({
  hp: 1000,
  dmg: 100,
  hitSpeed: 1.2,
  windup: 0.3,
  speed: 1.1,
  range: 0.2,
  sight: 5.5,
  radius: 0.5,
  mass: 5,
  flying: false,
  hitsAir: false,
  hitsGround: true,
  bldOnly: false,
  splash: 0,
  projSpeed: 0,
  deploy: 0.9,
  life: 0,
  ...o,
});

export const CARDS: Record<CardId, CardDef> = {
  knight: {
    id: 'knight',
    name: 'Knight',
    cost: 3,
    kind: 'troop',
    count: 1,
    spread: 0,
    blurb: 'Sturdy all-rounder. Ground only.',
    tags: ['melee', 'ground'],
    unit: base({ hp: 1450, dmg: 150, hitSpeed: 1.2, speed: 1.2, radius: 0.55, mass: 8 }),
  },
  colossus: {
    id: 'colossus',
    name: 'Colossus',
    cost: 5,
    kind: 'troop',
    count: 1,
    spread: 0,
    blurb: 'Slow tank. Only attacks buildings.',
    tags: ['tank', 'buildings'],
    unit: base({ hp: 3900, dmg: 210, hitSpeed: 1.5, speed: 0.85, radius: 0.9, mass: 30, bldOnly: true, sight: 6 }),
  },
  bowmen: {
    id: 'bowmen',
    name: 'Bowmen',
    cost: 3,
    kind: 'troop',
    count: 2,
    spread: 0.8,
    blurb: 'Two archers. Hit ground and air.',
    tags: ['ranged', 'air'],
    unit: base({
      hp: 270,
      dmg: 80,
      hitSpeed: 0.95,
      windup: 0.25,
      speed: 1.2,
      range: 5,
      sight: 6.5,
      radius: 0.4,
      mass: 3,
      hitsAir: true,
      projSpeed: 14,
    }),
  },
  bones: {
    id: 'bones',
    name: 'Bone Horde',
    cost: 3,
    kind: 'troop',
    count: 10,
    spread: 1.6,
    blurb: 'Swarm of skeletons. Shreds tanks.',
    tags: ['swarm'],
    unit: base({
      hp: 75,
      dmg: 72,
      hitSpeed: 1.0,
      windup: 0.2,
      speed: 1.75,
      radius: 0.3,
      mass: 1,
      deploy: 0.8,
      sight: 5,
    }),
  },
  wyrm: {
    id: 'wyrm',
    name: 'Wyrmling',
    cost: 4,
    kind: 'troop',
    count: 1,
    spread: 0,
    blurb: 'Flying. Splash fire hits ground and air.',
    tags: ['air', 'splash'],
    unit: base({
      hp: 1000,
      dmg: 115,
      hitSpeed: 1.5,
      windup: 0.35,
      speed: 1.4,
      range: 3.2,
      sight: 6,
      radius: 0.55,
      mass: 4,
      flying: true,
      hitsAir: true,
      splash: 1.3,
      projSpeed: 9,
    }),
  },
  bomber: {
    id: 'bomber',
    name: 'Bomber',
    cost: 2,
    kind: 'troop',
    count: 1,
    spread: 0,
    blurb: 'Splash bombs. Ground only. Fragile.',
    tags: ['splash', 'ranged'],
    unit: base({
      hp: 310,
      dmg: 170,
      hitSpeed: 1.9,
      windup: 0.4,
      speed: 1.1,
      range: 4.5,
      sight: 6,
      radius: 0.4,
      mass: 3,
      splash: 1.3,
      projSpeed: 8,
    }),
  },
  fireball: {
    id: 'fireball',
    name: 'Fireball',
    cost: 4,
    kind: 'spell',
    count: 0,
    spread: 0,
    blurb: 'Area damage. Weak against towers.',
    tags: ['spell'],
    spell: { radius: 2.4, dmg: 460, towerMul: 0.35, delay: 0.75, knock: 1.6 },
  },
  cannon: {
    id: 'cannon',
    name: 'Cannon',
    cost: 3,
    kind: 'building',
    count: 1,
    spread: 0,
    blurb: 'Defensive building. Ground only. Decays.',
    tags: ['building', 'ground'],
    unit: base({
      hp: 900,
      dmg: 130,
      hitSpeed: 0.85,
      windup: 0.15,
      speed: 0,
      range: 5.5,
      sight: 5.5,
      radius: 0.75,
      mass: 1000,
      projSpeed: 15,
      life: 30,
      deploy: 0.9,
    }),
  },
  rats: {
    id: 'rats',
    name: 'Rats',
    cost: 1,
    kind: 'troop',
    count: 3,
    spread: 0.9,
    blurb: 'Cheap and fast. Great for cycling.',
    tags: ['cycle', 'swarm'],
    unit: base({ hp: 95, dmg: 55, hitSpeed: 0.9, windup: 0.2, speed: 1.9, radius: 0.28, mass: 1, deploy: 0.7, sight: 5 }),
  },
  raider: {
    id: 'raider',
    name: 'Raider',
    cost: 4,
    kind: 'troop',
    count: 1,
    spread: 0,
    blurb: 'Lightning fast. Charges buildings.',
    tags: ['fast', 'buildings'],
    unit: base({
      hp: 1250,
      dmg: 200,
      hitSpeed: 1.5,
      windup: 0.3,
      speed: 2.3,
      radius: 0.6,
      mass: 9,
      bldOnly: true,
      sight: 5,
    }),
  },
};

export const ALL_CARDS = Object.keys(CARDS) as CardId[];
export const DEFAULT_DECK: CardId[] = ['knight', 'colossus', 'bowmen', 'bones', 'wyrm', 'fireball', 'cannon', 'rats'];

export interface TowerDef {
  hp: number;
  dmg: number;
  hitSpeed: number;
  range: number;
  radius: number;
  projSpeed: number;
}
// Princess range 9 reaches the near bridge exit on its own side (~8 tiles to
// river edge at same x); previously 7.5 left small units at the exit unscathed.
export const PRINCESS: TowerDef = { hp: 1500, dmg: 95, hitSpeed: 0.8, range: 9, radius: 1.4, projSpeed: 16 };
export const KING: TowerDef = { hp: 3200, dmg: 110, hitSpeed: 1.0, range: 8, radius: 1.9, projSpeed: 16 };

export const TOWER_POS = {
  princess: [
    { x: 3.5, y: 25.5 },
    { x: 14.5, y: 25.5 },
  ],
  king: { x: 9, y: 28.2 },
};

export const unitValue = (card: CardId): number => {
  const c = CARDS[card];
  return c.kind === 'spell' ? c.cost : c.cost / Math.max(1, c.count);
};
