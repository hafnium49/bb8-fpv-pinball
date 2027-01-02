import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// The web and iPhone versions each keep a copy of these files.
const shared = [
  'scripts/reference-course-check.ts',
  'src/physics/reference-course-data.json',
  'src/physics/reference-motion.ts',
  'src/physics/route-geometry.ts',
  'src/physics/route-state.ts',
  'src/physics/simulation.ts',
  'src/physics/table.ts',
  'src/render/arcade-post.ts',
  'src/render/artwork.ts',
  'src/render/cabinet-theme.ts',
  'src/render/fidelity-bake.ts',
  'src/render/look-around.ts',
  'src/render/material-optimizations.ts',
  'src/render/night-market-clearance.ts',
  'src/render/night-market-layout.ts',
  'src/render/night-market-paving.ts',
  'src/render/reference-artwork.ts',
  'src/render/route-camera.ts',
  'src/render/route-model.ts',
  'src/render/static-batch.ts',
  'src/render/table-model.ts',
  'src/render/wall-palette.ts',
  'src/ui/voice-bank.ts',
  'tests/head-loss.test.ts',
  'tests/material-optimizations.test.ts',
  'tests/night-market-clearance.test.ts',
  'tests/night-market-layout.test.ts',
  'tests/reference-course.test.ts',
  'tests/static-batch.test.ts',
];

for (const path of shared)
  test(path + ' matches its iPhone copy', () => {
    const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    assert.ok(read(path) === read('ios/' + path), path + ' and ios/' + path + ' differ');
  });
