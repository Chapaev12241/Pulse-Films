// Run on the user's Mac, behind the free regional frontend.
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const tunnelCli=process.argv[2];if(!tunnelCli)throw Error('Provide the installed localtunnel CLI path');
const children=new Set();let stopping=false;
function run(args,env={}){const child=spawn(process.execPath,args,{cwd:root,env:{...process.env,...env},stdio:'inherit'});children.add(child);child.on('exit',()=>{children.delete(child);if(!stopping)setTimeout(()=>run(args,env),5000);});child.on('error',()=>{});}
run(['deploy/gateway/server.mjs'],{PUBLIC_ORIGIN:'https://pulse-films-arisha-ftrr-ekzj.onreza.app',PORT:'18882',UPSTREAM_RELAY:''});
run([tunnelCli,'--port','18882','--local-host','127.0.0.1','--subdomain','pulsefilms-mac-20261211-ru']);
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{stopping=true;for(const c of children)c.kill('SIGTERM');setTimeout(()=>process.exit(),1000);});
