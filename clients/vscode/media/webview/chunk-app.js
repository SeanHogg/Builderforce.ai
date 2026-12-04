import{li as Wt,lj as Pn,lk as Ht,ll as et,lm as he,cO as X,ln as Vt,lo as On,lp as An,lq as Rn,lr as Te,ls as ht,lt as Nn,lu as Cn,iA as L,cn as K,lv as xn,_ as In,lw as Dn,lx as qn,ly as Qt,cl as tt,cm as N,lz as Ln,lA as zt,lB as Mn,lC as Un,lD as jn,lE as Fn,lF as we,lG as mt,lH as Bn,lI as nt,lJ as Kt,lK as Yt,lL as Gn,iK as Wn,lM as Hn,lN as Vn,lO as gt,lP as Qn,lQ as yt,lR as rt,lS as zn,lT as _t,lU as Kn,lV as Yn}from"./index.js";import{bL as Xi,ee as Zi,lW as ea,bJ as ta,lX as na,ef as ra,lY as sa,lZ as oa,el as ia,l_ as aa,l$ as la,m0 as ca,m1 as da,m2 as ua,m3 as fa,m4 as pa,m5 as $a,m6 as ha,iV as ma,m7 as ga,eo as ya,eq as _a,ed as wa,m8 as ba,m9 as va,ma as ka,mb as Ea,iT as Sa,mc as Ta,md as Pa,me as Oa,em as Aa,iM as Ra,mf as Na,mg as Ca,mh as xa,mi as Ia,mj as Da,mk as qa,ml as La,mm as Ma,mn as Ua,mo as ja,mp as Fa,mq as Ba,mr as Ga,a9 as Wa,ms as Ha,mt as Va,mu as Qa,mv as za,mw as Ka,iC as Ya,ek as Ja,mx as Xa,my as Za,mz as el,mA as tl,mB as nl,mC as rl,mD as sl,mE as ol,mF as il,mG as al,mH as ll,bN as cl,bO as dl,mI as ul,mJ as fl,mK as pl,mL as $l,mM as hl,en as ml,mN as gl,mO as yl,mP as _l,iU as wl,iS as bl,iO as vl,iW as kl,mQ as El,es as Sl,mR as Tl,mS as Pl,mT as Ol,cP as Al,ec as Rl,mU as Nl,mV as Cl,mW as xl,mX as Il,mY as Dl,mZ as ql,m_ as Ll,m$ as Ml,er as Ul,n0 as jl,n1 as Fl,n2 as Bl,ae as Gl,n3 as Wl,n4 as Hl,n5 as Vl,eg as Ql,eu as zl,n6 as Kl}from"./index.js";import{b as ee,r as Jn,s as Xn,a as Zn,I as er,c as tr,p as nr,d as rr,e as st,i as sr,t as wt,m as or,f as Di}from"./chunk-rustProcessKind.js";import{D as Jl,P as Xl,g as Zl,R as ec,S as tc,T as nc,h as rc,j as sc,k as oc,l as ic,n as ac,o as lc,q as cc,u as dc,v as uc,w as fc}from"./chunk-rustProcessKind.js";import{M as $c,O as hc,b as mc,c as gc,a as yc}from"./chunk-jobScheduler.js";import{APP_MANIFEST_SCHEMA_V1 as wc}from"./chunk-index9.js";import{m as bt,a as ir,i as ar,Z as lr}from"./chunk-archive.js";import{V as Jt}from"./chunk-vfs.js";import{J as vc,P as kc,R as Ec,a as Sc,b as Tc,T as Pc,W as Oc,c as Ac,d as Rc,e as Nc,i as Cc,f as xc,g as Ic,h as Dc,j as qc,p as Lc,r as Mc,s as Uc,k as jc,l as Fc,m as Bc,t as Gc,n as Wc,u as Hc,v as Vc,o as Qc,w as zc}from"./chunk-toApplicationSpec.js";import{a as Yc,b as Jc,c as Xc,n as Zc,t as ed}from"./chunk-childPolicy.js";import{i as nd,n as rd,a as sd,p as od}from"./chunk-duration.js";const cr={discovered:["preparing","failed"],preparing:["starting","stopping","failed"],starting:["ready","stopping","failed"],ready:["running","stopping","failed"],running:["stopping","stopped","failed"],stopping:["stopped","failed"],stopped:["preparing"],failed:["preparing","stopped"]},Pe=new Set(["preparing","starting","ready","running"]);class dr extends Error{serviceId;from;to;constructor(t,n,r){super(`Service "${t}" cannot go from "${n}" to "${r}".`),this.serviceId=t,this.from=n,this.to=r,this.name="IllegalTransitionError"}}function ur(e,t){return cr[e].includes(t)}function fr(e,t){let n="discovered";return{serviceId:e,get state(){return n},transition(r){if(!ur(n,r))throw new dr(e,n,r);const o={serviceId:e,from:n,to:r};return n=r,t?.(o),o}}}const pr={maxRestarts:5,backoffMs:250,maxBackoffMs:5e3};function $r(e,t,n,r,o={}){const{maxRestarts:s,backoffMs:i,maxBackoffMs:a}={...pr,...o};return t==="exit-zero"&&n===0?{restart:!1,reason:"completed"}:e==="always"||e==="on-failure"&&n!==0?r>=s?{restart:!1,reason:"limit"}:{restart:!0,delayMs:Math.min(a,i*2**r)}:{restart:!1,reason:"policy"}}function hr(e){const t=new Map(e.map(n=>[n.id,n]));return{providers:[...t.values()],resolve(n){const r=t.get(n.runtime);if(!r){const s=[...t.keys()].join(", ")||"none";return{ok:!1,reason:`No runtime provider for "${n.runtime}" (available: ${s}).`}}const o=r.accepts(n);return o.ok?{ok:!0,provider:r}:{ok:!1,reason:o.reason}}}}function mr(e,t){const n=[];for(const r of e){const o=t.resolve(r);o.ok||n.push({serviceId:r.id,reason:o.reason})}return n.length===0?{ok:!0}:{ok:!1,declined:n}}const gr=20;function yr(e,t,n=gr){return{services:e.map(r=>({id:r.id,state:r.state,...r.restarts>0?{restarts:r.restarts}:{},...r.exitCode!==void 0?{lastExitCode:r.exitCode}:{},lastLines:t.recent(r.id,n)}))}}const _r="/v1/chat/completions",wr=new TextEncoder,Xt=new TextDecoder;function br(e){const t=new Map;if(!e)return t;if(e instanceof Headers)return e.forEach((n,r)=>t.set(r.toLowerCase(),n)),t;if(Array.isArray(e)){for(const[n,r]of e)t.set(n.toLowerCase(),Array.isArray(r)?r.join(", "):String(r));return t}for(const[n,r]of Object.entries(e))r!==void 0&&t.set(n.toLowerCase(),Array.isArray(r)?r.join(", "):String(r));return t}function Oe(e,t){const n=wr.encode(JSON.stringify({error:{message:t,type:"invalid_request_error"}}));return{status:e,headers:{"content-type":"application/json","content-length":String(n.byteLength)},body:new ReadableStream({start(r){r.enqueue(n),r.close()}})}}function vr(e){try{const t=JSON.parse(Xt.decode(e));return typeof t.model=="string"?t.model:void 0}catch{return}}function Zt(e,t){if(!t||t.length===0)return{ok:!0};const n=vr(e);return n?t.includes(n)?{ok:!0}:{ok:!1,message:`model "${n}" is not allowed for this resource`}:{ok:!1,message:"model is required by this resource allowlist"}}function kr(e,t){if(t.get("accept")?.includes("text/event-stream"))return!0;try{return JSON.parse(Xt.decode(e)).stream===!0}catch{return!1}}function Er(e,t){let n=t;return new ReadableStream({async pull(r){try{const o=n??await e.next();if(n=void 0,o.done){r.close();return}o.value.byteLength&&r.enqueue(o.value)}catch(o){r.error(o)}},async cancel(){await e.return?.()}})}function Sr(e,t){return async n=>{const r=n.url.split("?")[0]??n.url;if(n.method!=="POST"||r!==_r&&r!=="/chat/completions")return Oe(404,"Not found");const o=br(n.headers);o.delete("authorization");const s=n.body??new Uint8Array,i=Zt(s,t.models);if(!i.ok)return Oe(400,i.message);const a={resourceId:t.resourceId,...t.models&&t.models.length>0?{models:t.models}:{},body:s,stream:kr(s,o)};let l,c;try{l=e.forwardAi(a)[Symbol.asyncIterator](),c=await l.next()}catch(d){const u=d instanceof Error?d.message:"AI relay failed";return Oe(502,u)}return{status:200,headers:{"content-type":a.stream?"text/event-stream":"application/json","cache-control":"no-cache"},body:Er(l,c)}}}const Tr=Wt;function Pr(e){const t=[],n=new Map;for(const r of e.services)if(Tr(r))for(const o of r.resourceUses??[]){if(o.type!=="ai")continue;const s={resourceId:o.id,...o.models&&o.models.length>0?{models:o.models}:{}},i={applicationId:e.applicationId,serviceId:r.id},a=Sr(e.relay,s),l=e.listen(0,a,i),{port:c}=l;let d=l;const u={serviceId:r.id,resourceId:o.id,port:c,baseUrl:`http://localhost:${c}/v1`,close(){d?.close(),d=void 0},open(){if(!d)try{d=e.listen(c,a,i)}catch(f){throw new Error(`AI gateway port ${c} is taken.`,{cause:f})}}};t.push(u),n.set(`${r.id}\0${o.id}`,u)}return{bindings:t,baseUrl:(r,o)=>n.get(`${r}\0${o}`)?.baseUrl,open(){try{for(const r of t)r.open()}catch(r){for(const o of t)o.close();throw r}},close(){for(const r of t)r.close()}}}const de=new Uint8Array,Or=new TextEncoder;function V(e,t){return{status:e,headers:{"content-type":"application/xml"},body:ee(Or.encode(`<Error><Code>${t}</Code></Error>`))}}async function Ae(e,t,n,r,o){const s=await new Promise((i,a)=>{const l=indexedDB.open("bfwc-s3-"+JSON.stringify([e,t]),1);l.onupgradeneeded=()=>l.result.createObjectStore("objects"),l.onsuccess=()=>i(l.result),l.onerror=()=>a(l.error)});try{return await new Promise((i,a)=>{const l=r==="PUT"||r==="DELETE",c=s.transaction("objects",l?"readwrite":"readonly",{durability:l?"strict":"default"}),d=c.objectStore("objects");let u;r==="PUT"?d.put(o,n):r==="DELETE"?d.delete(n):u=d.get(n),c.oncomplete=()=>i(u?.result),c.onabort=()=>a(c.error??new Error("Object storage transaction aborted."))})}finally{s.close()}}function Ar(e){let t=4294967295;for(const r of e){t^=r;for(let o=0;o<8;o++)t=t>>>1^(t&1?3988292384:0)}const n=new ArrayBuffer(4);return new DataView(n).setUint32(0,~t),et(new Uint8Array(n))}function Rr(e,t){return async n=>{const r=new URL(n.url,"http://localhost"),[,o,...s]=r.pathname.split("/");if(!o||!t.includes(o))return V(404,"NoSuchBucket");if(!s.length||Array.from(r.searchParams.keys()).some(d=>d!=="x-id"))return V(501,"NotImplemented");let i;try{i=decodeURIComponent(s.join("/"))}catch{return V(400,"InvalidURI")}if(!i)return V(400,"InvalidObjectName");const a=new Headers(n.headers);if(["range","if-match","if-none-match","x-amz-copy-source","x-amz-trailer","x-amz-checksum-crc32c","x-amz-checksum-sha256","x-amz-checksum-sha1"].some(d=>a.has(d)))return V(501,"NotImplemented");const l=n.method;if(l==="PUT"){const d=n.body??de,u=Ht("md5").digest(d),f=a.get("x-amz-checksum-crc32");if(f&&f!==Ar(d)||a.has("content-md5")&&a.get("content-md5")!==et(u))return V(400,"BadDigest");const h='"'+Array.from(u,p=>p.toString(16).padStart(2,"0")).join("")+'"';return await Ae(e,o,i,l,{bytes:d,etag:h,contentType:a.get("content-type")??"application/octet-stream",modified:new Date().toUTCString()}),{status:200,headers:{etag:h,...f?{"x-amz-checksum-crc32":f}:{}},body:ee(de)}}if(l==="DELETE")return await Ae(e,o,i,l),{status:204,headers:{},body:ee(de)};if(l!=="GET"&&l!=="HEAD")return V(501,"NotImplemented");const c=await Ae(e,o,i,l);return c?{status:200,headers:{etag:c.etag,"last-modified":c.modified,"content-type":c.contentType,"content-length":String(c.bytes.length)},body:ee(l==="HEAD"?de:c.bytes)}:V(404,"NoSuchKey")}}function Nr(e,t,n){const r=[],o=new Map;try{for(const s of e.services){const i=s.resourceUses?.filter(f=>f.type==="object-storage").map(f=>f.id)??[];if(!i.length||!Wt(s))continue;if(!n||!globalThis.indexedDB)throw new Error("Object storage requires a private service port and IndexedDB.");const a={applicationId:t,serviceId:s.id},l=Rr(e.projectId,i);let c=n(0,l,a);const d=c.port,u=`http://localhost:${d}`;o.set(s.id,{AWS_REGION:"us-east-1",AWS_ACCESS_KEY_ID:"browser",AWS_SECRET_ACCESS_KEY:crypto.randomUUID(),AWS_ENDPOINT_URL_S3:u,S3_ENDPOINT:u,...Object.fromEntries(i.map(f=>[Pn(f)+"_BUCKET",f]))}),r.push({open(){c??=n(d,l,a)},close(){c?.close(),c=void 0}})}}catch(s){for(const i of r)i.close();throw s}return{environment:o,open(){for(const s of r)s.open()},close(){for(const s of r)s.close()}}}class ie extends Error{error;constructor(t){super(t.message),this.error=t,this.name="ServiceFailure"}}function Re(e,t={}){const n=[],r=new Promise((o,s)=>{const i=()=>{let a=!1;for(const l of e){const c=l.readiness();if(c==="down")return s(new ie(l.failure()));c==="pending"&&(a=!0)}a||o()};for(const a of e)n.push(a.onChange(i));i()});return he(r,{signal:t.signal,ms:t.timeoutMs}).finally(()=>n.forEach(o=>o()))}function Be(){const e=new Set;return{on(t){return e.add(t),()=>e.delete(t)},emit(t){for(const n of[...e])try{n(t)}catch(r){queueMicrotask(()=>{throw r})}}}}const Cr=5e3;function xr(e={}){const t=Jn(Math.max(1,e.history??Cr)),n=Math.max(1,e.readerBuffer??1e3),r=new Set;let o=!1;const s=(l,c)=>{if((l.controller.desiredSize??0)<=1){l.dropped+=1;return}l.dropped>0&&(l.controller.enqueue({serviceId:c.serviceId,source:"runtime",text:`${l.dropped} log lines dropped (reader fell behind).`,at:c.at}),l.dropped=0),l.controller.enqueue(c)},i=l=>{t.push(l);for(const c of r)c.wanted(l)&&s(c,l)},a=(l,c,d)=>i({serviceId:l,source:c,text:d,at:Date.now()});return{pipe(l,c){return(async()=>{let d,u="";try{for(d=c.getReader();;){const{value:f,done:h}=await d.read();if(h)break;const p=(u+f).split(/\r?\n/);u=p.pop()??"";for(const $ of p)a(l,"output",$)}}catch(f){a(l,"runtime",`Output stopped: ${X(f)}`)}finally{u&&a(l,"output",u),d?.releaseLock()}})()},note:(l,c)=>a(l,"runtime",c),recent(l,c){if(c<=0)return[];const d=[];for(const u of t)u.serviceId===l&&(d.push(u.text),d.length>c&&d.shift());return d},stream(l){let c;return new ReadableStream({start(d){c={wanted:u=>l===void 0||u.serviceId===l,controller:d,dropped:0};for(const u of t)c.wanted(u)&&d.enqueue(u);o?d.close():r.add(c)},cancel(){c&&r.delete(c)}},new CountQueuingStrategy({highWaterMark:n}))},close(){o=!0;for(const l of r)l.controller.close();r.clear()}}}function Ir(){let e;return{get pending(){return e!==void 0},schedule(t,n){clearTimeout(e),e=setTimeout(()=>{e=void 0,n()},t)},cancel(){clearTimeout(e),e=void 0}}}function Dr(e,t){return t===void 0?`Exited with code ${e}.`:new RegExp(`^Exited with code ${e}\\b`).test(t)?t:`Exited with code ${e} before ready: ${t}`}function qr(e){const{spec:t,logs:n}=e,r=Vt(t),o=On(t),s=r.timeoutMs??e.readinessTimeoutMs,i=Be(),a=fr(t.id,g=>{e.onStateChange(g),i.emit()}),l=Ir(),c=(g,P,b=!1,q)=>({serviceId:t.id,phase:g,message:P,exitCode:q,willRestart:b});let d,u,f=!1,h=!1,p=0,$=0,y,w,v,E,A=c("stopped","Not started.");function C(){const g={controller:new AbortController};d=g,u=g,f=!1,S(g)}async function S(g){a.transition("preparing");try{await Re(e.dependencies(),{signal:g.controller.signal,timeoutMs:e.dependencyTimeoutMs})}catch(R){const B=R instanceof ie?`Dependency "${R.error.serviceId}" is not available: ${R.error.message}`:`Dependencies not ready: ${X(R)}`;return T(g,{phase:"dependency",message:B})}if(d!==g)return;const P=e.registry.resolve(t);if(!P.ok)return T(g,{phase:"declined",message:P.reason});if(w&&await he(w,{ms:e.stopTimeoutMs,onTimeout:()=>{},signal:g.controller.signal,onAbort:()=>{}}),d!==g)return;a.transition("starting");let b;try{g.handlePromise=Promise.resolve(P.provider.start(t,{env:e.env,signal:g.controller.signal,security:e.security,projectId:e.projectId})),b=await g.handlePromise}catch(R){return T(g,{phase:"start",message:X(R)})}if(g.handle=b,d!==g){g.abandoned?w=Nn(b):b.output.cancel().catch(()=>{});return}g.drained=n.pipe(t.id,b.output),w=b.wait();const q=b.wait().then(async R=>(g.exitCode=R,v=R,await x(g,R),R));q.then(R=>O(g,R));try{const R=r.kind==="exit-zero"?b.ready().then(()=>D(g,b,q)):b.ready();await he(R,{ms:s,onTimeout:()=>{throw new Error(`Not ready after ${s}ms (${r.kind} readiness).`)},signal:g.controller.signal})}catch(R){if(d!==g)return;const B=X(R);if(g.exitCode!==void 0||await Te(b,0)!==void 0){g.readinessReason=B;return}return d!==g?void 0:T(g,{phase:"readiness",message:B})}d===g&&_(g)}async function D(g,P,b){(g.exitCode!==void 0||await Te(P,0)!==void 0)&&await b}function x(g,P){const b=g.drained;if(!b)return Promise.resolve();const q=e.stopTimeoutMs,R=B=>(n.note(t.id,`Output could not be read to its end: ${X(B)}`),!0);return g.outputDone??=he(b.then(()=>!0,R),{ms:q,onTimeout:()=>!1}).then(B=>{B||n.note(t.id,`Output did not end within ${q}ms of the exit (code ${P}); later lines may follow.`)})}function _(g){g.readyAt=Date.now(),E=void 0,a.transition("ready"),f=!0,a.transition("running"),g.completed&&m(g)}function O(g,P){if(d===g){if(r.kind==="exit-zero"&&P===0){g.completed=!0,a.state==="running"?m(g):a.state==="starting"&&_(g);return}T(g,{phase:"exit",message:Dr(P,g.readinessReason),exitCode:P,clean:a.state==="running"&&P===0})}}function m(g){d=void 0,g.controller.abort(),n.note(t.id,"Completed."),a.transition("stopped")}function T(g,P){if(d!==g)return;d=void 0,g.controller.abort(),g.handle&&g.exitCode===void 0&&g.handle.kill("SIGKILL"),ht(e.processes,e.security),g.readyAt!==void 0&&Date.now()-g.readyAt>=e.stableAfterMs&&(p=0);const q=P.phase==="declined"||P.phase==="dependency"?{restart:!1}:$r(o,r.kind,P.exitCode??1,p,e.restart),R=c(P.phase,P.message,q.restart,P.exitCode);f=!1,A=R,q.restart&&l.schedule(q.delayMs,C),a.transition(P.clean?"stopped":"failed"),P.clean?n.note(t.id,"Exited with code 0."):(E=R,n.note(t.id,`Failed (${P.phase}): ${P.message}`),e.onError(R)),q.restart&&(p+=1,n.note(t.id,`Restarting in ${q.delayMs}ms (${o}, attempt ${p}).`))}async function M(){l.cancel();const g=d;if(d=void 0,f=!1,A=c("stopped","Stopped."),Pe.has(a.state)){a.transition("stopping");const P=g?await Rn(g,e.stopTimeoutMs):void 0;if(P&&(w=P.wait()),P&&g){const b=g.exitCode??await Te(P,0);b!==void 0&&await x(g,b)}ht(e.processes,e.security),a.transition("stopped")}else a.state==="failed"?a.transition("stopped"):i.emit()}const I={id:t.id,async start(){const g=$;if(y&&await y,g!==$)throw new ie(c("stopped","Stopped before it started."));return!f&&!Pe.has(a.state)&&!l.pending&&(p=0,C()),Re([I])},stop(){return $+=1,y??=M().finally(()=>y=void 0),y},async restart(){h=!0;try{const g=I.stop(),P=$;if(await g,P!==$)throw new ie(c("stopped","Stopped while restarting."));p=0,C()}finally{h=!1,i.emit()}return Re([I])},readiness:()=>f?"ready":Pe.has(a.state)||l.pending||h?"pending":"down",failure:()=>A,onChange:g=>i.on(g),outputDrained:()=>u?.exitCode===void 0?Promise.resolve():x(u,u.exitCode),url:()=>d?.handle?.url(),database:()=>d?.handle?.database,snapshot:()=>({id:t.id,type:t.type,runtime:t.runtime,role:An(t),state:a.state,port:t.port,url:d?.handle?.url(),restarts:p,exitCode:v,error:E})};return I}class en extends Error{failures;constructor(t){super(`Services failed to start: ${t.map(n=>`${n.serviceId} (${n.message})`).join("; ")}`),this.failures=t,this.name="ApplicationStartError"}}const ue={readinessTimeoutMs:12e4,dependencyTimeoutMs:6e5,stopTimeoutMs:5e3,stableAfterMs:1e4},Lr=e=>"resolve"in e;async function vt(e){const n=(await Promise.allSettled(e.map(([,r])=>r))).flatMap((r,o)=>{if(r.status==="fulfilled")return[];const s=r.reason instanceof ie?r.reason.error:{serviceId:e[o][0],phase:"start",message:X(r.reason),willRestart:!1};return s.phase==="stopped"?[]:[s]});if(n.length>0)throw new en(n)}function Mr(e){const t=e.name!==void 0,n=t?JSON.stringify(e.name):e.services.map(s=>`${s.id}\0${s.root??"/"}`).sort().join(""),r=Ht("sha256").digest(new TextEncoder().encode(n)),o=Array.from(r.subarray(0,8),s=>s.toString(16).padStart(2,"0")).join("");return`app:${e.projectId}:${t?"named-":""}${o}`}function Mi(e,t){const n=Xn(e),r=Lr(t.providers)?t.providers:hr(t.providers),o=xr({history:t.logHistory,readerBuffer:t.logReaderBuffer}),s=Be(),i=Be(),a=new Map;let l=!1;const c=Mr(e),d=e.name!==void 0,u=(_,O)=>{const m=r.resolve(_);return m.ok?m.provider.databaseCredentials?.(_,O):void 0},f=(_,O)=>{const m=r.resolve(_);return m.ok?m.provider.databaseHttpEndpoint?.(_,O):void 0},h=t.processes??t.runtime,p=t.portPolicy??t.runtime.portPolicy,$=t.runtime.listenHttp?.bind(t.runtime),y=t.hostRelay&&$?Pr({applicationId:c,services:e.services,relay:t.hostRelay,listen:$}):void 0,w=(_,O)=>{const m=y?.baseUrl(O.id,_);return m?{baseUrl:m}:void 0};let v;try{v=Nr(e,c,$);for(const _ of n.startOrder){const O=n.dependenciesOf(_).map(m=>a.get(m));a.set(_,qr({spec:e.services.find(m=>m.id===_),env:{...v.environment.get(_),...Cn(e,_,{databaseCredentials:u,databaseHttpEndpoint:f,aiEndpoint:w})},registry:r,logs:o,onStateChange:m=>s.emit(m),onError:m=>i.emit(m),dependencies:()=>O,readinessTimeoutMs:t.readinessTimeoutMs??ue.readinessTimeoutMs,dependencyTimeoutMs:t.dependencyTimeoutMs??ue.dependencyTimeoutMs,stopTimeoutMs:t.stopTimeoutMs??ue.stopTimeoutMs,restart:t.restart??{},stableAfterMs:t.stableAfterMs??ue.stableAfterMs,security:Object.freeze({applicationId:c,serviceId:_}),projectId:e.projectId,processes:h}))}}catch(_){throw v?.close(),y?.close(),_}const E=_=>{const O=a.get(_);if(!O)throw new Error(`No service "${_}" in this application.`);return O},A=()=>{if(l)throw new Error("This application runtime was disposed.")};let C,S;const D=()=>{v.open(),y?.open(),C??=p.register(c,e),e.ingress?.routes.length&&(S??=t.runtime.registerIngress?.(c,e))},x=async()=>{const _=C;S?.(),S=void 0;for(const O of n.stopOrder)await E(O).stop();v.close(),y?.close(),!(d&&(!_||_!==C))&&(h.killApplication(c),d&&t.runtime.forgetApplication?.(c),C?.(),C=void 0)};return{projectId:e.projectId,applicationId:c,async start(){A();const _=mr(e.services,r);if(!_.ok){const O=_.declined.map(({serviceId:m,reason:T})=>({serviceId:m,phase:"declined",message:T,willRestart:!1}));throw O.forEach(m=>i.emit(m)),new en(O)}D(),await vt(n.startOrder.map(O=>[O,E(O).start()]))},stop:x,async restart(_){A();const O=E(_);d&&D(),await vt([[_,O.restart()]])},async dispose(){l||(l=!0,await x(),y?.close(),d||t.runtime.forgetApplication?.(c),await Promise.all([...a.values()].map(_=>_.outputDrained())),o.close())},getService:_=>a.get(_)?.snapshot(),listServices:()=>n.startOrder.map(_=>E(_).snapshot()),diagnostics:()=>yr(n.startOrder.map(_=>E(_).snapshot()),o),getUrl:_=>a.get(_)?.url(),logs:_=>o.stream(_),onStateChange:_=>s.on(_),onError:_=>i.on(_),database(_){const O=E(_);if(e.services.find(T=>T.id===_)?.type!=="database")throw new Error(`Service "${_}" is not a database.`);const m=async()=>O.database()??Promise.reject(new Error(`Database "${_}" is not running.`));return{export:async()=>(await m()).export(),import:async T=>(await m()).import(T),reset:async()=>(await m()).reset()}}}}function Ur(e){return Promise.reject(new Error("Connection vault delivery is not implemented (ticket #6999)."))}async function*Ui(e){const t=e.getReader();let n=!1;try{for(;;){const{done:r,value:o}=await t.read();if(r){n=!0;return}yield o}}finally{n||await t.cancel().catch(()=>{}),t.releaseLock()}}function ji(e,t){return{async*forwardAi(n){if(!t.has(n.resourceId))throw new Error(`AI resource "${n.resourceId}" is not available to this runtime.`);const r=t.get(n.resourceId),o=r&&r.length>0?r:void 0;if(o){if(n.models&&n.models.length>0&&!n.models.every(i=>o.includes(i)))throw new Error(`AI models for "${n.resourceId}" exceed this runtime's allowlist.`);const s=Zt(n.body,o);if(!s.ok)throw new Error(s.message)}yield*e.forwardAi({...n,...o?{models:n.models&&n.models.length>0?n.models:o}:{}})},connectionSecrets:Ur}}const jr=String.raw`
import fs from 'node:fs';
import { createStore, encodeValue, decodeValue } from 'bfwc:store';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const MAX_TIMER_MS = 2 ** 31 - 1;

const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
const randomHex = (length) => hex(crypto.getRandomValues(new Uint8Array(length)));
const log = (what) => (error) => console.error(what + ': ' + (error && error.stack ? error.stack : error));

async function toBytes(value) {
  if (value === null || value === undefined) return new Uint8Array();
  if (typeof value === 'string') return encoder.encode(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value.slice(0));
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
  if (typeof Blob !== 'undefined' && value instanceof Blob) return new Uint8Array(await value.arrayBuffer());
  if (typeof value.getReader === 'function') return new Uint8Array(await new Response(value).arrayBuffer());
  throw new TypeError('Unsupported value type.');
}

const streamOf = (bytes) =>
  new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });

const arrayBufferOf = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

// ---- KV ---------------------------------------------------------------------

function createKv(dir) {
  const values = createStore(dir + '/v');
  const metas = createStore(dir + '/m');
  const now = () => Math.floor(Date.now() / 1000);
  const live = (key) => {
    const bytes = values.get(key);
    if (!bytes) return undefined;
    const rawMeta = metas.get(key);
    const meta = rawMeta ? JSON.parse(decoder.decode(rawMeta)) : {};
    if (meta.expiration && meta.expiration <= now()) {
      values.delete(key);
      metas.delete(key);
      return undefined;
    }
    return { bytes, meta };
  };
  const typeOf = (options) => (typeof options === 'string' ? options : (options && options.type) || 'text');
  const convert = (bytes, type) => {
    if (type === 'json') return JSON.parse(decoder.decode(bytes));
    if (type === 'arrayBuffer') return arrayBufferOf(bytes);
    if (type === 'stream') return streamOf(bytes);
    return decoder.decode(bytes);
  };
  const read = (key, options) => {
    const hit = live(key);
    return hit ? convert(hit.bytes, typeOf(options)) : null;
  };
  return {
    async get(key, options) {
      if (Array.isArray(key)) return new Map(key.map((name) => [name, read(name, options)]));
      return read(key, options);
    },
    async getWithMetadata(key, options) {
      const hit = live(key);
      if (!hit) return { value: null, metadata: null, cacheStatus: null };
      return { value: convert(hit.bytes, typeOf(options)), metadata: hit.meta.metadata === undefined ? null : hit.meta.metadata, cacheStatus: null };
    },
    async put(key, value, options = {}) {
      const bytes = await toBytes(value);
      const expiration = options.expiration || (options.expirationTtl ? now() + options.expirationTtl : undefined);
      values.put(key, bytes);
      metas.put(key, encoder.encode(JSON.stringify({ expiration, metadata: options.metadata })));
    },
    async delete(key) {
      values.delete(key);
      metas.delete(key);
    },
    async list(options = {}) {
      const prefix = options.prefix || '';
      const limit = options.limit || 1000;
      const start = options.cursor ? Number(options.cursor) : 0;
      const all = values.keys().filter((name) => name.startsWith(prefix) && live(name));
      const complete = start + limit >= all.length;
      const keys = all.slice(start, start + limit).map((name) => {
        const meta = (live(name) || { meta: {} }).meta;
        const entry = { name };
        if (meta.expiration) entry.expiration = meta.expiration;
        if (meta.metadata !== undefined) entry.metadata = meta.metadata;
        return entry;
      });
      return { keys, list_complete: complete, cursor: complete ? undefined : String(start + limit), cacheStatus: null };
    },
  };
}

// ---- R2 ---------------------------------------------------------------------

const HTTP_METADATA_HEADERS = { contentType: 'content-type', contentLanguage: 'content-language', contentDisposition: 'content-disposition', contentEncoding: 'content-encoding', cacheControl: 'cache-control' };

function createR2(dir) {
  const values = createStore(dir + '/v');
  const metas = createStore(dir + '/m');
  const describe = (key) => {
    const raw = metas.get(key);
    if (!raw) return undefined;
    const meta = JSON.parse(decoder.decode(raw));
    const httpMetadata = meta.httpMetadata || {};
    return {
      key,
      version: meta.etag,
      size: meta.size,
      etag: meta.etag,
      httpEtag: '"' + meta.etag + '"',
      uploaded: new Date(meta.uploaded),
      httpMetadata,
      customMetadata: meta.customMetadata || {},
      checksums: {},
      storageClass: 'Standard',
      writeHttpMetadata(headers) {
        for (const [field, header] of Object.entries(HTTP_METADATA_HEADERS)) if (httpMetadata[field]) headers.set(header, httpMetadata[field]);
      },
    };
  };
  const withBody = (object, bytes) => ({
    ...object,
    bodyUsed: false,
    body: streamOf(bytes),
    arrayBuffer: async () => arrayBufferOf(bytes),
    text: async () => decoder.decode(bytes),
    json: async () => JSON.parse(decoder.decode(bytes)),
    blob: async () => new Blob([bytes]),
  });
  return {
    async put(key, value, options = {}) {
      const bytes = await toBytes(value);
      values.put(key, bytes);
      metas.put(key, encoder.encode(JSON.stringify({ etag: randomHex(16), size: bytes.length, uploaded: Date.now(), httpMetadata: options.httpMetadata, customMetadata: options.customMetadata })));
      return describe(key);
    },
    async head(key) {
      return describe(key) || null;
    },
    async get(key) {
      const object = describe(key);
      const bytes = object && values.get(key);
      return object && bytes ? withBody(object, bytes) : null;
    },
    async delete(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) {
        values.delete(key);
        metas.delete(key);
      }
    },
    async list(options = {}) {
      const prefix = options.prefix || '';
      const limit = options.limit || 1000;
      const start = options.cursor ? Number(options.cursor) : 0;
      const delimiter = options.delimiter;
      const objects = [];
      const prefixes = new Set();
      for (const name of values.keys().filter((candidate) => candidate.startsWith(prefix))) {
        const cut = delimiter ? name.indexOf(delimiter, prefix.length) : -1;
        if (cut >= 0) prefixes.add(name.slice(0, cut + delimiter.length));
        else objects.push(name);
      }
      const page = objects.slice(start, start + limit);
      const truncated = start + limit < objects.length;
      return { objects: page.map(describe), truncated, cursor: truncated ? String(start + limit) : undefined, delimitedPrefixes: [...prefixes] };
    },
  };
}

// ---- Durable Objects ---------------------------------------------------------

function createStorage(dir, onAlarm) {
  const store = createStore(dir + '/data');
  const alarmStore = createStore(dir + '/alarm');
  let timer;
  const arm = (time) => {
    clearTimeout(timer);
    if (time === undefined) return;
    timer = setTimeout(() => {
      alarmStore.delete('time');
      Promise.resolve(onAlarm()).catch(log('Durable Object alarm'));
    }, Math.min(MAX_TIMER_MS, Math.max(0, time - Date.now())));
  };
  const savedAlarm = alarmStore.get('time');
  if (savedAlarm) arm(Number(decoder.decode(savedAlarm)));
  const storage = {
    async get(keys) {
      if (Array.isArray(keys)) {
        const found = new Map();
        for (const key of keys) {
          const raw = store.get(key);
          if (raw) found.set(key, decodeValue(decoder.decode(raw)));
        }
        return found;
      }
      const raw = store.get(keys);
      return raw ? decodeValue(decoder.decode(raw)) : undefined;
    },
    async put(keyOrEntries, value) {
      const entries = typeof keyOrEntries === 'string' ? [[keyOrEntries, value]] : Object.entries(keyOrEntries);
      for (const [key, entry] of entries) store.put(key, encoder.encode(encodeValue(entry)));
    },
    async delete(keys) {
      if (!Array.isArray(keys)) return store.delete(keys);
      return keys.filter((key) => store.delete(key)).length;
    },
    async deleteAll() {
      for (const key of store.keys()) store.delete(key);
    },
    async list(options = {}) {
      const names = store
        .keys()
        .filter((key) => (!options.prefix || key.startsWith(options.prefix)) && (options.start === undefined || key >= options.start) && (options.startAfter === undefined || key > options.startAfter) && (options.end === undefined || key < options.end));
      if (options.reverse) names.reverse();
      const found = new Map();
      for (const key of options.limit ? names.slice(0, options.limit) : names) found.set(key, decodeValue(decoder.decode(store.get(key))));
      return found;
    },
    // No rollback: a transaction here runs its function against the live storage.
    transaction: async (work) => work(storage),
    sync: async () => undefined,
    async getAlarm() {
      const saved = alarmStore.get('time');
      return saved ? Number(decoder.decode(saved)) : null;
    },
    async setAlarm(time) {
      const at = time instanceof Date ? time.getTime() : time;
      alarmStore.put('time', encoder.encode(String(at)));
      arm(at);
    },
    async deleteAlarm() {
      alarmStore.delete('time');
      arm(undefined);
    },
  };
  return storage;
}

function createNamespace({ className, getClass, getEnv, dir }) {
  const entries = new Map();
  const identify = (text, name) => ({ name, toString: () => text, equals: (other) => other.toString() === text });
  const idFromName = (name) => identify('n' + hex(encoder.encode(name)), name);
  const idFromString = (text) => {
    if (text[0] === 'n') return identify(text, decoder.decode(Uint8Array.from(text.slice(1).match(/../g) || [], (pair) => parseInt(pair, 16))));
    return identify(text, undefined);
  };

  function create(id) {
    const key = id.toString();
    const sockets = new Set();
    let gate = Promise.resolve();
    let entry;
    const call = async (method, ...args) => {
      await gate;
      if (typeof entry.instance[method] === 'function') return entry.instance[method](...args);
      return undefined;
    };
    const storage = createStorage(dir + '/' + key, () => call('alarm', { retryCount: 0, isRetry: false }));
    const state = {
      id,
      storage,
      waitUntil: (promise) => void Promise.resolve(promise).catch(log(className + ' waitUntil')),
      blockConcurrencyWhile(work) {
        const run = gate.then(work);
        gate = run.then(() => undefined, () => undefined); // error-logging: the caller of blockConcurrencyWhile receives the rejection from \`run\`
        return run;
      },
      acceptWebSocket(socket, tags = []) {
        const record = { socket, tags: [...tags] };
        sockets.add(record);
        socket.accept();
        socket.addEventListener('message', (event) => void call('webSocketMessage', socket, event.data).catch(log(className + ' webSocketMessage')));
        socket.addEventListener('close', (event) => {
          sockets.delete(record);
          void call('webSocketClose', socket, event.code, event.reason, event.wasClean).catch(log(className + ' webSocketClose'));
        });
        socket.addEventListener('error', (event) => void call('webSocketError', socket, event.error || event).catch(log(className + ' webSocketError')));
      },
      getWebSockets: (tag) => [...sockets].filter((record) => tag === undefined || record.tags.includes(tag)).map((record) => record.socket),
      getTags: (socket) => [...sockets].find((record) => record.socket === socket)?.tags ?? [],
      setWebSocketAutoResponse() {},
      getWebSocketAutoResponse: () => null,
      abort: () => void entries.delete(key),
    };
    const Instance = getClass();
    if (typeof Instance !== 'function') throw new Error('Durable Object class "' + className + '" is not exported by the Worker.');
    entry = { instance: new Instance(state, getEnv()), ready: () => gate };
    return entry;
  }

  const instanceOf = (id) => {
    const key = id.toString();
    if (!entries.has(key)) entries.set(key, create(id));
    return entries.get(key);
  };

  return {
    idFromName,
    idFromString,
    newUniqueId: () => identify('u' + randomHex(16), undefined),
    get(id) {
      const target = {
        id,
        name: id.name,
        async fetch(input, init) {
          const entry = instanceOf(id);
          await entry.ready();
          return entry.instance.fetch(input instanceof Request ? input : new Request(input, init));
        },
      };
      return new Proxy(target, {
        get(self, property) {
          if (property in self) return self[property];
          if (typeof property === 'symbol' || property === 'then') return undefined;
          return async (...args) => {
            const entry = instanceOf(id);
            await entry.ready();
            return entry.instance[property](...args);
          };
        },
      });
    },
    getByName(name) {
      return this.get(idFromName(name));
    },
  };
}

// ---- Registry ------------------------------------------------------------------

/** Bindings by kind: each factory returns the entries to add to \`env\`. */
export const BINDING_FACTORIES = {
  vars: ({ config = {}, devVars, processEnv, secrets }) => ({ ...config, ...devVars, ...processEnv, ...secrets }),
  kv: ({ config = [], dir }) => Object.fromEntries(config.map((name) => [name, createKv(dir + '/kv/' + name)])),
  r2: ({ config = [], dir }) => Object.fromEntries(config.map((name) => [name, createR2(dir + '/r2/' + name)])),
  durable_objects: ({ config = [], dir, getExports, getEnv }) =>
    Object.fromEntries(config.map(({ name, className }) => [name, createNamespace({ className, getClass: () => getExports()[className], getEnv, dir: dir + '/do/' + className })])),
};

/** \`KEY=value\` lines of a \`.dev.vars\` file: comments skipped, one pair of quotes removed. */
export function readDevVars(path) {
  if (!fs.existsSync(path)) return {};
  const vars = {};
  for (const line of fs.readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (match && !line.trim().startsWith('#')) vars[match[1]] = match[2].replace(/^(["'])(.*)\1$/, '$2');
  }
  return vars;
}

/** The environment of a Worker: every binding kind built from the config, plus the variables the runtime adds. */
export function buildEnv({ bindings, dir, root, getExports, processEnv, generateSecrets }) {
  const env = {};
  const devVars = readDevVars(root + '/.dev.vars');
  const supplied = { ...bindings.vars, ...devVars, ...processEnv };
  // A secret nothing supplied: random for this launch, never written or logged.
  const secrets = Object.fromEntries(generateSecrets.filter((name) => supplied[name] === undefined).map((name) => [name, randomHex(32)]));
  const context = { dir, getExports, getEnv: () => env, devVars, processEnv, secrets };
  for (const [kind, factory] of Object.entries(BINDING_FACTORIES)) Object.assign(env, factory({ ...context, config: bindings[kind] }));
  return env;
}
`,Fr=String.raw`
export class DurableObject {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
}

export class WorkerEntrypoint {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
}

export class RpcTarget {}

export const env = new Proxy({}, { get: (_target, name) => (globalThis.bfwcEnv ? globalThis.bfwcEnv[name] : undefined) });

export function waitUntil(promise) {
  Promise.resolve(promise).catch((error) => console.error('waitUntil rejected: ' + (error && error.message)));
}
`,Br=String.raw`
const MESSAGE = 'Containers are not available in the WebContainer.';

const unavailable = () => new Response(JSON.stringify({ error: MESSAGE }), { status: 503, headers: { 'content-type': 'application/json' } });

export class Container {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
  async fetch() {
    return unavailable();
  }
  async containerFetch() {
    return unavailable();
  }
  async start() {
    return unavailable();
  }
  async startAndWaitForPorts() {
    return unavailable();
  }
  async stop() {}
  async destroy() {}
  async getState() {
    return { status: 'stopped', lastChange: Date.now() };
  }
  renewActivityTimeout() {}
}

export class ContainerProxy {}

export function getContainer(binding, name) {
  return binding.get(binding.idFromName(name || 'cf-singleton-container'));
}

export function getRandom(binding, instances = 3) {
  return binding.get(binding.idFromName('instance-' + Math.floor(Math.random() * instances)));
}
`,Gr=String.raw`
import http from 'node:http';
import { createHash } from 'node:crypto';
import { buildEnv } from 'bfwc:bindings';
import { installWebSocketResponse } from 'bfwc:websocket';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const TEXT = 1;
const BINARY = 2;
const CLOSE = 8;
const PING = 9;
const PONG = 10;

// ---- WebSocket frames (RFC 6455) --------------------------------------------

function encodeFrame(opcode, payload) {
  const length = payload.length;
  let header;
  if (length < 126) header = Buffer.from([0x80 | opcode, length]);
  else if (length <= 0xffff) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(length), 2);
  }
  return Buffer.concat([header, Buffer.from(payload)]);
}

function frameDecoder(onFrame) {
  let buffer = Buffer.alloc(0);
  return (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    for (;;) {
      if (buffer.length < 2) return;
      const masked = (buffer[1] & 0x80) !== 0;
      let length = buffer[1] & 0x7f;
      let offset = 2;
      if (length === 126) {
        if (buffer.length < 4) return;
        length = buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (buffer.length < 10) return;
        length = Number(buffer.readBigUInt64BE(2));
        offset = 10;
      }
      const mask = masked ? buffer.subarray(offset, offset + 4) : undefined;
      if (masked) offset += 4;
      if (buffer.length < offset + length) return;
      const payload = Buffer.from(buffer.subarray(offset, offset + length));
      if (mask) for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
      const frame = { fin: (buffer[0] & 0x80) !== 0, opcode: buffer[0] & 0x0f, payload };
      buffer = buffer.subarray(offset + length);
      onFrame(frame);
    }
  };
}

/** Connect the Worker's end of a WebSocketPair to the upgraded node socket. */
function bridge(client, request, socket, head) {
  const accept = createHash('sha1').update(request.headers['sec-websocket-key'] + GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  client.accept();
  let message = [];
  let messageOpcode = TEXT;
  const decode = frameDecoder((frame) => {
    if (frame.opcode === PING) return void socket.write(encodeFrame(PONG, frame.payload));
    if (frame.opcode === CLOSE) {
      const code = frame.payload.length >= 2 ? frame.payload.readUInt16BE(0) : 1005;
      socket.write(encodeFrame(CLOSE, frame.payload));
      socket.end();
      return client.close(code, frame.payload.subarray(2).toString());
    }
    if (frame.opcode === TEXT || frame.opcode === BINARY) {
      messageOpcode = frame.opcode;
      message = [];
    }
    message.push(frame.payload);
    if (!frame.fin || (frame.opcode !== TEXT && frame.opcode !== BINARY && frame.opcode !== 0)) return;
    const whole = Buffer.concat(message);
    client.send(messageOpcode === TEXT ? whole.toString() : whole.buffer.slice(whole.byteOffset, whole.byteOffset + whole.length));
  });
  client.addEventListener('message', (event) => {
    const data = event.data;
    socket.write(typeof data === 'string' ? encodeFrame(TEXT, Buffer.from(data)) : encodeFrame(BINARY, Buffer.from(data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength))));
  });
  client.addEventListener('close', (event) => {
    const reason = Buffer.from(event.reason || '');
    const payload = Buffer.alloc(2 + reason.length);
    payload.writeUInt16BE(event.code && event.code !== 1005 ? event.code : 1000, 0);
    reason.copy(payload, 2);
    socket.write(encodeFrame(CLOSE, payload));
    socket.end();
  });
  socket.on('data', decode);
  socket.on('close', () => client.close(1001, 'going away'));
  socket.on('error', () => client.close(1006, 'connection error'));
  if (head && head.length) decode(head);
}

// ---- cron -------------------------------------------------------------------

function fieldMatches(field, value, min, max) {
  return field.split(',').some((part) => {
    const [range, step] = part.split('/');
    const stride = step ? Number(step) : 1;
    let from = min;
    let to = max;
    if (range !== '*') {
      const [low, high] = range.split('-').map(Number);
      from = low;
      to = high === undefined ? (step ? max : low) : high;
    }
    return value >= from && value <= to && (value - from) % stride === 0;
  });
}

/** Does the five-field cron \`expression\` match \`date\` (minute, hour, day, month, weekday)? */
function cronMatches(expression, date) {
  const fields = expression.trim().split(/\s+/);
  const values = [date.getUTCMinutes(), date.getUTCHours(), date.getUTCDate(), date.getUTCMonth() + 1, date.getUTCDay()];
  const bounds = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 6]];
  return fields.length === 5 && fields.every((field, index) => fieldMatches(field, values[index], bounds[index][0], bounds[index][1]));
}

// ---- server -------------------------------------------------------------------

function toRequest(req, body) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) value.forEach((item) => headers.append(name, item));
    else if (value !== undefined) headers.set(name, value);
  }
  const init = { method: req.method, headers };
  if (req.method !== 'GET' && req.method !== 'HEAD' && body.length) init.body = body;
  return new Request('http://' + (req.headers.host || 'localhost') + req.url, init);
}

async function respond(res, response, head) {
  const headers = {};
  response.headers.forEach((value, name) => {
    if (name !== 'set-cookie') headers[name] = value;
  });
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  if (cookies.length) headers['set-cookie'] = cookies;
  res.writeHead(response.status, headers);
  if (!response.body || head) return res.end();
  const reader = response.body.getReader();
  res.on('close', () => reader.cancel().catch(() => undefined)); // error-logging: the client already hung up
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(value);
  }
  res.end();
}

const readBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });

/**
 * Start the server. \`mod\` is the Worker module's namespace (its default export
 * and its Durable Object classes); \`config\` is { bindings, crons, root, stateDir,
 * generateSecrets, runCrons }.
 */
export function serve({ mod, config }) {
  installWebSocketResponse();
  const worker = mod.default;
  const env = buildEnv({ bindings: config.bindings, dir: config.stateDir, root: config.root, getExports: () => mod, processEnv: process.env, generateSecrets: config.generateSecrets });
  globalThis.bfwcEnv = env;
  const pending = new Set();
  const context = () => ({
    waitUntil(promise) {
      const tracked = Promise.resolve(promise).catch((error) => console.error('waitUntil rejected: ' + (error && error.message)));
      pending.add(tracked);
      void tracked.finally(() => pending.delete(tracked));
    },
    passThroughOnException() {},
    props: {},
  });

  const scheduled = async (cron) => {
    if (typeof worker.scheduled !== 'function') return;
    await worker.scheduled({ cron, scheduledTime: Date.now(), type: 'scheduled' }, env, context());
  };

  const dispatch = async (request) => {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/__scheduled') {
      await scheduled(url.searchParams.get('cron') || '* * * * *');
      return new Response('Ran scheduled event');
    }
    return worker.fetch(request, env, context());
  };

  const server = http.createServer(async (req, res) => {
    try {
      await respond(res, await dispatch(toRequest(req, await readBody(req))), req.method === 'HEAD');
    } catch (error) {
      console.error('Worker error: ' + (error && error.stack ? error.stack : error));
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain' });
      res.end('Internal Server Error');
    }
  });

  server.on('upgrade', async (req, socket, head) => {
    try {
      const response = await dispatch(toRequest(req, Buffer.alloc(0)));
      if (response.webSocket && req.headers['sec-websocket-key']) return bridge(response.webSocket, req, socket, head);
      socket.write('HTTP/1.1 ' + (response.webSocket ? 400 : response.status) + ' ' + (response.statusText || 'Upgrade refused') + '\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
      socket.end();
    } catch (error) {
      console.error('Worker error: ' + (error && error.stack ? error.stack : error));
      socket.write('HTTP/1.1 500 Internal Server Error\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
      socket.end();
    }
  });

  if (config.runCrons && config.crons.length) {
    setInterval(() => {
      const now = new Date();
      for (const cron of config.crons) if (cronMatches(cron, now)) scheduled(cron).catch((error) => console.error('scheduled ' + cron + ' failed: ' + (error && error.message)));
    }, 60000);
  }

  server.listen(Number(process.env.PORT), () => console.log('Worker listening on port ' + process.env.PORT));
  return server;
}
`,Wr=String.raw`
import fs from 'node:fs';

const hex = (text) => Array.from(new TextEncoder().encode(text), (byte) => byte.toString(16).padStart(2, '0')).join('');
const unhex = (name) => new TextDecoder().decode(Uint8Array.from(name.match(/../g) || [], (pair) => parseInt(pair, 16)));

export function createStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = (key) => dir + '/' + hex(key);
  return {
    get: (key) => (fs.existsSync(file(key)) ? new Uint8Array(fs.readFileSync(file(key))) : undefined),
    put: (key, bytes) => void fs.writeFileSync(file(key), bytes),
    delete(key) {
      if (!fs.existsSync(file(key))) return false;
      fs.unlinkSync(file(key));
      return true;
    },
    keys: () => fs.readdirSync(dir).map(unhex).sort(),
  };
}

const toBase64 = (bytes) => {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
};
const fromBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

export function encodeValue(value) {
  return JSON.stringify(value, function (key, plain) {
    const raw = this[key];
    if (raw instanceof Date) return { $t: 'date', v: raw.getTime() };
    if (raw instanceof Map) return { $t: 'map', v: Array.from(raw) };
    if (raw instanceof Set) return { $t: 'set', v: Array.from(raw) };
    if (raw instanceof ArrayBuffer) return { $t: 'buffer', v: toBase64(new Uint8Array(raw)) };
    if (ArrayBuffer.isView(raw)) return { $t: 'view', c: raw.constructor.name, v: toBase64(new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength)) };
    if (typeof raw === 'bigint') return { $t: 'bigint', v: raw.toString() };
    if (raw === undefined) return { $t: 'undefined' };
    return plain;
  });
}

export function decodeValue(text) {
  return JSON.parse(text, (key, value) => {
    if (!value || typeof value !== 'object' || typeof value.$t !== 'string') return value;
    switch (value.$t) {
      case 'date': return new Date(value.v);
      case 'map': return new Map(value.v);
      case 'set': return new Set(value.v);
      case 'buffer': return fromBase64(value.v).buffer;
      case 'view': {
        const bytes = fromBase64(value.v);
        const View = globalThis[value.c] || Uint8Array;
        return new View(bytes.buffer, 0, bytes.length / (View.BYTES_PER_ELEMENT || 1));
      }
      case 'bigint': return BigInt(value.v);
      case 'undefined': return undefined;
      default: return value;
    }
  });
}
`,Hr=String.raw`
const OPEN = 1;
const CLOSED = 3;

function eventOf(type, fields) {
  const event = new Event(type);
  return Object.assign(event, fields);
}

class PairedSocket extends EventTarget {
  constructor() {
    super();
    this.readyState = 0;
    this.peer = undefined;
    this.accepted = false;
    this.attachment = undefined;
    this.waiting = [];
  }
  accept() {
    if (this.accepted) return;
    this.accepted = true;
    this.readyState = OPEN;
    for (const event of this.waiting.splice(0)) this.dispatchEvent(event);
  }
  deliver(event) {
    if (this.accepted) this.dispatchEvent(event);
    else this.waiting.push(event);
  }
  send(data) {
    if (this.readyState !== OPEN) throw new TypeError('Cannot send: the WebSocket is not open.');
    this.peer.deliver(eventOf('message', { data }));
  }
  close(code = 1000, reason = '') {
    if (this.readyState === CLOSED) return;
    this.readyState = CLOSED;
    this.peer.readyState = CLOSED;
    this.peer.deliver(eventOf('close', { code, reason, wasClean: true }));
  }
  serializeAttachment(value) {
    this.attachment = structuredClone(value);
  }
  deserializeAttachment() {
    return this.attachment === undefined ? null : structuredClone(this.attachment);
  }
}

export class WebSocketPair {
  constructor() {
    const client = new PairedSocket();
    const server = new PairedSocket();
    client.peer = server;
    server.peer = client;
    this[0] = client;
    this[1] = server;
  }
}

const NativeResponse = globalThis.Response;

export function installWebSocketResponse() {
  if (globalThis.Response.bfwcWebSocket) return;
  class WorkerResponse extends NativeResponse {
    static bfwcWebSocket = true;
    static [Symbol.hasInstance](value) {
      return value instanceof NativeResponse;
    }
    constructor(body, init) {
      if (init && init.webSocket) {
        super(null, { headers: init.headers, status: 200, statusText: init.statusText });
        Object.defineProperty(this, 'status', { value: init.status || 101 });
        Object.defineProperty(this, 'webSocket', { value: init.webSocket });
      } else super(body, init);
    }
  }
  globalThis.Response = WorkerResponse;
  globalThis.WebSocketPair = WebSocketPair;
}
`,ot="/.bfwc/shims",tn=[{specifier:"cloudflare:workers",file:"cloudflare-workers.js",source:Fr},{specifier:"@cloudflare/containers",file:"containers.js",source:Br},{specifier:"bfwc:server",file:"server.js",source:Gr},{specifier:"bfwc:bindings",file:"bindings.js",source:jr},{specifier:"bfwc:store",file:"store.js",source:Wr},{specifier:"bfwc:websocket",file:"websocket.js",source:Hr}],Vr=Object.fromEntries(tn.map(e=>[e.specifier,`${ot}/${e.file}`])),Qr=Object.fromEntries(tn.map(e=>[`${ot}/${e.file}`,e.source])),zr=["workerd","worker","browser",...er.filter(e=>e!=="node")],kt=[".ts",".tsx",".mts",".js",".mjs",".cjs",".json"],Kr={".ts":"ts",".mts":"ts",".tsx":"tsx",".js":"js",".mjs":"js",".cjs":"js",".json":"json",".txt":"text",".html":"text",".sql":"text"},Et=new Set(["assert","async_hooks","buffer","crypto","events","fs","http","https","net","os","path","perf_hooks","process","querystring","stream","string_decoder","timers","tls","url","util","zlib"]);function Yr(e){const t=e.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,n=>n.startsWith('"')?n:"");return JSON.parse(t.replace(/,(\s*[}\]])/g,"$1"))}function Jr(e,t){const n=t?e.readText(t):void 0;if(!t||!n)return[];const r=Yr(n).compilerOptions??{},o=L(K(t),r.baseUrl??".");return Object.entries(r.paths??{}).map(([i,a])=>{const l=i.endsWith("*"),c=(Array.isArray(a)?a:[]).filter(d=>typeof d=="string"&&!/\.d\.[cm]?ts$/.test(d));return{prefix:l?i.slice(0,-1):i,wildcard:l,targets:c.map(d=>L(o,l?d.replace(/\*$/,""):d))}}).sort((i,a)=>a.prefix.length-i.prefix.length)}function St(e,t){if(e.isFile(t))return t;for(const r of kt)if(e.isFile(t+r))return t+r;const n=/\.[cm]?js$/.exec(t);if(n){for(const r of[".ts",".tsx",".mts"])if(e.isFile(t.slice(0,n.index)+r))return t.slice(0,n.index)+r}for(const r of kt)if(e.isFile(`${t}/index${r}`))return`${t}/index${r}`}function Xr(e,t,n){const r=Jr(e,t);return{resolve:(s,i)=>{if(s in n)return{path:s};const a=Vr[s];if(a)return{path:a};if(s.startsWith("node:")||Et.has(s))return{external:s.startsWith("node:")?s:`node:${s}`};if(s.startsWith("cloudflare:"))return;const l=i?K(i):"/";if(s.startsWith(".")||s.startsWith("/")){const c=St(e,L(l,s));return c?{path:c}:void 0}for(const c of r)if(!(c.wildcard?!s.startsWith(c.prefix):s!==c.prefix))for(const d of c.targets){const u=St(e,c.wildcard?d+s.slice(c.prefix.length):d);if(u)return{path:u}}try{const c=Zn(e,s,l,{conditions:zr,isBuiltin:d=>Et.has(d)});return"builtin"in c?{external:`node:${c.builtin}`}:{path:c.path}}catch{return}},load(s){const i=n[s]??Qr[s];if(i!==void 0)return{contents:i,loader:"js"};const a=e.readFile(s);if(a===void 0)throw new Error(`Cannot read ${s}.`);const l=Kr[/\.[^./]+$/.exec(s)?.[0]??""];if(!l)throw new Error(`The workers runtime cannot bundle ${s}: no loader for its extension.`);return{contents:a,loader:l}}}}async function Zr(e){const t=`${ot}/entry.js`,n=Xr(e.fs,e.tsconfig,{[t]:e.entrySource}),r=await e.bundler.bundle({entryPoints:[t],host:n,define:{},jsx:{runtime:"automatic",importSource:"react"},minify:!1}),o=r.entries[t]?.js;if(!o)throw new Error("The bundler produced no output for the Worker.");for(const s of r.files){const i=L(e.outDir,s.path);e.fs.mkdir(K(i)),e.fs.writeFile(i,s.contents)}return L(e.outDir,o)}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */function es(e,t){let n=e.slice(0,t).split(/\r?\n/);return[n.length,n.pop().length+1]}function ts(e,t,n){let r=e.split(/\r?\n/),o="",s=(Math.log10(t+1)|0)+1;for(let i=t-1;i<=t+1;i++){let a=r[i-1];a&&(o+=i.toString().padEnd(s," "),o+=":  ",o+=a,o+=`
`,i===t&&(o+=" ".repeat(s+n+2),o+=`^
`))}return o}class k extends Error{line;column;codeblock;constructor(t,n){const[r,o]=es(n.toml,n.ptr),s=ts(n.toml,r,o);super(`Invalid TOML document: ${t}

${s}`,n),this.line=r,this.column=o,this.codeblock=s}static x(t,n,r){throw new k(t,{toml:n.s,ptr:r??n.p})}}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */function nn(e){let t=e.p,n=e.s.charCodeAt(e.p++),r=n,o=n===39,s=n===e.s.charCodeAt(e.p)&&n===e.s.charCodeAt(e.p+1);s&&((n=e.s.charCodeAt(e.p+=2))===10?e.p++:n===13&&e.s.charCodeAt(e.p+1)===10&&(e.p+=2));let i="",a=e.p,l=0;for(;e.p<e.s.length;e.p++)if(n=e.s.charCodeAt(e.p),s&&(n===10||n===13&&e.s.charCodeAt(e.p+1)===10))l=l&&3;else if(n<32&&n!==9||n===127)k.x("control characters are not allowed in strings",e);else if((!l||l===3)&&n===r&&(!s||e.s.charCodeAt(e.p+1)===r&&e.s.charCodeAt(e.p+2)===r)){if(s&&(e.s.charCodeAt(e.p+3)===r&&e.p++,e.s.charCodeAt(e.p+3)===r&&e.p++),!l){let c=e.s.slice(a,e.p);i=i?i+c:c}return e.p+=s?3:1,i}else if(!l)!o&&n===92&&(i+=e.s.slice(a,a=e.p),l=1);else if(l===1)if(n===120||n===117||n===85){let c=e.p++-1,d=0,u=n===120?2:n===117?4:8;for(let f=0;f<u;f++,e.p++){let h=e.s.charCodeAt(e.p),p=h>=48&&h<=57?h-48:h>=65&&h<=70?h-65+10:h>=97&&h<=102?h-97+10:-1;p<0&&k.x("invalid non-hex character in unicode escape",e),d=d<<4|p}(d<0||d>1114111||d>=55296&&d<=57343)&&k.x("invalid unicode escape",e,c),i+=String.fromCodePoint(d),a=e.p--,l=0}else s&&(n===32||n===9)?l=2:(n===98?i+="\b":n===116?i+="	":n===110?i+=`
`:n===102?i+="\f":n===114?i+="\r":n===101?i+="\x1B":n===34?i+='"':n===92?i+="\\":k.x("unrecognised escape sequence",e),a=e.p+1,l=0);else n!==32&&n!==9&&(l===2&&k.x("invalid escape: only line-ending whitespace may be escaped",e,a),l=!o&&n===92?1:0,a=e.p);k.x("unfinished string",e,t)}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */let ns=/^(\d{4}-\d{2}-\d{2})?[Tt ]?(?:(\d{2}):\d{2}(?::\d{2}(?:\.\d+)?)?)?(Z|z|[-+]\d{2}:\d{2})?$/i;class Z extends Date{#t=!1;#n=!1;#e=null;constructor(t,n,r){let o=!0,s=!0,i="Z",a;if(typeof t=="string")if(n)e:{if(n<3){if(+t.slice(11,13)>23){t="";break e}n===2?(i=null,t+="Z"):(a=t.charCodeAt(t.length-1))!==90&&a!==122&&(i=t.slice(t.length-6)),r&&(t=t.slice(0,10)+"T"+t.slice(11))}else n===4&&(t=+t.slice(0,2)>23?"":`0000-01-01T${t}Z`);o=n!==4,s=n!==3}else{let l=t.match(ns);l?(l[1]||(o=!1,t=`0000-01-01T${t}`),s=!!l[2],s&&t[10]===" "&&(t=t.replace(" ","T")),l[2]&&+l[2]>23?t="":(i=l[3]||null,!i&&s&&(t+="Z"))):t=""}super(t),isNaN(this.getTime())||(this.#t=o,this.#n=s,this.#e=i)}isDateTime(){return this.#t&&this.#n}isLocal(){return!this.#t||!this.#n||!this.#e}isDate(){return this.#t&&!this.#n}isTime(){return this.#n&&!this.#t}isValid(){return this.#t||this.#n}toISOString(){let t=super.toISOString();if(this.isDate())return t.slice(0,10);if(this.isTime())return t.slice(11,23);if(this.#e===null)return t.slice(0,-1);if(this.#e==="Z"||this.#e==="z")return t;let n=+this.#e.slice(1,3)*60+ +this.#e.slice(4,6);return n=this.#e[0]==="-"?n:-n,new Date(this.getTime()-n*6e4).toISOString().slice(0,-1)+this.#e}static wrapAsOffsetDateTime(t,n="Z"){let r=new Z(t);return r.#e=n,r}static wrapAsLocalDateTime(t){let n=new Z(t);return n.#e=null,n}static wrapAsLocalDate(t){let n=new Z(t);return n.#n=!1,n.#e=null,n}static wrapAsLocalTime(t){let n=new Z(t);return n.#t=!1,n.#e=null,n}}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */function F(e,t=10){return t===16?e>47&&e<58||e>64&&e<71||e>96&&e<103:e>47&&e<48+t}function Ge(e,t){return e===32||e===9||e===10||e===13||t&&(e===t||e===44)||e===35}function it(e,t){let n=e.p,r=e.s.charCodeAt(e.p);if(r===91||r===123){e.d--||k.x("document contains excessively nested structures. aborting.",e);let o=r===91?as(e):is(e);return e.d++,o}return r===34||r===39?nn(e):r===116?((e.s.charCodeAt(++e.p)!==114||e.s.charCodeAt(++e.p)!==117||e.s.charCodeAt(++e.p)!==101)&&k.x("invalid value",e,n),e.p++,!0):r===102?((e.s.charCodeAt(++e.p)!==97||e.s.charCodeAt(++e.p)!==108||e.s.charCodeAt(++e.p)!==115||e.s.charCodeAt(++e.p)!==101)&&k.x("invalid value",e,n),e.p++,!1):r===43||r===45?be(e,e.p,e.s.charCodeAt(++e.p),44-r,t):e.s.charCodeAt(e.p+4)===45&&e.s.charCodeAt(e.p+7)===45?rs(e,r,t):e.s.charCodeAt(e.p+2)===58?ss(e,r,t):be(e,e.p,r,0,t)}function be(e,t,n,r,o){let s=n,i=0,a=!1;if(s===105)return(e.s.charCodeAt(++e.p)!==110||e.s.charCodeAt(++e.p)!==102)&&k.x("invalid value",e,t),e.p++,(r||1)/0;if(s===110)return(e.s.charCodeAt(++e.p)!==97||e.s.charCodeAt(++e.p)!==110)&&k.x("invalid value",e,t),e.p++,NaN;if(s===48){if(++e.p>=e.s.length||Ge(s=e.s.charCodeAt(e.p),o))return e.bi===!0?0n:0;if(!r){if(s===120)return Ne(e,t,16,o);if(s===98)return Ne(e,t,2,o);if(s===111)return Ne(e,t,8,o)}s===46?i=2:s===101||s===69?i=4:k.x("illegal leading zero",e,t)}else F(s)||k.x("invalid value",e,t);for(;++e.p<e.s.length&&(s=e.s.charCodeAt(e.p),!Ge(s,o));)i||(i=1),s===95?(i&1||k.x("illegal underscore",e),i+=11,a=!0):i===1&&s===46?i=2:(i===1||i===3)&&(s===101||s===69)?i=4:i===4&&(s===43||s===45)?i=6:F(s)?i>9?i-=11:i&1||i++:k.x("illegal character in numeric literal",e);if(!i){let c=(n-48)*(r||1);return e.bi===!0?BigInt(c):c}i&1||k.x("unfinished numeric value",e,t);let l=e.s.slice(t,e.p);return a&&(l=l.replaceAll("_","")),i>1?parseFloat(l):rn(e,l,10,t)}function Ne(e,t,n,r){let o,s=1;for(;++e.p<e.s.length&&(o=e.s.charCodeAt(e.p),!Ge(o,r));)o===95?(s&1&&k.x("illegal underscore",e),s=3):F(o,n)?s&1&&s--:k.x("illegal character in numeric literal",e);s&1&&k.x("unfinished numeric value",e);let i=e.s.slice(t+2,e.p);return s&&(i=i.replaceAll("_","")),rn(e,i,n,t)}function rn(e,t,n,r){if(e.bi!==!0)e:{let o=parseInt(t,n);if(!Number.isSafeInteger(o)){if(e.bi)break e;k.x("integer value cannot be represented losslessly",e,r)}return o}return BigInt(n===10?t:(n===2?"0b":n===8?"0o":"0x")+t)}function rs(e,t,n){let r=e.p++,o;if(!F(t)||!F(e.s.charCodeAt(e.p++))||!F(e.s.charCodeAt(e.p++))||!F(e.s.charCodeAt(e.p++)))return be(e,e.p=r,t,0,n);if(e.p+=5,F(e.s.charCodeAt(e.p++))||k.x("invalid date-time: date part is malformed",e,r),e.p>=e.s.length||((t=e.s.charCodeAt(e.p))!==32||(o=!0,!F(e.s.charCodeAt(e.p+1))))&&t!==84&&t!==116){let i=e.s.slice(r,e.p);return oe(e,i,3,!1,r)}if(e.s.charCodeAt(e.p+=3)!==58&&k.x("invalid date-time: time part is malformed",e,r),e.s.charCodeAt(e.p+=3)===58&&(e.p+=3),e.s.charCodeAt(e.p)===46)for(;F(e.s.charCodeAt(++e.p)););if(t=e.s.charCodeAt(e.p)){if(t===90||t===122){let i=e.s.slice(r,++e.p);return oe(e,i,1,o,r,"[+00:00]")}if(t===43||t===45){let i=e.s.slice(r,e.p+=6);return oe(e,i,1,o,r,!e.ld&&"["+e.s.slice(e.p-6,e.p)+"]")}}let s=e.s.slice(r,e.p);return oe(e,s,2,o,r)}function ss(e,t,n){let r=e.p;if(!F(t)||!F(e.s.charCodeAt(++e.p)))return be(e,--e.p,t,0,n);if(e.s.charCodeAt(e.p+=4)===58&&(e.p+=3),e.s.charCodeAt(e.p)===46)for(;F(e.s.charCodeAt(++e.p)););let o=e.s.slice(r,e.p);return oe(e,o,4,!1,r)}function oe(e,t,n,r,o,s){if(e.ld){let i=new Z(t,n,r);return i.isValid()||k.x("invalid date",e,o),i}try{switch(s&&(t+=s),n){case 1:return Temporal.ZonedDateTime.from(t);case 2:return Temporal.PlainDateTime.from(t);case 3:return Temporal.PlainDate.from(t);case 4:return Temporal.PlainTime.from(t)}}catch(i){k.x(i instanceof Error?i.message:""+i,e,o)}}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */function os(e){for(;e.p<e.s.length;e.p++){let t=e.s.charCodeAt(e.p);if(t===10)break;if(t===13&&e.s.charCodeAt(e.p+1)===10){e.p++;break}(t<32&&t!==9||t===127)&&k.x("control characters are not allowed in comments",e)}}function W(e,t,n){let r;for(;e.p<e.s.length;){for(;e.p<e.s.length&&((r=e.s.charCodeAt(e.p))===32||r===9||!t&&(r===10||r===13&&e.s.charCodeAt(e.p+1)===10));)e.p++;if(n||r!==35)break;os(e)}}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */function We(e,t=61){let n,r=0,o=[],s,i=e.s.charCodeAt(n=e.p);do{if(i===t)return r||k.x("unexpected end of key",e),r===1&&o.push(e.s.slice(s,e.p)),e.p++,o;i===46?(r||k.x("illegal empty bare key",e),r===1&&o.push(e.s.slice(s,e.p)),r=0):!r&&(i===34||i===39)?(i===e.s.charCodeAt(e.p+1)&&i===e.s.charCodeAt(e.p+2)&&k.x("illegal quoted key: multiline strings are not allowed",e),o.push(nn(e)),r=2,e.p--):i===32||i===9?r===1&&(o.push(e.s.slice(s,e.p)),r=2):r===2||i<48&&i!==45||i>57&&i<65||i>90&&i<97&&i!==95||i>122?k.x("illegal character in key",e):r||(r=1,s=e.p)}while(i=e.s.charCodeAt(++e.p));k.x("incomplete key-value: cannot find end of key",e,n)}function is(e){let t=e.p++,n=Object.create(null),r=new Set,o;for(;e.p<e.s.length;){if(W(e),(o=e.s.charCodeAt(e.p))===125)return e.p++,n;let s,i=n,a=!1,l=e.p,c=We(e);for(let u=0;u<c.length;u++){u&&(i=a?i[s]:i[s]=Object.create(null)),s=c[u],(a=Object.hasOwn(i,s))&&(typeof i[s]!="object"||r.has(i[s]))&&k.x("trying to redefine an already defined value",e,l);let f=s==="__proto__";if(e.uk&&(f||s==="constructor")){i=e.uk!==1&&k.x("document contains an unsafe property",e,l);break}!a&&f&&Object.defineProperty(i,s,{enumerable:!0,configurable:!0,writable:!0})}a&&k.x("trying to redefine an already defined value",e,l),W(e,!0,!0);let d=it(e,125);if(i&&typeof(i[s]=d)=="object"&&r.add(d),W(e),(o=e.s.charCodeAt(e.p++))===125)return n;o!==44&&k.x("expected comma or end of structure",e,e.p-1)}k.x("unfinished table",e,t)}function as(e){let t=e.p++,n=[],r;for(;e.p<e.s.length;){if(W(e),(r=e.s.charCodeAt(e.p))===93)return e.p++,n;if(n.push(it(e,93)),W(e),(r=e.s.charCodeAt(e.p++))===93)return n;r!==44&&k.x("expected comma or end of structure",e,e.p-1)}k.x("unfinished array",e,t)}/*!
 * Copyright (c) Squirrel Chat et al., All rights reserved.
 * SPDX-License-Identifier: BSD-3-Clause
 *
 * Redistribution and use in source and binary forms, with or without
 * modification, are permitted provided that the following conditions are met:
 *
 * 1. Redistributions of source code must retain the above copyright notice, this
 *    list of conditions and the following disclaimer.
 * 2. Redistributions in binary form must reproduce the above copyright notice,
 *    this list of conditions and the following disclaimer in the
 *    documentation and/or other materials provided with the distribution.
 * 3. Neither the name of the copyright holder nor the names of its contributors
 *    may be used to endorse or promote products derived from this software without
 *    specific prior written permission.
 *
 * THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
 * ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
 * WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
 * DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
 * FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
 * DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
 * SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
 * CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
 * OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
 * OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
 */function Tt(e,t,n,r,o){let s=n,i=r,a,l=!1,c;for(let d=0;d<t.length;d++){if(d){if(s=l?s[a]:s[a]=Object.create(null),i=(c=i[a]).c,o===0&&(c.t===1||c.t===2))return null;if(c.t===2){let u=s.length-1;s=s[u],i=i[u].c}}if(a=t[d],(l=Object.hasOwn(s,a))&&i[a]?.t===0&&i[a]?.d)return null;if(!l){let u=a==="__proto__";if(e.uk&&(u||a==="constructor"))return!1;u&&(Object.defineProperty(s,a,{enumerable:!0,configurable:!0,writable:!0}),Object.defineProperty(i,a,{enumerable:!0,configurable:!0,writable:!0})),i[a]={t:d<t.length-1&&o===2?3:o,d:!1,i:0,c:Object.create(null)}}}if(c=i[a],c.t!==o&&!(o===1&&c.t===3)||(o===2&&(c.d||(c.d=!0,s[a]=[]),s[a].push(s=Object.create(null)),c.c[c.i++]=c={t:1,d:!1,i:0,c:Object.create(null)}),c.d))return null;if(c.d=!0,o===1)s=l?s[a]:s[a]=Object.create(null);else if(o===0&&l)return null;return[a,s,c.c]}function Pt(e,t,n){(t===null||e.uk===2)&&k.x(t===null?"trying to redefine an already defined table or value":"document contains an unsafe property",e,n)}function ls(e,t={}){let n={s:e,p:0,d:t.maxDepth??1e3,bi:t.integersAsBigInt??!1,ld:t.useLegacyDate??!0,uk:t.unsafeKeyBehaviour==="throw"?2:t.unsafeKeyBehaviour==="drop"?1:0},r=Object.create(null),o=Object.create(null),s,i=!1,a=r,l=o;for(e.charCodeAt(0)===65279&&n.p++,W(n);n.p<e.length;){if(e.charCodeAt(n.p)===91){let c=e.charCodeAt(++n.p)===91;s=n.p+=+c,i=!1;let d=We(n,93);c&&(e.charCodeAt(n.p)!==93&&k.x("expected end of table array declaration",n),n.p++);let u=Tt(n,d,r,o,c?2:1);u?(l=u[2],a=u[1]):(Pt(n,u,s),i=!0)}else{s=n.p;let c=We(n),d=Tt(n,c,a,l,0);!d&&!i&&Pt(n,d,s),W(n,!0,!0);let u=it(n,void 0);d&&!i&&(d[1][d[0]]=u)}W(n,!0),n.p<e.length&&(s=e.charCodeAt(n.p))!==10&&(s!==13||e.charCodeAt(n.p+1)!==10)&&k.x("each key-value declaration must be followed by an end-of-line",n),W(n)}return r}const me=e=>typeof e=="object"&&e!==null&&!Array.isArray(e),Ce=e=>Array.isArray(e)?e.filter(me):[],Q=e=>typeof e=="string"&&e?e:void 0;function cs(e,t,n="wrangler.toml"){const r=L(t,n),o=e.readText(r);if(o===void 0)throw new Error(`The workers runtime needs ${r}; it does not exist.`);let s;try{s=ls(o)}catch(d){throw new Error(`${r} is not valid TOML: ${d instanceof Error?d.message:String(d)}`)}const i=Q(s.main);if(!i)throw new Error(`${r} has no "main" entry module.`);const a=me(s.durable_objects)?Ce(s.durable_objects.bindings):[],l=me(s.triggers)&&Array.isArray(s.triggers.crons)?s.triggers.crons.filter(d=>typeof d=="string"):[],c=Q(s.tsconfig);return{main:L(t,i),...c?{tsconfig:L(t,c)}:{},bindings:{vars:me(s.vars)?{...s.vars}:{},kv:Ce(s.kv_namespaces).flatMap(d=>Q(d.binding)??[]),r2:Ce(s.r2_buckets).flatMap(d=>Q(d.binding)??[]),durable_objects:a.flatMap(d=>Q(d.name)&&Q(d.class_name)?[{name:Q(d.name),className:Q(d.class_name)}]:[])},crons:l}}const ds="wrangler.toml";function sn(e){const t=[e.command,...e.args??[]].filter(r=>!!r);t[0]==="wrangler"&&t.shift(),t[0]==="dev"&&t.shift();const n={config:ds,generateSecrets:[],runCrons:!1};for(let r=0;r<t.length;r++){const o=t[r],s=o==="--config"||o==="--generate-secret"?t[++r]:void 0;if((o==="--config"||o==="--generate-secret")&&!s)return{ok:!1,reason:`Service "${e.id}": ${o} needs a value.`};if(o==="--config")n.config=s;else if(o==="--generate-secret"){if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s))return{ok:!1,reason:`Service "${e.id}": "${s}" is not a variable name.`};n.generateSecrets.push(s)}else if(o==="--crons")n.runCrons=!0;else return{ok:!1,reason:`Service "${e.id}": the workers runtime does not know "${o}". It takes --config, --generate-secret NAME and --crons.`}}return{ok:!0,invocation:n}}function us(e,t){return`import * as mod from ${JSON.stringify(e)};
import { serve } from 'bfwc:server';
serve({ mod, config: ${JSON.stringify(t)} });
`}function fs(e,t){const n=i=>({ok:!1,reason:i});if(e.type!=="application")return n(`The workers runtime runs application services; "${e.id}" is a ${e.type} service.`);if(e.port===void 0)return n(`Service "${e.id}": a Worker needs a port to serve on.`);const r=Vt(e).kind;if(r==="query"||r==="exit-zero")return n(`"${r}" readiness does not fit a Worker; service "${e.id}" is ready on "http" or "port".`);const o=sn(e);if(!o.ok)return n(o.reason);const s=L(e.root??"/",o.invocation.config);return t&&!t.isFile(s)?n(`Service "${e.id}": ${s} does not exist.`):{ok:!0}}function Fi(e,t){const{start:n}=xn(e,t),r=t.bundler??tr;return{id:"workers",accepts:o=>fs(o,t.fs),async start(o,s){const i=sn(o);if(!i.ok)throw new Error(i.reason);const{invocation:a}=i,l=o.root??"/",c=cs(t.fs,l,a.config),d=`/.bfwc/workers/${o.id}`,u=us(c.main,{bindings:c.bindings,crons:c.crons,root:l,stateDir:d,generateSecrets:a.generateSecrets,runCrons:a.runCrons}),f=await Zr({fs:t.fs,bundler:await r(),entrySource:u,tsconfig:c.tsconfig,outDir:`${d}/dist`});return n({...o,command:"node",args:[f]},s)}}}const ps="0.5.16",Bi=`https://cdn.jsdelivr.net/npm/@electric-sql/pglite@${ps}/dist/index.js`,$s="314.0.7",hs=`https://cdn.jsdelivr.net/pyodide/v${$s}/full/`;let re;const ms=e=>e.endsWith("/")?e:`${e}/`;async function gs(e){const t=globalThis;if(typeof t.importScripts=="function")try{if(t.importScripts(`${e}pyodide.js`),t.loadPyodide)return t.loadPyodide}catch{}return(await In(()=>import(`${e}pyodide.mjs`),[],import.meta.url)).loadPyodide}async function Gi(e={}){const t=ms(e.indexURL??hs);if(re?.indexURL!==t){const r=gs(t);re={indexURL:t,load:r},r.catch(()=>{re?.load===r&&(re=void 0)})}const n=()=>{};return(await re.load)({indexURL:t,env:e.env,stdout:n,stderr:n})}const He="/bfwc-artifacts";function ys(e){const t=[];for(const n of e.matchAll(/(?:pure Python 3 wheel|pure Python wheel|wheel compatible with Pyodide)[^:'"]*:?\s*((?:['"][^'"]+['"](?:,\s*)?)+)/gi))for(const r of n[1].matchAll(/['"]([^'"]+)['"]/g))t.push(Qt(r[1].split(/[<>=!~;[ ]/)[0]));return[...new Set(t)]}const _s=e=>e instanceof Error?e.message:String(e);async function Ot(e,t,n){const r=e.toPy(n);try{await e.runPythonAsync(`import micropip
${t}`,{globals:r})}finally{r.destroy?.()}}async function Ve(e,t,n={}){const r=Dn(t,n.provided),o={installed:[],provided:r.provided,declined:[...r.declined]};let s=r.install;if(!s.length)return o;const i=n.log??(()=>{});await e.loadPackage("micropip",{messageCallback:()=>{},errorCallback:i});const a=n.indexUrls?.length?[...n.indexUrls]:void 0;for(;;)try{return await Ot(e,"await micropip.install(specs, index_urls=index_urls)",{specs:s.map(l=>l.spec),index_urls:a}),o.installed.push(...s.map(l=>l.name)),o}catch(l){const c=ys(_s(l)).filter(f=>!o.declined.some(h=>h.name===f));if(!c.length)throw l;for(const f of c)o.declined.push({name:f,reason:qn(f)});const d=new Set(s.filter(f=>c.includes(f.name)).map(f=>f.name)),u=c.filter(f=>!d.has(f));for(const f of u)await Ot(e,'micropip.add_mock_package(name, "0.0.0")',{name:f});if(s=s.filter(f=>!d.has(f.name)),!s.length)return o}}function ws(e){const t=[];e.installed.length&&t.push(`Successfully installed ${e.installed.join(" ")}`),e.provided.length&&t.push(`Provided by the runtime (not installed): ${e.provided.join(" ")}`);for(const{reason:n}of e.declined)t.push(`Declined: ${n}`);return t}const H="/project",bs=new Set(["node_modules",".git"]),vs=50,ve=e=>e.split("/").some(t=>bs.has(t)),U=e=>e==="/"?H:N(H,e);function ge(e){const t=tt(e);return t===H?"/":t.startsWith(`${H}/`)?t.slice(H.length):void 0}const ks=new TextDecoder("utf-8",{fatal:!0,ignoreBOM:!0});function Es(e){try{return ks.decode(e)}catch{return e.slice()}}const ce=(e,t)=>e.analyzePath(t).exists,Se=(e,t)=>ce(e,t)&&e.isDir(e.stat(t).mode),ye=(e,t)=>ce(e,t)&&!e.isDir(e.stat(t).mode),on=(e,t)=>t.startsWith("/")?t:N(e.cwd(),t),at=(e,t)=>e.readdir(t).filter(n=>n!=="."&&n!=="..");function ke(e,t){if(ce(e,t)){if(!Se(e,t))return e.unlink(t);for(const n of at(e,t))ke(e,`${t}/${n}`);e.rmdir(t)}}function lt(e,t){t.mkdirTree(H);for(const n of e.explicitDirectories())ve(n)||t.mkdirTree(U(n));for(const n of e.list()){if(ve(n))continue;const r=U(n);t.mkdirTree(K(r)),t.writeFile(r,e.readFile(n)??"")}}function ct(e,t){for(const n of t){if(ve(n.path))continue;const r=U(n.path);n.op==="write"?(e.mkdirTree(K(r)),Se(e,r)&&ke(e,r),e.writeFile(r,n.content)):n.op==="mkdir"?e.mkdirTree(r):ke(e,r)}}function an(e,t,n=()=>!1){const r=new Set;let o=[],s=!1,i=0,a;const l=($,y)=>{const w=U($);return y==="mkdir"||y==="remove"?[{op:y,path:$}]:ce(e,w)?Se(e,w)?y==="write"?[]:[{op:"mkdir",path:$},...at(e,w).flatMap(v=>l(N($,v),"tree"))]:[{op:"write",path:$,content:Es(e.readFile(w))}]:[]},c=()=>{if(s=!1,!o.length)return;const $=o;o=[];const y=$.flatMap(({op:w,path:v})=>l(v,w)).filter(w=>!n(w.path));y.length&&t(y)},d=($,y)=>{const w=ge(y);if(!(i||w===void 0||w==="/"||n(w)||ve(w))){if($==="write"){let v;for(const E of o)E.path===w&&(v=E);if(v?.op==="write")return}o.push({op:$,path:w}),s||(s=!0,queueMicrotask(c))}},u=()=>{for(const $ of r)d("write",$)},f={openedForWrite($){!i&&ge($)!==void 0&&r.add($)},written($){i||ge($)===void 0||(r.add($),clearTimeout(a),a=setTimeout(u,vs))},closed($){r.delete($)&&d("write",$)},madeDirectory:$=>d("mkdir",$),symlinked:$=>d("tree",$),deleted:$=>d("remove",$),moved($,y){d("remove",$),d("tree",y)}},h=e.truncate.bind(e),p=e.ftruncate.bind(e);return e.truncate=($,y)=>{h($,y),typeof $=="string"&&d("write",on(e,$))},e.ftruncate=($,y)=>{p($,y);const w=e.getStream($)?.path;w&&d("write",w)},{events:f,tracker:{quietly($){i++;try{$()}finally{i--}},flush(){clearTimeout(a),u(),c()}}}}const fe=U,Wi=ge;function Ss(e,t){lt(e,t)}function Ts(e,t){ct(e,t)}const Ps=579,Os=e=>e.includes("/__pycache__")||e.endsWith(".pyc");function As(e,t){const{tracker:n,events:r}=an(e,t,Os),o={onOpenFile:((s,i)=>{i&Ps&&r.openedForWrite(s)}),onWriteToFile:(s=>r.written(s)),onCloseFile:(s=>r.closed(s)),onMakeDirectory:(s=>r.madeDirectory(s)),onMakeSymlink:((s,i)=>r.symlinked(i)),onDeletePath:(s=>r.deleted(s)),onMovePath:((s,i)=>r.moved(s,i))};return Object.assign(e.trackingDelegate,o),n}const ln=e=>import(e),Qe=(e,t)=>e===t||e.startsWith(t==="/"?"/":`${t}/`);function Rs(e,t,n){const r=tt(t.root??`/opt/bfwc-extensions/${n}`);if(Qe(r,H)||Qe(H,r))throw new Error(`Python extension ${e.moduleUrl}: root ${r} overlaps the project (${H}); extensions are installed outside it.`);return r}function Ns(e,t,n){const r=N(t,n);if(n.startsWith("/")||!Qe(r,t)||r===t)throw new Error(`Python extension ${e.moduleUrl}: file "${n}" is outside its root ${t}.`);return r}async function Cs(e,t,n=ln){const r=new Set,o=new Set;for(const[s,i]of t.entries()){const l=(await n(i.moduleUrl))[i.exportName];if(typeof l!="function")throw new Error(`Python extension ${i.moduleUrl} has no function export "${i.exportName}".`);const c=await l()??{},d=Object.entries(c.files??{}),u=d.length?Rs(i,c,s):void 0,f=d.map(([h,p])=>[Ns(i,u,h),p]);for(const[h,p]of Object.entries(c.jsModules??{}))e.registerJsModule(h,p);for(const[h,p]of f)e.FS.mkdirTree(h.slice(0,h.lastIndexOf("/"))||"/"),e.FS.writeFile(h,p);u&&e.runPython(`import sys
if ${JSON.stringify(u)} not in sys.path: sys.path.insert(0, ${JSON.stringify(u)})`);for(const h of c.provides??[])r.add(Qt(h));for(const h of c.imports??(c.provides??[]).map(p=>p.replace(/-/g,"_")))o.add(h)}return{packages:r,imports:o}}function xs(e){const t={};for(const[n,r]of e){const o=n.toLowerCase(),s=t[o];t[o]=s===void 0?r:Array.isArray(s)?[...s,r]:[s,r]}return t}const Is=e=>JSON.stringify(Object.entries(e.headers??{}));function cn(e){const t=e.handle,n=e.disconnect,r=e.close,o={interface:e.interface,app:String(e.label),port:Number(e.port)};let s=1;return{spec:o,handle:a=>new Promise((l,c)=>{const d=s++;let u,f=!1;const h={head(p,$){u=nr(()=>{f||n(d)}),l({status:p,headers:xs(JSON.parse($)),body:u.stream})},chunk(p){if(!(!u||u.push(p.slice())))return u.ready()},end(p){f=!0,p?u?.fail(new Error(p)):u?.end()}};t(d,a.method,a.url,Is(a),a.body??void 0,h).then(()=>{u||c(new Error("The Python app finished without a response."))},p=>{u?u.fail(p):c(p)})}),async close(){try{await r()}finally{e.destroy?.()}}}}async function Ds(e,t){const n=e.pyimport("bfwc.serve").start_server;return cn(await n(t.interface,t.app,t.port,!!t.factory,t.appDir))}async function qs(e){const t=e.pyimport("bfwc.serve").start_requested;return cn(await t())}function dt(e,t){let n=new Jt,r,o,s,i,a=!1;const l=$=>{if(!a){r?.flush(),a=!0,s!==void 0&&e({type:"unlisten",port:s});for(const y of i?.listening??[])e({type:"unlisten",port:y});i?.closeAll(),e({type:"exit",code:$})}},c={post:e,io:{stdout:$=>!a&&e({type:"stdout",data:$}),stderr:$=>!a&&e({type:"stderr",data:$})},get exited(){return a},exit:l,mounted($){n=void 0,r=$},get takenPorts(){return u.taken}},d=async($,y=Ln($))=>{const w=o;o=void 0,u.cancelAll();try{i?.stop()}catch{}try{await w?.close()}finally{l(y)}},u=rr({post:e,handlerFor:$=>o&&$===s?o.handle:i?.handlerFor($),onListenFailed($){if($===s)s=void 0;else if(!i?.listening.has($))return;c.io.stderr(f.addressInUse($)),d("SIGTERM",1)}}),f=t(c),h=$=>{n?ir(n,$):r?.apply($)};async function p($){const{snapshot:y}=$;y.pack?bt(n,y):h(y.ops);for(const A of $.ports)u.taken.add(A);const w=f.plan($,n);if(!w.ok)return c.io.stderr(w.message),l(w.code);if(w.port!==void 0&&u.taken.has(w.port))return c.io.stderr(f.addressInUse(w.port)),l(1);const v=await w.run(n);if(v.kind==="exited")return l(v.code);if(v.kind==="running")return i=v.ports,l(await v.done);const{port:E}=v.server;if(a||u.taken.has(E))return await v.server.close(),a||c.io.stderr(f.addressInUse(E)),l(1);o=v.server,s=E,u.taken.add(E),e({type:"listen",port:E}),c.io.stderr(v.banner)}return{receive($){if(!(u.receive($)||f.receive?.($)))switch($.type){case"prime":return bt(n,$.snapshot),e({type:"primed"});case"start":p($).catch(y=>{c.io.stderr(`${y instanceof Error?y.stack??y.message:String(y)}
`),l(1)});return;case"fs":return h($.ops);case"kill":return void d($.signal);case"stdin":return f.stdin?.($.data);case"socket-open":case"socket-accept":return e({type:"socket-close",connId:$.connId});default:return}}}}const Ls=String.raw`
import atexit
import os
import runpy
import sys
import traceback

from bfwc.serve import ServeRequested, request_serve


def bootstrap(env, cwd):
    # Python's own defaults (HOME, …) stay unless the process env replaces them.
    os.environ.update(env)
    os.environ.setdefault("PYTHONDONTWRITEBYTECODE", "1")
    sys.dont_write_bytecode = True
    os.makedirs(cwd, exist_ok=True)
    os.chdir(cwd)
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(line_buffering=True)
        except Exception:
            pass


def _exit_code(error):
    code = error.code
    if code is None:
        return 0
    if isinstance(code, int):
        return code
    print(code, file=sys.stderr)
    return 1


def _flush():
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.flush()
        except Exception:
            pass


def _run(kind, target):
    if kind == "script":
        path = os.path.abspath(target)
        if not os.path.isfile(path):
            print("python: can't open file %r: [Errno 2] No such file or directory" % target, file=sys.stderr)
            return 2
        sys.path.insert(0, os.path.dirname(path))
        runpy.run_path(path, run_name="__main__")
    elif kind == "module":
        sys.path.insert(0, os.getcwd())
        runpy.run_module(target, run_name="__main__", alter_sys=True)
    else:
        sys.path.insert(0, "")
        exec(compile(target, "<string>", "exec"), {"__name__": "__main__", "__builtins__": __builtins__})
    return 0


def run_main(kind, target, argv):
    sys.argv = list(argv)
    serving = False
    try:
        return _run(kind, target)
    except ServeRequested as request:
        request_serve(request)
        serving = True
        return "serve"
    except SystemExit as error:
        return _exit_code(error)
    except BaseException:
        traceback.print_exc()
        return 1
    finally:
        if not serving:
            try:
                atexit._run_exitfuncs()
            except BaseException:
                traceback.print_exc()
        _flush()
`,Ms=String.raw`
import asyncio
import importlib
import io
import json
import os
import sys
import traceback
from urllib.parse import unquote, unquote_to_bytes

from pyodide.ffi import to_js


class ServeRequested(BaseException):
    """Serve this app (unwinds the program like SystemExit)."""

    def __init__(self, interface, app, port, factory=False, app_dir=None, lifespan="auto"):
        super().__init__(interface, app, port)
        self.interface, self.app, self.port = interface, app, int(port)
        self.factory, self.app_dir, self.lifespan = factory, app_dir, lifespan


class ClientDisconnected(OSError):
    pass


_requested = None


def request_serve(request):
    global _requested
    _requested = request


def _resolve(module_name, attr, factory):
    module = importlib.import_module(module_name)
    names = [attr] if attr else ["app", "application", "create_app", "make_app"]
    for name in names:
        obj = module
        try:
            for part in name.split("."):
                obj = getattr(obj, part)
        except AttributeError:
            continue
        if factory or (not attr and name in ("create_app", "make_app")):
            obj = obj()
        return obj
    raise ImportError("Could not find an application in module %r (looked for %s)." % (module_name, ", ".join(names)))


def load_app(target, factory=False, app_dir=None):
    sys.path.insert(0, os.path.abspath(app_dir) if app_dir else os.getcwd())
    module_name, _, attr = target.partition(":")
    return _resolve(module_name, attr, factory)


def _headers_json(headers):
    out = []
    for name, value in headers:
        name = name.decode("latin-1") if isinstance(name, (bytes, bytearray)) else str(name)
        value = value.decode("latin-1") if isinstance(value, (bytes, bytearray)) else str(value)
        out.append([name, value])
    return json.dumps(out)


class _Exchange:
    """One response: the head once, body chunks, end once."""

    def __init__(self, respond):
        self.respond = respond
        self.started = False
        self.ended = False

    def head(self, status, headers):
        if self.started:
            raise RuntimeError("The app sent the response start twice.")
        self.started = True
        self.respond.head(int(status), _headers_json(headers))

    def chunk(self, data):
        """Send body bytes; returns an awaitable while the reader is behind, else None."""
        if data:
            return self.respond.chunk(to_js(bytes(data)))
        return None

    def end(self, error=None):
        if not self.ended:
            self.ended = True
            self.respond.end(error)

    def fail(self, error_text):
        if not self.started:
            self.head(500, [(b"content-type", b"text/plain; charset=utf-8")])
            self.chunk(error_text.encode("utf-8"))
            self.end()
        else:
            self.end(error_text.splitlines()[-1] if error_text else "error")


class Server:
    def __init__(self, interface, app, port, label, lifespan="auto"):
        self.interface = interface
        self.app = app
        self.port = port
        self.label = label
        self.lifespan_mode = lifespan
        self.state = {}
        self.disconnects = {}
        self.lifespan = None

    # -- lifespan (ASGI) -------------------------------------------------
    async def startup(self):
        if self.interface != "asgi" or self.lifespan_mode == "off":
            return
        inbox = asyncio.Queue()
        outbox = asyncio.Queue()
        scope = {"type": "lifespan", "asgi": {"version": "3.0", "spec_version": "2.0"}, "state": self.state}

        async def run():
            error = None
            try:
                await self.app(scope, inbox.get, outbox.put)
            except BaseException as raised:
                error = raised
            finally:
                # The app is done with lifespan (returned, raised, or finished shutdown).
                await outbox.put({"type": "_returned", "error": error})

        task = asyncio.ensure_future(run())
        await inbox.put({"type": "lifespan.startup"})
        message = await outbox.get()
        if message["type"] == "lifespan.startup.failed":
            raise RuntimeError("Application startup failed: %s" % message.get("message", ""))
        if message["type"] == "lifespan.startup.complete":
            self.lifespan = (task, inbox, outbox)
        elif self.lifespan_mode == "on":
            raise RuntimeError("The app does not support the ASGI lifespan protocol: %r" % (message.get("error"),))

    async def close(self):
        if not self.lifespan:
            return
        task, inbox, outbox = self.lifespan
        self.lifespan = None
        await inbox.put({"type": "lifespan.shutdown"})
        try:
            await asyncio.wait_for(outbox.get(), 5)
        except Exception:
            pass

    # -- requests ----------------------------------------------------------
    def disconnect(self, req_id):
        event = self.disconnects.get(req_id)
        if event is not None:
            event.set()

    async def handle(self, req_id, method, target, headers_json, body, respond):
        exchange = _Exchange(respond)
        headers = json.loads(headers_json)
        payload = body.to_bytes() if body is not None else b""
        try:
            if self.interface == "asgi":
                await self._asgi(req_id, method, target, headers, payload, exchange)
            else:
                self._wsgi(method, target, headers, payload, exchange)
        except ClientDisconnected:
            pass  # the reader hung up: nothing to report
        except BaseException:
            text = traceback.format_exc()
            print(text, file=sys.stderr)
            exchange.fail(text)
        finally:
            self.disconnects.pop(req_id, None)
            exchange.end()

    async def _asgi(self, req_id, method, target, headers, payload, exchange):
        path, _, query = target.partition("?")
        disconnected = asyncio.Event()
        self.disconnects[req_id] = disconnected
        scope = {
            "type": "http",
            "asgi": {"version": "3.0", "spec_version": "2.3"},
            "http_version": "1.1",
            "method": method.upper(),
            "scheme": "http",
            "path": unquote(path),
            "raw_path": path.encode("latin-1"),
            "query_string": query.encode("latin-1"),
            "root_path": "",
            "headers": [(name.lower().encode("latin-1"), value.encode("latin-1")) for name, value in headers],
            "client": ("127.0.0.1", 0),
            "server": ("localhost", self.port),
            "state": dict(self.state),
        }
        sent_body = False

        async def receive():
            nonlocal sent_body
            if not sent_body:
                sent_body = True
                return {"type": "http.request", "body": payload, "more_body": False}
            await disconnected.wait()
            return {"type": "http.disconnect"}

        async def send(message):
            kind = message["type"]
            if disconnected.is_set():
                raise ClientDisconnected("The client disconnected.")
            if kind == "http.response.start":
                exchange.head(message["status"], message.get("headers", []))
            elif kind == "http.response.body":
                if not exchange.started:
                    raise RuntimeError("The app sent a response body before the response start.")
                waiter = exchange.chunk(message.get("body", b""))
                if not message.get("more_body", False):
                    exchange.end()
                    disconnected.set()
                elif waiter is not None:
                    await waiter

        await self.app(scope, receive, send)
        if not exchange.started:
            raise RuntimeError("The ASGI app returned without sending a response.")

    def _wsgi(self, method, target, headers, payload, exchange):
        path, _, query = target.partition("?")
        environ = {
            "REQUEST_METHOD": method.upper(),
            "SCRIPT_NAME": "",
            "PATH_INFO": unquote_to_bytes(path).decode("latin-1"),
            "QUERY_STRING": query,
            "SERVER_NAME": "localhost",
            "SERVER_PORT": str(self.port),
            "SERVER_PROTOCOL": "HTTP/1.1",
            "REMOTE_ADDR": "127.0.0.1",
            "wsgi.version": (1, 0),
            "wsgi.url_scheme": "http",
            "wsgi.input": io.BytesIO(payload),
            "wsgi.errors": sys.stderr,
            "wsgi.multithread": False,
            "wsgi.multiprocess": False,
            "wsgi.run_once": False,
        }
        for name, value in headers:
            key = name.upper().replace("-", "_")
            if key in ("CONTENT_TYPE", "CONTENT_LENGTH"):
                environ[key] = value
            else:
                key = "HTTP_" + key
                environ[key] = environ[key] + "," + value if key in environ else value
        if payload and "CONTENT_LENGTH" not in environ:
            environ["CONTENT_LENGTH"] = str(len(payload))
        pending = {}

        def start_response(status, response_headers, exc_info=None):
            if exc_info and exchange.started:
                raise exc_info[1].with_traceback(exc_info[2])
            pending["status"] = int(status.split(" ", 1)[0])
            pending["headers"] = list(response_headers)
            return write

        def send_head():
            if not exchange.started:
                exchange.head(pending["status"], pending["headers"])

        def write(data):
            send_head()
            exchange.chunk(data)

        result = self.app(environ, start_response)
        try:
            for data in result:
                if data:
                    send_head()
                    exchange.chunk(data)
            send_head()
        finally:
            close = getattr(result, "close", None)
            if close:
                close()
        exchange.end()


async def start_server(interface, target, port, factory=False, app_dir=None, lifespan="auto"):
    app = load_app(target, factory, app_dir) if isinstance(target, str) else target
    label = target if isinstance(target, str) else getattr(target, "__name__", type(target).__name__)
    server = Server(interface, app, port, label, lifespan)
    await server.startup()
    return server


async def start_requested():
    """The server a program asked for (run_main returned "serve")."""
    request = _requested
    if request is None:
        raise RuntimeError("No app was requested to be served.")
    return await start_server(request.interface, request.app, request.port, request.factory, request.app_dir, request.lifespan)
`,Us=String.raw`
import asyncio
import errno as _errno
import io
import socket as _socket

from pyodide.ffi import to_js

try:
    from pyodide.ffi import can_run_sync, run_sync
except ImportError:  # an older Pyodide
    def can_run_sync():
        return False

    def run_sync(awaitable):
        raise RuntimeError("run_sync is unavailable")

_original_socket = _socket.socket
_TIMEOUT = "timeout"


def _transport():
    import _bfwc_tcp

    return _bfwc_tcp


def _bytes(chunk):
    return b"" if chunk is None else chunk.to_bytes()


def _block(awaitable):
    if can_run_sync():
        return run_sync(awaitable)
    raise BlockingIOError(
        "Blocking sockets need JSPI (WebAssembly stack switching), which this browser or call path lacks; "
        "use bfwc.vsocket.open_connection() from asyncio code instead."
    )


def _ms(timeout):
    return None if timeout is None else int(timeout * 1000)


def _refused(host, port, error):
    message = str(error)
    if "timed out" in message:
        return _socket.timeout("timed out connecting to %s:%d" % (host, port))
    return ConnectionRefusedError(_errno.ECONNREFUSED, "Connection refused (%s:%d): %s" % (host, port, message))


class _SocketIO(io.RawIOBase):
    def __init__(self, sock):
        self._sock = sock

    def readable(self):
        return True

    def writable(self):
        return True

    def readinto(self, buffer):
        return self._sock.recv_into(buffer)

    def write(self, data):
        self._sock.sendall(data)
        return len(data)


class VirtualSocket:
    """A stream socket on the virtual network (AF_INET/AF_INET6, SOCK_STREAM)."""

    def __init__(self, family=_socket.AF_INET, type=_socket.SOCK_STREAM, proto=0, fileno=None):
        self.family, self.type, self.proto = family, type, proto
        self._conn = None
        self._peer = None
        self._pending = b""
        self._timeout = _socket.getdefaulttimeout()
        self._read_closed = False
        self._write_closed = False

    # connection
    def connect(self, address):
        host, port = str(address[0]), int(address[1])
        try:
            self._conn = _block(_transport().connect(host, port, _ms(self._timeout)))
        except BlockingIOError:
            raise
        except Exception as error:
            raise _refused(host, port, error) from None
        self._peer = (host, port)

    def connect_ex(self, address):
        try:
            self.connect(address)
            return 0
        except OSError as error:
            return error.errno or _errno.ECONNREFUSED

    def close(self):
        if self._conn is not None:
            _transport().close(self._conn)
            self._conn = None

    def shutdown(self, how):
        self._check()
        if how in (_socket.SHUT_RD, _socket.SHUT_RDWR):
            self._read_closed = True
        if how in (_socket.SHUT_WR, _socket.SHUT_RDWR):
            self._write_closed = True
            # A real half-close when the transport has one; else the peer hears nothing until close().
            _transport().shutdown(self._conn)
        if how == _socket.SHUT_RDWR:
            self.close()

    def detach(self):
        conn, self._conn = self._conn, None
        return -1 if conn is None else conn

    def _check(self):
        if self._conn is None:
            raise OSError(_errno.EBADF, "Bad file descriptor")

    # data
    def sendall(self, data, flags=0):
        self._check()
        if self._write_closed:
            raise BrokenPipeError(_errno.EPIPE, "Broken pipe")
        _block(_transport().send(self._conn, to_js(bytes(data))))

    def send(self, data, flags=0):
        self.sendall(data)
        return len(data)

    def recv(self, bufsize, flags=0):
        self._check()
        if self._read_closed:
            return b""
        if not self._pending:
            chunk = _block(_transport().recv(self._conn, bufsize, _ms(self._timeout)))
            if isinstance(chunk, str) and chunk == _TIMEOUT:
                if self._timeout == 0:
                    raise BlockingIOError(_errno.EAGAIN, "Resource temporarily unavailable")
                raise _socket.timeout("timed out")
            self._pending = _bytes(chunk)
        data, self._pending = self._pending[:bufsize], self._pending[bufsize:]
        return data

    def recv_into(self, buffer, nbytes=0, flags=0):
        view = memoryview(buffer)
        data = self.recv(nbytes or len(view))
        view[: len(data)] = data
        return len(data)

    def makefile(self, mode="r", buffering=None, *, encoding=None, errors=None, newline=None):
        raw = _SocketIO(self)
        if "r" in mode and "w" in mode:
            stream = io.BufferedRWPair(raw, raw)
        elif "w" in mode:
            stream = io.BufferedWriter(raw)
        else:
            stream = io.BufferedReader(raw)
        return stream if "b" in mode else io.TextIOWrapper(stream, encoding=encoding, errors=errors, newline=newline)

    # timeouts: None blocks, 0.0 is non-blocking, t > 0 waits t seconds
    def settimeout(self, value):
        self._timeout = None if value is None else float(value)

    def gettimeout(self):
        return self._timeout

    def setblocking(self, flag):
        self._timeout = None if flag else 0.0

    def getblocking(self):
        return self._timeout != 0.0

    # options, accepted and ignored: there is no kernel socket underneath
    def setsockopt(self, *args):
        pass

    def getsockopt(self, *args):
        return 0

    def getpeername(self):
        return self._peer

    def getsockname(self):
        return ("127.0.0.1", 0)

    def fileno(self):
        return -1

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


class _Socket(VirtualSocket):
    """What socket.socket becomes: virtual for TCP, the original for everything else."""

    def __new__(cls, family=_socket.AF_INET, type=_socket.SOCK_STREAM, proto=0, fileno=None):
        if fileno is None and family in (_socket.AF_INET, _socket.AF_INET6) and type & _socket.SOCK_STREAM:
            return super().__new__(cls)
        return _original_socket(family, type, proto, fileno)


def create_connection(address, timeout=_socket._GLOBAL_DEFAULT_TIMEOUT, source_address=None, **kwargs):
    sock = VirtualSocket()
    if timeout is not _socket._GLOBAL_DEFAULT_TIMEOUT:
        sock.settimeout(timeout)
    sock.connect(address)
    return sock


def getaddrinfo(host, port, family=0, type=0, proto=0, flags=0):
    """One IPv4 stream address for the host as given; the transport decides whether it is reachable (localhost only)."""
    try:
        number = int(port or 0)
    except (TypeError, ValueError):
        number = _socket.getservbyname(port) if isinstance(port, str) else 0
    return [(_socket.AF_INET, _socket.SOCK_STREAM, _socket.IPPROTO_TCP, "", (host or "localhost", number))]


class VirtualStreamReader:
    def __init__(self, conn):
        self._conn = conn
        self._buffer = b""
        self._eof = False

    async def _fill(self, size):
        if self._eof:
            return False
        chunk = _bytes(await _transport().recv(self._conn, size, None))
        if not chunk:
            self._eof = True
            return False
        self._buffer += chunk
        return True

    async def read(self, n=-1):
        if not self._buffer:
            await self._fill(65536 if n < 0 else n)
        if n < 0:
            while await self._fill(65536):
                pass
            n = len(self._buffer)
        data, self._buffer = self._buffer[:n], self._buffer[n:]
        return data

    async def readexactly(self, n):
        while len(self._buffer) < n:
            if not await self._fill(n - len(self._buffer)):
                raise asyncio.IncompleteReadError(self._buffer, n)
        data, self._buffer = self._buffer[:n], self._buffer[n:]
        return data

    async def readline(self):
        while b"\n" not in self._buffer and await self._fill(65536):
            pass
        index = self._buffer.find(b"\n")
        end = len(self._buffer) if index < 0 else index + 1
        data, self._buffer = self._buffer[:end], self._buffer[end:]
        return data

    def at_eof(self):
        return self._eof and not self._buffer


class VirtualStreamWriter:
    def __init__(self, conn):
        self._conn = conn
        self._queued = []
        self._closing = None

    def write(self, data):
        if self._closing is not None:
            raise ConnectionResetError("The writer is closed.")
        self._queued.append(bytes(data))

    async def drain(self):
        while self._queued:
            await _transport().send(self._conn, to_js(self._queued.pop(0)))

    async def _finish(self):
        try:
            await self.drain()
        finally:
            _transport().close(self._conn)

    def close(self):
        """Close once everything written so far is sent."""
        if self._closing is None:
            self._closing = asyncio.ensure_future(self._finish())

    async def wait_closed(self):
        if self._closing is not None:
            await self._closing

    def is_closing(self):
        return self._closing is not None


async def open_connection(host, port):
    try:
        conn = await _transport().connect(str(host), int(port), None)
    except Exception as error:
        raise _refused(str(host), int(port), error) from None
    return VirtualStreamReader(conn), VirtualStreamWriter(conn)


def install():
    """Route TCP sockets to the virtual transport: create_connection (pg8000), socket.socket + getaddrinfo (redis-py)."""
    _socket.create_connection = create_connection
    _socket.socket = _Socket
    _socket.getaddrinfo = getaddrinfo
`,js=String.raw`
import asyncio
import sys

NO_THREADS = (
    "anyio.from_thread is unavailable in the browser runtime: Pyodide has no threads, "
    "so to_thread work runs inline on the event loop and cannot wait for it. Make the caller async instead."
)


async def _asyncio_to_thread(func, /, *args, **kwargs):
    return func(*args, **kwargs)


async def _anyio_run_sync(func, *args, abandon_on_cancel=False, cancellable=None, limiter=None):
    return func(*args)


def _no_from_thread(*args, **kwargs):
    raise RuntimeError(NO_THREADS)


def install():
    asyncio.to_thread = _asyncio_to_thread
    try:
        import anyio.to_thread
        import anyio.from_thread
    except ImportError:
        return
    anyio.to_thread.run_sync = _anyio_run_sync
    anyio.from_thread.run = _no_from_thread
    anyio.from_thread.run_sync = _no_from_thread
`,Fs=String.raw`
import os

ARTIFACT_DIR = ${JSON.stringify(He)}


def _control():
    try:
        import _bfwc_training
    except ImportError:
        raise RuntimeError("bfwc.training: this process is not a training service") from None
    return _bfwc_training


def _wait(awaitable):
    try:
        from pyodide.ffi import can_run_sync, run_sync
    except ImportError:
        return None
    if can_run_sync():
        return run_sync(awaitable)
    return None


def artifact_dir(*parts):
    """A directory under the artifact root (created); its files outlive the run, outside the project."""
    path = os.path.normpath(os.path.join(ARTIFACT_DIR, *parts))
    if path != ARTIFACT_DIR and not path.startswith(ARTIFACT_DIR + "/"):
        raise ValueError("bfwc.training.artifact_dir: %r is outside %s" % (os.path.join(*parts) if parts else "", ARTIFACT_DIR))
    os.makedirs(path, exist_ok=True)
    return path


def log(step, loss=None, **metrics):
    """One metrics line: step=<n> loss=<x> name=value ..."""
    fields = ["step=%d" % int(step)]
    if loss is not None:
        fields.append("loss=%.6g" % float(loss))
    fields += ["%s=%s" % (name, value) for name, value in metrics.items()]
    print(" ".join(fields), flush=True)


def checkpoint_requested():
    """True once the runtime asked this run to checkpoint (it is stopping): save, then exit."""
    control = _control()
    if control.should_yield():
        _wait(control.tick())
    return bool(control.checkpoint_requested())


def save():
    """Replace the kept artifacts with the artifact directory now (also done at exit).

    Returns True once the page confirmed it committed the save. Returns False
    when the save was sent but is not confirmed: this Python has no JSPI
    (pyodide.ffi.run_sync) to wait for the page, the page does not acknowledge
    saves (a failure is then not raised here), or a newer save replaced it in
    the page's queue. Raises RuntimeError when the page refused or failed it.
    """
    result = _wait(_control().save())
    if result is None:
        return False
    if result.error:
        raise RuntimeError("bfwc.training.save: " + str(result.error))
    return bool(result.confirmed)
`,Bs=String.raw`
"""The browser runtime's uvicorn: run() serves the app on a virtual port, request-driven."""
from bfwc.serve import ServeRequested

__version__ = "0.0.0+bfwc"


class Config:
    def __init__(self, app, host="127.0.0.1", port=8000, factory=False, interface="auto", app_dir=None, lifespan="auto", **kwargs):
        if interface == "asgi2":
            raise ValueError("ASGI 2 (double-callable) apps are not supported by the browser runtime; use an ASGI 3 app.")
        self.app = app
        self.host = host
        self.port = int(port)
        self.factory = factory
        self.interface = "wsgi" if interface == "wsgi" else "asgi"
        self.app_dir = app_dir
        self.lifespan = lifespan


class Server:
    def __init__(self, config):
        self.config = config
        self.should_exit = False

    def run(self, sockets=None):
        config = self.config
        raise ServeRequested(config.interface, config.app, config.port, config.factory, config.app_dir, config.lifespan)

    async def serve(self, sockets=None):
        self.run(sockets)


def run(app, *, host="127.0.0.1", port=8000, factory=False, interface="auto", app_dir=None, lifespan="auto", **kwargs):
    Server(Config(app, host=host, port=port, factory=factory, interface=interface, app_dir=app_dir, lifespan=lifespan)).run()


def main():
    raise SystemExit("Run uvicorn from the command line (uvicorn module:app); the runtime reads that command line itself.")
`,Gs=String.raw`
class UvicornWorker:
    """Named by gunicorn's -k option; the runtime reads it from the command line and serves ASGI."""
`,Ws=String.raw`
"""The browser runtime serves WSGI apps itself; gunicorn is importable but never runs."""
__version__ = "0.0.0+bfwc"
version_info = (0, 0, 0)
`,xe="/opt/bfwc",Hs={"bfwc/__init__.py":"","bfwc/run.py":Ls,"bfwc/serve.py":Ms,"bfwc/threads.py":js,"bfwc/training.py":Fs,"bfwc/vsocket.py":Us,"uvicorn/__init__.py":Bs,"uvicorn/workers.py":Gs,"gunicorn/__init__.py":Ws};function Vs(e){for(const[t,n]of Object.entries(Hs)){const r=`${xe}/${t}`;e.FS.mkdirTree(r.slice(0,r.lastIndexOf("/"))),e.FS.writeFile(r,n)}e.runPython(`import sys
if ${JSON.stringify(xe)} not in sys.path: sys.path.insert(0, ${JSON.stringify(xe)})`)}const Qs=new TextDecoder;function ut(e,t){return n=>{const r=L(t,n);if(!(!e.FS.analyzePath(r).exists||e.FS.isDir(e.FS.stat(r).mode)))return Qs.decode(e.FS.readFile(r))}}const dn=e=>e.map(Un).filter(t=>!!t),un=e=>[e.PIP_INDEX_URL,...(e.PIP_EXTRA_INDEX_URL??"").split(/\s+/)].filter(t=>!!t);async function Ie(e,t,n,r){const o=e.toPy({kind:t,target:n,argv:[...r]});try{const s=await e.runPythonAsync(`from bfwc.run import run_main
run_main(kind, target, argv)`,{globals:o});return s==="serve"?"serve":typeof s=="number"?s:0}finally{o.destroy?.()}}async function At(e,t,n){if(t)try{const r=e.pyimport("pyodide.code").find_imports,o=r(t),s=o.toJs?.()??[];o.destroy?.();const i=s.filter(a=>!n.provided.imports.has(a.split(".")[0]));if(!i.length)return;await e.loadPackagesFromImports(i.map(a=>`import ${a}`).join(`
`),{messageCallback:()=>{},errorCallback:a=>n.io.stderr(`${a}
`)})}catch(r){n.io.stderr(`${r instanceof Error?r.message:String(r)}
`)}}async function zs(e,t,n){const r=i=>n.io.stderr(`${i}
`),o=i=>i.declined.forEach(({reason:a})=>r(`Declined: ${a}`));for(const i of n.installs)try{o(await Ve(e,dn(i.specs),{indexUrls:i.indexUrls,log:r,provided:n.provided.packages}))}catch(a){r(`Warning: could not repeat this session's earlier pip install of ${i.specs.join(" ")}: ${a instanceof Error?a.message.trim().split(`
`).pop():String(a)}`)}const s=zt(ut(e,n.cwd),t);s.length&&o(await Ve(e,s,{indexUrls:un(n.env),log:r,provided:n.provided.packages})),e.pyimport("bfwc.threads").install()}async function Ks(e,t,n){const r=ut(e,n.cwd),o=t.projects.flatMap(c=>{const d=L(n.cwd,c),u=zt(r,d);return u.length||n.io.stderr(`${c}: no dependencies declared (pyproject.toml [project] dependencies or requirements.txt); its own code runs from the project directory as is.
`),u}),s=[...dn(t.packages),...t.files.flatMap(c=>Mn(r,L(n.cwd,c))),...o],i=[...t.indexUrls,...un(n.env)],a=await Ve(e,s,{indexUrls:i,log:c=>n.io.stderr(`${c}
`),provided:n.provided.packages});for(const c of ws(a))(c.startsWith("Declined")?n.io.stderr:n.io.stdout)(`${c}
`);const l=s.filter(c=>a.installed.includes(c.name)).map(c=>c.spec);return l.length&&n.io.installed?.({specs:l,indexUrls:i}),a.declined.length?1:0}async function Ys(e,t,n){const r=a=>({kind:"exited",code:a});if(t.kind==="install")return e.pyimport("bfwc.threads").install(),r(await Ks(e,t,n));const o=t.kind==="serve"&&t.server.appDir?L(n.cwd,t.server.appDir):n.cwd;if(await zs(e,o,n),t.kind==="serve")return{kind:"serving",server:await Ds(e,t.server)};const s=ut(e,n.cwd);let i;return t.kind==="script"?(await At(e,s(t.path),n),i=await Ie(e,"script",t.path,t.argv)):t.kind==="code"?(await At(e,t.code,n),i=await Ie(e,"code",t.code,t.argv)):i=await Ie(e,"module",t.module,t.argv),i==="serve"?{kind:"serving",server:await qs(e)}:r(i)}const fn=64*1024;class Js{channel;highWaterMark;queue=[];unacked=0;ended=!1;constructor(t,n,r=fn){this.channel=t,this.highWaterMark=r,t.manualFlowControl(),t.onData(o=>{this.queue.push(o),n()}),t.onConsumed(o=>{this.unacked=Math.max(0,this.unacked-o),this.unacked<=this.highWaterMark&&n()}),t.onClose(()=>{this.ended=!0,n()})}get writable(){return this.unacked<=this.highWaterMark}tryRecv(t){const n=this.queue.shift();if(!n)return this.ended?null:void 0;const r=n.byteLength>t?n.subarray(0,t):n;return r!==n&&this.queue.unshift(n.subarray(t)),this.channel.closed||this.channel.consumed(r.byteLength),r}send(t){this.channel.send(t),this.unacked+=t.byteLength}close(){this.ended=!0,this.queue.length=0,this.channel.close()}}const Xs=new Set(["localhost","127.0.0.1","::1","0.0.0.0",""]),Rt=e=>{const t=e.wakeReader;e.wakeReader=void 0,t?.();for(const n of e.wakeSenders.splice(0))n()};function Zs(e,t=fn){const n=new Map;let r=1;const o=s=>{const i=n.get(s);if(!i)throw new Error(`Bad file descriptor: connection ${s} is closed.`);return i};return{async connect(s,i){if(!Xs.has(s.toLowerCase()))throw new Error(`connect ECONNREFUSED ${s}:${i} (only localhost is reachable in the browser runtime)`);const a=await e(i);if(!a)throw new Error(`connect ECONNREFUSED ${s}:${i}`);const l=r++,c={wakeSenders:[]},d=Object.assign(c,{endpoint:new Js(a,()=>Rt(c),t)});return n.set(l,d),l},async send(s,i){const a=o(s),{endpoint:l}=a;if(l.ended)throw new Error("Broken pipe: the connection is closed.");for(l.send(i);!l.writable&&!l.ended;)await new Promise(c=>a.wakeSenders.push(c))},async recv(s,i){const a=o(s);for(;;){const l=a.endpoint.tryRecv(i);if(l!==void 0)return l;await new Promise(c=>a.wakeReader=c)}},close(s){const i=n.get(s);i&&(i.endpoint.close(),Rt(i),n.delete(s))}}}function eo(e){const t=st(e);return{transport:Zs(n=>t.dial(n)),receive:n=>t.receive(n)}}const to="_bfwc_tcp",_e="timeout",Nt=e=>new Promise(t=>setTimeout(()=>t(_e),e));function no(e){const t=new Map;return{async connect(n,r,o){const s=e.connect(n,r);if(o==null)return s;const i=await Promise.race([s,Nt(o)]);if(i===_e)throw s.then(a=>e.close(a),()=>{}),new Error("timed out");return i},send:(n,r)=>Promise.resolve(e.send(n,r.slice())),async recv(n,r,o){const s=t.get(n)??e.recv(n,r);t.set(n,s);const i=o==null?await s:await Promise.race([s,Nt(o)]);return i===_e?_e:(t.delete(n),i??void 0)},shutdown:n=>e.shutdown?.(n),close(n){t.delete(n),e.close(n)}}}function ro(e,t){e.registerJsModule(to,no(t)),e.runPython(`import bfwc.vsocket
bfwc.vsocket.install()`)}const so="_bfwc_training",oo=50,io=12e4;function*pn(e,t,n=""){for(const r of e.readdir(t)){if(r==="."||r==="..")continue;const o=`${t}/${r}`,s=n?`${n}/${r}`:r,{mode:i}=e.lstat(o);e.isLink(i)||(e.isDir(i)?yield*pn(e,o,s):e.isFile(i)&&(yield[s,o]))}}const ao=e=>e.analyzePath(He).exists?[...pn(e,He)]:[];function lo(e){let t=!1,n,r=0,o=0;const s=new Map;async function i(a=!1){if(!n)return{ok:!1,error:"Not a training process.",confirmed:!1};const{py:l,options:c}=n,d=++r;let u;try{if(u=ao(l.FS),a&&u.length===0)return{ok:!0,confirmed:!1};for(const[h,p]of u){const $=l.FS.readFile(p);e({type:"training-artifact",saveId:d,path:h,bytes:$},[$.buffer])}}catch(h){return{ok:!1,error:`Could not read the artifacts: ${h instanceof Error?h.message:String(h)}`,confirmed:!1}}const f=c.acks?new Promise(h=>{s.set(d,h),setTimeout(()=>s.get(d)===h&&(s.delete(d),h({ok:!1,error:"The page did not acknowledge the save.",confirmed:!1})),io)}):void 0;return e({type:"training-saved",saveId:d,files:u.length}),f??{ok:!0,confirmed:!1}}return{receive(a){return sr(a)?a.type==="checkpoint"?(t=!0,!0):(s.get(a.saveId)?.(a.superseded?{ok:!0,confirmed:!1,superseded:!0}:{ok:a.ok,error:a.error,confirmed:a.ok}),s.delete(a.saveId),!0):!1},install(a,l){n={py:a,options:l,cell:l.flag?new Int32Array(l.flag):void 0};const c=n.cell;a.registerJsModule(so,{checkpoint_requested:()=>t||c!==void 0&&Atomics.load(c,0)!==0,should_yield:()=>{if(c||t)return!1;const d=Date.now();return d-o<oo?!1:(o=d,!0)},tick:()=>new Promise(d=>setTimeout(d,0)),save:()=>i().then(d=>({error:d.ok?"":d.error??"The save failed.",confirmed:d.confirmed}))})},async saveAtExit(a){if(!n)return;const l=await i(!0);l.ok||a(`bfwc.training: the artifacts were not saved: ${l.error??"unknown error"}
`)}}}const co=e=>`[Errno 98] error while attempting to bind on address ('0.0.0.0', ${e}): address already in use
`,uo=e=>/fatal error/i.test(e instanceof Error?e.message:String(e));function Hi(e){const t=[],n=new TextDecoder,r=e.tcp?void 0:eo(e.post),o=e.tcp??r.transport,s=lo((a,l)=>e.post(a,l)),i=a=>t.push(...a.split(/(?<=\n)/).filter(Boolean));return dt(e.post,a=>{async function l(d,u){const f={...d.env,PYTHONDONTWRITEBYTECODE:"1",PYTHONUNBUFFERED:"1",PWD:fe(d.cwd)},h=await e.loadPyodide({indexURL:d.python?.indexURL,env:f}),p=A=>({write:C=>(a.io[A](C.slice()),C.length),isatty:!1});h.setStdout(p("stdout")),h.setStderr(p("stderr")),h.setStdin({stdin:()=>t.shift()??null,isatty:!1}),Vs(h),ro(h,o);const $=d.python?.training;$&&s.install(h,$);const y=await Cs(h,d.python?.extensions??[],e.importModule??ln);Ss(u,h.FS);const w=As(h.FS,A=>{a.exited||e.post({type:"fs",ops:A})});a.mounted({apply:A=>w.quietly(()=>Ts(h.FS,A)),flush:()=>w.flush()});const v=h.pyimport("bfwc.run").bootstrap,E=h.toPy(f);try{v(E,fe(d.cwd))}finally{E.destroy?.()}return{py:h,provided:y}}async function c(d,u,f){const{py:h,provided:p}=await l(d,f);if(a.exited)return{kind:"exited",code:0};const $=await Ys(h,u,{cwd:fe(d.cwd),env:d.env,io:{stdout:a.io.stdout,stderr:a.io.stderr,installed:w=>e.post({type:"python-installed",...w})},installs:d.python?.installs??[],provided:p});if($.kind==="exited")return s.saveAtExit(a.io.stderr).then(()=>$);const y=$.server;return{kind:"serving",server:{port:y.spec.port,handle:fo(y,a),close:()=>y.close()},banner:`Serving ${y.spec.interface.toUpperCase()} app ${y.spec.app} on http://localhost:${y.spec.port} (request-driven)
`}}return{addressInUse:co,plan(d){const u=jn(d.command,d.args,d.env);if(!u.ok)return{ok:!1,message:`${d.command}: ${u.reason}
`,code:2};const f=Fn(u.invocation,fe);return{ok:!0,port:f.kind==="serve"?f.server.port:void 0,run:h=>c(d,f,h)}},stdin:d=>i(d===null?n.decode():typeof d=="string"?d:n.decode(d,{stream:!0})),receive:d=>s.receive(d)||!!r?.receive(d)}})}function fo(e,t){return n=>e.handle(n).catch(r=>{throw uo(r)&&(t.io.stderr(`${r instanceof Error?r.message:String(r)}
`),t.exit(1)),r})}const po=3,$o=64,ho=512;function mo(e){return typeof e=="string"?/[wa+]/.test(e):(e&po)!==0||(e&($o|ho))!==0}function $n(e,t){const{tracker:n,events:r}=an(e,t),o=i=>on(e,i),s={open:e.open,write:e.write,close:e.close,mkdir:e.mkdir,unlink:e.unlink,rmdir:e.rmdir,rename:e.rename,symlink:e.symlink};return e.open=function(i,a,l){const c=s.open.call(this,i,a,l);return mo(a)&&c.path&&r.openedForWrite(c.path),c},e.write=function(i,...a){const l=s.write.call(this,i,...a);return i.path&&r.written(i.path),l},e.close=function(i){const a=i.path;s.close.call(this,i),a&&r.closed(a)},e.mkdir=function(i,a){const l=s.mkdir.call(this,i,a);return r.madeDirectory(o(i)),l},e.unlink=function(i){s.unlink.call(this,i),r.deleted(o(i))},e.rmdir=function(i){s.rmdir.call(this,i),r.deleted(o(i))},e.rename=function(i,a){s.rename.call(this,i,a),r.moved(o(i),o(a))},e.symlink=function(i,a){const l=s.symlink.call(this,i,a);return r.symlinked(o(a)),l},n}const ze=e=>`'${e.replace(/\\/g,"\\\\").replace(/'/g,"\\'")}'`;function te(e,t){return e==null?"null":typeof e=="boolean"||typeof e=="number"?JSON.stringify(e):typeof e=="string"?t?.(e)??ze(e):Array.isArray(e)?`[${e.map(n=>te(n,t)).join(", ")}]`:`[${Object.entries(e).map(([n,r])=>`${te(n)} => ${te(r,t)}`).join(", ")}]`}const go=String.raw`<?php
// Generated by the BuilderForce WebContainers PHP runtime (composer install).
require_once __DIR__ . '/composer/ClassLoader.php';
require_once __DIR__ . '/composer/InstalledVersions.php';
return \Composer\Autoload\ClassLoader::bfwcBoot(require __DIR__ . '/composer/autoload_bfwc.php');
`,yo=String.raw`<?php
namespace Composer\Autoload;

class ClassLoader
{
    private array $psr4 = [];
    private array $psr0 = [];
    private array $classMap = [];
    private static ?self $booted = null;

    /** @internal The generated maps, registered once; their files required once. */
    public static function bfwcBoot(array $maps): self
    {
        if (self::$booted) {
            return self::$booted;
        }
        $loader = new self();
        foreach ($maps['psr4'] as $prefix => $paths) {
            $loader->addPsr4($prefix, $paths);
        }
        foreach ($maps['psr0'] as $prefix => $paths) {
            $loader->add($prefix, $paths);
        }
        $loader->addClassMap($maps['classmap']);
        $loader->register(true);
        self::$booted = $loader;
        foreach ($maps['files'] as $file) {
            require_once $file;
        }
        return $loader;
    }

    public function addPsr4(string $prefix, array|string $paths, bool $prepend = false): void
    {
        $existing = $this->psr4[$prefix] ?? [];
        $this->psr4[$prefix] = $prepend ? array_merge((array) $paths, $existing) : array_merge($existing, (array) $paths);
        krsort($this->psr4);
    }

    public function setPsr4(string $prefix, array|string $paths): void
    {
        $this->psr4[$prefix] = (array) $paths;
        krsort($this->psr4);
    }

    public function add(string $prefix, array|string $paths, bool $prepend = false): void
    {
        $existing = $this->psr0[$prefix] ?? [];
        $this->psr0[$prefix] = $prepend ? array_merge((array) $paths, $existing) : array_merge($existing, (array) $paths);
    }

    public function addClassMap(array $classMap): void
    {
        $this->classMap = array_merge($this->classMap, $classMap);
    }

    public function getPrefixesPsr4(): array
    {
        return $this->psr4;
    }

    public function getPrefixes(): array
    {
        return $this->psr0;
    }

    public function getClassMap(): array
    {
        return $this->classMap;
    }

    public function register(bool $prepend = false): void
    {
        spl_autoload_register([$this, 'loadClass'], true, $prepend);
    }

    public function unregister(): void
    {
        spl_autoload_unregister([$this, 'loadClass']);
    }

    public function loadClass(string $class): ?bool
    {
        $file = $this->findFile($class);
        if ($file === false) {
            return null;
        }
        (static function (string $file) {
            include $file;
        })($file);
        return true;
    }

    public function findFile(string $class): string|false
    {
        if (isset($this->classMap[$class])) {
            return $this->classMap[$class];
        }
        $relative = strtr($class, '\\', '/') . '.php';
        foreach ($this->psr4 as $prefix => $dirs) {
            if (str_starts_with($class, $prefix)) {
                foreach ($dirs as $dir) {
                    $file = rtrim($dir, '/') . '/' . substr($relative, strlen($prefix));
                    if (is_file($file)) {
                        return $file;
                    }
                }
            }
        }
        $position = strrpos($class, '\\');
        $psr0 = $position === false ? strtr($class, '_', '/') . '.php' : strtr(substr($class, 0, $position + 1), '\\', '/') . strtr(substr($class, $position + 1), '_', '/') . '.php';
        foreach ($this->psr0 as $prefix => $dirs) {
            if ($prefix === '' || str_starts_with($class, $prefix)) {
                foreach ($dirs as $dir) {
                    if (is_file($file = rtrim($dir, '/') . '/' . $psr0)) {
                        return $file;
                    }
                }
            }
        }
        return false;
    }

    public static function getRegisteredLoaders(): array
    {
        return self::$booted ? [dirname(__DIR__) => self::$booted] : [];
    }
}
`,_o=String.raw`<?php
namespace Composer;

class InstalledVersions
{
    private static ?array $installed = null;

    private static function data(): array
    {
        return self::$installed ??= require __DIR__ . '/installed.php';
    }

    public static function getInstalledPackages(): array
    {
        return array_keys(self::data()['versions']);
    }

    public static function isInstalled(string $packageName, bool $includeDevRequirements = true): bool
    {
        $entry = self::data()['versions'][$packageName] ?? null;
        return $entry !== null && ($includeDevRequirements || !$entry['dev_requirement']);
    }

    public static function getVersion(string $packageName): ?string
    {
        return self::entry($packageName)['version'] ?? null;
    }

    public static function getPrettyVersion(string $packageName): ?string
    {
        return self::entry($packageName)['pretty_version'] ?? null;
    }

    public static function getReference(string $packageName): ?string
    {
        return self::entry($packageName)['reference'] ?? null;
    }

    public static function getInstallPath(string $packageName): ?string
    {
        return self::entry($packageName)['install_path'] ?? null;
    }

    public static function getRootPackage(): array
    {
        return self::data()['root'];
    }

    public static function getRawData(): array
    {
        return self::data();
    }

    private static function entry(string $packageName): array
    {
        $entry = self::data()['versions'][$packageName] ?? null;
        if ($entry === null) {
            throw new \OutOfBoundsException('Package "' . $packageName . '" is not installed');
        }
        return $entry;
    }
}
`,wo=/^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_\x80-￿][A-Za-z0-9_\x80-￿]*)/gm,bo=/^\s*namespace\s+([A-Za-z_\\][A-Za-z0-9_\\]*)\s*[;{]/m;function vo(e){const t=e.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*(\/\/|#).*$/gm,""),n=bo.exec(t)?.[1];return[...t.matchAll(wo)].map(r=>n?`${n}\\${r[2]}`:r[2])}function De(e,t,n,r,o){if(!o)return;const s=a=>N(n,r,a);for(const[a,l]of Object.entries(o["psr-4"]??{}))(e.psr4[a]??=[]).push(...[l].flat().map(s));for(const[a,l]of Object.entries(o["psr-0"]??{}))(e.psr0[a]??=[]).push(...[l].flat().map(s));for(const a of o.files??[])e.files.push(s(a));const i=(o["exclude-from-classmap"]??[]).map(s);for(const a of o.classmap??[]){const l=s(a),c=t.isDir(l)?t.list(l).filter(d=>/\.(php|inc|hh)$/.test(d)):[l];for(const d of c)if(!i.some(u=>d.startsWith(u)))for(const u of vo(t.read(d)??""))e.classmap[u]??=d}}const ko=e=>t=>t===e||t.startsWith(`${e}/`)?`$baseDir . ${te(t.slice(e.length))}`:void 0;function Eo(e){const t=new Map(e.map(s=>[s.name.toLowerCase(),s])),n=new Set,r=[],o=(s,i)=>{const a=s.name.toLowerCase();if(!(n.has(a)||i.has(a))){i.add(a);for(const l of Object.keys(s.require??{}).sort()){const c=t.get(l.toLowerCase());c&&o(c,i)}i.delete(a),n.add(a),r.push(s)}};for(const s of[...e].sort((i,a)=>i.name.localeCompare(a.name)))o(s,new Set);return r}function Ct(e,t,n,r,o){const s={psr4:{},psr0:{},classmap:{},files:[]};De(s,e,t,"",n.autoload),o.dev&&De(s,e,t,"",n["autoload-dev"]);const i=s.files.splice(0);for(const u of Eo(r))De(s,e,t,`vendor/${u.name}`,u.autoload);s.files.push(...i);const a=N(t,"vendor"),l=ko(t);e.write(N(a,"autoload.php"),go),e.write(N(a,"composer/ClassLoader.php"),yo),e.write(N(a,"composer/InstalledVersions.php"),_o),e.write(N(a,"composer/autoload_bfwc.php"),`<?php
// Generated by the BuilderForce WebContainers PHP runtime.
$baseDir = dirname(__DIR__, 2);
return ${te(s,l)};
`),e.write(N(a,"composer/installed.json"),`${JSON.stringify({packages:r,dev:o.dev,"dev-package-names":[...o.devPackages]},null,4)}
`);const c=Object.fromEntries(r.map(u=>[u.name,{pretty_version:u.version,version:u.version_normalized??u.version,reference:u.dist?.reference??u.source?.reference??null,type:u.type??"library",install_path:N(a,u.name),aliases:[],dev_requirement:o.devPackages.has(u.name)}])),d={name:n.name??"__root__",pretty_version:n.version??"dev-main",version:n.version??"dev-main",reference:null,type:"project",install_path:t,aliases:[],dev:o.dev};e.write(N(a,"composer/installed.php"),`<?php
$baseDir = dirname(__DIR__, 2);
return ${te({root:d,versions:{...c,[d.name]:{...d,dev_requirement:!1}}},l)};
`)}const So=/^[a-z0-9](?:[_.-]?[a-z0-9]+)*\/[a-z0-9](?:(?:[_.]?|-{0,2})[a-z0-9]+)*$/;class ft extends Error{}const hn=e=>So.test(e)&&!mn(e),mn=e=>e.split("/").some(t=>t==="."||t===".."||t===""),pt=(e,t)=>new ft(`Invalid package name "${e}" in ${t}: Composer names are vendor/package, lower-case letters, digits and [_.-] separators.`);function ne(e,t){const n=e.toLowerCase();if(we(n)||hn(n))return n;throw pt(e,t)}function Ke(e,t){const n=typeof e=="string"?e.toLowerCase():"";if(hn(n))return n;throw pt(String(e),t)}function qe(e,t){return N(e,"vendor",Ke(t,"a vendor path"))}function To(e){if(mn(e))throw pt(e,"a repository URL");return e.split("/").map(encodeURIComponent).join("/")}function Po(e){const n=(Array.isArray(e.repositories)?e.repositories:Object.entries(e.repositories??{}).map(([r,o])=>o===!1?{type:`${r}: false`}:o)).map(r=>r).filter(r=>!(r?.type==="composer"&&typeof r.url=="string"&&/^https:\/\/(repo\.)?packagist\.org\/?$/.test(r.url))).map(r=>typeof r?.type=="string"?r.type:"unknown");if(n.length)return`composer.json declares repositories of type ${[...new Set(n)].join(", ")}, which the PHP runtime does not support (it installs from Packagist, or the host's php.composer.repositoryUrl, only).`}function xt(e){const t=[];for(const n of e){const r=/^([^:=\s]+)[:=](.+)$/.exec(n);r?t.push({name:ne(r[1],"composer require"),constraint:r[2]}):!n.includes("/")&&t.length&&t[t.length-1].constraint===void 0?t[t.length-1].constraint=n:t.push({name:ne(n,"composer require")})}return t}function Oo(e,t){const n=new Map;for(const s of t.values())for(const i of[...Object.keys(s.replace??{}),...Object.keys(s.provide??{})])n.set(i.toLowerCase(),s.name);const r=new Set,o=Object.keys(e.require??{}).map(s=>s.toLowerCase());for(;o.length;){const s=o.shift(),i=t.get(s)??t.get(n.get(s)??"");!i||r.has(i.name)||(r.add(i.name),o.push(...Object.keys(i.require??{}).map(a=>a.toLowerCase())))}return r}function Ao(e,t){return`${JSON.stringify({_readme:["This file locks the dependencies of your project to a known state","Written by the BuilderForce WebContainers PHP runtime"],...e,aliases:[],"minimum-stability":t.minimumStability,"stability-flags":{},"prefer-stable":t.preferStable,"prefer-lowest":!1,platform:{},"platform-dev":{},"plugin-api-version":"2.6.0"},null,4)}
`}class z extends Error{}const Ye=e=>nt(e.version_normalized??e.version),It=e=>Object.entries(e.require??{}).map(([t,n])=>({name:ne(t,`${e.name}'s require`),constraint:n,from:e.name})),Dt=e=>[...Object.keys(e.replace??{}),...Object.keys(e.provide??{})].map(t=>t.toLowerCase());function qt(e,t,n){return gn(e,t,n)[0]}function gn(e,t,n,r){const o=t.reduce((l,c)=>c.stability&&mt({stability:l},c.stability)?c.stability:l,n.minimumStability),s=e.map(l=>({pkg:l,version:Ye(l)})).filter(l=>!!l.version&&mt(l.version,o)&&t.every(c=>c.test(l.version))).sort((l,c)=>Bn(c.version,l.version)),i=n.preferStable?[...s.filter(l=>l.version.stability==="stable"),...s.filter(l=>l.version.stability!=="stable")]:s,a=r===void 0?-1:i.findIndex(l=>l.pkg.version===r);return a>0&&i.unshift(...i.splice(a,1)),i.map(l=>l.pkg)}function Lt(e,t){return t.map(n=>{const r=Yt(n.constraint);if(!r)throw new z(`Cannot read the version constraint "${n.constraint}" on ${e} (required by ${n.from}).`);return r})}async function Ro(e,t,n,r={}){const o=new Set(Dt(r)),s={steps:n.maxSteps??2e4};let i="",a=-1;const l=(p,$)=>{p>=a&&(i=$,a=p)},c=new Map,d=async p=>(c.has(p)||c.set(p,await t.versions(p)),c.get(p)),u=p=>{const $=[{from:"root",conflict:r.conflict},...[...p.values()].map(y=>({from:y.name,conflict:y.conflict}))];for(const{from:y,conflict:w}of $)for(const[v,E]of Object.entries(w??{})){const A=v.toLowerCase(),C=Yt(E),S=p.get(A),D=S&&Ye(S);if(D&&C?.test(D))return`${y} conflicts with ${S.name} ${E}`;for(const x of p.values()){const _={...x.provide,...x.replace},O=Object.entries(_).find(([T])=>T.toLowerCase()===A)?.[1];if(O===void 0)continue;const m=nt(O==="self.version"?x.version_normalized??x.version:O.replace(/^[=\s]+/,""));if(m&&C?.test(m))return`${y} conflicts with ${A} ${E} (${x.name} ${O==="self.version"?"replaces/provides it":`provides ${O}`})`}}},f=async p=>{if(--s.steps<0)throw new z("Dependency resolution took too long; pin the conflicting packages in composer.json.");const $=new Map;for(const S of[...e,...[...p.values()].flatMap(It)])we(S.name)||$.set(S.name,[...$.get(S.name)??[],S]);const y=new Set([...o,...[...p.values()].flatMap(Dt)]);for(const[S,D]of p){const x=$.get(S)??[],_=Ye(D),O=Lt(S,x),m=x.find((T,M)=>!O[M].test(_));if(m){l(p.size,`${S} ${D.version} was chosen, but ${m.from} requires ${S} ${m.constraint}.`);return}}const w=u(p);if(w){l(p.size,`${w}.`);return}const v=[...$.keys()].filter(S=>!p.has(S)&&!y.has(S));let E;for(const S of v)if(await d(S)){E=S;break}if(E===void 0){if(!v.length)return p;const S=v[0];l(p.size,`Package ${S} (required by ${$.get(S).map(D=>D.from).join(", ")}) was not found in the repository, and no chosen package provides or replaces it.`);return}const A=$.get(E),C=gn(await d(E),Lt(E,A),n,n.preferred?.get(E));if(!C.length){l(p.size,`No version of ${E} satisfies ${A.map(S=>`${S.constraint} (required by ${S.from})`).join(" and ")} at minimum-stability ${n.minimumStability}.`);return}for(const S of C){const D=n.platform&&Object.entries(S.require??{}).map(([_,O])=>we(_.toLowerCase())?Kt(_,O,n.platform):void 0).find(Boolean);if(D){l(p.size,`${S.name} ${S.version} is declined: ${D}`);continue}try{It(S)}catch(_){if(!(_ instanceof ft))throw _;l(p.size,`${S.name} ${S.version} is skipped: ${_.message}`);continue}const x=await f(new Map([...p,[E,S]]));if(x)return x}},h=await f(new Map);if(!h)throw new z(i||"No installable set of packages satisfies composer.json.");return{packages:h}}function No(e,t){return[...Object.entries(e.require??{}),...t?[]:Object.entries(e["require-dev"]??{})].map(([r,o])=>({name:r.toLowerCase(),constraint:o,from:"root"}))}class Y extends Error{}const Co=["pre-install-cmd","post-install-cmd","pre-update-cmd","post-update-cmd","post-autoload-dump","post-root-package-install","post-create-project-cmd"],pe=(e,t)=>{try{return JSON.parse(e)}catch(n){throw new Y(`${t} does not contain valid JSON: ${n instanceof Error?n.message:String(n)}`)}};function Le(e,t,n,r){return[...Object.entries({...e.require,...n?e["require-dev"]:{}}).map(([i,a])=>({name:i,constraint:a,from:"your project"})),...t.flatMap(i=>Object.entries(i.require??{}).map(([a,l])=>({name:a,constraint:l,from:i.name})))].flatMap(({name:i,constraint:a,from:l})=>{const c=we(i.toLowerCase())?Kt(i,a,r):void 0;return c?[`${l} requires ${i} ${a}: ${c}`]:[]})}async function xo(e,t){const{files:n,projectDir:r}=t,o=N(r,"composer.json"),s=N(r,"composer.lock"),i=N(r,"vendor/composer/installed.json"),a=n.read(o),l=n.read(s),c=!e.noDev;try{if(a===void 0&&e.command!=="require")throw new Y(`Composer could not find a composer.json file in ${r}`);const d=pe(a??"{}",o),u=Po(d);if(u)throw new Y(u);for(const m of["require","require-dev","replace","provide","conflict"])for(const T of Object.keys(d[m]??{}))ne(T,`composer.json ${m}`);const h=(()=>{const m=n.read(i);if(m===void 0)return{packages:[],devNames:[]};const T=pe(m,i);for(const M of T.packages??[])Ke(M.name,i);return{packages:T.packages??[],devNames:T["dev-package-names"]??[]}})();if(e.command==="dump-autoload"){const{packages:m,devNames:T}=h,M=new Set(T);return Ct(n,r,d,c?m:m.filter(I=>!M.has(I.name)),{dev:c,devPackages:c?M:new Set}),t.out(`Generating autoload files
Generated autoload files
`),0}const p={minimumStability:Gn(d["minimum-stability"]),preferStable:!!d["prefer-stable"]};if(e.command==="require"){const m=e.dev?"require-dev":"require";for(const{name:T,constraint:M}of xt(e.packages)){let I=M;if(!I){const g=await t.source.versions(T),P=g?.filter(B=>e.ignorePlatformReqs||!Le({},[B],!1,t.platform).length),b=P&&qt(P,[],p),q=!b&&g&&qt(g,[],p);if(q)throw new z(`${q.name} ${q.version} is declined: ${Le({},[q],!1,t.platform).join("; ")}`);const R=b&&nt(b.version_normalized??b.version);if(!R||R.branch)throw new z(`Could not find a stable version of package ${T}.`);I=`^${R.parts[0]}.${R.parts[1]}`}d[m]={...d[m],[T]:I},t.err(`./composer.json has been updated (${T}: ${I})
`)}}const $=`${JSON.stringify(d,null,4)}
`;let y=e.command==="install"&&l!==void 0?pe(l,s):void 0,w=!1;if(y){t.err("Installing dependencies from lock file"+(c?" (including require-dev)":"")+`
`);for(const m of[...y.packages??[],...y["packages-dev"]??[]])Ke(m.name,s);y["content-hash"]&&y["content-hash"]!==await t.contentHash(a??$)&&t.err("Warning: The lock file is not up to date with the latest changes in composer.json. Run `composer update`.\n")}else{t.err(e.command==="install"?`No composer.lock file present. Updating dependencies to latest instead of installing from lock file.
`:`Updating dependencies
`);const m=e.command==="require"?xt(e.packages).map(b=>b.name):e.packages.map(b=>ne(b,"composer update")),T=m.length&&l!==void 0?pe(l,s):void 0,M=new Map([...T?.packages??[],...T?.["packages-dev"]??[]].filter(b=>!m.includes(b.name)).map(b=>[b.name,b.version])),I=await Ro(No(d,!1),t.source,{...p,preferred:M,platform:e.ignorePlatformReqs?void 0:t.platform},d);for(const b of I.packages.values())t.err(`  - Locking ${b.name} (${b.version})
`);const g=Oo(d,I.packages),P=[...I.packages.values()].sort((b,q)=>b.name.localeCompare(q.name));y={"content-hash":await t.contentHash($),packages:P.filter(b=>g.has(b.name)),"packages-dev":P.filter(b=>!g.has(b.name))},w=!0}const v=[...y.packages??[],...c?y["packages-dev"]??[]:[]],E=new Set(c?(y["packages-dev"]??[]).map(m=>m.name):[]),A=e.ignorePlatformReqs?[]:Le(d,v,c,t.platform);if(A.length)throw new Y(`Your requirements could not be resolved to an installable set of packages.
${A.map(m=>`  - Declined: ${m}`).join(`
`)}`);e.command==="require"&&n.write(o,$),w&&(n.write(s,Ao(y,p)),t.err(`Writing lock file
`));const C=new Map(h.packages.map(m=>[m.name,m])),S=(m,T)=>!!m&&m.version===T.version&&(m.dist?.reference??null)===(T.dist?.reference??null)&&n.isDir(qe(r,T.name)),D=v.filter(m=>!S(C.get(m.name),m)),x=[...C.keys()].filter(m=>!v.some(T=>T.name===m));t.err(`Package operations: ${D.length} install${D.length===1?"":"s"}, 0 updates, ${x.length} removal${x.length===1?"":"s"}
`);const _=[];for(const m of D){t.err(`  - Downloading ${m.name} (${m.version})
`);const T=await t.source.files(m);for(const M of T.keys())if(M.split("/").some(I=>I===".."||I==="."||I===""))throw new Y(`${m.name} ${m.version} holds a file outside its directory ("${M}").`);_.push([m,T])}for(const m of x)n.remove(qe(r,m)),t.err(`  - Removing ${m}
`);for(const[m,T]of _){const M=qe(r,m.name);t.err(`  - Installing ${m.name} (${m.version})
`),n.remove(M);for(const[I,g]of T)n.write(N(M,I),g);m.type==="composer-plugin"&&t.err(`    ${m.name} is a Composer plugin; plugins do not run in the PHP runtime.
`)}!D.length&&!x.length&&t.err(`Nothing to install, update or remove
`),t.err(`Generating autoload files
`),Ct(n,r,d,v,{dev:c,devPackages:E});const O=Co.filter(m=>d.scripts?.[m]!==void 0);return O.length&&t.err(`Composer scripts do not run in the PHP runtime (${O.join(", ")}); run their commands yourself if needed.
`),0}catch(d){(e.command==="require"||e.command==="update")&&(a===void 0?n.remove(o):n.read(o)!==a&&n.write(o,a),l===void 0?n.remove(s):n.read(s)!==l&&n.write(s,l));const u=d instanceof z||d instanceof Y||d instanceof ft,f=d instanceof z?`Your requirements could not be resolved to an installable set of packages.
  `:"";return t.err(`${f}${d instanceof Error?d.message:String(d)}
`),u?2:1}}const Io="https://packagist.org/packages/{name}.json",Do="https://cdn.jsdelivr.net/gh/",qo="https://data.jsdelivr.com/v1/packages/gh/";function Lo(e){const t=[];let n={};for(const r of e){const o={...n};for(const[s,i]of Object.entries(r))i==="__unset"?delete o[s]:o[s]=i;t.push(o),n=o}return t}function Mo(e,t){const n=t;if(n.package?.versions)return Object.values(n.package.versions).map(o=>({...o,name:e}));const r=n.packages?.[e];if(Array.isArray(r))return(n.minified?Lo(r):r).map(o=>({...o,name:e}));if(r)return Object.values(r).map(o=>({...o,name:e}))}function Mt(e){const t=e&&/^https:\/\/(?:api\.)?github\.com\/(?:repos\/)?([^/]+)\/([^/]+?)(?:\.git)?(?:\/|$)/.exec(e);return t?{owner:t[1],repo:t[2]}:void 0}const J={maxEntries:5e4,maxTotalBytes:256*1024*1024,maxEntryBytes:64*1024*1024},Je=128*1024*1024;class G extends Error{}function Uo(e){const t=new Jt;try{ar(t,e,"/",J)}catch(i){throw i instanceof lr?new G(i.message):i}const n=t.list(),r=new Set(n.map(i=>i.split("/")[1])),o=r.size===1&&n.every(i=>i.split("/").length>2)?`/${[...r][0]}/`:"/",s=new Map;for(const i of n){const a=t.readFile(i);s.set(i.slice(o.length),typeof a=="string"?new TextEncoder().encode(a):a??new Uint8Array)}return s}async function Xe(e,t){const n=await e(t);if(!n.ok)throw new Error(`GET ${t}: ${n.status} ${n.statusText}`);return n}async function Ee(e,t,n){const r=Number(e.headers.get("content-length"));if(r>t)throw new G(`${n} is ${r} bytes, over the ${t}-byte limit.`);if(!e.body)return new Uint8Array(await e.arrayBuffer());const o=e.body.getReader(),s=[];let i=0;for(;;){const{value:c,done:d}=await o.read();if(d)break;if(i+=c.byteLength,i>t)throw await o.cancel(),new G(`${n} exceeds the ${t}-byte limit.`);s.push(c)}const a=new Uint8Array(i);let l=0;for(const c of s)a.set(c,l),l+=c.byteLength;return a}async function jo(e,t,n){if(!t)return;const o=[...new Uint8Array(await crypto.subtle.digest("SHA-1",e))].map(s=>s.toString(16).padStart(2,"0")).join("");if(o!==t.toLowerCase())throw new G(`${n}: checksum mismatch (sha1 ${o}, metadata says ${t}).`)}function Fo(e,t){let n;try{n=new URL(e)}catch{throw new G(`${t}: dist URL "${e}" is not an absolute URL.`)}const r=n.hostname==="localhost"||n.hostname==="[::1]"||/^127\./.test(n.hostname);if(n.protocol!=="https:"&&!(n.protocol==="http:"&&r))throw new G(`${t}: dist URL "${e}" is not https.`)}const Bo=/^[A-Za-z0-9._-]+$/;async function Go(e,t,n,r){if(![t,n,r].every(l=>Bo.test(l)))throw new G(`Refusing GitHub source ${t}/${n}@${r}: not a plain repository and commit.`);const s=(JSON.parse(new TextDecoder().decode(await Ee(await Xe(e,`${qo}${t}/${n}@${r}?structure=flat`),Je,"The jsDelivr listing"))).files??[]).map(l=>l.name);if(s.length>J.maxEntries)throw new G(`${t}/${n} has ${s.length} files, over the ${J.maxEntries}-entry limit.`);for(const l of s)if(!l.startsWith("/")||l.split("/").some(c=>c===".."||c==="."))throw new G(`Refusing file "${l}" in ${t}/${n}.`);const i=new Map;let a=0;for(let l=0;l<s.length;l+=8)await Promise.all(s.slice(l,l+8).map(async c=>{const d=await Ee(await Xe(e,`${Do}${t}/${n}@${r}${c.split("/").map(encodeURIComponent).join("/")}`),J.maxEntryBytes,c);if(a+=d.byteLength,a>J.maxTotalBytes)throw new G(`${t}/${n} exceeds the ${J.maxTotalBytes}-byte limit.`);i.set(c.slice(1),d)}));return i}function Wo(e={}){const t=e.fetch??((o,s)=>fetch(o,s)),n=e.repositoryUrl??Io,r=new Map;return{versions(o){let s;try{s=ne(o,"a package request")}catch(a){return Promise.reject(a)}let i=r.get(s);return i||(i=(async()=>{const a=await t(n.replace("{name}",To(s)));if(a.status!==404){if(!a.ok)throw new Error(`Package metadata for ${s}: ${a.status} ${a.statusText}`);return Mo(s,JSON.parse(new TextDecoder().decode(await Ee(a,Je,`Package metadata for ${s}`))))}})(),r.set(s,i)),i},async files(o){const s=o.dist,i=Mt(s?.url)??Mt(o.source?.url??void 0),a=s?.reference??o.source?.reference,l=`${o.name} ${o.version}`;if(s?.url&&(s.type??"zip")==="zip"){Fo(s.url,l);const c=e.distProxy?`${e.distProxy}${encodeURIComponent(s.url)}`:s.url;let d;try{d=await Xe(t,c)}catch(u){if(!i||!a||e.distProxy)throw u}if(d){const u=await Ee(d,Je,l);return await jo(u,s.shasum,l),Uo(u)}}if(i&&a)return Go(t,i.owner,i.repo,a);throw new Error(`${l} has no zip dist or GitHub source the PHP runtime can fetch.`)}}}const yn=e=>e instanceof ArrayBuffer?new Uint8Array(e):new Uint8Array(e.buffer,e.byteOffset,e.byteLength);function Ho(e){const t=e.getReader();return new ReadableStream({async pull(n){const{value:r,done:o}=await t.read();if(o)return n.close();const s=yn(r);s.byteLength&&n.enqueue(s.slice())},cancel:n=>t.cancel(n)})}async function _n(e,t){const n=e.getReader();for(;;){const{value:r,done:o}=await n.read();if(o)return;const s=yn(r);s.byteLength&&t(s.slice())}}async function wn(e,t){const n=new TextDecoder;await _n(e,o=>{const s=n.decode(o,{stream:!0});s&&t(s)});const r=n.decode();r&&t(r)}const $e="/bfwc/php-server-front.php",bn="x-bfwc-router-declined";function Vo(e){return["<?php",...Object.entries(e).map(([n,r])=>`ini_set(${ze(n)}, ${ze(r)});`),"if (($_SERVER['HTTPS'] ?? '') === 'off') unset($_SERVER['HTTPS']);","if ((require $_SERVER['SCRIPT_FILENAME']) === false && !headers_sent()) header('X-Bfwc-Router-Declined: 1');",""].join(`
`)}const Qo=e=>/\.[^/]+$/.test(e);function zo(e,t,n){const r=tt(e),o=l=>l==="/"?t:N(t,l),s=(l,c,d)=>l.endsWith(".php")?{kind:"script",file:l,scriptName:c,pathInfo:d}:{kind:"file",file:l},i=l=>["index.php","index.html"].map(c=>({url:N(l,c),file:N(o(l),c)})).find(({file:c})=>n.isFile(c));if(n.isFile(o(r)))return s(o(r),r);if(n.isDir(o(r))){const l=i(r);if(l)return s(l.file,l.url)}const a=r.split("/").filter(Boolean);for(let l=a.length-1;l>0;l--){const c=`/${a.slice(0,l).join("/")}`;if(c.endsWith(".php")&&n.isFile(o(c)))return s(o(c),c,`/${a.slice(l).join("/")}`)}if(Qo(r))return{kind:"missing"};for(let l=a.length;l>=0;l--){const c=`/${a.slice(0,l).join("/")}`;if(!n.isDir(o(c)))continue;const d=i(c);if(d)return s(d.file,d.url,r===c?void 0:r.slice(c==="/"?0:c.length)||void 0)}return{kind:"missing"}}const Ut=e=>({status:404,headers:{"content-type":"text/html; charset=UTF-8"},body:ee(new TextEncoder().encode(`<!doctype html><html><head><title>404 Not Found</title></head><body><h1>Not Found</h1><p>The requested resource <code>${e.replace(/[<>&"]/g,"")}</code> was not found on this server.</p></body></html>`))});function Ko(e){const t={};for(const[n,r]of Object.entries(e)){const o=n.toLowerCase();o===bn||!r.length||(t[o]=r.length===1?r[0]:[...r])}return t}async function Yo(e,t){const{php:n,files:r,docroot:o,router:s}=t;r.mkdirTree($e.slice(0,$e.lastIndexOf("/"))),r.write($e,Vo(e.ini)),n.chdir(o);const i=e.host.replace(/^\[|\]$/g,""),a=`${i.includes(":")?`[${i}]`:i}:${e.port}`,l=async(u,f)=>{const h=u.url.includes("?")?u.url.slice(u.url.indexOf("?")+1):"",p={DOCUMENT_ROOT:o,SCRIPT_FILENAME:f.file,SCRIPT_NAME:f.scriptName,PHP_SELF:f.scriptName+(f.pathInfo??""),SERVER_NAME:i,SERVER_PORT:String(e.port),SERVER_PROTOCOL:"HTTP/1.1",SERVER_SOFTWARE:`PHP ${t.phpVersion} Development Server (php-wasm, BuilderForce WebContainers)`,REMOTE_ADDR:"127.0.0.1",QUERY_STRING:h};return f.pathInfo&&(p.PATH_INFO=f.pathInfo),n.runStream({scriptPath:$e,relativeUri:u.url,method:u.method.toUpperCase(),headers:{host:a,...u.headers},protocol:"http",body:u.body??void 0,env:t.env,$_SERVER:p})},c=async(u,f,h)=>{if(h.kind==="missing")return Ut(f);if(h.kind==="file")return{status:200,headers:{"content-type":or(Wn(h.file))},body:ee(r.read(h.file))};const p=await l(u,h);wn(p.stderr,t.log).catch(()=>{});const[$,y]=await Promise.all([p.httpStatusCode,p.headers]);return y[bn]?.length?(p.stdout.cancel(),"declined"):{status:$,headers:Ko(y),body:Ho(p.stdout)}};return{spec:e,handle:async u=>{const f=u.url.split("?")[0].split("#")[0];let h;try{h=decodeURIComponent(f)||"/"}catch{return wt(400,"Bad Request")}try{let p=s?await c(u,h,{kind:"script",file:s,scriptName:s.startsWith(`${o}/`)?s.slice(o.length):`/${s.split("/").pop()}`}):"declined";return p==="declined"&&(p=await c(u,h,zo(h,o,r)),p==="declined"&&(p=Ut(h))),t.log(`[${p.status}]: ${u.method.toUpperCase()} ${u.url}
`),p}catch(p){const $=p instanceof Error?p.message:String(p);return t.log(`[500]: ${u.method.toUpperCase()} ${u.url} - ${$}
`),wt(500,`PHP failed to handle the request: ${$}`)}}}}const ae=Se;function Jo(e){const t=r=>at(e,r).flatMap(o=>ae(e,N(r,o))?t(N(r,o)):[N(r,o)]);return{read:r=>ye(e,r)?new TextDecoder().decode(e.readFile(r)):void 0,write(r,o){e.mkdirTree(K(r)),e.writeFile(r,o)},isDir:r=>ae(e,r),list:r=>ae(e,r)?t(r):[],remove:r=>ke(e,r)}}async function vn(e,t){const n=await e.php.run({code:t});if(n.exitCode!==0)throw new Error(`PHP failed: ${n.errors||n.text}`);return n.text}const Xo=e=>`<?php
$c = json_decode(base64_decode('${et(new TextEncoder().encode(e))}'), true) ?: [];
$keys = ['name', 'version', 'require', 'require-dev', 'conflict', 'replace', 'provide', 'minimum-stability', 'prefer-stable', 'repositories', 'extra'];
$r = array_intersect_key($c, array_flip($keys));
if (isset($c['config']['platform'])) { $r['config']['platform'] = $c['config']['platform']; }
ksort($r);
echo md5(json_encode($r));`;async function kn(e,t){const[n,r]=JSON.parse(await vn(e,'<?php echo json_encode([PHP_VERSION, array_map("strtolower", get_loaded_extensions())]);')),o={phpVersion:n,extensions:new Set(r)};return t.platformKnown?.(o),o}async function Zo(e,t,n){const r=await kn(e,n),o=t.workingDir?L(n.cwd,t.workingDir):n.cwd;return xo(t,{files:Jo(e.module.FS),source:Wo({...n.composer,fetch:n.fetch}),platform:r,projectDir:o,contentHash:s=>vn(e,Xo(s)),out:s=>n.io.stdout(s),err:s=>n.io.stderr(s)})}async function ei(e,t,n){const{php:r,module:o}=e;if(t.kind==="composer")return{kind:"exited",code:await Zo(e,t,n)};if(t.kind==="serve"){await r.setSapiName("cli-server");const i=(await kn(e,n)).phpVersion,a=t.server.docroot?L(n.cwd,t.server.docroot):n.cwd;if(!ae(o.FS,a))return n.io.stderr(`Directory ${t.server.docroot} does not exist.
`),{kind:"exited",code:1};const l=t.server.routerIfPresent?L(n.cwd,t.server.routerIfPresent):void 0,c=t.server.router?L(n.cwd,t.server.router):l&&ye(o.FS,l)?l:void 0;if(c&&!ye(o.FS,c))return n.io.stderr(`Could not open input file: ${t.server.router}
`),{kind:"exited",code:1};const d=await Yo(t.server,{php:r,files:{isFile:u=>ye(o.FS,u),isDir:u=>ae(o.FS,u),read:u=>o.FS.readFile(u),write:(u,f)=>o.FS.writeFile(u,f),mkdirTree:u=>o.FS.mkdirTree(u)},docroot:a,router:c,env:{...n.env},log:u=>n.io.stderr(u),phpVersion:i});return{kind:"serving",server:{port:d.spec.port,handle:d.handle,close:async()=>{}},banner:`[${new Date().toUTCString()}] PHP ${i} Development Server (http://${t.server.host}:${t.server.port}) started (request-driven)
`}}const s=await r.cli(["php",...t.argv],{env:{...n.env}});return await Promise.all([_n(s.stdout,i=>n.io.stdout(i)),wn(s.stderr,i=>n.io.stderr(i))]),{kind:"exited",code:await s.exitCode}}const ti=String.raw`<?php
namespace Bfwc\Pgsql;

/** What a rewritten 'new PDO(...)' calls: the runtime's PDO for pgsql: DSNs, the native one for the rest. */
function pdo(string $dsn, ?string $username = null, #[\SensitiveParameter] ?string $password = null, ?array $options = null): \PDO
{
    $pgsql = PDO::pgsqlDsn($dsn);
    return $pgsql !== null ? new PDO($pgsql, $username, $password, $options) : new \PDO($dsn, $username, $password, $options);
}

/** What a rewritten 'PDO::connect(...)' / 'Pdo\Pgsql::connect(...)' (PHP 8.4) calls. */
function connect(string $dsn, ?string $username = null, #[\SensitiveParameter] ?string $password = null, ?array $options = null): \PDO
{
    $pgsql = PDO::pgsqlDsn($dsn);
    if ($pgsql !== null) {
        return PHP_VERSION_ID >= 80400 ? new \Pdo\Pgsql($pgsql, $username, $password, $options) : new PDO($pgsql, $username, $password, $options);
    }
    return method_exists(\PDO::class, 'connect') ? \PDO::connect($dsn, $username, $password, $options) : new \PDO($dsn, $username, $password, $options);
}

final class Includes
{
    private const FOR_INCLUDE = 128; // STREAM_OPEN_FOR_INCLUDE (not exposed to PHP code)
    private const RUNTIME_ROOT = '/bfwc/';
    private const CACHE = '/bfwc/cache';
    private const UNCHANGED = '=';
    private const REWRITTEN = '+';

    /** @var resource|null */
    public $context;
    /** @var resource|null a native file or directory handle */
    private $handle;
    /** An included file's (rewritten) source, served from memory, and the file's stat. */
    private ?string $source = null;
    private int $position = 0;
    private array $stat = [];
    /** @var array<string, array{0: string, 1: array}> the CLI script's rewritten source and stat, by real path, until its include opens it */
    private static array $handoff = [];

    public static function register(): void
    {
        @stream_wrapper_unregister('file');
        stream_wrapper_register('file', self::class);
    }

    /**
     * Run $call on the native file wrapper (one restore and one re-register per
     * operation) under a scoped error handler: errors are kept, not shown,
     * and the app's error_get_last() is left as it was. When $call fails
     * (false or null) and $report, the first E_WARNING (else the last error)
     * is raised again.
     */
    private static function native(callable $call, bool $report = true): mixed
    {
        $error = null;
        $warned = false;
        set_error_handler(static function (int $level, string $message) use (&$error, &$warned): bool {
            if (!$warned) {
                $error = $message;
                $warned = $level === E_WARNING;
            }
            return true;
        });
        stream_wrapper_restore('file');
        try {
            $result = $call();
        } finally {
            self::register();
            restore_error_handler();
        }
        if ($report && $error !== null && ($result === false || $result === null)) {
            trigger_error($error, E_USER_WARNING);
        }
        return $result;
    }

    /** The CLI script's real path once rewritesPrimary() said it needs the rewrite (the prepend requires it). */
    public static ?string $primary = null;

    /** Whether the CLI's script needs the rewrite; if so it is handed over for the prepend's require of {@see $primary}. */
    public static function rewritesPrimary(): bool
    {
        $script = $_SERVER['SCRIPT_FILENAME'] ?? '';
        // Under php -S the primary script is the runtime's front script, which requires the target itself.
        if (PHP_SAPI === 'cli-server' || $script === '' || str_starts_with($script, self::RUNTIME_ROOT) || str_starts_with($script, '/internal/')) {
            return false;
        }
        self::$primary = self::native(static function () use ($script): ?string {
            $path = realpath($script);
            $loaded = $path === false ? null : self::load($path);
            if ($loaded === null || $loaded[2] === false) {
                return null;
            }
            // The CLI skips a leading #! line; required, it would print. It becomes the open tag's line, so the line numbers hold.
            self::$handoff[$path] = [preg_replace(['/\A#![^\n]*\n<\?php(?=\s)/', '/\A#![^\n]*/'], ["<?php\n", ''], $loaded[0], 1), $loaded[1]];
            return $path;
        }, false);
        return self::$primary !== null;
    }

    /**
     * $path's source, rewritten where needed, its stat, and whether it changed;
     * null when it is not a regular file or cannot be read. Native wrapper only.
     * @return array{0: string, 1: array, 2: bool}|null
     */
    private static function load(string $path): ?array
    {
        if (!is_file($path)) {
            return null;
        }
        $source = file_get_contents($path);
        if ($source === false) {
            return null;
        }
        $stat = stat($path) ?: [];
        if (str_starts_with($path, self::RUNTIME_ROOT) || !Rewriter::isCandidate($source)) {
            return [$source, $stat, false];
        }
        $hash = md5($source);
        $slot = self::CACHE . '/' . md5($path);
        $cached = is_file($slot) ? file_get_contents($slot) : false;
        if ($cached !== false && str_starts_with($cached, $hash)) {
            $changed = $cached[32] === self::REWRITTEN;
            return [$changed ? substr($cached, 33) : $source, $stat, $changed];
        }
        $rewritten = Rewriter::rewriteCandidate($source);
        $changed = $rewritten !== $source;
        if (is_dir(self::CACHE) || mkdir(self::CACHE, 0777, true)) {
            file_put_contents($slot, $hash . ($changed ? self::REWRITTEN . $rewritten : self::UNCHANGED));
        }
        return [$rewritten, $stat, $changed];
    }

    public function stream_open(string $path, string $mode, int $options, ?string &$openedPath): bool
    {
        if ($options & self::FOR_INCLUDE) {
            if (isset(self::$handoff[$path])) {
                [$this->source, $this->stat] = self::$handoff[$path];
                unset(self::$handoff[$path]);
            } else {
                // A missing include gets PHP's own two warnings ("call failed", "Failed opening … for inclusion"), not a third.
                $loaded = self::native(static fn () => self::load($path), false);
                if ($loaded === null) {
                    return false;
                }
                [$this->source, $this->stat] = $loaded;
            }
            $this->stat[7] = $this->stat['size'] = strlen($this->source);
        } else {
            $usePath = (bool) ($options & STREAM_USE_PATH);
            $this->handle = self::native(fn () => fopen($path, $mode, $usePath, $this->context));
            if (!$this->handle) {
                return false;
            }
        }
        $openedPath = $path;
        return true;
    }

    public function stream_read(int $count): string|false
    {
        if ($this->source === null) {
            return fread($this->handle, $count);
        }
        $chunk = substr($this->source, $this->position, $count);
        $this->position += strlen($chunk);
        return $chunk;
    }

    public function stream_write(string $data): int|false
    {
        return $this->source === null ? fwrite($this->handle, $data) : false;
    }

    public function stream_eof(): bool
    {
        return $this->source === null ? feof($this->handle) : $this->position >= strlen($this->source);
    }

    public function stream_tell(): int|false
    {
        return $this->source === null ? ftell($this->handle) : $this->position;
    }

    public function stream_seek(int $offset, int $whence = SEEK_SET): bool
    {
        if ($this->source === null) {
            return fseek($this->handle, $offset, $whence) === 0;
        }
        $target = match ($whence) { SEEK_CUR => $this->position + $offset, SEEK_END => strlen($this->source) + $offset, default => $offset };
        if ($target < 0) {
            return false;
        }
        $this->position = $target;
        return true;
    }

    public function stream_flush(): bool
    {
        return $this->source === null ? fflush($this->handle) : true;
    }

    public function stream_close(): void
    {
        if (is_resource($this->handle)) {
            fclose($this->handle);
        }
    }

    public function stream_stat(): array|false
    {
        return $this->source === null ? fstat($this->handle) : $this->stat;
    }

    public function stream_lock(int $operation): bool
    {
        return $this->source !== null || $operation === 0 ? true : flock($this->handle, $operation);
    }

    public function stream_truncate(int $size): bool
    {
        return $this->source === null && ftruncate($this->handle, $size);
    }

    public function stream_set_option(int $option, int $arg1, ?int $arg2): bool
    {
        if ($this->source !== null) {
            return false;
        }
        return match ($option) {
            STREAM_OPTION_BLOCKING => stream_set_blocking($this->handle, (bool) $arg1),
            STREAM_OPTION_READ_TIMEOUT => stream_set_timeout($this->handle, $arg1, (int) $arg2),
            STREAM_OPTION_WRITE_BUFFER => stream_set_write_buffer($this->handle, (int) $arg2) === 0,
            default => false,
        };
    }

    /** @return resource|false */
    public function stream_cast(int $castAs)
    {
        return $this->handle ?? false;
    }

    public function stream_metadata(string $path, int $option, mixed $value): bool
    {
        return self::native(static fn () => match ($option) {
            STREAM_META_TOUCH => touch($path, ...array_values((array) $value)),
            STREAM_META_OWNER_NAME, STREAM_META_OWNER => chown($path, $value),
            STREAM_META_GROUP_NAME, STREAM_META_GROUP => chgrp($path, $value),
            STREAM_META_ACCESS => chmod($path, $value),
            default => false,
        });
    }

    public function url_stat(string $path, int $flags): array|false
    {
        $stat = $flags & STREAM_URL_STAT_LINK ? 'lstat' : 'stat';
        return self::native(static fn () => $stat($path), false); // PHP reports a failed stat itself where it should
    }

    public function unlink(string $path): bool
    {
        return self::native(fn () => unlink($path, $this->context));
    }

    public function rename(string $from, string $to): bool
    {
        return self::native(fn () => rename($from, $to, $this->context));
    }

    public function mkdir(string $path, int $mode, int $options): bool
    {
        return self::native(fn () => mkdir($path, $mode, (bool) ($options & STREAM_MKDIR_RECURSIVE), $this->context));
    }

    public function rmdir(string $path, int $options): bool
    {
        return self::native(fn () => rmdir($path, $this->context));
    }

    public function dir_opendir(string $path, int $options): bool
    {
        $this->handle = self::native(fn () => opendir($path, $this->context));
        return (bool) $this->handle;
    }

    public function dir_readdir(): string|false
    {
        return readdir($this->handle);
    }

    public function dir_rewinddir(): bool
    {
        rewinddir($this->handle);
        return true;
    }

    public function dir_closedir(): bool
    {
        closedir($this->handle);
        return true;
    }
}
`,ni=String.raw`<?php
namespace Pdo;

if (PHP_VERSION_ID >= 80400 && !class_exists(Pgsql::class, false)) {
    class Pgsql extends \Bfwc\Pgsql\PDO
    {
        public function escapeIdentifier(string $input): string
        {
            return '"' . str_replace('"', '""', $input) . '"';
        }

        public function getPid(): int
        {
            return $this->bfwcWire()->pid;
        }
    }
}
`,ri=String.raw`<?php
namespace Bfwc\Pgsql;

class PDO extends \PDO
{
    private Wire $wire;
    private array $attributes = [
        \PDO::ATTR_ERRMODE => \PDO::ERRMODE_EXCEPTION,
        \PDO::ATTR_DEFAULT_FETCH_MODE => \PDO::FETCH_BOTH,
        \PDO::ATTR_STRINGIFY_FETCHES => false,
        \PDO::ATTR_EMULATE_PREPARES => false,
        \PDO::ATTR_CASE => \PDO::CASE_NATURAL,
    ];
    private array $error = ['00000', null, null];

    /**
     * $dsn as the pgsql: DSN it names, or null for another driver. Resolved as
     * PDO resolves it (no trimming): an alias (no colon) through the
     * pdo.dsn.<name> ini setting, and 'uri:<url>' through the first line read
     * from that URL.
     */
    public static function pgsqlDsn(string $dsn): ?string
    {
        if (!str_contains($dsn, ':')) {
            $dsn = (string) ini_get('pdo.dsn.' . $dsn); // an alias may itself be a uri:
        }
        if (str_starts_with($dsn, 'uri:')) {
            $handle = @fopen(substr($dsn, 4), 'rb');
            $dsn = $handle ? rtrim((string) fgets($handle), "\r\n") : '';
            $handle && fclose($handle);
        }
        return str_starts_with($dsn, 'pgsql:') ? $dsn : null;
    }

    public function __construct(string $dsn, ?string $username = null, #[\SensitiveParameter] ?string $password = null, ?array $options = null)
    {
        $resolved = self::pgsqlDsn($dsn);
        if ($resolved === null) {
            throw new \PDOException('Bfwc\Pgsql\PDO connects to pgsql: DSNs only; use \PDO for "' . strtok($dsn, ':') . '"');
        }
        $config = [];
        foreach (preg_split('/[;\s]+/', substr($resolved, 6), -1, PREG_SPLIT_NO_EMPTY) as $pair) {
            [$key, $value] = array_pad(explode('=', $pair, 2), 2, '');
            $config[strtolower(trim($key))] = trim($value, " '\"");
        }
        foreach ($options ?? [] as $attribute => $value) {
            $this->attributes[$attribute] = $value;
        }
        $this->wire = Wire::fromConfig($config, $username, $password);
    }

    /** @internal The wire client (Pdo\Pgsql::getPid). */
    protected function bfwcWire(): Wire
    {
        return $this->wire;
    }

    /** @internal Run one statement; failures follow the error mode (null when not thrown). */
    public function bfwcRun(string $sql, array $params, ?object $reporter = null): ?array
    {
        try {
            $result = $params === [] && $reporter === null ? $this->wire->simple($sql) : $this->wire->execute($sql, $params);
            $this->error = ['00000', null, null];
            return $result;
        } catch (Exception $exception) {
            $this->error = $exception->errorInfo;
            if ($reporter && method_exists($reporter, 'bfwcFailed')) {
                $reporter->bfwcFailed($exception->errorInfo);
            }
            $mode = $this->attributes[\PDO::ATTR_ERRMODE];
            if ($mode === \PDO::ERRMODE_EXCEPTION) {
                throw $exception;
            }
            if ($mode === \PDO::ERRMODE_WARNING) {
                trigger_error($exception->getMessage(), E_USER_WARNING);
            }
            return null;
        }
    }

    public function prepare(string $query, array $options = []): Statement|false
    {
        return new Statement($this, $query, $this->attributes[\PDO::ATTR_DEFAULT_FETCH_MODE], (bool) $this->attributes[\PDO::ATTR_STRINGIFY_FETCHES]);
    }

    public function query(string $query, ?int $fetchMode = null, mixed ...$fetchModeArgs): Statement|false
    {
        $statement = $this->prepare($query);
        if ($fetchMode !== null) {
            $statement->setFetchMode($fetchMode, ...$fetchModeArgs);
        }
        return $statement->execute() ? $statement : false;
    }

    public function exec(string $statement): int|false
    {
        $result = $this->bfwcRun($statement, []);
        return $result === null ? false : $result['affected'];
    }

    public function beginTransaction(): bool
    {
        if ($this->inTransaction()) {
            throw new \PDOException('There is already an active transaction');
        }
        return $this->bfwcRun('BEGIN', []) !== null;
    }

    public function commit(): bool
    {
        if (!$this->inTransaction()) {
            throw new \PDOException('There is no active transaction');
        }
        return $this->bfwcRun('COMMIT', []) !== null;
    }

    public function rollBack(): bool
    {
        if (!$this->inTransaction()) {
            throw new \PDOException('There is no active transaction');
        }
        return $this->bfwcRun('ROLLBACK', []) !== null;
    }

    public function inTransaction(): bool
    {
        return $this->wire->status !== 'I';
    }

    public function lastInsertId(?string $name = null): string|false
    {
        $result = $name === null ? $this->bfwcRun('SELECT lastval()', [], $this) : $this->bfwcRun('SELECT currval($1)', [$name], $this);
        return $result === null ? false : (string) $result['rows'][0][0];
    }

    public function quote(string $string, int $type = \PDO::PARAM_STR): string|false
    {
        return "'" . str_replace("'", "''", $string) . "'";
    }

    public function setAttribute(int $attribute, mixed $value): bool
    {
        $this->attributes[$attribute] = $value;
        return true;
    }

    public function getAttribute(int $attribute): mixed
    {
        return match ($attribute) {
            \PDO::ATTR_DRIVER_NAME => 'pgsql',
            \PDO::ATTR_SERVER_VERSION => $this->wire->parameters['server_version'] ?? '',
            \PDO::ATTR_CLIENT_VERSION => 'bfwc-pgsql',
            \PDO::ATTR_CONNECTION_STATUS => 'Connection OK; waiting to send.',
            default => $this->attributes[$attribute] ?? null,
        };
    }

    public function errorCode(): ?string
    {
        return $this->error[0];
    }

    public function errorInfo(): array
    {
        return $this->error;
    }

    public static function getAvailableDrivers(): array
    {
        return ['pgsql'];
    }
}
`,si=String.raw`<?php
namespace {
    use Bfwc\Pgsql\Pg;

    const PGSQL_ASSOC = 1;
    const PGSQL_NUM = 2;
    const PGSQL_BOTH = 3;
    const PGSQL_CONNECT_FORCE_NEW = 2;
    const PGSQL_CONNECT_ASYNC = 4;
    const PGSQL_CONNECTION_OK = 0;
    const PGSQL_CONNECTION_BAD = 1;
    const PGSQL_CONNECTION_STARTED = 2;
    const PGSQL_CONNECTION_MADE = 3;
    const PGSQL_CONNECTION_AWAITING_RESPONSE = 4;
    const PGSQL_CONNECTION_AUTH_OK = 5;
    const PGSQL_CONNECTION_SETENV = 6;
    const PGSQL_TRANSACTION_IDLE = 0;
    const PGSQL_TRANSACTION_ACTIVE = 1;
    const PGSQL_TRANSACTION_INTRANS = 2;
    const PGSQL_TRANSACTION_INERROR = 3;
    const PGSQL_TRANSACTION_UNKNOWN = 4;
    const PGSQL_EMPTY_QUERY = 0;
    const PGSQL_COMMAND_OK = 1;
    const PGSQL_TUPLES_OK = 2;
    const PGSQL_COPY_OUT = 3;
    const PGSQL_COPY_IN = 4;
    const PGSQL_BAD_RESPONSE = 5;
    const PGSQL_NONFATAL_ERROR = 6;
    const PGSQL_FATAL_ERROR = 7;
    const PGSQL_STATUS_LONG = 1;
    const PGSQL_STATUS_STRING = 2;
    const PGSQL_SEEK_SET = 0;
    const PGSQL_SEEK_CUR = 1;
    const PGSQL_SEEK_END = 2;
    const PGSQL_ERRORS_TERSE = 0;
    const PGSQL_ERRORS_DEFAULT = 1;
    const PGSQL_ERRORS_VERBOSE = 2;
    const PGSQL_DIAG_SEVERITY = 83;
    const PGSQL_DIAG_SQLSTATE = 67;
    const PGSQL_DIAG_MESSAGE_PRIMARY = 77;
    const PGSQL_DIAG_MESSAGE_DETAIL = 68;
    const PGSQL_DIAG_MESSAGE_HINT = 72;
    const PGSQL_CONV_IGNORE_DEFAULT = 2;
    const PGSQL_CONV_FORCE_NULL = 4;
    const PGSQL_CONV_IGNORE_NOT_NULL = 8;
    const PGSQL_DML_NO_CONV = 256;
    const PGSQL_DML_EXEC = 512;
    const PGSQL_DML_ASYNC = 1024;
    const PGSQL_DML_STRING = 2048;
    const PGSQL_DML_ESCAPE = 4096;

    function pg_connect(#[\SensitiveParameter] string $connection_string, int $flags = 0): PgSql\Connection|false { return Pg::connect($connection_string, $flags); }
    function pg_pconnect(#[\SensitiveParameter] string $connection_string, int $flags = 0): PgSql\Connection|false { return Pg::connect($connection_string, $flags); }
    function pg_close(?PgSql\Connection $connection = null): bool { Pg::close($connection); return true; }
    function pg_connection_reset(PgSql\Connection $connection): bool { return Pg::reset($connection); }
    function pg_ping(?PgSql\Connection $connection = null): bool { return Pg::ping($connection); }
    function pg_query($connection, ?string $query = null): PgSql\Result|false { [$connection, $query] = Pg::split($connection, $query); return Pg::run($connection, 'pg_query', $query, null); }
    function pg_query_params($connection, $query, ?array $params = null): PgSql\Result|false
    {
        [$connection, $query, $params] = Pg::split3($connection, $query, $params);
        return Pg::run($connection, 'pg_query_params', $query, $params);
    }
    function pg_prepare($connection, string $name, ?string $query = null): PgSql\Result|false
    {
        [$connection, $name, $query] = Pg::split3($connection, $name, $query);
        return Pg::prepare($connection, $name, $query);
    }
    function pg_execute($connection, $name, ?array $params = null): PgSql\Result|false
    {
        [$connection, $name, $params] = Pg::split3($connection, $name, $params);
        return Pg::run($connection, 'pg_execute', $name, $params, true);
    }
    function pg_fetch_assoc(PgSql\Result $result, ?int $row = null): array|false { return Pg::row($result, $row, PGSQL_ASSOC); }
    function pg_fetch_row(PgSql\Result $result, ?int $row = null, int $mode = PGSQL_NUM): array|false { return Pg::row($result, $row, $mode); }
    function pg_fetch_array(PgSql\Result $result, ?int $row = null, int $mode = PGSQL_BOTH): array|false { return Pg::row($result, $row, $mode); }
    function pg_fetch_object(PgSql\Result $result, ?int $row = null, string $class = 'stdClass', array $constructor_args = []): object|false
    {
        $values = Pg::row($result, $row, PGSQL_ASSOC);
        if ($values === false || $class === 'stdClass') {
            return $values === false ? false : (object) $values;
        }
        return Bfwc\Pgsql\Statement::instance($class, $constructor_args, $values, false);
    }
    function pg_fetch_all(PgSql\Result $result, int $mode = PGSQL_ASSOC): array { return array_map(static fn (int $index) => Pg::row($result, $index, $mode, false), array_keys($result->rows)); }
    function pg_fetch_all_columns(PgSql\Result $result, int $field = 0): array { return array_column($result->rows, Pg::field($result, $field, 'pg_fetch_all_columns', 2)); }
    function pg_fetch_result(PgSql\Result $result, $row, $field = null): string|false|null { return Pg::cell($result, $row, $field, 'pg_fetch_result'); }
    function pg_field_is_null(PgSql\Result $result, $row, $field = null): int|false
    {
        $value = Pg::cell($result, $row, $field, 'pg_field_is_null');
        return $value === false ? false : (int) ($value === null);
    }
    function pg_field_prtlen(PgSql\Result $result, $row, $field = null): int|false
    {
        $value = Pg::cell($result, $row, $field, 'pg_field_prtlen');
        return $value === false ? false : strlen((string) $value);
    }
    function pg_num_rows(PgSql\Result $result): int { return count($result->rows); }
    function pg_num_fields(PgSql\Result $result): int { return count($result->fields); }
    function pg_field_name(PgSql\Result $result, int $field): string { return $result->fields[Pg::field($result, $field, 'pg_field_name', 2)]['name']; }
    function pg_field_num(PgSql\Result $result, string $field): int
    {
        try {
            return Pg::field($result, $field, 'pg_field_num', 2);
        } catch (ValueError) {
            return -1;
        }
    }
    function pg_field_type(PgSql\Result $result, int $field): string { return Pg::typeName($result->fields[Pg::field($result, $field, 'pg_field_type', 2)]['type']); }
    function pg_field_type_oid(PgSql\Result $result, int $field): string|int { return $result->fields[Pg::field($result, $field, 'pg_field_type_oid', 2)]['type']; }
    function pg_field_size(PgSql\Result $result, int $field): int { return $result->fields[Pg::field($result, $field, 'pg_field_size', 2)]['size']; }
    function pg_field_table(PgSql\Result $result, int $field, bool $oid_only = false): string|int|false
    {
        $oid = $result->fields[Pg::field($result, $field, 'pg_field_table', 2)]['table'];
        if ($oid === 0 || $oid_only) {
            return $oid === 0 ? false : $oid;
        }
        $name = Pg::run(Pg::of($result->connection), 'pg_field_table', 'SELECT relname FROM pg_class WHERE oid = $1', [$oid]);
        return $name && $name->rows ? $name->rows[0][0] : false;
    }
    function pg_affected_rows(PgSql\Result $result): int { return $result->affected; }
    function pg_free_result(PgSql\Result $result): bool { $result->rows = []; return true; }
    function pg_result_seek(PgSql\Result $result, int $row): bool { if (!isset($result->rows[$row])) return false; $result->cursor = $row; return true; }
    function pg_result_error(PgSql\Result $result): string|false { return ''; }
    function pg_result_error_field(PgSql\Result $result, int $field_code): string|false|null { return null; }
    function pg_result_status(PgSql\Result $result, int $mode = PGSQL_STATUS_LONG): string|int
    {
        return $mode === PGSQL_STATUS_STRING ? $result->command : ($result->fields !== [] ? PGSQL_TUPLES_OK : PGSQL_COMMAND_OK);
    }
    function pg_last_oid(PgSql\Result $result): string|int|false
    {
        $tag = explode(' ', $result->command);
        return $tag[0] === 'INSERT' && (int) ($tag[1] ?? 0) !== 0 ? (int) $tag[1] : false; // InvalidOid: false, as the extension returns
    }
    function pg_last_error(?PgSql\Connection $connection = null): string { return Pg::live($connection)->lastError; }
    function pg_dbname(?PgSql\Connection $connection = null): string { return Pg::live($connection)->dbname; }
    function pg_host(?PgSql\Connection $connection = null): string { return (string) (Pg::live($connection)->config['host'] ?? 'localhost'); }
    function pg_port(?PgSql\Connection $connection = null): string { return (string) (Pg::live($connection)->config['port'] ?? '5432'); }
    function pg_options(?PgSql\Connection $connection = null): string { return (string) (Pg::live($connection)->config['options'] ?? ''); }
    function pg_get_pid(PgSql\Connection $connection): int { return Pg::live($connection)->wire?->pid ?? 0; }
    function pg_set_error_verbosity($connection, ?int $verbosity = null): int
    {
        [$connection, $verbosity] = Pg::split($connection, $verbosity);
        $state = Pg::state($connection);
        [$previous, $state->verbosity] = [$state->verbosity, $verbosity];
        return $previous;
    }
    function pg_escape_string($connection, ?string $string = null): string { return str_replace("'", "''", $string ?? $connection); }
    function pg_escape_literal($connection, ?string $string = null): string|false { return Pg::quote(Pg::split($connection, $string)[1], "'"); }
    function pg_escape_identifier($connection, ?string $string = null): string|false { return Pg::quote(Pg::split($connection, $string)[1], '"'); }
    function pg_escape_bytea($connection, ?string $string = null): string { return '\\x' . bin2hex($string ?? $connection); }
    function pg_unescape_bytea(string $string): string
    {
        if (str_starts_with($string, '\\x')) {
            return (string) hex2bin(substr($string, 2));
        }
        return preg_replace_callback('/\\\\([0-7]{3}|\\\\)/', static fn (array $m) => $m[1] === '\\' ? '\\' : chr(octdec($m[1])), $string); // the escape format
    }
    function pg_set_client_encoding($connection, ?string $encoding = null): int
    {
        [$connection, $encoding] = Pg::split($connection, $encoding);
        return @Pg::run($connection, 'pg_set_client_encoding', 'SET client_encoding TO ' . Pg::quote($encoding, "'"), null) === false ? -1 : 0;
    }
    function pg_client_encoding(?PgSql\Connection $connection = null): string { return Pg::live($connection)->wire?->parameters['client_encoding'] ?? 'UTF8'; }
    function pg_connection_status(PgSql\Connection $connection): int { return Pg::live($connection)->wire ? PGSQL_CONNECTION_OK : PGSQL_CONNECTION_BAD; }
    function pg_connection_busy(PgSql\Connection $connection): bool { return false; }
    function pg_transaction_status(PgSql\Connection $connection): int
    {
        return match (Pg::state($connection)->wire?->status) { 'I' => PGSQL_TRANSACTION_IDLE, 'T' => PGSQL_TRANSACTION_INTRANS, 'E' => PGSQL_TRANSACTION_INERROR, default => PGSQL_TRANSACTION_UNKNOWN };
    }
    function pg_parameter_status($connection, ?string $name = null): string|false
    {
        [$connection, $name] = Pg::split($connection, $name);
        return Pg::state($connection)->wire?->parameters[$name] ?? false;
    }
    function pg_version(?PgSql\Connection $connection = null): array
    {
        return ['client' => 'bfwc-pgsql', 'protocol' => 3, 'server' => Pg::live($connection)->wire?->parameters['server_version'] ?? ''];
    }
}
`,oi=String.raw`<?php
namespace PgSql {
    final class Connection
    {
        public function __construct()
        {
            throw new \Error('Cannot directly construct PgSql\Connection, use pg_connect() instead');
        }

        public function __clone(): void
        {
            throw new \Error('Trying to clone an uncloneable object of class PgSql\Connection');
        }

        public function __serialize(): array
        {
            throw new \Exception("Serialization of 'PgSql\Connection' is not allowed");
        }

        public function __unserialize(array $data): void
        {
            throw new \Exception("Unserialization of 'PgSql\Connection' is not allowed");
        }
    }

    final class Result
    {
        /** @internal */
        public int $cursor = 0;

        /** @internal */
        public function __construct(public array $fields, public array $rows, public int $affected, public string $command, public ?Connection $connection = null)
        {
        }
    }
}

namespace Bfwc\Pgsql {
    use PgSql;

    /** @internal The pg_* functions' shared work. */
    final class Pg
    {
        public static ?PgSql\Connection $last = null;
        /** @var array<string, PgSql\Connection> open connections by a hash of their connection string (reused, as the extension does) */
        private static array $open = [];
        private static ?\WeakMap $state = null;
        private const NO_SERVER = 'no connection to the server';
        private const TYPES = [16 => 'bool', 17 => 'bytea', 18 => 'char', 19 => 'name', 20 => 'int8', 21 => 'int2', 23 => 'int4', 25 => 'text', 26 => 'oid', 114 => 'json', 700 => 'float4', 701 => 'float8', 1042 => 'bpchar', 1043 => 'varchar', 1082 => 'date', 1083 => 'time', 1114 => 'timestamp', 1184 => 'timestamptz', 1186 => 'interval', 1700 => 'numeric', 2950 => 'uuid', 3802 => 'jsonb'];

        /** A connection's state: wire (null when BAD or closed), closed, config, key, dbname, lastError, verbosity. */
        public static function state(PgSql\Connection $connection): object
        {
            if (!isset(self::$state[$connection])) {
                throw new \Error('This PgSql\Connection was not opened by pg_connect()');
            }
            return self::$state[$connection];
        }

        /** The state of the connection to use ($connection, else the last opened), which must not be closed. */
        public static function live(?PgSql\Connection $connection): object
        {
            return self::state(self::of($connection));
        }

        /** pg_connect's conninfo ('host=… dbname=…', values optionally quoted with \' and \\ escapes) or URI ('postgresql://user:pass@host:port/db'). */
        public static function connect(#[\SensitiveParameter] string $conninfo, int $flags): PgSql\Connection|false
        {
            $key = hash('sha256', $conninfo);
            $reuse = self::$open[$key] ?? null;
            if ($reuse && self::state($reuse)->wire && !($flags & PGSQL_CONNECT_FORCE_NEW)) {
                return self::$last = $reuse;
            }
            $config = [];
            if (preg_match('#^postgres(?:ql)?://#', $conninfo)) {
                $url = parse_url($conninfo);
                $config = array_filter(['host' => $url['host'] ?? null, 'port' => $url['port'] ?? null, 'user' => isset($url['user']) ? urldecode($url['user']) : null, 'password' => isset($url['pass']) ? urldecode($url['pass']) : null, 'dbname' => ltrim($url['path'] ?? '', '/') ?: null], static fn ($value) => $value !== null);
            } else {
                preg_match_all("/(\\w+)\\s*=\\s*('(?:[^'\\\\]|\\\\.)*'|\\S+)/", $conninfo, $pairs, PREG_SET_ORDER);
                foreach ($pairs as [, $name, $value]) {
                    $config[strtolower($name)] = str_starts_with($value, "'") ? preg_replace("/\\\\(['\\\\])/", '$1', substr($value, 1, -1)) : $value;
                }
            }
            try {
                $wire = Wire::fromConfig($config);
            } catch (Exception $exception) {
                trigger_error('pg_connect(): Unable to connect to PostgreSQL server: ' . $exception->errorInfo[2], E_USER_WARNING);
                return false;
            }
            $connection = (new \ReflectionClass(PgSql\Connection::class))->newInstanceWithoutConstructor();
            self::$state ??= new \WeakMap();
            self::$state[$connection] = (object) ['wire' => $wire, 'closed' => false, 'config' => $config, 'key' => $key, 'dbname' => $wire->database, 'lastError' => '', 'verbosity' => PGSQL_ERRORS_DEFAULT];
            return self::$last = self::$open[$key] = $connection;
        }

        /** The connection to use ($connection, else the last opened); throws, as the extension does, when there is none or it was closed. */
        public static function of(?PgSql\Connection $connection): PgSql\Connection
        {
            $connection ??= self::$last;
            if (!$connection) {
                throw new \Error('No PostgreSQL connection opened yet');
            }
            if (self::state($connection)->closed) {
                throw new \Error('PostgreSQL connection has already been closed');
            }
            return $connection;
        }

        public static function close(?PgSql\Connection $connection): void
        {
            $connection = self::of($connection);
            $state = self::state($connection);
            $state->wire?->close();
            $state->wire = null;
            $state->closed = true;
            if ((self::$open[$state->key] ?? null) === $connection) {
                unset(self::$open[$state->key]);
            }
            if (self::$last === $connection) {
                self::$last = null;
            }
        }

        /** Reconnect with the same settings (a closed connection throws). */
        public static function reset(PgSql\Connection $connection): bool
        {
            $state = self::live($connection);
            $state->wire?->close();
            try {
                $state->wire = Wire::fromConfig($state->config);
                return true;
            } catch (Exception) {
                $state->wire = null;
                return false;
            }
        }

        /** Whether the server answers; a BAD connection is reset first, as libpq's PQping-and-reset does. */
        public static function ping(?PgSql\Connection $connection): bool
        {
            $connection = self::of($connection);
            $state = self::state($connection);
            if ($state->wire) {
                try {
                    $state->wire->simple('SELECT 1');
                    return true;
                } catch (Exception) {
                    // fall through to a reset
                }
            }
            return self::reset($connection);
        }

        /** Run $sql: a simple query when $params is null, a named prepared statement when $prepared; failures warn and return false. */
        public static function run(PgSql\Connection $connection, string $function, string $sql, ?array $params, bool $prepared = false): PgSql\Result|false
        {
            return self::attempt($connection, $function, static function (Wire $wire) use ($connection, $sql, $params, $prepared): PgSql\Result {
                $values = $params === null ? null : array_map(static fn ($value) => Wire::text($value, '1', ''), array_values($params));
                $result = match (true) {
                    $prepared => $wire->executePrepared($sql, $values ?? []),
                    $values === null => $wire->simple($sql),
                    default => $wire->execute($sql, $values),
                };
                return new PgSql\Result($result['fields'], $result['rows'], $result['affected'], $result['command'], $connection);
            });
        }

        public static function prepare(PgSql\Connection $connection, string $name, string $sql): PgSql\Result|false
        {
            return self::attempt($connection, 'pg_prepare', static fn (Wire $wire) => new PgSql\Result([], [], 0, $wire->prepare($name, $sql)['command'], $connection));
        }

        /** $work on the connection's wire; a failure (or a BAD connection) sets the last error, warns "Query failed" and returns false. */
        private static function attempt(PgSql\Connection $connection, string $function, callable $work): PgSql\Result|false
        {
            $state = self::state($connection);
            $message = self::NO_SERVER;
            if ($state->wire) {
                try {
                    $result = $work($state->wire);
                    $state->lastError = '';
                    return $result;
                } catch (Exception $exception) {
                    $message = $exception->errorInfo[2];
                    $code = (string) $exception->errorInfo[0];
                    if (str_starts_with($code, '08') || str_starts_with($code, '57P')) {
                        // A broken connection (or a terminated backend) is BAD from now on, as libpq's is.
                        $state->wire->close();
                        $state->wire = null;
                    }
                }
            }
            $state->lastError = $message;
            trigger_error($function . '(): Query failed: ' . $message, E_USER_WARNING);
            return false;
        }

        /** Row $row (the cursor's when null, which then advances) shaped by $mode; false past the end. */
        public static function row(PgSql\Result $result, ?int $row, int $mode, bool $advance = true): array|false
        {
            $index = $row ?? $result->cursor;
            if (!isset($result->rows[$index])) {
                return false;
            }
            if ($advance) {
                $result->cursor = $index + 1;
            }
            $values = $result->rows[$index];
            if ($mode === PGSQL_NUM) {
                return $values;
            }
            $out = [];
            foreach ($result->fields as $i => $field) {
                if ($mode !== PGSQL_ASSOC) {
                    $out[$i] = $values[$i];
                }
                $out[$field['name']] = $values[$i];
            }
            return $out;
        }

        /** Field $field (index or name) of $result, or a ValueError naming $function's argument $argument, as the extension throws. */
        public static function field(PgSql\Result $result, int|string $field, string $function, int $argument): int
        {
            if (is_int($field)) {
                if ($field < 0 || $field >= count($result->fields)) {
                    throw new \ValueError($function . '(): Argument #' . $argument . ' ($field) must be less than the number of fields for this result set');
                }
                return $field;
            }
            $at = array_search($field, array_column($result->fields, 'name'), true);
            if ($at === false) {
                throw new \ValueError($function . '(): Argument #' . $argument . ' ($field) must be a field name from this result set');
            }
            return $at;
        }

        /**
         * One cell, called as pg_fetch_result is: ($result, $field) reads the
         * cursor's row and advances (false, silently, past the end); ($result,
         * $row, $field) reads $row (false with the extension's warning past the end).
         */
        public static function cell(PgSql\Result $result, mixed $rowOrField, mixed $field, string $function): string|false|null
        {
            if ($field === null) {
                $column = self::field($result, $rowOrField, $function, 2);
                if (!isset($result->rows[$result->cursor])) {
                    return false;
                }
                return $result->rows[$result->cursor++][$column];
            }
            $column = self::field($result, $field, $function, 3);
            if (!isset($result->rows[$rowOrField])) {
                trigger_error($function . '(): Unable to jump to row ' . $rowOrField . ' on PostgreSQL result index', E_USER_WARNING);
                return false;
            }
            return $result->rows[$rowOrField][$column];
        }

        public static function typeName(int $oid): string
        {
            return self::TYPES[$oid] ?? 'unknown';
        }

        public static function quote(string $value, string $quote): string
        {
            return $quote . str_replace($quote, $quote . $quote, $value) . $quote;
        }

        /** The connection and the remaining argument of a function whose leading connection is optional. */
        public static function split(mixed $first, mixed $second): array
        {
            return $second === null ? [self::of(null), $first] : [self::of($first), $second];
        }

        /** The same for a function with two further arguments. */
        public static function split3(mixed $first, mixed $second, mixed $third): array
        {
            return $third === null ? [self::of(null), $first, $second] : [self::of($first), $second, $third];
        }
    }
}
`,ii=String.raw`<?php
namespace Bfwc\Pgsql;

final class Rewriter
{
    /** Cheap test for a file that might need the rewrite: a construction or connect naming PDO, or an import mentioning it. */
    public const CANDIDATE = '/\bnew\b[^;(]*\bpdo\b|\b(?:pdo|pgsql)\s*::\s*connect\b|\buse\b[^;]*\bpdo\b/i';

    private const SKIP = [T_WHITESPACE, T_COMMENT, T_DOC_COMMENT];
    private const TARGETS = ['pdo', 'pdo\\pgsql'];

    public static function isCandidate(string $source): bool
    {
        return preg_match(self::CANDIDATE, $source) === 1 && stripos($source, '__halt_compiler') === false;
    }

    public static function rewrite(string $source): string
    {
        return self::isCandidate($source) ? self::rewriteCandidate($source) : $source;
    }

    /** The rewrite of a source {@see isCandidate()} accepted. */
    public static function rewriteCandidate(string $source): string
    {
        try {
            $tokens = \PhpToken::tokenize($source);
        } catch (\Throwable) {
            return $source;
        }
        $constant = self::constantContexts($tokens);
        $global = true;
        $aliases = []; // lower-case local name => the lower-case class it imports
        $out = '';
        $changed = false;
        for ($i = 0, $count = count($tokens); $i < $count; $i++) {
            $token = $tokens[$i];
            $replace = null;
            if ($token->id === T_NAMESPACE) {
                $next = self::next($tokens, $i + 1);
                $global = $next === null || in_array($tokens[$next]->text, [';', '{'], true);
                $aliases = [];
            } elseif ($token->id === T_USE && self::isImport($tokens, $i)) {
                $aliases = self::imports($tokens, $i + 1) + $aliases;
            } elseif (!$constant[$i] && $token->id === T_NEW) {
                $name = self::next($tokens, $i + 1);
                $paren = $name === null ? null : self::next($tokens, $name + 1);
                if ($paren !== null && $tokens[$paren]->text === '(' && self::resolve($tokens[$name], $global, $aliases) === 'pdo') {
                    $replace = ['\\Bfwc\\Pgsql\\pdo', $paren];
                }
            } elseif (!$constant[$i] && self::resolve($token, $global, $aliases) !== null) {
                $colons = self::next($tokens, $i + 1);
                $method = $colons === null ? null : self::next($tokens, $colons + 1);
                $paren = $method === null ? null : self::next($tokens, $method + 1);
                if ($paren !== null && $tokens[$colons]->id === T_DOUBLE_COLON && strtolower($tokens[$method]->text) === 'connect' && $tokens[$paren]->text === '(') {
                    $previous = self::previous($tokens, $i - 1);
                    if ($previous === null || !in_array($tokens[$previous]->id, [T_NEW, T_OBJECT_OPERATOR, T_NULLSAFE_OBJECT_OPERATOR, T_DOUBLE_COLON, T_FUNCTION], true)) {
                        $replace = ['\\Bfwc\\Pgsql\\connect', $paren];
                    }
                }
            }
            if ($replace) {
                [$call, $paren] = $replace;
                $skipped = '';
                for ($j = $i; $j < $paren; $j++) {
                    $skipped .= $tokens[$j]->text;
                }
                $out .= $call . str_repeat("\n", substr_count($skipped, "\n"));
                $changed = true;
                $i = $paren - 1;
                continue;
            }
            $out .= $token->text;
        }
        return $changed ? $out : $source;
    }

    /**
     * For each token, whether it sits where only a constant expression may:
     * a parameter list (its defaults), an attribute, a 'const' declaration, or
     * (before PHP 8.3) a 'static $x =' initialiser.
     * @return list<bool>
     */
    private static function constantContexts(array $tokens): array
    {
        $flags = [];
        $parens = 0;
        $parameterLists = []; // the paren depth each open parameter list started at
        $attribute = 0; // bracket depth inside #[ … ]
        $statement = false; // inside a const / static-variable declaration, until ';'
        $awaitingParameters = false;
        $count = count($tokens);
        for ($i = 0; $i < $count; $i++) {
            $token = $tokens[$i];
            if ($attribute > 0) {
                $attribute += $token->text === '[' ? 1 : ($token->text === ']' ? -1 : 0);
                $flags[$i] = true;
                continue;
            }
            if ($token->id === T_ATTRIBUTE) {
                $attribute = 1;
                $flags[$i] = true;
                continue;
            }
            $previous = self::previous($tokens, $i - 1);
            $afterUse = $previous !== null && $tokens[$previous]->id === T_USE;
            if ($token->id === T_CONST && !$afterUse) {
                $statement = true;
            } elseif ($token->id === T_STATIC && PHP_VERSION_ID < 80300) {
                $next = self::next($tokens, $i + 1);
                $starts = $previous === null || in_array($tokens[$previous]->id, [T_OPEN_TAG, T_ELSE], true) || in_array($tokens[$previous]->text, [';', '{', '}', ':', ')'], true);
                if ($next !== null && $tokens[$next]->id === T_VARIABLE && $starts) {
                    $statement = true;
                }
            } elseif (($token->id === T_FUNCTION || $token->id === T_FN) && !$afterUse) {
                $awaitingParameters = true;
            } elseif ($token->text === '(') {
                $parens++;
                if ($awaitingParameters) {
                    $parameterLists[] = $parens;
                    $awaitingParameters = false;
                }
            } elseif ($token->text === ')') {
                if ($parameterLists && end($parameterLists) === $parens) {
                    array_pop($parameterLists);
                }
                $parens--;
            } elseif ($token->text === ';') {
                $statement = false;
            }
            $flags[$i] = $statement || $parameterLists !== [];
        }
        return $flags;
    }

    /** The class $name refers to, when it is the global PDO or Pdo\Pgsql ('pdo', 'pdo\pgsql'); otherwise null. */
    private static function resolve(\PhpToken $name, bool $global, array $aliases): ?string
    {
        $lower = strtolower($name->text);
        $class = match ($name->id) {
            T_NAME_FULLY_QUALIFIED => substr($lower, 1),
            T_NAME_QUALIFIED => isset($aliases[strstr($lower, '\\', true)]) ? $aliases[strstr($lower, '\\', true)] . strstr($lower, '\\') : ($global ? $lower : null),
            T_STRING => $aliases[$lower] ?? ($global ? $lower : null),
            default => null,
        };
        return in_array($class, self::TARGETS, true) ? $class : null;
    }

    private static function next(array $tokens, int $from): ?int
    {
        for ($i = $from, $n = count($tokens); $i < $n; $i++) {
            if (!$tokens[$i]->is(self::SKIP)) {
                return $i;
            }
        }
        return null;
    }

    private static function previous(array $tokens, int $from): ?int
    {
        for ($i = $from; $i >= 0; $i--) {
            if (!$tokens[$i]->is(self::SKIP)) {
                return $i;
            }
        }
        return null;
    }

    /** An import 'use' (not a closure's 'use (…)' and not a trait 'use' inside a class body, which follows '{' or ';' within braces). */
    private static function isImport(array $tokens, int $at): bool
    {
        $next = self::next($tokens, $at + 1);
        if ($next === null || $tokens[$next]->text === '(') {
            return false;
        }
        $depth = 0;
        for ($i = $at - 1; $i >= 0; $i--) {
            if ($tokens[$i]->text === '}') {
                $depth++;
            } elseif ($tokens[$i]->text === '{' || $tokens[$i]->id === T_CURLY_OPEN || $tokens[$i]->id === T_DOLLAR_OPEN_CURLY_BRACES) {
                if ($depth === 0) {
                    // Directly inside braces: only a braced namespace's body holds imports.
                    $opener = self::previous($tokens, $i - 1);
                    $before = $opener === null ? null : self::previous($tokens, $opener - 1);
                    return $opener !== null && ($tokens[$opener]->id === T_NAMESPACE || ($before !== null && $tokens[$before]->id === T_NAMESPACE));
                }
                $depth--;
            }
        }
        return true;
    }

    /** What an import statement's names say about PDO: local name => the class it imports (PDO, Pdo\Pgsql, or a class shadowing PDO). */
    private static function imports(array $tokens, int $from): array
    {
        $aliases = [];
        $name = null;
        $alias = null;
        $expectAlias = false;
        for ($i = $from, $n = count($tokens); $i < $n; $i++) {
            $token = $tokens[$i];
            if ($token->is(self::SKIP)) {
                continue;
            }
            if ($token->text === '{' || ($name === null && in_array(strtolower($token->text), ['function', 'const'], true))) {
                return []; // group imports and function/constant imports never name the PDO class
            }
            if ($token->id === T_AS) {
                $expectAlias = true;
            } elseif ($token->text === ',' || $token->text === ';') {
                if ($name !== null) {
                    $target = strtolower(ltrim($name, '\\'));
                    $local = strtolower($alias ?? substr((string) strrchr('\\' . $name, '\\'), 1));
                    if ($local === 'pdo' || in_array($target, self::TARGETS, true)) {
                        $aliases[$local] = $target; // 'pdo' / 'pdo\pgsql', or what shadows the name PDO
                    }
                }
                $name = $alias = null;
                $expectAlias = false;
                if ($token->text === ';') {
                    return $aliases;
                }
            } elseif ($expectAlias) {
                $alias = $token->text;
            } else {
                $name = $token->text;
            }
        }
        return $aliases;
    }
}
`,ai=String.raw`<?php
namespace Bfwc\Pgsql;

class Statement extends \PDOStatement
{
    private string $sql;
    /** @var list<int|string> placeholder keys, in $n order */
    private array $keys;
    private array $bound = [];
    private array $fields = [];
    private array $rows = [];
    /** The next row to fetch (a cursor: fetchAll stays linear). */
    private int $cursor = 0;
    private int $affected = 0;
    private array $fetchArgs = [];
    private array $error = ['00000', null, null];

    public function __construct(private PDO $pdo, string $query, private int $fetchMode, private bool $stringify)
    {
        $this->queryString = $query;
        [$this->sql, $this->keys] = self::placeholders($query);
    }

    /** Whether $char continues an identifier (so a $ or E' there does not start a quote). */
    private static function identifierChar(string $char): bool
    {
        return $char !== '' && (ctype_alnum($char) || $char === '_' || $char === '$' || ord($char) >= 0x80);
    }

    private static function invalidParameters(string $why): Exception
    {
        return Exception::fromState('HY093', 'Invalid parameter number: ' . $why);
    }

    /**
     * ? and :name as $1…, outside quotes ('…', E'…' at a token boundary, "…"),
     * comments (-- to the line end; nested block comments), dollar quotes ($tag$…$tag$, not inside an
     * identifier) and :: casts; ?? is a literal ?. Mixing named and positional
     * placeholders is refused, as PDO does.
     */
    public static function placeholders(string $sql): array
    {
        $out = '';
        $keys = [];
        $named = [];
        $positional = false;
        $length = strlen($sql);
        for ($i = 0; $i < $length; $i++) {
            $char = $sql[$i];
            $next = $sql[$i + 1] ?? '';
            $previous = $i > 0 ? $sql[$i - 1] : '';
            if ($char === "'" || $char === '"') {
                $end = $i + 1;
                $escapes = $char === "'" && ($previous === 'E' || $previous === 'e') && !self::identifierChar($i > 1 ? $sql[$i - 2] : '');
                while ($end < $length && ($sql[$end] !== $char || ($sql[$end + 1] ?? '') === $char)) {
                    $end += ($sql[$end] === $char || ($escapes && $sql[$end] === '\\')) ? 2 : 1;
                }
                $out .= substr($sql, $i, $end - $i + 1);
                $i = $end;
            } elseif ($char === '-' && $next === '-') {
                $end = strpos($sql, "\n", $i);
                $end = $end === false ? $length : $end;
                $out .= substr($sql, $i, $end - $i);
                $i = $end - 1;
            } elseif ($char === '/' && $next === '*') {
                $depth = 0;
                for ($end = $i; $end < $length; $end++) {
                    if ($sql[$end] === '/' && ($sql[$end + 1] ?? '') === '*') {
                        $depth++;
                        $end++;
                    } elseif ($sql[$end] === '*' && ($sql[$end + 1] ?? '') === '/') {
                        $depth--;
                        $end++;
                        if ($depth === 0) {
                            break;
                        }
                    }
                }
                $end = min($end + 1, $length);
                $out .= substr($sql, $i, $end - $i);
                $i = $end - 1;
            } elseif ($char === '$' && !self::identifierChar($previous) && preg_match('/\G\$([A-Za-z_][A-Za-z0-9_]*)?\$/', $sql, $tag, 0, $i)) {
                $end = strpos($sql, $tag[0], $i + strlen($tag[0]));
                $end = $end === false ? $length : $end + strlen($tag[0]);
                $out .= substr($sql, $i, $end - $i);
                $i = $end - 1;
            } elseif ($char === ':' && $next === ':') {
                $out .= '::';
                $i++;
            } elseif ($char === ':' && preg_match('/\G:([A-Za-z_][A-Za-z0-9_]*)/', $sql, $name, 0, $i)) {
                if ($positional) {
                    throw self::invalidParameters('mixed named and positional parameters');
                }
                $named[$name[1]] ??= count($keys) + 1;
                if ($named[$name[1]] === count($keys) + 1) {
                    $keys[] = $name[1];
                }
                $out .= '$' . $named[$name[1]];
                $i += strlen($name[0]) - 1;
            } elseif ($char === '?' && $next === '?') {
                $out .= '?';
                $i++;
            } elseif ($char === '?') {
                if ($named) {
                    throw self::invalidParameters('mixed named and positional parameters');
                }
                $positional = true;
                $keys[] = count($keys);
                $out .= '$' . count($keys);
            } else {
                $out .= $char;
            }
        }
        return [$out, $keys];
    }

    private static function text(mixed $value, int $type): ?string
    {
        if ($value === null || $type === \PDO::PARAM_NULL) {
            return null;
        }
        return Wire::text($type === \PDO::PARAM_BOOL && !is_resource($value) ? (bool) $value : $value);
    }

    public function bindValue(int|string $param, mixed $value, int $type = \PDO::PARAM_STR): bool
    {
        $this->bound[is_int($param) ? $param - 1 : ltrim($param, ':')] = [$value, $type];
        return true;
    }

    public function bindParam(int|string $param, mixed &$var, int $type = \PDO::PARAM_STR, int $maxLength = 0, mixed $driverOptions = null): bool
    {
        $this->bound[is_int($param) ? $param - 1 : ltrim($param, ':')] = [&$var, $type];
        return true;
    }

    /** @internal */
    public function bfwcFailed(array $errorInfo): void
    {
        $this->error = $errorInfo;
    }

    public function execute(?array $params = null): bool
    {
        $values = [];
        if ($params !== null && count($params) !== count($this->keys)) {
            throw self::invalidParameters('number of bound variables does not match number of tokens');
        }
        foreach ($this->keys as $key) {
            if ($params !== null) {
                $name = is_int($key) ? $key : (array_key_exists($key, $params) ? $key : ':' . $key);
                if (!array_key_exists($name, $params)) {
                    throw self::invalidParameters('parameter was not defined');
                }
                $values[] = self::text($params[$name], \PDO::PARAM_STR);
            } else {
                if (!array_key_exists($key, $this->bound)) {
                    throw self::invalidParameters('parameter was not defined');
                }
                [$value, $type] = $this->bound[$key];
                $values[] = self::text($value, $type);
            }
        }
        $result = $this->pdo->bfwcRun($this->sql, $values, $this);
        if ($result === null) {
            return false;
        }
        $this->error = ['00000', null, null];
        $this->fields = $result['fields'];
        $this->rows = $result['rows'];
        $this->cursor = 0;
        $this->affected = $result['affected'];
        return true;
    }

    private function value(?string $text, int $type): mixed
    {
        if ($text === null || $this->stringify) {
            return $text;
        }
        return match ($type) {
            16 => $text === 't',
            // int8 and oid fit PHP's int only on 64-bit; past PHP_INT_MAX (php-wasm is 32-bit) they stay strings, as pdo_pgsql leaves them.
            20, 21, 23, 26 => PHP_INT_SIZE === 8 || (string) (int) $text === ltrim($text, '+') ? (int) $text : $text,
            700, 701 => (float) $text,
            default => $text,
        };
    }

    private function shape(array $row, int $mode, array $args): mixed
    {
        $values = [];
        foreach ($row as $i => $text) {
            $values[$i] = $this->value($text, $this->fields[$i]['type']);
        }
        $names = array_column($this->fields, 'name');
        return match ($mode & ~\PDO::FETCH_PROPS_LATE) {
            \PDO::FETCH_ASSOC => array_combine($names, $values),
            \PDO::FETCH_NUM => $values,
            \PDO::FETCH_BOTH => array_combine($names, $values) + $values,
            \PDO::FETCH_OBJ => (object) array_combine($names, $values),
            \PDO::FETCH_COLUMN => $values[$args[0] ?? 0] ?? null,
            \PDO::FETCH_CLASS => self::instance($args[0] ?? \stdClass::class, $args[1] ?? [], array_combine($names, $values), (bool) ($mode & \PDO::FETCH_PROPS_LATE)),
            default => throw new \PDOException('Fetch mode ' . $mode . ' is not supported by the runtime\'s pgsql client (ASSOC, NUM, BOTH, OBJ, COLUMN, KEY_PAIR, CLASS are)'),
        };
    }

    /** @internal An object of $class with $properties set before its constructor runs (after, when $late); pg_fetch_object shares it. */
    public static function instance(string $class, array $args, array $properties, bool $late): object
    {
        $object = (new \ReflectionClass($class))->newInstanceWithoutConstructor();
        $assign = function () use ($object, $properties) {
            foreach ($properties as $name => $value) {
                $object->$name = $value;
            }
        };
        if (!$late) {
            \Closure::bind($assign, null, $class)();
        }
        if (method_exists($object, '__construct')) {
            $object->__construct(...$args);
        }
        if ($late) {
            \Closure::bind($assign, null, $class)();
        }
        return $object;
    }

    private function mode(int $mode): int
    {
        return $mode === \PDO::FETCH_DEFAULT ? $this->fetchMode : $mode;
    }

    private function next(): ?array
    {
        return $this->cursor < count($this->rows) ? $this->rows[$this->cursor++] : null;
    }

    public function fetch(int $mode = \PDO::FETCH_DEFAULT, int $cursorOrientation = \PDO::FETCH_ORI_NEXT, int $cursorOffset = 0): mixed
    {
        $row = $this->next();
        if ($row === null) {
            return false;
        }
        $mode = $this->mode($mode);
        return $mode === \PDO::FETCH_KEY_PAIR ? [$this->value($row[0], $this->fields[0]['type']) => $this->value($row[1], $this->fields[1]['type'])] : $this->shape($row, $mode, $this->fetchArgs);
    }

    public function fetchAll(int $mode = \PDO::FETCH_DEFAULT, mixed ...$args): array
    {
        $mode = $this->mode($mode);
        $args = $args ?: $this->fetchArgs;
        $out = [];
        while (($row = $this->next()) !== null) {
            if ($mode === \PDO::FETCH_KEY_PAIR) {
                $out[$this->value($row[0], $this->fields[0]['type'])] = $this->value($row[1], $this->fields[1]['type']);
            } else {
                $out[] = $this->shape($row, $mode, $args);
            }
        }
        return $out;
    }

    public function fetchColumn(int $column = 0): mixed
    {
        $row = $this->next();
        return $row === null ? false : $this->value($row[$column] ?? null, $this->fields[$column]['type'] ?? 25);
    }

    public function fetchObject(?string $class = 'stdClass', array $constructorArgs = []): object|false
    {
        $row = $this->next();
        return $row === null ? false : $this->shape($row, \PDO::FETCH_CLASS, [$class ?? \stdClass::class, $constructorArgs]);
    }

    public function setFetchMode(int $mode, mixed ...$args): bool
    {
        $this->fetchMode = $mode;
        $this->fetchArgs = $args;
        return true;
    }

    public function rowCount(): int
    {
        return $this->affected;
    }

    public function columnCount(): int
    {
        return count($this->fields);
    }

    public function getColumnMeta(int $column): array|false
    {
        $field = $this->fields[$column] ?? null;
        return $field ? ['name' => $field['name'], 'pgsql:oid' => $field['type'], 'native_type' => (string) $field['type'], 'len' => -1, 'precision' => -1, 'flags' => []] : false;
    }

    public function closeCursor(): bool
    {
        $this->rows = [];
        $this->cursor = 0;
        return true;
    }

    public function errorCode(): ?string
    {
        return $this->error[0];
    }

    public function errorInfo(): array
    {
        return $this->error;
    }

    public function getIterator(): \Iterator
    {
        while (($row = $this->fetch()) !== false) {
            yield $row;
        }
    }
}
`,li=String.raw`<?php
namespace Bfwc\Pgsql;

final class Wire
{
    /** @var resource */
    private $socket;
    private string $buffer = '';
    /** ReadyForQuery's status: I (idle), T (in a transaction), E (in a failed transaction). */
    public string $status = 'I';
    /** The database connected to. */
    public string $database;
    /** The backend's process id (BackendKeyData). */
    public int $pid = 0;
    /** @var array<string, string> ParameterStatus values (server_version …). */
    public array $parameters = [];
    private string $endpoint;
    /** Whether the server has sent anything yet. */
    private bool $answered = false;
    /** An ErrorResponse waiting for ReadyForQuery, rethrown if the server hangs up first. */
    private ?Exception $pending = null;

    public function __construct(string $host, int $port, string $user, string $database, ?string $password, float $timeout)
    {
        $this->endpoint = '"' . $host . '", port ' . $port;
        $this->database = $database;
        $socket = @stream_socket_client('tcp://' . $host . ':' . $port, $errno, $errstr, $timeout);
        if (!$socket) {
            throw Exception::fromState('08006', 'connection to server at "' . $host . '", port ' . $port . ' failed: ' . ($errstr ?: 'Connection refused'));
        }
        stream_set_blocking($socket, true);
        $this->socket = $socket;
        $params = "user\0" . $user . "\0database\0" . $database . "\0client_encoding\0UTF8\0application_name\0bfwc-php\0\0";
        $this->send(pack('NN', 8 + strlen($params), 196608) . $params);
        $this->authenticate($user, $password ?? '');
        $this->untilReady();
    }

    /**
     * Connect from libpq-style settings (host, port, dbname, user, password,
     * connect_timeout), as a DSN or conninfo string gives them; explicit
     * credentials win. The database defaults to the user, as libpq's does.
     */
    public static function fromConfig(#[\SensitiveParameter] array $config, ?string $user = null, #[\SensitiveParameter] ?string $password = null): self
    {
        $user ??= $config['user'] ?? 'postgres';
        return new self($config['host'] ?? 'localhost', (int) ($config['port'] ?? 5432), $user, $config['dbname'] ?? $user, $password ?? $config['password'] ?? null, (float) ($config['connect_timeout'] ?? 30));
    }

    /** A PHP value as a text-format parameter: null stays null, a stream is read, booleans become $true / $false. */
    public static function text(mixed $value, string $true = 't', string $false = 'f'): ?string
    {
        if ($value === null) {
            return null;
        }
        if (is_resource($value)) {
            return stream_get_contents($value);
        }
        if (is_bool($value)) {
            return $value ? $true : $false;
        }
        return (string) $value;
    }

    public static function frame(string $type, string $body): string
    {
        return $type . pack('N', strlen($body) + 4) . $body;
    }

    private function send(string $bytes): void
    {
        $length = strlen($bytes);
        for ($offset = 0; $offset < $length; $offset += $written) {
            $written = @fwrite($this->socket, substr($bytes, $offset)); // a failure is reported below, as the extension reports it
            if ($written === false || $written === 0) {
                throw Exception::fromState('08006', 'server closed the connection while the client was sending');
            }
        }
    }

    private function read(int $length): string
    {
        while (strlen($this->buffer) < $length) {
            $chunk = fread($this->socket, max(65536, $length - strlen($this->buffer)));
            if ($chunk === false || ($chunk === '' && feof($this->socket))) {
                // An error the server sent before hanging up says why (a FATAL during a query, a terminated backend).
                if ($this->pending) {
                    throw $this->pending;
                }
                // php-wasm reports a connect as made at once; a refused one ends before the server says anything.
                throw Exception::fromState('08006', $this->answered ? 'server closed the connection unexpectedly' : 'connection to server at ' . $this->endpoint . ' failed: Connection refused (is the database running?)');
            }
            $this->answered = true;
            $this->buffer .= $chunk;
        }
        $out = substr($this->buffer, 0, $length);
        $this->buffer = (string) substr($this->buffer, $length);
        return $out;
    }

    /** @return array{0: string, 1: string} the message type and its body */
    private function message(): array
    {
        $head = $this->read(5);
        $length = unpack('N', substr($head, 1))[1];
        return [$head[0], $length > 4 ? $this->read($length - 4) : ''];
    }

    private function authenticate(string $user, string $password): void
    {
        for (;;) {
            [$type, $body] = $this->message();
            if ($type === 'E') {
                throw self::error($body)[0];
            }
            if ($type !== 'R') {
                throw Exception::fromState('08P01', 'unexpected message "' . $type . '" during authentication');
            }
            $method = unpack('N', $body)[1];
            if ($method === 0) {
                return;
            } elseif ($method === 3) {
                $this->send(self::frame('p', $password . "\0"));
            } elseif ($method === 5) {
                $this->send(self::frame('p', 'md5' . md5(md5($password . $user) . substr($body, 4, 4)) . "\0"));
            } else {
                throw Exception::fromState('28000', 'authentication method ' . $method . ' (SASL/SCRAM, GSS, SSPI …) is not supported by the runtime\'s pgsql client; trust, password and md5 are');
            }
        }
    }

    /**
     * Messages up to ReadyForQuery; an ErrorResponse among them is thrown after
     * it — at once when it is FATAL or PANIC (the server hangs up; no
     * ReadyForQuery follows). COPY is refused rather than left to deadlock:
     * COPY FROM STDIN is answered with CopyFail, COPY TO STDOUT's data is
     * drained, and either ends as an error.
     */
    private function untilReady(?callable $each = null): void
    {
        $this->pending = null;
        for (;;) {
            [$type, $body] = $this->message();
            if ($type === 'Z') {
                $this->status = $body;
                $error = $this->pending;
                $this->pending = null;
                if ($error) {
                    throw $error;
                }
                return;
            }
            if ($type === 'E') {
                [$exception, $severity] = self::error($body);
                if ($severity === 'FATAL' || $severity === 'PANIC') {
                    $this->pending = null;
                    throw $exception;
                }
                $this->pending ??= $exception;
            } elseif ($type === 'G') {
                $this->send(self::frame('f', "COPY FROM STDIN is not supported by the runtime's pgsql client\0"));
                $this->pending ??= Exception::fromState('0A000', 'COPY FROM STDIN is not supported by the runtime\'s pgsql client; use INSERT');
            } elseif ($type === 'H' || $type === 'W') {
                $this->pending ??= Exception::fromState('0A000', 'COPY TO STDOUT is not supported by the runtime\'s pgsql client; use SELECT');
            } elseif ($type === 'd' || $type === 'c') {
                continue; // COPY TO STDOUT's data, drained
            } elseif ($type === 'K') {
                $this->pid = unpack('N', $body)[1];
            } elseif ($type === 'S') {
                [$name, $value] = explode("\0", $body);
                $this->parameters[$name] = $value;
            } elseif ($each && !$this->pending) {
                $each($type, $body);
            }
        }
    }

    /** @return array{0: Exception, 1: string} the exception and the severity (ERROR, FATAL, PANIC …) */
    public static function error(string $body): array
    {
        $fields = [];
        for ($i = 0, $n = strlen($body); $i < $n && $body[$i] !== "\0"; $i = $end + 1) {
            $end = strpos($body, "\0", $i + 1);
            if ($end === false) {
                break; // a truncated field: keep what was read
            }
            $fields[$body[$i]] = substr($body, $i + 1, $end - $i - 1);
        }
        $severity = $fields['V'] ?? $fields['S'] ?? 'ERROR';
        $message = ($fields['S'] ?? $severity) . ':  ' . ($fields['M'] ?? 'unknown error') . (isset($fields['D']) ? "\nDETAIL:  " . $fields['D'] : '');
        return [Exception::fromState($fields['C'] ?? 'XX000', $message), $severity];
    }

    /**
     * One statement with $1… parameters (null or text), results as text.
     * @return array{fields: list<array{name: string, type: int}>, rows: list<list<?string>>, affected: int, command: string}
     */
    public function execute(string $sql, array $params): array
    {
        $this->send(self::frame('P', "\0" . $sql . "\0" . pack('n', 0)) . self::bind('', $params));
        return $this->results();
    }

    /** Parse $sql as the named prepared statement $name (pg_prepare). */
    public function prepare(string $name, string $sql): array
    {
        $this->send(self::frame('P', $name . "\0" . $sql . "\0" . pack('n', 0)) . self::frame('S', ''));
        return $this->results();
    }

    /** Run the named prepared statement $name with $params (pg_execute). */
    public function executePrepared(string $name, array $params): array
    {
        $this->send(self::bind($name, $params));
        return $this->results();
    }

    /** Bind, Describe, Execute and Sync for $statement ('' is the unnamed one). */
    private static function bind(string $statement, array $params): string
    {
        $bind = "\0" . $statement . "\0" . pack('nn', 0, count($params));
        foreach ($params as $value) {
            $bind .= $value === null ? pack('N', -1) : pack('N', strlen($value)) . $value;
        }
        $bind .= pack('n', 0);
        return self::frame('B', $bind) . self::frame('D', "P\0") . self::frame('E', "\0" . pack('N', 0)) . self::frame('S', '');
    }

    /** Statements as one simple query (several allowed: a migration); the last result's rows. */
    public function simple(string $sql): array
    {
        $this->send(self::frame('Q', $sql . "\0"));
        return $this->results();
    }

    private function results(): array
    {
        $result = ['fields' => [], 'rows' => [], 'affected' => 0, 'command' => ''];
        $this->untilReady(function (string $type, string $body) use (&$result) {
            if ($type === 'T') {
                $result = ['fields' => self::fields($body), 'rows' => [], 'affected' => 0, 'command' => ''];
            } elseif ($type === 'D') {
                $result['rows'][] = self::row($body);
            } elseif ($type === 'C') {
                $result['command'] = rtrim($body, "\0");
                $tag = explode(' ', $result['command']);
                $result['affected'] = is_numeric(end($tag)) ? (int) end($tag) : 0;
            }
        });
        return $result;
    }

    private static function fields(string $body): array
    {
        $count = unpack('n', $body)[1];
        $fields = [];
        for ($i = 0, $at = 2; $i < $count; $i++) {
            $end = strpos($body, "\0", $at);
            if ($end === false) {
                throw Exception::fromState('08P01', 'malformed RowDescription from the server');
            }
            $name = substr($body, $at, $end - $at);
            $meta = unpack('Ntable/ncolumn/Ntype/nsize/Nmod/nformat', substr($body, $end + 1, 18));
            $fields[] = ['name' => $name, 'type' => $meta['type'], 'table' => $meta['table'], 'size' => $meta['size'] > 32767 ? $meta['size'] - 65536 : $meta['size']];
            $at = $end + 19;
        }
        return $fields;
    }

    private static function row(string $body): array
    {
        $count = unpack('n', $body)[1];
        $row = [];
        for ($i = 0, $at = 2; $i < $count; $i++) {
            $length = unpack('N', substr($body, $at, 4))[1];
            $at += 4;
            if ($length === -1 || $length === 4294967295) { // NULL (-1), as 32-bit (php-wasm) and 64-bit PHP unpack it
                $row[] = null;
            } else {
                $row[] = substr($body, $at, $length);
                $at += $length;
            }
        }
        return $row;
    }

    public function close(): void
    {
        if (is_resource($this->socket)) {
            @fwrite($this->socket, self::frame('X', ''));
            fclose($this->socket);
        }
    }

    public function __destruct()
    {
        $this->close();
    }
}

class Exception extends \PDOException
{
    public static function fromState(string $state, string $message): self
    {
        $exception = new self('SQLSTATE[' . $state . ']: ' . $message);
        $exception->code = $state;
        $exception->errorInfo = [$state, 7, $message];
        return $exception;
    }
}
`,le="/bfwc",Me="/internal/shared/auto_prepend_file.php",ci=`<?php
spl_autoload_register(static function (string $class): void {
    // Class names are case-insensitive: keys are lower-case, and so is the lookup (PDOPgsql finds pdopgsql).
    static $files = ['bfwc\\pgsql\\wire' => 'wire.php', 'bfwc\\pgsql\\exception' => 'wire.php', 'bfwc\\pgsql\\pdo' => 'pdo.php', 'bfwc\\pgsql\\statement' => 'statement.php', 'bfwc\\pgsql\\rewriter' => 'rewriter.php', 'pdo\\pgsql' => 'pdo-pgsql.php', 'bfwc\\pgsql\\pg' => 'pg.php', 'pgsql\\connection' => 'pg.php', 'pgsql\\result' => 'pg.php'];
    $file = $files[strtolower($class)] ?? null;
    if ($file !== null) {
        require_once '${le}/pgsql/' . $file;
    }
});
require_once '${le}/pgsql/includes.php';
if (!function_exists('pg_connect')) {
    require_once '${le}/pgsql/functions.php';
}
\\Bfwc\\Pgsql\\Includes::register();
if (\\Bfwc\\Pgsql\\Includes::rewritesPrimary()) {
    require \\Bfwc\\Pgsql\\Includes::$primary;
    exit;
}
`,di={"prepend.php":ci,"pgsql/wire.php":li,"pgsql/pdo.php":ri,"pgsql/statement.php":ai,"pgsql/includes.php":ti,"pgsql/rewriter.php":ii,"pgsql/functions.php":si,"pgsql/pg.php":oi,"pgsql/pdo-pgsql.php":ni};function ui(e){for(const[r,o]of Object.entries(di)){const s=`${le}/${r}`;e.mkdirTree(s.slice(0,s.lastIndexOf("/"))),e.writeFile(s,o)}const t=`
require_once '${le}/prepend.php';
`,n=ce(e,Me)?new TextDecoder().decode(e.readFile(Me)):`<?php
`;n.includes(t)||e.writeFile(Me,`${n.replace(/\?>\s*$/,"")}${t}`)}const fi=e=>/^127\./.test(e)||e==="0.0.0.0"||e==="::1"||e==="localhost",pi=/^bfwc-tcp:\/\/\[?([^\]]*)\]?:(\d+)$/,Ue=0,je=1,jt=2,se=3;function $i(e){return class{url;CONNECTING=Ue;OPEN=je;CLOSING=jt;CLOSED=se;readyState=Ue;binaryType="arraybuffer";onopen=null;onmessage=null;onclose=null;onerror=null;listeners=new Map;channel;constructor(n){this.url=n;const r=pi.exec(n),o=r?.[1]??"",s=Number(r?.[2]);if(!r||!fi(o)){queueMicrotask(()=>this.fail());return}e(s).then(i=>{if(!i)return this.fail();if(this.readyState!==Ue)return i.close();this.channel=i,this.readyState=je,i.onData(a=>this.emit("message",a)),i.onClose(()=>this.ended()),this.emit("open")},()=>this.fail())}send(n){if(this.readyState!==je||!this.channel)return;const r=n instanceof ArrayBuffer?new Uint8Array(n):new Uint8Array(n.buffer,n.byteOffset,n.byteLength);this.channel.send(r.slice())}setSocketOpt(){}close(){this.readyState===jt||this.readyState===se||(this.channel?.close(),this.ended())}on(n,r){return this.add(n,r,!1,!1)}once(n,r){return this.add(n,r,!0,!1)}addEventListener(n,r){this.add(n,r,!1,!0)}removeListener(n,r){return this.listeners.set(n,(this.listeners.get(n)??[]).filter(o=>o.listener!==r)),this}off(n,r){return this.removeListener(n,r)}removeEventListener(n,r){this.removeListener(n,r)}add(n,r,o,s){return this.listeners.set(n,[...this.listeners.get(n)??[],{listener:r,once:o,dom:s}]),this}emit(n,r){const o=this.listeners.get(n)??[];this.listeners.set(n,o.filter(l=>!l.once));const s=r?r.slice().buffer:void 0,i={type:n,target:this,data:s};for(const{listener:l,dom:c}of o)c?l(i):r?l(r,!0):l();const a={open:this.onopen,message:this.onmessage,close:this.onclose,error:this.onerror}[n];a?.(i)}ended(){this.readyState!==se&&(this.readyState=se,this.channel=void 0,queueMicrotask(()=>this.emit("close")))}fail(){this.readyState!==se&&(this.emit("error"),this.ended())}}}function hi(e,t){const n=e.websocket??={};n.url=(o,s,i)=>`bfwc-tcp://${s.includes(":")?`[${s}]`:s}:${i}`,n.subprotocol="binary";const r=$i(t);n.decorator=()=>r}const mi=(e,t)=>`[${new Date().toUTCString()}] Failed to listen on ${e}:${t} (reason: Address already in use)
`;function Qi(e){const t=e.dial?void 0:st(e.post),n=e.dial??(o=>t.dial(o));let r="localhost";return dt(e.post,o=>{async function s(a,l){const c=await e.loadPhp({baseUrl:a.php?.baseUrl,phpVersion:gt(a.php?.phpVersion)});hi(c.module,n),ui(c.module.FS),lt(l,c.module.FS);const d=$n(c.module.FS,u=>{o.exited||e.post({type:"fs",ops:u})});return o.mounted({apply:u=>d.quietly(()=>ct(c.module.FS,u)),flush:()=>d.flush()}),c.php.chdir(U(a.cwd)),c}async function i(a,l,c,d){const u=await s(a,c);return d.exited?{kind:"exited",code:0}:ei(u,l,{cwd:U(a.cwd),env:a.env,io:d.io,composer:a.php?.composer,fetch:e.fetch,platformKnown:f=>e.post({type:"php-platform",phpVersion:f.phpVersion,extensions:[...f.extensions]})})}return{addressInUse:a=>mi(r,a),plan(a,l){const c=Hn(a.command,a.args,Vn(a.env,a.cwd,l));if(!c.ok)return{ok:!1,message:`${a.command}: ${c.reason}
`,code:1};try{gt(a.php?.phpVersion)}catch(u){return{ok:!1,message:`${u.message}
`,code:1}}const d=Qn(c.invocation,U);return d.kind==="serve"&&(r=d.server.host),{ok:!0,port:d.kind==="serve"?d.server.port:void 0,run:u=>i(a,d,u,o)}},receive:a=>!!t?.receive(a)}})}function gi(e){return[...e.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(t=>t[1]??t[2]??t[3])}function yi(e,t,n,r){if(n===null)return{ok:!0};const o=N(t,"Properties","launchSettings.json"),s=e(o);if(s===void 0)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: ${o} does not exist.`}:{ok:!0};let i;try{i=JSON.parse(s).profiles??{}}catch(u){return{ok:!1,reason:`A JSON parsing exception occurred in ${o}: ${u.message}`}}const a=n?Object.entries(i).find(([u])=>u===n):Object.entries(i).find(([,u])=>u.commandName==="Project");if(!a)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: it is not in ${o}.`}:{ok:!0};const[l,c]=a,d={};for(const[u,f]of Object.entries(c.environmentVariables??{}))d[u]=String(f);return c.applicationUrl&&r.ASPNETCORE_URLS===void 0&&d.ASPNETCORE_URLS===void 0&&(d.ASPNETCORE_URLS=c.applicationUrl),{ok:!0,profile:{name:l,env:d,args:c.commandLineArgs?gi(c.commandLineArgs):[]}}}class j extends Error{name="DotnetBundleError"}const _i="/dotnet/refs",Ft="bfwc-dotnet-",En=e=>e.endsWith("/")?e:`${e}/`,wi=e=>e instanceof Error?e.message:String(e);async function $t(e){const t=new Uint8Array(await crypto.subtle.digest("SHA-256",e));return Array.from(t,n=>n.toString(16).padStart(2,"0")).join("")}function bi(e){const t=e.Bfwc?.Host?.Exports;if(!t)throw new j("The .NET runtime bundle has no Bfwc.Host.Exports: it was not built from dotnet-host/.");return t}async function Ze(e,t,n){try{return await e(t,n)}catch(r){throw new j(`The .NET runtime bundle could not be reached (${t}: ${wi(r)}).`)}}async function Sn(e,t){const n=`${En(e)}manifest.json`,r=await Ze(t,n);if(!r.ok)throw new j(`The .NET runtime bundle's manifest could not be loaded (${n}: HTTP ${r.status}).`);const o=await r.text();let s;try{s=JSON.parse(o)}catch{throw new j(`The .NET runtime bundle's manifest (${n}) is not JSON.`)}if(s?.format!==yt.format)throw new j(`The .NET runtime bundle at ${e} is format ${String(s?.format)}; this runtime reads format ${yt.format}. To get one this runtime reads, ${rt}.`);return{manifest:s,text:o}}async function vi(e,t=fetch){return(await Sn(e,t)).manifest}async function ki(e,t){const n=globalThis.caches;if(!n)return(s,i)=>Ze(t,s,i);const r=`${Ft}${(await $t(new TextEncoder().encode(e))).slice(0,32)}`;let o;try{o=await n.open(r);for(const s of await n.keys())s.startsWith(Ft)&&s!==r&&n.delete(s)}catch{o=void 0}return async(s,i)=>{const a=await o?.match(s).catch(()=>{});if(a)return a;const l=await Ze(t,s,i);return l.ok&&o&&await o.put(s,l.clone()).catch(()=>{}),l}}async function Bt(e,t,n,r){const o=n.files?.[r];if(!o)throw new j(`The .NET runtime bundle's manifest has no hash for ${r}: to get a complete one, ${rt}.`);const s=await e(new URL(r,t).href);if(!s.ok)throw new j(`${r} of the .NET runtime bundle could not be loaded (HTTP ${s.status}).`);const i=new Uint8Array(await s.arrayBuffer());if(await $t(i)!==o)throw new j(`${r} of the .NET runtime bundle does not match its manifest's hash: refusing it.`);return i}async function Ei(e,t,n){const r=[];for(const o of n){const{offset:s,length:i}=o;if(!(Number.isSafeInteger(s)&&Number.isSafeInteger(i)&&s>=0&&i>=0&&s+i<=t.byteLength)||!/^[\w.-]+\.dll$/i.test(o.name))throw new j(`The "${e}" reference pack's entry ${JSON.stringify(o.name)} is out of bounds or misnamed: refusing it.`);const l=t.subarray(s,s+i);if(await $t(l)!==o.sha256)throw new j(`${e}/${o.name} does not match its manifest's hash: refusing it.`);r.push({name:o.name,bytes:l})}return r}async function zi(e){const t=e.fetch??((p,$)=>fetch(p,$)),n=En(e.bundleUrl),{manifest:r,text:o}=await Sn(n,t),s=await ki(o,t);await Bt(s,n,r,r.entry);const i=e.importModule??(p=>import(p)),{dotnet:a}=await i(new URL(r.entry,n).href);let l=a.withEnvironmentVariables(e.env).withModuleConfig({onExit:p=>e.onExit?.(p)});globalThis.caches&&(l=l.withResourceLoader((p,$,y,w)=>p==="dotnetjs"?void 0:s(y,w?{integrity:w}:void 0)));const c=await l.create();c.setModuleImports("bfwc",e.imports);const d=bi(await c.getAssemblyExports(r.assembly)),u=c.Module.FS,f=new Map;async function h(p){const $=f.get(p);if($)return $;const y=r.references[p];if(!y)throw new j(`The .NET runtime bundle has no "${p}" reference assemblies.`);const w=await Ei(p,await Bt(s,n,r,y.pack),y.files),v=`${_i}/${p}`;u.mkdirTree(v);const E=new Map;for(const A of w){const C=`${v}/${A.name}`;u.writeFile(C,A.bytes),E.set(`${p}/${A.name}`,C)}return f.set(p,E),E}return{exports:d,FS:u,manifest:r,async mountReferences(p){const $=new Map;for(const y of new Set(p))for(const[w,v]of await h(y))$.set(w,v);return $}}}function Si(e){const t={};for(const[n,r]of Object.entries(JSON.parse(e)))t[n.toLowerCase()]=r.length===1?r[0]:r;return t}function Ti(e){let t;const n=new Set,r=new Map,o=new Map;let s=1,i=1;const a=c=>d=>new Promise((u,f)=>{if(!t)return f(new Error("The .NET runtime is not running."));const h=s++;r.set(h,{resolve:u,reject:f}),t.Request(h,c,d.method,d.url,JSON.stringify(d.headers),d.body??new Uint8Array(0))});return{imports:{stdout:c=>e.stdout(c),stderr:c=>e.stderr(c),listen(c){return e.taken.has(c)&&!n.has(c)?!1:(e.taken.add(c),n.add(c),e.post({type:"listen",port:c}),!0)},unlisten(c){n.delete(c)&&(e.taken.delete(c),e.post({type:"unlisten",port:c}))},respondHead(c,d,u){const f=r.get(c);if(!f)return;const h=new ReadableStream({start:p=>{f.body=p},cancel:()=>{r.delete(c),t?.CancelRequest(c)}});f.resolve({status:d,headers:Si(u),body:h})},respondChunk(c,d){r.get(c)?.body?.enqueue(d.slice())},respondEnd(c,d){const u=r.get(c);if(r.delete(c),!!u){if(!u.body)return u.reject(new Error(d??"The response ended before its head."));d?u.body.error(new Error(d)):u.body.close()}},async dial(c){const d=await e.dial(c);if(!d)return-1;const u=i++;return o.set(u,d),d.onData(f=>o.has(u)&&t?.TcpData(u,f)),d.onClose(()=>{o.delete(u)&&t?.TcpClosed(u)}),u},send(c,d){o.get(c)?.send(d.slice())},hangUp(c){const d=o.get(c);o.delete(c),d?.close()}},listening:n,handlerFor:c=>n.has(c)?a(c):void 0,attach(c){t=c},stop(){t?.Stop()},closeAll(){for(const c of r.values())c.body?c.body.error(new Error("The process exited.")):c.reject(new Error("The process exited."));r.clear();for(const c of o.values())c.close();o.clear()}}}const Pi={DOTNET_CLI_TELEMETRY_OPTOUT:"1",DOTNET_NOLOGO:"1",DOTNET_SKIP_FIRST_TIME_EXPERIENCE:"1"},Tn=e=>e.outputInProject?U(e.outputPath):e.outputPath;function Oi(e,t){const n=`Microsoft.AspNetCore.App ${t.runtimeVersion} [browser]
Microsoft.NETCore.App ${t.runtimeVersion} [browser]
`;switch(e){case"version":return`${t.sdkVersion}
`;case"list-sdks":return`${t.sdkVersion} [browser]
`;case"list-runtimes":return n;case"info":return`.NET SDK:
 Version:           ${t.sdkVersion}

Runtime Environment:
 OS Name:     browser
 RID:         browser-wasm

.NET runtimes installed:
${n.replace(/^/gm,"  ").trimEnd()}
`;default:return`Usage: dotnet [command] [options]

Commands available in the browser runtime:
  run        Build and run a project, or a file-based program (dotnet run app.cs).
  build      Build a project.
  clean      Remove a project's build output.
  restore    Check a project's packages against the bundled ones.
  <app.dll>  Run a built application.
`}}function Fe(e,t){const n="configuration"in t?t.configuration:"Debug";if(t.kind==="run"&&t.file)return _t(e.files,L(e.cwd,t.file),n);const r=Kn(e.files,e.cwd,t.project,t.kind==="run"?"run":"build");return r.ok?_t(e.files,r.path,n,t.kind==="build"?t.output:void 0):r}async function Ai(e,t){const{io:n}=t,r=s=>(n.stderr(`${s}
`),{kind:"done",code:1}),o={...Pi,...t.env};switch(e.kind){case"info":return n.stdout(Oi(e.what,await t.manifest())),{kind:"done",code:0};case"exec":return{kind:"runtime",work:{env:o,run:{assembly:U(L(t.cwd,e.assembly)),args:e.appArgs,cwd:U(t.cwd)}}};case"restore":case"clean":{const s=Fe(t,e);if(!s.ok)return r(s.reason);if(e.kind==="clean"){const i=zn(s.plan);if(!i.ok)return r(i.reason);const a=i.paths.filter(l=>t.files.isFile(l));a.length&&t.sendOps(a.map(l=>({op:"remove",path:l}))),n.stdout(a.length?a.map(l=>`  Deleting file "${l}".
`).join(""):`  Nothing to clean in ${K(s.plan.outputPath)}.
`)}else{for(const i of s.plan.notes)n.stdout(`  ${i}
`);n.stdout(`  Restore complete: ${s.plan.projectFile} uses ${s.plan.packages.length?"bundled packages only":"no NuGet packages"}.
`)}return{kind:"done",code:0}}case"build":{const s=Fe(t,e);return s.ok?{kind:"runtime",work:{env:o,build:s.plan}}:r(s.reason)}case"run":{const s=Fe(t,e);if(!s.ok)return r(s.reason);const i=s.plan;if(i.outputKind!=="exe")return r(`Unable to run your project.
Ensure you have a runnable project type and ensure '${i.projectFile}' supports running: its OutputType is Library.`);const a=i.fileBased?{ok:!0}:yi(c=>t.files.readText(c),i.projectDir,e.launchProfile,o);if(!a.ok)return r(a.reason);const l=i.web?i.projectDir:t.cwd;return{kind:"runtime",work:{env:{...o,...a.profile?.env},build:e.noBuild?void 0:i,run:{assembly:Tn(i),args:[...a.profile?.args??[],...e.appArgs],cwd:U(l)}}}}}}function Ri(e,t,n,r=!1){const o=new Set;for(const s of e.referenceGroups)for(const i of n.references[s]?.files??[])o.add(t.get(`${s}/${i.name}`));for(const s of e.packages)for(const i of n.packages[s]?.references??[])t.has(i)&&o.add(t.get(i));return JSON.stringify({projectFile:U(e.projectFile),projectDir:U(e.projectDir),assemblyName:e.assemblyName,outputKind:e.outputKind,outputPath:Tn(e),sources:e.sources.map(U),globalUsings:e.globalUsings,references:[...o].filter(Boolean),nullable:e.nullable,allowUnsafe:e.allowUnsafe,langVersion:e.langVersion,fileBased:e.fileBased,defines:e.defines,optimize:e.optimize,warningsAsErrors:e.warningsAsErrors,noWarn:e.noWarn,quiet:r})}async function Ni(e,t,n){if(e.build){const r=e.build;for(const a of r.notes)n.stdout(`  ${a}
`);const o=[...r.referenceGroups,...r.packages.flatMap(a=>(t.manifest.packages[a]?.references??[]).map(l=>l.split("/")[0]))],s=await t.mountReferences(o),i=await t.exports.Build(Ri(r,s,t.manifest,!!e.run));if(i!==0)return e.run&&n.stderr(`
The build failed. Fix the build errors and run again.
`),i}return e.run?t.exports.Run(e.run.assembly,e.run.args,e.run.cwd):0}const Gt=`The .NET runtime bundle is not configured: the host must pass \`dotnet.bundleUrl\` (to get the bundle, ${rt}).`,Ci=e=>`Unhandled exception. System.IO.IOException: Failed to bind to address http://localhost:${e}: address already in use.
`;function Ki(e){const t=e.dial?void 0:st(e.post),n=e.dial??(r=>t.dial(r));return dt(e.post,r=>{const o={stdout:l=>r.io.stdout(l),stderr:l=>r.io.stderr(l)},s=Ti({post:e.post,dial:n,taken:r.takenPorts,...o});async function i(l,c,d,u){const f=await e.loadDotnet({bundleUrl:l,env:c,imports:s.imports,onExit:p=>r.exit(p),fetch:e.fetch});lt(u,f.FS);const h=$n(f.FS,p=>{r.exited||e.post({type:"fs",ops:p})});return r.mounted({apply:p=>h.quietly(()=>ct(f.FS,p)),flush(){try{f.exports.Flush()}catch{}h.flush()}}),f.exports.Init(),s.attach(f.exports),f.FS.mkdirTree(U(d)),f}const a=l=>{if(!(l instanceof j))throw l;return o.stderr(`${l.message}
`),1};return{addressInUse:Ci,receive:l=>!!t?.receive(l),plan(l){const c=Yn(l.command,l.args);if(!c.ok)return{ok:!1,message:`${c.reason}
`,code:1};const d=l.dotnet?.bundleUrl;return{ok:!0,async run(u){try{const f=await Ai(c.invocation,{files:u,cwd:l.cwd,env:l.env,io:o,sendOps:p=>e.post({type:"fs",ops:p}),manifest:()=>d?vi(d,e.fetch):Promise.reject(new j(Gt))});if(f.kind==="done")return{kind:"exited",code:f.code};if(!d)throw new j(Gt);const h=await i(d,f.work.env,l.cwd,u);return r.exited?{kind:"exited",code:1}:{kind:"running",ports:s,done:Ni(f.work,h,o).catch(a)}}catch(f){return{kind:"exited",code:a(f)}}}}}}})}export{Pe as ACTIVE_STATES,Xi as AGENTS_CAPABILITY,Zi as AGENTS_CAPABILITY_ID,ea as AGENTS_POLICY_SCHEMA,ta as AGENT_BUDGET_KEYS,na as AGENT_BUDGET_SCHEMA,ra as AGENT_ROLE_PATTERN,sa as APP_MANIFEST_SCHEMA_URL,wc as APP_MANIFEST_SCHEMA_V1,oa as ApplicationSpecError,en as ApplicationStartError,ia as BUILTIN_CAPABILITIES,Ft as BUNDLE_CACHE_PREFIX,aa as CHILD_RUNTIMES_CAPABILITY,la as CHILD_RUNTIMES_CAPABILITY_ID,ca as CHILD_RUNTIMES_CONFIG_SCHEMA,da as CREDENTIAL_POLICY,ua as DATABASE_PROVIDER_DEFAULTS,fa as DATABASE_URL_SCHEMES,pa as DEFAULT_ENVIRONMENTS,Bi as DEFAULT_PGLITE_URL,$a as DEFAULT_PHP_VERSION,ha as DEFAULT_PHP_WASM_BASE_URL,hs as DEFAULT_PYODIDE_INDEX_URL,Io as DEFAULT_REPOSITORY_URL,pr as DEFAULT_RESTART_LIMITS,J as DIST_LIMITS,yt as DOTNET_BUNDLE,ma as DOTNET_COMMAND_PATTERN,Pi as DOTNET_ENV,Jl as DOTNET_KIND,ga as DatabaseCoordinationError,G as DistRefused,j as DotnetBundleError,ya as ENVIRONMENT_TIERS,$e as FRONT_SCRIPT,_a as HTTP_METHODS,dr as IllegalTransitionError,ft as InvalidPackageName,vc as JOB_CAPABILITIES,wa as MANIFEST_TARGETS,Je as MAX_RESPONSE_BYTES,$c as MAX_TIMER_DELAY_MS,ba as NATIVE_ONLY_PACKAGES,va as NODE_DECLINED_COMMANDS,ka as NODE_READINESS,hc as ON_TIME_TOLERANCE_MS,vs as OPEN_FILE_SYNC_MS,kc as PATH_ISSUE_DETAIL,ps as PGLITE_VERSION,Ea as PGSQL_REASON,Sa as PHP_COMMAND_PATTERN,Xl as PHP_KIND,Ta as PHP_WASM_EXTENSIONS,Pa as PHP_WASM_RELEASES,Oa as PHP_WASM_VERSION,Zl as PIP_RECORD_LIMITS,Aa as POSTGRES_EXTENSIONS,H as PROJECT_MOUNT,$s as PYODIDE_VERSION,Ra as PYTHON_COMMAND_PATTERN,_i as REFERENCE_ROOT,Ec as RESERVED_INGRESS_PREFIXES,Sc as RESOURCE_CAPABILITIES,Tc as RESOURCE_TYPES,le as RUNTIME_LIBRARY_ROOT,Na as RUNTIME_PROVIDED_PACKAGES,Ca as RUST_COMPILE_GATE,ec as RUST_KIND,xa as RUST_PROFILE,z as ResolveError,fn as SEND_HIGH_WATER_MARK,Ia as SERVER_COMMANDS,cr as SERVICE_TRANSITIONS,Da as STATE_CAPABILITY,qa as STATE_CAPABILITY_ID,La as STATE_CONFIG_SCHEMA,Ma as STATE_POLICY_DEFAULTS,Ua as STATE_STRATEGIES,ja as SUPPORTED_PHP_VERSIONS,ie as ServiceFailure,tc as ServiceGraphPolicy,Pc as TIER_ENV_CONVENTIONS,Fa as TOOL_KEY_PATTERN,Ba as TOOL_LIST_SCHEMA,He as TRAINING_ARTIFACT_DIR,nc as TRAINING_SINK_DEFAULTS,to as VIRTUAL_TCP_MODULE,Oc as WORKSPACE_PATH_DEFAULTS,Ac as WORKSPACE_PATH_KEYS,mr as acceptApplication,Ga as acceptsDotnetService,Wa as acceptsNodeService,Ha as acceptsPgliteService,Va as acceptsPhpService,Qa as acceptsPythonService,za as acceptsRustService,Ka as acceptsValkeyService,fs as acceptsWorkersService,mc as agentTriggerFire,Yc as allowedTools,rc as artifactKeyId,Ya as assertValidSpec,Ui as bodyChunks,Ja as budgetIssues,Jc as budgetWideningIssues,ur as canTransition,Rc as cdnPinsOf,Fo as checkDistUrl,ne as checkPackageName,gt as checkPhpVersion,Xa as claimDatabase,gc as collectTriggers,Bn as compareVersions,Ri as compilePlan,Ur as connectionSecretsUnfilled,Xc as countWideningIssues,Za as createCapabilityRegistry,Zs as createChannelTransport,eo as createDialTransport,Ti as createDotnetBridge,sc as createDotnetProcessKind,el as createDotnetProvider,Ki as createDotnetWorkerProcess,yc as createJobScheduler,fr as createLifecycle,xn as createNodeProvider,Wo as createPackageSource,tl as createPgliteProvider,oc as createPhpProcessKind,nl as createPhpProvider,Qi as createPhpWorkerProcess,ic as createPipRecord,hr as createProviderRegistry,ac as createPythonProcessKind,rl as createPythonProvider,Hi as createPythonWorkerProcess,lc as createRustProcessKind,sl as createRustProvider,Di as createTrainingArtifactStore,cc as createTrainingChannel,dc as createTrainingSink,ol as createValkeyProvider,Fi as createWorkersProvider,il as databaseName,al as databaseUrl,vo as declaredClasses,Eo as dependencyOrder,ws as describeInstall,ll as describeIssue,cl as describeManifestIssue,Nc as diagnosticsLevel,$i as dialSocketClass,To as encodePackageName,Pn as envName,dl as environmentsOf,ul as evaluateCondition,Lo as expandMinified,fl as expandProperties,pl as expectedPlatform,Kn as findProject,$l as frameworkDefines,ge as fromPhpPath,Wi as fromPyodidePath,Vo as frontScript,Mt as githubRepository,hl as globMatcher,ml as hasMalformedReference,xs as headersOf,gl as ingressPathKey,Cc as ingressProxiesOf,yl as ingressTable,xc as ingressTargetUrl,hi as installPhpSockets,Cs as installPythonExtensions,Ve as installRequirements,ui as installRuntimeLibrary,ro as installVirtualSockets,_l as interpolateEnv,wl as isDotnetCommand,Ic as isIngressProxyPath,fi as isLocalAddress,bl as isPhpCommand,we as isPlatformPackage,vl as isPythonCommand,Dc as isResourceType,kl as isRustCommand,nd as isValidTimeZone,zi as loadDotnetRuntime,El as loadPhpRuntime,Gi as loadPyodideRuntime,Ao as lockText,Sl as manifestHasErrors,Fn as mapInvocationPaths,Qn as mapPhpInvocationPaths,Tl as mayConnectToDatabase,Pl as mergeOverrides,Zc as narrowChildPolicy,ji as narrowHostRelay,Ol as nativeOnlyReason,rd as nextFire,qn as noWheelReason,Qt as normalizeName,Al as orderByDependencies,Rl as orderCapabilities,ys as packagesWithoutWheels,qc as parseCdnPin,Yt as parseConstraint,sd as parseCron,Yn as parseDotnetCommand,od as parseDuration,Nl as parseFileBasedProgram,Lc as parseManifest,Hn as parsePhpCommand,Cl as parseProjectFile,xl as parsePyproject,jn as parsePythonCommand,Un as parseRequirement,Il as parseRequirementsTxt,Dl as parseRustCommand,ql as parseServerCommand,nt as parseVersion,sn as parseWorkersCommand,Ll as pgliteDataDir,te as phpLiteral,ze as phpString,Vn as phpSurroundings,Ml as phpWasmModuleUrls,qt as pickVersion,_t as planBuild,Dn as planRequirements,Kt as platformShortfall,Ai as prepareInvocation,no as pythonTcpModule,gn as rankVersions,Ee as readCapped,yi as readLaunchProfile,vi as readManifest,zt as readProjectRequirements,Mn as readRequirementFile,Vt as readinessOf,Wt as receivesDatabaseCredentials,xt as requireArguments,Ul as resolveEnvironment,L as resolveFrom,Ro as resolvePackages,Mc as resourceCapability,$r as restartDecision,On as restartPolicyOf,An as roleOf,No as rootRequirements,zo as routeRequest,xo as runComposer,Ni as runWithRuntime,Oo as runtimePackages,jl as satisfies,Cn as serviceEnv,Xn as serviceGraph,Fl as serviceMap,Uc as setupCommandOf,$t as sha256Hex,Bl as shellCommandWords,gi as splitArgs,Gl as splitCommandLine,Mi as startApplicationRuntime,Wl as startDatabaseHost,Yo as startPhpWebServer,Ds as startPythonAppServer,qs as startRequestedAppServer,jc as targetSupports,Fc as tierEnv,Bc as tierMode,Gc as toApplicationSpec,U as toPhpPath,fe as toPyodidePath,Wc as toReadinessSpec,Hl as tomlStringArray,Vl as tomlTable,Ql as toolListIssues,ed as toolWideningIssues,$n as trackPhpWrites,$n as trackWrappedFsWrites,Uo as unpackDist,Po as unsupportedRepositories,Hc as usableWorkspacePaths,uc as validArtifactPath,hn as validPackageName,fc as validPipInstall,Vc as validateManifest,zl as validateSpec,Qc as validateWorkspacePath,Mo as versionsOf,Kl as withoutDatabaseCredentials,us as workerEntrySource,zc as workspacePathOf,Ct as writeAutoloader};
