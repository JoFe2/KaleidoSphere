// Minify only the code-owned KS addition. The original PAN app is never passed
// to either compiler. Locked esbuild is consumed from the qualified PAN input;
// the separate Terser dependency closure is committed and version-pinned.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const [panArg,version]=process.argv.slice(2);assert.ok(panArg&&/^v\d+$/.test(version??''),'KS303_OWN_BUILD_INPUT_REQUIRED');
const pan=resolve(panArg),root=resolve(import.meta.dirname,'..'),base='contracts/dependencies/pan549-stock-workspace-v1',source='services/bi-control/src/assistant-foundation/pan549-k05-read-companion-v2.entry.mjs';
const dest=base+'/owned-browser/read-companion-'+version+'.js',manifestPath=base+'/workspace-byte-closure-'+version+'.json';assert.ok(!existsSync(join(root,dest))&&!existsSync(join(root,manifestPath)),'KS303_NEW_BUILD_VERSION_REQUIRED');
const sha=b=>createHash('sha256').update(b).digest('hex');
// Qualify a compiler-only successor. The PAN640 source, existing KS inputs and
// scoped output are frozen; a change in any of them needs a separate review.
const previousPath=base+'/workspace-byte-closure-v256.json';
const previous=readFileSync(join(root,previousPath));
assert.equal(sha(previous),'bc40cedc4712e68e8af1fc4dfb1c5baeab1e85789c1aae4a0ef7e5c9e0f1eb2c');
const current=JSON.parse(previous);
const compilerPath='dependencies/ks303-owned-browser-build/';
const compiler=join(root,compilerPath);
const auditBytes=readFileSync(join(compiler,'compiler-integrity-v2.json'));
assert.equal(sha(auditBytes),'aca034eb9e8c8df10e2a9d7ad24ec0fc4fddb3db35428a8289d3d3d8403d2111');
const audit=JSON.parse(auditBytes);
const pin=raw=>({sha256:sha(raw),bytes:raw.length});
current.ownedKSAdditionPins[previousPath]=pin(previous);
current.ownedKSAdditionPins[compilerPath+'compiler-integrity-v2.json']=pin(auditBytes);
for(const [path,key] of [['package.json','packageSHA256'],['package-lock.json','packageLockSHA256'],['THIRD-PARTY-LICENSES-v2.txt','noticeSHA256']]){
 const raw=readFileSync(join(compiler,path));
 assert.equal(sha(raw),audit[key],path);
 current.ownedKSAdditionPins[compilerPath+path]=pin(raw);
}
for(const [path,expected] of Object.entries(current.ownedKSAdditionPins)){
 assert.deepEqual(pin(readFileSync(join(root,path))),expected,path);
}
const terserVersion='5.51.3';
assert.equal(audit.packages['node_modules/terser'].version,terserVersion);
for(const [path,pkg]of Object.entries(audit.packages))for(const [name,pin]of Object.entries(pkg.installedBytePins)){const raw=readFileSync(join(compiler,path,name));assert.equal(raw.length,pin.bytes);assert.equal(sha(raw),pin.sha256,'KS303_COMPILER_BYTES_DENIED');}
assert.equal(JSON.parse(readFileSync(join(compiler,'node_modules/terser/package.json'))).version,terserVersion);
const panAudit=JSON.parse(readFileSync(join(compiler,'pan-esbuild-integrity-v4.json')));
assert.equal(process.platform,panAudit.hostPlatform);assert.equal(process.arch,panAudit.hostArch);
assert.equal(panAudit.PANCommit,current.PANCommit);assert.equal(panAudit.PANTree,current.PANTree);
for(const [name,key]of [['package.json','packageSHA256'],['package-lock.json','packageLockSHA256']]){const digest=sha(readFileSync(join(pan,name)));assert.equal(digest,current.PANBytePins[name].sha256);assert.equal(digest,panAudit[key]);}
assert.equal(sha(readFileSync(join(compiler,'ESBUILD-THIRD-PARTY-LICENSES.txt'))),panAudit.noticeSHA256);
const panLock=JSON.parse(readFileSync(join(pan,'package-lock.json')));
for(const [path,pkg]of Object.entries(panAudit.packages)){
 for(const key of ['version','resolved','integrity'])assert.equal(pkg[key],panLock.packages[path][key]);
 for(const [name,pin]of Object.entries(pkg.installedBytePins)){const raw=readFileSync(join(pan,path,name));assert.equal(raw.length,pin.bytes);assert.equal(sha(raw),pin.sha256,'KS303_PAN_COMPILER_BYTES_DENIED');}
}
assert.equal(panAudit.executablePath,'node_modules/@esbuild/linux-x64/bin/esbuild');assert.ok(panAudit.packages['node_modules/@esbuild/linux-x64'].installedBytePins['bin/esbuild']);
const {minify}=await import(pathToFileURL(join(compiler,'node_modules/terser/main.js')).href);
// Invoke the verified native binary itself: no .bin link or ESBUILD_BINARY_PATH wrapper override.
const built=spawnSync(join(pan,panAudit.executablePath),[join(root,source),'--bundle','--minify','--format=esm','--platform=browser','--target=es2022'],{cwd:root,encoding:'utf8',timeout:60000,maxBuffer:1024*1024});assert.equal(built.status,0,built.stderr);
const result=await minify(built.stdout,{ecma:2022,module:true,compress:{passes:10,unsafe:false},mangle:true,format:{comments:false}});assert.ok(result.code);
const scope=current.ownedBuildClosure.ownLexicalScopeIsolation;
const inner=Buffer.from(result.code+'\n');
assert.deepEqual(inner,readFileSync(join(root,scope.innerPath)),'KS303_INNER_SCRIPT_DRIFT');
const own=Buffer.concat([Buffer.from('(()=>{\n'),inner,Buffer.from('})();\n')]);
assert.deepEqual(own,readFileSync(join(root,current.ownedKSBrowserScriptPath)),'KS303_SCOPED_SCRIPT_DRIFT');
const original=readFileSync(join(pan,'dist/browser-workspace/app.js'));
assert.equal(sha(original),current.existingPANBundleSHA256);
assert.equal(current.compositionDelimiter,'');
assert.equal(original.at(-1),10,'KS303_ORIGINAL_TERMINATING_NEWLINE_REQUIRED');
const bytes=original.length+own.length;
assert.equal(current.publishedScriptByteBound,131072);
assert.ok(bytes<=131072,'KS303_PUBLIC_BYTE_BOUND_EXCEEDED: '+bytes);
assert.equal(bytes,current.currentComposedScriptBytes);
const parsed=spawnSync(process.execPath,['--input-type=module','--check'],{input:Buffer.concat([original,own]),timeout:10000});
assert.equal(parsed.status,0,parsed.stderr?.toString());
current.ownedKSAdditionPins[dest]=pin(own);
current.ownedKSBrowserScriptPath=dest;
current.ownedBuildClosure.terserVersion=terserVersion;
current.ownedBuildClosure.packageLockSHA256=audit.packageLockSHA256;
writeFileSync(join(root,dest),own,{flag:'wx'});
writeFileSync(join(root,manifestPath),JSON.stringify(current,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({actualComposedBytes:bytes,ownBytes:own.length,publishedByteBound:131072,originalPANBundleUnchanged:true,ownBundleSHA256:sha(own),sourceSHA256:sha(readFileSync(join(root,source))),manifestPath}));
