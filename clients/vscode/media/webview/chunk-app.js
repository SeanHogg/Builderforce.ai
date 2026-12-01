import{kz as Jt,kA as ie,kB as V,kC as Zt,kD as Xt,kE as en,kF as tn,kG as he,kH as Ye,kI as nn,kJ as rn,_ as sn,kK as on,kL as an,kM as bt,a1 as Me,a2 as C,a3 as pe,kN as ln,im as j,kO as Et,kP as cn,kQ as un,kR as dn,kS as fn,kT as ce,kU as Je,kV as pn,kW as Ue,kX as vt,kY as St,kZ as $n,io as hn,k_ as mn,k$ as gn,l0 as Ze,l1 as _n,l2 as Xe,l3 as Fe,l4 as wn,l5 as et,l6 as yn,l7 as bn}from"./index.js";import{by as Xi,l8 as eo,l9 as to,bw as no,la as ro,lb as so,lc as io,ld as oo,le as ao,lf as lo,lg as co,lh as uo,li as fo,lj as po,lk as $o,ll as ho,lm as mo,ln as go,iH as _o,lo as wo,lp as yo,lq as bo,lr as Eo,ls as vo,lt as So,lu as ko,lv as To,iF as Po,lw as Ro,lx as Oo,ly as No,iA as Ao,lz as Co,lA as Io,lB as xo,lC as Do,lD as qo,lE as Lo,lF as Mo,lG as Uo,lH as Fo,lI as jo,lJ as Go,lK as Bo,lL as Ho,lM as Wo,lN as Vo,lO as Qo,lP as zo,lQ as Ko,is as Yo,lR as Jo,lS as Zo,lT as Xo,lU as ea,lV as ta,lW as na,lX as ra,lY as sa,lZ as ia,l_ as oa,l$ as aa,m0 as la,m1 as ca,m2 as ua,m3 as da,m4 as fa,m5 as pa,m6 as $a,m7 as ha,m8 as ma,m9 as ga,ma as _a,iG as wa,iE as ya,iC as ba,iI as Ea,mb as va,mc as Sa,md as ka,me as Ta,mf as Pa,mg as Ra,mh as Oa,mi as Na,mj as Aa,mk as Ca,ml as Ia,mm as xa,mn as Da,mo as qa,mp as La,mq as Ma,mr as Ua,ms as Fa,mt as ja,mu as Ga,mv as Ba,mw as Ha,mx as Wa,my as Va,mz as Qa,mA as za}from"./index.js";import{r as En,s as vn,h as Sn,p as kn,m as tt,c as Tn,a as Pn,b as je,i as Rn,d as On,Z as Nn,t as nt,e as kt,f as An,g as Cn,j as xi}from"./chunk-rustProcessKind.js";import{D as Ya,P as Ja,k as Za,R as Xa,S as el,T as tl,l as nl,n as rl,o as sl,q as il,u as ol,v as al,w as ll,x as cl,y as ul,z as dl}from"./chunk-rustProcessKind.js";import{parseCron as In,isValidTimeZone as xn,nextFire as rt}from"./chunk-index9.js";import{APP_MANIFEST_SCHEMA_V1 as pl,JOB_CAPABILITIES as $l,PATH_ISSUE_DETAIL as hl,RESOURCE_CAPABILITIES as ml,RESOURCE_TYPES as gl,TIER_ENV_CONVENTIONS as _l,WORKSPACE_PATH_KEYS as wl,diagnosticsLevel as yl,isResourceType as bl,parseDuration as El,parseManifest as vl,resourceCapability as Sl,targetSupports as kl,tierEnv as Tl,tierMode as Pl,toApplicationSpec as Rl,toReadinessSpec as Ol,usableWorkspacePaths as Nl,validateManifest as Al,validateWorkspacePath as Cl}from"./chunk-index9.js";import{V as Tt}from"./chunk-vfs.js";import{a as xl,b as Dl,c as ql,n as Ll,t as Ml}from"./chunk-childPolicy.js";const Dn={discovered:["preparing","failed"],preparing:["starting","stopping","failed"],starting:["ready","stopping","failed"],ready:["running","stopping","failed"],running:["stopping","stopped","failed"],stopping:["stopped","failed"],stopped:["preparing"],failed:["preparing","stopped"]},me=new Set(["preparing","starting","ready","running"]);class qn extends Error{serviceId;from;to;constructor(t,n,r){super(`Service "${t}" cannot go from "${n}" to "${r}".`),this.serviceId=t,this.from=n,this.to=r,this.name="IllegalTransitionError"}}function Ln(e,t){return Dn[e].includes(t)}function Mn(e,t){let n="discovered";return{serviceId:e,get state(){return n},transition(r){if(!Ln(n,r))throw new qn(e,n,r);const i={serviceId:e,from:n,to:r};return n=r,t?.(i),i}}}const Un={maxRestarts:5,backoffMs:250,maxBackoffMs:5e3};function Fn(e,t,n,r,i={}){const{maxRestarts:s,backoffMs:o,maxBackoffMs:a}={...Un,...i};return t==="exit-zero"&&n===0?{restart:!1,reason:"completed"}:e==="always"||e==="on-failure"&&n!==0?r>=s?{restart:!1,reason:"limit"}:{restart:!0,delayMs:Math.min(a,o*2**r)}:{restart:!1,reason:"policy"}}function jn(e){const t=new Map(e.map(n=>[n.id,n]));return{providers:[...t.values()],resolve(n){const r=t.get(n.runtime);if(!r){const s=[...t.keys()].join(", ")||"none";return{ok:!1,reason:`No runtime provider for "${n.runtime}" (available: ${s}).`}}const i=r.accepts(n);return i.ok?{ok:!0,provider:r}:{ok:!1,reason:i.reason}}}}function Gn(e,t){const n=[];for(const r of e){const i=t.resolve(r);i.ok||n.push({serviceId:r.id,reason:i.reason})}return n.length===0?{ok:!0}:{ok:!1,declined:n}}const Bn=20;function Hn(e,t,n=Bn){return{services:e.map(r=>({id:r.id,state:r.state,...r.restarts>0?{restarts:r.restarts}:{},...r.exitCode!==void 0?{lastExitCode:r.exitCode}:{},lastLines:t.recent(r.id,n)}))}}const Wn="/v1/chat/completions",Vn=new TextEncoder,Pt=new TextDecoder;function Qn(e){const t=new Map;if(!e)return t;if(e instanceof Headers)return e.forEach((n,r)=>t.set(r.toLowerCase(),n)),t;if(Array.isArray(e)){for(const[n,r]of e)t.set(n.toLowerCase(),Array.isArray(r)?r.join(", "):String(r));return t}for(const[n,r]of Object.entries(e))r!==void 0&&t.set(n.toLowerCase(),Array.isArray(r)?r.join(", "):String(r));return t}function ge(e,t){const n=Vn.encode(JSON.stringify({error:{message:t,type:"invalid_request_error"}}));return{status:e,headers:{"content-type":"application/json","content-length":String(n.byteLength)},body:new ReadableStream({start(r){r.enqueue(n),r.close()}})}}function zn(e){try{const t=JSON.parse(Pt.decode(e));return typeof t.model=="string"?t.model:void 0}catch{return}}function Rt(e,t){if(!t||t.length===0)return{ok:!0};const n=zn(e);return n?t.includes(n)?{ok:!0}:{ok:!1,message:`model "${n}" is not allowed for this resource`}:{ok:!1,message:"model is required by this resource allowlist"}}function Kn(e,t){if(t.get("accept")?.includes("text/event-stream"))return!0;try{return JSON.parse(Pt.decode(e)).stream===!0}catch{return!1}}function Yn(e,t){let n=t;return new ReadableStream({async pull(r){try{const i=n??await e.next();if(n=void 0,i.done){r.close();return}i.value.byteLength&&r.enqueue(i.value)}catch(i){r.error(i)}},async cancel(){await e.return?.()}})}function Jn(e,t){return async n=>{const r=n.url.split("?")[0]??n.url;if(n.method!=="POST"||r!==Wn&&r!=="/chat/completions")return ge(404,"Not found");const i=Qn(n.headers);i.delete("authorization");const s=n.body??new Uint8Array,o=Rt(s,t.models);if(!o.ok)return ge(400,o.message);const a={resourceId:t.resourceId,...t.models&&t.models.length>0?{models:t.models}:{},body:s,stream:Kn(s,i)};let l,c;try{l=e.forwardAi(a)[Symbol.asyncIterator](),c=await l.next()}catch(u){const d=u instanceof Error?u.message:"AI relay failed";return ge(502,d)}return{status:200,headers:{"content-type":a.stream?"text/event-stream":"application/json","cache-control":"no-cache"},body:Yn(l,c)}}}const Zn=Jt;function Xn(e){const t=[],n=new Map;for(const r of e.services)if(Zn(r))for(const i of r.resourceUses??[]){if(i.type!=="ai")continue;const s={resourceId:i.id,...i.models&&i.models.length>0?{models:i.models}:{}},o={applicationId:e.applicationId,serviceId:r.id},a=Jn(e.relay,s),l=e.listen(0,a,o),{port:c}=l;let u=l;const d={serviceId:r.id,resourceId:i.id,port:c,baseUrl:`http://localhost:${c}/v1`,close(){u?.close(),u=void 0},open(){if(!u)try{u=e.listen(c,a,o)}catch(h){throw new Error(`AI gateway port ${c} is taken.`,{cause:h})}}};t.push(d),n.set(`${r.id}\0${i.id}`,d)}return{bindings:t,baseUrl:(r,i)=>n.get(`${r}\0${i}`)?.baseUrl,open(){try{for(const r of t)r.open()}catch(r){for(const i of t)i.close();throw r}},close(){for(const r of t)r.close()}}}class J extends Error{error;constructor(t){super(t.message),this.error=t,this.name="ServiceFailure"}}function _e(e,t={}){const n=[],r=new Promise((i,s)=>{const o=()=>{let a=!1;for(const l of e){const c=l.readiness();if(c==="down")return s(new J(l.failure()));c==="pending"&&(a=!0)}a||i()};for(const a of e)n.push(a.onChange(o));o()});return ie(r,{signal:t.signal,ms:t.timeoutMs}).finally(()=>n.forEach(i=>i()))}function Re(){const e=new Set;return{on(t){return e.add(t),()=>e.delete(t)},emit(t){for(const n of[...e])try{n(t)}catch(r){queueMicrotask(()=>{throw r})}}}}const er=5e3;function tr(e={}){const t=En(Math.max(1,e.history??er)),n=Math.max(1,e.readerBuffer??1e3),r=new Set;let i=!1;const s=(l,c)=>{if((l.controller.desiredSize??0)<=1){l.dropped+=1;return}l.dropped>0&&(l.controller.enqueue({serviceId:c.serviceId,source:"runtime",text:`${l.dropped} log lines dropped (reader fell behind).`,at:c.at}),l.dropped=0),l.controller.enqueue(c)},o=l=>{t.push(l);for(const c of r)c.wanted(l)&&s(c,l)},a=(l,c,u)=>o({serviceId:l,source:c,text:u,at:Date.now()});return{pipe(l,c){return(async()=>{let u,d="";try{for(u=c.getReader();;){const{value:h,done:m}=await u.read();if(m)break;const p=(d+h).split(/\r?\n/);d=p.pop()??"";for(const f of p)a(l,"output",f)}}catch(h){a(l,"runtime",`Output stopped: ${V(h)}`)}finally{d&&a(l,"output",d),u?.releaseLock()}})()},note:(l,c)=>a(l,"runtime",c),recent(l,c){if(c<=0)return[];const u=[];for(const d of t)d.serviceId===l&&(u.push(d.text),u.length>c&&u.shift());return u},stream(l){let c;return new ReadableStream({start(u){c={wanted:d=>l===void 0||d.serviceId===l,controller:u,dropped:0};for(const d of t)c.wanted(d)&&u.enqueue(d);i?u.close():r.add(c)},cancel(){c&&r.delete(c)}},new CountQueuingStrategy({highWaterMark:n}))},close(){i=!0;for(const l of r)l.controller.close();r.clear()}}}function nr(){let e;return{get pending(){return e!==void 0},schedule(t,n){clearTimeout(e),e=setTimeout(()=>{e=void 0,n()},t)},cancel(){clearTimeout(e),e=void 0}}}function rr(e,t){return t===void 0?`Exited with code ${e}.`:new RegExp(`^Exited with code ${e}\\b`).test(t)?t:`Exited with code ${e} before ready: ${t}`}function sr(e){const{spec:t,logs:n}=e,r=Zt(t),i=Xt(t),s=r.timeoutMs??e.readinessTimeoutMs,o=Re(),a=Mn(t.id,g=>{e.onStateChange(g),o.emit()}),l=nr(),c=(g,R,S=!1,D)=>({serviceId:t.id,phase:g,message:R,exitCode:D,willRestart:S});let u,d,h=!1,m=!1,p=0,f=0,_,$,y,E,k=c("stopped","Not started.");function N(){const g={controller:new AbortController};u=g,d=g,h=!1,v(g)}async function v(g){a.transition("preparing");try{await _e(e.dependencies(),{signal:g.controller.signal,timeoutMs:e.dependencyTimeoutMs})}catch(A){const U=A instanceof J?`Dependency "${A.error.serviceId}" is not available: ${A.error.message}`:`Dependencies not ready: ${V(A)}`;return O(g,{phase:"dependency",message:U})}if(u!==g)return;const R=e.registry.resolve(t);if(!R.ok)return O(g,{phase:"declined",message:R.reason});if($&&await ie($,{ms:e.stopTimeoutMs,onTimeout:()=>{},signal:g.controller.signal,onAbort:()=>{}}),u!==g)return;a.transition("starting");let S;try{g.handlePromise=Promise.resolve(R.provider.start(t,{env:e.env,signal:g.controller.signal,security:e.security,projectId:e.projectId})),S=await g.handlePromise}catch(A){return O(g,{phase:"start",message:V(A)})}if(g.handle=S,u!==g){g.abandoned?$=nn(S):S.output.cancel().catch(()=>{});return}g.drained=n.pipe(t.id,S.output),$=S.wait();const D=S.wait().then(async A=>(g.exitCode=A,y=A,await T(g,A),A));D.then(A=>x(g,A));try{const A=r.kind==="exit-zero"?S.ready().then(()=>w(g,S,D)):S.ready();await ie(A,{ms:s,onTimeout:()=>{throw new Error(`Not ready after ${s}ms (${r.kind} readiness).`)},signal:g.controller.signal})}catch(A){if(u!==g)return;const U=V(A);if(g.exitCode!==void 0||await he(S,0)!==void 0){g.readinessReason=U;return}return u!==g?void 0:O(g,{phase:"readiness",message:U})}u===g&&P(g)}async function w(g,R,S){(g.exitCode!==void 0||await he(R,0)!==void 0)&&await S}function T(g,R){const S=g.drained;if(!S)return Promise.resolve();const D=e.stopTimeoutMs,A=U=>(n.note(t.id,`Output could not be read to its end: ${V(U)}`),!0);return g.outputDone??=ie(S.then(()=>!0,A),{ms:D,onTimeout:()=>!1}).then(U=>{U||n.note(t.id,`Output did not end within ${D}ms of the exit (code ${R}); later lines may follow.`)})}function P(g){g.readyAt=Date.now(),E=void 0,a.transition("ready"),h=!0,a.transition("running"),g.completed&&b(g)}function x(g,R){if(u===g){if(r.kind==="exit-zero"&&R===0){g.completed=!0,a.state==="running"?b(g):a.state==="starting"&&P(g);return}O(g,{phase:"exit",message:rr(R,g.readinessReason),exitCode:R,clean:a.state==="running"&&R===0})}}function b(g){u=void 0,g.controller.abort(),n.note(t.id,"Completed."),a.transition("stopped")}function O(g,R){if(u!==g)return;u=void 0,g.controller.abort(),g.handle&&g.exitCode===void 0&&g.handle.kill("SIGKILL"),Ye(e.processes,e.security),g.readyAt!==void 0&&Date.now()-g.readyAt>=e.stableAfterMs&&(p=0);const D=R.phase==="declined"||R.phase==="dependency"?{restart:!1}:Fn(i,r.kind,R.exitCode??1,p,e.restart),A=c(R.phase,R.message,D.restart,R.exitCode);h=!1,k=A,D.restart&&l.schedule(D.delayMs,N),a.transition(R.clean?"stopped":"failed"),R.clean?n.note(t.id,"Exited with code 0."):(E=A,n.note(t.id,`Failed (${R.phase}): ${R.message}`),e.onError(A)),D.restart&&(p+=1,n.note(t.id,`Restarting in ${D.delayMs}ms (${i}, attempt ${p}).`))}async function q(){l.cancel();const g=u;if(u=void 0,h=!1,k=c("stopped","Stopped."),me.has(a.state)){a.transition("stopping");const R=g?await tn(g,e.stopTimeoutMs):void 0;if(R&&($=R.wait()),R&&g){const S=g.exitCode??await he(R,0);S!==void 0&&await T(g,S)}Ye(e.processes,e.security),a.transition("stopped")}else a.state==="failed"?a.transition("stopped"):o.emit()}const I={id:t.id,async start(){const g=f;if(_&&await _,g!==f)throw new J(c("stopped","Stopped before it started."));return!h&&!me.has(a.state)&&!l.pending&&(p=0,N()),_e([I])},stop(){return f+=1,_??=q().finally(()=>_=void 0),_},async restart(){m=!0;try{const g=I.stop(),R=f;if(await g,R!==f)throw new J(c("stopped","Stopped while restarting."));p=0,N()}finally{m=!1,o.emit()}return _e([I])},readiness:()=>h?"ready":me.has(a.state)||l.pending||m?"pending":"down",failure:()=>k,onChange:g=>o.on(g),outputDrained:()=>d?.exitCode===void 0?Promise.resolve():T(d,d.exitCode),url:()=>u?.handle?.url(),database:()=>u?.handle?.database,snapshot:()=>({id:t.id,type:t.type,runtime:t.runtime,role:en(t),state:a.state,port:t.port,url:u?.handle?.url(),restarts:p,exitCode:y,error:E})};return I}class Ot extends Error{failures;constructor(t){super(`Services failed to start: ${t.map(n=>`${n.serviceId} (${n.message})`).join("; ")}`),this.failures=t,this.name="ApplicationStartError"}}const te={readinessTimeoutMs:12e4,dependencyTimeoutMs:6e5,stopTimeoutMs:5e3,stableAfterMs:1e4},ir=e=>"resolve"in e;async function st(e){const n=(await Promise.allSettled(e.map(([,r])=>r))).flatMap((r,i)=>{if(r.status==="fulfilled")return[];const s=r.reason instanceof J?r.reason.error:{serviceId:e[i][0],phase:"start",message:V(r.reason),willRestart:!1};return s.phase==="stopped"?[]:[s]});if(n.length>0)throw new Ot(n)}function or(e){const t=e.name!==void 0,n=t?JSON.stringify(e.name):e.services.map(s=>`${s.id}\0${s.root??"/"}`).sort().join(""),r=Sn("sha256").digest(new TextEncoder().encode(n)),i=Array.from(r.subarray(0,8),s=>s.toString(16).padStart(2,"0")).join("");return`app:${e.projectId}:${t?"named-":""}${i}`}function Li(e,t){const n=vn(e),r=ir(t.providers)?t.providers:jn(t.providers),i=tr({history:t.logHistory,readerBuffer:t.logReaderBuffer}),s=Re(),o=Re(),a=new Map;let l=!1;const c=or(e),u=e.name!==void 0,d=(w,T)=>{const P=r.resolve(w);return P.ok?P.provider.databaseCredentials?.(w,T):void 0},h=t.processes??t.runtime,m=t.portPolicy??t.runtime.portPolicy,p=t.runtime.listenHttp?.bind(t.runtime),f=t.hostRelay&&p?Xn({applicationId:c,services:e.services,relay:t.hostRelay,listen:p}):void 0,_=(w,T)=>{const P=f?.baseUrl(T.id,w);return P?{baseUrl:P}:void 0};try{for(const w of n.startOrder){const T=n.dependenciesOf(w).map(P=>a.get(P));a.set(w,sr({spec:e.services.find(P=>P.id===w),env:rn(e,w,{databaseCredentials:d,aiEndpoint:_}),registry:r,logs:i,onStateChange:P=>s.emit(P),onError:P=>o.emit(P),dependencies:()=>T,readinessTimeoutMs:t.readinessTimeoutMs??te.readinessTimeoutMs,dependencyTimeoutMs:t.dependencyTimeoutMs??te.dependencyTimeoutMs,stopTimeoutMs:t.stopTimeoutMs??te.stopTimeoutMs,restart:t.restart??{},stableAfterMs:t.stableAfterMs??te.stableAfterMs,security:Object.freeze({applicationId:c,serviceId:w}),projectId:e.projectId,processes:h}))}}catch(w){throw f?.close(),w}const $=w=>{const T=a.get(w);if(!T)throw new Error(`No service "${w}" in this application.`);return T},y=()=>{if(l)throw new Error("This application runtime was disposed.")};let E,k;const N=()=>{f?.open(),E??=m.register(c,e),e.ingress?.routes.length&&(k??=t.runtime.registerIngress?.(c,e))},v=async()=>{const w=E;k?.(),k=void 0;for(const T of n.stopOrder)await $(T).stop();f?.close(),!(u&&(!w||w!==E))&&(h.killApplication(c),u&&t.runtime.forgetApplication?.(c),E?.(),E=void 0)};return{projectId:e.projectId,applicationId:c,async start(){y();const w=Gn(e.services,r);if(!w.ok){const T=w.declined.map(({serviceId:P,reason:x})=>({serviceId:P,phase:"declined",message:x,willRestart:!1}));throw T.forEach(P=>o.emit(P)),new Ot(T)}N(),await st(n.startOrder.map(T=>[T,$(T).start()]))},stop:v,async restart(w){y();const T=$(w);u&&N(),await st([[w,T.restart()]])},async dispose(){l||(l=!0,await v(),f?.close(),u||t.runtime.forgetApplication?.(c),await Promise.all([...a.values()].map(w=>w.outputDrained())),i.close())},getService:w=>a.get(w)?.snapshot(),listServices:()=>n.startOrder.map(w=>$(w).snapshot()),diagnostics:()=>Hn(n.startOrder.map(w=>$(w).snapshot()),i),getUrl:w=>a.get(w)?.url(),logs:w=>i.stream(w),onStateChange:w=>s.on(w),onError:w=>o.on(w),database(w){const T=$(w);if(e.services.find(x=>x.id===w)?.type!=="database")throw new Error(`Service "${w}" is not a database.`);const P=async()=>T.database()??Promise.reject(new Error(`Database "${w}" is not running.`));return{export:async()=>(await P()).export(),import:async x=>(await P()).import(x),reset:async()=>(await P()).reset()}}}}function ar(e){return Promise.reject(new Error("Connection vault delivery is not implemented (ticket #6999)."))}async function*Mi(e){const t=e.getReader();let n=!1;try{for(;;){const{done:r,value:i}=await t.read();if(r){n=!0;return}yield i}}finally{n||await t.cancel().catch(()=>{}),t.releaseLock()}}function Ui(e,t){return{async*forwardAi(n){if(!t.has(n.resourceId))throw new Error(`AI resource "${n.resourceId}" is not available to this runtime.`);const r=t.get(n.resourceId),i=r&&r.length>0?r:void 0;if(i){if(n.models&&n.models.length>0&&!n.models.every(o=>i.includes(o)))throw new Error(`AI models for "${n.resourceId}" exceed this runtime's allowlist.`);const s=Rt(n.body,i);if(!s.ok)throw new Error(s.message)}yield*e.forwardAi({...n,...i?{models:n.models&&n.models.length>0?n.models:i}:{}})},connectionSecrets:ar}}const lr="0.5.16",Fi=`https://cdn.jsdelivr.net/npm/@electric-sql/pglite@${lr}/dist/index.js`,cr="314.0.7",ur=`https://cdn.jsdelivr.net/pyodide/v${cr}/full/`;let K;const dr=e=>e.endsWith("/")?e:`${e}/`;async function fr(e){const t=globalThis;if(typeof t.importScripts=="function")try{if(t.importScripts(`${e}pyodide.js`),t.loadPyodide)return t.loadPyodide}catch{}return(await sn(()=>import(`${e}pyodide.mjs`),[],import.meta.url)).loadPyodide}async function ji(e={}){const t=dr(e.indexURL??ur);if(K?.indexURL!==t){const r=fr(t);K={indexURL:t,load:r},r.catch(()=>{K?.load===r&&(K=void 0)})}const n=()=>{};return(await K.load)({indexURL:t,env:e.env,stdout:n,stderr:n})}const Oe="/bfwc-artifacts";function pr(e){const t=[];for(const n of e.matchAll(/(?:pure Python 3 wheel|pure Python wheel|wheel compatible with Pyodide)[^:'"]*:?\s*((?:['"][^'"]+['"](?:,\s*)?)+)/gi))for(const r of n[1].matchAll(/['"]([^'"]+)['"]/g))t.push(bt(r[1].split(/[<>=!~;[ ]/)[0]));return[...new Set(t)]}const $r=e=>e instanceof Error?e.message:String(e);async function it(e,t,n){const r=e.toPy(n);try{await e.runPythonAsync(`import micropip
${t}`,{globals:r})}finally{r.destroy?.()}}async function Ne(e,t,n={}){const r=on(t,n.provided),i={installed:[],provided:r.provided,declined:[...r.declined]};let s=r.install;if(!s.length)return i;const o=n.log??(()=>{});await e.loadPackage("micropip",{messageCallback:()=>{},errorCallback:o});const a=n.indexUrls?.length?[...n.indexUrls]:void 0;for(;;)try{return await it(e,"await micropip.install(specs, index_urls=index_urls)",{specs:s.map(l=>l.spec),index_urls:a}),i.installed.push(...s.map(l=>l.name)),i}catch(l){const c=pr($r(l)).filter(h=>!i.declined.some(m=>m.name===h));if(!c.length)throw l;for(const h of c)i.declined.push({name:h,reason:an(h)});const u=new Set(s.filter(h=>c.includes(h.name)).map(h=>h.name)),d=c.filter(h=>!u.has(h));for(const h of d)await it(e,'micropip.add_mock_package(name, "0.0.0")',{name:h});if(s=s.filter(h=>!u.has(h.name)),!s.length)return i}}function hr(e){const t=[];e.installed.length&&t.push(`Successfully installed ${e.installed.join(" ")}`),e.provided.length&&t.push(`Provided by the runtime (not installed): ${e.provided.join(" ")}`);for(const{reason:n}of e.declined)t.push(`Declined: ${n}`);return t}const G="/project",mr=new Set(["node_modules",".git"]),gr=50,ue=e=>e.split("/").some(t=>mr.has(t)),L=e=>e==="/"?G:C(G,e);function oe(e){const t=Me(e);return t===G?"/":t.startsWith(`${G}/`)?t.slice(G.length):void 0}const _r=new TextDecoder("utf-8",{fatal:!0,ignoreBOM:!0});function wr(e){try{return _r.decode(e)}catch{return e.slice()}}const ee=(e,t)=>e.analyzePath(t).exists,$e=(e,t)=>ee(e,t)&&e.isDir(e.stat(t).mode),ae=(e,t)=>ee(e,t)&&!e.isDir(e.stat(t).mode),Nt=(e,t)=>t.startsWith("/")?t:C(e.cwd(),t),Ge=(e,t)=>e.readdir(t).filter(n=>n!=="."&&n!=="..");function de(e,t){if(ee(e,t)){if(!$e(e,t))return e.unlink(t);for(const n of Ge(e,t))de(e,`${t}/${n}`);e.rmdir(t)}}function Be(e,t){t.mkdirTree(G);for(const n of e.explicitDirectories())ue(n)||t.mkdirTree(L(n));for(const n of e.list()){if(ue(n))continue;const r=L(n);t.mkdirTree(pe(r)),t.writeFile(r,e.readFile(n)??"")}}function He(e,t){for(const n of t){if(ue(n.path))continue;const r=L(n.path);n.op==="write"?(e.mkdirTree(pe(r)),$e(e,r)&&de(e,r),e.writeFile(r,n.content)):n.op==="mkdir"?e.mkdirTree(r):de(e,r)}}function At(e,t,n=()=>!1){const r=new Set;let i=[],s=!1,o=0,a;const l=(f,_)=>{const $=L(f);return _==="mkdir"||_==="remove"?[{op:_,path:f}]:ee(e,$)?$e(e,$)?_==="write"?[]:[{op:"mkdir",path:f},...Ge(e,$).flatMap(y=>l(C(f,y),"tree"))]:[{op:"write",path:f,content:wr(e.readFile($))}]:[]},c=()=>{if(s=!1,!i.length)return;const f=i;i=[];const _=f.flatMap(({op:$,path:y})=>l(y,$)).filter($=>!n($.path));_.length&&t(_)},u=(f,_)=>{const $=oe(_);if(!(o||$===void 0||$==="/"||n($)||ue($))){if(f==="write"){let y;for(const E of i)E.path===$&&(y=E);if(y?.op==="write")return}i.push({op:f,path:$}),s||(s=!0,queueMicrotask(c))}},d=()=>{for(const f of r)u("write",f)},h={openedForWrite(f){!o&&oe(f)!==void 0&&r.add(f)},written(f){o||oe(f)===void 0||(r.add(f),clearTimeout(a),a=setTimeout(d,gr))},closed(f){r.delete(f)&&u("write",f)},madeDirectory:f=>u("mkdir",f),symlinked:f=>u("tree",f),deleted:f=>u("remove",f),moved(f,_){u("remove",f),u("tree",_)}},m=e.truncate.bind(e),p=e.ftruncate.bind(e);return e.truncate=(f,_)=>{m(f,_),typeof f=="string"&&u("write",Nt(e,f))},e.ftruncate=(f,_)=>{p(f,_);const $=e.getStream(f)?.path;$&&u("write",$)},{events:h,tracker:{quietly(f){o++;try{f()}finally{o--}},flush(){clearTimeout(a),d(),c()}}}}const ne=L,Gi=oe;function yr(e,t){Be(e,t)}function br(e,t){He(e,t)}const Er=579,vr=e=>e.includes("/__pycache__")||e.endsWith(".pyc");function Sr(e,t){const{tracker:n,events:r}=At(e,t,vr),i={onOpenFile:((s,o)=>{o&Er&&r.openedForWrite(s)}),onWriteToFile:(s=>r.written(s)),onCloseFile:(s=>r.closed(s)),onMakeDirectory:(s=>r.madeDirectory(s)),onMakeSymlink:((s,o)=>r.symlinked(o)),onDeletePath:(s=>r.deleted(s)),onMovePath:((s,o)=>r.moved(s,o))};return Object.assign(e.trackingDelegate,i),n}const Ct=e=>import(e),Ae=(e,t)=>e===t||e.startsWith(t==="/"?"/":`${t}/`);function kr(e,t,n){const r=Me(t.root??`/opt/bfwc-extensions/${n}`);if(Ae(r,G)||Ae(G,r))throw new Error(`Python extension ${e.moduleUrl}: root ${r} overlaps the project (${G}); extensions are installed outside it.`);return r}function Tr(e,t,n){const r=C(t,n);if(n.startsWith("/")||!Ae(r,t)||r===t)throw new Error(`Python extension ${e.moduleUrl}: file "${n}" is outside its root ${t}.`);return r}async function Pr(e,t,n=Ct){const r=new Set,i=new Set;for(const[s,o]of t.entries()){const l=(await n(o.moduleUrl))[o.exportName];if(typeof l!="function")throw new Error(`Python extension ${o.moduleUrl} has no function export "${o.exportName}".`);const c=await l()??{},u=Object.entries(c.files??{}),d=u.length?kr(o,c,s):void 0,h=u.map(([m,p])=>[Tr(o,d,m),p]);for(const[m,p]of Object.entries(c.jsModules??{}))e.registerJsModule(m,p);for(const[m,p]of h)e.FS.mkdirTree(m.slice(0,m.lastIndexOf("/"))||"/"),e.FS.writeFile(m,p);d&&e.runPython(`import sys
if ${JSON.stringify(d)} not in sys.path: sys.path.insert(0, ${JSON.stringify(d)})`);for(const m of c.provides??[])r.add(bt(m));for(const m of c.imports??(c.provides??[]).map(p=>p.replace(/-/g,"_")))i.add(m)}return{packages:r,imports:i}}function Rr(e){const t={};for(const[n,r]of e){const i=n.toLowerCase(),s=t[i];t[i]=s===void 0?r:Array.isArray(s)?[...s,r]:[s,r]}return t}const Or=e=>JSON.stringify(Object.entries(e.headers??{}));function It(e){const t=e.handle,n=e.disconnect,r=e.close,i={interface:e.interface,app:String(e.label),port:Number(e.port)};let s=1;return{spec:i,handle:a=>new Promise((l,c)=>{const u=s++;let d,h=!1;const m={head(p,f){d=kn(()=>{h||n(u)}),l({status:p,headers:Rr(JSON.parse(f)),body:d.stream})},chunk(p){if(!(!d||d.push(p.slice())))return d.ready()},end(p){h=!0,p?d?.fail(new Error(p)):d?.end()}};t(u,a.method,a.url,Or(a),a.body??void 0,m).then(()=>{d||c(new Error("The Python app finished without a response."))},p=>{d?d.fail(p):c(p)})}),async close(){try{await r()}finally{e.destroy?.()}}}}async function Nr(e,t){const n=e.pyimport("bfwc.serve").start_server;return It(await n(t.interface,t.app,t.port,!!t.factory,t.appDir))}async function Ar(e){const t=e.pyimport("bfwc.serve").start_requested;return It(await t())}function We(e,t){let n=new Tt,r,i,s,o,a=!1;const l=f=>{if(!a){r?.flush(),a=!0,s!==void 0&&e({type:"unlisten",port:s});for(const _ of o?.listening??[])e({type:"unlisten",port:_});o?.closeAll(),e({type:"exit",code:f})}},c={post:e,io:{stdout:f=>!a&&e({type:"stdout",data:f}),stderr:f=>!a&&e({type:"stderr",data:f})},get exited(){return a},exit:l,mounted(f){n=void 0,r=f},get takenPorts(){return d.taken}},u=async(f,_=ln(f))=>{const $=i;i=void 0,d.cancelAll();try{o?.stop()}catch{}try{await $?.close()}finally{l(_)}},d=Tn({post:e,handlerFor:f=>i&&f===s?i.handle:o?.handlerFor(f),onListenFailed(f){if(f===s)s=void 0;else if(!o?.listening.has(f))return;c.io.stderr(h.addressInUse(f)),u("SIGTERM",1)}}),h=t(c),m=f=>{n?Pn(n,f):r?.apply(f)};async function p(f){const{snapshot:_}=f;_.pack?tt(n,_):m(_.ops);for(const k of f.ports)d.taken.add(k);const $=h.plan(f,n);if(!$.ok)return c.io.stderr($.message),l($.code);if($.port!==void 0&&d.taken.has($.port))return c.io.stderr(h.addressInUse($.port)),l(1);const y=await $.run(n);if(y.kind==="exited")return l(y.code);if(y.kind==="running")return o=y.ports,l(await y.done);const{port:E}=y.server;if(a||d.taken.has(E))return await y.server.close(),a||c.io.stderr(h.addressInUse(E)),l(1);i=y.server,s=E,d.taken.add(E),e({type:"listen",port:E}),c.io.stderr(y.banner)}return{receive(f){if(!(d.receive(f)||h.receive?.(f)))switch(f.type){case"prime":return tt(n,f.snapshot),e({type:"primed"});case"start":p(f).catch(_=>{c.io.stderr(`${_ instanceof Error?_.stack??_.message:String(_)}
`),l(1)});return;case"fs":return m(f.ops);case"kill":return void u(f.signal);case"stdin":return h.stdin?.(f.data);case"socket-open":case"socket-accept":return e({type:"socket-close",connId:f.connId});default:return}}}}const Cr=String.raw`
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
`,Ir=String.raw`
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
`,xr=String.raw`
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
`,Dr=String.raw`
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
`,qr=String.raw`
import os

ARTIFACT_DIR = ${JSON.stringify(Oe)}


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
`,Lr=String.raw`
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
`,Mr=String.raw`
class UvicornWorker:
    """Named by gunicorn's -k option; the runtime reads it from the command line and serves ASGI."""
`,Ur=String.raw`
"""The browser runtime serves WSGI apps itself; gunicorn is importable but never runs."""
__version__ = "0.0.0+bfwc"
version_info = (0, 0, 0)
`,we="/opt/bfwc",Fr={"bfwc/__init__.py":"","bfwc/run.py":Cr,"bfwc/serve.py":Ir,"bfwc/threads.py":Dr,"bfwc/training.py":qr,"bfwc/vsocket.py":xr,"uvicorn/__init__.py":Lr,"uvicorn/workers.py":Mr,"gunicorn/__init__.py":Ur};function jr(e){for(const[t,n]of Object.entries(Fr)){const r=`${we}/${t}`;e.FS.mkdirTree(r.slice(0,r.lastIndexOf("/"))),e.FS.writeFile(r,n)}e.runPython(`import sys
if ${JSON.stringify(we)} not in sys.path: sys.path.insert(0, ${JSON.stringify(we)})`)}const Gr=new TextDecoder;function Ve(e,t){return n=>{const r=j(t,n);if(!(!e.FS.analyzePath(r).exists||e.FS.isDir(e.FS.stat(r).mode)))return Gr.decode(e.FS.readFile(r))}}const xt=e=>e.map(un).filter(t=>!!t),Dt=e=>[e.PIP_INDEX_URL,...(e.PIP_EXTRA_INDEX_URL??"").split(/\s+/)].filter(t=>!!t);async function ye(e,t,n,r){const i=e.toPy({kind:t,target:n,argv:[...r]});try{const s=await e.runPythonAsync(`from bfwc.run import run_main
run_main(kind, target, argv)`,{globals:i});return s==="serve"?"serve":typeof s=="number"?s:0}finally{i.destroy?.()}}async function ot(e,t,n){if(t)try{const r=e.pyimport("pyodide.code").find_imports,i=r(t),s=i.toJs?.()??[];i.destroy?.();const o=s.filter(a=>!n.provided.imports.has(a.split(".")[0]));if(!o.length)return;await e.loadPackagesFromImports(o.map(a=>`import ${a}`).join(`
`),{messageCallback:()=>{},errorCallback:a=>n.io.stderr(`${a}
`)})}catch(r){n.io.stderr(`${r instanceof Error?r.message:String(r)}
`)}}async function Br(e,t,n){const r=o=>n.io.stderr(`${o}
`),i=o=>o.declined.forEach(({reason:a})=>r(`Declined: ${a}`));for(const o of n.installs)try{i(await Ne(e,xt(o.specs),{indexUrls:o.indexUrls,log:r,provided:n.provided.packages}))}catch(a){r(`Warning: could not repeat this session's earlier pip install of ${o.specs.join(" ")}: ${a instanceof Error?a.message.trim().split(`
`).pop():String(a)}`)}const s=Et(Ve(e,n.cwd),t);s.length&&i(await Ne(e,s,{indexUrls:Dt(n.env),log:r,provided:n.provided.packages})),e.pyimport("bfwc.threads").install()}async function Hr(e,t,n){const r=Ve(e,n.cwd),i=t.projects.flatMap(c=>{const u=j(n.cwd,c),d=Et(r,u);return d.length||n.io.stderr(`${c}: no dependencies declared (pyproject.toml [project] dependencies or requirements.txt); its own code runs from the project directory as is.
`),d}),s=[...xt(t.packages),...t.files.flatMap(c=>cn(r,j(n.cwd,c))),...i],o=[...t.indexUrls,...Dt(n.env)],a=await Ne(e,s,{indexUrls:o,log:c=>n.io.stderr(`${c}
`),provided:n.provided.packages});for(const c of hr(a))(c.startsWith("Declined")?n.io.stderr:n.io.stdout)(`${c}
`);const l=s.filter(c=>a.installed.includes(c.name)).map(c=>c.spec);return l.length&&n.io.installed?.({specs:l,indexUrls:o}),a.declined.length?1:0}async function Wr(e,t,n){const r=a=>({kind:"exited",code:a});if(t.kind==="install")return e.pyimport("bfwc.threads").install(),r(await Hr(e,t,n));const i=t.kind==="serve"&&t.server.appDir?j(n.cwd,t.server.appDir):n.cwd;if(await Br(e,i,n),t.kind==="serve")return{kind:"serving",server:await Nr(e,t.server)};const s=Ve(e,n.cwd);let o;return t.kind==="script"?(await ot(e,s(t.path),n),o=await ye(e,"script",t.path,t.argv)):t.kind==="code"?(await ot(e,t.code,n),o=await ye(e,"code",t.code,t.argv)):o=await ye(e,"module",t.module,t.argv),o==="serve"?{kind:"serving",server:await Ar(e)}:r(o)}const qt=64*1024;class Vr{channel;highWaterMark;queue=[];unacked=0;ended=!1;constructor(t,n,r=qt){this.channel=t,this.highWaterMark=r,t.manualFlowControl(),t.onData(i=>{this.queue.push(i),n()}),t.onConsumed(i=>{this.unacked=Math.max(0,this.unacked-i),this.unacked<=this.highWaterMark&&n()}),t.onClose(()=>{this.ended=!0,n()})}get writable(){return this.unacked<=this.highWaterMark}tryRecv(t){const n=this.queue.shift();if(!n)return this.ended?null:void 0;const r=n.byteLength>t?n.subarray(0,t):n;return r!==n&&this.queue.unshift(n.subarray(t)),this.channel.closed||this.channel.consumed(r.byteLength),r}send(t){this.channel.send(t),this.unacked+=t.byteLength}close(){this.ended=!0,this.queue.length=0,this.channel.close()}}const Qr=new Set(["localhost","127.0.0.1","::1","0.0.0.0",""]),at=e=>{const t=e.wakeReader;e.wakeReader=void 0,t?.();for(const n of e.wakeSenders.splice(0))n()};function zr(e,t=qt){const n=new Map;let r=1;const i=s=>{const o=n.get(s);if(!o)throw new Error(`Bad file descriptor: connection ${s} is closed.`);return o};return{async connect(s,o){if(!Qr.has(s.toLowerCase()))throw new Error(`connect ECONNREFUSED ${s}:${o} (only localhost is reachable in the browser runtime)`);const a=await e(o);if(!a)throw new Error(`connect ECONNREFUSED ${s}:${o}`);const l=r++,c={wakeSenders:[]},u=Object.assign(c,{endpoint:new Vr(a,()=>at(c),t)});return n.set(l,u),l},async send(s,o){const a=i(s),{endpoint:l}=a;if(l.ended)throw new Error("Broken pipe: the connection is closed.");for(l.send(o);!l.writable&&!l.ended;)await new Promise(c=>a.wakeSenders.push(c))},async recv(s,o){const a=i(s);for(;;){const l=a.endpoint.tryRecv(o);if(l!==void 0)return l;await new Promise(c=>a.wakeReader=c)}},close(s){const o=n.get(s);o&&(o.endpoint.close(),at(o),n.delete(s))}}}function Kr(e){const t=je(e);return{transport:zr(n=>t.dial(n)),receive:n=>t.receive(n)}}const Yr="_bfwc_tcp",le="timeout",lt=e=>new Promise(t=>setTimeout(()=>t(le),e));function Jr(e){const t=new Map;return{async connect(n,r,i){const s=e.connect(n,r);if(i==null)return s;const o=await Promise.race([s,lt(i)]);if(o===le)throw s.then(a=>e.close(a),()=>{}),new Error("timed out");return o},send:(n,r)=>Promise.resolve(e.send(n,r.slice())),async recv(n,r,i){const s=t.get(n)??e.recv(n,r);t.set(n,s);const o=i==null?await s:await Promise.race([s,lt(i)]);return o===le?le:(t.delete(n),o??void 0)},shutdown:n=>e.shutdown?.(n),close(n){t.delete(n),e.close(n)}}}function Zr(e,t){e.registerJsModule(Yr,Jr(t)),e.runPython(`import bfwc.vsocket
bfwc.vsocket.install()`)}const Xr="_bfwc_training",es=50,ts=12e4;function*Lt(e,t,n=""){for(const r of e.readdir(t)){if(r==="."||r==="..")continue;const i=`${t}/${r}`,s=n?`${n}/${r}`:r,{mode:o}=e.lstat(i);e.isLink(o)||(e.isDir(o)?yield*Lt(e,i,s):e.isFile(o)&&(yield[s,i]))}}const ns=e=>e.analyzePath(Oe).exists?[...Lt(e,Oe)]:[];function rs(e){let t=!1,n,r=0,i=0;const s=new Map;async function o(a=!1){if(!n)return{ok:!1,error:"Not a training process.",confirmed:!1};const{py:l,options:c}=n,u=++r;let d;try{if(d=ns(l.FS),a&&d.length===0)return{ok:!0,confirmed:!1};for(const[m,p]of d){const f=l.FS.readFile(p);e({type:"training-artifact",saveId:u,path:m,bytes:f},[f.buffer])}}catch(m){return{ok:!1,error:`Could not read the artifacts: ${m instanceof Error?m.message:String(m)}`,confirmed:!1}}const h=c.acks?new Promise(m=>{s.set(u,m),setTimeout(()=>s.get(u)===m&&(s.delete(u),m({ok:!1,error:"The page did not acknowledge the save.",confirmed:!1})),ts)}):void 0;return e({type:"training-saved",saveId:u,files:d.length}),h??{ok:!0,confirmed:!1}}return{receive(a){return Rn(a)?a.type==="checkpoint"?(t=!0,!0):(s.get(a.saveId)?.(a.superseded?{ok:!0,confirmed:!1,superseded:!0}:{ok:a.ok,error:a.error,confirmed:a.ok}),s.delete(a.saveId),!0):!1},install(a,l){n={py:a,options:l,cell:l.flag?new Int32Array(l.flag):void 0};const c=n.cell;a.registerJsModule(Xr,{checkpoint_requested:()=>t||c!==void 0&&Atomics.load(c,0)!==0,should_yield:()=>{if(c||t)return!1;const u=Date.now();return u-i<es?!1:(i=u,!0)},tick:()=>new Promise(u=>setTimeout(u,0)),save:()=>o().then(u=>({error:u.ok?"":u.error??"The save failed.",confirmed:u.confirmed}))})},async saveAtExit(a){if(!n)return;const l=await o(!0);l.ok||a(`bfwc.training: the artifacts were not saved: ${l.error??"unknown error"}
`)}}}const ss=e=>`[Errno 98] error while attempting to bind on address ('0.0.0.0', ${e}): address already in use
`,is=e=>/fatal error/i.test(e instanceof Error?e.message:String(e));function Bi(e){const t=[],n=new TextDecoder,r=e.tcp?void 0:Kr(e.post),i=e.tcp??r.transport,s=rs((a,l)=>e.post(a,l)),o=a=>t.push(...a.split(/(?<=\n)/).filter(Boolean));return We(e.post,a=>{async function l(u,d){const h={...u.env,PYTHONDONTWRITEBYTECODE:"1",PYTHONUNBUFFERED:"1",PWD:ne(u.cwd)},m=await e.loadPyodide({indexURL:u.python?.indexURL,env:h}),p=k=>({write:N=>(a.io[k](N.slice()),N.length),isatty:!1});m.setStdout(p("stdout")),m.setStderr(p("stderr")),m.setStdin({stdin:()=>t.shift()??null,isatty:!1}),jr(m),Zr(m,i);const f=u.python?.training;f&&s.install(m,f);const _=await Pr(m,u.python?.extensions??[],e.importModule??Ct);yr(d,m.FS);const $=Sr(m.FS,k=>{a.exited||e.post({type:"fs",ops:k})});a.mounted({apply:k=>$.quietly(()=>br(m.FS,k)),flush:()=>$.flush()});const y=m.pyimport("bfwc.run").bootstrap,E=m.toPy(h);try{y(E,ne(u.cwd))}finally{E.destroy?.()}return{py:m,provided:_}}async function c(u,d,h){const{py:m,provided:p}=await l(u,h);if(a.exited)return{kind:"exited",code:0};const f=await Wr(m,d,{cwd:ne(u.cwd),env:u.env,io:{stdout:a.io.stdout,stderr:a.io.stderr,installed:$=>e.post({type:"python-installed",...$})},installs:u.python?.installs??[],provided:p});if(f.kind==="exited")return s.saveAtExit(a.io.stderr).then(()=>f);const _=f.server;return{kind:"serving",server:{port:_.spec.port,handle:os(_,a),close:()=>_.close()},banner:`Serving ${_.spec.interface.toUpperCase()} app ${_.spec.app} on http://localhost:${_.spec.port} (request-driven)
`}}return{addressInUse:ss,plan(u){const d=dn(u.command,u.args,u.env);if(!d.ok)return{ok:!1,message:`${u.command}: ${d.reason}
`,code:2};const h=fn(d.invocation,ne);return{ok:!0,port:h.kind==="serve"?h.server.port:void 0,run:m=>c(u,h,m)}},stdin:u=>o(u===null?n.decode():typeof u=="string"?u:n.decode(u,{stream:!0})),receive:u=>s.receive(u)||!!r?.receive(u)}})}function os(e,t){return n=>e.handle(n).catch(r=>{throw is(r)&&(t.io.stderr(`${r instanceof Error?r.message:String(r)}
`),t.exit(1)),r})}const as=3,ls=64,cs=512;function us(e){return typeof e=="string"?/[wa+]/.test(e):(e&as)!==0||(e&(ls|cs))!==0}function Mt(e,t){const{tracker:n,events:r}=At(e,t),i=o=>Nt(e,o),s={open:e.open,write:e.write,close:e.close,mkdir:e.mkdir,unlink:e.unlink,rmdir:e.rmdir,rename:e.rename,symlink:e.symlink};return e.open=function(o,a,l){const c=s.open.call(this,o,a,l);return us(a)&&c.path&&r.openedForWrite(c.path),c},e.write=function(o,...a){const l=s.write.call(this,o,...a);return o.path&&r.written(o.path),l},e.close=function(o){const a=o.path;s.close.call(this,o),a&&r.closed(a)},e.mkdir=function(o,a){const l=s.mkdir.call(this,o,a);return r.madeDirectory(i(o)),l},e.unlink=function(o){s.unlink.call(this,o),r.deleted(i(o))},e.rmdir=function(o){s.rmdir.call(this,o),r.deleted(i(o))},e.rename=function(o,a){s.rename.call(this,o,a),r.moved(i(o),i(a))},e.symlink=function(o,a){const l=s.symlink.call(this,o,a);return r.symlinked(i(a)),l},n}const Ce=e=>`'${e.replace(/\\/g,"\\\\").replace(/'/g,"\\'")}'`;function Q(e,t){return e==null?"null":typeof e=="boolean"||typeof e=="number"?JSON.stringify(e):typeof e=="string"?t?.(e)??Ce(e):Array.isArray(e)?`[${e.map(n=>Q(n,t)).join(", ")}]`:`[${Object.entries(e).map(([n,r])=>`${Q(n)} => ${Q(r,t)}`).join(", ")}]`}const ds=String.raw`<?php
// Generated by the BuilderForce WebContainers PHP runtime (composer install).
require_once __DIR__ . '/composer/ClassLoader.php';
require_once __DIR__ . '/composer/InstalledVersions.php';
return \Composer\Autoload\ClassLoader::bfwcBoot(require __DIR__ . '/composer/autoload_bfwc.php');
`,fs=String.raw`<?php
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
`,ps=String.raw`<?php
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
`,$s=/^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_\x80-￿][A-Za-z0-9_\x80-￿]*)/gm,hs=/^\s*namespace\s+([A-Za-z_\\][A-Za-z0-9_\\]*)\s*[;{]/m;function ms(e){const t=e.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*(\/\/|#).*$/gm,""),n=hs.exec(t)?.[1];return[...t.matchAll($s)].map(r=>n?`${n}\\${r[2]}`:r[2])}function be(e,t,n,r,i){if(!i)return;const s=a=>C(n,r,a);for(const[a,l]of Object.entries(i["psr-4"]??{}))(e.psr4[a]??=[]).push(...[l].flat().map(s));for(const[a,l]of Object.entries(i["psr-0"]??{}))(e.psr0[a]??=[]).push(...[l].flat().map(s));for(const a of i.files??[])e.files.push(s(a));const o=(i["exclude-from-classmap"]??[]).map(s);for(const a of i.classmap??[]){const l=s(a),c=t.isDir(l)?t.list(l).filter(u=>/\.(php|inc|hh)$/.test(u)):[l];for(const u of c)if(!o.some(d=>u.startsWith(d)))for(const d of ms(t.read(u)??""))e.classmap[d]??=u}}const gs=e=>t=>t===e||t.startsWith(`${e}/`)?`$baseDir . ${Q(t.slice(e.length))}`:void 0;function _s(e){const t=new Map(e.map(s=>[s.name.toLowerCase(),s])),n=new Set,r=[],i=(s,o)=>{const a=s.name.toLowerCase();if(!(n.has(a)||o.has(a))){o.add(a);for(const l of Object.keys(s.require??{}).sort()){const c=t.get(l.toLowerCase());c&&i(c,o)}o.delete(a),n.add(a),r.push(s)}};for(const s of[...e].sort((o,a)=>o.name.localeCompare(a.name)))i(s,new Set);return r}function ct(e,t,n,r,i){const s={psr4:{},psr0:{},classmap:{},files:[]};be(s,e,t,"",n.autoload),i.dev&&be(s,e,t,"",n["autoload-dev"]);const o=s.files.splice(0);for(const d of _s(r))be(s,e,t,`vendor/${d.name}`,d.autoload);s.files.push(...o);const a=C(t,"vendor"),l=gs(t);e.write(C(a,"autoload.php"),ds),e.write(C(a,"composer/ClassLoader.php"),fs),e.write(C(a,"composer/InstalledVersions.php"),ps),e.write(C(a,"composer/autoload_bfwc.php"),`<?php
// Generated by the BuilderForce WebContainers PHP runtime.
$baseDir = dirname(__DIR__, 2);
return ${Q(s,l)};
`),e.write(C(a,"composer/installed.json"),`${JSON.stringify({packages:r,dev:i.dev,"dev-package-names":[...i.devPackages]},null,4)}
`);const c=Object.fromEntries(r.map(d=>[d.name,{pretty_version:d.version,version:d.version_normalized??d.version,reference:d.dist?.reference??d.source?.reference??null,type:d.type??"library",install_path:C(a,d.name),aliases:[],dev_requirement:i.devPackages.has(d.name)}])),u={name:n.name??"__root__",pretty_version:n.version??"dev-main",version:n.version??"dev-main",reference:null,type:"project",install_path:t,aliases:[],dev:i.dev};e.write(C(a,"composer/installed.php"),`<?php
$baseDir = dirname(__DIR__, 2);
return ${Q({root:u,versions:{...c,[u.name]:{...u,dev_requirement:!1}}},l)};
`)}const ws=/^[a-z0-9](?:[_.-]?[a-z0-9]+)*\/[a-z0-9](?:(?:[_.]?|-{0,2})[a-z0-9]+)*$/;class Qe extends Error{}const Ut=e=>ws.test(e)&&!Ft(e),Ft=e=>e.split("/").some(t=>t==="."||t===".."||t===""),ze=(e,t)=>new Qe(`Invalid package name "${e}" in ${t}: Composer names are vendor/package, lower-case letters, digits and [_.-] separators.`);function z(e,t){const n=e.toLowerCase();if(ce(n)||Ut(n))return n;throw ze(e,t)}function Ie(e,t){const n=typeof e=="string"?e.toLowerCase():"";if(Ut(n))return n;throw ze(String(e),t)}function Ee(e,t){return C(e,"vendor",Ie(t,"a vendor path"))}function ys(e){if(Ft(e))throw ze(e,"a repository URL");return e.split("/").map(encodeURIComponent).join("/")}function bs(e){const n=(Array.isArray(e.repositories)?e.repositories:Object.entries(e.repositories??{}).map(([r,i])=>i===!1?{type:`${r}: false`}:i)).map(r=>r).filter(r=>!(r?.type==="composer"&&typeof r.url=="string"&&/^https:\/\/(repo\.)?packagist\.org\/?$/.test(r.url))).map(r=>typeof r?.type=="string"?r.type:"unknown");if(n.length)return`composer.json declares repositories of type ${[...new Set(n)].join(", ")}, which the PHP runtime does not support (it installs from Packagist, or the host's php.composer.repositoryUrl, only).`}function ut(e){const t=[];for(const n of e){const r=/^([^:=\s]+)[:=](.+)$/.exec(n);r?t.push({name:z(r[1],"composer require"),constraint:r[2]}):!n.includes("/")&&t.length&&t[t.length-1].constraint===void 0?t[t.length-1].constraint=n:t.push({name:z(n,"composer require")})}return t}function Es(e,t){const n=new Map;for(const s of t.values())for(const o of[...Object.keys(s.replace??{}),...Object.keys(s.provide??{})])n.set(o.toLowerCase(),s.name);const r=new Set,i=Object.keys(e.require??{}).map(s=>s.toLowerCase());for(;i.length;){const s=i.shift(),o=t.get(s)??t.get(n.get(s)??"");!o||r.has(o.name)||(r.add(o.name),i.push(...Object.keys(o.require??{}).map(a=>a.toLowerCase())))}return r}function vs(e,t){return`${JSON.stringify({_readme:["This file locks the dependencies of your project to a known state","Written by the BuilderForce WebContainers PHP runtime"],...e,aliases:[],"minimum-stability":t.minimumStability,"stability-flags":{},"prefer-stable":t.preferStable,"prefer-lowest":!1,platform:{},"platform-dev":{},"plugin-api-version":"2.6.0"},null,4)}
`}class B extends Error{}const xe=e=>Ue(e.version_normalized??e.version),dt=e=>Object.entries(e.require??{}).map(([t,n])=>({name:z(t,`${e.name}'s require`),constraint:n,from:e.name})),ft=e=>[...Object.keys(e.replace??{}),...Object.keys(e.provide??{})].map(t=>t.toLowerCase());function pt(e,t,n){return jt(e,t,n)[0]}function jt(e,t,n,r){const i=t.reduce((l,c)=>c.stability&&Je({stability:l},c.stability)?c.stability:l,n.minimumStability),s=e.map(l=>({pkg:l,version:xe(l)})).filter(l=>!!l.version&&Je(l.version,i)&&t.every(c=>c.test(l.version))).sort((l,c)=>pn(c.version,l.version)),o=n.preferStable?[...s.filter(l=>l.version.stability==="stable"),...s.filter(l=>l.version.stability!=="stable")]:s,a=r===void 0?-1:o.findIndex(l=>l.pkg.version===r);return a>0&&o.unshift(...o.splice(a,1)),o.map(l=>l.pkg)}function $t(e,t){return t.map(n=>{const r=St(n.constraint);if(!r)throw new B(`Cannot read the version constraint "${n.constraint}" on ${e} (required by ${n.from}).`);return r})}async function Ss(e,t,n,r={}){const i=new Set(ft(r)),s={steps:n.maxSteps??2e4};let o="",a=-1;const l=(p,f)=>{p>=a&&(o=f,a=p)},c=new Map,u=async p=>(c.has(p)||c.set(p,await t.versions(p)),c.get(p)),d=p=>{const f=[{from:"root",conflict:r.conflict},...[...p.values()].map(_=>({from:_.name,conflict:_.conflict}))];for(const{from:_,conflict:$}of f)for(const[y,E]of Object.entries($??{})){const k=y.toLowerCase(),N=St(E),v=p.get(k),w=v&&xe(v);if(w&&N?.test(w))return`${_} conflicts with ${v.name} ${E}`;for(const T of p.values()){const P={...T.provide,...T.replace},x=Object.entries(P).find(([O])=>O.toLowerCase()===k)?.[1];if(x===void 0)continue;const b=Ue(x==="self.version"?T.version_normalized??T.version:x.replace(/^[=\s]+/,""));if(b&&N?.test(b))return`${_} conflicts with ${k} ${E} (${T.name} ${x==="self.version"?"replaces/provides it":`provides ${x}`})`}}},h=async p=>{if(--s.steps<0)throw new B("Dependency resolution took too long; pin the conflicting packages in composer.json.");const f=new Map;for(const v of[...e,...[...p.values()].flatMap(dt)])ce(v.name)||f.set(v.name,[...f.get(v.name)??[],v]);const _=new Set([...i,...[...p.values()].flatMap(ft)]);for(const[v,w]of p){const T=f.get(v)??[],P=xe(w),x=$t(v,T),b=T.find((O,q)=>!x[q].test(P));if(b){l(p.size,`${v} ${w.version} was chosen, but ${b.from} requires ${v} ${b.constraint}.`);return}}const $=d(p);if($){l(p.size,`${$}.`);return}const y=[...f.keys()].filter(v=>!p.has(v)&&!_.has(v));let E;for(const v of y)if(await u(v)){E=v;break}if(E===void 0){if(!y.length)return p;const v=y[0];l(p.size,`Package ${v} (required by ${f.get(v).map(w=>w.from).join(", ")}) was not found in the repository, and no chosen package provides or replaces it.`);return}const k=f.get(E),N=jt(await u(E),$t(E,k),n,n.preferred?.get(E));if(!N.length){l(p.size,`No version of ${E} satisfies ${k.map(v=>`${v.constraint} (required by ${v.from})`).join(" and ")} at minimum-stability ${n.minimumStability}.`);return}for(const v of N){const w=n.platform&&Object.entries(v.require??{}).map(([P,x])=>ce(P.toLowerCase())?vt(P,x,n.platform):void 0).find(Boolean);if(w){l(p.size,`${v.name} ${v.version} is declined: ${w}`);continue}try{dt(v)}catch(P){if(!(P instanceof Qe))throw P;l(p.size,`${v.name} ${v.version} is skipped: ${P.message}`);continue}const T=await h(new Map([...p,[E,v]]));if(T)return T}},m=await h(new Map);if(!m)throw new B(o||"No installable set of packages satisfies composer.json.");return{packages:m}}function ks(e,t){return[...Object.entries(e.require??{}),...t?[]:Object.entries(e["require-dev"]??{})].map(([r,i])=>({name:r.toLowerCase(),constraint:i,from:"root"}))}class H extends Error{}const Ts=["pre-install-cmd","post-install-cmd","pre-update-cmd","post-update-cmd","post-autoload-dump","post-root-package-install","post-create-project-cmd"],re=(e,t)=>{try{return JSON.parse(e)}catch(n){throw new H(`${t} does not contain valid JSON: ${n instanceof Error?n.message:String(n)}`)}};function ve(e,t,n,r){return[...Object.entries({...e.require,...n?e["require-dev"]:{}}).map(([o,a])=>({name:o,constraint:a,from:"your project"})),...t.flatMap(o=>Object.entries(o.require??{}).map(([a,l])=>({name:a,constraint:l,from:o.name})))].flatMap(({name:o,constraint:a,from:l})=>{const c=ce(o.toLowerCase())?vt(o,a,r):void 0;return c?[`${l} requires ${o} ${a}: ${c}`]:[]})}async function Ps(e,t){const{files:n,projectDir:r}=t,i=C(r,"composer.json"),s=C(r,"composer.lock"),o=C(r,"vendor/composer/installed.json"),a=n.read(i),l=n.read(s),c=!e.noDev;try{if(a===void 0&&e.command!=="require")throw new H(`Composer could not find a composer.json file in ${r}`);const u=re(a??"{}",i),d=bs(u);if(d)throw new H(d);for(const b of["require","require-dev","replace","provide","conflict"])for(const O of Object.keys(u[b]??{}))z(O,`composer.json ${b}`);const m=(()=>{const b=n.read(o);if(b===void 0)return{packages:[],devNames:[]};const O=re(b,o);for(const q of O.packages??[])Ie(q.name,o);return{packages:O.packages??[],devNames:O["dev-package-names"]??[]}})();if(e.command==="dump-autoload"){const{packages:b,devNames:O}=m,q=new Set(O);return ct(n,r,u,c?b:b.filter(I=>!q.has(I.name)),{dev:c,devPackages:c?q:new Set}),t.out(`Generating autoload files
Generated autoload files
`),0}const p={minimumStability:$n(u["minimum-stability"]),preferStable:!!u["prefer-stable"]};if(e.command==="require"){const b=e.dev?"require-dev":"require";for(const{name:O,constraint:q}of ut(e.packages)){let I=q;if(!I){const g=await t.source.versions(O),R=g?.filter(U=>e.ignorePlatformReqs||!ve({},[U],!1,t.platform).length),S=R&&pt(R,[],p),D=!S&&g&&pt(g,[],p);if(D)throw new B(`${D.name} ${D.version} is declined: ${ve({},[D],!1,t.platform).join("; ")}`);const A=S&&Ue(S.version_normalized??S.version);if(!A||A.branch)throw new B(`Could not find a stable version of package ${O}.`);I=`^${A.parts[0]}.${A.parts[1]}`}u[b]={...u[b],[O]:I},t.err(`./composer.json has been updated (${O}: ${I})
`)}}const f=`${JSON.stringify(u,null,4)}
`;let _=e.command==="install"&&l!==void 0?re(l,s):void 0,$=!1;if(_){t.err("Installing dependencies from lock file"+(c?" (including require-dev)":"")+`
`);for(const b of[..._.packages??[],..._["packages-dev"]??[]])Ie(b.name,s);_["content-hash"]&&_["content-hash"]!==await t.contentHash(a??f)&&t.err("Warning: The lock file is not up to date with the latest changes in composer.json. Run `composer update`.\n")}else{t.err(e.command==="install"?`No composer.lock file present. Updating dependencies to latest instead of installing from lock file.
`:`Updating dependencies
`);const b=e.command==="require"?ut(e.packages).map(S=>S.name):e.packages.map(S=>z(S,"composer update")),O=b.length&&l!==void 0?re(l,s):void 0,q=new Map([...O?.packages??[],...O?.["packages-dev"]??[]].filter(S=>!b.includes(S.name)).map(S=>[S.name,S.version])),I=await Ss(ks(u,!1),t.source,{...p,preferred:q,platform:e.ignorePlatformReqs?void 0:t.platform},u);for(const S of I.packages.values())t.err(`  - Locking ${S.name} (${S.version})
`);const g=Es(u,I.packages),R=[...I.packages.values()].sort((S,D)=>S.name.localeCompare(D.name));_={"content-hash":await t.contentHash(f),packages:R.filter(S=>g.has(S.name)),"packages-dev":R.filter(S=>!g.has(S.name))},$=!0}const y=[..._.packages??[],...c?_["packages-dev"]??[]:[]],E=new Set(c?(_["packages-dev"]??[]).map(b=>b.name):[]),k=e.ignorePlatformReqs?[]:ve(u,y,c,t.platform);if(k.length)throw new H(`Your requirements could not be resolved to an installable set of packages.
${k.map(b=>`  - Declined: ${b}`).join(`
`)}`);e.command==="require"&&n.write(i,f),$&&(n.write(s,vs(_,p)),t.err(`Writing lock file
`));const N=new Map(m.packages.map(b=>[b.name,b])),v=(b,O)=>!!b&&b.version===O.version&&(b.dist?.reference??null)===(O.dist?.reference??null)&&n.isDir(Ee(r,O.name)),w=y.filter(b=>!v(N.get(b.name),b)),T=[...N.keys()].filter(b=>!y.some(O=>O.name===b));t.err(`Package operations: ${w.length} install${w.length===1?"":"s"}, 0 updates, ${T.length} removal${T.length===1?"":"s"}
`);const P=[];for(const b of w){t.err(`  - Downloading ${b.name} (${b.version})
`);const O=await t.source.files(b);for(const q of O.keys())if(q.split("/").some(I=>I===".."||I==="."||I===""))throw new H(`${b.name} ${b.version} holds a file outside its directory ("${q}").`);P.push([b,O])}for(const b of T)n.remove(Ee(r,b)),t.err(`  - Removing ${b}
`);for(const[b,O]of P){const q=Ee(r,b.name);t.err(`  - Installing ${b.name} (${b.version})
`),n.remove(q);for(const[I,g]of O)n.write(C(q,I),g);b.type==="composer-plugin"&&t.err(`    ${b.name} is a Composer plugin; plugins do not run in the PHP runtime.
`)}!w.length&&!T.length&&t.err(`Nothing to install, update or remove
`),t.err(`Generating autoload files
`),ct(n,r,u,y,{dev:c,devPackages:E});const x=Ts.filter(b=>u.scripts?.[b]!==void 0);return x.length&&t.err(`Composer scripts do not run in the PHP runtime (${x.join(", ")}); run their commands yourself if needed.
`),0}catch(u){(e.command==="require"||e.command==="update")&&(a===void 0?n.remove(i):n.read(i)!==a&&n.write(i,a),l===void 0?n.remove(s):n.read(s)!==l&&n.write(s,l));const d=u instanceof B||u instanceof H||u instanceof Qe,h=u instanceof B?`Your requirements could not be resolved to an installable set of packages.
  `:"";return t.err(`${h}${u instanceof Error?u.message:String(u)}
`),d?2:1}}const Rs="https://packagist.org/packages/{name}.json",Os="https://cdn.jsdelivr.net/gh/",Ns="https://data.jsdelivr.com/v1/packages/gh/";function As(e){const t=[];let n={};for(const r of e){const i={...n};for(const[s,o]of Object.entries(r))o==="__unset"?delete i[s]:i[s]=o;t.push(i),n=i}return t}function Cs(e,t){const n=t;if(n.package?.versions)return Object.values(n.package.versions).map(i=>({...i,name:e}));const r=n.packages?.[e];if(Array.isArray(r))return(n.minified?As(r):r).map(i=>({...i,name:e}));if(r)return Object.values(r).map(i=>({...i,name:e}))}function ht(e){const t=e&&/^https:\/\/(?:api\.)?github\.com\/(?:repos\/)?([^/]+)\/([^/]+?)(?:\.git)?(?:\/|$)/.exec(e);return t?{owner:t[1],repo:t[2]}:void 0}const W={maxEntries:5e4,maxTotalBytes:256*1024*1024,maxEntryBytes:64*1024*1024},De=128*1024*1024;class F extends Error{}function Is(e){const t=new Tt;try{On(t,e,"/",W)}catch(o){throw o instanceof Nn?new F(o.message):o}const n=t.list(),r=new Set(n.map(o=>o.split("/")[1])),i=r.size===1&&n.every(o=>o.split("/").length>2)?`/${[...r][0]}/`:"/",s=new Map;for(const o of n){const a=t.readFile(o);s.set(o.slice(i.length),typeof a=="string"?new TextEncoder().encode(a):a??new Uint8Array)}return s}async function qe(e,t){const n=await e(t);if(!n.ok)throw new Error(`GET ${t}: ${n.status} ${n.statusText}`);return n}async function fe(e,t,n){const r=Number(e.headers.get("content-length"));if(r>t)throw new F(`${n} is ${r} bytes, over the ${t}-byte limit.`);if(!e.body)return new Uint8Array(await e.arrayBuffer());const i=e.body.getReader(),s=[];let o=0;for(;;){const{value:c,done:u}=await i.read();if(u)break;if(o+=c.byteLength,o>t)throw await i.cancel(),new F(`${n} exceeds the ${t}-byte limit.`);s.push(c)}const a=new Uint8Array(o);let l=0;for(const c of s)a.set(c,l),l+=c.byteLength;return a}async function xs(e,t,n){if(!t)return;const i=[...new Uint8Array(await crypto.subtle.digest("SHA-1",e))].map(s=>s.toString(16).padStart(2,"0")).join("");if(i!==t.toLowerCase())throw new F(`${n}: checksum mismatch (sha1 ${i}, metadata says ${t}).`)}function Ds(e,t){let n;try{n=new URL(e)}catch{throw new F(`${t}: dist URL "${e}" is not an absolute URL.`)}const r=n.hostname==="localhost"||n.hostname==="[::1]"||/^127\./.test(n.hostname);if(n.protocol!=="https:"&&!(n.protocol==="http:"&&r))throw new F(`${t}: dist URL "${e}" is not https.`)}const qs=/^[A-Za-z0-9._-]+$/;async function Ls(e,t,n,r){if(![t,n,r].every(l=>qs.test(l)))throw new F(`Refusing GitHub source ${t}/${n}@${r}: not a plain repository and commit.`);const s=(JSON.parse(new TextDecoder().decode(await fe(await qe(e,`${Ns}${t}/${n}@${r}?structure=flat`),De,"The jsDelivr listing"))).files??[]).map(l=>l.name);if(s.length>W.maxEntries)throw new F(`${t}/${n} has ${s.length} files, over the ${W.maxEntries}-entry limit.`);for(const l of s)if(!l.startsWith("/")||l.split("/").some(c=>c===".."||c==="."))throw new F(`Refusing file "${l}" in ${t}/${n}.`);const o=new Map;let a=0;for(let l=0;l<s.length;l+=8)await Promise.all(s.slice(l,l+8).map(async c=>{const u=await fe(await qe(e,`${Os}${t}/${n}@${r}${c.split("/").map(encodeURIComponent).join("/")}`),W.maxEntryBytes,c);if(a+=u.byteLength,a>W.maxTotalBytes)throw new F(`${t}/${n} exceeds the ${W.maxTotalBytes}-byte limit.`);o.set(c.slice(1),u)}));return o}function Ms(e={}){const t=e.fetch??((i,s)=>fetch(i,s)),n=e.repositoryUrl??Rs,r=new Map;return{versions(i){let s;try{s=z(i,"a package request")}catch(a){return Promise.reject(a)}let o=r.get(s);return o||(o=(async()=>{const a=await t(n.replace("{name}",ys(s)));if(a.status!==404){if(!a.ok)throw new Error(`Package metadata for ${s}: ${a.status} ${a.statusText}`);return Cs(s,JSON.parse(new TextDecoder().decode(await fe(a,De,`Package metadata for ${s}`))))}})(),r.set(s,o)),o},async files(i){const s=i.dist,o=ht(s?.url)??ht(i.source?.url??void 0),a=s?.reference??i.source?.reference,l=`${i.name} ${i.version}`;if(s?.url&&(s.type??"zip")==="zip"){Ds(s.url,l);const c=e.distProxy?`${e.distProxy}${encodeURIComponent(s.url)}`:s.url;let u;try{u=await qe(t,c)}catch(d){if(!o||!a||e.distProxy)throw d}if(u){const d=await fe(u,De,l);return await xs(d,s.shasum,l),Is(d)}}if(o&&a)return Ls(t,o.owner,o.repo,a);throw new Error(`${l} has no zip dist or GitHub source the PHP runtime can fetch.`)}}}const Gt=e=>e instanceof ArrayBuffer?new Uint8Array(e):new Uint8Array(e.buffer,e.byteOffset,e.byteLength);function Us(e){const t=e.getReader();return new ReadableStream({async pull(n){const{value:r,done:i}=await t.read();if(i)return n.close();const s=Gt(r);s.byteLength&&n.enqueue(s.slice())},cancel:n=>t.cancel(n)})}async function Bt(e,t){const n=e.getReader();for(;;){const{value:r,done:i}=await n.read();if(i)return;const s=Gt(r);s.byteLength&&t(s.slice())}}async function Ht(e,t){const n=new TextDecoder;await Bt(e,i=>{const s=n.decode(i,{stream:!0});s&&t(s)});const r=n.decode();r&&t(r)}const se="/bfwc/php-server-front.php",Wt="x-bfwc-router-declined";function Fs(e){return["<?php",...Object.entries(e).map(([n,r])=>`ini_set(${Ce(n)}, ${Ce(r)});`),"if (($_SERVER['HTTPS'] ?? '') === 'off') unset($_SERVER['HTTPS']);","if ((require $_SERVER['SCRIPT_FILENAME']) === false && !headers_sent()) header('X-Bfwc-Router-Declined: 1');",""].join(`
`)}const js=e=>/\.[^/]+$/.test(e);function Gs(e,t,n){const r=Me(e),i=l=>l==="/"?t:C(t,l),s=(l,c,u)=>l.endsWith(".php")?{kind:"script",file:l,scriptName:c,pathInfo:u}:{kind:"file",file:l},o=l=>["index.php","index.html"].map(c=>({url:C(l,c),file:C(i(l),c)})).find(({file:c})=>n.isFile(c));if(n.isFile(i(r)))return s(i(r),r);if(n.isDir(i(r))){const l=o(r);if(l)return s(l.file,l.url)}const a=r.split("/").filter(Boolean);for(let l=a.length-1;l>0;l--){const c=`/${a.slice(0,l).join("/")}`;if(c.endsWith(".php")&&n.isFile(i(c)))return s(i(c),c,`/${a.slice(l).join("/")}`)}if(js(r))return{kind:"missing"};for(let l=a.length;l>=0;l--){const c=`/${a.slice(0,l).join("/")}`;if(!n.isDir(i(c)))continue;const u=o(c);if(u)return s(u.file,u.url,r===c?void 0:r.slice(c==="/"?0:c.length)||void 0)}return{kind:"missing"}}const mt=e=>({status:404,headers:{"content-type":"text/html; charset=UTF-8"},body:kt(new TextEncoder().encode(`<!doctype html><html><head><title>404 Not Found</title></head><body><h1>Not Found</h1><p>The requested resource <code>${e.replace(/[<>&"]/g,"")}</code> was not found on this server.</p></body></html>`))});function Bs(e){const t={};for(const[n,r]of Object.entries(e)){const i=n.toLowerCase();i===Wt||!r.length||(t[i]=r.length===1?r[0]:[...r])}return t}async function Hs(e,t){const{php:n,files:r,docroot:i,router:s}=t;r.mkdirTree(se.slice(0,se.lastIndexOf("/"))),r.write(se,Fs(e.ini)),n.chdir(i);const o=e.host.replace(/^\[|\]$/g,""),a=`${o.includes(":")?`[${o}]`:o}:${e.port}`,l=async(d,h)=>{const m=d.url.includes("?")?d.url.slice(d.url.indexOf("?")+1):"",p={DOCUMENT_ROOT:i,SCRIPT_FILENAME:h.file,SCRIPT_NAME:h.scriptName,PHP_SELF:h.scriptName+(h.pathInfo??""),SERVER_NAME:o,SERVER_PORT:String(e.port),SERVER_PROTOCOL:"HTTP/1.1",SERVER_SOFTWARE:`PHP ${t.phpVersion} Development Server (php-wasm, BuilderForce WebContainers)`,REMOTE_ADDR:"127.0.0.1",QUERY_STRING:m};return h.pathInfo&&(p.PATH_INFO=h.pathInfo),n.runStream({scriptPath:se,relativeUri:d.url,method:d.method.toUpperCase(),headers:{host:a,...d.headers},protocol:"http",body:d.body??void 0,env:t.env,$_SERVER:p})},c=async(d,h,m)=>{if(m.kind==="missing")return mt(h);if(m.kind==="file")return{status:200,headers:{"content-type":An(hn(m.file))},body:kt(r.read(m.file))};const p=await l(d,m);Ht(p.stderr,t.log).catch(()=>{});const[f,_]=await Promise.all([p.httpStatusCode,p.headers]);return _[Wt]?.length?(p.stdout.cancel(),"declined"):{status:f,headers:Bs(_),body:Us(p.stdout)}};return{spec:e,handle:async d=>{const h=d.url.split("?")[0].split("#")[0];let m;try{m=decodeURIComponent(h)||"/"}catch{return nt(400,"Bad Request")}try{let p=s?await c(d,m,{kind:"script",file:s,scriptName:s.startsWith(`${i}/`)?s.slice(i.length):`/${s.split("/").pop()}`}):"declined";return p==="declined"&&(p=await c(d,m,Gs(m,i,r)),p==="declined"&&(p=mt(m))),t.log(`[${p.status}]: ${d.method.toUpperCase()} ${d.url}
`),p}catch(p){const f=p instanceof Error?p.message:String(p);return t.log(`[500]: ${d.method.toUpperCase()} ${d.url} - ${f}
`),nt(500,`PHP failed to handle the request: ${f}`)}}}}const Z=$e;function Ws(e){const t=r=>Ge(e,r).flatMap(i=>Z(e,C(r,i))?t(C(r,i)):[C(r,i)]);return{read:r=>ae(e,r)?new TextDecoder().decode(e.readFile(r)):void 0,write(r,i){e.mkdirTree(pe(r)),e.writeFile(r,i)},isDir:r=>Z(e,r),list:r=>Z(e,r)?t(r):[],remove:r=>de(e,r)}}async function Vt(e,t){const n=await e.php.run({code:t});if(n.exitCode!==0)throw new Error(`PHP failed: ${n.errors||n.text}`);return n.text}const Vs=e=>`<?php
$c = json_decode(base64_decode('${Cn(new TextEncoder().encode(e))}'), true) ?: [];
$keys = ['name', 'version', 'require', 'require-dev', 'conflict', 'replace', 'provide', 'minimum-stability', 'prefer-stable', 'repositories', 'extra'];
$r = array_intersect_key($c, array_flip($keys));
if (isset($c['config']['platform'])) { $r['config']['platform'] = $c['config']['platform']; }
ksort($r);
echo md5(json_encode($r));`;async function Qt(e,t){const[n,r]=JSON.parse(await Vt(e,'<?php echo json_encode([PHP_VERSION, array_map("strtolower", get_loaded_extensions())]);')),i={phpVersion:n,extensions:new Set(r)};return t.platformKnown?.(i),i}async function Qs(e,t,n){const r=await Qt(e,n),i=t.workingDir?j(n.cwd,t.workingDir):n.cwd;return Ps(t,{files:Ws(e.module.FS),source:Ms({...n.composer,fetch:n.fetch}),platform:r,projectDir:i,contentHash:s=>Vt(e,Vs(s)),out:s=>n.io.stdout(s),err:s=>n.io.stderr(s)})}async function zs(e,t,n){const{php:r,module:i}=e;if(t.kind==="composer")return{kind:"exited",code:await Qs(e,t,n)};if(t.kind==="serve"){await r.setSapiName("cli-server");const o=(await Qt(e,n)).phpVersion,a=t.server.docroot?j(n.cwd,t.server.docroot):n.cwd;if(!Z(i.FS,a))return n.io.stderr(`Directory ${t.server.docroot} does not exist.
`),{kind:"exited",code:1};const l=t.server.routerIfPresent?j(n.cwd,t.server.routerIfPresent):void 0,c=t.server.router?j(n.cwd,t.server.router):l&&ae(i.FS,l)?l:void 0;if(c&&!ae(i.FS,c))return n.io.stderr(`Could not open input file: ${t.server.router}
`),{kind:"exited",code:1};const u=await Hs(t.server,{php:r,files:{isFile:d=>ae(i.FS,d),isDir:d=>Z(i.FS,d),read:d=>i.FS.readFile(d),write:(d,h)=>i.FS.writeFile(d,h),mkdirTree:d=>i.FS.mkdirTree(d)},docroot:a,router:c,env:{...n.env},log:d=>n.io.stderr(d),phpVersion:o});return{kind:"serving",server:{port:u.spec.port,handle:u.handle,close:async()=>{}},banner:`[${new Date().toUTCString()}] PHP ${o} Development Server (http://${t.server.host}:${t.server.port}) started (request-driven)
`}}const s=await r.cli(["php",...t.argv],{env:{...n.env}});return await Promise.all([Bt(s.stdout,o=>n.io.stdout(o)),Ht(s.stderr,o=>n.io.stderr(o))]),{kind:"exited",code:await s.exitCode}}const Ks=String.raw`<?php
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
`,Ys=String.raw`<?php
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
`,Js=String.raw`<?php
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
`,Zs=String.raw`<?php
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
`,Xs=String.raw`<?php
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
`,ei=String.raw`<?php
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
`,ti=String.raw`<?php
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
`,ni=String.raw`<?php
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
`,X="/bfwc",Se="/internal/shared/auto_prepend_file.php",ri=`<?php
spl_autoload_register(static function (string $class): void {
    // Class names are case-insensitive: keys are lower-case, and so is the lookup (PDOPgsql finds pdopgsql).
    static $files = ['bfwc\\pgsql\\wire' => 'wire.php', 'bfwc\\pgsql\\exception' => 'wire.php', 'bfwc\\pgsql\\pdo' => 'pdo.php', 'bfwc\\pgsql\\statement' => 'statement.php', 'bfwc\\pgsql\\rewriter' => 'rewriter.php', 'pdo\\pgsql' => 'pdo-pgsql.php', 'bfwc\\pgsql\\pg' => 'pg.php', 'pgsql\\connection' => 'pg.php', 'pgsql\\result' => 'pg.php'];
    $file = $files[strtolower($class)] ?? null;
    if ($file !== null) {
        require_once '${X}/pgsql/' . $file;
    }
});
require_once '${X}/pgsql/includes.php';
if (!function_exists('pg_connect')) {
    require_once '${X}/pgsql/functions.php';
}
\\Bfwc\\Pgsql\\Includes::register();
if (\\Bfwc\\Pgsql\\Includes::rewritesPrimary()) {
    require \\Bfwc\\Pgsql\\Includes::$primary;
    exit;
}
`,si={"prepend.php":ri,"pgsql/wire.php":ni,"pgsql/pdo.php":Js,"pgsql/statement.php":ti,"pgsql/includes.php":Ks,"pgsql/rewriter.php":ei,"pgsql/functions.php":Zs,"pgsql/pg.php":Xs,"pgsql/pdo-pgsql.php":Ys};function ii(e){for(const[r,i]of Object.entries(si)){const s=`${X}/${r}`;e.mkdirTree(s.slice(0,s.lastIndexOf("/"))),e.writeFile(s,i)}const t=`
require_once '${X}/prepend.php';
`,n=ee(e,Se)?new TextDecoder().decode(e.readFile(Se)):`<?php
`;n.includes(t)||e.writeFile(Se,`${n.replace(/\?>\s*$/,"")}${t}`)}const oi=e=>/^127\./.test(e)||e==="0.0.0.0"||e==="::1"||e==="localhost",ai=/^bfwc-tcp:\/\/\[?([^\]]*)\]?:(\d+)$/,ke=0,Te=1,gt=2,Y=3;function li(e){return class{url;CONNECTING=ke;OPEN=Te;CLOSING=gt;CLOSED=Y;readyState=ke;binaryType="arraybuffer";onopen=null;onmessage=null;onclose=null;onerror=null;listeners=new Map;channel;constructor(n){this.url=n;const r=ai.exec(n),i=r?.[1]??"",s=Number(r?.[2]);if(!r||!oi(i)){queueMicrotask(()=>this.fail());return}e(s).then(o=>{if(!o)return this.fail();if(this.readyState!==ke)return o.close();this.channel=o,this.readyState=Te,o.onData(a=>this.emit("message",a)),o.onClose(()=>this.ended()),this.emit("open")},()=>this.fail())}send(n){if(this.readyState!==Te||!this.channel)return;const r=n instanceof ArrayBuffer?new Uint8Array(n):new Uint8Array(n.buffer,n.byteOffset,n.byteLength);this.channel.send(r.slice())}setSocketOpt(){}close(){this.readyState===gt||this.readyState===Y||(this.channel?.close(),this.ended())}on(n,r){return this.add(n,r,!1,!1)}once(n,r){return this.add(n,r,!0,!1)}addEventListener(n,r){this.add(n,r,!1,!0)}removeListener(n,r){return this.listeners.set(n,(this.listeners.get(n)??[]).filter(i=>i.listener!==r)),this}off(n,r){return this.removeListener(n,r)}removeEventListener(n,r){this.removeListener(n,r)}add(n,r,i,s){return this.listeners.set(n,[...this.listeners.get(n)??[],{listener:r,once:i,dom:s}]),this}emit(n,r){const i=this.listeners.get(n)??[];this.listeners.set(n,i.filter(l=>!l.once));const s=r?r.slice().buffer:void 0,o={type:n,target:this,data:s};for(const{listener:l,dom:c}of i)c?l(o):r?l(r,!0):l();const a={open:this.onopen,message:this.onmessage,close:this.onclose,error:this.onerror}[n];a?.(o)}ended(){this.readyState!==Y&&(this.readyState=Y,this.channel=void 0,queueMicrotask(()=>this.emit("close")))}fail(){this.readyState!==Y&&(this.emit("error"),this.ended())}}}function ci(e,t){const n=e.websocket??={};n.url=(i,s,o)=>`bfwc-tcp://${s.includes(":")?`[${s}]`:s}:${o}`,n.subprotocol="binary";const r=li(t);n.decorator=()=>r}const ui=(e,t)=>`[${new Date().toUTCString()}] Failed to listen on ${e}:${t} (reason: Address already in use)
`;function Wi(e){const t=e.dial?void 0:je(e.post),n=e.dial??(i=>t.dial(i));let r="localhost";return We(e.post,i=>{async function s(a,l){const c=await e.loadPhp({baseUrl:a.php?.baseUrl,phpVersion:Ze(a.php?.phpVersion)});ci(c.module,n),ii(c.module.FS),Be(l,c.module.FS);const u=Mt(c.module.FS,d=>{i.exited||e.post({type:"fs",ops:d})});return i.mounted({apply:d=>u.quietly(()=>He(c.module.FS,d)),flush:()=>u.flush()}),c.php.chdir(L(a.cwd)),c}async function o(a,l,c,u){const d=await s(a,c);return u.exited?{kind:"exited",code:0}:zs(d,l,{cwd:L(a.cwd),env:a.env,io:u.io,composer:a.php?.composer,fetch:e.fetch,platformKnown:h=>e.post({type:"php-platform",phpVersion:h.phpVersion,extensions:[...h.extensions]})})}return{addressInUse:a=>ui(r,a),plan(a,l){const c=mn(a.command,a.args,gn(a.env,a.cwd,l));if(!c.ok)return{ok:!1,message:`${a.command}: ${c.reason}
`,code:1};try{Ze(a.php?.phpVersion)}catch(d){return{ok:!1,message:`${d.message}
`,code:1}}const u=_n(c.invocation,L);return u.kind==="serve"&&(r=u.server.host),{ok:!0,port:u.kind==="serve"?u.server.port:void 0,run:d=>o(a,u,d,i)}},receive:a=>!!t?.receive(a)}})}function di(e){return[...e.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(t=>t[1]??t[2]??t[3])}function fi(e,t,n,r){if(n===null)return{ok:!0};const i=C(t,"Properties","launchSettings.json"),s=e(i);if(s===void 0)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: ${i} does not exist.`}:{ok:!0};let o;try{o=JSON.parse(s).profiles??{}}catch(d){return{ok:!1,reason:`A JSON parsing exception occurred in ${i}: ${d.message}`}}const a=n?Object.entries(o).find(([d])=>d===n):Object.entries(o).find(([,d])=>d.commandName==="Project");if(!a)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: it is not in ${i}.`}:{ok:!0};const[l,c]=a,u={};for(const[d,h]of Object.entries(c.environmentVariables??{}))u[d]=String(h);return c.applicationUrl&&r.ASPNETCORE_URLS===void 0&&u.ASPNETCORE_URLS===void 0&&(u.ASPNETCORE_URLS=c.applicationUrl),{ok:!0,profile:{name:l,env:u,args:c.commandLineArgs?di(c.commandLineArgs):[]}}}class M extends Error{name="DotnetBundleError"}const pi="/dotnet/refs",_t="bfwc-dotnet-",zt=e=>e.endsWith("/")?e:`${e}/`,$i=e=>e instanceof Error?e.message:String(e);async function Ke(e){const t=new Uint8Array(await crypto.subtle.digest("SHA-256",e));return Array.from(t,n=>n.toString(16).padStart(2,"0")).join("")}function hi(e){const t=e.Bfwc?.Host?.Exports;if(!t)throw new M("The .NET runtime bundle has no Bfwc.Host.Exports: it was not built from dotnet-host/.");return t}async function Le(e,t,n){try{return await e(t,n)}catch(r){throw new M(`The .NET runtime bundle could not be reached (${t}: ${$i(r)}).`)}}async function Kt(e,t){const n=`${zt(e)}manifest.json`,r=await Le(t,n);if(!r.ok)throw new M(`The .NET runtime bundle's manifest could not be loaded (${n}: HTTP ${r.status}).`);const i=await r.text();let s;try{s=JSON.parse(i)}catch{throw new M(`The .NET runtime bundle's manifest (${n}) is not JSON.`)}if(s?.format!==Xe.format)throw new M(`The .NET runtime bundle at ${e} is format ${String(s?.format)}; this runtime reads format ${Xe.format}. To get one this runtime reads, ${Fe}.`);return{manifest:s,text:i}}async function mi(e,t=fetch){return(await Kt(e,t)).manifest}async function gi(e,t){const n=globalThis.caches;if(!n)return(s,o)=>Le(t,s,o);const r=`${_t}${(await Ke(new TextEncoder().encode(e))).slice(0,32)}`;let i;try{i=await n.open(r);for(const s of await n.keys())s.startsWith(_t)&&s!==r&&n.delete(s)}catch{i=void 0}return async(s,o)=>{const a=await i?.match(s).catch(()=>{});if(a)return a;const l=await Le(t,s,o);return l.ok&&i&&await i.put(s,l.clone()).catch(()=>{}),l}}async function wt(e,t,n,r){const i=n.files?.[r];if(!i)throw new M(`The .NET runtime bundle's manifest has no hash for ${r}: to get a complete one, ${Fe}.`);const s=await e(new URL(r,t).href);if(!s.ok)throw new M(`${r} of the .NET runtime bundle could not be loaded (HTTP ${s.status}).`);const o=new Uint8Array(await s.arrayBuffer());if(await Ke(o)!==i)throw new M(`${r} of the .NET runtime bundle does not match its manifest's hash: refusing it.`);return o}async function _i(e,t,n){const r=[];for(const i of n){const{offset:s,length:o}=i;if(!(Number.isSafeInteger(s)&&Number.isSafeInteger(o)&&s>=0&&o>=0&&s+o<=t.byteLength)||!/^[\w.-]+\.dll$/i.test(i.name))throw new M(`The "${e}" reference pack's entry ${JSON.stringify(i.name)} is out of bounds or misnamed: refusing it.`);const l=t.subarray(s,s+o);if(await Ke(l)!==i.sha256)throw new M(`${e}/${i.name} does not match its manifest's hash: refusing it.`);r.push({name:i.name,bytes:l})}return r}async function Vi(e){const t=e.fetch??((p,f)=>fetch(p,f)),n=zt(e.bundleUrl),{manifest:r,text:i}=await Kt(n,t),s=await gi(i,t);await wt(s,n,r,r.entry);const o=e.importModule??(p=>import(p)),{dotnet:a}=await o(new URL(r.entry,n).href);let l=a.withEnvironmentVariables(e.env).withModuleConfig({onExit:p=>e.onExit?.(p)});globalThis.caches&&(l=l.withResourceLoader((p,f,_,$)=>p==="dotnetjs"?void 0:s(_,$?{integrity:$}:void 0)));const c=await l.create();c.setModuleImports("bfwc",e.imports);const u=hi(await c.getAssemblyExports(r.assembly)),d=c.Module.FS,h=new Map;async function m(p){const f=h.get(p);if(f)return f;const _=r.references[p];if(!_)throw new M(`The .NET runtime bundle has no "${p}" reference assemblies.`);const $=await _i(p,await wt(s,n,r,_.pack),_.files),y=`${pi}/${p}`;d.mkdirTree(y);const E=new Map;for(const k of $){const N=`${y}/${k.name}`;d.writeFile(N,k.bytes),E.set(`${p}/${k.name}`,N)}return h.set(p,E),E}return{exports:u,FS:d,manifest:r,async mountReferences(p){const f=new Map;for(const _ of new Set(p))for(const[$,y]of await m(_))f.set($,y);return f}}}function wi(e){const t={};for(const[n,r]of Object.entries(JSON.parse(e)))t[n.toLowerCase()]=r.length===1?r[0]:r;return t}function yi(e){let t;const n=new Set,r=new Map,i=new Map;let s=1,o=1;const a=c=>u=>new Promise((d,h)=>{if(!t)return h(new Error("The .NET runtime is not running."));const m=s++;r.set(m,{resolve:d,reject:h}),t.Request(m,c,u.method,u.url,JSON.stringify(u.headers),u.body??new Uint8Array(0))});return{imports:{stdout:c=>e.stdout(c),stderr:c=>e.stderr(c),listen(c){return e.taken.has(c)&&!n.has(c)?!1:(e.taken.add(c),n.add(c),e.post({type:"listen",port:c}),!0)},unlisten(c){n.delete(c)&&(e.taken.delete(c),e.post({type:"unlisten",port:c}))},respondHead(c,u,d){const h=r.get(c);if(!h)return;const m=new ReadableStream({start:p=>{h.body=p},cancel:()=>{r.delete(c),t?.CancelRequest(c)}});h.resolve({status:u,headers:wi(d),body:m})},respondChunk(c,u){r.get(c)?.body?.enqueue(u.slice())},respondEnd(c,u){const d=r.get(c);if(r.delete(c),!!d){if(!d.body)return d.reject(new Error(u??"The response ended before its head."));u?d.body.error(new Error(u)):d.body.close()}},async dial(c){const u=await e.dial(c);if(!u)return-1;const d=o++;return i.set(d,u),u.onData(h=>i.has(d)&&t?.TcpData(d,h)),u.onClose(()=>{i.delete(d)&&t?.TcpClosed(d)}),d},send(c,u){i.get(c)?.send(u.slice())},hangUp(c){const u=i.get(c);i.delete(c),u?.close()}},listening:n,handlerFor:c=>n.has(c)?a(c):void 0,attach(c){t=c},stop(){t?.Stop()},closeAll(){for(const c of r.values())c.body?c.body.error(new Error("The process exited.")):c.reject(new Error("The process exited."));r.clear();for(const c of i.values())c.close();i.clear()}}}const bi={DOTNET_CLI_TELEMETRY_OPTOUT:"1",DOTNET_NOLOGO:"1",DOTNET_SKIP_FIRST_TIME_EXPERIENCE:"1"},Yt=e=>e.outputInProject?L(e.outputPath):e.outputPath;function Ei(e,t){const n=`Microsoft.AspNetCore.App ${t.runtimeVersion} [browser]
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
`}}function Pe(e,t){const n="configuration"in t?t.configuration:"Debug";if(t.kind==="run"&&t.file)return et(e.files,j(e.cwd,t.file),n);const r=yn(e.files,e.cwd,t.project,t.kind==="run"?"run":"build");return r.ok?et(e.files,r.path,n,t.kind==="build"?t.output:void 0):r}async function vi(e,t){const{io:n}=t,r=s=>(n.stderr(`${s}
`),{kind:"done",code:1}),i={...bi,...t.env};switch(e.kind){case"info":return n.stdout(Ei(e.what,await t.manifest())),{kind:"done",code:0};case"exec":return{kind:"runtime",work:{env:i,run:{assembly:L(j(t.cwd,e.assembly)),args:e.appArgs,cwd:L(t.cwd)}}};case"restore":case"clean":{const s=Pe(t,e);if(!s.ok)return r(s.reason);if(e.kind==="clean"){const o=wn(s.plan);if(!o.ok)return r(o.reason);const a=o.paths.filter(l=>t.files.isFile(l));a.length&&t.sendOps(a.map(l=>({op:"remove",path:l}))),n.stdout(a.length?a.map(l=>`  Deleting file "${l}".
`).join(""):`  Nothing to clean in ${pe(s.plan.outputPath)}.
`)}else{for(const o of s.plan.notes)n.stdout(`  ${o}
`);n.stdout(`  Restore complete: ${s.plan.projectFile} uses ${s.plan.packages.length?"bundled packages only":"no NuGet packages"}.
`)}return{kind:"done",code:0}}case"build":{const s=Pe(t,e);return s.ok?{kind:"runtime",work:{env:i,build:s.plan}}:r(s.reason)}case"run":{const s=Pe(t,e);if(!s.ok)return r(s.reason);const o=s.plan;if(o.outputKind!=="exe")return r(`Unable to run your project.
Ensure you have a runnable project type and ensure '${o.projectFile}' supports running: its OutputType is Library.`);const a=o.fileBased?{ok:!0}:fi(c=>t.files.readText(c),o.projectDir,e.launchProfile,i);if(!a.ok)return r(a.reason);const l=o.web?o.projectDir:t.cwd;return{kind:"runtime",work:{env:{...i,...a.profile?.env},build:e.noBuild?void 0:o,run:{assembly:Yt(o),args:[...a.profile?.args??[],...e.appArgs],cwd:L(l)}}}}}}function Si(e,t,n,r=!1){const i=new Set;for(const s of e.referenceGroups)for(const o of n.references[s]?.files??[])i.add(t.get(`${s}/${o.name}`));for(const s of e.packages)for(const o of n.packages[s]?.references??[])t.has(o)&&i.add(t.get(o));return JSON.stringify({projectFile:L(e.projectFile),projectDir:L(e.projectDir),assemblyName:e.assemblyName,outputKind:e.outputKind,outputPath:Yt(e),sources:e.sources.map(L),globalUsings:e.globalUsings,references:[...i].filter(Boolean),nullable:e.nullable,allowUnsafe:e.allowUnsafe,langVersion:e.langVersion,fileBased:e.fileBased,defines:e.defines,optimize:e.optimize,warningsAsErrors:e.warningsAsErrors,noWarn:e.noWarn,quiet:r})}async function ki(e,t,n){if(e.build){const r=e.build;for(const a of r.notes)n.stdout(`  ${a}
`);const i=[...r.referenceGroups,...r.packages.flatMap(a=>(t.manifest.packages[a]?.references??[]).map(l=>l.split("/")[0]))],s=await t.mountReferences(i),o=await t.exports.Build(Si(r,s,t.manifest,!!e.run));if(o!==0)return e.run&&n.stderr(`
The build failed. Fix the build errors and run again.
`),o}return e.run?t.exports.Run(e.run.assembly,e.run.args,e.run.cwd):0}const yt=`The .NET runtime bundle is not configured: the host must pass \`dotnet.bundleUrl\` (to get the bundle, ${Fe}).`,Ti=e=>`Unhandled exception. System.IO.IOException: Failed to bind to address http://localhost:${e}: address already in use.
`;function Qi(e){const t=e.dial?void 0:je(e.post),n=e.dial??(r=>t.dial(r));return We(e.post,r=>{const i={stdout:l=>r.io.stdout(l),stderr:l=>r.io.stderr(l)},s=yi({post:e.post,dial:n,taken:r.takenPorts,...i});async function o(l,c,u,d){const h=await e.loadDotnet({bundleUrl:l,env:c,imports:s.imports,onExit:p=>r.exit(p),fetch:e.fetch});Be(d,h.FS);const m=Mt(h.FS,p=>{r.exited||e.post({type:"fs",ops:p})});return r.mounted({apply:p=>m.quietly(()=>He(h.FS,p)),flush(){try{h.exports.Flush()}catch{}m.flush()}}),h.exports.Init(),s.attach(h.exports),h.FS.mkdirTree(L(u)),h}const a=l=>{if(!(l instanceof M))throw l;return i.stderr(`${l.message}
`),1};return{addressInUse:Ti,receive:l=>!!t?.receive(l),plan(l){const c=bn(l.command,l.args);if(!c.ok)return{ok:!1,message:`${c.reason}
`,code:1};const u=l.dotnet?.bundleUrl;return{ok:!0,async run(d){try{const h=await vi(c.invocation,{files:d,cwd:l.cwd,env:l.env,io:i,sendOps:p=>e.post({type:"fs",ops:p}),manifest:()=>u?mi(u,e.fetch):Promise.reject(new M(yt))});if(h.kind==="done")return{kind:"exited",code:h.code};if(!u)throw new M(yt);const m=await o(u,h.work.env,l.cwd,d);return r.exited?{kind:"exited",code:1}:{kind:"running",ports:s,done:ki(h.work,m,i).catch(a)}}catch(h){return{kind:"exited",code:a(h)}}}}}}})}const Pi=2**31-1,Ri=6e4,Oi="UTC",Ni="allow",Ai="skip";function zi(e){const t=[];for(const[n,r]of Object.entries(e.jobs??{}))t.push({id:`job:${n}`,source:"job",target:n,cron:r.schedule,timeZone:r.timezone,concurrency:r.concurrency,missed:r.missed});for(const[n,r]of Object.entries(e.agents??{}))(r.triggers??[]).forEach((i,s)=>{"cron"in i&&t.push({id:`agent:${n}:${s}`,source:"agent",target:n,cron:i.cron,timeZone:i.timezone})});return t}function Ki(e){const t=e.now??(()=>new Date),n=e.setTimer??(($,y)=>setTimeout($,y)),r=e.clearTimer??($=>clearTimeout($)),{lease:i}=e,s=[],o=[];for(const $ of e.triggers){const y=In($.cron),E=$.timeZone??Oi;y.ok?xn(E)?o.push({trigger:$,schedule:y.schedule,timeZone:E,watermark:e.since?.getTime(),handle:void 0,running:new Set}):s.push({trigger:$,reason:`"${E}" is not an IANA time zone.`}):s.push({trigger:$,reason:y.reason})}let a=!1,l=!1,c;function u(){for(const $ of o)$.handle!==void 0&&r($.handle),$.handle=void 0;c=void 0}function d(){const $=i.state;if(!a||$.kind!=="owner"||$.fencingToken===c)return;c!==void 0&&p(),c=$.fencingToken;const y=t().getTime();for(const E of o)E.watermark??=y,f(E)}function h($,y){const E=Math.max(0,y-t().getTime());$.handle=n(()=>{$.handle=void 0,f($)},Math.min(E,Pi))}function m(){const $=i.state;return c!==void 0&&$.kind==="owner"&&$.fencingToken===c&&i.assertFence(c)?!0:(p(),!1)}function p(){u();for(const $ of o)$.watermark=void 0}function f($){if(!a||!m())return;const y=t().getTime(),E=$.watermark??y,k=rt($.schedule,new Date(E),$.timeZone);if(k===void 0)return;if(k.getTime()>y){h($,k.getTime());return}const N=rt($.schedule,new Date(Math.max(E,y-Ri)),$.timeZone),v=N!==void 0&&N.getTime()<=y?N:void 0;$.watermark=y,(v===void 0||k.getTime()<v.getTime())&&($.trigger.missed??Ai)==="skip"&&e.onSkip?.($.trigger,k,"missed"),v?_($,v):$.trigger.missed==="run-once"&&_($,k),f($)}function _($,y){const E=$.trigger.concurrency??Ni;if(E==="forbid"&&$.running.size>0){e.onSkip?.($.trigger,y,"overlap");return}if(E==="replace")for(const v of $.running)v.abort();const k=new AbortController;$.running.add(k);let N;try{N=e.onFire($.trigger,y,k.signal)}catch(v){N=Promise.reject(v)}N.then(()=>$.running.delete(k),v=>{$.running.delete(k),e.onError(v,$.trigger,y)})}return{invalid:s,start(){a||(a=!0,l||(l=!0,i.onOwner(d)),d())},stop(){a=!1,u()}}}function Yi(e,t,n={}){const r=n.task??((i,s)=>`Scheduled run of ${i.target} (${i.cron}) for ${s.toISOString()}`);return async(i,s,o)=>{if(i.source!=="agent")throw new Error(`Trigger ${i.id} is not an agent trigger.`);const{runId:a}=await e.start(i.target,{task:r(i,s),correlation:{...t,agentId:i.target,correlationId:`${i.id}@${s.toISOString()}`}});let l;const c=()=>{l??=e.cancel(a).then(()=>{},d=>({error:d}))};o.aborted?c():o.addEventListener("abort",c,{once:!0});try{for await(const d of e.events(a));}finally{o.removeEventListener("abort",c)}const u=await l;if(u)throw u.error}}export{me as ACTIVE_STATES,Xi as AGENTS_CAPABILITY,eo as AGENTS_CAPABILITY_ID,to as AGENTS_POLICY_SCHEMA,no as AGENT_BUDGET_KEYS,ro as AGENT_BUDGET_SCHEMA,so as AGENT_ROLE_PATTERN,io as APP_MANIFEST_SCHEMA_URL,pl as APP_MANIFEST_SCHEMA_V1,oo as ApplicationSpecError,Ot as ApplicationStartError,ao as BUILTIN_CAPABILITIES,_t as BUNDLE_CACHE_PREFIX,lo as CHILD_RUNTIMES_CAPABILITY,co as CHILD_RUNTIMES_CAPABILITY_ID,uo as CHILD_RUNTIMES_CONFIG_SCHEMA,fo as CREDENTIAL_POLICY,po as DATABASE_PROVIDER_DEFAULTS,$o as DATABASE_URL_SCHEMES,ho as DEFAULT_ENVIRONMENTS,Fi as DEFAULT_PGLITE_URL,mo as DEFAULT_PHP_VERSION,go as DEFAULT_PHP_WASM_BASE_URL,ur as DEFAULT_PYODIDE_INDEX_URL,Rs as DEFAULT_REPOSITORY_URL,Un as DEFAULT_RESTART_LIMITS,W as DIST_LIMITS,Xe as DOTNET_BUNDLE,_o as DOTNET_COMMAND_PATTERN,bi as DOTNET_ENV,Ya as DOTNET_KIND,wo as DatabaseCoordinationError,F as DistRefused,M as DotnetBundleError,yo as ENVIRONMENT_TIERS,se as FRONT_SCRIPT,bo as HTTP_METHODS,qn as IllegalTransitionError,Qe as InvalidPackageName,$l as JOB_CAPABILITIES,Eo as MANIFEST_TARGETS,De as MAX_RESPONSE_BYTES,Pi as MAX_TIMER_DELAY_MS,vo as NATIVE_ONLY_PACKAGES,So as NODE_DECLINED_COMMANDS,ko as NODE_READINESS,Ri as ON_TIME_TOLERANCE_MS,gr as OPEN_FILE_SYNC_MS,hl as PATH_ISSUE_DETAIL,lr as PGLITE_VERSION,To as PGSQL_REASON,Po as PHP_COMMAND_PATTERN,Ja as PHP_KIND,Ro as PHP_WASM_EXTENSIONS,Oo as PHP_WASM_RELEASES,No as PHP_WASM_VERSION,Za as PIP_RECORD_LIMITS,G as PROJECT_MOUNT,cr as PYODIDE_VERSION,Ao as PYTHON_COMMAND_PATTERN,pi as REFERENCE_ROOT,ml as RESOURCE_CAPABILITIES,gl as RESOURCE_TYPES,X as RUNTIME_LIBRARY_ROOT,Co as RUNTIME_PROVIDED_PACKAGES,Io as RUST_COMPILE_GATE,Xa as RUST_KIND,xo as RUST_PROFILE,B as ResolveError,qt as SEND_HIGH_WATER_MARK,Do as SERVER_COMMANDS,Dn as SERVICE_TRANSITIONS,qo as STATE_CAPABILITY,Lo as STATE_CAPABILITY_ID,Mo as STATE_CONFIG_SCHEMA,Uo as STATE_POLICY_DEFAULTS,Fo as STATE_STRATEGIES,jo as SUPPORTED_PHP_VERSIONS,J as ServiceFailure,el as ServiceGraphPolicy,_l as TIER_ENV_CONVENTIONS,Go as TOOL_KEY_PATTERN,Bo as TOOL_LIST_SCHEMA,Oe as TRAINING_ARTIFACT_DIR,tl as TRAINING_SINK_DEFAULTS,Yr as VIRTUAL_TCP_MODULE,wl as WORKSPACE_PATH_KEYS,Gn as acceptApplication,Ho as acceptsDotnetService,Wo as acceptsNodeService,Vo as acceptsPgliteService,Qo as acceptsPhpService,zo as acceptsPythonService,Ko as acceptsRustService,Yi as agentTriggerFire,xl as allowedTools,nl as artifactKeyId,Yo as assertValidSpec,Mi as bodyChunks,Jo as budgetIssues,Dl as budgetWideningIssues,Ln as canTransition,Ds as checkDistUrl,z as checkPackageName,Ze as checkPhpVersion,Zo as claimDatabase,zi as collectTriggers,pn as compareVersions,Si as compilePlan,ar as connectionSecretsUnfilled,ql as countWideningIssues,Xo as createCapabilityRegistry,zr as createChannelTransport,Kr as createDialTransport,yi as createDotnetBridge,rl as createDotnetProcessKind,ea as createDotnetProvider,Qi as createDotnetWorkerProcess,Ki as createJobScheduler,Mn as createLifecycle,ta as createNodeProvider,Ms as createPackageSource,na as createPgliteProvider,sl as createPhpProcessKind,ra as createPhpProvider,Wi as createPhpWorkerProcess,il as createPipRecord,jn as createProviderRegistry,ol as createPythonProcessKind,sa as createPythonProvider,Bi as createPythonWorkerProcess,al as createRustProcessKind,ia as createRustProvider,xi as createTrainingArtifactStore,ll as createTrainingChannel,cl as createTrainingSink,oa as databaseName,aa as databaseUrl,ms as declaredClasses,_s as dependencyOrder,hr as describeInstall,la as describeIssue,ca as describeManifestIssue,yl as diagnosticsLevel,li as dialSocketClass,ys as encodePackageName,ua as envName,da as environmentsOf,fa as evaluateCondition,As as expandMinified,pa as expandProperties,$a as expectedPlatform,yn as findProject,ha as frameworkDefines,oe as fromPhpPath,Gi as fromPyodidePath,Fs as frontScript,ht as githubRepository,ma as globMatcher,Rr as headersOf,ga as ingressPathKey,_a as ingressTable,ci as installPhpSockets,Pr as installPythonExtensions,Ne as installRequirements,ii as installRuntimeLibrary,Zr as installVirtualSockets,wa as isDotnetCommand,oi as isLocalAddress,ya as isPhpCommand,ce as isPlatformPackage,ba as isPythonCommand,bl as isResourceType,Ea as isRustCommand,xn as isValidTimeZone,Vi as loadDotnetRuntime,va as loadPhpRuntime,ji as loadPyodideRuntime,vs as lockText,Sa as manifestHasErrors,fn as mapInvocationPaths,_n as mapPhpInvocationPaths,ka as mayConnectToDatabase,Ta as mergeOverrides,Ll as narrowChildPolicy,Ui as narrowHostRelay,Pa as nativeOnlyReason,rt as nextFire,an as noWheelReason,bt as normalizeName,Ra as orderByDependencies,Oa as orderCapabilities,pr as packagesWithoutWheels,St as parseConstraint,In as parseCron,bn as parseDotnetCommand,El as parseDuration,Na as parseFileBasedProgram,vl as parseManifest,mn as parsePhpCommand,Aa as parseProjectFile,Ca as parsePyproject,dn as parsePythonCommand,un as parseRequirement,Ia as parseRequirementsTxt,xa as parseRustCommand,Da as parseServerCommand,Ue as parseVersion,qa as pgliteDataDir,Q as phpLiteral,Ce as phpString,gn as phpSurroundings,La as phpWasmModuleUrls,pt as pickVersion,et as planBuild,on as planRequirements,vt as platformShortfall,vi as prepareInvocation,Jr as pythonTcpModule,jt as rankVersions,fe as readCapped,fi as readLaunchProfile,mi as readManifest,Et as readProjectRequirements,cn as readRequirementFile,Zt as readinessOf,Jt as receivesDatabaseCredentials,ut as requireArguments,Ma as resolveEnvironment,j as resolveFrom,Ss as resolvePackages,Sl as resourceCapability,Fn as restartDecision,Xt as restartPolicyOf,en as roleOf,ks as rootRequirements,Gs as routeRequest,Ps as runComposer,ki as runWithRuntime,Es as runtimePackages,Ua as satisfies,rn as serviceEnv,vn as serviceGraph,Fa as serviceMap,Ke as sha256Hex,ja as shellCommandWords,di as splitArgs,Ga as splitCommandLine,Li as startApplicationRuntime,Ba as startDatabaseHost,Hs as startPhpWebServer,Nr as startPythonAppServer,Ar as startRequestedAppServer,kl as targetSupports,Tl as tierEnv,Pl as tierMode,Rl as toApplicationSpec,L as toPhpPath,ne as toPyodidePath,Ol as toReadinessSpec,Ha as tomlStringArray,Wa as tomlTable,Va as toolListIssues,Ml as toolWideningIssues,Mt as trackPhpWrites,Mt as trackWrappedFsWrites,Is as unpackDist,bs as unsupportedRepositories,Nl as usableWorkspacePaths,ul as validArtifactPath,Ut as validPackageName,dl as validPipInstall,Al as validateManifest,Qa as validateSpec,Cl as validateWorkspacePath,Cs as versionsOf,za as withoutDatabaseCredentials,ct as writeAutoloader};
