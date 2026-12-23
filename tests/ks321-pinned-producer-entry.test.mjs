import test from 'node:test';
import assert from 'node:assert/strict';
import { accessSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { consumePinnedKs321PreviewV1, consumePinnedKs321PreviewV2 } from '../services/bi-control/src/assistant-foundation/ks321-pinned-producer-entry.mjs';

const PIN = '33d1ff8afbbfa91565e1cb237c072277f343a55e';
const pinRoot = new URL(`../dependencies/pan-ks321-${PIN}/`, import.meta.url);
// The pinned PAN install is gitignored and needs a network download, so a
// fresh checkout has no pin. Gate every test (and the chdir below) on its
// presence instead of crashing at import time: without the pin these tests
// skip cleanly; with it they run in full, unweakened.
const PIN_PRESENT = existsSync(join(pinRoot.pathname, 'tests/pan607/native-fixture.mjs'));
// The native fixture starts scripts relative to its install. Keep the
// working directory local to each serial test, including failure paths.
const pinnedTest = (name, fn) => test(name, PIN_PRESENT ? {} : { skip: `pinned PAN ${PIN} not installed (network install required)` }, async () => {
  const previous = process.cwd();
  process.chdir(pinRoot.pathname);
  try { await fn(); } finally { process.chdir(previous); }
});
const pinPath = relative => join(pinRoot.pathname, relative);

async function pinnedFixture(createProjection) {
  try { accessSync(pinPath('tests/pan607/native-fixture.mjs')); } catch {
    assert.fail('pinned KS321 dependency must be installed for this test');
  }
  const { fixture } = await import(new URL(`file://${pinPath('tests/pan607/native-fixture.mjs')}`));
  return fixture(createProjection);
}

async function sequenceOf(x) {
  const r = x.preview();
  const seq = x.snapshot().events.find(e => e.taskId === r.invocationId && e.kind === 'INTENT_COMPLETED').seq;
  return { r, seq };
}

pinnedTest('KS entry consumes the pinned PAN v1 producer: import, reopen, bound readback', async () => {
  const x = await pinnedFixture();
  try {
    const { r, seq } = await sequenceOf(x);
    const before = x.snapshot().events.map(e => e.eventDigest);
    const result = await consumePinnedKs321PreviewV1({
      projection: x.projection, reader: x.f.reader, ownerSequence: seq,
      headers: x.tab.headers, optIn: true,
    });
    assert.equal(result.version, 'v1');
    assert.deepEqual(result.ack, { status: 'IMPORTED', count: 1 });
    const e = result.event;
    assert.equal(e.eventType, 'pan.workspace.action.observed');
    assert.equal(e.streamId, 'ks321-local-preview');
    assert.equal(e.version.producer.id, 'pan697.ks321.local-preview');
    assert.equal(e.payload.action.taskId, r.invocationId);
    assert.equal(e.payload.phase, 'RESULT_CONFIRMED');
    assert.equal(e.payload.result.proofRef, r.observation.proof.proofRef);
    assert.equal(e.payload.result.proofKind, 'PAN546_PREVIEW_VALIDATED');
    assert.equal(e.correlationId, r.observation.runId);
    assert.equal(e.payload.readbackRef, r.invocationId);
    assert.deepEqual([e.payload.processFacts, e.payload.grantFacts, e.payload.humanFacts],
      Array(3).fill('NOT_OBSERVED'));
    assert.equal(e.payload.source.sourceId, 'pan548.signed-native-context-outbox/v1');
    assert.match(e.eventId, new RegExp(`^pan697:${seq}:`));
    // Consuming the preview did not redispatch anything in the owner.
    assert.deepEqual(x.snapshot().events.map(e => e.eventDigest), before);
  } finally { await x.close(); }
});

pinnedTest('KS entry consumes the pinned PAN v2 producer: import, reopen, read and metrics', async () => {
  const pan2 = await import(new URL(`file://${pinPath('src/pan548/native-context-projection-v2.mjs')}`));
  const x = await pinnedFixture(pan2.createNativeWorkspaceContextProjectionV1);
  try {
    const { r, seq } = await sequenceOf(x);
    const result = await consumePinnedKs321PreviewV2({
      projection: x.projection, reader: x.f.reader, ownerSequence: seq,
      headers: x.tab.headers, optIn: true,
    });
    assert.equal(result.version, 'v2');
    assert.equal(result.event.payload.action.taskId, r.invocationId);
    assert.deepEqual(result.metrics, {
      schemaVersion: 'ks321.single-preview-metrics/v2', eventId: result.event.eventId,
      confirmedResults: 1, unknownOutcomes: 0,
      duration: { status: 'UNKNOWN', value: null, unit: 'MILLISECOND', reason: 'START_NOT_RECORDED' },
    });
  } finally { await x.close(); }
});

pinnedTest('KS entry denies missing opt-in, foreign headers and empty headers without importing', async () => {
  const x = await pinnedFixture();
  const other = await pinnedFixture();
  try {
    const { seq } = await sequenceOf(x);
    await assert.rejects(consumePinnedKs321PreviewV1({
      projection: x.projection, reader: x.f.reader, ownerSequence: seq,
      headers: x.tab.headers, optIn: false,
    }));
    await assert.rejects(consumePinnedKs321PreviewV1({
      projection: x.projection, reader: x.f.reader, ownerSequence: seq,
      headers: other.tab.headers, optIn: true,
    }));
    await assert.rejects(consumePinnedKs321PreviewV1({
      projection: x.projection, reader: x.f.reader, ownerSequence: seq,
      headers: {}, optIn: true,
    }));
    // A wrong reader is rejected by the pinned producer itself.
    await assert.rejects(consumePinnedKs321PreviewV1({
      projection: x.projection, reader: other.f.reader, ownerSequence: seq,
      headers: x.tab.headers, optIn: true,
    }));
    // Extra caller fields are closed: no caller-supplied event/scope/source.
    await assert.rejects(consumePinnedKs321PreviewV1({
      projection: x.projection, reader: x.f.reader, ownerSequence: seq,
      headers: x.tab.headers, optIn: true, event: {},
    }));
  } finally { await other.close(); await x.close(); }
});

pinnedTest('KS entry denies after source revocation at read time', async () => {
  const x = await pinnedFixture();
  try {
    const { seq } = await sequenceOf(x);
    await consumePinnedKs321PreviewV1({
      projection: x.projection, reader: x.f.reader, ownerSequence: seq,
      headers: x.tab.headers, optIn: true,
    });
    x.projection.revoke(x.tab.headers, {
      schemaVersion: 'pansphaira.workspace-context-projection/privacy-revoke/v1',
    });
    await assert.rejects(consumePinnedKs321PreviewV1({
      projection: x.projection, reader: x.f.reader, ownerSequence: seq,
      headers: x.tab.headers, optIn: true,
    }), /REVOKED|PROCESS_/);
  } finally { await x.close(); }
});
