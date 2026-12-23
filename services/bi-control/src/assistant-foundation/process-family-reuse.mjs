// KS325 M1 — second synthetic process family on the existing KS323 chain.
// Only the observation mapping differs from the first (workspace) family:
// mapped observations use the same closed agent-process payload shape, the
// same owner import (InMemoryEvidenceStore.append/importBytes) and the same
// shared processMetrics calculator. No second pipeline, engine, contract,
// grant, policy or business effect is introduced. The mapped PREVIEW envelope
// is a calculator transport shape only — not a PAN preview/document claim.
import { createHash } from 'node:crypto';
import { canonicalJson } from '../canonical-json.js';

const fail = (code) => { const error = new Error(code); error.code = code; throw error; };
const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const isId = (value) => typeof value === 'string' && ID.test(value);
const isRevision = (value) => value === null || (Number.isSafeInteger(value) && value >= 1);
const isTime = (value) => value === null || (Number.isSafeInteger(value) && value >= 0);
const CAPABILITY = 'pan.workspace.view.preview/v1';

function exactKeys(value, keys, code) {
  if (value === null || typeof value !== 'object' || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) fail(code);
  const own = Reflect.ownKeys(value);
  if (own.length !== keys.length || own.some((key) => typeof key !== 'string' || !keys.includes(key))) fail(code);
}

function basePatch({ taskId, stepId, attempt, taskRevision, sourceTimeMs, sourceFact, phase }) {
  const confirmed = phase === 'RESULT_CONFIRMED';
  return {
    phase,
    mode: 'PREVIEW',
    action: { taskId, stepId, attempt, capability: CAPABILITY, taskRevision },
    result: confirmed ? {
      resultPhase: 'PREVIEW_VALIDATED',
      proofRef: `context-proof:${createHash('sha256').update(canonicalJson({ syntheticProof: sourceFact })).digest('hex')}`,
      proofKind: 'PAN546_PREVIEW_VALIDATED',
    } : null,
    readbackRef: confirmed ? taskId : null,
    sourceTimeMs,
    sourceFact,
  };
}

// First family, as recorded by the existing owner: already task/step shaped.
export function mapWorkspaceObservation(observation) {
  exactKeys(observation, ['taskId', 'stepId', 'phase', 'attempt', 'taskRevision', 'sourceTimeMs', 'sourceFact'], 'KS325_MAPPING_DENIED');
  const { taskId, stepId, phase, attempt, taskRevision, sourceTimeMs, sourceFact } = observation;
  if (!isId(taskId) || !isId(stepId) || !['PROPOSED', 'ADMITTED', 'PENDING', 'RESULT_CONFIRMED', 'UNKNOWN'].includes(phase)
    || (attempt !== 0 && attempt !== 1) || !isRevision(taskRevision) || !isTime(sourceTimeMs)
    || typeof sourceFact !== 'string' || sourceFact.length < 1 || sourceFact.length > 128) fail('KS325_MAPPING_DENIED');
  if (phase === 'RESULT_CONFIRMED' && (attempt !== 1 || taskRevision === null)) fail('KS325_MAPPING_DENIED');
  return basePatch({ taskId, stepId, attempt, taskRevision, sourceTimeMs, sourceFact, phase });
}

// Second family: synthetic maintenance work orders. QUEUED is the waiting
// (PENDING) observation; COMPLETED confirms; REWORK_REQUIRED is the
// descriptive rework/UNKNOWN outcome. Object ids are mapped, never invented
// by the calculator.
const MAINTENANCE_STATES = Object.freeze({
  SUBMITTED: 'PROPOSED',
  QUEUED: 'PENDING',
  COMPLETED: 'RESULT_CONFIRMED',
  REWORK_REQUIRED: 'UNKNOWN',
});
export const MAINTENANCE_STATE_MAP = MAINTENANCE_STATES;

export function mapMaintenanceObservation(observation) {
  exactKeys(observation, ['workOrderId', 'workStep', 'state', 'attempt', 'taskRevision', 'sourceTimeMs', 'sourceFact'], 'KS325_MAPPING_DENIED');
  const { workOrderId, workStep, state, attempt, taskRevision, sourceTimeMs, sourceFact } = observation;
  if (!isId(workOrderId) || !isId(workStep) || !Object.hasOwn(MAINTENANCE_STATES, state)
    || (attempt !== 0 && attempt !== 1) || !isRevision(taskRevision) || !isTime(sourceTimeMs)
    || typeof sourceFact !== 'string' || sourceFact.length < 1 || sourceFact.length > 128) fail('KS325_MAPPING_DENIED');
  const phase = MAINTENANCE_STATES[state];
  if (phase === 'RESULT_CONFIRMED' && (attempt !== 1 || taskRevision === null)) fail('KS325_MAPPING_DENIED');
  return basePatch({
    taskId: `work-order:SYNTHETIC-${workOrderId}`,
    stepId: `work-step:SYNTHETIC-${workStep}`,
    attempt, taskRevision, sourceTimeMs, sourceFact, phase,
  });
}

export function mapProcessFamilyObservation(family, observation) {
  if (family === 'pan-workspace') return mapWorkspaceObservation(observation);
  if (family === 'synthetic-maintenance-work-order') return mapMaintenanceObservation(observation);
  fail('KS325_MAPPING_DENIED');
}

// --- Predeclared descriptive wait/rework finding (KS325 M1) ----------------
// Bounded target trace: a candidate needs a complete committed prefix, at
// least two OBSERVED_SOURCE_SPAN spans and at least one UNKNOWN outcome,
// with at least one span above the predeclared target. Below that, there is
// no candidate — UNKNOWN is preserved, never collapsed to zero or success.
export const WAIT_REWORK_FINDING_ID = 'KS325_WAIT_REWORK';
export const WAIT_REWORK_FINDING_VERSION = 'v1';
export const WAIT_REWORK_TARGET_MS = 1000;
export const WAIT_REWORK_MIN_SPANS = 2;
export const WAIT_REWORK_MIN_UNKNOWN = 1;
export const WAIT_REWORK_SCHEMA = 'kaleidosphere.agent-process/wait-rework-finding/v1';
export const WAIT_REWORK_AUTHORITY_FREE = Object.freeze({
  promote: false, mutate: false, execute: false, publish: false, capabilities: [], effects: [],
});
export const WAIT_REWORK_NONCLAIMS = Object.freeze([
  'DESCRIPTIVE_ONLY_NO_CAUSAL_OR_OPTIMIZATION_CLAIM',
  'SOURCE_SPANS_ARE_NOT_EXECUTION_LATENCY_WALL_CLOCK_OR_HUMAN_HANDLING_TIME',
  'NO_GRANT_POLICY_BOOKING_PAYMENT_OR_BUSINESS_EFFECT',
  'SYNTHETIC_SECOND_FAMILY_ONLY_NO_PRODUCTION_OR_PAN_RUNTIME_CLAIM',
  'MAPPED_PREVIEW_ENVELOPE_IS_TRANSPORT_SHAPE_ONLY',
]);

// Metrics reaching the finding must have the calculator's exact field
// shapes. A hand-built / partial metric is denied (KS325_FINDING_DENIED),
// never downgraded silently or crashed on inside buildCandidate.
function validateMetricsShape(metrics) {
  const deny = () => fail('KS325_FINDING_DENIED');
  const plain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
  const stringArray = (v) => Array.isArray(v) && v.every((item) => typeof item === 'string');
  const count = (v) => plain(v) && (v.value === null || (Number.isSafeInteger(v.value) && v.value >= 0));
  // Non-empty, duplicate-free id lists: the calculator emits exactly one
  // distinct eventId per included outcome and one span per action group.
  const idList = (v) => stringArray(v) && v.every((item) => item.length >= 1) && new Set(v).size === v.length;
  const digest = (v) => typeof v === 'string' && /^sha256:[0-9a-f]{64}$/.test(v);
  const exact = (v, keys) => plain(v) && Reflect.ownKeys(v).length === keys.length
    && keys.every((k) => Object.hasOwn(v, k));
  // The calculator emits one exact shape (process-metrics.mjs:99-104). A
  // hand-built metric missing binding fields is not a calculator output:
  // omitting an endpoint/digest field must not bypass its validation.
  if (!exact(metrics, ['schemaVersion', 'input', 'confirmedResults', 'unknownOutcomes', 'actionDurations', 'nonclaims'])
    || metrics.schemaVersion !== 'kaleidosphere.agent-process/metrics/v1'
    || !Array.isArray(metrics.nonclaims)
    || canonicalJson(metrics.nonclaims) !== canonicalJson([
      'HOST_BINDING_NOT_REMOTE_PROVENANCE', 'RECORDED_PROOF_AND_READBACK_REFS_NOT_REVERIFIED_PAN',
      'NO_BUSINESS_EFFECT_RENDER_SIMULATION_OR_REPLAY_SUCCESS', 'NO_HUMAN_GRANT_OR_PROCESS_FACTS',
      'NO_INDEPENDENT_CLOCK_ATTESTATION'])) deny();
  if (!exact(metrics.input, ['binding', 'throughSequence', 'requiredThroughSequence', 'status', 'sourceHead', 'inputStateDigest', 'eventIds'])
    || !plain(metrics.input.binding) || metrics.input.sourceHead !== 'NOT_ATTESTED' || !digest(metrics.input.inputStateDigest)
    || !idList(metrics.input.eventIds)
    || !Number.isSafeInteger(metrics.input.throughSequence) || metrics.input.throughSequence < 0
    || !(metrics.input.requiredThroughSequence === null
      || (Number.isSafeInteger(metrics.input.requiredThroughSequence) && metrics.input.requiredThroughSequence >= 0))) deny();
  const eventIdSet = new Set(metrics.input.eventIds);
  // Prefix completeness is derived, not asserted: COMMITTED_PREFIX iff the
  // required sequence is met (process-metrics.mjs:13-17). A status claiming
  // completeness past its required sequence is forged.
  const complete = metrics.input.requiredThroughSequence === null
    || metrics.input.throughSequence >= metrics.input.requiredThroughSequence;
  if (metrics.input.status !== (complete ? 'COMMITTED_PREFIX' : 'INCOMPLETE_PREFIX')) deny();
  // Counts are bound to the input: same digest, calculator formula/unit, and
  // a status derived from prefix completeness (process-metrics.mjs:18-21).
  const COUNT_SHAPE = [
    ['confirmedResults', 'COUNT_DISTINCT(taskId,stepId) WHERE latest distinct non-render owner fact has matching proof and task readback', 'RESULT_COUNT'],
    ['unknownOutcomes', 'COUNT_DISTINCT(taskId,stepId) WHERE latest distinct non-render owner fact is UNKNOWN and attempt=1', 'OUTCOME_COUNT'],
  ];
  for (const [key, formula, unit] of COUNT_SHAPE) {
    const metric = metrics[key];
    if (!exact(metric, ['formula', 'unit', 'inputStateDigest', 'status', 'value', 'sources', 'exclusions'])
      || metric.formula !== formula || metric.unit !== unit || metric.inputStateDigest !== metrics.input.inputStateDigest
      || metric.status !== (complete ? 'OBSERVED_PREFIX' : 'UNKNOWN') || !count(metric)
      || !idList(metric.sources) || !Array.isArray(metric.exclusions)) deny();
    for (const exclusion of metric.exclusions) {
      if (!exact(exclusion, ['actionKeyDigest', 'reason', 'sources']) || !digest(exclusion.actionKeyDigest)
        || typeof exclusion.reason !== 'string' || exclusion.reason.length < 1
        || !idList(exclusion.sources) || exclusion.sources.some((id) => !eventIdSet.has(id))) deny();
    }
  }
  if (!exact(metrics.actionDurations, ['formula', 'unit', 'inputStateDigest', 'endpointSemantics', 'values', 'exclusions'])
    || metrics.actionDurations.formula !== 'RESULT_CONFIRMED.sourceTimeMs - directly causal PENDING.sourceTimeMs; one unambiguous owner fact per endpoint'
    || metrics.actionDurations.unit !== 'MILLISECOND'
    || metrics.actionDurations.inputStateDigest !== metrics.input.inputStateDigest
    || metrics.actionDurations.endpointSemantics !== 'REPORTED_PENDING_TO_CONFIRMED_SOURCE_SPAN_NOT_EXECUTION_LATENCY'
    || !Array.isArray(metrics.actionDurations.values) || !Array.isArray(metrics.actionDurations.exclusions)) deny();
  for (const span of metrics.actionDurations.values) {
    // Result binding: the action key is derived, not asserted
    // (process-metrics.mjs:34): digest({binding, taskId, stepId}) over the
    // metrics' own input.binding. A taskId/stepId/binding transplanted onto
    // a real span therefore no longer matches its actionKeyDigest.
    // inputStateDigest itself cannot be recomputed here — its input is the
    // event list (process-metrics.mjs:14), which metrics do not carry — so
    // it stays bound only by the cross-field equality checks above; the
    // actionKeyDigest recomputation is what binds each span to the binding.
    const expectedActionKeyDigest = `sha256:${createHash('sha256').update(canonicalJson({ binding: metrics.input.binding, taskId: span.taskId, stepId: span.stepId })).digest('hex')}`;
    if (!exact(span, ['actionKeyDigest', 'taskId', 'stepId', 'inputStateDigest', 'unit', 'status', 'value', 'reason', 'sources', 'startEventId', 'endEventId', 'sourceStartTimeMs', 'sourceEndTimeMs'])
      || span.actionKeyDigest !== expectedActionKeyDigest || !isId(span.taskId) || !isId(span.stepId)
      || span.inputStateDigest !== metrics.input.inputStateDigest || span.unit !== 'MILLISECOND'
      || !idList(span.sources) || span.sources.length < 1
      || span.sources.some((id) => !eventIdSet.has(id))) deny();
    // Status and reason are bound by the calculator: an observed span is
    // produced only when reason was cleared (process-metrics.mjs:92-95), an
    // UNKNOWN span always carries the reason that excluded it. A reason
    // transplanted onto an OBSERVED span (or a null reason on UNKNOWN) is
    // not a calculator output, whatever the reason string says.
    if (span.status === 'OBSERVED_SOURCE_SPAN') {
      if (!Number.isSafeInteger(span.value) || span.value < 0 || span.reason !== null || span.sources.length !== 2) deny();
      // Endpoint and time binding (process-metrics.mjs:92-95): sources are
      // exactly [start, end], the endpoint fields name them, and value is
      // exactly end-start in source times. A span whose value is not its
      // own endpoints' difference is a forged result binding.
      if (span.startEventId !== span.sources[0] || span.endEventId !== span.sources[1]
        || !Number.isSafeInteger(span.sourceStartTimeMs) || span.sourceStartTimeMs < 0
        || !Number.isSafeInteger(span.sourceEndTimeMs) || span.sourceEndTimeMs < span.sourceStartTimeMs
        || span.value !== span.sourceEndTimeMs - span.sourceStartTimeMs) deny();
    } else if (span.status === 'UNKNOWN') {
      if (span.value !== null || typeof span.reason !== 'string' || span.reason.length < 1
        || span.startEventId !== null || span.endEventId !== null
        || span.sourceStartTimeMs !== null || span.sourceEndTimeMs !== null) deny();
    } else deny();
  }
  // Count exclusions must name a real span and cite only input events;
  // attribution to that span's full group (not just its span.sources,
  // which for OBSERVED spans holds only [start, end]) is enforced by
  // the full-group partition below.
  const spanByKey = new Map(metrics.actionDurations.values.map((s) => [s.actionKeyDigest, s]));
  for (const metric of [metrics.confirmedResults, metrics.unknownOutcomes]) {
    for (const exclusion of metric.exclusions) {
      const span = spanByKey.get(exclusion.actionKeyDigest);
      if (!span || exclusion.sources.some((id) => !eventIdSet.has(id))) deny();
    }
  }
  const expectedExclusions = metrics.actionDurations.values.filter((s) => s.reason !== null)
    .map(({ actionKeyDigest, reason, sources }) => ({ actionKeyDigest, reason, sources }));
  if (canonicalJson(metrics.actionDurations.exclusions) !== canonicalJson(expectedExclusions)) deny();
  // Calculator groups are disjoint action keys with disjoint event sets
  // (process-metrics.mjs:22-31,63,94): no event id may evidence two spans
  // and no action key may appear twice.
  const seenSources = new Set(), seenKeys = new Set();
  for (const span of metrics.actionDurations.values) {
    if (seenKeys.has(span.actionKeyDigest)) deny();
    seenKeys.add(span.actionKeyDigest);
    for (const id of span.sources) { if (seenSources.has(id)) deny(); seenSources.add(id); }
  }
  // Cross-checks against the calculator's construction (process-metrics.mjs):
  // a count's sources must evidence exactly that many distinct outcomes, no
  // count may exceed the number of action groups (spans), confirmed outcomes
  // are exactly the confirmed-eligible spans (OBSERVED plus endpoint-reason
  // UNKNOWN spans), and UNKNOWN outcomes are exactly the UNKNOWN-status
  // spans whose reason is OUTCOME_UNKNOWN (status and reason bound).
  // Form-valid but internally inconsistent hand-built metrics are denied,
  // never turned into a candidate.
  const spans = metrics.actionDurations.values;
  for (const metric of [metrics.confirmedResults, metrics.unknownOutcomes]) {
    if (metric.value === null) { if (metric.sources.length !== 0) deny(); }
    else if (metric.sources.length !== metric.value || metric.value > spans.length) deny();
  }
  // Counted UNKNOWN outcomes are exactly the UNKNOWN-status spans whose
  // reason is OUTCOME_UNKNOWN (process-metrics.mjs:60,66): reason alone is
  // not evidence — an OBSERVED span carrying that string, or an UNKNOWN span
  // carrying another reason, is not a counted UNKNOWN outcome.
  // Confirmed outcomes are exactly the groups whose pre-span reason was null
  // (process-metrics.mjs:64-65): OBSERVED spans, plus UNKNOWN spans carrying
  // one of the endpoint reasons from the span check (process-metrics.mjs:84-90).
  // Every other UNKNOWN reason (NOT_ATTEMPTED, OUTCOME_UNKNOWN, ...) is
  // neither a confirmed nor a counted UNKNOWN outcome.
  const ENDPOINT_REASONS = new Set([
    'START_NOT_RECORDED', 'AMBIGUOUS_OWNER_ENDPOINTS', 'OWNER_REVISION_UNMATCHED',
    'UNMATCHED_OWNER_ENDPOINTS', 'OWNER_TIME_UNAVAILABLE', 'OWNER_TIME_REVERSED',
  ]);
  const isConfirmedSpan = (span) => span.status === 'OBSERVED_SOURCE_SPAN'
    || (span.status === 'UNKNOWN' && ENDPOINT_REASONS.has(span.reason));
  const isUnknownSpan = (span) => span.status === 'UNKNOWN' && span.reason === 'OUTCOME_UNKNOWN';
  const confirmedSpans = spans.filter(isConfirmedSpan);
  const unknownSpans = spans.filter(isUnknownSpan);
  if (metrics.confirmedResults.value === null ? confirmedSpans.length > 0
    : metrics.confirmedResults.value !== confirmedSpans.length) deny();
  if (metrics.unknownOutcomes.value === null ? unknownSpans.length > 0
    : metrics.unknownOutcomes.value !== unknownSpans.length) deny();
  if (metrics.confirmedResults.sources.some((id) => metrics.unknownOutcomes.sources.includes(id))) deny();
  // Source binding: a count's sources must evidence the spans that produced
  // that count, not merely be distinct/disjoint ids. The calculator pushes
  // the group's last event id (process-metrics.mjs:68) — for an OBSERVED
  // span that is the end event, i.e. sources[1] of [start, end]; for an
  // OUTCOME_UNKNOWN span it lies in the group's full source list. A source
  // absent from every eligible span (e.g. 'eZZZ'), a start event claimed as
  // a confirmation, or a source borrowed from another span's evidence is a
  // forged result binding, even when all counts line up.
  const confirmedEligibleSources = new Set(confirmedSpans.flatMap((span) => span.sources));
  const unknownEligibleSources = new Set(unknownSpans.flatMap((span) => span.sources));
  if (metrics.confirmedResults.sources.some((id) => !confirmedEligibleSources.has(id))) deny();
  if (metrics.unknownOutcomes.sources.some((id) => !unknownEligibleSources.has(id))) deny();
  // Exactly one counted source per eligible span: count equality alone
  // would still allow two sources on one span and none on another.
  for (const span of confirmedSpans) {
    const hits = metrics.confirmedResults.sources.filter((id) => span.sources.includes(id));
    if (hits.length !== 1) deny();
    if (span.status === 'OBSERVED_SOURCE_SPAN' && hits[0] !== span.sources[1]) deny();
  }
  for (const span of unknownSpans) {
    if (metrics.unknownOutcomes.sources.filter((id) => span.sources.includes(id)).length !== 1) deny();
  }
  // Count exclusions are derived, not optional (process-metrics.mjs:64-72):
  // the calculator emits exactly one primary exclusion per non-included
  // span — with that span's full group as sources and, for an
  // initially-null reason (a confirmed span), 'RESULT_CONFIRMED' for
  // unknownOutcomes — and at most one NON_CURRENT... entry per included
  // span. Emptying (or inventing) exclusions therefore changes the
  // metrics' meaning and is denied; the loose "subset of span sources"
  // check above is not enough.
  // Full group of a span: the calculator derives every count exclusion
  // from the raw group (process-metrics.mjs:63,68-71), but an OBSERVED
  // span only retains [start, end] (lines 92-95). Any pre-endpoint
  // observation (e.g. SUBMITTED→PROPOSED before QUEUED→PENDING) is
  // therefore visible only through the exclusions citing this span.
  // Reconstruct the group as span.sources ∪ exclusion sources of both
  // counts, in input.eventIds (group) order, and require the groups to
  // partition input.eventIds exactly: an event cited by two spans, an
  // input event cited by none, or an exclusion source outside the input
  // is denied. This generalises over any number/order of non-endpoint
  // observations instead of special-casing one state. Residual limit
  // (as with inputStateDigest): re-attributing a non-endpoint event
  // between two spans while keeping both exclusions consistent is not
  // distinguishable from metrics alone.
  const inputOrder = new Map(metrics.input.eventIds.map((id, index) => [id, index]));
  const fullGroupOf = (span) => {
    const ids = new Set(span.sources);
    for (const metric of [metrics.confirmedResults, metrics.unknownOutcomes])
      for (const exclusion of metric.exclusions)
        if (exclusion.actionKeyDigest === span.actionKeyDigest)
          for (const id of exclusion.sources) ids.add(id);
    return [...ids].sort((a, b) => inputOrder.get(a) - inputOrder.get(b));
  };
  const fullGroups = spans.map(fullGroupOf);
  if (new Set(fullGroups.flat()).size !== metrics.input.eventIds.length
    || fullGroups.flat().some((id) => !inputOrder.has(id))
    || !metrics.input.eventIds.every((id) => fullGroups.some((group) => group.includes(id)))) deny();
  for (const [span, fullGroup] of spans.entries()) {
    // UNKNOWN spans already carry the full group in span.sources.
    if (span.status === 'UNKNOWN' && canonicalJson(span.sources) !== canonicalJson(fullGroup)) deny();
  }
  // Calculator order: groups are emitted in first-appearance order of their
  // first event in input.eventIds (process-metrics.mjs:22-32). A swapped
  // values array would otherwise rebuild a candidate with reordered
  // spanValues that no calculator run could produce.
  const firstInputIndex = fullGroups.map((group) => Math.min(...group.map((id) => inputOrder.get(id))));
  if (firstInputIndex.some((index, position) => position > 0 && index <= firstInputIndex[position - 1])) deny();
  for (const [metric, isIncluded, primaryReason] of [
    [metrics.confirmedResults, isConfirmedSpan, (span) => span.reason],
    [metrics.unknownOutcomes, isUnknownSpan, (span) => (isConfirmedSpan(span) ? 'RESULT_CONFIRMED' : span.reason)],
  ]) {
    if (new Set(metric.exclusions.map((exclusion) => canonicalJson(exclusion))).size !== metric.exclusions.length) deny();
    for (const [spanIndex, span] of spans.entries()) {
      const fullGroup = fullGroups[spanIndex];
      const entries = metric.exclusions.filter((exclusion) => exclusion.actionKeyDigest === span.actionKeyDigest);
      if (isIncluded(span)) {
        // The count cites the group's last usable event (line 68) and
        // the NON_CURRENT exclusion cites every other group event, in
        // group order (lines 70-71). The two therefore partition the
        // full group exactly — not a subset. Citing the counted event,
        // omitting a non-counted one, or swapping the two (count on
        // the first event, exclusion on the last) is denied; a
        // single-event group has no ignored events and takes no entry.
        // For OBSERVED spans the counted event is sources[1] (bound
        // above) and the ignored set is the full group minus it, which
        // includes any pre-endpoint observations.
        const counted = metric.sources.filter((id) => fullGroup.includes(id));
        if (counted.length !== 1) deny();
        const expectedIgnored = fullGroup.filter((id) => id !== counted[0]);
        if (expectedIgnored.length === 0) { if (entries.length !== 0) deny(); }
        else if (entries.length !== 1
          || entries[0].reason !== 'NON_CURRENT_OBSERVATIONS_NOT_ADDITIONAL_OUTCOMES'
          || canonicalJson(entries[0].sources) !== canonicalJson(expectedIgnored)) deny();
      } else if (entries.length !== 1 || entries[0].reason !== primaryReason(span)
        || canonicalJson(entries[0].sources) !== canonicalJson(fullGroup)) deny();
    }
    // Sequence, not just per-span membership: the calculator appends
    // sources/exclusions in group order (process-metrics.mjs:32,64-71).
    // Reversed sources or exclusions that each still name a valid span
    // must be denied, otherwise a candidate is rebuilt in a non-calculator
    // order. Recompute the exact expected sequences from the spans.
    const expectedSources = [], expectedExclusions = [];
    for (const [spanIndex, span] of spans.entries()) {
      const fullGroup = fullGroups[spanIndex];
      if (isIncluded(span)) {
        const counted = metric.sources.filter((id) => fullGroup.includes(id));
        if (counted.length !== 1) deny();
        expectedSources.push(counted[0]);
        const expectedIgnored = fullGroup.filter((id) => id !== counted[0]);
        if (expectedIgnored.length) expectedExclusions.push({
          actionKeyDigest: span.actionKeyDigest,
          reason: 'NON_CURRENT_OBSERVATIONS_NOT_ADDITIONAL_OUTCOMES', sources: expectedIgnored,
        });
      } else {
        expectedExclusions.push({ actionKeyDigest: span.actionKeyDigest, reason: primaryReason(span), sources: fullGroup });
      }
    }
    if (canonicalJson(metric.sources) !== canonicalJson(expectedSources)
      || canonicalJson(metric.exclusions) !== canonicalJson(expectedExclusions)) deny();
  }
}

function evidenceOf(metrics) {
  const spans = Array.isArray(metrics?.actionDurations?.values) ? metrics.actionDurations.values : [];
  const observed = spans.filter((span) => span?.status === 'OBSERVED_SOURCE_SPAN' && Number.isSafeInteger(span.value));
  return {
    confirmedResults: metrics?.confirmedResults?.value ?? null,
    unknownOutcomes: metrics?.unknownOutcomes?.value ?? null,
    observedSpanCount: observed.length,
    spanValues: observed.map((span) => span.value),
    completePrefix: metrics?.input?.status === 'COMMITTED_PREFIX',
  };
}

function buildCandidate(metrics) {
  const evidence = evidenceOf(metrics);
  const spans = metrics.actionDurations.values.filter((span) => span.status === 'OBSERVED_SOURCE_SPAN');
  const unknownSpans = metrics.actionDurations.values.filter((span) => span.status === 'UNKNOWN');
  const exceeding = spans.filter((span) => span.value > WAIT_REWORK_TARGET_MS);
  const unknownSources = Array.isArray(metrics.unknownOutcomes.sources) ? [...metrics.unknownOutcomes.sources] : [];
  return {
    schemaVersion: WAIT_REWORK_SCHEMA,
    finding: {
      id: WAIT_REWORK_FINDING_ID, version: WAIT_REWORK_FINDING_VERSION,
      targetMs: WAIT_REWORK_TARGET_MS, minObservedSpans: WAIT_REWORK_MIN_SPANS, minUnknownOutcomes: WAIT_REWORK_MIN_UNKNOWN,
    },
    state: 'CANDIDATE',
    numbers: {
      confirmedResults: metrics.confirmedResults.value,
      unknownOutcomes: metrics.unknownOutcomes.value,
      observedSpanCount: evidence.observedSpanCount,
      spanValues: evidence.spanValues,
      spanMinMs: evidence.spanValues.length ? Math.min(...evidence.spanValues) : null,
      spanMaxMs: evidence.spanValues.length ? Math.max(...evidence.spanValues) : null,
      spansExceedingTargetMs: exceeding.map((span) => ({ actionKeyDigest: span.actionKeyDigest, valueMs: span.value, sources: [...span.sources] })),
    },
    sources: {
      inputStateDigest: metrics.input.inputStateDigest,
      throughSequence: metrics.input.throughSequence,
      requiredThroughSequence: metrics.input.requiredThroughSequence,
      spanEventIds: spans.flatMap((span) => [...span.sources]),
      unknownOutcomeEventIds: unknownSources,
    },
    counterevidence: unknownSpans.map((span) => ({
      actionKeyDigest: span.actionKeyDigest, reason: span.reason ?? null, sources: [...span.sources],
    })),
    authority: structuredClone(WAIT_REWORK_AUTHORITY_FREE),
    nonclaims: [...WAIT_REWORK_NONCLAIMS],
  };
}

export function buildWaitReworkFinding(metrics) {
  if (metrics === null || typeof metrics !== 'object' || Array.isArray(metrics)) fail('KS325_FINDING_DENIED');
  validateMetricsShape(metrics);
  const evidence = evidenceOf(metrics);
  const reasons = [];
  if (!evidence.completePrefix) reasons.push('INCOMPLETE_PREFIX');
  if (!Number.isSafeInteger(evidence.confirmedResults) || !Number.isSafeInteger(evidence.unknownOutcomes)) reasons.push('METRICS_UNKNOWN');
  if (evidence.observedSpanCount < WAIT_REWORK_MIN_SPANS) reasons.push('INSUFFICIENT_OBSERVED_SPANS');
  if ((evidence.unknownOutcomes ?? 0) < WAIT_REWORK_MIN_UNKNOWN) reasons.push('INSUFFICIENT_UNKNOWN_OUTCOMES');
  if (evidence.spanValues.length && !evidence.spanValues.some((value) => value > WAIT_REWORK_TARGET_MS)) reasons.push('NO_SPAN_EXCEEDS_TARGET');
  if (reasons.length) return { state: 'INSUFFICIENT_EVIDENCE', findingId: WAIT_REWORK_FINDING_ID, candidate: null, reasons, evidence };
  return { state: 'CANDIDATE', findingId: WAIT_REWORK_FINDING_ID, candidate: buildCandidate(metrics), reasons: [], evidence };
}

// Recomputes the candidate from the metrics it claims to describe. A forged
// number, a substituted source, or an activating authority field is denied —
// a self-consistent digest over altered content is never laundered.
export function verifyWaitReworkCandidate(candidate, metrics) {
  const deny = () => fail('KS325_CANDIDATE_DENIED');
  try {
    if (candidate === null || typeof candidate !== 'object' || Array.isArray(candidate)) deny();
    if (candidate.state !== 'CANDIDATE' || candidate.schemaVersion !== WAIT_REWORK_SCHEMA) deny();
    if (canonicalJson(candidate.authority) !== canonicalJson(WAIT_REWORK_AUTHORITY_FREE)) deny();
    if (canonicalJson(candidate.nonclaims) !== canonicalJson(WAIT_REWORK_NONCLAIMS)) deny();
    const expected = buildWaitReworkFinding(metrics);
    if (expected.state !== 'CANDIDATE') deny();
    if (canonicalJson(candidate) !== canonicalJson(expected.candidate)) deny();
  } catch (error) {
    // Malformed metrics/candidates (incl. canonical-JSON failures) are a
    // denial, never an unencoded crash leaking past the boundary.
    if (error?.code === 'KS325_CANDIDATE_DENIED') throw error;
    deny();
  }
  return { state: 'VERIFIED' };
}
