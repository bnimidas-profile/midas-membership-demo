import {readFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';

const [location,localDir]=process.argv.slice(2);
const root=new URL(location);
const staticFiles=['app.js','storage.js','supabase-client.js','style.css'];
const textType=/^(?:text\/(?:html|javascript|css)|application\/(?:javascript|json))(?:;|$)/i;
const entry=html=>/\bsrc="(app\.js\?v=[a-f0-9]{12})"/.exec(html)?.[1];
const expected=entry(await readFile(localDir+'/index.html','utf8'));
if(!expected) throw Error('Local APP: missing versioned entry.');
const release=expected.split('?v=')[1];
const request=(url,options={})=>fetch(url,{...options,cache:'no-store',signal:AbortSignal.timeout(8000)});
let page;
for(let attempt=0;attempt<15;attempt++){
  try {
    const response=await request(new URL('?check='+release+'-'+attempt,root));
    if(response.ok&&entry(await response.text())===expected){page=true;break;}
  } catch {
    // Pages can be switching builds. Retry the public entry point.
  }
  if(attempt<14) await sleep(8000);
}
if(!page) throw Error('Pages APP: expected release did not become reachable.');
console.log('Pages APP: published index matches the expected release.');

await Promise.all(staticFiles.map(async file=>{
  const response=await request(new URL(file+'?v='+release,root));
  if(!response.ok||!textType.test(response.headers.get('content-type')||'')) {
    throw Error('Pages APP: invalid public asset '+file+' (HTTP '+response.status+').');
  }
  const remote=Buffer.from(await response.arrayBuffer());
  if(!remote.equals(await readFile(localDir+'/'+file))) throw Error('Pages APP: asset differs from this release: '+file+'.');
}));
console.log('Pages APP: startup assets match the release.');

const response=await request(new URL('deployment.json?check='+release,root));
if(!response.ok) throw Error('Pages CONFIG: HTTP '+response.status+'.');
const config=await response.json();
const localConfig=JSON.parse(await readFile(localDir+'/deployment.json','utf8'));
const host=new URL(config.supabaseUrl);
if(config.mode!=='shared'||host.protocol!=='https:'||!host.hostname.endsWith('.supabase.co')||
  config.supabaseUrl!==localConfig.supabaseUrl||config.publishableKey!==localConfig.publishableKey||
  !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(config.publishableKey)) throw Error('Pages CONFIG: invalid or mismatched public configuration.');

const auth=await request(new URL('/auth/v1/health',host),{headers:{apikey:config.publishableKey}});
if(!auth.ok) throw Error('Supabase AUTH health: HTTP '+auth.status+'.');
console.log('Supabase AUTH: public health endpoint is ready.');

const rest=await request(new URL('/rest/v1/rpc/membership_read',host),{
  method:'POST',headers:{apikey:config.publishableKey,'content-type':'application/json'},body:'{}',
});
const denied=rest.status===401||rest.status===403;
if(!denied||(await rest.json()).code!=='42501') {
  throw Error('Supabase DATA: expected an unauthenticated permission error, got HTTP '+rest.status+'.');
}
console.log('Supabase DATA: entry point is reachable and denies unauthenticated requests.');
