// KS321 M1-3 KS-side caller for the pinned PAN producer.
//
// This is the first KS (services/bi-control) entry that consumes the pinned
// PAN producer: it opens the pinned projection's public frozen handle,
// imports the single preview, reopens a second handle and reads the event
// back, then re-validates the event with KS's own closed envelope validator
// and binds source / stream / producer / scope / readback before returning.
//
// Boundary, stated exactly: the pinned PAN projection keeps its permits in a
// private WeakMap inside its own call stack and consumes them synchronously
// through the pair-lock-pinned embedded recipient. No permit ever leaves
// PAN, and this module never calls redeemKs321LocalRead* and never supplies
// a recipient of its own. Consumption therefore happens through the
// pinned producer's public `import`/`read` (v2: also `metrics`) handle only.
// A permit hand-off to a KS-side recipient, or a re-pin of PAN's embedded
// recipient, would be a PAN change and remains external. The pinned
// projection file is hash-checked against its own pair-lock before import;
// a missing or mismatched pin denies as PROCESS_KS321_OWNER_UNAVAILABLE and
// no substitute producer is ever used.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { assertEventEnvelope, AGENT_PROCESS_EVENT_TYPE } from './core-contracts.mjs';

const PIN = '33d1ff8afbbfa91565e1cb237c072277f343a55e';
const PIN_ROOT = `../../../../dependencies/pan-ks321-${PIN}/`;
const VERSIONS = {
  v1: {
    projection: 'src/pan548/native-context-projection-v1.mjs',
    lock: `dependencies/ks321-local-recipient-v1/pair-lock.json`,
    open: 'openNativeKs321PreviewV1',
    lockKey: 'src/pan548/native-context-projection-v1.mjs',
  },
  v2: {
    projection: 'src/pan548/native-context-projection-v2.mjs',
    lock: `dependencies/ks321-local-recipient-v2/pair-lock.json`,
    open: 'openNativeKs321PreviewV2',
    lockKey: 'src/pan548/native-context-projection-v2.mjs',
  },
};
const fail = code => { const error = new Error(code); error.code = code; throw error; };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

async function loadPinnedProjection(version) {
  const spec = VERSIONS[version];
  if (!spec) fail('PROCESS_KS321_OWNER_UNAVAILABLE');
  let bytes, lock;
  try {
    bytes = readFileSync(new URL(PIN_ROOT + spec.projection, import.meta.url));
    lock = JSON.parse(readFileSync(new URL(PIN_ROOT + spec.lock, import.meta.url), 'utf8'));
  } catch { fail('PROCESS_KS321_OWNER_UNAVAILABLE'); }
  if (!lock || typeof lock.files?.[spec.lockKey] !== 'string' || hash(bytes) !== lock.files[spec.lockKey]) {
    fail('PROCESS_KS321_OWNER_UNAVAILABLE');
  }
  let module;
  try { module = await import(new URL(PIN_ROOT + spec.projection, import.meta.url)); }
  catch { fail('PROCESS_KS321_OWNER_UNAVAILABLE'); }
  if (typeof module?.[spec.open] !== 'function') fail('PROCESS_KS321_OWNER_UNAVAILABLE');
  return module;
}

function assertExactKeys(value, keys, code) {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) fail(code);
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).length !== keys.length
    || keys.some(key => !Object.hasOwn(descriptors, key))) fail(code);
}

function assertBoundEvent(event, headers) {
  // KS's own closed validator first: unknown types, extra fields, bad
  // enums and inconsistent payload shapes deny here, unchanged.
  assertEventEnvelope(event);
  if (event.eventType !== AGENT_PROCESS_EVENT_TYPE) fail('PROCESS_SOURCE_SCOPE_DENIED');
  if (event.streamId !== 'ks321-local-preview') fail('PROCESS_SOURCE_SCOPE_DENIED');
  if (event.version.producer.id !== 'pan697.ks321.local-preview') fail('PROCESS_SOURCE_SCOPE_DENIED');
  const p = event.payload;
  if (p.schemaVersion !== 'kaleidosphere.agent-process/action-observation/v1') fail('PROCESS_SOURCE_SCOPE_DENIED');
  if (p.source.sourceId !== 'pan548.signed-native-context-outbox/v1') fail('PROCESS_SOURCE_SCOPE_DENIED');
  // Unobserved facts stay UNKNOWN/NOT_OBSERVED; never inferred by the caller.
  if (p.processFacts !== 'NOT_OBSERVED' || p.humanFacts !== 'NOT_OBSERVED' || p.grantFacts !== 'NOT_OBSERVED') {
    fail('PROCESS_SOURCE_SCOPE_DENIED');
  }
  if (p.readbackRef !== p.action.taskId) fail('PROCESS_SOURCE_SCOPE_DENIED');
  if (typeof p.result?.proofRef !== 'string' || p.result.proofRef.length === 0) fail('PROCESS_SOURCE_SCOPE_DENIED');
  if (!headers || typeof headers !== 'object') fail('PROCESS_CURRENT_SCOPE_DENIED');
  return event;
}

// Consume one pinned PAN preview through the KS entry. `input` must be the
// host's trusted, current authorization material: an already-created pinned
// projection, the reader it was created with, the owner sequence to read,
// and the current source headers. Nothing here trusts a caller-supplied
// event, digest, scope or source identity: every value returned comes from
// the pinned producer and is re-bound above.
export async function consumePinnedKs321PreviewV1(input) {
  return consume(input, 'v1');
}
export async function consumePinnedKs321PreviewV2(input) {
  return consume(input, 'v2');
}

async function consume(input, version) {
  assertExactKeys(input, ['projection', 'reader', 'ownerSequence', 'headers', 'optIn'], 'PROCESS_KS321_OWNER_UNAVAILABLE');
  if (input.optIn !== true || !Number.isSafeInteger(input.ownerSequence) || input.ownerSequence < 1) {
    fail('PROCESS_KS321_OWNER_UNAVAILABLE');
  }
  if (!input.headers || typeof input.headers !== 'object') fail('PROCESS_CURRENT_SCOPE_DENIED');
  const pan = await loadPinnedProjection(version);
  const open = () => pan[VERSIONS[version].open]({
    optIn: true, projection: input.projection, reader: input.reader, ownerSequence: input.ownerSequence,
  });
  const first = await open();
  if (typeof first?.import !== 'function' || typeof first?.read !== 'function') fail('PROCESS_KS321_OWNER_UNAVAILABLE');
  const ack = first.import(input.headers);
  if (!ack || ack.status !== 'IMPORTED' || ack.count !== 1) fail('PROCESS_SOURCE_SCOPE_DENIED');
  // Reopen through a fresh producer handle and read back with the current
  // headers; a stale, foreign or revoked authorization denies inside the
  // pinned producer, and the returned event is re-bound by KS above.
  const second = await open();
  const event = assertBoundEvent(second.read(input.headers), input.headers);
  const result = { version, ack, event };
  if (version === 'v2') {
    if (typeof second.metrics !== 'function') fail('PROCESS_KS321_OWNER_UNAVAILABLE');
    result.metrics = second.metrics(input.headers);
  }
  return result;
}
