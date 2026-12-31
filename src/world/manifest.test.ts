import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import manifestJson from '../assets/manifest.json';
import { assetUrl } from './level.js';
import { parseManifest } from './manifest.js';

const manifest = parseManifest(manifestJson);
const PUBLIC_ASSETS = resolve(dirname(fileURLToPath(import.meta.url)), '../../public/assets');

describe('asset manifest paths', () => {
  it('points every model at a file that exists under public/assets', () => {
    for (const [id, model] of Object.entries(manifest.models)) {
      expect(existsSync(join(PUBLIC_ASSETS, model.file)), `missing ${id}: ${model.file}`).toBe(true);
    }
  });

  it('points every texture at a file that exists under public/assets', () => {
    for (const [id, file] of Object.entries(manifest.textures)) {
      expect(existsSync(join(PUBLIC_ASSETS, file)), `missing ${id}: ${file}`).toBe(true);
    }
  });

  it('points every audio sample at a file that exists under public/assets', () => {
    for (const [group, files] of Object.entries(manifest.audio)) {
      expect(files.length, group).toBeGreaterThan(0);
      for (const file of files) {
        expect(existsSync(join(PUBLIC_ASSETS, file)), `missing ${group}: ${file}`).toBe(true);
      }
    }
  });

  it('builds runtime URLs that keep the assets segment', () => {
    // Regression guard: without it the dev server answers a 404 with index.html and the
    // GLTF loader dies with "Unexpected token '<' ... is not valid JSON".
    expect(assetUrl(manifest.models.road_straight.file)).toMatch(/assets\/models\/road_straight\.glb$/);
    expect(assetUrl(manifest.textures.ground_concrete)).toMatch(/assets\/textures\/[\w.-]+$/);
    expect(assetUrl(manifest.audio.rifle_fire_close[0])).toMatch(/assets\/audio\/rifle_fire_close\/[\w.-]+$/);
  });
});
