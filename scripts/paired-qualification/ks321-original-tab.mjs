import {pairedCase} from './case-lifetime.mjs';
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

test('Original PAN tab confirms the selected preview to one KS session; revocation blocks same-tab readback',async t=>{
 const life=pairedCase(t,'original');
 assert.equal(typeof host.createH02PairedPreviewIngressV1,'function','missing paired protected ingress');
 const {nativeViewBrowserFixture546,openNativeViewTools546}=await import('../../dependencies/pan-ks321-33d1ff8afbbfa91565e1cb237c072277f343a55e/tests/pan546/browser-fixture.mjs');
 const f=await nativeViewBrowserFixture546({surfaces:true,subjectId:'synthetic:erv-reviewer',pairedPreview:true});life.own('PAN fixture',()=>f.close());
 const root=mkdtempSync(join(tmpdir(),'ks321-https-'));life.own('session root',()=>rmSync(root,{recursive:true,force:true}));
 const keyPath=join(root,'tls.key'),certPath=join(root,'tls.crt'),stateRoot=join(root,'sessions');mkdirSync(stateRoot,{mode:0o700});
 const caPath=certificates(root,keyPath,certPath);
 const reserve=net.createServer();await new Promise(r=>reserve.listen(0,'127.0.0.1',r));const port=reserve.address().port;await new Promise(r=>reserve.close(r));const origin=`https://127.0.0.1:${port}`;
 const routeBinding={schemaVersion:'pansphaira.hosted-origin-session/protected-route-binding/v1',componentId:'kaleidosphere-bi-control',entrypointPath:'services/bi-control/src/server.mjs',sourceCommit:'67c611c6b523d8d8ee329a65f8a00a589de81e1e',sourceTree:'c36229b762bac232eb5cc942c9d68272076ee46c',entrypointSha256:'8b4e3bed4aec797dd4d556148c48530736fe991fa25cfaae1412c8b97319eda1',runtime:{name:'node',version:process.version.slice(1)},instanceId:'ks293-control-shape',tenantId:'tenant-a',generation:1};
 const gateway=await host.createH02PairedPreviewIngressV1({optIn:true,origin,tls:{keyPath,certPath},tenants:[{routeBinding,stateRoot,agentOrigin:'http://127.0.0.1:1'}]});
 await new Promise(r=>gateway.server.listen(port,'127.0.0.1',r));life.own('KS HTTPS listener',()=>new Promise((resolve,reject)=>gateway.server.close(err=>err?reject(err):resolve())));
 t.mock.timers.enable({apis:['Date'],now:Date.now()});
 const principal={subjectId:'synthetic-network-reader',role:'reader',expiresAtMs:Date.now()+2000};
 const {issued,invitation,path}=gateway.invitePreviewReceiver('tenant-a',principal),foreign=gateway.issueOwnerSession('tenant-a',principal);
 const db=join(root,'.pki','nssdb');mkdirSync(db,{recursive:true});
 const certutil=process.env.KS321_CERTUTIL;execFileSync(certutil,['-N','--empty-password','-d','sql:'+db]);execFileSync(certutil,['-A','-d','sql:'+db,'-n','owned test root','-t','C,,','-i',caPath]);
 const {chromium}=await import(process.env.KS321_PLAYWRIGHT);const browser=await chromium.launch({executablePath:process.env.KS321_BROWSER,env:{...process.env,HOME:root}});life.own('KS browser',()=>browser.close());
 async function open(session){const ctx=await browser.newContext();await ctx.addCookies([{name:'__Host-ks293-session',value:session.cookieHeader.split('=')[1],url:origin,secure:true,httpOnly:true,sameSite:'Strict'},{name:'__Host-ks293-csrf',value:session.csrf,url:origin,secure:true,sameSite:'Strict'}]);const p=await ctx.newPage();const read=p.waitForResponse(r=>r.url().endsWith('/api/process-view'),{timeout:10000});read.catch(()=>{});assert.equal((await p.goto(origin+path)).status(),200,'existing protected process-view route');await p.getByRole('heading',{name:'Vorgangsansicht',exact:true}).waitFor();return [p,(await read).status()];}
 async function refresh(p,status){const result=p.waitForResponse(r=>r.url().endsWith('/api/process-view'));await p.locator('#refresh').click();const res=await result;assert.equal(res.status(),status);await p.waitForFunction(()=>document.querySelector('#process-view').getAttribute('aria-busy')==='false');return res.text();}
 life.phase('opening process tabs');
 const [tab,initial]=await open(issued);assert.equal(initial,202);const visibleInvite=await tab.getByText(/Empfängereinladung [a-f0-9-]{36}/).innerText();const label=visibleInvite.match(/[a-f0-9-]{36}$/)[0];const [other,unbound]=await open(foreign);assert.equal(unbound,403);
 const p=f.page;await p.goto(f.tls.origin+'/t/tenant-a/workspace');await p.locator('.workspace-surfaces[data-state="SURFACE_READY"]').waitFor();await p.getByRole('button',{name:'Eingangsrechnungsprüfung — nur lesen',exact:true}).click();await openNativeViewTools546(p);await p.locator('[id="shell.module-view"][data-state="CURRENT_NATIVE_VIEW"]').waitFor();
 await p.getByLabel('Native Karte für Auftrag',{exact:true}).selectOption('native-review');await openNativeViewTools546(p);await p.getByLabel('Finaler Auftragstext',{exact:true}).fill('Mach die Karte kleiner');await p.getByRole('button',{name:'Finalen Auftrag prüfen',exact:true}).click();await p.locator('.workspace-invocations[data-state="PREVIEW_RENDERED"]').waitFor();
 const rec=p.getByRole('region',{name:'Taskverlauf'}),seq=rec.getByLabel('Aufgezeichnete Ownersequenz');const [snap]=await Promise.all([p.waitForResponse(r=>r.url().endsWith('/context-projection/snapshot')),rec.getByRole('button',{name:'LIVE laden'}).click()]);const dto=await snap.json(),state=JSON.parse(dto.snapshotBytes);const event=state.events.find(e=>e.kind==='INTENT_COMPLETED'&&e.taskId.startsWith('invocation:'));assert.ok(event);
 // Existing receipt provision only: native import under the actual producing tab, never confirm here.
 const inbox=await f.workspace.pairedExistingInbox(event.seq),source={...await snap.request().allHeaders(),'x-pan527-csrf':dto.mutationCsrf};inbox.import(source);const expected=inbox.metrics(source);f.workspace.stageExistingReceipt(event.seq,expected.eventId,invitation);
 await seq.selectOption(String(event.seq));await rec.getByRole('button',{name:'Historie lesen'}).click();await rec.getByText('HISTORIE · Sequenz '+event.seq,{exact:true}).waitFor();await rec.getByText('Aufgezeichnete Schritte',{exact:true}).click();await rec.getByRole('button',{name:'KS-Empfängersitzung für diesen Beleg prüfen'}).click();await rec.getByText('Beleg '+expected.eventId+' · Empfängereinladung '+label,{exact:true}).waitFor();await refresh(tab,202);await rec.getByRole('button',{name:'Genau diesen Beleg für diese KS-Sitzung bestätigen'}).click();await rec.getByText('Ausgewählten Beleg bestätigt.',{exact:true}).waitFor();
 life.phase('reading confirmed receipt');
 const live=await refresh(tab,200);assert.deepEqual(JSON.parse(live),expected);assert.ok((await tab.locator('#content').innerText()).includes(expected.eventId));assert.ok(!(await refresh(other,403)).includes(expected.eventId));
 t.diagnostic('Invited process tab: 202 then exact owner result 200; independent same-subject session: 403.');
 await Promise.all([p.waitForResponse(r=>r.url().endsWith('/context-projection/revoke')&&r.status()===200),p.getByRole('button',{name:'Kontextprojektion entziehen',exact:true}).click()]);assert.ok(!(await refresh(tab,403)).includes(expected.eventId));assert.equal(await tab.locator('#content').textContent(),'');assert.equal(await tab.locator('#process-view').getAttribute('data-state'),'ERROR');assert.equal(await tab.locator('#content').isHidden(),true);
 t.diagnostic('Same open process tab: 403 after PAN revocation, no receipt or retained content.');
});
