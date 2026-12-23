import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  InMemoryEvidenceStore, sha256Digest,
} from '../services/bi-control/src/assistant-foundation/core-contracts.mjs';
import { canonicalJson } from '../services/bi-control/src/canonical-json.js';
import {
  MAINTENANCE_STATE_MAP, buildWaitReworkFinding, mapMaintenanceObservation,
  mapProcessFamilyObservation, mapWorkspaceObservation, verifyWaitReworkCandidate,
  WAIT_REWORK_TARGET_MS,
} from '../services/bi-control/src/assistant-foundation/process-family-reuse.mjs';

// Hand-built fixtures must carry the calculator's real actionKeyDigest
// (process-metrics.mjs:34): sha256 over {binding, taskId, stepId}. A
// format-valid placeholder digest is no longer accepted.
const SYNTHETIC_BINDING = { synthetic: true };
const actionKeyDigestFor = (workOrderId) => `sha256:${createHash('sha256').update(canonicalJson({
  binding: SYNTHETIC_BINDING, taskId: `work-order:SYNTHETIC-${workOrderId}`, stepId: 'work-step:SYNTHETIC-triage',
})).digest('hex')}`;
const K_WO1 = actionKeyDigestFor('wo-1');
const K_WO2 = actionKeyDigestFor('wo-2');
const K_WO3 = actionKeyDigestFor('wo-3');
const K_WO4 = actionKeyDigestFor('wo-4');

// KS325 M1: all records are authored SYNTHETIC. The second family goes through
// the same owner import and the same shared processMetrics calculator as the
// first family; only the observation mapping differs.
const base = JSON.parse(readFileSync(new URL('../services/bi-control/fixtures/assistant-foundation/event-envelope-v1.json', import.meta.url), 'utf8'));

function envelopeFromPatch(index, patch, idPrefix, causationId = null, correlationId = 'correlation:SYNTHETIC-ks325') {
  const event = structuredClone(base);
  event.eventId = `ks325:${idPrefix}-${index}`;
  event.eventType = 'pan.workspace.action.observed';
  event.streamId = 'ks325:SYNTHETIC';
  event.version.contract = 'workspace-action-observation';
  event.seq = index + 1;
  event.correlationId = correlationId;
  event.causationId = causationId;
  event.payload = {
    schemaVersion: 'kaleidosphere.agent-process/action-observation/v1',
    scope: { tenantId: 'synthetic-tenant', principalDigest: 'c'.repeat(64), privacyEpoch: 1 },
    source: { sourceId: 'pan548.signed-native-context-outbox/v1', sourceEpoch: 'a'.repeat(64),
      eventDigest: sha256Digest({ syntheticFact: patch.sourceFact }).slice(7), sourceTimeMs: patch.sourceTimeMs },
    action: patch.action, mode: patch.mode, phase: patch.phase, result: patch.result,
    readbackRef: patch.readbackRef, processFacts: 'NOT_OBSERVED', humanFacts: 'NOT_OBSERVED', grantFacts: 'NOT_OBSERVED',
  };
  event.payloadDigest = sha256Digest(event.payload);
  return event;
}

function openStore(t) {
  const root = mkdtempSync(join(tmpdir(), 'ks325-inbox-'));
  const binding = { scope: { tenantId: 'synthetic-tenant', principalDigest: 'c'.repeat(64), privacyEpoch: 1 },
    sourceId: 'pan548.signed-native-context-outbox/v1', sourceEpoch: 'a'.repeat(64),
    streamId: 'ks325:SYNTHETIC', producer: structuredClone(base.version.producer) };
  const store = new InMemoryEvidenceStore({ agentProcess: { stateRoot: root, binding, authorizeRead: () => true, maxEvents: 128 } });
  t.after(() => { store.close(); rmSync(root, { recursive: true, force: true }); });
  return { store, binding, root };
}

const maintenanceSpecs = [
  { workOrderId: 'wo-1', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 1000, sourceFact: 'wo1-queued' },
  { workOrderId: 'wo-1', workStep: 'triage', state: 'COMPLETED', attempt: 1, taskRevision: 2, sourceTimeMs: 1450, sourceFact: 'wo1-done' },
  { workOrderId: 'wo-2', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 2000, sourceFact: 'wo2-queued' },
  { workOrderId: 'wo-2', workStep: 'triage', state: 'COMPLETED', attempt: 1, taskRevision: 2, sourceTimeMs: 3250, sourceFact: 'wo2-done' },
  { workOrderId: 'wo-3', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 4000, sourceFact: 'wo3-queued' },
  { workOrderId: 'wo-3', workStep: 'triage', state: 'REWORK_REQUIRED', attempt: 1, taskRevision: 2, sourceTimeMs: 4200, sourceFact: 'wo3-rework' },
];

function maintenanceEvents() {
  const events = [];
  for (const spec of maintenanceSpecs) {
    const patch = mapMaintenanceObservation(spec);
    const cause = spec.state === 'QUEUED' ? null : events[events.length - 1].eventId;
    events.push(envelopeFromPatch(events.length, patch, spec.sourceFact, cause));
  }
  return events;
}

test('KS325 SUBMITTED before QUEUED (pre-endpoint observation) still yields a verifying candidate', (t) => {
  const { store } = openStore(t);
  const specs = [
    { workOrderId: 'wo-1', workStep: 'triage', state: 'SUBMITTED', attempt: 1, taskRevision: 1, sourceTimeMs: 1000, sourceFact: 'wo1-submitted' },
    { workOrderId: 'wo-1', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 1000, sourceFact: 'wo1-queued' },
    { workOrderId: 'wo-1', workStep: 'triage', state: 'COMPLETED', attempt: 1, taskRevision: 2, sourceTimeMs: 1450, sourceFact: 'wo1-done' },
    { workOrderId: 'wo-2', workStep: 'triage', state: 'SUBMITTED', attempt: 1, taskRevision: 1, sourceTimeMs: 2000, sourceFact: 'wo2-submitted' },
    { workOrderId: 'wo-2', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 2000, sourceFact: 'wo2-queued' },
    { workOrderId: 'wo-2', workStep: 'triage', state: 'COMPLETED', attempt: 1, taskRevision: 2, sourceTimeMs: 3250, sourceFact: 'wo2-done' },
    { workOrderId: 'wo-3', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 4000, sourceFact: 'wo3-queued' },
    { workOrderId: 'wo-3', workStep: 'triage', state: 'REWORK_REQUIRED', attempt: 1, taskRevision: 2, sourceTimeMs: 4200, sourceFact: 'wo3-rework' },
  ];
  let prev = null;
  for (const [index, spec] of specs.entries()) {
    const patch = mapMaintenanceObservation(spec);
    const event = envelopeFromPatch(index, patch, spec.sourceFact, patch.phase === 'PROPOSED' ? null : prev);
    prev = event.eventId;
    assert.equal(store.importBytes(Buffer.from(JSON.stringify(event))).status, 'IMPORTED');
  }
  const metrics = store.processMetrics({ requiredThroughSequence: specs.length });
  assert.equal(metrics.confirmedResults.value, 2);
  assert.equal(metrics.unknownOutcomes.value, 1);
  // The SUBMITTED event is in the full group only via the exclusions.
  assert.equal(metrics.confirmedResults.exclusions[0].sources.length, 2);
  const finding = buildWaitReworkFinding(metrics);
  assert.equal(finding.state, 'CANDIDATE');
  assert.deepEqual(finding.evidence.spanValues, [450, 1250]);
  assert.deepEqual(verifyWaitReworkCandidate(finding.candidate, metrics), { state: 'VERIFIED' });
  // Tampering with the pre-endpoint attribution is denied, not accepted:
  const dropOneSide = structuredClone(metrics);
  dropOneSide.confirmedResults.exclusions[0].sources = dropOneSide.confirmedResults.exclusions[0].sources.slice(1);
  assert.throws(() => buildWaitReworkFinding(dropOneSide), /KS325_FINDING_DENIED/);
  const dropBothSides = structuredClone(metrics);
  for (const metric of [dropBothSides.confirmedResults, dropBothSides.unknownOutcomes]) {
    for (const exclusion of metric.exclusions) {
      if (exclusion.actionKeyDigest === dropBothSides.confirmedResults.exclusions[0].actionKeyDigest)
        exclusion.sources = exclusion.sources.slice(1);
    }
  }
  assert.throws(() => buildWaitReworkFinding(dropBothSides), /KS325_FINDING_DENIED/);
  const steal = structuredClone(metrics);
  steal.unknownOutcomes.exclusions[1].sources.unshift(steal.confirmedResults.exclusions[0].sources[0]);
  assert.throws(() => buildWaitReworkFinding(steal), /KS325_FINDING_DENIED/);
});

test('KS325 finding is exposed by the existing read-only process view, without effects', async (t) => {
  const { readProcessViewV1 } = await import('../services/bi-control/src/assistant-foundation/process-view-readback-v1.mjs');
  const { store } = openStore(t);
  for (const event of maintenanceEvents()) store.append(event);
  const before = store.durableEvents();
  const view = readProcessViewV1(store, { phase: 'ALL' });
  assert.equal(view.state, 'CURRENT');
  assert.equal(view.finding.state, 'CANDIDATE');
  assert.deepEqual(view.finding.evidence.spanValues, [450, 1250]);
  assert.deepEqual(view.finding.candidate.authority, { promote: false, mutate: false, execute: false, publish: false, capabilities: [], effects: [] });
  assert.deepEqual(store.durableEvents(), before);
});

test('KS325 mapping: second family maps state/object ids only, unknown input is denied', () => {
  assert.deepEqual(MAINTENANCE_STATE_MAP, { SUBMITTED: 'PROPOSED', QUEUED: 'PENDING', COMPLETED: 'RESULT_CONFIRMED', REWORK_REQUIRED: 'UNKNOWN' });
  const queued = mapMaintenanceObservation(maintenanceSpecs[0]);
  assert.equal(queued.phase, 'PENDING');
  assert.equal(queued.action.taskId, 'work-order:SYNTHETIC-wo-1');
  assert.equal(queued.action.stepId, 'work-step:SYNTHETIC-triage');
  assert.equal(queued.result, null);
  assert.equal(queued.readbackRef, null);
  const done = mapMaintenanceObservation(maintenanceSpecs[1]);
  assert.equal(done.phase, 'RESULT_CONFIRMED');
  assert.equal(done.readbackRef, 'work-order:SYNTHETIC-wo-1');
  assert.equal(done.result.proofKind, 'PAN546_PREVIEW_VALIDATED');
  assert.equal(mapMaintenanceObservation(maintenanceSpecs[5]).phase, 'UNKNOWN');
  assert.throws(() => mapMaintenanceObservation({ ...maintenanceSpecs[0], state: 'DISPATCHED' }), /KS325_MAPPING_DENIED/);
  assert.throws(() => mapMaintenanceObservation({ ...maintenanceSpecs[0], attempt: 2 }), /KS325_MAPPING_DENIED/);
  assert.throws(() => mapMaintenanceObservation({ ...maintenanceSpecs[0], extra: 1 }), /KS325_MAPPING_DENIED/);
  assert.throws(() => mapMaintenanceObservation({ ...maintenanceSpecs[1], taskRevision: null }), /KS325_MAPPING_DENIED/);
  assert.throws(() => mapProcessFamilyObservation('unknown-family', maintenanceSpecs[0]), /KS325_MAPPING_DENIED/);
  const workspace = mapWorkspaceObservation({ taskId: 'invocation:SYNTHETIC-1', stepId: 'step:1', phase: 'PENDING', attempt: 1, taskRevision: 1, sourceTimeMs: 100, sourceFact: 'ws-1' });
  assert.equal(workspace.action.taskId, 'invocation:SYNTHETIC-1');
});

test('KS325 second family: same owner import and calculator yield 450/1250 spans and one rework UNKNOWN, candidate verifies', (t) => {
  const { store } = openStore(t);
  const events = maintenanceEvents();
  for (const event of events) assert.equal(store.importBytes(Buffer.from(JSON.stringify(event))).status, 'IMPORTED');
  const metrics = store.processMetrics({ requiredThroughSequence: events.length });
  assert.equal(metrics.confirmedResults.value, 2);
  assert.equal(metrics.unknownOutcomes.value, 1);
  assert.deepEqual(metrics.actionDurations.values.map((span) => [span.taskId, span.value, span.status]), [
    ['work-order:SYNTHETIC-wo-1', 450, 'OBSERVED_SOURCE_SPAN'],
    ['work-order:SYNTHETIC-wo-2', 1250, 'OBSERVED_SOURCE_SPAN'],
    ['work-order:SYNTHETIC-wo-3', null, 'UNKNOWN'],
  ]);
  const finding = buildWaitReworkFinding(metrics);
  assert.equal(finding.state, 'CANDIDATE');
  const candidate = finding.candidate;
  assert.equal(candidate.state, 'CANDIDATE');
  assert.deepEqual(candidate.numbers.spanValues, [450, 1250]);
  assert.equal(candidate.numbers.spanMaxMs, 1250);
  assert.equal(candidate.numbers.confirmedResults, 2);
  assert.equal(candidate.numbers.unknownOutcomes, 1);
  assert.equal(candidate.numbers.spansExceedingTargetMs.length, 1);
  assert.equal(candidate.numbers.spansExceedingTargetMs[0].valueMs, 1250);
  assert.equal(candidate.sources.inputStateDigest, metrics.input.inputStateDigest);
  assert.deepEqual(candidate.sources.spanEventIds, metrics.actionDurations.values.slice(0, 2).flatMap((span) => span.sources));
  assert.equal(candidate.counterevidence.length, 1);
  assert.equal(candidate.counterevidence[0].reason, 'OUTCOME_UNKNOWN');
  assert.deepEqual(candidate.authority, { promote: false, mutate: false, execute: false, publish: false, capabilities: [], effects: [] });
  assert.deepEqual(verifyWaitReworkCandidate(candidate, metrics), { state: 'VERIFIED' });
  // Calculation produced no effect: durable prefix is unchanged.
  assert.deepEqual(store.durableEvents(), events);
});

test('KS325 first family through the same chain also produces a span (one calculator, two mappings)', (t) => {
  const { store } = openStore(t);
  const start = mapWorkspaceObservation({ taskId: 'invocation:SYNTHETIC-ws', stepId: 'step:ws', phase: 'PENDING', attempt: 1, taskRevision: 1, sourceTimeMs: 100, sourceFact: 'ws-start' });
  const end = mapWorkspaceObservation({ taskId: 'invocation:SYNTHETIC-ws', stepId: 'step:ws', phase: 'RESULT_CONFIRMED', attempt: 1, taskRevision: 2, sourceTimeMs: 550, sourceFact: 'ws-end' });
  const first = envelopeFromPatch(0, start, 'ws-start');
  const second = envelopeFromPatch(1, end, 'ws-end', first.eventId);
  store.append(first); store.append(second);
  const metrics = store.processMetrics();
  assert.equal(metrics.actionDurations.values[0].value, 450);
  assert.equal(metrics.actionDurations.values[0].status, 'OBSERVED_SOURCE_SPAN');
});

test('KS325 insufficient evidence yields no candidate, never a zero/UNKNOWN collapse', (t) => {
  const { store } = openStore(t);
  for (const event of maintenanceEvents().slice(0, 2)) store.append(event);
  const oneSpan = buildWaitReworkFinding(store.processMetrics());
  assert.equal(oneSpan.state, 'INSUFFICIENT_EVIDENCE');
  assert.equal(oneSpan.candidate, null);
  assert.ok(oneSpan.reasons.includes('INSUFFICIENT_OBSERVED_SPANS'));
  assert.ok(oneSpan.reasons.includes('INSUFFICIENT_UNKNOWN_OUTCOMES'));
  // Incomplete required prefix also yields no candidate.
  const incomplete = buildWaitReworkFinding(store.processMetrics({ requiredThroughSequence: 99 }));
  assert.equal(incomplete.state, 'INSUFFICIENT_EVIDENCE');
  assert.ok(incomplete.reasons.includes('INCOMPLETE_PREFIX'));
  // Spans at/below the predeclared target with no rework are not a finding.
  const { store: second } = openStore(t);
  for (const event of maintenanceEvents().slice(0, 4)) second.append(event);
  const belowTarget = buildWaitReworkFinding(second.processMetrics());
  assert.equal(belowTarget.state, 'INSUFFICIENT_EVIDENCE');
  assert.ok(belowTarget.reasons.includes('INSUFFICIENT_UNKNOWN_OUTCOMES'));
  assert.equal(WAIT_REWORK_TARGET_MS, 1000);
});

test('KS325 two spans plus UNKNOWN but none above target yields no candidate', (t) => {
  const { store } = openStore(t);
  const specs = [
    { workOrderId: 'wo-4', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 5000, sourceFact: 'wo4-queued' },
    { workOrderId: 'wo-4', workStep: 'triage', state: 'COMPLETED', attempt: 1, taskRevision: 2, sourceTimeMs: 5400, sourceFact: 'wo4-done' },
    { workOrderId: 'wo-5', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 6000, sourceFact: 'wo5-queued' },
    { workOrderId: 'wo-5', workStep: 'triage', state: 'COMPLETED', attempt: 1, taskRevision: 2, sourceTimeMs: 6800, sourceFact: 'wo5-done' },
    { workOrderId: 'wo-6', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 7000, sourceFact: 'wo6-queued' },
    { workOrderId: 'wo-6', workStep: 'triage', state: 'REWORK_REQUIRED', attempt: 1, taskRevision: 2, sourceTimeMs: 7200, sourceFact: 'wo6-rework' },
  ];
  specs.forEach((spec, index) => {
    const patch = mapMaintenanceObservation(spec);
    const cause = spec.state === 'QUEUED' ? null : `ks325:${specs[index - 1].sourceFact}-${index - 1}`;
    store.append(envelopeFromPatch(index, patch, spec.sourceFact, cause));
  });
  const finding = buildWaitReworkFinding(store.processMetrics());
  assert.equal(finding.state, 'INSUFFICIENT_EVIDENCE');
  assert.equal(finding.candidate, null);
  assert.deepEqual(finding.evidence.spanValues, [400, 800]);
  assert.equal(finding.evidence.unknownOutcomes, 1);
  assert.ok(finding.reasons.includes('NO_SPAN_EXCEEDS_TARGET'));
});

test('KS325 boundary: span exactly at the 1000 ms target does not exceed it', (t) => {
  const { store } = openStore(t);
  const specs = [
    { workOrderId: 'wo-7', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 1000, sourceFact: 'wo7-queued' },
    { workOrderId: 'wo-7', workStep: 'triage', state: 'COMPLETED', attempt: 1, taskRevision: 2, sourceTimeMs: 2000, sourceFact: 'wo7-done' },
    { workOrderId: 'wo-8', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 3000, sourceFact: 'wo8-queued' },
    { workOrderId: 'wo-8', workStep: 'triage', state: 'COMPLETED', attempt: 1, taskRevision: 2, sourceTimeMs: 3450, sourceFact: 'wo8-done' },
    { workOrderId: 'wo-9', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 4000, sourceFact: 'wo9-queued' },
    { workOrderId: 'wo-9', workStep: 'triage', state: 'REWORK_REQUIRED', attempt: 1, taskRevision: 2, sourceTimeMs: 4200, sourceFact: 'wo9-rework' },
  ];
  specs.forEach((spec, index) => {
    const patch = mapMaintenanceObservation(spec);
    const cause = spec.state === 'QUEUED' ? null : `ks325:${specs[index - 1].sourceFact}-${index - 1}`;
    store.append(envelopeFromPatch(index, patch, spec.sourceFact, cause));
  });
  const finding = buildWaitReworkFinding(store.processMetrics());
  assert.equal(finding.state, 'INSUFFICIENT_EVIDENCE');
  assert.equal(finding.candidate, null);
  assert.deepEqual(finding.evidence.spanValues, [1000, 450]);
  assert.ok(finding.reasons.includes('NO_SPAN_EXCEEDS_TARGET'));
  // Non-object metrics / candidates are denied, not silently collapsed.
  assert.throws(() => buildWaitReworkFinding(null), /KS325_FINDING_DENIED/);
  assert.throws(() => verifyWaitReworkCandidate(null, store.processMetrics()), /KS325_CANDIDATE_DENIED/);
});

test('KS325 malformed hand-built metrics/candidates are denied, not crashed on', () => {
  const mk = () => ({
    schemaVersion: 'kaleidosphere.agent-process/metrics/v1',
    input: { binding: { synthetic: true }, throughSequence: 2, requiredThroughSequence: 2, status: 'COMMITTED_PREFIX', sourceHead: 'NOT_ATTESTED', inputStateDigest: 'sha256:' + 'a'.repeat(64), eventIds: ['e1', 'e2', 'e4', 'e5', 'e6'] },
    confirmedResults: { formula: 'COUNT_DISTINCT(taskId,stepId) WHERE latest distinct non-render owner fact has matching proof and task readback', unit: 'RESULT_COUNT', inputStateDigest: 'sha256:' + 'a'.repeat(64), status: 'OBSERVED_PREFIX', value: 2, sources: ['e2', 'e5'], exclusions: [
      { actionKeyDigest: K_WO1, reason: 'NON_CURRENT_OBSERVATIONS_NOT_ADDITIONAL_OUTCOMES', sources: ['e1'] },
      { actionKeyDigest: K_WO2, reason: 'NON_CURRENT_OBSERVATIONS_NOT_ADDITIONAL_OUTCOMES', sources: ['e4'] },
      { actionKeyDigest: K_WO3, reason: 'OUTCOME_UNKNOWN', sources: ['e6'] }] },
    unknownOutcomes: { formula: 'COUNT_DISTINCT(taskId,stepId) WHERE latest distinct non-render owner fact is UNKNOWN and attempt=1', unit: 'OUTCOME_COUNT', inputStateDigest: 'sha256:' + 'a'.repeat(64), status: 'OBSERVED_PREFIX', value: 1, sources: ['e6'], exclusions: [
      { actionKeyDigest: K_WO1, reason: 'RESULT_CONFIRMED', sources: ['e1', 'e2'] },
      { actionKeyDigest: K_WO2, reason: 'RESULT_CONFIRMED', sources: ['e4', 'e5'] }] },
    actionDurations: { formula: 'RESULT_CONFIRMED.sourceTimeMs - directly causal PENDING.sourceTimeMs; one unambiguous owner fact per endpoint', unit: 'MILLISECOND', inputStateDigest: 'sha256:' + 'a'.repeat(64), endpointSemantics: 'REPORTED_PENDING_TO_CONFIRMED_SOURCE_SPAN_NOT_EXECUTION_LATENCY', values: [
      { actionKeyDigest: K_WO1, taskId: 'work-order:SYNTHETIC-wo-1', stepId: 'work-step:SYNTHETIC-triage', inputStateDigest: 'sha256:' + 'a'.repeat(64), unit: 'MILLISECOND', status: 'OBSERVED_SOURCE_SPAN', value: 450, reason: null, sources: ['e1', 'e2'], startEventId: 'e1', endEventId: 'e2', sourceStartTimeMs: 1000, sourceEndTimeMs: 1450 },
      { actionKeyDigest: K_WO2, taskId: 'work-order:SYNTHETIC-wo-2', stepId: 'work-step:SYNTHETIC-triage', inputStateDigest: 'sha256:' + 'a'.repeat(64), unit: 'MILLISECOND', status: 'OBSERVED_SOURCE_SPAN', value: 1250, reason: null, sources: ['e4', 'e5'], startEventId: 'e4', endEventId: 'e5', sourceStartTimeMs: 2000, sourceEndTimeMs: 3250 },
      { actionKeyDigest: K_WO3, taskId: 'work-order:SYNTHETIC-wo-3', stepId: 'work-step:SYNTHETIC-triage', inputStateDigest: 'sha256:' + 'a'.repeat(64), unit: 'MILLISECOND', status: 'UNKNOWN', value: null, reason: 'OUTCOME_UNKNOWN', sources: ['e6'], startEventId: null, endEventId: null, sourceStartTimeMs: null, sourceEndTimeMs: null },
      ], exclusions: [{ actionKeyDigest: K_WO3, reason: 'OUTCOME_UNKNOWN', sources: ['e6'] }] },
      nonclaims: ['HOST_BINDING_NOT_REMOTE_PROVENANCE', 'RECORDED_PROOF_AND_READBACK_REFS_NOT_REVERIFIED_PAN', 'NO_BUSINESS_EFFECT_RENDER_SIMULATION_OR_REPLAY_SUCCESS', 'NO_HUMAN_GRANT_OR_PROCESS_FACTS', 'NO_INDEPENDENT_CLOCK_ATTESTATION'],
      });
  assert.equal(buildWaitReworkFinding(mk()).state, 'CANDIDATE');
  const missingSources = mk(); delete missingSources.actionDurations.values[0].sources;
  assert.throws(() => buildWaitReworkFinding(missingSources), /KS325_FINDING_DENIED/);
  const fractional = mk(); fractional.actionDurations.values[1].value = 1250.5;
  assert.throws(() => buildWaitReworkFinding(fractional), /KS325_FINDING_DENIED/);
  const nonArraySources = mk(); nonArraySources.actionDurations.values[1].sources = 'e4';
  assert.throws(() => verifyWaitReworkCandidate({}, nonArraySources), /KS325_CANDIDATE_DENIED/);
  assert.throws(() => verifyWaitReworkCandidate(
    { state: 'CANDIDATE', schemaVersion: 'kaleidosphere.agent-process/wait-rework-finding/v1', authority: undefined }, mk()),
    /KS325_CANDIDATE_DENIED/);
  assert.throws(() => verifyWaitReworkCandidate(null, mk()), /KS325_CANDIDATE_DENIED/);
  assert.throws(() => buildWaitReworkFinding({}), /KS325_FINDING_DENIED/);
});

test('KS325 form-valid but internally inconsistent counts/sources are denied (review probe)', () => {
  const mk = () => ({
    schemaVersion: 'kaleidosphere.agent-process/metrics/v1',
    input: { binding: { synthetic: true }, throughSequence: 2, requiredThroughSequence: 2, status: 'COMMITTED_PREFIX', sourceHead: 'NOT_ATTESTED', inputStateDigest: 'sha256:' + 'a'.repeat(64), eventIds: ['e1', 'e2', 'e4', 'e5', 'e6'] },
    confirmedResults: { formula: 'COUNT_DISTINCT(taskId,stepId) WHERE latest distinct non-render owner fact has matching proof and task readback', unit: 'RESULT_COUNT', inputStateDigest: 'sha256:' + 'a'.repeat(64), status: 'OBSERVED_PREFIX', value: 2, sources: ['e2', 'e5'], exclusions: [
      { actionKeyDigest: K_WO1, reason: 'NON_CURRENT_OBSERVATIONS_NOT_ADDITIONAL_OUTCOMES', sources: ['e1'] },
      { actionKeyDigest: K_WO2, reason: 'NON_CURRENT_OBSERVATIONS_NOT_ADDITIONAL_OUTCOMES', sources: ['e4'] },
      { actionKeyDigest: K_WO3, reason: 'OUTCOME_UNKNOWN', sources: ['e6'] }] },
    unknownOutcomes: { formula: 'COUNT_DISTINCT(taskId,stepId) WHERE latest distinct non-render owner fact is UNKNOWN and attempt=1', unit: 'OUTCOME_COUNT', inputStateDigest: 'sha256:' + 'a'.repeat(64), status: 'OBSERVED_PREFIX', value: 1, sources: ['e6'], exclusions: [
      { actionKeyDigest: K_WO1, reason: 'RESULT_CONFIRMED', sources: ['e1', 'e2'] },
      { actionKeyDigest: K_WO2, reason: 'RESULT_CONFIRMED', sources: ['e4', 'e5'] }] },
    actionDurations: { formula: 'RESULT_CONFIRMED.sourceTimeMs - directly causal PENDING.sourceTimeMs; one unambiguous owner fact per endpoint', unit: 'MILLISECOND', inputStateDigest: 'sha256:' + 'a'.repeat(64), endpointSemantics: 'REPORTED_PENDING_TO_CONFIRMED_SOURCE_SPAN_NOT_EXECUTION_LATENCY', values: [
      { actionKeyDigest: K_WO1, taskId: 'work-order:SYNTHETIC-wo-1', stepId: 'work-step:SYNTHETIC-triage', inputStateDigest: 'sha256:' + 'a'.repeat(64), unit: 'MILLISECOND', status: 'OBSERVED_SOURCE_SPAN', value: 450, reason: null, sources: ['e1', 'e2'], startEventId: 'e1', endEventId: 'e2', sourceStartTimeMs: 1000, sourceEndTimeMs: 1450 },
      { actionKeyDigest: K_WO2, taskId: 'work-order:SYNTHETIC-wo-2', stepId: 'work-step:SYNTHETIC-triage', inputStateDigest: 'sha256:' + 'a'.repeat(64), unit: 'MILLISECOND', status: 'OBSERVED_SOURCE_SPAN', value: 1250, reason: null, sources: ['e4', 'e5'], startEventId: 'e4', endEventId: 'e5', sourceStartTimeMs: 2000, sourceEndTimeMs: 3250 },
      { actionKeyDigest: K_WO3, taskId: 'work-order:SYNTHETIC-wo-3', stepId: 'work-step:SYNTHETIC-triage', inputStateDigest: 'sha256:' + 'a'.repeat(64), unit: 'MILLISECOND', status: 'UNKNOWN', value: null, reason: 'OUTCOME_UNKNOWN', sources: ['e6'], startEventId: null, endEventId: null, sourceStartTimeMs: null, sourceEndTimeMs: null },
      ], exclusions: [{ actionKeyDigest: K_WO3, reason: 'OUTCOME_UNKNOWN', sources: ['e6'] }] },
      nonclaims: ['HOST_BINDING_NOT_REMOTE_PROVENANCE', 'RECORDED_PROOF_AND_READBACK_REFS_NOT_REVERIFIED_PAN', 'NO_BUSINESS_EFFECT_RENDER_SIMULATION_OR_REPLAY_SUCCESS', 'NO_HUMAN_GRANT_OR_PROCESS_FACTS', 'NO_INDEPENDENT_CLOCK_ATTESTATION'],
      });
  assert.equal(buildWaitReworkFinding(mk()).state, 'CANDIDATE'); // consistent baseline

  // The review probe: unknownOutcomes value without sources, confirmedResults
  // claiming 99 outcomes from only three spans (and no sources at all).
  const probe = mk();
  probe.unknownOutcomes = { value: 1, sources: [] };
  probe.confirmedResults = { value: 99 };
  assert.throws(() => buildWaitReworkFinding(probe), /KS325_FINDING_DENIED/);
  assert.throws(() => verifyWaitReworkCandidate({}, probe), /KS325_CANDIDATE_DENIED/);

  const cases = [
    (m) => { m.unknownOutcomes = { value: 1, sources: ['e3', 'e6'] }; }, // sources != count
    (m) => { m.confirmedResults = { value: 2, sources: ['e2'] }; }, // sources != count
    (m) => { m.confirmedResults = { value: 3, sources: ['e2', 'e5', 'e6'] }; }, // more confirmed than non-UNKNOWN spans
    (m) => { m.confirmedResults = { value: 1, sources: ['e2'] }; }, // fewer confirmed than observed spans
    (m) => { m.unknownOutcomes = { value: 0, sources: [] }; }, // UNKNOWN span without counted outcome
    (m) => { m.unknownOutcomes = { value: 2, sources: ['e3', 'e6'] }; }, // counted outcomes without UNKNOWN spans
    (m) => { m.confirmedResults = { value: 2, sources: ['e2', 'e2'] }; }, // duplicate source
    (m) => { m.unknownOutcomes = { value: 1, sources: ['e2'] }; }, // shared with confirmed sources
    (m) => { m.actionDurations.values[0].sources = []; }, // span without sources
    (m) => { m.actionDurations.values[1].sources = ['e4', 'e4']; }, // duplicate span sources
    (m) => { m.confirmedResults = { value: null, sources: ['e2'] }; }, // UNKNOWN metrics must carry no sources
  ];
  for (const mutate of cases) {
    const metrics = mk(); mutate(metrics);
    assert.throws(() => buildWaitReworkFinding(metrics), /KS325_FINDING_DENIED/);
    assert.throws(() => verifyWaitReworkCandidate({}, metrics), /KS325_CANDIDATE_DENIED/);
  }
});

test('KS325 forged or activating candidates are denied', (t) => {
  const { store } = openStore(t);
  for (const event of maintenanceEvents()) store.append(event);
  const metrics = store.processMetrics();
  const { candidate } = buildWaitReworkFinding(metrics);
  const forgedNumber = structuredClone(candidate);
  forgedNumber.numbers.spanValues = [450, 9999];
  assert.throws(() => verifyWaitReworkCandidate(forgedNumber, metrics), /KS325_CANDIDATE_DENIED/);
  const forgedSource = structuredClone(candidate);
  forgedSource.sources.inputStateDigest = 'sha256:' + '0'.repeat(64);
  assert.throws(() => verifyWaitReworkCandidate(forgedSource, metrics), /KS325_CANDIDATE_DENIED/);
  const activating = structuredClone(candidate);
  activating.authority.promote = true;
  assert.throws(() => verifyWaitReworkCandidate(activating, metrics), /KS325_CANDIDATE_DENIED/);
  const activatingEffect = structuredClone(candidate);
  activatingEffect.authority.effects = ['BOOKING'];
  assert.throws(() => verifyWaitReworkCandidate(activatingEffect, metrics), /KS325_CANDIDATE_DENIED/);
  const approved = structuredClone(candidate);
  approved.state = 'APPROVED';
  assert.throws(() => verifyWaitReworkCandidate(approved, metrics), /KS325_CANDIDATE_DENIED/);
  const forgedCounterevidence = structuredClone(candidate);
  forgedCounterevidence.counterevidence = [];
  assert.throws(() => verifyWaitReworkCandidate(forgedCounterevidence, metrics), /KS325_CANDIDATE_DENIED/);
  const forgedTarget = structuredClone(candidate);
  forgedTarget.finding.targetMs = 5000;
  assert.throws(() => verifyWaitReworkCandidate(forgedTarget, metrics), /KS325_CANDIDATE_DENIED/);
  const extraKey = structuredClone(candidate);
  extraKey.approvedBy = 'synthetic-reviewer';
  assert.throws(() => verifyWaitReworkCandidate(extraKey, metrics), /KS325_CANDIDATE_DENIED/);
  const forgedMinMax = structuredClone(candidate);
  forgedMinMax.numbers.spanMaxMs = 450;
  assert.throws(() => verifyWaitReworkCandidate(forgedMinMax, metrics), /KS325_CANDIDATE_DENIED/);
  // Verification against a different metrics input fails too.
  const { store: other } = openStore(t);
  for (const event of maintenanceEvents().slice(0, 2)) other.append(event);
  assert.throws(() => verifyWaitReworkCandidate(candidate, other.processMetrics()), /KS325_CANDIDATE_DENIED/);
});

test('KS325 reason/status, span-source and prefix consistency are denied (feedback probes P1/P2/P5/P6/P12)', () => {
  const mk = () => ({
    schemaVersion: 'kaleidosphere.agent-process/metrics/v1',
    input: { binding: { synthetic: true }, throughSequence: 2, requiredThroughSequence: 2, status: 'COMMITTED_PREFIX', sourceHead: 'NOT_ATTESTED', inputStateDigest: 'sha256:' + 'a'.repeat(64), eventIds: ['e1', 'e2', 'e4', 'e5', 'e6'] },
    confirmedResults: { formula: 'COUNT_DISTINCT(taskId,stepId) WHERE latest distinct non-render owner fact has matching proof and task readback', unit: 'RESULT_COUNT', inputStateDigest: 'sha256:' + 'a'.repeat(64), status: 'OBSERVED_PREFIX', value: 2, sources: ['e2', 'e5'], exclusions: [
      { actionKeyDigest: K_WO1, reason: 'NON_CURRENT_OBSERVATIONS_NOT_ADDITIONAL_OUTCOMES', sources: ['e1'] },
      { actionKeyDigest: K_WO2, reason: 'NON_CURRENT_OBSERVATIONS_NOT_ADDITIONAL_OUTCOMES', sources: ['e4'] },
      { actionKeyDigest: K_WO3, reason: 'OUTCOME_UNKNOWN', sources: ['e6'] }] },
    unknownOutcomes: { formula: 'COUNT_DISTINCT(taskId,stepId) WHERE latest distinct non-render owner fact is UNKNOWN and attempt=1', unit: 'OUTCOME_COUNT', inputStateDigest: 'sha256:' + 'a'.repeat(64), status: 'OBSERVED_PREFIX', value: 1, sources: ['e6'], exclusions: [
      { actionKeyDigest: K_WO1, reason: 'RESULT_CONFIRMED', sources: ['e1', 'e2'] },
      { actionKeyDigest: K_WO2, reason: 'RESULT_CONFIRMED', sources: ['e4', 'e5'] }] },
    actionDurations: { formula: 'RESULT_CONFIRMED.sourceTimeMs - directly causal PENDING.sourceTimeMs; one unambiguous owner fact per endpoint', unit: 'MILLISECOND', inputStateDigest: 'sha256:' + 'a'.repeat(64), endpointSemantics: 'REPORTED_PENDING_TO_CONFIRMED_SOURCE_SPAN_NOT_EXECUTION_LATENCY', values: [
      { actionKeyDigest: K_WO1, taskId: 'work-order:SYNTHETIC-wo-1', stepId: 'work-step:SYNTHETIC-triage', inputStateDigest: 'sha256:' + 'a'.repeat(64), unit: 'MILLISECOND', status: 'OBSERVED_SOURCE_SPAN', value: 450, reason: null, sources: ['e1', 'e2'], startEventId: 'e1', endEventId: 'e2', sourceStartTimeMs: 1000, sourceEndTimeMs: 1450 },
      { actionKeyDigest: K_WO2, taskId: 'work-order:SYNTHETIC-wo-2', stepId: 'work-step:SYNTHETIC-triage', inputStateDigest: 'sha256:' + 'a'.repeat(64), unit: 'MILLISECOND', status: 'OBSERVED_SOURCE_SPAN', value: 1250, reason: null, sources: ['e4', 'e5'], startEventId: 'e4', endEventId: 'e5', sourceStartTimeMs: 2000, sourceEndTimeMs: 3250 },
      { actionKeyDigest: K_WO3, taskId: 'work-order:SYNTHETIC-wo-3', stepId: 'work-step:SYNTHETIC-triage', inputStateDigest: 'sha256:' + 'a'.repeat(64), unit: 'MILLISECOND', status: 'UNKNOWN', value: null, reason: 'OUTCOME_UNKNOWN', sources: ['e6'], startEventId: null, endEventId: null, sourceStartTimeMs: null, sourceEndTimeMs: null },
      ], exclusions: [{ actionKeyDigest: K_WO3, reason: 'OUTCOME_UNKNOWN', sources: ['e6'] }] },
      nonclaims: ['HOST_BINDING_NOT_REMOTE_PROVENANCE', 'RECORDED_PROOF_AND_READBACK_REFS_NOT_REVERIFIED_PAN', 'NO_BUSINESS_EFFECT_RENDER_SIMULATION_OR_REPLAY_SUCCESS', 'NO_HUMAN_GRANT_OR_PROCESS_FACTS', 'NO_INDEPENDENT_CLOCK_ATTESTATION'],
      });
  assert.equal(buildWaitReworkFinding(mk()).state, 'CANDIDATE'); // consistent baseline
  const cases = [
    // P1: reason transplanted — OBSERVED span claims OUTCOME_UNKNOWN while the
    // UNKNOWN span claims NOT_ATTEMPTED; counts by reason alone would pass.
    (m) => { m.actionDurations.values[1].reason = 'OUTCOME_UNKNOWN'; m.actionDurations.values[2].reason = 'NOT_ATTEMPTED'; },
    // P2: OBSERVED span carrying an exclusion reason.
    (m) => { m.actionDurations.values[1].reason = 'START_NOT_RECORDED'; },
    // UNKNOWN status without its OUTCOME_UNKNOWN reason.
    (m) => { m.actionDurations.values[2].reason = 'NOT_ATTEMPTED'; },
    // P5/P6: same event id evidencing two spans / overlapping span sources.
    (m) => { m.actionDurations.values[1].sources = ['e1', 'e5']; },
    (m) => { m.actionDurations.values[2].sources = ['e2', 'e6']; },
    // Same action key twice.
    (m) => { m.actionDurations.values[1].actionKeyDigest = m.actionDurations.values[0].actionKeyDigest; },
    // Observed span must carry exactly its start and end event ids.
    (m) => { m.actionDurations.values[0].sources = ['e2']; },
    // P12: COMMITTED_PREFIX asserted past the required sequence.
    (m) => { m.input.requiredThroughSequence = 99; },
    // Inverse lie: INCOMPLETE_PREFIX although the required sequence is met.
    (m) => { m.input.status = 'INCOMPLETE_PREFIX'; },
    // Unknown status string.
    (m) => { m.input.status = 'COMPLETE'; },
  ];
  for (const mutate of cases) {
    const metrics = mk(); mutate(metrics);
    assert.throws(() => buildWaitReworkFinding(metrics), /KS325_FINDING_DENIED/);
    assert.throws(() => verifyWaitReworkCandidate({}, metrics), /KS325_CANDIDATE_DENIED/);
  }
  // A genuinely incomplete prefix is valid shape and yields no candidate,
  // not a denial and not a candidate.
  const incomplete = mk(); incomplete.input.status = 'INCOMPLETE_PREFIX'; incomplete.input.requiredThroughSequence = 99;
  incomplete.confirmedResults.status = 'UNKNOWN'; incomplete.unknownOutcomes.status = 'UNKNOWN';
  const finding = buildWaitReworkFinding(incomplete);
  assert.equal(finding.state, 'INSUFFICIENT_EVIDENCE');
  assert.equal(finding.candidate, null);
  assert.ok(finding.reasons.includes('INCOMPLETE_PREFIX'));
});

test('KS325 forged span endpoints, times and digest bindings are denied (feedback probe)', (t) => {
  const { store } = openStore(t);
  for (const event of maintenanceEvents()) store.append(event);
  const real = store.processMetrics();
  assert.equal(buildWaitReworkFinding(real).state, 'CANDIDATE'); // genuine baseline
  const cases = [
    (m) => { m.actionDurations.values[1].sourceStartTimeMs = 9000; m.actionDurations.values[1].sourceEndTimeMs = 9001; }, // value 1250 != 1
    (m) => { m.actionDurations.values[0].sourceEndTimeMs = 9999; }, // value 450 != 8999
    (m) => { m.actionDurations.values[0].startEventId = m.actionDurations.values[0].sources[1]; }, // swapped endpoint
    (m) => { m.actionDurations.values[0].endEventId = 'forged-end'; },
    (m) => { m.actionDurations.values[0].value = 9999; }, // number not its endpoints' difference
    (m) => { m.actionDurations.values[0].inputStateDigest = 'sha256:' + '0'.repeat(64); }, // span digest != input
    (m) => { m.confirmedResults.inputStateDigest = 'sha256:' + '0'.repeat(64); },
    (m) => { m.unknownOutcomes.inputStateDigest = 'sha256:' + '0'.repeat(64); },
    (m) => { m.actionDurations.inputStateDigest = 'sha256:' + '0'.repeat(64); },
    (m) => { m.confirmedResults.status = 'UNKNOWN'; }, // complete prefix must be OBSERVED_PREFIX
    (m) => { m.confirmedResults.unit = 'COUNT'; },
    (m) => { m.unknownOutcomes.unit = 'RESULT_COUNT'; },
    (m) => { m.input.eventIds = m.input.eventIds.filter((id) => id !== m.actionDurations.values[0].sources[0]); }, // span source outside input
    (m) => { delete m.actionDurations.values[0].startEventId; }, // omission is not a bypass
    (m) => { delete m.actionDurations.values[0].sourceStartTimeMs; },
    (m) => { delete m.confirmedResults.inputStateDigest; },
  ];
  for (const mutate of cases) {
    const metrics = structuredClone(real); mutate(metrics);
    assert.throws(() => buildWaitReworkFinding(metrics), /KS325_FINDING_DENIED/);
    assert.throws(() => verifyWaitReworkCandidate({}, metrics), /KS325_CANDIDATE_DENIED/);
  }
});

test('KS325 count sources must be bound to the spans that produced them (feedback probe)', () => {
  const mk = () => ({
    schemaVersion: 'kaleidosphere.agent-process/metrics/v1',
    input: { binding: { synthetic: true }, throughSequence: 2, requiredThroughSequence: 2, status: 'COMMITTED_PREFIX', sourceHead: 'NOT_ATTESTED', inputStateDigest: 'sha256:' + 'a'.repeat(64), eventIds: ['e1', 'e2', 'e4', 'e5', 'e6'] },
    confirmedResults: { formula: 'COUNT_DISTINCT(taskId,stepId) WHERE latest distinct non-render owner fact has matching proof and task readback', unit: 'RESULT_COUNT', inputStateDigest: 'sha256:' + 'a'.repeat(64), status: 'OBSERVED_PREFIX', value: 2, sources: ['e2', 'e5'], exclusions: [
      { actionKeyDigest: K_WO1, reason: 'NON_CURRENT_OBSERVATIONS_NOT_ADDITIONAL_OUTCOMES', sources: ['e1'] },
      { actionKeyDigest: K_WO2, reason: 'NON_CURRENT_OBSERVATIONS_NOT_ADDITIONAL_OUTCOMES', sources: ['e4'] },
      { actionKeyDigest: K_WO3, reason: 'OUTCOME_UNKNOWN', sources: ['e6'] }] },
    unknownOutcomes: { formula: 'COUNT_DISTINCT(taskId,stepId) WHERE latest distinct non-render owner fact is UNKNOWN and attempt=1', unit: 'OUTCOME_COUNT', inputStateDigest: 'sha256:' + 'a'.repeat(64), status: 'OBSERVED_PREFIX', value: 1, sources: ['e6'], exclusions: [
      { actionKeyDigest: K_WO1, reason: 'RESULT_CONFIRMED', sources: ['e1', 'e2'] },
      { actionKeyDigest: K_WO2, reason: 'RESULT_CONFIRMED', sources: ['e4', 'e5'] }] },
    actionDurations: { formula: 'RESULT_CONFIRMED.sourceTimeMs - directly causal PENDING.sourceTimeMs; one unambiguous owner fact per endpoint', unit: 'MILLISECOND', inputStateDigest: 'sha256:' + 'a'.repeat(64), endpointSemantics: 'REPORTED_PENDING_TO_CONFIRMED_SOURCE_SPAN_NOT_EXECUTION_LATENCY', values: [
      { actionKeyDigest: K_WO1, taskId: 'work-order:SYNTHETIC-wo-1', stepId: 'work-step:SYNTHETIC-triage', inputStateDigest: 'sha256:' + 'a'.repeat(64), unit: 'MILLISECOND', status: 'OBSERVED_SOURCE_SPAN', value: 450, reason: null, sources: ['e1', 'e2'], startEventId: 'e1', endEventId: 'e2', sourceStartTimeMs: 1000, sourceEndTimeMs: 1450 },
      { actionKeyDigest: K_WO2, taskId: 'work-order:SYNTHETIC-wo-2', stepId: 'work-step:SYNTHETIC-triage', inputStateDigest: 'sha256:' + 'a'.repeat(64), unit: 'MILLISECOND', status: 'OBSERVED_SOURCE_SPAN', value: 1250, reason: null, sources: ['e4', 'e5'], startEventId: 'e4', endEventId: 'e5', sourceStartTimeMs: 2000, sourceEndTimeMs: 3250 },
      { actionKeyDigest: K_WO3, taskId: 'work-order:SYNTHETIC-wo-3', stepId: 'work-step:SYNTHETIC-triage', inputStateDigest: 'sha256:' + 'a'.repeat(64), unit: 'MILLISECOND', status: 'UNKNOWN', value: null, reason: 'OUTCOME_UNKNOWN', sources: ['e6'], startEventId: null, endEventId: null, sourceStartTimeMs: null, sourceEndTimeMs: null },
      ], exclusions: [{ actionKeyDigest: K_WO3, reason: 'OUTCOME_UNKNOWN', sources: ['e6'] }] },
      nonclaims: ['HOST_BINDING_NOT_REMOTE_PROVENANCE', 'RECORDED_PROOF_AND_READBACK_REFS_NOT_REVERIFIED_PAN', 'NO_BUSINESS_EFFECT_RENDER_SIMULATION_OR_REPLAY_SUCCESS', 'NO_HUMAN_GRANT_OR_PROCESS_FACTS', 'NO_INDEPENDENT_CLOCK_ATTESTATION'],
      });
  assert.equal(buildWaitReworkFinding(mk()).state, 'CANDIDATE'); // consistent baseline
  const cases = [
    (m) => { m.unknownOutcomes.sources = ['eZZZ']; }, // no span evidences eZZZ
    (m) => { m.unknownOutcomes.sources = ['e3']; }, // the old unbound fixture value
    (m) => { m.confirmedResults.sources = ['e1', 'e4']; }, // start events, not confirmations
    (m) => { m.confirmedResults.sources = ['e2', 'e6']; }, // borrowed from the UNKNOWN span
    (m) => { m.unknownOutcomes.sources = ['e2']; }, // borrowed from an observed span
    (m) => { m.unknownOutcomes.sources = ['e6', 'e6']; }, // duplicate (also count mismatch guard)
    (m) => { // two unknown sources on the first UNKNOWN span, none on the second
      m.unknownOutcomes = { value: 2, sources: ['e6', 'e7'] };
      m.actionDurations.values[2].sources = ['e6', 'e7'];
      m.actionDurations.values.push({ status: 'UNKNOWN', value: null, actionKeyDigest: K_WO4, reason: 'OUTCOME_UNKNOWN', sources: ['e8', 'e9'] });
    },
  ];
  for (const mutate of cases) {
    const metrics = mk(); mutate(metrics);
    assert.throws(() => buildWaitReworkFinding(metrics), /KS325_FINDING_DENIED/);
    assert.throws(() => verifyWaitReworkCandidate({}, metrics), /KS325_CANDIDATE_DENIED/);
  }
  // A candidate built from the baseline must not verify against forged metrics.
  const { candidate } = buildWaitReworkFinding(mk());
  const forged = mk(); forged.unknownOutcomes.sources = ['eZZZ'];
  assert.throws(() => verifyWaitReworkCandidate(candidate, forged), /KS325_CANDIDATE_DENIED/);
  // An endpoint-failed confirmed group (UNKNOWN span, START_NOT_RECORDED)
  // is a genuine confirmed outcome: its source binds to that span.
  const endpoint = mk();
  endpoint.input.eventIds.push('e7', 'e8');
  endpoint.confirmedResults.value = 3;
  endpoint.confirmedResults.sources = ['e2', 'e5', 'e8'];
  // Calculator-accurate exclusions for an endpoint-failed confirmed group
  // (process-metrics.mjs:64-72): confirmed is included, so only the
  // ignored non-current observation is excluded; unknownOutcomes excludes
  // it with the initially-null reason mapped to 'RESULT_CONFIRMED'.
  endpoint.confirmedResults.exclusions.push({ actionKeyDigest: K_WO4, reason: 'NON_CURRENT_OBSERVATIONS_NOT_ADDITIONAL_OUTCOMES', sources: ['e7'] });
  endpoint.unknownOutcomes.exclusions.push({ actionKeyDigest: K_WO4, reason: 'RESULT_CONFIRMED', sources: ['e7', 'e8'] });
  endpoint.actionDurations.values.push({ actionKeyDigest: K_WO4, taskId: 'work-order:SYNTHETIC-wo-4', stepId: 'work-step:SYNTHETIC-triage', inputStateDigest: 'sha256:' + 'a'.repeat(64), unit: 'MILLISECOND', status: 'UNKNOWN', value: null, reason: 'START_NOT_RECORDED', sources: ['e7', 'e8'], startEventId: null, endEventId: null, sourceStartTimeMs: null, sourceEndTimeMs: null });
  endpoint.actionDurations.exclusions.push({ actionKeyDigest: K_WO4, reason: 'START_NOT_RECORDED', sources: ['e7', 'e8'] });
  assert.equal(buildWaitReworkFinding(endpoint).state, 'CANDIDATE');
  // Feedback RETURN (fresh probe): for this UNKNOWN endpoint span the
  // counted source (e8) and the NON_CURRENT exclusion ([e7]) partition
  // the group. Forging either side alone must deny, not yield CANDIDATE.
  const endpointCandidate = buildWaitReworkFinding(structuredClone(endpoint)).candidate;
  const endpointForged = [
    (m) => { m.confirmedResults.sources = ['e2', 'e5', 'e7']; }, // count on the non-last event
    (m) => { m.confirmedResults.exclusions.find((e) => e.actionKeyDigest === K_WO4).sources = ['e8']; }, // exclusion on the counted event
    (m) => { m.confirmedResults.exclusions.find((e) => e.actionKeyDigest === K_WO4).sources = ['e7', 'e8']; }, // exclusion cites the counted event too
    (m) => { m.confirmedResults.exclusions = m.confirmedResults.exclusions.filter((e) => e.actionKeyDigest !== K_WO4); }, // ignored event dropped
  ];
  for (const mutate of endpointForged) {
    const forged = structuredClone(endpoint); mutate(forged);
    assert.throws(() => buildWaitReworkFinding(forged), /KS325_FINDING_DENIED/);
    assert.throws(() => verifyWaitReworkCandidate(endpointCandidate, forged), /KS325_CANDIDATE_DENIED/);
  }
  // For a non-OBSERVED span the reduced metrics carry no end-event marker
  // (start/end ids are null), so binding there is per-span: the source must
  // lie in that span's own source list — not merely anywhere in the metrics.
});

test('KS325 calculator order and exact top-level form are bound (feedback RETURN)', (t) => {
  const { store } = openStore(t);
  for (const event of maintenanceEvents()) store.append(event);
  const real = store.processMetrics();
  const { candidate } = buildWaitReworkFinding(real);
  assert.deepEqual(verifyWaitReworkCandidate(candidate, real), { state: 'VERIFIED' });
  const cases = [
    // Swapping the two OBSERVED spans changes spanValues order ([1250,450]);
    // the candidate must not be rebuilt from a non-calculator order.
    (m) => { [m.actionDurations.values[0], m.actionDurations.values[1]] = [m.actionDurations.values[1], m.actionDurations.values[0]]; },
    // Count sources and count exclusions are emitted in group order.
    (m) => { m.confirmedResults.sources.reverse(); },
    (m) => { m.confirmedResults.exclusions.reverse(); },
    (m) => { m.unknownOutcomes.exclusions.reverse(); },
    // Extra top-level keys are not the calculator's exact form, even when
    // they carry activating-looking authority fields.
    (m) => { m.approved = true; },
    (m) => { m.grantId = 'synthetic-grant'; },
  ];
  for (const mutate of cases) {
    const forged = structuredClone(real); mutate(forged);
    assert.throws(() => buildWaitReworkFinding(forged), /KS325_FINDING_DENIED/);
    assert.throws(() => verifyWaitReworkCandidate(candidate, forged), /KS325_CANDIDATE_DENIED/);
  }
  // unknownOutcomes.sources needs two counted UNKNOWN spans to be reversible.
  const { store: twoUnknown } = openStore(t);
  const specs = [
    { workOrderId: 'wo-1', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 1000, sourceFact: 'u1-queued' },
    { workOrderId: 'wo-1', workStep: 'triage', state: 'COMPLETED', attempt: 1, taskRevision: 2, sourceTimeMs: 1450, sourceFact: 'u1-done' },
    { workOrderId: 'wo-2', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 2000, sourceFact: 'u2-queued' },
    { workOrderId: 'wo-2', workStep: 'triage', state: 'COMPLETED', attempt: 1, taskRevision: 2, sourceTimeMs: 3250, sourceFact: 'u2-done' },
    { workOrderId: 'wo-3', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 4000, sourceFact: 'u3-queued' },
    { workOrderId: 'wo-3', workStep: 'triage', state: 'REWORK_REQUIRED', attempt: 1, taskRevision: 2, sourceTimeMs: 4200, sourceFact: 'u3-rework' },
    { workOrderId: 'wo-4', workStep: 'triage', state: 'QUEUED', attempt: 1, taskRevision: 1, sourceTimeMs: 5000, sourceFact: 'u4-queued' },
    { workOrderId: 'wo-4', workStep: 'triage', state: 'REWORK_REQUIRED', attempt: 1, taskRevision: 2, sourceTimeMs: 5200, sourceFact: 'u4-rework' },
  ];
  specs.forEach((spec, index) => {
    const patch = mapMaintenanceObservation(spec);
    const cause = spec.state === 'QUEUED' ? null : `ks325:${specs[index - 1].sourceFact}-${index - 1}`;
    twoUnknown.append(envelopeFromPatch(index, patch, spec.sourceFact, cause));
  });
  const realTwo = twoUnknown.processMetrics();
  assert.equal(realTwo.unknownOutcomes.value, 2);
  const findingTwo = buildWaitReworkFinding(realTwo);
  assert.equal(findingTwo.state, 'CANDIDATE');
  const reversedUnknown = structuredClone(realTwo);
  reversedUnknown.unknownOutcomes.sources.reverse();
  assert.throws(() => buildWaitReworkFinding(reversedUnknown), /KS325_FINDING_DENIED/);
  assert.throws(() => verifyWaitReworkCandidate(findingTwo.candidate, reversedUnknown), /KS325_CANDIDATE_DENIED/);
  const reversedActionExclusions = structuredClone(realTwo);
  assert.equal(reversedActionExclusions.actionDurations.exclusions.length, 2);
  reversedActionExclusions.actionDurations.exclusions.reverse();
  assert.throws(() => buildWaitReworkFinding(reversedActionExclusions), /KS325_FINDING_DENIED/);
  assert.throws(() => verifyWaitReworkCandidate(findingTwo.candidate, reversedActionExclusions), /KS325_CANDIDATE_DENIED/);
});

test('KS325 actionKeyDigest and count exclusions are recomputed, not format-checked (review RETURN)', (t) => {
  const { store } = openStore(t);
  for (const event of maintenanceEvents()) store.append(event);
  const real = store.processMetrics();
  const { candidate } = buildWaitReworkFinding(real);
  assert.deepEqual(verifyWaitReworkCandidate(candidate, real), { state: 'VERIFIED' });
  const cases = [
    // Forged result binding: taskId no longer matches actionKeyDigest.
    (m) => { m.actionDurations.values[0].taskId = 'work-order:SYNTHETIC-forged'; },
    (m) => { m.actionDurations.values[0].stepId = 'work-step:SYNTHETIC-forged'; },
    // Binding transplanted alone: every span digest was computed over the
    // original binding.
    (m) => { m.input.binding = { forged: true }; },
    // A format-valid but wrong digest over a genuine span.
    (m) => { m.actionDurations.values[0].actionKeyDigest = 'sha256:' + 'f'.repeat(64); },
    // Emptied count exclusions (both, and either one alone).
    (m) => { m.confirmedResults.exclusions = []; m.unknownOutcomes.exclusions = []; },
    (m) => { m.confirmedResults.exclusions = []; },
    (m) => { m.unknownOutcomes.exclusions = []; },
    // A primary exclusion dropped, or its reason/sources laundered.
    (m) => { m.confirmedResults.exclusions = m.confirmedResults.exclusions.filter((e) => e.reason !== 'OUTCOME_UNKNOWN'); },
    (m) => { m.unknownOutcomes.exclusions[0].reason = 'OUTCOME_UNKNOWN'; },
    (m) => { m.confirmedResults.exclusions[0].sources = m.confirmedResults.exclusions[0].sources.slice(0, 0); },
  ];
  for (const mutate of cases) {
    const forged = structuredClone(real); mutate(forged);
    assert.throws(() => buildWaitReworkFinding(forged), /KS325_FINDING_DENIED/);
    assert.throws(() => verifyWaitReworkCandidate(candidate, forged), /KS325_CANDIDATE_DENIED/);
  }
});
