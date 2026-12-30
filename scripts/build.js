import fs from 'fs';
import path from 'path';
import ncc from '@vercel/ncc';

const entry = path.resolve('index.js');
const outDir = path.resolve('dist');

// Emit CommonJS because ncc's ESM mode leaves bare require() calls for Node builtins inside CJS dependencies.
const { code, map, assets } = await ncc(entry, {
  esm: false,
  sourceMap: true,
  license: 'licenses.txt',
});

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(path.join(outDir, 'index.js'), code);
if (map) {
  fs.writeFileSync(path.join(outDir, 'index.js.map'), map);
}

for (const [name, asset] of Object.entries(assets)) {
  const assetPath = path.join(outDir, name);
  fs.mkdirSync(path.dirname(assetPath), { recursive: true });
  fs.writeFileSync(assetPath, asset.source, { mode: asset.permissions });
}

fs.writeFileSync(path.join(outDir, 'package.json'), '{\n  "type": "commonjs"\n}\n');
