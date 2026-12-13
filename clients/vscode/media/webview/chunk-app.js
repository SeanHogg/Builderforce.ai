import{v as Gn,P as Wn,W as en,u as Zr,s as es}from"./chunk-hostRelay.js";import{a as Qd,b as Yd,c as Jd,n as Xd,w as Zd}from"./chunk-hostRelay.js";import{ea as w,e8 as x,qd as Hn,qe as ts,qf as ns,d_ as xe,qg as Y,qh as Vn,qi as xt,ej as rs,ex as ss,eb as is,qj as tn,qk as os,ql as zn,qm as as,qn as Kn,qo as cs,qp as nn,qq as rn,qr as ls,qs as Qn,qt as ds,qu as us,de as fs,qv as ps,qw as Yn,qx as It,qy as We,eg as de,qz as Dt,qA as hs,qB as $s,qC as ms,qD as nt,qE as sn,qF as gs,kv as ys,qG as bs,qH as gt,qI as ws,gq as re,kt as G,qJ as _s,qK as vs,qL as Es,qM as ks,b4 as Ss,qN as Ts,qO as Ps,qP as Jn,ee as qt,ks as L,qQ as Os,dY as Xn,qR as As,qS as Zn,qT as Rs,qU as Ns,qV as Cs,qW as xs,qX as Qe,qY as on,qZ as Is,q_ as Lt,q$ as er,r0 as tr,r1 as Ds,r2 as qs,r3 as Ls,kF as Ms,r4 as js,r5 as Us,r6 as an,r7 as Fs,r8 as Q,r9 as Ne,ra as cn,rb as Bs,rc as ln,rd as Gs,re as Ws}from"./index.js";import{rf as tu,rg as nu,rh as ru,ri as su,rj as iu,rk as ou,rl as au,kP as cu,rm as lu,rn as du,ro as uu,rp as fu,rq as pu,rr as hu,rs as $u,kN as mu,rt as gu,ru as yu,rv as bu,kG as wu,rw as _u,rx as vu,ry as Eu,rz as ku,e9 as Su,rA as Tu,rB as Pu,rC as Ou,rD as Au,rE as Ru,rF as Nu,rG as Cu,d$ as xu,rH as Iu,rI as Du,rJ as qu,rK as Lu,rL as Mu,rM as ju,rN as Uu,rO as Fu,rP as Bu,rQ as Gu,rR as Wu,rS as Hu,rT as Vu,rU as zu,rV as Ku,rW as Qu,rX as Yu,rY as Ju,rZ as Xu,r_ as Zu,r$ as ef,s0 as tf,s1 as nf,s2 as rf,s3 as sf,s4 as of,s5 as af,s6 as cf,s7 as lf,kO as df,kM as uf,s8 as ff,kI as pf,kQ as hf,s9 as $f,sa as mf,sb as gf,sc as yf,sd as bf,se as wf,sf as _f,sg as vf,sh as Ef,si as kf,sj as Sf,sk as Tf,sl as Pf,sm as Of,sn as Af,so as Rf,sp as Nf,sq as Cf,sr as xf,ss as If,st as Df,su as qf,sv as Lf,sw as Mf,sx as jf,sy as Uf,sz as Ff}from"./index.js";import{b as ye,r as Hs,c as yt,i as dn,a as nr,j as Vs,d as zs,I as Ks,e as Qs,f as Ys,p as Js,g as Xs,h as Zs,k as Mt,l as ei,t as un,m as ti,n as yd}from"./chunk-rustProcessKind.js";import{D as Gf,P as Wf,o as Hf,R as Vf,S as zf,T as Kf,q as Qf,s as Yf,u as Jf,v as Xf,w as Zf,x as ep,y as tp,z as np,A as rp,B as sp}from"./chunk-rustProcessKind.js";import{p as rr}from"./chunk-jobRunner.js";import{J as op,M as ap,O as cp,S as lp,d as dp,e as up,b as fp,f as pp,a as hp,g as $p,c as mp,h as gp,i as yp,j as bp,s as wp}from"./chunk-jobRunner.js";import{b as Ye,c as ni,A as ri,d as sr,t as si,e as ii,E as ir,f as oi,g as ai,h as bt,W as ci,B as wt,T as li,i as di}from"./chunk-childPolicy.js";import{j as vp,k as Ep,l as kp,C as Sp,m as Tp,o as Pp,p as Op,D as Ap,I as Rp,q as Np,r as Cp,O as xp,S as Ip,s as Dp,u as qp,v as Lp,a as Mp,w as jp,n as Up,x as Fp,y as Bp}from"./chunk-childPolicy.js";import{p as ui,i as fi}from"./chunk-cron.js";import{n as Wp}from"./chunk-cron.js";import{o as pi}from"./chunk-registry.js";import{c as Vp,a as zp}from"./chunk-registry.js";import{m as fn,a as hi,o as pn}from"./chunk-blobPack.js";function he(e){return typeof e=="string"&&e.trim().length>0}function be(e,t,n){return e===void 0?{}:x(e)?e:(n.push(w("invalid-value",t,{detail:"Expected an object keyed by id."})),{})}function ee(e,t,n,r){e!==void 0&&!(typeof e=="string"&&t.includes(e))&&r.push(w("invalid-value",n,{value:String(e),detail:`Use one of: ${t.join(", ")}.`}))}function ne(e,t,n,r){e!==void 0&&typeof e!==t&&r.push(w("invalid-value",n,{value:String(e),detail:`Expected a ${t}.`}))}function le(e,t,n){return e===void 0?[]:Array.isArray(e)&&e.every(r=>typeof r=="string")?e:(n.push(w("invalid-value",t,{detail:"Expected a list of strings."})),[])}function fe(e,t,n,r){const s=e[t];if(s!=null&&s!=="")return s;r.push(w("missing-field",n,{value:t}))}function or(e,t,n){e!==void 0&&(typeof e!="string"||rr(e)===void 0)&&n.push(w("invalid-duration",t,{value:String(e)}))}function Te(e,t,n){for(const r of Object.keys(e))(!Hn.test(r)||!ts(r))&&n.push(w("invalid-id",`${t}.${r}`,{value:r}))}function ar(e,t,n){const r=typeof e=="string"?ui(e):{ok:!1,reason:"Expected a string."};r.ok||n.push(w("invalid-schedule",t,{value:String(e),detail:r.reason}))}function cr(e,t,n){e!==void 0&&!(typeof e=="string"&&fi(e))&&n.push(w("invalid-timezone",t,{value:String(e)}))}const $i=["/__bf","/__bfwc"],mi=/^\/[^/\\]+\.html?$/i;function lr(e){const t=e.lastIndexOf("@");if(t<=0)return;const n=e.slice(0,t),r=e.slice(t+1);return n&&r&&!/\s/.test(e)&&ns(r)?{name:n,range:r}:void 0}function kd(e){const t={};for(const n of e??[]){const r=typeof n=="string"?lr(n):void 0;r&&(t[r.name]=r.range)}return t}function Sd(e){const t=xe(e);if(t.kind==="argv"){const[n,...r]=t.argv;return n===void 0?void 0:{command:n,args:r}}return t.kind==="shell"?{command:"bfsh",args:["-c",t.line]}:void 0}function dr(e){if(typeof e!="string")return null;try{const t=new URL(e);return(t.protocol==="http:"||t.protocol==="https:")&&!t.username&&!t.password&&!t.search&&!t.hash?t:null}catch{return null}}function ur(e){return typeof e!="string"||!e.startsWith("/")||e==="/"||/[?#\\]/.test(e)||e.split("/").includes("..")?!1:!$i.some(t=>e===t||e.startsWith(`${t}/`))}function Td(e){const t=e.ingress?.proxies;return Array.isArray(t)?t.filter(n=>x(n)&&ur(n.path)&&dr(n.target)!==null):[]}function gi(e,t){if(e===void 0)return;if(!Array.isArray(e)){t.push(w("invalid-value","ingress.proxies",{detail:'Expected a list of { "path", "target" }.'}));return}const n=new Set;e.forEach((r,s)=>{const i=`ingress.proxies.${s}`;if(!x(r)){t.push(w("invalid-value",i,{detail:'Expected { "path", "target" }.'}));return}ur(r.path)?n.has(r.path.replace(/\/+$/,""))?t.push(w("invalid-value",`${i}.path`,{value:r.path,detail:"Another proxy has this path."})):n.add(r.path.replace(/\/+$/,"")):t.push(w("invalid-value",`${i}.path`,{value:r.path===void 0?void 0:String(r.path),detail:'A proxy path starts with "/", is not "/" and does not use /__bf or /__bfwc.'})),dr(r.target)===null&&t.push(w("invalid-value",`${i}.target`,{value:r.target===void 0?void 0:String(r.target),detail:"A proxy target is an http(s) URL without credentials, query or fragment."}))})}function rt(e,t,n){return e===void 0?[]:Array.isArray(e)&&e.every(he)?e:(n.push(w("invalid-value",t,{detail:"Expected a list of non-empty strings."})),[])}function yi(e,t){rt(e.setup,"setup",t).forEach((n,r)=>{xe(n).kind==="invalid"&&t.push(w("invalid-value",`setup.${r}`,{value:n,detail:"The command line cannot be read."}))}),e.startPage!==void 0&&!(typeof e.startPage=="string"&&mi.test(e.startPage))&&t.push(w("invalid-value","startPage",{value:String(e.startPage),detail:'A start page is an HTML file directly in the project, like "/mockup.html".'})),rt(e.egress,"egress",t),rt(e.cdnPins,"cdnPins",t).forEach((n,r)=>{lr(n)===void 0&&t.push(w("invalid-value",`cdnPins.${r}`,{value:n,detail:'A pin is "name@range", e.g. "react@^18.3.0", with a registry range.'}))}),gi(x(e.ingress)?e.ingress.proxies:void 0,t)}const bi=e=>({supported:!1,reason:`${e} in the browser arrives in a later release.`}),N=e=>({supported:!0,provider:e}),X=e=>({supported:!1,reason:e}),De="Model calls there need an app-scoped token, which this target does not accept yet.",hn="Infrastructure modules are applied only by a customer-cloud target (AWS, Azure, GCP).",jt={postgres:{browser:N("pglite"),cloudflare:N("neon"),aws:N("rds"),azure:N("azure-postgres"),gcp:N("cloud-sql")},redis:{browser:N("valkey"),cloudflare:N("upstash"),aws:N("elasticache"),azure:N("azure-cache"),gcp:N("memorystore")},queue:{browser:N("valkey"),cloudflare:N("cloudflare-queues"),aws:N("sqs"),azure:N("service-bus"),gcp:N("pubsub")},"object-storage":{browser:N("indexeddb-s3"),cloudflare:N("r2"),aws:N("s3"),azure:N("blob-storage"),gcp:N("gcs")},mail:{browser:bi("The mail catcher"),cloudflare:N("connection"),aws:N("connection"),azure:N("connection"),gcp:N("connection")},graph:{browser:X("A graph database (Neo4j, Memgraph) has no browser stand-in that speaks its protocol."),cloudflare:X("Cloudflare hosts no graph database."),aws:N("connection"),azure:N("connection"),gcp:N("connection")},connection:{browser:N("vault"),cloudflare:N("vault"),aws:N("vault"),azure:N("vault"),gcp:N("vault")},ai:{browser:N("host-relay"),cloudflare:X(De),aws:X(De),azure:X(De),gcp:X(De)},external:{browser:X(hn),cloudflare:X(hn),aws:N("opentofu"),azure:N("opentofu"),gcp:N("opentofu")}},fr={browser:{supported:!1,reason:"Scheduled jobs arrive in a later release."},cloudflare:N("cron-triggers"),aws:N("eventbridge"),azure:N("container-apps-jobs"),gcp:N("cloud-scheduler")},Pd=Object.keys(jt);function pr(e){return typeof e=="string"&&Object.prototype.hasOwnProperty.call(jt,e)}function Ut(e,t){const n=pr(e)?jt[e]:void 0;return n?n[t]??X(`"${t}" is not a known target.`):X(`"${e}" is not a known resource type.`)}function Od(e,t){return Ut(e,t).supported}const wi=["model","models","modelId","provider"],_i=["role","workload"],vi=/[/:.]/,hr={manual:["manual"],cron:["cron","timezone"],service:["service","event"],event:["event"]},Ei='A trigger is { "manual": true }, { "cron", "timezone"? }, { "service", "event" } or { "event" }.';function ki(e){const t=Object.keys(hr).filter(r=>e[r]!==void 0),n=t.includes("service")?t.filter(r=>r!=="event"):t;return n.length===1?n[0]:void 0}function Ft(e,t,n){for(const r of e)n.push(w("invalid-value",r.path?`${t}.${r.path}`:t,{detail:r.detail}))}function Si(e,t,n){const r=be(e.capabilities,"capabilities",n);Te(r,"capabilities",n);const s=[];for(const[o,a]of Object.entries(r)){const c=`capabilities.${o}`,l=t.get(o);if(!l){n.push(w("unknown-capability",c,{value:o}));continue}s.push(o);for(const d of l.dependsOn)Y(r,d)||n.push(w("capability-missing-dependency",c,{value:d}));Ft(l.validateConfig?.(a)??[],c,n)}const i=pi(s,t);i.ok||n.push(w("capability-dependency-cycle","capabilities",{detail:i.cycle.join(" → ")}));for(const[o,a]of Object.entries(Vn(e))){const c=x(a)?a.target:void 0;if(xt.includes(c))for(const l of s)for(const d of t.get(l).requires){const u=Ut(d,c);u.supported||n.push(w("capability-unsupported-target",`environments.${o}`,{severity:"warning",value:l,detail:`Target "${c}" cannot host "${d}": ${u.reason??"unsupported."}`}))}}}function Ti(e){const t=x(e.capabilities)?e.capabilities:{},n=Y(t,Ye)?t[Ye]:void 0;return x(n)&&(ri.validateConfig?.(n)??[]).length===0?n:{}}function Pi(e,t,n){const r=_i.filter(o=>e[o]!==void 0);if(r.length===0){n.push(w("missing-field",t,{value:"role"}));return}if(r.length>1){n.push(w("invalid-value",t,{detail:"Declare a role or a workload, not both."}));return}const s=r[0],i=e[s];typeof i=="string"&&sr.test(i)||(typeof i=="string"&&vi.test(i)?n.push(w("agent-model-id",`${t}.${s}`,{value:i})):n.push(w("invalid-value",`${t}.${s}`,{value:String(i),detail:'A role is a lowercase key, e.g. "developer".'})))}function Oi(e,t,n){if(typeof e!="string"){ne(e,"string",t,n);return}const r=Gn(e);r&&n.push(w("invalid-path",t,{value:e,detail:Wn[r]}))}function Ai(e,t,n,r){const s=si(e);if(Ft(s,t,r),!(s.length>0||!Array.isArray(e))){for(const i of e)i.startsWith(rs)&&!ss(i)&&r.push(w("invalid-value",t,{value:i,detail:`Environment tools: ${is.join(", ")}.`}));r.push(...ii(e,n,t))}}function Ri(e,t,n,r){const s=oi(e);Ft(s,t,r),!(s.length>0||!x(e))&&r.push(...ai(e,n,t))}function Ni(e,t,n,r){if(e!==void 0){if(!Array.isArray(e)){r.push(w("invalid-value",t,{detail:"Expected a list of triggers."}));return}e.forEach((s,i)=>{const o=`${t}.${i}`,a=x(s)?ki(s):void 0;if(!a||!Object.keys(s).every(l=>hr[a].includes(l))){r.push(w("invalid-value",o,{detail:Ei}));return}const c=s;a==="manual"?c.manual!==!0&&r.push(w("invalid-value",`${o}.manual`,{value:String(c.manual),detail:"Set it to true."})):a==="cron"?(ar(c.cron,`${o}.cron`,r),cr(c.timezone,`${o}.timezone`,r)):a==="event"?typeof c.event=="string"&&ir.test(c.event)||r.push(w("invalid-value",`${o}.event`,{value:String(c.event),detail:'An event name is dotted lowercase segments, e.g. "opportunity.detected".'})):((typeof c.service!="string"||!Y(n,c.service))&&r.push(w("unknown-service",`${o}.service`,{value:String(c.service)})),he(c.event)||r.push(w("missing-field",o,{value:"event"})))})}}function Ci(e,t,n){const r=be(e.agents,"agents",n);Te(r,"agents",n);const s=Object.keys(r);if(s.length===0)return;const i=x(e.capabilities)?e.capabilities:{};Y(i,Ye)||n.push(w("capability-not-enabled","agents",{value:Ye}));const o=Ti(e);n.push(...ni("maxAgents",s.length,o.maxAgents,"agents",`At most ${o.maxAgents} agents; ${s.length} are declared.`));for(const[a,c]of Object.entries(r)){const l=`agents.${a}`;if(!x(c)){n.push(w("invalid-value",l,{detail:"Expected an agent object."}));continue}for(const d of wi)Y(c,d)&&n.push(w("agent-model-id",`${l}.${d}`,{value:d}));Pi(c,l,n),Oi(c.instructions,`${l}.instructions`,n),le(c.skills,`${l}.skills`,n),Ai(c.tools,`${l}.tools`,o,n),c.memory!==void 0&&!(typeof c.memory=="string"&&Hn.test(c.memory))&&n.push(w("invalid-value",`${l}.memory`,{value:String(c.memory),detail:'A memory namespace starts with a letter and has only letters, digits, "_" and "-".'})),Ni(c.triggers,`${l}.triggers`,t,n),Ri(c.budget,`${l}.budget`,o,n)}}function xi(e){const t=x(e.capabilities)?e.capabilities:{};if(!Y(t,bt))return;const n=t[bt];return x(n)&&(ci.validateConfig?.(n)??[]).length===0?n:void 0}function Ii(e,t){const n=xi(e);if(!n)return;const r=x(e.agents)?e.agents:{},s=`capabilities.${bt}`,i=(a,c)=>Y(r,a)?!0:(t.push(w("unknown-agent",c,{value:a})),!1);n.executive!==void 0&&i(n.executive,`${s}.executive`);const o=new Map;for(const[a,c]of Object.entries(n.departments??{})){const l=`${s}.departments.${a}`;c.agents.forEach((d,u)=>{if(!i(d,`${l}.agents.${u}`))return;const f=o.get(d);f!==void 0&&f!==a?t.push(w("invalid-value",`${l}.agents.${u}`,{value:d,detail:`An agent belongs to one department; "${d}" is already in "${f}".`})):o.set(d,a)}),c.lead!==void 0&&i(c.lead,`${l}.lead`)&&!c.agents.includes(c.lead)&&t.push(w("invalid-value",`${l}.lead`,{value:c.lead,detail:`A lead is one of the department's own agents; add it to "agents".`}))}}const $r="node",mr="browser",_t=(e,t)=>e===$r&&t===mr;function gr(e,t,n,r){const s=n===$r?`the ${r} target has no shell to run it`:`the ${n} runtime has no shell to run it`;return w("shell-command-unsupported",`${e}.command`,{value:t,detail:`Only node services on the ${mr} target run a command through the shell (bfsh); ${s}.`})}function tt(e,t,n,r=xe(t)){if(r.kind==="invalid")return[w("invalid-value",`${e}.command`,{value:t,detail:`The command line cannot be read: ${r.reason}.`})];const s=[];return r.kind==="shell"&&n!==void 0&&n.length>0&&s.push(w("shell-command-with-args",`${e}.args`,{value:t})),r.strayBackslash&&s.push(w("command-backslash",`${e}.command`,{severity:"warning",value:t})),s}function Di(e){return e.code==="command-backslash"}function qi(e,t,n,r){const s=t.args??[],i=`services.${e}`,o=xe(t.command);if(r.push(...tt(i,t.command,s,o)),o.kind==="argv"){const[a,...c]=o.argv,l=[...c,...s];return l.length>0?{command:a,args:l}:{command:a}}if(o.kind==="shell"){if(_t(t.runtime,n)&&s.length===0)return{command:"bfsh",args:["-c",o.line]};_t(t.runtime,n)||r.push(gr(i,t.command,t.runtime,n))}return s.length>0?{command:t.command,args:[...s]}:{command:t.command}}function Li(e,t,n,r){const s=t.run;if(!s||typeof s.command!="string")return[];const i=`jobs.${e}.run`,o=xe(s.command),a=tt(i,s.command,void 0,o),c=n[s.service]?.runtime;return o.kind==="shell"&&c!==void 0&&fr[r].supported&&!_t(c,r)&&a.push(gr(i,s.command,c,r)),a}const Mi=["http","port","query","exitZero","started"],ji=["redis","native"],Ui=["neo4j","memgraph","age"],Fi=["frontend","backend"],Bi=["never","on-failure","always"],yr=["session","always-on"],Gi=["concurrency","cpu","requests"],Wi=["allow","forbid","replace"],Hi=["skip","run-once"];function Vi(e,t){for(const[n,r]of Object.entries(e)){const s=`resources.${n}`;if(!x(r)){t.push(w("invalid-value",s,{detail:"Expected a resource object."}));continue}const i=fe(r,"type",s,t);if(i!==void 0){if(!pr(i)){t.push(w("unknown-resource-type",`${s}.type`,{value:String(i)}));continue}switch((i==="postgres"||i==="redis")&&ne(r.persistent,"boolean",`${s}.persistent`,t),i){case"postgres":for(const o of le(r.extensions,`${s}.extensions`,t))tn.includes(o)||t.push(w("invalid-value",`${s}.extensions`,{value:o,detail:`Use one of: ${tn.join(", ")}.`}));ne(r.name,"string",`${s}.name`,t);break;case"redis":r.maxMemoryMb!==void 0&&!(typeof r.maxMemoryMb=="number"&&r.maxMemoryMb>0)&&t.push(w("invalid-value",`${s}.maxMemoryMb`,{value:String(r.maxMemoryMb),detail:"Expected a positive number."}));break;case"queue":{const o=fe(r,"engine",s,t);if(ee(o,ji,`${s}.engine`,t),o==="redis"){const a=typeof r.on=="string"?e[r.on]:void 0;(!x(a)||a.type!=="redis")&&t.push(w("invalid-queue-host",`${s}.on`,{value:r.on===void 0?void 0:String(r.on)}))}break}case"graph":ee(fe(r,"engine",s,t),Ui,`${s}.engine`,t);break;case"connection":he(r.connection)||t.push(w("missing-field",s,{value:"connection"}));break;case"ai":le(r.models,`${s}.models`,t);break;case"external":he(r.module)||t.push(w("missing-field",s,{value:"module"})),le(r.outputs,`${s}.outputs`,t);break}}}}function zi(e,t,n){if(e===void 0)return;if(!x(e)){n.push(w("invalid-readiness",t));return}const r=Mi.filter(s=>e[s]!==void 0);r.length!==1?n.push(w("invalid-readiness",t,{detail:r.length>1?`It names ${r.join(" and ")}.`:void 0})):(r[0]==="http"?!(typeof e.http=="string"&&e.http.startsWith("/")):e[r[0]]!==!0)&&n.push(w("invalid-readiness",`${t}.${r[0]}`,{detail:r[0]==="http"?'An http check names a path starting with "/".':"Set it to true."})),or(e.timeout,`${t}.timeout`,n)}const $n=e=>e.split(/[\\/]+/).filter(t=>t!==""&&t!==".");function Ki(e,t,n){const r=$n(e);if(r.length===0)return'Expected a path below the project root, such as "/scripts/lib".';if(r.includes(".."))return'It has a ".." segment.';if(r.includes(".bfwc"))return"It is inside .bfwc, which belongs to the runtime.";for(const[s,i]of Object.entries(n)){if(s===t||!x(i)||typeof i.root!="string")continue;const o=$n(i.root);if(o.length>0&&o.every((a,c)=>r[c]===a))return`It is inside the root of service "${s}"; one service never reads another's directory.`}}function Qi(e,t,n){const r=new Map;for(const[s,i]of Object.entries(e)){const o=`services.${s}`;if(!x(i)){n.push(w("invalid-value",o,{detail:"Expected a service object."}));continue}if(Y(t,s)&&n.push(w("duplicate-id",o,{value:s})),he(i.runtime)||n.push(w("missing-field",o,{value:"runtime"})),he(i.command)?n.push(...tt(o,i.command,Array.isArray(i.args)?i.args:void 0)):n.push(w("missing-field",o,{value:"command"})),ne(i.root,"string",`${o}.root`,n),le(i.args,`${o}.args`,n),i.port!==void 0){const a=i.port;typeof a!="number"||!Number.isInteger(a)||a<1||a>65535?n.push(w("invalid-port",`${o}.port`,{value:String(a)})):r.set(a,[...r.get(a)??[],s])}ee(i.role,Fi,`${o}.role`,n);for(const a of le(i.uses,`${o}.uses`,n))Y(t,a)?i.role==="frontend"&&n.push(w("frontend-uses-credentials",`${o}.uses`,{value:a,severity:"warning"})):n.push(w("unknown-resource",`${o}.uses`,{value:a}));for(const a of le(i.dependsOn,`${o}.dependsOn`,n))Y(e,a)||n.push(w("unknown-service",`${o}.dependsOn`,{value:a}));if(le(i.reads,`${o}.reads`,n).forEach((a,c)=>{const l=Ki(a,s,e);l&&n.push(w("invalid-value",`${o}.reads.${c}`,{value:a,detail:l}))}),zi(i.readiness,`${o}.readiness`,n),ee(i.restart,Bi,`${o}.restart`,n),i.env!==void 0&&!(x(i.env)&&Object.values(i.env).every(a=>typeof a=="string")))n.push(w("invalid-value",`${o}.env`,{detail:"Expected an object of string values."}));else for(const[a,c]of Object.entries(i.env??{}))os(c)&&n.push(w("invalid-value",`${o}.env.${a}`,{value:c,detail:"Reference another variable as ${UPPER_SNAKE_NAME}."}));ee(i.availability,yr,`${o}.availability`,n),Yi(i.scale,`${o}.scale`,n),ne(i.enabled,"boolean",`${o}.enabled`,n),ne(i.preview,"boolean",`${o}.preview`,n)}for(const[s,i]of r)i.length>1&&n.push(w("duplicate-port","services",{value:String(s),detail:`Claimed by ${i.join(", ")}.`}))}function Yi(e,t,n){if(e===void 0)return;if(!x(e)){n.push(w("invalid-value",t,{detail:"Expected an object."}));return}const r=s=>s===void 0||typeof s=="number"&&Number.isInteger(s)&&s>=0;!r(e.min)||!r(e.max)?n.push(w("invalid-value",t,{detail:"min and max are whole numbers of instances."})):typeof e.min=="number"&&typeof e.max=="number"&&e.min>e.max&&n.push(w("invalid-value",t,{detail:"min is above max."})),ee(e.metric,Gi,`${t}.metric`,n)}function Ji(e,t,n){for(const[r,s]of Object.entries(e)){const i=`jobs.${r}`;if(!x(s)){n.push(w("invalid-value",i,{detail:"Expected a job object."}));continue}const o=fe(s,"schedule",i,n);o!==void 0&&ar(o,`${i}.schedule`,n),cr(s.timezone,`${i}.timezone`,n),s.run!==void 0&&s.invoke!==void 0?n.push(w("invalid-value",i,{detail:"A job either runs a command or invokes an endpoint, not both."})):s.run===void 0&&s.invoke===void 0&&n.push(w("missing-field",i,{value:"run"}));const a=s.run??s.invoke,c=`${i}.${s.run!==void 0?"run":"invoke"}`;if(a!==void 0&&!x(a))n.push(w("invalid-value",c,{detail:"Expected an object."}));else if(x(a)){const l=fe(a,"service",c,n),d=typeof l=="string"?t[l]:void 0;l!==void 0&&d===void 0&&n.push(w("unknown-service",`${c}.service`,{value:String(l)})),s.run!==void 0?he(a.command)?n.push(...tt(c,a.command,void 0)):n.push(w("missing-field",c,{value:"command"})):(typeof a.path=="string"&&a.path.startsWith("/")||n.push(w("invalid-value",`${c}.path`,{value:a.path===void 0?void 0:String(a.path),detail:'An endpoint path starts with "/".'})),ee(a.method,Kn,`${c}.method`,n),x(d)&&d.port===void 0&&n.push(w("invoke-without-port",c,{value:String(l)})))}ee(s.concurrency,Wi,`${i}.concurrency`,n),or(s.timeout,`${i}.timeout`,n),ee(s.missed,Hi,`${i}.missed`,n),ee(s.availability,yr,`${i}.availability`,n)}}function Xi(e,t,n){if(e===void 0)return;const r=x(e)?e.routes:void 0;if(!(r===void 0&&x(e)&&e.proxies!==void 0)){if(!Array.isArray(r)){n.push(w("invalid-value","ingress",{detail:'Expected { "routes": [...] }.'}));return}r.forEach((s,i)=>{const o=`ingress.routes.${i}`;!x(s)||!(typeof s.path=="string"&&s.path.startsWith("/"))?n.push(w("invalid-value",o,{detail:'A route has a path starting with "/" and a service.'})):(typeof s.service!="string"||!Y(t,s.service))&&n.push(w("unknown-service",`${o}.service`,{value:String(s.service)}))})}}function Zi(e,t){be(e.environments,"environments",t);for(const[n,r]of Object.entries(Vn(e))){const s=`environments.${n}`;if(!x(r)){t.push(w("invalid-value",s,{detail:"Expected an environment object."}));continue}const i=fe(r,"target",s,t);i!==void 0&&!xt.includes(i)&&t.push(w("unknown-target",`${s}.target`,{value:String(i)}));const o=fe(r,"tier",s,t);o!==void 0&&!zn.includes(o)&&t.push(w("invalid-tier",`${s}.tier`,{value:String(o)})),ne(r.debug,"boolean",`${s}.debug`,t),ne(r.connection,"string",`${s}.connection`,t),o==="production"&&r.debug===!0&&t.push(w("debug-in-production",`${s}.debug`,{value:n})),t.push(...as(e,n,r))}}function eo(e,t){if(e!==void 0){if(!x(e)){t.push(w("invalid-value","paths",{severity:"warning",detail:"Expected an object with logs, diagnostics or methodology."}));return}for(const[n,r]of Object.entries(e)){const s=`paths.${n}`;if(!en.includes(n))t.push(w("invalid-value",s,{severity:"warning",detail:`Use one of: ${en.join(", ")}.`}));else if(typeof r!="string")t.push(w("invalid-value",s,{severity:"warning",value:String(r),detail:"Expected a string."}));else{const i=Gn(r);i&&t.push(w("invalid-path",s,{severity:"warning",value:r,detail:Wn[i]}))}}}}function br(e,t={}){const n=[],r=e;r.version!==1&&n.push(w("unsupported-version","version",{value:String(r.version)})),ne(r.name,"string","name",n),ne(r.$schema,"string","$schema",n);const s=be(r.resources,"resources",n),i=be(r.services,"services",n),o=be(r.jobs,"jobs",n);return Te(s,"resources",n),Te(i,"services",n),Te(o,"jobs",n),Vi(s,n),Qi(i,s,n),Ji(o,i,n),Xi(r.ingress,i,n),yi(r,n),Zi(e,n),eo(r.paths,n),Si(e,t.capabilities??wt,n),Ci(e,i,n),Ii(e,n),n}function Ad(e,t={}){let n;try{n=JSON.parse(e.replace(/^﻿/,""))}catch(c){return{manifest:null,issues:[w("invalid-json","",{detail:c instanceof Error?c.message:String(c)})]}}if(!x(n))return{manifest:null,issues:[w("not-an-object","")]};if(n.version===void 0)return{manifest:null,legacy:n,issues:[w("legacy-format","version",{severity:"info"})]};if(n.version!==1)return{manifest:null,issues:[w("unsupported-version","version",{value:JSON.stringify(n.version)})]};const r=br(n,t);if(n.paths===void 0)return{manifest:n,issues:r};const{paths:s,...i}=n,o=Zr(s);return{manifest:Object.keys(o).length?{...i,paths:o}:i,issues:r}}const to={node:[{name:"NODE_ENV",values:{production:"production",development:"development",debug:"development"}}],php:[{name:"APP_ENV",values:{production:"production",development:"local",debug:"local"}},{name:"APP_DEBUG",values:{production:"false",development:"false",debug:"true"}}],dotnet:[{name:"ASPNETCORE_ENVIRONMENT",values:{production:"Production",development:"Development",debug:"Development"}},{name:"DOTNET_ENVIRONMENT",values:{production:"Production",development:"Development",debug:"Development"}}],python:[{name:"FLASK_DEBUG",values:{production:"0",development:"0",debug:"1"}},{name:"DJANGO_DEBUG",values:{production:"False",development:"False",debug:"True"}},{name:"PYTHONDEVMODE",values:{debug:"1"}}],rust:[{name:"RUST_LOG",values:{production:"info",development:"info",debug:"debug"}}]};function Bt(e){return e.tier==="non-production"&&e.debug===!0}function no(e){return e.tier==="production"?"production":Bt(e)?"debug":"development"}function ro(e,t){const n=no(t),r={BUILDERFORCE_ENV:t.name,BUILDERFORCE_TIER:t.tier,BUILDERFORCE_DEBUG:String(Bt(t))};for(const s of to[e]??[]){const i=s.values[n];i!==void 0&&(r[s.name]=i)}return r}function Rd(e){return e.tier!=="non-production"?"off":Bt(e)?"verbose":"basic"}const so={postgres:5432},wr=new Set(["connection","ai"]);function io(e){const t=e.timeout===void 0?void 0:rr(e.timeout),n=t===void 0?{}:{timeoutMs:t};if("http"in e)return{kind:"http",path:e.http,...n};if("port"in e)return{kind:"port",...n};if("query"in e)return{kind:"query",...n};if("exitZero"in e)return{kind:"exit-zero",...n};if("started"in e)return{kind:"started",...n}}function mn(e,t){let n=e;for(;t.has(n);)n++;return t.add(n),n}function oo(e,t,n,r,s,i){const o=(t.uses??[]).flatMap(u=>{if(r.has(u))return[u];const f=s[u];return n.target==="browser"&&f?.type==="queue"&&f.engine==="redis"&&f.on&&r.has(f.on)?[f.on]:[]}),a=[...new Set([...t.dependsOn??[],...o])],c=(t.uses??[]).flatMap(u=>{const f=s[u];if(n.target==="browser"&&f?.type==="queue"&&f.engine==="redis")return[{id:u,type:"queue"}];if(n.target==="browser"&&f?.type==="object-storage")return[{id:u,type:f.type}];if(!f||!wr.has(f.type))return[];const h={id:u,type:f.type};return f.type==="ai"&&f.models&&(h.models=[...f.models]),[h]}),l=t.readiness?io(t.readiness):t.port===void 0&&t.restart==="always"?{kind:"started"}:void 0,d={id:e,type:"application",runtime:t.runtime,env:{...ro(t.runtime,n),...t.env}};return t.role&&(d.role=t.role),t.root&&(d.root=t.root),t.command?Object.assign(d,qi(e,t,n.target,i)):t.args&&(d.args=[...t.args]),t.port!==void 0&&(d.port=t.port),a.length>0&&(d.dependsOn=a),t.reads&&t.reads.length>0&&(d.reads=[...t.reads]),t.preview===!0&&(d.preview=!0),l&&(d.readiness=l),t.restart&&(d.restartPolicy=t.restart),c.length>0&&(d.resourceUses=c),d}function ao(e,t,n,r,s){return{id:e,type:"database",runtime:n,port:r,database:{engine:"postgres",provider:n,persistent:Qn(t.persistent,s),...t.name?{name:t.name}:{},...t.extensions?.length?{extensions:[...t.extensions]}:{}}}}function co(e){if(e.code.startsWith("ingress-"))return w("spec","ingress",{spec:e});const t="serviceId"in e?e.serviceId:void 0;return w("spec",t?`services.${t}`:"services",{spec:e})}function lo(e,t,n){if(n.size===0)return[];const r=[],s=(i,o)=>{typeof o=="string"&&n.has(o)&&r.push(w("disabled-service",i,{value:o}))};for(const[i,o]of t)for(const a of o.dependsOn??[])s(`services.${i}.dependsOn`,a);(e.ingress?.routes??[]).forEach((i,o)=>s(`ingress.routes.${o}.service`,i.service));for(const[i,o]of Object.entries(x(e.jobs)?e.jobs:{}))s(`jobs.${i}.${o.run?"run":"invoke"}.service`,(o.run??o.invoke)?.service);return r}function Nd(e,t,n){const r=cs(e,t),s=[...br(e).filter(v=>!Di(v)),...r.issues],i=r.manifest,o=r.environment;if(!i||!o||nn(s))return{spec:null,environment:o,declined:[],issues:rn(s)};const a=i.resources??{},c=i.services??{},{durability:l}=ls(i),d=Object.entries(c).filter(([,v])=>v.enabled!==!1),u=new Set(Object.keys(c).filter(v=>c[v].enabled===!1));s.push(...lo(i,d,u));const f=[],h=[],$=new Set,p=new Set(d.flatMap(([,v])=>v.port===void 0?[]:[v.port]));for(const[v,E]of Object.entries(a)){const I=Ut(E.type,o.target);if(!I.supported){f.push({id:v,reason:I.reason??`The ${o.target} target does not host "${E.type}" resources.`});continue}const D=so[E.type];if(E.type==="postgres"&&D!==void 0&&I.provider)h.push(ao(v,E,I.provider,mn(D,p),l)),$.add(v);else if(o.target==="browser"&&E.type==="redis"){const j=Object.values(a).some(M=>M.type==="queue"&&M.engine==="redis"&&M.on===v);if(j&&E.persistent===!1){f.push({id:v,reason:"A Redis queue requires persistent message storage."});continue}h.push({id:v,type:"database",runtime:"valkey",port:mn(6379,p),database:{engine:"redis",provider:"valkey",persistent:j||Qn(E.persistent,l),maxMemoryMb:E.maxMemoryMb},readiness:{kind:"query"}}),$.add(v)}else o.target==="browser"&&E.type==="queue"?(E.engine!=="redis"||!E.on||a[E.on]?.type!=="redis")&&f.push({id:v,reason:"The browser supports Redis queues backed by a declared Redis resource."}):!wr.has(E.type)&&!(E.type==="object-storage"&&o.target==="browser")&&f.push({id:v,reason:`"${E.type}" resources on ${o.target} are provisioned by its deployment, not run by the application runtime.`})}for(const[v,E]of d)h.push(oo(v,E,o,$,a,s));const y=x(i.jobs)?Object.keys(i.jobs):[];for(const[v,E]of Object.entries(i.jobs??{}))s.push(...Li(v,E,c,o.target));const b=fr[o.target];if(!b.supported)for(const v of y)s.push(w("jobs-not-run",`jobs.${v}`,{severity:"warning",detail:b.reason}));const _={projectId:n.projectId,services:h};i.name!==void 0&&(_.name=i.name);const S=i.ingress?.routes??[];S.length>0&&(_.ingress={routes:S.map(v=>({path:v.path,serviceId:v.service}))}),s.push(...ds(_).map(co));const P=rn(s);return{spec:nn(P)?null:_,environment:o,declined:f,issues:P}}const _r="^[A-Za-z][A-Za-z0-9_-]*$",uo="^\\d+(ms|s|m|h|d)$",Z=e=>({$ref:`#/$defs/${e}`}),qe=e=>({type:"object",propertyNames:{pattern:_r},additionalProperties:Z(e)}),ae={type:"array",items:{type:"string"}},gn={enum:["session","always-on"]},yn={type:"string",pattern:sr.source},Le=(e,t)=>({type:"object",properties:e,required:t,additionalProperties:!1}),se=(e,t={},n=[])=>({type:"object",properties:{type:{const:e},...t},required:["type",...n],additionalProperties:!1}),ve=(e,t)=>({type:"object",properties:{[e]:t,timeout:Z("duration")},required:[e],additionalProperties:!1}),Cd={$schema:"https://json-schema.org/draft/2020-12/schema",$id:us,title:"Builderforce app manifest v1 (builderforce.json)",type:"object",properties:{$schema:{type:"string"},version:{const:1},name:{type:"string"},resources:qe("resource"),services:qe("service"),jobs:qe("job"),ingress:Z("ingress"),environments:{type:"object",additionalProperties:Z("environment")},paths:Z("paths"),capabilities:{type:"object",properties:Object.fromEntries(wt.ids().map(e=>[e,wt.get(e).configSchema]))},agents:qe("agent"),setup:{type:"array",items:{type:"string",minLength:1},description:"Command lines run once, in order, before the services start; the first non-zero exit stops the launch."},startPage:{type:"string",pattern:"^/[^/\\\\]+\\.html?$",description:'An HTML file directly in the project, shown at "/" instead of index.html.'},egress:{type:"array",items:{type:"string",pattern:"^(https|wss)://"},description:'Origins previews may reach beyond their own and the package CDN. https/wss origins, no path; a wildcard needs two labels after "*.".'},cdnPins:{type:"array",items:{type:"string",pattern:"^.+@.+$"},description:'Package versions pinned on the CDN, "name@range".'}},required:["version"],additionalProperties:!1,$defs:{duration:{type:"string",pattern:uo},budget:di,trigger:{oneOf:[Le({manual:{const:!0}},["manual"]),Le({cron:{type:"string",minLength:1},timezone:{type:"string"}},["cron"]),Le({service:{type:"string"},event:{type:"string",minLength:1}},["service","event"]),Le({event:{type:"string",pattern:ir.source}},["event"])]},agent:{type:"object",properties:{role:yn,workload:yn,instructions:{type:"string",description:"Project-relative. No absolute path, no .. segment."},skills:ae,tools:li,memory:{type:"string",pattern:_r},triggers:{type:"array",items:Z("trigger")},budget:Z("budget")},oneOf:[{required:["role"]},{required:["workload"]}],additionalProperties:!1},resource:{oneOf:[se("postgres",{persistent:{type:"boolean"},extensions:ae,name:{type:"string"}}),se("redis",{persistent:{type:"boolean"},maxMemoryMb:{type:"number",exclusiveMinimum:0}}),se("queue",{engine:{enum:["redis","native"]},on:{type:"string"}},["engine"]),se("object-storage"),se("mail"),se("graph",{engine:{enum:["neo4j","memgraph","age"]}},["engine"]),se("connection",{connection:{type:"string",minLength:1}},["connection"]),se("ai",{models:ae}),se("external",{module:{type:"string",minLength:1},outputs:ae},["module"])]},readiness:{oneOf:[ve("http",{type:"string",pattern:"^/"}),ve("port",{const:!0}),ve("query",{const:!0}),ve("exitZero",{const:!0}),ve("started",{const:!0})]},service:{type:"object",properties:{runtime:{type:"string",minLength:1},root:{type:"string"},command:{type:"string",minLength:1},args:ae,port:{type:"integer",minimum:1,maximum:65535},role:{enum:["frontend","backend"]},uses:ae,dependsOn:ae,reads:ae,preview:{type:"boolean"},readiness:Z("readiness"),restart:{enum:["never","on-failure","always"]},env:{type:"object",additionalProperties:{type:"string"}},availability:gn,enabled:{type:"boolean"},scale:{type:"object",properties:{min:{type:"integer",minimum:0},max:{type:"integer",minimum:0},metric:{enum:["concurrency","cpu","requests"]}},additionalProperties:!1}},required:["runtime","command"],additionalProperties:!1},job:{type:"object",properties:{schedule:{type:"string",minLength:1},timezone:{type:"string"},run:{type:"object",properties:{service:{type:"string"},command:{type:"string",minLength:1}},required:["service","command"],additionalProperties:!1},invoke:{type:"object",properties:{service:{type:"string"},method:{enum:[...Kn]},path:{type:"string",pattern:"^/"}},required:["service","path"],additionalProperties:!1},concurrency:{enum:["allow","forbid","replace"]},timeout:Z("duration"),missed:{enum:["skip","run-once"]},availability:gn},required:["schedule"],oneOf:[{required:["run"]},{required:["invoke"]}],additionalProperties:!1},ingress:{type:"object",properties:{routes:{type:"array",items:{type:"object",properties:{path:{type:"string",pattern:"^/"},service:{type:"string"}},required:["path","service"],additionalProperties:!1}},proxies:{type:"array",description:"Same-origin proxies to a host-side service (the local launcher). Loopback targets only.",items:{type:"object",properties:{path:{type:"string",pattern:"^/[^?#\\\\]+$",description:'Starts with "/", not "/__bf" or "/__bfwc".'},target:{type:"string",pattern:"^https?://",description:"An http(s) URL without credentials, query or fragment."}},required:["path","target"],additionalProperties:!1}}},anyOf:[{required:["routes"]},{required:["proxies"]}],additionalProperties:!1},overrides:{type:"object",properties:{services:{type:"object",additionalProperties:{type:"object"}},resources:{type:"object",additionalProperties:{type:"object"}},jobs:{type:"object",additionalProperties:{type:"object"}}},additionalProperties:!1},paths:{type:"object",properties:{logs:{type:"string",description:"Project-relative. Default .builderforce/logs. No absolute path, no .. segment."},diagnostics:{type:"string",description:"Project-relative. Default .builderforce/diagnostics. No absolute path, no .. segment."},methodology:{type:"string",description:"Project-relative. Default .builderforce/methodology. No absolute path, no .. segment."}},additionalProperties:!1},environment:{type:"object",properties:{target:{enum:[...xt]},connection:{type:"string"},tier:{enum:[...zn]},debug:{type:"boolean"},overrides:Z("overrides")},required:["target","tier"],if:{properties:{tier:{const:"production"}}},then:{properties:{debug:{const:!1}}},additionalProperties:!1}}},fo={discovered:["preparing","failed"],preparing:["starting","stopping","failed"],starting:["ready","stopping","failed"],ready:["running","stopping","failed"],running:["stopping","stopped","failed"],stopping:["stopped","failed"],stopped:["preparing"],failed:["preparing","stopped"]},st=new Set(["preparing","starting","ready","running"]);class po extends Error{serviceId;from;to;constructor(t,n,r){super(`Service "${t}" cannot go from "${n}" to "${r}".`),this.serviceId=t,this.from=n,this.to=r,this.name="IllegalTransitionError"}}function ho(e,t){return fo[e].includes(t)}function $o(e,t){let n="discovered";return{serviceId:e,get state(){return n},transition(r){if(!ho(n,r))throw new po(e,n,r);const s={serviceId:e,from:n,to:r};return n=r,t?.(s),s}}}const mo={maxRestarts:5,backoffMs:250,maxBackoffMs:5e3};function go(e,t,n,r,s={}){const{maxRestarts:i,backoffMs:o,maxBackoffMs:a}={...mo,...s};return t==="exit-zero"&&n===0?{restart:!1,reason:"completed"}:e==="always"||e==="on-failure"&&n!==0?r>=i?{restart:!1,reason:"limit"}:{restart:!0,delayMs:Math.min(a,o*2**r)}:{restart:!1,reason:"policy"}}function yo(e){const t=new Map(e.map(n=>[n.id,n]));return{providers:[...t.values()],resolve(n){const r=t.get(n.runtime);if(!r){const i=[...t.keys()].join(", ")||"none";return{ok:!1,reason:`No runtime provider for "${n.runtime}" (available: ${i}).`}}const s=r.accepts(n);return s.ok?{ok:!0,provider:r}:{ok:!1,reason:s.reason}}}}function bo(e,t){const n=[];for(const r of e){const s=t.resolve(r);s.ok||n.push({serviceId:r.id,reason:s.reason})}return n.length===0?{ok:!0}:{ok:!1,declined:n}}function J(e,t){return e.replace(/\{(\w+)\}/g,(n,r)=>Object.hasOwn(t,r)?String(t[r]):n)}function wo(e){return e.title===""?[...e.lines]:["",`## ${e.title}`,...e.lines]}function Je(e,t,n,r){return{id:e,title:t,lines:n.length>0?[...n]:[r]}}function xd(e,t={}){const n=e.flatMap(wo);return`${(t.redact?n.map(t.redact):n).join(`
`)}
`}const _o=200,vo=500;function Eo(e,t,n){const r=e.tier==="production"?n.yes:e.tier==="non-production"?n.no:n.unknown;return{id:"environment",title:n.environmentTitle,lines:[`${n.name}: ${e.name??n.unknown}`,`${n.environment}: ${e.environment??n.none}`,...t.afterEnvironment??[],`${n.production}: ${r}`,...t.trailing??[]]}}function ko(e,t){const{fields:n}=t,r=[e.id,`${n.runtime}=${e.runtime}`,`${n.state}=${e.state}`];e.port!==void 0&&r.push(`${n.port}=${e.port}`),r.push(`${n.restarts}=${e.restarts}`),e.exitCode!==void 0&&r.push(`${n.exit}=${e.exitCode}`),e.url&&r.push(`${n.url}=${e.url}`);const s=`- ${r.join(" ")}`;if(!e.lastError)return s;const{phase:i,message:o,exitCode:a,willRestart:c}=e.lastError,l=a!==void 0?J(t.failureExit,{code:a}):"",d=c?t.failureWillRestart:"";return`${s}
  ${J(t.failure,{phase:i,exit:l,restart:d,message:o})}`}function So(e,t){const r=`- [${e.kind==="declined"?t.issueDeclined:e.kind==="skipped"?J(t.issueSkipped,{severity:e.severity}):e.severity}]${e.subject?` ${e.subject}:`:""} ${e.text}`;return e.details?.length?`${r}
${e.details.map(s=>`  - ${s}`).join(`
`)}`:r}function bn(e){return e.kind==="skipped"&&e.subject?4:e.severity==="error"?0:e.kind==="declined"?1:e.severity==="warning"?2:3}function To(e,t){const n=[...e].sort((s,i)=>bn(s)-bn(i)).slice(0,_o).map(s=>So(s,t)),r=e.length-n.length;return r>0&&n.push(`- ${J(t.issuesMore,{count:r})}`),Je("issues",J(t.issuesTitle,{count:e.length}),n,t.none)}function Po(e,t,n){const r=e.slice(-vo),s=e.length+t;let i=J(n.logsTitle,{count:e.length});r.length<e.length?i=J(n.logsTitleCut,{shown:r.length,total:s,omitted:s-r.length}):t>0&&(i=J(n.logsTitleDropped,{count:e.length,dropped:t}));const o=r.map(a=>`[${a.serviceId}]${a.source==="runtime"?` ${n.logRuntimeMark}`:""} ${a.text}`);return Je("logs",i,o,n.noOutput)}function Id(e,t,n){const r=[Eo(e,t,n),Je("services",J(n.servicesTitle,{count:e.services.length}),e.services.map(s=>ko(s,n)),n.none),To(e.issues,n)];if(t.errors){const s=t.errors.map(i=>`- ${J(n.errorLine,{phase:i.phase,serviceId:i.serviceId,message:i.message})}`);r.push(Je("errors",J(n.errorsTitle,{count:t.errors.length}),s,n.none))}return r.push(Po(t.logs??[],t.droppedLogs??0,n),...t.extra??[]),r}function Dd(e,t={}){const n=t.service||void 0,r=t.source||void 0,s=t.text?.trim().toLowerCase()||void 0;return n===void 0&&r===void 0&&s===void 0?e:e.filter(i=>(n===void 0||i.serviceId===n)&&(r===void 0||i.source===r)&&(s===void 0||i.text.toLowerCase().includes(s)))}function qd(e){const t=new Set,n=new Set;for(const r of e)t.add(r.serviceId),n.add(r.source);return{services:[...t],sources:[...n]}}function Oo(){let e=Promise.resolve(),t=0;return{run(n){const r=t===0,s=e;t+=1;let i;e=new Promise(c=>i=c);let o;if(r)try{o=Promise.resolve(n())}catch(c){o=Promise.reject(c)}else o=s.then(n);const a=()=>{t-=1,i()};return o.then(a,a),o}}}const Ao=20;function Ro(e,t,n=Ao,r){return{services:e.map(s=>({id:s.id,state:s.state,...s.restarts>0?{restarts:s.restarts}:{},...s.exitCode!==void 0?{lastExitCode:s.exitCode}:{},lastLines:t.recent(s.id,n),...r?{resources:r(s.id)}:{}}))}}const Me=new Uint8Array,No=new TextEncoder;function ce(e,t){return{status:e,headers:{"content-type":"application/xml"},body:ye(No.encode(`<Error><Code>${t}</Code></Error>`))}}async function it(e,t,n,r,s){const i=await new Promise((o,a)=>{const c=indexedDB.open("bfwc-s3-"+JSON.stringify([e,t]),1);c.onupgradeneeded=()=>c.result.createObjectStore("objects"),c.onsuccess=()=>o(c.result),c.onerror=()=>a(c.error)});try{return await new Promise((o,a)=>{const c=r==="PUT"||r==="DELETE",l=i.transaction("objects",c?"readwrite":"readonly",{durability:c?"strict":"default"}),d=l.objectStore("objects");let u;r==="PUT"?d.put(s,n):r==="DELETE"?d.delete(n):u=d.get(n),l.oncomplete=()=>o(u?.result),l.onabort=()=>a(l.error??new Error("Object storage transaction aborted."))})}finally{i.close()}}function Co(e){let t=4294967295;for(const r of e){t^=r;for(let s=0;s<8;s++)t=t>>>1^(t&1?3988292384:0)}const n=new ArrayBuffer(4);return new DataView(n).setUint32(0,~t),It(new Uint8Array(n))}function xo(e,t){return async n=>{const r=new URL(n.url,"http://localhost"),[,s,...i]=r.pathname.split("/");if(!s||!t.includes(s))return ce(404,"NoSuchBucket");if(!i.length||Array.from(r.searchParams.keys()).some(d=>d!=="x-id"))return ce(501,"NotImplemented");let o;try{o=decodeURIComponent(i.join("/"))}catch{return ce(400,"InvalidURI")}if(!o)return ce(400,"InvalidObjectName");const a=new Headers(n.headers);if(["range","if-match","if-none-match","x-amz-copy-source","x-amz-trailer","x-amz-checksum-crc32c","x-amz-checksum-sha256","x-amz-checksum-sha1"].some(d=>a.has(d)))return ce(501,"NotImplemented");const c=n.method;if(c==="PUT"){const d=n.body??Me,u=Yn("md5").digest(d),f=a.get("x-amz-checksum-crc32");if(f&&f!==Co(d)||a.has("content-md5")&&a.get("content-md5")!==It(u))return ce(400,"BadDigest");const h='"'+Array.from(u,$=>$.toString(16).padStart(2,"0")).join("")+'"';return await it(e,s,o,c,{bytes:d,etag:h,contentType:a.get("content-type")??"application/octet-stream",modified:new Date().toUTCString()}),{status:200,headers:{etag:h,...f?{"x-amz-checksum-crc32":f}:{}},body:ye(Me)}}if(c==="DELETE")return await it(e,s,o,c),{status:204,headers:{},body:ye(Me)};if(c!=="GET"&&c!=="HEAD")return ce(501,"NotImplemented");const l=await it(e,s,o,c);return l?{status:200,headers:{etag:l.etag,"last-modified":l.modified,"content-type":l.contentType,"content-length":String(l.bytes.length)},body:ye(c==="HEAD"?Me:l.bytes)}:ce(404,"NoSuchKey")}}function Io(e,t,n){const r=[],s=new Map;try{for(const i of e.services){const o=i.resourceUses?.filter(f=>f.type==="object-storage").map(f=>f.id)??[];if(!o.length||!fs(i))continue;if(!n||!globalThis.indexedDB)throw new Error("Object storage requires a private service port and IndexedDB.");const a={applicationId:t,serviceId:i.id},c=xo(e.projectId,o);let l=n(0,c,a);const d=l.port,u=`http://localhost:${d}`;s.set(i.id,{AWS_REGION:"us-east-1",AWS_ACCESS_KEY_ID:"browser",AWS_SECRET_ACCESS_KEY:crypto.randomUUID(),AWS_ENDPOINT_URL_S3:u,S3_ENDPOINT:u,...Object.fromEntries(o.map(f=>[ps(f)+"_BUCKET",f]))}),r.push({open(){l??=n(d,c,a)},close(){l?.close(),l=void 0}})}}catch(i){for(const o of r)o.close();throw i}return{environment:s,open(){for(const i of r)i.open()},close(){for(const i of r)i.close()}}}class pe extends Error{error;constructor(t){super(t.message),this.error=t,this.name="ServiceFailure"}}function je(e,t={}){const n=[],r=new Promise((s,i)=>{const o=()=>{let a=!1;for(const c of e){const l=c.readiness();if(l==="down")return i(new pe(c.failure()));l==="pending"&&(a=!0)}a||s()};for(const a of e)n.push(a.onChange(o));o()});return We(r,{signal:t.signal,ms:t.timeoutMs}).finally(()=>n.forEach(s=>s()))}const Do=5e3;function qo(e={}){const t=Hs(Math.max(1,e.history??Do)),n=Math.max(1,e.readerBuffer??1e3),r=new Set;let s=!1;const i=(c,l)=>{if((c.controller.desiredSize??0)<=1){c.dropped+=1;return}c.dropped>0&&(c.controller.enqueue({serviceId:l.serviceId,source:"runtime",text:`${c.dropped} log lines dropped (reader fell behind).`,at:l.at}),c.dropped=0),c.controller.enqueue(l)},o=c=>{t.push(c);for(const l of r)l.wanted(c)&&i(l,c)},a=(c,l,d)=>o({serviceId:c,source:l,text:d,at:Date.now()});return{pipe(c,l){return(async()=>{let d,u="";try{for(d=l.getReader();;){const{value:f,done:h}=await d.read();if(h)break;const $=(u+f).split(/\r?\n/);u=$.pop()??"";for(const p of $)a(c,"output",p)}}catch(f){a(c,"runtime",`Output stopped: ${de(f)}`)}finally{u&&a(c,"output",u),d?.releaseLock()}})()},note:(c,l)=>a(c,"runtime",l),recent(c,l){if(l<=0)return[];const d=[];for(const u of t)u.serviceId===c&&(d.push(u.text),d.length>l&&d.shift());return d},stream(c){let l;return new ReadableStream({start(d){l={wanted:u=>c===void 0||u.serviceId===c,controller:d,dropped:0};for(const u of t)l.wanted(u)&&d.enqueue(u);s?d.close():r.add(l)},cancel(){l&&r.delete(l)}},new CountQueuingStrategy({highWaterMark:n}))},close(){s=!0;for(const c of r)c.controller.close();r.clear()}}}function Lo(e,t){const n=new Set([t]);for(const r of e.stopOrder)if(n.has(r))for(const s of e.dependenciesOf(r))n.add(s);return e.startOrder.filter(r=>n.has(r))}function Mo(e,t){const n=new Set([t]);for(const r of e.startOrder)e.dependenciesOf(r).some(s=>n.has(s))&&n.add(r);return e.stopOrder.filter(r=>n.has(r))}function jo(){let e;return{get pending(){return e!==void 0},schedule(t,n){clearTimeout(e),e=setTimeout(()=>{e=void 0,n()},t)},cancel(){clearTimeout(e),e=void 0}}}function Uo(e,t){return t===void 0?`Exited with code ${e}.`:new RegExp(`^Exited with code ${e}\\b`).test(t)?t:`Exited with code ${e} before ready: ${t}`}function Fo(e){const{spec:t,logs:n}=e,r=Dt(t),s=hs(t),i=r.timeoutMs??e.readinessTimeoutMs,o=yt(),a=$o(t.id,g=>{e.onStateChange(g),o.emit()}),c=jo(),l=(g,m,T=!1,A)=>({serviceId:t.id,phase:g,message:m,exitCode:A,willRestart:T});let d,u,f=!1,h=!1,$=0,p=0,y,b,_,S,P=l("stopped","Not started.");function v(){const g={controller:new AbortController};d=g,u=g,f=!1,D(g)}const E=g=>({env:e.env,signal:g.controller.signal,security:e.security,projectId:e.projectId,...e.services?{services:e.services}:{}});function I(g){const m=e.buildDependencies?.();if(!m)return;const T=e.registry.resolve(t);if(!T.ok||!T.provider.prepare)return;const{provider:A}=T;je(m,{signal:g.controller.signal,timeoutMs:e.dependencyTimeoutMs}).then(async()=>{if(d===g)try{await A.prepare(t,E(g))}catch(O){g.controller.signal.aborted||n.note(t.id,`Building ahead of the start failed (${de(O)}); it builds again when it starts.`)}},()=>{})}async function D(g){a.transition("preparing"),I(g);try{await je(e.dependencies(),{signal:g.controller.signal,timeoutMs:e.dependencyTimeoutMs})}catch(O){const F=O instanceof pe?`Dependency "${O.error.serviceId}" is not available: ${O.error.message}`:`Dependencies not ready: ${de(O)}`;return q(g,{phase:"dependency",message:F})}if(d!==g)return;const m=e.registry.resolve(t);if(!m.ok)return q(g,{phase:"declined",message:m.reason});if(b&&await We(b,{ms:e.stopTimeoutMs,onTimeout:()=>{},signal:g.controller.signal,onAbort:()=>{}}),d!==g)return;a.transition("starting");let T;try{g.handlePromise=Promise.resolve(m.provider.start(t,E(g))),T=await g.handlePromise}catch(O){return q(g,{phase:"start",message:de(O)})}if(g.handle=T,d!==g){g.abandoned?b=gs(T):T.output.cancel().catch(()=>{});return}g.drained=n.pipe(t.id,T.output),b=T.wait();const A=T.wait().then(async O=>(g.exitCode=O,_=O,await M(g,O),O));A.then(O=>C(g,O));try{const O=r.kind==="exit-zero"?T.ready().then(()=>j(g,T,A)):T.ready();await We(O,{ms:i,onTimeout:()=>{throw new Error(`Not ready after ${i}ms (${r.kind} readiness).`)},signal:g.controller.signal})}catch(O){if(d!==g)return;const F=de(O);if(g.exitCode!==void 0||await nt(T,0)!==void 0){g.readinessReason=F;return}return d!==g?void 0:q(g,{phase:"readiness",message:F})}d===g&&k(g)}async function j(g,m,T){(g.exitCode!==void 0||await nt(m,0)!==void 0)&&await T}function M(g,m){const T=g.drained;if(!T)return Promise.resolve();const A=e.stopTimeoutMs,O=F=>(n.note(t.id,`Output could not be read to its end: ${de(F)}`),!0);return g.outputDone??=We(T.then(()=>!0,O),{ms:A,onTimeout:()=>!1}).then(F=>{F||n.note(t.id,`Output did not end within ${A}ms of the exit (code ${m}); later lines may follow.`)})}function k(g){g.readyAt=Date.now(),S=void 0,a.transition("ready"),f=!0,a.transition("running"),g.completed&&U(g)}function C(g,m){if(d===g){if(r.kind==="exit-zero"&&m===0){g.completed=!0,a.state==="running"?U(g):a.state==="starting"&&k(g);return}q(g,{phase:"exit",message:Uo(m,g.readinessReason),exitCode:m,clean:a.state==="running"&&m===0})}}function U(g){d=void 0,g.controller.abort(),n.note(t.id,"Completed."),a.transition("stopped")}function q(g,m){if(d!==g)return;d=void 0,g.controller.abort(),g.handle&&g.exitCode===void 0&&g.handle.kill("SIGKILL"),sn(e.processes,e.security),g.readyAt!==void 0&&Date.now()-g.readyAt>=e.stableAfterMs&&($=0);const A=m.phase==="declined"||m.phase==="dependency"?{restart:!1}:go(s,r.kind,m.exitCode??1,$,e.restart),O=l(m.phase,m.message,A.restart,m.exitCode);f=!1,P=O,A.restart&&c.schedule(A.delayMs,v),a.transition(m.clean?"stopped":"failed"),m.clean?n.note(t.id,"Exited with code 0."):(S=O,n.note(t.id,`Failed (${m.phase}): ${m.message}`),e.onError(O)),A.restart&&($+=1,n.note(t.id,`Restarting in ${A.delayMs}ms (${s}, attempt ${$}).`))}async function V(){c.cancel();const g=d;if(d=void 0,f=!1,P=l("stopped","Stopped."),st.has(a.state)){a.transition("stopping");const m=g?await ms(g,e.stopTimeoutMs):void 0;if(m&&(b=m.wait()),m&&g){const T=g.exitCode??await nt(m,0);T!==void 0&&await M(g,T)}sn(e.processes,e.security),a.transition("stopped")}else a.state==="failed"?a.transition("stopped"):o.emit()}const H={id:t.id,async start(){const g=p;if(y&&await y,g!==p)throw new pe(l("stopped","Stopped before it started."));return!f&&!st.has(a.state)&&!c.pending&&($=0,v()),je([H])},stop(){return p+=1,y??=V().finally(()=>y=void 0),y},async restart(){h=!0;try{const g=H.stop(),m=p;if(await g,m!==p)throw new pe(l("stopped","Stopped while restarting."));$=0,v()}finally{h=!1,o.emit()}return je([H])},readiness:()=>f?"ready":st.has(a.state)||c.pending||h?"pending":"down",failure:()=>P,onChange:g=>o.on(g),outputDrained:()=>u?.exitCode===void 0?Promise.resolve():M(u,u.exitCode),url:()=>d?.handle?.url(),database:()=>d?.handle?.database,snapshot:()=>({id:t.id,type:t.type,runtime:t.runtime,role:$s(t),state:a.state,...t.preview===!0?{preview:!0}:{},port:t.port,url:d?.handle?.url(),restarts:$,exitCode:_,error:S})};return H}const Ue={readinessTimeoutMs:12e4,dependencyTimeoutMs:6e5,stopTimeoutMs:5e3,stableAfterMs:1e4},Bo=e=>"resolve"in e;async function ot(e,t=!1){const r=(await Promise.allSettled(e.map(([,s])=>s))).flatMap((s,i)=>{if(s.status==="fulfilled")return[];const o=s.reason instanceof pe?s.reason.error:{serviceId:e[i][0],phase:"start",message:de(s.reason),willRestart:!1};return o.phase==="stopped"&&!t?[]:[o]});if(r.length>0)throw new gt(r)}function Go(e){const t=e.name!==void 0,n=t?JSON.stringify(e.name):e.services.map(i=>`${i.id}\0${i.root??"/"}`).sort().join(""),r=Yn("sha256").digest(new TextEncoder().encode(n)),s=Array.from(r.subarray(0,8),i=>i.toString(16).padStart(2,"0")).join("");return`app:${e.projectId}:${t?"named-":""}${s}`}function Ld(e,t){const n=ys(e),r=Bo(t.providers)?t.providers:yo(t.providers),s=qo({history:t.logHistory,readerBuffer:t.logReaderBuffer}),i=yt(),o=yt(),a=new Map;let c=!1;const l=Go(e),d=e.name!==void 0,u=t.runtime.onWarning?.((m,T)=>{m.applicationId===l&&a.has(m.serviceId)&&s.note(m.serviceId,T)}),f=(m,T)=>{const A=r.resolve(m);return A.ok?A.provider.databaseCredentials?.(m,T):void 0},h=(m,T)=>{const A=r.resolve(m);return A.ok?A.provider.databaseHttpEndpoint?.(m,T):void 0},$=t.processes??t.runtime,p=t.portPolicy??t.runtime.portPolicy,y=t.runtime.listenHttp?.bind(t.runtime),b=t.hostRelay&&y?es({applicationId:l,services:e.services,relay:t.hostRelay,listen:y}):void 0,_=(m,T)=>{const A=b?.baseUrl(T.id,m);return A?{baseUrl:A}:void 0};let S;try{S=Io(e,l,y);for(const m of n.startOrder){const T=n.dependenciesOf(m).map(O=>a.get(O)),A=n.buildDependenciesOf(m).map(O=>a.get(O));a.set(m,Fo({spec:e.services.find(O=>O.id===m),env:{...S.environment.get(m),...bs(e,m,{databaseCredentials:f,databaseHttpEndpoint:h,aiEndpoint:_})},registry:r,logs:s,onStateChange:O=>i.emit(O),onError:O=>o.emit(O),dependencies:()=>T,buildDependencies:()=>A,readinessTimeoutMs:t.readinessTimeoutMs??Ue.readinessTimeoutMs,dependencyTimeoutMs:t.dependencyTimeoutMs??Ue.dependencyTimeoutMs,stopTimeoutMs:t.stopTimeoutMs??Ue.stopTimeoutMs,restart:t.restart??{},stableAfterMs:t.stableAfterMs??Ue.stableAfterMs,security:Object.freeze({applicationId:l,serviceId:m}),projectId:e.projectId,services:e.services,processes:$}))}}catch(m){throw u?.(),S?.close(),b?.close(),m}const P=m=>{const T=a.get(m);if(!T)throw new Error(`No service "${m}" in this application.`);return T},v=()=>{if(c)throw new Error("This application runtime was disposed.")};let E,I;const D={},j=()=>{t.runtime.declareServiceRoots?.(l,e.services.map(m=>m.root??"/"),D);for(const m of e.services)m.reads?.length&&t.runtime.declareServiceReads?.(l,m.root??"/",m.reads)},M=()=>{S.open(),b?.open(),E??=p.register(l,e),e.ingress?.routes.length&&(I??=t.runtime.registerIngress?.(l,e))};let k=0;const C=m=>new pe({serviceId:m,phase:"stopped",message:"Stopped before it started.",willRestart:!1}),U=m=>m instanceof pe&&m.error.phase==="stopped",q=async()=>{k+=1;const m=E;I?.(),I=void 0;for(const T of n.stopOrder)await P(T).stop();S.close(),b?.close(),!(d&&(!m||m!==E))&&($.killApplication(l),d&&t.runtime.forgetApplication?.(l),E?.(),E=void 0)},V=m=>{const T=bo(m,r);if(T.ok)return;const A=T.declined.map(({serviceId:O,reason:F})=>({serviceId:O,phase:"declined",message:F,willRestart:!1}));throw A.forEach(O=>o.emit(O)),new gt(A)},H=Oo(),g=m=>{const T=e.services.find(A=>A.id===m);return ws(P(m).snapshot(),new Set(Dt(T).kind==="exit-zero"?[m]:[]))};return{projectId:e.projectId,applicationId:l,async start(){v();const m=k;let T;try{T=await H.run(async()=>{if(m!==k)throw C(e.services[0]?.id??"");return v(),V(e.services),M(),j(),n.startOrder.map(A=>[A,P(A).start()])})}catch(A){if(U(A))return;throw A}await ot(T)},stop:q,async restart(m){v();const T=P(m),A=k;let O;try{O=await H.run(async()=>{if(A!==k)throw C(m);return v(),j(),d&&M(),[[m,T.restart()]]})}catch(F){if(U(F))return;throw F}await ot(O)},async stopService(m){return v(),P(m),H.run(async()=>{v();const T=[];for(const A of Mo(n,m))try{await P(A).stop()}catch(O){T.push(O)}if(T.length>0)throw new AggregateError(T,`${T.length} service(s) failed to stop.`)})},async startService(m){v(),P(m);const T=k,A=await H.run(async()=>{if(v(),T!==k)throw new gt([C(m).error]);const O=Lo(n,m);return V(e.services.filter(F=>O.includes(F.id))),M(),j(),O.map(F=>[F,F===m&&g(F)?P(F).restart():P(F).start()])});await ot(A,!0)},async dispose(){c||(c=!0,await q(),b?.close(),d||t.runtime.forgetApplication?.(l),t.runtime.forgetServiceRoots?.(l,D),await Promise.all([...a.values()].map(m=>m.outputDrained())),u?.(),s.close())},getService:m=>a.get(m)?.snapshot(),listServices:()=>n.startOrder.map(m=>P(m).snapshot()),diagnostics:()=>Ro(n.startOrder.map(m=>P(m).snapshot()),s,void 0,$.resourceUsage&&(m=>$.resourceUsage(l,m))),getUrl:m=>a.get(m)?.url(),logs:m=>s.stream(m),onStateChange:m=>i.on(m),onError:m=>o.on(m),database(m){const T=P(m);if(e.services.find(O=>O.id===m)?.type!=="database")throw new Error(`Service "${m}" is not a database.`);const A=async()=>T.database()??Promise.reject(new Error(`Database "${m}" is not running.`));return{export:async()=>(await A()).export(),import:async O=>(await A()).import(O),reset:async()=>(await A()).reset()}}}}const Wo=String.raw`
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
`,Ho=String.raw`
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
`,Vo=String.raw`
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
`,zo=String.raw`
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
`,Ko=String.raw`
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
`,Qo=String.raw`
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
`,Gt="/.bfwc/shims",vr=[{specifier:"cloudflare:workers",file:"cloudflare-workers.js",source:Ho},{specifier:"@cloudflare/containers",file:"containers.js",source:Vo},{specifier:"bfwc:server",file:"server.js",source:zo},{specifier:"bfwc:bindings",file:"bindings.js",source:Wo},{specifier:"bfwc:store",file:"store.js",source:Ko},{specifier:"bfwc:websocket",file:"websocket.js",source:Qo}],Yo=Object.fromEntries(vr.map(e=>[e.specifier,`${Gt}/${e.file}`])),Jo=Object.fromEntries(vr.map(e=>[`${Gt}/${e.file}`,e.source])),Xo=3,Zo=64,ea=1e3,ta=500,na="/.bfwc/workers/unparseable-modules.json",wn=/\.[cm]?js$/,ra=new Set(["(","[","{"]),sa=new Set([")","]","}"]);function ia(e){const t=[0];let n=0;for(let r=0;r<e.length;r++){const s=e[r];if(s==='"'||s==="'"||s==="`")for(r++;r<e.length&&e[r]!==s;r++)e[r]==="\\"&&r++;else if(s==="/"&&e[r+1]==="/"){if(r=e.indexOf(`
`,r),r<0)break}else if(s==="/"&&e[r+1]==="*"){if(r=e.indexOf("*/",r+2),r<0)break;r++}else if(ra.has(s))t.push(0);else if(sa.has(s))t.length>1&&t.pop();else if(s===";")t[t.length-1]=0;else if(s===","){if(++t[t.length-1]>=ea)return!0}else if(s==="e"&&e.startsWith("else",r)&&++n>=ta)return!0}return!1}const _n=e=>`${e.length}-${nr(e,16)}`;function oa(e,t=na){let n={};try{const r=JSON.parse(e.readText(t)??"{}");r.verdicts&&typeof r.verdicts=="object"&&(n=r.verdicts)}catch{}return{get:r=>n[_n(r)],set(r,s){n[_n(r)]=s,e.mkdir(re(t)),e.writeFile(t,JSON.stringify({verdicts:n}))}}}async function aa(e,t,n){const{fs:r,bundler:s}=e,i=e.verdicts??oa(r),o=new Set,a=new Map,c=new Map,l=y=>(o.has(y)||(o.add(y),e.onWarning?.(`${y} is too deeply nested for the in-browser bundler; it is loaded unbundled`)),{external:e.inProcess?.(y)??y});let d=Promise.resolve(),u=0;function f(y,b){const _=async()=>{try{return await s.transformer.transform(b,{loader:"js",sourcefile:y,define:{},jsx:{runtime:"automatic",importSource:"react"}}),!1}catch(P){return dn(P)}},S=d.then(async()=>{const P=await _()&&await _();return i.set(b,P),P&&u++,P});return d=S,S}function h(y){const b=a.get(y);if(b!==void 0)return b;const _=wn.test(y)?r.readText(y):void 0;let S=!1;return _!==void 0&&s.transformer&&(S=i.get(_)??(ia(_)?f(y,_).then(P=>(a.set(y,P),P)):!1)),a.set(y,S),S}const $={resolve(y,b,_){const S=v=>{if(!v||"external"in v||v.query)return v;const E=h(v.path);return typeof E=="boolean"?E?l(v.path):v:E.then(I=>I?l(v.path):v)},P=t.resolve(y,b,_);return P instanceof Promise?P.then(S):S(P)},async load(y,b){const _=await t.load(y,b);return wn.test(y)&&r.isFile(y)&&c.set(y,_.contents.length),_}};for(let y=0;;){const b=u;c.clear();try{return await n($)}catch(_){if(!dn(_))throw _;if(await d,u>b)continue;y++;const S=s.transformer?await p():void 0;if(!S)throw new Error(`${_.message}. No module that could be loaded unbundled caused it${o.size>0?` (already left out: ${[...o].join(", ")})`:""}.`,{cause:_});if(y>=Xo)throw new Error(`${_.message}. The bundler crashed ${y} times; the last module it could not take was ${S} (left out from the next start on).`,{cause:_})}}async function p(){const y=[...c].filter(([b])=>a.get(b)!==!0&&!o.has(b)).sort((b,_)=>_[1]-b[1]).slice(0,Zo);for(const[b]of y){const _=r.readText(b);if(_===void 0||i.get(_)===!1)continue;const S=await f(b,_);if(a.set(b,S),S)return b}}}const ca=["workerd","worker","browser",...Ks.filter(e=>e!=="node")],vn=[".ts",".tsx",".mts",".js",".mjs",".cjs",".json"],la={".ts":"ts",".mts":"ts",".tsx":"tsx",".js":"js",".mjs":"js",".cjs":"js",".json":"json",".txt":"text",".html":"text",".sql":"text"},En=new Set(["assert","async_hooks","buffer","crypto","events","fs","http","https","net","os","path","perf_hooks","process","querystring","stream","string_decoder","timers","tls","url","util","zlib"]);function da(e,t){const n=t?e.readText(t):void 0;if(!t||!n)return[];const r=Vs(n).compilerOptions??{},s=Object.fromEntries(Object.entries(r.paths??{}).map(([i,o])=>[i,Array.isArray(o)?o.filter(a=>!(typeof a=="string"&&/\.d\.[cm]?ts$/.test(a))):o]));return _s(s,G(re(t),r.baseUrl??"."))}function kn(e,t){if(e.isFile(t))return t;for(const r of vn)if(e.isFile(t+r))return t+r;const n=/\.[cm]?js$/.exec(t);if(n){for(const r of[".ts",".tsx",".mts"])if(e.isFile(t.slice(0,n.index)+r))return t.slice(0,n.index)+r}for(const r of vn)if(e.isFile(`${t}/index${r}`))return`${t}/index${r}`}function ua(e,t,n,r){const s=da(e,t),i=t?re(t):void 0,o=(c,l)=>l===c||l.startsWith(c==="/"?"/":`${c}/`);return{resolve:(c,l)=>{if(c in n)return{path:c};const d=Yo[c];if(d)return{path:d};if(c.startsWith("node:")||En.has(c))return{external:c.startsWith("node:")?c:`node:${c}`};if(c.startsWith("cloudflare:"))return;const u=l?re(l):"/";if(c.startsWith(".")||c.startsWith("/")){const h=kn(e,G(u,c));return h?{path:h}:void 0}for(const h of s)for(const $ of vs(h,c)){const p=kn(e,$);if(p)return{path:p}}const f=i!==void 0&&!o(i,u)?[u,i]:[u];for(const h of f)try{const $=zs(e,c,h,{conditions:ca,isBuiltin:p=>En.has(p)});return"builtin"in $?{external:`node:${$.builtin}`}:{path:$.path}}catch{}},load(c){const l=n[c]??Jo[c];if(l!==void 0)return{contents:l,loader:"js"};r?.(c);const d=e.readFile(c);if(d===void 0)throw new Error(`Cannot read ${c}.`);const u=la[/\.[^./]+$/.exec(c)?.[0]??""];if(!u)throw new Error(`The workers runtime cannot bundle ${c}: no loader for its extension.`);return{contents:d,loader:u}}}}const Sn=new WeakMap;function fa(e){const t=(Sn.get(e.bundler)??Promise.resolve()).then(()=>pa(e));return Sn.set(e.bundler,t.catch(()=>{})),t}async function pa(e){const t=`${Gt}/entry.js`;e.tsconfig&&e.onRead?.(e.tsconfig);const n=ua(e.fs,e.tsconfig,{[t]:e.entrySource},e.onRead),r=await aa({fs:e.fs,bundler:e.bundler,onWarning:e.onWarning,inProcess:e.inProcess},n,i=>e.bundler.bundle({entryPoints:[t],host:i,define:{},jsx:{runtime:"automatic",importSource:"react"},minify:!1,splitting:!1})),s=r.entries[t]?.js;if(!s)throw new Error("The bundler produced no output for the Worker.");for(const i of r.files){const o=G(e.outDir,i.path);e.fs.mkdir(re(o)),e.fs.writeFile(o,i.contents),e.onWrite?.(o)}return G(e.outDir,s)}function Er(e,t){const n=e.readFile(t);if(n===void 0)return;const r=typeof n=="string"?new TextEncoder().encode(n):n;return`${r.byteLength}-${nr(r,16)}`}function ha(e,t){return t.inputs.every(([n,r])=>Er(e,n)===r)}function $a(e){const t=new TextEncoder().encode(JSON.stringify({key:e.key,entry:e.entry,inputs:e.inputs,files:e.files.map(([i,o])=>[i,o.byteLength])})),n=4+t.byteLength+e.files.reduce((i,[,o])=>i+o.byteLength,0),r=new Uint8Array(n);new DataView(r.buffer).setUint32(0,t.byteLength),r.set(t,4);let s=4+t.byteLength;for(const[,i]of e.files)r.set(i,s),s+=i.byteLength;return r}function ma(e){try{const t=new DataView(e.buffer,e.byteOffset,e.byteLength).getUint32(0),n=JSON.parse(new TextDecoder().decode(e.subarray(4,4+t)));let r=4+t;const s=n.files.map(([i,o])=>{const a=e.slice(r,r+o);return r+=o,[i,a]});return r!==e.byteLength?void 0:{key:n.key,entry:n.entry,inputs:n.inputs,files:s}}catch{return}}function ga(e="bfwc-worker-bundles",t){const n=Qs(e,t),r=s=>`https://bfwc-cache.invalid/workers/${encodeURIComponent(s)}`;return{async get(s){const i=await(await n())?.match(r(s)).catch(()=>{});return i?ma(new Uint8Array(await i.arrayBuffer())):void 0},async put(s,i){const o=$a(i).buffer;await(await n())?.put(r(s),new Response(o)).catch(()=>{})}}}function ya(e){const t=new Map,n=new Set;return{record(r){t.has(r)||t.set(r,e.version(r))},wrote:r=>{n.add(r)},current:()=>[...t].every(([r,s])=>e.version(r)===s),get read(){return[...t.keys()]},get written(){return[...n]}}}function ba(e,t,n){for(const[r]of t.inputs)n.record(r);for(const[r,s]of t.files)e.mkdir(r.slice(0,r.lastIndexOf("/"))||"/"),e.writeFile(r,s),n.wrote(r);return t.entry}function wa(e,t,n,r){if(!r.current())return;const s=[];for(const o of r.read){const a=Er(e,o);if(a===void 0)return;s.push([o,a])}const i=[];for(const o of r.written){const a=e.readFile(o);if(a===void 0)return;i.push([o,typeof a=="string"?new TextEncoder().encode(a):a])}return{key:t,entry:n,inputs:s,files:i}}function _a(e,t){const n=new Map;async function r(a,c,l,d){const u=await t?.get(a);if(u&&u.key===c&&ha(e,u))return ba(e,u,l);const f=await d(l);return t&&setTimeout(()=>{const h=wa(e,c,f,l);h&&t.put(a,h)},0),f}const s=(a,c,l)=>{const d=ya(e),u=r(a,c,d,l),f={key:c,inputs:d,built:u};return n.set(a,f),u.catch(()=>{n.get(a)===f&&n.delete(a)}),u},i=(a,c,l,d)=>{const u=n.get(a);return u&&u!==c?o(a,l,d):s(a,l,d)};async function o(a,c,l){const d=n.get(a);if(!d||d.key!==c)return s(a,c,l);let u;try{u=await d.built}catch{return i(a,d,c,l)}return d.inputs.current()&&e.isFile(u)?u:i(a,d,c,l)}return{get:o}}/*!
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
 */function va(e,t){let n=e.slice(0,t).split(/\r?\n/);return[n.length,n.pop().length+1]}function Ea(e,t,n){let r=e.split(/\r?\n/),s="",i=(Math.log10(t+1)|0)+1;for(let o=t-1;o<=t+1;o++){let a=r[o-1];a&&(s+=o.toString().padEnd(i," "),s+=":  ",s+=a,s+=`
`,o===t&&(s+=" ".repeat(i+n+2),s+=`^
`))}return s}class R extends Error{line;column;codeblock;constructor(t,n){const[r,s]=va(n.toml,n.ptr),i=Ea(n.toml,r,s);super(`Invalid TOML document: ${t}

${i}`,n),this.line=r,this.column=s,this.codeblock=i}static x(t,n,r){throw new R(t,{toml:n.s,ptr:r??n.p})}}/*!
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
 */function kr(e){let t=e.p,n=e.s.charCodeAt(e.p++),r=n,s=n===39,i=n===e.s.charCodeAt(e.p)&&n===e.s.charCodeAt(e.p+1);i&&((n=e.s.charCodeAt(e.p+=2))===10?e.p++:n===13&&e.s.charCodeAt(e.p+1)===10&&(e.p+=2));let o="",a=e.p,c=0;for(;e.p<e.s.length;e.p++)if(n=e.s.charCodeAt(e.p),i&&(n===10||n===13&&e.s.charCodeAt(e.p+1)===10))c=c&&3;else if(n<32&&n!==9||n===127)R.x("control characters are not allowed in strings",e);else if((!c||c===3)&&n===r&&(!i||e.s.charCodeAt(e.p+1)===r&&e.s.charCodeAt(e.p+2)===r)){if(i&&(e.s.charCodeAt(e.p+3)===r&&e.p++,e.s.charCodeAt(e.p+3)===r&&e.p++),!c){let l=e.s.slice(a,e.p);o=o?o+l:l}return e.p+=i?3:1,o}else if(!c)!s&&n===92&&(o+=e.s.slice(a,a=e.p),c=1);else if(c===1)if(n===120||n===117||n===85){let l=e.p++-1,d=0,u=n===120?2:n===117?4:8;for(let f=0;f<u;f++,e.p++){let h=e.s.charCodeAt(e.p),$=h>=48&&h<=57?h-48:h>=65&&h<=70?h-65+10:h>=97&&h<=102?h-97+10:-1;$<0&&R.x("invalid non-hex character in unicode escape",e),d=d<<4|$}(d<0||d>1114111||d>=55296&&d<=57343)&&R.x("invalid unicode escape",e,l),o+=String.fromCodePoint(d),a=e.p--,c=0}else i&&(n===32||n===9)?c=2:(n===98?o+="\b":n===116?o+="	":n===110?o+=`
`:n===102?o+="\f":n===114?o+="\r":n===101?o+="\x1B":n===34?o+='"':n===92?o+="\\":R.x("unrecognised escape sequence",e),a=e.p+1,c=0);else n!==32&&n!==9&&(c===2&&R.x("invalid escape: only line-ending whitespace may be escaped",e,a),c=!s&&n===92?1:0,a=e.p);R.x("unfinished string",e,t)}/*!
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
 */let ka=/^(\d{4}-\d{2}-\d{2})?[Tt ]?(?:(\d{2}):\d{2}(?::\d{2}(?:\.\d+)?)?)?(Z|z|[-+]\d{2}:\d{2})?$/i;class ge extends Date{#t=!1;#n=!1;#e=null;constructor(t,n,r){let s=!0,i=!0,o="Z",a;if(typeof t=="string")if(n)e:{if(n<3){if(+t.slice(11,13)>23){t="";break e}n===2?(o=null,t+="Z"):(a=t.charCodeAt(t.length-1))!==90&&a!==122&&(o=t.slice(t.length-6)),r&&(t=t.slice(0,10)+"T"+t.slice(11))}else n===4&&(t=+t.slice(0,2)>23?"":`0000-01-01T${t}Z`);s=n!==4,i=n!==3}else{let c=t.match(ka);c?(c[1]||(s=!1,t=`0000-01-01T${t}`),i=!!c[2],i&&t[10]===" "&&(t=t.replace(" ","T")),c[2]&&+c[2]>23?t="":(o=c[3]||null,!o&&i&&(t+="Z"))):t=""}super(t),isNaN(this.getTime())||(this.#t=s,this.#n=i,this.#e=o)}isDateTime(){return this.#t&&this.#n}isLocal(){return!this.#t||!this.#n||!this.#e}isDate(){return this.#t&&!this.#n}isTime(){return this.#n&&!this.#t}isValid(){return this.#t||this.#n}toISOString(){let t=super.toISOString();if(this.isDate())return t.slice(0,10);if(this.isTime())return t.slice(11,23);if(this.#e===null)return t.slice(0,-1);if(this.#e==="Z"||this.#e==="z")return t;let n=+this.#e.slice(1,3)*60+ +this.#e.slice(4,6);return n=this.#e[0]==="-"?n:-n,new Date(this.getTime()-n*6e4).toISOString().slice(0,-1)+this.#e}static wrapAsOffsetDateTime(t,n="Z"){let r=new ge(t);return r.#e=n,r}static wrapAsLocalDateTime(t){let n=new ge(t);return n.#e=null,n}static wrapAsLocalDate(t){let n=new ge(t);return n.#n=!1,n.#e=null,n}static wrapAsLocalTime(t){let n=new ge(t);return n.#t=!1,n.#e=null,n}}/*!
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
 */function z(e,t=10){return t===16?e>47&&e<58||e>64&&e<71||e>96&&e<103:e>47&&e<48+t}function vt(e,t){return e===32||e===9||e===10||e===13||t&&(e===t||e===44)||e===35}function Wt(e,t){let n=e.p,r=e.s.charCodeAt(e.p);if(r===91||r===123){e.d--||R.x("document contains excessively nested structures. aborting.",e);let s=r===91?Aa(e):Oa(e);return e.d++,s}return r===34||r===39?kr(e):r===116?((e.s.charCodeAt(++e.p)!==114||e.s.charCodeAt(++e.p)!==117||e.s.charCodeAt(++e.p)!==101)&&R.x("invalid value",e,n),e.p++,!0):r===102?((e.s.charCodeAt(++e.p)!==97||e.s.charCodeAt(++e.p)!==108||e.s.charCodeAt(++e.p)!==115||e.s.charCodeAt(++e.p)!==101)&&R.x("invalid value",e,n),e.p++,!1):r===43||r===45?Xe(e,e.p,e.s.charCodeAt(++e.p),44-r,t):e.s.charCodeAt(e.p+4)===45&&e.s.charCodeAt(e.p+7)===45?Sa(e,r,t):e.s.charCodeAt(e.p+2)===58?Ta(e,r,t):Xe(e,e.p,r,0,t)}function Xe(e,t,n,r,s){let i=n,o=0,a=!1;if(i===105)return(e.s.charCodeAt(++e.p)!==110||e.s.charCodeAt(++e.p)!==102)&&R.x("invalid value",e,t),e.p++,(r||1)/0;if(i===110)return(e.s.charCodeAt(++e.p)!==97||e.s.charCodeAt(++e.p)!==110)&&R.x("invalid value",e,t),e.p++,NaN;if(i===48){if(++e.p>=e.s.length||vt(i=e.s.charCodeAt(e.p),s))return e.bi===!0?0n:0;if(!r){if(i===120)return at(e,t,16,s);if(i===98)return at(e,t,2,s);if(i===111)return at(e,t,8,s)}i===46?o=2:i===101||i===69?o=4:R.x("illegal leading zero",e,t)}else z(i)||R.x("invalid value",e,t);for(;++e.p<e.s.length&&(i=e.s.charCodeAt(e.p),!vt(i,s));)o||(o=1),i===95?(o&1||R.x("illegal underscore",e),o+=11,a=!0):o===1&&i===46?o=2:(o===1||o===3)&&(i===101||i===69)?o=4:o===4&&(i===43||i===45)?o=6:z(i)?o>9?o-=11:o&1||o++:R.x("illegal character in numeric literal",e);if(!o){let l=(n-48)*(r||1);return e.bi===!0?BigInt(l):l}o&1||R.x("unfinished numeric value",e,t);let c=e.s.slice(t,e.p);return a&&(c=c.replaceAll("_","")),o>1?parseFloat(c):Sr(e,c,10,t)}function at(e,t,n,r){let s,i=1;for(;++e.p<e.s.length&&(s=e.s.charCodeAt(e.p),!vt(s,r));)s===95?(i&1&&R.x("illegal underscore",e),i=3):z(s,n)?i&1&&i--:R.x("illegal character in numeric literal",e);i&1&&R.x("unfinished numeric value",e);let o=e.s.slice(t+2,e.p);return i&&(o=o.replaceAll("_","")),Sr(e,o,n,t)}function Sr(e,t,n,r){if(e.bi!==!0)e:{let s=parseInt(t,n);if(!Number.isSafeInteger(s)){if(e.bi)break e;R.x("integer value cannot be represented losslessly",e,r)}return s}return BigInt(n===10?t:(n===2?"0b":n===8?"0o":"0x")+t)}function Sa(e,t,n){let r=e.p++,s;if(!z(t)||!z(e.s.charCodeAt(e.p++))||!z(e.s.charCodeAt(e.p++))||!z(e.s.charCodeAt(e.p++)))return Xe(e,e.p=r,t,0,n);if(e.p+=5,z(e.s.charCodeAt(e.p++))||R.x("invalid date-time: date part is malformed",e,r),e.p>=e.s.length||((t=e.s.charCodeAt(e.p))!==32||(s=!0,!z(e.s.charCodeAt(e.p+1))))&&t!==84&&t!==116){let o=e.s.slice(r,e.p);return Se(e,o,3,!1,r)}if(e.s.charCodeAt(e.p+=3)!==58&&R.x("invalid date-time: time part is malformed",e,r),e.s.charCodeAt(e.p+=3)===58&&(e.p+=3),e.s.charCodeAt(e.p)===46)for(;z(e.s.charCodeAt(++e.p)););if(t=e.s.charCodeAt(e.p)){if(t===90||t===122){let o=e.s.slice(r,++e.p);return Se(e,o,1,s,r,"[+00:00]")}if(t===43||t===45){let o=e.s.slice(r,e.p+=6);return Se(e,o,1,s,r,!e.ld&&"["+e.s.slice(e.p-6,e.p)+"]")}}let i=e.s.slice(r,e.p);return Se(e,i,2,s,r)}function Ta(e,t,n){let r=e.p;if(!z(t)||!z(e.s.charCodeAt(++e.p)))return Xe(e,--e.p,t,0,n);if(e.s.charCodeAt(e.p+=4)===58&&(e.p+=3),e.s.charCodeAt(e.p)===46)for(;z(e.s.charCodeAt(++e.p)););let s=e.s.slice(r,e.p);return Se(e,s,4,!1,r)}function Se(e,t,n,r,s,i){if(e.ld){let o=new ge(t,n,r);return o.isValid()||R.x("invalid date",e,s),o}try{switch(i&&(t+=i),n){case 1:return Temporal.ZonedDateTime.from(t);case 2:return Temporal.PlainDateTime.from(t);case 3:return Temporal.PlainDate.from(t);case 4:return Temporal.PlainTime.from(t)}}catch(o){R.x(o instanceof Error?o.message:""+o,e,s)}}/*!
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
 */function Pa(e){for(;e.p<e.s.length;e.p++){let t=e.s.charCodeAt(e.p);if(t===10)break;if(t===13&&e.s.charCodeAt(e.p+1)===10){e.p++;break}(t<32&&t!==9||t===127)&&R.x("control characters are not allowed in comments",e)}}function ie(e,t,n){let r;for(;e.p<e.s.length;){for(;e.p<e.s.length&&((r=e.s.charCodeAt(e.p))===32||r===9||!t&&(r===10||r===13&&e.s.charCodeAt(e.p+1)===10));)e.p++;if(n||r!==35)break;Pa(e)}}/*!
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
 */function Et(e,t=61){let n,r=0,s=[],i,o=e.s.charCodeAt(n=e.p);do{if(o===t)return r||R.x("unexpected end of key",e),r===1&&s.push(e.s.slice(i,e.p)),e.p++,s;o===46?(r||R.x("illegal empty bare key",e),r===1&&s.push(e.s.slice(i,e.p)),r=0):!r&&(o===34||o===39)?(o===e.s.charCodeAt(e.p+1)&&o===e.s.charCodeAt(e.p+2)&&R.x("illegal quoted key: multiline strings are not allowed",e),s.push(kr(e)),r=2,e.p--):o===32||o===9?r===1&&(s.push(e.s.slice(i,e.p)),r=2):r===2||o<48&&o!==45||o>57&&o<65||o>90&&o<97&&o!==95||o>122?R.x("illegal character in key",e):r||(r=1,i=e.p)}while(o=e.s.charCodeAt(++e.p));R.x("incomplete key-value: cannot find end of key",e,n)}function Oa(e){let t=e.p++,n=Object.create(null),r=new Set,s;for(;e.p<e.s.length;){if(ie(e),(s=e.s.charCodeAt(e.p))===125)return e.p++,n;let i,o=n,a=!1,c=e.p,l=Et(e);for(let u=0;u<l.length;u++){u&&(o=a?o[i]:o[i]=Object.create(null)),i=l[u],(a=Object.hasOwn(o,i))&&(typeof o[i]!="object"||r.has(o[i]))&&R.x("trying to redefine an already defined value",e,c);let f=i==="__proto__";if(e.uk&&(f||i==="constructor")){o=e.uk!==1&&R.x("document contains an unsafe property",e,c);break}!a&&f&&Object.defineProperty(o,i,{enumerable:!0,configurable:!0,writable:!0})}a&&R.x("trying to redefine an already defined value",e,c),ie(e,!0,!0);let d=Wt(e,125);if(o&&typeof(o[i]=d)=="object"&&r.add(d),ie(e),(s=e.s.charCodeAt(e.p++))===125)return n;s!==44&&R.x("expected comma or end of structure",e,e.p-1)}R.x("unfinished table",e,t)}function Aa(e){let t=e.p++,n=[],r;for(;e.p<e.s.length;){if(ie(e),(r=e.s.charCodeAt(e.p))===93)return e.p++,n;if(n.push(Wt(e,93)),ie(e),(r=e.s.charCodeAt(e.p++))===93)return n;r!==44&&R.x("expected comma or end of structure",e,e.p-1)}R.x("unfinished array",e,t)}/*!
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
 */function Tn(e,t,n,r,s){let i=n,o=r,a,c=!1,l;for(let d=0;d<t.length;d++){if(d){if(i=c?i[a]:i[a]=Object.create(null),o=(l=o[a]).c,s===0&&(l.t===1||l.t===2))return null;if(l.t===2){let u=i.length-1;i=i[u],o=o[u].c}}if(a=t[d],(c=Object.hasOwn(i,a))&&o[a]?.t===0&&o[a]?.d)return null;if(!c){let u=a==="__proto__";if(e.uk&&(u||a==="constructor"))return!1;u&&(Object.defineProperty(i,a,{enumerable:!0,configurable:!0,writable:!0}),Object.defineProperty(o,a,{enumerable:!0,configurable:!0,writable:!0})),o[a]={t:d<t.length-1&&s===2?3:s,d:!1,i:0,c:Object.create(null)}}}if(l=o[a],l.t!==s&&!(s===1&&l.t===3)||(s===2&&(l.d||(l.d=!0,i[a]=[]),i[a].push(i=Object.create(null)),l.c[l.i++]=l={t:1,d:!1,i:0,c:Object.create(null)}),l.d))return null;if(l.d=!0,s===1)i=c?i[a]:i[a]=Object.create(null);else if(s===0&&c)return null;return[a,i,l.c]}function Pn(e,t,n){(t===null||e.uk===2)&&R.x(t===null?"trying to redefine an already defined table or value":"document contains an unsafe property",e,n)}function Ra(e,t={}){let n={s:e,p:0,d:t.maxDepth??1e3,bi:t.integersAsBigInt??!1,ld:t.useLegacyDate??!0,uk:t.unsafeKeyBehaviour==="throw"?2:t.unsafeKeyBehaviour==="drop"?1:0},r=Object.create(null),s=Object.create(null),i,o=!1,a=r,c=s;for(e.charCodeAt(0)===65279&&n.p++,ie(n);n.p<e.length;){if(e.charCodeAt(n.p)===91){let l=e.charCodeAt(++n.p)===91;i=n.p+=+l,o=!1;let d=Et(n,93);l&&(e.charCodeAt(n.p)!==93&&R.x("expected end of table array declaration",n),n.p++);let u=Tn(n,d,r,s,l?2:1);u?(c=u[2],a=u[1]):(Pn(n,u,i),o=!0)}else{i=n.p;let l=Et(n),d=Tn(n,l,a,c,0);!d&&!o&&Pn(n,d,i),ie(n,!0,!0);let u=Wt(n,void 0);d&&!o&&(d[1][d[0]]=u)}ie(n,!0),n.p<e.length&&(i=e.charCodeAt(n.p))!==10&&(i!==13||e.charCodeAt(n.p+1)!==10)&&R.x("each key-value declaration must be followed by an end-of-line",n),ie(n)}return r}const He=e=>typeof e=="object"&&e!==null&&!Array.isArray(e),Ve=e=>Array.isArray(e)?e.filter(He):[],K=e=>typeof e=="string"&&e?e:void 0;function Tr(e,t,n){const r=G(t,n),s=e.readText(r);if(s===void 0)throw new Error(`The workers runtime needs ${r}; it does not exist.`);try{return{path:r,toml:Ra(s)}}catch(i){throw new Error(`${r} is not valid TOML: ${i instanceof Error?i.message:String(i)}`)}}function Pr(e,t,n="wrangler.toml"){const{toml:r}=Tr(e,t,n),s=K(r.name);return{...s?{name:s}:{},services:Ve(r.services).flatMap(i=>{const o=K(i.binding),a=K(i.service),c=K(i.entrypoint);return o&&a?[{binding:o,service:a,...c?{entrypoint:c}:{}}]:[]})}}function Na(e,t,n="wrangler.toml"){const{path:r,toml:s}=Tr(e,t,n),i=K(s.main);if(!i)throw new Error(`${r} has no "main" entry module.`);const o=He(s.durable_objects)?Ve(s.durable_objects.bindings):[],a=He(s.triggers)&&Array.isArray(s.triggers.crons)?s.triggers.crons.filter(l=>typeof l=="string"):[],c=K(s.tsconfig);return{main:G(t,i),...c?{tsconfig:G(t,c)}:{},bindings:{vars:He(s.vars)?{...s.vars}:{},kv:Ve(s.kv_namespaces).flatMap(l=>K(l.binding)??[]),r2:Ve(s.r2_buckets).flatMap(l=>K(l.binding)??[]),durable_objects:o.flatMap(l=>K(l.name)&&K(l.class_name)?[{name:K(l.name),className:K(l.class_name)}]:[])},crons:a}}function Ca(e,t,n){return t.map(({binding:r,service:s,entrypoint:i})=>{const o=`Service "${e.id}": its service binding ${r} names the Worker "${s}"`;if(i)throw new Error(`${o} with the entrypoint "${i}"; the in-browser workers runtime binds a Worker's default export only, not a named entrypoint.`);const a=n.find(c=>c.spec.id!==e.id&&c.workerName===s);if(!a)throw new Error(`${o}, which no workers service of this application runs. Add the service whose wrangler config has name = "${s}" to the manifest.`);if(a.spec.port===void 0)throw new Error(`${o}, which service "${a.spec.id}" runs without a port; give it one.`);if(!(e.dependsOn??[]).includes(a.spec.id))throw new Error(`${o}, which service "${a.spec.id}" runs. Add "${a.spec.id}" to the dependsOn of "${e.id}", so it is running and reachable first.`);return{binding:r,serviceId:a.spec.id,port:a.spec.port}})}const xa="wrangler.toml";function Ht(e){const t=[e.command,...e.args??[]].filter(r=>!!r);t[0]==="wrangler"&&t.shift(),t[0]==="dev"&&t.shift();const n={config:xa,generateSecrets:[],runCrons:!1};for(let r=0;r<t.length;r++){const s=t[r],i=s==="--config"||s==="--generate-secret"?t[++r]:void 0;if((s==="--config"||s==="--generate-secret")&&!i)return{ok:!1,reason:`Service "${e.id}": ${s} needs a value.`};if(s==="--config")n.config=i;else if(s==="--generate-secret"){if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(i))return{ok:!1,reason:`Service "${e.id}": "${i}" is not a variable name.`};n.generateSecrets.push(i)}else if(s==="--crons")n.runCrons=!0;else return{ok:!1,reason:`Service "${e.id}": the workers runtime does not know "${s}". It takes --config, --generate-secret NAME and --crons.`}}return{ok:!0,invocation:n}}function Ia(e,t){return`import * as mod from ${JSON.stringify(e)};
import { serve } from 'bfwc:server';
serve({ mod, config: ${JSON.stringify(t)} });
`}function Da(e,t){return t.map(n=>{if(n.runtime!=="workers")return{spec:n};const r=Ht(n);if(!r.ok)return{spec:n};const{name:s}=Pr(e,n.root??"/",r.invocation.config);return s?{spec:n,workerName:s}:{spec:n}})}function qa(e,t,n,r){return n.length===0?t:{...t,bindings:{...t.bindings,services:Ca(e,n,r())}}}function La(e,t){const n=o=>({ok:!1,reason:o});if(e.type!=="application")return n(`The workers runtime runs application services; "${e.id}" is a ${e.type} service.`);if(e.port===void 0)return n(`Service "${e.id}": a Worker needs a port to serve on.`);const r=Dt(e).kind;if(r==="query"||r==="exit-zero")return n(`"${r}" readiness does not fit a Worker; service "${e.id}" is ready on "http" or "port".`);const s=Ht(e);if(!s.ok)return n(s.reason);const i=G(e.root??"/",s.invocation.config);return t&&!t.isFile(i)?n(`Service "${e.id}": ${i} does not exist.`):{ok:!0}}function Md(e,t){const{start:n}=Es(e,t),r=t.bundler??Ys;let s;const i=()=>s??=r().catch(d=>{throw s=void 0,d}),o=_a(t.fs,t.bundleStore??ga()),a=d=>`/.bfwc/workers/${d.id}`,c=d=>ks(t.root??"/",d);function l(d,u){const f=Ht(d);if(!f.ok)return Promise.reject(new Error(f.reason));const{invocation:h}=f,$=d.root??"/",p=qa(d,Na(t.fs,$,h.config),Pr(t.fs,$,h.config).services,()=>Da(t.fs,u.services??[])),y=a(d),b=Ia(p.main,{bindings:p.bindings,crons:p.crons,root:c($),stateDir:c(y),generateSecrets:h.generateSecrets,runCrons:h.runCrons}),_=p.tsconfig??Js($,P=>t.fs.isFile(P)),S=`${y}/dist`;return o.get(`${u.projectId??""}/${d.id}`,JSON.stringify([b,_,S]),async P=>fa({fs:t.fs,bundler:await i(),entrySource:b,tsconfig:_,outDir:S,inProcess:c,onRead:v=>P.record(v),onWrite:v=>P.wrote(v),onWarning:v=>e.warn?.(u.security,v)}))}return{id:"workers",accepts:d=>La(d,t.fs),prepare:async(d,u)=>{await l(d,u)},async start(d,u){e.grantServiceState?.(u.security,a(d));const f=await l(d,u);return n({...d,command:"node",args:[c(f)]},u)}}}const Ma="0.5.16",jd=`https://cdn.jsdelivr.net/npm/@electric-sql/pglite@${Ma}/dist/index.js`,ja="314.0.7",Ua=`https://cdn.jsdelivr.net/pyodide/v${ja}/full/`;let Ee;const Fa=e=>e.endsWith("/")?e:`${e}/`;async function Ba(e){const t=globalThis;if(typeof t.importScripts=="function")try{if(t.importScripts(`${e}pyodide.js`),t.loadPyodide)return t.loadPyodide}catch{}return(await Ss(()=>import(`${e}pyodide.mjs`),[],import.meta.url)).loadPyodide}async function Ud(e={}){const t=Fa(e.indexURL??Ua);if(Ee?.indexURL!==t){const r=Ba(t);Ee={indexURL:t,load:r},r.catch(()=>{Ee?.load===r&&(Ee=void 0)})}const n=()=>{};return(await Ee.load)({indexURL:t,env:e.env,stdout:n,stderr:n})}const kt="/bfwc-artifacts";function Ga(e){const t=[];for(const n of e.matchAll(/(?:pure Python 3 wheel|pure Python wheel|wheel compatible with Pyodide)[^:'"]*:?\s*((?:['"][^'"]+['"](?:,\s*)?)+)/gi))for(const r of n[1].matchAll(/['"]([^'"]+)['"]/g))t.push(Jn(r[1].split(/[<>=!~;[ ]/)[0]));return[...new Set(t)]}const Wa=e=>e instanceof Error?e.message:String(e);async function On(e,t,n){const r=e.toPy(n);try{await e.runPythonAsync(`import micropip
${t}`,{globals:r})}finally{r.destroy?.()}}async function St(e,t,n={}){const r=Ts(t,n.provided),s={installed:[],provided:r.provided,declined:[...r.declined]};let i=r.install;if(!i.length)return s;const o=n.log??(()=>{});await e.loadPackage("micropip",{messageCallback:()=>{},errorCallback:o});const a=n.indexUrls?.length?[...n.indexUrls]:void 0;for(;;)try{return await On(e,"await micropip.install(specs, index_urls=index_urls)",{specs:i.map(c=>c.spec),index_urls:a}),s.installed.push(...i.map(c=>c.name)),s}catch(c){const l=Ga(Wa(c)).filter(f=>!s.declined.some(h=>h.name===f));if(!l.length)throw c;for(const f of l)s.declined.push({name:f,reason:Ps(f)});const d=new Set(i.filter(f=>l.includes(f.name)).map(f=>f.name)),u=l.filter(f=>!d.has(f));for(const f of u)await On(e,'micropip.add_mock_package(name, "0.0.0")',{name:f});if(i=i.filter(f=>!d.has(f.name)),!i.length)return s}}function Ha(e){const t=[];e.installed.length&&t.push(`Successfully installed ${e.installed.join(" ")}`),e.provided.length&&t.push(`Provided by the runtime (not installed): ${e.provided.join(" ")}`);for(const{reason:n}of e.declined)t.push(`Declined: ${n}`);return t}const oe="/project",Va=new Set(["node_modules",".git"]),za=50,Ze=e=>e.split("/").some(t=>Va.has(t)),W=e=>e==="/"?oe:L(oe,e);function ze(e){const t=qt(e);return t===oe?"/":t.startsWith(`${oe}/`)?t.slice(oe.length):void 0}const Ka=new TextDecoder("utf-8",{fatal:!0,ignoreBOM:!0});function Qa(e){try{return Ka.decode(e)}catch{return e.slice()}}const Ie=(e,t)=>e.analyzePath(t).exists,Ce=(e,t)=>Ie(e,t)&&e.isDir(e.stat(t).mode),Pe=(e,t)=>Ie(e,t)&&!e.isDir(e.stat(t).mode),Or=(e,t)=>t.startsWith("/")?t:L(e.cwd(),t),Vt=(e,t)=>e.readdir(t).filter(n=>n!=="."&&n!=="..");function Oe(e,t){if(Ie(e,t)){if(!Ce(e,t))return e.unlink(t);for(const n of Vt(e,t))Oe(e,`${t}/${n}`);e.rmdir(t)}}function zt(e,t){t.mkdirTree(oe);for(const n of e.explicitDirectories())Ze(n)||t.mkdirTree(W(n));for(const n of e.list()){if(Ze(n))continue;const r=W(n);t.mkdirTree(re(r)),t.writeFile(r,e.readFile(n)??"")}}function Kt(e,t){for(const n of t){if(Ze(n.path))continue;const r=W(n.path);n.op==="write"?(e.mkdirTree(re(r)),Ce(e,r)&&Oe(e,r),e.writeFile(r,n.content)):n.op==="append"?(e.mkdirTree(re(r)),Ce(e,r)&&Oe(e,r),e.writeFile(r,Pe(e,r)?Os(e.readFile(r),n.content):n.content)):n.op==="mkdir"?e.mkdirTree(r):Oe(e,r)}}function Ar(e,t,n=()=>!1){const r=new Set;let s=[],i=!1,o=0,a;const c=(p,y)=>{const b=W(p);return y==="mkdir"||y==="remove"?[{op:y,path:p}]:Ie(e,b)?Ce(e,b)?y==="write"?[]:[{op:"mkdir",path:p},...Vt(e,b).flatMap(_=>c(L(p,_),"tree"))]:[{op:"write",path:p,content:Qa(e.readFile(b))}]:[]},l=()=>{if(i=!1,!s.length)return;const p=s;s=[];const y=p.flatMap(({op:b,path:_})=>c(_,b)).filter(b=>!n(b.path));y.length&&t(y)},d=(p,y)=>{const b=ze(y);if(!(o||b===void 0||b==="/"||n(b)||Ze(b))){if(p==="write"){let _;for(const S of s)S.path===b&&(_=S);if(_?.op==="write")return}s.push({op:p,path:b}),i||(i=!0,queueMicrotask(l))}},u=()=>{for(const p of r)d("write",p)},f={openedForWrite(p){!o&&ze(p)!==void 0&&r.add(p)},written(p){o||ze(p)===void 0||(r.add(p),clearTimeout(a),a=setTimeout(u,za))},closed(p){r.delete(p)&&d("write",p)},madeDirectory:p=>d("mkdir",p),symlinked:p=>d("tree",p),deleted:p=>d("remove",p),moved(p,y){d("remove",p),d("tree",y)}},h=e.truncate.bind(e),$=e.ftruncate.bind(e);return e.truncate=(p,y)=>{h(p,y),typeof p=="string"&&d("write",Or(e,p))},e.ftruncate=(p,y)=>{$(p,y);const b=e.getStream(p)?.path;b&&d("write",b)},{events:f,tracker:{quietly(p){o++;try{p()}finally{o--}},flush(){clearTimeout(a),u(),l()}}}}const Fe=W,Fd=ze;function Ya(e,t){zt(e,t)}function Ja(e,t){Kt(e,t)}const Xa=579,Za=e=>e.includes("/__pycache__")||e.endsWith(".pyc");function ec(e,t){const{tracker:n,events:r}=Ar(e,t,Za),s={onOpenFile:((i,o)=>{o&Xa&&r.openedForWrite(i)}),onWriteToFile:(i=>r.written(i)),onCloseFile:(i=>r.closed(i)),onMakeDirectory:(i=>r.madeDirectory(i)),onMakeSymlink:((i,o)=>r.symlinked(o)),onDeletePath:(i=>r.deleted(i)),onMovePath:((i,o)=>r.moved(i,o))};return Object.assign(e.trackingDelegate,s),n}const Rr=e=>import(e),Tt=(e,t)=>e===t||e.startsWith(t==="/"?"/":`${t}/`);function tc(e,t,n){const r=qt(t.root??`/opt/bfwc-extensions/${n}`);if(Tt(r,oe)||Tt(oe,r))throw new Error(`Python extension ${e.moduleUrl}: root ${r} overlaps the project (${oe}); extensions are installed outside it.`);return r}function nc(e,t,n){const r=L(t,n);if(n.startsWith("/")||!Tt(r,t)||r===t)throw new Error(`Python extension ${e.moduleUrl}: file "${n}" is outside its root ${t}.`);return r}async function rc(e,t,n=Rr){const r=new Set,s=new Set;for(const[i,o]of t.entries()){const c=(await n(o.moduleUrl))[o.exportName];if(typeof c!="function")throw new Error(`Python extension ${o.moduleUrl} has no function export "${o.exportName}".`);const l=await c()??{},d=Object.entries(l.files??{}),u=d.length?tc(o,l,i):void 0,f=d.map(([h,$])=>[nc(o,u,h),$]);for(const[h,$]of Object.entries(l.jsModules??{}))e.registerJsModule(h,$);for(const[h,$]of f)e.FS.mkdirTree(h.slice(0,h.lastIndexOf("/"))||"/"),e.FS.writeFile(h,$);u&&e.runPython(`import sys
if ${JSON.stringify(u)} not in sys.path: sys.path.insert(0, ${JSON.stringify(u)})`);for(const h of l.provides??[])r.add(Jn(h));for(const h of l.imports??(l.provides??[]).map($=>$.replace(/-/g,"_")))s.add(h)}return{packages:r,imports:s}}function sc(e){const t={};for(const[n,r]of e){const s=n.toLowerCase(),i=t[s];t[s]=i===void 0?r:Array.isArray(i)?[...i,r]:[i,r]}return t}const ic=e=>JSON.stringify(Object.entries(e.headers??{}));function Nr(e){const t=e.handle,n=e.disconnect,r=e.close,s={interface:e.interface,app:String(e.label),port:Number(e.port)};let i=1;return{spec:s,handle:a=>new Promise((c,l)=>{const d=i++;let u,f=!1;const h={head($,p){u=Xs(()=>{f||n(d)}),c({status:$,headers:sc(JSON.parse(p)),body:u.stream})},chunk($){if(!(!u||u.push($.slice())))return u.ready()},end($){f=!0,$?u?.fail(new Error($)):u?.end()}};t(d,a.method,a.url,ic(a),a.body??void 0,h).then(()=>{u||l(new Error("The Python app finished without a response."))},$=>{u?u.fail($):l($)})}),async close(){try{await r()}finally{e.destroy?.()}}}}async function oc(e,t){const n=e.pyimport("bfwc.serve").start_server;return Nr(await n(t.interface,t.app,t.port,!!t.factory,t.appDir))}async function ac(e){const t=e.pyimport("bfwc.serve").start_requested;return Nr(await t())}function Qt(e,t){let n=new Xn,r,s,i,o,a=!1;const c=p=>{if(!a){r?.flush(),a=!0,i!==void 0&&e({type:"unlisten",port:i});for(const y of o?.listening??[])e({type:"unlisten",port:y});o?.closeAll(),e({type:"exit",code:p})}},l={post:e,io:{stdout:p=>!a&&e({type:"stdout",data:p}),stderr:p=>!a&&e({type:"stderr",data:p})},get exited(){return a},exit:c,mounted(p){n=void 0,r=p},get takenPorts(){return u.taken}},d=async(p,y=As(p))=>{const b=s;s=void 0,u.cancelAll();try{o?.stop()}catch{}try{await b?.close()}finally{c(y)}},u=Zs({post:e,handlerFor:p=>s&&p===i?s.handle:o?.handlerFor(p),onListenFailed(p){if(p===i)i=void 0;else if(!o?.listening.has(p))return;l.io.stderr(f.addressInUse(p)),d("SIGTERM",1)}}),f=t(l),h=p=>{n?hi(n,p):r?.apply(p)};async function $(p){const{snapshot:y}=p;y.pack?fn(n,y,pn):h(y.ops);for(const P of p.ports)u.taken.add(P);const b=f.plan(p,n);if(!b.ok)return l.io.stderr(b.message),c(b.code);if(b.port!==void 0&&u.taken.has(b.port))return l.io.stderr(f.addressInUse(b.port)),c(1);const _=await b.run(n);if(_.kind==="exited")return c(_.code);if(_.kind==="running")return o=_.ports,c(await _.done);const{port:S}=_.server;if(a||u.taken.has(S))return await _.server.close(),a||l.io.stderr(f.addressInUse(S)),c(1);s=_.server,i=S,u.taken.add(S),e({type:"listen",port:S}),l.io.stderr(_.banner)}return{receive(p){if(!(u.receive(p)||f.receive?.(p)))switch(p.type){case"prime":return fn(n,p.snapshot,pn),e({type:"primed"});case"start":$(p).catch(y=>{l.io.stderr(`${y instanceof Error?y.stack??y.message:String(y)}
`),c(1)});return;case"fs":return h(p.ops);case"kill":return void d(p.signal);case"stdin":return f.stdin?.(p.data);case"socket-open":case"socket-accept":return e({type:"socket-close",connId:p.connId});default:return}}}}const cc=String.raw`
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
`,lc=String.raw`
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
`,dc=String.raw`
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
`,uc=String.raw`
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
`,fc=String.raw`
import os

ARTIFACT_DIR = ${JSON.stringify(kt)}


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
`,pc=String.raw`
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
`,hc=String.raw`
class UvicornWorker:
    """Named by gunicorn's -k option; the runtime reads it from the command line and serves ASGI."""
`,$c=String.raw`
"""The browser runtime serves WSGI apps itself; gunicorn is importable but never runs."""
__version__ = "0.0.0+bfwc"
version_info = (0, 0, 0)
`,ct="/opt/bfwc",mc={"bfwc/__init__.py":"","bfwc/run.py":cc,"bfwc/serve.py":lc,"bfwc/threads.py":uc,"bfwc/training.py":fc,"bfwc/vsocket.py":dc,"uvicorn/__init__.py":pc,"uvicorn/workers.py":hc,"gunicorn/__init__.py":$c};function gc(e){for(const[t,n]of Object.entries(mc)){const r=`${ct}/${t}`;e.FS.mkdirTree(r.slice(0,r.lastIndexOf("/"))),e.FS.writeFile(r,n)}e.runPython(`import sys
if ${JSON.stringify(ct)} not in sys.path: sys.path.insert(0, ${JSON.stringify(ct)})`)}const yc=new TextDecoder;function Yt(e,t){return n=>{const r=G(t,n);if(!(!e.FS.analyzePath(r).exists||e.FS.isDir(e.FS.stat(r).mode)))return yc.decode(e.FS.readFile(r))}}const Cr=e=>e.map(Ns).filter(t=>!!t),xr=e=>[e.PIP_INDEX_URL,...(e.PIP_EXTRA_INDEX_URL??"").split(/\s+/)].filter(t=>!!t);async function lt(e,t,n,r){const s=e.toPy({kind:t,target:n,argv:[...r]});try{const i=await e.runPythonAsync(`from bfwc.run import run_main
run_main(kind, target, argv)`,{globals:s});return i==="serve"?"serve":typeof i=="number"?i:0}finally{s.destroy?.()}}async function An(e,t,n){if(t)try{const r=e.pyimport("pyodide.code").find_imports,s=r(t),i=s.toJs?.()??[];s.destroy?.();const o=i.filter(a=>!n.provided.imports.has(a.split(".")[0]));if(!o.length)return;await e.loadPackagesFromImports(o.map(a=>`import ${a}`).join(`
`),{messageCallback:()=>{},errorCallback:a=>n.io.stderr(`${a}
`)})}catch(r){n.io.stderr(`${r instanceof Error?r.message:String(r)}
`)}}async function bc(e,t,n){const r=o=>n.io.stderr(`${o}
`),s=o=>o.declined.forEach(({reason:a})=>r(`Declined: ${a}`));for(const o of n.installs)try{s(await St(e,Cr(o.specs),{indexUrls:o.indexUrls,log:r,provided:n.provided.packages}))}catch(a){r(`Warning: could not repeat this session's earlier pip install of ${o.specs.join(" ")}: ${a instanceof Error?a.message.trim().split(`
`).pop():String(a)}`)}const i=Zn(Yt(e,n.cwd),t);i.length&&s(await St(e,i,{indexUrls:xr(n.env),log:r,provided:n.provided.packages})),e.pyimport("bfwc.threads").install()}async function wc(e,t,n){const r=Yt(e,n.cwd),s=t.projects.flatMap(l=>{const d=G(n.cwd,l),u=Zn(r,d);return u.length||n.io.stderr(`${l}: no dependencies declared (pyproject.toml [project] dependencies or requirements.txt); its own code runs from the project directory as is.
`),u}),i=[...Cr(t.packages),...t.files.flatMap(l=>Rs(r,G(n.cwd,l))),...s],o=[...t.indexUrls,...xr(n.env)],a=await St(e,i,{indexUrls:o,log:l=>n.io.stderr(`${l}
`),provided:n.provided.packages});for(const l of Ha(a))(l.startsWith("Declined")?n.io.stderr:n.io.stdout)(`${l}
`);const c=i.filter(l=>a.installed.includes(l.name)).map(l=>l.spec);return c.length&&n.io.installed?.({specs:c,indexUrls:o}),a.declined.length?1:0}async function _c(e,t,n){const r=a=>({kind:"exited",code:a});if(t.kind==="install")return e.pyimport("bfwc.threads").install(),r(await wc(e,t,n));const s=t.kind==="serve"&&t.server.appDir?G(n.cwd,t.server.appDir):n.cwd;if(await bc(e,s,n),t.kind==="serve")return{kind:"serving",server:await oc(e,t.server)};const i=Yt(e,n.cwd);let o;return t.kind==="script"?(await An(e,i(t.path),n),o=await lt(e,"script",t.path,t.argv)):t.kind==="code"?(await An(e,t.code,n),o=await lt(e,"code",t.code,t.argv)):o=await lt(e,"module",t.module,t.argv),o==="serve"?{kind:"serving",server:await ac(e)}:r(o)}const Ir=64*1024;class vc{channel;highWaterMark;queue=[];unacked=0;ended=!1;constructor(t,n,r=Ir){this.channel=t,this.highWaterMark=r,t.manualFlowControl(),t.onData(s=>{this.queue.push(s),n()}),t.onConsumed(s=>{this.unacked=Math.max(0,this.unacked-s),this.unacked<=this.highWaterMark&&n()}),t.onClose(()=>{this.ended=!0,n()})}get writable(){return this.unacked<=this.highWaterMark}tryRecv(t){const n=this.queue.shift();if(!n)return this.ended?null:void 0;const r=n.byteLength>t?n.subarray(0,t):n;return r!==n&&this.queue.unshift(n.subarray(t)),this.channel.closed||this.channel.consumed(r.byteLength),r}send(t){this.channel.send(t),this.unacked+=t.byteLength}close(){this.ended=!0,this.queue.length=0,this.channel.close()}}const Ec=new Set(["localhost","127.0.0.1","::1","0.0.0.0",""]),Rn=e=>{const t=e.wakeReader;e.wakeReader=void 0,t?.();for(const n of e.wakeSenders.splice(0))n()};function kc(e,t=Ir){const n=new Map;let r=1;const s=i=>{const o=n.get(i);if(!o)throw new Error(`Bad file descriptor: connection ${i} is closed.`);return o};return{async connect(i,o){if(!Ec.has(i.toLowerCase()))throw new Error(`connect ECONNREFUSED ${i}:${o} (only localhost is reachable in the browser runtime)`);const a=await e(o);if(!a)throw new Error(`connect ECONNREFUSED ${i}:${o}`);const c=r++,l={wakeSenders:[]},d=Object.assign(l,{endpoint:new vc(a,()=>Rn(l),t)});return n.set(c,d),c},async send(i,o){const a=s(i),{endpoint:c}=a;if(c.ended)throw new Error("Broken pipe: the connection is closed.");for(c.send(o);!c.writable&&!c.ended;)await new Promise(l=>a.wakeSenders.push(l))},async recv(i,o){const a=s(i);for(;;){const c=a.endpoint.tryRecv(o);if(c!==void 0)return c;await new Promise(l=>a.wakeReader=l)}},close(i){const o=n.get(i);o&&(o.endpoint.close(),Rn(o),n.delete(i))}}}function Sc(e){const t=Mt(e);return{transport:kc(n=>t.dial(n)),receive:n=>t.receive(n)}}const Tc="_bfwc_tcp",Ke="timeout",Nn=e=>new Promise(t=>setTimeout(()=>t(Ke),e));function Pc(e){const t=new Map;return{async connect(n,r,s){const i=e.connect(n,r);if(s==null)return i;const o=await Promise.race([i,Nn(s)]);if(o===Ke)throw i.then(a=>e.close(a),()=>{}),new Error("timed out");return o},send:(n,r)=>Promise.resolve(e.send(n,r.slice())),async recv(n,r,s){const i=t.get(n)??e.recv(n,r);t.set(n,i);const o=s==null?await i:await Promise.race([i,Nn(s)]);return o===Ke?Ke:(t.delete(n),o??void 0)},shutdown:n=>e.shutdown?.(n),close(n){t.delete(n),e.close(n)}}}function Oc(e,t){e.registerJsModule(Tc,Pc(t)),e.runPython(`import bfwc.vsocket
bfwc.vsocket.install()`)}const Ac="_bfwc_training",Rc=50,Nc=12e4;function*Dr(e,t,n=""){for(const r of e.readdir(t)){if(r==="."||r==="..")continue;const s=`${t}/${r}`,i=n?`${n}/${r}`:r,{mode:o}=e.lstat(s);e.isLink(o)||(e.isDir(o)?yield*Dr(e,s,i):e.isFile(o)&&(yield[i,s]))}}const Cc=e=>e.analyzePath(kt).exists?[...Dr(e,kt)]:[];function xc(e){let t=!1,n,r=0,s=0;const i=new Map;async function o(a=!1){if(!n)return{ok:!1,error:"Not a training process.",confirmed:!1};const{py:c,options:l}=n,d=++r;let u;try{if(u=Cc(c.FS),a&&u.length===0)return{ok:!0,confirmed:!1};for(const[h,$]of u){const p=c.FS.readFile($);e({type:"training-artifact",saveId:d,path:h,bytes:p},[p.buffer])}}catch(h){return{ok:!1,error:`Could not read the artifacts: ${h instanceof Error?h.message:String(h)}`,confirmed:!1}}const f=l.acks?new Promise(h=>{i.set(d,h),setTimeout(()=>i.get(d)===h&&(i.delete(d),h({ok:!1,error:"The page did not acknowledge the save.",confirmed:!1})),Nc)}):void 0;return e({type:"training-saved",saveId:d,files:u.length}),f??{ok:!0,confirmed:!1}}return{receive(a){return ei(a)?a.type==="checkpoint"?(t=!0,!0):(i.get(a.saveId)?.(a.superseded?{ok:!0,confirmed:!1,superseded:!0}:{ok:a.ok,error:a.error,confirmed:a.ok}),i.delete(a.saveId),!0):!1},install(a,c){n={py:a,options:c,cell:c.flag?new Int32Array(c.flag):void 0};const l=n.cell;a.registerJsModule(Ac,{checkpoint_requested:()=>t||l!==void 0&&Atomics.load(l,0)!==0,should_yield:()=>{if(l||t)return!1;const d=Date.now();return d-s<Rc?!1:(s=d,!0)},tick:()=>new Promise(d=>setTimeout(d,0)),save:()=>o().then(d=>({error:d.ok?"":d.error??"The save failed.",confirmed:d.confirmed}))})},async saveAtExit(a){if(!n)return;const c=await o(!0);c.ok||a(`bfwc.training: the artifacts were not saved: ${c.error??"unknown error"}
`)}}}const Ic=e=>`[Errno 98] error while attempting to bind on address ('0.0.0.0', ${e}): address already in use
`,Dc=e=>/fatal error/i.test(e instanceof Error?e.message:String(e));function Bd(e){const t=[],n=new TextDecoder,r=e.tcp?void 0:Sc(e.post),s=e.tcp??r.transport,i=xc((a,c)=>e.post(a,c)),o=a=>t.push(...a.split(/(?<=\n)/).filter(Boolean));return Qt(e.post,a=>{async function c(d,u){const f={...d.env,PYTHONDONTWRITEBYTECODE:"1",PYTHONUNBUFFERED:"1",PWD:Fe(d.cwd)},h=await e.loadPyodide({indexURL:d.python?.indexURL,env:f}),$=P=>({write:v=>(a.io[P](v.slice()),v.length),isatty:!1});h.setStdout($("stdout")),h.setStderr($("stderr")),h.setStdin({stdin:()=>t.shift()??null,isatty:!1}),gc(h),Oc(h,s);const p=d.python?.training;p&&i.install(h,p);const y=await rc(h,d.python?.extensions??[],e.importModule??Rr);Ya(u,h.FS);const b=ec(h.FS,P=>{a.exited||e.post({type:"fs",ops:P})});a.mounted({apply:P=>b.quietly(()=>Ja(h.FS,P)),flush:()=>b.flush()});const _=h.pyimport("bfwc.run").bootstrap,S=h.toPy(f);try{_(S,Fe(d.cwd))}finally{S.destroy?.()}return{py:h,provided:y}}async function l(d,u,f){const{py:h,provided:$}=await c(d,f);if(a.exited)return{kind:"exited",code:0};const p=await _c(h,u,{cwd:Fe(d.cwd),env:d.env,io:{stdout:a.io.stdout,stderr:a.io.stderr,installed:b=>e.post({type:"python-installed",...b})},installs:d.python?.installs??[],provided:$});if(p.kind==="exited")return i.saveAtExit(a.io.stderr).then(()=>p);const y=p.server;return{kind:"serving",server:{port:y.spec.port,handle:qc(y,a),close:()=>y.close()},banner:`Serving ${y.spec.interface.toUpperCase()} app ${y.spec.app} on http://localhost:${y.spec.port} (request-driven)
`}}return{addressInUse:Ic,plan(d){const u=Cs(d.command,d.args,d.env);if(!u.ok)return{ok:!1,message:`${d.command}: ${u.reason}
`,code:2};const f=xs(u.invocation,Fe);return{ok:!0,port:f.kind==="serve"?f.server.port:void 0,run:h=>l(d,f,h)}},stdin:d=>o(d===null?n.decode():typeof d=="string"?d:n.decode(d,{stream:!0})),receive:d=>i.receive(d)||!!r?.receive(d)}})}function qc(e,t){return n=>e.handle(n).catch(r=>{throw Dc(r)&&(t.io.stderr(`${r instanceof Error?r.message:String(r)}
`),t.exit(1)),r})}const Lc=3,Mc=64,jc=512;function Uc(e){return typeof e=="string"?/[wa+]/.test(e):(e&Lc)!==0||(e&(Mc|jc))!==0}function qr(e,t){const{tracker:n,events:r}=Ar(e,t),s=o=>Or(e,o),i={open:e.open,write:e.write,close:e.close,mkdir:e.mkdir,unlink:e.unlink,rmdir:e.rmdir,rename:e.rename,symlink:e.symlink};return e.open=function(o,a,c){const l=i.open.call(this,o,a,c);return Uc(a)&&l.path&&r.openedForWrite(l.path),l},e.write=function(o,...a){const c=i.write.call(this,o,...a);return o.path&&r.written(o.path),c},e.close=function(o){const a=o.path;i.close.call(this,o),a&&r.closed(a)},e.mkdir=function(o,a){const c=i.mkdir.call(this,o,a);return r.madeDirectory(s(o)),c},e.unlink=function(o){i.unlink.call(this,o),r.deleted(s(o))},e.rmdir=function(o){i.rmdir.call(this,o),r.deleted(s(o))},e.rename=function(o,a){i.rename.call(this,o,a),r.moved(s(o),s(a))},e.symlink=function(o,a){const c=i.symlink.call(this,o,a);return r.symlinked(s(a)),c},n}const Pt=e=>`'${e.replace(/\\/g,"\\\\").replace(/'/g,"\\'")}'`;function we(e,t){return e==null?"null":typeof e=="boolean"||typeof e=="number"?JSON.stringify(e):typeof e=="string"?t?.(e)??Pt(e):Array.isArray(e)?`[${e.map(n=>we(n,t)).join(", ")}]`:`[${Object.entries(e).map(([n,r])=>`${we(n)} => ${we(r,t)}`).join(", ")}]`}const Fc=String.raw`<?php
// Generated by the BuilderForce WebContainers PHP runtime (composer install).
require_once __DIR__ . '/composer/ClassLoader.php';
require_once __DIR__ . '/composer/InstalledVersions.php';
return \Composer\Autoload\ClassLoader::bfwcBoot(require __DIR__ . '/composer/autoload_bfwc.php');
`,Bc=String.raw`<?php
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
`,Gc=String.raw`<?php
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
`,Wc=/^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_\x80-￿][A-Za-z0-9_\x80-￿]*)/gm,Hc=/^\s*namespace\s+([A-Za-z_\\][A-Za-z0-9_\\]*)\s*[;{]/m;function Vc(e){const t=e.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*(\/\/|#).*$/gm,""),n=Hc.exec(t)?.[1];return[...t.matchAll(Wc)].map(r=>n?`${n}\\${r[2]}`:r[2])}function dt(e,t,n,r,s){if(!s)return;const i=a=>L(n,r,a);for(const[a,c]of Object.entries(s["psr-4"]??{}))(e.psr4[a]??=[]).push(...[c].flat().map(i));for(const[a,c]of Object.entries(s["psr-0"]??{}))(e.psr0[a]??=[]).push(...[c].flat().map(i));for(const a of s.files??[])e.files.push(i(a));const o=(s["exclude-from-classmap"]??[]).map(i);for(const a of s.classmap??[]){const c=i(a),l=t.isDir(c)?t.list(c).filter(d=>/\.(php|inc|hh)$/.test(d)):[c];for(const d of l)if(!o.some(u=>d.startsWith(u)))for(const u of Vc(t.read(d)??""))e.classmap[u]??=d}}const zc=e=>t=>t===e||t.startsWith(`${e}/`)?`$baseDir . ${we(t.slice(e.length))}`:void 0;function Kc(e){const t=new Map(e.map(i=>[i.name.toLowerCase(),i])),n=new Set,r=[],s=(i,o)=>{const a=i.name.toLowerCase();if(!(n.has(a)||o.has(a))){o.add(a);for(const c of Object.keys(i.require??{}).sort()){const l=t.get(c.toLowerCase());l&&s(l,o)}o.delete(a),n.add(a),r.push(i)}};for(const i of[...e].sort((o,a)=>o.name.localeCompare(a.name)))s(i,new Set);return r}function Cn(e,t,n,r,s){const i={psr4:{},psr0:{},classmap:{},files:[]};dt(i,e,t,"",n.autoload),s.dev&&dt(i,e,t,"",n["autoload-dev"]);const o=i.files.splice(0);for(const u of Kc(r))dt(i,e,t,`vendor/${u.name}`,u.autoload);i.files.push(...o);const a=L(t,"vendor"),c=zc(t);e.write(L(a,"autoload.php"),Fc),e.write(L(a,"composer/ClassLoader.php"),Bc),e.write(L(a,"composer/InstalledVersions.php"),Gc),e.write(L(a,"composer/autoload_bfwc.php"),`<?php
// Generated by the BuilderForce WebContainers PHP runtime.
$baseDir = dirname(__DIR__, 2);
return ${we(i,c)};
`),e.write(L(a,"composer/installed.json"),`${JSON.stringify({packages:r,dev:s.dev,"dev-package-names":[...s.devPackages]},null,4)}
`);const l=Object.fromEntries(r.map(u=>[u.name,{pretty_version:u.version,version:u.version_normalized??u.version,reference:u.dist?.reference??u.source?.reference??null,type:u.type??"library",install_path:L(a,u.name),aliases:[],dev_requirement:s.devPackages.has(u.name)}])),d={name:n.name??"__root__",pretty_version:n.version??"dev-main",version:n.version??"dev-main",reference:null,type:"project",install_path:t,aliases:[],dev:s.dev};e.write(L(a,"composer/installed.php"),`<?php
$baseDir = dirname(__DIR__, 2);
return ${we({root:d,versions:{...l,[d.name]:{...d,dev_requirement:!1}}},c)};
`)}const Qc=/^[a-z0-9](?:[_.-]?[a-z0-9]+)*\/[a-z0-9](?:(?:[_.]?|-{0,2})[a-z0-9]+)*$/;class Jt extends Error{}const Lr=e=>Qc.test(e)&&!Mr(e),Mr=e=>e.split("/").some(t=>t==="."||t===".."||t===""),Xt=(e,t)=>new Jt(`Invalid package name "${e}" in ${t}: Composer names are vendor/package, lower-case letters, digits and [_.-] separators.`);function _e(e,t){const n=e.toLowerCase();if(Qe(n)||Lr(n))return n;throw Xt(e,t)}function Ot(e,t){const n=typeof e=="string"?e.toLowerCase():"";if(Lr(n))return n;throw Xt(String(e),t)}function ut(e,t){return L(e,"vendor",Ot(t,"a vendor path"))}function Yc(e){if(Mr(e))throw Xt(e,"a repository URL");return e.split("/").map(encodeURIComponent).join("/")}function Jc(e){const n=(Array.isArray(e.repositories)?e.repositories:Object.entries(e.repositories??{}).map(([r,s])=>s===!1?{type:`${r}: false`}:s)).map(r=>r).filter(r=>!(r?.type==="composer"&&typeof r.url=="string"&&/^https:\/\/(repo\.)?packagist\.org\/?$/.test(r.url))).map(r=>typeof r?.type=="string"?r.type:"unknown");if(n.length)return`composer.json declares repositories of type ${[...new Set(n)].join(", ")}, which the PHP runtime does not support (it installs from Packagist, or the host's php.composer.repositoryUrl, only).`}function xn(e){const t=[];for(const n of e){const r=/^([^:=\s]+)[:=](.+)$/.exec(n);r?t.push({name:_e(r[1],"composer require"),constraint:r[2]}):!n.includes("/")&&t.length&&t[t.length-1].constraint===void 0?t[t.length-1].constraint=n:t.push({name:_e(n,"composer require")})}return t}function Xc(e,t){const n=new Map;for(const i of t.values())for(const o of[...Object.keys(i.replace??{}),...Object.keys(i.provide??{})])n.set(o.toLowerCase(),i.name);const r=new Set,s=Object.keys(e.require??{}).map(i=>i.toLowerCase());for(;s.length;){const i=s.shift(),o=t.get(i)??t.get(n.get(i)??"");!o||r.has(o.name)||(r.add(o.name),s.push(...Object.keys(o.require??{}).map(a=>a.toLowerCase())))}return r}function Zc(e,t){return`${JSON.stringify({_readme:["This file locks the dependencies of your project to a known state","Written by the BuilderForce WebContainers PHP runtime"],...e,aliases:[],"minimum-stability":t.minimumStability,"stability-flags":{},"prefer-stable":t.preferStable,"prefer-lowest":!1,platform:{},"platform-dev":{},"plugin-api-version":"2.6.0"},null,4)}
`}class ue extends Error{}const At=e=>Lt(e.version_normalized??e.version),In=e=>Object.entries(e.require??{}).map(([t,n])=>({name:_e(t,`${e.name}'s require`),constraint:n,from:e.name})),Dn=e=>[...Object.keys(e.replace??{}),...Object.keys(e.provide??{})].map(t=>t.toLowerCase());function qn(e,t,n){return jr(e,t,n)[0]}function jr(e,t,n,r){const s=t.reduce((c,l)=>l.stability&&on({stability:c},l.stability)?l.stability:c,n.minimumStability),i=e.map(c=>({pkg:c,version:At(c)})).filter(c=>!!c.version&&on(c.version,s)&&t.every(l=>l.test(c.version))).sort((c,l)=>Is(l.version,c.version)),o=n.preferStable?[...i.filter(c=>c.version.stability==="stable"),...i.filter(c=>c.version.stability!=="stable")]:i,a=r===void 0?-1:o.findIndex(c=>c.pkg.version===r);return a>0&&o.unshift(...o.splice(a,1)),o.map(c=>c.pkg)}function Ln(e,t){return t.map(n=>{const r=tr(n.constraint);if(!r)throw new ue(`Cannot read the version constraint "${n.constraint}" on ${e} (required by ${n.from}).`);return r})}async function el(e,t,n,r={}){const s=new Set(Dn(r)),i={steps:n.maxSteps??2e4};let o="",a=-1;const c=($,p)=>{$>=a&&(o=p,a=$)},l=new Map,d=async $=>(l.has($)||l.set($,await t.versions($)),l.get($)),u=$=>{const p=[{from:"root",conflict:r.conflict},...[...$.values()].map(y=>({from:y.name,conflict:y.conflict}))];for(const{from:y,conflict:b}of p)for(const[_,S]of Object.entries(b??{})){const P=_.toLowerCase(),v=tr(S),E=$.get(P),I=E&&At(E);if(I&&v?.test(I))return`${y} conflicts with ${E.name} ${S}`;for(const D of $.values()){const j={...D.provide,...D.replace},M=Object.entries(j).find(([C])=>C.toLowerCase()===P)?.[1];if(M===void 0)continue;const k=Lt(M==="self.version"?D.version_normalized??D.version:M.replace(/^[=\s]+/,""));if(k&&v?.test(k))return`${y} conflicts with ${P} ${S} (${D.name} ${M==="self.version"?"replaces/provides it":`provides ${M}`})`}}},f=async $=>{if(--i.steps<0)throw new ue("Dependency resolution took too long; pin the conflicting packages in composer.json.");const p=new Map;for(const E of[...e,...[...$.values()].flatMap(In)])Qe(E.name)||p.set(E.name,[...p.get(E.name)??[],E]);const y=new Set([...s,...[...$.values()].flatMap(Dn)]);for(const[E,I]of $){const D=p.get(E)??[],j=At(I),M=Ln(E,D),k=D.find((C,U)=>!M[U].test(j));if(k){c($.size,`${E} ${I.version} was chosen, but ${k.from} requires ${E} ${k.constraint}.`);return}}const b=u($);if(b){c($.size,`${b}.`);return}const _=[...p.keys()].filter(E=>!$.has(E)&&!y.has(E));let S;for(const E of _)if(await d(E)){S=E;break}if(S===void 0){if(!_.length)return $;const E=_[0];c($.size,`Package ${E} (required by ${p.get(E).map(I=>I.from).join(", ")}) was not found in the repository, and no chosen package provides or replaces it.`);return}const P=p.get(S),v=jr(await d(S),Ln(S,P),n,n.preferred?.get(S));if(!v.length){c($.size,`No version of ${S} satisfies ${P.map(E=>`${E.constraint} (required by ${E.from})`).join(" and ")} at minimum-stability ${n.minimumStability}.`);return}for(const E of v){const I=n.platform&&Object.entries(E.require??{}).map(([j,M])=>Qe(j.toLowerCase())?er(j,M,n.platform):void 0).find(Boolean);if(I){c($.size,`${E.name} ${E.version} is declined: ${I}`);continue}try{In(E)}catch(j){if(!(j instanceof Jt))throw j;c($.size,`${E.name} ${E.version} is skipped: ${j.message}`);continue}const D=await f(new Map([...$,[S,E]]));if(D)return D}},h=await f(new Map);if(!h)throw new ue(o||"No installable set of packages satisfies composer.json.");return{packages:h}}function tl(e,t){return[...Object.entries(e.require??{}),...t?[]:Object.entries(e["require-dev"]??{})].map(([r,s])=>({name:r.toLowerCase(),constraint:s,from:"root"}))}class $e extends Error{}const nl=["pre-install-cmd","post-install-cmd","pre-update-cmd","post-update-cmd","post-autoload-dump","post-root-package-install","post-create-project-cmd"],Be=(e,t)=>{try{return JSON.parse(e)}catch(n){throw new $e(`${t} does not contain valid JSON: ${n instanceof Error?n.message:String(n)}`)}};function ft(e,t,n,r){return[...Object.entries({...e.require,...n?e["require-dev"]:{}}).map(([o,a])=>({name:o,constraint:a,from:"your project"})),...t.flatMap(o=>Object.entries(o.require??{}).map(([a,c])=>({name:a,constraint:c,from:o.name})))].flatMap(({name:o,constraint:a,from:c})=>{const l=Qe(o.toLowerCase())?er(o,a,r):void 0;return l?[`${c} requires ${o} ${a}: ${l}`]:[]})}async function rl(e,t){const{files:n,projectDir:r}=t,s=L(r,"composer.json"),i=L(r,"composer.lock"),o=L(r,"vendor/composer/installed.json"),a=n.read(s),c=n.read(i),l=!e.noDev;try{if(a===void 0&&e.command!=="require")throw new $e(`Composer could not find a composer.json file in ${r}`);const d=Be(a??"{}",s),u=Jc(d);if(u)throw new $e(u);for(const k of["require","require-dev","replace","provide","conflict"])for(const C of Object.keys(d[k]??{}))_e(C,`composer.json ${k}`);const h=(()=>{const k=n.read(o);if(k===void 0)return{packages:[],devNames:[]};const C=Be(k,o);for(const U of C.packages??[])Ot(U.name,o);return{packages:C.packages??[],devNames:C["dev-package-names"]??[]}})();if(e.command==="dump-autoload"){const{packages:k,devNames:C}=h,U=new Set(C);return Cn(n,r,d,l?k:k.filter(q=>!U.has(q.name)),{dev:l,devPackages:l?U:new Set}),t.out(`Generating autoload files
Generated autoload files
`),0}const $={minimumStability:Ds(d["minimum-stability"]),preferStable:!!d["prefer-stable"]};if(e.command==="require"){const k=e.dev?"require-dev":"require";for(const{name:C,constraint:U}of xn(e.packages)){let q=U;if(!q){const V=await t.source.versions(C),H=V?.filter(A=>e.ignorePlatformReqs||!ft({},[A],!1,t.platform).length),g=H&&qn(H,[],$),m=!g&&V&&qn(V,[],$);if(m)throw new ue(`${m.name} ${m.version} is declined: ${ft({},[m],!1,t.platform).join("; ")}`);const T=g&&Lt(g.version_normalized??g.version);if(!T||T.branch)throw new ue(`Could not find a stable version of package ${C}.`);q=`^${T.parts[0]}.${T.parts[1]}`}d[k]={...d[k],[C]:q},t.err(`./composer.json has been updated (${C}: ${q})
`)}}const p=`${JSON.stringify(d,null,4)}
`;let y=e.command==="install"&&c!==void 0?Be(c,i):void 0,b=!1;if(y){t.err("Installing dependencies from lock file"+(l?" (including require-dev)":"")+`
`);for(const k of[...y.packages??[],...y["packages-dev"]??[]])Ot(k.name,i);y["content-hash"]&&y["content-hash"]!==await t.contentHash(a??p)&&t.err("Warning: The lock file is not up to date with the latest changes in composer.json. Run `composer update`.\n")}else{t.err(e.command==="install"?`No composer.lock file present. Updating dependencies to latest instead of installing from lock file.
`:`Updating dependencies
`);const k=e.command==="require"?xn(e.packages).map(g=>g.name):e.packages.map(g=>_e(g,"composer update")),C=k.length&&c!==void 0?Be(c,i):void 0,U=new Map([...C?.packages??[],...C?.["packages-dev"]??[]].filter(g=>!k.includes(g.name)).map(g=>[g.name,g.version])),q=await el(tl(d,!1),t.source,{...$,preferred:U,platform:e.ignorePlatformReqs?void 0:t.platform},d);for(const g of q.packages.values())t.err(`  - Locking ${g.name} (${g.version})
`);const V=Xc(d,q.packages),H=[...q.packages.values()].sort((g,m)=>g.name.localeCompare(m.name));y={"content-hash":await t.contentHash(p),packages:H.filter(g=>V.has(g.name)),"packages-dev":H.filter(g=>!V.has(g.name))},b=!0}const _=[...y.packages??[],...l?y["packages-dev"]??[]:[]],S=new Set(l?(y["packages-dev"]??[]).map(k=>k.name):[]),P=e.ignorePlatformReqs?[]:ft(d,_,l,t.platform);if(P.length)throw new $e(`Your requirements could not be resolved to an installable set of packages.
${P.map(k=>`  - Declined: ${k}`).join(`
`)}`);e.command==="require"&&n.write(s,p),b&&(n.write(i,Zc(y,$)),t.err(`Writing lock file
`));const v=new Map(h.packages.map(k=>[k.name,k])),E=(k,C)=>!!k&&k.version===C.version&&(k.dist?.reference??null)===(C.dist?.reference??null)&&n.isDir(ut(r,C.name)),I=_.filter(k=>!E(v.get(k.name),k)),D=[...v.keys()].filter(k=>!_.some(C=>C.name===k));t.err(`Package operations: ${I.length} install${I.length===1?"":"s"}, 0 updates, ${D.length} removal${D.length===1?"":"s"}
`);const j=[];for(const k of I){t.err(`  - Downloading ${k.name} (${k.version})
`);const C=await t.source.files(k);for(const U of C.keys())if(U.split("/").some(q=>q===".."||q==="."||q===""))throw new $e(`${k.name} ${k.version} holds a file outside its directory ("${U}").`);j.push([k,C])}for(const k of D)n.remove(ut(r,k)),t.err(`  - Removing ${k}
`);for(const[k,C]of j){const U=ut(r,k.name);t.err(`  - Installing ${k.name} (${k.version})
`),n.remove(U);for(const[q,V]of C)n.write(L(U,q),V);k.type==="composer-plugin"&&t.err(`    ${k.name} is a Composer plugin; plugins do not run in the PHP runtime.
`)}!I.length&&!D.length&&t.err(`Nothing to install, update or remove
`),t.err(`Generating autoload files
`),Cn(n,r,d,_,{dev:l,devPackages:S});const M=nl.filter(k=>d.scripts?.[k]!==void 0);return M.length&&t.err(`Composer scripts do not run in the PHP runtime (${M.join(", ")}); run their commands yourself if needed.
`),0}catch(d){(e.command==="require"||e.command==="update")&&(a===void 0?n.remove(s):n.read(s)!==a&&n.write(s,a),c===void 0?n.remove(i):n.read(i)!==c&&n.write(i,c));const u=d instanceof ue||d instanceof $e||d instanceof Jt,f=d instanceof ue?`Your requirements could not be resolved to an installable set of packages.
  `:"";return t.err(`${f}${d instanceof Error?d.message:String(d)}
`),u?2:1}}const sl="https://packagist.org/packages/{name}.json",il="https://cdn.jsdelivr.net/gh/",ol="https://data.jsdelivr.com/v1/packages/gh/",al={timeoutMs:6e4,attempts:3,backoffMs:[500,2e3]},cl=new Set([408,425,429,500,502,503,504]),ll=1e4;function dl(e){const t=[];let n={};for(const r of e){const s={...n};for(const[i,o]of Object.entries(r))o==="__unset"?delete s[i]:s[i]=o;t.push(s),n=s}return t}function ul(e,t){const n=t;if(n.package?.versions)return Object.values(n.package.versions).map(s=>({...s,name:e}));const r=n.packages?.[e];if(Array.isArray(r))return(n.minified?dl(r):r).map(s=>({...s,name:e}));if(r)return Object.values(r).map(s=>({...s,name:e}))}function Mn(e){const t=e&&/^https:\/\/(?:api\.)?github\.com\/(?:repos\/)?([^/]+)\/([^/]+?)(?:\.git)?(?:\/|$)/.exec(e);return t?{owner:t[1],repo:t[2]}:void 0}const me={maxEntries:5e4,maxTotalBytes:256*1024*1024,maxEntryBytes:64*1024*1024},Rt=128*1024*1024;class te extends Error{}function fl(e){const t=new Xn;try{qs(t,e,"/",me)}catch(o){throw o instanceof Ls?new te(o.message):o}const n=t.list(),r=new Set(n.map(o=>o.split("/")[1])),s=r.size===1&&n.every(o=>o.split("/").length>2)?`/${[...r][0]}/`:"/",i=new Map;for(const o of n){const a=t.readFile(o);i.set(o.slice(s.length),typeof a=="string"?new TextEncoder().encode(a):a??new Uint8Array)}return i}const pl=e=>e instanceof DOMException&&(e.name==="TimeoutError"||e.name==="AbortError");function hl(e,t,n){const r=Number.parseInt(n?.headers.get("retry-after")??"",10);return r>=0?Math.min(r*1e3,ll):e.backoffMs[t]??e.backoffMs.at(-1)??0}function $l(e,t){return async(n,r)=>{for(let s=0;;s++){const i=s+1>=t.attempts;let o;try{if(o=await e(n,{...r,signal:AbortSignal.timeout(t.timeoutMs)}),i||!cl.has(o.status))return o;await o.body?.cancel()}catch(a){if(!pl(a))throw a;if(i)throw new Error(`GET ${String(n)}: no answer within ${t.timeoutMs} ms after ${t.attempts} attempts`,{cause:a})}await new Promise(a=>setTimeout(a,hl(t,s,o)))}}}async function Nt(e,t){const n=await e(t);if(!n.ok)throw new Error(`GET ${t}: ${n.status} ${n.statusText}`);return n}async function et(e,t,n){const r=Number(e.headers.get("content-length"));if(r>t)throw new te(`${n} is ${r} bytes, over the ${t}-byte limit.`);if(!e.body)return new Uint8Array(await e.arrayBuffer());const s=e.body.getReader(),i=[];let o=0;for(;;){const{value:l,done:d}=await s.read();if(d)break;if(o+=l.byteLength,o>t)throw await s.cancel(),new te(`${n} exceeds the ${t}-byte limit.`);i.push(l)}const a=new Uint8Array(o);let c=0;for(const l of i)a.set(l,c),c+=l.byteLength;return a}async function ml(e,t,n){if(!t)return;const s=[...new Uint8Array(await crypto.subtle.digest("SHA-1",e))].map(i=>i.toString(16).padStart(2,"0")).join("");if(s!==t.toLowerCase())throw new te(`${n}: checksum mismatch (sha1 ${s}, metadata says ${t}).`)}function gl(e,t){let n;try{n=new URL(e)}catch{throw new te(`${t}: dist URL "${e}" is not an absolute URL.`)}const r=n.hostname==="localhost"||n.hostname==="[::1]"||/^127\./.test(n.hostname);if(n.protocol!=="https:"&&!(n.protocol==="http:"&&r))throw new te(`${t}: dist URL "${e}" is not https.`)}const yl=/^[A-Za-z0-9._-]+$/;async function bl(e,t,n,r){if(![t,n,r].every(c=>yl.test(c)))throw new te(`Refusing GitHub source ${t}/${n}@${r}: not a plain repository and commit.`);const i=(JSON.parse(new TextDecoder().decode(await et(await Nt(e,`${ol}${t}/${n}@${r}?structure=flat`),Rt,"The jsDelivr listing"))).files??[]).map(c=>c.name);if(i.length>me.maxEntries)throw new te(`${t}/${n} has ${i.length} files, over the ${me.maxEntries}-entry limit.`);for(const c of i)if(!c.startsWith("/")||c.split("/").some(l=>l===".."||l==="."))throw new te(`Refusing file "${c}" in ${t}/${n}.`);const o=new Map;let a=0;for(let c=0;c<i.length;c+=8)await Promise.all(i.slice(c,c+8).map(async l=>{const d=await et(await Nt(e,`${il}${t}/${n}@${r}${l.split("/").map(encodeURIComponent).join("/")}`),me.maxEntryBytes,l);if(a+=d.byteLength,a>me.maxTotalBytes)throw new te(`${t}/${n} exceeds the ${me.maxTotalBytes}-byte limit.`);o.set(l.slice(1),d)}));return o}function wl(e={}){const t=$l(e.fetch??((s,i)=>fetch(s,i)),e.fetchPolicy??al),n=e.repositoryUrl??sl,r=new Map;return{versions(s){let i;try{i=_e(s,"a package request")}catch(a){return Promise.reject(a)}let o=r.get(i);return o||(o=(async()=>{const a=await t(n.replace("{name}",Yc(i)));if(a.status!==404){if(!a.ok)throw new Error(`Package metadata for ${i}: ${a.status} ${a.statusText}`);return ul(i,JSON.parse(new TextDecoder().decode(await et(a,Rt,`Package metadata for ${i}`))))}})(),r.set(i,o),o.catch(()=>r.delete(i))),o},async files(s){const i=s.dist,o=Mn(i?.url)??Mn(s.source?.url??void 0),a=i?.reference??s.source?.reference,c=`${s.name} ${s.version}`;if(i?.url&&(i.type??"zip")==="zip"){gl(i.url,c);const l=e.distProxy?`${e.distProxy}${encodeURIComponent(i.url)}`:i.url;let d;try{d=await Nt(t,l)}catch(u){if(!o||!a||e.distProxy)throw u}if(d){const u=await et(d,Rt,c);return await ml(u,i.shasum,c),fl(u)}}if(o&&a)return bl(t,o.owner,o.repo,a);throw new Error(`${c} has no zip dist or GitHub source the PHP runtime can fetch.`)}}}const Ur=e=>e instanceof ArrayBuffer?new Uint8Array(e):new Uint8Array(e.buffer,e.byteOffset,e.byteLength);function _l(e){const t=e.getReader();return new ReadableStream({async pull(n){const{value:r,done:s}=await t.read();if(s)return n.close();const i=Ur(r);i.byteLength&&n.enqueue(i.slice())},cancel:n=>t.cancel(n)})}async function Fr(e,t){const n=e.getReader();for(;;){const{value:r,done:s}=await n.read();if(s)return;const i=Ur(r);i.byteLength&&t(i.slice())}}async function Br(e,t){const n=new TextDecoder;await Fr(e,s=>{const i=n.decode(s,{stream:!0});i&&t(i)});const r=n.decode();r&&t(r)}const Ge="/bfwc/php-server-front.php",Gr="x-bfwc-router-declined";function vl(e){return["<?php",...Object.entries(e).map(([n,r])=>`ini_set(${Pt(n)}, ${Pt(r)});`),"if (($_SERVER['HTTPS'] ?? '') === 'off') unset($_SERVER['HTTPS']);","if ((require $_SERVER['SCRIPT_FILENAME']) === false && !headers_sent()) header('X-Bfwc-Router-Declined: 1');",""].join(`
`)}const El=e=>/\.[^/]+$/.test(e);function kl(e,t,n){const r=qt(e),s=c=>c==="/"?t:L(t,c),i=(c,l,d)=>c.endsWith(".php")?{kind:"script",file:c,scriptName:l,pathInfo:d}:{kind:"file",file:c},o=c=>["index.php","index.html"].map(l=>({url:L(c,l),file:L(s(c),l)})).find(({file:l})=>n.isFile(l));if(n.isFile(s(r)))return i(s(r),r);if(n.isDir(s(r))){const c=o(r);if(c)return i(c.file,c.url)}const a=r.split("/").filter(Boolean);for(let c=a.length-1;c>0;c--){const l=`/${a.slice(0,c).join("/")}`;if(l.endsWith(".php")&&n.isFile(s(l)))return i(s(l),l,`/${a.slice(c).join("/")}`)}if(El(r))return{kind:"missing"};for(let c=a.length;c>=0;c--){const l=`/${a.slice(0,c).join("/")}`;if(!n.isDir(s(l)))continue;const d=o(l);if(d)return i(d.file,d.url,r===l?void 0:r.slice(l==="/"?0:l.length)||void 0)}return{kind:"missing"}}const jn=e=>({status:404,headers:{"content-type":"text/html; charset=UTF-8"},body:ye(new TextEncoder().encode(`<!doctype html><html><head><title>404 Not Found</title></head><body><h1>Not Found</h1><p>The requested resource <code>${e.replace(/[<>&"]/g,"")}</code> was not found on this server.</p></body></html>`))});function Sl(e){const t={};for(const[n,r]of Object.entries(e)){const s=n.toLowerCase();s===Gr||!r.length||(t[s]=r.length===1?r[0]:[...r])}return t}async function Tl(e,t){const{php:n,files:r,docroot:s,router:i}=t;r.mkdirTree(Ge.slice(0,Ge.lastIndexOf("/"))),r.write(Ge,vl(e.ini)),n.chdir(s);const o=e.host.replace(/^\[|\]$/g,""),a=`${o.includes(":")?`[${o}]`:o}:${e.port}`,c=async(u,f)=>{const h=u.url.includes("?")?u.url.slice(u.url.indexOf("?")+1):"",$={DOCUMENT_ROOT:s,SCRIPT_FILENAME:f.file,SCRIPT_NAME:f.scriptName,PHP_SELF:f.scriptName+(f.pathInfo??""),SERVER_NAME:o,SERVER_PORT:String(e.port),SERVER_PROTOCOL:"HTTP/1.1",SERVER_SOFTWARE:`PHP ${t.phpVersion} Development Server (php-wasm, BuilderForce WebContainers)`,REMOTE_ADDR:"127.0.0.1",QUERY_STRING:h};return f.pathInfo&&($.PATH_INFO=f.pathInfo),n.runStream({scriptPath:Ge,relativeUri:u.url,method:u.method.toUpperCase(),headers:{host:a,...u.headers},protocol:"http",body:u.body??void 0,env:t.env,$_SERVER:$})},l=async(u,f,h)=>{if(h.kind==="missing")return jn(f);if(h.kind==="file")return{status:200,headers:{"content-type":ti(Ms(h.file))},body:ye(r.read(h.file))};const $=await c(u,h);Br($.stderr,t.log).catch(()=>{});const[p,y]=await Promise.all([$.httpStatusCode,$.headers]);return y[Gr]?.length?($.stdout.cancel(),"declined"):{status:p,headers:Sl(y),body:_l($.stdout)}};return{spec:e,handle:async u=>{const f=u.url.split("?")[0].split("#")[0];let h;try{h=decodeURIComponent(f)||"/"}catch{return un(400,"Bad Request")}try{let $=i?await l(u,h,{kind:"script",file:i,scriptName:i.startsWith(`${s}/`)?i.slice(s.length):`/${i.split("/").pop()}`}):"declined";return $==="declined"&&($=await l(u,h,kl(h,s,r)),$==="declined"&&($=jn(h))),t.log(`[${$.status}]: ${u.method.toUpperCase()} ${u.url}
`),$}catch($){const p=$ instanceof Error?$.message:String($);return t.log(`[500]: ${u.method.toUpperCase()} ${u.url} - ${p}
`),un(500,`PHP failed to handle the request: ${p}`)}}}}const Ae=Ce;function Pl(e){const t=r=>Vt(e,r).flatMap(s=>Ae(e,L(r,s))?t(L(r,s)):[L(r,s)]);return{read:r=>Pe(e,r)?new TextDecoder().decode(e.readFile(r)):void 0,write(r,s){e.mkdirTree(re(r)),e.writeFile(r,s)},isDir:r=>Ae(e,r),list:r=>Ae(e,r)?t(r):[],remove:r=>Oe(e,r)}}async function Wr(e,t){const n=await e.php.run({code:t});if(n.exitCode!==0)throw new Error(`PHP failed: ${n.errors||n.text}`);return n.text}const Ol=e=>`<?php
$c = json_decode(base64_decode('${It(new TextEncoder().encode(e))}'), true) ?: [];
$keys = ['name', 'version', 'require', 'require-dev', 'conflict', 'replace', 'provide', 'minimum-stability', 'prefer-stable', 'repositories', 'extra'];
$r = array_intersect_key($c, array_flip($keys));
if (isset($c['config']['platform'])) { $r['config']['platform'] = $c['config']['platform']; }
ksort($r);
echo md5(json_encode($r));`;async function Hr(e,t){const[n,r]=JSON.parse(await Wr(e,'<?php echo json_encode([PHP_VERSION, array_map("strtolower", get_loaded_extensions())]);')),s={phpVersion:n,extensions:new Set(r)};return t.platformKnown?.(s),s}async function Al(e,t,n){const r=await Hr(e,n),s=t.workingDir?G(n.cwd,t.workingDir):n.cwd;return rl(t,{files:Pl(e.module.FS),source:wl({...n.composer,fetch:n.fetch}),platform:r,projectDir:s,contentHash:i=>Wr(e,Ol(i)),out:i=>n.io.stdout(i),err:i=>n.io.stderr(i)})}async function Rl(e,t,n){const{php:r,module:s}=e;if(t.kind==="composer")return{kind:"exited",code:await Al(e,t,n)};if(t.kind==="serve"){await r.setSapiName("cli-server");const o=(await Hr(e,n)).phpVersion,a=t.server.docroot?G(n.cwd,t.server.docroot):n.cwd;if(!Ae(s.FS,a))return n.io.stderr(`Directory ${t.server.docroot} does not exist.
`),{kind:"exited",code:1};const c=t.server.routerIfPresent?G(n.cwd,t.server.routerIfPresent):void 0,l=t.server.router?G(n.cwd,t.server.router):c&&Pe(s.FS,c)?c:void 0;if(l&&!Pe(s.FS,l))return n.io.stderr(`Could not open input file: ${t.server.router}
`),{kind:"exited",code:1};const d=await Tl(t.server,{php:r,files:{isFile:u=>Pe(s.FS,u),isDir:u=>Ae(s.FS,u),read:u=>s.FS.readFile(u),write:(u,f)=>s.FS.writeFile(u,f),mkdirTree:u=>s.FS.mkdirTree(u)},docroot:a,router:l,env:{...n.env},log:u=>n.io.stderr(u),phpVersion:o});return{kind:"serving",server:{port:d.spec.port,handle:d.handle,close:async()=>{}},banner:`[${new Date().toUTCString()}] PHP ${o} Development Server (http://${t.server.host}:${t.server.port}) started (request-driven)
`}}const i=await r.cli(["php",...t.argv],{env:{...n.env}});return await Promise.all([Fr(i.stdout,o=>n.io.stdout(o)),Br(i.stderr,o=>n.io.stderr(o))]),{kind:"exited",code:await i.exitCode}}const Nl=String.raw`<?php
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
`,Cl=String.raw`<?php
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
`,xl=String.raw`<?php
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
`,Il=String.raw`<?php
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
`,Dl=String.raw`<?php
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
`,ql=String.raw`<?php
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
`,Ll=String.raw`<?php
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
`,Ml=String.raw`<?php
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
`,Re="/bfwc",pt="/internal/shared/auto_prepend_file.php",jl=`<?php
spl_autoload_register(static function (string $class): void {
    // Class names are case-insensitive: keys are lower-case, and so is the lookup (PDOPgsql finds pdopgsql).
    static $files = ['bfwc\\pgsql\\wire' => 'wire.php', 'bfwc\\pgsql\\exception' => 'wire.php', 'bfwc\\pgsql\\pdo' => 'pdo.php', 'bfwc\\pgsql\\statement' => 'statement.php', 'bfwc\\pgsql\\rewriter' => 'rewriter.php', 'pdo\\pgsql' => 'pdo-pgsql.php', 'bfwc\\pgsql\\pg' => 'pg.php', 'pgsql\\connection' => 'pg.php', 'pgsql\\result' => 'pg.php'];
    $file = $files[strtolower($class)] ?? null;
    if ($file !== null) {
        require_once '${Re}/pgsql/' . $file;
    }
});
require_once '${Re}/pgsql/includes.php';
if (!function_exists('pg_connect')) {
    require_once '${Re}/pgsql/functions.php';
}
\\Bfwc\\Pgsql\\Includes::register();
if (\\Bfwc\\Pgsql\\Includes::rewritesPrimary()) {
    require \\Bfwc\\Pgsql\\Includes::$primary;
    exit;
}
`,Ul={"prepend.php":jl,"pgsql/wire.php":Ml,"pgsql/pdo.php":xl,"pgsql/statement.php":Ll,"pgsql/includes.php":Nl,"pgsql/rewriter.php":ql,"pgsql/functions.php":Il,"pgsql/pg.php":Dl,"pgsql/pdo-pgsql.php":Cl};function Fl(e){for(const[r,s]of Object.entries(Ul)){const i=`${Re}/${r}`;e.mkdirTree(i.slice(0,i.lastIndexOf("/"))),e.writeFile(i,s)}const t=`
require_once '${Re}/prepend.php';
`,n=Ie(e,pt)?new TextDecoder().decode(e.readFile(pt)):`<?php
`;n.includes(t)||e.writeFile(pt,`${n.replace(/\?>\s*$/,"")}${t}`)}const Bl=e=>/^127\./.test(e)||e==="0.0.0.0"||e==="::1"||e==="localhost",Gl=/^bfwc-tcp:\/\/\[?([^\]]*)\]?:(\d+)$/,ht=0,$t=1,Un=2,ke=3;function Wl(e){return class{url;CONNECTING=ht;OPEN=$t;CLOSING=Un;CLOSED=ke;readyState=ht;binaryType="arraybuffer";onopen=null;onmessage=null;onclose=null;onerror=null;listeners=new Map;channel;constructor(n){this.url=n;const r=Gl.exec(n),s=r?.[1]??"",i=Number(r?.[2]);if(!r||!Bl(s)){queueMicrotask(()=>this.fail());return}e(i).then(o=>{if(!o)return this.fail();if(this.readyState!==ht)return o.close();this.channel=o,this.readyState=$t,o.onData(a=>this.emit("message",a)),o.onClose(()=>this.ended()),this.emit("open")},()=>this.fail())}send(n){if(this.readyState!==$t||!this.channel)return;const r=n instanceof ArrayBuffer?new Uint8Array(n):new Uint8Array(n.buffer,n.byteOffset,n.byteLength);this.channel.send(r.slice())}setSocketOpt(){}close(){this.readyState===Un||this.readyState===ke||(this.channel?.close(),this.ended())}on(n,r){return this.add(n,r,!1,!1)}once(n,r){return this.add(n,r,!0,!1)}addEventListener(n,r){this.add(n,r,!1,!0)}removeListener(n,r){return this.listeners.set(n,(this.listeners.get(n)??[]).filter(s=>s.listener!==r)),this}off(n,r){return this.removeListener(n,r)}removeEventListener(n,r){this.removeListener(n,r)}add(n,r,s,i){return this.listeners.set(n,[...this.listeners.get(n)??[],{listener:r,once:s,dom:i}]),this}emit(n,r){const s=this.listeners.get(n)??[];this.listeners.set(n,s.filter(c=>!c.once));const i=r?r.slice().buffer:void 0,o={type:n,target:this,data:i};for(const{listener:c,dom:l}of s)l?c(o):r?c(r,!0):c();const a={open:this.onopen,message:this.onmessage,close:this.onclose,error:this.onerror}[n];a?.(o)}ended(){this.readyState!==ke&&(this.readyState=ke,this.channel=void 0,queueMicrotask(()=>this.emit("close")))}fail(){this.readyState!==ke&&(this.emit("error"),this.ended())}}}function Hl(e,t){const n=e.websocket??={};n.url=(s,i,o)=>`bfwc-tcp://${i.includes(":")?`[${i}]`:i}:${o}`,n.subprotocol="binary";const r=Wl(t);n.decorator=()=>r}const Vl=(e,t)=>`[${new Date().toUTCString()}] Failed to listen on ${e}:${t} (reason: Address already in use)
`;function Wd(e){const t=e.dial?void 0:Mt(e.post),n=e.dial??(s=>t.dial(s));let r="localhost";return Qt(e.post,s=>{async function i(a,c){const l=await e.loadPhp({baseUrl:a.php?.baseUrl,phpVersion:an(a.php?.phpVersion)});Hl(l.module,n),Fl(l.module.FS),zt(c,l.module.FS);const d=qr(l.module.FS,u=>{s.exited||e.post({type:"fs",ops:u})});return s.mounted({apply:u=>d.quietly(()=>Kt(l.module.FS,u)),flush:()=>d.flush()}),l.php.chdir(W(a.cwd)),l}async function o(a,c,l,d){const u=await i(a,l);return d.exited?{kind:"exited",code:0}:Rl(u,c,{cwd:W(a.cwd),env:a.env,io:d.io,composer:a.php?.composer,fetch:e.fetch,platformKnown:f=>e.post({type:"php-platform",phpVersion:f.phpVersion,extensions:[...f.extensions]})})}return{addressInUse:a=>Vl(r,a),plan(a,c){const l=js(a.command,a.args,Us(a.env,a.cwd,c));if(!l.ok)return{ok:!1,message:`${a.command}: ${l.reason}
`,code:1};try{an(a.php?.phpVersion)}catch(u){return{ok:!1,message:`${u.message}
`,code:1}}const d=Fs(l.invocation,W);return d.kind==="serve"&&(r=d.server.host),{ok:!0,port:d.kind==="serve"?d.server.port:void 0,run:u=>o(a,d,u,s)}},receive:a=>!!t?.receive(a)}})}function zl(e){return[...e.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(t=>t[1]??t[2]??t[3])}function Kl(e,t,n,r){if(n===null)return{ok:!0};const s=L(t,"Properties","launchSettings.json"),i=e(s);if(i===void 0)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: ${s} does not exist.`}:{ok:!0};let o;try{o=JSON.parse(i).profiles??{}}catch(u){return{ok:!1,reason:`A JSON parsing exception occurred in ${s}: ${u.message}`}}const a=n?Object.entries(o).find(([u])=>u===n):Object.entries(o).find(([,u])=>u.commandName==="Project");if(!a)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: it is not in ${s}.`}:{ok:!0};const[c,l]=a,d={};for(const[u,f]of Object.entries(l.environmentVariables??{}))d[u]=String(f);return l.applicationUrl&&r.ASPNETCORE_URLS===void 0&&d.ASPNETCORE_URLS===void 0&&(d.ASPNETCORE_URLS=l.applicationUrl),{ok:!0,profile:{name:c,env:d,args:l.commandLineArgs?zl(l.commandLineArgs):[]}}}const Vr="bfwc-dotnet-",Ql=new RegExp(`^${Vr}[0-9a-f]{32}$`),zr=(e,t)=>`${Vr}${e.replace(/[^\w.]/g,"")}-${t}`;function Yl(e,t,n){const r=zr(t,"");return e.filter(s=>s!==n&&(s.startsWith(r)||Ql.test(s)))}class B extends Error{name="DotnetBundleError"}const Jl="/dotnet/refs",Kr=e=>e.endsWith("/")?e:`${e}/`,Xl=e=>e instanceof Error?e.message:String(e);async function Zt(e){const t=new Uint8Array(await crypto.subtle.digest("SHA-256",e));return Array.from(t,n=>n.toString(16).padStart(2,"0")).join("")}function Zl(e){const t=e.Bfwc?.Host?.Exports;if(!t)throw new B("The .NET runtime bundle has no Bfwc.Host.Exports: it was not built from dotnet-host/.");return t}async function Ct(e,t,n){try{return await e(t,n)}catch(r){throw new B(`The .NET runtime bundle could not be reached (${t}: ${Xl(r)}).`)}}async function Qr(e,t,n,r=!1){const s=await Ct(e,t);if(r&&s.status===404)return;if(!s.ok)throw new B(`The .NET runtime bundle's ${n} could not be loaded (${t}: HTTP ${s.status}).`);const i=await s.text();try{return{value:JSON.parse(i),text:i}}catch{throw new B(`The .NET runtime bundle's ${n} (${t}) is not JSON.`)}}async function Yr(e,t){const{value:n,text:r}=await Qr(t,`${Kr(e)}manifest.json`,"manifest");if(n?.format!==Q.format)throw new B(`The .NET runtime bundle at ${e} is format ${String(n?.format)}; this runtime reads format ${Q.format}. To get one this runtime reads, ${Ne}.`);return{manifest:n,text:r}}const ed=/^(\.|[\w-][\w.-]*(\/[\w-][\w.-]*)*)$/;async function Jr(e,t,n=fetch){const r=Kr(e);if(!t||t===Q.targetFramework)return r;const s=`${r}${Q.index}`,i=await Qr(n,s,"framework index",!0);if(!i)throw new B(`The .NET runtime bundle at ${e} cannot run ${t}: this bundle predates .NET 11; serve webcontainers >= 2026.11.58's bundle (it has no ${Q.index}).`);const o=i.value,a=o?.frameworks;if(o?.format!==Q.indexFormat||!a||typeof a!="object"||Array.isArray(a))throw new B(`The .NET runtime bundle at ${e} has an unreadable ${Q.index} (format ${String(o?.format)}; this runtime reads format ${Q.indexFormat}). To get one this runtime reads, ${Ne}.`);const c=a[t];if(c===void 0)throw new B(`The .NET runtime bundle at ${e} has no ${t} bundle (it holds: ${Object.keys(a).join(", ")||"none"}). To get one that does, ${Ne}.`);if(typeof c!="string"||!ed.test(c)||c.split("/").includes(".."))throw new B(`The .NET runtime bundle's ${Q.index} (${s}) names an unusable directory for ${t}: ${JSON.stringify(c)}.`);return c==="."?r:`${r}${c}/`}async function td(e,t=fetch,n){return(await Yr(await Jr(e,n,t),t)).manifest}async function nd(e,t,n){const r=globalThis.caches;if(!r)return(o,a)=>Ct(n,o,a);const s=zr(e,(await Zt(new TextEncoder().encode(t))).slice(0,32));let i;try{i=await r.open(s);for(const o of Yl(await r.keys(),e,s))r.delete(o)}catch{i=void 0}return async(o,a)=>{const c=await i?.match(o).catch(()=>{});if(c)return c;const l=await Ct(n,o,a);return l.ok&&i&&await i.put(o,l.clone()).catch(()=>{}),l}}async function Fn(e,t,n,r){const s=n.files?.[r];if(!s)throw new B(`The .NET runtime bundle's manifest has no hash for ${r}: to get a complete one, ${Ne}.`);const i=await e(new URL(r,t).href);if(!i.ok)throw new B(`${r} of the .NET runtime bundle could not be loaded (HTTP ${i.status}).`);const o=new Uint8Array(await i.arrayBuffer());if(await Zt(o)!==s)throw new B(`${r} of the .NET runtime bundle does not match its manifest's hash: refusing it.`);return o}async function rd(e,t,n){const r=[];for(const s of n){const{offset:i,length:o}=s;if(!(Number.isSafeInteger(i)&&Number.isSafeInteger(o)&&i>=0&&o>=0&&i+o<=t.byteLength)||!/^[\w.-]+\.dll$/i.test(s.name))throw new B(`The "${e}" reference pack's entry ${JSON.stringify(s.name)} is out of bounds or misnamed: refusing it.`);const c=t.subarray(i,i+o);if(await Zt(c)!==s.sha256)throw new B(`${e}/${s.name} does not match its manifest's hash: refusing it.`);r.push({name:s.name,bytes:c})}return r}async function Hd(e){const t=e.fetch??((b,_)=>fetch(b,_)),n=await Jr(e.bundleUrl,e.framework,t),{manifest:r,text:s}=await Yr(n,t),i=await nd(r.targetFramework,s,t);await Fn(i,n,r,r.entry);const o=e.importModule??(b=>import(b)),{dotnet:a}=await o(new URL(r.entry,n).href);let c=a.withEnvironmentVariables(e.env).withModuleConfig({onExit:b=>e.onExit?.(b)});const l=e.moduleUrlSuffix?.replace(/^[?&]/,""),d=b=>l?`${b}${b.includes("?")?"&":"?"}${l}`:void 0,u=!!globalThis.caches;(u||l)&&(c=c.withResourceLoader((b,_,S,P)=>b==="dotnetjs"?d(S):u?i(S,P?{integrity:P}:void 0):void 0));const f=await c.create();f.setModuleImports("bfwc",e.imports);const h=Zl(await f.getAssemblyExports(r.assembly)),$=f.Module.FS,p=new Map;async function y(b){const _=p.get(b);if(_)return _;const S=r.references[b];if(!S)throw new B(`The .NET runtime bundle has no "${b}" reference assemblies.`);const P=await rd(b,await Fn(i,n,r,S.pack),S.files),v=`${Jl}/${b}`;$.mkdirTree(v);const E=new Map;for(const I of P){const D=`${v}/${I.name}`;$.writeFile(D,I.bytes),E.set(`${b}/${I.name}`,D)}return p.set(b,E),E}return{exports:h,FS:$,manifest:r,async mountReferences(b){const _=new Map;for(const S of new Set(b))for(const[P,v]of await y(S))_.set(P,v);return _}}}function sd(e){const t={};for(const[n,r]of Object.entries(JSON.parse(e)))t[n.toLowerCase()]=r.length===1?r[0]:r;return t}function id(e){let t;const n=new Set,r=new Map,s=new Map;let i=1,o=1;const a=l=>d=>new Promise((u,f)=>{if(!t)return f(new Error("The .NET runtime is not running."));const h=i++;r.set(h,{resolve:u,reject:f}),t.Request(h,l,d.method,d.url,JSON.stringify(d.headers),d.body??new Uint8Array(0))});return{imports:{stdout:l=>e.stdout(l),stderr:l=>e.stderr(l),listen(l){return e.taken.has(l)&&!n.has(l)?!1:(e.taken.add(l),n.add(l),e.post({type:"listen",port:l}),!0)},unlisten(l){n.delete(l)&&(e.taken.delete(l),e.post({type:"unlisten",port:l}))},respondHead(l,d,u){const f=r.get(l);if(!f)return;const h=new ReadableStream({start:$=>{f.body=$},cancel:()=>{r.delete(l),t?.CancelRequest(l)}});f.resolve({status:d,headers:sd(u),body:h})},respondChunk(l,d){r.get(l)?.body?.enqueue(d.slice())},respondEnd(l,d){const u=r.get(l);if(r.delete(l),!!u){if(!u.body)return u.reject(new Error(d??"The response ended before its head."));d?u.body.error(new Error(d)):u.body.close()}},async dial(l){const d=await e.dial(l);if(!d)return-1;const u=o++;return s.set(u,d),d.onData(f=>s.has(u)&&t?.TcpData(u,f)),d.onClose(()=>{s.delete(u)&&t?.TcpClosed(u)}),u},send(l,d){s.get(l)?.send(d.slice())},hangUp(l){const d=s.get(l);s.delete(l),d?.close()}},listening:n,handlerFor:l=>n.has(l)?a(l):void 0,attach(l){t=l},stop(){t?.Stop()},closeAll(){for(const l of r.values())l.body?l.body.error(new Error("The process exited.")):l.reject(new Error("The process exited."));r.clear();for(const l of s.values())l.close();s.clear()}}}const od=e=>`${e.replace(/\.dll$/i,"")}.runtimeconfig.json`;function ad(e){const t=JSON.parse(e)?.runtimeOptions;if(typeof t?.tfm=="string"&&t.tfm)return t.tfm;for(const n of[t?.framework,...t?.frameworks??[]]){const r=typeof n?.version=="string"?/^(\d+)\./.exec(n.version)?.[1]:void 0;if(r)return`net${r}.0`}}function cd(e,t,n){const r=od(e),s=t?.readText(r);if(s!==void 0)try{const i=ad(s);if(i)return cn(i)}catch(i){if(!(i instanceof SyntaxError))throw i;n?.(`${r} is not valid JSON; choosing the runtime from the path instead.
`)}for(const i of e.split(/[\\/]/).reverse())if(/^net\d+\.\d+$/i.test(i))return cn(i);return n?.(`No runtimeconfig.json or target framework folder found for ${e}: running it on ${Q.targetFramework}.
`),Q.targetFramework}const ld={DOTNET_CLI_TELEMETRY_OPTOUT:"1",DOTNET_NOLOGO:"1",DOTNET_SKIP_FIRST_TIME_EXPERIENCE:"1"},Xr=e=>e.outputInProject?W(e.outputPath):e.outputPath;function dd(e,t){const n=`Microsoft.AspNetCore.App ${t.runtimeVersion} [browser]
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
`}}function mt(e,t){const n="configuration"in t?t.configuration:"Debug";if(t.kind==="run"&&t.file)return ln(e.files,G(e.cwd,t.file),n);const r=Gs(e.files,e.cwd,t.project,t.kind==="run"?"run":"build");return r.ok?ln(e.files,r.path,n,t.kind==="build"?t.output:void 0):r}async function ud(e,t){const{io:n}=t,r=i=>(n.stderr(`${i}
`),{kind:"done",code:1}),s={...ld,...t.env};switch(e.kind){case"info":return n.stdout(dd(e.what,await t.manifest(Q.targetFramework))),{kind:"done",code:0};case"exec":{const i=G(t.cwd,e.assembly);let o;try{o=cd(i,t.files,a=>n.stderr(a))}catch(a){return r(a.message)}return{kind:"runtime",work:{framework:o,env:s,run:{assembly:W(i),args:e.appArgs,cwd:W(t.cwd)}}}}case"restore":case"clean":{const i=mt(t,e);if(!i.ok)return r(i.reason);if(e.kind==="clean"){const o=Bs(i.plan);if(!o.ok)return r(o.reason);const a=o.paths.filter(c=>t.files.isFile(c));a.length&&t.sendOps(a.map(c=>({op:"remove",path:c}))),n.stdout(a.length?a.map(c=>`  Deleting file "${c}".
`).join(""):`  Nothing to clean in ${re(i.plan.outputPath)}.
`)}else{for(const o of i.plan.notes)n.stdout(`  ${o}
`);n.stdout(`  Restore complete: ${i.plan.projectFile} uses ${i.plan.packages.length?"bundled packages only":"no NuGet packages"}.
`)}return{kind:"done",code:0}}case"build":{const i=mt(t,e);return i.ok?{kind:"runtime",work:{framework:i.plan.bundleFramework,env:s,build:i.plan}}:r(i.reason)}case"run":{const i=mt(t,e);if(!i.ok)return r(i.reason);const o=i.plan;if(o.outputKind!=="exe")return r(`Unable to run your project.
Ensure you have a runnable project type and ensure '${o.projectFile}' supports running: its OutputType is Library.`);const a=o.fileBased?{ok:!0}:Kl(l=>t.files.readText(l),o.projectDir,e.launchProfile,s);if(!a.ok)return r(a.reason);const c=o.web?o.projectDir:t.cwd;return{kind:"runtime",work:{framework:o.bundleFramework,env:{...s,...a.profile?.env},build:e.noBuild?void 0:o,run:{assembly:Xr(o),args:[...a.profile?.args??[],...e.appArgs],cwd:W(c)}}}}}}function fd(e,t,n,r=!1){const s=new Set;for(const i of e.referenceGroups)for(const o of n.references[i]?.files??[])s.add(t.get(`${i}/${o.name}`));for(const i of e.packages)for(const o of n.packages[i]?.references??[])t.has(o)&&s.add(t.get(o));return JSON.stringify({projectFile:W(e.projectFile),projectDir:W(e.projectDir),assemblyName:e.assemblyName,outputKind:e.outputKind,outputPath:Xr(e),sources:e.sources.map(W),globalUsings:e.globalUsings,references:[...s].filter(Boolean),nullable:e.nullable,allowUnsafe:e.allowUnsafe,langVersion:e.langVersion,targetFramework:e.targetFramework,fileBased:e.fileBased,defines:e.defines,optimize:e.optimize,warningsAsErrors:e.warningsAsErrors,noWarn:e.noWarn,quiet:r})}async function pd(e,t,n){if(e.build){const r=e.build;for(const a of r.notes)n.stdout(`  ${a}
`);const s=[...r.referenceGroups,...r.packages.flatMap(a=>(t.manifest.packages[a]?.references??[]).map(c=>c.split("/")[0]))],i=await t.mountReferences(s),o=await t.exports.Build(fd(r,i,t.manifest,!!e.run));if(o!==0)return e.run&&n.stderr(`
The build failed. Fix the build errors and run again.
`),o}return e.run?t.exports.Run(e.run.assembly,e.run.args,e.run.cwd):0}const Bn=`The .NET runtime bundle is not configured: the host must pass \`dotnet.bundleUrl\` (to get the bundle, ${Ne}).`,hd=e=>`Unhandled exception. System.IO.IOException: Failed to bind to address http://localhost:${e}: address already in use.
`;function Vd(e){const t=e.dial?void 0:Mt(e.post),n=e.dial??(r=>t.dial(r));return Qt(e.post,r=>{const s={stdout:c=>r.io.stdout(c),stderr:c=>r.io.stderr(c)},i=id({post:e.post,dial:n,taken:r.takenPorts,...s});async function o(c,l,d,u,f){const h=await e.loadDotnet({bundleUrl:c,framework:l,env:d,imports:i.imports,onExit:p=>r.exit(p),fetch:e.fetch});zt(f,h.FS);const $=qr(h.FS,p=>{r.exited||e.post({type:"fs",ops:p})});return r.mounted({apply:p=>$.quietly(()=>Kt(h.FS,p)),flush(){try{h.exports.Flush()}catch{}$.flush()}}),h.exports.Init(),i.attach(h.exports),h.FS.mkdirTree(W(u)),h}const a=c=>{if(!(c instanceof B))throw c;return s.stderr(`${c.message}
`),1};return{addressInUse:hd,receive:c=>!!t?.receive(c),plan(c){const l=Ws(c.command,c.args);if(!l.ok)return{ok:!1,message:`${l.reason}
`,code:1};const d=c.dotnet?.bundleUrl;return{ok:!0,async run(u){try{const f=await ud(l.invocation,{files:u,cwd:c.cwd,env:c.env,io:s,sendOps:$=>e.post({type:"fs",ops:$}),manifest:$=>d?td(d,e.fetch,$):Promise.reject(new B(Bn))});if(f.kind==="done")return{kind:"exited",code:f.code};if(!d)throw new B(Bn);const h=await o(d,f.work.framework,f.work.env,c.cwd,u);return r.exited?{kind:"exited",code:1}:{kind:"running",ports:i,done:pd(f.work,h,s).catch(a)}}catch(f){return{kind:"exited",code:a(f)}}}}}}})}export{st as ACTIVE_STATES,ri as AGENTS_CAPABILITY,Ye as AGENTS_CAPABILITY_ID,vp as AGENTS_POLICY_SCHEMA,Ep as AGENT_BUDGET_KEYS,di as AGENT_BUDGET_SCHEMA,sr as AGENT_ROLE_PATTERN,us as APP_MANIFEST_SCHEMA_URL,Cd as APP_MANIFEST_SCHEMA_V1,kp as AUTONOMY_MODES,tu as ApplicationSpecError,gt as ApplicationStartError,wt as BUILTIN_CAPABILITIES,Vr as BUNDLE_CACHE_PREFIX,Sp as CHILD_RUNTIMES_CAPABILITY,Tp as CHILD_RUNTIMES_CAPABILITY_ID,Pp as CHILD_RUNTIMES_CONFIG_SCHEMA,Op as CONNECTOR_KEY_PATTERN,nu as CREDENTIAL_POLICY,ru as DATABASE_PROVIDER_DEFAULTS,su as DATABASE_URL_SCHEMES,Ap as DEFAULT_AUTONOMY,iu as DEFAULT_ENVIRONMENTS,jd as DEFAULT_PGLITE_URL,ou as DEFAULT_PHP_VERSION,au as DEFAULT_PHP_WASM_BASE_URL,Ua as DEFAULT_PYODIDE_INDEX_URL,sl as DEFAULT_REPOSITORY_URL,mo as DEFAULT_RESTART_LIMITS,me as DIST_LIMITS,Q as DOTNET_BUNDLE,cu as DOTNET_COMMAND_PATTERN,ld as DOTNET_ENV,Gf as DOTNET_KIND,lu as DatabaseCoordinationError,te as DistRefused,B as DotnetBundleError,zn as ENVIRONMENT_TIERS,ir as EVENT_NAME_PATTERN,al as FETCH_POLICY,Ge as FRONT_SCRIPT,Kn as HTTP_METHODS,Rp as INTELLIGENCE_CAPABILITY,Np as INTELLIGENCE_CAPABILITY_ID,Cp as INTELLIGENCE_CONFIG_SCHEMA,po as IllegalTransitionError,Jt as InvalidPackageName,fr as JOB_CAPABILITIES,op as JOB_DEFAULT_TIMEOUT_MS,xt as MANIFEST_TARGETS,Rt as MAX_RESPONSE_BYTES,ap as MAX_TIMER_DELAY_MS,du as MOBILE_WEB_PROFILES,uu as NATIVE_ONLY_PACKAGES,fu as NATIVE_TOOLCHAIN_DECLINED,pu as NODE_DECLINED_COMMANDS,hu as NODE_READINESS,xp as OBJECTIVE_PERIODS,cp as ON_TIME_TOLERANCE_MS,za as OPEN_FILE_SYNC_MS,Wn as PATH_ISSUE_DETAIL,Ma as PGLITE_VERSION,$u as PGSQL_REASON,mu as PHP_COMMAND_PATTERN,Wf as PHP_KIND,gu as PHP_WASM_EXTENSIONS,yu as PHP_WASM_RELEASES,bu as PHP_WASM_VERSION,Hf as PIP_RECORD_LIMITS,tn as POSTGRES_EXTENSIONS,oe as PROJECT_MOUNT,ja as PYODIDE_VERSION,wu as PYTHON_COMMAND_PATTERN,Jl as REFERENCE_ROOT,_o as REPORT_MAX_ISSUES,vo as REPORT_MAX_LOG_LINES,$i as RESERVED_INGRESS_PREFIXES,jt as RESOURCE_CAPABILITIES,Pd as RESOURCE_TYPES,Re as RUNTIME_LIBRARY_ROOT,_u as RUNTIME_PROVIDED_PACKAGES,vu as RUST_COMPILE_GATE,Vf as RUST_KIND,Eu as RUST_PROFILE,ue as ResolveError,lp as SCHEDULE_CURSOR_PREFIX,dp as SCHEDULE_LOCK_PREFIX,Ir as SEND_HIGH_WATER_MARK,ku as SERVER_COMMANDS,fo as SERVICE_TRANSITIONS,Ip as SOURCE_USAGE_DEFAULTS,Su as STATE_CAPABILITY,Tu as STATE_CAPABILITY_ID,Pu as STATE_CONFIG_SCHEMA,Ou as STATE_POLICY_DEFAULTS,Au as STATE_STRATEGIES,Ru as SUPPORTED_PHP_VERSIONS,pe as ServiceFailure,zf as ServiceGraphPolicy,to as TIER_ENV_CONVENTIONS,Dp as TOOL_KEY_PATTERN,li as TOOL_LIST_SCHEMA,kt as TRAINING_ARTIFACT_DIR,Kf as TRAINING_SINK_DEFAULTS,Tc as VIRTUAL_TCP_MODULE,ci as WORKFORCE_CAPABILITY,bt as WORKFORCE_CAPABILITY_ID,qp as WORKFORCE_CONFIG_SCHEMA,Qd as WORKSPACE_PATH_DEFAULTS,en as WORKSPACE_PATH_KEYS,Lp as WORLD_PREVIEWS,bo as acceptApplication,Nu as acceptsDotnetService,Cu as acceptsMobileWebService,xu as acceptsNodeService,Iu as acceptsPgliteService,Du as acceptsPhpService,qu as acceptsPythonService,Lu as acceptsRustService,Mu as acceptsValkeyService,La as acceptsWorkersService,up as agentTriggerFire,Mp as allowedTools,Qf as artifactKeyId,ju as assertValidSpec,Yd as bodyChunks,fp as browserScheduleHost,oi as budgetIssues,ai as budgetWideningIssues,Uu as bundleDirOf,cn as bundleFrameworkFor,ho as canTransition,kd as cdnPinsOf,gl as checkDistUrl,_e as checkPackageName,an as checkPhpVersion,Fu as claimDatabase,pp as collectTriggers,Is as compareVersions,fd as compilePlan,Jd as connectionSecretsUnfilled,ni as countWideningIssues,Vp as createCapabilityRegistry,kc as createChannelTransport,Sc as createDialTransport,id as createDotnetBridge,Yf as createDotnetProcessKind,Bu as createDotnetProvider,Vd as createDotnetWorkerProcess,hp as createJobRunner,$p as createJobScheduler,$o as createLifecycle,mp as createManifestScheduler,Gu as createMobileWebProvider,Es as createNodeProvider,wl as createPackageSource,Wu as createPgliteProvider,Jf as createPhpProcessKind,Hu as createPhpProvider,Wd as createPhpWorkerProcess,Xf as createPipRecord,yo as createProviderRegistry,Zf as createPythonProcessKind,Vu as createPythonProvider,Bd as createPythonWorkerProcess,ep as createRustProcessKind,zu as createRustProvider,yd as createTrainingArtifactStore,tp as createTrainingChannel,np as createTrainingSink,Ku as createValkeyProvider,Md as createWorkersProvider,Qu as databaseName,Yu as databaseUrl,Vc as declaredClasses,Ju as defaultPreviewOf,Kc as dependencyOrder,Ha as describeInstall,Xu as describeIssue,Zu as describeManifestIssue,Rd as diagnosticsLevel,Je as diagnosticsSection,Wl as dialSocketClass,Yc as encodePackageName,ps as envName,Id as environmentReport,Vn as environmentsOf,ef as evaluateCondition,dl as expandMinified,tf as expandProperties,nf as expectedPlatform,J as fillTemplate,Dd as filterLogLines,Gs as findProject,rf as frameworkDefines,ze as fromPhpPath,Fd as fromPyodidePath,vl as frontScript,Mn as githubRepository,sf as globMatcher,os as hasMalformedReference,sc as headersOf,of as ingressPathKey,Td as ingressProxiesOf,af as ingressTable,dr as ingressTargetUrl,Hl as installPhpSockets,rc as installPythonExtensions,St as installRequirements,Fl as installRuntimeLibrary,Oc as installVirtualSockets,cf as intendedPreviewOf,lf as interpolateEnv,df as isDotnetCommand,ws as isFinishedTask,ur as isIngressProxyPath,Bl as isLocalAddress,uf as isPhpCommand,Qe as isPlatformPackage,ff as isPreferredSite,pf as isPythonCommand,pr as isResourceType,hf as isRustCommand,jp as isSourceEnabled,$f as isStoppedByUser,fi as isValidTimeZone,gp as jobCommand,yp as jobServiceOf,bp as jobsIssue,Hd as loadDotnetRuntime,mf as loadPhpRuntime,Ud as loadPyodideRuntime,Zc as lockText,qd as logFilterFacets,nn as manifestHasErrors,xs as mapInvocationPaths,Fs as mapPhpInvocationPaths,gf as mayConnectToDatabase,yf as mergeOverrides,bf as mobileWebService,Up as narrowChildPolicy,Xd as narrowHostRelay,wf as nativeOnlyReason,Wp as nextFire,Ps as noWheelReason,Jn as normalizeName,zp as orderByDependencies,pi as orderCapabilities,_f as orderServices,Ga as packagesWithoutWheels,lr as parseCdnPin,tr as parseConstraint,ui as parseCron,Ws as parseDotnetCommand,rr as parseDuration,vf as parseFileBasedProgram,Ad as parseManifest,js as parsePhpCommand,Ef as parseProjectFile,kf as parsePyproject,Cs as parsePythonCommand,Ns as parseRequirement,Sf as parseRequirementsTxt,Tf as parseRustCommand,Pf as parseServerCommand,Lt as parseVersion,Ht as parseWorkersCommand,Of as pgliteDataDir,we as phpLiteral,Pt as phpString,Us as phpSurroundings,Af as phpWasmModuleUrls,qn as pickVersion,ln as planBuild,Ts as planRequirements,er as platformShortfall,Rf as preferredSiteOf,ud as prepareInvocation,Nf as primaryServiceOf,Cf as projectEnvironment,Pc as pythonTcpModule,jr as rankVersions,et as readCapped,Kl as readLaunchProfile,td as readManifest,Zn as readProjectRequirements,Rs as readRequirementFile,Dt as readinessOf,fs as receivesDatabaseCredentials,xd as renderDiagnosticsText,xn as requireArguments,Fp as resolveAutonomy,Jr as resolveBundleBase,cs as resolveEnvironment,G as resolveFrom,el as resolvePackages,Bp as resolveSourceUsage,ls as resolveStatePolicy,Ut as resourceCapability,Qn as resourcePersistent,go as restartDecision,hs as restartPolicyOf,$s as roleOf,tl as rootRequirements,kl as routeRequest,rl as runComposer,pd as runWithRuntime,Xc as runtimePackages,xf as satisfies,wo as sectionLines,bs as serviceEnv,ys as serviceGraph,If as serviceMap,Df as serviceStateOf,Sd as setupCommandOf,Zt as sha256Hex,qf as shellCommandWords,zl as splitArgs,xe as splitCommandLine,Ld as startApplicationRuntime,Lf as startDatabaseHost,Tl as startPhpWebServer,oc as startPythonAppServer,ac as startRequestedAppServer,wp as storageCursors,Od as targetSupports,ro as tierEnv,no as tierMode,Nd as toApplicationSpec,W as toPhpPath,Fe as toPyodidePath,io as toReadinessSpec,Mf as tomlStringArray,jf as tomlTable,si as toolListIssues,ii as toolWideningIssues,Uf as topologyLayout,qr as trackPhpWrites,qr as trackWrappedFsWrites,fl as unpackDist,Jc as unsupportedRepositories,Zr as usableWorkspacePaths,rp as validArtifactPath,Lr as validPackageName,sp as validPipInstall,br as validateManifest,ds as validateSpec,Ii as validateWorkforce,Gn as validateWorkspacePath,ul as versionsOf,Ff as withoutDatabaseCredentials,Ia as workerEntrySource,xi as workforcePolicy,Zd as workspacePathOf,Cn as writeAutoloader};
