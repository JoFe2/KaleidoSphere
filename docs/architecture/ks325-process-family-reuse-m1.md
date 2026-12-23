# KS325 M1 — second synthetic process family on the existing chain

`services/bi-control/src/assistant-foundation/process-family-reuse.mjs`
adds a second synthetic process family (maintenance work orders) on top of
the KS323 chain. Only the observation mapping differs from the first
(workspace) family:

- `mapWorkspaceObservation`: existing `taskId`/`stepId`/`phase` shape.
- `mapMaintenanceObservation`: `workOrderId`/`workStep`/`state` mapped to
  the same closed payload shape — `SUBMITTED→PROPOSED`, `QUEUED→PENDING`
  (waiting), `COMPLETED→RESULT_CONFIRMED`, `REWORK_REQUIRED→UNKNOWN`.
  Unknown states, extra keys, `attempt` outside 0/1, non-positive revisions
  or negative/non-integer times are denied (`KS325_MAPPING_DENIED`).

Both families then use the same owner import
(`InMemoryEvidenceStore.append`/`importBytes`) and the same calculator:
`processMetrics` was extracted verbatim into
`process-metrics.mjs` and is imported by both `agent-process-inbox-v1.mjs`
and `agent-process-inbox-v2.mjs`. No second pipeline, engine, contract,
registry or cache was added.

## Predeclared wait/rework finding

`buildWaitReworkFinding(metrics)` is descriptive only. A candidate requires
a complete committed prefix, at least two `OBSERVED_SOURCE_SPAN` spans, at
least one UNKNOWN outcome, and at least one span above the predeclared
target of 1000 ms. Below that threshold it returns
`INSUFFICIENT_EVIDENCE` with `candidate: null` — never a zero, never a
collapsed UNKNOWN.

The candidate (`state: CANDIDATE`) binds the actual numbers (span values,
min/max, confirmed/UNKNOWN counts), the metrics `inputStateDigest`, span
and UNKNOWN-outcome event IDs, and the UNKNOWN spans as counterevidence.
`authority` is authority-free (no promote/mutate/execute/publish, no
capabilities, no effects) and `nonclaims` record that spans are not
execution latency, wall clock or human handling time, and that no
grant/policy/booking/payment/business effect follows.
`verifyWaitReworkCandidate` recomputes the candidate from the supplied
metrics and denies any forged number/source or activating authority field.
Metrics not matching the calculator's exact field shapes (missing/non-array
`sources`, non-integer span values, etc.) are denied
(`KS325_FINDING_DENIED` / `KS325_CANDIDATE_DENIED`), never crashed on or
silently downgraded. `validateMetricsShape` also cross-checks count/source
consistency against the calculator's construction: each count's `sources`
length equals the count (and is empty for a `null`/UNKNOWN value), no count
exceeds the span evidence (confirmed outcomes are exactly the OBSERVED spans
plus UNKNOWN spans with a calculator endpoint reason, UNKNOWN outcomes
exactly match the UNKNOWN-status `OUTCOME_UNKNOWN` spans), each count source
is bound to the span that produced it (exactly one per eligible span, and
for an OBSERVED span the end event `sources[1]`, never a start event or an
id no span evidences), every span/source
list is non-empty and duplicate-free, and status/reason are bound as the
calculator binds them: OBSERVED spans carry `reason: null` and exactly two
source ids, UNKNOWN spans carry a reason, span sources and action keys are
globally unique across spans, and `input.status` is derived from
`throughSequence >= requiredThroughSequence` (a `COMMITTED_PREFIX` past the
required sequence, or the inverse lie, is denied). In addition, the exact
calculator shape is enforced, not merely the fields present: OBSERVED spans
must name `startEventId`/`endEventId` as `sources[0]`/`sources[1]` with
`value === sourceEndTimeMs - sourceStartTimeMs` (a span value not equal to
its own endpoints' difference, or an omitted endpoint/time field, is
denied); span, count and `actionDurations` `inputStateDigest` must all equal
`input.inputStateDigest`; count formula/unit/status and the
`actionDurations` formula/unit/endpoint semantics must be the calculator's,
with count status derived from prefix completeness; every span, count and
exclusion source must be an `input.eventIds` member, and
`actionDurations.exclusions` must be exactly the UNKNOWN spans. A form-valid
but internally inconsistent hand-built metric set therefore yields no
candidate and no `VERIFIED`.

## Synthetic acceptance

`tests/ks325-process-family-reuse.test.mjs` (synthetic data only): two
confirmed work orders (450 ms and 1250 ms spans) plus one rework UNKNOWN
yield a verifying candidate; the first family yields a span through the
same chain; insufficient evidence yields no candidate; forged or
activating candidates are denied. Two spans (400/800 ms) plus an UNKNOWN
but none above the 1000 ms target likewise yield no candidate
(`NO_SPAN_EXCEEDS_TARGET`). A span of exactly 1000 ms likewise does not
exceed the target. Calculation never appends to the owner.

## Limits / external

No PAN runtime, remote source, clock attestation, human/grant facts or
production data are claimed. The mapped PREVIEW envelope is a calculator
transport shape, not a PAN preview/document claim. Later expansion to more
process families is out of scope for M1.

## Correction after review RETURN (M1-3)

`actionKeyDigest` is now recomputed per span as
`sha256(canonicalJson({binding, taskId, stepId}))` over `input.binding`
(process-metrics.mjs:34) instead of being format-checked only; a
transplanted `taskId`/`stepId`/`binding` is denied. `inputStateDigest`
cannot be recomputed from metrics alone (its input is the event list,
process-metrics.mjs:14) and remains bound by cross-field equality only —
this limit is stated, not hidden. Count exclusions are now derived
exactly from the spans (process-metrics.mjs:64-72): every non-included
span needs its one primary exclusion with the calculator's reason and
full group sources, included spans at most one `NON_CURRENT...` entry;
emptying either count's exclusions is denied.

## Correction after second review RETURN (M1-3, count/NON_CURRENT partition)

For an included UNKNOWN span, the count source and the `NON_CURRENT...`
exclusion partition the span's full group exactly (process-metrics.mjs:68,
70-71): the count cites the group's last usable event, the exclusion cites
every other group event in order. A count forged onto a non-last event, or
an exclusion citing the counted event, omitting a non-counted one, or
citing the whole group, is denied (`KS325_FINDING_DENIED` /
`KS325_CANDIDATE_DENIED`); a single-event group takes no such entry.
## Correction after third review RETURN (SUBMITTED pre-endpoint observation)

An OBSERVED span retains only `[start, end]`; pre-endpoint observations
(e.g. `SUBMITTED→PROPOSED` before `QUEUED→PENDING`) appear only in the
count exclusions. The validator therefore reconstructs each span's full
group as `span.sources ∪ exclusion sources of both counts`, in
`input.eventIds` order, requires the full groups to partition
`input.eventIds` exactly, and checks the count source /
`NON_CURRENT...` exclusion as an exact partition of that full group
(and the non-included primary exclusion against the full group). This
generalises over any number/order of pre-endpoint observations; the
earlier `[start, end]`-only subset check denied genuine calculator
output with `SUBMITTED→QUEUED→COMPLETED` (confirmed=2, unknown=1,
spans 450/1250 ms). Residual limit, stated not hidden: re-attributing a
pre-endpoint event between two spans while keeping both exclusions
consistent is not distinguishable from metrics alone, as with
`inputStateDigest` above. The finding is exposed read-only by the
existing `readProcessViewV1` (`finding` field, same owner metrics,
authority-free, no effect); the `UNAVAILABLE` multi-correlation path
still carries no finding/metrics.

## Correction after fourth review RETURN (M1-3, calculator order / exact top level)

`validateMetricsShape` now also binds the calculator's emission order, not
just per-span membership: `actionDurations.values` must follow first
appearance of each full group in `input.eventIds`, and each count's
`sources`/`exclusions` must be exactly the sequences the calculator
appends in group order (process-metrics.mjs:22-32, 64-71). Swapping the
two OBSERVED spans (spanValues `[1250, 450]`) or reversing count sources
or count/actionDurations exclusions is denied
(`KS325_FINDING_DENIED` / `KS325_CANDIDATE_DENIED`) instead of rebuilding
a candidate in a non-calculator order. The metrics top level must be
exactly `{schemaVersion, input, confirmedResults, unknownOutcomes,
actionDurations, nonclaims}`: extra keys such as `approved` or `grantId`
are denied. Genuine `processMetrics()` output is unchanged and still
verifies.
