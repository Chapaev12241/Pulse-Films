import {mkdir,copyFile,writeFile} from 'node:fs/promises';
await mkdir('dist/.onreza',{recursive:true});
await copyFile('server.mjs','dist/server.mjs');
await copyFile('package.json','dist/package.json');
const manifest={version:2,layers:[{name:'server',target:'COMPUTE',directory:'.',entry:'server.mjs',runtime:{memoryMb:256,network:{schemaVersion:'COMPUTE_NETWORK_V1',exposure:'PUBLIC',ports:[{name:'http',protocol:'http',port:8080,binding:'primary'}],readiness:{protocol:'http',port:'http',path:'/healthz'},allowFrom:[]}}}],routes:[{pattern:'^/.*$',layer:'server',priority:0}]};
await writeFile('dist/.onreza/manifest.json',JSON.stringify(manifest,null,2));
console.log('Pulse Films gateway built (no dependencies)');
import {cp} from 'node:fs/promises';
await cp('../../web','dist/web',{recursive:true});
