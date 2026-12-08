import{s as Hr,v as qn,P as Mn,W as zt,u as Vr}from"./chunk-paths.js";import{a as wd,b as _d,c as vd,n as Ed,w as kd}from"./chunk-paths.js";import{dj as zr,mO as Kr,mP as jn,mQ as Tt,mR as Ue,dI as ce,jA as Un,mS as Qr,mT as Yr,mU as Jr,mV as Je,mW as Kt,mX as Xr,mY as Zr,dY as ee,jG as B,mZ as es,m_ as ts,m$ as ns,b6 as rs,n0 as ss,n1 as is,n2 as Bn,dH as Pt,dX as q,n3 as os,n4 as Fn,n5 as as,n6 as cs,n7 as ls,n8 as ds,n9 as He,na as Qt,nb as us,nc as Ot,nd as Wn,ne as Gn,nf as fs,jL as ps,ng as hs,nh as $s,ni as Yt,nj as ms,nk as Jt,nl as At,nm as gs,nn as Xt,no as ys,np as bs,nq as Hn,nr as ws,b3 as Re,ns as Zt,nt as _s,nu as vs}from"./index.js";import{nv as Td,nw as Pd,nx as Od,ny as Ad,nz as Rd,nA as Nd,jV as Cd,nB as xd,nC as Id,nD as Dd,nE as Ld,nF as qd,nG as Md,nH as jd,jT as Ud,nI as Bd,nJ as Fd,nK as Wd,jM as Gd,nL as Hd,nM as Vd,nN as zd,nO as Kd,nP as Qd,nQ as Yd,nR as Jd,a_ as Xd,nS as Zd,nT as eu,nU as tu,nV as nu,nW as ru,jz as su,nX as iu,nY as ou,nZ as au,n_ as cu,n$ as lu,o0 as du,o1 as uu,o2 as fu,o3 as pu,o4 as hu,fc as $u,o5 as mu,o6 as gu,o7 as yu,o8 as bu,o9 as wu,oa as _u,ob as vu,oc as Eu,jU as ku,jS as Su,jO as Tu,jW as Pu,od as Ou,oe as Au,of as Ru,og as Nu,oh as Cu,oi as xu,oj as Iu,ok as Du,ol as Lu,om as qu,on as Mu,oo as ju,op as Uu,oq as Bu,or as Fu,os as Wu,ot as Gu,ou as Hu,ov as Vu}from"./index.js";import{b as $e,r as Es,c as ut,s as ks,i as en,a as Vn,j as Ss,d as Ts,I as Ps,e as Os,f as As,p as Rs,g as Ns,h as Cs,k as Rt,l as xs,t as tn,m as Is,n as Vl}from"./chunk-rustProcessKind.js";import{D as Ku,P as Qu,o as Yu,R as Ju,S as Xu,T as Zu,q as ef,u as tf,v as nf,w as rf,x as sf,y as of,z as af,A as cf,B as lf,C as df}from"./chunk-rustProcessKind.js";import{p as Ds,m as nn,a as Ls,o as rn,i as qs,Z as Ms}from"./chunk-blobPack.js";import{j as js,V as zn}from"./chunk-vfs.js";import{p as Kn}from"./chunk-jobScheduler.js";import{M as ff,O as pf,b as hf,c as $f,a as mf}from"./chunk-jobScheduler.js";import{m as y,i as C,b as Us,h as z,e as Qn,M as Nt,d as Ve,c as Bs,A as Fs,f as Yn,t as Ws,g as Gs,E as Jn,j as Hs,k as Vs,W as ft,l as zs,B as pt,o as Xn,p as Ks,H as Zn,r as Qs,q as sn,s as on,u as Ys,v as er,T as Js,w as Xs,x as Zs}from"./chunk-childPolicy.js";import{y as yf,z as bf,C as wf,D as _f,F as vf,G as Ef,I as kf,J as Sf,K as Tf,L as Pf,N as Of,O as Af,P as Rf,S as Nf,Q as Cf,R as xf,U as If,V as Df,X as Lf,Y as qf,Z as Mf,_ as jf,a as Uf,$ as Bf,a0 as Ff,a1 as Wf,n as Gf,a2 as Hf,a3 as Vf}from"./chunk-childPolicy.js";import{p as ei,i as ti}from"./chunk-cron.js";import{n as Kf}from"./chunk-cron.js";import{e as ni,b as ri,c as si,E as ii}from"./chunk-contract.js";import{d as Yf,o as Jf}from"./chunk-contract.js";const oi={discovered:["preparing","failed"],preparing:["starting","stopping","failed"],starting:["ready","stopping","failed"],ready:["running","stopping","failed"],running:["stopping","stopped","failed"],stopping:["stopped","failed"],stopped:["preparing"],failed:["preparing","stopped"]},Xe=new Set(["preparing","starting","ready","running"]);class ai extends Error{serviceId;from;to;constructor(t,n,r){super(`Service "${t}" cannot go from "${n}" to "${r}".`),this.serviceId=t,this.from=n,this.to=r,this.name="IllegalTransitionError"}}function ci(e,t){return oi[e].includes(t)}function li(e,t){let n="discovered";return{serviceId:e,get state(){return n},transition(r){if(!ci(n,r))throw new ai(e,n,r);const i={serviceId:e,from:n,to:r};return n=r,t?.(i),i}}}const di={maxRestarts:5,backoffMs:250,maxBackoffMs:5e3};function ui(e,t,n,r,i={}){const{maxRestarts:s,backoffMs:o,maxBackoffMs:a}={...di,...i};return t==="exit-zero"&&n===0?{restart:!1,reason:"completed"}:e==="always"||e==="on-failure"&&n!==0?r>=s?{restart:!1,reason:"limit"}:{restart:!0,delayMs:Math.min(a,o*2**r)}:{restart:!1,reason:"policy"}}function fi(e){const t=new Map(e.map(n=>[n.id,n]));return{providers:[...t.values()],resolve(n){const r=t.get(n.runtime);if(!r){const s=[...t.keys()].join(", ")||"none";return{ok:!1,reason:`No runtime provider for "${n.runtime}" (available: ${s}).`}}const i=r.accepts(n);return i.ok?{ok:!0,provider:r}:{ok:!1,reason:i.reason}}}}function pi(e,t){const n=[];for(const r of e){const i=t.resolve(r);i.ok||n.push({serviceId:r.id,reason:i.reason})}return n.length===0?{ok:!0}:{ok:!1,declined:n}}const hi=20;function $i(e,t,n=hi){return{services:e.map(r=>({id:r.id,state:r.state,...r.restarts>0?{restarts:r.restarts}:{},...r.exitCode!==void 0?{lastExitCode:r.exitCode}:{},lastLines:t.recent(r.id,n)}))}}const Ce=new Uint8Array,mi=new TextEncoder;function ie(e,t){return{status:e,headers:{"content-type":"application/xml"},body:$e(mi.encode(`<Error><Code>${t}</Code></Error>`))}}async function Ze(e,t,n,r,i){const s=await new Promise((o,a)=>{const c=indexedDB.open("bfwc-s3-"+JSON.stringify([e,t]),1);c.onupgradeneeded=()=>c.result.createObjectStore("objects"),c.onsuccess=()=>o(c.result),c.onerror=()=>a(c.error)});try{return await new Promise((o,a)=>{const c=r==="PUT"||r==="DELETE",l=s.transaction("objects",c?"readwrite":"readonly",{durability:c?"strict":"default"}),d=l.objectStore("objects");let u;r==="PUT"?d.put(i,n):r==="DELETE"?d.delete(n):u=d.get(n),l.oncomplete=()=>o(u?.result),l.onabort=()=>a(l.error??new Error("Object storage transaction aborted."))})}finally{s.close()}}function gi(e){let t=4294967295;for(const r of e){t^=r;for(let i=0;i<8;i++)t=t>>>1^(t&1?3988292384:0)}const n=new ArrayBuffer(4);return new DataView(n).setUint32(0,~t),Tt(new Uint8Array(n))}function yi(e,t){return async n=>{const r=new URL(n.url,"http://localhost"),[,i,...s]=r.pathname.split("/");if(!i||!t.includes(i))return ie(404,"NoSuchBucket");if(!s.length||Array.from(r.searchParams.keys()).some(d=>d!=="x-id"))return ie(501,"NotImplemented");let o;try{o=decodeURIComponent(s.join("/"))}catch{return ie(400,"InvalidURI")}if(!o)return ie(400,"InvalidObjectName");const a=new Headers(n.headers);if(["range","if-match","if-none-match","x-amz-copy-source","x-amz-trailer","x-amz-checksum-crc32c","x-amz-checksum-sha256","x-amz-checksum-sha1"].some(d=>a.has(d)))return ie(501,"NotImplemented");const c=n.method;if(c==="PUT"){const d=n.body??Ce,u=jn("md5").digest(d),f=a.get("x-amz-checksum-crc32");if(f&&f!==gi(d)||a.has("content-md5")&&a.get("content-md5")!==Tt(u))return ie(400,"BadDigest");const $='"'+Array.from(u,p=>p.toString(16).padStart(2,"0")).join("")+'"';return await Ze(e,i,o,c,{bytes:d,etag:$,contentType:a.get("content-type")??"application/octet-stream",modified:new Date().toUTCString()}),{status:200,headers:{etag:$,...f?{"x-amz-checksum-crc32":f}:{}},body:$e(Ce)}}if(c==="DELETE")return await Ze(e,i,o,c),{status:204,headers:{},body:$e(Ce)};if(c!=="GET"&&c!=="HEAD")return ie(501,"NotImplemented");const l=await Ze(e,i,o,c);return l?{status:200,headers:{etag:l.etag,"last-modified":l.modified,"content-type":l.contentType,"content-length":String(l.bytes.length)},body:$e(c==="HEAD"?Ce:l.bytes)}:ie(404,"NoSuchKey")}}function bi(e,t,n){const r=[],i=new Map;try{for(const s of e.services){const o=s.resourceUses?.filter(f=>f.type==="object-storage").map(f=>f.id)??[];if(!o.length||!zr(s))continue;if(!n||!globalThis.indexedDB)throw new Error("Object storage requires a private service port and IndexedDB.");const a={applicationId:t,serviceId:s.id},c=yi(e.projectId,o);let l=n(0,c,a);const d=l.port,u=`http://localhost:${d}`;i.set(s.id,{AWS_REGION:"us-east-1",AWS_ACCESS_KEY_ID:"browser",AWS_SECRET_ACCESS_KEY:crypto.randomUUID(),AWS_ENDPOINT_URL_S3:u,S3_ENDPOINT:u,...Object.fromEntries(o.map(f=>[Kr(f)+"_BUCKET",f]))}),r.push({open(){l??=n(d,c,a)},close(){l?.close(),l=void 0}})}}catch(s){for(const o of r)o.close();throw s}return{environment:i,open(){for(const s of r)s.open()},close(){for(const s of r)s.close()}}}class Ee extends Error{error;constructor(t){super(t.message),this.error=t,this.name="ServiceFailure"}}function xe(e,t={}){const n=[],r=new Promise((i,s)=>{const o=()=>{let a=!1;for(const c of e){const l=c.readiness();if(l==="down")return s(new Ee(c.failure()));l==="pending"&&(a=!0)}a||i()};for(const a of e)n.push(a.onChange(o));o()});return Ue(r,{signal:t.signal,ms:t.timeoutMs}).finally(()=>n.forEach(i=>i()))}const wi=5e3;function _i(e={}){const t=Es(Math.max(1,e.history??wi)),n=Math.max(1,e.readerBuffer??1e3),r=new Set;let i=!1;const s=(c,l)=>{if((c.controller.desiredSize??0)<=1){c.dropped+=1;return}c.dropped>0&&(c.controller.enqueue({serviceId:l.serviceId,source:"runtime",text:`${c.dropped} log lines dropped (reader fell behind).`,at:l.at}),c.dropped=0),c.controller.enqueue(l)},o=c=>{t.push(c);for(const l of r)l.wanted(c)&&s(l,c)},a=(c,l,d)=>o({serviceId:c,source:l,text:d,at:Date.now()});return{pipe(c,l){return(async()=>{let d,u="";try{for(d=l.getReader();;){const{value:f,done:$}=await d.read();if($)break;const p=(u+f).split(/\r?\n/);u=p.pop()??"";for(const h of p)a(c,"output",h)}}catch(f){a(c,"runtime",`Output stopped: ${ce(f)}`)}finally{u&&a(c,"output",u),d?.releaseLock()}})()},note:(c,l)=>a(c,"runtime",l),recent(c,l){if(l<=0)return[];const d=[];for(const u of t)u.serviceId===c&&(d.push(u.text),d.length>l&&d.shift());return d},stream(c){let l;return new ReadableStream({start(d){l={wanted:u=>c===void 0||u.serviceId===c,controller:d,dropped:0};for(const u of t)l.wanted(u)&&d.enqueue(u);i?d.close():r.add(l)},cancel(){l&&r.delete(l)}},new CountQueuingStrategy({highWaterMark:n}))},close(){i=!0;for(const c of r)c.controller.close();r.clear()}}}function vi(){let e;return{get pending(){return e!==void 0},schedule(t,n){clearTimeout(e),e=setTimeout(()=>{e=void 0,n()},t)},cancel(){clearTimeout(e),e=void 0}}}function Ei(e,t){return t===void 0?`Exited with code ${e}.`:new RegExp(`^Exited with code ${e}\\b`).test(t)?t:`Exited with code ${e} before ready: ${t}`}function ki(e){const{spec:t,logs:n}=e,r=Un(t),i=Qr(t),s=r.timeoutMs??e.readinessTimeoutMs,o=ut(),a=li(t.id,g=>{e.onStateChange(g),o.emit()}),c=vi(),l=(g,O,x=!1,F)=>({serviceId:t.id,phase:g,message:O,exitCode:F,willRestart:x});let d,u,f=!1,$=!1,p=0,h=0,m,w,_,S,T=l("stopped","Not started.");function E(){const g={controller:new AbortController};d=g,u=g,f=!1,M(g)}const v=g=>({env:e.env,signal:g.controller.signal,security:e.security,projectId:e.projectId,...e.services?{services:e.services}:{}});function I(g){const O=e.buildDependencies?.();if(!O)return;const x=e.registry.resolve(t);if(!x.ok||!x.provider.prepare)return;const{provider:F}=x;xe(O,{signal:g.controller.signal,timeoutMs:e.dependencyTimeoutMs}).then(async()=>{if(d===g)try{await F.prepare(t,v(g))}catch(L){g.controller.signal.aborted||n.note(t.id,`Building ahead of the start failed (${ce(L)}); it builds again when it starts.`)}},()=>{})}async function M(g){a.transition("preparing"),I(g);try{await xe(e.dependencies(),{signal:g.controller.signal,timeoutMs:e.dependencyTimeoutMs})}catch(L){const se=L instanceof Ee?`Dependency "${L.error.serviceId}" is not available: ${L.error.message}`:`Dependencies not ready: ${ce(L)}`;return R(g,{phase:"dependency",message:se})}if(d!==g)return;const O=e.registry.resolve(t);if(!O.ok)return R(g,{phase:"declined",message:O.reason});if(w&&await Ue(w,{ms:e.stopTimeoutMs,onTimeout:()=>{},signal:g.controller.signal,onAbort:()=>{}}),d!==g)return;a.transition("starting");let x;try{g.handlePromise=Promise.resolve(O.provider.start(t,v(g))),x=await g.handlePromise}catch(L){return R(g,{phase:"start",message:ce(L)})}if(g.handle=x,d!==g){g.abandoned?w=Xr(x):x.output.cancel().catch(()=>{});return}g.drained=n.pipe(t.id,x.output),w=x.wait();const F=x.wait().then(async L=>(g.exitCode=L,_=L,await j(g,L),L));F.then(L=>b(g,L));try{const L=r.kind==="exit-zero"?x.ready().then(()=>U(g,x,F)):x.ready();await Ue(L,{ms:s,onTimeout:()=>{throw new Error(`Not ready after ${s}ms (${r.kind} readiness).`)},signal:g.controller.signal})}catch(L){if(d!==g)return;const se=ce(L);if(g.exitCode!==void 0||await Je(x,0)!==void 0){g.readinessReason=se;return}return d!==g?void 0:R(g,{phase:"readiness",message:se})}d===g&&k(g)}async function U(g,O,x){(g.exitCode!==void 0||await Je(O,0)!==void 0)&&await x}function j(g,O){const x=g.drained;if(!x)return Promise.resolve();const F=e.stopTimeoutMs,L=se=>(n.note(t.id,`Output could not be read to its end: ${ce(se)}`),!0);return g.outputDone??=Ue(x.then(()=>!0,L),{ms:F,onTimeout:()=>!1}).then(se=>{se||n.note(t.id,`Output did not end within ${F}ms of the exit (code ${O}); later lines may follow.`)})}function k(g){g.readyAt=Date.now(),S=void 0,a.transition("ready"),f=!0,a.transition("running"),g.completed&&P(g)}function b(g,O){if(d===g){if(r.kind==="exit-zero"&&O===0){g.completed=!0,a.state==="running"?P(g):a.state==="starting"&&k(g);return}R(g,{phase:"exit",message:Ei(O,g.readinessReason),exitCode:O,clean:a.state==="running"&&O===0})}}function P(g){d=void 0,g.controller.abort(),n.note(t.id,"Completed."),a.transition("stopped")}function R(g,O){if(d!==g)return;d=void 0,g.controller.abort(),g.handle&&g.exitCode===void 0&&g.handle.kill("SIGKILL"),Kt(e.processes,e.security),g.readyAt!==void 0&&Date.now()-g.readyAt>=e.stableAfterMs&&(p=0);const F=O.phase==="declined"||O.phase==="dependency"?{restart:!1}:ui(i,r.kind,O.exitCode??1,p,e.restart),L=l(O.phase,O.message,F.restart,O.exitCode);f=!1,T=L,F.restart&&c.schedule(F.delayMs,E),a.transition(O.clean?"stopped":"failed"),O.clean?n.note(t.id,"Exited with code 0."):(S=L,n.note(t.id,`Failed (${O.phase}): ${O.message}`),e.onError(L)),F.restart&&(p+=1,n.note(t.id,`Restarting in ${F.delayMs}ms (${i}, attempt ${p}).`))}async function D(){c.cancel();const g=d;if(d=void 0,f=!1,T=l("stopped","Stopped."),Xe.has(a.state)){a.transition("stopping");const O=g?await Jr(g,e.stopTimeoutMs):void 0;if(O&&(w=O.wait()),O&&g){const x=g.exitCode??await Je(O,0);x!==void 0&&await j(g,x)}Kt(e.processes,e.security),a.transition("stopped")}else a.state==="failed"?a.transition("stopped"):o.emit()}const K={id:t.id,async start(){const g=h;if(m&&await m,g!==h)throw new Ee(l("stopped","Stopped before it started."));return!f&&!Xe.has(a.state)&&!c.pending&&(p=0,E()),xe([K])},stop(){return h+=1,m??=D().finally(()=>m=void 0),m},async restart(){$=!0;try{const g=K.stop(),O=h;if(await g,O!==h)throw new Ee(l("stopped","Stopped while restarting."));p=0,E()}finally{$=!1,o.emit()}return xe([K])},readiness:()=>f?"ready":Xe.has(a.state)||c.pending||$?"pending":"down",failure:()=>T,onChange:g=>o.on(g),outputDrained:()=>u?.exitCode===void 0?Promise.resolve():j(u,u.exitCode),url:()=>d?.handle?.url(),database:()=>d?.handle?.database,snapshot:()=>({id:t.id,type:t.type,runtime:t.runtime,role:Yr(t),state:a.state,...t.preview===!0?{preview:!0}:{},port:t.port,url:d?.handle?.url(),restarts:p,exitCode:_,error:S})};return K}class tr extends Error{failures;constructor(t){super(`Services failed to start: ${t.map(n=>`${n.serviceId} (${n.message})`).join("; ")}`),this.failures=t,this.name="ApplicationStartError"}}const Ie={readinessTimeoutMs:12e4,dependencyTimeoutMs:6e5,stopTimeoutMs:5e3,stableAfterMs:1e4},Si=e=>"resolve"in e;async function an(e){const n=(await Promise.allSettled(e.map(([,r])=>r))).flatMap((r,i)=>{if(r.status==="fulfilled")return[];const s=r.reason instanceof Ee?r.reason.error:{serviceId:e[i][0],phase:"start",message:ce(r.reason),willRestart:!1};return s.phase==="stopped"?[]:[s]});if(n.length>0)throw new tr(n)}function Ti(e){const t=e.name!==void 0,n=t?JSON.stringify(e.name):e.services.map(s=>`${s.id}\0${s.root??"/"}`).sort().join(""),r=jn("sha256").digest(new TextEncoder().encode(n)),i=Array.from(r.subarray(0,8),s=>s.toString(16).padStart(2,"0")).join("");return`app:${e.projectId}:${t?"named-":""}${i}`}function Zl(e,t){const n=ks(e),r=Si(t.providers)?t.providers:fi(t.providers),i=_i({history:t.logHistory,readerBuffer:t.logReaderBuffer}),s=ut(),o=ut(),a=new Map;let c=!1;const l=Ti(e),d=e.name!==void 0,u=t.runtime.onWarning?.((b,P)=>{b.applicationId===l&&a.has(b.serviceId)&&i.note(b.serviceId,P)}),f=(b,P)=>{const R=r.resolve(b);return R.ok?R.provider.databaseCredentials?.(b,P):void 0},$=(b,P)=>{const R=r.resolve(b);return R.ok?R.provider.databaseHttpEndpoint?.(b,P):void 0},p=t.processes??t.runtime,h=t.portPolicy??t.runtime.portPolicy,m=t.runtime.listenHttp?.bind(t.runtime),w=t.hostRelay&&m?Hr({applicationId:l,services:e.services,relay:t.hostRelay,listen:m}):void 0,_=(b,P)=>{const R=w?.baseUrl(P.id,b);return R?{baseUrl:R}:void 0};let S;try{S=bi(e,l,m);for(const b of n.startOrder){const P=n.dependenciesOf(b).map(D=>a.get(D)),R=n.buildDependenciesOf(b).map(D=>a.get(D));a.set(b,ki({spec:e.services.find(D=>D.id===b),env:{...S.environment.get(b),...Zr(e,b,{databaseCredentials:f,databaseHttpEndpoint:$,aiEndpoint:_})},registry:r,logs:i,onStateChange:D=>s.emit(D),onError:D=>o.emit(D),dependencies:()=>P,buildDependencies:()=>R,readinessTimeoutMs:t.readinessTimeoutMs??Ie.readinessTimeoutMs,dependencyTimeoutMs:t.dependencyTimeoutMs??Ie.dependencyTimeoutMs,stopTimeoutMs:t.stopTimeoutMs??Ie.stopTimeoutMs,restart:t.restart??{},stableAfterMs:t.stableAfterMs??Ie.stableAfterMs,security:Object.freeze({applicationId:l,serviceId:b}),projectId:e.projectId,services:e.services,processes:p}))}}catch(b){throw u?.(),S?.close(),w?.close(),b}const T=b=>{const P=a.get(b);if(!P)throw new Error(`No service "${b}" in this application.`);return P},E=()=>{if(c)throw new Error("This application runtime was disposed.")};let v,I;const M={},U=()=>{t.runtime.declareServiceRoots?.(l,e.services.map(b=>b.root??"/"),M);for(const b of e.services)b.reads?.length&&t.runtime.declareServiceReads?.(l,b.root??"/",b.reads)},j=()=>{S.open(),w?.open(),v??=h.register(l,e),e.ingress?.routes.length&&(I??=t.runtime.registerIngress?.(l,e))},k=async()=>{const b=v;I?.(),I=void 0;for(const P of n.stopOrder)await T(P).stop();S.close(),w?.close(),!(d&&(!b||b!==v))&&(p.killApplication(l),d&&t.runtime.forgetApplication?.(l),v?.(),v=void 0)};return{projectId:e.projectId,applicationId:l,async start(){E();const b=pi(e.services,r);if(!b.ok){const P=b.declined.map(({serviceId:R,reason:D})=>({serviceId:R,phase:"declined",message:D,willRestart:!1}));throw P.forEach(R=>o.emit(R)),new tr(P)}j(),U(),await an(n.startOrder.map(P=>[P,T(P).start()]))},stop:k,async restart(b){E();const P=T(b);U(),d&&j(),await an([[b,P.restart()]])},async dispose(){c||(c=!0,await k(),w?.close(),d||t.runtime.forgetApplication?.(l),t.runtime.forgetServiceRoots?.(l,M),await Promise.all([...a.values()].map(b=>b.outputDrained())),u?.(),i.close())},getService:b=>a.get(b)?.snapshot(),listServices:()=>n.startOrder.map(b=>T(b).snapshot()),diagnostics:()=>$i(n.startOrder.map(b=>T(b).snapshot()),i),getUrl:b=>a.get(b)?.url(),logs:b=>i.stream(b),onStateChange:b=>s.on(b),onError:b=>o.on(b),database(b){const P=T(b);if(e.services.find(D=>D.id===b)?.type!=="database")throw new Error(`Service "${b}" is not a database.`);const R=async()=>P.database()??Promise.reject(new Error(`Database "${b}" is not running.`));return{export:async()=>(await R()).export(),import:async D=>(await R()).import(D),reset:async()=>(await R()).reset()}}}}const Pi=String.raw`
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

// ---- Service bindings -----------------------------------------------------------

/**
 * A Fetcher for a service binding: \`fetch()\` sends the request to the bound Worker's service on \`localhost:<port>\`, the
 * runtime's in-process request path (never a public URL), keeping the method, headers, path, query and body.
 */
export function createFetcher(port) {
  const origin = 'http://localhost:' + port;
  return {
    async fetch(input, init) {
      const request = input instanceof Request && init === undefined ? input : new Request(input, init);
      const url = new URL(request.url);
      const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
      return fetch(origin + url.pathname + url.search, { method: request.method, headers: request.headers, body, redirect: request.redirect, signal: request.signal });
    },
    connect() {
      throw new Error('connect() over a service binding is not supported by the in-browser workers runtime; use fetch().');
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
  services: ({ config = [] }) => Object.fromEntries(config.map(({ binding, port }) => [binding, createFetcher(port)])),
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
`,Oi=String.raw`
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
`,Ai=String.raw`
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
`,Ri=String.raw`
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
`,Ni=String.raw`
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
`,Ci=String.raw`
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
`,Ct="/.bfwc/shims",nr=[{specifier:"cloudflare:workers",file:"cloudflare-workers.js",source:Oi},{specifier:"@cloudflare/containers",file:"containers.js",source:Ai},{specifier:"bfwc:server",file:"server.js",source:Ri},{specifier:"bfwc:bindings",file:"bindings.js",source:Pi},{specifier:"bfwc:store",file:"store.js",source:Ni},{specifier:"bfwc:websocket",file:"websocket.js",source:Ci}],xi=Object.fromEntries(nr.map(e=>[e.specifier,`${Ct}/${e.file}`])),Ii=Object.fromEntries(nr.map(e=>[`${Ct}/${e.file}`,e.source])),Di=3,Li=64,qi=1e3,Mi=500,ji="/.bfwc/workers/unparseable-modules.json",cn=/\.[cm]?js$/,Ui=new Set(["(","[","{"]),Bi=new Set([")","]","}"]);function Fi(e){const t=[0];let n=0;for(let r=0;r<e.length;r++){const i=e[r];if(i==='"'||i==="'"||i==="`")for(r++;r<e.length&&e[r]!==i;r++)e[r]==="\\"&&r++;else if(i==="/"&&e[r+1]==="/"){if(r=e.indexOf(`
`,r),r<0)break}else if(i==="/"&&e[r+1]==="*"){if(r=e.indexOf("*/",r+2),r<0)break;r++}else if(Ui.has(i))t.push(0);else if(Bi.has(i))t.length>1&&t.pop();else if(i===";")t[t.length-1]=0;else if(i===","){if(++t[t.length-1]>=qi)return!0}else if(i==="e"&&e.startsWith("else",r)&&++n>=Mi)return!0}return!1}const ln=e=>`${e.length}-${Vn(e,16)}`;function Wi(e,t=ji){let n={};try{const r=JSON.parse(e.readText(t)??"{}");r.verdicts&&typeof r.verdicts=="object"&&(n=r.verdicts)}catch{}return{get:r=>n[ln(r)],set(r,i){n[ln(r)]=i,e.mkdir(ee(t)),e.writeFile(t,JSON.stringify({verdicts:n}))}}}async function Gi(e,t,n){const{fs:r,bundler:i}=e,s=e.verdicts??Wi(r),o=new Set,a=new Map,c=new Map,l=m=>(o.has(m)||(o.add(m),e.onWarning?.(`${m} is too deeply nested for the in-browser bundler; it is loaded unbundled`)),{external:e.inProcess?.(m)??m});let d=Promise.resolve(),u=0;function f(m,w){const _=async()=>{try{return await i.transformer.transform(w,{loader:"js",sourcefile:m,define:{},jsx:{runtime:"automatic",importSource:"react"}}),!1}catch(T){return en(T)}},S=d.then(async()=>{const T=await _()&&await _();return s.set(w,T),T&&u++,T});return d=S,S}function $(m){const w=a.get(m);if(w!==void 0)return w;const _=cn.test(m)?r.readText(m):void 0;let S=!1;return _!==void 0&&i.transformer&&(S=s.get(_)??(Fi(_)?f(m,_).then(T=>(a.set(m,T),T)):!1)),a.set(m,S),S}const p={resolve(m,w,_){const S=E=>{if(!E||"external"in E||E.query)return E;const v=$(E.path);return typeof v=="boolean"?v?l(E.path):E:v.then(I=>I?l(E.path):E)},T=t.resolve(m,w,_);return T instanceof Promise?T.then(S):S(T)},async load(m,w){const _=await t.load(m,w);return cn.test(m)&&r.isFile(m)&&c.set(m,_.contents.length),_}};for(let m=0;;){const w=u;c.clear();try{return await n(p)}catch(_){if(!en(_))throw _;if(await d,u>w)continue;m++;const S=i.transformer?await h():void 0;if(!S)throw new Error(`${_.message}. No module that could be loaded unbundled caused it${o.size>0?` (already left out: ${[...o].join(", ")})`:""}.`,{cause:_});if(m>=Di)throw new Error(`${_.message}. The bundler crashed ${m} times; the last module it could not take was ${S} (left out from the next start on).`,{cause:_})}}async function h(){const m=[...c].filter(([w])=>a.get(w)!==!0&&!o.has(w)).sort((w,_)=>_[1]-w[1]).slice(0,Li);for(const[w]of m){const _=r.readText(w);if(_===void 0||s.get(_)===!1)continue;const S=await f(w,_);if(a.set(w,S),S)return w}}}const Hi=["workerd","worker","browser",...Ps.filter(e=>e!=="node")],dn=[".ts",".tsx",".mts",".js",".mjs",".cjs",".json"],Vi={".ts":"ts",".mts":"ts",".tsx":"tsx",".js":"js",".mjs":"js",".cjs":"js",".json":"json",".txt":"text",".html":"text",".sql":"text"},un=new Set(["assert","async_hooks","buffer","crypto","events","fs","http","https","net","os","path","perf_hooks","process","querystring","stream","string_decoder","timers","tls","url","util","zlib"]);function zi(e,t){const n=t?e.readText(t):void 0;if(!t||!n)return[];const r=Ss(n).compilerOptions??{},i=Object.fromEntries(Object.entries(r.paths??{}).map(([s,o])=>[s,Array.isArray(o)?o.filter(a=>!(typeof a=="string"&&/\.d\.[cm]?ts$/.test(a))):o]));return es(i,B(ee(t),r.baseUrl??"."))}function fn(e,t){if(e.isFile(t))return t;for(const r of dn)if(e.isFile(t+r))return t+r;const n=/\.[cm]?js$/.exec(t);if(n){for(const r of[".ts",".tsx",".mts"])if(e.isFile(t.slice(0,n.index)+r))return t.slice(0,n.index)+r}for(const r of dn)if(e.isFile(`${t}/index${r}`))return`${t}/index${r}`}function Ki(e,t,n,r){const i=zi(e,t),s=t?ee(t):void 0,o=(c,l)=>l===c||l.startsWith(c==="/"?"/":`${c}/`);return{resolve:(c,l)=>{if(c in n)return{path:c};const d=xi[c];if(d)return{path:d};if(c.startsWith("node:")||un.has(c))return{external:c.startsWith("node:")?c:`node:${c}`};if(c.startsWith("cloudflare:"))return;const u=l?ee(l):"/";if(c.startsWith(".")||c.startsWith("/")){const $=fn(e,B(u,c));return $?{path:$}:void 0}for(const $ of i)for(const p of ts($,c)){const h=fn(e,p);if(h)return{path:h}}const f=s!==void 0&&!o(s,u)?[u,s]:[u];for(const $ of f)try{const p=Ts(e,c,$,{conditions:Hi,isBuiltin:h=>un.has(h)});return"builtin"in p?{external:`node:${p.builtin}`}:{path:p.path}}catch{}},load(c){const l=n[c]??Ii[c];if(l!==void 0)return{contents:l,loader:"js"};r?.(c);const d=e.readFile(c);if(d===void 0)throw new Error(`Cannot read ${c}.`);const u=Vi[/\.[^./]+$/.exec(c)?.[0]??""];if(!u)throw new Error(`The workers runtime cannot bundle ${c}: no loader for its extension.`);return{contents:d,loader:u}}}}const pn=new WeakMap;function Qi(e){const t=(pn.get(e.bundler)??Promise.resolve()).then(()=>Yi(e));return pn.set(e.bundler,t.catch(()=>{})),t}async function Yi(e){const t=`${Ct}/entry.js`;e.tsconfig&&e.onRead?.(e.tsconfig);const n=Ki(e.fs,e.tsconfig,{[t]:e.entrySource},e.onRead),r=await Gi({fs:e.fs,bundler:e.bundler,onWarning:e.onWarning,inProcess:e.inProcess},n,s=>e.bundler.bundle({entryPoints:[t],host:s,define:{},jsx:{runtime:"automatic",importSource:"react"},minify:!1,splitting:!1})),i=r.entries[t]?.js;if(!i)throw new Error("The bundler produced no output for the Worker.");for(const s of r.files){const o=B(e.outDir,s.path);e.fs.mkdir(ee(o)),e.fs.writeFile(o,s.contents),e.onWrite?.(o)}return B(e.outDir,i)}function rr(e,t){const n=e.readFile(t);if(n===void 0)return;const r=typeof n=="string"?new TextEncoder().encode(n):n;return`${r.byteLength}-${Vn(r,16)}`}function Ji(e,t){return t.inputs.every(([n,r])=>rr(e,n)===r)}function Xi(e){const t=new TextEncoder().encode(JSON.stringify({key:e.key,entry:e.entry,inputs:e.inputs,files:e.files.map(([s,o])=>[s,o.byteLength])})),n=4+t.byteLength+e.files.reduce((s,[,o])=>s+o.byteLength,0),r=new Uint8Array(n);new DataView(r.buffer).setUint32(0,t.byteLength),r.set(t,4);let i=4+t.byteLength;for(const[,s]of e.files)r.set(s,i),i+=s.byteLength;return r}function Zi(e){try{const t=new DataView(e.buffer,e.byteOffset,e.byteLength).getUint32(0),n=JSON.parse(new TextDecoder().decode(e.subarray(4,4+t)));let r=4+t;const i=n.files.map(([s,o])=>{const a=e.slice(r,r+o);return r+=o,[s,a]});return r!==e.byteLength?void 0:{key:n.key,entry:n.entry,inputs:n.inputs,files:i}}catch{return}}function eo(e="bfwc-worker-bundles",t){const n=Os(e,t),r=i=>`https://bfwc-cache.invalid/workers/${encodeURIComponent(i)}`;return{async get(i){const s=await(await n())?.match(r(i)).catch(()=>{});return s?Zi(new Uint8Array(await s.arrayBuffer())):void 0},async put(i,s){const o=Xi(s).buffer;await(await n())?.put(r(i),new Response(o)).catch(()=>{})}}}function to(e){const t=new Map,n=new Set;return{record(r){t.has(r)||t.set(r,e.version(r))},wrote:r=>{n.add(r)},current:()=>[...t].every(([r,i])=>e.version(r)===i),get read(){return[...t.keys()]},get written(){return[...n]}}}function no(e,t,n){for(const[r]of t.inputs)n.record(r);for(const[r,i]of t.files)e.mkdir(r.slice(0,r.lastIndexOf("/"))||"/"),e.writeFile(r,i),n.wrote(r);return t.entry}function ro(e,t,n,r){if(!r.current())return;const i=[];for(const o of r.read){const a=rr(e,o);if(a===void 0)return;i.push([o,a])}const s=[];for(const o of r.written){const a=e.readFile(o);if(a===void 0)return;s.push([o,typeof a=="string"?new TextEncoder().encode(a):a])}return{key:t,entry:n,inputs:i,files:s}}function so(e,t){const n=new Map;async function r(a,c,l,d){const u=await t?.get(a);if(u&&u.key===c&&Ji(e,u))return no(e,u,l);const f=await d(l);return t&&setTimeout(()=>{const $=ro(e,c,f,l);$&&t.put(a,$)},0),f}const i=(a,c,l)=>{const d=to(e),u=r(a,c,d,l),f={key:c,inputs:d,built:u};return n.set(a,f),u.catch(()=>{n.get(a)===f&&n.delete(a)}),u},s=(a,c,l,d)=>{const u=n.get(a);return u&&u!==c?o(a,l,d):i(a,l,d)};async function o(a,c,l){const d=n.get(a);if(!d||d.key!==c)return i(a,c,l);let u;try{u=await d.built}catch{return s(a,d,c,l)}return d.inputs.current()&&e.isFile(u)?u:s(a,d,c,l)}return{get:o}}/*!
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
 */function io(e,t){let n=e.slice(0,t).split(/\r?\n/);return[n.length,n.pop().length+1]}function oo(e,t,n){let r=e.split(/\r?\n/),i="",s=(Math.log10(t+1)|0)+1;for(let o=t-1;o<=t+1;o++){let a=r[o-1];a&&(i+=o.toString().padEnd(s," "),i+=":  ",i+=a,i+=`
`,o===t&&(i+=" ".repeat(s+n+2),i+=`^
`))}return i}class A extends Error{line;column;codeblock;constructor(t,n){const[r,i]=io(n.toml,n.ptr),s=oo(n.toml,r,i);super(`Invalid TOML document: ${t}

${s}`,n),this.line=r,this.column=i,this.codeblock=s}static x(t,n,r){throw new A(t,{toml:n.s,ptr:r??n.p})}}/*!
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
 */function sr(e){let t=e.p,n=e.s.charCodeAt(e.p++),r=n,i=n===39,s=n===e.s.charCodeAt(e.p)&&n===e.s.charCodeAt(e.p+1);s&&((n=e.s.charCodeAt(e.p+=2))===10?e.p++:n===13&&e.s.charCodeAt(e.p+1)===10&&(e.p+=2));let o="",a=e.p,c=0;for(;e.p<e.s.length;e.p++)if(n=e.s.charCodeAt(e.p),s&&(n===10||n===13&&e.s.charCodeAt(e.p+1)===10))c=c&&3;else if(n<32&&n!==9||n===127)A.x("control characters are not allowed in strings",e);else if((!c||c===3)&&n===r&&(!s||e.s.charCodeAt(e.p+1)===r&&e.s.charCodeAt(e.p+2)===r)){if(s&&(e.s.charCodeAt(e.p+3)===r&&e.p++,e.s.charCodeAt(e.p+3)===r&&e.p++),!c){let l=e.s.slice(a,e.p);o=o?o+l:l}return e.p+=s?3:1,o}else if(!c)!i&&n===92&&(o+=e.s.slice(a,a=e.p),c=1);else if(c===1)if(n===120||n===117||n===85){let l=e.p++-1,d=0,u=n===120?2:n===117?4:8;for(let f=0;f<u;f++,e.p++){let $=e.s.charCodeAt(e.p),p=$>=48&&$<=57?$-48:$>=65&&$<=70?$-65+10:$>=97&&$<=102?$-97+10:-1;p<0&&A.x("invalid non-hex character in unicode escape",e),d=d<<4|p}(d<0||d>1114111||d>=55296&&d<=57343)&&A.x("invalid unicode escape",e,l),o+=String.fromCodePoint(d),a=e.p--,c=0}else s&&(n===32||n===9)?c=2:(n===98?o+="\b":n===116?o+="	":n===110?o+=`
`:n===102?o+="\f":n===114?o+="\r":n===101?o+="\x1B":n===34?o+='"':n===92?o+="\\":A.x("unrecognised escape sequence",e),a=e.p+1,c=0);else n!==32&&n!==9&&(c===2&&A.x("invalid escape: only line-ending whitespace may be escaped",e,a),c=!i&&n===92?1:0,a=e.p);A.x("unfinished string",e,t)}/*!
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
 */let ao=/^(\d{4}-\d{2}-\d{2})?[Tt ]?(?:(\d{2}):\d{2}(?::\d{2}(?:\.\d+)?)?)?(Z|z|[-+]\d{2}:\d{2})?$/i;class he extends Date{#t=!1;#n=!1;#e=null;constructor(t,n,r){let i=!0,s=!0,o="Z",a;if(typeof t=="string")if(n)e:{if(n<3){if(+t.slice(11,13)>23){t="";break e}n===2?(o=null,t+="Z"):(a=t.charCodeAt(t.length-1))!==90&&a!==122&&(o=t.slice(t.length-6)),r&&(t=t.slice(0,10)+"T"+t.slice(11))}else n===4&&(t=+t.slice(0,2)>23?"":`0000-01-01T${t}Z`);i=n!==4,s=n!==3}else{let c=t.match(ao);c?(c[1]||(i=!1,t=`0000-01-01T${t}`),s=!!c[2],s&&t[10]===" "&&(t=t.replace(" ","T")),c[2]&&+c[2]>23?t="":(o=c[3]||null,!o&&s&&(t+="Z"))):t=""}super(t),isNaN(this.getTime())||(this.#t=i,this.#n=s,this.#e=o)}isDateTime(){return this.#t&&this.#n}isLocal(){return!this.#t||!this.#n||!this.#e}isDate(){return this.#t&&!this.#n}isTime(){return this.#n&&!this.#t}isValid(){return this.#t||this.#n}toISOString(){let t=super.toISOString();if(this.isDate())return t.slice(0,10);if(this.isTime())return t.slice(11,23);if(this.#e===null)return t.slice(0,-1);if(this.#e==="Z"||this.#e==="z")return t;let n=+this.#e.slice(1,3)*60+ +this.#e.slice(4,6);return n=this.#e[0]==="-"?n:-n,new Date(this.getTime()-n*6e4).toISOString().slice(0,-1)+this.#e}static wrapAsOffsetDateTime(t,n="Z"){let r=new he(t);return r.#e=n,r}static wrapAsLocalDateTime(t){let n=new he(t);return n.#e=null,n}static wrapAsLocalDate(t){let n=new he(t);return n.#n=!1,n.#e=null,n}static wrapAsLocalTime(t){let n=new he(t);return n.#t=!1,n.#e=null,n}}/*!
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
 */function H(e,t=10){return t===16?e>47&&e<58||e>64&&e<71||e>96&&e<103:e>47&&e<48+t}function ht(e,t){return e===32||e===9||e===10||e===13||t&&(e===t||e===44)||e===35}function xt(e,t){let n=e.p,r=e.s.charCodeAt(e.p);if(r===91||r===123){e.d--||A.x("document contains excessively nested structures. aborting.",e);let i=r===91?po(e):fo(e);return e.d++,i}return r===34||r===39?sr(e):r===116?((e.s.charCodeAt(++e.p)!==114||e.s.charCodeAt(++e.p)!==117||e.s.charCodeAt(++e.p)!==101)&&A.x("invalid value",e,n),e.p++,!0):r===102?((e.s.charCodeAt(++e.p)!==97||e.s.charCodeAt(++e.p)!==108||e.s.charCodeAt(++e.p)!==115||e.s.charCodeAt(++e.p)!==101)&&A.x("invalid value",e,n),e.p++,!1):r===43||r===45?ze(e,e.p,e.s.charCodeAt(++e.p),44-r,t):e.s.charCodeAt(e.p+4)===45&&e.s.charCodeAt(e.p+7)===45?co(e,r,t):e.s.charCodeAt(e.p+2)===58?lo(e,r,t):ze(e,e.p,r,0,t)}function ze(e,t,n,r,i){let s=n,o=0,a=!1;if(s===105)return(e.s.charCodeAt(++e.p)!==110||e.s.charCodeAt(++e.p)!==102)&&A.x("invalid value",e,t),e.p++,(r||1)/0;if(s===110)return(e.s.charCodeAt(++e.p)!==97||e.s.charCodeAt(++e.p)!==110)&&A.x("invalid value",e,t),e.p++,NaN;if(s===48){if(++e.p>=e.s.length||ht(s=e.s.charCodeAt(e.p),i))return e.bi===!0?0n:0;if(!r){if(s===120)return et(e,t,16,i);if(s===98)return et(e,t,2,i);if(s===111)return et(e,t,8,i)}s===46?o=2:s===101||s===69?o=4:A.x("illegal leading zero",e,t)}else H(s)||A.x("invalid value",e,t);for(;++e.p<e.s.length&&(s=e.s.charCodeAt(e.p),!ht(s,i));)o||(o=1),s===95?(o&1||A.x("illegal underscore",e),o+=11,a=!0):o===1&&s===46?o=2:(o===1||o===3)&&(s===101||s===69)?o=4:o===4&&(s===43||s===45)?o=6:H(s)?o>9?o-=11:o&1||o++:A.x("illegal character in numeric literal",e);if(!o){let l=(n-48)*(r||1);return e.bi===!0?BigInt(l):l}o&1||A.x("unfinished numeric value",e,t);let c=e.s.slice(t,e.p);return a&&(c=c.replaceAll("_","")),o>1?parseFloat(c):ir(e,c,10,t)}function et(e,t,n,r){let i,s=1;for(;++e.p<e.s.length&&(i=e.s.charCodeAt(e.p),!ht(i,r));)i===95?(s&1&&A.x("illegal underscore",e),s=3):H(i,n)?s&1&&s--:A.x("illegal character in numeric literal",e);s&1&&A.x("unfinished numeric value",e);let o=e.s.slice(t+2,e.p);return s&&(o=o.replaceAll("_","")),ir(e,o,n,t)}function ir(e,t,n,r){if(e.bi!==!0)e:{let i=parseInt(t,n);if(!Number.isSafeInteger(i)){if(e.bi)break e;A.x("integer value cannot be represented losslessly",e,r)}return i}return BigInt(n===10?t:(n===2?"0b":n===8?"0o":"0x")+t)}function co(e,t,n){let r=e.p++,i;if(!H(t)||!H(e.s.charCodeAt(e.p++))||!H(e.s.charCodeAt(e.p++))||!H(e.s.charCodeAt(e.p++)))return ze(e,e.p=r,t,0,n);if(e.p+=5,H(e.s.charCodeAt(e.p++))||A.x("invalid date-time: date part is malformed",e,r),e.p>=e.s.length||((t=e.s.charCodeAt(e.p))!==32||(i=!0,!H(e.s.charCodeAt(e.p+1))))&&t!==84&&t!==116){let o=e.s.slice(r,e.p);return ve(e,o,3,!1,r)}if(e.s.charCodeAt(e.p+=3)!==58&&A.x("invalid date-time: time part is malformed",e,r),e.s.charCodeAt(e.p+=3)===58&&(e.p+=3),e.s.charCodeAt(e.p)===46)for(;H(e.s.charCodeAt(++e.p)););if(t=e.s.charCodeAt(e.p)){if(t===90||t===122){let o=e.s.slice(r,++e.p);return ve(e,o,1,i,r,"[+00:00]")}if(t===43||t===45){let o=e.s.slice(r,e.p+=6);return ve(e,o,1,i,r,!e.ld&&"["+e.s.slice(e.p-6,e.p)+"]")}}let s=e.s.slice(r,e.p);return ve(e,s,2,i,r)}function lo(e,t,n){let r=e.p;if(!H(t)||!H(e.s.charCodeAt(++e.p)))return ze(e,--e.p,t,0,n);if(e.s.charCodeAt(e.p+=4)===58&&(e.p+=3),e.s.charCodeAt(e.p)===46)for(;H(e.s.charCodeAt(++e.p)););let i=e.s.slice(r,e.p);return ve(e,i,4,!1,r)}function ve(e,t,n,r,i,s){if(e.ld){let o=new he(t,n,r);return o.isValid()||A.x("invalid date",e,i),o}try{switch(s&&(t+=s),n){case 1:return Temporal.ZonedDateTime.from(t);case 2:return Temporal.PlainDateTime.from(t);case 3:return Temporal.PlainDate.from(t);case 4:return Temporal.PlainTime.from(t)}}catch(o){A.x(o instanceof Error?o.message:""+o,e,i)}}/*!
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
 */function uo(e){for(;e.p<e.s.length;e.p++){let t=e.s.charCodeAt(e.p);if(t===10)break;if(t===13&&e.s.charCodeAt(e.p+1)===10){e.p++;break}(t<32&&t!==9||t===127)&&A.x("control characters are not allowed in comments",e)}}function ne(e,t,n){let r;for(;e.p<e.s.length;){for(;e.p<e.s.length&&((r=e.s.charCodeAt(e.p))===32||r===9||!t&&(r===10||r===13&&e.s.charCodeAt(e.p+1)===10));)e.p++;if(n||r!==35)break;uo(e)}}/*!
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
 */function $t(e,t=61){let n,r=0,i=[],s,o=e.s.charCodeAt(n=e.p);do{if(o===t)return r||A.x("unexpected end of key",e),r===1&&i.push(e.s.slice(s,e.p)),e.p++,i;o===46?(r||A.x("illegal empty bare key",e),r===1&&i.push(e.s.slice(s,e.p)),r=0):!r&&(o===34||o===39)?(o===e.s.charCodeAt(e.p+1)&&o===e.s.charCodeAt(e.p+2)&&A.x("illegal quoted key: multiline strings are not allowed",e),i.push(sr(e)),r=2,e.p--):o===32||o===9?r===1&&(i.push(e.s.slice(s,e.p)),r=2):r===2||o<48&&o!==45||o>57&&o<65||o>90&&o<97&&o!==95||o>122?A.x("illegal character in key",e):r||(r=1,s=e.p)}while(o=e.s.charCodeAt(++e.p));A.x("incomplete key-value: cannot find end of key",e,n)}function fo(e){let t=e.p++,n=Object.create(null),r=new Set,i;for(;e.p<e.s.length;){if(ne(e),(i=e.s.charCodeAt(e.p))===125)return e.p++,n;let s,o=n,a=!1,c=e.p,l=$t(e);for(let u=0;u<l.length;u++){u&&(o=a?o[s]:o[s]=Object.create(null)),s=l[u],(a=Object.hasOwn(o,s))&&(typeof o[s]!="object"||r.has(o[s]))&&A.x("trying to redefine an already defined value",e,c);let f=s==="__proto__";if(e.uk&&(f||s==="constructor")){o=e.uk!==1&&A.x("document contains an unsafe property",e,c);break}!a&&f&&Object.defineProperty(o,s,{enumerable:!0,configurable:!0,writable:!0})}a&&A.x("trying to redefine an already defined value",e,c),ne(e,!0,!0);let d=xt(e,125);if(o&&typeof(o[s]=d)=="object"&&r.add(d),ne(e),(i=e.s.charCodeAt(e.p++))===125)return n;i!==44&&A.x("expected comma or end of structure",e,e.p-1)}A.x("unfinished table",e,t)}function po(e){let t=e.p++,n=[],r;for(;e.p<e.s.length;){if(ne(e),(r=e.s.charCodeAt(e.p))===93)return e.p++,n;if(n.push(xt(e,93)),ne(e),(r=e.s.charCodeAt(e.p++))===93)return n;r!==44&&A.x("expected comma or end of structure",e,e.p-1)}A.x("unfinished array",e,t)}/*!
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
 */function hn(e,t,n,r,i){let s=n,o=r,a,c=!1,l;for(let d=0;d<t.length;d++){if(d){if(s=c?s[a]:s[a]=Object.create(null),o=(l=o[a]).c,i===0&&(l.t===1||l.t===2))return null;if(l.t===2){let u=s.length-1;s=s[u],o=o[u].c}}if(a=t[d],(c=Object.hasOwn(s,a))&&o[a]?.t===0&&o[a]?.d)return null;if(!c){let u=a==="__proto__";if(e.uk&&(u||a==="constructor"))return!1;u&&(Object.defineProperty(s,a,{enumerable:!0,configurable:!0,writable:!0}),Object.defineProperty(o,a,{enumerable:!0,configurable:!0,writable:!0})),o[a]={t:d<t.length-1&&i===2?3:i,d:!1,i:0,c:Object.create(null)}}}if(l=o[a],l.t!==i&&!(i===1&&l.t===3)||(i===2&&(l.d||(l.d=!0,s[a]=[]),s[a].push(s=Object.create(null)),l.c[l.i++]=l={t:1,d:!1,i:0,c:Object.create(null)}),l.d))return null;if(l.d=!0,i===1)s=c?s[a]:s[a]=Object.create(null);else if(i===0&&c)return null;return[a,s,l.c]}function $n(e,t,n){(t===null||e.uk===2)&&A.x(t===null?"trying to redefine an already defined table or value":"document contains an unsafe property",e,n)}function ho(e,t={}){let n={s:e,p:0,d:t.maxDepth??1e3,bi:t.integersAsBigInt??!1,ld:t.useLegacyDate??!0,uk:t.unsafeKeyBehaviour==="throw"?2:t.unsafeKeyBehaviour==="drop"?1:0},r=Object.create(null),i=Object.create(null),s,o=!1,a=r,c=i;for(e.charCodeAt(0)===65279&&n.p++,ne(n);n.p<e.length;){if(e.charCodeAt(n.p)===91){let l=e.charCodeAt(++n.p)===91;s=n.p+=+l,o=!1;let d=$t(n,93);l&&(e.charCodeAt(n.p)!==93&&A.x("expected end of table array declaration",n),n.p++);let u=hn(n,d,r,i,l?2:1);u?(c=u[2],a=u[1]):($n(n,u,s),o=!0)}else{s=n.p;let l=$t(n),d=hn(n,l,a,c,0);!d&&!o&&$n(n,d,s),ne(n,!0,!0);let u=xt(n,void 0);d&&!o&&(d[1][d[0]]=u)}ne(n,!0),n.p<e.length&&(s=e.charCodeAt(n.p))!==10&&(s!==13||e.charCodeAt(n.p+1)!==10)&&A.x("each key-value declaration must be followed by an end-of-line",n),ne(n)}return r}const Be=e=>typeof e=="object"&&e!==null&&!Array.isArray(e),Fe=e=>Array.isArray(e)?e.filter(Be):[],V=e=>typeof e=="string"&&e?e:void 0;function or(e,t,n){const r=B(t,n),i=e.readText(r);if(i===void 0)throw new Error(`The workers runtime needs ${r}; it does not exist.`);try{return{path:r,toml:ho(i)}}catch(s){throw new Error(`${r} is not valid TOML: ${s instanceof Error?s.message:String(s)}`)}}function ar(e,t,n="wrangler.toml"){const{toml:r}=or(e,t,n),i=V(r.name);return{...i?{name:i}:{},services:Fe(r.services).flatMap(s=>{const o=V(s.binding),a=V(s.service),c=V(s.entrypoint);return o&&a?[{binding:o,service:a,...c?{entrypoint:c}:{}}]:[]})}}function $o(e,t,n="wrangler.toml"){const{path:r,toml:i}=or(e,t,n),s=V(i.main);if(!s)throw new Error(`${r} has no "main" entry module.`);const o=Be(i.durable_objects)?Fe(i.durable_objects.bindings):[],a=Be(i.triggers)&&Array.isArray(i.triggers.crons)?i.triggers.crons.filter(l=>typeof l=="string"):[],c=V(i.tsconfig);return{main:B(t,s),...c?{tsconfig:B(t,c)}:{},bindings:{vars:Be(i.vars)?{...i.vars}:{},kv:Fe(i.kv_namespaces).flatMap(l=>V(l.binding)??[]),r2:Fe(i.r2_buckets).flatMap(l=>V(l.binding)??[]),durable_objects:o.flatMap(l=>V(l.name)&&V(l.class_name)?[{name:V(l.name),className:V(l.class_name)}]:[])},crons:a}}function mo(e,t,n){return t.map(({binding:r,service:i,entrypoint:s})=>{const o=`Service "${e.id}": its service binding ${r} names the Worker "${i}"`;if(s)throw new Error(`${o} with the entrypoint "${s}"; the in-browser workers runtime binds a Worker's default export only, not a named entrypoint.`);const a=n.find(c=>c.spec.id!==e.id&&c.workerName===i);if(!a)throw new Error(`${o}, which no workers service of this application runs. Add the service whose wrangler config has name = "${i}" to the manifest.`);if(a.spec.port===void 0)throw new Error(`${o}, which service "${a.spec.id}" runs without a port; give it one.`);if(!(e.dependsOn??[]).includes(a.spec.id))throw new Error(`${o}, which service "${a.spec.id}" runs. Add "${a.spec.id}" to the dependsOn of "${e.id}", so it is running and reachable first.`);return{binding:r,serviceId:a.spec.id,port:a.spec.port}})}const go="wrangler.toml";function It(e){const t=[e.command,...e.args??[]].filter(r=>!!r);t[0]==="wrangler"&&t.shift(),t[0]==="dev"&&t.shift();const n={config:go,generateSecrets:[],runCrons:!1};for(let r=0;r<t.length;r++){const i=t[r],s=i==="--config"||i==="--generate-secret"?t[++r]:void 0;if((i==="--config"||i==="--generate-secret")&&!s)return{ok:!1,reason:`Service "${e.id}": ${i} needs a value.`};if(i==="--config")n.config=s;else if(i==="--generate-secret"){if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(s))return{ok:!1,reason:`Service "${e.id}": "${s}" is not a variable name.`};n.generateSecrets.push(s)}else if(i==="--crons")n.runCrons=!0;else return{ok:!1,reason:`Service "${e.id}": the workers runtime does not know "${i}". It takes --config, --generate-secret NAME and --crons.`}}return{ok:!0,invocation:n}}function yo(e,t){return`import * as mod from ${JSON.stringify(e)};
import { serve } from 'bfwc:server';
serve({ mod, config: ${JSON.stringify(t)} });
`}function bo(e,t){return t.map(n=>{if(n.runtime!=="workers")return{spec:n};const r=It(n);if(!r.ok)return{spec:n};const{name:i}=ar(e,n.root??"/",r.invocation.config);return i?{spec:n,workerName:i}:{spec:n}})}function wo(e,t,n,r){return n.length===0?t:{...t,bindings:{...t.bindings,services:mo(e,n,r())}}}function _o(e,t){const n=o=>({ok:!1,reason:o});if(e.type!=="application")return n(`The workers runtime runs application services; "${e.id}" is a ${e.type} service.`);if(e.port===void 0)return n(`Service "${e.id}": a Worker needs a port to serve on.`);const r=Un(e).kind;if(r==="query"||r==="exit-zero")return n(`"${r}" readiness does not fit a Worker; service "${e.id}" is ready on "http" or "port".`);const i=It(e);if(!i.ok)return n(i.reason);const s=B(e.root??"/",i.invocation.config);return t&&!t.isFile(s)?n(`Service "${e.id}": ${s} does not exist.`):{ok:!0}}function ed(e,t){const{start:n}=ns(e,t),r=t.bundler??As;let i;const s=()=>i??=r().catch(d=>{throw i=void 0,d}),o=so(t.fs,t.bundleStore??eo()),a=d=>`/.bfwc/workers/${d.id}`,c=d=>Ds(t.root??"/",d);function l(d,u){const f=It(d);if(!f.ok)return Promise.reject(new Error(f.reason));const{invocation:$}=f,p=d.root??"/",h=wo(d,$o(t.fs,p,$.config),ar(t.fs,p,$.config).services,()=>bo(t.fs,u.services??[])),m=a(d),w=yo(h.main,{bindings:h.bindings,crons:h.crons,root:c(p),stateDir:c(m),generateSecrets:$.generateSecrets,runCrons:$.runCrons}),_=h.tsconfig??Rs(p,T=>t.fs.isFile(T)),S=`${m}/dist`;return o.get(`${u.projectId??""}/${d.id}`,JSON.stringify([w,_,S]),async T=>Qi({fs:t.fs,bundler:await s(),entrySource:w,tsconfig:_,outDir:S,inProcess:c,onRead:E=>T.record(E),onWrite:E=>T.wrote(E),onWarning:E=>e.warn?.(u.security,E)}))}return{id:"workers",accepts:d=>_o(d,t.fs),prepare:async(d,u)=>{await l(d,u)},async start(d,u){e.grantServiceState?.(u.security,a(d));const f=await l(d,u);return n({...d,command:"node",args:[c(f)]},u)}}}const vo="0.5.16",td=`https://cdn.jsdelivr.net/npm/@electric-sql/pglite@${vo}/dist/index.js`,Eo="314.0.7",ko=`https://cdn.jsdelivr.net/pyodide/v${Eo}/full/`;let be;const So=e=>e.endsWith("/")?e:`${e}/`;async function To(e){const t=globalThis;if(typeof t.importScripts=="function")try{if(t.importScripts(`${e}pyodide.js`),t.loadPyodide)return t.loadPyodide}catch{}return(await rs(()=>import(`${e}pyodide.mjs`),[],import.meta.url)).loadPyodide}async function nd(e={}){const t=So(e.indexURL??ko);if(be?.indexURL!==t){const r=To(t);be={indexURL:t,load:r},r.catch(()=>{be?.load===r&&(be=void 0)})}const n=()=>{};return(await be.load)({indexURL:t,env:e.env,stdout:n,stderr:n})}const mt="/bfwc-artifacts";function Po(e){const t=[];for(const n of e.matchAll(/(?:pure Python 3 wheel|pure Python wheel|wheel compatible with Pyodide)[^:'"]*:?\s*((?:['"][^'"]+['"](?:,\s*)?)+)/gi))for(const r of n[1].matchAll(/['"]([^'"]+)['"]/g))t.push(Bn(r[1].split(/[<>=!~;[ ]/)[0]));return[...new Set(t)]}const Oo=e=>e instanceof Error?e.message:String(e);async function mn(e,t,n){const r=e.toPy(n);try{await e.runPythonAsync(`import micropip
${t}`,{globals:r})}finally{r.destroy?.()}}async function gt(e,t,n={}){const r=ss(t,n.provided),i={installed:[],provided:r.provided,declined:[...r.declined]};let s=r.install;if(!s.length)return i;const o=n.log??(()=>{});await e.loadPackage("micropip",{messageCallback:()=>{},errorCallback:o});const a=n.indexUrls?.length?[...n.indexUrls]:void 0;for(;;)try{return await mn(e,"await micropip.install(specs, index_urls=index_urls)",{specs:s.map(c=>c.spec),index_urls:a}),i.installed.push(...s.map(c=>c.name)),i}catch(c){const l=Po(Oo(c)).filter(f=>!i.declined.some($=>$.name===f));if(!l.length)throw c;for(const f of l)i.declined.push({name:f,reason:is(f)});const d=new Set(s.filter(f=>l.includes(f.name)).map(f=>f.name)),u=l.filter(f=>!d.has(f));for(const f of u)await mn(e,'micropip.add_mock_package(name, "0.0.0")',{name:f});if(s=s.filter(f=>!d.has(f.name)),!s.length)return i}}function Ao(e){const t=[];e.installed.length&&t.push(`Successfully installed ${e.installed.join(" ")}`),e.provided.length&&t.push(`Provided by the runtime (not installed): ${e.provided.join(" ")}`);for(const{reason:n}of e.declined)t.push(`Declined: ${n}`);return t}const re="/project",Ro=new Set(["node_modules",".git"]),No=50,Ke=e=>e.split("/").some(t=>Ro.has(t)),W=e=>e==="/"?re:q(re,e);function We(e){const t=Pt(e);return t===re?"/":t.startsWith(`${re}/`)?t.slice(re.length):void 0}const Co=new TextDecoder("utf-8",{fatal:!0,ignoreBOM:!0});function xo(e){try{return Co.decode(e)}catch{return e.slice()}}const Ne=(e,t)=>e.analyzePath(t).exists,Ae=(e,t)=>Ne(e,t)&&e.isDir(e.stat(t).mode),ke=(e,t)=>Ne(e,t)&&!e.isDir(e.stat(t).mode),cr=(e,t)=>t.startsWith("/")?t:q(e.cwd(),t),Dt=(e,t)=>e.readdir(t).filter(n=>n!=="."&&n!=="..");function Se(e,t){if(Ne(e,t)){if(!Ae(e,t))return e.unlink(t);for(const n of Dt(e,t))Se(e,`${t}/${n}`);e.rmdir(t)}}function Lt(e,t){t.mkdirTree(re);for(const n of e.explicitDirectories())Ke(n)||t.mkdirTree(W(n));for(const n of e.list()){if(Ke(n))continue;const r=W(n);t.mkdirTree(ee(r)),t.writeFile(r,e.readFile(n)??"")}}function qt(e,t){for(const n of t){if(Ke(n.path))continue;const r=W(n.path);n.op==="write"?(e.mkdirTree(ee(r)),Ae(e,r)&&Se(e,r),e.writeFile(r,n.content)):n.op==="append"?(e.mkdirTree(ee(r)),Ae(e,r)&&Se(e,r),e.writeFile(r,ke(e,r)?js(e.readFile(r),n.content):n.content)):n.op==="mkdir"?e.mkdirTree(r):Se(e,r)}}function lr(e,t,n=()=>!1){const r=new Set;let i=[],s=!1,o=0,a;const c=(h,m)=>{const w=W(h);return m==="mkdir"||m==="remove"?[{op:m,path:h}]:Ne(e,w)?Ae(e,w)?m==="write"?[]:[{op:"mkdir",path:h},...Dt(e,w).flatMap(_=>c(q(h,_),"tree"))]:[{op:"write",path:h,content:xo(e.readFile(w))}]:[]},l=()=>{if(s=!1,!i.length)return;const h=i;i=[];const m=h.flatMap(({op:w,path:_})=>c(_,w)).filter(w=>!n(w.path));m.length&&t(m)},d=(h,m)=>{const w=We(m);if(!(o||w===void 0||w==="/"||n(w)||Ke(w))){if(h==="write"){let _;for(const S of i)S.path===w&&(_=S);if(_?.op==="write")return}i.push({op:h,path:w}),s||(s=!0,queueMicrotask(l))}},u=()=>{for(const h of r)d("write",h)},f={openedForWrite(h){!o&&We(h)!==void 0&&r.add(h)},written(h){o||We(h)===void 0||(r.add(h),clearTimeout(a),a=setTimeout(u,No))},closed(h){r.delete(h)&&d("write",h)},madeDirectory:h=>d("mkdir",h),symlinked:h=>d("tree",h),deleted:h=>d("remove",h),moved(h,m){d("remove",h),d("tree",m)}},$=e.truncate.bind(e),p=e.ftruncate.bind(e);return e.truncate=(h,m)=>{$(h,m),typeof h=="string"&&d("write",cr(e,h))},e.ftruncate=(h,m)=>{p(h,m);const w=e.getStream(h)?.path;w&&d("write",w)},{events:f,tracker:{quietly(h){o++;try{h()}finally{o--}},flush(){clearTimeout(a),u(),l()}}}}const De=W,rd=We;function Io(e,t){Lt(e,t)}function Do(e,t){qt(e,t)}const Lo=579,qo=e=>e.includes("/__pycache__")||e.endsWith(".pyc");function Mo(e,t){const{tracker:n,events:r}=lr(e,t,qo),i={onOpenFile:((s,o)=>{o&Lo&&r.openedForWrite(s)}),onWriteToFile:(s=>r.written(s)),onCloseFile:(s=>r.closed(s)),onMakeDirectory:(s=>r.madeDirectory(s)),onMakeSymlink:((s,o)=>r.symlinked(o)),onDeletePath:(s=>r.deleted(s)),onMovePath:((s,o)=>r.moved(s,o))};return Object.assign(e.trackingDelegate,i),n}const dr=e=>import(e),yt=(e,t)=>e===t||e.startsWith(t==="/"?"/":`${t}/`);function jo(e,t,n){const r=Pt(t.root??`/opt/bfwc-extensions/${n}`);if(yt(r,re)||yt(re,r))throw new Error(`Python extension ${e.moduleUrl}: root ${r} overlaps the project (${re}); extensions are installed outside it.`);return r}function Uo(e,t,n){const r=q(t,n);if(n.startsWith("/")||!yt(r,t)||r===t)throw new Error(`Python extension ${e.moduleUrl}: file "${n}" is outside its root ${t}.`);return r}async function Bo(e,t,n=dr){const r=new Set,i=new Set;for(const[s,o]of t.entries()){const c=(await n(o.moduleUrl))[o.exportName];if(typeof c!="function")throw new Error(`Python extension ${o.moduleUrl} has no function export "${o.exportName}".`);const l=await c()??{},d=Object.entries(l.files??{}),u=d.length?jo(o,l,s):void 0,f=d.map(([$,p])=>[Uo(o,u,$),p]);for(const[$,p]of Object.entries(l.jsModules??{}))e.registerJsModule($,p);for(const[$,p]of f)e.FS.mkdirTree($.slice(0,$.lastIndexOf("/"))||"/"),e.FS.writeFile($,p);u&&e.runPython(`import sys
if ${JSON.stringify(u)} not in sys.path: sys.path.insert(0, ${JSON.stringify(u)})`);for(const $ of l.provides??[])r.add(Bn($));for(const $ of l.imports??(l.provides??[]).map(p=>p.replace(/-/g,"_")))i.add($)}return{packages:r,imports:i}}function Fo(e){const t={};for(const[n,r]of e){const i=n.toLowerCase(),s=t[i];t[i]=s===void 0?r:Array.isArray(s)?[...s,r]:[s,r]}return t}const Wo=e=>JSON.stringify(Object.entries(e.headers??{}));function ur(e){const t=e.handle,n=e.disconnect,r=e.close,i={interface:e.interface,app:String(e.label),port:Number(e.port)};let s=1;return{spec:i,handle:a=>new Promise((c,l)=>{const d=s++;let u,f=!1;const $={head(p,h){u=Ns(()=>{f||n(d)}),c({status:p,headers:Fo(JSON.parse(h)),body:u.stream})},chunk(p){if(!(!u||u.push(p.slice())))return u.ready()},end(p){f=!0,p?u?.fail(new Error(p)):u?.end()}};t(d,a.method,a.url,Wo(a),a.body??void 0,$).then(()=>{u||l(new Error("The Python app finished without a response."))},p=>{u?u.fail(p):l(p)})}),async close(){try{await r()}finally{e.destroy?.()}}}}async function Go(e,t){const n=e.pyimport("bfwc.serve").start_server;return ur(await n(t.interface,t.app,t.port,!!t.factory,t.appDir))}async function Ho(e){const t=e.pyimport("bfwc.serve").start_requested;return ur(await t())}function Mt(e,t){let n=new zn,r,i,s,o,a=!1;const c=h=>{if(!a){r?.flush(),a=!0,s!==void 0&&e({type:"unlisten",port:s});for(const m of o?.listening??[])e({type:"unlisten",port:m});o?.closeAll(),e({type:"exit",code:h})}},l={post:e,io:{stdout:h=>!a&&e({type:"stdout",data:h}),stderr:h=>!a&&e({type:"stderr",data:h})},get exited(){return a},exit:c,mounted(h){n=void 0,r=h},get takenPorts(){return u.taken}},d=async(h,m=os(h))=>{const w=i;i=void 0,u.cancelAll();try{o?.stop()}catch{}try{await w?.close()}finally{c(m)}},u=Cs({post:e,handlerFor:h=>i&&h===s?i.handle:o?.handlerFor(h),onListenFailed(h){if(h===s)s=void 0;else if(!o?.listening.has(h))return;l.io.stderr(f.addressInUse(h)),d("SIGTERM",1)}}),f=t(l),$=h=>{n?Ls(n,h):r?.apply(h)};async function p(h){const{snapshot:m}=h;m.pack?nn(n,m,rn):$(m.ops);for(const T of h.ports)u.taken.add(T);const w=f.plan(h,n);if(!w.ok)return l.io.stderr(w.message),c(w.code);if(w.port!==void 0&&u.taken.has(w.port))return l.io.stderr(f.addressInUse(w.port)),c(1);const _=await w.run(n);if(_.kind==="exited")return c(_.code);if(_.kind==="running")return o=_.ports,c(await _.done);const{port:S}=_.server;if(a||u.taken.has(S))return await _.server.close(),a||l.io.stderr(f.addressInUse(S)),c(1);i=_.server,s=S,u.taken.add(S),e({type:"listen",port:S}),l.io.stderr(_.banner)}return{receive(h){if(!(u.receive(h)||f.receive?.(h)))switch(h.type){case"prime":return nn(n,h.snapshot,rn),e({type:"primed"});case"start":p(h).catch(m=>{l.io.stderr(`${m instanceof Error?m.stack??m.message:String(m)}
`),c(1)});return;case"fs":return $(h.ops);case"kill":return void d(h.signal);case"stdin":return f.stdin?.(h.data);case"socket-open":case"socket-accept":return e({type:"socket-close",connId:h.connId});default:return}}}}const Vo=String.raw`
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
`,zo=String.raw`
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
`,Ko=String.raw`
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
`,Qo=String.raw`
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
`,Yo=String.raw`
import os

ARTIFACT_DIR = ${JSON.stringify(mt)}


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
`,Jo=String.raw`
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
`,Xo=String.raw`
class UvicornWorker:
    """Named by gunicorn's -k option; the runtime reads it from the command line and serves ASGI."""
`,Zo=String.raw`
"""The browser runtime serves WSGI apps itself; gunicorn is importable but never runs."""
__version__ = "0.0.0+bfwc"
version_info = (0, 0, 0)
`,tt="/opt/bfwc",ea={"bfwc/__init__.py":"","bfwc/run.py":Vo,"bfwc/serve.py":zo,"bfwc/threads.py":Qo,"bfwc/training.py":Yo,"bfwc/vsocket.py":Ko,"uvicorn/__init__.py":Jo,"uvicorn/workers.py":Xo,"gunicorn/__init__.py":Zo};function ta(e){for(const[t,n]of Object.entries(ea)){const r=`${tt}/${t}`;e.FS.mkdirTree(r.slice(0,r.lastIndexOf("/"))),e.FS.writeFile(r,n)}e.runPython(`import sys
if ${JSON.stringify(tt)} not in sys.path: sys.path.insert(0, ${JSON.stringify(tt)})`)}const na=new TextDecoder;function jt(e,t){return n=>{const r=B(t,n);if(!(!e.FS.analyzePath(r).exists||e.FS.isDir(e.FS.stat(r).mode)))return na.decode(e.FS.readFile(r))}}const fr=e=>e.map(cs).filter(t=>!!t),pr=e=>[e.PIP_INDEX_URL,...(e.PIP_EXTRA_INDEX_URL??"").split(/\s+/)].filter(t=>!!t);async function nt(e,t,n,r){const i=e.toPy({kind:t,target:n,argv:[...r]});try{const s=await e.runPythonAsync(`from bfwc.run import run_main
run_main(kind, target, argv)`,{globals:i});return s==="serve"?"serve":typeof s=="number"?s:0}finally{i.destroy?.()}}async function gn(e,t,n){if(t)try{const r=e.pyimport("pyodide.code").find_imports,i=r(t),s=i.toJs?.()??[];i.destroy?.();const o=s.filter(a=>!n.provided.imports.has(a.split(".")[0]));if(!o.length)return;await e.loadPackagesFromImports(o.map(a=>`import ${a}`).join(`
`),{messageCallback:()=>{},errorCallback:a=>n.io.stderr(`${a}
`)})}catch(r){n.io.stderr(`${r instanceof Error?r.message:String(r)}
`)}}async function ra(e,t,n){const r=o=>n.io.stderr(`${o}
`),i=o=>o.declined.forEach(({reason:a})=>r(`Declined: ${a}`));for(const o of n.installs)try{i(await gt(e,fr(o.specs),{indexUrls:o.indexUrls,log:r,provided:n.provided.packages}))}catch(a){r(`Warning: could not repeat this session's earlier pip install of ${o.specs.join(" ")}: ${a instanceof Error?a.message.trim().split(`
`).pop():String(a)}`)}const s=Fn(jt(e,n.cwd),t);s.length&&i(await gt(e,s,{indexUrls:pr(n.env),log:r,provided:n.provided.packages})),e.pyimport("bfwc.threads").install()}async function sa(e,t,n){const r=jt(e,n.cwd),i=t.projects.flatMap(l=>{const d=B(n.cwd,l),u=Fn(r,d);return u.length||n.io.stderr(`${l}: no dependencies declared (pyproject.toml [project] dependencies or requirements.txt); its own code runs from the project directory as is.
`),u}),s=[...fr(t.packages),...t.files.flatMap(l=>as(r,B(n.cwd,l))),...i],o=[...t.indexUrls,...pr(n.env)],a=await gt(e,s,{indexUrls:o,log:l=>n.io.stderr(`${l}
`),provided:n.provided.packages});for(const l of Ao(a))(l.startsWith("Declined")?n.io.stderr:n.io.stdout)(`${l}
`);const c=s.filter(l=>a.installed.includes(l.name)).map(l=>l.spec);return c.length&&n.io.installed?.({specs:c,indexUrls:o}),a.declined.length?1:0}async function ia(e,t,n){const r=a=>({kind:"exited",code:a});if(t.kind==="install")return e.pyimport("bfwc.threads").install(),r(await sa(e,t,n));const i=t.kind==="serve"&&t.server.appDir?B(n.cwd,t.server.appDir):n.cwd;if(await ra(e,i,n),t.kind==="serve")return{kind:"serving",server:await Go(e,t.server)};const s=jt(e,n.cwd);let o;return t.kind==="script"?(await gn(e,s(t.path),n),o=await nt(e,"script",t.path,t.argv)):t.kind==="code"?(await gn(e,t.code,n),o=await nt(e,"code",t.code,t.argv)):o=await nt(e,"module",t.module,t.argv),o==="serve"?{kind:"serving",server:await Ho(e)}:r(o)}const hr=64*1024;class oa{channel;highWaterMark;queue=[];unacked=0;ended=!1;constructor(t,n,r=hr){this.channel=t,this.highWaterMark=r,t.manualFlowControl(),t.onData(i=>{this.queue.push(i),n()}),t.onConsumed(i=>{this.unacked=Math.max(0,this.unacked-i),this.unacked<=this.highWaterMark&&n()}),t.onClose(()=>{this.ended=!0,n()})}get writable(){return this.unacked<=this.highWaterMark}tryRecv(t){const n=this.queue.shift();if(!n)return this.ended?null:void 0;const r=n.byteLength>t?n.subarray(0,t):n;return r!==n&&this.queue.unshift(n.subarray(t)),this.channel.closed||this.channel.consumed(r.byteLength),r}send(t){this.channel.send(t),this.unacked+=t.byteLength}close(){this.ended=!0,this.queue.length=0,this.channel.close()}}const aa=new Set(["localhost","127.0.0.1","::1","0.0.0.0",""]),yn=e=>{const t=e.wakeReader;e.wakeReader=void 0,t?.();for(const n of e.wakeSenders.splice(0))n()};function ca(e,t=hr){const n=new Map;let r=1;const i=s=>{const o=n.get(s);if(!o)throw new Error(`Bad file descriptor: connection ${s} is closed.`);return o};return{async connect(s,o){if(!aa.has(s.toLowerCase()))throw new Error(`connect ECONNREFUSED ${s}:${o} (only localhost is reachable in the browser runtime)`);const a=await e(o);if(!a)throw new Error(`connect ECONNREFUSED ${s}:${o}`);const c=r++,l={wakeSenders:[]},d=Object.assign(l,{endpoint:new oa(a,()=>yn(l),t)});return n.set(c,d),c},async send(s,o){const a=i(s),{endpoint:c}=a;if(c.ended)throw new Error("Broken pipe: the connection is closed.");for(c.send(o);!c.writable&&!c.ended;)await new Promise(l=>a.wakeSenders.push(l))},async recv(s,o){const a=i(s);for(;;){const c=a.endpoint.tryRecv(o);if(c!==void 0)return c;await new Promise(l=>a.wakeReader=l)}},close(s){const o=n.get(s);o&&(o.endpoint.close(),yn(o),n.delete(s))}}}function la(e){const t=Rt(e);return{transport:ca(n=>t.dial(n)),receive:n=>t.receive(n)}}const da="_bfwc_tcp",Ge="timeout",bn=e=>new Promise(t=>setTimeout(()=>t(Ge),e));function ua(e){const t=new Map;return{async connect(n,r,i){const s=e.connect(n,r);if(i==null)return s;const o=await Promise.race([s,bn(i)]);if(o===Ge)throw s.then(a=>e.close(a),()=>{}),new Error("timed out");return o},send:(n,r)=>Promise.resolve(e.send(n,r.slice())),async recv(n,r,i){const s=t.get(n)??e.recv(n,r);t.set(n,s);const o=i==null?await s:await Promise.race([s,bn(i)]);return o===Ge?Ge:(t.delete(n),o??void 0)},shutdown:n=>e.shutdown?.(n),close(n){t.delete(n),e.close(n)}}}function fa(e,t){e.registerJsModule(da,ua(t)),e.runPython(`import bfwc.vsocket
bfwc.vsocket.install()`)}const pa="_bfwc_training",ha=50,$a=12e4;function*$r(e,t,n=""){for(const r of e.readdir(t)){if(r==="."||r==="..")continue;const i=`${t}/${r}`,s=n?`${n}/${r}`:r,{mode:o}=e.lstat(i);e.isLink(o)||(e.isDir(o)?yield*$r(e,i,s):e.isFile(o)&&(yield[s,i]))}}const ma=e=>e.analyzePath(mt).exists?[...$r(e,mt)]:[];function ga(e){let t=!1,n,r=0,i=0;const s=new Map;async function o(a=!1){if(!n)return{ok:!1,error:"Not a training process.",confirmed:!1};const{py:c,options:l}=n,d=++r;let u;try{if(u=ma(c.FS),a&&u.length===0)return{ok:!0,confirmed:!1};for(const[$,p]of u){const h=c.FS.readFile(p);e({type:"training-artifact",saveId:d,path:$,bytes:h},[h.buffer])}}catch($){return{ok:!1,error:`Could not read the artifacts: ${$ instanceof Error?$.message:String($)}`,confirmed:!1}}const f=l.acks?new Promise($=>{s.set(d,$),setTimeout(()=>s.get(d)===$&&(s.delete(d),$({ok:!1,error:"The page did not acknowledge the save.",confirmed:!1})),$a)}):void 0;return e({type:"training-saved",saveId:d,files:u.length}),f??{ok:!0,confirmed:!1}}return{receive(a){return xs(a)?a.type==="checkpoint"?(t=!0,!0):(s.get(a.saveId)?.(a.superseded?{ok:!0,confirmed:!1,superseded:!0}:{ok:a.ok,error:a.error,confirmed:a.ok}),s.delete(a.saveId),!0):!1},install(a,c){n={py:a,options:c,cell:c.flag?new Int32Array(c.flag):void 0};const l=n.cell;a.registerJsModule(pa,{checkpoint_requested:()=>t||l!==void 0&&Atomics.load(l,0)!==0,should_yield:()=>{if(l||t)return!1;const d=Date.now();return d-i<ha?!1:(i=d,!0)},tick:()=>new Promise(d=>setTimeout(d,0)),save:()=>o().then(d=>({error:d.ok?"":d.error??"The save failed.",confirmed:d.confirmed}))})},async saveAtExit(a){if(!n)return;const c=await o(!0);c.ok||a(`bfwc.training: the artifacts were not saved: ${c.error??"unknown error"}
`)}}}const ya=e=>`[Errno 98] error while attempting to bind on address ('0.0.0.0', ${e}): address already in use
`,ba=e=>/fatal error/i.test(e instanceof Error?e.message:String(e));function sd(e){const t=[],n=new TextDecoder,r=e.tcp?void 0:la(e.post),i=e.tcp??r.transport,s=ga((a,c)=>e.post(a,c)),o=a=>t.push(...a.split(/(?<=\n)/).filter(Boolean));return Mt(e.post,a=>{async function c(d,u){const f={...d.env,PYTHONDONTWRITEBYTECODE:"1",PYTHONUNBUFFERED:"1",PWD:De(d.cwd)},$=await e.loadPyodide({indexURL:d.python?.indexURL,env:f}),p=T=>({write:E=>(a.io[T](E.slice()),E.length),isatty:!1});$.setStdout(p("stdout")),$.setStderr(p("stderr")),$.setStdin({stdin:()=>t.shift()??null,isatty:!1}),ta($),fa($,i);const h=d.python?.training;h&&s.install($,h);const m=await Bo($,d.python?.extensions??[],e.importModule??dr);Io(u,$.FS);const w=Mo($.FS,T=>{a.exited||e.post({type:"fs",ops:T})});a.mounted({apply:T=>w.quietly(()=>Do($.FS,T)),flush:()=>w.flush()});const _=$.pyimport("bfwc.run").bootstrap,S=$.toPy(f);try{_(S,De(d.cwd))}finally{S.destroy?.()}return{py:$,provided:m}}async function l(d,u,f){const{py:$,provided:p}=await c(d,f);if(a.exited)return{kind:"exited",code:0};const h=await ia($,u,{cwd:De(d.cwd),env:d.env,io:{stdout:a.io.stdout,stderr:a.io.stderr,installed:w=>e.post({type:"python-installed",...w})},installs:d.python?.installs??[],provided:p});if(h.kind==="exited")return s.saveAtExit(a.io.stderr).then(()=>h);const m=h.server;return{kind:"serving",server:{port:m.spec.port,handle:wa(m,a),close:()=>m.close()},banner:`Serving ${m.spec.interface.toUpperCase()} app ${m.spec.app} on http://localhost:${m.spec.port} (request-driven)
`}}return{addressInUse:ya,plan(d){const u=ls(d.command,d.args,d.env);if(!u.ok)return{ok:!1,message:`${d.command}: ${u.reason}
`,code:2};const f=ds(u.invocation,De);return{ok:!0,port:f.kind==="serve"?f.server.port:void 0,run:$=>l(d,f,$)}},stdin:d=>o(d===null?n.decode():typeof d=="string"?d:n.decode(d,{stream:!0})),receive:d=>s.receive(d)||!!r?.receive(d)}})}function wa(e,t){return n=>e.handle(n).catch(r=>{throw ba(r)&&(t.io.stderr(`${r instanceof Error?r.message:String(r)}
`),t.exit(1)),r})}const _a=3,va=64,Ea=512;function ka(e){return typeof e=="string"?/[wa+]/.test(e):(e&_a)!==0||(e&(va|Ea))!==0}function mr(e,t){const{tracker:n,events:r}=lr(e,t),i=o=>cr(e,o),s={open:e.open,write:e.write,close:e.close,mkdir:e.mkdir,unlink:e.unlink,rmdir:e.rmdir,rename:e.rename,symlink:e.symlink};return e.open=function(o,a,c){const l=s.open.call(this,o,a,c);return ka(a)&&l.path&&r.openedForWrite(l.path),l},e.write=function(o,...a){const c=s.write.call(this,o,...a);return o.path&&r.written(o.path),c},e.close=function(o){const a=o.path;s.close.call(this,o),a&&r.closed(a)},e.mkdir=function(o,a){const c=s.mkdir.call(this,o,a);return r.madeDirectory(i(o)),c},e.unlink=function(o){s.unlink.call(this,o),r.deleted(i(o))},e.rmdir=function(o){s.rmdir.call(this,o),r.deleted(i(o))},e.rename=function(o,a){s.rename.call(this,o,a),r.moved(i(o),i(a))},e.symlink=function(o,a){const c=s.symlink.call(this,o,a);return r.symlinked(i(a)),c},n}const bt=e=>`'${e.replace(/\\/g,"\\\\").replace(/'/g,"\\'")}'`;function me(e,t){return e==null?"null":typeof e=="boolean"||typeof e=="number"?JSON.stringify(e):typeof e=="string"?t?.(e)??bt(e):Array.isArray(e)?`[${e.map(n=>me(n,t)).join(", ")}]`:`[${Object.entries(e).map(([n,r])=>`${me(n)} => ${me(r,t)}`).join(", ")}]`}const Sa=String.raw`<?php
// Generated by the BuilderForce WebContainers PHP runtime (composer install).
require_once __DIR__ . '/composer/ClassLoader.php';
require_once __DIR__ . '/composer/InstalledVersions.php';
return \Composer\Autoload\ClassLoader::bfwcBoot(require __DIR__ . '/composer/autoload_bfwc.php');
`,Ta=String.raw`<?php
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
`,Pa=String.raw`<?php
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
`,Oa=/^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_\x80-￿][A-Za-z0-9_\x80-￿]*)/gm,Aa=/^\s*namespace\s+([A-Za-z_\\][A-Za-z0-9_\\]*)\s*[;{]/m;function Ra(e){const t=e.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*(\/\/|#).*$/gm,""),n=Aa.exec(t)?.[1];return[...t.matchAll(Oa)].map(r=>n?`${n}\\${r[2]}`:r[2])}function rt(e,t,n,r,i){if(!i)return;const s=a=>q(n,r,a);for(const[a,c]of Object.entries(i["psr-4"]??{}))(e.psr4[a]??=[]).push(...[c].flat().map(s));for(const[a,c]of Object.entries(i["psr-0"]??{}))(e.psr0[a]??=[]).push(...[c].flat().map(s));for(const a of i.files??[])e.files.push(s(a));const o=(i["exclude-from-classmap"]??[]).map(s);for(const a of i.classmap??[]){const c=s(a),l=t.isDir(c)?t.list(c).filter(d=>/\.(php|inc|hh)$/.test(d)):[c];for(const d of l)if(!o.some(u=>d.startsWith(u)))for(const u of Ra(t.read(d)??""))e.classmap[u]??=d}}const Na=e=>t=>t===e||t.startsWith(`${e}/`)?`$baseDir . ${me(t.slice(e.length))}`:void 0;function Ca(e){const t=new Map(e.map(s=>[s.name.toLowerCase(),s])),n=new Set,r=[],i=(s,o)=>{const a=s.name.toLowerCase();if(!(n.has(a)||o.has(a))){o.add(a);for(const c of Object.keys(s.require??{}).sort()){const l=t.get(c.toLowerCase());l&&i(l,o)}o.delete(a),n.add(a),r.push(s)}};for(const s of[...e].sort((o,a)=>o.name.localeCompare(a.name)))i(s,new Set);return r}function wn(e,t,n,r,i){const s={psr4:{},psr0:{},classmap:{},files:[]};rt(s,e,t,"",n.autoload),i.dev&&rt(s,e,t,"",n["autoload-dev"]);const o=s.files.splice(0);for(const u of Ca(r))rt(s,e,t,`vendor/${u.name}`,u.autoload);s.files.push(...o);const a=q(t,"vendor"),c=Na(t);e.write(q(a,"autoload.php"),Sa),e.write(q(a,"composer/ClassLoader.php"),Ta),e.write(q(a,"composer/InstalledVersions.php"),Pa),e.write(q(a,"composer/autoload_bfwc.php"),`<?php
// Generated by the BuilderForce WebContainers PHP runtime.
$baseDir = dirname(__DIR__, 2);
return ${me(s,c)};
`),e.write(q(a,"composer/installed.json"),`${JSON.stringify({packages:r,dev:i.dev,"dev-package-names":[...i.devPackages]},null,4)}
`);const l=Object.fromEntries(r.map(u=>[u.name,{pretty_version:u.version,version:u.version_normalized??u.version,reference:u.dist?.reference??u.source?.reference??null,type:u.type??"library",install_path:q(a,u.name),aliases:[],dev_requirement:i.devPackages.has(u.name)}])),d={name:n.name??"__root__",pretty_version:n.version??"dev-main",version:n.version??"dev-main",reference:null,type:"project",install_path:t,aliases:[],dev:i.dev};e.write(q(a,"composer/installed.php"),`<?php
$baseDir = dirname(__DIR__, 2);
return ${me({root:d,versions:{...l,[d.name]:{...d,dev_requirement:!1}}},c)};
`)}const xa=/^[a-z0-9](?:[_.-]?[a-z0-9]+)*\/[a-z0-9](?:(?:[_.]?|-{0,2})[a-z0-9]+)*$/;class Ut extends Error{}const gr=e=>xa.test(e)&&!yr(e),yr=e=>e.split("/").some(t=>t==="."||t===".."||t===""),Bt=(e,t)=>new Ut(`Invalid package name "${e}" in ${t}: Composer names are vendor/package, lower-case letters, digits and [_.-] separators.`);function ye(e,t){const n=e.toLowerCase();if(He(n)||gr(n))return n;throw Bt(e,t)}function wt(e,t){const n=typeof e=="string"?e.toLowerCase():"";if(gr(n))return n;throw Bt(String(e),t)}function st(e,t){return q(e,"vendor",wt(t,"a vendor path"))}function Ia(e){if(yr(e))throw Bt(e,"a repository URL");return e.split("/").map(encodeURIComponent).join("/")}function Da(e){const n=(Array.isArray(e.repositories)?e.repositories:Object.entries(e.repositories??{}).map(([r,i])=>i===!1?{type:`${r}: false`}:i)).map(r=>r).filter(r=>!(r?.type==="composer"&&typeof r.url=="string"&&/^https:\/\/(repo\.)?packagist\.org\/?$/.test(r.url))).map(r=>typeof r?.type=="string"?r.type:"unknown");if(n.length)return`composer.json declares repositories of type ${[...new Set(n)].join(", ")}, which the PHP runtime does not support (it installs from Packagist, or the host's php.composer.repositoryUrl, only).`}function _n(e){const t=[];for(const n of e){const r=/^([^:=\s]+)[:=](.+)$/.exec(n);r?t.push({name:ye(r[1],"composer require"),constraint:r[2]}):!n.includes("/")&&t.length&&t[t.length-1].constraint===void 0?t[t.length-1].constraint=n:t.push({name:ye(n,"composer require")})}return t}function La(e,t){const n=new Map;for(const s of t.values())for(const o of[...Object.keys(s.replace??{}),...Object.keys(s.provide??{})])n.set(o.toLowerCase(),s.name);const r=new Set,i=Object.keys(e.require??{}).map(s=>s.toLowerCase());for(;i.length;){const s=i.shift(),o=t.get(s)??t.get(n.get(s)??"");!o||r.has(o.name)||(r.add(o.name),i.push(...Object.keys(o.require??{}).map(a=>a.toLowerCase())))}return r}function qa(e,t){return`${JSON.stringify({_readme:["This file locks the dependencies of your project to a known state","Written by the BuilderForce WebContainers PHP runtime"],...e,aliases:[],"minimum-stability":t.minimumStability,"stability-flags":{},"prefer-stable":t.preferStable,"prefer-lowest":!1,platform:{},"platform-dev":{},"plugin-api-version":"2.6.0"},null,4)}
`}class le extends Error{}const _t=e=>Ot(e.version_normalized??e.version),vn=e=>Object.entries(e.require??{}).map(([t,n])=>({name:ye(t,`${e.name}'s require`),constraint:n,from:e.name})),En=e=>[...Object.keys(e.replace??{}),...Object.keys(e.provide??{})].map(t=>t.toLowerCase());function kn(e,t,n){return br(e,t,n)[0]}function br(e,t,n,r){const i=t.reduce((c,l)=>l.stability&&Qt({stability:c},l.stability)?l.stability:c,n.minimumStability),s=e.map(c=>({pkg:c,version:_t(c)})).filter(c=>!!c.version&&Qt(c.version,i)&&t.every(l=>l.test(c.version))).sort((c,l)=>us(l.version,c.version)),o=n.preferStable?[...s.filter(c=>c.version.stability==="stable"),...s.filter(c=>c.version.stability!=="stable")]:s,a=r===void 0?-1:o.findIndex(c=>c.pkg.version===r);return a>0&&o.unshift(...o.splice(a,1)),o.map(c=>c.pkg)}function Sn(e,t){return t.map(n=>{const r=Gn(n.constraint);if(!r)throw new le(`Cannot read the version constraint "${n.constraint}" on ${e} (required by ${n.from}).`);return r})}async function Ma(e,t,n,r={}){const i=new Set(En(r)),s={steps:n.maxSteps??2e4};let o="",a=-1;const c=(p,h)=>{p>=a&&(o=h,a=p)},l=new Map,d=async p=>(l.has(p)||l.set(p,await t.versions(p)),l.get(p)),u=p=>{const h=[{from:"root",conflict:r.conflict},...[...p.values()].map(m=>({from:m.name,conflict:m.conflict}))];for(const{from:m,conflict:w}of h)for(const[_,S]of Object.entries(w??{})){const T=_.toLowerCase(),E=Gn(S),v=p.get(T),I=v&&_t(v);if(I&&E?.test(I))return`${m} conflicts with ${v.name} ${S}`;for(const M of p.values()){const U={...M.provide,...M.replace},j=Object.entries(U).find(([b])=>b.toLowerCase()===T)?.[1];if(j===void 0)continue;const k=Ot(j==="self.version"?M.version_normalized??M.version:j.replace(/^[=\s]+/,""));if(k&&E?.test(k))return`${m} conflicts with ${T} ${S} (${M.name} ${j==="self.version"?"replaces/provides it":`provides ${j}`})`}}},f=async p=>{if(--s.steps<0)throw new le("Dependency resolution took too long; pin the conflicting packages in composer.json.");const h=new Map;for(const v of[...e,...[...p.values()].flatMap(vn)])He(v.name)||h.set(v.name,[...h.get(v.name)??[],v]);const m=new Set([...i,...[...p.values()].flatMap(En)]);for(const[v,I]of p){const M=h.get(v)??[],U=_t(I),j=Sn(v,M),k=M.find((b,P)=>!j[P].test(U));if(k){c(p.size,`${v} ${I.version} was chosen, but ${k.from} requires ${v} ${k.constraint}.`);return}}const w=u(p);if(w){c(p.size,`${w}.`);return}const _=[...h.keys()].filter(v=>!p.has(v)&&!m.has(v));let S;for(const v of _)if(await d(v)){S=v;break}if(S===void 0){if(!_.length)return p;const v=_[0];c(p.size,`Package ${v} (required by ${h.get(v).map(I=>I.from).join(", ")}) was not found in the repository, and no chosen package provides or replaces it.`);return}const T=h.get(S),E=br(await d(S),Sn(S,T),n,n.preferred?.get(S));if(!E.length){c(p.size,`No version of ${S} satisfies ${T.map(v=>`${v.constraint} (required by ${v.from})`).join(" and ")} at minimum-stability ${n.minimumStability}.`);return}for(const v of E){const I=n.platform&&Object.entries(v.require??{}).map(([U,j])=>He(U.toLowerCase())?Wn(U,j,n.platform):void 0).find(Boolean);if(I){c(p.size,`${v.name} ${v.version} is declined: ${I}`);continue}try{vn(v)}catch(U){if(!(U instanceof Ut))throw U;c(p.size,`${v.name} ${v.version} is skipped: ${U.message}`);continue}const M=await f(new Map([...p,[S,v]]));if(M)return M}},$=await f(new Map);if(!$)throw new le(o||"No installable set of packages satisfies composer.json.");return{packages:$}}function ja(e,t){return[...Object.entries(e.require??{}),...t?[]:Object.entries(e["require-dev"]??{})].map(([r,i])=>({name:r.toLowerCase(),constraint:i,from:"root"}))}class fe extends Error{}const Ua=["pre-install-cmd","post-install-cmd","pre-update-cmd","post-update-cmd","post-autoload-dump","post-root-package-install","post-create-project-cmd"],Le=(e,t)=>{try{return JSON.parse(e)}catch(n){throw new fe(`${t} does not contain valid JSON: ${n instanceof Error?n.message:String(n)}`)}};function it(e,t,n,r){return[...Object.entries({...e.require,...n?e["require-dev"]:{}}).map(([o,a])=>({name:o,constraint:a,from:"your project"})),...t.flatMap(o=>Object.entries(o.require??{}).map(([a,c])=>({name:a,constraint:c,from:o.name})))].flatMap(({name:o,constraint:a,from:c})=>{const l=He(o.toLowerCase())?Wn(o,a,r):void 0;return l?[`${c} requires ${o} ${a}: ${l}`]:[]})}async function Ba(e,t){const{files:n,projectDir:r}=t,i=q(r,"composer.json"),s=q(r,"composer.lock"),o=q(r,"vendor/composer/installed.json"),a=n.read(i),c=n.read(s),l=!e.noDev;try{if(a===void 0&&e.command!=="require")throw new fe(`Composer could not find a composer.json file in ${r}`);const d=Le(a??"{}",i),u=Da(d);if(u)throw new fe(u);for(const k of["require","require-dev","replace","provide","conflict"])for(const b of Object.keys(d[k]??{}))ye(b,`composer.json ${k}`);const $=(()=>{const k=n.read(o);if(k===void 0)return{packages:[],devNames:[]};const b=Le(k,o);for(const P of b.packages??[])wt(P.name,o);return{packages:b.packages??[],devNames:b["dev-package-names"]??[]}})();if(e.command==="dump-autoload"){const{packages:k,devNames:b}=$,P=new Set(b);return wn(n,r,d,l?k:k.filter(R=>!P.has(R.name)),{dev:l,devPackages:l?P:new Set}),t.out(`Generating autoload files
Generated autoload files
`),0}const p={minimumStability:fs(d["minimum-stability"]),preferStable:!!d["prefer-stable"]};if(e.command==="require"){const k=e.dev?"require-dev":"require";for(const{name:b,constraint:P}of _n(e.packages)){let R=P;if(!R){const D=await t.source.versions(b),K=D?.filter(F=>e.ignorePlatformReqs||!it({},[F],!1,t.platform).length),g=K&&kn(K,[],p),O=!g&&D&&kn(D,[],p);if(O)throw new le(`${O.name} ${O.version} is declined: ${it({},[O],!1,t.platform).join("; ")}`);const x=g&&Ot(g.version_normalized??g.version);if(!x||x.branch)throw new le(`Could not find a stable version of package ${b}.`);R=`^${x.parts[0]}.${x.parts[1]}`}d[k]={...d[k],[b]:R},t.err(`./composer.json has been updated (${b}: ${R})
`)}}const h=`${JSON.stringify(d,null,4)}
`;let m=e.command==="install"&&c!==void 0?Le(c,s):void 0,w=!1;if(m){t.err("Installing dependencies from lock file"+(l?" (including require-dev)":"")+`
`);for(const k of[...m.packages??[],...m["packages-dev"]??[]])wt(k.name,s);m["content-hash"]&&m["content-hash"]!==await t.contentHash(a??h)&&t.err("Warning: The lock file is not up to date with the latest changes in composer.json. Run `composer update`.\n")}else{t.err(e.command==="install"?`No composer.lock file present. Updating dependencies to latest instead of installing from lock file.
`:`Updating dependencies
`);const k=e.command==="require"?_n(e.packages).map(g=>g.name):e.packages.map(g=>ye(g,"composer update")),b=k.length&&c!==void 0?Le(c,s):void 0,P=new Map([...b?.packages??[],...b?.["packages-dev"]??[]].filter(g=>!k.includes(g.name)).map(g=>[g.name,g.version])),R=await Ma(ja(d,!1),t.source,{...p,preferred:P,platform:e.ignorePlatformReqs?void 0:t.platform},d);for(const g of R.packages.values())t.err(`  - Locking ${g.name} (${g.version})
`);const D=La(d,R.packages),K=[...R.packages.values()].sort((g,O)=>g.name.localeCompare(O.name));m={"content-hash":await t.contentHash(h),packages:K.filter(g=>D.has(g.name)),"packages-dev":K.filter(g=>!D.has(g.name))},w=!0}const _=[...m.packages??[],...l?m["packages-dev"]??[]:[]],S=new Set(l?(m["packages-dev"]??[]).map(k=>k.name):[]),T=e.ignorePlatformReqs?[]:it(d,_,l,t.platform);if(T.length)throw new fe(`Your requirements could not be resolved to an installable set of packages.
${T.map(k=>`  - Declined: ${k}`).join(`
`)}`);e.command==="require"&&n.write(i,h),w&&(n.write(s,qa(m,p)),t.err(`Writing lock file
`));const E=new Map($.packages.map(k=>[k.name,k])),v=(k,b)=>!!k&&k.version===b.version&&(k.dist?.reference??null)===(b.dist?.reference??null)&&n.isDir(st(r,b.name)),I=_.filter(k=>!v(E.get(k.name),k)),M=[...E.keys()].filter(k=>!_.some(b=>b.name===k));t.err(`Package operations: ${I.length} install${I.length===1?"":"s"}, 0 updates, ${M.length} removal${M.length===1?"":"s"}
`);const U=[];for(const k of I){t.err(`  - Downloading ${k.name} (${k.version})
`);const b=await t.source.files(k);for(const P of b.keys())if(P.split("/").some(R=>R===".."||R==="."||R===""))throw new fe(`${k.name} ${k.version} holds a file outside its directory ("${P}").`);U.push([k,b])}for(const k of M)n.remove(st(r,k)),t.err(`  - Removing ${k}
`);for(const[k,b]of U){const P=st(r,k.name);t.err(`  - Installing ${k.name} (${k.version})
`),n.remove(P);for(const[R,D]of b)n.write(q(P,R),D);k.type==="composer-plugin"&&t.err(`    ${k.name} is a Composer plugin; plugins do not run in the PHP runtime.
`)}!I.length&&!M.length&&t.err(`Nothing to install, update or remove
`),t.err(`Generating autoload files
`),wn(n,r,d,_,{dev:l,devPackages:S});const j=Ua.filter(k=>d.scripts?.[k]!==void 0);return j.length&&t.err(`Composer scripts do not run in the PHP runtime (${j.join(", ")}); run their commands yourself if needed.
`),0}catch(d){(e.command==="require"||e.command==="update")&&(a===void 0?n.remove(i):n.read(i)!==a&&n.write(i,a),c===void 0?n.remove(s):n.read(s)!==c&&n.write(s,c));const u=d instanceof le||d instanceof fe||d instanceof Ut,f=d instanceof le?`Your requirements could not be resolved to an installable set of packages.
  `:"";return t.err(`${f}${d instanceof Error?d.message:String(d)}
`),u?2:1}}const Fa="https://packagist.org/packages/{name}.json",Wa="https://cdn.jsdelivr.net/gh/",Ga="https://data.jsdelivr.com/v1/packages/gh/",Ha={timeoutMs:6e4,attempts:3,backoffMs:[500,2e3]},Va=new Set([408,425,429,500,502,503,504]),za=1e4;function Ka(e){const t=[];let n={};for(const r of e){const i={...n};for(const[s,o]of Object.entries(r))o==="__unset"?delete i[s]:i[s]=o;t.push(i),n=i}return t}function Qa(e,t){const n=t;if(n.package?.versions)return Object.values(n.package.versions).map(i=>({...i,name:e}));const r=n.packages?.[e];if(Array.isArray(r))return(n.minified?Ka(r):r).map(i=>({...i,name:e}));if(r)return Object.values(r).map(i=>({...i,name:e}))}function Tn(e){const t=e&&/^https:\/\/(?:api\.)?github\.com\/(?:repos\/)?([^/]+)\/([^/]+?)(?:\.git)?(?:\/|$)/.exec(e);return t?{owner:t[1],repo:t[2]}:void 0}const pe={maxEntries:5e4,maxTotalBytes:256*1024*1024,maxEntryBytes:64*1024*1024},vt=128*1024*1024;class J extends Error{}function Ya(e){const t=new zn;try{qs(t,e,"/",pe)}catch(o){throw o instanceof Ms?new J(o.message):o}const n=t.list(),r=new Set(n.map(o=>o.split("/")[1])),i=r.size===1&&n.every(o=>o.split("/").length>2)?`/${[...r][0]}/`:"/",s=new Map;for(const o of n){const a=t.readFile(o);s.set(o.slice(i.length),typeof a=="string"?new TextEncoder().encode(a):a??new Uint8Array)}return s}const Ja=e=>e instanceof DOMException&&(e.name==="TimeoutError"||e.name==="AbortError");function Xa(e,t,n){const r=Number.parseInt(n?.headers.get("retry-after")??"",10);return r>=0?Math.min(r*1e3,za):e.backoffMs[t]??e.backoffMs.at(-1)??0}function Za(e,t){return async(n,r)=>{for(let i=0;;i++){const s=i+1>=t.attempts;let o;try{if(o=await e(n,{...r,signal:AbortSignal.timeout(t.timeoutMs)}),s||!Va.has(o.status))return o;await o.body?.cancel()}catch(a){if(!Ja(a))throw a;if(s)throw new Error(`GET ${String(n)}: no answer within ${t.timeoutMs} ms after ${t.attempts} attempts`,{cause:a})}await new Promise(a=>setTimeout(a,Xa(t,i,o)))}}}async function Et(e,t){const n=await e(t);if(!n.ok)throw new Error(`GET ${t}: ${n.status} ${n.statusText}`);return n}async function Qe(e,t,n){const r=Number(e.headers.get("content-length"));if(r>t)throw new J(`${n} is ${r} bytes, over the ${t}-byte limit.`);if(!e.body)return new Uint8Array(await e.arrayBuffer());const i=e.body.getReader(),s=[];let o=0;for(;;){const{value:l,done:d}=await i.read();if(d)break;if(o+=l.byteLength,o>t)throw await i.cancel(),new J(`${n} exceeds the ${t}-byte limit.`);s.push(l)}const a=new Uint8Array(o);let c=0;for(const l of s)a.set(l,c),c+=l.byteLength;return a}async function ec(e,t,n){if(!t)return;const i=[...new Uint8Array(await crypto.subtle.digest("SHA-1",e))].map(s=>s.toString(16).padStart(2,"0")).join("");if(i!==t.toLowerCase())throw new J(`${n}: checksum mismatch (sha1 ${i}, metadata says ${t}).`)}function tc(e,t){let n;try{n=new URL(e)}catch{throw new J(`${t}: dist URL "${e}" is not an absolute URL.`)}const r=n.hostname==="localhost"||n.hostname==="[::1]"||/^127\./.test(n.hostname);if(n.protocol!=="https:"&&!(n.protocol==="http:"&&r))throw new J(`${t}: dist URL "${e}" is not https.`)}const nc=/^[A-Za-z0-9._-]+$/;async function rc(e,t,n,r){if(![t,n,r].every(c=>nc.test(c)))throw new J(`Refusing GitHub source ${t}/${n}@${r}: not a plain repository and commit.`);const s=(JSON.parse(new TextDecoder().decode(await Qe(await Et(e,`${Ga}${t}/${n}@${r}?structure=flat`),vt,"The jsDelivr listing"))).files??[]).map(c=>c.name);if(s.length>pe.maxEntries)throw new J(`${t}/${n} has ${s.length} files, over the ${pe.maxEntries}-entry limit.`);for(const c of s)if(!c.startsWith("/")||c.split("/").some(l=>l===".."||l==="."))throw new J(`Refusing file "${c}" in ${t}/${n}.`);const o=new Map;let a=0;for(let c=0;c<s.length;c+=8)await Promise.all(s.slice(c,c+8).map(async l=>{const d=await Qe(await Et(e,`${Wa}${t}/${n}@${r}${l.split("/").map(encodeURIComponent).join("/")}`),pe.maxEntryBytes,l);if(a+=d.byteLength,a>pe.maxTotalBytes)throw new J(`${t}/${n} exceeds the ${pe.maxTotalBytes}-byte limit.`);o.set(l.slice(1),d)}));return o}function sc(e={}){const t=Za(e.fetch??((i,s)=>fetch(i,s)),e.fetchPolicy??Ha),n=e.repositoryUrl??Fa,r=new Map;return{versions(i){let s;try{s=ye(i,"a package request")}catch(a){return Promise.reject(a)}let o=r.get(s);return o||(o=(async()=>{const a=await t(n.replace("{name}",Ia(s)));if(a.status!==404){if(!a.ok)throw new Error(`Package metadata for ${s}: ${a.status} ${a.statusText}`);return Qa(s,JSON.parse(new TextDecoder().decode(await Qe(a,vt,`Package metadata for ${s}`))))}})(),r.set(s,o),o.catch(()=>r.delete(s))),o},async files(i){const s=i.dist,o=Tn(s?.url)??Tn(i.source?.url??void 0),a=s?.reference??i.source?.reference,c=`${i.name} ${i.version}`;if(s?.url&&(s.type??"zip")==="zip"){tc(s.url,c);const l=e.distProxy?`${e.distProxy}${encodeURIComponent(s.url)}`:s.url;let d;try{d=await Et(t,l)}catch(u){if(!o||!a||e.distProxy)throw u}if(d){const u=await Qe(d,vt,c);return await ec(u,s.shasum,c),Ya(u)}}if(o&&a)return rc(t,o.owner,o.repo,a);throw new Error(`${c} has no zip dist or GitHub source the PHP runtime can fetch.`)}}}const wr=e=>e instanceof ArrayBuffer?new Uint8Array(e):new Uint8Array(e.buffer,e.byteOffset,e.byteLength);function ic(e){const t=e.getReader();return new ReadableStream({async pull(n){const{value:r,done:i}=await t.read();if(i)return n.close();const s=wr(r);s.byteLength&&n.enqueue(s.slice())},cancel:n=>t.cancel(n)})}async function _r(e,t){const n=e.getReader();for(;;){const{value:r,done:i}=await n.read();if(i)return;const s=wr(r);s.byteLength&&t(s.slice())}}async function vr(e,t){const n=new TextDecoder;await _r(e,i=>{const s=n.decode(i,{stream:!0});s&&t(s)});const r=n.decode();r&&t(r)}const qe="/bfwc/php-server-front.php",Er="x-bfwc-router-declined";function oc(e){return["<?php",...Object.entries(e).map(([n,r])=>`ini_set(${bt(n)}, ${bt(r)});`),"if (($_SERVER['HTTPS'] ?? '') === 'off') unset($_SERVER['HTTPS']);","if ((require $_SERVER['SCRIPT_FILENAME']) === false && !headers_sent()) header('X-Bfwc-Router-Declined: 1');",""].join(`
`)}const ac=e=>/\.[^/]+$/.test(e);function cc(e,t,n){const r=Pt(e),i=c=>c==="/"?t:q(t,c),s=(c,l,d)=>c.endsWith(".php")?{kind:"script",file:c,scriptName:l,pathInfo:d}:{kind:"file",file:c},o=c=>["index.php","index.html"].map(l=>({url:q(c,l),file:q(i(c),l)})).find(({file:l})=>n.isFile(l));if(n.isFile(i(r)))return s(i(r),r);if(n.isDir(i(r))){const c=o(r);if(c)return s(c.file,c.url)}const a=r.split("/").filter(Boolean);for(let c=a.length-1;c>0;c--){const l=`/${a.slice(0,c).join("/")}`;if(l.endsWith(".php")&&n.isFile(i(l)))return s(i(l),l,`/${a.slice(c).join("/")}`)}if(ac(r))return{kind:"missing"};for(let c=a.length;c>=0;c--){const l=`/${a.slice(0,c).join("/")}`;if(!n.isDir(i(l)))continue;const d=o(l);if(d)return s(d.file,d.url,r===l?void 0:r.slice(l==="/"?0:l.length)||void 0)}return{kind:"missing"}}const Pn=e=>({status:404,headers:{"content-type":"text/html; charset=UTF-8"},body:$e(new TextEncoder().encode(`<!doctype html><html><head><title>404 Not Found</title></head><body><h1>Not Found</h1><p>The requested resource <code>${e.replace(/[<>&"]/g,"")}</code> was not found on this server.</p></body></html>`))});function lc(e){const t={};for(const[n,r]of Object.entries(e)){const i=n.toLowerCase();i===Er||!r.length||(t[i]=r.length===1?r[0]:[...r])}return t}async function dc(e,t){const{php:n,files:r,docroot:i,router:s}=t;r.mkdirTree(qe.slice(0,qe.lastIndexOf("/"))),r.write(qe,oc(e.ini)),n.chdir(i);const o=e.host.replace(/^\[|\]$/g,""),a=`${o.includes(":")?`[${o}]`:o}:${e.port}`,c=async(u,f)=>{const $=u.url.includes("?")?u.url.slice(u.url.indexOf("?")+1):"",p={DOCUMENT_ROOT:i,SCRIPT_FILENAME:f.file,SCRIPT_NAME:f.scriptName,PHP_SELF:f.scriptName+(f.pathInfo??""),SERVER_NAME:o,SERVER_PORT:String(e.port),SERVER_PROTOCOL:"HTTP/1.1",SERVER_SOFTWARE:`PHP ${t.phpVersion} Development Server (php-wasm, BuilderForce WebContainers)`,REMOTE_ADDR:"127.0.0.1",QUERY_STRING:$};return f.pathInfo&&(p.PATH_INFO=f.pathInfo),n.runStream({scriptPath:qe,relativeUri:u.url,method:u.method.toUpperCase(),headers:{host:a,...u.headers},protocol:"http",body:u.body??void 0,env:t.env,$_SERVER:p})},l=async(u,f,$)=>{if($.kind==="missing")return Pn(f);if($.kind==="file")return{status:200,headers:{"content-type":Is(ps($.file))},body:$e(r.read($.file))};const p=await c(u,$);vr(p.stderr,t.log).catch(()=>{});const[h,m]=await Promise.all([p.httpStatusCode,p.headers]);return m[Er]?.length?(p.stdout.cancel(),"declined"):{status:h,headers:lc(m),body:ic(p.stdout)}};return{spec:e,handle:async u=>{const f=u.url.split("?")[0].split("#")[0];let $;try{$=decodeURIComponent(f)||"/"}catch{return tn(400,"Bad Request")}try{let p=s?await l(u,$,{kind:"script",file:s,scriptName:s.startsWith(`${i}/`)?s.slice(i.length):`/${s.split("/").pop()}`}):"declined";return p==="declined"&&(p=await l(u,$,cc($,i,r)),p==="declined"&&(p=Pn($))),t.log(`[${p.status}]: ${u.method.toUpperCase()} ${u.url}
`),p}catch(p){const h=p instanceof Error?p.message:String(p);return t.log(`[500]: ${u.method.toUpperCase()} ${u.url} - ${h}
`),tn(500,`PHP failed to handle the request: ${h}`)}}}}const Te=Ae;function uc(e){const t=r=>Dt(e,r).flatMap(i=>Te(e,q(r,i))?t(q(r,i)):[q(r,i)]);return{read:r=>ke(e,r)?new TextDecoder().decode(e.readFile(r)):void 0,write(r,i){e.mkdirTree(ee(r)),e.writeFile(r,i)},isDir:r=>Te(e,r),list:r=>Te(e,r)?t(r):[],remove:r=>Se(e,r)}}async function kr(e,t){const n=await e.php.run({code:t});if(n.exitCode!==0)throw new Error(`PHP failed: ${n.errors||n.text}`);return n.text}const fc=e=>`<?php
$c = json_decode(base64_decode('${Tt(new TextEncoder().encode(e))}'), true) ?: [];
$keys = ['name', 'version', 'require', 'require-dev', 'conflict', 'replace', 'provide', 'minimum-stability', 'prefer-stable', 'repositories', 'extra'];
$r = array_intersect_key($c, array_flip($keys));
if (isset($c['config']['platform'])) { $r['config']['platform'] = $c['config']['platform']; }
ksort($r);
echo md5(json_encode($r));`;async function Sr(e,t){const[n,r]=JSON.parse(await kr(e,'<?php echo json_encode([PHP_VERSION, array_map("strtolower", get_loaded_extensions())]);')),i={phpVersion:n,extensions:new Set(r)};return t.platformKnown?.(i),i}async function pc(e,t,n){const r=await Sr(e,n),i=t.workingDir?B(n.cwd,t.workingDir):n.cwd;return Ba(t,{files:uc(e.module.FS),source:sc({...n.composer,fetch:n.fetch}),platform:r,projectDir:i,contentHash:s=>kr(e,fc(s)),out:s=>n.io.stdout(s),err:s=>n.io.stderr(s)})}async function hc(e,t,n){const{php:r,module:i}=e;if(t.kind==="composer")return{kind:"exited",code:await pc(e,t,n)};if(t.kind==="serve"){await r.setSapiName("cli-server");const o=(await Sr(e,n)).phpVersion,a=t.server.docroot?B(n.cwd,t.server.docroot):n.cwd;if(!Te(i.FS,a))return n.io.stderr(`Directory ${t.server.docroot} does not exist.
`),{kind:"exited",code:1};const c=t.server.routerIfPresent?B(n.cwd,t.server.routerIfPresent):void 0,l=t.server.router?B(n.cwd,t.server.router):c&&ke(i.FS,c)?c:void 0;if(l&&!ke(i.FS,l))return n.io.stderr(`Could not open input file: ${t.server.router}
`),{kind:"exited",code:1};const d=await dc(t.server,{php:r,files:{isFile:u=>ke(i.FS,u),isDir:u=>Te(i.FS,u),read:u=>i.FS.readFile(u),write:(u,f)=>i.FS.writeFile(u,f),mkdirTree:u=>i.FS.mkdirTree(u)},docroot:a,router:l,env:{...n.env},log:u=>n.io.stderr(u),phpVersion:o});return{kind:"serving",server:{port:d.spec.port,handle:d.handle,close:async()=>{}},banner:`[${new Date().toUTCString()}] PHP ${o} Development Server (http://${t.server.host}:${t.server.port}) started (request-driven)
`}}const s=await r.cli(["php",...t.argv],{env:{...n.env}});return await Promise.all([_r(s.stdout,o=>n.io.stdout(o)),vr(s.stderr,o=>n.io.stderr(o))]),{kind:"exited",code:await s.exitCode}}const $c=String.raw`<?php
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
`,mc=String.raw`<?php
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
`,gc=String.raw`<?php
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
`,yc=String.raw`<?php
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
`,bc=String.raw`<?php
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
`,wc=String.raw`<?php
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
`,_c=String.raw`<?php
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
`,vc=String.raw`<?php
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
`,Pe="/bfwc",ot="/internal/shared/auto_prepend_file.php",Ec=`<?php
spl_autoload_register(static function (string $class): void {
    // Class names are case-insensitive: keys are lower-case, and so is the lookup (PDOPgsql finds pdopgsql).
    static $files = ['bfwc\\pgsql\\wire' => 'wire.php', 'bfwc\\pgsql\\exception' => 'wire.php', 'bfwc\\pgsql\\pdo' => 'pdo.php', 'bfwc\\pgsql\\statement' => 'statement.php', 'bfwc\\pgsql\\rewriter' => 'rewriter.php', 'pdo\\pgsql' => 'pdo-pgsql.php', 'bfwc\\pgsql\\pg' => 'pg.php', 'pgsql\\connection' => 'pg.php', 'pgsql\\result' => 'pg.php'];
    $file = $files[strtolower($class)] ?? null;
    if ($file !== null) {
        require_once '${Pe}/pgsql/' . $file;
    }
});
require_once '${Pe}/pgsql/includes.php';
if (!function_exists('pg_connect')) {
    require_once '${Pe}/pgsql/functions.php';
}
\\Bfwc\\Pgsql\\Includes::register();
if (\\Bfwc\\Pgsql\\Includes::rewritesPrimary()) {
    require \\Bfwc\\Pgsql\\Includes::$primary;
    exit;
}
`,kc={"prepend.php":Ec,"pgsql/wire.php":vc,"pgsql/pdo.php":gc,"pgsql/statement.php":_c,"pgsql/includes.php":$c,"pgsql/rewriter.php":wc,"pgsql/functions.php":yc,"pgsql/pg.php":bc,"pgsql/pdo-pgsql.php":mc};function Sc(e){for(const[r,i]of Object.entries(kc)){const s=`${Pe}/${r}`;e.mkdirTree(s.slice(0,s.lastIndexOf("/"))),e.writeFile(s,i)}const t=`
require_once '${Pe}/prepend.php';
`,n=Ne(e,ot)?new TextDecoder().decode(e.readFile(ot)):`<?php
`;n.includes(t)||e.writeFile(ot,`${n.replace(/\?>\s*$/,"")}${t}`)}const Tc=e=>/^127\./.test(e)||e==="0.0.0.0"||e==="::1"||e==="localhost",Pc=/^bfwc-tcp:\/\/\[?([^\]]*)\]?:(\d+)$/,at=0,ct=1,On=2,we=3;function Oc(e){return class{url;CONNECTING=at;OPEN=ct;CLOSING=On;CLOSED=we;readyState=at;binaryType="arraybuffer";onopen=null;onmessage=null;onclose=null;onerror=null;listeners=new Map;channel;constructor(n){this.url=n;const r=Pc.exec(n),i=r?.[1]??"",s=Number(r?.[2]);if(!r||!Tc(i)){queueMicrotask(()=>this.fail());return}e(s).then(o=>{if(!o)return this.fail();if(this.readyState!==at)return o.close();this.channel=o,this.readyState=ct,o.onData(a=>this.emit("message",a)),o.onClose(()=>this.ended()),this.emit("open")},()=>this.fail())}send(n){if(this.readyState!==ct||!this.channel)return;const r=n instanceof ArrayBuffer?new Uint8Array(n):new Uint8Array(n.buffer,n.byteOffset,n.byteLength);this.channel.send(r.slice())}setSocketOpt(){}close(){this.readyState===On||this.readyState===we||(this.channel?.close(),this.ended())}on(n,r){return this.add(n,r,!1,!1)}once(n,r){return this.add(n,r,!0,!1)}addEventListener(n,r){this.add(n,r,!1,!0)}removeListener(n,r){return this.listeners.set(n,(this.listeners.get(n)??[]).filter(i=>i.listener!==r)),this}off(n,r){return this.removeListener(n,r)}removeEventListener(n,r){this.removeListener(n,r)}add(n,r,i,s){return this.listeners.set(n,[...this.listeners.get(n)??[],{listener:r,once:i,dom:s}]),this}emit(n,r){const i=this.listeners.get(n)??[];this.listeners.set(n,i.filter(c=>!c.once));const s=r?r.slice().buffer:void 0,o={type:n,target:this,data:s};for(const{listener:c,dom:l}of i)l?c(o):r?c(r,!0):c();const a={open:this.onopen,message:this.onmessage,close:this.onclose,error:this.onerror}[n];a?.(o)}ended(){this.readyState!==we&&(this.readyState=we,this.channel=void 0,queueMicrotask(()=>this.emit("close")))}fail(){this.readyState!==we&&(this.emit("error"),this.ended())}}}function Ac(e,t){const n=e.websocket??={};n.url=(i,s,o)=>`bfwc-tcp://${s.includes(":")?`[${s}]`:s}:${o}`,n.subprotocol="binary";const r=Oc(t);n.decorator=()=>r}const Rc=(e,t)=>`[${new Date().toUTCString()}] Failed to listen on ${e}:${t} (reason: Address already in use)
`;function od(e){const t=e.dial?void 0:Rt(e.post),n=e.dial??(i=>t.dial(i));let r="localhost";return Mt(e.post,i=>{async function s(a,c){const l=await e.loadPhp({baseUrl:a.php?.baseUrl,phpVersion:Yt(a.php?.phpVersion)});Ac(l.module,n),Sc(l.module.FS),Lt(c,l.module.FS);const d=mr(l.module.FS,u=>{i.exited||e.post({type:"fs",ops:u})});return i.mounted({apply:u=>d.quietly(()=>qt(l.module.FS,u)),flush:()=>d.flush()}),l.php.chdir(W(a.cwd)),l}async function o(a,c,l,d){const u=await s(a,l);return d.exited?{kind:"exited",code:0}:hc(u,c,{cwd:W(a.cwd),env:a.env,io:d.io,composer:a.php?.composer,fetch:e.fetch,platformKnown:f=>e.post({type:"php-platform",phpVersion:f.phpVersion,extensions:[...f.extensions]})})}return{addressInUse:a=>Rc(r,a),plan(a,c){const l=hs(a.command,a.args,$s(a.env,a.cwd,c));if(!l.ok)return{ok:!1,message:`${a.command}: ${l.reason}
`,code:1};try{Yt(a.php?.phpVersion)}catch(u){return{ok:!1,message:`${u.message}
`,code:1}}const d=ms(l.invocation,W);return d.kind==="serve"&&(r=d.server.host),{ok:!0,port:d.kind==="serve"?d.server.port:void 0,run:u=>o(a,d,u,i)}},receive:a=>!!t?.receive(a)}})}function Nc(e){return[...e.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(t=>t[1]??t[2]??t[3])}function Cc(e,t,n,r){if(n===null)return{ok:!0};const i=q(t,"Properties","launchSettings.json"),s=e(i);if(s===void 0)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: ${i} does not exist.`}:{ok:!0};let o;try{o=JSON.parse(s).profiles??{}}catch(u){return{ok:!1,reason:`A JSON parsing exception occurred in ${i}: ${u.message}`}}const a=n?Object.entries(o).find(([u])=>u===n):Object.entries(o).find(([,u])=>u.commandName==="Project");if(!a)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: it is not in ${i}.`}:{ok:!0};const[c,l]=a,d={};for(const[u,f]of Object.entries(l.environmentVariables??{}))d[u]=String(f);return l.applicationUrl&&r.ASPNETCORE_URLS===void 0&&d.ASPNETCORE_URLS===void 0&&(d.ASPNETCORE_URLS=l.applicationUrl),{ok:!0,profile:{name:c,env:d,args:l.commandLineArgs?Nc(l.commandLineArgs):[]}}}class G extends Error{name="DotnetBundleError"}const xc="/dotnet/refs",An="bfwc-dotnet-",Tr=e=>e.endsWith("/")?e:`${e}/`,Ic=e=>e instanceof Error?e.message:String(e);async function Ft(e){const t=new Uint8Array(await crypto.subtle.digest("SHA-256",e));return Array.from(t,n=>n.toString(16).padStart(2,"0")).join("")}function Dc(e){const t=e.Bfwc?.Host?.Exports;if(!t)throw new G("The .NET runtime bundle has no Bfwc.Host.Exports: it was not built from dotnet-host/.");return t}async function kt(e,t,n){try{return await e(t,n)}catch(r){throw new G(`The .NET runtime bundle could not be reached (${t}: ${Ic(r)}).`)}}async function Pr(e,t){const n=`${Tr(e)}manifest.json`,r=await kt(t,n);if(!r.ok)throw new G(`The .NET runtime bundle's manifest could not be loaded (${n}: HTTP ${r.status}).`);const i=await r.text();let s;try{s=JSON.parse(i)}catch{throw new G(`The .NET runtime bundle's manifest (${n}) is not JSON.`)}if(s?.format!==Jt.format)throw new G(`The .NET runtime bundle at ${e} is format ${String(s?.format)}; this runtime reads format ${Jt.format}. To get one this runtime reads, ${At}.`);return{manifest:s,text:i}}async function Lc(e,t=fetch){return(await Pr(e,t)).manifest}async function qc(e,t){const n=globalThis.caches;if(!n)return(s,o)=>kt(t,s,o);const r=`${An}${(await Ft(new TextEncoder().encode(e))).slice(0,32)}`;let i;try{i=await n.open(r);for(const s of await n.keys())s.startsWith(An)&&s!==r&&n.delete(s)}catch{i=void 0}return async(s,o)=>{const a=await i?.match(s).catch(()=>{});if(a)return a;const c=await kt(t,s,o);return c.ok&&i&&await i.put(s,c.clone()).catch(()=>{}),c}}async function Rn(e,t,n,r){const i=n.files?.[r];if(!i)throw new G(`The .NET runtime bundle's manifest has no hash for ${r}: to get a complete one, ${At}.`);const s=await e(new URL(r,t).href);if(!s.ok)throw new G(`${r} of the .NET runtime bundle could not be loaded (HTTP ${s.status}).`);const o=new Uint8Array(await s.arrayBuffer());if(await Ft(o)!==i)throw new G(`${r} of the .NET runtime bundle does not match its manifest's hash: refusing it.`);return o}async function Mc(e,t,n){const r=[];for(const i of n){const{offset:s,length:o}=i;if(!(Number.isSafeInteger(s)&&Number.isSafeInteger(o)&&s>=0&&o>=0&&s+o<=t.byteLength)||!/^[\w.-]+\.dll$/i.test(i.name))throw new G(`The "${e}" reference pack's entry ${JSON.stringify(i.name)} is out of bounds or misnamed: refusing it.`);const c=t.subarray(s,s+o);if(await Ft(c)!==i.sha256)throw new G(`${e}/${i.name} does not match its manifest's hash: refusing it.`);r.push({name:i.name,bytes:c})}return r}async function ad(e){const t=e.fetch??((p,h)=>fetch(p,h)),n=Tr(e.bundleUrl),{manifest:r,text:i}=await Pr(n,t),s=await qc(i,t);await Rn(s,n,r,r.entry);const o=e.importModule??(p=>import(p)),{dotnet:a}=await o(new URL(r.entry,n).href);let c=a.withEnvironmentVariables(e.env).withModuleConfig({onExit:p=>e.onExit?.(p)});globalThis.caches&&(c=c.withResourceLoader((p,h,m,w)=>p==="dotnetjs"?void 0:s(m,w?{integrity:w}:void 0)));const l=await c.create();l.setModuleImports("bfwc",e.imports);const d=Dc(await l.getAssemblyExports(r.assembly)),u=l.Module.FS,f=new Map;async function $(p){const h=f.get(p);if(h)return h;const m=r.references[p];if(!m)throw new G(`The .NET runtime bundle has no "${p}" reference assemblies.`);const w=await Mc(p,await Rn(s,n,r,m.pack),m.files),_=`${xc}/${p}`;u.mkdirTree(_);const S=new Map;for(const T of w){const E=`${_}/${T.name}`;u.writeFile(E,T.bytes),S.set(`${p}/${T.name}`,E)}return f.set(p,S),S}return{exports:d,FS:u,manifest:r,async mountReferences(p){const h=new Map;for(const m of new Set(p))for(const[w,_]of await $(m))h.set(w,_);return h}}}function jc(e){const t={};for(const[n,r]of Object.entries(JSON.parse(e)))t[n.toLowerCase()]=r.length===1?r[0]:r;return t}function Uc(e){let t;const n=new Set,r=new Map,i=new Map;let s=1,o=1;const a=l=>d=>new Promise((u,f)=>{if(!t)return f(new Error("The .NET runtime is not running."));const $=s++;r.set($,{resolve:u,reject:f}),t.Request($,l,d.method,d.url,JSON.stringify(d.headers),d.body??new Uint8Array(0))});return{imports:{stdout:l=>e.stdout(l),stderr:l=>e.stderr(l),listen(l){return e.taken.has(l)&&!n.has(l)?!1:(e.taken.add(l),n.add(l),e.post({type:"listen",port:l}),!0)},unlisten(l){n.delete(l)&&(e.taken.delete(l),e.post({type:"unlisten",port:l}))},respondHead(l,d,u){const f=r.get(l);if(!f)return;const $=new ReadableStream({start:p=>{f.body=p},cancel:()=>{r.delete(l),t?.CancelRequest(l)}});f.resolve({status:d,headers:jc(u),body:$})},respondChunk(l,d){r.get(l)?.body?.enqueue(d.slice())},respondEnd(l,d){const u=r.get(l);if(r.delete(l),!!u){if(!u.body)return u.reject(new Error(d??"The response ended before its head."));d?u.body.error(new Error(d)):u.body.close()}},async dial(l){const d=await e.dial(l);if(!d)return-1;const u=o++;return i.set(u,d),d.onData(f=>i.has(u)&&t?.TcpData(u,f)),d.onClose(()=>{i.delete(u)&&t?.TcpClosed(u)}),u},send(l,d){i.get(l)?.send(d.slice())},hangUp(l){const d=i.get(l);i.delete(l),d?.close()}},listening:n,handlerFor:l=>n.has(l)?a(l):void 0,attach(l){t=l},stop(){t?.Stop()},closeAll(){for(const l of r.values())l.body?l.body.error(new Error("The process exited.")):l.reject(new Error("The process exited."));r.clear();for(const l of i.values())l.close();i.clear()}}}const Bc={DOTNET_CLI_TELEMETRY_OPTOUT:"1",DOTNET_NOLOGO:"1",DOTNET_SKIP_FIRST_TIME_EXPERIENCE:"1"},Or=e=>e.outputInProject?W(e.outputPath):e.outputPath;function Fc(e,t){const n=`Microsoft.AspNetCore.App ${t.runtimeVersion} [browser]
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
`}}function lt(e,t){const n="configuration"in t?t.configuration:"Debug";if(t.kind==="run"&&t.file)return Xt(e.files,B(e.cwd,t.file),n);const r=ys(e.files,e.cwd,t.project,t.kind==="run"?"run":"build");return r.ok?Xt(e.files,r.path,n,t.kind==="build"?t.output:void 0):r}async function Wc(e,t){const{io:n}=t,r=s=>(n.stderr(`${s}
`),{kind:"done",code:1}),i={...Bc,...t.env};switch(e.kind){case"info":return n.stdout(Fc(e.what,await t.manifest())),{kind:"done",code:0};case"exec":return{kind:"runtime",work:{env:i,run:{assembly:W(B(t.cwd,e.assembly)),args:e.appArgs,cwd:W(t.cwd)}}};case"restore":case"clean":{const s=lt(t,e);if(!s.ok)return r(s.reason);if(e.kind==="clean"){const o=gs(s.plan);if(!o.ok)return r(o.reason);const a=o.paths.filter(c=>t.files.isFile(c));a.length&&t.sendOps(a.map(c=>({op:"remove",path:c}))),n.stdout(a.length?a.map(c=>`  Deleting file "${c}".
`).join(""):`  Nothing to clean in ${ee(s.plan.outputPath)}.
`)}else{for(const o of s.plan.notes)n.stdout(`  ${o}
`);n.stdout(`  Restore complete: ${s.plan.projectFile} uses ${s.plan.packages.length?"bundled packages only":"no NuGet packages"}.
`)}return{kind:"done",code:0}}case"build":{const s=lt(t,e);return s.ok?{kind:"runtime",work:{env:i,build:s.plan}}:r(s.reason)}case"run":{const s=lt(t,e);if(!s.ok)return r(s.reason);const o=s.plan;if(o.outputKind!=="exe")return r(`Unable to run your project.
Ensure you have a runnable project type and ensure '${o.projectFile}' supports running: its OutputType is Library.`);const a=o.fileBased?{ok:!0}:Cc(l=>t.files.readText(l),o.projectDir,e.launchProfile,i);if(!a.ok)return r(a.reason);const c=o.web?o.projectDir:t.cwd;return{kind:"runtime",work:{env:{...i,...a.profile?.env},build:e.noBuild?void 0:o,run:{assembly:Or(o),args:[...a.profile?.args??[],...e.appArgs],cwd:W(c)}}}}}}function Gc(e,t,n,r=!1){const i=new Set;for(const s of e.referenceGroups)for(const o of n.references[s]?.files??[])i.add(t.get(`${s}/${o.name}`));for(const s of e.packages)for(const o of n.packages[s]?.references??[])t.has(o)&&i.add(t.get(o));return JSON.stringify({projectFile:W(e.projectFile),projectDir:W(e.projectDir),assemblyName:e.assemblyName,outputKind:e.outputKind,outputPath:Or(e),sources:e.sources.map(W),globalUsings:e.globalUsings,references:[...i].filter(Boolean),nullable:e.nullable,allowUnsafe:e.allowUnsafe,langVersion:e.langVersion,fileBased:e.fileBased,defines:e.defines,optimize:e.optimize,warningsAsErrors:e.warningsAsErrors,noWarn:e.noWarn,quiet:r})}async function Hc(e,t,n){if(e.build){const r=e.build;for(const a of r.notes)n.stdout(`  ${a}
`);const i=[...r.referenceGroups,...r.packages.flatMap(a=>(t.manifest.packages[a]?.references??[]).map(c=>c.split("/")[0]))],s=await t.mountReferences(i),o=await t.exports.Build(Gc(r,s,t.manifest,!!e.run));if(o!==0)return e.run&&n.stderr(`
The build failed. Fix the build errors and run again.
`),o}return e.run?t.exports.Run(e.run.assembly,e.run.args,e.run.cwd):0}const Nn=`The .NET runtime bundle is not configured: the host must pass \`dotnet.bundleUrl\` (to get the bundle, ${At}).`,Vc=e=>`Unhandled exception. System.IO.IOException: Failed to bind to address http://localhost:${e}: address already in use.
`;function cd(e){const t=e.dial?void 0:Rt(e.post),n=e.dial??(r=>t.dial(r));return Mt(e.post,r=>{const i={stdout:c=>r.io.stdout(c),stderr:c=>r.io.stderr(c)},s=Uc({post:e.post,dial:n,taken:r.takenPorts,...i});async function o(c,l,d,u){const f=await e.loadDotnet({bundleUrl:c,env:l,imports:s.imports,onExit:p=>r.exit(p),fetch:e.fetch});Lt(u,f.FS);const $=mr(f.FS,p=>{r.exited||e.post({type:"fs",ops:p})});return r.mounted({apply:p=>$.quietly(()=>qt(f.FS,p)),flush(){try{f.exports.Flush()}catch{}$.flush()}}),f.exports.Init(),s.attach(f.exports),f.FS.mkdirTree(W(d)),f}const a=c=>{if(!(c instanceof G))throw c;return i.stderr(`${c.message}
`),1};return{addressInUse:Vc,receive:c=>!!t?.receive(c),plan(c){const l=bs(c.command,c.args);if(!l.ok)return{ok:!1,message:`${l.reason}
`,code:1};const d=c.dotnet?.bundleUrl;return{ok:!0,async run(u){try{const f=await Wc(l.invocation,{files:u,cwd:c.cwd,env:c.env,io:i,sendOps:p=>e.post({type:"fs",ops:p}),manifest:()=>d?Lc(d,e.fetch):Promise.reject(new G(Nn))});if(f.kind==="done")return{kind:"exited",code:f.code};if(!d)throw new G(Nn);const $=await o(d,f.work.env,c.cwd,u);return r.exited?{kind:"exited",code:1}:{kind:"running",ports:s,done:Hc(f.work,$,i).catch(a)}}catch(f){return{kind:"exited",code:a(f)}}}}}}})}function ue(e){return typeof e=="string"&&e.trim().length>0}function ge(e,t,n){return e===void 0?{}:C(e)?e:(n.push(y("invalid-value",t,{detail:"Expected an object keyed by id."})),{})}function X(e,t,n,r){e!==void 0&&!(typeof e=="string"&&t.includes(e))&&r.push(y("invalid-value",n,{value:String(e),detail:`Use one of: ${t.join(", ")}.`}))}function Z(e,t,n,r){e!==void 0&&typeof e!==t&&r.push(y("invalid-value",n,{value:String(e),detail:`Expected a ${t}.`}))}function ae(e,t,n){return e===void 0?[]:Array.isArray(e)&&e.every(r=>typeof r=="string")?e:(n.push(y("invalid-value",t,{detail:"Expected a list of strings."})),[])}function de(e,t,n,r){const i=e[t];if(i!=null&&i!=="")return i;r.push(y("missing-field",n,{value:t}))}function Ar(e,t,n){e!==void 0&&(typeof e!="string"||Kn(e)===void 0)&&n.push(y("invalid-duration",t,{value:String(e)}))}function Oe(e,t,n){for(const r of Object.keys(e))(!Hn.test(r)||!Us(r))&&n.push(y("invalid-id",`${t}.${r}`,{value:r}))}function Rr(e,t,n){const r=typeof e=="string"?ei(e):{ok:!1,reason:"Expected a string."};r.ok||n.push(y("invalid-schedule",t,{value:String(e),detail:r.reason}))}function Nr(e,t,n){e!==void 0&&!(typeof e=="string"&&ti(e))&&n.push(y("invalid-timezone",t,{value:String(e)}))}const zc=["/__bf","/__bfwc"],Kc=/^\/[^/\\]+\.html?$/i;function Cr(e){const t=e.lastIndexOf("@");if(t<=0)return;const n=e.slice(0,t),r=e.slice(t+1);return n&&r&&!/\s/.test(e)&&ws(r)?{name:n,range:r}:void 0}function ld(e){const t={};for(const n of e??[]){const r=typeof n=="string"?Cr(n):void 0;r&&(t[r.name]=r.range)}return t}function dd(e){const t=Re(e);if(t.kind==="argv"){const[n,...r]=t.argv;return n===void 0?void 0:{command:n,args:r}}return t.kind==="shell"?{command:"bfsh",args:["-c",t.line]}:void 0}function xr(e){if(typeof e!="string")return null;try{const t=new URL(e);return(t.protocol==="http:"||t.protocol==="https:")&&!t.username&&!t.password&&!t.search&&!t.hash?t:null}catch{return null}}function Ir(e){return typeof e!="string"||!e.startsWith("/")||e==="/"||/[?#\\]/.test(e)||e.split("/").includes("..")?!1:!zc.some(t=>e===t||e.startsWith(`${t}/`))}function ud(e){const t=e.ingress?.proxies;return Array.isArray(t)?t.filter(n=>C(n)&&Ir(n.path)&&xr(n.target)!==null):[]}function Qc(e,t){if(e===void 0)return;if(!Array.isArray(e)){t.push(y("invalid-value","ingress.proxies",{detail:'Expected a list of { "path", "target" }.'}));return}const n=new Set;e.forEach((r,i)=>{const s=`ingress.proxies.${i}`;if(!C(r)){t.push(y("invalid-value",s,{detail:'Expected { "path", "target" }.'}));return}Ir(r.path)?n.has(r.path.replace(/\/+$/,""))?t.push(y("invalid-value",`${s}.path`,{value:r.path,detail:"Another proxy has this path."})):n.add(r.path.replace(/\/+$/,"")):t.push(y("invalid-value",`${s}.path`,{value:r.path===void 0?void 0:String(r.path),detail:'A proxy path starts with "/", is not "/" and does not use /__bf or /__bfwc.'})),xr(r.target)===null&&t.push(y("invalid-value",`${s}.target`,{value:r.target===void 0?void 0:String(r.target),detail:"A proxy target is an http(s) URL without credentials, query or fragment."}))})}function dt(e,t,n){return e===void 0?[]:Array.isArray(e)&&e.every(ue)?e:(n.push(y("invalid-value",t,{detail:"Expected a list of non-empty strings."})),[])}function Yc(e,t){dt(e.setup,"setup",t).forEach((n,r)=>{Re(n).kind==="invalid"&&t.push(y("invalid-value",`setup.${r}`,{value:n,detail:"The command line cannot be read."}))}),e.startPage!==void 0&&!(typeof e.startPage=="string"&&Kc.test(e.startPage))&&t.push(y("invalid-value","startPage",{value:String(e.startPage),detail:'A start page is an HTML file directly in the project, like "/mockup.html".'})),dt(e.egress,"egress",t),dt(e.cdnPins,"cdnPins",t).forEach((n,r)=>{Cr(n)===void 0&&t.push(y("invalid-value",`cdnPins.${r}`,{value:n,detail:'A pin is "name@range", e.g. "react@^18.3.0", with a registry range.'}))}),Qc(C(e.ingress)?e.ingress.proxies:void 0,t)}const Jc=e=>({supported:!1,reason:`${e} in the browser arrives in a later release.`}),N=e=>({supported:!0,provider:e}),Q=e=>({supported:!1,reason:e}),Cn="Infrastructure modules are applied only by a customer-cloud target (AWS, Azure, GCP).",Wt={postgres:{browser:N("pglite"),cloudflare:N("neon"),aws:N("rds"),azure:N("azure-postgres"),gcp:N("cloud-sql")},redis:{browser:N("valkey"),cloudflare:N("upstash"),aws:N("elasticache"),azure:N("azure-cache"),gcp:N("memorystore")},queue:{browser:N("valkey"),cloudflare:N("cloudflare-queues"),aws:N("sqs"),azure:N("service-bus"),gcp:N("pubsub")},"object-storage":{browser:N("indexeddb-s3"),cloudflare:N("r2"),aws:N("s3"),azure:N("blob-storage"),gcp:N("gcs")},mail:{browser:Jc("The mail catcher"),cloudflare:N("connection"),aws:N("connection"),azure:N("connection"),gcp:N("connection")},graph:{browser:Q("A graph database (Neo4j, Memgraph) has no browser stand-in that speaks its protocol."),cloudflare:Q("Cloudflare hosts no graph database."),aws:N("connection"),azure:N("connection"),gcp:N("connection")},connection:{browser:N("vault"),cloudflare:N("vault"),aws:N("vault"),azure:N("vault"),gcp:N("vault")},ai:{browser:N("host-relay"),cloudflare:Q("app-token"),aws:Q("app-token"),azure:Q("app-token"),gcp:Q("app-token")},external:{browser:Q(Cn),cloudflare:Q(Cn),aws:N("opentofu"),azure:N("opentofu"),gcp:N("opentofu")}},Dr={browser:{supported:!1,reason:"Scheduled jobs arrive in a later release."},cloudflare:N("cron-triggers"),aws:N("eventbridge"),azure:N("container-apps-jobs"),gcp:N("cloud-scheduler")},fd=Object.keys(Wt);function Lr(e){return typeof e=="string"&&Object.prototype.hasOwnProperty.call(Wt,e)}function Gt(e,t){const n=Lr(e)?Wt[e]:void 0;return n?n[t]??Q(`"${t}" is not a known target.`):Q(`"${e}" is not a known resource type.`)}function pd(e,t){return Gt(e,t).supported}const Xc=["model","models","modelId","provider"],Zc=["role","workload"],el=/[/:.]/,qr={manual:["manual"],cron:["cron","timezone"],service:["service","event"],event:["event"]},tl='A trigger is { "manual": true }, { "cron", "timezone"? }, { "service", "event" } or { "event" }.';function nl(e){const t=Object.keys(qr).filter(r=>e[r]!==void 0),n=t.includes("service")?t.filter(r=>r!=="event"):t;return n.length===1?n[0]:void 0}function Ht(e,t,n){for(const r of e)n.push(y("invalid-value",r.path?`${t}.${r.path}`:t,{detail:r.detail}))}function rl(e,t,n){const r=ge(e.capabilities,"capabilities",n);Oe(r,"capabilities",n);const i=[];for(const[o,a]of Object.entries(r)){const c=`capabilities.${o}`,l=t.get(o);if(!l){n.push(y("unknown-capability",c,{value:o}));continue}i.push(o);for(const d of l.dependsOn)z(r,d)||n.push(y("capability-missing-dependency",c,{value:d}));Ht(l.validateConfig?.(a)??[],c,n)}const s=ni(i,t);s.ok||n.push(y("capability-dependency-cycle","capabilities",{detail:s.cycle.join(" → ")}));for(const[o,a]of Object.entries(Qn(e))){const c=C(a)?a.target:void 0;if(Nt.includes(c))for(const l of i)for(const d of t.get(l).requires){const u=Gt(d,c);u.supported||n.push(y("capability-unsupported-target",`environments.${o}`,{severity:"warning",value:l,detail:`It needs "${d}": ${u.reason??"unsupported"}.`}))}}}function sl(e){const t=C(e.capabilities)?e.capabilities:{},n=z(t,Ve)?t[Ve]:void 0;return C(n)&&(Fs.validateConfig?.(n)??[]).length===0?n:{}}function il(e,t,n){const r=Zc.filter(o=>e[o]!==void 0);if(r.length===0){n.push(y("missing-field",t,{value:"role"}));return}if(r.length>1){n.push(y("invalid-value",t,{detail:"Declare a role or a workload, not both."}));return}const i=r[0],s=e[i];typeof s=="string"&&Yn.test(s)||(typeof s=="string"&&el.test(s)?n.push(y("agent-model-id",`${t}.${i}`,{value:s})):n.push(y("invalid-value",`${t}.${i}`,{value:String(s),detail:'A role is a lowercase key, e.g. "developer".'})))}function ol(e,t,n){if(typeof e!="string"){Z(e,"string",t,n);return}const r=qn(e);r&&n.push(y("invalid-path",t,{value:e,detail:Mn[r]}))}function al(e,t,n,r){const i=Ws(e);if(Ht(i,t,r),!(i.length>0||!Array.isArray(e))){for(const s of e)s.startsWith(ri)&&!si(s)&&r.push(y("invalid-value",t,{value:s,detail:`Environment tools: ${ii.join(", ")}.`}));r.push(...Gs(e,n,t))}}function cl(e,t,n,r){const i=Hs(e);Ht(i,t,r),!(i.length>0||!C(e))&&r.push(...Vs(e,n,t))}function ll(e,t,n,r){if(e!==void 0){if(!Array.isArray(e)){r.push(y("invalid-value",t,{detail:"Expected a list of triggers."}));return}e.forEach((i,s)=>{const o=`${t}.${s}`,a=C(i)?nl(i):void 0;if(!a||!Object.keys(i).every(l=>qr[a].includes(l))){r.push(y("invalid-value",o,{detail:tl}));return}const c=i;a==="manual"?c.manual!==!0&&r.push(y("invalid-value",`${o}.manual`,{value:String(c.manual),detail:"Set it to true."})):a==="cron"?(Rr(c.cron,`${o}.cron`,r),Nr(c.timezone,`${o}.timezone`,r)):a==="event"?typeof c.event=="string"&&Jn.test(c.event)||r.push(y("invalid-value",`${o}.event`,{value:String(c.event),detail:'An event name is dotted lowercase segments, e.g. "opportunity.detected".'})):((typeof c.service!="string"||!z(n,c.service))&&r.push(y("unknown-service",`${o}.service`,{value:String(c.service)})),ue(c.event)||r.push(y("missing-field",o,{value:"event"})))})}}function dl(e,t,n){const r=ge(e.agents,"agents",n);Oe(r,"agents",n);const i=Object.keys(r);if(i.length===0)return;const s=C(e.capabilities)?e.capabilities:{};z(s,Ve)||n.push(y("capability-not-enabled","agents",{value:Ve}));const o=sl(e);n.push(...Bs("maxAgents",i.length,o.maxAgents,"agents",`At most ${o.maxAgents} agents; ${i.length} are declared.`));for(const[a,c]of Object.entries(r)){const l=`agents.${a}`;if(!C(c)){n.push(y("invalid-value",l,{detail:"Expected an agent object."}));continue}for(const d of Xc)z(c,d)&&n.push(y("agent-model-id",`${l}.${d}`,{value:d}));il(c,l,n),ol(c.instructions,`${l}.instructions`,n),ae(c.skills,`${l}.skills`,n),al(c.tools,`${l}.tools`,o,n),c.memory!==void 0&&!(typeof c.memory=="string"&&Hn.test(c.memory))&&n.push(y("invalid-value",`${l}.memory`,{value:String(c.memory),detail:'A memory namespace starts with a letter and has only letters, digits, "_" and "-".'})),ll(c.triggers,`${l}.triggers`,t,n),cl(c.budget,`${l}.budget`,o,n)}}function ul(e){const t=C(e.capabilities)?e.capabilities:{};if(!z(t,ft))return;const n=t[ft];return C(n)&&(zs.validateConfig?.(n)??[]).length===0?n:void 0}function fl(e,t){const n=ul(e);if(!n)return;const r=C(e.agents)?e.agents:{},i=`capabilities.${ft}`,s=(a,c)=>z(r,a)?!0:(t.push(y("unknown-agent",c,{value:a})),!1);n.executive!==void 0&&s(n.executive,`${i}.executive`);const o=new Map;for(const[a,c]of Object.entries(n.departments??{})){const l=`${i}.departments.${a}`;c.agents.forEach((d,u)=>{if(!s(d,`${l}.agents.${u}`))return;const f=o.get(d);f!==void 0&&f!==a?t.push(y("invalid-value",`${l}.agents.${u}`,{value:d,detail:`An agent belongs to one department; "${d}" is already in "${f}".`})):o.set(d,a)}),c.lead!==void 0&&s(c.lead,`${l}.lead`)&&!c.agents.includes(c.lead)&&t.push(y("invalid-value",`${l}.lead`,{value:c.lead,detail:`A lead is one of the department's own agents; add it to "agents".`}))}}const Mr="node",jr="browser",St=(e,t)=>e===Mr&&t===jr;function Ur(e,t,n,r){const i=n===Mr?`the ${r} target has no shell to run it`:`the ${n} runtime has no shell to run it`;return y("shell-command-unsupported",`${e}.command`,{value:t,detail:`Only node services on the ${jr} target run a command through the shell (bfsh); ${i}.`})}function Ye(e,t,n,r=Re(t)){if(r.kind==="invalid")return[y("invalid-value",`${e}.command`,{value:t,detail:`The command line cannot be read: ${r.reason}.`})];const i=[];return r.kind==="shell"&&n!==void 0&&n.length>0&&i.push(y("shell-command-with-args",`${e}.args`,{value:t})),r.strayBackslash&&i.push(y("command-backslash",`${e}.command`,{severity:"warning",value:t})),i}function pl(e){return e.code==="command-backslash"}function hl(e,t,n,r){const i=t.args??[],s=`services.${e}`,o=Re(t.command);if(r.push(...Ye(s,t.command,i,o)),o.kind==="argv"){const[a,...c]=o.argv,l=[...c,...i];return l.length>0?{command:a,args:l}:{command:a}}if(o.kind==="shell"){if(St(t.runtime,n)&&i.length===0)return{command:"bfsh",args:["-c",o.line]};St(t.runtime,n)||r.push(Ur(s,t.command,t.runtime,n))}return i.length>0?{command:t.command,args:[...i]}:{command:t.command}}function $l(e,t,n,r){const i=t.run;if(!i||typeof i.command!="string")return[];const s=`jobs.${e}.run`,o=Re(i.command),a=Ye(s,i.command,void 0,o),c=n[i.service]?.runtime;return o.kind==="shell"&&c!==void 0&&Dr[r].supported&&!St(c,r)&&a.push(Ur(s,i.command,c,r)),a}const ml=["http","port","query","exitZero","started"],gl=["redis","native"],yl=["neo4j","memgraph","age"],bl=["frontend","backend"],wl=["never","on-failure","always"],Br=["session","always-on"],_l=["concurrency","cpu","requests"],vl=["allow","forbid","replace"],El=["skip","run-once"];function kl(e,t){for(const[n,r]of Object.entries(e)){const i=`resources.${n}`;if(!C(r)){t.push(y("invalid-value",i,{detail:"Expected a resource object."}));continue}const s=de(r,"type",i,t);if(s!==void 0){if(!Lr(s)){t.push(y("unknown-resource-type",`${i}.type`,{value:String(s)}));continue}switch((s==="postgres"||s==="redis")&&Z(r.persistent,"boolean",`${i}.persistent`,t),s){case"postgres":for(const o of ae(r.extensions,`${i}.extensions`,t))Zt.includes(o)||t.push(y("invalid-value",`${i}.extensions`,{value:o,detail:`Use one of: ${Zt.join(", ")}.`}));Z(r.name,"string",`${i}.name`,t);break;case"redis":r.maxMemoryMb!==void 0&&!(typeof r.maxMemoryMb=="number"&&r.maxMemoryMb>0)&&t.push(y("invalid-value",`${i}.maxMemoryMb`,{value:String(r.maxMemoryMb),detail:"Expected a positive number."}));break;case"queue":{const o=de(r,"engine",i,t);if(X(o,gl,`${i}.engine`,t),o==="redis"){const a=typeof r.on=="string"?e[r.on]:void 0;(!C(a)||a.type!=="redis")&&t.push(y("invalid-queue-host",`${i}.on`,{value:r.on===void 0?void 0:String(r.on)}))}break}case"graph":X(de(r,"engine",i,t),yl,`${i}.engine`,t);break;case"connection":ue(r.connection)||t.push(y("missing-field",i,{value:"connection"}));break;case"ai":ae(r.models,`${i}.models`,t);break;case"external":ue(r.module)||t.push(y("missing-field",i,{value:"module"})),ae(r.outputs,`${i}.outputs`,t);break}}}}function Sl(e,t,n){if(e===void 0)return;if(!C(e)){n.push(y("invalid-readiness",t));return}const r=ml.filter(i=>e[i]!==void 0);r.length!==1?n.push(y("invalid-readiness",t,{detail:r.length>1?`It names ${r.join(" and ")}.`:void 0})):(r[0]==="http"?!(typeof e.http=="string"&&e.http.startsWith("/")):e[r[0]]!==!0)&&n.push(y("invalid-readiness",`${t}.${r[0]}`,{detail:r[0]==="http"?'An http check names a path starting with "/".':"Set it to true."})),Ar(e.timeout,`${t}.timeout`,n)}const xn=e=>e.split(/[\\/]+/).filter(t=>t!==""&&t!==".");function Tl(e,t,n){const r=xn(e);if(r.length===0)return'Expected a path below the project root, such as "/scripts/lib".';if(r.includes(".."))return'It has a ".." segment.';if(r.includes(".bfwc"))return"It is inside .bfwc, which belongs to the runtime.";for(const[i,s]of Object.entries(n)){if(i===t||!C(s)||typeof s.root!="string")continue;const o=xn(s.root);if(o.length>0&&o.every((a,c)=>r[c]===a))return`It is inside the root of service "${i}"; one service never reads another's directory.`}}function Pl(e,t,n){const r=new Map;for(const[i,s]of Object.entries(e)){const o=`services.${i}`;if(!C(s)){n.push(y("invalid-value",o,{detail:"Expected a service object."}));continue}if(z(t,i)&&n.push(y("duplicate-id",o,{value:i})),ue(s.runtime)||n.push(y("missing-field",o,{value:"runtime"})),ue(s.command)?n.push(...Ye(o,s.command,Array.isArray(s.args)?s.args:void 0)):n.push(y("missing-field",o,{value:"command"})),Z(s.root,"string",`${o}.root`,n),ae(s.args,`${o}.args`,n),s.port!==void 0){const a=s.port;typeof a!="number"||!Number.isInteger(a)||a<1||a>65535?n.push(y("invalid-port",`${o}.port`,{value:String(a)})):r.set(a,[...r.get(a)??[],i])}X(s.role,bl,`${o}.role`,n);for(const a of ae(s.uses,`${o}.uses`,n))z(t,a)?s.role==="frontend"&&n.push(y("frontend-uses-credentials",`${o}.uses`,{value:a,severity:"warning"})):n.push(y("unknown-resource",`${o}.uses`,{value:a}));for(const a of ae(s.dependsOn,`${o}.dependsOn`,n))z(e,a)||n.push(y("unknown-service",`${o}.dependsOn`,{value:a}));if(ae(s.reads,`${o}.reads`,n).forEach((a,c)=>{const l=Tl(a,i,e);l&&n.push(y("invalid-value",`${o}.reads.${c}`,{value:a,detail:l}))}),Sl(s.readiness,`${o}.readiness`,n),X(s.restart,wl,`${o}.restart`,n),s.env!==void 0&&!(C(s.env)&&Object.values(s.env).every(a=>typeof a=="string")))n.push(y("invalid-value",`${o}.env`,{detail:"Expected an object of string values."}));else for(const[a,c]of Object.entries(s.env??{}))_s(c)&&n.push(y("invalid-value",`${o}.env.${a}`,{value:c,detail:"Reference another variable as ${UPPER_SNAKE_NAME}."}));X(s.availability,Br,`${o}.availability`,n),Ol(s.scale,`${o}.scale`,n),Z(s.enabled,"boolean",`${o}.enabled`,n),Z(s.preview,"boolean",`${o}.preview`,n)}for(const[i,s]of r)s.length>1&&n.push(y("duplicate-port","services",{value:String(i),detail:`Claimed by ${s.join(", ")}.`}))}function Ol(e,t,n){if(e===void 0)return;if(!C(e)){n.push(y("invalid-value",t,{detail:"Expected an object."}));return}const r=i=>i===void 0||typeof i=="number"&&Number.isInteger(i)&&i>=0;!r(e.min)||!r(e.max)?n.push(y("invalid-value",t,{detail:"min and max are whole numbers of instances."})):typeof e.min=="number"&&typeof e.max=="number"&&e.min>e.max&&n.push(y("invalid-value",t,{detail:"min is above max."})),X(e.metric,_l,`${t}.metric`,n)}function Al(e,t,n){for(const[r,i]of Object.entries(e)){const s=`jobs.${r}`;if(!C(i)){n.push(y("invalid-value",s,{detail:"Expected a job object."}));continue}const o=de(i,"schedule",s,n);o!==void 0&&Rr(o,`${s}.schedule`,n),Nr(i.timezone,`${s}.timezone`,n),i.run!==void 0&&i.invoke!==void 0?n.push(y("invalid-value",s,{detail:"A job either runs a command or invokes an endpoint, not both."})):i.run===void 0&&i.invoke===void 0&&n.push(y("missing-field",s,{value:"run"}));const a=i.run??i.invoke,c=`${s}.${i.run!==void 0?"run":"invoke"}`;if(a!==void 0&&!C(a))n.push(y("invalid-value",c,{detail:"Expected an object."}));else if(C(a)){const l=de(a,"service",c,n),d=typeof l=="string"?t[l]:void 0;l!==void 0&&d===void 0&&n.push(y("unknown-service",`${c}.service`,{value:String(l)})),i.run!==void 0?ue(a.command)?n.push(...Ye(c,a.command,void 0)):n.push(y("missing-field",c,{value:"command"})):(typeof a.path=="string"&&a.path.startsWith("/")||n.push(y("invalid-value",`${c}.path`,{value:a.path===void 0?void 0:String(a.path),detail:'An endpoint path starts with "/".'})),X(a.method,Zn,`${c}.method`,n),C(d)&&d.port===void 0&&n.push(y("invoke-without-port",c,{value:String(l)})))}X(i.concurrency,vl,`${s}.concurrency`,n),Ar(i.timeout,`${s}.timeout`,n),X(i.missed,El,`${s}.missed`,n),X(i.availability,Br,`${s}.availability`,n)}}function Rl(e,t,n){if(e===void 0)return;const r=C(e)?e.routes:void 0;if(!(r===void 0&&C(e)&&e.proxies!==void 0)){if(!Array.isArray(r)){n.push(y("invalid-value","ingress",{detail:'Expected { "routes": [...] }.'}));return}r.forEach((i,s)=>{const o=`ingress.routes.${s}`;!C(i)||!(typeof i.path=="string"&&i.path.startsWith("/"))?n.push(y("invalid-value",o,{detail:'A route has a path starting with "/" and a service.'})):(typeof i.service!="string"||!z(t,i.service))&&n.push(y("unknown-service",`${o}.service`,{value:String(i.service)}))})}}function Nl(e,t){ge(e.environments,"environments",t);for(const[n,r]of Object.entries(Qn(e))){const i=`environments.${n}`;if(!C(r)){t.push(y("invalid-value",i,{detail:"Expected an environment object."}));continue}const s=de(r,"target",i,t);s!==void 0&&!Nt.includes(s)&&t.push(y("unknown-target",`${i}.target`,{value:String(s)}));const o=de(r,"tier",i,t);o!==void 0&&!Xn.includes(o)&&t.push(y("invalid-tier",`${i}.tier`,{value:String(o)})),Z(r.debug,"boolean",`${i}.debug`,t),Z(r.connection,"string",`${i}.connection`,t),o==="production"&&r.debug===!0&&t.push(y("debug-in-production",`${i}.debug`,{value:n})),t.push(...Ks(e,n,r))}}function Cl(e,t){if(e!==void 0){if(!C(e)){t.push(y("invalid-value","paths",{severity:"warning",detail:"Expected an object with logs, diagnostics or methodology."}));return}for(const[n,r]of Object.entries(e)){const i=`paths.${n}`;if(!zt.includes(n))t.push(y("invalid-value",i,{severity:"warning",detail:`Use one of: ${zt.join(", ")}.`}));else if(typeof r!="string")t.push(y("invalid-value",i,{severity:"warning",value:String(r),detail:"Expected a string."}));else{const s=qn(r);s&&t.push(y("invalid-path",i,{severity:"warning",value:r,detail:Mn[s]}))}}}}function Fr(e,t={}){const n=[],r=e;r.version!==1&&n.push(y("unsupported-version","version",{value:String(r.version)})),Z(r.name,"string","name",n),Z(r.$schema,"string","$schema",n);const i=ge(r.resources,"resources",n),s=ge(r.services,"services",n),o=ge(r.jobs,"jobs",n);return Oe(i,"resources",n),Oe(s,"services",n),Oe(o,"jobs",n),kl(i,n),Pl(s,i,n),Al(o,s,n),Rl(r.ingress,s,n),Yc(r,n),Nl(e,n),Cl(r.paths,n),rl(e,t.capabilities??pt,n),dl(e,s,n),fl(e,n),n}function hd(e,t={}){let n;try{n=JSON.parse(e.replace(/^﻿/,""))}catch(c){return{manifest:null,issues:[y("invalid-json","",{detail:c instanceof Error?c.message:String(c)})]}}if(!C(n))return{manifest:null,issues:[y("not-an-object","")]};if(n.version===void 0)return{manifest:null,legacy:n,issues:[y("legacy-format","version",{severity:"info"})]};if(n.version!==1)return{manifest:null,issues:[y("unsupported-version","version",{value:JSON.stringify(n.version)})]};const r=Fr(n,t);if(n.paths===void 0)return{manifest:n,issues:r};const{paths:i,...s}=n,o=Vr(i);return{manifest:Object.keys(o).length?{...s,paths:o}:s,issues:r}}const xl={node:[{name:"NODE_ENV",values:{production:"production",development:"development",debug:"development"}}],php:[{name:"APP_ENV",values:{production:"production",development:"local",debug:"local"}},{name:"APP_DEBUG",values:{production:"false",development:"false",debug:"true"}}],dotnet:[{name:"ASPNETCORE_ENVIRONMENT",values:{production:"Production",development:"Development",debug:"Development"}},{name:"DOTNET_ENVIRONMENT",values:{production:"Production",development:"Development",debug:"Development"}}],python:[{name:"FLASK_DEBUG",values:{production:"0",development:"0",debug:"1"}},{name:"DJANGO_DEBUG",values:{production:"False",development:"False",debug:"True"}},{name:"PYTHONDEVMODE",values:{debug:"1"}}],rust:[{name:"RUST_LOG",values:{production:"info",development:"info",debug:"debug"}}]};function Vt(e){return e.tier==="non-production"&&e.debug===!0}function Il(e){return e.tier==="production"?"production":Vt(e)?"debug":"development"}function Dl(e,t){const n=Il(t),r={BUILDERFORCE_ENV:t.name,BUILDERFORCE_TIER:t.tier,BUILDERFORCE_DEBUG:String(Vt(t))};for(const i of xl[e]??[]){const s=i.values[n];s!==void 0&&(r[i.name]=s)}return r}function $d(e){return e.tier!=="non-production"?"off":Vt(e)?"verbose":"basic"}const Ll={postgres:5432},Wr=new Set(["connection","ai"]);function ql(e){const t=e.timeout===void 0?void 0:Kn(e.timeout),n=t===void 0?{}:{timeoutMs:t};if("http"in e)return{kind:"http",path:e.http,...n};if("port"in e)return{kind:"port",...n};if("query"in e)return{kind:"query",...n};if("exitZero"in e)return{kind:"exit-zero",...n};if("started"in e)return{kind:"started",...n}}function In(e,t){let n=e;for(;t.has(n);)n++;return t.add(n),n}function Ml(e,t,n,r,i,s){const o=(t.uses??[]).flatMap(u=>{if(r.has(u))return[u];const f=i[u];return n.target==="browser"&&f?.type==="queue"&&f.engine==="redis"&&f.on&&r.has(f.on)?[f.on]:[]}),a=[...new Set([...t.dependsOn??[],...o])],c=(t.uses??[]).flatMap(u=>{const f=i[u];if(n.target==="browser"&&f?.type==="queue"&&f.engine==="redis")return[{id:u,type:"queue"}];if(n.target==="browser"&&f?.type==="object-storage")return[{id:u,type:f.type}];if(!f||!Wr.has(f.type))return[];const $={id:u,type:f.type};return f.type==="ai"&&f.models&&($.models=[...f.models]),[$]}),l=t.readiness?ql(t.readiness):t.port===void 0&&t.restart==="always"?{kind:"started"}:void 0,d={id:e,type:"application",runtime:t.runtime,env:{...Dl(t.runtime,n),...t.env}};return t.role&&(d.role=t.role),t.root&&(d.root=t.root),t.command?Object.assign(d,hl(e,t,n.target,s)):t.args&&(d.args=[...t.args]),t.port!==void 0&&(d.port=t.port),a.length>0&&(d.dependsOn=a),t.reads&&t.reads.length>0&&(d.reads=[...t.reads]),t.preview===!0&&(d.preview=!0),l&&(d.readiness=l),t.restart&&(d.restartPolicy=t.restart),c.length>0&&(d.resourceUses=c),d}function jl(e,t,n,r,i){return{id:e,type:"database",runtime:n,port:r,database:{engine:"postgres",provider:n,persistent:er(t.persistent,i),...t.name?{name:t.name}:{},...t.extensions?.length?{extensions:[...t.extensions]}:{}}}}function Ul(e){if(e.code.startsWith("ingress-"))return y("spec","ingress",{spec:e});const t="serviceId"in e?e.serviceId:void 0;return y("spec",t?`services.${t}`:"services",{spec:e})}function Bl(e,t,n){if(n.size===0)return[];const r=[],i=(s,o)=>{typeof o=="string"&&n.has(o)&&r.push(y("disabled-service",s,{value:o}))};for(const[s,o]of t)for(const a of o.dependsOn??[])i(`services.${s}.dependsOn`,a);(e.ingress?.routes??[]).forEach((s,o)=>i(`ingress.routes.${o}.service`,s.service));for(const[s,o]of Object.entries(C(e.jobs)?e.jobs:{}))i(`jobs.${s}.${o.run?"run":"invoke"}.service`,(o.run??o.invoke)?.service);return r}function md(e,t,n){const r=Qs(e,t),i=[...Fr(e).filter(E=>!pl(E)),...r.issues],s=r.manifest,o=r.environment;if(!s||!o||sn(i))return{spec:null,environment:o,declined:[],issues:on(i)};const a=s.resources??{},c=s.services??{},{durability:l}=Ys(s),d=Object.entries(c).filter(([,E])=>E.enabled!==!1),u=new Set(Object.keys(c).filter(E=>c[E].enabled===!1));i.push(...Bl(s,d,u));const f=[],$=[],p=new Set,h=new Set(d.flatMap(([,E])=>E.port===void 0?[]:[E.port]));for(const[E,v]of Object.entries(a)){const I=Gt(v.type,o.target);if(!I.supported){f.push({id:E,reason:I.reason??`The ${o.target} target does not host "${v.type}" resources.`});continue}const M=Ll[v.type];if(v.type==="postgres"&&M!==void 0&&I.provider)$.push(jl(E,v,I.provider,In(M,h),l)),p.add(E);else if(o.target==="browser"&&v.type==="redis"){const U=Object.values(a).some(j=>j.type==="queue"&&j.engine==="redis"&&j.on===E);if(U&&v.persistent===!1){f.push({id:E,reason:"A Redis queue requires persistent message storage."});continue}$.push({id:E,type:"database",runtime:"valkey",port:In(6379,h),database:{engine:"redis",provider:"valkey",persistent:U||er(v.persistent,l),maxMemoryMb:v.maxMemoryMb},readiness:{kind:"query"}}),p.add(E)}else o.target==="browser"&&v.type==="queue"?(v.engine!=="redis"||!v.on||a[v.on]?.type!=="redis")&&f.push({id:E,reason:"The browser supports Redis queues backed by a declared Redis resource."}):!Wr.has(v.type)&&!(v.type==="object-storage"&&o.target==="browser")&&f.push({id:E,reason:`"${v.type}" resources on ${o.target} are provisioned by its deployment, not run by the application runtime.`})}for(const[E,v]of d)$.push(Ml(E,v,o,p,a,i));const m=C(s.jobs)?Object.keys(s.jobs):[];for(const[E,v]of Object.entries(s.jobs??{}))i.push(...$l(E,v,c,o.target));const w=Dr[o.target];if(!w.supported)for(const E of m)i.push(y("jobs-not-run",`jobs.${E}`,{severity:"warning",detail:w.reason}));const _={projectId:n.projectId,services:$};s.name!==void 0&&(_.name=s.name);const S=s.ingress?.routes??[];S.length>0&&(_.ingress={routes:S.map(E=>({path:E.path,serviceId:E.service}))}),i.push(...vs(_).map(Ul));const T=on(i);return{spec:sn(T)?null:_,environment:o,declined:f,issues:T}}const Gr="^[A-Za-z][A-Za-z0-9_-]*$",Fl="^\\d+(ms|s|m|h|d)$",Y=e=>({$ref:`#/$defs/${e}`}),Me=e=>({type:"object",propertyNames:{pattern:Gr},additionalProperties:Y(e)}),oe={type:"array",items:{type:"string"}},Dn={enum:["session","always-on"]},Ln={type:"string",pattern:Yn.source},je=(e,t)=>({type:"object",properties:e,required:t,additionalProperties:!1}),te=(e,t={},n=[])=>({type:"object",properties:{type:{const:e},...t},required:["type",...n],additionalProperties:!1}),_e=(e,t)=>({type:"object",properties:{[e]:t,timeout:Y("duration")},required:[e],additionalProperties:!1}),gd={$schema:"https://json-schema.org/draft/2020-12/schema",$id:Zs,title:"Builderforce app manifest v1 (builderforce.json)",type:"object",properties:{$schema:{type:"string"},version:{const:1},name:{type:"string"},resources:Me("resource"),services:Me("service"),jobs:Me("job"),ingress:Y("ingress"),environments:{type:"object",additionalProperties:Y("environment")},paths:Y("paths"),capabilities:{type:"object",properties:Object.fromEntries(pt.ids().map(e=>[e,pt.get(e).configSchema]))},agents:Me("agent"),setup:{type:"array",items:{type:"string",minLength:1},description:"Command lines run once, in order, before the services start; the first non-zero exit stops the launch."},startPage:{type:"string",pattern:"^/[^/\\\\]+\\.html?$",description:'An HTML file directly in the project, shown at "/" instead of index.html.'},egress:{type:"array",items:{type:"string",pattern:"^(https|wss)://"},description:'Origins previews may reach beyond their own and the package CDN. https/wss origins, no path; a wildcard needs two labels after "*.".'},cdnPins:{type:"array",items:{type:"string",pattern:"^.+@.+$"},description:'Package versions pinned on the CDN, "name@range".'}},required:["version"],additionalProperties:!1,$defs:{duration:{type:"string",pattern:Fl},budget:Xs,trigger:{oneOf:[je({manual:{const:!0}},["manual"]),je({cron:{type:"string",minLength:1},timezone:{type:"string"}},["cron"]),je({service:{type:"string"},event:{type:"string",minLength:1}},["service","event"]),je({event:{type:"string",pattern:Jn.source}},["event"])]},agent:{type:"object",properties:{role:Ln,workload:Ln,instructions:{type:"string",description:"Project-relative. No absolute path, no .. segment."},skills:oe,tools:Js,memory:{type:"string",pattern:Gr},triggers:{type:"array",items:Y("trigger")},budget:Y("budget")},oneOf:[{required:["role"]},{required:["workload"]}],additionalProperties:!1},resource:{oneOf:[te("postgres",{persistent:{type:"boolean"},extensions:oe,name:{type:"string"}}),te("redis",{persistent:{type:"boolean"},maxMemoryMb:{type:"number",exclusiveMinimum:0}}),te("queue",{engine:{enum:["redis","native"]},on:{type:"string"}},["engine"]),te("object-storage"),te("mail"),te("graph",{engine:{enum:["neo4j","memgraph","age"]}},["engine"]),te("connection",{connection:{type:"string",minLength:1}},["connection"]),te("ai",{models:oe}),te("external",{module:{type:"string",minLength:1},outputs:oe},["module"])]},readiness:{oneOf:[_e("http",{type:"string",pattern:"^/"}),_e("port",{const:!0}),_e("query",{const:!0}),_e("exitZero",{const:!0}),_e("started",{const:!0})]},service:{type:"object",properties:{runtime:{type:"string",minLength:1},root:{type:"string"},command:{type:"string",minLength:1},args:oe,port:{type:"integer",minimum:1,maximum:65535},role:{enum:["frontend","backend"]},uses:oe,dependsOn:oe,reads:oe,preview:{type:"boolean"},readiness:Y("readiness"),restart:{enum:["never","on-failure","always"]},env:{type:"object",additionalProperties:{type:"string"}},availability:Dn,enabled:{type:"boolean"},scale:{type:"object",properties:{min:{type:"integer",minimum:0},max:{type:"integer",minimum:0},metric:{enum:["concurrency","cpu","requests"]}},additionalProperties:!1}},required:["runtime","command"],additionalProperties:!1},job:{type:"object",properties:{schedule:{type:"string",minLength:1},timezone:{type:"string"},run:{type:"object",properties:{service:{type:"string"},command:{type:"string",minLength:1}},required:["service","command"],additionalProperties:!1},invoke:{type:"object",properties:{service:{type:"string"},method:{enum:[...Zn]},path:{type:"string",pattern:"^/"}},required:["service","path"],additionalProperties:!1},concurrency:{enum:["allow","forbid","replace"]},timeout:Y("duration"),missed:{enum:["skip","run-once"]},availability:Dn},required:["schedule"],oneOf:[{required:["run"]},{required:["invoke"]}],additionalProperties:!1},ingress:{type:"object",properties:{routes:{type:"array",items:{type:"object",properties:{path:{type:"string",pattern:"^/"},service:{type:"string"}},required:["path","service"],additionalProperties:!1}},proxies:{type:"array",description:"Same-origin proxies to a host-side service (the local launcher). Loopback targets only.",items:{type:"object",properties:{path:{type:"string",pattern:"^/[^?#\\\\]+$",description:'Starts with "/", not "/__bf" or "/__bfwc".'},target:{type:"string",pattern:"^https?://",description:"An http(s) URL without credentials, query or fragment."}},required:["path","target"],additionalProperties:!1}}},anyOf:[{required:["routes"]},{required:["proxies"]}],additionalProperties:!1},overrides:{type:"object",properties:{services:{type:"object",additionalProperties:{type:"object"}},resources:{type:"object",additionalProperties:{type:"object"}},jobs:{type:"object",additionalProperties:{type:"object"}}},additionalProperties:!1},paths:{type:"object",properties:{logs:{type:"string",description:"Project-relative. Default .builderforce/logs. No absolute path, no .. segment."},diagnostics:{type:"string",description:"Project-relative. Default .builderforce/diagnostics. No absolute path, no .. segment."},methodology:{type:"string",description:"Project-relative. Default .builderforce/methodology. No absolute path, no .. segment."}},additionalProperties:!1},environment:{type:"object",properties:{target:{enum:[...Nt]},connection:{type:"string"},tier:{enum:[...Xn]},debug:{type:"boolean"},overrides:Y("overrides")},required:["target","tier"],if:{properties:{tier:{const:"production"}}},then:{properties:{debug:{const:!1}}},additionalProperties:!1}}};export{Xe as ACTIVE_STATES,Fs as AGENTS_CAPABILITY,Ve as AGENTS_CAPABILITY_ID,yf as AGENTS_POLICY_SCHEMA,bf as AGENT_BUDGET_KEYS,Xs as AGENT_BUDGET_SCHEMA,Yn as AGENT_ROLE_PATTERN,Zs as APP_MANIFEST_SCHEMA_URL,gd as APP_MANIFEST_SCHEMA_V1,wf as AUTONOMY_MODES,Td as ApplicationSpecError,tr as ApplicationStartError,pt as BUILTIN_CAPABILITIES,An as BUNDLE_CACHE_PREFIX,_f as CHILD_RUNTIMES_CAPABILITY,vf as CHILD_RUNTIMES_CAPABILITY_ID,Ef as CHILD_RUNTIMES_CONFIG_SCHEMA,kf as CONNECTOR_KEY_PATTERN,Pd as CREDENTIAL_POLICY,Od as DATABASE_PROVIDER_DEFAULTS,Ad as DATABASE_URL_SCHEMES,Sf as DEFAULT_AUTONOMY,Tf as DEFAULT_ENVIRONMENTS,td as DEFAULT_PGLITE_URL,Rd as DEFAULT_PHP_VERSION,Nd as DEFAULT_PHP_WASM_BASE_URL,ko as DEFAULT_PYODIDE_INDEX_URL,Fa as DEFAULT_REPOSITORY_URL,di as DEFAULT_RESTART_LIMITS,pe as DIST_LIMITS,Jt as DOTNET_BUNDLE,Cd as DOTNET_COMMAND_PATTERN,Bc as DOTNET_ENV,Ku as DOTNET_KIND,xd as DatabaseCoordinationError,J as DistRefused,G as DotnetBundleError,Xn as ENVIRONMENT_TIERS,Jn as EVENT_NAME_PATTERN,Ha as FETCH_POLICY,qe as FRONT_SCRIPT,Zn as HTTP_METHODS,Pf as INTELLIGENCE_CAPABILITY,Of as INTELLIGENCE_CAPABILITY_ID,Af as INTELLIGENCE_CONFIG_SCHEMA,ai as IllegalTransitionError,Ut as InvalidPackageName,Dr as JOB_CAPABILITIES,Nt as MANIFEST_TARGETS,vt as MAX_RESPONSE_BYTES,ff as MAX_TIMER_DELAY_MS,Id as MOBILE_WEB_PROFILES,Dd as NATIVE_ONLY_PACKAGES,Ld as NATIVE_TOOLCHAIN_DECLINED,qd as NODE_DECLINED_COMMANDS,Md as NODE_READINESS,Rf as OBJECTIVE_PERIODS,pf as ON_TIME_TOLERANCE_MS,No as OPEN_FILE_SYNC_MS,Mn as PATH_ISSUE_DETAIL,vo as PGLITE_VERSION,jd as PGSQL_REASON,Ud as PHP_COMMAND_PATTERN,Qu as PHP_KIND,Bd as PHP_WASM_EXTENSIONS,Fd as PHP_WASM_RELEASES,Wd as PHP_WASM_VERSION,Yu as PIP_RECORD_LIMITS,Zt as POSTGRES_EXTENSIONS,re as PROJECT_MOUNT,Eo as PYODIDE_VERSION,Gd as PYTHON_COMMAND_PATTERN,xc as REFERENCE_ROOT,zc as RESERVED_INGRESS_PREFIXES,Wt as RESOURCE_CAPABILITIES,fd as RESOURCE_TYPES,Pe as RUNTIME_LIBRARY_ROOT,Hd as RUNTIME_PROVIDED_PACKAGES,Vd as RUST_COMPILE_GATE,Ju as RUST_KIND,zd as RUST_PROFILE,le as ResolveError,hr as SEND_HIGH_WATER_MARK,Kd as SERVER_COMMANDS,oi as SERVICE_TRANSITIONS,Nf as SOURCE_USAGE_DEFAULTS,Cf as STATE_CAPABILITY,xf as STATE_CAPABILITY_ID,If as STATE_CONFIG_SCHEMA,Df as STATE_POLICY_DEFAULTS,Lf as STATE_STRATEGIES,Qd as SUPPORTED_PHP_VERSIONS,Ee as ServiceFailure,Xu as ServiceGraphPolicy,xl as TIER_ENV_CONVENTIONS,qf as TOOL_KEY_PATTERN,Js as TOOL_LIST_SCHEMA,mt as TRAINING_ARTIFACT_DIR,Zu as TRAINING_SINK_DEFAULTS,da as VIRTUAL_TCP_MODULE,zs as WORKFORCE_CAPABILITY,ft as WORKFORCE_CAPABILITY_ID,Mf as WORKFORCE_CONFIG_SCHEMA,wd as WORKSPACE_PATH_DEFAULTS,zt as WORKSPACE_PATH_KEYS,jf as WORLD_PREVIEWS,pi as acceptApplication,Yd as acceptsDotnetService,Jd as acceptsMobileWebService,Xd as acceptsNodeService,Zd as acceptsPgliteService,eu as acceptsPhpService,tu as acceptsPythonService,nu as acceptsRustService,ru as acceptsValkeyService,_o as acceptsWorkersService,hf as agentTriggerFire,Uf as allowedTools,ef as artifactKeyId,su as assertValidSpec,_d as bodyChunks,Hs as budgetIssues,Vs as budgetWideningIssues,ci as canTransition,ld as cdnPinsOf,tc as checkDistUrl,ye as checkPackageName,Yt as checkPhpVersion,iu as claimDatabase,$f as collectTriggers,us as compareVersions,Gc as compilePlan,vd as connectionSecretsUnfilled,Bs as countWideningIssues,Yf as createCapabilityRegistry,ca as createChannelTransport,la as createDialTransport,Uc as createDotnetBridge,tf as createDotnetProcessKind,ou as createDotnetProvider,cd as createDotnetWorkerProcess,mf as createJobScheduler,li as createLifecycle,au as createMobileWebProvider,ns as createNodeProvider,sc as createPackageSource,cu as createPgliteProvider,nf as createPhpProcessKind,lu as createPhpProvider,od as createPhpWorkerProcess,rf as createPipRecord,fi as createProviderRegistry,sf as createPythonProcessKind,du as createPythonProvider,sd as createPythonWorkerProcess,of as createRustProcessKind,uu as createRustProvider,Vl as createTrainingArtifactStore,af as createTrainingChannel,cf as createTrainingSink,fu as createValkeyProvider,ed as createWorkersProvider,pu as databaseName,hu as databaseUrl,Ra as declaredClasses,Ca as dependencyOrder,Ao as describeInstall,$u as describeIssue,Bf as describeManifestIssue,$d as diagnosticsLevel,Oc as dialSocketClass,Ia as encodePackageName,Kr as envName,Qn as environmentsOf,mu as evaluateCondition,Ka as expandMinified,gu as expandProperties,yu as expectedPlatform,ys as findProject,bu as frameworkDefines,We as fromPhpPath,rd as fromPyodidePath,oc as frontScript,Tn as githubRepository,wu as globMatcher,_s as hasMalformedReference,Fo as headersOf,_u as ingressPathKey,ud as ingressProxiesOf,vu as ingressTable,xr as ingressTargetUrl,Ac as installPhpSockets,Bo as installPythonExtensions,gt as installRequirements,Sc as installRuntimeLibrary,fa as installVirtualSockets,Eu as interpolateEnv,ku as isDotnetCommand,Ir as isIngressProxyPath,Tc as isLocalAddress,Su as isPhpCommand,He as isPlatformPackage,Tu as isPythonCommand,Lr as isResourceType,Pu as isRustCommand,Ff as isSourceEnabled,ti as isValidTimeZone,ad as loadDotnetRuntime,Ou as loadPhpRuntime,nd as loadPyodideRuntime,qa as lockText,sn as manifestHasErrors,ds as mapInvocationPaths,ms as mapPhpInvocationPaths,Au as mayConnectToDatabase,Wf as mergeOverrides,Ru as mobileWebService,Gf as narrowChildPolicy,Ed as narrowHostRelay,Nu as nativeOnlyReason,Kf as nextFire,is as noWheelReason,Bn as normalizeName,Jf as orderByDependencies,ni as orderCapabilities,Po as packagesWithoutWheels,Cr as parseCdnPin,Gn as parseConstraint,ei as parseCron,bs as parseDotnetCommand,Kn as parseDuration,Cu as parseFileBasedProgram,hd as parseManifest,hs as parsePhpCommand,xu as parseProjectFile,Iu as parsePyproject,ls as parsePythonCommand,cs as parseRequirement,Du as parseRequirementsTxt,Lu as parseRustCommand,qu as parseServerCommand,Ot as parseVersion,It as parseWorkersCommand,Mu as pgliteDataDir,me as phpLiteral,bt as phpString,$s as phpSurroundings,ju as phpWasmModuleUrls,kn as pickVersion,Xt as planBuild,ss as planRequirements,Wn as platformShortfall,Wc as prepareInvocation,ua as pythonTcpModule,br as rankVersions,Qe as readCapped,Cc as readLaunchProfile,Lc as readManifest,Fn as readProjectRequirements,as as readRequirementFile,Un as readinessOf,zr as receivesDatabaseCredentials,_n as requireArguments,Hf as resolveAutonomy,Qs as resolveEnvironment,B as resolveFrom,Ma as resolvePackages,Vf as resolveSourceUsage,Ys as resolveStatePolicy,Gt as resourceCapability,er as resourcePersistent,ui as restartDecision,Qr as restartPolicyOf,Yr as roleOf,ja as rootRequirements,cc as routeRequest,Ba as runComposer,Hc as runWithRuntime,La as runtimePackages,Uu as satisfies,Zr as serviceEnv,ks as serviceGraph,Bu as serviceMap,dd as setupCommandOf,Ft as sha256Hex,Fu as shellCommandWords,Nc as splitArgs,Re as splitCommandLine,Zl as startApplicationRuntime,Wu as startDatabaseHost,dc as startPhpWebServer,Go as startPythonAppServer,Ho as startRequestedAppServer,pd as targetSupports,Dl as tierEnv,Il as tierMode,md as toApplicationSpec,W as toPhpPath,De as toPyodidePath,ql as toReadinessSpec,Gu as tomlStringArray,Hu as tomlTable,Ws as toolListIssues,Gs as toolWideningIssues,mr as trackPhpWrites,mr as trackWrappedFsWrites,Ya as unpackDist,Da as unsupportedRepositories,Vr as usableWorkspacePaths,lf as validArtifactPath,gr as validPackageName,df as validPipInstall,Fr as validateManifest,vs as validateSpec,fl as validateWorkforce,qn as validateWorkspacePath,Qa as versionsOf,Vu as withoutDatabaseCredentials,yo as workerEntrySource,ul as workforcePolicy,kd as workspacePathOf,wn as writeAutoloader};
