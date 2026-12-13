import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,chmodSync} from 'node:fs';
import {certificates} from './browser-preview.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import net from 'node:net';
import https from 'node:https';
import * as host from '../../services/bi-control/src/hosting/paired-preview-ingress.mjs';

test('existing process tab consumes only the confirmed receipt; same-tab refresh removes revoked data',async t=>{
 assert.equal(typeof host.createH02PairedPreviewIngressV1,'function','missing paired protected ingress');
 const {fixture}=await import('../../dependencies/pan-ks321-33d1ff8afbbfa91565e1cb237c072277f343a55e/tests/pan607/native-fixture.mjs');
 const pan=await import('../../dependencies/pan-ks321-33d1ff8afbbfa91565e1cb237c072277f343a55e/src/pan548/native-context-projection-v2.mjs');
 const x=await fixture(pan.createNativeWorkspaceContextProjectionV1); t.after(()=>x.close());
 const root=mkdtempSync(join(tmpdir(),'ks321-https-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const keyPath=join(root,'tls.key'),certPath=join(root,'tls.crt'),stateRoot=join(root,'sessions');mkdirSync(stateRoot,{mode:0o700});
 const caPath=certificates(root,keyPath,certPath);
 const reserve=net.createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const port=reserve.address().port;await new Promise(r=>reserve.close(r));const origin=`https://127.0.0.1:${port}`;
 const routeBinding={schemaVersion:'pansphaira.hosted-origin-session/protected-route-binding/v1',componentId:'kaleidosphere-bi-control',entrypointPath:'services/bi-control/src/server.mjs',sourceCommit:'67c611c6b523d8d8ee329a65f8a00a589de81e1e',sourceTree:'c36229b762bac232eb5cc942c9d68272076ee46c',entrypointSha256:'8b4e3bed4aec797dd4d556148c48530736fe991fa25cfaae1412c8b97319eda1',runtime:{name:'node',version:process.version.slice(1)},instanceId:'ks293-control-shape',tenantId:'tenant-a',generation:1};
 const gateway=await host.createH02PairedPreviewIngressV1({optIn:true,origin,tls:{keyPath,certPath},tenants:[{routeBinding,stateRoot,agentOrigin:'http://127.0.0.1:1'}]});
 await new Promise(r=>gateway.server.listen(port,'127.0.0.1',r));t.after(()=>new Promise(r=>gateway.server.close(r)));
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 const principal={subjectId:'synthetic-network-reader',role:'reader',expiresAtMs:Date.now()+2000};
 const {issued,invitation,path}=gateway.invitePreviewReceiver('tenant-a',principal),foreign=gateway.issueOwnerSession('tenant-a',principal);
 const db=join(root,'.pki','nssdb');mkdirSync(db,{recursive:true});
 const certutil=process.env.KS321_CERTUTIL;execFileSync(certutil,['-N','--empty-password','-d','sql:'+db]);execFileSync(certutil,['-A','-d','sql:'+db,'-n','owned test root','-t','C,,','-i',caPath]);
 const {chromium}=await import(process.env.KS321_PLAYWRIGHT);const browser=await chromium.launch({executablePath:process.env.KS321_BROWSER,env:{...process.env,HOME:root}});t.after(()=>browser.close());
 async function open(session){const ctx=await browser.newContext();await ctx.addCookies([{name:'__Host-ks293-session',value:session.cookieHeader.split('=')[1],url:origin,secure:true,httpOnly:true,sameSite:'Strict'},{name:'__Host-ks293-csrf',value:session.csrf,url:origin,secure:true,sameSite:'Strict'}]);const p=await ctx.newPage();const read=p.waitForResponse(r=>r.url().endsWith('/api/process-view'),{timeout:10000});read.catch(()=>{});assert.equal((await p.goto(origin+path)).status(),200,'existing protected process-view route');await p.getByRole('heading',{name:'Vorgangsansicht',exact:true}).waitFor();return [p,(await read).status()];}
 async function refresh(p,status){const result=p.waitForResponse(r=>r.url().endsWith('/api/process-view'));await p.locator('#refresh').click();const res=await result;assert.equal(res.status(),status);await p.waitForFunction(()=>document.querySelector('#process-view').getAttribute('aria-busy')==='false');return res.text();}
 const [tab,initial]=await open(issued);assert.equal(initial,202);const [other,unbound]=await open(foreign);assert.equal(unbound,403);
 const r=x.preview(),ownerSequence=x.snapshot().events.find(e=>e.taskId===r.invocationId&&e.kind==='INTENT_COMPLETED').seq;
 const opts={optIn:true,projection:x.projection,reader:x.f.reader,ownerSequence};const inbox=await pan.openNativeKs321PreviewV2(opts);const source=x.tab.headers;inbox.import(source);const expected=inbox.metrics(source);
 const selection={...opts,eventId:expected.eventId,sessions:x.f.sessions,contextSelection:x.f.context};
 const {sourceConfirmationV1}=await import('../../dependencies/pan-ks321-33d1ff8afbbfa91565e1cb237c072277f343a55e/src/pan548/ks321-source-confirmation-v1.mjs');
 const staged=sourceConfirmationV1(selection,invitation),display=await staged.describe(source);
 await assert.rejects(staged.describe(x.f.tab(source).headers));
 await assert.rejects(staged.confirm(source,{...display,invitationId:'not-the-displayed-invitation'}));
 assert.equal((await refresh(tab,202)).includes(expected.eventId),false);
 assert.equal((await staged.confirm(source,display)).eventId,expected.eventId);
 await assert.rejects(staged.confirm(source,display));
 const live=await refresh(tab,200);assert.deepEqual(JSON.parse(live),expected);assert.ok((await tab.locator('#content').innerText()).includes(expected.eventId));assert.ok(!(await refresh(other,403)).includes(expected.eventId));
 t.diagnostic('Invited process tab: 202 then exact owner result 200; independent same-subject session: 403.');
 x.projection.revoke(source,{schemaVersion:'pansphaira.workspace-context-projection/privacy-revoke/v1'});assert.ok(!(await refresh(tab,403)).includes(expected.eventId));assert.equal(await tab.locator('#content').textContent(),'');assert.equal(await tab.locator('#process-view').getAttribute('data-state'),'ERROR');assert.equal(await tab.locator('#content').isHidden(),true);
 t.diagnostic('Same open process tab: 403 after PAN revocation, no receipt or retained content.');
});
