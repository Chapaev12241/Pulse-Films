import assert from 'node:assert/strict';
import {api} from '../worker/api.mjs';
const env={STREAM_SECRET:'test-only-not-production'};
const post=value=>new Request('https://pulse.test/api/resolve',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
for(const url of ['http://127.0.0.1/admin','http://localhost/','http://10.1.1.1/','file:///etc/passwd','https://user:pass@example.com/']){const r=await api(post({url}),env);assert.equal(r.status,422);}
assert.equal((await api(new Request('https://pulse.test/api/stream?t=forged'),env)).status,422);
assert.equal((await api(new Request('https://pulse.test/api/resolve'),env)).status,405);
assert.equal((await api(new Request('https://pulse.test/api/resolve',{method:'OPTIONS'}),env)).status,204);
const original=globalThis.fetch;
globalThis.fetch=async()=>new Response('<html><meta property="og:title" content="My &amp; film"><meta property="og:image" content="/cover.jpg"><video src="/film.mp4"></video></html>',{headers:{'Content-Type':'text/html'}});
const r=await api(post({url:'https://example.com/watch'}),env),d=await r.json();assert.equal(r.status,200);assert.equal(d.title,'My & film');assert.equal(d.thumbnail,'https://example.com/cover.jpg');assert.equal(d.url,'https://example.com/film.mp4');assert.equal(d.kind,'direct');
globalThis.fetch=original;
console.log('API checks passed: private URL rejection, token validation, methods, metadata and HTML5 extraction.');
