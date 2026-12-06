// Solis Cinder — Meridian-IV Expedition — make.fun entry hand-in script (Node 22 stdlib + vendor/makefun-game.ts)
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR || '/output';

const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyIfPresent(src: string, dest: string): void {
  if (!existsSync(src)) return;
  cpSync(src, dest, { recursive: true, force: true });
}

function runHandIn(): void {
  mkdirSync(OUTPUT_DIR, { recursive: true });

  const gameSrc = join(REPO_ROOT, 'game');
  const gameDest = join(OUTPUT_DIR, 'game');
  copyIfPresent(gameSrc, gameDest);

  const shotsSrc = join(REPO_ROOT, 'screenshots');
  const shotsDest = join(OUTPUT_DIR, 'screenshots');
  mkdirSync(shotsDest, { recursive: true });
  copyIfPresent(shotsSrc, shotsDest);

  try {
    const dossierBytes = buildDossier(OUTPUT_DIR, GATE_CAPS);
    writeFileSync(join(OUTPUT_DIR, 'dossier.json'), dossierBytes);
  } catch (err) {
    if (err instanceof DossierError) {
      const limitTag = err.limit ? ` [limit=${err.limit}]` : '';
      console.error(`Solis Cinder hand-in refused${limitTag}: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

runHandIn();
