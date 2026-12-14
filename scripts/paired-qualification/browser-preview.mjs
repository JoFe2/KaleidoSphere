import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync,chmodSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
export function certificates(root,keyPath,certPath){
 const caPath=join(root,'ca.crt'),caKey=join(root,'ca.key'),csr=join(root,'leaf.csr'),ext=join(root,'leaf.ext');
 const ssl=args=>execFileSync('openssl',args,{stdio:'ignore'});
 ssl(['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=KS321 test root','-addext','basicConstraints=critical,CA:TRUE','-keyout',caKey,'-out',caPath]);
 ssl(['req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=localhost','-keyout',keyPath,'-out',csr]);
 writeFileSync(ext,'basicConstraints=critical,CA:FALSE\nsubjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\n');
 ssl(['x509','-req','-in',csr,'-CA',caPath,'-CAkey',caKey,'-set_serial','1','-days','1','-extfile',ext,'-out',certPath]);chmodSync(certPath,0o600);return caPath;
}
export async function browserView(life,root,origin,caPath){
 const {chromium}=await import(process.env.KS321_PLAYWRIGHT);
 const db=join(root,'.pki','nssdb');mkdirSync(db,{recursive:true});
 execFileSync(process.env.KS321_CERTUTIL,['-N','--empty-password','-d','sql:'+db]);
 execFileSync(process.env.KS321_CERTUTIL,['-A','-d','sql:'+db,'-n','owned test root','-t','C,,','-i',caPath]);
 const browser=await chromium.launch({executablePath:process.env.KS321_BROWSER,env:{...process.env,HOME:root}});life.own('KS browser',()=>browser.close());
 return async session=>{const ctx=await browser.newContext();await ctx.addCookies([{name:'__Host-ks293-session',value:session.cookieHeader.split('=')[1],url:origin,secure:true,httpOnly:true,sameSite:'Strict'},{name:'__Host-ks293-csrf',value:session.csrf,url:origin,secure:true,sameSite:'Strict'}]);const p=await ctx.newPage();assert.equal((await p.goto(origin+'/t/tenant-a/process-view')).status(),200);
 await p.waitForFunction(()=>document.querySelector('#process-view')?.getAttribute('aria-busy')==='false');
 return async status=>{const res=p.waitForResponse(r=>r.url().endsWith('/api/process-view'));await p.getByRole('button').click();assert.equal((await res).status(),status);await p.waitForFunction(()=>document.querySelector('#process-view').getAttribute('aria-busy')==='false');
 const content=p.locator('#content');if(status!==200){assert.equal(await content.textContent(),'');assert.equal(await content.isHidden(),true);}
 return (status===200?content:p.locator('#status')).textContent();};};
}
