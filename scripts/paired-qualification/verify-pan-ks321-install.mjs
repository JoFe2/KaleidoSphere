// KS321 M1-3: verify a provisioned pinned PAN dependency before it is
// trusted as the KS321 recipient owner. Local / offline only: it imports
// exactly the files named by services/bi-control/package.json's import map
// (the native-context-projection files that export the redeem functions),
// plus the receiver-owner file used by paired-preview / protected-preview,
// and creates no substitute.
// Usage: node verify-pan-ks321-install.mjs <dependency-root> [expected-commit]
// With the second argument the directory basename must be pan-ks321-<commit>;
// without it (staged extraction) only the files and their exports are
// checked. Exit 0 only when every pinned file exists and exports the
// functions the KS entry points depend on. Missing file / wrong basename /
// missing export -> PROCESS_KS321_OWNER_UNAVAILABLE, exit 1.
import { accessSync, constants } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const COMMIT = '33d1ff8afbbfa91565e1cb237c072277f343a55e';
const rootArg = process.argv[2];
const expectedCommit = process.argv[3] ?? COMMIT;
const fail = () => {
  console.error('PROCESS_KS321_OWNER_UNAVAILABLE');
  process.exit(1);
};
if (!rootArg || !/^[a-f0-9]{40}$/.test(expectedCommit)) fail();
const root = resolve(rootArg);
if (process.argv[3] !== undefined && basename(root) !== `pan-ks321-${expectedCommit}`) fail();
// #pan-ks321-owner / #pan-ks321-owner-v2 in services/bi-control/package.json
// point at these two files; the redeem exports live here, not in the
// receiver-owner module.
const checks = [
  ['src/pan548/native-context-projection-v1.mjs', ['redeemKs321LocalRead', 'openNativeKs321PreviewV1']],
  ['src/pan548/native-context-projection-v2.mjs', ['redeemKs321LocalReadV2', 'openNativeKs321PreviewV2']],
  ['src/pan548/ks321-receiver-owner-v1.mjs', ['createKs321ReceiverOwnerV1', 'confirmKs321SourceInvitationV1', 'receiptInvitationId']],
];
for (const [relative, names] of checks) {
  const file = join(root, relative);
  try { accessSync(file, constants.R_OK); } catch { fail(); }
  let module;
  try { module = await import(pathToFileURL(file).href); } catch { fail(); }
  for (const name of names) {
    if (typeof module?.[name] !== 'function') fail();
  }
}
console.log(`Verified pinned KS321 owner files under ${root} (commit ${expectedCommit})`);
