import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

let _wwdrPem: Buffer | null = null;

/**
 * Load the Apple WWDR G4 intermediate certificate (cached after first call).
 *
 * Path resolution: __dirname is `src/lib/` in dev or `dist/` when bundled by tsup.
 * - Dev:    src/lib/ → ../assets/wwdr-g4.pem → src/assets/wwdr-g4.pem  ✓
 * - Bundle: dist/    → ../assets/wwdr-g4.pem → assets/wwdr-g4.pem     ✓ (Dockerfile: COPY src/assets/ ./assets/)
 */
export function loadWwdrPem(): Buffer {
  if (_wwdrPem !== null) return _wwdrPem;
  _wwdrPem = readFileSync(join(__dirname, '../assets/wwdr-g4.pem'));
  return _wwdrPem;
}
