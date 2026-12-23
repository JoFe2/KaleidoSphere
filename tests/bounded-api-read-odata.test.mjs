import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomBytes} from 'node:crypto';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {runAnalyzeProfile} from '../services/bi-control/src/db-analyzer/workflow.mjs';

const SNAPSHOT = 'odata-revision-one';
const ROWS = Object.freeze([
  {id: 'one', category: 'A', quantity: 2},
  {id: 'two', category: null, quantity: 0},
  {id: 'three', category: 'B', quantity: 4},
  {id: 'four', category: 'A', quantity: null},
]);
const jsonReply = (res, value, {status = 200, etag = `"${SNAPSHOT}"`} = {}) => {
  res.writeHead(status, {'content-type': 'application/json; charset=utf-8', etag});
  res.end(JSON.stringify(value));
};
async function odataFixture(t, {reply, editProfile = (profile) => profile} = {}) {
  const secret = randomBytes(32).toString('hex');
  const secretEnv = `KS289_LOCAL_FIXTURE_${randomBytes(8).toString('hex').toUpperCase()}`;
  process.env[secretEnv] = secret;
  const observations = [];
  const root = await mkdtemp(path.join(process.env.TMPDIR ?? os.tmpdir(), 'ks289-odata-fixture-'));
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const observed = {receivedAtMs: performance.now(), method: req.method, path: url.pathname, authorized: req.headers.authorization === `Bearer ${secret}`, ifMatch: req.headers['if-match'] ?? null,
      select: url.searchParams.get('$select'), count: url.searchParams.get('$count'), skiptoken: url.searchParams.get('$skiptoken')};
    observations.push(observed);
    if (!observed.authorized || req.method !== 'GET' || url.pathname !== '/k07/v1/records') return jsonReply(res, {error: 'DENIED'}, {status: 403});
    if (reply) return reply({req, res, url, observed, observations, secret});
    const origin = `http://127.0.0.1:${server.address().port}`;
    const page = (items, next) => ({'@odata.context': `${origin}/$metadata#Records`, '@odata.count': 4, value: items, ...(next ? {'@odata.nextLink': next} : {})});
    if (observed.skiptoken === null) jsonReply(res, page(ROWS.slice(0, 2), `${origin}/k07/v1/records?$select=id,category,quantity&$count=true&$skiptoken=page-2`));
    else if (observed.skiptoken === 'page-2') jsonReply(res, page([ROWS[1], ROWS[2]], `${origin}/k07/v1/records?$select=id,category,quantity&$count=true&$skiptoken=page-3`));
    else if (observed.skiptoken === 'page-3') jsonReply(res, page([ROWS[3]]));
    else return jsonReply(res, {error: 'bad skiptoken'}, {status: 400});
  });
  await new Promise((resolve, reject) => {server.once('error', reject); server.listen(0, '127.0.0.1', resolve);});
  t.after(async () => {server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); delete process.env[secretEnv]; delete process.env[`${secretEnv}_ORIGIN`]; await rm(root, {recursive: true, force: true});});
  const origin = `http://127.0.0.1:${server.address().port}`;
  process.env[`${secretEnv}_ORIGIN`] = origin;
  const profile = editProfile({schemaVersion: 'kaleidosphere.api/bounded-read-profile/v1', profileId: 'ks289-odata-local-fixture', mode: 'LOCAL_SYNTHETIC_FIXTURE',
    source: {kind: 'k07-owned-rest-fixture-v1', origin, secretEnv},
    scope: {endpoint: '/k07/v1/records', fields: ['id', 'category', 'quantity'], dialect: 'odata-v4'},
    policy: {maxPages: 8, maxObjects: 16, maxPageBytes: 4096, requestTimeoutMs: 500, totalTimeoutMs: 5000, minRequestIntervalMs: 0}});
  const profileFile = path.join(root, 'profile.json');
  await writeFile(profileFile, JSON.stringify(profile), {mode: 0o600});
  return {profile, profileFile, observations, secret, secretEnv, origin};
}

test('K07 OData actual product workflow follows @odata.nextLink, deduplicates and binds ETag/count', async (t) => {
  const fixture = await odataFixture(t);
  const evidence = await runAnalyzeProfile(fixture.profileFile);
  assert.equal(evidence.state, 'COMPLETE');
  assert.equal(evidence.complete, true);
  assert.equal(evidence.scope.dialect, 'odata-v4');
  assert.equal(evidence.scope.pagination, 'odata-nextlink');
  assert.deepEqual(evidence.facts, {objectCount: 4, duplicateCount: 1, nonNullFieldCounts: {id: 4, category: 3, quantity: 3}});
  assert.equal(evidence.coverage.pagesRead, 3);
  assert.equal(evidence.coverage.terminalObserved, true);
  assert.equal(evidence.coverage.declaredTotalCount, 4);
  assert.equal(fixture.observations.length, 3);
  assert.deepEqual(fixture.observations.map((entry) => entry.skiptoken), [null, 'page-2', 'page-3']);
  assert.deepEqual(fixture.observations.map((entry) => entry.ifMatch), [null, `"${SNAPSHOT}"`, `"${SNAPSHOT}"`]);
  assert.ok(fixture.observations.every((entry) => entry.method === 'GET' && entry.authorized && entry.select === 'id,category,quantity' && entry.count === 'true'));
  const serialized = JSON.stringify(evidence);
  for (const excluded of [fixture.secret, fixture.secretEnv, 'Bearer ', ...ROWS.map((row) => row.id)]) assert.equal(serialized.includes(excluded), false);
});

test('K07 OData nextLink to a foreign host is denied and the foreign server receives nothing', async (t) => {
  let foreignRequests = 0;
  const foreign = http.createServer((_req, res) => {foreignRequests += 1; res.end('foreign');});
  await new Promise((resolve) => foreign.listen(0, '127.0.0.1', resolve));
  t.after(async () => {foreign.closeAllConnections(); await new Promise((resolve) => foreign.close(resolve));});
  const fixture = await odataFixture(t, {reply: ({res}) => jsonReply(res, {'@odata.context': `${fixtureOrigin(res)}/$metadata#Records`, '@odata.count': 4, value: ROWS.slice(0, 2), '@odata.nextLink': `http://localhost:${foreign.address().port}/k07/v1/records?$skiptoken=x`})});
  function fixtureOrigin() { return fixture.origin; }
  const result = await runAnalyzeProfile(fixture.profileFile);
  assert.equal(result.state, 'INCOMPLETE');
  assert.equal(result.reasonCode, 'K07_REDIRECT_DENIED');
  assert.equal(result.complete, false);
  assert.equal(foreignRequests, 0);
  assert.equal(fixture.observations.length, 1);
});

test('K07 OData nextLink carrying a caller filter or expanded $select is denied as response expansion', async (t) => {
  for (const nextLink of [`/k07/v1/records?$skiptoken=p2&$filter=quantity%20gt%200`, `/k07/v1/records?$skiptoken=p2&$select=id,category,quantity,secret`]) {
    const fixture = await odataFixture(t, {reply: ({res, observed}) => jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 4, value: ROWS.slice(0, 2), '@odata.nextLink': nextLink})});
    await assert.rejects(runAnalyzeProfile(fixture.profileFile), {code: 'K07_RESPONSE_DENIED'});
    assert.equal(fixture.observations.length, 1);
  }
});

test('K07 OData repeated nextLink stops as a pagination loop, never as an end', async (t) => {
  const fixture = await odataFixture(t, {reply: ({res, observed}) => jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 4, value: ROWS.slice(0, 2),
    '@odata.nextLink': observed.skiptoken === null ? `${fixture.origin}/k07/v1/records?$select=id,category,quantity&$count=true&$skiptoken=p2` : `${fixture.origin}/k07/v1/records?$select=id,category,quantity&$count=true&$skiptoken=p2`})});
  const result = await runAnalyzeProfile(fixture.profileFile);
  assert.equal(result.state, 'INCOMPLETE');
  assert.equal(result.reasonCode, 'K07_PAGINATION_LOOP');
  assert.equal(result.complete, false);
  assert.equal(result.coverage.terminalObserved, false);
  assert.equal(fixture.observations.length, 2);
});

test('K07 OData @odata.count drift across pages is rejected as snapshot change', async (t) => {
  const fixture = await odataFixture(t, {reply: ({res, observed}) => jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': observed.skiptoken === null ? 4 : 5, value: ROWS.slice(0, 2),
    '@odata.nextLink': `${fixture.origin}/k07/v1/records?$select=id,category,quantity&$count=true&$skiptoken=p2`})});
  await assert.rejects(runAnalyzeProfile(fixture.profileFile), {code: 'K07_SNAPSHOT_CHANGED'});
  assert.equal(fixture.observations.length, 2);
});

test('K07 OData page without @odata.count or with a foreign @odata.context is denied', async (t) => {
  const fixture = await odataFixture(t, {reply: ({res}) => jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, value: ROWS.slice(0, 2)})});
  await assert.rejects(runAnalyzeProfile(fixture.profileFile), {code: 'K07_RESPONSE_DENIED'});
  const fixture2 = await odataFixture(t, {reply: ({res}) => jsonReply(res, {'@odata.context': 'http://evil.invalid/$metadata#Records', '@odata.count': 4, value: ROWS.slice(0, 2)})});
  await assert.rejects(runAnalyzeProfile(fixture2.profileFile), {code: 'K07_RESPONSE_DENIED'});
});

test('K07 unknown dialect is denied before any request', async (t) => {
  const fixture = await odataFixture(t, {editProfile: (profile) => ({...profile, scope: {...profile.scope, dialect: 'odata-v3'}})});
  await assert.rejects(runAnalyzeProfile(fixture.profileFile), {code: 'K07_PROFILE_DENIED'});
  assert.equal(fixture.observations.length, 0);
});

test('K07 OData ETag drift across pages is rejected as snapshot change', async (t) => {
  const fixture = await odataFixture(t, {reply: ({res, observed}) => {
    const etag = observed.skiptoken === null ? `"${SNAPSHOT}"` : '"odata-revision-two"';
    jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 4, value: ROWS.slice(0, 2),
      '@odata.nextLink': `${fixture.origin}/k07/v1/records?$select=id,category,quantity&$count=true&$skiptoken=p2`}, {etag});
  }});
  await assert.rejects(runAnalyzeProfile(fixture.profileFile), {code: 'K07_SNAPSHOT_CHANGED'});
  assert.equal(fixture.observations.length, 2);
});

test('K07 OData conflicting duplicate ID across pages is rejected', async (t) => {
  const fixture = await odataFixture(t, {reply: ({res, observed}) => {
    if (observed.skiptoken === null) jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 4, value: [ROWS[0]],
      '@odata.nextLink': `${fixture.origin}/k07/v1/records?$select=id,category,quantity&$count=true&$skiptoken=p2`});
    else jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 4, value: [{...ROWS[0], quantity: 99}]});
  }});
  await assert.rejects(runAnalyzeProfile(fixture.profileFile), {code: 'K07_DUPLICATE_CONFLICT'});
  assert.equal(fixture.observations.length, 2);
});

test('K07 OData truly empty collection is complete with declared zero', async (t) => {
  const fixture = await odataFixture(t, {reply: ({res}) => jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 0, value: []})});
  const evidence = await runAnalyzeProfile(fixture.profileFile);
  assert.equal(evidence.state, 'COMPLETE');
  assert.equal(evidence.complete, true);
  assert.deepEqual(evidence.facts, {objectCount: 0, duplicateCount: 0, nonNullFieldCounts: {id: 0, category: 0, quantity: 0}});
  assert.equal(evidence.coverage.terminalObserved, true);
  assert.equal(evidence.coverage.declaredTotalCount, 0);
  assert.equal(fixture.observations.length, 1);
});

test('K07 OData 429 on a later page is incomplete, never an end', async (t) => {
  const fixture = await odataFixture(t, {reply: ({res, observed}) => {
    if (observed.skiptoken === null) jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 4, value: ROWS.slice(0, 2),
      '@odata.nextLink': `${fixture.origin}/k07/v1/records?$select=id,category,quantity&$count=true&$skiptoken=p2`});
    else jsonReply(res, {error: 'rate'}, {status: 429});
  }});
  const result = await runAnalyzeProfile(fixture.profileFile);
  assert.equal(result.state, 'INCOMPLETE');
  assert.equal(result.reasonCode, 'K07_RATE_LIMITED');
  assert.equal(result.complete, false);
  assert.equal(result.coverage.terminalObserved, false);
  assert.equal(result.coverage.pagesRead, 1);
  assert.equal(fixture.observations.length, 2);
});

test('K07 OData 410 on a later page is incomplete as expired cursor, never an end', async (t) => {
  const fixture = await odataFixture(t, {reply: ({res, observed}) => {
    if (observed.skiptoken === null) jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 4, value: ROWS.slice(0, 2),
      '@odata.nextLink': `${fixture.origin}/k07/v1/records?$select=id,category,quantity&$count=true&$skiptoken=p2`});
    else jsonReply(res, {error: 'expired'}, {status: 410});
  }});
  const result = await runAnalyzeProfile(fixture.profileFile);
  assert.equal(result.state, 'INCOMPLETE');
  assert.equal(result.reasonCode, 'K07_CURSOR_EXPIRED');
  assert.equal(result.complete, false);
  assert.equal(result.coverage.terminalObserved, false);
  assert.equal(result.coverage.pagesRead, 1);
  assert.equal(fixture.observations.length, 2);
});

test('K07 OData 412 on a conditional later page rejects a changed snapshot, never mixes pages', async (t) => {
  const fixture = await odataFixture(t, {reply: ({res, observed}) => {
    if (observed.skiptoken === null) jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 4, value: ROWS.slice(0, 2),
      '@odata.nextLink': `${fixture.origin}/k07/v1/records?$select=id,category,quantity&$count=true&$skiptoken=p2`});
    else {
      assert.equal(observed.ifMatch, `"${SNAPSHOT}"`);
      jsonReply(res, {error: 'precondition'}, {status: 412});
    }
  }});
  await assert.rejects(runAnalyzeProfile(fixture.profileFile), {code: 'K07_SNAPSHOT_CHANGED'});
  assert.equal(fixture.observations.length, 2);
});

test('K07 OData timeout on a later page is incomplete, never an end', async (t) => {
  const fixture = await odataFixture(t, {reply: ({res, observed}) => {
    if (observed.skiptoken === null) jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 4, value: ROWS.slice(0, 2),
      '@odata.nextLink': `${fixture.origin}/k07/v1/records?$select=id,category,quantity&$count=true&$skiptoken=p2`});
    // Later page never answers: the executor's own request timeout must fire.
  }});
  const result = await runAnalyzeProfile(fixture.profileFile);
  assert.equal(result.state, 'INCOMPLETE');
  assert.equal(result.reasonCode, 'K07_TIMEOUT');
  assert.equal(result.complete, false);
  assert.equal(fixture.observations.length, 2);
});

test('K07 OData nextLink missing $select or $count is denied, never followed', async (t) => {
  for (const nextLink of [
    `/k07/v1/records?$count=true&$skiptoken=p2`,
    `/k07/v1/records?$select=id,category,quantity&$skiptoken=p2`,
    `/k07/v1/records?$select=id,category,quantity&$count=false&$skiptoken=p2`,
    `/k07/v1/records?$select=id,category,quantity&$count=true`,
  ]) {
    const fixture = await odataFixture(t, {reply: ({res}) => jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 4, value: ROWS.slice(0, 2), '@odata.nextLink': nextLink})});
    await assert.rejects(runAnalyzeProfile(fixture.profileFile), {code: 'K07_RESPONSE_DENIED'});
    assert.equal(fixture.observations.length, 1);
  }
});

test('K07 OData nextLink loop under reordered query parameters is detected', async (t) => {
  const fixture = await odataFixture(t, {reply: ({res, observed}) => jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 4, value: ROWS.slice(0, 2),
    '@odata.nextLink': observed.skiptoken === null
      ? `${fixture.origin}/k07/v1/records?$select=id,category,quantity&$count=true&$skiptoken=p2`
      : `${fixture.origin}/k07/v1/records?$skiptoken=p2&$count=true&$select=id,category,quantity`})});
  const result = await runAnalyzeProfile(fixture.profileFile);
  assert.equal(result.state, 'INCOMPLETE');
  assert.equal(result.reasonCode, 'K07_PAGINATION_LOOP');
  assert.equal(fixture.observations.length, 2);
});

test('K07 OData nextLink without, with empty, or with duplicate $skiptoken is denied', async (t) => {
  for (const nextLink of [`/k07/v1/records?$count=true`, `/k07/v1/records?$skiptoken=`, `/k07/v1/records?$skiptoken=p2&$skiptoken=p3`]) {
    const fixture = await odataFixture(t, {reply: ({res}) => jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 4, value: ROWS.slice(0, 2), '@odata.nextLink': nextLink})});
    await assert.rejects(runAnalyzeProfile(fixture.profileFile), {code: 'K07_RESPONSE_DENIED'});
    assert.equal(fixture.observations.length, 1);
  }
});

test('K07 OData weak ETag is denied before snapshot binding', async (t) => {
  const fixture = await odataFixture(t, {reply: ({res}) => jsonReply(res, {'@odata.context': `${fixture.origin}/$metadata#Records`, '@odata.count': 4, value: []}, {etag: `W/"${SNAPSHOT}"`})});
  await assert.rejects(runAnalyzeProfile(fixture.profileFile), {code: 'K07_RESPONSE_DENIED'});
  assert.equal(fixture.observations.length, 1);
});
