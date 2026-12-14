// Run explicitly in the paired installation; no downloaded or mocked authority.
import {pairedCase} from './case-lifetime.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,chmodSync} from 'node:fs';
import {browserView,certificates} from './browser-preview.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import net from 'node:net';
import https from 'node:https';
import * as host from '../../services/bi-control/src/hosting/paired-preview-ingress.mjs';

test('protected process tab reads only its source-confirmed receiver over verified HTTPS',async t=>{
 const life=pairedCase(t,'protected');
 assert.equal(typeof host.createH02PairedPreviewIngressV1,'function','missing paired protected ingress');
 const {fixture}=await import('../../dependencies/pan-ks321-33d1ff8afbbfa91565e1cb237c072277f343a55e/tests/pan607/native-fixture.mjs');
 const pan=await import('../../dependencies/pan-ks321-33d1ff8afbbfa91565e1cb237c072277f343a55e/src/pan548/native-context-projection-v2.mjs');
 const x=await fixture(pan.createNativeWorkspaceContextProjectionV1); life.own('PAN fixture',()=>x.close());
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
 const request=(session,post=false,route='process-view')=>new Promise((resolve,reject)=>{const req=https.request(origin+'/t/tenant-a/'+(post?'api/':'')+route,{method:post?'POST':'GET',ca:readFileSync(caPath),headers:{cookie:session.cookieHeader,...(post?{origin,'content-type':'application/json','x-pan527-csrf':session.csrf}:{})}},res=>{let body='';res.on('data',c=>body+=c);res.on('end',()=>resolve([res.statusCode,body]));});req.on('error',reject);req.end(post?'{}':undefined);});
 const removed=await Promise.all([request(issued,false,'confirmed-preview'),request(issued,true,'confirmed-preview')]);
 assert.deepEqual(removed.map(([status])=>status),[404,404]);
 for(const [,body] of removed)assert.equal(JSON.parse(body).code,'H02_PRODUCT_ROUTE_DENIED');
 assert.equal(path,'/t/tenant-a/process-view');
 const [pageStatus,page]=await request(issued);assert.equal(pageStatus,200);assert.match(page,/api\/process-view/);
 const view=process.env.KS321_BROWSER?await browserView(life,root,origin,caPath):null;
 life.phase('opening process tabs');
 const a=view&&await view(issued),b=view&&await view(foreign);
 if(view){assert.match(await b(403),/Lesen nicht erlaubt/);assert.match(await a(202),/ausstehend/);}
 assert.equal((await request(foreign,true))[0],403);assert.equal((await request(issued,true))[0],202);
 const r=x.preview(),ownerSequence=x.snapshot().events.find(e=>e.taskId===r.invocationId&&e.kind==='INTENT_COMPLETED').seq;
 const opts={optIn:true,projection:x.projection,reader:x.f.reader,ownerSequence};const inbox=await pan.openNativeKs321PreviewV2(opts);const source=x.tab.headers;inbox.import(source);const expected=inbox.metrics(source);
 const selection={...opts,eventId:expected.eventId,sessions:x.f.sessions,contextSelection:x.f.context};
 const {confirmKs321SourceInvitationV1:confirm}=await import('../../dependencies/pan-ks321-33d1ff8afbbfa91565e1cb237c072277f343a55e/src/pan548/ks321-receiver-owner-v1.mjs');await confirm(invitation,selection,source);
 const [status,body]=await request(issued,true);assert.equal(status,200);assert.deepEqual(JSON.parse(body),expected);assert.equal(expected.confirmedResults,1);
 assert.equal((await request(foreign,true))[0],403);
 if(view){assert.ok((await a(200)).includes(expected.eventId));assert.match(await b(403),/Lesen nicht erlaubt/);}
 t.mock.timers.tick(2000);assert.equal((await request(issued,true))[0],401);if(view)assert.match(await a(401),/Lesen nicht erlaubt/);
 // Source is still live. Require a second explicit invitation AND source confirmation.
 const next=gateway.invitePreviewReceiver('tenant-a',{...principal,expiresAtMs:Date.now()+60000});
 const c=view&&await view(next.issued);assert.equal((await request(next.issued,true))[0],202);
 await confirm(next.invitation,selection,source);assert.deepEqual(JSON.parse((await request(next.issued,true))[1]),expected);
 if(view)assert.ok((await c(200)).includes(expected.eventId));
 x.projection.revoke(source,{schemaVersion:'pansphaira.workspace-context-projection/privacy-revoke/v1'});const revoked=await request(next.issued,true);assert.equal(revoked[0],403);assert.ok(!revoked[1].includes(expected.eventId));
 if(view)assert.match(await c(403),/Lesen nicht erlaubt/);
});
