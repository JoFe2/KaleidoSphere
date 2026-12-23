import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// The source gate owns canonical parent registration so the immutable BI-KS-03
// package preimage remains replayable while this test still runs under both
// `npm test` and `npm run test:source`.
import './business-bi-epic-closure.test.mjs';
// VIS-01 follows the imported-suite route to preserve the byte-bound package manifest.
import './net-revenue-visual-v1.test.mjs';
// #236 journey follows the same imported-suite route (no package.json mutation).
import './net-revenue-journey.test.mjs';
// #237 ledger-mapping follows the same imported-suite route (no package.json mutation).
import './net-revenue-ledger-mapping.test.mjs';
// #238 segment comparison follows the same imported-suite route (no package.json mutation).
import './net-revenue-segment-comparison.test.mjs';
// #238 F4 composition follows the same imported-suite route (no package.json mutation).
import './net-revenue-f4-composition.test.mjs';
// KS236->KS237->KS238 connected journey follows the same imported-suite route: it is the
// compositional successor of the three per-stage suites above and must not be reachable
// twice (the topology kernel proves exactly one route), so it rides this parent rather
// than becoming a second direct package.json root.
import './net-revenue-connected-journey.test.mjs';
// #236 GUIDED local user journey follows the same imported-suite route: it is the
// guided COMPLEMENT of the connected runner above (it consumes a real user's answers),
// so it rides this parent rather than becoming a second direct package.json root — the
// topology kernel still proves exactly one route per suite.
import './net-revenue-guided-journey.test.mjs';
// KS246 (#246) unfamiliar-schema proposal/clarification follows the same imported-suite
// route.  The canonical command is byte-bound to the released C1 certificate's live
// package.json digest, so a new direct root would break that frozen binding; riding this
// parent keeps exactly one route per suite and mutates no package.json.
import './unfamiliar-schema-proposal.test.mjs';
// KS246 (#246) AC03/AC04 metric journey: the LOCAL composition successor of the proposal
// suite above (it consumes that proposal's confirmed candidate and carries it into the
// released core and a real local synthetic database execution).  It follows the same
// imported-suite route so the byte-bound canonical command and the exactly-one-route-per-
// suite invariant are both preserved.
import './unfamiliar-schema-metric-journey.test.mjs';
// KS247 (#247) read-only result lineage: the read-path separation SUCCESSOR of the KS246
// journey above (it consumes that journey's released result and compares it against an
// independently maintained expectation).  It follows the same imported-suite route so the
// byte-bound canonical command and the exactly-one-route-per-suite invariant are preserved.
import './result-lineage-readonly.test.mjs';
import './synthetic-metric-paired-read.test.mjs';
// KS255 pinned runtime binding: preserve the canonical root and import once.
import './ks255-journey-runtime-binding.test.mjs';
// KS254 crash-safe generation + native HTTP proof retain the byte-bound canonical root.
import './ks254-generation-safety.test.mjs';
import './ks254-http-qualification.test.mjs';
// KS254 (#254) remainder: the staged install/recovery surface of the owned Superset runtime
// (services/superset/runtime/init.sh) rides the same imported-parent route.
import './ks254-superset-init-recovery.test.mjs';
// KS256 (JoFe2/KaleidoSphere#256) project lifecycle and transfer status: a READ-ONLY status
// projection over the released readback/attestation surface and authored, bound local
// synthetic declarations.  It follows the same imported-suite route so the byte-bound
// canonical command and the exactly-one-route-per-suite invariant are both preserved.
import './project-lifecycle-transfer-status.test.mjs';
// Optional public-source crossing uses the same immutable canonical test parent.
import './public-producer-status-crossing.test.mjs';
// KS256 paired display qualifies two independent public-only read crossings without target promotion.
import './ks256-paired-status.test.mjs';
// KS248 (#248) access-mode journey comparison: an evaluator-owned frozen comparison of the
// composed journey under declared information rights, against an independent deterministic
// reference and a blind holdout.  It follows the same imported-suite route so the byte-bound
// canonical command and the exactly-one-route-per-suite invariant are both preserved.
import './access-mode-journey-comparison.test.mjs';
// KS248 evaluator-owned fixed-domain paired SQL holdout; not a second direct root.
import './ks248-paired-blind-evaluator.test.mjs';
/**
 * KS250 (KS-EVO-05) parity: the credential-free read-only metric pilot protocol and its
 * synthetic rehearsal ride the same tracked-file check.
 */
import './read-only-metric-pilot.test.mjs';
// Active v2 correction rides the frozen canonical root exactly once; v1 remains replayable.
import './read-only-metric-pilot-v2.test.mjs';
// Reader/confinement v2 preserves the same immutable canonical test parent.
import './ks236-reader-task-v2.test.mjs';
// #250 scope-specific approved issue snapshot; same immutable canonical parent, exactly once.
import './issue-state-snapshot-metric.test.mjs';
// Additive #76 directory-upload packaging preserves the immutable canonical roots.
import './k4c-directory-upload.test.mjs';
// K01 actual aggregate candidate retains the immutable canonical root, exactly once.
import './permitted-aggregate-journey.test.mjs';
// K02 real pinned DuckDB entry and executor denials use the same frozen canonical root.
import './duckdb-file-profile.test.mjs';
import './duckdb-file-security.test.mjs';
import './duckdb-file-runtime.test.mjs';
import './duckdb-file-boundary.test.mjs';
// J02 identity and execution/registry separation retain this canonical root exactly once.
import './provider-pair-profile.test.mjs';
import './provider-pair-http.test.mjs';
import './provider-pair-execution.test.mjs';
// K03 additive invoice-date source, views and real CLI denials retain this root exactly once.
import './invoice-date-o2c-journey.test.mjs';
import './invoice-date-o2c-negatives.test.mjs';
import './invoice-date-o2c-views.test.mjs';
import './invoice-date-o2c-boundary.test.mjs';
// Actual frozen public PAN520 native-to-KS pair; required, never a fixture stub.
import './pan520-o2c-pair.test.mjs';
import './procurement-analysis-journey.test.mjs';
import './procurement-analysis-negatives.test.mjs';
import './procurement-analysis-views.test.mjs';
import './procurement-analysis-boundary.test.mjs';
import './pan520-p2p-pair.test.mjs';
// K05 native event evidence, bounded deadline forecast and narrow-profile fallback each once.
import './pan520-stock-pair.test.mjs';
// KS281 executes one real first-wave/native activation; child PASS records are not its proof.
import './ks281-native-business-composition.test.mjs';
// KS281 actual Core/local-API/saved-profile composition, same canonical parent once.
import './ks281-native-next-composition.test.mjs';
import './stock-deadline-product.test.mjs';
import './stock-deadline-negatives.test.mjs';
import './stock-source-boundary.test.mjs';
import './stock-historical-profile.test.mjs';
import './stock-runtime-ci-binding.test.mjs';
// K06 actual optional worker and mandatory exact-runtime binding retain this root once.
import './relational-core-product.test.mjs';
import './relational-core-runtime-ci-binding.test.mjs';
// K07 required local HTTP execution and explicit external target nonclaim, each once.
import './bounded-api-read-product.test.mjs';
import './bounded-api-read-odata.test.mjs';
import './bounded-api-read-ci-binding.test.mjs';
// K08 cold versioned O2C recipes reuse this immutable canonical root exactly once.
import './o2c-investigation-profile-product.test.mjs';
import './o2c-investigation-profile-ci-binding.test.mjs';
// KS292 independent local fact/backup adapters retain the frozen canonical root.
import './h01-local-demo-probe.test.mjs';
import './h01-owned-backup-guard.test.mjs';
import './h01-local-bound-readback.test.mjs';
import './h01-local-image-observations.test.mjs';
import './h01-local-wire-data.test.mjs';
// KS292 complete local caller and exact shared SDK/context integration, once.
import './h01-local-stack-facts.test.mjs';
import './h01-pan-runtime-source.test.mjs';
import './h01-local-runtime-context.test.mjs';
import './h01-runtime-ci-binding.test.mjs';
// KS293 optional exact producer/session and native route/TLS protocol, once.
import './h02-agent-route-prefix.test.mjs';
import './h02-control-loopback-binding.test.mjs';
import './h02-https-network-boundary.test.mjs';
import './h02-native-browser-route-policy.test.mjs';
import './h02-native-page-csrf.test.mjs';
import './h02-native-protected-ingress.test.mjs';
import './h02-pan-origin-source.test.mjs';
import './h02-pan-session-source.test.mjs';
import './h02-protected-source-availability.test.mjs';
import './h02-runtime-ci-binding.test.mjs';
// KS295 closed templates and actual native budget/product paths preserve this immutable root once.
import './h05-closed-runtime-template.test.mjs';
import './h05-native-broker-runtime.test.mjs';
import './h05-native-control-route.test.mjs';
import './h05-native-model-idempotency.test.mjs';
import './h05-native-model-retry-custody.test.mjs';
import './h05-native-model-unknown-restart.test.mjs';
import './h05-native-openai-consumer.test.mjs';
import './h05-native-resource-store.test.mjs';
import './h05-runtime-ci-binding.test.mjs';
import './h05-shared-runtime-source.test.mjs';
import './h05-template-native-product-route.test.mjs';
// KS294 bounded actual starter, served script and binding, each exactly once.
import './h03-starter-product.test.mjs';
import './h03-starter-browser-surface.test.mjs';
import './h03-starter-ci-binding.test.mjs';
// KS296 optional portable native generation and owned lifecycle, canonical once.
import './h08-portable-native-product.test.mjs';
import './h08-portable-lifecycle.test.mjs';
import './h08-portable-cli.test.mjs';
import './h08-runtime-ci-binding.test.mjs';
// KS282 connected-native qualification and scoped caller binding, each once.
import './h282-host-epic-native-binding.test.mjs';
import './h282-host-epic-budget-request.test.mjs';
// KS303 independent public541/core UIState binding, not whole shared-browser acceptance.
import './ks303-pan541-ui-state-binding.test.mjs';
// Original KS303 composition and actual K05 use-time retirement, exactly once.
import './ks303-existing-pan549-k05-workspace.test.mjs';
import './ks303-k05-integrity-retirement.test.mjs';
/**
 * KS249 (KS-EVO-04) parity: the bounded metric-compiler adapter and its adopt-or-reject
 * decision ride the same tracked-file check.
 */
import './metric-compiler-adapter.test.mjs';
// #317 new bounded stock operation is reached once without changing the byte-bound canonical command.
import './overdue-stock-product-v1.test.mjs';

const businessBiFiles = Object.freeze([
  'contracts/business-bi/v1/net-revenue.metric.json',
  'docs/evidence/business-bi-net-revenue-v1.md',
  'docs/evidence/net-revenue-journey-v1.md',
  'scripts/run-business-bi-falsification-clean-room.mjs',
  'scripts/run-business-bi-holdout-clean-room.mjs',
  'scripts/run-net-revenue-journey.mjs',
  'services/bi-control/src/business-bi/net-revenue-journey.mjs',
  'services/bi-control/src/business-bi/net-revenue-ledger-mapping.mjs',
  'services/bi-control/src/business-bi/net-revenue-plan.mjs',
  'services/bi-control/src/business-bi/net-revenue-segment-comparison.mjs',
  'services/bi-control/src/business-bi/net-revenue-readback.mjs',
  'tests/business-bi-clean-room.test.mjs',
  'tests/business-bi-epic-closure.test.mjs',
  'tests/business-bi-metric-oracle.test.mjs',
  'tests/business-bi-net-revenue-plan.test.mjs',
  'tests/net-revenue-ledger-mapping.test.mjs',
  'tests/net-revenue-segment-comparison.test.mjs',
  'tests/fixtures/business-bi/net-revenue-holdout-v1.json',
  'tests/fixtures/business-bi/net-revenue-ledger-v1.json',
  'tests/fixtures/business-bi/net-revenue-ledger-v2.json',
  'tests/fixtures/business-bi/net-revenue-oracle-v1.json',
  'tests/fixtures/business-bi/net-revenue-segment-v1.json',
  'services/bi-control/src/business-bi/net-revenue-f4-composition.mjs',
  'scripts/run-net-revenue-f4-composition.mjs',
  'tests/net-revenue-f4-composition.test.mjs',
  'tests/fixtures/business-bi/net-revenue-f4-composition-v1.json',
  'tests/fixtures/business-bi/net-revenue-f4-composition-v2.json',
  'docs/evidence/net-revenue-f4-composition-v1.md',
  'services/bi-control/src/business-bi/net-revenue-connected-journey.mjs',
  'scripts/run-connected-net-revenue-journey.mjs',
  'tests/net-revenue-connected-journey.test.mjs',
  'docs/evidence/net-revenue-connected-journey-v1.md',
  'verification/business-bi-epic-closure-v1.json',
  'verification/business-bi-net-revenue-falsification-v1.json',
  'verification/business-bi-net-revenue-holdout-v1.json',
]);

const businessBiFalsificationPathClasses = Object.freeze({
  public: Object.freeze([
    'README.md',
  ]),
  evidence: Object.freeze([
    'docs/evidence/business-bi-net-revenue-v1.md',
    'scripts/run-business-bi-falsification-clean-room.mjs',
    'tests/business-bi-clean-room.test.mjs',
    'tests/business-bi-epic-closure.test.mjs',
    'verification/business-bi-epic-closure-v1.json',
    'verification/business-bi-net-revenue-falsification-v1.json',
  ]),
});

const canonicalFocusedFamily = Object.freeze([
  'tests/business-bi-metric-oracle.test.mjs',
  'tests/business-bi-net-revenue-plan.test.mjs',
  'tests/business-bi-clean-room.test.mjs',
]);
const parentClosureTest = 'tests/business-bi-epic-closure.test.mjs';

// The PostgreSQL C1 source-local integrity family (KaleidoSphere issue #172): the
// clean-room runtime that mints the certificate, the canonical verifier, and the
// checked certificate. Bound in the content-addressed source map so the family stays
// replayable and tamper-evident without a full repository re-digest.
const postgresqlC1Family = Object.freeze({
  runtime: 'scripts/run-postgresql-c1-clean-room.mjs',
  test: 'tests/postgresql-c1-certification.test.mjs',
  evidence: 'verification/postgresql/postgresql-c1-evidence-v1.json',
});

// The PostgreSQL product-dispatch source-local CI repair (KaleidoSphere issue #175): the
// descriptor-selection suite must be both content-addressed in the source map and
// canonically registered exactly once, in the codepoint-sorted PostgreSQL test family.
// The predecessor/successor anchors pin its exact codepoint slot so that removing,
// duplicating, or moving its registration fails this regression.
const postgresqlProductDispatchSuite = Object.freeze(
  'tests/postgresql-product-dispatch.test.mjs',
);
const postgresqlProductDispatchPredecessor = Object.freeze(
  'tests/postgresql-e2e.test.mjs',
);
const postgresqlProductDispatchSuccessor = Object.freeze(
  'tests/postgresql-structure-scan.test.mjs',
);

// The K4c canonical-CI source-local safety regressions (KaleidoSphere issue #177): the two
// previously omitted safety suites must be both content-addressed in the source map and
// canonically registered exactly once, in deterministic codepoint order within the
// release-test family. The predecessor/successor anchors pin each exact codepoint slot so
// that removing, duplicating, or reordering either registration fails this regression.
const k4cCiFamily = Object.freeze({
  boundedExternalWait: 'tests/release/k4c-bounded-external-wait.test.mjs',
  codexCleanBoundary: 'tests/release/k4c-codex-clean-boundary.test.mjs',
});
const k4cBoundedExternalWaitPredecessor = Object.freeze(
  'tests/release/k4c-anonymous-directory-readback.test.mjs',
);
const k4cBoundedExternalWaitSuccessor = Object.freeze(
  'tests/release/k4c-codex-clean-boundary.test.mjs',
);
const k4cCodexCleanBoundaryPredecessor = Object.freeze(
  'tests/release/k4c-bounded-external-wait.test.mjs',
);
const k4cCodexCleanBoundarySuccessor = Object.freeze(
  'tests/release/k4c-terminal-evidence-classifier.test.mjs',
);

const predecessorEvidenceSha256 = Object.freeze({
  'closure-audits/PORTFOLIO-KS146-ROOT-QS/exact-head-local-gate-receipt.json':
    '314459ef8ee132efb924c3aa95767127a94d20d91403747ac443b4706810c918',
  'verification/business-bi-net-revenue-holdout-v1.json':
    '9a962e48ea2d4252d208a03900a92bb4e0d337b9ae30fc2819b7dcce4ba445e7',
});

// The KS149 public-evidence delivery correction (KaleidoSphere issue #228): the two
// recovered parent-executed live-matrix evidence artifacts, the provenance record that
// binds them to the tested source and the delivered release, and the updater that
// content-addresses them. Bound in the content-addressed source map so missing or
// substituted bytes fail this regression.
const postgresqlC1LiveMatrixFamily = Object.freeze({
  liveMatrixEvidence: 'verification/postgresql/postgresql-c1-live-matrix-v1.json',
  liveMatrixReadback: 'docs/evidence/postgresql-c1-live-matrix/README.md',
  liveMatrixProvenance: 'verification/postgresql/postgresql-c1-live-matrix-provenance-v1.json',
  updater: 'scripts/update-ks228-ks149-live-matrix-source-map.mjs',
});

// The recorded originals of the Qwen live run (issue #228). The two historical
// artifacts are pinned to these digests: a re-mint or a substitution changes the bytes
// and fails this regression.
const liveMatrixOriginalSha256 = Object.freeze({
  'verification/postgresql/postgresql-c1-live-matrix-v1.json':
    '90866c86b344c2043fdd32b3b3728da5c1d5b957dd01119c03c9398a347f3eab',
  'docs/evidence/postgresql-c1-live-matrix/README.md':
    '9b524b4d3ed6a1ee771c10b514c23f16db159e986b99b6b035f95c944d10b92f',
});

const integrationAuditPath =
  'closure-audits/PORTFOLIO-KS147-ROOT-QS/exact-head-local-gate-receipt.json';
const parentIntegrationAuditPath =
  'closure-audits/PORTFOLIO-KS143-ROOT-QS/exact-head-local-gate-receipt.json';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

test('KS321 paired preview workflow and qualification sources are registered separately from required CI', async () => {
  const {files} = JSON.parse(await readFile('SOURCE-MAP.json', 'utf8'));
  for (const path of [
    '.github/workflows/ks321-paired-preview.yml',
    'docs/architecture/ks321-paired-protected-preview.md',
    'scripts/paired-qualification/browser-preview.mjs',
    'scripts/paired-qualification/case-lifetime.mjs',
    'scripts/paired-qualification/install-pan-release.sh',
    'scripts/paired-qualification/ks321-original-tab.mjs',
    'scripts/paired-qualification/ks321-process-tab.mjs',
    'scripts/paired-qualification/ks321-protected-preview.mjs',
    'scripts/paired-qualification/test-release.sh',
    'services/bi-agent/src/process-view-page.mjs',
    'services/bi-control/src/hosting/paired-preview-ingress.mjs',
    'services/bi-control/src/hosting/paired-preview.mjs',
  ]) {
    assert.match(files[path] ?? '', /^[a-f0-9]{64}$/, path);
    assert.equal(sha256(await readFile(path)), files[path], path);
  }
});

test('tracked source and derived Oracle bytes match the content-addressed source map', async () => {
  const sourceMap = JSON.parse(await readFile('SOURCE-MAP.json', 'utf8'));
  assert.equal(sourceMap.sourceCommit, 'cee9fd5835ac3527af54b5974b5d53414eac88d8');
  assert.equal(sourceMap.oracleSourceCommit, '7a483ad9db76f6233b166874447693d28e8ac942');
  assert.deepStrictEqual(
    sourceMap.releasePathClasses.businessBiFalsification,
    businessBiFalsificationPathClasses,
  );
  const classifiedPaths = Object.values(businessBiFalsificationPathClasses).flat();
  assert.equal(new Set(classifiedPaths).size, classifiedPaths.length);
  assert.equal(classifiedPaths.length, 7);
  assert.equal(sourceMap.files['SOURCE-MAP.json'], undefined);
  assert.equal(sourceMap.files[integrationAuditPath], undefined);
  assert.equal(sourceMap.files[parentIntegrationAuditPath], undefined);
  assert.equal(classifiedPaths.includes('SOURCE-MAP.json'), false);
  assert.equal(classifiedPaths.includes(integrationAuditPath), false);
  assert.equal(classifiedPaths.includes(parentIntegrationAuditPath), false);
  for (const file of businessBiFiles) {
    assert.match(sourceMap.files[file] ?? '', /^[a-f0-9]{64}$/, file);
  }
  for (const file of classifiedPaths) {
    assert.match(sourceMap.files[file] ?? '', /^[a-f0-9]{64}$/, file);
  }
  for (const [file, expected] of Object.entries(sourceMap.files)) {
    const actual = sha256(await readFile(file));
    assert.equal(actual, expected, file);
  }
});

test('the three-test business BI predecessor family remains registered once and contiguously', async () => {
  const pkg = JSON.parse(await readFile('package.json', 'utf8'));
  const canonicalTokens = pkg.scripts.test.split(/\s+/);
  assert.deepStrictEqual(canonicalTokens.slice(0, 2), [
    'node',
    '--test',
  ]);
  const canonicalTests = canonicalTokens.slice(2);
  const start = canonicalTests.indexOf(canonicalFocusedFamily[0]);
  assert.notEqual(start, -1);
  assert.deepStrictEqual(
    canonicalTests.slice(start, start + canonicalFocusedFamily.length),
    canonicalFocusedFamily,
  );
  for (const file of canonicalFocusedFamily) {
    assert.equal(canonicalTests.filter((candidate) => candidate === file).length, 1, file);
  }
});

test('the E-BI-1 parent test is registered once through the canonical source gate', async () => {
  const [pkg, source, sourceMap] = await Promise.all([
    readFile('package.json', 'utf8').then(JSON.parse),
    readFile('tests/source-map.test.mjs', 'utf8'),
    readFile('SOURCE-MAP.json', 'utf8').then(JSON.parse),
  ]);
  const canonicalTests = pkg.scripts.test.split(/\s+/).slice(2);
  assert.equal(canonicalTests.includes(parentClosureTest), false);
  assert.equal(
    (source.match(/import '\.\/business-bi-epic-closure\.test\.mjs';/g) ?? []).length,
    1,
  );
  assert.match(sourceMap.files[parentClosureTest] ?? '', /^[a-f0-9]{64}$/);
});

test('the accepted #146 evidence bytes remain exact and outside the self-binding map', async () => {
  const sourceMap = JSON.parse(await readFile('SOURCE-MAP.json', 'utf8'));
  for (const [file, expected] of Object.entries(predecessorEvidenceSha256)) {
    assert.equal(sha256(await readFile(file)), expected, file);
  }
  assert.equal(
    sourceMap.files['verification/business-bi-net-revenue-holdout-v1.json'],
    predecessorEvidenceSha256['verification/business-bi-net-revenue-holdout-v1.json'],
  );
  assert.equal(
    sourceMap.files['closure-audits/PORTFOLIO-KS146-ROOT-QS/exact-head-local-gate-receipt.json'],
    undefined,
  );
});

test('the PostgreSQL and K4c source-local CI families are content-addressed and their suites are canonically registered once', async () => {
  const [pkg, sourceMap] = await Promise.all([
    readFile('package.json', 'utf8').then(JSON.parse),
    readFile('SOURCE-MAP.json', 'utf8').then(JSON.parse),
  ]);
  // The PostgreSQL C1 runtime/test/evidence family is content-addressed: each bound
  // byte set matches on disk.
  for (const file of Object.values(postgresqlC1Family)) {
    assert.match(sourceMap.files[file] ?? '', /^[a-f0-9]{64}$/, file);
    assert.equal(sha256(await readFile(file)), sourceMap.files[file], file);
  }
  // The product-dispatch suite is content-addressed: its bytes are bound in the source
  // map and match on disk.
  assert.match(
    sourceMap.files[postgresqlProductDispatchSuite] ?? '',
    /^[a-f0-9]{64}$/,
    postgresqlProductDispatchSuite,
  );
  assert.equal(
    sha256(await readFile(postgresqlProductDispatchSuite)),
    sourceMap.files[postgresqlProductDispatchSuite],
    postgresqlProductDispatchSuite,
  );
  // ... and canonically registered exactly once, at its codepoint-sorted slot in the
  // PostgreSQL family: immediately after its predecessor and before its successor, so
  // removing, duplicating, or moving the registration fails this regression.
  const canonicalTests = pkg.scripts.test.split(/\s+/).slice(2);
  assert.equal(
    canonicalTests.filter((candidate) => candidate === postgresqlProductDispatchSuite).length,
    1,
    postgresqlProductDispatchSuite,
  );
  const slot = canonicalTests.indexOf(postgresqlProductDispatchSuite);
  assert.notEqual(slot, -1);
  assert.equal(
    canonicalTests[slot - 1],
    postgresqlProductDispatchPredecessor,
    'predecessor must be the codepoint-sorted PostgreSQL e2e suite',
  );
  assert.equal(
    canonicalTests[slot + 1],
    postgresqlProductDispatchSuccessor,
    'successor must be the codepoint-sorted PostgreSQL structure-scan suite',
  );
  // The K4c CI safety pair is content-addressed and canonically registered exactly once,
  // each at its deterministic codepoint slot within the release-test family, so removing,
  // duplicating, or reordering either registration fails this regression.
  for (const file of Object.values(k4cCiFamily)) {
    assert.match(sourceMap.files[file] ?? '', /^[a-f0-9]{64}$/, file);
    assert.equal(sha256(await readFile(file)), sourceMap.files[file], file);
    assert.equal(
      canonicalTests.filter((candidate) => candidate === file).length,
      1,
      file,
    );
  }
  const k4cBoundedSlot = canonicalTests.indexOf(k4cCiFamily.boundedExternalWait);
  assert.notEqual(k4cBoundedSlot, -1);
  assert.equal(
    canonicalTests[k4cBoundedSlot - 1],
    k4cBoundedExternalWaitPredecessor,
    'predecessor must be the codepoint-sorted anonymous directory readback suite',
  );
  assert.equal(
    canonicalTests[k4cBoundedSlot + 1],
    k4cBoundedExternalWaitSuccessor,
    'successor must be the codepoint-sorted clean-boundary suite',
  );
  const k4cCleanBoundarySlot = canonicalTests.indexOf(k4cCiFamily.codexCleanBoundary);
  assert.notEqual(k4cCleanBoundarySlot, -1);
  assert.equal(
    canonicalTests[k4cCleanBoundarySlot - 1],
    k4cCodexCleanBoundaryPredecessor,
    'predecessor must be the codepoint-sorted bounded external-wait suite',
  );
  assert.equal(
    canonicalTests[k4cCleanBoundarySlot + 1],
    k4cCodexCleanBoundarySuccessor,
    'successor must be the codepoint-sorted terminal evidence classifier suite',
  );
});

test('the KS149 live-matrix evidence family is content-addressed and the historical originals stay exact', async () => {
  const sourceMap = JSON.parse(await readFile('SOURCE-MAP.json', 'utf8'));
  for (const file of Object.values(postgresqlC1LiveMatrixFamily)) {
    assert.match(sourceMap.files[file] ?? '', /^[a-f0-9]{64}$/, file);
    assert.equal(sha256(await readFile(file)), sourceMap.files[file], file);
  }
  // The two historical artifacts are pinned to the recorded originals: a re-mint or a
  // substitution changes the bytes and fails here, and a missing referenced artifact is
  // a missing or wrong entry in the map.
  for (const [file, expected] of Object.entries(liveMatrixOriginalSha256)) {
    assert.equal(sourceMap.files[file], expected, `${file} is bound to the recorded original`);
    assert.equal(sha256(await readFile(file)), expected, `${file} bytes are the recorded original`);
  }
  // The frozen source-local C1 certificate stays untouched by this correction: it is
  // content-addressed unchanged and still carries its own certificate digest and
  // BLOCKED_EXTERNAL real-PostgreSQL state.
  const frozen = JSON.parse(await readFile(postgresqlC1Family.evidence, 'utf8'));
  assert.equal(frozen.realDisprovablePostgresql.state, 'BLOCKED_EXTERNAL');
  assert.equal(frozen.certificateSha256, '9a34711f908ada71d20655d831d5e4c563fe5e44c4b56c3877b73af73266e90b');
});

// KS255 (KS-OPS-03) — the journey-runtime binding family. The pinned dependency declaration,
// its real lockfile, the artifact manifest and the provisioner are content-addressed, and the
// focused suite is registered exactly once through the imported-parent route above (never as a
// second direct canonical root), so the current test root reaches it without a package.json
// change and the frozen released C1 manifest binding is preserved.
const ks255JourneyRuntimeFamily = Object.freeze([
  'dependencies/ks-journey-runtime/package.json',
  'dependencies/ks-journey-runtime/package-lock.json',
  'contracts/dependencies/ks255-journey-runtime-v1.json',
  'scripts/provision-ks255-journey-runtime.mjs',
  'scripts/update-ks255-journey-runtime-source-map.mjs',
  'scripts/update-ks255-correction-source-map.mjs',
  'tests/ks255-journey-runtime-binding.test.mjs',
  'docs/evidence/ks255-journey-runtime-binding-v1.md',
]);
const ks255Suite = Object.freeze('tests/ks255-journey-runtime-binding.test.mjs');
const pan520PairFamily=Object.freeze([
  'contracts/dependencies/pan520-o2c-source-v1.json',
  'services/bi-control/src/business-bi/pan520-o2c-consumer.mjs',
  'tests/fixtures/business-bi/pan520-native-pair.mjs',
  'tests/pan520-o2c-pair.test.mjs',
  'scripts/run-pan520-o2c-consumer.mjs',
  'docs/evidence/k03-native-pan520-pair-v1.md',
]);
test('K03 actual PAN520 pair is source-addressed once with required exact unauthenticated CI provisioning',async()=>{
  const map=JSON.parse(await readFile('SOURCE-MAP.json','utf8'));
  for(const name of pan520PairFamily){assert.match(map.files[name]??'',/^[a-f0-9]{64}$/,name);assert.equal(sha256(await readFile(name)),map.files[name],name);}
  const parent=await readFile('tests/source-map.test.mjs','utf8'),pkg=JSON.parse(await readFile('package.json','utf8'));
  assert.equal((parent.match(/import '\.\/pan520-o2c-pair\.test\.mjs';/g)??[]).length,1);
  assert.equal(pkg.scripts.test.split(/\s+/).includes('tests/pan520-o2c-pair.test.mjs'),false);
  const ci=await readFile('.github/workflows/ci.yml','utf8');
  assert.match(ci,/credential\.helper= -c http\.extraheader= fetch --depth=1 https:\/\/github\.com\/JoFe2\/PANSPHAIRA\.git cf199bbd35706bdeadb04679af7354c94caf482a/);
  assert.match(ci,/e8e75614ffb8f1d71a6715413386bfd5619e1c3e/);
  assert.match(ci,/npm ci --ignore-scripts && npm run build/);
  assert.match(ci,/node --test tests\/pan520-o2c-pair\.test\.mjs/);
  assert.match(ci,/appendFileSync\(process\.env\.GITHUB_ENV/);
});
const ks255Parent = Object.freeze('tests/source-map.test.mjs');

test('the KS255 journey-runtime binding family is content-addressed and its suite is registered once through the imported parent', async () => {
  const [pkg, source, sourceMap] = await Promise.all([
    readFile('package.json', 'utf8').then(JSON.parse),
    readFile(ks255Parent, 'utf8'),
    readFile('SOURCE-MAP.json', 'utf8').then(JSON.parse),
  ]);
  for (const file of ks255JourneyRuntimeFamily) {
    assert.match(sourceMap.files[file] ?? '', /^[a-f0-9]{64}$/, file);
    assert.equal(sha256(await readFile(file)), sourceMap.files[file], file);
  }
  // Registered exactly once through the imported parent, and never as a direct canonical root.
  assert.equal((source.match(/import '\.\/ks255-journey-runtime-binding\.test\.mjs';/g) ?? []).length, 1);
  const canonicalTests = pkg.scripts.test.split(/\s+/).slice(2);
  assert.equal(canonicalTests.includes(ks255Suite), false);
  assert.equal(canonicalTests.filter((candidate) => candidate === ks255Suite).length, 0);
  // The pinned binding is real: a resolved tarball with a sha512 integrity and a full closure.
  const lock = JSON.parse(await readFile('dependencies/ks-journey-runtime/package-lock.json', 'utf8'));
  const manifest = JSON.parse(await readFile('contracts/dependencies/ks255-journey-runtime-v1.json', 'utf8'));
  const lockEntry = lock.packages[`node_modules/${manifest.dependency}`];
  assert.equal(lockEntry.version, manifest.version);
  assert.equal(lockEntry.integrity, manifest.artifact.integrity);
  assert.match(lockEntry.integrity, /^sha512-/);
  assert.equal(manifest.files.length, manifest.closureFileCount);
});

const relationalCoreFamily=Object.freeze([
  "contracts/dependencies/relational-core-worker-lock-v1.json",
  "docs/evidence/relational-core-worker-v1.md",
  "scripts/prepare-relational-core-native-fixture.py",
  "scripts/provision-relational-core-runtime.py",
  "scripts/update-relational-core-source-map.mjs",
  "services/bi-control/src/db-analyzer/relational-core-workflow.mjs",
  "services/bi-control/src/db-analyzer/sqlalchemy-core-worker.py",
  "tests/helpers/relational-core-native-worker-probe.py",
  "tests/helpers/relational-core-owned-fixture.py",
  "tests/relational-core-product.test.mjs",
  "tests/relational-core-runtime-ci-binding.test.mjs",
  "verification/relational-core-worker-comparison-v1.json"
]);
test('K06 actual MariaDB worker/minimal runtime/observed comparison are content-addressed and canonically registered once',async()=>{
 const map=JSON.parse(await readFile('SOURCE-MAP.json','utf8'));for(const name of relationalCoreFamily){assert.match(map.files[name]??'',/^[a-f0-9]{64}$/,name);assert.equal(sha256(await readFile(name)),map.files[name],name);}
 const parent=await readFile('tests/source-map.test.mjs','utf8'),pkg=JSON.parse(await readFile('package.json','utf8'));
 for(const suite of ['relational-core-product.test.mjs','relational-core-runtime-ci-binding.test.mjs']){assert.equal(parent.split("import './"+suite+"';").length-1,1);assert.equal(pkg.scripts.test.split(/\s+/).includes('tests/'+suite),false);}
});
