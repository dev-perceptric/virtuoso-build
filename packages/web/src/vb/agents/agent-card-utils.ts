export const agentCardUtils = {
  lastRunLabel({
    lastRun,
    now,
  }: {
    lastRun: LastRun | null;
    now: number;
  }): LastRunLabel {
    if (lastRun === null) {
      return { text: 'Never run', tone: 'idle' };
    }
    const tone = lastRun.status === 'failed' ? 'failed' : 'ok';
    return {
      text: `Ran ${timeAgo({ from: Date.parse(lastRun.created), now })}`,
      tone,
    };
  },
  pieceIcons<T>(pieces: T[]): { shown: T[]; extra: number } {
    return {
      shown: pieces.slice(0, MAX_PIECE_ICONS),
      extra: Math.max(0, pieces.length - MAX_PIECE_ICONS),
    };
  },
  avatarPixels(seed: string): AvatarPixels {
    const bytes = seedBytes(seed);
    const half = AVATAR_SIZE / 2;
    const rows = Array.from({ length: AVATAR_SIZE }, (_, row) => {
      const left = Array.from({ length: half }, (_, col) => {
        const byte = bytes[(row * half + col) % bytes.length];
        return (byte & 1) === 1 || (row === EYE_ROW && col === EYE_COL);
      });
      return [...left, ...[...left].reverse()];
    });
    return {
      rows,
      color: AVATAR_COLORS[bytes[0] % AVATAR_COLORS.length],
      eyeRow: EYE_ROW,
      eyeCols: [EYE_COL, AVATAR_SIZE - 1 - EYE_COL],
    };
  },
  countLabel(count: number): string {
    return count === 1 ? '1 agent' : `${count} agents`;
  },
};

function timeAgo({ from, now }: { from: number; now: number }): string {
  const seconds = Math.max(0, Math.round((now - from) / MS_PER_SECOND));
  const unit = TIME_UNITS.find((candidate) => seconds >= candidate.seconds);
  if (unit === undefined) {
    return 'just now';
  }
  return `${Math.floor(seconds / unit.seconds)} ${unit.label} ago`;
}

function seedBytes(seed: string): number[] {
  const source = seed.length > 0 ? seed : 'agent';
  return Array.from({ length: SEED_BYTES }, (_, index) => {
    const hash = Array.from(source).reduce(
      (acc, char) => Math.imul(acc ^ char.charCodeAt(0), FNV_PRIME) >>> 0,
      (FNV_OFFSET ^ index) >>> 0,
    );
    return hash & BYTE_MASK;
  });
}

const MAX_PIECE_ICONS = 4;
const AVATAR_SIZE = 8;
const EYE_ROW = 3;
const EYE_COL = 2;
const SEED_BYTES = 32;
const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;
const BYTE_MASK = 255;
const MS_PER_SECOND = 1000;
const AVATAR_COLORS = [
  '#3f76ff',
  '#16a34a',
  '#d97706',
  '#db2777',
  '#7c3aed',
  '#0891b2',
];
const TIME_UNITS = [
  { seconds: 86400, label: 'd' },
  { seconds: 3600, label: 'h' },
  { seconds: 60, label: 'min' },
];

type LastRun = { status: 'running' | 'succeeded' | 'failed'; created: string };

export type LastRunLabel = { text: string; tone: 'ok' | 'failed' | 'idle' };

export type AvatarPixels = {
  rows: boolean[][];
  color: string;
  eyeRow: number;
  eyeCols: number[];
};
