import{n as B,j as I,d as H,r as q,P as nc,i as er,p as Vi,m as rc,a as tr,b as sc,e as ic,c as zi,f as Ki,g as oc,h as jr,k as nr,D as ac,l as Qi,o as Yi,R as cc,q as lc,s as dc,t as uc}from"./checkpointCompletion.worker-BO_5PRwx.js";import{u as My,S as Uy,v as qy}from"./checkpointCompletion.worker-BO_5PRwx.js";const Ts=["vector"];function re(e){return e.readiness?e.readiness:e.type==="training"?{kind:"started"}:e.port===void 0?{kind:"exit-zero"}:{kind:"port"}}function fc(e){return e.restartPolicy??(e.type==="training"?"never":"on-failure")}function zt(e){return e.role??"backend"}function Ji(e){const t=e.replace(/\/+$/,"");return t===""?"/":t}function Q$(e){const t=new Map(e.services.flatMap(i=>i.port===void 0?[]:[[i.id,i.port]])),n=(e.ingress?.routes??[]).flatMap(i=>t.has(i.serviceId)&&i.path?.startsWith("/")?[{path:Ji(i.path),serviceId:i.serviceId,port:t.get(i.serviceId)}]:[]).sort((i,o)=>o.path.length-i.path.length),r=e.services.filter(i=>i.type==="application"&&i.role==="frontend"),s=n.find(i=>i.path==="/")?.serviceId??(r.length===1?r[0].id:void 0);return s===void 0?{routes:n}:{routes:n,frontend:s}}const rr={frontend:{databaseCredentials:!1},backend:{databaseCredentials:!0}},pc={postgres:"postgres",redis:"redis",postgresql:"postgres",mysql:"mysql",mongodb:"mongodb"};function pe(e){return e.toUpperCase().replace(/[^A-Z0-9]/g,"_")}function hc(e){const t={};for(const n of e.services)n.type==="application"&&n.port!==void 0&&(t[`${pe(n.id)}_URL`]=`http://localhost:${n.port}`);return t}const Zi={pglite:{name:"postgres",passwordless:!0}},Xi=/\$\{([A-Z0-9_]+)\}/g;function mc(e){return e.replace(Xi,"").includes("${")}function gc(e,t,n=""){return Object.fromEntries(Object.entries(e).map(([r,s])=>[r,s.replace(Xi,(i,o)=>{const c=t[o];if(c===void 0)throw new Error(`Service "${n}": env ${r} references unset \${${o}}`);return c})]))}function eo(e,t){return t.name??Zi[t.provider]?.name??e.id}function to(e,t,n){const r=pc[t.engine.toLowerCase()];if(!r||e.port===void 0)return;if(t.engine==="redis")return n?`redis://${encodeURIComponent(n.user)}:${encodeURIComponent(n.password)}@localhost:${e.port}/0`:void 0;const s=Zi[t.provider]??{},i=encodeURIComponent(n?.user??t.user??"postgres"),o=n?n.password:t.password??(s.passwordless?void 0:"postgres"),c=o===void 0?i:`${i}:${encodeURIComponent(o)}`;return`${r}://${c}@localhost:${e.port}/${encodeURIComponent(eo(e,t))}`}function cn(e){return e.type==="database"?!1:rr[zt(e)].databaseCredentials}function Lr(e,t){return t.type==="database"&&cn(e)&&(e.dependsOn??[]).includes(t.id)}function $c(e){const t=new Set;for(const n of e.services){const r=n.type==="database"&&n.database?to(n,n.database):void 0;r&&t.add(r)}return t}function yc(e,t){const n=$c(t);return Object.fromEntries(Object.entries(e).filter(([r,s])=>!/(^|_)(DATABASE|REDIS)(_HTTP)?_URL$/.test(r)&&!n.has(s)))}function bc(e,t,n={}){const r=e.services.find(o=>o.id===t);if(!r)throw new Error(`No service "${t}" in this application.`);const i={...rr[zt(r)].databaseCredentials?{...e.env}:yc(e.env??{},e),...hc(e)};if(i.BUILDERFORCE_SERVICE=r.id,i.BUILDERFORCE_PROJECT_ID=e.projectId,r.port!==void 0&&(i.PORT=String(r.port)),cn(r)){const o=[],c=[],a=[];for(const l of r.dependsOn??[]){const d=e.services.find(p=>p.id===l&&p.type==="database");if(!d?.database||!Lr(r,d))continue;const u=to(d,d.database,n.databaseCredentials?.(d,r));if(!u)continue;if(d.database.engine==="redis"){i[`${pe(d.id)}_REDIS_URL`]=u,a.push(u);continue}i[`${pe(d.id)}_DATABASE_URL`]=u,o.push(u);const f=n.databaseHttpEndpoint?.(d,r);f&&(i[`${pe(d.id)}_DATABASE_HTTP_URL`]=f.url,c.push(f.url))}o.length===1&&(i.DATABASE_URL=o[0]),c.length===1&&(i.DATABASE_HTTP_URL=c[0]),a.length===1&&(i.REDIS_URL=a[0]);for(const l of r.resourceUses??[])l.type==="queue"&&(i[pe(l.id)+"_QUEUE"]=l.id)}if(n.aiEndpoint&&rr[zt(r)].databaseCredentials){const o=[];for(const c of r.resourceUses??[]){if(c.type!=="ai")continue;const a=n.aiEndpoint(c.id,r);if(!a)continue;const l=a.baseUrl.replace(/\/+$/,"");i[`${pe(c.id)}_AI_BASE_URL`]=l,o.push(l)}o.length===1&&(i.AI_BASE_URL=o[0])}return{...i,...gc(r.env??{},i,r.id)}}const Mr=/^[A-Za-z][A-Za-z0-9_-]*$/;function no(e){switch(e.code){case"missing-project-id":return"The application has no project id.";case"invalid-id":return`Service id "${e.serviceId}" must start with a letter and contain only letters, digits, "_" and "-".`;case"duplicate-service":return`Service id "${e.serviceId}" is used more than once.`;case"env-name-collision":return`Services ${e.serviceIds.join(", ")} would share the environment name ${e.envName}_URL.`;case"missing-runtime":return`Service "${e.serviceId}" names no runtime.`;case"unknown-dependency":return`Service "${e.serviceId}" depends on "${e.dependency}", which is not a service of this application.`;case"dependency-cycle":return`Services depend on each other in a cycle: ${e.cycle.join(" -> ")} -> ${e.cycle[0]}.`;case"invalid-port":return`Service "${e.serviceId}" has port ${e.port}; a port is a whole number from 1 to 65535.`;case"duplicate-port":return`Port ${e.port} is claimed by more than one service: ${e.serviceIds.join(", ")}.`;case"missing-port":return`Service "${e.serviceId}" uses "${e.readiness}" readiness but has no port.`;case"invalid-timeout":return`Service "${e.serviceId}" has readiness timeout ${e.timeoutMs}; a timeout is a positive number of milliseconds.`;case"missing-health-path":return`Service "${e.serviceId}" uses "http" readiness without a path.`;case"missing-command":return`Service "${e.serviceId}" has no command to run.`;case"missing-database":return`Database service "${e.serviceId}" has no database settings (engine, provider, persistent).`;case"training-port":return`Training service "${e.serviceId}" has a port; a training service serves nothing.`;case"ingress-invalid-path":return`Ingress route "${e.path}" must be a path starting with "/".`;case"ingress-duplicate-path":return`Ingress route "${e.path}" is declared more than once.`;case"ingress-unknown-service":return`Ingress route "${e.path}" names "${e.serviceId}", which is not a service of this application.`;case"ingress-missing-port":return`Ingress route "${e.path}" names service "${e.serviceId}", which has no port.`}}class wc extends Error{issues;constructor(t){super(`Invalid application spec:
${t.map(n=>`- ${no(n)}`).join(`
`)}`),this.issues=t,this.name="ApplicationSpecError"}}function ro(e){const t=[];e.projectId?.trim()||t.push({code:"missing-project-id"});const n=new Set,r=new Map,s=new Map;for(const i of e.services){Mr.test(i.id)||t.push({code:"invalid-id",serviceId:i.id}),n.has(i.id)?t.push({code:"duplicate-service",serviceId:i.id}):s.set(pe(i.id),[...s.get(pe(i.id))??[],i.id]),n.add(i.id),i.runtime?.trim()||t.push({code:"missing-runtime",serviceId:i.id}),i.port!==void 0&&(!Number.isInteger(i.port)||i.port<1||i.port>65535?t.push({code:"invalid-port",serviceId:i.id,port:i.port}):r.set(i.port,[...r.get(i.port)??[],i.id]));const o=re(i);(o.kind==="port"||o.kind==="http")&&i.port===void 0&&t.push({code:"missing-port",serviceId:i.id,readiness:o.kind}),o.kind==="http"&&!o.path?.trim()&&t.push({code:"missing-health-path",serviceId:i.id}),o.timeoutMs!==void 0&&!(Number.isFinite(o.timeoutMs)&&o.timeoutMs>0)&&t.push({code:"invalid-timeout",serviceId:i.id,timeoutMs:o.timeoutMs}),i.type!=="database"&&!i.command&&t.push({code:"missing-command",serviceId:i.id}),i.type==="database"&&!i.database&&t.push({code:"missing-database",serviceId:i.id}),i.type==="training"&&i.port!==void 0&&t.push({code:"training-port",serviceId:i.id})}for(const[i,o]of s)o.length>1&&t.push({code:"env-name-collision",envName:i,serviceIds:o});for(const[i,o]of r)o.length>1&&t.push({code:"duplicate-port",port:i,serviceIds:o});for(const i of e.services)for(const o of i.dependsOn??[])n.has(o)||t.push({code:"unknown-dependency",serviceId:i.id,dependency:o});for(const i of kc(e))t.push({code:"dependency-cycle",cycle:i});return t.push(...vc(e)),t}function vc(e){const t=[],n=new Map(e.services.map(s=>[s.id,s])),r=new Set;for(const s of e.ingress?.routes??[]){const i=typeof s.path=="string"?s.path:String(s.path);if(!i.startsWith("/")){t.push({code:"ingress-invalid-path",path:i});continue}const o=Ji(i);r.has(o)&&t.push({code:"ingress-duplicate-path",path:i}),r.add(o);const c=n.get(s.serviceId);c?c.port===void 0&&t.push({code:"ingress-missing-port",path:i,serviceId:s.serviceId}):t.push({code:"ingress-unknown-service",path:i,serviceId:s.serviceId})}return t}function _c(e){const t=ro(e);if(t.length>0)throw new wc(t);return e}function kc(e){const t=new Map(e.services.map(a=>[a.id,a.dependsOn??[]])),n=new Map(e.services.map((a,l)=>[a.id,l])),r=new Set,s=[],i=new Set,o=[],c=a=>{if(r.has(a))return;const l=s.indexOf(a);if(l>=0){const d=s.slice(l),u=d.reduce((h,m,$)=>(n.get(m)??0)<(n.get(d[h])??0)?$:h,0),f=[...d.slice(u),...d.slice(0,u)],p=f.join("\0");i.has(p)||(i.add(p),o.push(f));return}s.push(a);for(const d of t.get(a)??[])t.has(d)&&c(d);s.pop(),r.add(a)};for(const a of e.services)c(a.id);return o}function so(e){_c(e);const t=new Map(e.services.map(i=>[i.id,[...new Set(i.dependsOn??[])]])),n=new Map(e.services.map(i=>[i.id,[]]));for(const[i,o]of t)for(const c of o)n.get(c).push(i);const r=new Map([...t].map(([i,o])=>[i,o.length])),s=[];for(;s.length<e.services.length;){const i=e.services.find(o=>r.get(o.id)===0);r.delete(i.id),s.push(i.id);for(const o of n.get(i.id))r.set(o,r.get(o)-1)}return{startOrder:s,stopOrder:[...s].reverse(),dependenciesOf:i=>t.get(i)??[]}}const Ec={discovered:["preparing","failed"],preparing:["starting","stopping","failed"],starting:["ready","stopping","failed"],ready:["running","stopping","failed"],running:["stopping","stopped","failed"],stopping:["stopped","failed"],stopped:["preparing"],failed:["preparing","stopped"]},yn=new Set(["preparing","starting","ready","running"]);class Sc extends Error{serviceId;from;to;constructor(t,n,r){super(`Service "${t}" cannot go from "${n}" to "${r}".`),this.serviceId=t,this.from=n,this.to=r,this.name="IllegalTransitionError"}}function Tc(e,t){return Ec[e].includes(t)}function xc(e,t){let n="discovered";return{serviceId:e,get state(){return n},transition(r){if(!Tc(n,r))throw new Sc(e,n,r);const s={serviceId:e,from:n,to:r};return n=r,t?.(s),s}}}const $t="workspace",Pc="workspace",ln="platform",Oc="platform",xs=Object.freeze({applicationId:$t,serviceId:Pc}),Ac=Object.freeze({applicationId:ln,serviceId:Oc});function Cc(e){return e!==void 0&&e!==$t&&e!==ln}function rt(e,t){return e.applicationId===t.applicationId&&e.serviceId===t.serviceId}const Lt=Object.freeze({allow:!0});function xe(e){return{allow:!1,reason:e}}const Rc=new Set([ln,$t]);class Y${applications=new Map;register(t,n){if(Rc.has(t))throw new Error(`"${t}" is reserved and cannot name an application.`);if(this.applications.has(t))throw new Error(`Application "${t}" is already registered.`);so(n);const r=new Map(n.services.map(s=>[s.id,new Set(s.dependsOn??[])]));return this.applications.set(t,r),()=>{this.applications.get(t)===r&&this.applications.delete(t)}}has(t){return this.applications.has(t)}decide(t,n){return t.applicationId===ln||t.applicationId===$t||rt(t,n)?Lt:t.applicationId!==n.applicationId?xe("port.not_owner"):this.declares(t,n.serviceId)?Lt:xe("port.edge_not_declared")}declares(t,n){return this.applications.get(t.applicationId)?.get(t.serviceId)?.has(n)??!1}}const Ic={maxRestarts:5,backoffMs:250,maxBackoffMs:5e3};function Nc(e,t,n,r,s={}){const{maxRestarts:i,backoffMs:o,maxBackoffMs:c}={...Ic,...s};return t==="exit-zero"&&n===0?{restart:!1,reason:"completed"}:e==="always"||e==="on-failure"&&n!==0?r>=i?{restart:!1,reason:"limit"}:{restart:!0,delayMs:Math.min(c,o*2**r)}:{restart:!1,reason:"policy"}}function Dc(e){const t=new Map(e.map(n=>[n.id,n]));return{providers:[...t.values()],resolve(n){const r=t.get(n.runtime);if(!r){const i=[...t.keys()].join(", ")||"none";return{ok:!1,reason:`No runtime provider for "${n.runtime}" (available: ${i}).`}}const s=r.accepts(n);return s.ok?{ok:!0,provider:r}:{ok:!1,reason:s.reason}}}}function jc(e,t){const n=[];for(const r of e){const s=t.resolve(r);s.ok||n.push({serviceId:r.id,reason:s.reason})}return n.length===0?{ok:!0}:{ok:!1,declined:n}}class z extends Error{incomplete;constructor(t,n=!1){super(t),this.incomplete=n}}const Lc=["2>&1",">&2","2>>","<<-","&&","||",";;",">>","<<","2>","&>","|","&",";",">","<","(",")",`
`],Mc=/^[?$#@*!0-9]/,Uc=/[;|&<>()]/;function Ps(e,t){let n=1;for(let r=t;r<e.length;r++){const s=e[r];if(s==="\\")r++;else if(s==="'")r=e.indexOf("'",r+1)<0?e.length:e.indexOf("'",r+1);else if(s==='"')for(r++;r<e.length&&e[r]!=='"';r++)e[r]==="\\"&&r++;else if(s==="(")n++;else if(s===")"&&--n===0)return r}throw new z("unexpected end of input: missing )",!0)}function sr(e,t,n){const r=e[t+1];if(r==="("){const i=Ps(e,t+2);return e[t+2]==="("&&Ps(e,t+3)===i-1?[{kind:"arith",expression:Os(e.slice(t+3,i-1),n),quoted:n},i+1]:[{kind:"cmd",source:e.slice(t+2,i),quoted:n},i+1]}if(r==="{"){const i=e.indexOf("}",t+2);if(i<0)throw new z("unexpected end of input: missing }",!0);const o=e.slice(t+2,i),c=/^([A-Za-z_][\w]*|[?$#@*!0-9])(?:(:-|-|:=|:\+)(.*))?$/s.exec(o);if(!c)throw new z(`bad substitution: \${${o}}`);const a={kind:"var",name:c[1],quoted:n};return c[2]&&(a.op=c[2],a.arg=Os(c[3]??"",n)),[a,i+1]}if(r&&Mc.test(r))return[{kind:"var",name:r,quoted:n},t+2];const s=/^[A-Za-z_]\w*/.exec(e.slice(t+1));return s?[{kind:"var",name:s[0],quoted:n},t+1+s[0].length]:[{kind:"text",value:"$",quoted:n},t+1]}function Os(e,t){const n=io(e,!0),r=[];for(const s of n)s.type==="word"&&r.push(...s.word.map(i=>i.kind==="tilde"?i:{...i,quoted:t||"quoted"in i&&i.quoted}));return r}function qc(e){const t=[];let n="";const r=()=>{n&&t.push({kind:"text",value:n,quoted:!0}),n=""};for(let s=0;s<e.length;){const i=e[s];if(i==="\\"&&/[$`\\\n]/.test(e[s+1]??""))e[s+1]!==`
`&&(n+=e[s+1]),s+=2;else if(i==="$"){r();const[o,c]=sr(e,s,!0);t.push(o),s=c}else if(i==="`"){r();const o=e.indexOf("`",s+1);if(o<0)throw new z("unterminated ` in here-document");t.push({kind:"cmd",source:e.slice(s+1,o),quoted:!0}),s=o+1}else n+=i,s++}return r(),t.length?t:[{kind:"text",value:"",quoted:!0}]}function Bc(e,t,n){for(const r of n){const s=[];for(;;){if(t>=e.length)throw new z(`unexpected end of input: here-document delimited by ${r.delimiter}`,!0);const o=e.indexOf(`
`,t);let c=e.slice(t,o<0?e.length:o).replace(/\r$/,"");if(t=o<0?e.length:o+1,r.strip&&(c=c.replace(/^\t+/,"")),c===r.delimiter)break;if(o<0)throw new z(`unexpected end of input: here-document delimited by ${r.delimiter}`,!0);s.push(c)}const i=s.map(o=>o+`
`).join("");r.token.body=r.quoted?[{kind:"text",value:i,quoted:!0}]:qc(i)}return n.length=0,t}function io(e,t=!1){const n=[],r=[];let s=0;for(;s<e.length;){const i=e[s];if(i===" "||i==="	"||i==="\r"){s++;continue}if(i==="\\"&&e[s+1]===`
`){s+=2;continue}if(i==="#"){for(;s<e.length&&e[s]!==`
`;)s++;continue}if(!t){const d=Lc.find(u=>e.startsWith(u,s));if(d){if(n.push({type:"op",op:d}),s+=d.length,d===`
`&&r.length&&(s=Bc(e,s,r)),d==="<<"||d==="<<-"){for(;e[s]===" "||e[s]==="	";)s++;const u=s;for(;s<e.length&&!/[\s;|&<>()]/.test(e[s]);)s++;const f=e.slice(u,s);if(!f)throw new z("syntax error: here-document needs a delimiter");const p={type:"heredoc"};n.push(p),r.push({token:p,delimiter:f.replace(/["'\\]/g,""),strip:d==="<<-",quoted:/["'\\]/.test(f)})}continue}}const o=[],c=s;let a="";const l=()=>{a&&o.push({kind:"text",value:a,quoted:!1}),a=""};for(e[s]==="~"&&(s+1>=e.length||/[\s/;|&<>()]/.test(e[s+1]))&&(o.push({kind:"tilde"}),s++);s<e.length;){const d=e[s];if(/[\s]/.test(d)&&!t||!t&&Uc.test(d))break;if(d==="\\")a+=e[s+1]??"",s+=2;else if(d==="'"){const u=e.indexOf("'",s+1);if(u<0)throw new z("unexpected end of input: unterminated quote",!0);l(),o.push({kind:"text",value:e.slice(s+1,u),quoted:!0}),s=u+1}else if(d==='"'){l(),s++;let u="";const f=()=>{u&&o.push({kind:"text",value:u,quoted:!0}),u=""};let p=!1;for(;s<e.length;){const h=e[s];if(h==='"'){p=!0,s++;break}if(h==="\\"&&/["\\$`\n]/.test(e[s+1]??""))u+=e[s+1],s+=2;else if(h==="$"){f();const[m,$]=sr(e,s,!0);o.push(m),s=$}else if(h==="`"){f();const m=e.indexOf("`",s+1);if(m<0)throw new z("unexpected end of input: unterminated `",!0);o.push({kind:"cmd",source:e.slice(s+1,m),quoted:!0}),s=m+1}else u+=h,s++}if(!p)throw new z("unexpected end of input: unterminated quote",!0);f(),(!o.length||o[o.length-1].kind!=="text")&&o.push({kind:"text",value:"",quoted:!0})}else if(d==="$"){l();const[u,f]=sr(e,s,!1);o.push(u),s=f}else if(d==="`"){l();const u=e.indexOf("`",s+1);if(u<0)throw new z("unexpected end of input: unterminated `",!0);o.push({kind:"cmd",source:e.slice(s+1,u),quoted:!1}),s=u+1}else a+=d,s++}l(),n.push({type:"word",word:o,raw:e.slice(c,s)})}if(r.length)throw new z(`unexpected end of input: here-document delimited by ${r[0].delimiter}`,!0);return n}const Fc=/^[A-Za-z_]\w*=/,Wc=/[A-Za-z0-9._/:,@+-]/,Gc=/^\[[0-9A-Fa-f.]*:[0-9A-Fa-f:.%\w]*\]/,Hc=new Set([">",">>","<","2>","2>>","&>"]),Vc=new Set(["2>&1",">&2","<<","<<-"]);function zc(e){const t={glob:!1,strayBackslash:!1},n=e.includes("://");for(let r=0;r<e.length;r++){const s=e[r];if(s==="'"){const i=e.indexOf("'",r+1);r=i<0?e.length:i}else if(s==='"')for(r++;r<e.length&&e[r]!=='"';r++)e[r]==="\\"&&r++;else if(s==="\\")Wc.test(e[r+1]??"")&&(t.strayBackslash=!0),r++;else if(!n&&(s==="*"||s==="?"))t.glob=!0;else if(!n&&s==="["){const i=Gc.exec(e.slice(r));i?r+=i[0].length-1:t.glob=!0}}return t}function oo(e){let t="";for(const n of e){if(n.kind!=="text")return;t+=n.value}return t}const ao=e=>e[0]?.kind==="text"&&!e[0].quoted&&Fc.test(e[0].value);function co(e){try{return io(e.trim())}catch(t){if(t instanceof z)return t;throw t}}function yt(e){const t=co(e);if(t instanceof z)return{kind:"invalid",reason:t.message};if(t.length===0)return{kind:"invalid",reason:"empty command"};const n=[];let r=!1,s=!1;for(const i of t){if(i.type!=="word"){r=!0;continue}const o=zc(i.raw);s||=o.strayBackslash;const c=oo(i.word);c===void 0||o.glob||n.length===0&&ao(i.word)?r=!0:n.push(c)}return r?{kind:"shell",line:e.trim(),strayBackslash:s}:{kind:"argv",argv:n,strayBackslash:s}}function lo(e){const t=co(e);if(t instanceof z)return[];const n=[],r=c=>{for(const a of c)a.kind==="cmd"?n.push(...lo(a.source)):a.kind==="var"&&a.arg?r(a.arg):a.kind==="arith"&&r(a.expression)};let s=[],i=!1;const o=()=>{s.length>0&&n.push(s),s=[]};for(const c of t){if(c.type==="heredoc"){c.body&&r(c.body);continue}if(c.type==="op"){Hc.has(c.op)?i=!0:Vc.has(c.op)||(i=!1,o());continue}if(r(c.word),i){i=!1;continue}s.length===0&&ao(c.word)||s.push(oo(c.word)??c.raw)}return o(),n}const kt={file:()=>!1,dir:()=>!1,explicitDir:()=>!1,names:()=>[],read:()=>{},version:()=>{},mtime:()=>{},files:()=>[],order:()=>[],explicitDirs:()=>[],replace:()=>{},remove:()=>{},removeExplicit:()=>{},pending:0,retained:!1},bn=1,wn=2,Kc=65536;class Qc{pack;versionBase;mountedAt;taken=new Map;removedDirs=new Set;decoded=new Map;memo=new Map;constructor(t,n,r){this.pack=t,this.versionBase=n,this.mountedAt=r,t.pending===0&&t.release()}get pending(){return this.pack.pending}get retained(){return this.pack.retained}file(t){return this.liveIndex(t)>=0}dir(t){const{fileCount:n}=this.pack;if(this.search(n,this.total,t)>=0)return!0;const r=t==="/"?"/":t+"/";return this.hasBelow(0,n,r)||this.hasBelow(n,this.total,r)}explicitDir(t){const n=this.search(this.pack.fileCount,this.total,t);return n>=0&&!this.removedDirs.has(n)}names(t){const n=t==="/"?"/":t+"/",r=new Set;return this.collect(this.pack.fileCount,this.total,n,r),this.collect(0,this.pack.fileCount,n,r),[...r]}read(t){const n=this.liveIndex(t);if(n<0)return;let r=this.decoded.get(n);return r===void 0&&(r=this.pack.read(n),this.decoded.set(n,r),this.pack.settle()),r}version(t){const n=this.liveIndex(t);return n<0?void 0:this.versionBase+n+1}mtime(t){return this.liveIndex(t)<0?void 0:this.mountedAt}files(){const t=this.pack.allPaths(),n=[];for(let r=0;r<this.pack.fileCount;r++)this.taken.has(r)||n.push(t[r]);return n}order(){const t=this.pack.allPaths(),n=[];for(let r=0;r<this.pack.fileCount;r++)this.taken.get(r)!==wn&&n.push(t[r]);return n}explicitDirs(){const t=this.pack.allPaths(),n=[];for(let r=this.pack.fileCount;r<this.total;r++)this.removedDirs.has(r)||n.push(t[r]);return n}replace(t){this.take(t,bn)}remove(t){this.take(t,wn)}removeExplicit(t){const n=this.search(this.pack.fileCount,this.total,t);n>=0&&this.removedDirs.add(n)}get total(){return this.pack.fileCount+this.pack.dirCount}take(t,n){const r=this.indexOf(t);if(r<0)return;const s=this.taken.get(r);s===wn||s===bn&&n===bn||(this.taken.set(r,n),s===void 0&&(this.decoded.delete(r)||this.pack.settle()))}indexOf(t){const n=this.memo.get(t);if(n!==void 0)return n;const r=this.search(0,this.pack.fileCount,t);return this.memo.size>=Kc&&(this.memo=new Map),this.memo.set(t,r),r}liveIndex(t){const n=this.indexOf(t);return n>=0&&!this.taken.has(n)?n:-1}search(t,n,r){const s=this.lowerBound(t,n,r);return s<n&&this.pack.path(s)===r?s:-1}lowerBound(t,n,r){let s=t,i=n;for(;s<i;){const o=s+i>>>1;this.pack.path(o)<r?s=o+1:i=o}return s}endOfRun(t,n,r){let s=t,i=n;for(;s<i;){const o=s+i>>>1;this.pack.path(o).startsWith(r)?s=o+1:i=o}return s}hasBelow(t,n,r){const s=this.lowerBound(t,n,r);return s<n&&this.pack.path(s).startsWith(r)}collect(t,n,r,s){let i=this.lowerBound(t,n,r);for(;i<n;){const o=this.pack.path(i);if(!o.startsWith(r))return;const c=o.indexOf("/",r.length);c<0?(s.add(o.slice(r.length)),i++):(s.add(o.slice(r.length,c)),i=this.endOfRun(i,n,o.slice(0,c+1)))}}}class Yc{files;children;explicit;layer=kt;materialised=new Set;constructor(t,n,r){this.files=t,this.children=n,this.explicit=r}mount(t,n){if(this.layer===kt&&this.files.size===0&&this.explicit.size===0&&this.children.size===1&&this.children.get("/").size===0)return this.layer=new Qc(t,n,Date.now()),this.children.set("/",new Set(this.layer.names("/"))),this.materialised.add("/"),t.fileCount}stats(){let t=this.layer.pending;for(const n of this.files.values())typeof n=="function"&&t++;return{pendingLazy:t,packRetained:this.layer.retained}}hasFile=t=>this.files.has(t)||this.layer.file(t);hasDir=t=>this.children.has(t)||!this.materialised.has(t)&&this.layer.dir(t);isExplicit=t=>this.explicit.has(t)||this.layer.explicitDir(t);markExplicit(t){this.isExplicit(t)||this.explicit.add(t)}dropExplicit(t){this.explicit.delete(t),this.layer.removeExplicit(t)}entriesOf=t=>{const n=this.children.get(t);if(n||this.materialised.has(t)||!this.layer.dir(t))return n;const r=new Set(this.layer.names(t));return this.children.set(t,r),this.materialised.add(t),r};gone(t){this.layer!==kt&&this.materialised.add(t)}names(t){return this.materialised.has(t)?[]:this.layer.names(t)}retire(t,n){const r=this.files.get(t);typeof r=="function"&&r.drop?.(),n==="remove"?this.layer.remove(t):this.layer.replace(t)}read(t){return this.layer.read(t)}version(t){return this.layer.version(t)}mtime(t){return this.layer.mtime(t)}mountedFiles(){return this.layer.files()}orderedFiles(){if(this.layer===kt)return[...this.files.keys()];const t=this.layer.order(),n=new Set(t);return[...t,...[...this.files.keys()].filter(r=>!n.has(r))]}orderedExplicit(){return[...this.layer.explicitDirs(),...this.explicit]}}function Jc(e,t){for(let n=H(t);n!=="/";n=H(n))if(e.hasFile(n))throw new Error(`ENOTDIR: not a directory, '${n}'`)}const Zc=new TextDecoder;class uo{files=new Map;versions=new Map;mtimes=new Map;children=new Map([["/",new Set]]);explicit=new Set;base=new Yc(this.files,this.children,this.explicit);listeners=new Map;queued=[];dispatching=!1;clock=0;content=t=>{const n=this.files.get(t);if(n===void 0)return this.base.read(t);if(typeof n!="function")return n;const r=n();return this.files.set(t,r),r};writeFile(t,n){const r=B(t);if(r==="/"||this.base.hasDir(r))throw new Error(`EISDIR: illegal operation on a directory, open '${r}'`);const s=!this.base.hasFile(r);this.files.has(r)||this.link(r),this.base.retire(r,"replace"),this.files.set(r,n),this.versions.set(r,++this.clock),this.mtimes.set(r,Date.now()),this.emit({type:"write",path:r,created:s})}readFile(t){return this.content(B(t))}readText(t){const n=this.readFile(t);if(n!==void 0)return typeof n=="string"?n:Zc.decode(n)}isFile(t){return this.base.hasFile(B(t))}isDirectory(t){return this.base.hasDir(B(t))}exists(t){return this.isFile(t)||this.isDirectory(t)}mkdir(t){const n=B(t);if(this.base.hasFile(n))throw new Error(`EEXIST: file already exists, mkdir '${n}'`);if(n==="/")return;const r=this.base.hasDir(n),s=r&&!this.base.isExplicit(n);if(this.ensureDir(n),this.base.markExplicit(n),r){s&&this.emit({type:"mkdir",path:n,promoted:!0},!0);return}this.emit({type:"mkdir",path:n})}seed(t,n=[]){for(const s of n){const i=B(s);if(i!=="/"){if(this.base.hasFile(i))throw new Error(`EEXIST: file already exists, mkdir '${i}'`);this.ensureDir(i),this.base.markExplicit(i)}}const r=Date.now();for(const[s,i]of t){const o=B(s);if(o==="/"||this.base.hasDir(o))throw new Error(`EISDIR: illegal operation on a directory, open '${o}'`);this.files.has(o)||this.link(o),this.base.retire(o,"replace"),this.files.set(o,i),this.versions.set(o,++this.clock),this.mtimes.set(o,r)}}mountPack(t){const n=this.base.mount(t,this.clock);if(n!==void 0)this.clock+=n;else{const{files:r,dirs:s}=t.unpack();this.seed(r,s)}}mountStats(){return this.base.stats()}readdir(t){const n=B(t);return[...this.children.get(n)??this.base.names(n)].sort()}entries(t){const n=B(t);return this.readdir(n).map(r=>({name:r,kind:this.base.hasDir(I(n,r))?"directory":"file"}))}rename(t,n){const r=B(t),s=B(n);if(r===s)return;if(!this.exists(r))throw new Error(`ENOENT: no such file or directory, rename '${r}' -> '${s}'`);if(this.exists(s))throw new Error(`EEXIST: file already exists, rename '${r}' -> '${s}'`);if(s.startsWith(r+"/"))throw new Error(`EINVAL: cannot move '${r}' into itself`);if(Jc(this.base,s),this.base.hasFile(r)){const a=this.content(r);this.removeFile(r),this.writeFile(s,a);return}const i=r+"/",o=this.base.orderedFiles().filter(a=>a.startsWith(i)).map(a=>[a,this.content(a)]),c=this.base.orderedExplicit().filter(a=>a===r||a.startsWith(i));this.rm(r),this.mkdir(s);for(const a of c)this.mkdir(s+a.slice(r.length));for(const[a,l]of o)this.writeFile(s+a.slice(r.length),l)}list(){return[...this.base.mountedFiles(),...this.files.keys()].sort()}explicitDirectories(){return this.base.orderedExplicit().sort()}rm(t){const n=B(t);if(this.base.hasFile(n)){this.removeFile(n);return}const r=this.base.entriesOf(n);if(!r)return;for(const i of[...r])this.rm(n==="/"?"/"+i:`${n}/${i}`);if(n==="/")return;const s=this.base.isExplicit(n);s&&this.base.dropExplicit(n),this.children.has(n)&&this.unlinkDir(n),s&&this.emit({type:"remove",path:n})}version(t){const n=B(t);return this.versions.get(n)??this.base.version(n)}mtime(t){const n=B(t);return this.mtimes.get(n)??this.base.mtime(n)}writeTree(t,n="/"){for(const[r,s]of Object.entries(t)){const i=I(n,r);typeof s=="string"||s instanceof Uint8Array?this.writeFile(i,s):(this.mkdir(i),this.writeTree(s,i))}}toFlat(){const t={};for(const n of this.base.orderedFiles())t[n.slice(1)]=this.content(n);return t}watch(t,n={}){const r=n.under===void 0?void 0:B(n.under),s=r===void 0||r==="/"?t:i=>(i.path===r||i.path.startsWith(r+"/"))&&t(i);return this.listeners.set(s,!!n.promotions),()=>this.listeners.delete(s)}removeFile(t){this.base.retire(t,"remove"),this.files.delete(t),this.versions.delete(t),this.mtimes.delete(t),this.unlink(t),this.emit({type:"remove",path:t})}link(t){const n=H(t);this.ensureDir(n),this.children.get(n).add(t.slice(t.lastIndexOf("/")+1))}ensureDir(t){if(!this.base.entriesOf(t)){if(this.base.hasFile(t))throw new Error(`ENOTDIR: not a directory, '${t}'`);this.link(t),this.children.set(t,new Set)}}unlink(t){const n=H(t),r=this.base.entriesOf(n);r&&(r.delete(t.slice(t.lastIndexOf("/")+1)),r.size===0&&n!=="/"&&!this.base.isExplicit(n)&&this.unlinkDir(n))}unlinkDir(t){this.children.delete(t),this.base.gone(t),this.unlink(t)}emit(t,n=!1){if(this.queued.push([t,n]),!this.dispatching){this.dispatching=!0;try{for(let r=this.queued.shift();r;r=this.queued.shift()){const[s,i]=r;for(const[o,c]of this.listeners)(c||!i)&&o(s)}}finally{this.dispatching=!1,this.queued.length=0}}}}function fo(e,t){for(const n of t)n.op==="write"?e.writeFile(n.path,n.content):n.op==="mkdir"?e.mkdir(n.path):e.rm(n.path)}const Xc=1263552066,el=1,vn=8,tl=1,nl=2,rl=new TextDecoder("utf-8",{ignoreBOM:!0});function _n(e){let t="";for(let n=0;n<e.length;n+=8192)t+=String.fromCharCode.apply(null,e.subarray(n,n+8192));return t}class sl{seq;fileCount;dirCount;lengths;units;starts;contents;waiting;constructor(t){const n=new Uint32Array(t,0,vn);if(n[0]!==Xc||n[1]!==el)throw new Error("Not a file-system pack (or a pack from another runtime version).");this.seq=n[2]+n[3]*2**32,this.fileCount=n[4],this.dirCount=n[5];const r=n[6],s=this.fileCount+this.dirCount;this.lengths=new Uint32Array(t,vn*4,s);const i=(vn+s)*4;this.units=new Uint16Array(t,i+this.fileCount*12,r),this.contents={buffer:t,table:new Uint32Array(t,i,this.fileCount*3),offset:n[7]},this.waiting=this.fileCount}get retained(){return this.contents!==void 0}get pending(){return this.waiting}path(t){const n=this.starts??=this.buildStarts();return _n(this.units.subarray(n[t],n[t+1]))}allPaths(){const t=this.fileCount+this.dirCount,n=_n(this.units),r=new Array(t);let s=0;for(let i=0;i<t;i++){const o=s+this.lengths[i];r[i]=n.slice(s,o),s=o}return r}read(t){const n=this.contents;if(!n)throw new Error("This pack was released: every file in it was already read, replaced or removed.");const r=n.table[t*3],s=n.offset+n.table[t*3+1],i=n.table[t*3+2];return r===tl?new Uint8Array(n.buffer.slice(s,s+i)):r===nl?_n(new Uint16Array(n.buffer.slice(s,s+i))):rl.decode(new Uint8Array(n.buffer,s,i))}settle(){this.waiting>0&&--this.waiting===0&&this.release()}release(){this.contents&&(this.lengths=this.lengths.slice(),this.units=this.units.slice(),this.contents=void 0)}unpack(){const t=this.allPaths(),n=new Array(this.fileCount);for(let r=0;r<this.fileCount;r++)n[r]=[t[r],il(this,r)];return{seq:this.seq,files:n,dirs:t.slice(this.fileCount),reader:this}}buildStarts(){const t=this.fileCount+this.dirCount,n=new Uint32Array(t+1);for(let r=0;r<t;r++)n[r+1]=n[r]+this.lengths[r];return n}}function il(e,t){let n=!1;const r=()=>{n||(n=!0,e.settle())};return Object.assign(()=>{const i=e.read(t);return r(),i},{drop:r})}function As(e,t){e.mountPack(new sl(t.pack)),fo(e,t.ops)}function Cs(e,t){const n=B(t),r=B(e);return r==="/"?n:n==="/"?r:r+n}var J=Uint8Array,Ue=Uint16Array,ol=Int32Array,po=new J([0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0,0,0,0]),ho=new J([0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13,0,0]),al=new J([16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]),mo=function(e,t){for(var n=new Ue(31),r=0;r<31;++r)n[r]=t+=1<<e[r-1];for(var s=new ol(n[30]),r=1;r<30;++r)for(var i=n[r];i<n[r+1];++i)s[i]=i-n[r]<<5|r;return{b:n,r:s}},go=mo(po,2),$o=go.b,cl=go.r;$o[28]=258,cl[258]=28;var ll=mo(ho,0),dl=ll.b,ir=new Ue(32768);for(var W=0;W<32768;++W){var be=(W&43690)>>1|(W&21845)<<1;be=(be&52428)>>2|(be&13107)<<2,be=(be&61680)>>4|(be&3855)<<4,ir[W]=((be&65280)>>8|(be&255)<<8)>>1}var ct=(function(e,t,n){for(var r=e.length,s=0,i=new Ue(t);s<r;++s)e[s]&&++i[e[s]-1];var o=new Ue(t);for(s=1;s<t;++s)o[s]=o[s-1]+i[s-1]<<1;var c;if(n){c=new Ue(1<<t);var a=15-t;for(s=0;s<r;++s)if(e[s])for(var l=s<<4|e[s],d=t-e[s],u=o[e[s]-1]++<<d,f=u|(1<<d)-1;u<=f;++u)c[ir[u]>>a]=l}else for(c=new Ue(r),s=0;s<r;++s)e[s]&&(c[s]=ir[o[e[s]-1]++]>>15-e[s]);return c}),bt=new J(288);for(var W=0;W<144;++W)bt[W]=8;for(var W=144;W<256;++W)bt[W]=9;for(var W=256;W<280;++W)bt[W]=7;for(var W=280;W<288;++W)bt[W]=8;var yo=new J(32);for(var W=0;W<32;++W)yo[W]=5;var ul=ct(bt,9,1),fl=ct(yo,5,1),kn=function(e){for(var t=e[0],n=1;n<e.length;++n)e[n]>t&&(t=e[n]);return t},ee=function(e,t,n){var r=t/8|0;return(e[r]|e[r+1]<<8)>>(t&7)&n},En=function(e,t){var n=t/8|0;return(e[n]|e[n+1]<<8|e[n+2]<<16)>>(t&7)},pl=function(e){return(e+7)/8|0},Ur=function(e,t,n){return(t==null||t<0)&&(t=0),(n==null||n>e.length)&&(n=e.length),new J(e.subarray(t,n))},hl=["unexpected EOF","invalid block type","invalid length/literal","invalid distance","stream finished","no stream handler",,"no callback","invalid UTF-8 data","extra field too long","date not in range 1980-2099","filename too long","stream finishing","invalid zip data"],Q=function(e,t,n){var r=new Error(t||hl[e]);if(r.code=e,Error.captureStackTrace&&Error.captureStackTrace(r,Q),!n)throw r;return r},ml=function(e,t,n,r){var s=e.length,i=r?r.length:0;if(!s||t.f&&!t.l)return n||new J(0);var o=!n,c=o||t.i!=2,a=t.i;o&&(n=new J(s*3));var l=function(ks){var Es=n.length;if(ks>Es){var Ss=new J(Math.max(Es*2,ks));Ss.set(n),n=Ss}},d=t.f||0,u=t.p||0,f=t.b||0,p=t.l,h=t.d,m=t.m,$=t.n,g=s*8;do{if(!p){d=ee(e,u,1);var y=ee(e,u+1,3);if(u+=3,y)if(y==1)p=ul,h=fl,m=9,$=5;else if(y==2){var T=ee(e,u,31)+257,L=ee(e,u+10,15)+4,A=T+ee(e,u+5,31)+1;u+=14;for(var E=new J(A),R=new J(19),k=0;k<L;++k)R[al[k]]=ee(e,u+k*3,7);u+=L*3;for(var C=kn(R),F=(1<<C)-1,x=ct(R,C,1),k=0;k<A;){var w=x[ee(e,u,F)];u+=w&15;var v=w>>4;if(v<16)E[k++]=v;else{var P=0,O=0;for(v==16?(O=3+ee(e,u,3),u+=2,P=E[k-1]):v==17?(O=3+ee(e,u,7),u+=3):v==18&&(O=11+ee(e,u,127),u+=7);O--;)E[k++]=P}}var U=E.subarray(0,T),M=E.subarray(T);m=kn(U),$=kn(M),p=ct(U,m,1),h=ct(M,$,1)}else Q(1);else{var v=pl(u)+4,b=e[v-4]|e[v-3]<<8,S=v+b;if(S>s){a&&Q(0);break}c&&l(f+b),n.set(e.subarray(v,S),f),t.b=f+=b,t.p=u=S*8,t.f=d;continue}if(u>g){a&&Q(0);break}}c&&l(f+131072);for(var Z=(1<<m)-1,ec=(1<<$)-1,mn=u;;mn=u){var P=p[En(e,u)&Z],De=P>>4;if(u+=P&15,u>g){a&&Q(0);break}if(P||Q(2),De<256)n[f++]=De;else if(De==256){mn=u,p=null;break}else{var ws=De-254;if(De>264){var k=De-257,Ye=po[k];ws=ee(e,u,(1<<Ye)-1)+$o[k],u+=Ye}var gn=h[En(e,u)&ec],$n=gn>>4;gn||Q(3),u+=gn&15;var M=dl[$n];if($n>3){var Ye=ho[$n];M+=En(e,u)&(1<<Ye)-1,u+=Ye}if(u>g){a&&Q(0);break}c&&l(f+131072);var vs=f+ws;if(f<M){var _s=i-M,tc=Math.min(M,vs);for(_s+f<0&&Q(3);f<tc;++f)n[f]=r[_s+f]}for(;f<vs;++f)n[f]=n[f-M]}}t.l=p,t.p=mn,t.b=f,t.f=d,p&&(d=1,t.m=m,t.d=h,t.n=$)}while(!d);return f!=n.length&&o?Ur(n,0,f):n.subarray(0,f)},gl=new J(0),le=function(e,t){return e[t]|e[t+1]<<8},X=function(e,t){return(e[t]|e[t+1]<<8|e[t+2]<<16|e[t+3]<<24)>>>0},Sn=function(e,t){return X(e,t)+X(e,t+4)*4294967296};function $l(e,t){return ml(e,{i:2},t&&t.out,t&&t.dictionary)}var or=typeof TextDecoder<"u"&&new TextDecoder,yl=0;try{or.decode(gl,{stream:!0}),yl=1}catch{}var bl=function(e){for(var t="",n=0;;){var r=e[n++],s=(r>127)+(r>223)+(r>239);if(n+s>e.length)return{s:t,r:Ur(e,n-1)};s?s==3?(r=((r&15)<<18|(e[n++]&63)<<12|(e[n++]&63)<<6|e[n++]&63)-65536,t+=String.fromCharCode(55296|r>>10,56320|r&1023)):s&1?t+=String.fromCharCode((r&31)<<6|e[n++]&63):t+=String.fromCharCode((r&15)<<12|(e[n++]&63)<<6|e[n++]&63):t+=String.fromCharCode(r)}};function wl(e,t){if(t){for(var n="",r=0;r<e.length;r+=16384)n+=String.fromCharCode.apply(null,e.subarray(r,r+16384));return n}else{if(or)return or.decode(e);var s=bl(e),i=s.s,n=s.r;return n.length&&Q(8),i}}var vl=function(e,t){return t+30+le(e,t+26)+le(e,t+28)},_l=function(e,t,n){var r=le(e,t+28),s=le(e,t+30),i=wl(e.subarray(t+46,t+46+r),!(le(e,t+8)&2048)),o=t+46+r,c=kl(e,o,s,n,X(e,t+20),X(e,t+24),X(e,t+42)),a=c[0],l=c[1],d=c[2];return[le(e,t+10),a,l,i,o+s+le(e,t+32),d]},kl=function(e,t,n,r,s,i,o){var c=s==4294967295,a=i==4294967295,l=o==4294967295,d=t+n,u=c+a+l;if(r&&u){for(;t+4<d;t+=4+le(e,t+2))if(le(e,t)==1)return[c?Sn(e,t+4+8*a):s,a?Sn(e,t+4):i,l?Sn(e,t+4+8*(a+c)):o,1];r<2&&Q(13)}return[s,i,o,0]};function El(e,t){for(var n={},r=e.length-22;X(e,r)!=101010256;--r)(!r||e.length-r>65558)&&Q(13);var s=le(e,r+8);if(!s)return{};var i=X(e,r+16),o=X(e,r-20)==117853008;if(o){var c=X(e,r-12);o=X(e,c)==101075792,o&&(s=X(e,c+32),i=X(e,c+48))}for(var a=t&&t.filter,l=0;l<s;++l){var d=_l(e,i,o),u=d[0],f=d[1],p=d[2],h=d[3],m=d[4],$=d[5],g=vl(e,$);i=m,(!a||a({name:h,size:f,originalSize:p,compression:u}))&&(u?u==8?n[h]=$l(e.subarray(g,g+f),{out:new J(p)}):Q(14,"unknown compression type "+u):n[h]=Ur(e,g,g+f))}return n}new TextEncoder;const Sl=new TextDecoder("utf-8",{fatal:!0}),Tl={maxEntries:25e4,maxEntryBytes:256*1024*1024,maxTotalBytes:1024*1024*1024};class Mt extends Error{limit;value;max;entry;code="EZIPLIMIT";constructor(t,n,r,s){super(`The zip exceeds ${t} (${n} > ${r})${s?` at "${s}"`:""}.`),this.limit=t,this.value=n,this.max=r,this.entry=s,this.name="ZipLimitError"}}function xl(e,t,n="/",r={}){const{maxEntries:s,maxEntryBytes:i,maxTotalBytes:o}={...Tl,...r};let c=0,a=0;const l=El(t,{filter({name:d,size:u,originalSize:f,compression:p}){if(++c>s)throw new Mt("maxEntries",c,s);const h=p===0?Math.max(u,f):f;if(h>i)throw new Mt("maxEntryBytes",h,i,d);if(a+=h,a>o)throw new Mt("maxTotalBytes",a,o,d);return!0}});for(const[d,u]of Object.entries(l)){if(d.endsWith("/")){e.mkdir(Cs(n,d.slice(0,-1)));continue}let f=u;try{f=Sl.decode(u)}catch{}e.writeFile(Cs(n,d),f)}}const Pl=/^\s*[v=]*\s*(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-.]+)?\s*$/;function Rs(e){const t=Pl.exec(e);if(!t)return null;const n=t[4]?t[4].split(".").map(r=>/^\d+$/.test(r)?Number(r):r):[];return Ol(Number(t[1]),Number(t[2]),Number(t[3]),n)}function Ol(e,t,n,r=[]){const s=r.length?`-${r.join(".")}`:"";return{major:e,minor:t,patch:n,prerelease:r,version:`${e}.${t}.${n}${s}`}}const Et=128,qr="https://esm.sh";function Al(e={}){const t=(e.origin??qr).replace(/\/+$/,"");return Object.assign(async(r,{dev:s,fetch:i,manifests:o={}})=>jl({origin:t,dependencies:r,dev:s,exactPinsOnly:e.exactPinsOnly,warn:e.warn,manifests:await Cl(r,o,{origin:t,fetch:i})}),{origins:[new URL(t).origin]})}async function Cl(e,t,n){const r=Object.fromEntries(Object.entries(e).filter(([s])=>!(s in t)));return{...t,...await Ll(r,n)}}Al();function Kt(e){return!/^(workspace|file|link|portal|git\+|git:|github:|https?:)/.test(e)&&!e.includes("/")}function Rl(e){return{...e.optionalDependencies,...e.peerDependencies,...e.dependencies}}function Il(e,t){return t in Rl(e)}function Nl(e,t,n){const r=new Set,s=[e];for(let i=s.pop();i!==void 0;i=s.pop()){const o=t[i];if(o)for(const c of n)c===e||r.has(c)||!Il(o,c)||(r.add(c),s.push(c))}return r}const Dl=e=>`Package CDN: ${e.join(", ")} could not be resolved to an exact version, so ${e.length===1?"it is":"they are"} left out of \`deps=\` (the package proxy refuses a range there). Those packages may load a second copy.`;function jl(e={}){const t=(e.origin??qr).replace(/\/+$/,""),n=e.dependencies??{},r=e.manifests??{},s=e.dev??!0,i=Object.entries(n).filter(([,a])=>Kt(a)).sort(([a],[l])=>a<l?-1:a>l?1:0),o=e.exactPinsOnly?i.filter(([,a])=>!Rs(a)):[];o.length>0&&(e.warn??(a=>console.warn(a)))(Dl(o.map(([a,l])=>`${a}@${l}`)));const c=e.exactPinsOnly?i.flatMap(([a,l])=>{const d=Rs(l)?.version;return d?[[a,d]]:[]}):i;return c.length>Et&&(e.warn??(a=>console.warn(a)))(`Package CDN: more than ${Et} pinned packages; ${c.slice(Et).map(([a])=>a).join(", ")} are left out of \`deps=\`.`),{urlFor(a,l){const d=n[a],u=!!d&&Kt(d),f=u?`${a}@${d}`:a,h=(u?r[a]:void 0)?Nl(a,r,new Set(c.map(([g])=>g))):void 0,m=c.filter(([g])=>g!==a&&(!h||h.has(g))).slice(0,Et).map(([g,y])=>`${g}@${y}`),$=[];return m.length&&$.push("deps="+m.map(encodeURIComponent).join(",")),s&&$.push("dev"),`${t}/${f}${l}${$.length?"?"+$.join("&"):""}`}}}const Is=new Map;async function Ll(e,t={}){const n=(t.origin??qr).replace(/\/+$/,""),r=t.fetch??(typeof fetch=="function"?o=>fetch(o):void 0);if(!r)return{};const s=await Promise.all(Object.entries(e).filter(([,o])=>Kt(o)).map(async([o,c])=>{const a=`${n}/${o}@${c}/package.json`;let l=Is.get(a);return l||(l=r(a).then(async d=>d.ok?await d.json():void 0).catch(()=>{}),Is.set(a,l)),[o,await l]})),i={};for(const[o,c]of s)c&&(i[o]=c);return i}function Ml(e){const t=e.split("/"),n=e.startsWith("@")?2:1;return{name:t.slice(0,n).join("/"),subpath:t.length>n?"/"+t.slice(n).join("/"):""}}const Ns="Nuxt needs threaded WebAssembly (its rolldown/oxc-parser builds), which requires SharedArrayBuffer and cross-origin isolation; this runtime does not require isolation.",bo={transform:"es2020",bundle:"es2022"};function Ds(e){const t=e.toLowerCase();if(t==="esnext")return Number.POSITIVE_INFINITY;const n=/^es(\d{4})$/.exec(t);return n?Number(n[1]):void 0}function wo(e,t){const n=e===void 0?void 0:Ds(e);return n!==void 0&&n>=Ds(t)?e.toLowerCase():t}function vo(e){const t={},n={};return e?.experimentalDecorators!==void 0&&(n.experimentalDecorators=e.experimentalDecorators),e?.useDefineForClassFields!==void 0&&(n.useDefineForClassFields=e.useDefineForClassFields),Object.keys(n).length&&(t.tsconfigRaw={compilerOptions:n}),e?.lowerAsync&&(t.supported={"async-await":!1,"async-generator":!1,"for-await":!1}),t}function Ul(e){return{transform(t,n){return e.transform(t,{loader:n.loader,sourcefile:n.sourcefile,format:"esm",target:wo(n.typescript?.target,bo.transform),define:n.define,jsx:n.jsx.runtime==="automatic"?"automatic":"transform",...n.jsx.runtime==="automatic"?{jsxImportSource:n.jsx.importSource}:{},sourcemap:n.deadCode?!1:"inline",...n.deadCode?{minifySyntax:!0}:{},...vo(n.typescript)})}}}const ql={".html":"text/html; charset=utf-8",".htm":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".map":"application/json; charset=utf-8",".txt":"text/plain; charset=utf-8",".md":"text/markdown; charset=utf-8",".xml":"application/xml; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".gif":"image/gif",".webp":"image/webp",".avif":"image/avif",".ico":"image/x-icon",".woff":"font/woff",".woff2":"font/woff2",".ttf":"font/ttf",".otf":"font/otf",".mp3":"audio/mpeg",".wav":"audio/wav",".mp4":"video/mp4",".webm":"video/webm",".wasm":"application/wasm",".pdf":"application/pdf"};function Bl(e){return ql[e]??"application/octet-stream"}const Fl=["node","import","default"],_o=[".js",".json",".cjs",".mjs",".node"];function lt(e,t){const n=new Error(`Cannot find module '${e}'${t?`
Require stack:
- ${t}`:""}`);return n.code="MODULE_NOT_FOUND",t&&(n.requireStack=[t]),n}function Br(e,t){const n=e.readText(I(t,"package.json"));if(n!==void 0)try{return JSON.parse(n)}catch{return}}function js(e,t){for(let n=B(t);;n=H(n)){if(!n.endsWith("/node_modules")){const r=Br(e,n);if(r)return{dir:n,pkg:r}}if(n==="/")return}}function Fr(e,t){if(e.isFile(t))return t;for(const n of _o)if(e.isFile(t+n))return t+n}function Ls(e,t){for(const n of _o)if(e.isFile(I(t,"index"+n)))return I(t,"index"+n)}function ko(e,t){if(!e.isDirectory(t))return;const n=Br(e,t)?.main;if(typeof n=="string"&&n){const r=I(t,n),s=Fr(e,r)??Ls(e,r);if(s)return s}return Ls(e,t)}function Eo(e,t){return Fr(e,t)??ko(e,t)}function Qt(e,t,n){if(typeof e=="string")return e.replace(/\*/g,t);if(Array.isArray(e)){for(const r of e){const s=Qt(r,t,n);if(s!==void 0)return s}return}if(e&&typeof e=="object"){for(const[r,s]of Object.entries(e)){if(r!=="default"&&!n.includes(r))continue;const i=Qt(s,t,n);if(i!==void 0)return i}return}return e===null?null:void 0}function So(e,t,n){const s=typeof e=="string"||Array.isArray(e)||e&&typeof e=="object"&&!Object.keys(e).some(c=>c.startsWith(".")||c.startsWith("#"))?{".":e}:e;if(!s||typeof s!="object")return;if(Object.prototype.hasOwnProperty.call(s,t)&&!t.includes("*"))return Qt(s[t],"",n);let i;for(const c of Object.keys(s)){const a=c.indexOf("*");if(a>=0){const l=c.slice(0,a),d=c.slice(a+1);t.startsWith(l)&&t.length>=c.length-1&&t.endsWith(d)&&(!i||l.length>i.key.indexOf("*"))&&(i={key:c,match:t.slice(l.length,t.length-d.length)})}else c.endsWith("/")&&t.startsWith(c)&&(!i||c.length>i.key.length)&&(i={key:c,match:""})}if(!i)return;const o=Qt(s[i.key],i.match,n);return o&&i.key.endsWith("/")&&!i.key.includes("*")?o+t.slice(i.key.length):o}function Wl(e,t){const n=new Error(`Package subpath '${t}' is not defined by "exports" in /node_modules/${e}/package.json`);return n.code="ERR_PACKAGE_PATH_NOT_EXPORTED",n}function Ms(e,t,n,r,s,i,o){const c=Br(e,t);if(c?.exports!==void 0&&c.exports!==null){const l=r?`.${r}`:".",d=So(c.exports,l,s);if(!d)throw Wl(n,l);const u=I(t,d);if(e.isFile(u))return u;throw lt(i,o)}const a=Eo(e,I(t,r||"."));if(!a)throw lt(i,o);return a}function To(e,t,n,r){const{conditions:s,from:i}=r;if(t.startsWith("node:")){const u=t.slice(5);if(!r.isBuiltin(u))throw Object.assign(new Error(`No such built-in module: ${t}`),{code:"ERR_UNKNOWN_BUILTIN_MODULE"});return{builtin:u}}if(r.isBuiltin(t))return{builtin:t};if(t.startsWith("#")){const u=js(e,n),f=u?.pkg.imports?So(u.pkg.imports,t,s):void 0;if(!f||!u)throw Object.assign(new Error(`Package import specifier "${t}" is not defined${u?` in package ${u.dir}/package.json`:""}`),{code:"ERR_PACKAGE_IMPORT_NOT_DEFINED"});if(!f.startsWith("./"))return To(e,f,u.dir,r);const p=I(u.dir,f);if(e.isFile(p))return{path:p};throw lt(t,i)}if(t==="."||t===".."||t.startsWith("./")||t.startsWith("../")||t.startsWith("/")){const u=q(n,t),f=t.endsWith("/")?ko(e,u):Eo(e,u);if(!f)throw lt(t,i);return{path:f}}const{name:o,subpath:c}=Ml(t),a=js(e,n);if(a?.pkg.name===o&&a.pkg.exports!==void 0)return{path:Ms(e,a.dir,o,c,s,t,i)};const l=r.paths??[],d=[];for(let u=B(n);u.endsWith("/node_modules")||d.push(I(u,"node_modules")),u!=="/";u=H(u));for(const u of l)d.push(u.endsWith("node_modules")?u:I(u,"node_modules"));for(const u of d){const f=I(u,o);if(e.isDirectory(f)||e.isFile(f+".js")||e.isFile(f+".json"))return e.isDirectory(f)?{path:Ms(e,f,o,c,s,t,i)}:{path:Fr(e,f)}}throw lt(t,i)}const Tn="bfwc",ar="__bfwc_dist__",Gl={"entry-point":"entry","import-rule":"css-import","composes-from":"css-import","url-token":"css-url"};function St(e){const t=e.replace(/\\/g,"/"),n=t.lastIndexOf(`${ar}/`);return n<0?t:t.slice(n+ar.length+1)}function Hl(e){const t=e.transform?Ul({transform:e.transform.bind(e)}):void 0;return{transformer:t,async bundle(n){const{host:r}=n,s=wo(n.typescript?.target,bo.bundle);async function i(l,d){const u=await r.load(l,d);if(!u.typescript)return{contents:u.contents,loader:u.loader};const{loader:f}=u;if(f!=="ts"&&f!=="tsx"&&f!=="js"&&f!=="jsx")throw new Error(`${l}: TypeScript options apply to scripts only.`);if(!t)throw new Error(`${l}: this esbuild has no transform(), which per-module TypeScript options need.`);const p=typeof u.contents=="string"?u.contents:new TextDecoder().decode(u.contents),{code:h}=await t.transform(p,{loader:f,sourcefile:l,define:n.define,jsx:n.jsx,typescript:{...n.typescript,...u.typescript,target:s}});return{contents:h,loader:"js"}}const o=await e.build({...vo(n.typescript),entryPoints:n.entryPoints,bundle:!0,write:!1,metafile:!0,format:"esm",splitting:!0,target:s,outdir:ar,entryNames:"assets/[name]-[hash]",chunkNames:"assets/[name]-[hash]",assetNames:"assets/[name]-[hash]",minify:n.minify,define:n.define,jsx:n.jsx.runtime==="automatic"?"automatic":"transform",...n.jsx.runtime==="automatic"?{jsxImportSource:n.jsx.importSource}:{},charset:"utf8",logLevel:"silent",plugins:[{name:"bfwc-vfs",setup(l){l.onResolve({filter:/.*/},d=>{const u=d.importer||void 0,f=r.resolve(d.path,u,Gl[d.kind]??"import");return f?"external"in f?{path:f.external,external:!0}:{path:f.path,namespace:Tn,...f.query?{suffix:`?${f.query}`}:{}}:{errors:[{text:`Cannot resolve "${d.path}"${u?` from ${u}`:""}`}]}}),l.onLoad({filter:/.*/,namespace:Tn},async d=>{const u=d.suffix?.startsWith("?")?d.suffix.slice(1):void 0;return i(d.path,u)})}}]}),c=(o.outputFiles??[]).map(l=>({path:St(l.path),contents:l.contents})),a={};for(const[l,d]of Object.entries(o.metafile?.outputs??{})){if(!d.entryPoint)continue;const u=d.entryPoint.replace(`${Tn}:`,"").replace(/\?.*$/,""),f=a[u]??={};l.endsWith(".css")?f.css=St(l):(f.js=St(l),d.cssBundle&&(f.css=St(d.cssBundle)))}return{files:c,entries:a}}}}const Ut=(e,t)=>e<<t|e>>>32-t,se=(e,t)=>e>>>t|e<<32-t;function dn(e,t,n,r){const s=e.length*8,i=Math.ceil((e.length+1+n)/t)*t,o=new Uint8Array(i);o.set(e),o[e.length]=128;const c=new DataView(o.buffer),a=Math.floor(s/2**32),l=s>>>0;return r?(c.setUint32(i-8,l,!0),c.setUint32(i-4,a,!0)):(c.setUint32(i-4,l),c.setUint32(i-8,a)),o}const Vl=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21],zl=Array.from({length:64},(e,t)=>Math.floor(Math.abs(Math.sin(t+1))*2**32)>>>0);function Kl(e){const t=dn(e,64,8,!0),n=new DataView(t.buffer);let r=1732584193,s=4023233417,i=2562383102,o=271733878;for(let a=0;a<t.length;a+=64){let l=r,d=s,u=i,f=o;for(let p=0;p<64;p++){let h,m;p<16?[h,m]=[d&u|~d&f,p]:p<32?[h,m]=[f&d|~f&u,(5*p+1)%16]:p<48?[h,m]=[d^u^f,(3*p+5)%16]:[h,m]=[u^(d|~f),7*p%16];const $=f;f=u,u=d,d=d+Ut(l+h+zl[p]+n.getUint32(a+m*4,!0)|0,Vl[(p>>4)*4+p%4])|0,l=$}r=r+l|0,s=s+d|0,i=i+u|0,o=o+f|0}const c=new DataView(new ArrayBuffer(16));return[r,s,i,o].forEach((a,l)=>c.setUint32(l*4,a,!0)),new Uint8Array(c.buffer)}function Ql(e){const t=dn(e,64,8,!1),n=new DataView(t.buffer),r=[1732584193,4023233417,2562383102,271733878,3285377520],s=new Int32Array(80);for(let o=0;o<t.length;o+=64){for(let f=0;f<16;f++)s[f]=n.getInt32(o+f*4);for(let f=16;f<80;f++)s[f]=Ut(s[f-3]^s[f-8]^s[f-14]^s[f-16],1);let[c,a,l,d,u]=r;for(let f=0;f<80;f++){const[p,h]=f<20?[a&l|~a&d,1518500249]:f<40?[a^l^d,1859775393]:f<60?[a&l|a&d|l&d,2400959708]:[a^l^d,3395469782],m=Ut(c,5)+p+u+h+s[f]|0;u=d,d=l,l=Ut(a,30),a=c,c=m}r[0]=r[0]+c|0,r[1]=r[1]+a|0,r[2]=r[2]+l|0,r[3]=r[3]+d|0,r[4]=r[4]+u|0}const i=new DataView(new ArrayBuffer(20));return r.forEach((o,c)=>i.setUint32(c*4,o>>>0)),new Uint8Array(i.buffer)}const Yl=[1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298];function Us(e,t=[1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225],n=8){const r=dn(e,64,8,!1),s=new DataView(r.buffer),i=[...t],o=new Int32Array(64);for(let a=0;a<r.length;a+=64){for(let g=0;g<16;g++)o[g]=s.getInt32(a+g*4);for(let g=16;g<64;g++){const y=se(o[g-15],7)^se(o[g-15],18)^o[g-15]>>>3,v=se(o[g-2],17)^se(o[g-2],19)^o[g-2]>>>10;o[g]=o[g-16]+y+o[g-7]+v|0}let[l,d,u,f,p,h,m,$]=i;for(let g=0;g<64;g++){const y=$+(se(p,6)^se(p,11)^se(p,25))+(p&h^~p&m)+Yl[g]+o[g]|0,v=(se(l,2)^se(l,13)^se(l,22))+(l&d^l&u^d&u)|0;$=m,m=h,h=p,p=f+y|0,f=u,u=d,d=l,l=y+v|0}[l,d,u,f,p,h,m,$].forEach((g,y)=>i[y]=i[y]+g|0)}const c=new DataView(new ArrayBuffer(n*4));for(let a=0;a<n;a++)c.setUint32(a*4,i[a]>>>0);return new Uint8Array(c.buffer)}const Jl=["428a2f98d728ae22","7137449123ef65cd","b5c0fbcfec4d3b2f","e9b5dba58189dbbc","3956c25bf348b538","59f111f1b605d019","923f82a4af194f9b","ab1c5ed5da6d8118","d807aa98a3030242","12835b0145706fbe","243185be4ee4b28c","550c7dc3d5ffb4e2","72be5d74f27b896f","80deb1fe3b1696b1","9bdc06a725c71235","c19bf174cf692694","e49b69c19ef14ad2","efbe4786384f25e3","0fc19dc68b8cd5b5","240ca1cc77ac9c65","2de92c6f592b0275","4a7484aa6ea6e483","5cb0a9dcbd41fbd4","76f988da831153b5","983e5152ee66dfab","a831c66d2db43210","b00327c898fb213f","bf597fc7beef0ee4","c6e00bf33da88fc2","d5a79147930aa725","06ca6351e003826f","142929670a0e6e70","27b70a8546d22ffc","2e1b21385c26c926","4d2c6dfc5ac42aed","53380d139d95b3df","650a73548baf63de","766a0abb3c77b2a8","81c2c92e47edaee6","92722c851482353b","a2bfe8a14cf10364","a81a664bbc423001","c24b8b70d0f89791","c76c51a30654be30","d192e819d6ef5218","d69906245565a910","f40e35855771202a","106aa07032bbd1b8","19a4c116b8d2d0c8","1e376c085141ab53","2748774cdf8eeb99","34b0bcb5e19b48a8","391c0cb3c5c95a63","4ed8aa4ae3418acb","5b9cca4f7763e373","682e6ff3d6b2b8a3","748f82ee5defb2fc","78a5636f43172f60","84c87814a1f0ab72","8cc702081a6439ec","90befffa23631e28","a4506cebde82bde9","bef9a3f7b2c67915","c67178f2e372532b","ca273eceea26619c","d186b8c721c0c207","eada7dd6cde0eb1e","f57d4f7fee6ed178","06f067aa72176fba","0a637dc5a2c898a6","113f9804bef90dae","1b710b35131c471b","28db77f523047d84","32caab7b40c72493","3c9ebe0a15c9bebc","431d67c49c100d4c","4cc5d4becb3e42b6","597f299cfc657e2a","5fcb6fab3ad6faec","6c44198c4a475817"].map(e=>BigInt("0x"+e)),ke=(1n<<64n)-1n,ie=(e,t)=>(e>>t|e<<64n-t)&ke;function qs(e,t,n){const r=dn(e,128,16,!1),s=new DataView(r.buffer),i=t.map(a=>BigInt("0x"+a)),o=new Array(80);for(let a=0;a<r.length;a+=128){for(let g=0;g<16;g++)o[g]=s.getBigUint64(a+g*8);for(let g=16;g<80;g++){const y=ie(o[g-15],1n)^ie(o[g-15],8n)^o[g-15]>>7n,v=ie(o[g-2],19n)^ie(o[g-2],61n)^o[g-2]>>6n;o[g]=o[g-16]+y+o[g-7]+v&ke}let[l,d,u,f,p,h,m,$]=i;for(let g=0;g<80;g++){const y=$+(ie(p,14n)^ie(p,18n)^ie(p,41n))+(p&h^~p&ke&m)+Jl[g]+o[g]&ke,v=(ie(l,28n)^ie(l,34n)^ie(l,39n))+(l&d^l&u^d&u)&ke;$=m,m=h,h=p,p=f+y&ke,f=u,u=d,d=l,l=y+v&ke}[l,d,u,f,p,h,m,$].forEach((g,y)=>i[y]=i[y]+g&ke)}const c=new DataView(new ArrayBuffer(64));return i.forEach((a,l)=>c.setBigUint64(l*8,a)),new Uint8Array(c.buffer).slice(0,n)}const Zl=["6a09e667f3bcc908","bb67ae8584caa73b","3c6ef372fe94f82b","a54ff53a5f1d36f1","510e527fade682d1","9b05688c2b3e6c1f","1f83d9abfb41bd6b","5be0cd19137e2179"],Xl=["cbbb9d5dc1059ed8","629a292a367cd507","9159015a3070dd17","152fecd8f70e5939","67332667ffc00b31","8eb44a8768581511","db0c2e0d64f98fa7","47b5481dbefa4fa4"],ed={md5:{digest:Kl,blockSize:64},sha1:{digest:Ql,blockSize:64},sha256:{digest:e=>Us(e),blockSize:64},sha224:{digest:e=>Us(e,[3238371032,914150663,812702999,4144912697,4290775857,1750603025,1694076839,3204075428],7),blockSize:64},sha384:{digest:e=>qs(e,Xl,48),blockSize:128},sha512:{digest:e=>qs(e,Zl,64),blockSize:128}};function Wr(e){const t=e.toLowerCase().replace(/^rsa-/,"").replace("-",""),n=ed[t];if(!n)throw new Error(`Digest method not supported: ${e}`);return n}const td=1024*1024;function nd(e,t=td){let n,r=!1,s=[];const i=()=>{const a=s;s=[];for(const l of a)l()},o=()=>!r&&(n.desiredSize??0)>0;return{stream:new ReadableStream({start:a=>{n=a},pull:i,cancel:a=>{r||(r=!0,i(),e?.(a))}},new ByteLengthQueuingStrategy({highWaterMark:t})),push(a){return!r&&a.byteLength&&n.enqueue(a),o()},ready(){return r||o()?Promise.resolve():new Promise(a=>s.push(a))},end(){r||(r=!0,n.close(),i())},fail(a){r||(r=!0,n.error(a),i())},get done(){return r}}}function Ae(e){return new ReadableStream({start(t){e.byteLength&&t.enqueue(e),t.close()}})}function cr(e,t){return{status:e,headers:{"content-type":"text/plain; charset=utf-8"},body:Ae(new TextEncoder().encode(t))}}function rd(e){return{status:e.status,statusText:e.statusText,headers:e.headers}}function sd(e,t){const n=e.getReader();let r=!1;return(async()=>{try{for(;;){const{value:s,done:i}=await n.read();if(i||r)break;t.chunk(s)}r||t.end()}catch(s){r||t.end(s instanceof Error?s.message:String(s))}})(),()=>{r||(r=!0,n.cancel().catch(()=>{}))}}const id=8*1024*1024;class Bs{options;peer;closed=!1;manual=!1;data=new Set;closes=new Set;credits=new Set;backlog=[];backlogBytes=0;precredited=0;draining=!1;closeHeard=!1;closeDelivered=!1;constructor(t={}){this.options=t}send(t){if(this.closed)return;const n=new Uint8Array(t);queueMicrotask(()=>{const r=this.peer;r.closed||r.receive(n)})}manualFlowControl(){this.manual||(this.manual=!0,this.precredited=this.backlog.reduce((t,n)=>t+(n.credited?n.bytes.byteLength:0),0))}close(){this.closed||(this.closed=!0,queueMicrotask(()=>{this.peer.closed||(this.peer.closed=!0,this.peer.hearClose())}))}deliver(t,n=!1){for(const r of[...this.data])r(t);!this.manual&&!n&&this.consumed(t.byteLength)}receive(t){if(this.data.size&&!this.draining&&!this.backlog.length)return this.deliver(t);const n=this.options.maxBacklogBytes??id;if(this.backlogBytes+t.byteLength>n){this.backlog=[],this.backlogBytes=0,this.precredited=0,(this.options.onOverflow??(s=>console.error(s)))(`byte channel: no reader for more than ${n} bytes; closing the connection`),this.close();return}const r=!this.manual;r&&this.consumed(t.byteLength),this.backlog.push({bytes:t,credited:r}),this.backlogBytes+=t.byteLength}drain(){this.draining||(this.draining=!0,queueMicrotask(()=>{for(;this.backlog.length&&this.data.size;){const{bytes:t,credited:n}=this.backlog.shift();this.backlogBytes-=t.byteLength,this.deliver(t,n)}this.draining=!1,this.deliverClose()}))}hearClose(){this.closeHeard=!0,this.deliverClose()}deliverClose(){if(!(!this.closeHeard||this.closeDelivered||this.draining||this.backlog.length)){this.closeDelivered=!0;for(const t of[...this.closes])t()}}consumed(t){if(t>0&&this.precredited>0){const n=Math.min(t,this.precredited);this.precredited-=n,t-=n}this.closed||t<=0||queueMicrotask(()=>{for(const n of this.peer.credits)n(t)})}onData(t){return this.data.add(t),this.backlog.length&&this.drain(),()=>this.data.delete(t)}onClose(t){return this.closes.add(t),this.closeDelivered&&queueMicrotask(t),()=>this.closes.delete(t)}onConsumed(t){return this.credits.add(t),()=>this.credits.delete(t)}}function Yt(e={}){const t=new Bs(e),n=new Bs(e);return t.peer=n,n.peer=t,[t,n]}function od(e){e.onData(()=>e.close())}function ad(e){const[t,n]=Yt();return(e??od)(n),t}const cd={SIGHUP:129,SIGINT:130,SIGKILL:137,SIGPIPE:141,SIGTERM:143};function xo(e){return cd[e]??1}function ld(e){const t=[];for(let n=B(e);;n=H(n))if(n.endsWith("/node_modules")||t.push(I(n,"node_modules/.bin")),n==="/")return t}function dd(e,t,n,r){if(t.includes("/")){const i=q(n,t);return e.isFile(i)?i:void 0}const s=[...(r.PATH??"").split(":").filter(Boolean),...ld(n)];for(const i of s){const o=I(i.startsWith("/")?i:I(n,i),t);if(e.isFile(o))return o}}function ud(e,t){const n=(e.readText(t)??"").split(`
`,1)[0]??"",r=/^#!\s*(\S+)(?:\s+(?:-\S+\s+)*(\S+))?/.exec(n);if(!r)return;const s=r[1].split("/").pop();return s==="env"?r[2]:s}const fd="258EAFA5-E914-47DA-95CA-C5AB0DC85B11",we={continuation:0,text:1,binary:2,close:8,ping:9,pong:10};function un(e){let t="";for(let n=0;n<e.length;n++)t+=String.fromCharCode(e[n]);return btoa(t)}function pd(e){return un(Wr("sha1").digest(new TextEncoder().encode(e+fd)))}function xn(e,t,n={}){const r=t.byteLength,s=n.mask===!0?globalThis.crypto.getRandomValues(new Uint8Array(4)):n.mask||void 0,i=r<126?0:r<=65535?2:8,o=2+i+(s?4:0),c=new Uint8Array(o+r),a=new DataView(c.buffer);if(c[0]=(n.fin===!1?0:128)|e&15,c[1]=(s?128:0)|(i===0?r:i===2?126:127),i===2?a.setUint16(2,r):i===8&&(a.setUint32(2,Math.floor(r/2**32)),a.setUint32(6,r>>>0)),s){c.set(s,2+i);for(let l=0;l<r;l++)c[o+l]=t[l]^s[l&3]}else c.set(t,o);return c}function hd(e,t=""){if(e===void 0)return new Uint8Array;const n=new TextEncoder().encode(t),r=new Uint8Array(2+n.byteLength);return new DataView(r.buffer).setUint16(0,e),r.set(n,2),r}class md{buffer=new Uint8Array(0);push(t){if(t.byteLength){const r=new Uint8Array(this.buffer.byteLength+t.byteLength);r.set(this.buffer),r.set(t,this.buffer.byteLength),this.buffer=r}const n=[];for(;;){const r=this.next();if(!r)return n;n.push(r)}}next(){const t=this.buffer;if(t.byteLength<2)return;const n=(t[1]&128)!==0;let r=t[1]&127,s=2;const i=new DataView(t.buffer,t.byteOffset,t.byteLength);if(r===126){if(t.byteLength<4)return;r=i.getUint16(2),s=4}else if(r===127){if(t.byteLength<10)return;r=i.getUint32(2)*2**32+i.getUint32(6),s=10}const o=n?t.subarray(s,s+4):void 0;if(n&&(s+=4),t.byteLength<s+r)return;const c=t.slice(s,s+r);if(o)for(let l=0;l<c.length;l++)c[l]=c[l]^o[l&3];const a={fin:(t[0]&128)!==0,opcode:t[0]&15,payload:c};return this.buffer=t.slice(s+r),a}}function gd(e){const t=new Map;for(const n of e){if(t.has(n.id))throw new Error(`Capability "${n.id}" is registered twice.`);t.set(n.id,n)}return{get:n=>t.get(n),has:n=>t.has(n),ids:()=>[...t.keys()]}}function $d(e,t){return yd(e,n=>t.get(n)?.dependsOn)}function yd(e,t){const n=[],r=new Set,s=[],i=o=>{const c=t(o);if(r.has(o)||!c)return;const a=s.indexOf(o);if(a>=0)return[...s.slice(a),o];s.push(o);for(const l of c){const d=i(l);if(d)return d}s.pop(),r.add(o),n.push(o)};for(const o of e){const c=i(o);if(c)return{ok:!1,cycle:c}}return{ok:!0,order:n}}function _(e,t,n={}){return{code:e,path:t,severity:"error",...n}}function Fs(e){return e.some(t=>t.severity==="error")}function Ws(e){const t=new Set;return e.filter(n=>{const r=`${n.code}\0${n.path}\0${n.value??""}`;return t.has(r)?!1:(t.add(r),!0)})}function J$(e){const t=e.path?`"${e.path}"`:"The manifest",n=e.detail?` ${e.detail}`:"";switch(e.code){case"invalid-json":return`builderforce.json is not valid JSON:${n}`;case"not-an-object":return"builderforce.json must hold a JSON object.";case"legacy-format":return'builderforce.json has no "version"; it is read in the legacy format. Add "version": 1 to use the manifest.';case"unsupported-version":return`Manifest version ${e.value??"?"} is not supported; this runtime reads version 1.`;case"invalid-value":return`${t} has an invalid value${e.value!==void 0?` "${e.value}"`:""}.${n}`;case"missing-field":return`${t} is missing "${e.value??"?"}".`;case"invalid-id":return`Id "${e.value??e.path}" must start with a letter and contain only letters, digits, "_" and "-".`;case"duplicate-id":return`Id "${e.value??"?"}" names both a resource and a service.`;case"unknown-resource-type":return`${t} has unknown resource type "${e.value??"?"}".`;case"unknown-resource":return`${t} uses "${e.value??"?"}", which is not a resource of this manifest.`;case"unknown-service":return`${t} names "${e.value??"?"}", which is not a service of this manifest.`;case"disabled-service":return`${t} names "${e.value??"?"}", which this environment turns off (enabled: false).`;case"invalid-queue-host":return`${t}: a redis queue must name a redis resource in "on"${e.value?`, not "${e.value}"`:""}.`;case"invalid-port":return`${t} has port ${e.value??"?"}; a port is a whole number from 1 to 65535.`;case"duplicate-port":return`Port ${e.value??"?"} is claimed by more than one service.${n}`;case"invalid-readiness":return`${t} must name exactly one readiness check: http, port, query, exitZero or started.${n}`;case"invalid-duration":return`${t} has duration "${e.value??"?"}"; use a whole number with ms, s, m, h or d (e.g. "10m").`;case"invalid-schedule":return`${t} has cron schedule "${e.value??"?"}" that cannot be read.${n}`;case"invalid-timezone":return`${t} has time zone "${e.value??"?"}", which is not an IANA time zone.`;case"invoke-without-port":return`${t} invokes service "${e.value??"?"}", which has no port to call.`;case"unknown-target":return`${t} has unknown target "${e.value??"?"}"; use browser, cloudflare, aws, azure or gcp.`;case"invalid-tier":return`${t} has tier "${e.value??"?"}"; use production or non-production.`;case"debug-in-production":return`${t} is a production environment with debug on; debug is allowed only on non-production.`;case"unknown-environment":return`There is no environment "${e.value??"?"}" in this manifest.`;case"unknown-override-entry":return`${t} overrides "${e.value??"?"}", which the manifest does not declare.`;case"frontend-uses-credentials":return`${t} is a frontend using "${e.value??"?"}"; a frontend's code ships to the browser, so it never receives its credentials.`;case"jobs-not-run":return`${t} will not run on this target.${n}`;case"shell-command-unsupported":return`${t} has command "${e.value??"?"}", which needs a shell (operators, redirects, variable assignments, expansions or globs). Use a single program and its arguments.${n}`;case"shell-command-with-args":return`${t}: command "${e.value??"?"}" needs a shell, so it cannot take "args" as well; put the whole command line in "command".`;case"command-backslash":return`${t} has command "${e.value??"?"}" with a backslash the shell drops (a backslash escapes the next character). Use forward slashes in paths, or quote the word.`;case"invalid-path":return`${t} is "${e.value??""}", which is not a project-relative path inside the project${e.severity==="warning"?"; the default is used":""}.${n}`;case"unknown-capability":return`${t} enables capability "${e.value??"?"}", which this environment does not offer.`;case"capability-missing-dependency":return`${t} needs capability "${e.value??"?"}"; enable it in "capabilities" too.`;case"capability-dependency-cycle":return`${t}: the enabled capabilities depend on each other in a loop.${n}`;case"capability-not-enabled":return`${t} declares agents, but capability "${e.value??"?"}" is not enabled; add it to "capabilities".`;case"capability-unsupported-target":return`${t} cannot host capability "${e.value??"?"}" on its target.${n}`;case"agent-model-id":return`${t} names a model ("${e.value??"?"}"); an agent declares a role or workload and the platform router picks the model.`;case"policy-widening":return`${t} goes above the environment's "${e.value??"?"}" ceiling; a declaration may only narrow it.${n}`;case"spec":return e.spec?no(e.spec):`The application spec is invalid.${n}`}}const bd="https://builderforce.ai/schema/app.v1.json",Gr=["browser","cloudflare","aws","azure","gcp"],Po=["production","non-production"],Oo=["GET","POST","PUT","PATCH","DELETE"],wd={local:{target:"browser",tier:"non-production"}},Ao=["services","resources","jobs"];function N(e){return typeof e=="object"&&e!==null&&!Array.isArray(e)}const vd=new Set(["__proto__","constructor","prototype"]);function Jt(e){return!vd.has(e)}function ne(e,t){return Jt(t)&&Object.hasOwn(e,t)}function lr(e,t){if(!N(e)||!N(t))return t===void 0?e:t;const n={};for(const[r,s]of Object.entries(e))Jt(r)&&(n[r]=s);for(const[r,s]of Object.entries(t))s!==void 0&&Jt(r)&&(n[r]=lr(Object.hasOwn(n,r)?n[r]:void 0,s));return n}function Hr(e){const t=N(e.environments)?e.environments:void 0;return t&&Object.keys(t).length>0?t:{...wd}}function Co(e,t,n){const r=[],s=n.overrides;if(s===void 0)return r;if(!N(s))return[_("invalid-value",`environments.${t}.overrides`,{detail:"Expected an object."})];for(const i of Ao){const o=s[i];if(o===void 0)continue;const c=`environments.${t}.overrides.${i}`;if(!N(o)){r.push(_("invalid-value",c,{detail:"Expected an object keyed by id."}));continue}const a=e[i];for(const l of Object.keys(o))(!N(a)||!ne(a,l))&&r.push(_("unknown-override-entry",c,{value:l}))}return r}function _d(e,t){const n=Hr(e),r=Object.prototype.hasOwnProperty.call(n,t)?n[t]:void 0;if(!N(r))return{manifest:null,environment:null,issues:[_("unknown-environment","environments",{value:t,detail:`Known: ${Object.keys(n).join(", ")}.`})]};const s=Co(e,t,r),i=N(r.overrides)?r.overrides:{},o={...e};for(const c of Ao){const a=e[c],l=i[c];if(!N(a)||!N(l))continue;const d=lr(a,{});for(const[u,f]of Object.entries(l))ne(a,u)&&(d[u]=lr(a[u],f));o[c]=d}return{manifest:o,environment:{...r,name:t},issues:s}}const kd="child-runtimes",Ed={type:"object",properties:{},additionalProperties:!1};function Sd(e){return N(e)?Object.keys(e).map(t=>({path:t,detail:"capabilities.child-runtimes has no settings; set the ceilings (maxDepth, maxChildren) in capabilities.agents."})):[{path:"",detail:"Expected an empty object; the ceilings are in capabilities.agents."}]}const Td={id:kd,version:1,dependsOn:["agents"],requires:[],configSchema:Ed,validateConfig:Sd},xd="state",Ve={source:["journal","snapshot"],transcripts:["durable","none"],checkpoints:["durable","none"],tempFiles:["ephemeral","durable"]},Zt=Object.keys(Ve),Z$=Object.freeze(Object.fromEntries(Zt.map(e=>[e,Ve[e][0]]))),Pd={type:"object",properties:Object.fromEntries(Zt.map(e=>[e,{enum:[...Ve[e]],default:Ve[e][0]}])),additionalProperties:!1},Od="Secrets are always secure references and are never snapshotted; remove this key.";function Ad(e){return N(e)?Object.entries(e).flatMap(([t,n])=>{if(t==="secrets")return[{path:t,detail:Od}];if(!Object.hasOwn(Ve,t))return[{path:t,detail:`Use one of: ${Zt.join(", ")}.`}];const r=Ve[t];return typeof n=="string"&&r.includes(n)?[]:[{path:t,detail:`Use one of: ${r.join(", ")}.`}]}):[{path:"",detail:`Expected an object of ${Zt.join(", ")}.`}]}const Cd={id:xd,version:1,dependsOn:[],requires:[],configSchema:Pd,validateConfig:Ad},mt="agents",Ro=/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/,Io=/^[a-z][a-z0-9-]*$/,dr=["tokens","usd","steps"],Rd=["maxAgents","maxDepth","maxChildren"],Pn={type:"number",exclusiveMinimum:0},On={type:"integer",minimum:0},No={type:"object",properties:{tokens:Pn,usd:Pn,steps:Pn},additionalProperties:!1},Do={type:"array",items:{type:"string",pattern:Ro.source}},ur={type:"object",properties:{maxAgents:On,maxDepth:On,maxChildren:On,tools:Do,budget:No},additionalProperties:!1};function jo(e){return e===void 0?[]:N(e)?Object.entries(e).flatMap(([t,n])=>dr.includes(t)?typeof n=="number"&&Number.isFinite(n)&&n>0?[]:[{path:t,detail:"Expected a positive number."}]:[{path:t,detail:`Use one of: ${dr.join(", ")}.`}]):[{path:"",detail:"Expected an object of tokens, usd or steps."}]}function Lo(e){return e===void 0?[]:Array.isArray(e)?e.flatMap((t,n)=>typeof t=="string"&&Ro.test(t)?[]:[{path:String(n),detail:'A tool key is dotted lowercase segments, e.g. "env.fs.read"; no wildcards.'}]):[{path:"",detail:"Expected a list of tool keys."}]}const Gs=(e,t)=>t.map(n=>({...n,path:n.path?`${e}.${n.path}`:e}));function Id(e){if(!N(e))return[{path:"",detail:"Expected an object of ceilings."}];const t=[];for(const r of Object.keys(e))Object.hasOwn(ur.properties,r)||t.push({path:r,detail:`Use one of: ${Object.keys(ur.properties).join(", ")}.`});const n=e;for(const r of Rd){const s=n[r];s!==void 0&&!(typeof s=="number"&&Number.isInteger(s)&&s>=0)&&t.push({path:r,detail:"Expected a whole number, 0 or more."})}return t.push(...Gs("tools",Lo(n.tools)),...Gs("budget",jo(n.budget))),t}const Vr={id:mt,version:1,dependsOn:[],requires:["ai"],configSchema:ur,validateConfig:Id},fr=gd([Vr,Td,Cd]);function Nd(e,t){if(!t)return[];const n=new Set(t);return e.filter(r=>n.has(r))}function Mo(e,t,n){const r=t.tools;if(!r)return[];const s=new Set(Nd(e,r));return e.filter(i=>!s.has(i)).map(i=>_("policy-widening",n,{value:i,detail:`Allowed tools: ${r.join(", ")||"none"}.`}))}function Uo(e,t,n){const r=t.budget;return r?dr.flatMap(s=>{const i=e[s],o=r[s];return typeof i=="number"&&o!==void 0&&i>o?[_("policy-widening",`${n?`${n}.`:""}${s}`,{value:`budget.${s}`,detail:`The ceiling is ${o}.`})]:[]}):[]}function qo(e,t,n,r,s=`The ceiling is ${n}.`){return n!==void 0&&t>n?[_("policy-widening",r,{value:e,detail:s})]:[]}const Tt=(e,t)=>e?`${e}.${t}`:t;function X$(e,t,n=""){if(e.maxDepth!==void 0&&e.maxDepth<1)return{issues:[_("policy-widening",n,{value:"maxDepth",detail:`The parent's maxDepth is ${e.maxDepth}: a child would sit one level deeper than allowed.`})]};const r=t??{},s=(Vr.validateConfig?.(r)??[]).map(f=>_("invalid-value",f.path?Tt(n,f.path):n,{detail:f.detail}));if(s.length>0)return{issues:s};const i=r,o=e.maxDepth===void 0?void 0:e.maxDepth-1,c={maxAgents:e.maxAgents,maxChildren:e.maxChildren,maxDepth:o},a=[...i.tools?Mo(i.tools,e,Tt(n,"tools")):[],...i.budget?Uo(i.budget,e,Tt(n,"budget")):[]],l={};for(const f of Object.keys(c)){const p=c[f],h=i[f];if(h!==void 0){const $=f==="maxDepth"?`A child sits one level below its parent: at most ${p}.`:void 0;a.push(...qo(f,h,p,Tt(n,f),$))}const m=h??p;m!==void 0&&(l[f]=m)}if(a.length>0)return{issues:a};const d=i.tools??e.tools;d&&(l.tools=[...d]);const u={...e.budget,...i.budget};return Object.keys(u).length>0&&(l.budget=u),{policy:l,issues:a}}const Bo=["env.fs.read","env.fs.write","env.fs.list","env.run","env.preview.fetch","env.services.status"],Dd="env.",jd=e=>Bo.includes(e),Ld=20;function Md(e,t,n=Ld){return{services:e.map(r=>({id:r.id,state:r.state,...r.restarts>0?{restarts:r.restarts}:{},...r.exitCode!==void 0?{lastExitCode:r.exitCode}:{},lastLines:t.recent(r.id,n)}))}}const Ud="/v1/chat/completions",qd=new TextEncoder,Fo=new TextDecoder;function Bd(e){const t=new Map;if(!e)return t;if(e instanceof Headers)return e.forEach((n,r)=>t.set(r.toLowerCase(),n)),t;if(Array.isArray(e)){for(const[n,r]of e)t.set(n.toLowerCase(),Array.isArray(r)?r.join(", "):String(r));return t}for(const[n,r]of Object.entries(e))r!==void 0&&t.set(n.toLowerCase(),Array.isArray(r)?r.join(", "):String(r));return t}function An(e,t){const n=qd.encode(JSON.stringify({error:{message:t,type:"invalid_request_error"}}));return{status:e,headers:{"content-type":"application/json","content-length":String(n.byteLength)},body:new ReadableStream({start(r){r.enqueue(n),r.close()}})}}function Fd(e){try{const t=JSON.parse(Fo.decode(e));return typeof t.model=="string"?t.model:void 0}catch{return}}function Wo(e,t){if(!t||t.length===0)return{ok:!0};const n=Fd(e);return n?t.includes(n)?{ok:!0}:{ok:!1,message:`model "${n}" is not allowed for this resource`}:{ok:!1,message:"model is required by this resource allowlist"}}function Wd(e,t){if(t.get("accept")?.includes("text/event-stream"))return!0;try{return JSON.parse(Fo.decode(e)).stream===!0}catch{return!1}}function Gd(e,t){let n=t;return new ReadableStream({async pull(r){try{const s=n??await e.next();if(n=void 0,s.done){r.close();return}s.value.byteLength&&r.enqueue(s.value)}catch(s){r.error(s)}},async cancel(){await e.return?.()}})}function Hd(e,t){return async n=>{const r=n.url.split("?")[0]??n.url;if(n.method!=="POST"||r!==Ud&&r!=="/chat/completions")return An(404,"Not found");const s=Bd(n.headers);s.delete("authorization");const i=n.body??new Uint8Array,o=Wo(i,t.models);if(!o.ok)return An(400,o.message);const c={resourceId:t.resourceId,...t.models&&t.models.length>0?{models:t.models}:{},body:i,stream:Wd(i,s)};let a,l;try{a=e.forwardAi(c)[Symbol.asyncIterator](),l=await a.next()}catch(d){const u=d instanceof Error?d.message:"AI relay failed";return An(502,u)}return{status:200,headers:{"content-type":c.stream?"text/event-stream":"application/json","cache-control":"no-cache"},body:Gd(a,l)}}}const Vd=cn;function zd(e){const t=[],n=new Map;for(const r of e.services)if(Vd(r))for(const s of r.resourceUses??[]){if(s.type!=="ai")continue;const i={resourceId:s.id,...s.models&&s.models.length>0?{models:s.models}:{}},o={applicationId:e.applicationId,serviceId:r.id},c=Hd(e.relay,i),a=e.listen(0,c,o),{port:l}=a;let d=a;const u={serviceId:r.id,resourceId:s.id,port:l,baseUrl:`http://localhost:${l}/v1`,close(){d?.close(),d=void 0},open(){if(!d)try{d=e.listen(l,c,o)}catch(f){throw new Error(`AI gateway port ${l} is taken.`,{cause:f})}}};t.push(u),n.set(`${r.id}\0${s.id}`,u)}return{bindings:t,baseUrl:(r,s)=>n.get(`${r}\0${s}`)?.baseUrl,open(){try{for(const r of t)r.open()}catch(r){for(const s of t)s.close();throw r}},close(){for(const r of t)r.close()}}}const xt=new Uint8Array,Kd=new TextEncoder;function ve(e,t){return{status:e,headers:{"content-type":"application/xml"},body:Ae(Kd.encode(`<Error><Code>${t}</Code></Error>`))}}async function Cn(e,t,n,r,s){const i=await new Promise((o,c)=>{const a=indexedDB.open("bfwc-s3-"+JSON.stringify([e,t]),1);a.onupgradeneeded=()=>a.result.createObjectStore("objects"),a.onsuccess=()=>o(a.result),a.onerror=()=>c(a.error)});try{return await new Promise((o,c)=>{const a=r==="PUT"||r==="DELETE",l=i.transaction("objects",a?"readwrite":"readonly",{durability:a?"strict":"default"}),d=l.objectStore("objects");let u;r==="PUT"?d.put(s,n):r==="DELETE"?d.delete(n):u=d.get(n),l.oncomplete=()=>o(u?.result),l.onabort=()=>c(l.error??new Error("Object storage transaction aborted."))})}finally{i.close()}}function Qd(e){let t=4294967295;for(const r of e){t^=r;for(let s=0;s<8;s++)t=t>>>1^(t&1?3988292384:0)}const n=new ArrayBuffer(4);return new DataView(n).setUint32(0,~t),un(new Uint8Array(n))}function Yd(e,t){return async n=>{const r=new URL(n.url,"http://localhost"),[,s,...i]=r.pathname.split("/");if(!s||!t.includes(s))return ve(404,"NoSuchBucket");if(!i.length||Array.from(r.searchParams.keys()).some(d=>d!=="x-id"))return ve(501,"NotImplemented");let o;try{o=decodeURIComponent(i.join("/"))}catch{return ve(400,"InvalidURI")}if(!o)return ve(400,"InvalidObjectName");const c=new Headers(n.headers);if(["range","if-match","if-none-match","x-amz-copy-source","x-amz-trailer","x-amz-checksum-crc32c","x-amz-checksum-sha256","x-amz-checksum-sha1"].some(d=>c.has(d)))return ve(501,"NotImplemented");const a=n.method;if(a==="PUT"){const d=n.body??xt,u=Wr("md5").digest(d),f=c.get("x-amz-checksum-crc32");if(f&&f!==Qd(d)||c.has("content-md5")&&c.get("content-md5")!==un(u))return ve(400,"BadDigest");const p='"'+Array.from(u,h=>h.toString(16).padStart(2,"0")).join("")+'"';return await Cn(e,s,o,a,{bytes:d,etag:p,contentType:c.get("content-type")??"application/octet-stream",modified:new Date().toUTCString()}),{status:200,headers:{etag:p,...f?{"x-amz-checksum-crc32":f}:{}},body:Ae(xt)}}if(a==="DELETE")return await Cn(e,s,o,a),{status:204,headers:{},body:Ae(xt)};if(a!=="GET"&&a!=="HEAD")return ve(501,"NotImplemented");const l=await Cn(e,s,o,a);return l?{status:200,headers:{etag:l.etag,"last-modified":l.modified,"content-type":l.contentType,"content-length":String(l.bytes.length)},body:Ae(a==="HEAD"?xt:l.bytes)}:ve(404,"NoSuchKey")}}function Jd(e,t,n){const r=[],s=new Map;try{for(const i of e.services){const o=i.resourceUses?.filter(f=>f.type==="object-storage").map(f=>f.id)??[];if(!o.length||!cn(i))continue;if(!n||!globalThis.indexedDB)throw new Error("Object storage requires a private service port and IndexedDB.");const c={applicationId:t,serviceId:i.id},a=Yd(e.projectId,o);let l=n(0,a,c);const d=l.port,u=`http://localhost:${d}`;s.set(i.id,{AWS_REGION:"us-east-1",AWS_ACCESS_KEY_ID:"browser",AWS_SECRET_ACCESS_KEY:crypto.randomUUID(),AWS_ENDPOINT_URL_S3:u,S3_ENDPOINT:u,...Object.fromEntries(o.map(f=>[pe(f)+"_BUCKET",f]))}),r.push({open(){l??=n(d,a,c)},close(){l?.close(),l=void 0}})}}catch(i){for(const o of r)o.close();throw i}return{environment:s,open(){for(const i of r)i.open()},close(){for(const i of r)i.close()}}}function qe(e){return e instanceof Error?e.message:String(e)}const Zd=new Promise(()=>{});function me(e,t){const{ms:n,signal:r}=t;if(r?.aborted)return Promise.resolve().then(()=>t.onAbort?t.onAbort():Hs());let s,i;const o=new Promise((c,a)=>{const l=(d,u)=>{try{c(d?d():u())}catch(f){a(f)}};n!==void 0&&(s=setTimeout(()=>l(t.onTimeout,tu),n)),r&&(i=()=>l(t.onAbort,Hs),r.addEventListener("abort",i,{once:!0}))});return Promise.race([e,o]).finally(()=>{clearTimeout(s),i&&r?.removeEventListener("abort",i)})}const Xd=()=>Zd,eu=(e,t)=>me(Xd(),{ms:e,onTimeout:()=>{},signal:t,onAbort:()=>{}});function tu(){throw new Error("Timed out.")}function Hs(){throw new Error("Cancelled.")}class dt extends Error{error;constructor(t){super(t.message),this.error=t,this.name="ServiceFailure"}}function Rn(e,t={}){const n=[],r=new Promise((s,i)=>{const o=()=>{let c=!1;for(const a of e){const l=a.readiness();if(l==="down")return i(new dt(a.failure()));l==="pending"&&(c=!0)}c||s()};for(const c of e)n.push(c.onChange(o));o()});return me(r,{signal:t.signal,ms:t.timeoutMs}).finally(()=>n.forEach(s=>s()))}function pr(){const e=new Set;return{on(t){return e.add(t),()=>e.delete(t)},emit(t){for(const n of[...e])try{n(t)}catch(r){queueMicrotask(()=>{throw r})}}}}function nu(e){const t=[];let n=0;return{push(r){t.length<e?t.push(r):(t[n]=r,n=(n+1)%e)},get size(){return t.length},*[Symbol.iterator](){for(let r=0;r<t.length;r++)yield t[(n+r)%t.length]}}}const ru=5e3;function su(e={}){const t=nu(Math.max(1,e.history??ru)),n=Math.max(1,e.readerBuffer??1e3),r=new Set;let s=!1;const i=(a,l)=>{if((a.controller.desiredSize??0)<=1){a.dropped+=1;return}a.dropped>0&&(a.controller.enqueue({serviceId:l.serviceId,source:"runtime",text:`${a.dropped} log lines dropped (reader fell behind).`,at:l.at}),a.dropped=0),a.controller.enqueue(l)},o=a=>{t.push(a);for(const l of r)l.wanted(a)&&i(l,a)},c=(a,l,d)=>o({serviceId:a,source:l,text:d,at:Date.now()});return{pipe(a,l){return(async()=>{let d,u="";try{for(d=l.getReader();;){const{value:f,done:p}=await d.read();if(p)break;const h=(u+f).split(/\r?\n/);u=h.pop()??"";for(const m of h)c(a,"output",m)}}catch(f){c(a,"runtime",`Output stopped: ${qe(f)}`)}finally{u&&c(a,"output",u),d?.releaseLock()}})()},note:(a,l)=>c(a,"runtime",l),recent(a,l){if(l<=0)return[];const d=[];for(const u of t)u.serviceId===a&&(d.push(u.text),d.length>l&&d.shift());return d},stream(a){let l;return new ReadableStream({start(d){l={wanted:u=>a===void 0||u.serviceId===a,controller:d,dropped:0};for(const u of t)l.wanted(u)&&d.enqueue(u);s?d.close():r.add(l)},cancel(){l&&r.delete(l)}},new CountQueuingStrategy({highWaterMark:n}))},close(){s=!0;for(const a of r)a.controller.close();r.clear()}}}function iu(){let e;return{get pending(){return e!==void 0},schedule(t,n){clearTimeout(e),e=setTimeout(()=>{e=void 0,n()},t)},cancel(){clearTimeout(e),e=void 0}}}const Ce=(e,t)=>me(e.wait(),{ms:t,onTimeout:()=>{}});async function ou(e,t){if(e.checkpoint){const r=Date.now()+t,s=()=>Math.max(0,r-Date.now());await me(e.checkpoint().catch(()=>{}),{ms:s(),onTimeout:()=>{}});const i=await Ce(e,s());if(i!==void 0)return i}e.kill("SIGTERM");const n=await Ce(e,t);return n!==void 0?n:(e.kill("SIGKILL"),Ce(e,t))}function Vs(e,t,n=!1){e?.killApplication(t.applicationId,n?void 0:t.serviceId)}function au(e){return e.kill("SIGKILL"),e.output.cancel().catch(()=>{}),e.wait()}async function cu(e,t){e.controller.abort();let n=e.handle;if(!n&&e.handlePromise&&(n=await me(e.handlePromise.catch(()=>{}),{ms:t,onTimeout:()=>{}}),!n)){e.abandoned=!0;return}if(n)return e.exitCode===void 0&&await ou(n,t),n}function lu(e,t){return t===void 0?`Exited with code ${e}.`:new RegExp(`^Exited with code ${e}\\b`).test(t)?t:`Exited with code ${e} before ready: ${t}`}function du(e){const{spec:t,logs:n}=e,r=re(t),s=fc(t),i=r.timeoutMs??e.readinessTimeoutMs,o=pr(),c=xc(t.id,w=>{e.onStateChange(w),o.emit()}),a=iu(),l=(w,P,O=!1,U)=>({serviceId:t.id,phase:w,message:P,exitCode:U,willRestart:O});let d,u,f=!1,p=!1,h=0,m=0,$,g,y,v,b=l("stopped","Not started.");function S(){const w={controller:new AbortController};d=w,u=w,f=!1,T(w)}async function T(w){c.transition("preparing");try{await Rn(e.dependencies(),{signal:w.controller.signal,timeoutMs:e.dependencyTimeoutMs})}catch(M){const Z=M instanceof dt?`Dependency "${M.error.serviceId}" is not available: ${M.error.message}`:`Dependencies not ready: ${qe(M)}`;return C(w,{phase:"dependency",message:Z})}if(d!==w)return;const P=e.registry.resolve(t);if(!P.ok)return C(w,{phase:"declined",message:P.reason});if(g&&await me(g,{ms:e.stopTimeoutMs,onTimeout:()=>{},signal:w.controller.signal,onAbort:()=>{}}),d!==w)return;c.transition("starting");let O;try{w.handlePromise=Promise.resolve(P.provider.start(t,{env:e.env,signal:w.controller.signal,security:e.security,projectId:e.projectId})),O=await w.handlePromise}catch(M){return C(w,{phase:"start",message:qe(M)})}if(w.handle=O,d!==w){w.abandoned?g=au(O):O.output.cancel().catch(()=>{});return}w.drained=n.pipe(t.id,O.output),g=O.wait();const U=O.wait().then(async M=>(w.exitCode=M,y=M,await A(w,M),M));U.then(M=>R(w,M));try{const M=r.kind==="exit-zero"?O.ready().then(()=>L(w,O,U)):O.ready();await me(M,{ms:i,onTimeout:()=>{throw new Error(`Not ready after ${i}ms (${r.kind} readiness).`)},signal:w.controller.signal})}catch(M){if(d!==w)return;const Z=qe(M);if(w.exitCode!==void 0||await Ce(O,0)!==void 0){w.readinessReason=Z;return}return d!==w?void 0:C(w,{phase:"readiness",message:Z})}d===w&&E(w)}async function L(w,P,O){(w.exitCode!==void 0||await Ce(P,0)!==void 0)&&await O}function A(w,P){const O=w.drained;if(!O)return Promise.resolve();const U=e.stopTimeoutMs,M=Z=>(n.note(t.id,`Output could not be read to its end: ${qe(Z)}`),!0);return w.outputDone??=me(O.then(()=>!0,M),{ms:U,onTimeout:()=>!1}).then(Z=>{Z||n.note(t.id,`Output did not end within ${U}ms of the exit (code ${P}); later lines may follow.`)})}function E(w){w.readyAt=Date.now(),v=void 0,c.transition("ready"),f=!0,c.transition("running"),w.completed&&k(w)}function R(w,P){if(d===w){if(r.kind==="exit-zero"&&P===0){w.completed=!0,c.state==="running"?k(w):c.state==="starting"&&E(w);return}C(w,{phase:"exit",message:lu(P,w.readinessReason),exitCode:P,clean:c.state==="running"&&P===0})}}function k(w){d=void 0,w.controller.abort(),n.note(t.id,"Completed."),c.transition("stopped")}function C(w,P){if(d!==w)return;d=void 0,w.controller.abort(),w.handle&&w.exitCode===void 0&&w.handle.kill("SIGKILL"),Vs(e.processes,e.security),w.readyAt!==void 0&&Date.now()-w.readyAt>=e.stableAfterMs&&(h=0);const U=P.phase==="declined"||P.phase==="dependency"?{restart:!1}:Nc(s,r.kind,P.exitCode??1,h,e.restart),M=l(P.phase,P.message,U.restart,P.exitCode);f=!1,b=M,U.restart&&a.schedule(U.delayMs,S),c.transition(P.clean?"stopped":"failed"),P.clean?n.note(t.id,"Exited with code 0."):(v=M,n.note(t.id,`Failed (${P.phase}): ${P.message}`),e.onError(M)),U.restart&&(h+=1,n.note(t.id,`Restarting in ${U.delayMs}ms (${s}, attempt ${h}).`))}async function F(){a.cancel();const w=d;if(d=void 0,f=!1,b=l("stopped","Stopped."),yn.has(c.state)){c.transition("stopping");const P=w?await cu(w,e.stopTimeoutMs):void 0;if(P&&(g=P.wait()),P&&w){const O=w.exitCode??await Ce(P,0);O!==void 0&&await A(w,O)}Vs(e.processes,e.security),c.transition("stopped")}else c.state==="failed"?c.transition("stopped"):o.emit()}const x={id:t.id,async start(){const w=m;if($&&await $,w!==m)throw new dt(l("stopped","Stopped before it started."));return!f&&!yn.has(c.state)&&!a.pending&&(h=0,S()),Rn([x])},stop(){return m+=1,$??=F().finally(()=>$=void 0),$},async restart(){p=!0;try{const w=x.stop(),P=m;if(await w,P!==m)throw new dt(l("stopped","Stopped while restarting."));h=0,S()}finally{p=!1,o.emit()}return Rn([x])},readiness:()=>f?"ready":yn.has(c.state)||a.pending||p?"pending":"down",failure:()=>b,onChange:w=>o.on(w),outputDrained:()=>u?.exitCode===void 0?Promise.resolve():A(u,u.exitCode),url:()=>d?.handle?.url(),database:()=>d?.handle?.database,snapshot:()=>({id:t.id,type:t.type,runtime:t.runtime,role:zt(t),state:c.state,port:t.port,url:d?.handle?.url(),restarts:h,exitCode:y,error:v})};return x}class Go extends Error{failures;constructor(t){super(`Services failed to start: ${t.map(n=>`${n.serviceId} (${n.message})`).join("; ")}`),this.failures=t,this.name="ApplicationStartError"}}const Pt={readinessTimeoutMs:12e4,dependencyTimeoutMs:6e5,stopTimeoutMs:5e3,stableAfterMs:1e4},uu=e=>"resolve"in e;async function zs(e){const n=(await Promise.allSettled(e.map(([,r])=>r))).flatMap((r,s)=>{if(r.status==="fulfilled")return[];const i=r.reason instanceof dt?r.reason.error:{serviceId:e[s][0],phase:"start",message:qe(r.reason),willRestart:!1};return i.phase==="stopped"?[]:[i]});if(n.length>0)throw new Go(n)}function fu(e){const t=e.name!==void 0,n=t?JSON.stringify(e.name):e.services.map(i=>`${i.id}\0${i.root??"/"}`).sort().join(""),r=Wr("sha256").digest(new TextEncoder().encode(n)),s=Array.from(r.subarray(0,8),i=>i.toString(16).padStart(2,"0")).join("");return`app:${e.projectId}:${t?"named-":""}${s}`}function ey(e,t){const n=so(e),r=uu(t.providers)?t.providers:Dc(t.providers),s=su({history:t.logHistory,readerBuffer:t.logReaderBuffer}),i=pr(),o=pr(),c=new Map;let a=!1;const l=fu(e),d=e.name!==void 0,u=(E,R)=>{const k=r.resolve(E);return k.ok?k.provider.databaseCredentials?.(E,R):void 0},f=(E,R)=>{const k=r.resolve(E);return k.ok?k.provider.databaseHttpEndpoint?.(E,R):void 0},p=t.processes??t.runtime,h=t.portPolicy??t.runtime.portPolicy,m=t.runtime.listenHttp?.bind(t.runtime),$=t.hostRelay&&m?zd({applicationId:l,services:e.services,relay:t.hostRelay,listen:m}):void 0,g=(E,R)=>{const k=$?.baseUrl(R.id,E);return k?{baseUrl:k}:void 0};let y;try{y=Jd(e,l,m);for(const E of n.startOrder){const R=n.dependenciesOf(E).map(k=>c.get(k));c.set(E,du({spec:e.services.find(k=>k.id===E),env:{...y.environment.get(E),...bc(e,E,{databaseCredentials:u,databaseHttpEndpoint:f,aiEndpoint:g})},registry:r,logs:s,onStateChange:k=>i.emit(k),onError:k=>o.emit(k),dependencies:()=>R,readinessTimeoutMs:t.readinessTimeoutMs??Pt.readinessTimeoutMs,dependencyTimeoutMs:t.dependencyTimeoutMs??Pt.dependencyTimeoutMs,stopTimeoutMs:t.stopTimeoutMs??Pt.stopTimeoutMs,restart:t.restart??{},stableAfterMs:t.stableAfterMs??Pt.stableAfterMs,security:Object.freeze({applicationId:l,serviceId:E}),projectId:e.projectId,processes:p}))}}catch(E){throw y?.close(),$?.close(),E}const v=E=>{const R=c.get(E);if(!R)throw new Error(`No service "${E}" in this application.`);return R},b=()=>{if(a)throw new Error("This application runtime was disposed.")};let S,T;const L=()=>{y.open(),$?.open(),S??=h.register(l,e),e.ingress?.routes.length&&(T??=t.runtime.registerIngress?.(l,e))},A=async()=>{const E=S;T?.(),T=void 0;for(const R of n.stopOrder)await v(R).stop();y.close(),$?.close(),!(d&&(!E||E!==S))&&(p.killApplication(l),d&&t.runtime.forgetApplication?.(l),S?.(),S=void 0)};return{projectId:e.projectId,applicationId:l,async start(){b();const E=jc(e.services,r);if(!E.ok){const R=E.declined.map(({serviceId:k,reason:C})=>({serviceId:k,phase:"declined",message:C,willRestart:!1}));throw R.forEach(k=>o.emit(k)),new Go(R)}L(),await zs(n.startOrder.map(R=>[R,v(R).start()]))},stop:A,async restart(E){b();const R=v(E);d&&L(),await zs([[E,R.restart()]])},async dispose(){a||(a=!0,await A(),$?.close(),d||t.runtime.forgetApplication?.(l),await Promise.all([...c.values()].map(E=>E.outputDrained())),s.close())},getService:E=>c.get(E)?.snapshot(),listServices:()=>n.startOrder.map(E=>v(E).snapshot()),diagnostics:()=>Md(n.startOrder.map(E=>v(E).snapshot()),s),getUrl:E=>c.get(E)?.url(),logs:E=>s.stream(E),onStateChange:E=>i.on(E),onError:E=>o.on(E),database(E){const R=v(E);if(e.services.find(C=>C.id===E)?.type!=="database")throw new Error(`Service "${E}" is not a database.`);const k=async()=>R.database()??Promise.reject(new Error(`Database "${E}" is not running.`));return{export:async()=>(await k()).export(),import:async C=>(await k()).import(C),reset:async()=>(await k()).reset()}}}}function pu(e){return Promise.reject(new Error("Connection vault delivery is not implemented (ticket #6999)."))}async function*ty(e){const t=e.getReader();let n=!1;try{for(;;){const{done:r,value:s}=await t.read();if(r){n=!0;return}yield s}}finally{n||await t.cancel().catch(()=>{}),t.releaseLock()}}function ny(e,t){return{async*forwardAi(n){if(!t.has(n.resourceId))throw new Error(`AI resource "${n.resourceId}" is not available to this runtime.`);const r=t.get(n.resourceId),s=r&&r.length>0?r:void 0;if(s){if(n.models&&n.models.length>0&&!n.models.every(o=>s.includes(o)))throw new Error(`AI models for "${n.resourceId}" exceed this runtime's allowlist.`);const i=Wo(n.body,s);if(!i.ok)throw new Error(i.message)}yield*e.forwardAi({...n,...s?{models:n.models&&n.models.length>0?n.models:s}:{}})},connectionSecrets:pu}}const hu=e=>e>=200&&e<400,mu=(e,t)=>e.listProcesses?.().some(n=>n.ports.includes(t))??!1;function gu(e){return`fetch(${JSON.stringify(e)}).then((r) => { process.exitCode = r.status >= 200 && r.status < 400 ? 0 : 1; return r.body && r.body.cancel(); }, () => { process.exitCode = 1; });`}async function $u(e,t,n,r,s){const i=n.startsWith("/")?n:`/${n}`;if(e.request){const a=await me(e.request(t,{url:i},s?.identity),{ms:r,onTimeout:()=>{}}).catch(()=>{});return a!==void 0&&hu(a.status)}const o=e.run("node",["-e",gu(`http://localhost:${t}${i}`)],s&&{identity:s.identity,cwd:s.cwd});o.combinedOutput.cancel().catch(()=>{});const c=await Ce(o,r);return c===void 0&&o.kill("SIGKILL"),c===0}async function yu(e,t,n,r,s,i){for(;;){if(s.aborted)throw new Error(`Gave up waiting for http://localhost:${t}${n}.`);if(await $u(e,t,n,Math.max(r*4,2e3),i))return;await eu(r,s)}}const bu={docker:"Docker cannot run in the browser runtime.","docker-compose":"Docker cannot run in the browser runtime.",wrangler:'`wrangler dev` needs workerd (Miniflare), which cannot run in the browser runtime. Give the service "runtime": "workers" to run the Worker without it.',miniflare:"Miniflare needs workerd, which cannot run in the browser runtime.",nuxt:Ns,nuxi:Ns},wu={port:!0,http:!0,"exit-zero":!0,started:!0,query:!1},Ho=e=>e.replace(/\\/g,"/").split("/").pop()??e,vu=new Set(["bfsh","sh","bash"]),_u=8;function Vo(e,t,n=0){const r=t.indexOf("-c");return!(vu.has(Ho(e))&&r>=0)||n>=_u?[e,...t]:lo(t[r+1]??"").flatMap(([i="",...o])=>Vo(i,o,n+1))}function ku(e){if(e.type!=="application")return{ok:!1,reason:`The node runtime runs application services; "${e.id}" is a ${e.type} service.`};const t=re(e).kind;if(!wu[t])return{ok:!1,reason:`"${t}" readiness is for databases; service "${e.id}" runs on node.`};for(const n of Vo(e.command??"",e.args??[])){const r=bu[Ho(n)];if(r)return{ok:!1,reason:r}}return{ok:!0}}function wt(e,t={}){const n=t.probeIntervalMs??250;return{id:"node",accepts:ku,start(r,s){const i=re(r),o=r.port;if(o!==void 0&&(i.kind==="port"||i.kind==="http")&&mu(e,o))throw new Error(`Port ${o} is already in use by another process.`);let c,a;const l=new Promise(b=>a=b),d=b=>{b.port===o&&(c=b.url,a())},u=[e.onServerListening(d),e.onPortChange(b=>b.type==="open"?d(b):b.port===o&&(c=void 0))],f={identity:s.security,cwd:r.root??"/"};let p;try{p=e.run(r.command,r.args??[],{...f,env:s.env})}catch(b){throw u.forEach(S=>S()),b}const h=new AbortController,m=()=>h.abort();s.signal.addEventListener("abort",m,{once:!0});const $=p.wait().then(b=>(c=void 0,u.forEach(S=>S()),m(),s.signal.removeEventListener("abort",m),b)),g=b=>$.then(S=>{throw new Error(`Exited with code ${S} before ${b}.`)});let y;const v=()=>{switch(i.kind){case"port":return Promise.race([l,g(`opening port ${o}`)]);case"http":return Promise.race([l.then(()=>yu(e,o,i.path,n,h.signal,f)),g(`answering ${i.path}`)]);case"exit-zero":return $.then(b=>{if(b!==0)throw new Error(`Exited with code ${b}.`)});case"started":return Promise.resolve();case"query":return Promise.reject(new Error('The node runtime cannot check "query" readiness.'))}};return{output:p.combinedOutput,ready:()=>y??=v(),wait:()=>$,kill:b=>p.kill(b),...t.controls?.(r,p),url:()=>c}}}}const fn=196608,Eu=80877103,Su=80877104,Tu=80877102,xu=112,zo=new TextEncoder;function vt(e,...t){const n=t.map(o=>{if(typeof o=="string")return zo.encode(`${o}\0`);if(typeof o=="number"){const c=new Uint8Array(4);return new DataView(c.buffer).setInt32(0,o),c}return o}),r=n.reduce((o,c)=>o+c.length,4),s=new Uint8Array(1+r);s[0]=e.charCodeAt(0),new DataView(s.buffer).setInt32(1,r);let i=5;for(const o of n)s.set(o,i),i+=o.length;return s}const Fe=vt,Pu=()=>vt("R",3);function Ou(e,t,n="FATAL"){const r=(s,i)=>zo.encode(`${s}${i}\0`);return vt("E",r("S",n),r("V",n),r("C",e),r("M",t),new Uint8Array([0]))}const Au=e=>vt("Q",e),Cu=()=>vt("S");class Xt extends Error{fields;constructor(t){super(t.M??"database error"),this.fields=t}}const Ko=new TextEncoder,zr=new TextDecoder,qt=e=>{const t=new Uint8Array(2);return new DataView(t.buffer).setInt16(0,e),t},Ru=e=>Fe("p",e);function Iu(e){const t=Ko.encode(`user\0${e.user}\0database\0${e.database}\0application_name\0neon-http\0\0`),n=new Uint8Array(8+t.length),r=new DataView(n.buffer);return r.setInt32(0,n.length),r.setInt32(4,fn),n.set(t,8),n}function Ks(e){const t={};for(let n=0;n<e.length&&e[n]!==0;){const r=e.indexOf(0,n+1);t[String.fromCharCode(e[n])]=zr.decode(e.subarray(n+1,r)),n=r+1}return t}function Qo(e,t){const n=e.indexOf(0,t);return[zr.decode(e.subarray(t,n)),n+1]}function Nu(e){const t=new DataView(e.buffer,e.byteOffset,e.byteLength),n=[];let r=2;for(let s=0;s<t.getInt16(0);s++){const[i,o]=Qo(e,r);n.push({name:i,tableID:t.getInt32(o),columnID:t.getInt16(o+4),dataTypeID:t.getInt32(o+6),dataTypeSize:t.getInt16(o+10),dataTypeModifier:t.getInt32(o+12),format:"text"}),r=o+18}return n}function Du(e){const t=new DataView(e.buffer,e.byteOffset,e.byteLength),n=[];let r=2;for(let s=0;s<t.getInt16(0);s++){const i=t.getInt32(r);r+=4,n.push(i<0?null:zr.decode(e.subarray(r,r+i))),i>0&&(r+=i)}return n}function ju(e){const t=/^(?:SELECT|INSERT|UPDATE|DELETE|MERGE|FETCH|MOVE|COPY)\b.*?(\d+)$/.exec(e);return t?Number(t[1]):null}function Qs(e){const t=[];let n=[],r=[];for(const{type:s,body:i}of e)if(s==="T")n=Nu(i);else if(s==="D")r.push(Du(i));else if(s==="C"){const[o]=Qo(i,0);t.push({command:o.split(" ")[0]??o,rowCount:ju(o),fields:n,rows:r}),n=[],r=[]}return t}function Lu(e){const t=[qt(0),qt(e.length)];for(const n of e)if(n==null)t.push(-1);else{const r=Ko.encode(typeof n=="object"?JSON.stringify(n):String(n));t.push(r.length,r)}return t.push(qt(0)),Fe("B","","",...t)}function Mu(e,t){const n=[Fe("P","",e,qt(0)),Lu(t),Fe("D",new Uint8Array([80]),""),Fe("E","",0),Cu()],r=new Uint8Array(n.reduce((i,o)=>i+o.length,0));let s=0;for(const i of n)r.set(i,s),s+=i.length;return r}class Kr{channel;login;buffer=new Uint8Array(0);reply=[];pending;closed=!1;constructor(t,n){this.channel=t,this.login=n,t.onData(r=>this.receive(r)),t.onClose(()=>this.fail(new Error("The database connection closed.")))}static async open(t,n){const r=new Kr(t,n);try{await r.exchange(Iu(n))}catch(s){throw r.close(),s}return r}async simple(t){return Qs(await this.exchange(Au(t)))}async execute(t,n=[]){const[r]=Qs(await this.exchange(Mu(t,n)));return r??{command:"",rowCount:null,fields:[],rows:[]}}close(){this.closed||(this.closed=!0,this.channel.send(Fe("X")),this.channel.close())}exchange(t){return this.closed?Promise.reject(new Error("The database connection is closed.")):new Promise((n,r)=>{this.pending={resolve:n,reject:r},this.channel.send(t)})}fail(t){this.closed=!0,this.channel.close();const n=this.pending;this.pending=void 0,n?.reject(t)}receive(t){const n=new Uint8Array(this.buffer.length+t.length);n.set(this.buffer),n.set(t,this.buffer.length);let r=0;for(;n.length-r>=5;){const s=new DataView(n.buffer,n.byteOffset+r+1,4).getInt32(0);if(n.length-r<1+s)break;const i={type:String.fromCharCode(n[r]),body:n.slice(r+5,r+1+s)};r+=1+s,this.handle(i)}this.buffer=n.slice(r)}handle(t){if(t.type==="R"&&new DataView(t.body.buffer,t.body.byteOffset).getInt32(0)===3){this.channel.send(Ru(this.login.password));return}if(t.type==="E"){const i=Ks(t.body);if(i.S==="FATAL")return this.fail(new Xt(i))}if(this.reply.push(t),t.type!=="Z")return;const n=this.reply;this.reply=[];const r=this.pending;this.pending=void 0;const s=n.find(i=>i.type==="E");s?r?.reject(new Xt(Ks(s.body))):r?.resolve(n)}}const Uu=16*1024*1024,qu={ReadUncommitted:"READ UNCOMMITTED",ReadCommitted:"READ COMMITTED",RepeatableRead:"REPEATABLE READ",Serializable:"SERIALIZABLE"},hr=new TextEncoder,Bu=new TextDecoder,Fu="neon-connection-string";function oe(e,t){const n=hr.encode(JSON.stringify(t));return{status:e,headers:{"content-type":"application/json","content-length":String(n.length)},body:new ReadableStream({start(r){r.enqueue(n),r.close()}})}}function Wu(e){if(e instanceof Xt){const{M:t,C:n,S:r,D:s,H:i,P:o,s:c,t:a,c:l,d,n:u}=e.fields,f=Object.entries({message:t,code:n,severity:r,detail:s,hint:i,position:o,schema:c,table:a,column:l,dataType:d,constraint:u}).filter(([,p])=>p!==void 0);return{status:400,body:Object.fromEntries(f)}}return{status:400,body:{message:e instanceof Error?e.message:String(e)}}}const Ys=()=>oe(401,{message:"Invalid connection string or credentials."});function Gu(e){if(e)try{const t=new URL(e),n=decodeURIComponent(t.pathname.replace(/^\//,""));return!/^postgres(ql)?:$/.test(t.protocol)||!t.username||!n?void 0:{user:decodeURIComponent(t.username),password:decodeURIComponent(t.password),database:n}}catch{return}}const We=(e,t)=>{const n=t.toLowerCase();for(const[r,s]of Object.entries(e.headers))if(r.toLowerCase()===n)return s};function Js(e,t){const n=t?e.rows:e.rows.map(r=>Object.fromEntries(e.fields.map((s,i)=>[s.name,r[i]])));return{command:e.command,rowCount:e.rowCount,rows:n,rowAsArray:t,fields:e.fields}}function Hu(e){const t=r=>typeof r=="object"&&r!==null&&typeof r.query=="string"&&(r.params===void 0||Array.isArray(r.params));if(t(e))return{statements:[e],batch:!1};const n=e?.queries;if(Array.isArray(n)&&n.every(t))return{statements:n,batch:!0}}function Vu(e){const t=We(e,"Neon-Batch-Isolation-Level");let n="BEGIN";if(t!==void 0){const r=qu[t];if(!r)return;n+=` ISOLATION LEVEL ${r}`}return We(e,"Neon-Batch-Read-Only")==="true"&&(n+=" READ ONLY"),We(e,"Neon-Batch-Deferrable")==="true"&&(n+=" DEFERRABLE"),n}function zu(e,t){const n=e.body??new Uint8Array;if(n.length>t)return"too-large";try{return JSON.parse(Bu.decode(n))}catch{return"invalid"}}function Ku(e){const t=e.maxRequestBytes??Uu;return{http:async s=>{const i=s.url.split("?")[0];if(i!=="/sql")return oe(404,{message:`No such endpoint: ${i}.`});if(s.method!=="POST")return oe(405,{message:"Use POST."});const o=Gu(We(s,Fu));if(!o)return Ys();const c=zu(s,t);if(c==="too-large")return oe(413,{message:"The request is too large."});const a=c==="invalid"?void 0:Hu(c);if(!a)return oe(400,{message:'Expected {"query", "params"} or {"queries": [...]}.'});const l=a.batch?Vu(s):void 0;if(a.batch&&!l)return oe(400,{message:"Unknown Neon-Batch-Isolation-Level."});const d=We(s,"Neon-Array-Mode")==="true";let u;try{u=await Kr.open(e.connect(),o)}catch(f){return f instanceof Xt?Ys():oe(503,{message:"The database is not available."})}try{if(!a.batch)return oe(200,Js(await u.execute(a.statements[0].query,a.statements[0].params),d));await u.simple(l);try{const f=[];for(const p of a.statements)f.push(await u.execute(p.query,p.params));return await u.simple("COMMIT"),oe(200,{results:f.map(p=>Js(p,d))})}catch(f){throw await u.simple("ROLLBACK").catch(()=>{}),f}}catch(f){const{status:p,body:h}=Wu(f);return oe(p,h)}finally{u.close()}},upgrade:(s,i)=>{const o=We(s,"Sec-WebSocket-Key");if(s.url.split("?")[0]!=="/v2"||!o)return i.send(hr.encode(`HTTP/1.1 404 Not Found\r
Content-Length: 0\r
Connection: close\r
\r
`)),i.close();i.send(hr.encode(`HTTP/1.1 101 Switching Protocols\r
Upgrade: websocket\r
Connection: Upgrade\r
Sec-WebSocket-Accept: ${pd(o)}\r
\r
`));const c=e.connect(),a=new md;let l=!0;const d=(u=1e3)=>{l&&(l=!1,i.send(xn(we.close,hd(u))),i.close(),c.close())};c.onData(u=>l&&i.send(xn(we.binary,u))),c.onClose(()=>d()),i.onClose(()=>{l=!1,c.close()}),i.onData(u=>{for(const f of a.push(u))if(f.opcode===we.binary||f.opcode===we.continuation)c.send(f.payload);else if(f.opcode===we.ping)i.send(xn(we.pong,f.payload));else{if(f.opcode===we.close)return d();if(f.opcode===we.text)return d(1003)}})}}}const Qu=e=>{globalThis.crypto.getRandomValues(e)},Zs=(e,t)=>{const n=new Uint8Array(t);return e(n),Yu(n)},Yu=e=>[...e].map(t=>t.toString(16).padStart(2,"0")).join("");function Ju(e,t){let n=e.length^t.length;for(let r=0;r<Math.max(e.length,t.length);r++)n|=(e.charCodeAt(r)|0)^(t.charCodeAt(r)|0);return n===0}const In=e=>`${e.port??""}/${e.id}`;class Zu{random;logins=new Map;constructor(t=Qu){this.random=t}issue(t,n){if(!Lr(n,t))return;const r=In(t);let s=this.logins.get(r);s||this.logins.set(r,s=new Map);let i=s.get(n.id);return i||(i={user:`${n.id.toLowerCase().replace(/[^a-z0-9]/g,"_")}_${Zs(this.random,4)}`,password:Zs(this.random,24),clientServiceId:n.id},s.set(n.id,i)),{user:i.user,password:i.password}}issuedTo(t,n){return this.logins.get(In(t))?.has(n)??!1}verify(t,n,r){for(const s of this.logins.get(In(t))?.values()??[])if(s.user===n)return Ju(r,s.password)?s.clientServiceId:void 0}}const Xs=e=>!Cc(e.applicationId);function Xu(e,t){const n=eo(t,t.database);return({caller:r,user:s,database:i})=>!r||!Xs(r)&&!e.issuedTo(t,r.serviceId)?xe("db.service_not_allowed"):{allow:!0,verify(o){const c=e.verify(t,s,o);return c===void 0?xe("db.auth_failed"):!Xs(r)&&c!==r.serviceId?xe("db.service_not_allowed"):i===n?Lt:xe("db.not_owner")}}}const ef=1e4,tf=1073741823,nf=new TextDecoder;class rf{started=!1;chunks=[];buffered=0;broken=!1;push(t){if(this.broken)return[];t.length&&(this.chunks.push(t),this.buffered+=t.length);const n=[];for(;;){const r=this.started?5:4;if(this.buffered<r)break;const s=this.peek(r),i=new DataView(s.buffer,s.byteOffset).getInt32(r-4),o=this.started?tf:ef;if(i<4||i>o){this.broken=!0,this.chunks=[],this.buffered=0,n.push({kind:"error",message:i<4?`Invalid message length ${i}.`:`${this.started?"Message":"Start-up packet"} of ${i} bytes exceeds the limit.`});break}const c=i+r-4;if(this.buffered<c)break;const a=this.take(c);if(this.started)n.push({kind:"message",type:a[0],bytes:a});else{const l=sf(a);n.push(l),l.code===fn&&(this.started=!0)}}return n}drain(){return this.take(this.buffered)}peek(t){const n=this.chunks[0];return n.length>=t?n.subarray(0,t):this.copy(t,!1)}take(t){return this.buffered-=t,this.copy(t,!0)}copy(t,n){const r=new Uint8Array(t);let s=0,i=0;for(;s<t;){const o=this.chunks[i],c=Math.min(o.length,t-s);r.set(o.subarray(0,c),s),s+=c,n?c===o.length?this.chunks.shift():this.chunks[0]=o.subarray(c):i++}return r}}function sf(e){const t=new DataView(e.buffer,e.byteOffset).getInt32(4),n={};if(t===fn){const r=nf.decode(e.subarray(8)).split("\0");for(let s=0;s+1<r.length&&r[s];s+=2)n[r[s]]=r[s+1]}return{kind:"startup",code:t,params:n,bytes:e}}const of=new Uint8Array([78]),af=new TextDecoder;function cf(e,t){switch(e){case"db.auth_failed":return["28P01",`password authentication failed for user "${t.user}"`];case"db.not_owner":return["3D000",`database "${t.database}" does not exist`];default:return["28000",`no access for user "${t.user}" to database "${t.database}": this service may not connect to it`]}}function lf(e){const t=new Uint8Array(e.reduce((r,s)=>r+s.length,0));let n=0;for(const r of e)t.set(r,n),n+=r.length;return t}function df(e){const{socket:t}=e,n=new rf;let r,s,i,o=!1;t.manualFlowControl();const c=()=>{o=!0,p(),h()},a=(m,$)=>{c(),t.send(Ou(m,$)),t.close()},l=m=>{e.refused?.(m,r),a(...cf(m,r))};let d;const u=m=>{const $=m.find(g=>g.kind==="error");if($?.kind==="error")return a("08P01",$.message);d=[s,...m.map(g=>g.kind==="message"?g.bytes:new Uint8Array),n.drain()],queueMicrotask(()=>{o||(c(),e.accepted(lf(d)))})},f=m=>{if(o)return;if(d)return void d.push(m);const $=n.push(m);for(let g=0;g<$.length;g++){const y=$[g];if(y.kind==="error")return a("08P01",y.message);if(y.kind==="startup"){if(y.code===Eu||y.code===Su){t.consumed(y.bytes.length),t.send(of);continue}if(y.code===Tu)return c(),t.close();if(y.code!==fn)return a("08P01",`Unsupported frontend protocol ${y.code>>>16}.${y.code&65535}.`);const T=y.params.user??"";r={caller:e.caller,user:T,database:y.params.database||T,applicationName:y.params.application_name},s=y.bytes;const L=e.authenticate(r);if(!L.allow)return l(L.reason);if(!L.verify)return u($.slice(g+1));i=L.verify,t.send(Pu());continue}if(!i||y.type!==xu)return a("08P01","Expected a password message during authentication.");t.consumed(y.bytes.length);const v=y.bytes.subarray(5),b=v.indexOf(0),S=i(af.decode(b<0?v:v.subarray(0,b)));return S.allow?u($.slice(g+1)):l(S.reason)}},p=t.onData(f),h=t.onClose(c);return{cancel:()=>!o&&a("57P01","terminating connection due to administrator command")}}class mr{kind;post;ends=new Map;constructor(t,n){this.kind=t,this.post=n}owns(t){return t.type===`${this.kind}-data`||t.type===`${this.kind}-ack`||t.type===`${this.kind}-close`}get size(){return this.ends.size}add(t,n){const{kind:r}=this;this.ends.set(t,n),n.manualFlowControl(),n.onData(s=>this.post({type:`${r}-data`,connId:t,data:s})),n.onConsumed(s=>this.post({type:`${r}-ack`,connId:t,bytes:s})),n.onClose(()=>{this.ends.delete(t)&&this.post({type:`${r}-close`,connId:t})})}receive(t){const n=this.ends.get(t.connId);t.type===`${this.kind}-data`?n?.send(t.data):t.type===`${this.kind}-ack`?n?.consumed(t.bytes):this.hangUp(t.connId)}hangUp(t){const n=this.ends.get(t);this.ends.delete(t),n?.close()}closeAll(t=!1){const n=[...this.ends.keys()];for(const r of n)this.hangUp(r),t&&this.post({type:`${this.kind}-close`,connId:r})}}function uf(e){const t=new Set;return e.onmessage=n=>{for(const r of t)r(n.data)},{post:n=>e.postMessage(n),onMessage:n=>{t.add(n)},close:()=>e.terminate()}}function ff(e){const t=new Set,n=new Map,r=new Map;let s=1,i=1,o;return e.onMessage(c=>{switch(c.type){case"db-ready":case"db-failed":o=c;for(const a of t)a.emit(c);return;case"db-log":case"db-reset":for(const a of t)a.emit(c);return;case"db-result":{const a=r.get(c.callId);return r.delete(c.callId),a?.link.emit({...c,callId:a.id})}default:{const a=n.get(c.connId);return a?(c.type==="db-conn-close"&&(n.delete(c.connId),a.link.connections.delete(a.id)),a.link.emit({...c,connId:a.id})):void 0}}}),{subLink(){const c=new Set,a={emit:d=>c.forEach(u=>u(d)),connections:new Map};t.add(a);let l=!1;return{post(d){if(l||d.type==="database-open")return;if(d.type==="db-call"){const f=i++;return r.set(f,{link:a,id:d.callId}),e.post({...d,callId:f})}let u=a.connections.get(d.connId);d.type==="db-conn-open"&&(u=s++,a.connections.set(d.connId,u),n.set(u,{link:a,id:d.connId})),u!==void 0&&(d.type==="db-conn-close"&&(a.connections.delete(d.connId),n.delete(u)),e.post({...d,connId:u}))},onMessage(d){c.add(d),o&&queueMicrotask(()=>d(o))},close(){if(!l){l=!0,t.delete(a);for(const d of a.connections.values())n.delete(d),e.post({type:"db-conn-close",connId:d});a.connections.clear();for(const[d,u]of r)u.link===a&&r.delete(d)}}}}}}const Yo=e=>`bfwc-database:${e}`,Jo=()=>globalThis.crypto?.randomUUID?.()??`${Date.now()}-${Math.random()}`;function pf(e,t,n){const r=new e(Yo(t)),s=new Set,i=d=>s.forEach(u=>u(d));let o,c=[],a=!1;const l=d=>r.postMessage(d);return r.onmessage=d=>{const u=d.data;if(u.from!==n)if(u.kind==="owner"){if(o===u.from)return;o!==void 0&&i({type:"db-reset"}),o=u.from,l({kind:"hello",from:n});const f=c;c=[];for(const p of f)l({kind:"to-owner",from:n,to:o,message:p})}else u.kind==="owner-gone"&&u.from===o?(o=void 0,i({type:"db-reset"})):u.kind==="to-tab"&&u.to===n&&u.from===o&&i(u.message)},l({kind:"hello",from:n}),{post(d){a||(o===void 0?c.push(d):l({kind:"to-owner",from:n,to:o,message:d}))},onMessage:d=>{s.add(d)},close(){a||(a=!0,o!==void 0&&l({kind:"bye",from:n,to:o}),r.close())}}}function hf(e,t,n,r){const s=new e(Yo(t)),i=new Map,o=a=>s.postMessage(a),c=a=>{let l=i.get(a);return l||(l=r.subLink(),l.onMessage(d=>o({kind:"to-tab",from:n,to:a,message:d})),i.set(a,l)),l};return s.onmessage=a=>{const l=a.data;l.from!==n&&(l.kind==="hello"?(o({kind:"owner",from:n}),c(l.from)):l.kind==="to-owner"&&l.to===n?c(l.from).post(l.message):l.kind==="bye"&&l.to===n&&(i.get(l.from)?.close(),i.delete(l.from)))},o({kind:"owner",from:n}),{close(){for(const a of i.values())a.close();i.clear(),o({kind:"owner-gone",from:n}),s.close()}}}const en=new WeakMap;function mf(e,t){return en.get(e)?.has(t)??!1}function gf(e,t){let n=en.get(e);n||(n=new Set,en.set(e,n)),n.add(t)}function ei(e,t){en.get(e)?.delete(t)}function Nn(e,t,n,r){return new Promise(s=>{if(mf(e,t)){s(void 0);return}let i;try{i=n===void 0?e.open(t):e.open(t,n)}catch{s(void 0);return}let o=!1;i.onupgradeneeded=()=>{const c=i.result;c.objectStoreNames.contains(r)||c.createObjectStore(r)},i.onsuccess=()=>{const c=i.result;if(o){c.close(),ei(e,t);return}c.onversionchange=()=>c.close(),s(c)},i.onerror=()=>{o&&ei(e,t),s(void 0)},i.onblocked=()=>{o||gf(e,t),o=!0,s(void 0)}})}function $f(e,t,n){let r=!1;const s=()=>{r||(r=!0,e.close(),n?.())};return e.onversionchange=s,e.onclose=s,{run(i,o){return new Promise((c,a)=>{let l,d;try{l=e.transaction(t,i)}catch(f){a(f);return}const u=()=>l.error??d?.error??new Error(`IndexedDB transaction on ${t} failed`);l.oncomplete=()=>c(d.result),l.onabort=()=>a(u()),l.onerror=()=>a(u());try{d=o(l.objectStore(t))}catch(f){try{l.abort()}catch{}a(f)}})},close:s}}async function yf(e,t,n){if(!e)return;let r=await Nn(e,t.dbName,t.version,t.storeName);if(!(!r&&(r=await Nn(e,t.dbName,void 0,t.storeName),!r))){if(!r.objectStoreNames.contains(t.storeName)){const s=r.version+1;if(r.close(),r=await Nn(e,t.dbName,s,t.storeName),!r||!r.objectStoreNames.contains(t.storeName))return}return $f(r,t.storeName,n)}}function Zo(e,t){let n;return()=>{if(n)return n;const r=yf(e,t,()=>{n===r&&(n=void 0)});return n=r,r.then(s=>{!s&&n===r&&(n=void 0)}),r}}class bf extends Error{database;constructor(t){super(`"${t}" is persistent, and persistent databases and runtimes need the Web Locks API (navigator.locks) to keep one tab in charge of them. This browser lacks it; use persistent: false here.`),this.database=t,this.name="DatabaseCoordinationError"}}const wf="bfwc-",ti=(e,t=wf)=>`${t}${e}`,vf={dbName:"bfwc-runtime-leases",storeName:"leases",version:1},ni={kind:"owned-elsewhere"};function _f(e=globalThis.indexedDB){const t=Zo(e,vf);return{async advance(n,r){const s=await t();if(!s)throw new Error(`The fencing token of "${n}" cannot be kept: IndexedDB is unavailable or blocked.`);const i=await s.run("readonly",c=>c.get(n)),o={formatVersion:1,runtimeId:n,fencingToken:(i?.fencingToken??0)+1,holder:r,updatedAt:Date.now()};return await s.run("readwrite",c=>c.put(o,n)),o}}}let kf;const Ef=()=>kf??=_f();async function Sf(e,t,n=Ef()){if(!e)throw new bf(t);const r=Jo(),s=new AbortController;let i=ni,o,c=!1,a;const l=async p=>{if(!p||c)return!1;const{fencingToken:h}=await n.advance(t,r);return c?!1:(i={kind:"owner",fencingToken:h},!0)},d=()=>new Promise(p=>o=p);let u=Promise.resolve();return await new Promise((p,h)=>{u=e.request(ti(t),{ifAvailable:!0},async m=>{const $=await l(m);p($),$&&await d()}),u.catch(h)})||(u=e.request(ti(t),{signal:s.signal},async p=>{await l(p)&&(queueMicrotask(()=>a?.()),await d())}).catch(p=>{s.signal.aborted||console.error(`[bfwc] Could not take the lease on "${t}":`,p)})),{get state(){return i},onOwner(p){a=p},release(){return c=!0,i=ni,s.abort(),o?.(),u.then(()=>{})},assertFence:p=>i.kind==="owner"&&i.fencingToken===p}}async function Tf(e,t){const n=await Sf(e,`database:${t}`);return{get owner(){return n.state.kind==="owner"},onOwner:r=>n.onOwner(r),release:()=>n.release()}}const xf=()=>globalThis.navigator?.locks;async function Pf(e){const t=e.dataDir.startsWith("idb://"),n=e.dataDir.slice(6),r=e.BroadcastChannel??globalThis.BroadcastChannel,s=t?await Tf(e.locks??xf(),n):void 0,i=Jo();let o,c,a,l="follower";const d=new mr("db-conn",x=>o?.post(x)),u=new Map;let f=1,p=1,h=!1,m;const $=new Promise(x=>m=x);let g;const y=new Promise((x,w)=>g={resolve:x,reject:w});y.catch(()=>{});const v=new Set,b=(x,w)=>{if(h)return x.close();const P=df({socket:x,caller:w,authenticate:e.authenticate,refused:(O,U)=>{v.delete(P);try{e.onRefused?.(O,w,{database:U?.database,claimedApplicationName:U?.applicationName})}catch{}},accepted:O=>{if(v.delete(P),h)return x.close();const U=f++;d.add(U,x),o?.post({type:"db-conn-open",connId:U}),o?.post({type:"db-conn-data",connId:U,data:O})}});v.add(P),x.onClose(()=>v.delete(P))},S=()=>{for(const x of[...v])x.cancel();v.clear()},T=x=>{const[w,P]=Yt();return b(P,x),w};let L;try{L=e.listen(e.port,b,e.owner,e.web?.(T))}catch(x){throw s?.release(),x}const A=x=>{d.closeAll();for(const w of u.values())w.reject(new Error(x));u.clear()},E=x=>{switch(x.type){case"db-ready":return g.resolve();case"db-failed":return e.log?.(`PGlite failed to start: ${x.message}`),g.reject(new Error(x.message)),l==="owner"?void C(1,x.message):void 0;case"db-log":return e.log?.(x.text);case"db-reset":return e.log?.("The tab that owned the database closed it; reconnecting through the next owner."),A("The database moved to another tab.");case"db-result":{const w=u.get(x.callId);return u.delete(x.callId),x.ok?w?.resolve(x.value):w?.reject(new Error(x.message))}default:return d.receive(x)}},R=x=>{o?.close(),A("The database moved to another tab."),o=x,x.onMessage(w=>o===x&&E(w))},k=()=>{if(h)return;l="owner",c=e.createWorker(),c.onerror=P=>{e.log?.(`The database Worker failed: ${P?.message??"unknown error"}`),C(1,"The database Worker failed.")};const x=uf(c),w=ff(x);R(w.subLink()),x.post({type:"database-open",dataDir:e.dataDir,relaxedDurability:e.relaxedDurability,pgliteUrl:e.pgliteUrl,extensions:e.extensions,idleInTransactionTimeoutMs:e.idleInTransactionTimeoutMs}),t&&r&&(a=hf(r,n,i,w))},C=async(x,w)=>{h||(h=!0,L.close(),S(),A(w),g.reject(new Error(w)),a?.close(),o?.close(),c?.terminate(),await s?.release(),m(x))},F=x=>{if(h)return Promise.reject(new Error("The database is closed."));const w=p++;return new Promise((P,O)=>{u.set(w,{resolve:P,reject:O}),o?.post({type:"db-call",callId:w,operation:x})})};return!s||s.owner?k():(r&&R(pf(r,n,i)),s.onOwner(k)),{port:L.port,get role(){return l},booted:y,closed:$,connect:T,query:x=>F({op:"query",sql:x}),export:()=>F({op:"export"}),import:async x=>{await F({op:"import",data:x})},reset:async()=>{await F({op:"reset"})},async close(){if(!h){if(L.close(),d.closeAll(!0),S(),l==="owner"){let x;const w=F({op:"close"}).then(()=>!0,()=>!0),P=new Promise(U=>x=setTimeout(()=>U(!1),e.closeTimeoutMs??5e3)),O=await Promise.race([w,P]);if(clearTimeout(x),!O)return C(137,"The database did not close in time.")}await C(0,"The database is closed.")}},terminate:()=>{C(137,"The database was terminated.")}}}const Of=new Set(["postgres","postgresql"]),Af=new Set(["query","port"]);function Dn(e){const t=r=>({ok:!1,reason:r});if(e.type!=="database"||!e.database)return t(`The pglite runtime runs database services; "${e.id}" is a ${e.type} service.`);if(!Of.has(e.database.engine.toLowerCase()))return t(`PGlite is Postgres; database "${e.id}" uses ${e.database.engine}.`);if(e.database.provider!=="pglite")return t(`Database "${e.id}" asks for provider "${e.database.provider}", not pglite.`);if(e.port===void 0)return t(`Database "${e.id}" needs a port for its connections.`);const n=re(e).kind;return Af.has(n)?{ok:!0}:t(`A database is ready on "query" (or "port"), not "${n}".`)}function Cf(e,t){const n=encodeURIComponent(e);return`idb://bfwc-${n.length}-${n}-${encodeURIComponent(t)}`}function Rf(){let e,t=!0;return{stream:new ReadableStream({start:r=>{e=r},cancel:()=>{t=!1}}),write:r=>t&&e.enqueue(`${r}
`),close:()=>{t&&e.close(),t=!1}}}function ry(e,t={}){const n=new Zu(t.random);return{id:"pglite",accepts:Dn,databaseCredentials:(r,s)=>Dn(r).ok?n.issue(r,s):void 0,databaseHttpEndpoint:(r,s)=>e.listenService&&Dn(r).ok&&n.issuedTo(r,s.id)?{url:`http://localhost:${r.port}/sql`}:void 0,async start(r,s){const i=s.env.BUILDERFORCE_PROJECT_ID??"project",o=Rf(),c=e.security?.();let a;try{a=await Pf({createWorker:()=>e.createDatabaseWorker(),listen:(f,p,h,m)=>m&&e.listenService&&h?e.listenService(f,{connection:p,...m},h):e.listenTcp(f,p,h),web:f=>Ku({connect:()=>f(Ac)}),owner:s.security,authenticate:Xu(n,r),onRefused:(f,p,h)=>{o.write(`Refused a connection (${f}).`),c?.report(f,p,h)},port:r.port,dataDir:r.database.persistent?Cf(i,r.id):"memory://",relaxedDurability:t.relaxedDurability,pgliteUrl:t.pgliteUrl,extensions:r.database.extensions,idleInTransactionTimeoutMs:t.idleInTransactionTimeoutMs,closeTimeoutMs:t.closeTimeoutMs,locks:t.locks,BroadcastChannel:t.BroadcastChannel,log:f=>o.write(f)})}catch(f){throw o.close(),f}a.role==="follower"&&o.write("The database is open in another tab; connecting through it.");let l;const d=a.closed.then(f=>(o.close(),l??f));let u;return{output:o.stream,ready:()=>u??=Promise.race([a.booted.then(async()=>{re(r).kind==="query"&&await a.query("SELECT 1")}),d.then(f=>{throw new Error(`The database closed (code ${f}) before it was ready.`)})]),wait:()=>d,kill(f="SIGTERM"){l??=xo(f),f==="SIGKILL"?a.terminate():a.close()},url:()=>{},database:{export:()=>a.export(),import:f=>a.import(f),reset:()=>a.reset()}}}}}let jn;function If(e={}){return jn??=(async()=>{const t=await import("./browser-CTN0_tMi.js").then(function(r){return r.b}),n=e.wasmURL??`https://cdn.jsdelivr.net/npm/esbuild-wasm@${t.version}/esbuild.wasm`;return await t.initialize({wasmURL:n,worker:!0}),t})().catch(t=>{throw jn=void 0,t}),jn}async function Nf(e={}){return Hl(await If(e))}const Df=String.raw`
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
`,jf=String.raw`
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
`,Lf=String.raw`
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
`,Mf=String.raw`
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
`,Uf=String.raw`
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
`,qf=String.raw`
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
`,Qr="/.bfwc/shims",Xo=[{specifier:"cloudflare:workers",file:"cloudflare-workers.js",source:jf},{specifier:"@cloudflare/containers",file:"containers.js",source:Lf},{specifier:"bfwc:server",file:"server.js",source:Mf},{specifier:"bfwc:bindings",file:"bindings.js",source:Df},{specifier:"bfwc:store",file:"store.js",source:Uf},{specifier:"bfwc:websocket",file:"websocket.js",source:qf}],Bf=Object.fromEntries(Xo.map(e=>[e.specifier,`${Qr}/${e.file}`])),Ff=Object.fromEntries(Xo.map(e=>[`${Qr}/${e.file}`,e.source])),Wf=["workerd","worker","browser",...Fl.filter(e=>e!=="node")],ri=[".ts",".tsx",".mts",".js",".mjs",".cjs",".json"],Gf={".ts":"ts",".mts":"ts",".tsx":"tsx",".js":"js",".mjs":"js",".cjs":"js",".json":"json",".txt":"text",".html":"text",".sql":"text"},si=new Set(["assert","async_hooks","buffer","crypto","events","fs","http","https","net","os","path","perf_hooks","process","querystring","stream","string_decoder","timers","tls","url","util","zlib"]);function Hf(e){const t=e.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,n=>n.startsWith('"')?n:"");return JSON.parse(t.replace(/,(\s*[}\]])/g,"$1"))}function Vf(e,t){const n=t?e.readText(t):void 0;if(!t||!n)return[];const r=Hf(n).compilerOptions??{},s=q(H(t),r.baseUrl??".");return Object.entries(r.paths??{}).map(([o,c])=>{const a=o.endsWith("*"),l=(Array.isArray(c)?c:[]).filter(d=>typeof d=="string"&&!/\.d\.[cm]?ts$/.test(d));return{prefix:a?o.slice(0,-1):o,wildcard:a,targets:l.map(d=>q(s,a?d.replace(/\*$/,""):d))}}).sort((o,c)=>c.prefix.length-o.prefix.length)}function ii(e,t){if(e.isFile(t))return t;for(const r of ri)if(e.isFile(t+r))return t+r;const n=/\.[cm]?js$/.exec(t);if(n){for(const r of[".ts",".tsx",".mts"])if(e.isFile(t.slice(0,n.index)+r))return t.slice(0,n.index)+r}for(const r of ri)if(e.isFile(`${t}/index${r}`))return`${t}/index${r}`}function zf(e,t,n){const r=Vf(e,t);return{resolve:(i,o)=>{if(i in n)return{path:i};const c=Bf[i];if(c)return{path:c};if(i.startsWith("node:")||si.has(i))return{external:i.startsWith("node:")?i:`node:${i}`};if(i.startsWith("cloudflare:"))return;const a=o?H(o):"/";if(i.startsWith(".")||i.startsWith("/")){const l=ii(e,q(a,i));return l?{path:l}:void 0}for(const l of r)if(!(l.wildcard?!i.startsWith(l.prefix):i!==l.prefix))for(const d of l.targets){const u=ii(e,l.wildcard?d+i.slice(l.prefix.length):d);if(u)return{path:u}}try{const l=To(e,i,a,{conditions:Wf,isBuiltin:d=>si.has(d)});return"builtin"in l?{external:`node:${l.builtin}`}:{path:l.path}}catch{return}},load(i){const o=n[i]??Ff[i];if(o!==void 0)return{contents:o,loader:"js"};const c=e.readFile(i);if(c===void 0)throw new Error(`Cannot read ${i}.`);const a=Gf[/\.[^./]+$/.exec(i)?.[0]??""];if(!a)throw new Error(`The workers runtime cannot bundle ${i}: no loader for its extension.`);return{contents:c,loader:a}}}}async function Kf(e){const t=`${Qr}/entry.js`,n=zf(e.fs,e.tsconfig,{[t]:e.entrySource}),r=await e.bundler.bundle({entryPoints:[t],host:n,define:{},jsx:{runtime:"automatic",importSource:"react"},minify:!1}),s=r.entries[t]?.js;if(!s)throw new Error("The bundler produced no output for the Worker.");for(const i of r.files){const o=q(e.outDir,i.path);e.fs.mkdir(H(o)),e.fs.writeFile(o,i.contents)}return q(e.outDir,s)}/*!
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
 */function Qf(e,t){let n=e.slice(0,t).split(/\r?\n/);return[n.length,n.pop().length+1]}function Yf(e,t,n){let r=e.split(/\r?\n/),s="",i=(Math.log10(t+1)|0)+1;for(let o=t-1;o<=t+1;o++){let c=r[o-1];c&&(s+=o.toString().padEnd(i," "),s+=":  ",s+=c,s+=`
`,o===t&&(s+=" ".repeat(i+n+2),s+=`^
`))}return s}class D extends Error{line;column;codeblock;constructor(t,n){const[r,s]=Qf(n.toml,n.ptr),i=Yf(n.toml,r,s);super(`Invalid TOML document: ${t}

${i}`,n),this.line=r,this.column=s,this.codeblock=i}static x(t,n,r){throw new D(t,{toml:n.s,ptr:r??n.p})}}/*!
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
 */function ea(e){let t=e.p,n=e.s.charCodeAt(e.p++),r=n,s=n===39,i=n===e.s.charCodeAt(e.p)&&n===e.s.charCodeAt(e.p+1);i&&((n=e.s.charCodeAt(e.p+=2))===10?e.p++:n===13&&e.s.charCodeAt(e.p+1)===10&&(e.p+=2));let o="",c=e.p,a=0;for(;e.p<e.s.length;e.p++)if(n=e.s.charCodeAt(e.p),i&&(n===10||n===13&&e.s.charCodeAt(e.p+1)===10))a=a&&3;else if(n<32&&n!==9||n===127)D.x("control characters are not allowed in strings",e);else if((!a||a===3)&&n===r&&(!i||e.s.charCodeAt(e.p+1)===r&&e.s.charCodeAt(e.p+2)===r)){if(i&&(e.s.charCodeAt(e.p+3)===r&&e.p++,e.s.charCodeAt(e.p+3)===r&&e.p++),!a){let l=e.s.slice(c,e.p);o=o?o+l:l}return e.p+=i?3:1,o}else if(!a)!s&&n===92&&(o+=e.s.slice(c,c=e.p),a=1);else if(a===1)if(n===120||n===117||n===85){let l=e.p++-1,d=0,u=n===120?2:n===117?4:8;for(let f=0;f<u;f++,e.p++){let p=e.s.charCodeAt(e.p),h=p>=48&&p<=57?p-48:p>=65&&p<=70?p-65+10:p>=97&&p<=102?p-97+10:-1;h<0&&D.x("invalid non-hex character in unicode escape",e),d=d<<4|h}(d<0||d>1114111||d>=55296&&d<=57343)&&D.x("invalid unicode escape",e,l),o+=String.fromCodePoint(d),c=e.p--,a=0}else i&&(n===32||n===9)?a=2:(n===98?o+="\b":n===116?o+="	":n===110?o+=`
`:n===102?o+="\f":n===114?o+="\r":n===101?o+="\x1B":n===34?o+='"':n===92?o+="\\":D.x("unrecognised escape sequence",e),c=e.p+1,a=0);else n!==32&&n!==9&&(a===2&&D.x("invalid escape: only line-ending whitespace may be escaped",e,c),a=!s&&n===92?1:0,c=e.p);D.x("unfinished string",e,t)}/*!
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
 */let Jf=/^(\d{4}-\d{2}-\d{2})?[Tt ]?(?:(\d{2}):\d{2}(?::\d{2}(?:\.\d+)?)?)?(Z|z|[-+]\d{2}:\d{2})?$/i;class Be extends Date{#t=!1;#n=!1;#e=null;constructor(t,n,r){let s=!0,i=!0,o="Z",c;if(typeof t=="string")if(n)e:{if(n<3){if(+t.slice(11,13)>23){t="";break e}n===2?(o=null,t+="Z"):(c=t.charCodeAt(t.length-1))!==90&&c!==122&&(o=t.slice(t.length-6)),r&&(t=t.slice(0,10)+"T"+t.slice(11))}else n===4&&(t=+t.slice(0,2)>23?"":`0000-01-01T${t}Z`);s=n!==4,i=n!==3}else{let a=t.match(Jf);a?(a[1]||(s=!1,t=`0000-01-01T${t}`),i=!!a[2],i&&t[10]===" "&&(t=t.replace(" ","T")),a[2]&&+a[2]>23?t="":(o=a[3]||null,!o&&i&&(t+="Z"))):t=""}super(t),isNaN(this.getTime())||(this.#t=s,this.#n=i,this.#e=o)}isDateTime(){return this.#t&&this.#n}isLocal(){return!this.#t||!this.#n||!this.#e}isDate(){return this.#t&&!this.#n}isTime(){return this.#n&&!this.#t}isValid(){return this.#t||this.#n}toISOString(){let t=super.toISOString();if(this.isDate())return t.slice(0,10);if(this.isTime())return t.slice(11,23);if(this.#e===null)return t.slice(0,-1);if(this.#e==="Z"||this.#e==="z")return t;let n=+this.#e.slice(1,3)*60+ +this.#e.slice(4,6);return n=this.#e[0]==="-"?n:-n,new Date(this.getTime()-n*6e4).toISOString().slice(0,-1)+this.#e}static wrapAsOffsetDateTime(t,n="Z"){let r=new Be(t);return r.#e=n,r}static wrapAsLocalDateTime(t){let n=new Be(t);return n.#e=null,n}static wrapAsLocalDate(t){let n=new Be(t);return n.#n=!1,n.#e=null,n}static wrapAsLocalTime(t){let n=new Be(t);return n.#t=!1,n.#e=null,n}}/*!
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
 */function Y(e,t=10){return t===16?e>47&&e<58||e>64&&e<71||e>96&&e<103:e>47&&e<48+t}function gr(e,t){return e===32||e===9||e===10||e===13||t&&(e===t||e===44)||e===35}function Yr(e,t){let n=e.p,r=e.s.charCodeAt(e.p);if(r===91||r===123){e.d--||D.x("document contains excessively nested structures. aborting.",e);let s=r===91?np(e):tp(e);return e.d++,s}return r===34||r===39?ea(e):r===116?((e.s.charCodeAt(++e.p)!==114||e.s.charCodeAt(++e.p)!==117||e.s.charCodeAt(++e.p)!==101)&&D.x("invalid value",e,n),e.p++,!0):r===102?((e.s.charCodeAt(++e.p)!==97||e.s.charCodeAt(++e.p)!==108||e.s.charCodeAt(++e.p)!==115||e.s.charCodeAt(++e.p)!==101)&&D.x("invalid value",e,n),e.p++,!1):r===43||r===45?tn(e,e.p,e.s.charCodeAt(++e.p),44-r,t):e.s.charCodeAt(e.p+4)===45&&e.s.charCodeAt(e.p+7)===45?Zf(e,r,t):e.s.charCodeAt(e.p+2)===58?Xf(e,r,t):tn(e,e.p,r,0,t)}function tn(e,t,n,r,s){let i=n,o=0,c=!1;if(i===105)return(e.s.charCodeAt(++e.p)!==110||e.s.charCodeAt(++e.p)!==102)&&D.x("invalid value",e,t),e.p++,(r||1)/0;if(i===110)return(e.s.charCodeAt(++e.p)!==97||e.s.charCodeAt(++e.p)!==110)&&D.x("invalid value",e,t),e.p++,NaN;if(i===48){if(++e.p>=e.s.length||gr(i=e.s.charCodeAt(e.p),s))return e.bi===!0?0n:0;if(!r){if(i===120)return Ln(e,t,16,s);if(i===98)return Ln(e,t,2,s);if(i===111)return Ln(e,t,8,s)}i===46?o=2:i===101||i===69?o=4:D.x("illegal leading zero",e,t)}else Y(i)||D.x("invalid value",e,t);for(;++e.p<e.s.length&&(i=e.s.charCodeAt(e.p),!gr(i,s));)o||(o=1),i===95?(o&1||D.x("illegal underscore",e),o+=11,c=!0):o===1&&i===46?o=2:(o===1||o===3)&&(i===101||i===69)?o=4:o===4&&(i===43||i===45)?o=6:Y(i)?o>9?o-=11:o&1||o++:D.x("illegal character in numeric literal",e);if(!o){let l=(n-48)*(r||1);return e.bi===!0?BigInt(l):l}o&1||D.x("unfinished numeric value",e,t);let a=e.s.slice(t,e.p);return c&&(a=a.replaceAll("_","")),o>1?parseFloat(a):ta(e,a,10,t)}function Ln(e,t,n,r){let s,i=1;for(;++e.p<e.s.length&&(s=e.s.charCodeAt(e.p),!gr(s,r));)s===95?(i&1&&D.x("illegal underscore",e),i=3):Y(s,n)?i&1&&i--:D.x("illegal character in numeric literal",e);i&1&&D.x("unfinished numeric value",e);let o=e.s.slice(t+2,e.p);return i&&(o=o.replaceAll("_","")),ta(e,o,n,t)}function ta(e,t,n,r){if(e.bi!==!0)e:{let s=parseInt(t,n);if(!Number.isSafeInteger(s)){if(e.bi)break e;D.x("integer value cannot be represented losslessly",e,r)}return s}return BigInt(n===10?t:(n===2?"0b":n===8?"0o":"0x")+t)}function Zf(e,t,n){let r=e.p++,s;if(!Y(t)||!Y(e.s.charCodeAt(e.p++))||!Y(e.s.charCodeAt(e.p++))||!Y(e.s.charCodeAt(e.p++)))return tn(e,e.p=r,t,0,n);if(e.p+=5,Y(e.s.charCodeAt(e.p++))||D.x("invalid date-time: date part is malformed",e,r),e.p>=e.s.length||((t=e.s.charCodeAt(e.p))!==32||(s=!0,!Y(e.s.charCodeAt(e.p+1))))&&t!==84&&t!==116){let o=e.s.slice(r,e.p);return st(e,o,3,!1,r)}if(e.s.charCodeAt(e.p+=3)!==58&&D.x("invalid date-time: time part is malformed",e,r),e.s.charCodeAt(e.p+=3)===58&&(e.p+=3),e.s.charCodeAt(e.p)===46)for(;Y(e.s.charCodeAt(++e.p)););if(t=e.s.charCodeAt(e.p)){if(t===90||t===122){let o=e.s.slice(r,++e.p);return st(e,o,1,s,r,"[+00:00]")}if(t===43||t===45){let o=e.s.slice(r,e.p+=6);return st(e,o,1,s,r,!e.ld&&"["+e.s.slice(e.p-6,e.p)+"]")}}let i=e.s.slice(r,e.p);return st(e,i,2,s,r)}function Xf(e,t,n){let r=e.p;if(!Y(t)||!Y(e.s.charCodeAt(++e.p)))return tn(e,--e.p,t,0,n);if(e.s.charCodeAt(e.p+=4)===58&&(e.p+=3),e.s.charCodeAt(e.p)===46)for(;Y(e.s.charCodeAt(++e.p)););let s=e.s.slice(r,e.p);return st(e,s,4,!1,r)}function st(e,t,n,r,s,i){if(e.ld){let o=new Be(t,n,r);return o.isValid()||D.x("invalid date",e,s),o}try{switch(i&&(t+=i),n){case 1:return Temporal.ZonedDateTime.from(t);case 2:return Temporal.PlainDateTime.from(t);case 3:return Temporal.PlainDate.from(t);case 4:return Temporal.PlainTime.from(t)}}catch(o){D.x(o instanceof Error?o.message:""+o,e,s)}}/*!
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
 */function ep(e){for(;e.p<e.s.length;e.p++){let t=e.s.charCodeAt(e.p);if(t===10)break;if(t===13&&e.s.charCodeAt(e.p+1)===10){e.p++;break}(t<32&&t!==9||t===127)&&D.x("control characters are not allowed in comments",e)}}function he(e,t,n){let r;for(;e.p<e.s.length;){for(;e.p<e.s.length&&((r=e.s.charCodeAt(e.p))===32||r===9||!t&&(r===10||r===13&&e.s.charCodeAt(e.p+1)===10));)e.p++;if(n||r!==35)break;ep(e)}}/*!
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
 */function $r(e,t=61){let n,r=0,s=[],i,o=e.s.charCodeAt(n=e.p);do{if(o===t)return r||D.x("unexpected end of key",e),r===1&&s.push(e.s.slice(i,e.p)),e.p++,s;o===46?(r||D.x("illegal empty bare key",e),r===1&&s.push(e.s.slice(i,e.p)),r=0):!r&&(o===34||o===39)?(o===e.s.charCodeAt(e.p+1)&&o===e.s.charCodeAt(e.p+2)&&D.x("illegal quoted key: multiline strings are not allowed",e),s.push(ea(e)),r=2,e.p--):o===32||o===9?r===1&&(s.push(e.s.slice(i,e.p)),r=2):r===2||o<48&&o!==45||o>57&&o<65||o>90&&o<97&&o!==95||o>122?D.x("illegal character in key",e):r||(r=1,i=e.p)}while(o=e.s.charCodeAt(++e.p));D.x("incomplete key-value: cannot find end of key",e,n)}function tp(e){let t=e.p++,n=Object.create(null),r=new Set,s;for(;e.p<e.s.length;){if(he(e),(s=e.s.charCodeAt(e.p))===125)return e.p++,n;let i,o=n,c=!1,a=e.p,l=$r(e);for(let u=0;u<l.length;u++){u&&(o=c?o[i]:o[i]=Object.create(null)),i=l[u],(c=Object.hasOwn(o,i))&&(typeof o[i]!="object"||r.has(o[i]))&&D.x("trying to redefine an already defined value",e,a);let f=i==="__proto__";if(e.uk&&(f||i==="constructor")){o=e.uk!==1&&D.x("document contains an unsafe property",e,a);break}!c&&f&&Object.defineProperty(o,i,{enumerable:!0,configurable:!0,writable:!0})}c&&D.x("trying to redefine an already defined value",e,a),he(e,!0,!0);let d=Yr(e,125);if(o&&typeof(o[i]=d)=="object"&&r.add(d),he(e),(s=e.s.charCodeAt(e.p++))===125)return n;s!==44&&D.x("expected comma or end of structure",e,e.p-1)}D.x("unfinished table",e,t)}function np(e){let t=e.p++,n=[],r;for(;e.p<e.s.length;){if(he(e),(r=e.s.charCodeAt(e.p))===93)return e.p++,n;if(n.push(Yr(e,93)),he(e),(r=e.s.charCodeAt(e.p++))===93)return n;r!==44&&D.x("expected comma or end of structure",e,e.p-1)}D.x("unfinished array",e,t)}/*!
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
 */function oi(e,t,n,r,s){let i=n,o=r,c,a=!1,l;for(let d=0;d<t.length;d++){if(d){if(i=a?i[c]:i[c]=Object.create(null),o=(l=o[c]).c,s===0&&(l.t===1||l.t===2))return null;if(l.t===2){let u=i.length-1;i=i[u],o=o[u].c}}if(c=t[d],(a=Object.hasOwn(i,c))&&o[c]?.t===0&&o[c]?.d)return null;if(!a){let u=c==="__proto__";if(e.uk&&(u||c==="constructor"))return!1;u&&(Object.defineProperty(i,c,{enumerable:!0,configurable:!0,writable:!0}),Object.defineProperty(o,c,{enumerable:!0,configurable:!0,writable:!0})),o[c]={t:d<t.length-1&&s===2?3:s,d:!1,i:0,c:Object.create(null)}}}if(l=o[c],l.t!==s&&!(s===1&&l.t===3)||(s===2&&(l.d||(l.d=!0,i[c]=[]),i[c].push(i=Object.create(null)),l.c[l.i++]=l={t:1,d:!1,i:0,c:Object.create(null)}),l.d))return null;if(l.d=!0,s===1)i=a?i[c]:i[c]=Object.create(null);else if(s===0&&a)return null;return[c,i,l.c]}function ai(e,t,n){(t===null||e.uk===2)&&D.x(t===null?"trying to redefine an already defined table or value":"document contains an unsafe property",e,n)}function rp(e,t={}){let n={s:e,p:0,d:t.maxDepth??1e3,bi:t.integersAsBigInt??!1,ld:t.useLegacyDate??!0,uk:t.unsafeKeyBehaviour==="throw"?2:t.unsafeKeyBehaviour==="drop"?1:0},r=Object.create(null),s=Object.create(null),i,o=!1,c=r,a=s;for(e.charCodeAt(0)===65279&&n.p++,he(n);n.p<e.length;){if(e.charCodeAt(n.p)===91){let l=e.charCodeAt(++n.p)===91;i=n.p+=+l,o=!1;let d=$r(n,93);l&&(e.charCodeAt(n.p)!==93&&D.x("expected end of table array declaration",n),n.p++);let u=oi(n,d,r,s,l?2:1);u?(a=u[2],c=u[1]):(ai(n,u,i),o=!0)}else{i=n.p;let l=$r(n),d=oi(n,l,c,a,0);!d&&!o&&ai(n,d,i),he(n,!0,!0);let u=Yr(n,void 0);d&&!o&&(d[1][d[0]]=u)}he(n,!0),n.p<e.length&&(i=e.charCodeAt(n.p))!==10&&(i!==13||e.charCodeAt(n.p+1)!==10)&&D.x("each key-value declaration must be followed by an end-of-line",n),he(n)}return r}const Bt=e=>typeof e=="object"&&e!==null&&!Array.isArray(e),Mn=e=>Array.isArray(e)?e.filter(Bt):[],_e=e=>typeof e=="string"&&e?e:void 0;function sp(e,t,n="wrangler.toml"){const r=q(t,n),s=e.readText(r);if(s===void 0)throw new Error(`The workers runtime needs ${r}; it does not exist.`);let i;try{i=rp(s)}catch(d){throw new Error(`${r} is not valid TOML: ${d instanceof Error?d.message:String(d)}`)}const o=_e(i.main);if(!o)throw new Error(`${r} has no "main" entry module.`);const c=Bt(i.durable_objects)?Mn(i.durable_objects.bindings):[],a=Bt(i.triggers)&&Array.isArray(i.triggers.crons)?i.triggers.crons.filter(d=>typeof d=="string"):[],l=_e(i.tsconfig);return{main:q(t,o),...l?{tsconfig:q(t,l)}:{},bindings:{vars:Bt(i.vars)?{...i.vars}:{},kv:Mn(i.kv_namespaces).flatMap(d=>_e(d.binding)??[]),r2:Mn(i.r2_buckets).flatMap(d=>_e(d.binding)??[]),durable_objects:c.flatMap(d=>_e(d.name)&&_e(d.class_name)?[{name:_e(d.name),className:_e(d.class_name)}]:[])},crons:a}}const ip="wrangler.toml";function na(e){const t=[e.command,...e.args??[]].filter(r=>!!r);t[0]==="wrangler"&&t.shift(),t[0]==="dev"&&t.shift();const n={config:ip,generateSecrets:[],runCrons:!1};for(let r=0;r<t.length;r++){const s=t[r],i=s==="--config"||s==="--generate-secret"?t[++r]:void 0;if((s==="--config"||s==="--generate-secret")&&!i)return{ok:!1,reason:`Service "${e.id}": ${s} needs a value.`};if(s==="--config")n.config=i;else if(s==="--generate-secret"){if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(i))return{ok:!1,reason:`Service "${e.id}": "${i}" is not a variable name.`};n.generateSecrets.push(i)}else if(s==="--crons")n.runCrons=!0;else return{ok:!1,reason:`Service "${e.id}": the workers runtime does not know "${s}". It takes --config, --generate-secret NAME and --crons.`}}return{ok:!0,invocation:n}}function op(e,t){return`import * as mod from ${JSON.stringify(e)};
import { serve } from 'bfwc:server';
serve({ mod, config: ${JSON.stringify(t)} });
`}function ap(e,t){const n=o=>({ok:!1,reason:o});if(e.type!=="application")return n(`The workers runtime runs application services; "${e.id}" is a ${e.type} service.`);if(e.port===void 0)return n(`Service "${e.id}": a Worker needs a port to serve on.`);const r=re(e).kind;if(r==="query"||r==="exit-zero")return n(`"${r}" readiness does not fit a Worker; service "${e.id}" is ready on "http" or "port".`);const s=na(e);if(!s.ok)return n(s.reason);const i=q(e.root??"/",s.invocation.config);return t&&!t.isFile(i)?n(`Service "${e.id}": ${i} does not exist.`):{ok:!0}}function sy(e,t){const{start:n}=wt(e,t),r=t.bundler??Nf;return{id:"workers",accepts:s=>ap(s,t.fs),async start(s,i){const o=na(s);if(!o.ok)throw new Error(o.reason);const{invocation:c}=o,a=s.root??"/",l=sp(t.fs,a,c.config),d=`/.bfwc/workers/${s.id}`,u=op(l.main,{bindings:l.bindings,crons:l.crons,root:a,stateDir:d,generateSecrets:c.generateSecrets,runCrons:c.runCrons}),f=await Kf({fs:t.fs,bundler:await r(),entrySource:u,tsconfig:l.tsconfig,outDir:`${d}/dist`});return n({...s,command:"node",args:[f]},i)}}}function cp(e){if(e.type!=="database"||e.database?.engine!=="redis"||!e.port)return{ok:!1,reason:"Valkey runs Redis-compatible database services with a virtual TCP port."};const t=e.database.maxMemoryMb;return t!==void 0&&(!Number.isFinite(t)||t<=0||t>256)?{ok:!1,reason:"Browser Redis supports a positive maxMemoryMb up to 256 MiB."}:{ok:!0}}function lp(e){const t=new TransformStream,n=t.writable.getWriter();e.manualFlowControl(),e.onData(s=>{n.write(s).then(()=>e.consumed(s.length),()=>e.close())}),e.onClose(()=>{n.close().catch(()=>{})});const r=new WritableStream({write(s){if(!(e.closed||!s.length))return new Promise(i=>{let o=s.length;const c=()=>{a(),l(),i()},a=e.onConsumed(d=>{o-=d,o<=0&&c()}),l=e.onClose(c);e.send(s)})},close(){e.close()},abort(){e.close()}});return{readable:t.readable,writable:r}}function iy(e){const t=new WeakMap,n=new WeakMap,r=s=>{let i=t.get(s);return i||(i=crypto.randomUUID()+crypto.randomUUID(),t.set(s,i)),i};return{id:"valkey",accepts:cp,databaseCredentials(s,i){if(!Lr(i,s))return;const o=n.get(s)??new Set;return o.add(i.id),n.set(s,o),{user:"default",password:r(s)}},async start(s,i){if(s.database.persistent&&!i.projectId)throw new Error("Persistent Redis needs a host-provided project id.");const o=e.createDatabaseWorker();let c;const a=new ReadableStream({start(y){c=y}});let l,d,u;const f=new Promise((y,v)=>{l=y,d=v});f.catch(()=>{});const p=new Promise(y=>{u=y});let h;const m=new Set;let $=!1;const g=(y,v)=>{if(!$){$=!0,h?.close();for(const b of m)b.close();o.terminate(),d(new Error(v)),c.enqueue(v+`
`),c.close(),u(y)}};return o.onerror=y=>g(1,y.message??"Redis worker exited."),o.onmessage=y=>{if($)return;const v=y.data;if(v.type==="closed")return g(0,"Redis stopped.");if(v.type==="error")return g(1,v.message??"Redis worker failed.");if(v.type==="ready")try{h=e.listenTcp(s.port,(b,S)=>{if(S?.applicationId!==i.security.applicationId||!S?.serviceId||!n.get(s)?.has(S.serviceId))return b.close();m.add(b),b.onClose(()=>m.delete(b));const T=lp(b);o.postMessage({type:"valkey-connect",socket:T},[T.readable,T.writable])},i.security),l()}catch(b){g(1,String(b))}},o.postMessage({type:"valkey-open",settings:{name:JSON.stringify([i.projectId,s.id]),persistent:s.database.persistent,password:r(s),maxMemoryMb:s.database.maxMemoryMb??64}}),{output:a,ready:()=>f,wait:()=>p,url:()=>{},kill(y){if(!$){if(y==="SIGKILL")return g(137,"Redis terminated.");h?.close();for(const v of m)v.close();o.postMessage({type:"valkey-close"})}}}}}}const dp="0.5.16",oy=`https://cdn.jsdelivr.net/npm/@electric-sql/pglite@${dp}/dist/index.js`,up="314.0.7",fp=`https://cdn.jsdelivr.net/pyodide/v${up}/full/`;let Je;const pp=e=>e.endsWith("/")?e:`${e}/`;async function hp(e){const t=globalThis;if(typeof t.importScripts=="function")try{if(t.importScripts(`${e}pyodide.js`),t.loadPyodide)return t.loadPyodide}catch{}return(await import(`${e}pyodide.mjs`)).loadPyodide}async function ay(e={}){const t=pp(e.indexURL??fp);if(Je?.indexURL!==t){const r=hp(t);Je={indexURL:t,load:r},r.catch(()=>{Je?.load===r&&(Je=void 0)})}const n=()=>{};return(await Je.load)({indexURL:t,env:e.env,stdout:n,stderr:n})}const ci=new WeakMap;function mp(e,t){const n=ci.get(t);if(n?.command===e)return n;const r=e.includes("/")?dd(t.fs,e,t.cwd,t.env):void 0,s=r?ud(t.fs,r):void 0,i={command:e,file:r,interpreter:s};return ci.set(t,i),i}function Jr(e,t,n,r){const{file:s,interpreter:i}=mp(e,n);return s&&i&&r(i)?{command:i,args:[s,...t]}:void 0}const it={specsPerInstall:64,specLength:256,indexesPerInstall:8,indexUrlLength:2048,installs:64},li=(e,t)=>typeof e=="string"&&e.length>0&&e.length<=t&&!/[\u0000-\u001f\u007f]/.test(e);function gp(e){try{const t=new URL(e);return(t.protocol==="https:"||t.protocol==="http:")&&!t.username&&!t.password}catch{return!1}}function $p(e){if(typeof e!="object"||e===null)return;const{specs:t,indexUrls:n}=e;if(!(!Array.isArray(t)||t.length===0||t.length>it.specsPerInstall)&&!(!Array.isArray(n)||n.length>it.indexesPerInstall)&&t.every(r=>li(r,it.specLength))&&n.every(r=>li(r,it.indexUrlLength)&&gp(r)))return{specs:[...t],indexUrls:[...n]}}function yp(){const e=[],t=n=>JSON.stringify([n.specs,n.indexUrls]);return{add(n){return e.some(r=>t(r)===t(n))?!0:e.length>=it.installs?!1:(e.push({specs:[...n.specs],indexUrls:[...n.indexUrls]}),!0)},read:()=>e.map(n=>({specs:[...n.specs],indexUrls:[...n.indexUrls]})),clear(){e.length=0}}}const yr="/bfwc-artifacts",bp=e=>JSON.stringify([e.projectId,e.specProjectId,e.serviceId]),Ze=e=>["manifest",e.projectId,e.specProjectId,e.serviceId],Un=(e,t)=>["file",e.projectId,e.specProjectId,e.serviceId,t];function wp(e={}){const t=Zo(e.indexedDB??globalThis.indexedDB,{dbName:e.name??"bfwc-training-artifacts",storeName:"artifacts",version:1}),n=async()=>{const s=await t();if(!s)throw new Error("Training artifact storage (IndexedDB) is unavailable.");return s},r=async(s,i)=>{await(await n()).run("readwrite",c=>{const a=c.get(Ze(s));return a.onsuccess=()=>{for(const l of a.result??[])c.delete(Un(s,l));if(!i)return void c.delete(Ze(s));for(const[l,d]of i)c.put(d,Un(s,l));c.put([...i.keys()].sort(),Ze(s))},a})};return{replace:(s,i)=>r(s,i),remove:s=>r(s),async read(s,i){const o=await t();if(o)try{let c;return await o.run("readonly",a=>{const l=a.get(Ze(s));return l.onsuccess=()=>{if(!(l.result??[]).includes(i))return;const d=a.get(Un(s,i));d.onsuccess=()=>{c=d.result??void 0}},l}),c}catch{return}},async list(s){const i=await t();if(!i)return[];try{return[...await i.run("readonly",o=>o.get(Ze(s)))??[]]}catch{return[]}}}}const nn=e=>typeof e=="object"&&e!==null?e.type:void 0,vp=e=>nn(e)==="training-artifact"||nn(e)==="training-saved",_p=e=>nn(e)==="checkpoint"||nn(e)==="training-saved-ack",di={maxBytes:512*1024*1024,maxFiles:4096};function kp(e){return typeof e!="string"||e.length===0||e.length>1024||e.startsWith("/")||/[\u0000-\u001f\\]/.test(e)?!1:e.split("/").every(t=>t!==""&&t!=="."&&t!=="..")}const Xe=(e,t)=>({type:"training-saved-ack",saveId:e,ok:!1,error:t});function Ep(e){const t=e.maxBytes??di.maxBytes,n=e.maxFiles??di.maxFiles,r=new Map,s=new Map,i=new Map,o=(u,f)=>{try{u?.(f)}catch{}},c=async({key:u,save:f})=>{if(f.error)return Xe(f.saveId,f.error);try{return await e.store.replace(u,f.files),{type:"training-saved-ack",saveId:f.saveId,ok:!0}}catch(p){return Xe(f.saveId,p instanceof Error?p.message:String(p))}},a=async(u,f)=>{f.running=!0;for(let p=f.queued;p;p=f.queued)f.queued=void 0,o(p.reply,await c(p));f.running=!1,i.get(u)===f&&i.delete(u)},l=u=>{const f=bp(u.key);let p=i.get(f);p||i.set(f,p={running:!1});const h=p.queued;p.queued=u,h&&o(h.reply,{...Xe(h.save.saveId,"Superseded by a newer save of this service."),superseded:!0}),p.running||a(f,p)},d=(u,f)=>{const p=r.get(u);if(p?.saveId===f)return p;if(f<=(s.get(u)??0))return;const h={saveId:f,files:new Map,bytes:0};return r.set(u,h),s.set(u,f),h};return{receive(u,{pid:f,key:p},h){if(!Number.isSafeInteger(u.saveId)||u.saveId<=0)return;if(u.type==="training-artifact"){const y=d(f,u.saveId);if(!y||y.error)return;!kp(u.path)||!(u.bytes instanceof Uint8Array)?y.error=`Refused artifact path ${JSON.stringify(String(u.path)).slice(0,80)}.`:(y.bytes+=u.bytes.byteLength-(y.files.get(u.path)?.byteLength??0),y.files.set(u.path,u.bytes),y.bytes>t?y.error=`The save is over ${t} bytes.`:y.files.size>n&&(y.error=`The save is over ${n} files.`)),y.error&&y.files.clear();return}const m=u.files;if(!Number.isSafeInteger(m)||m<0)return o(h,Xe(u.saveId,"Malformed save."));const $=r.get(f);let g;if($?.saveId===u.saveId)r.delete(f),g=$,!g.error&&g.files.size!==m&&(g.error=`The save arrived incomplete (${g.files.size} of ${m} files).`);else if(m===0&&!$&&u.saveId>(s.get(f)??0))s.set(f,u.saveId),g={saveId:u.saveId,files:new Map,bytes:0};else return o(h,Xe(u.saveId,`Save ${u.saveId} is not the save being received.`));l({key:p,save:g,reply:h})},exited(u){r.delete(u),s.delete(u)}}}const Sp=()=>typeof SharedArrayBuffer=="function"&&globalThis.crossOriginIsolated===!0;function Tp(e){const t=e.store??wp(),n=Ep({store:t,maxBytes:e.maxBytes,maxFiles:e.maxFiles}),r=e.sharedFlags??Sp(),s=[],i=new Map;let o,c=0;const a=l=>{i.delete(l),n.exited(l)};return{store:t,get refused(){return c},connect(l){o=l},expect(l,d){const u={security:l,key:{projectId:e.projectId,...d}},f=s.findIndex(p=>rt(p.security,l));return f>=0&&s.splice(f,1),s.push(u),()=>{const p=s.indexOf(u);p>=0&&s.splice(p,1)}},get canCheckpoint(){return r||o!==void 0},granted:l=>i.has(l),checkpoint(l){const d=i.get(l);if(!d)return 0;let u=0;for(const[f,p]of i)rt(p.security,d.security)&&(p.cell&&Atomics.store(p.cell,0,1),o?.(f,{type:"checkpoint"}),u++);return u},startOptions(l){const d=l?.processId;if(d===void 0)return;const u=s.findIndex(m=>rt(m.security,l));if(u<0)return;const{key:f}=s.splice(u,1)[0],p={security:l,key:f},h={acks:o!==void 0};if(r){const m=new SharedArrayBuffer(4);p.cell=new Int32Array(m),h.flag=m}return i.set(d,p),h},receive(l,d){if(!vp(l))return!1;const u=d?.processId,f=u===void 0?void 0:i.get(u);return u===void 0||!f||!rt(f.security,d)?(c++,!0):(n.receive(l,{pid:u,key:f.key},o?p=>{o?.(u,p)}:void 0),!0)},exited:a,forgetApplication(l){for(let d=s.length-1;d>=0;d--)s[d].security.applicationId===l&&s.splice(d,1);for(const[d,u]of[...i])u.security.applicationId===l&&a(d)}}}const Ot=e=>typeof e?.applicationId=="string"&&e.applicationId.length>0;function cy(e={}){const t=new Map,n=({applicationId:i})=>{let o=t.get(i);return o||t.set(i,o=yp()),o},r=e.training?Tp(e.training):void 0;let s=0;return{pipRecord:n(xs),pipRecordFor:n,training:r,get rejectedReports(){return s},foreignCommands:nc,route(i,o,c){if(er(i))return{kind:"python",command:i,args:o};const a=Jr(i,o,c,er);return a?{kind:"python",...a}:{kind:"node",command:i,args:o}},startOptions(i,o){if(i!=="python")return{};const c={indexURL:e.pyodideIndexURL,extensions:e.extensions,installs:Ot(o)?t.get(o.applicationId)?.read()??[]:[]},a=Ot(o)?r?.startOptions(o):void 0;return a&&(c.training=a),{python:c}},receive(i,o,c){if(r?.receive(o,i==="python"&&Ot(c)?c:void 0))return!0;if(o?.type!=="python-installed")return!1;const a=i==="python"&&Ot(c)?$p(o):void 0;return(!a||!n(c).add(a))&&s++,!0},exited(i){r?.exited(i)},forgetApplication(i){i!==xs.applicationId&&t.delete(i),r?.forgetApplication(i)}}}function ui(e,t){const n=e.split(/\r?\n/),r=n.findIndex(o=>o.trim()===`[${t}]`);if(r<0)return;let s=0;const i=[];for(const o of n.slice(r+1)){if(s===0&&/^\s*\[/.test(o))break;s=Math.max(0,s+xp(o)),i.push(o)}return i.join(`
`)}function xp(e){let t=0;return ra(e,0,n=>(n==="["?t++:n==="]"&&t--,!0)),t}function ra(e,t,n,r){let s=t;for(;s<e.length;){const i=e[s];if(i==="#"){for(;s<e.length&&e[s]!==`
`;)s++;continue}if(i==='"'||i==="'"){const c=e.startsWith(i.repeat(3),s)?i.repeat(3):i;let a=s+c.length,l="";for(;a<e.length&&!e.startsWith(c,a);)i==='"'&&e[a]==="\\"&&a+1<e.length?(l+=e[a+1],a+=2):l+=e[a++];r?.(l),s=a+c.length;continue}if(!n(i,s))return s;s++}return s}function Pp(e,t){const n=new RegExp(`^\\s*${t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}\\s*=\\s*\\[`,"m").exec(e);if(!n)return[];const r=[];let s=1;return ra(e,n.index+n[0].length,i=>(i==="["?s++:i==="]"&&s--,s>0),i=>{s===1&&r.push(i)}),r}const $e=e=>e.trim().toLowerCase().replace(/[-_.]+/g,"-"),G="has native code with no WebAssembly (Pyodide) build",je="use pg8000 (pure Python) to reach Postgres.",Op={psycopg2:`${G}; ${je}`,"psycopg2-binary":`${G}; ${je}`,psycopg:`needs the native libpq client library; ${je}`,"psycopg-binary":`${G}; ${je}`,"psycopg-c":`${G}; ${je}`,asyncpg:`opens sockets through asyncio's native event loop, which the browser runtime cannot provide; ${je}`,mysqlclient:"needs the native MySQL client library; use PyMySQL (pure Python).",pycurl:`${G} (it links libcurl); use requests or httpx.`,psutil:`${G} (it reads the operating system's process table).`,greenlet:`${G} (it switches C stacks).`,gevent:`${G} (it needs greenlet and libev).`,uvloop:`${G}; the runtime drives asyncio itself.`,httptools:`${G}; the runtime parses HTTP itself.`,watchfiles:`${G}; the runtime reloads on file changes itself.`,grpcio:`${G}.`,"grpcio-tools":`${G}.`,pyzmq:`${G} (it links libzmq).`,pymssql:`${G} (it links FreeTDS).`,pyodbc:`${G} (it links an ODBC driver manager).`,uwsgi:`${G}; the runtime serves WSGI apps itself.`,"mod-wsgi":`${G}; the runtime serves WSGI apps itself.`,torch:`${G}; PyTorch training runs on the runtime's WebGPU torch module (PRD 31 phase 7) or in a container.`,torchvision:`${G}.`,torchaudio:`${G}.`,tensorflow:`${G}.`,"tensorflow-cpu":`${G}.`,jaxlib:`${G}.`},Ap=new Set(["uvicorn","gunicorn","hypercorn","waitress","daphne","granian","fastapi-cli"]);function sa(e){const t=$e(e),n=Op[t];return n&&`"${t}" ${n}`}const Cp=e=>sa(e)??`"${$e(e)}" has no pure-Python or Pyodide wheel (a native-only package); it cannot be installed in the browser runtime.`,Rp=/\s+--?[A-Za-z][\w-]*(?:[=\s][\s\S]*)?$/;function Zr(e){const t=e.replace(/(^|\s)#.*$/,"").replace(Rp,"").trim();if(!t||t.startsWith("-"))return;if(/^[a-z+]+:\/\//i.test(t)||t.endsWith(".whl")){const r=t.split("/").pop().split("#")[0];return{name:$e(r.split("-")[0]),spec:t}}const n=/^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(t);if(n)return{name:$e(n[1]),spec:t}}function Ip(e){const t=[],n=[];for(const r of e.replace(/\\\r?\n/g," ").split(/\r?\n/)){const s=/^\s*(?:-r|--requirement)[\s=]+(\S+)/.exec(r);s&&n.push(s[1]);const i=Zr(r);i&&t.push(i)}return{requirements:t,includes:n}}function Np(e){const t=ui(e,"project"),n=t===void 0?[]:Pp(t,"dependencies");if(n.length)return n.map(Zr).filter(i=>!!i);const r=ui(e,"tool.poetry.dependencies");if(r===void 0)return[];const s=[];for(const i of r.split(/\r?\n/)){const o=/^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(i);o&&$e(o[1])!=="python"&&s.push({name:$e(o[1]),spec:o[1]})}return s}function Xr(e,t,n=new Set){const r=B(t);if(n.has(r))return[];n.add(r);const s=e(r);if(s===void 0)throw new Error(`Could not open requirements file: ${t}`);const{requirements:i,includes:o}=Ip(s);return[...i,...o.flatMap(c=>Xr(e,q(H(r),c),n))]}function es(e,t){const n=I(t,"requirements.txt");if(e(n)!==void 0)return Xr(e,n);const r=e(I(t,"pyproject.toml"));return r===void 0?[]:Np(r)}function ia(e,t=new Set){const n={install:[],provided:[],declined:[]},r=new Set;for(const s of e){if(r.has(s.name))continue;r.add(s.name);const i=sa(s.name);t.has(s.name)||Ap.has(s.name)?n.provided.push(s.name):i?n.declined.push({name:s.name,reason:i}):n.install.push(s)}return n}function Dp(e){const t=[];for(const n of e.matchAll(/(?:pure Python 3 wheel|pure Python wheel|wheel compatible with Pyodide)[^:'"]*:?\s*((?:['"][^'"]+['"](?:,\s*)?)+)/gi))for(const r of n[1].matchAll(/['"]([^'"]+)['"]/g))t.push($e(r[1].split(/[<>=!~;[ ]/)[0]));return[...new Set(t)]}const jp=e=>e instanceof Error?e.message:String(e);async function fi(e,t,n){const r=e.toPy(n);try{await e.runPythonAsync(`import micropip
${t}`,{globals:r})}finally{r.destroy?.()}}async function br(e,t,n={}){const r=ia(t,n.provided),s={installed:[],provided:r.provided,declined:[...r.declined]};let i=r.install;if(!i.length)return s;const o=n.log??(()=>{});await e.loadPackage("micropip",{messageCallback:()=>{},errorCallback:o});const c=n.indexUrls?.length?[...n.indexUrls]:void 0;for(;;)try{return await fi(e,"await micropip.install(specs, index_urls=index_urls)",{specs:i.map(a=>a.spec),index_urls:c}),s.installed.push(...i.map(a=>a.name)),s}catch(a){const l=Dp(jp(a)).filter(f=>!s.declined.some(p=>p.name===f));if(!l.length)throw a;for(const f of l)s.declined.push({name:f,reason:Cp(f)});const d=new Set(i.filter(f=>l.includes(f.name)).map(f=>f.name)),u=l.filter(f=>!d.has(f));for(const f of u)await fi(e,'micropip.add_mock_package(name, "0.0.0")',{name:f});if(i=i.filter(f=>!d.has(f.name)),!i.length)return s}}function Lp(e){const t=[];e.installed.length&&t.push(`Successfully installed ${e.installed.join(" ")}`),e.provided.length&&t.push(`Provided by the runtime (not installed): ${e.provided.join(" ")}`);for(const{reason:n}of e.declined)t.push(`Declined: ${n}`);return t}const ge="/project",Mp=new Set(["node_modules",".git"]),Up=50,rn=e=>e.split("/").some(t=>Mp.has(t)),V=e=>e==="/"?ge:I(ge,e);function Ft(e){const t=B(e);return t===ge?"/":t.startsWith(`${ge}/`)?t.slice(ge.length):void 0}const qp=new TextDecoder("utf-8",{fatal:!0,ignoreBOM:!0});function Bp(e){try{return qp.decode(e)}catch{return e.slice()}}const _t=(e,t)=>e.analyzePath(t).exists,pn=(e,t)=>_t(e,t)&&e.isDir(e.stat(t).mode),Wt=(e,t)=>_t(e,t)&&!e.isDir(e.stat(t).mode),oa=(e,t)=>t.startsWith("/")?t:I(e.cwd(),t),ts=(e,t)=>e.readdir(t).filter(n=>n!=="."&&n!=="..");function sn(e,t){if(_t(e,t)){if(!pn(e,t))return e.unlink(t);for(const n of ts(e,t))sn(e,`${t}/${n}`);e.rmdir(t)}}function ns(e,t){t.mkdirTree(ge);for(const n of e.explicitDirectories())rn(n)||t.mkdirTree(V(n));for(const n of e.list()){if(rn(n))continue;const r=V(n);t.mkdirTree(H(r)),t.writeFile(r,e.readFile(n)??"")}}function rs(e,t){for(const n of t){if(rn(n.path))continue;const r=V(n.path);n.op==="write"?(e.mkdirTree(H(r)),pn(e,r)&&sn(e,r),e.writeFile(r,n.content)):n.op==="mkdir"?e.mkdirTree(r):sn(e,r)}}function aa(e,t,n=()=>!1){const r=new Set;let s=[],i=!1,o=0,c;const a=(m,$)=>{const g=V(m);return $==="mkdir"||$==="remove"?[{op:$,path:m}]:_t(e,g)?pn(e,g)?$==="write"?[]:[{op:"mkdir",path:m},...ts(e,g).flatMap(y=>a(I(m,y),"tree"))]:[{op:"write",path:m,content:Bp(e.readFile(g))}]:[]},l=()=>{if(i=!1,!s.length)return;const m=s;s=[];const $=m.flatMap(({op:g,path:y})=>a(y,g)).filter(g=>!n(g.path));$.length&&t($)},d=(m,$)=>{const g=Ft($);if(!(o||g===void 0||g==="/"||n(g)||rn(g))){if(m==="write"){let y;for(const v of s)v.path===g&&(y=v);if(y?.op==="write")return}s.push({op:m,path:g}),i||(i=!0,queueMicrotask(l))}},u=()=>{for(const m of r)d("write",m)},f={openedForWrite(m){!o&&Ft(m)!==void 0&&r.add(m)},written(m){o||Ft(m)===void 0||(r.add(m),clearTimeout(c),c=setTimeout(u,Up))},closed(m){r.delete(m)&&d("write",m)},madeDirectory:m=>d("mkdir",m),symlinked:m=>d("tree",m),deleted:m=>d("remove",m),moved(m,$){d("remove",m),d("tree",$)}},p=e.truncate.bind(e),h=e.ftruncate.bind(e);return e.truncate=(m,$)=>{p(m,$),typeof m=="string"&&d("write",oa(e,m))},e.ftruncate=(m,$)=>{h(m,$);const g=e.getStream(m)?.path;g&&d("write",g)},{events:f,tracker:{quietly(m){o++;try{m()}finally{o--}},flush(){clearTimeout(c),u(),l()}}}}const At=V,ly=Ft;function Fp(e,t){ns(e,t)}function Wp(e,t){rs(e,t)}const Gp=579,Hp=e=>e.includes("/__pycache__")||e.endsWith(".pyc");function Vp(e,t){const{tracker:n,events:r}=aa(e,t,Hp),s={onOpenFile:((i,o)=>{o&Gp&&r.openedForWrite(i)}),onWriteToFile:(i=>r.written(i)),onCloseFile:(i=>r.closed(i)),onMakeDirectory:(i=>r.madeDirectory(i)),onMakeSymlink:((i,o)=>r.symlinked(o)),onDeletePath:(i=>r.deleted(i)),onMovePath:((i,o)=>r.moved(i,o))};return Object.assign(e.trackingDelegate,s),n}const ca=e=>import(e),wr=(e,t)=>e===t||e.startsWith(t==="/"?"/":`${t}/`);function zp(e,t,n){const r=B(t.root??`/opt/bfwc-extensions/${n}`);if(wr(r,ge)||wr(ge,r))throw new Error(`Python extension ${e.moduleUrl}: root ${r} overlaps the project (${ge}); extensions are installed outside it.`);return r}function Kp(e,t,n){const r=I(t,n);if(n.startsWith("/")||!wr(r,t)||r===t)throw new Error(`Python extension ${e.moduleUrl}: file "${n}" is outside its root ${t}.`);return r}async function Qp(e,t,n=ca){const r=new Set,s=new Set;for(const[i,o]of t.entries()){const a=(await n(o.moduleUrl))[o.exportName];if(typeof a!="function")throw new Error(`Python extension ${o.moduleUrl} has no function export "${o.exportName}".`);const l=await a()??{},d=Object.entries(l.files??{}),u=d.length?zp(o,l,i):void 0,f=d.map(([p,h])=>[Kp(o,u,p),h]);for(const[p,h]of Object.entries(l.jsModules??{}))e.registerJsModule(p,h);for(const[p,h]of f)e.FS.mkdirTree(p.slice(0,p.lastIndexOf("/"))||"/"),e.FS.writeFile(p,h);u&&e.runPython(`import sys
if ${JSON.stringify(u)} not in sys.path: sys.path.insert(0, ${JSON.stringify(u)})`);for(const p of l.provides??[])r.add($e(p));for(const p of l.imports??(l.provides??[]).map(h=>h.replace(/-/g,"_")))s.add(p)}return{packages:r,imports:s}}function Yp(e){const t={};for(const[n,r]of e){const s=n.toLowerCase(),i=t[s];t[s]=i===void 0?r:Array.isArray(i)?[...i,r]:[i,r]}return t}const Jp=e=>JSON.stringify(Object.entries(e.headers??{}));function la(e){const t=e.handle,n=e.disconnect,r=e.close,s={interface:e.interface,app:String(e.label),port:Number(e.port)};let i=1;return{spec:s,handle:c=>new Promise((a,l)=>{const d=i++;let u,f=!1;const p={head(h,m){u=nd(()=>{f||n(d)}),a({status:h,headers:Yp(JSON.parse(m)),body:u.stream})},chunk(h){if(!(!u||u.push(h.slice())))return u.ready()},end(h){f=!0,h?u?.fail(new Error(h)):u?.end()}};t(d,c.method,c.url,Jp(c),c.body??void 0,p).then(()=>{u||l(new Error("The Python app finished without a response."))},h=>{u?u.fail(h):l(h)})}),async close(){try{await r()}finally{e.destroy?.()}}}}async function Zp(e,t){const n=e.pyimport("bfwc.serve").start_server;return la(await n(t.interface,t.app,t.port,!!t.factory,t.appDir))}async function Xp(e){const t=e.pyimport("bfwc.serve").start_requested;return la(await t())}const eh=new TextEncoder;function th(e,t,n,r){let s=!1,i;const o=()=>{s||(s=!0,r?.())};return n.then(c=>{if(s)return void c?.body.cancel().catch(()=>{});if(!c)return e({type:"response-head",reqId:t,head:null}),o();e({type:"response-head",reqId:t,head:rd(c)}),i=sd(c.body,{chunk:a=>e({type:"response-chunk",reqId:t,data:a}),end:a=>{e(a?{type:"response-end",reqId:t,error:a}:{type:"response-end",reqId:t}),o()}})},c=>{s||(e({type:"response-head",reqId:t,head:{status:500,headers:{"content-type":"text/plain"}}}),e({type:"response-chunk",reqId:t,data:eh.encode(String(c instanceof Error?c.stack:c))}),e({type:"response-end",reqId:t}),o())}),()=>{i?.(),o()}}const nh=e=>cr(502,`Nothing is listening on port ${e}.`);function rh(e){const t=new Set,n=new Map;return{taken:t,receive(r){switch(r.type){case"ports":for(const s of r.open)t.add(s);for(const s of r.closed)e.handlerFor(s)||t.delete(s);return!0;case"http-request":{const{reqId:s}=r,i=e.handlerFor(r.port),o=i?i(r.request):Promise.resolve(nh(r.port));return n.set(s,th(e.post,s,o,()=>n.delete(s))),!0}case"request-cancel":return n.get(r.reqId)?.(),!0;case"listen-failed":return e.onListenFailed(r.port,r.message,r.id),!0;case"listened":return e.onListened?.(r.port,r.id),!0;default:return!1}},cancelAll(){for(const r of[...n.values()])r();n.clear()}}}function ss(e,t){let n=new uo,r,s,i,o,c=!1;const a=m=>{if(!c){r?.flush(),c=!0,i!==void 0&&e({type:"unlisten",port:i});for(const $ of o?.listening??[])e({type:"unlisten",port:$});o?.closeAll(),e({type:"exit",code:m})}},l={post:e,io:{stdout:m=>!c&&e({type:"stdout",data:m}),stderr:m=>!c&&e({type:"stderr",data:m})},get exited(){return c},exit:a,mounted(m){n=void 0,r=m},get takenPorts(){return u.taken}},d=async(m,$=xo(m))=>{const g=s;s=void 0,u.cancelAll();try{o?.stop()}catch{}try{await g?.close()}finally{a($)}},u=rh({post:e,handlerFor:m=>s&&m===i?s.handle:o?.handlerFor(m),onListenFailed(m){if(m===i)i=void 0;else if(!o?.listening.has(m))return;l.io.stderr(f.addressInUse(m)),d("SIGTERM",1)}}),f=t(l),p=m=>{n?fo(n,m):r?.apply(m)};async function h(m){const{snapshot:$}=m;$.pack?As(n,$):p($.ops);for(const b of m.ports)u.taken.add(b);const g=f.plan(m,n);if(!g.ok)return l.io.stderr(g.message),a(g.code);if(g.port!==void 0&&u.taken.has(g.port))return l.io.stderr(f.addressInUse(g.port)),a(1);const y=await g.run(n);if(y.kind==="exited")return a(y.code);if(y.kind==="running")return o=y.ports,a(await y.done);const{port:v}=y.server;if(c||u.taken.has(v))return await y.server.close(),c||l.io.stderr(f.addressInUse(v)),a(1);s=y.server,i=v,u.taken.add(v),e({type:"listen",port:v}),l.io.stderr(y.banner)}return{receive(m){if(!(u.receive(m)||f.receive?.(m)))switch(m.type){case"prime":return As(n,m.snapshot),e({type:"primed"});case"start":h(m).catch($=>{l.io.stderr(`${$ instanceof Error?$.stack??$.message:String($)}
`),a(1)});return;case"fs":return p(m.ops);case"kill":return void d(m.signal);case"stdin":return f.stdin?.(m.data);case"socket-open":case"socket-accept":return e({type:"socket-close",connId:m.connId});default:return}}}}const sh=String.raw`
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
`,ih=String.raw`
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
`,oh=String.raw`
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
`,ah=String.raw`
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
`,ch=String.raw`
import os

ARTIFACT_DIR = ${JSON.stringify(yr)}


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
`,lh=String.raw`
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
`,dh=String.raw`
class UvicornWorker:
    """Named by gunicorn's -k option; the runtime reads it from the command line and serves ASGI."""
`,uh=String.raw`
"""The browser runtime serves WSGI apps itself; gunicorn is importable but never runs."""
__version__ = "0.0.0+bfwc"
version_info = (0, 0, 0)
`,qn="/opt/bfwc",fh={"bfwc/__init__.py":"","bfwc/run.py":sh,"bfwc/serve.py":ih,"bfwc/threads.py":ah,"bfwc/training.py":ch,"bfwc/vsocket.py":oh,"uvicorn/__init__.py":lh,"uvicorn/workers.py":dh,"gunicorn/__init__.py":uh};function ph(e){for(const[t,n]of Object.entries(fh)){const r=`${qn}/${t}`;e.FS.mkdirTree(r.slice(0,r.lastIndexOf("/"))),e.FS.writeFile(r,n)}e.runPython(`import sys
if ${JSON.stringify(qn)} not in sys.path: sys.path.insert(0, ${JSON.stringify(qn)})`)}const hh=new TextDecoder;function is(e,t){return n=>{const r=q(t,n);if(!(!e.FS.analyzePath(r).exists||e.FS.isDir(e.FS.stat(r).mode)))return hh.decode(e.FS.readFile(r))}}const da=e=>e.map(Zr).filter(t=>!!t),ua=e=>[e.PIP_INDEX_URL,...(e.PIP_EXTRA_INDEX_URL??"").split(/\s+/)].filter(t=>!!t);async function Bn(e,t,n,r){const s=e.toPy({kind:t,target:n,argv:[...r]});try{const i=await e.runPythonAsync(`from bfwc.run import run_main
run_main(kind, target, argv)`,{globals:s});return i==="serve"?"serve":typeof i=="number"?i:0}finally{s.destroy?.()}}async function pi(e,t,n){if(t)try{const r=e.pyimport("pyodide.code").find_imports,s=r(t),i=s.toJs?.()??[];s.destroy?.();const o=i.filter(c=>!n.provided.imports.has(c.split(".")[0]));if(!o.length)return;await e.loadPackagesFromImports(o.map(c=>`import ${c}`).join(`
`),{messageCallback:()=>{},errorCallback:c=>n.io.stderr(`${c}
`)})}catch(r){n.io.stderr(`${r instanceof Error?r.message:String(r)}
`)}}async function mh(e,t,n){const r=o=>n.io.stderr(`${o}
`),s=o=>o.declined.forEach(({reason:c})=>r(`Declined: ${c}`));for(const o of n.installs)try{s(await br(e,da(o.specs),{indexUrls:o.indexUrls,log:r,provided:n.provided.packages}))}catch(c){r(`Warning: could not repeat this session's earlier pip install of ${o.specs.join(" ")}: ${c instanceof Error?c.message.trim().split(`
`).pop():String(c)}`)}const i=es(is(e,n.cwd),t);i.length&&s(await br(e,i,{indexUrls:ua(n.env),log:r,provided:n.provided.packages})),e.pyimport("bfwc.threads").install()}async function gh(e,t,n){const r=is(e,n.cwd),s=t.projects.flatMap(l=>{const d=q(n.cwd,l),u=es(r,d);return u.length||n.io.stderr(`${l}: no dependencies declared (pyproject.toml [project] dependencies or requirements.txt); its own code runs from the project directory as is.
`),u}),i=[...da(t.packages),...t.files.flatMap(l=>Xr(r,q(n.cwd,l))),...s],o=[...t.indexUrls,...ua(n.env)],c=await br(e,i,{indexUrls:o,log:l=>n.io.stderr(`${l}
`),provided:n.provided.packages});for(const l of Lp(c))(l.startsWith("Declined")?n.io.stderr:n.io.stdout)(`${l}
`);const a=i.filter(l=>c.installed.includes(l.name)).map(l=>l.spec);return a.length&&n.io.installed?.({specs:a,indexUrls:o}),c.declined.length?1:0}async function $h(e,t,n){const r=c=>({kind:"exited",code:c});if(t.kind==="install")return e.pyimport("bfwc.threads").install(),r(await gh(e,t,n));const s=t.kind==="serve"&&t.server.appDir?q(n.cwd,t.server.appDir):n.cwd;if(await mh(e,s,n),t.kind==="serve")return{kind:"serving",server:await Zp(e,t.server)};const i=is(e,n.cwd);let o;return t.kind==="script"?(await pi(e,i(t.path),n),o=await Bn(e,"script",t.path,t.argv)):t.kind==="code"?(await pi(e,t.code,n),o=await Bn(e,"code",t.code,t.argv)):o=await Bn(e,"module",t.module,t.argv),o==="serve"?{kind:"serving",server:await Xp(e)}:r(o)}const yh=new Set(["socket-data","socket-ack","socket-close","dial-result","dial-data","dial-ack","dial-close"]);function bh(e){return yh.has(e.type)}function os(e){const t=wh(e);return{dial:n=>t.dial(n),receive(n){return!bh(n)||!n.type.startsWith("dial")?!1:(t.receive(n),!0)}}}function wh(e){const t=new mr("socket",e),n=new mr("dial",e),r=new Map;let s=1;const i=o=>{const c=s++;return e({type:"dial",connId:c,...o}),new Promise(a=>{r.set(c,l=>{if(!l)return a(void 0);const[d,u]=Yt();n.add(c,d),a(u)})})};return{upgraded(o,c,a){if(!a)return e({type:"socket-close",connId:o});const[l,d]=Yt();t.add(o,l),a(c,d)},accepted(o,c){if(!c)return e({type:"socket-close",connId:o});t.add(o,ad(c.accept))},dial:o=>i({port:o}),dialUpgrade:(o,c)=>i({port:o,upgrade:c}),receive(o){if(o.type==="dial-result"){const c=r.get(o.connId);return r.delete(o.connId),c?.(o.ok)}if(t.owns(o))return t.receive(o);if(n.owns(o))return n.receive(o)}}}const fa=64*1024;class vh{channel;highWaterMark;queue=[];unacked=0;ended=!1;constructor(t,n,r=fa){this.channel=t,this.highWaterMark=r,t.manualFlowControl(),t.onData(s=>{this.queue.push(s),n()}),t.onConsumed(s=>{this.unacked=Math.max(0,this.unacked-s),this.unacked<=this.highWaterMark&&n()}),t.onClose(()=>{this.ended=!0,n()})}get writable(){return this.unacked<=this.highWaterMark}tryRecv(t){const n=this.queue.shift();if(!n)return this.ended?null:void 0;const r=n.byteLength>t?n.subarray(0,t):n;return r!==n&&this.queue.unshift(n.subarray(t)),this.channel.closed||this.channel.consumed(r.byteLength),r}send(t){this.channel.send(t),this.unacked+=t.byteLength}close(){this.ended=!0,this.queue.length=0,this.channel.close()}}const _h=new Set(["localhost","127.0.0.1","::1","0.0.0.0",""]),hi=e=>{const t=e.wakeReader;e.wakeReader=void 0,t?.();for(const n of e.wakeSenders.splice(0))n()};function kh(e,t=fa){const n=new Map;let r=1;const s=i=>{const o=n.get(i);if(!o)throw new Error(`Bad file descriptor: connection ${i} is closed.`);return o};return{async connect(i,o){if(!_h.has(i.toLowerCase()))throw new Error(`connect ECONNREFUSED ${i}:${o} (only localhost is reachable in the browser runtime)`);const c=await e(o);if(!c)throw new Error(`connect ECONNREFUSED ${i}:${o}`);const a=r++,l={wakeSenders:[]},d=Object.assign(l,{endpoint:new vh(c,()=>hi(l),t)});return n.set(a,d),a},async send(i,o){const c=s(i),{endpoint:a}=c;if(a.ended)throw new Error("Broken pipe: the connection is closed.");for(a.send(o);!a.writable&&!a.ended;)await new Promise(l=>c.wakeSenders.push(l))},async recv(i,o){const c=s(i);for(;;){const a=c.endpoint.tryRecv(o);if(a!==void 0)return a;await new Promise(l=>c.wakeReader=l)}},close(i){const o=n.get(i);o&&(o.endpoint.close(),hi(o),n.delete(i))}}}function Eh(e){const t=os(e);return{transport:kh(n=>t.dial(n)),receive:n=>t.receive(n)}}const Sh="_bfwc_tcp",Gt="timeout",mi=e=>new Promise(t=>setTimeout(()=>t(Gt),e));function Th(e){const t=new Map;return{async connect(n,r,s){const i=e.connect(n,r);if(s==null)return i;const o=await Promise.race([i,mi(s)]);if(o===Gt)throw i.then(c=>e.close(c),()=>{}),new Error("timed out");return o},send:(n,r)=>Promise.resolve(e.send(n,r.slice())),async recv(n,r,s){const i=t.get(n)??e.recv(n,r);t.set(n,i);const o=s==null?await i:await Promise.race([i,mi(s)]);return o===Gt?Gt:(t.delete(n),o??void 0)},shutdown:n=>e.shutdown?.(n),close(n){t.delete(n),e.close(n)}}}function xh(e,t){e.registerJsModule(Sh,Th(t)),e.runPython(`import bfwc.vsocket
bfwc.vsocket.install()`)}const Ph="_bfwc_training",Oh=50,Ah=12e4;function*pa(e,t,n=""){for(const r of e.readdir(t)){if(r==="."||r==="..")continue;const s=`${t}/${r}`,i=n?`${n}/${r}`:r,{mode:o}=e.lstat(s);e.isLink(o)||(e.isDir(o)?yield*pa(e,s,i):e.isFile(o)&&(yield[i,s]))}}const Ch=e=>e.analyzePath(yr).exists?[...pa(e,yr)]:[];function Rh(e){let t=!1,n,r=0,s=0;const i=new Map;async function o(c=!1){if(!n)return{ok:!1,error:"Not a training process.",confirmed:!1};const{py:a,options:l}=n,d=++r;let u;try{if(u=Ch(a.FS),c&&u.length===0)return{ok:!0,confirmed:!1};for(const[p,h]of u){const m=a.FS.readFile(h);e({type:"training-artifact",saveId:d,path:p,bytes:m},[m.buffer])}}catch(p){return{ok:!1,error:`Could not read the artifacts: ${p instanceof Error?p.message:String(p)}`,confirmed:!1}}const f=l.acks?new Promise(p=>{i.set(d,p),setTimeout(()=>i.get(d)===p&&(i.delete(d),p({ok:!1,error:"The page did not acknowledge the save.",confirmed:!1})),Ah)}):void 0;return e({type:"training-saved",saveId:d,files:u.length}),f??{ok:!0,confirmed:!1}}return{receive(c){return _p(c)?c.type==="checkpoint"?(t=!0,!0):(i.get(c.saveId)?.(c.superseded?{ok:!0,confirmed:!1,superseded:!0}:{ok:c.ok,error:c.error,confirmed:c.ok}),i.delete(c.saveId),!0):!1},install(c,a){n={py:c,options:a,cell:a.flag?new Int32Array(a.flag):void 0};const l=n.cell;c.registerJsModule(Ph,{checkpoint_requested:()=>t||l!==void 0&&Atomics.load(l,0)!==0,should_yield:()=>{if(l||t)return!1;const d=Date.now();return d-s<Oh?!1:(s=d,!0)},tick:()=>new Promise(d=>setTimeout(d,0)),save:()=>o().then(d=>({error:d.ok?"":d.error??"The save failed.",confirmed:d.confirmed}))})},async saveAtExit(c){if(!n)return;const a=await o(!0);a.ok||c(`bfwc.training: the artifacts were not saved: ${a.error??"unknown error"}
`)}}}const Ih=e=>`[Errno 98] error while attempting to bind on address ('0.0.0.0', ${e}): address already in use
`,Nh=e=>/fatal error/i.test(e instanceof Error?e.message:String(e));function dy(e){const t=[],n=new TextDecoder,r=e.tcp?void 0:Eh(e.post),s=e.tcp??r.transport,i=Rh((c,a)=>e.post(c,a)),o=c=>t.push(...c.split(/(?<=\n)/).filter(Boolean));return ss(e.post,c=>{async function a(d,u){const f={...d.env,PYTHONDONTWRITEBYTECODE:"1",PYTHONUNBUFFERED:"1",PWD:At(d.cwd)},p=await e.loadPyodide({indexURL:d.python?.indexURL,env:f}),h=b=>({write:S=>(c.io[b](S.slice()),S.length),isatty:!1});p.setStdout(h("stdout")),p.setStderr(h("stderr")),p.setStdin({stdin:()=>t.shift()??null,isatty:!1}),ph(p),xh(p,s);const m=d.python?.training;m&&i.install(p,m);const $=await Qp(p,d.python?.extensions??[],e.importModule??ca);Fp(u,p.FS);const g=Vp(p.FS,b=>{c.exited||e.post({type:"fs",ops:b})});c.mounted({apply:b=>g.quietly(()=>Wp(p.FS,b)),flush:()=>g.flush()});const y=p.pyimport("bfwc.run").bootstrap,v=p.toPy(f);try{y(v,At(d.cwd))}finally{v.destroy?.()}return{py:p,provided:$}}async function l(d,u,f){const{py:p,provided:h}=await a(d,f);if(c.exited)return{kind:"exited",code:0};const m=await $h(p,u,{cwd:At(d.cwd),env:d.env,io:{stdout:c.io.stdout,stderr:c.io.stderr,installed:g=>e.post({type:"python-installed",...g})},installs:d.python?.installs??[],provided:h});if(m.kind==="exited")return i.saveAtExit(c.io.stderr).then(()=>m);const $=m.server;return{kind:"serving",server:{port:$.spec.port,handle:Dh($,c),close:()=>$.close()},banner:`Serving ${$.spec.interface.toUpperCase()} app ${$.spec.app} on http://localhost:${$.spec.port} (request-driven)
`}}return{addressInUse:Ih,plan(d){const u=Vi(d.command,d.args,d.env);if(!u.ok)return{ok:!1,message:`${d.command}: ${u.reason}
`,code:2};const f=rc(u.invocation,At);return{ok:!0,port:f.kind==="serve"?f.server.port:void 0,run:p=>l(d,f,p)}},stdin:d=>o(d===null?n.decode():typeof d=="string"?d:n.decode(d,{stream:!0})),receive:d=>i.receive(d)||!!r?.receive(d)}})}function Dh(e,t){return n=>e.handle(n).catch(r=>{throw Nh(r)&&(t.io.stderr(`${r instanceof Error?r.message:String(r)}
`),t.exit(1)),r})}function jh(e,t,n=[],r=!1){if(e.type!=="application"&&e.type!=="training")return{ok:!1,reason:`The python runtime runs application and training services; "${e.id}" is a ${e.type} service.`};if(e.type==="training"&&!r)return{ok:!1,reason:`Training service "${e.id}": this runtime has no training channel (createPythonProcessKind({ training }) passed to createPythonProvider as \`training\`), so it could neither checkpoint nor keep its artifacts.`};if(re(e).kind==="query")return{ok:!1,reason:`"query" readiness is for databases; service "${e.id}" runs on python.`};const s=e.command;if(!s||!er(s))return{ok:!1,reason:`Service "${e.id}": "${s??""}" is not a Python command (python, pip, uvicorn, gunicorn, hypercorn, waitress-serve, flask, fastapi).`};const i=Vi(s,e.args??[],e.env??{});if(!i.ok)return{ok:!1,reason:`Service "${e.id}": ${i.reason}`};if(e.type==="training"&&i.invocation.kind!=="script"&&i.invocation.kind!=="code"&&i.invocation.kind!=="module")return{ok:!1,reason:`Training service "${e.id}" runs a Python entry point (python train.py), not a server or an install.`};if(t){const o=q("/",e.root??"/"),c=i.invocation.kind==="serve"&&i.invocation.server.appDir?q(o,i.invocation.server.appDir):o;try{const{declined:a}=ia(es(l=>t.readText(l),c),new Set(n.map($e)));if(a.length)return{ok:!1,reason:`Service "${e.id}" needs native-only packages: ${a.map(l=>l.reason).join(" ")}`}}catch(a){return{ok:!1,reason:`Service "${e.id}": ${a instanceof Error?a.message:String(a)}`}}}return{ok:!0}}function uy(e,t={}){const n=t.training,{start:r}=wt(e,{...t,controls:(s,i)=>s.type==="training"&&n?.canCheckpoint&&n.granted(i.pid)?{checkpoint:async()=>{n.checkpoint(i.pid)}}:t.controls?.(s,i)});return{id:"python",accepts:s=>jh(s,t.fs,t.provides,n!==void 0),start(s,i){if(s.type!=="training")return r(s,i);if(!n)throw new Error(`Training service "${s.id}": this runtime has no training channel.`);if(!i.projectId)throw new Error(`Training service "${s.id}": the start context has no application projectId to keep its artifacts under.`);const o=n.expect(i.security,{specProjectId:i.projectId,serviceId:s.id});try{return r(s,i)}finally{o()}}}}const vr="3.1.62",Lh="8.3",ha={"8.1":"8.1.34","8.2":"8.2.35","8.3":"8.3.36","8.4":"8.4.27"},gi=Object.keys(ha),Mh="https://cdn.jsdelivr.net/npm/",Uh=e=>e.endsWith("/")?e:`${e}/`;function on(e){const t=e??Lh;if(!gi.includes(t))throw new Error(`PHP ${t} is not available in the browser runtime (php-wasm ${vr} builds ${gi.join(", ")}).`);return t}function qh(e,t,n){const r=Uh(e);return{universal:`${r}@php-wasm/universal@${vr}/+esm`,loader:`${r}@php-wasm/web-${t.replace(".","-")}@${vr}/${n}/php_${t.replace(".","_")}.js`}}let et;async function fy(e={}){const t=on(e.phpVersion),n="Suspending"in WebAssembly?"jspi":"asyncify",r=qh(e.baseUrl??Mh,t,n),s=`${r.universal} ${r.loader}`;if(et?.key!==s){const d=Promise.all([import(r.universal),import(r.loader)]);et={key:s,load:d},d.catch(()=>{et?.load===d&&(et=void 0)})}const[i,o]=await et.load,c=globalThis;c.setImmediate??=d=>setTimeout(d,0);const a=await i.loadPHPRuntime(o,{phpWasmAsyncMode:n,websocket:{}}),l=new i.PHP(a);return{php:l,module:l[i.__private__dont__use]}}function as(...e){const t=e.filter(n=>!!n);return t.length?t.map(n=>`(?:${n})`).join("|"):void 0}const cs={route:(e,t)=>({kind:"node",command:e,args:t}),startOptions:()=>({}),receive:()=>!1,exited:()=>{}},Ct="php";function Bh(e){const t=e;if(!(typeof t.phpVersion!="string"||!/^\d+\.\d+\.\d+/.test(t.phpVersion)||!Array.isArray(t.extensions)||t.extensions.length>500)&&t.extensions.every(n=>typeof n=="string"&&n.length<64))return{phpVersion:t.phpVersion,extensions:new Set(t.extensions.map(n=>n.toLowerCase()))}}function py(e={},t=cs){let n;return{platform:{current:()=>n},foreignCommands:as(sc,t.foreignCommands),route(r,s,i){if(tr(r))return{kind:Ct,command:r,args:s};const o=Jr(r,s,i,tr);return o?{kind:Ct,...o}:t.route(r,s,i)},startOptions:(r,s)=>r===Ct?{php:{...e}}:t.startOptions(r,s),receive(r,s,i){if(s?.type!=="php-platform")return t.receive(r,s,i);const o=r===Ct&&i.applicationId===$t?Bh(s):void 0;return o&&(n=o),!0},exited:r=>t.exited(r)}}const Fh=3,Wh=64,Gh=512;function Hh(e){return typeof e=="string"?/[wa+]/.test(e):(e&Fh)!==0||(e&(Wh|Gh))!==0}function ma(e,t){const{tracker:n,events:r}=aa(e,t),s=o=>oa(e,o),i={open:e.open,write:e.write,close:e.close,mkdir:e.mkdir,unlink:e.unlink,rmdir:e.rmdir,rename:e.rename,symlink:e.symlink};return e.open=function(o,c,a){const l=i.open.call(this,o,c,a);return Hh(c)&&l.path&&r.openedForWrite(l.path),l},e.write=function(o,...c){const a=i.write.call(this,o,...c);return o.path&&r.written(o.path),a},e.close=function(o){const c=o.path;i.close.call(this,o),c&&r.closed(c)},e.mkdir=function(o,c){const a=i.mkdir.call(this,o,c);return r.madeDirectory(s(o)),a},e.unlink=function(o){i.unlink.call(this,o),r.deleted(s(o))},e.rmdir=function(o){i.rmdir.call(this,o),r.deleted(s(o))},e.rename=function(o,c){i.rename.call(this,o,c),r.moved(s(o),s(c))},e.symlink=function(o,c){const a=i.symlink.call(this,o,c);return r.symlinked(s(c)),a},n}const _r=e=>`'${e.replace(/\\/g,"\\\\").replace(/'/g,"\\'")}'`;function Ge(e,t){return e==null?"null":typeof e=="boolean"||typeof e=="number"?JSON.stringify(e):typeof e=="string"?t?.(e)??_r(e):Array.isArray(e)?`[${e.map(n=>Ge(n,t)).join(", ")}]`:`[${Object.entries(e).map(([n,r])=>`${Ge(n)} => ${Ge(r,t)}`).join(", ")}]`}const Vh=String.raw`<?php
// Generated by the BuilderForce WebContainers PHP runtime (composer install).
require_once __DIR__ . '/composer/ClassLoader.php';
require_once __DIR__ . '/composer/InstalledVersions.php';
return \Composer\Autoload\ClassLoader::bfwcBoot(require __DIR__ . '/composer/autoload_bfwc.php');
`,zh=String.raw`<?php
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
`,Kh=String.raw`<?php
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
`,Qh=/^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_\x80-￿][A-Za-z0-9_\x80-￿]*)/gm,Yh=/^\s*namespace\s+([A-Za-z_\\][A-Za-z0-9_\\]*)\s*[;{]/m;function Jh(e){const t=e.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*(\/\/|#).*$/gm,""),n=Yh.exec(t)?.[1];return[...t.matchAll(Qh)].map(r=>n?`${n}\\${r[2]}`:r[2])}function Fn(e,t,n,r,s){if(!s)return;const i=c=>I(n,r,c);for(const[c,a]of Object.entries(s["psr-4"]??{}))(e.psr4[c]??=[]).push(...[a].flat().map(i));for(const[c,a]of Object.entries(s["psr-0"]??{}))(e.psr0[c]??=[]).push(...[a].flat().map(i));for(const c of s.files??[])e.files.push(i(c));const o=(s["exclude-from-classmap"]??[]).map(i);for(const c of s.classmap??[]){const a=i(c),l=t.isDir(a)?t.list(a).filter(d=>/\.(php|inc|hh)$/.test(d)):[a];for(const d of l)if(!o.some(u=>d.startsWith(u)))for(const u of Jh(t.read(d)??""))e.classmap[u]??=d}}const Zh=e=>t=>t===e||t.startsWith(`${e}/`)?`$baseDir . ${Ge(t.slice(e.length))}`:void 0;function Xh(e){const t=new Map(e.map(i=>[i.name.toLowerCase(),i])),n=new Set,r=[],s=(i,o)=>{const c=i.name.toLowerCase();if(!(n.has(c)||o.has(c))){o.add(c);for(const a of Object.keys(i.require??{}).sort()){const l=t.get(a.toLowerCase());l&&s(l,o)}o.delete(c),n.add(c),r.push(i)}};for(const i of[...e].sort((o,c)=>o.name.localeCompare(c.name)))s(i,new Set);return r}function $i(e,t,n,r,s){const i={psr4:{},psr0:{},classmap:{},files:[]};Fn(i,e,t,"",n.autoload),s.dev&&Fn(i,e,t,"",n["autoload-dev"]);const o=i.files.splice(0);for(const u of Xh(r))Fn(i,e,t,`vendor/${u.name}`,u.autoload);i.files.push(...o);const c=I(t,"vendor"),a=Zh(t);e.write(I(c,"autoload.php"),Vh),e.write(I(c,"composer/ClassLoader.php"),zh),e.write(I(c,"composer/InstalledVersions.php"),Kh),e.write(I(c,"composer/autoload_bfwc.php"),`<?php
// Generated by the BuilderForce WebContainers PHP runtime.
$baseDir = dirname(__DIR__, 2);
return ${Ge(i,a)};
`),e.write(I(c,"composer/installed.json"),`${JSON.stringify({packages:r,dev:s.dev,"dev-package-names":[...s.devPackages]},null,4)}
`);const l=Object.fromEntries(r.map(u=>[u.name,{pretty_version:u.version,version:u.version_normalized??u.version,reference:u.dist?.reference??u.source?.reference??null,type:u.type??"library",install_path:I(c,u.name),aliases:[],dev_requirement:s.devPackages.has(u.name)}])),d={name:n.name??"__root__",pretty_version:n.version??"dev-main",version:n.version??"dev-main",reference:null,type:"project",install_path:t,aliases:[],dev:s.dev};e.write(I(c,"composer/installed.php"),`<?php
$baseDir = dirname(__DIR__, 2);
return ${Ge({root:d,versions:{...l,[d.name]:{...d,dev_requirement:!1}}},a)};
`)}const ze={dev:0,alpha:1,beta:2,RC:3,stable:4},yi=/^[._-]?(stable|beta|b|RC|rc|alpha|a|patch|pl|p|dev)((?:[.-]?\d+)*)$/;function Qe(e){const t=e.trim().replace(/^v(?=\d)/i,"");if(/^dev-/i.test(t))return{parts:[],stability:"dev",pre:0,branch:t.toLowerCase()};const n=/^(\d+)(?:\.(\d+|[x*]))?(?:\.(\d+|[x*]))?(?:\.(\d+|[x*]))?(.*)$/i.exec(t);if(!n)return;const r=[n[1],n[2],n[3],n[4]].map(a=>a===void 0?0:/[x*]/i.test(a)?9999999:Number(a)),s=n[5]??"";if(!s)return{parts:r,stability:"stable",pre:0};const i=yi.exec(s.replace(/^-?(?=[a-z])/i,"-"))??yi.exec(s);if(!i)return;const o=i[1].toLowerCase(),c=o==="dev"?"dev":o==="rc"?"RC":o.startsWith("b")?"beta":o.startsWith("a")?"alpha":"stable";return{parts:r,stability:/-dev$/i.test(s)?"dev":c,pre:Number((i[2]??"").replace(/\D/g,"")||0)}}function Ee(e,t){if(e.branch||t.branch)return e.branch&&t.branch?e.branch.localeCompare(t.branch):e.branch?-1:1;for(let n=0;n<4;n++)if(e.parts[n]!==t.parts[n])return e.parts[n]-t.parts[n];return ze[e.stability]-ze[t.stability]||e.pre-t.pre}const bi=(e,t)=>ze[e.stability]>=ze[t];function ga(e){const t=(e??"stable").toLowerCase();return t==="rc"?"RC":["dev","alpha","beta","stable"].find(n=>n===t)??"stable"}const te=(e,t="dev")=>({parts:[...e,0,0,0,0].slice(0,4),stability:t,pre:0}),ot=e=>t=>!t.branch&&Ee(t,e)>=0,at=e=>t=>!t.branch&&Ee(t,e)<0,Ht=(e,t)=>n=>e(n)&&t(n),kr=e=>e.replace(/^v/i,"").split(/[-@+]/)[0].split(".").filter(t=>/^\d+$/.test(t)).map(Number);function em(e){const t=/@(stable|rc|beta|alpha|dev)$/i.exec(e),n=t?e.slice(0,t.index):e,r=t?ga(t[1]):void 0,s=(u,f)=>({test:u,stability:r??f});if(n===""||n==="*"||/^[*x](\.[*x])*$/i.test(n))return s(()=>!0);if(/^dev-/i.test(n)){const u=n.toLowerCase();return s(f=>f.branch===u,"dev")}const i=/^(\^|~|>=|<=|>|<|!=|==|=)?\s*(.+)$/.exec(n);if(!i)return;const[,o="",c=""]=i,a=Qe(c);if(!a)return;const l=a.stability==="stable"?void 0:a.stability,d=kr(c);if(/[*x]$/i.test(c.replace(/-dev$/i,""))&&o===""&&!/-dev$/i.test(c)){const u=d,f=[...u.slice(0,-1),(u[u.length-1]??-1)+1];return s(u.length?Ht(ot(te(u)),at(te(f))):()=>!0)}switch(o){case"^":{const u=d.findIndex(h=>h!==0),f=u===-1?Math.max(d.length-1,0):u,p=[...d.slice(0,f),(d[f]??0)+1];return s(Ht(ot(te(d,a.stability==="stable"?"dev":a.stability)),at(te(p))),l)}case"~":{const u=Math.max(d.length-2,0),f=[...d.slice(0,u),(d[u]??0)+1];return s(Ht(ot(te(d,a.stability==="stable"?"dev":a.stability)),at(te(f))),l)}case">=":return s(ot(a.stability==="stable"?te(d):a),l);case">":return s(u=>!u.branch&&Ee(u,a)>0,l);case"<":return s(at(a.stability==="stable"?te(d):a),l);case"<=":return s(u=>!u.branch&&Ee(u,a)<=0,l);case"!=":return s(u=>u.branch!==void 0||Ee(u,a)!==0,l);default:return s(u=>!u.branch&&Ee(u,a)===0,l)}}const wi=e=>e.reduce((t,n)=>n&&(!t||ze[n]<ze[t])?n:t,void 0);function ls(e){const t=e.trim().split(/\s*\|\|?\s*/),n=[];for(const r of t){const s=r.replace(/(\^|~|>=|<=|>|<|!=|==|=)\s+/g,"$1").trim(),i=/^(\S+)\s+-\s+(\S+)$/.exec(s);if(i){const a=Qe(i[1]),l=kr(i[2]);if(!a)return;const d=l.length<3?at(te([...l.slice(0,-1),l[l.length-1]+1])):u=>!u.branch&&Ee(u,te(l,"stable"))<=0;n.push({test:Ht(ot(te(kr(i[1]))),d)});continue}const o=s.split(/\s*,\s*|\s+/).filter(Boolean).map(em);if(!o.length||o.some(a=>!a))return;const c=o;n.push({test:a=>c.every(l=>l.test(a)),stability:wi(c.map(a=>a.stability))})}return{test:r=>n.some(s=>s.test(r)),stability:wi(n.map(r=>r.stability))}}function vi(e,t){const n=Qe(e),r=ls(t);return!!n&&!!r&&r.test(n)}const Wn={composer:"2.8.0","composer-plugin-api":"2.6.0","composer-runtime-api":"2.2.2"},tm=/^(?:php(?:-64bit|-ipv6|-zts|-debug)?|hhvm|(?:ext|lib)-[a-z0-9](?:[_.-]?[a-z0-9]+)*|composer(?:-(?:plugin|runtime)-api)?)$/,gt=e=>tm.test(e.toLowerCase()),nm="php-wasm's images have no pgsql/pdo_pgsql extension (and no libpq to build one); new PDO('pgsql:…') and the pg_* functions still work, on the runtime's pure-PHP driver (\\Bfwc\\Pgsql\\PDO), but a package that requires the extension itself is declined",_i={"zend-opcache":"zend opcache",opcache:"zend opcache"};function ds(e,t,n){const r=e.toLowerCase();if(r==="php"||r==="php-zts"||r==="php-debug")return r!=="php"?`${e} is not available (php-wasm is a non-thread-safe release build).`:vi(n.phpVersion,t)?void 0:`PHP ${n.phpVersion} does not satisfy php ${t}.`;if(r==="php-64bit")return"php-64bit is not available (php-wasm is 32-bit).";if(r!=="php-ipv6"&&gt(r)){if(r==="hhvm")return"hhvm is not available (the runtime is PHP on php-wasm).";if(Object.hasOwn(Wn,r))return vi(Wn[r],t)?void 0:`${e} ${t} is not provided (the runtime's installer answers as ${e} ${Wn[r]}).`;if(r.startsWith("ext-")){const s=r.slice(4);return n.extensions.has(Object.hasOwn(_i,s)?_i[s]:s)?void 0:s==="pgsql"||s==="pdo_pgsql"?`ext-${s}: ${nm}.`:`ext-${s} is not in the php-wasm image (loaded: ${[...n.extensions].sort().join(", ")}).`}}}const rm=/^[a-z0-9](?:[_.-]?[a-z0-9]+)*\/[a-z0-9](?:(?:[_.]?|-{0,2})[a-z0-9]+)*$/;class us extends Error{}const $a=e=>rm.test(e)&&!ya(e),ya=e=>e.split("/").some(t=>t==="."||t===".."||t===""),fs=(e,t)=>new us(`Invalid package name "${e}" in ${t}: Composer names are vendor/package, lower-case letters, digits and [_.-] separators.`);function Ke(e,t){const n=e.toLowerCase();if(gt(n)||$a(n))return n;throw fs(e,t)}function Er(e,t){const n=typeof e=="string"?e.toLowerCase():"";if($a(n))return n;throw fs(String(e),t)}function Gn(e,t){return I(e,"vendor",Er(t,"a vendor path"))}function sm(e){if(ya(e))throw fs(e,"a repository URL");return e.split("/").map(encodeURIComponent).join("/")}function im(e){const n=(Array.isArray(e.repositories)?e.repositories:Object.entries(e.repositories??{}).map(([r,s])=>s===!1?{type:`${r}: false`}:s)).map(r=>r).filter(r=>!(r?.type==="composer"&&typeof r.url=="string"&&/^https:\/\/(repo\.)?packagist\.org\/?$/.test(r.url))).map(r=>typeof r?.type=="string"?r.type:"unknown");if(n.length)return`composer.json declares repositories of type ${[...new Set(n)].join(", ")}, which the PHP runtime does not support (it installs from Packagist, or the host's php.composer.repositoryUrl, only).`}function ki(e){const t=[];for(const n of e){const r=/^([^:=\s]+)[:=](.+)$/.exec(n);r?t.push({name:Ke(r[1],"composer require"),constraint:r[2]}):!n.includes("/")&&t.length&&t[t.length-1].constraint===void 0?t[t.length-1].constraint=n:t.push({name:Ke(n,"composer require")})}return t}function om(e,t){const n=new Map;for(const i of t.values())for(const o of[...Object.keys(i.replace??{}),...Object.keys(i.provide??{})])n.set(o.toLowerCase(),i.name);const r=new Set,s=Object.keys(e.require??{}).map(i=>i.toLowerCase());for(;s.length;){const i=s.shift(),o=t.get(i)??t.get(n.get(i)??"");!o||r.has(o.name)||(r.add(o.name),s.push(...Object.keys(o.require??{}).map(c=>c.toLowerCase())))}return r}function am(e,t){return`${JSON.stringify({_readme:["This file locks the dependencies of your project to a known state","Written by the BuilderForce WebContainers PHP runtime"],...e,aliases:[],"minimum-stability":t.minimumStability,"stability-flags":{},"prefer-stable":t.preferStable,"prefer-lowest":!1,platform:{},"platform-dev":{},"plugin-api-version":"2.6.0"},null,4)}
`}class Pe extends Error{}const Sr=e=>Qe(e.version_normalized??e.version),Ei=e=>Object.entries(e.require??{}).map(([t,n])=>({name:Ke(t,`${e.name}'s require`),constraint:n,from:e.name})),Si=e=>[...Object.keys(e.replace??{}),...Object.keys(e.provide??{})].map(t=>t.toLowerCase());function Ti(e,t,n){return ba(e,t,n)[0]}function ba(e,t,n,r){const s=t.reduce((a,l)=>l.stability&&bi({stability:a},l.stability)?l.stability:a,n.minimumStability),i=e.map(a=>({pkg:a,version:Sr(a)})).filter(a=>!!a.version&&bi(a.version,s)&&t.every(l=>l.test(a.version))).sort((a,l)=>Ee(l.version,a.version)),o=n.preferStable?[...i.filter(a=>a.version.stability==="stable"),...i.filter(a=>a.version.stability!=="stable")]:i,c=r===void 0?-1:o.findIndex(a=>a.pkg.version===r);return c>0&&o.unshift(...o.splice(c,1)),o.map(a=>a.pkg)}function xi(e,t){return t.map(n=>{const r=ls(n.constraint);if(!r)throw new Pe(`Cannot read the version constraint "${n.constraint}" on ${e} (required by ${n.from}).`);return r})}async function cm(e,t,n,r={}){const s=new Set(Si(r)),i={steps:n.maxSteps??2e4};let o="",c=-1;const a=(h,m)=>{h>=c&&(o=m,c=h)},l=new Map,d=async h=>(l.has(h)||l.set(h,await t.versions(h)),l.get(h)),u=h=>{const m=[{from:"root",conflict:r.conflict},...[...h.values()].map($=>({from:$.name,conflict:$.conflict}))];for(const{from:$,conflict:g}of m)for(const[y,v]of Object.entries(g??{})){const b=y.toLowerCase(),S=ls(v),T=h.get(b),L=T&&Sr(T);if(L&&S?.test(L))return`${$} conflicts with ${T.name} ${v}`;for(const A of h.values()){const E={...A.provide,...A.replace},R=Object.entries(E).find(([C])=>C.toLowerCase()===b)?.[1];if(R===void 0)continue;const k=Qe(R==="self.version"?A.version_normalized??A.version:R.replace(/^[=\s]+/,""));if(k&&S?.test(k))return`${$} conflicts with ${b} ${v} (${A.name} ${R==="self.version"?"replaces/provides it":`provides ${R}`})`}}},f=async h=>{if(--i.steps<0)throw new Pe("Dependency resolution took too long; pin the conflicting packages in composer.json.");const m=new Map;for(const T of[...e,...[...h.values()].flatMap(Ei)])gt(T.name)||m.set(T.name,[...m.get(T.name)??[],T]);const $=new Set([...s,...[...h.values()].flatMap(Si)]);for(const[T,L]of h){const A=m.get(T)??[],E=Sr(L),R=xi(T,A),k=A.find((C,F)=>!R[F].test(E));if(k){a(h.size,`${T} ${L.version} was chosen, but ${k.from} requires ${T} ${k.constraint}.`);return}}const g=u(h);if(g){a(h.size,`${g}.`);return}const y=[...m.keys()].filter(T=>!h.has(T)&&!$.has(T));let v;for(const T of y)if(await d(T)){v=T;break}if(v===void 0){if(!y.length)return h;const T=y[0];a(h.size,`Package ${T} (required by ${m.get(T).map(L=>L.from).join(", ")}) was not found in the repository, and no chosen package provides or replaces it.`);return}const b=m.get(v),S=ba(await d(v),xi(v,b),n,n.preferred?.get(v));if(!S.length){a(h.size,`No version of ${v} satisfies ${b.map(T=>`${T.constraint} (required by ${T.from})`).join(" and ")} at minimum-stability ${n.minimumStability}.`);return}for(const T of S){const L=n.platform&&Object.entries(T.require??{}).map(([E,R])=>gt(E.toLowerCase())?ds(E,R,n.platform):void 0).find(Boolean);if(L){a(h.size,`${T.name} ${T.version} is declined: ${L}`);continue}try{Ei(T)}catch(E){if(!(E instanceof us))throw E;a(h.size,`${T.name} ${T.version} is skipped: ${E.message}`);continue}const A=await f(new Map([...h,[v,T]]));if(A)return A}},p=await f(new Map);if(!p)throw new Pe(o||"No installable set of packages satisfies composer.json.");return{packages:p}}function lm(e,t){return[...Object.entries(e.require??{}),...t?[]:Object.entries(e["require-dev"]??{})].map(([r,s])=>({name:r.toLowerCase(),constraint:s,from:"root"}))}class Le extends Error{}const dm=["pre-install-cmd","post-install-cmd","pre-update-cmd","post-update-cmd","post-autoload-dump","post-root-package-install","post-create-project-cmd"],Rt=(e,t)=>{try{return JSON.parse(e)}catch(n){throw new Le(`${t} does not contain valid JSON: ${n instanceof Error?n.message:String(n)}`)}};function Hn(e,t,n,r){return[...Object.entries({...e.require,...n?e["require-dev"]:{}}).map(([o,c])=>({name:o,constraint:c,from:"your project"})),...t.flatMap(o=>Object.entries(o.require??{}).map(([c,a])=>({name:c,constraint:a,from:o.name})))].flatMap(({name:o,constraint:c,from:a})=>{const l=gt(o.toLowerCase())?ds(o,c,r):void 0;return l?[`${a} requires ${o} ${c}: ${l}`]:[]})}async function um(e,t){const{files:n,projectDir:r}=t,s=I(r,"composer.json"),i=I(r,"composer.lock"),o=I(r,"vendor/composer/installed.json"),c=n.read(s),a=n.read(i),l=!e.noDev;try{if(c===void 0&&e.command!=="require")throw new Le(`Composer could not find a composer.json file in ${r}`);const d=Rt(c??"{}",s),u=im(d);if(u)throw new Le(u);for(const k of["require","require-dev","replace","provide","conflict"])for(const C of Object.keys(d[k]??{}))Ke(C,`composer.json ${k}`);const p=(()=>{const k=n.read(o);if(k===void 0)return{packages:[],devNames:[]};const C=Rt(k,o);for(const F of C.packages??[])Er(F.name,o);return{packages:C.packages??[],devNames:C["dev-package-names"]??[]}})();if(e.command==="dump-autoload"){const{packages:k,devNames:C}=p,F=new Set(C);return $i(n,r,d,l?k:k.filter(x=>!F.has(x.name)),{dev:l,devPackages:l?F:new Set}),t.out(`Generating autoload files
Generated autoload files
`),0}const h={minimumStability:ga(d["minimum-stability"]),preferStable:!!d["prefer-stable"]};if(e.command==="require"){const k=e.dev?"require-dev":"require";for(const{name:C,constraint:F}of ki(e.packages)){let x=F;if(!x){const w=await t.source.versions(C),P=w?.filter(Z=>e.ignorePlatformReqs||!Hn({},[Z],!1,t.platform).length),O=P&&Ti(P,[],h),U=!O&&w&&Ti(w,[],h);if(U)throw new Pe(`${U.name} ${U.version} is declined: ${Hn({},[U],!1,t.platform).join("; ")}`);const M=O&&Qe(O.version_normalized??O.version);if(!M||M.branch)throw new Pe(`Could not find a stable version of package ${C}.`);x=`^${M.parts[0]}.${M.parts[1]}`}d[k]={...d[k],[C]:x},t.err(`./composer.json has been updated (${C}: ${x})
`)}}const m=`${JSON.stringify(d,null,4)}
`;let $=e.command==="install"&&a!==void 0?Rt(a,i):void 0,g=!1;if($){t.err("Installing dependencies from lock file"+(l?" (including require-dev)":"")+`
`);for(const k of[...$.packages??[],...$["packages-dev"]??[]])Er(k.name,i);$["content-hash"]&&$["content-hash"]!==await t.contentHash(c??m)&&t.err("Warning: The lock file is not up to date with the latest changes in composer.json. Run `composer update`.\n")}else{t.err(e.command==="install"?`No composer.lock file present. Updating dependencies to latest instead of installing from lock file.
`:`Updating dependencies
`);const k=e.command==="require"?ki(e.packages).map(O=>O.name):e.packages.map(O=>Ke(O,"composer update")),C=k.length&&a!==void 0?Rt(a,i):void 0,F=new Map([...C?.packages??[],...C?.["packages-dev"]??[]].filter(O=>!k.includes(O.name)).map(O=>[O.name,O.version])),x=await cm(lm(d,!1),t.source,{...h,preferred:F,platform:e.ignorePlatformReqs?void 0:t.platform},d);for(const O of x.packages.values())t.err(`  - Locking ${O.name} (${O.version})
`);const w=om(d,x.packages),P=[...x.packages.values()].sort((O,U)=>O.name.localeCompare(U.name));$={"content-hash":await t.contentHash(m),packages:P.filter(O=>w.has(O.name)),"packages-dev":P.filter(O=>!w.has(O.name))},g=!0}const y=[...$.packages??[],...l?$["packages-dev"]??[]:[]],v=new Set(l?($["packages-dev"]??[]).map(k=>k.name):[]),b=e.ignorePlatformReqs?[]:Hn(d,y,l,t.platform);if(b.length)throw new Le(`Your requirements could not be resolved to an installable set of packages.
${b.map(k=>`  - Declined: ${k}`).join(`
`)}`);e.command==="require"&&n.write(s,m),g&&(n.write(i,am($,h)),t.err(`Writing lock file
`));const S=new Map(p.packages.map(k=>[k.name,k])),T=(k,C)=>!!k&&k.version===C.version&&(k.dist?.reference??null)===(C.dist?.reference??null)&&n.isDir(Gn(r,C.name)),L=y.filter(k=>!T(S.get(k.name),k)),A=[...S.keys()].filter(k=>!y.some(C=>C.name===k));t.err(`Package operations: ${L.length} install${L.length===1?"":"s"}, 0 updates, ${A.length} removal${A.length===1?"":"s"}
`);const E=[];for(const k of L){t.err(`  - Downloading ${k.name} (${k.version})
`);const C=await t.source.files(k);for(const F of C.keys())if(F.split("/").some(x=>x===".."||x==="."||x===""))throw new Le(`${k.name} ${k.version} holds a file outside its directory ("${F}").`);E.push([k,C])}for(const k of A)n.remove(Gn(r,k)),t.err(`  - Removing ${k}
`);for(const[k,C]of E){const F=Gn(r,k.name);t.err(`  - Installing ${k.name} (${k.version})
`),n.remove(F);for(const[x,w]of C)n.write(I(F,x),w);k.type==="composer-plugin"&&t.err(`    ${k.name} is a Composer plugin; plugins do not run in the PHP runtime.
`)}!L.length&&!A.length&&t.err(`Nothing to install, update or remove
`),t.err(`Generating autoload files
`),$i(n,r,d,y,{dev:l,devPackages:v});const R=dm.filter(k=>d.scripts?.[k]!==void 0);return R.length&&t.err(`Composer scripts do not run in the PHP runtime (${R.join(", ")}); run their commands yourself if needed.
`),0}catch(d){(e.command==="require"||e.command==="update")&&(c===void 0?n.remove(s):n.read(s)!==c&&n.write(s,c),a===void 0?n.remove(i):n.read(i)!==a&&n.write(i,a));const u=d instanceof Pe||d instanceof Le||d instanceof us,f=d instanceof Pe?`Your requirements could not be resolved to an installable set of packages.
  `:"";return t.err(`${f}${d instanceof Error?d.message:String(d)}
`),u?2:1}}const fm="https://packagist.org/packages/{name}.json",pm="https://cdn.jsdelivr.net/gh/",hm="https://data.jsdelivr.com/v1/packages/gh/";function mm(e){const t=[];let n={};for(const r of e){const s={...n};for(const[i,o]of Object.entries(r))o==="__unset"?delete s[i]:s[i]=o;t.push(s),n=s}return t}function gm(e,t){const n=t;if(n.package?.versions)return Object.values(n.package.versions).map(s=>({...s,name:e}));const r=n.packages?.[e];if(Array.isArray(r))return(n.minified?mm(r):r).map(s=>({...s,name:e}));if(r)return Object.values(r).map(s=>({...s,name:e}))}function Pi(e){const t=e&&/^https:\/\/(?:api\.)?github\.com\/(?:repos\/)?([^/]+)\/([^/]+?)(?:\.git)?(?:\/|$)/.exec(e);return t?{owner:t[1],repo:t[2]}:void 0}const Me={maxEntries:5e4,maxTotalBytes:256*1024*1024,maxEntryBytes:64*1024*1024},Tr=128*1024*1024;class de extends Error{}function $m(e){const t=new uo;try{xl(t,e,"/",Me)}catch(o){throw o instanceof Mt?new de(o.message):o}const n=t.list(),r=new Set(n.map(o=>o.split("/")[1])),s=r.size===1&&n.every(o=>o.split("/").length>2)?`/${[...r][0]}/`:"/",i=new Map;for(const o of n){const c=t.readFile(o);i.set(o.slice(s.length),typeof c=="string"?new TextEncoder().encode(c):c??new Uint8Array)}return i}async function xr(e,t){const n=await e(t);if(!n.ok)throw new Error(`GET ${t}: ${n.status} ${n.statusText}`);return n}async function an(e,t,n){const r=Number(e.headers.get("content-length"));if(r>t)throw new de(`${n} is ${r} bytes, over the ${t}-byte limit.`);if(!e.body)return new Uint8Array(await e.arrayBuffer());const s=e.body.getReader(),i=[];let o=0;for(;;){const{value:l,done:d}=await s.read();if(d)break;if(o+=l.byteLength,o>t)throw await s.cancel(),new de(`${n} exceeds the ${t}-byte limit.`);i.push(l)}const c=new Uint8Array(o);let a=0;for(const l of i)c.set(l,a),a+=l.byteLength;return c}async function ym(e,t,n){if(!t)return;const s=[...new Uint8Array(await crypto.subtle.digest("SHA-1",e))].map(i=>i.toString(16).padStart(2,"0")).join("");if(s!==t.toLowerCase())throw new de(`${n}: checksum mismatch (sha1 ${s}, metadata says ${t}).`)}function bm(e,t){let n;try{n=new URL(e)}catch{throw new de(`${t}: dist URL "${e}" is not an absolute URL.`)}const r=n.hostname==="localhost"||n.hostname==="[::1]"||/^127\./.test(n.hostname);if(n.protocol!=="https:"&&!(n.protocol==="http:"&&r))throw new de(`${t}: dist URL "${e}" is not https.`)}const wm=/^[A-Za-z0-9._-]+$/;async function vm(e,t,n,r){if(![t,n,r].every(a=>wm.test(a)))throw new de(`Refusing GitHub source ${t}/${n}@${r}: not a plain repository and commit.`);const i=(JSON.parse(new TextDecoder().decode(await an(await xr(e,`${hm}${t}/${n}@${r}?structure=flat`),Tr,"The jsDelivr listing"))).files??[]).map(a=>a.name);if(i.length>Me.maxEntries)throw new de(`${t}/${n} has ${i.length} files, over the ${Me.maxEntries}-entry limit.`);for(const a of i)if(!a.startsWith("/")||a.split("/").some(l=>l===".."||l==="."))throw new de(`Refusing file "${a}" in ${t}/${n}.`);const o=new Map;let c=0;for(let a=0;a<i.length;a+=8)await Promise.all(i.slice(a,a+8).map(async l=>{const d=await an(await xr(e,`${pm}${t}/${n}@${r}${l.split("/").map(encodeURIComponent).join("/")}`),Me.maxEntryBytes,l);if(c+=d.byteLength,c>Me.maxTotalBytes)throw new de(`${t}/${n} exceeds the ${Me.maxTotalBytes}-byte limit.`);o.set(l.slice(1),d)}));return o}function _m(e={}){const t=e.fetch??((s,i)=>fetch(s,i)),n=e.repositoryUrl??fm,r=new Map;return{versions(s){let i;try{i=Ke(s,"a package request")}catch(c){return Promise.reject(c)}let o=r.get(i);return o||(o=(async()=>{const c=await t(n.replace("{name}",sm(i)));if(c.status!==404){if(!c.ok)throw new Error(`Package metadata for ${i}: ${c.status} ${c.statusText}`);return gm(i,JSON.parse(new TextDecoder().decode(await an(c,Tr,`Package metadata for ${i}`))))}})(),r.set(i,o)),o},async files(s){const i=s.dist,o=Pi(i?.url)??Pi(s.source?.url??void 0),c=i?.reference??s.source?.reference,a=`${s.name} ${s.version}`;if(i?.url&&(i.type??"zip")==="zip"){bm(i.url,a);const l=e.distProxy?`${e.distProxy}${encodeURIComponent(i.url)}`:i.url;let d;try{d=await xr(t,l)}catch(u){if(!o||!c||e.distProxy)throw u}if(d){const u=await an(d,Tr,a);return await ym(u,i.shasum,a),$m(u)}}if(o&&c)return vm(t,o.owner,o.repo,c);throw new Error(`${a} has no zip dist or GitHub source the PHP runtime can fetch.`)}}}const wa=e=>e instanceof ArrayBuffer?new Uint8Array(e):new Uint8Array(e.buffer,e.byteOffset,e.byteLength);function km(e){const t=e.getReader();return new ReadableStream({async pull(n){const{value:r,done:s}=await t.read();if(s)return n.close();const i=wa(r);i.byteLength&&n.enqueue(i.slice())},cancel:n=>t.cancel(n)})}async function va(e,t){const n=e.getReader();for(;;){const{value:r,done:s}=await n.read();if(s)return;const i=wa(r);i.byteLength&&t(i.slice())}}async function _a(e,t){const n=new TextDecoder;await va(e,s=>{const i=n.decode(s,{stream:!0});i&&t(i)});const r=n.decode();r&&t(r)}const It="/bfwc/php-server-front.php",ka="x-bfwc-router-declined";function Em(e){return["<?php",...Object.entries(e).map(([n,r])=>`ini_set(${_r(n)}, ${_r(r)});`),"if (($_SERVER['HTTPS'] ?? '') === 'off') unset($_SERVER['HTTPS']);","if ((require $_SERVER['SCRIPT_FILENAME']) === false && !headers_sent()) header('X-Bfwc-Router-Declined: 1');",""].join(`
`)}const Sm=e=>/\.[^/]+$/.test(e);function Tm(e,t,n){const r=B(e),s=a=>a==="/"?t:I(t,a),i=(a,l,d)=>a.endsWith(".php")?{kind:"script",file:a,scriptName:l,pathInfo:d}:{kind:"file",file:a},o=a=>["index.php","index.html"].map(l=>({url:I(a,l),file:I(s(a),l)})).find(({file:l})=>n.isFile(l));if(n.isFile(s(r)))return i(s(r),r);if(n.isDir(s(r))){const a=o(r);if(a)return i(a.file,a.url)}const c=r.split("/").filter(Boolean);for(let a=c.length-1;a>0;a--){const l=`/${c.slice(0,a).join("/")}`;if(l.endsWith(".php")&&n.isFile(s(l)))return i(s(l),l,`/${c.slice(a).join("/")}`)}if(Sm(r))return{kind:"missing"};for(let a=c.length;a>=0;a--){const l=`/${c.slice(0,a).join("/")}`;if(!n.isDir(s(l)))continue;const d=o(l);if(d)return i(d.file,d.url,r===l?void 0:r.slice(l==="/"?0:l.length)||void 0)}return{kind:"missing"}}const Oi=e=>({status:404,headers:{"content-type":"text/html; charset=UTF-8"},body:Ae(new TextEncoder().encode(`<!doctype html><html><head><title>404 Not Found</title></head><body><h1>Not Found</h1><p>The requested resource <code>${e.replace(/[<>&"]/g,"")}</code> was not found on this server.</p></body></html>`))});function xm(e){const t={};for(const[n,r]of Object.entries(e)){const s=n.toLowerCase();s===ka||!r.length||(t[s]=r.length===1?r[0]:[...r])}return t}async function Pm(e,t){const{php:n,files:r,docroot:s,router:i}=t;r.mkdirTree(It.slice(0,It.lastIndexOf("/"))),r.write(It,Em(e.ini)),n.chdir(s);const o=e.host.replace(/^\[|\]$/g,""),c=`${o.includes(":")?`[${o}]`:o}:${e.port}`,a=async(u,f)=>{const p=u.url.includes("?")?u.url.slice(u.url.indexOf("?")+1):"",h={DOCUMENT_ROOT:s,SCRIPT_FILENAME:f.file,SCRIPT_NAME:f.scriptName,PHP_SELF:f.scriptName+(f.pathInfo??""),SERVER_NAME:o,SERVER_PORT:String(e.port),SERVER_PROTOCOL:"HTTP/1.1",SERVER_SOFTWARE:`PHP ${t.phpVersion} Development Server (php-wasm, BuilderForce WebContainers)`,REMOTE_ADDR:"127.0.0.1",QUERY_STRING:p};return f.pathInfo&&(h.PATH_INFO=f.pathInfo),n.runStream({scriptPath:It,relativeUri:u.url,method:u.method.toUpperCase(),headers:{host:c,...u.headers},protocol:"http",body:u.body??void 0,env:t.env,$_SERVER:h})},l=async(u,f,p)=>{if(p.kind==="missing")return Oi(f);if(p.kind==="file")return{status:200,headers:{"content-type":Bl(ic(p.file))},body:Ae(r.read(p.file))};const h=await a(u,p);_a(h.stderr,t.log).catch(()=>{});const[m,$]=await Promise.all([h.httpStatusCode,h.headers]);return $[ka]?.length?(h.stdout.cancel(),"declined"):{status:m,headers:xm($),body:km(h.stdout)}};return{spec:e,handle:async u=>{const f=u.url.split("?")[0].split("#")[0];let p;try{p=decodeURIComponent(f)||"/"}catch{return cr(400,"Bad Request")}try{let h=i?await l(u,p,{kind:"script",file:i,scriptName:i.startsWith(`${s}/`)?i.slice(s.length):`/${i.split("/").pop()}`}):"declined";return h==="declined"&&(h=await l(u,p,Tm(p,s,r)),h==="declined"&&(h=Oi(p))),t.log(`[${h.status}]: ${u.method.toUpperCase()} ${u.url}
`),h}catch(h){const m=h instanceof Error?h.message:String(h);return t.log(`[500]: ${u.method.toUpperCase()} ${u.url} - ${m}
`),cr(500,`PHP failed to handle the request: ${m}`)}}}}const ut=pn;function Om(e){const t=r=>ts(e,r).flatMap(s=>ut(e,I(r,s))?t(I(r,s)):[I(r,s)]);return{read:r=>Wt(e,r)?new TextDecoder().decode(e.readFile(r)):void 0,write(r,s){e.mkdirTree(H(r)),e.writeFile(r,s)},isDir:r=>ut(e,r),list:r=>ut(e,r)?t(r):[],remove:r=>sn(e,r)}}async function Ea(e,t){const n=await e.php.run({code:t});if(n.exitCode!==0)throw new Error(`PHP failed: ${n.errors||n.text}`);return n.text}const Am=e=>`<?php
$c = json_decode(base64_decode('${un(new TextEncoder().encode(e))}'), true) ?: [];
$keys = ['name', 'version', 'require', 'require-dev', 'conflict', 'replace', 'provide', 'minimum-stability', 'prefer-stable', 'repositories', 'extra'];
$r = array_intersect_key($c, array_flip($keys));
if (isset($c['config']['platform'])) { $r['config']['platform'] = $c['config']['platform']; }
ksort($r);
echo md5(json_encode($r));`;async function Sa(e,t){const[n,r]=JSON.parse(await Ea(e,'<?php echo json_encode([PHP_VERSION, array_map("strtolower", get_loaded_extensions())]);')),s={phpVersion:n,extensions:new Set(r)};return t.platformKnown?.(s),s}async function Cm(e,t,n){const r=await Sa(e,n),s=t.workingDir?q(n.cwd,t.workingDir):n.cwd;return um(t,{files:Om(e.module.FS),source:_m({...n.composer,fetch:n.fetch}),platform:r,projectDir:s,contentHash:i=>Ea(e,Am(i)),out:i=>n.io.stdout(i),err:i=>n.io.stderr(i)})}async function Rm(e,t,n){const{php:r,module:s}=e;if(t.kind==="composer")return{kind:"exited",code:await Cm(e,t,n)};if(t.kind==="serve"){await r.setSapiName("cli-server");const o=(await Sa(e,n)).phpVersion,c=t.server.docroot?q(n.cwd,t.server.docroot):n.cwd;if(!ut(s.FS,c))return n.io.stderr(`Directory ${t.server.docroot} does not exist.
`),{kind:"exited",code:1};const a=t.server.routerIfPresent?q(n.cwd,t.server.routerIfPresent):void 0,l=t.server.router?q(n.cwd,t.server.router):a&&Wt(s.FS,a)?a:void 0;if(l&&!Wt(s.FS,l))return n.io.stderr(`Could not open input file: ${t.server.router}
`),{kind:"exited",code:1};const d=await Pm(t.server,{php:r,files:{isFile:u=>Wt(s.FS,u),isDir:u=>ut(s.FS,u),read:u=>s.FS.readFile(u),write:(u,f)=>s.FS.writeFile(u,f),mkdirTree:u=>s.FS.mkdirTree(u)},docroot:c,router:l,env:{...n.env},log:u=>n.io.stderr(u),phpVersion:o});return{kind:"serving",server:{port:d.spec.port,handle:d.handle,close:async()=>{}},banner:`[${new Date().toUTCString()}] PHP ${o} Development Server (http://${t.server.host}:${t.server.port}) started (request-driven)
`}}const i=await r.cli(["php",...t.argv],{env:{...n.env}});return await Promise.all([va(i.stdout,o=>n.io.stdout(o)),_a(i.stderr,o=>n.io.stderr(o))]),{kind:"exited",code:await i.exitCode}}const Im=String.raw`<?php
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
`,Nm=String.raw`<?php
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
`,Dm=String.raw`<?php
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
`,jm=String.raw`<?php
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
`,Lm=String.raw`<?php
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
`,Mm=String.raw`<?php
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
`,Um=String.raw`<?php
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
`,qm=String.raw`<?php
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
`,ft="/bfwc",Vn="/internal/shared/auto_prepend_file.php",Bm=`<?php
spl_autoload_register(static function (string $class): void {
    // Class names are case-insensitive: keys are lower-case, and so is the lookup (PDOPgsql finds pdopgsql).
    static $files = ['bfwc\\pgsql\\wire' => 'wire.php', 'bfwc\\pgsql\\exception' => 'wire.php', 'bfwc\\pgsql\\pdo' => 'pdo.php', 'bfwc\\pgsql\\statement' => 'statement.php', 'bfwc\\pgsql\\rewriter' => 'rewriter.php', 'pdo\\pgsql' => 'pdo-pgsql.php', 'bfwc\\pgsql\\pg' => 'pg.php', 'pgsql\\connection' => 'pg.php', 'pgsql\\result' => 'pg.php'];
    $file = $files[strtolower($class)] ?? null;
    if ($file !== null) {
        require_once '${ft}/pgsql/' . $file;
    }
});
require_once '${ft}/pgsql/includes.php';
if (!function_exists('pg_connect')) {
    require_once '${ft}/pgsql/functions.php';
}
\\Bfwc\\Pgsql\\Includes::register();
if (\\Bfwc\\Pgsql\\Includes::rewritesPrimary()) {
    require \\Bfwc\\Pgsql\\Includes::$primary;
    exit;
}
`,Fm={"prepend.php":Bm,"pgsql/wire.php":qm,"pgsql/pdo.php":Dm,"pgsql/statement.php":Um,"pgsql/includes.php":Im,"pgsql/rewriter.php":Mm,"pgsql/functions.php":jm,"pgsql/pg.php":Lm,"pgsql/pdo-pgsql.php":Nm};function Wm(e){for(const[r,s]of Object.entries(Fm)){const i=`${ft}/${r}`;e.mkdirTree(i.slice(0,i.lastIndexOf("/"))),e.writeFile(i,s)}const t=`
require_once '${ft}/prepend.php';
`,n=_t(e,Vn)?new TextDecoder().decode(e.readFile(Vn)):`<?php
`;n.includes(t)||e.writeFile(Vn,`${n.replace(/\?>\s*$/,"")}${t}`)}const Gm=e=>/^127\./.test(e)||e==="0.0.0.0"||e==="::1"||e==="localhost",Hm=/^bfwc-tcp:\/\/\[?([^\]]*)\]?:(\d+)$/,zn=0,Kn=1,Ai=2,tt=3;function Vm(e){return class{url;CONNECTING=zn;OPEN=Kn;CLOSING=Ai;CLOSED=tt;readyState=zn;binaryType="arraybuffer";onopen=null;onmessage=null;onclose=null;onerror=null;listeners=new Map;channel;constructor(n){this.url=n;const r=Hm.exec(n),s=r?.[1]??"",i=Number(r?.[2]);if(!r||!Gm(s)){queueMicrotask(()=>this.fail());return}e(i).then(o=>{if(!o)return this.fail();if(this.readyState!==zn)return o.close();this.channel=o,this.readyState=Kn,o.onData(c=>this.emit("message",c)),o.onClose(()=>this.ended()),this.emit("open")},()=>this.fail())}send(n){if(this.readyState!==Kn||!this.channel)return;const r=n instanceof ArrayBuffer?new Uint8Array(n):new Uint8Array(n.buffer,n.byteOffset,n.byteLength);this.channel.send(r.slice())}setSocketOpt(){}close(){this.readyState===Ai||this.readyState===tt||(this.channel?.close(),this.ended())}on(n,r){return this.add(n,r,!1,!1)}once(n,r){return this.add(n,r,!0,!1)}addEventListener(n,r){this.add(n,r,!1,!0)}removeListener(n,r){return this.listeners.set(n,(this.listeners.get(n)??[]).filter(s=>s.listener!==r)),this}off(n,r){return this.removeListener(n,r)}removeEventListener(n,r){this.removeListener(n,r)}add(n,r,s,i){return this.listeners.set(n,[...this.listeners.get(n)??[],{listener:r,once:s,dom:i}]),this}emit(n,r){const s=this.listeners.get(n)??[];this.listeners.set(n,s.filter(a=>!a.once));const i=r?r.slice().buffer:void 0,o={type:n,target:this,data:i};for(const{listener:a,dom:l}of s)l?a(o):r?a(r,!0):a();const c={open:this.onopen,message:this.onmessage,close:this.onclose,error:this.onerror}[n];c?.(o)}ended(){this.readyState!==tt&&(this.readyState=tt,this.channel=void 0,queueMicrotask(()=>this.emit("close")))}fail(){this.readyState!==tt&&(this.emit("error"),this.ended())}}}function zm(e,t){const n=e.websocket??={};n.url=(s,i,o)=>`bfwc-tcp://${i.includes(":")?`[${i}]`:i}:${o}`,n.subprotocol="binary";const r=Vm(t);n.decorator=()=>r}const Km=(e,t)=>`[${new Date().toUTCString()}] Failed to listen on ${e}:${t} (reason: Address already in use)
`;function my(e){const t=e.dial?void 0:os(e.post),n=e.dial??(s=>t.dial(s));let r="localhost";return ss(e.post,s=>{async function i(c,a){const l=await e.loadPhp({baseUrl:c.php?.baseUrl,phpVersion:on(c.php?.phpVersion)});zm(l.module,n),Wm(l.module.FS),ns(a,l.module.FS);const d=ma(l.module.FS,u=>{s.exited||e.post({type:"fs",ops:u})});return s.mounted({apply:u=>d.quietly(()=>rs(l.module.FS,u)),flush:()=>d.flush()}),l.php.chdir(V(c.cwd)),l}async function o(c,a,l,d){const u=await i(c,l);return d.exited?{kind:"exited",code:0}:Rm(u,a,{cwd:V(c.cwd),env:c.env,io:d.io,composer:c.php?.composer,fetch:e.fetch,platformKnown:f=>e.post({type:"php-platform",phpVersion:f.phpVersion,extensions:[...f.extensions]})})}return{addressInUse:c=>Km(r,c),plan(c,a){const l=zi(c.command,c.args,Ki(c.env,c.cwd,a));if(!l.ok)return{ok:!1,message:`${c.command}: ${l.reason}
`,code:1};try{on(c.php?.phpVersion)}catch(u){return{ok:!1,message:`${u.message}
`,code:1}}const d=oc(l.invocation,V);return d.kind==="serve"&&(r=d.server.host),{ok:!0,port:d.kind==="serve"?d.server.port:void 0,run:u=>o(c,d,u,s)}},receive:c=>!!t?.receive(c)}})}const Qm=["core","date","libxml","openssl","pcre","sqlite3","zlib","bcmath","calendar","ctype","curl","dom","hash","fileinfo","filter","gd","json","iconv","spl","session","mbstring","standard","mysqlnd","exif","mysqli","pdo","pdo_mysql","pdo_sqlite","phar","random","reflection","simplexml","soap","tokenizer","xml","xmlreader","xmlwriter","zip","zend opcache"];function Ta(e={}){return e.platform?.current()??{phpVersion:ha[on(e.php?.phpVersion)],extensions:new Set(Qm)}}function Ym(e,t,n=Ta()){if(e.type!=="application")return{ok:!1,reason:`The php runtime runs application services; "${e.id}" is a ${e.type} service.`};if(re(e).kind==="query")return{ok:!1,reason:`"query" readiness is for databases; service "${e.id}" runs on php.`};const r=e.command;if(!r||!tr(r))return{ok:!1,reason:`Service "${e.id}": "${r??""}" is not a PHP command (php, composer).`};const s=zi(r,e.args??[],Ki(e.env,e.root??"/",t));if(!s.ok)return{ok:!1,reason:`Service "${e.id}": ${s.reason}`};const i=t?.readText(I(e.root??"/","composer.json"));if(i!==void 0){let o;try{o=JSON.parse(i)}catch(a){return{ok:!1,reason:`Service "${e.id}": composer.json is not valid JSON (${a instanceof Error?a.message:String(a)}).`}}const c=Object.entries(o.require??{}).flatMap(([a,l])=>{if(!a.startsWith("ext-")&&!a.startsWith("php"))return[];const d=ds(a,l,n);return d?[d]:[]});if(c.length)return{ok:!1,reason:`Service "${e.id}" needs what the php-wasm image lacks: ${c.join(" ")}`}}return{ok:!0}}function gy(e,t={}){const{start:n}=wt(e,t);return{id:"php",accepts:r=>{try{return Ym(r,t.fs,Ta(t))}catch(s){return{ok:!1,reason:`Service "${r.id}": ${s instanceof Error?s.message:String(s)}`}}},start:n}}const Oe={format:2,targetFramework:"net10.0",hostAssembly:"Bfwc.DotnetHost",npmPackage:"@seanhogg/builderforce-webcontainers-dotnet",packages:{npgsql:{name:"Npgsql",version:"9.0.3",repository:"https://github.com/npgsql/npgsql.git",tag:"v9.0.3",commit:"97dc1739c6cf5890acf450f20f04e64c14c7ffd5"}}},ps=`install ${Oe.npmPackage} at the same version as @seanhogg/builderforce-webcontainers and serve its directory (or build it from source with scripts/build-dotnet-runtime.mjs)`,Pr=e=>e.replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,"&"),Ci=e=>e===" "||e==="	"||e===`
`||e==="\r",Or=e=>/[\w:.-]/.test(e);function Jm(e){const t={};let n=0;for(;n<e.length;){for(;n<e.length&&!Or(e[n]);)n++;const r=n;for(;n<e.length&&Or(e[n]);)n++;const s=e.slice(r,n);for(;n<e.length&&Ci(e[n]);)n++;if(!s||e[n]!=="=")continue;for(n++;n<e.length&&Ci(e[n]);)n++;const i=e[n];if(i!=='"'&&i!=="'")continue;const o=e.indexOf(i,n+1);if(o<0)break;t[s.toLowerCase()]=Pr(e.slice(n+1,o)),n=o+1}return t}function Zm(e,t){let n;for(let r=t;r<e.length;r++){const s=e[r];if(n)s===n&&(n=void 0);else if(s==='"'||s==="'")n=s;else if(s===">")return r}return-1}function Xm(e){const t={name:"#document",attrs:{},children:[],text:""},n=[t];let r=0;for(;r<e.length;){const s=e.indexOf("<",r),i=n[n.length-1];if(s<0){i.text+=Pr(e.slice(r));break}if(i.text+=Pr(e.slice(r,s)),e.startsWith("<!--",s)){const o=e.indexOf("-->",s+4);r=o<0?e.length:o+3}else if(e.startsWith("<![CDATA[",s)){const o=e.indexOf("]]>",s+9);i.text+=e.slice(s+9,o<0?e.length:o),r=o<0?e.length:o+3}else if(e.startsWith("<?",s)||e.startsWith("<!",s)){const o=e.indexOf(">",s+2);r=o<0?e.length:o+1}else if(e.startsWith("</",s)){const o=e.indexOf(">",s+2),c=e.slice(s+2,o<0?e.length:o).trim().toLowerCase();for(let a=n.length-1;a>0;a--)if(n[a].name.toLowerCase()===c){n.length=a;break}r=o<0?e.length:o+1}else{const o=Zm(e,s+1);if(o<0)break;let c=e.slice(s+1,o);const a=c.endsWith("/");a&&(c=c.slice(0,-1));let l=0;for(;l<c.length&&Or(c[l]);)l++;const d={name:c.slice(0,l),attrs:Jm(c.slice(l)),children:[],text:""};i.children.push(d),!a&&d.name&&n.push(d),r=o+1}}return t}const Se=(e,t)=>e.name.toLowerCase()===t.toLowerCase(),pt=(e,t)=>e.children.filter(n=>Se(n,t)),Ri=e=>e.text.trim(),xa=(e,t)=>e.children.some(n=>t.some(r=>Se(n,r))||xa(n,t));function Vt(e,t){return e.replace(/\$\(([\w.]+)\)/g,(n,r)=>t[r.toLowerCase()]??"")}function eg(e,t){const n=Vt(e,t).trim();return n?n.split(/\s+or\s+/i).some(s=>s.split(/\s+and\s+/i).every(i=>{const o=/^\(?\s*'([^']*)'\s*(==|!=)\s*'([^']*)'\s*\)?$/.exec(i.trim());if(!o)return!1;const c=o[1].toLowerCase()===o[3].toLowerCase();return o[2]==="=="?c:!c})):!0}const Pa=e=>e.split("/")[0].trim(),Ii=e=>e.split(";").map(t=>t.trim()).filter(Boolean);function Ar(e,t,n){for(const r of e.children)if(Se(r,"PropertyGroup")||Se(r,"ItemGroup"))t(r.attrs)&&n(r);else if(Se(r,"Choose")){const s=pt(r,"When").find(i=>t(i.attrs))??pt(r,"Otherwise")[0];s&&Ar(s,t,n)}}function tg(e,t,n){const r=jr(t),s=Xm(e).children.find(d=>Se(d,"Project"));if(!s)throw new Error(`${r} is not an MSBuild project (no <Project> element).`);const i=s.attrs.sdk??pt(s,"Sdk")[0]?.attrs.name??pt(s,"Import").find(d=>d.attrs.sdk)?.attrs.sdk;if(!i)throw new Error(`${r} is not an SDK-style project (no Sdk attribute): the browser runtime builds SDK-style projects only.`);if(pt(s,"Target").some(d=>xa(d,["PropertyGroup","ItemGroup"])))throw new Error(`${r} sets properties or items inside a <Target>: the browser runtime does not run MSBuild targets, so it cannot build this project as MSBuild would.`);const o=H(t),c={configuration:n,platform:"AnyCPU",os:"Unix",msbuildprojectname:r.replace(/\.\w+proj$/i,""),msbuildprojectdirectory:o},a=d=>d.condition===void 0||eg(d.condition,c);if(Ar(s,a,d=>{if(Se(d,"PropertyGroup"))for(const u of d.children)u.name&&a(u.attrs)&&(c[u.name.toLowerCase()]=Vt(Ri(u),c))}),c.targetframework??=(c.targetframeworks??"").split(";")[0]?.trim()??"",(c.enabledefaultcompileitems??"").trim().toLowerCase()==="false")throw new Error(`${r} sets EnableDefaultCompileItems to false: the browser runtime compiles every .cs file under the project (less <Compile Remove>), so it cannot build an explicit source list.`);const l={path:t,dir:o,sdk:Pa(i),properties:c,packages:[],projectReferences:[],frameworkReferences:[],usings:[],compileRemove:[],fileBased:!1};return Ar(s,a,d=>{if(Se(d,"ItemGroup"))for(const u of d.children){if(!u.name||!a(u.attrs))continue;const f=Vt(u.attrs.include??u.attrs.update??"",c);switch(u.name.toLowerCase()){case"packagereference":{if(!u.attrs.include)break;const p=Object.fromEntries(u.children.map($=>[$.name.toLowerCase(),Ri($)])),h=u.attrs.version??p.version,m=(u.attrs.privateassets??p.privateassets??"").toLowerCase()==="all";l.packages.push({name:f,...h?{version:h}:{},privateAssets:m});break}case"projectreference":l.projectReferences.push(f);break;case"frameworkreference":l.frameworkReferences.push(f);break;case"using":u.attrs.remove?l.usings.push({include:u.attrs.remove,static:!1,remove:!0}):f&&l.usings.push({include:f,...u.attrs.alias?{alias:u.attrs.alias}:{},static:(u.attrs.static??"").toLowerCase()==="true",remove:!1});break;case"compile":if(u.attrs.remove&&l.compileRemove.push(...Ii(Vt(u.attrs.remove,c))),u.attrs.include){const p=Ii(f).filter(h=>{const m=q(o,h.replace(/\\/g,"/"));return m!==o&&!m.startsWith(o==="/"?"/":`${o}/`)});if(p.length)throw new Error(`${r} compiles files outside its project (<Compile Include="${p.join(";")}">): the browser runtime builds one project's own sources.`)}break}}}),l}function ng(e,t){const n={outputtype:"Exe",implicitusings:"enable",nullable:"enable",targetframework:"net10.0"},r={path:t,dir:H(t),sdk:"Microsoft.NET.Sdk",properties:n,packages:[],projectReferences:[],frameworkReferences:[],usings:[],compileRemove:[],fileBased:!0};for(const s of rg(e)){const{kind:i,value:o}=s;if(i==="sdk")r.sdk=Pa(o.replace("@","/"));else if(i==="package"){const[c,a]=o.split("@",2);r.packages.push({name:c.trim(),...a?{version:a.trim()}:{},privateAssets:!1})}else if(i==="property"){const[c,a]=o.split("=",2);c&&a!==void 0&&(n[c.trim().toLowerCase()]=a.trim())}else i==="project"&&r.projectReferences.push(o)}return r}function rg(e){const t=[],n=e.split(`
`);for(let r=0;r<n.length;r++){const s=n[r].replace(/\r$/,"").trim();if(r===0&&s.startsWith("#!")||!s||s.startsWith("//"))continue;if(!s.startsWith("#:"))break;const i=/^#:(\w+)\s+(.+?)\s*$/.exec(s);i&&t.push({line:r,kind:i[1],value:i[2]})}return t}function sg(e){const t=e.replace(/\\/g,"/").replace(/^\.\//,"").replace(/[.+^${}()|[\]]/g,"\\$&").replace(/\*\*\//g,"\0").replace(/\*\*/g,"").replace(/\*/g,"[^/]*").replace(/\?/g,"[^/]").replace(/\u0000/g,"(?:.*/)?").replace(/\u0001/g,".*"),n=new RegExp(`^${t}$`,"i");return r=>n.test(r)}const ig=new Set(["microsoft.net.sdk","microsoft.net.sdk.web","microsoft.net.sdk.worker"]),og=/^Microsoft\.Extensions\.(?:Caching\.(?:Abstractions|Memory)|Configuration(?:\.(?:Abstractions|Binder|CommandLine|EnvironmentVariables|FileExtensions|Ini|Json|UserSecrets|Xml))?|DependencyInjection(?:\.Abstractions)?|Diagnostics(?:\.Abstractions|\.HealthChecks(?:\.Abstractions)?)?|Features|FileProviders\.(?:Abstractions|Composite|Embedded|Physical)|FileSystemGlobbing|Hosting(?:\.Abstractions)?|Http|Localization(?:\.Abstractions)?|Logging(?:\.(?:Abstractions|Configuration|Console|Debug|EventSource|TraceSource))?|ObjectPool|Options(?:\.(?:ConfigurationExtensions|DataAnnotations))?|Primitives|WebEncoders)$/i,ag=["System","System.Collections.Generic","System.IO","System.Linq","System.Net.Http","System.Threading","System.Threading.Tasks"],cg=["System.Net.Http.Json","Microsoft.AspNetCore.Builder","Microsoft.AspNetCore.Hosting","Microsoft.AspNetCore.Http","Microsoft.AspNetCore.Routing","Microsoft.Extensions.Configuration","Microsoft.Extensions.DependencyInjection","Microsoft.Extensions.Hosting","Microsoft.Extensions.Logging"],lg=["Microsoft.Extensions.Configuration","Microsoft.Extensions.DependencyInjection","Microsoft.Extensions.Hosting","Microsoft.Extensions.Logging"],Qn=e=>(e??"").trim().toLowerCase()==="true",dg=e=>["enable","true"].includes((e??"").trim().toLowerCase()),Ni=e=>(e??"").split(/[;,]/).map(t=>t.trim()).filter(Boolean);function Oa(e,t,n,r){const s=n?q(t,n):t;if(/\.csproj$/i.test(s))return e.readText(s)===void 0?{ok:!1,reason:`MSB1009: Project file does not exist. Switch: ${n}`}:{ok:!0,path:s};if(/\.(?:fs|vb)proj$/i.test(s))return{ok:!1,reason:`${jr(s)}: only C# projects build in the browser runtime.`};if(!e.isDirectory(s))return{ok:!1,reason:`MSB1009: Project file does not exist. Switch: ${n??s}`};const i=s==="/"?"/":`${s}/`,o=e.list().filter(c=>c.startsWith(i)&&!c.slice(i.length).includes("/")&&/\.csproj$/i.test(c));return o.length===1?{ok:!0,path:o[0]}:o.length>1?{ok:!1,reason:"MSB1011: Specify which project or solution file to use because this folder contains more than one project or solution file."}:{ok:!1,reason:r==="run"?`Couldn't find a project to run. Ensure a project exists in ${s}, or pass the path to the project using --project.`:"MSB1003: Specify a project or solution file. The current working directory does not contain a project or solution file."}}function ug(e,t){const n=["NET","NETCOREAPP",`NET${e}_${t}`];for(let r=e;r>=5;r--)n.push(`NET${r}_0_OR_GREATER`);return n.push("NETCOREAPP1_0_OR_GREATER","NETCOREAPP2_0_OR_GREATER","NETCOREAPP3_0_OR_GREATER","NETCOREAPP3_1_OR_GREATER"),n}function fg(e,t){const n=[];dg(e.properties.implicitusings)&&(n.push(...ag),t?n.push(...cg):e.sdk.toLowerCase()==="microsoft.net.sdk.worker"&&n.push(...lg));const r=new Set(e.usings.filter(i=>i.remove).map(i=>i.include)),s=n.filter(i=>!r.has(i)).map(i=>`global using global::${i};`);for(const i of e.usings)i.remove||r.has(i.include)||(i.alias?s.push(`global using ${i.alias} = global::${i.include};`):s.push(`global using ${i.static?"static ":""}global::${i.include};`));return s.length?`// <auto-generated/>
${[...new Set(s)].join(`
`)}
`:""}function Cr(e,t,n,r){const s=e.readText(t);if(s===void 0)return{ok:!1,reason:`${t} does not exist.`};let i;try{i=/\.cs$/i.test(t)?ng(s,t):tg(s,t,n)}catch(A){return{ok:!1,reason:A.message}}const o=jr(t);if(!ig.has(i.sdk.toLowerCase()))return{ok:!1,reason:`${o}: the ${i.sdk} SDK is not available in the browser runtime (it builds Microsoft.NET.Sdk, .Web and .Worker projects).`};const c=i.properties.targetframework??"",a=/^net(\d+)\.(\d+)$/i.exec(c);if(!a||Number(a[1])<5)return{ok:!1,reason:`${o}: target framework "${c||"(none)"}" is not available in the browser runtime (it runs .NET 5–10 projects as ${Oe.targetFramework}).`};if(Number(a[1])>10)return{ok:!1,reason:`${o} targets ${c}; the browser runtime is ${Oe.targetFramework}.`};if(i.projectReferences.length)return{ok:!1,reason:`${o}: project references (${i.projectReferences.join(", ")}) are not built in the browser runtime: build one project.`};const l=[],d=[],u=[];let f=!1;for(const A of i.packages){const E=Oe.packages[A.name.toLowerCase()];E?(d.push(A.name.toLowerCase()),A.version&&A.version!==E.version&&l.push(`${A.name} ${A.version} resolves to the bundled ${E.version}.`)):og.test(A.name)?f=!0:A.privateAssets||u.push(A.name)}if(u.length){const A=Object.values(Oe.packages).map(E=>`${E.name} ${E.version}`).join(", ");return{ok:!1,reason:`${o} references NuGet packages the browser runtime does not carry: ${u.join(", ")} (bundled: ${A}).`}}const p=i.sdk.toLowerCase(),h=p==="microsoft.net.sdk.web"||i.frameworkReferences.some(A=>A.toLowerCase()==="microsoft.aspnetcore.app"),m=i.properties,$=m.assemblyname||o.replace(/\.(?:csproj|cs)$/i,"");if(!gg($))return{ok:!1,reason:`${o}: AssemblyName "${$}" is not a valid assembly name (it names a file: no / \\ or :, and not . or ..).`};const g=(m.outputtype||(p==="microsoft.net.sdk"?"Library":"Exe")).toLowerCase(),y=n.toLowerCase()==="release",v=i.dir==="/"?"/":`${i.dir}/`,b=i.compileRemove.map(sg),S=i.fileBased?[t]:e.list().filter(A=>A.startsWith(v)&&/\.cs$/i.test(A)).filter(A=>{const E=A.slice(v.length);return!/^(?:bin|obj)\//i.test(E)&&!b.some(R=>R(E))}).sort();if(!S.length)return{ok:!1,reason:`${o}: no C# sources (.cs files) in ${i.dir}.`};for(const A of mg(e,i.dir))l.push(`${A} is ignored: the browser runtime does not read MSBuild imports.`);const T=[...Ni(yg(m.defineconstants)),...y?["RELEASE"]:["DEBUG"],"TRACE",...ug(Number(a[1]),Number(a[2]))],L=i.fileBased?`/tmp/dotnet-run/${$}/${$}.dll`:B(`${r?q(i.dir,r):`${i.dir}/bin/${n}/${c.toLowerCase()}`}/${$}.dll`);return{ok:!0,plan:{projectFile:t,projectDir:i.dir,sdk:i.sdk,web:h,fileBased:i.fileBased,assemblyName:$,outputKind:g==="exe"||g==="winexe"?"exe":"library",outputPath:L,outputInProject:!i.fileBased,sources:S,globalUsings:fg(i,h),nullable:(m.nullable||"disable").toLowerCase(),allowUnsafe:Qn(m.allowunsafeblocks),langVersion:m.langversion||pg(Number(a[1])),defines:[...new Set(T)],optimize:m.optimize?Qn(m.optimize):y,warningsAsErrors:Qn(m.treatwarningsaserrors),noWarn:["1701","1702",...Ni(m.nowarn)],referenceGroups:h||f||d.length?["netcore","aspnetcore"]:["netcore"],packages:d,notes:l}}}const pg=e=>String(e+4),hg=["Directory.Build.props","Directory.Build.targets","Directory.Packages.props"];function mg(e,t){const n=[];for(let r=t;;r=H(r)){for(const s of hg)e.readText(`${r==="/"?"":r}/${s}`)!==void 0&&n.push(`${r==="/"?"":r}/${s}`);if(r==="/")return n}}const gg=e=>!!e.trim()&&!/[/\\:\u0000-\u001f]/.test(e)&&e!=="."&&e!=="..";function $g(e){if(!e.outputInProject)return{ok:!0,paths:[]};const t=`${e.projectDir==="/"?"":B(e.projectDir)}/bin/`,n=B(e.outputPath);return!n.startsWith(t)||n.length<=t.length?{ok:!1,reason:`Refusing to clean ${n}: it is not under ${t}.`}:{ok:!0,paths:[n]}}const yg=e=>(e??"").replace(/\$\(DefineConstants\)/gi,"");function bg(e){return[...e.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(t=>t[1]??t[2]??t[3])}function wg(e,t,n,r){if(n===null)return{ok:!0};const s=I(t,"Properties","launchSettings.json"),i=e(s);if(i===void 0)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: ${s} does not exist.`}:{ok:!0};let o;try{o=JSON.parse(i).profiles??{}}catch(u){return{ok:!1,reason:`A JSON parsing exception occurred in ${s}: ${u.message}`}}const c=n?Object.entries(o).find(([u])=>u===n):Object.entries(o).find(([,u])=>u.commandName==="Project");if(!c)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: it is not in ${s}.`}:{ok:!0};const[a,l]=c,d={};for(const[u,f]of Object.entries(l.environmentVariables??{}))d[u]=String(f);return l.applicationUrl&&r.ASPNETCORE_URLS===void 0&&d.ASPNETCORE_URLS===void 0&&(d.ASPNETCORE_URLS=l.applicationUrl),{ok:!0,profile:{name:a,env:d,args:l.commandLineArgs?bg(l.commandLineArgs):[]}}}class K extends Error{name="DotnetBundleError"}const vg="/dotnet/refs",Di="bfwc-dotnet-",Aa=e=>e.endsWith("/")?e:`${e}/`,_g=e=>e instanceof Error?e.message:String(e);async function hs(e){const t=new Uint8Array(await crypto.subtle.digest("SHA-256",e));return Array.from(t,n=>n.toString(16).padStart(2,"0")).join("")}function kg(e){const t=e.Bfwc?.Host?.Exports;if(!t)throw new K("The .NET runtime bundle has no Bfwc.Host.Exports: it was not built from dotnet-host/.");return t}async function Rr(e,t,n){try{return await e(t,n)}catch(r){throw new K(`The .NET runtime bundle could not be reached (${t}: ${_g(r)}).`)}}async function Ca(e,t){const n=`${Aa(e)}manifest.json`,r=await Rr(t,n);if(!r.ok)throw new K(`The .NET runtime bundle's manifest could not be loaded (${n}: HTTP ${r.status}).`);const s=await r.text();let i;try{i=JSON.parse(s)}catch{throw new K(`The .NET runtime bundle's manifest (${n}) is not JSON.`)}if(i?.format!==Oe.format)throw new K(`The .NET runtime bundle at ${e} is format ${String(i?.format)}; this runtime reads format ${Oe.format}. To get one this runtime reads, ${ps}.`);return{manifest:i,text:s}}async function Eg(e,t=fetch){return(await Ca(e,t)).manifest}async function Sg(e,t){const n=globalThis.caches;if(!n)return(i,o)=>Rr(t,i,o);const r=`${Di}${(await hs(new TextEncoder().encode(e))).slice(0,32)}`;let s;try{s=await n.open(r);for(const i of await n.keys())i.startsWith(Di)&&i!==r&&n.delete(i)}catch{s=void 0}return async(i,o)=>{const c=await s?.match(i).catch(()=>{});if(c)return c;const a=await Rr(t,i,o);return a.ok&&s&&await s.put(i,a.clone()).catch(()=>{}),a}}async function ji(e,t,n,r){const s=n.files?.[r];if(!s)throw new K(`The .NET runtime bundle's manifest has no hash for ${r}: to get a complete one, ${ps}.`);const i=await e(new URL(r,t).href);if(!i.ok)throw new K(`${r} of the .NET runtime bundle could not be loaded (HTTP ${i.status}).`);const o=new Uint8Array(await i.arrayBuffer());if(await hs(o)!==s)throw new K(`${r} of the .NET runtime bundle does not match its manifest's hash: refusing it.`);return o}async function Tg(e,t,n){const r=[];for(const s of n){const{offset:i,length:o}=s;if(!(Number.isSafeInteger(i)&&Number.isSafeInteger(o)&&i>=0&&o>=0&&i+o<=t.byteLength)||!/^[\w.-]+\.dll$/i.test(s.name))throw new K(`The "${e}" reference pack's entry ${JSON.stringify(s.name)} is out of bounds or misnamed: refusing it.`);const a=t.subarray(i,i+o);if(await hs(a)!==s.sha256)throw new K(`${e}/${s.name} does not match its manifest's hash: refusing it.`);r.push({name:s.name,bytes:a})}return r}async function $y(e){const t=e.fetch??((h,m)=>fetch(h,m)),n=Aa(e.bundleUrl),{manifest:r,text:s}=await Ca(n,t),i=await Sg(s,t);await ji(i,n,r,r.entry);const o=e.importModule??(h=>import(h)),{dotnet:c}=await o(new URL(r.entry,n).href);let a=c.withEnvironmentVariables(e.env).withModuleConfig({onExit:h=>e.onExit?.(h)});globalThis.caches&&(a=a.withResourceLoader((h,m,$,g)=>h==="dotnetjs"?void 0:i($,g?{integrity:g}:void 0)));const l=await a.create();l.setModuleImports("bfwc",e.imports);const d=kg(await l.getAssemblyExports(r.assembly)),u=l.Module.FS,f=new Map;async function p(h){const m=f.get(h);if(m)return m;const $=r.references[h];if(!$)throw new K(`The .NET runtime bundle has no "${h}" reference assemblies.`);const g=await Tg(h,await ji(i,n,r,$.pack),$.files),y=`${vg}/${h}`;u.mkdirTree(y);const v=new Map;for(const b of g){const S=`${y}/${b.name}`;u.writeFile(S,b.bytes),v.set(`${h}/${b.name}`,S)}return f.set(h,v),v}return{exports:d,FS:u,manifest:r,async mountReferences(h){const m=new Map;for(const $ of new Set(h))for(const[g,y]of await p($))m.set(g,y);return m}}}function xg(e){const t={};for(const[n,r]of Object.entries(JSON.parse(e)))t[n.toLowerCase()]=r.length===1?r[0]:r;return t}function Pg(e){let t;const n=new Set,r=new Map,s=new Map;let i=1,o=1;const c=l=>d=>new Promise((u,f)=>{if(!t)return f(new Error("The .NET runtime is not running."));const p=i++;r.set(p,{resolve:u,reject:f}),t.Request(p,l,d.method,d.url,JSON.stringify(d.headers),d.body??new Uint8Array(0))});return{imports:{stdout:l=>e.stdout(l),stderr:l=>e.stderr(l),listen(l){return e.taken.has(l)&&!n.has(l)?!1:(e.taken.add(l),n.add(l),e.post({type:"listen",port:l}),!0)},unlisten(l){n.delete(l)&&(e.taken.delete(l),e.post({type:"unlisten",port:l}))},respondHead(l,d,u){const f=r.get(l);if(!f)return;const p=new ReadableStream({start:h=>{f.body=h},cancel:()=>{r.delete(l),t?.CancelRequest(l)}});f.resolve({status:d,headers:xg(u),body:p})},respondChunk(l,d){r.get(l)?.body?.enqueue(d.slice())},respondEnd(l,d){const u=r.get(l);if(r.delete(l),!!u){if(!u.body)return u.reject(new Error(d??"The response ended before its head."));d?u.body.error(new Error(d)):u.body.close()}},async dial(l){const d=await e.dial(l);if(!d)return-1;const u=o++;return s.set(u,d),d.onData(f=>s.has(u)&&t?.TcpData(u,f)),d.onClose(()=>{s.delete(u)&&t?.TcpClosed(u)}),u},send(l,d){s.get(l)?.send(d.slice())},hangUp(l){const d=s.get(l);s.delete(l),d?.close()}},listening:n,handlerFor:l=>n.has(l)?c(l):void 0,attach(l){t=l},stop(){t?.Stop()},closeAll(){for(const l of r.values())l.body?l.body.error(new Error("The process exited.")):l.reject(new Error("The process exited."));r.clear();for(const l of s.values())l.close();s.clear()}}}const Og={DOTNET_CLI_TELEMETRY_OPTOUT:"1",DOTNET_NOLOGO:"1",DOTNET_SKIP_FIRST_TIME_EXPERIENCE:"1"},Ra=e=>e.outputInProject?V(e.outputPath):e.outputPath;function Ag(e,t){const n=`Microsoft.AspNetCore.App ${t.runtimeVersion} [browser]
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
`}}function Yn(e,t){const n="configuration"in t?t.configuration:"Debug";if(t.kind==="run"&&t.file)return Cr(e.files,q(e.cwd,t.file),n);const r=Oa(e.files,e.cwd,t.project,t.kind==="run"?"run":"build");return r.ok?Cr(e.files,r.path,n,t.kind==="build"?t.output:void 0):r}async function Cg(e,t){const{io:n}=t,r=i=>(n.stderr(`${i}
`),{kind:"done",code:1}),s={...Og,...t.env};switch(e.kind){case"info":return n.stdout(Ag(e.what,await t.manifest())),{kind:"done",code:0};case"exec":return{kind:"runtime",work:{env:s,run:{assembly:V(q(t.cwd,e.assembly)),args:e.appArgs,cwd:V(t.cwd)}}};case"restore":case"clean":{const i=Yn(t,e);if(!i.ok)return r(i.reason);if(e.kind==="clean"){const o=$g(i.plan);if(!o.ok)return r(o.reason);const c=o.paths.filter(a=>t.files.isFile(a));c.length&&t.sendOps(c.map(a=>({op:"remove",path:a}))),n.stdout(c.length?c.map(a=>`  Deleting file "${a}".
`).join(""):`  Nothing to clean in ${H(i.plan.outputPath)}.
`)}else{for(const o of i.plan.notes)n.stdout(`  ${o}
`);n.stdout(`  Restore complete: ${i.plan.projectFile} uses ${i.plan.packages.length?"bundled packages only":"no NuGet packages"}.
`)}return{kind:"done",code:0}}case"build":{const i=Yn(t,e);return i.ok?{kind:"runtime",work:{env:s,build:i.plan}}:r(i.reason)}case"run":{const i=Yn(t,e);if(!i.ok)return r(i.reason);const o=i.plan;if(o.outputKind!=="exe")return r(`Unable to run your project.
Ensure you have a runnable project type and ensure '${o.projectFile}' supports running: its OutputType is Library.`);const c=o.fileBased?{ok:!0}:wg(l=>t.files.readText(l),o.projectDir,e.launchProfile,s);if(!c.ok)return r(c.reason);const a=o.web?o.projectDir:t.cwd;return{kind:"runtime",work:{env:{...s,...c.profile?.env},build:e.noBuild?void 0:o,run:{assembly:Ra(o),args:[...c.profile?.args??[],...e.appArgs],cwd:V(a)}}}}}}function Rg(e,t,n,r=!1){const s=new Set;for(const i of e.referenceGroups)for(const o of n.references[i]?.files??[])s.add(t.get(`${i}/${o.name}`));for(const i of e.packages)for(const o of n.packages[i]?.references??[])t.has(o)&&s.add(t.get(o));return JSON.stringify({projectFile:V(e.projectFile),projectDir:V(e.projectDir),assemblyName:e.assemblyName,outputKind:e.outputKind,outputPath:Ra(e),sources:e.sources.map(V),globalUsings:e.globalUsings,references:[...s].filter(Boolean),nullable:e.nullable,allowUnsafe:e.allowUnsafe,langVersion:e.langVersion,fileBased:e.fileBased,defines:e.defines,optimize:e.optimize,warningsAsErrors:e.warningsAsErrors,noWarn:e.noWarn,quiet:r})}async function Ig(e,t,n){if(e.build){const r=e.build;for(const c of r.notes)n.stdout(`  ${c}
`);const s=[...r.referenceGroups,...r.packages.flatMap(c=>(t.manifest.packages[c]?.references??[]).map(a=>a.split("/")[0]))],i=await t.mountReferences(s),o=await t.exports.Build(Rg(r,i,t.manifest,!!e.run));if(o!==0)return e.run&&n.stderr(`
The build failed. Fix the build errors and run again.
`),o}return e.run?t.exports.Run(e.run.assembly,e.run.args,e.run.cwd):0}const Nt="dotnet";function yy(e={},t=cs){return{foreignCommands:as(ac,t.foreignCommands),route(n,r,s){if(nr(n))return{kind:Nt,command:n,args:r};const i=Jr(n,r,s,nr);return i?{kind:Nt,...i}:t.route(n,r,s)},startOptions:(n,r)=>n===Nt?{dotnet:{...e}}:t.startOptions(n,r),receive:(n,r,s)=>n!==Nt&&t.receive(n,r,s),exited:n=>t.exited(n)}}const Li=`The .NET runtime bundle is not configured: the host must pass \`dotnet.bundleUrl\` (to get the bundle, ${ps}).`,Ng=e=>`Unhandled exception. System.IO.IOException: Failed to bind to address http://localhost:${e}: address already in use.
`;function by(e){const t=e.dial?void 0:os(e.post),n=e.dial??(r=>t.dial(r));return ss(e.post,r=>{const s={stdout:a=>r.io.stdout(a),stderr:a=>r.io.stderr(a)},i=Pg({post:e.post,dial:n,taken:r.takenPorts,...s});async function o(a,l,d,u){const f=await e.loadDotnet({bundleUrl:a,env:l,imports:i.imports,onExit:h=>r.exit(h),fetch:e.fetch});ns(u,f.FS);const p=ma(f.FS,h=>{r.exited||e.post({type:"fs",ops:h})});return r.mounted({apply:h=>p.quietly(()=>rs(f.FS,h)),flush(){try{f.exports.Flush()}catch{}p.flush()}}),f.exports.Init(),i.attach(f.exports),f.FS.mkdirTree(V(d)),f}const c=a=>{if(!(a instanceof K))throw a;return s.stderr(`${a.message}
`),1};return{addressInUse:Ng,receive:a=>!!t?.receive(a),plan(a){const l=Qi(a.command,a.args);if(!l.ok)return{ok:!1,message:`${l.reason}
`,code:1};const d=a.dotnet?.bundleUrl;return{ok:!0,async run(u){try{const f=await Cg(l.invocation,{files:u,cwd:a.cwd,env:a.env,io:s,sendOps:h=>e.post({type:"fs",ops:h}),manifest:()=>d?Eg(d,e.fetch):Promise.reject(new K(Li))});if(f.kind==="done")return{kind:"exited",code:f.code};if(!d)throw new K(Li);const p=await o(d,f.work.env,a.cwd,u);return r.exited?{kind:"exited",code:1}:{kind:"running",ports:i,done:Ig(f.work,p,s).catch(c)}}catch(f){return{kind:"exited",code:c(f)}}}}}}})}function Dg(e,t){if(e.type!=="application")return{ok:!1,reason:`The dotnet runtime runs application services; "${e.id}" is a ${e.type} service.`};if(re(e).kind==="query")return{ok:!1,reason:`"query" readiness is for databases; service "${e.id}" runs on dotnet.`};const n=e.command;if(!n||!nr(n))return{ok:!1,reason:`Service "${e.id}": "${n??""}" is not a dotnet command.`};const r=Qi(n,e.args??[]);if(!r.ok)return{ok:!1,reason:`Service "${e.id}": ${r.reason}`};const{invocation:s}=r;if(!t||s.kind!=="run"&&s.kind!=="build")return{ok:!0};const i=q("/",e.root??"/"),o=s.configuration;let c;if(s.kind==="run"&&s.file)c=q(i,s.file);else{const l=Oa(t,i,s.project,s.kind);if(!l.ok)return{ok:!1,reason:`Service "${e.id}": ${l.reason}`};c=l.path}const a=Cr(t,c,o);return a.ok?s.kind==="run"&&a.plan.outputKind!=="exe"?{ok:!1,reason:`Service "${e.id}": ${a.plan.projectFile} is a class library; it cannot run.`}:{ok:!0}:{ok:!1,reason:`Service "${e.id}": ${a.reason}`}}function wy(e,t={}){const{start:n}=wt(e,t);return{id:"dotnet",accepts:r=>Dg(r,t.fs),start:n}}const Jn="rust";function vy(e=cs){return{foreignCommands:as(cc,e.foreignCommands),route(t,n,r){return Yi(t)?{kind:Jn,command:t,args:n}:e.route(t,n,r)},startOptions:(t,n)=>t===Jn?{}:e.startOptions(t,n),receive:(t,n,r)=>t!==Jn&&e.receive(t,n,r),exited:t=>e.exited(t)}}function jg(e){return e.length<8||e[0]!==0||e[1]!==97||e[2]!==115||e[3]!==109?"not-wasm":e[4]===1&&e[5]===0&&e[6]===0&&e[7]===0?"module":e[6]===1&&e[7]===0?"component":"not-wasm"}function Lg(e,t){if(t==="not-wasm")return`${e} is not a WebAssembly module.`;if(t==="component")return`${e} is a WebAssembly component (WASI preview 2, wasm32-wasip2); this runtime runs preview1 core modules — build for wasm32-wasip1.`}function Mg(e,t){if(e.type!=="application")return{ok:!1,reason:`The rust runtime runs application services; "${e.id}" is a ${e.type} service.`};if(re(e).kind==="query")return{ok:!1,reason:`"query" readiness is for databases; service "${e.id}" runs on rust.`};const n=e.command;if(!n||!Yi(n))return{ok:!1,reason:`Service "${e.id}": "${n??""}" is not a Rust runtime command. The rust runtime runs ${lc}.`};const r=dc(n,e.args??[]);if(!r.ok)return{ok:!1,reason:`Service "${e.id}": ${r.reason}`};if(!t)return{ok:!0};const s=q(q("/",e.root??"/"),r.invocation.module),i=t.readFile(s);if(i===void 0)return{ok:!1,reason:`Service "${e.id}": ${s} does not exist — the rust runtime runs prebuilt modules: ${uc}.`};const o=Lg(s,typeof i=="string"?"not-wasm":jg(i));return o?{ok:!1,reason:`Service "${e.id}": ${o}`}:{ok:!0}}function _y(e,t={}){const{start:n}=wt(e,t);return{id:"rust",accepts:r=>Mg(r,t.fs),start:n}}const Ir=["logs","diagnostics","methodology"],Ia={"path-absolute":"It is absolute.","path-parent":'It has a ".." segment.',"path-empty":"It is empty."},Ug={methodology:".builderforce/methodology",logs:".builderforce/logs",diagnostics:".builderforce/diagnostics"},qg=/^[A-Za-z]:/;function ms(e){const t=e.trim();return t===""?"path-empty":t.startsWith("/")||t.startsWith("\\")||qg.test(t)?"path-absolute":t.split(/[/\\]/).some(n=>n==="..")?"path-parent":null}function ky(e,t){return Na(e)[t]??Ug[t]}function Na(e){const t={};if(typeof e!="object"||e===null||Array.isArray(e))return t;for(const n of Ir){const r=e[n];typeof r=="string"&&ms(r)===null&&(t[n]=r.trim())}return t}const Bg=[{name:"minute",min:0,max:59},{name:"hour",min:0,max:23},{name:"day of month",min:1,max:31},{name:"month",min:1,max:12,names:["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"],nameBase:1},{name:"day of week",min:0,max:7,names:["SUN","MON","TUE","WED","THU","FRI","SAT"],nameBase:0}],Fg={"@yearly":"0 0 1 1 *","@annually":"0 0 1 1 *","@monthly":"0 0 1 * *","@weekly":"0 0 * * 0","@daily":"0 0 * * *","@midnight":"0 0 * * *","@hourly":"0 * * * *"},Wg=[31,29,31,30,31,30,31,31,30,31,30,31];function Mi(e,t){if(/^\d+$/.test(e))return Number(e);const n=t.names?.indexOf(e.toUpperCase())??-1;return n>=0?n+(t.nameBase??0):void 0}function Gg(e,t){const n=new Set;for(const r of e.split(",")){const[s,i,o]=r.split("/");if(o!==void 0||!s)return`"${r}" in the ${t.name} field is not a value, range or step.`;let c=1;if(i!==void 0){if(!/^\d+$/.test(i)||Number(i)<1)return`Step "${i}" in the ${t.name} field must be a positive whole number.`;c=Number(i)}let a,l;if(s==="*")a=t.min,l=t.max;else{const[d,u,f]=s.split("-");if(f!==void 0||!d)return`"${s}" in the ${t.name} field is not a value or range.`;a=Mi(d,t),l=u!==void 0?Mi(u,t):i!==void 0?t.max:a}if(a===void 0||l===void 0)return`"${s}" in the ${t.name} field is not a value.`;if(a<t.min||l>t.max||a>l)return`"${s}" is outside the ${t.name} field's range ${t.min}-${t.max}.`;for(let d=a;d<=l;d+=c)n.add(d)}return[...n].sort((r,s)=>r-s)}function Da(e){const t=e.trim(),r=(Fg[t.toLowerCase()]??t).split(/\s+/).filter(Boolean);if(r.length!==5)return{ok:!1,reason:`A cron schedule has 5 fields (minute hour day-of-month month day-of-week); "${t}" has ${r.length}.`};const s=[];for(let p=0;p<5;p++){const h=Gg(r[p],Bg[p]);if(typeof h=="string")return{ok:!1,reason:h};s.push(h)}const[i,o,c,a,l]=s,d=[...new Set(l.map(p=>p%7))].sort((p,h)=>p-h),u=!r[2].startsWith("*"),f=!r[4].startsWith("*");return u&&!f&&!a.some(p=>c.some(h=>h<=Wg[p-1]))?{ok:!1,reason:`"${t}" never fires: no chosen month has the chosen day.`}:{ok:!0,schedule:{source:t,minutes:i,hours:o,daysOfMonth:c,months:a,daysOfWeek:d,dayOfMonthRestricted:u,dayOfWeekRestricted:f}}}const Ui=new Map;function ja(e){let t=Ui.get(e);return t||(t=new Intl.DateTimeFormat("en-US",{timeZone:e,hourCycle:"h23",year:"numeric",month:"numeric",day:"numeric",hour:"numeric",minute:"numeric",second:"numeric"}),Ui.set(e,t)),t}function La(e){try{return ja(e),!0}catch{return!1}}function Nr(e,t){if(t==="UTC")return e;const n={};for(const r of ja(t).formatToParts(new Date(e)))r.type!=="literal"&&(n[r.type]=Number(r.value));return Date.UTC(n.year,n.month-1,n.day,n.hour%24,n.minute,n.second)}function Hg(e,t){if(t==="UTC")return e;const n=new Set;for(const r of[e-864e5,e,e+864e5]){const s=Nr(r,t)-r,i=e-s;Nr(i,t)===e&&n.add(i)}return n.size===0?void 0:Math.min(...n)}const Dt=6e4,Vg=8;function zg(e,t){const n=e.daysOfMonth.includes(t.getUTCDate()),r=e.daysOfWeek.includes(t.getUTCDay());return e.dayOfMonthRestricted&&e.dayOfWeekRestricted?n||r:e.dayOfMonthRestricted?n:e.dayOfWeekRestricted?r:!0}function Kg(e,t){const n=new Date(t),r=n.getUTCFullYear()+Vg;for(;n.getUTCFullYear()<=r;){if(!e.months.includes(n.getUTCMonth()+1)){n.setUTCMonth(n.getUTCMonth()+1,1),n.setUTCHours(0,0,0,0);continue}if(!zg(e,n)){n.setUTCDate(n.getUTCDate()+1),n.setUTCHours(0,0,0,0);continue}if(!e.hours.includes(n.getUTCHours())){n.setUTCHours(n.getUTCHours()+1,0,0,0);continue}if(!e.minutes.includes(n.getUTCMinutes())){n.setUTCMinutes(n.getUTCMinutes()+1,0,0);continue}return n.getTime()}}function qi(e,t,n="UTC"){const r=t.getTime();let s=Math.floor(Nr(r,n)/Dt)*Dt+Dt;for(let i=0;i<1e4;i++){const o=Kg(e,s);if(o===void 0)return;const c=Hg(o,n);if(c!==void 0&&c>r)return new Date(c);s=o+Dt}}const Qg=/^(\d+)(ms|s|m|h|d)$/,Yg={ms:1,s:1e3,m:6e4,h:36e5,d:864e5};function Ma(e){const t=Qg.exec(e.trim());if(!t)return;const n=Number(t[1])*Yg[t[2]];return n>0&&Number.isSafeInteger(n)?n:void 0}function Ne(e){return typeof e=="string"&&e.trim().length>0}function He(e,t,n){return e===void 0?{}:N(e)?e:(n.push(_("invalid-value",t,{detail:"Expected an object keyed by id."})),{})}function ue(e,t,n,r){e!==void 0&&!(typeof e=="string"&&t.includes(e))&&r.push(_("invalid-value",n,{value:String(e),detail:`Use one of: ${t.join(", ")}.`}))}function ye(e,t,n,r){e!==void 0&&typeof e!==t&&r.push(_("invalid-value",n,{value:String(e),detail:`Expected a ${t}.`}))}function Re(e,t,n){return e===void 0?[]:Array.isArray(e)&&e.every(r=>typeof r=="string")?e:(n.push(_("invalid-value",t,{detail:"Expected a list of strings."})),[])}function Ie(e,t,n,r){const s=e[t];if(s!=null&&s!=="")return s;r.push(_("missing-field",n,{value:t}))}function Ua(e,t,n){e!==void 0&&(typeof e!="string"||Ma(e)===void 0)&&n.push(_("invalid-duration",t,{value:String(e)}))}function ht(e,t,n){for(const r of Object.keys(e))(!Mr.test(r)||!Jt(r))&&n.push(_("invalid-id",`${t}.${r}`,{value:r}))}function qa(e,t,n){const r=typeof e=="string"?Da(e):{ok:!1,reason:"Expected a string."};r.ok||n.push(_("invalid-schedule",t,{value:String(e),detail:r.reason}))}function Ba(e,t,n){e!==void 0&&!(typeof e=="string"&&La(e))&&n.push(_("invalid-timezone",t,{value:String(e)}))}const Jg=["/__bf","/__bfwc"],Zg=/^\/[^/\\]+\.html?$/i;function Fa(e){const t=e.lastIndexOf("@");if(t<=0)return;const n=e.slice(0,t),r=e.slice(t+1);return n&&r&&!/\s/.test(e)&&Kt(r)?{name:n,range:r}:void 0}function Ey(e){const t={};for(const n of e??[]){const r=typeof n=="string"?Fa(n):void 0;r&&(t[r.name]=r.range)}return t}function Sy(e){const t=yt(e);if(t.kind==="argv"){const[n,...r]=t.argv;return n===void 0?void 0:{command:n,args:r}}return t.kind==="shell"?{command:"bfsh",args:["-c",t.line]}:void 0}function Wa(e){if(typeof e!="string")return null;try{const t=new URL(e);return(t.protocol==="http:"||t.protocol==="https:")&&!t.username&&!t.password&&!t.search&&!t.hash?t:null}catch{return null}}function Ga(e){return typeof e!="string"||!e.startsWith("/")||e==="/"||/[?#\\]/.test(e)||e.split("/").includes("..")?!1:!Jg.some(t=>e===t||e.startsWith(`${t}/`))}function Ty(e){const t=e.ingress?.proxies;return Array.isArray(t)?t.filter(n=>N(n)&&Ga(n.path)&&Wa(n.target)!==null):[]}function Xg(e,t){if(e===void 0)return;if(!Array.isArray(e)){t.push(_("invalid-value","ingress.proxies",{detail:'Expected a list of { "path", "target" }.'}));return}const n=new Set;e.forEach((r,s)=>{const i=`ingress.proxies.${s}`;if(!N(r)){t.push(_("invalid-value",i,{detail:'Expected { "path", "target" }.'}));return}Ga(r.path)?n.has(r.path.replace(/\/+$/,""))?t.push(_("invalid-value",`${i}.path`,{value:r.path,detail:"Another proxy has this path."})):n.add(r.path.replace(/\/+$/,"")):t.push(_("invalid-value",`${i}.path`,{value:r.path===void 0?void 0:String(r.path),detail:'A proxy path starts with "/", is not "/" and does not use /__bf or /__bfwc.'})),Wa(r.target)===null&&t.push(_("invalid-value",`${i}.target`,{value:r.target===void 0?void 0:String(r.target),detail:"A proxy target is an http(s) URL without credentials, query or fragment."}))})}function Zn(e,t,n){return e===void 0?[]:Array.isArray(e)&&e.every(Ne)?e:(n.push(_("invalid-value",t,{detail:"Expected a list of non-empty strings."})),[])}function e$(e,t){Zn(e.setup,"setup",t).forEach((n,r)=>{yt(n).kind==="invalid"&&t.push(_("invalid-value",`setup.${r}`,{value:n,detail:"The command line cannot be read."}))}),e.startPage!==void 0&&!(typeof e.startPage=="string"&&Zg.test(e.startPage))&&t.push(_("invalid-value","startPage",{value:String(e.startPage),detail:'A start page is an HTML file directly in the project, like "/mockup.html".'})),Zn(e.egress,"egress",t),Zn(e.cdnPins,"cdnPins",t).forEach((n,r)=>{Fa(n)===void 0&&t.push(_("invalid-value",`cdnPins.${r}`,{value:n,detail:'A pin is "name@range", e.g. "react@^18.3.0", with a registry range.'}))}),Xg(N(e.ingress)?e.ingress.proxies:void 0,t)}const t$=e=>({supported:!1,reason:`${e} in the browser arrives in a later release.`}),j=e=>({supported:!0,provider:e}),ae=e=>({supported:!1,reason:e}),Bi="Infrastructure modules are applied only by a customer-cloud target (AWS, Azure, GCP).",gs={postgres:{browser:j("pglite"),cloudflare:j("neon"),aws:j("rds"),azure:j("azure-postgres"),gcp:j("cloud-sql")},redis:{browser:j("valkey"),cloudflare:j("upstash"),aws:j("elasticache"),azure:j("azure-cache"),gcp:j("memorystore")},queue:{browser:j("valkey"),cloudflare:j("cloudflare-queues"),aws:j("sqs"),azure:j("service-bus"),gcp:j("pubsub")},"object-storage":{browser:j("indexeddb-s3"),cloudflare:j("r2"),aws:j("s3"),azure:j("blob-storage"),gcp:j("gcs")},mail:{browser:t$("The mail catcher"),cloudflare:j("connection"),aws:j("connection"),azure:j("connection"),gcp:j("connection")},graph:{browser:ae("A graph database (Neo4j, Memgraph) has no browser stand-in that speaks its protocol."),cloudflare:ae("Cloudflare hosts no graph database."),aws:j("connection"),azure:j("connection"),gcp:j("connection")},connection:{browser:j("vault"),cloudflare:j("vault"),aws:j("vault"),azure:j("vault"),gcp:j("vault")},ai:{browser:j("host-relay"),cloudflare:ae("app-token"),aws:ae("app-token"),azure:ae("app-token"),gcp:ae("app-token")},external:{browser:ae(Bi),cloudflare:ae(Bi),aws:j("opentofu"),azure:j("opentofu"),gcp:j("opentofu")}},Ha={browser:{supported:!1,reason:"Scheduled jobs arrive in a later release."},cloudflare:j("cron-triggers"),aws:j("eventbridge"),azure:j("container-apps-jobs"),gcp:j("cloud-scheduler")},xy=Object.keys(gs);function Va(e){return typeof e=="string"&&Object.prototype.hasOwnProperty.call(gs,e)}function $s(e,t){const n=Va(e)?gs[e]:void 0;return n?n[t]??ae(`"${t}" is not a known target.`):ae(`"${e}" is not a known resource type.`)}function Py(e,t){return $s(e,t).supported}const n$=["model","models","modelId","provider"],r$=["role","workload"],s$=/[/:.]/,Fi={manual:["manual"],cron:["cron","timezone"],service:["service","event"]},i$='A trigger is { "manual": true }, { "cron", "timezone"? } or { "service", "event" }.';function ys(e,t,n){for(const r of e)n.push(_("invalid-value",r.path?`${t}.${r.path}`:t,{detail:r.detail}))}function o$(e,t,n){const r=He(e.capabilities,"capabilities",n);ht(r,"capabilities",n);const s=[];for(const[o,c]of Object.entries(r)){const a=`capabilities.${o}`,l=t.get(o);if(!l){n.push(_("unknown-capability",a,{value:o}));continue}s.push(o);for(const d of l.dependsOn)ne(r,d)||n.push(_("capability-missing-dependency",a,{value:d}));ys(l.validateConfig?.(c)??[],a,n)}const i=$d(s,t);i.ok||n.push(_("capability-dependency-cycle","capabilities",{detail:i.cycle.join(" → ")}));for(const[o,c]of Object.entries(Hr(e))){const a=N(c)?c.target:void 0;if(Gr.includes(a))for(const l of s)for(const d of t.get(l).requires){const u=$s(d,a);u.supported||n.push(_("capability-unsupported-target",`environments.${o}`,{severity:"warning",value:l,detail:`It needs "${d}": ${u.reason??"unsupported"}.`}))}}}function a$(e){const t=N(e.capabilities)?e.capabilities:{},n=ne(t,mt)?t[mt]:void 0;return N(n)&&(Vr.validateConfig?.(n)??[]).length===0?n:{}}function c$(e,t,n){const r=r$.filter(o=>e[o]!==void 0);if(r.length===0){n.push(_("missing-field",t,{value:"role"}));return}if(r.length>1){n.push(_("invalid-value",t,{detail:"Declare a role or a workload, not both."}));return}const s=r[0],i=e[s];typeof i=="string"&&Io.test(i)||(typeof i=="string"&&s$.test(i)?n.push(_("agent-model-id",`${t}.${s}`,{value:i})):n.push(_("invalid-value",`${t}.${s}`,{value:String(i),detail:'A role is a lowercase key, e.g. "developer".'})))}function l$(e,t,n){if(typeof e!="string"){ye(e,"string",t,n);return}const r=ms(e);r&&n.push(_("invalid-path",t,{value:e,detail:Ia[r]}))}function d$(e,t,n,r){const s=Lo(e);if(ys(s,t,r),!(s.length>0||!Array.isArray(e))){for(const i of e)i.startsWith(Dd)&&!jd(i)&&r.push(_("invalid-value",t,{value:i,detail:`Environment tools: ${Bo.join(", ")}.`}));r.push(...Mo(e,n,t))}}function u$(e,t,n,r){const s=jo(e);ys(s,t,r),!(s.length>0||!N(e))&&r.push(...Uo(e,n,t))}function f$(e,t,n,r){if(e!==void 0){if(!Array.isArray(e)){r.push(_("invalid-value",t,{detail:"Expected a list of triggers."}));return}e.forEach((s,i)=>{const o=`${t}.${i}`,c=N(s)?Object.keys(Fi).filter(d=>s[d]!==void 0):[],a=c.length===1?c[0]:void 0;if(!a||!Object.keys(s).every(d=>Fi[a].includes(d))){r.push(_("invalid-value",o,{detail:i$}));return}const l=s;a==="manual"?l.manual!==!0&&r.push(_("invalid-value",`${o}.manual`,{value:String(l.manual),detail:"Set it to true."})):a==="cron"?(qa(l.cron,`${o}.cron`,r),Ba(l.timezone,`${o}.timezone`,r)):((typeof l.service!="string"||!ne(n,l.service))&&r.push(_("unknown-service",`${o}.service`,{value:String(l.service)})),Ne(l.event)||r.push(_("missing-field",o,{value:"event"})))})}}function p$(e,t,n){const r=He(e.agents,"agents",n);ht(r,"agents",n);const s=Object.keys(r);if(s.length===0)return;const i=N(e.capabilities)?e.capabilities:{};ne(i,mt)||n.push(_("capability-not-enabled","agents",{value:mt}));const o=a$(e);n.push(...qo("maxAgents",s.length,o.maxAgents,"agents",`At most ${o.maxAgents} agents; ${s.length} are declared.`));for(const[c,a]of Object.entries(r)){const l=`agents.${c}`;if(!N(a)){n.push(_("invalid-value",l,{detail:"Expected an agent object."}));continue}for(const d of n$)ne(a,d)&&n.push(_("agent-model-id",`${l}.${d}`,{value:d}));c$(a,l,n),l$(a.instructions,`${l}.instructions`,n),Re(a.skills,`${l}.skills`,n),d$(a.tools,`${l}.tools`,o,n),a.memory!==void 0&&!(typeof a.memory=="string"&&Mr.test(a.memory))&&n.push(_("invalid-value",`${l}.memory`,{value:String(a.memory),detail:'A memory namespace starts with a letter and has only letters, digits, "_" and "-".'})),f$(a.triggers,`${l}.triggers`,t,n),u$(a.budget,`${l}.budget`,o,n)}}const za="node",Ka="browser",Dr=(e,t)=>e===za&&t===Ka;function Qa(e,t,n,r){const s=n===za?`the ${r} target has no shell to run it`:`the ${n} runtime has no shell to run it`;return _("shell-command-unsupported",`${e}.command`,{value:t,detail:`Only node services on the ${Ka} target run a command through the shell (bfsh); ${s}.`})}function hn(e,t,n,r=yt(t)){if(r.kind==="invalid")return[_("invalid-value",`${e}.command`,{value:t,detail:`The command line cannot be read: ${r.reason}.`})];const s=[];return r.kind==="shell"&&n!==void 0&&n.length>0&&s.push(_("shell-command-with-args",`${e}.args`,{value:t})),r.strayBackslash&&s.push(_("command-backslash",`${e}.command`,{severity:"warning",value:t})),s}function h$(e){return e.code==="command-backslash"}function m$(e,t,n,r){const s=t.args??[],i=`services.${e}`,o=yt(t.command);if(r.push(...hn(i,t.command,s,o)),o.kind==="argv"){const[c,...a]=o.argv,l=[...a,...s];return l.length>0?{command:c,args:l}:{command:c}}if(o.kind==="shell"){if(Dr(t.runtime,n)&&s.length===0)return{command:"bfsh",args:["-c",o.line]};Dr(t.runtime,n)||r.push(Qa(i,t.command,t.runtime,n))}return s.length>0?{command:t.command,args:[...s]}:{command:t.command}}function g$(e,t,n,r){const s=t.run;if(!s||typeof s.command!="string")return[];const i=`jobs.${e}.run`,o=yt(s.command),c=hn(i,s.command,void 0,o),a=n[s.service]?.runtime;return o.kind==="shell"&&a!==void 0&&Ha[r].supported&&!Dr(a,r)&&c.push(Qa(i,s.command,a,r)),c}const $$=["http","port","query","exitZero","started"],y$=["redis","native"],b$=["neo4j","memgraph","age"],w$=["frontend","backend"],v$=["never","on-failure","always"],Ya=["session","always-on"],_$=["concurrency","cpu","requests"],k$=["allow","forbid","replace"],E$=["skip","run-once"];function S$(e,t){for(const[n,r]of Object.entries(e)){const s=`resources.${n}`;if(!N(r)){t.push(_("invalid-value",s,{detail:"Expected a resource object."}));continue}const i=Ie(r,"type",s,t);if(i!==void 0){if(!Va(i)){t.push(_("unknown-resource-type",`${s}.type`,{value:String(i)}));continue}switch((i==="postgres"||i==="redis")&&ye(r.persistent,"boolean",`${s}.persistent`,t),i){case"postgres":for(const o of Re(r.extensions,`${s}.extensions`,t))Ts.includes(o)||t.push(_("invalid-value",`${s}.extensions`,{value:o,detail:`Use one of: ${Ts.join(", ")}.`}));ye(r.name,"string",`${s}.name`,t);break;case"redis":r.maxMemoryMb!==void 0&&!(typeof r.maxMemoryMb=="number"&&r.maxMemoryMb>0)&&t.push(_("invalid-value",`${s}.maxMemoryMb`,{value:String(r.maxMemoryMb),detail:"Expected a positive number."}));break;case"queue":{const o=Ie(r,"engine",s,t);if(ue(o,y$,`${s}.engine`,t),o==="redis"){const c=typeof r.on=="string"?e[r.on]:void 0;(!N(c)||c.type!=="redis")&&t.push(_("invalid-queue-host",`${s}.on`,{value:r.on===void 0?void 0:String(r.on)}))}break}case"graph":ue(Ie(r,"engine",s,t),b$,`${s}.engine`,t);break;case"connection":Ne(r.connection)||t.push(_("missing-field",s,{value:"connection"}));break;case"ai":Re(r.models,`${s}.models`,t);break;case"external":Ne(r.module)||t.push(_("missing-field",s,{value:"module"})),Re(r.outputs,`${s}.outputs`,t);break}}}}function T$(e,t,n){if(e===void 0)return;if(!N(e)){n.push(_("invalid-readiness",t));return}const r=$$.filter(s=>e[s]!==void 0);r.length!==1?n.push(_("invalid-readiness",t,{detail:r.length>1?`It names ${r.join(" and ")}.`:void 0})):(r[0]==="http"?!(typeof e.http=="string"&&e.http.startsWith("/")):e[r[0]]!==!0)&&n.push(_("invalid-readiness",`${t}.${r[0]}`,{detail:r[0]==="http"?'An http check names a path starting with "/".':"Set it to true."})),Ua(e.timeout,`${t}.timeout`,n)}function x$(e,t,n){const r=new Map;for(const[s,i]of Object.entries(e)){const o=`services.${s}`;if(!N(i)){n.push(_("invalid-value",o,{detail:"Expected a service object."}));continue}if(ne(t,s)&&n.push(_("duplicate-id",o,{value:s})),Ne(i.runtime)||n.push(_("missing-field",o,{value:"runtime"})),Ne(i.command)?n.push(...hn(o,i.command,Array.isArray(i.args)?i.args:void 0)):n.push(_("missing-field",o,{value:"command"})),ye(i.root,"string",`${o}.root`,n),Re(i.args,`${o}.args`,n),i.port!==void 0){const c=i.port;typeof c!="number"||!Number.isInteger(c)||c<1||c>65535?n.push(_("invalid-port",`${o}.port`,{value:String(c)})):r.set(c,[...r.get(c)??[],s])}ue(i.role,w$,`${o}.role`,n);for(const c of Re(i.uses,`${o}.uses`,n))ne(t,c)?i.role==="frontend"&&n.push(_("frontend-uses-credentials",`${o}.uses`,{value:c,severity:"warning"})):n.push(_("unknown-resource",`${o}.uses`,{value:c}));for(const c of Re(i.dependsOn,`${o}.dependsOn`,n))ne(e,c)||n.push(_("unknown-service",`${o}.dependsOn`,{value:c}));if(T$(i.readiness,`${o}.readiness`,n),ue(i.restart,v$,`${o}.restart`,n),i.env!==void 0&&!(N(i.env)&&Object.values(i.env).every(c=>typeof c=="string")))n.push(_("invalid-value",`${o}.env`,{detail:"Expected an object of string values."}));else for(const[c,a]of Object.entries(i.env??{}))mc(a)&&n.push(_("invalid-value",`${o}.env.${c}`,{value:a,detail:"Reference another variable as ${UPPER_SNAKE_NAME}."}));ue(i.availability,Ya,`${o}.availability`,n),P$(i.scale,`${o}.scale`,n),ye(i.enabled,"boolean",`${o}.enabled`,n)}for(const[s,i]of r)i.length>1&&n.push(_("duplicate-port","services",{value:String(s),detail:`Claimed by ${i.join(", ")}.`}))}function P$(e,t,n){if(e===void 0)return;if(!N(e)){n.push(_("invalid-value",t,{detail:"Expected an object."}));return}const r=s=>s===void 0||typeof s=="number"&&Number.isInteger(s)&&s>=0;!r(e.min)||!r(e.max)?n.push(_("invalid-value",t,{detail:"min and max are whole numbers of instances."})):typeof e.min=="number"&&typeof e.max=="number"&&e.min>e.max&&n.push(_("invalid-value",t,{detail:"min is above max."})),ue(e.metric,_$,`${t}.metric`,n)}function O$(e,t,n){for(const[r,s]of Object.entries(e)){const i=`jobs.${r}`;if(!N(s)){n.push(_("invalid-value",i,{detail:"Expected a job object."}));continue}const o=Ie(s,"schedule",i,n);o!==void 0&&qa(o,`${i}.schedule`,n),Ba(s.timezone,`${i}.timezone`,n),s.run!==void 0&&s.invoke!==void 0?n.push(_("invalid-value",i,{detail:"A job either runs a command or invokes an endpoint, not both."})):s.run===void 0&&s.invoke===void 0&&n.push(_("missing-field",i,{value:"run"}));const c=s.run??s.invoke,a=`${i}.${s.run!==void 0?"run":"invoke"}`;if(c!==void 0&&!N(c))n.push(_("invalid-value",a,{detail:"Expected an object."}));else if(N(c)){const l=Ie(c,"service",a,n),d=typeof l=="string"?t[l]:void 0;l!==void 0&&d===void 0&&n.push(_("unknown-service",`${a}.service`,{value:String(l)})),s.run!==void 0?Ne(c.command)?n.push(...hn(a,c.command,void 0)):n.push(_("missing-field",a,{value:"command"})):(typeof c.path=="string"&&c.path.startsWith("/")||n.push(_("invalid-value",`${a}.path`,{value:c.path===void 0?void 0:String(c.path),detail:'An endpoint path starts with "/".'})),ue(c.method,Oo,`${a}.method`,n),N(d)&&d.port===void 0&&n.push(_("invoke-without-port",a,{value:String(l)})))}ue(s.concurrency,k$,`${i}.concurrency`,n),Ua(s.timeout,`${i}.timeout`,n),ue(s.missed,E$,`${i}.missed`,n),ue(s.availability,Ya,`${i}.availability`,n)}}function A$(e,t,n){if(e===void 0)return;const r=N(e)?e.routes:void 0;if(!(r===void 0&&N(e)&&e.proxies!==void 0)){if(!Array.isArray(r)){n.push(_("invalid-value","ingress",{detail:'Expected { "routes": [...] }.'}));return}r.forEach((s,i)=>{const o=`ingress.routes.${i}`;!N(s)||!(typeof s.path=="string"&&s.path.startsWith("/"))?n.push(_("invalid-value",o,{detail:'A route has a path starting with "/" and a service.'})):(typeof s.service!="string"||!ne(t,s.service))&&n.push(_("unknown-service",`${o}.service`,{value:String(s.service)}))})}}function C$(e,t){He(e.environments,"environments",t);for(const[n,r]of Object.entries(Hr(e))){const s=`environments.${n}`;if(!N(r)){t.push(_("invalid-value",s,{detail:"Expected an environment object."}));continue}const i=Ie(r,"target",s,t);i!==void 0&&!Gr.includes(i)&&t.push(_("unknown-target",`${s}.target`,{value:String(i)}));const o=Ie(r,"tier",s,t);o!==void 0&&!Po.includes(o)&&t.push(_("invalid-tier",`${s}.tier`,{value:String(o)})),ye(r.debug,"boolean",`${s}.debug`,t),ye(r.connection,"string",`${s}.connection`,t),o==="production"&&r.debug===!0&&t.push(_("debug-in-production",`${s}.debug`,{value:n})),t.push(...Co(e,n,r))}}function R$(e,t){if(e!==void 0){if(!N(e)){t.push(_("invalid-value","paths",{severity:"warning",detail:"Expected an object with logs, diagnostics or methodology."}));return}for(const[n,r]of Object.entries(e)){const s=`paths.${n}`;if(!Ir.includes(n))t.push(_("invalid-value",s,{severity:"warning",detail:`Use one of: ${Ir.join(", ")}.`}));else if(typeof r!="string")t.push(_("invalid-value",s,{severity:"warning",value:String(r),detail:"Expected a string."}));else{const i=ms(r);i&&t.push(_("invalid-path",s,{severity:"warning",value:r,detail:Ia[i]}))}}}}function Ja(e,t={}){const n=[],r=e;r.version!==1&&n.push(_("unsupported-version","version",{value:String(r.version)})),ye(r.name,"string","name",n),ye(r.$schema,"string","$schema",n);const s=He(r.resources,"resources",n),i=He(r.services,"services",n),o=He(r.jobs,"jobs",n);return ht(s,"resources",n),ht(i,"services",n),ht(o,"jobs",n),S$(s,n),x$(i,s,n),O$(o,i,n),A$(r.ingress,i,n),e$(r,n),C$(e,n),R$(r.paths,n),o$(e,t.capabilities??fr,n),p$(e,i,n),n}function Oy(e,t={}){let n;try{n=JSON.parse(e.replace(/^﻿/,""))}catch(a){return{manifest:null,issues:[_("invalid-json","",{detail:a instanceof Error?a.message:String(a)})]}}if(!N(n))return{manifest:null,issues:[_("not-an-object","")]};if(n.version===void 0)return{manifest:null,legacy:n,issues:[_("legacy-format","version",{severity:"info"})]};if(n.version!==1)return{manifest:null,issues:[_("unsupported-version","version",{value:JSON.stringify(n.version)})]};const r=Ja(n,t);if(n.paths===void 0)return{manifest:n,issues:r};const{paths:s,...i}=n,o=Na(s);return{manifest:Object.keys(o).length?{...i,paths:o}:i,issues:r}}const I$={node:[{name:"NODE_ENV",values:{production:"production",development:"development",debug:"development"}}],php:[{name:"APP_ENV",values:{production:"production",development:"local",debug:"local"}},{name:"APP_DEBUG",values:{production:"false",development:"false",debug:"true"}}],dotnet:[{name:"ASPNETCORE_ENVIRONMENT",values:{production:"Production",development:"Development",debug:"Development"}},{name:"DOTNET_ENVIRONMENT",values:{production:"Production",development:"Development",debug:"Development"}}],python:[{name:"FLASK_DEBUG",values:{production:"0",development:"0",debug:"1"}},{name:"DJANGO_DEBUG",values:{production:"False",development:"False",debug:"True"}},{name:"PYTHONDEVMODE",values:{debug:"1"}}],rust:[{name:"RUST_LOG",values:{production:"info",development:"info",debug:"debug"}}]};function bs(e){return e.tier==="non-production"&&e.debug===!0}function N$(e){return e.tier==="production"?"production":bs(e)?"debug":"development"}function D$(e,t){const n=N$(t),r={BUILDERFORCE_ENV:t.name,BUILDERFORCE_TIER:t.tier,BUILDERFORCE_DEBUG:String(bs(t))};for(const s of I$[e]??[]){const i=s.values[n];i!==void 0&&(r[s.name]=i)}return r}function Ay(e){return e.tier!=="non-production"?"off":bs(e)?"verbose":"basic"}const j$={postgres:5432},Za=new Set(["connection","ai"]);function L$(e){const t=e.timeout===void 0?void 0:Ma(e.timeout),n=t===void 0?{}:{timeoutMs:t};if("http"in e)return{kind:"http",path:e.http,...n};if("port"in e)return{kind:"port",...n};if("query"in e)return{kind:"query",...n};if("exitZero"in e)return{kind:"exit-zero",...n};if("started"in e)return{kind:"started",...n}}function Wi(e,t){let n=e;for(;t.has(n);)n++;return t.add(n),n}function M$(e,t,n,r,s,i){const o=(t.uses??[]).flatMap(u=>{if(r.has(u))return[u];const f=s[u];return n.target==="browser"&&f?.type==="queue"&&f.engine==="redis"&&f.on&&r.has(f.on)?[f.on]:[]}),c=[...new Set([...t.dependsOn??[],...o])],a=(t.uses??[]).flatMap(u=>{const f=s[u];if(n.target==="browser"&&f?.type==="queue"&&f.engine==="redis")return[{id:u,type:"queue"}];if(n.target==="browser"&&f?.type==="object-storage")return[{id:u,type:f.type}];if(!f||!Za.has(f.type))return[];const p={id:u,type:f.type};return f.type==="ai"&&f.models&&(p.models=[...f.models]),[p]}),l=t.readiness?L$(t.readiness):t.port===void 0&&t.restart==="always"?{kind:"started"}:void 0,d={id:e,type:"application",runtime:t.runtime,env:{...D$(t.runtime,n),...t.env}};return t.role&&(d.role=t.role),t.root&&(d.root=t.root),t.command?Object.assign(d,m$(e,t,n.target,i)):t.args&&(d.args=[...t.args]),t.port!==void 0&&(d.port=t.port),c.length>0&&(d.dependsOn=c),l&&(d.readiness=l),t.restart&&(d.restartPolicy=t.restart),a.length>0&&(d.resourceUses=a),d}function U$(e,t,n,r){return{id:e,type:"database",runtime:n,port:r,database:{engine:"postgres",provider:n,persistent:t.persistent??!1,...t.name?{name:t.name}:{},...t.extensions?.length?{extensions:[...t.extensions]}:{}}}}function q$(e){if(e.code.startsWith("ingress-"))return _("spec","ingress",{spec:e});const t="serviceId"in e?e.serviceId:void 0;return _("spec",t?`services.${t}`:"services",{spec:e})}function B$(e,t,n){if(n.size===0)return[];const r=[],s=(i,o)=>{typeof o=="string"&&n.has(o)&&r.push(_("disabled-service",i,{value:o}))};for(const[i,o]of t)for(const c of o.dependsOn??[])s(`services.${i}.dependsOn`,c);(e.ingress?.routes??[]).forEach((i,o)=>s(`ingress.routes.${o}.service`,i.service));for(const[i,o]of Object.entries(N(e.jobs)?e.jobs:{}))s(`jobs.${i}.${o.run?"run":"invoke"}.service`,(o.run??o.invoke)?.service);return r}function Cy(e,t,n){const r=_d(e,t),s=[...Ja(e).filter(b=>!h$(b)),...r.issues],i=r.manifest,o=r.environment;if(!i||!o||Fs(s))return{spec:null,environment:o,declined:[],issues:Ws(s)};const c=i.resources??{},a=i.services??{},l=Object.entries(a).filter(([,b])=>b.enabled!==!1),d=new Set(Object.keys(a).filter(b=>a[b].enabled===!1));s.push(...B$(i,l,d));const u=[],f=[],p=new Set,h=new Set(l.flatMap(([,b])=>b.port===void 0?[]:[b.port]));for(const[b,S]of Object.entries(c)){const T=$s(S.type,o.target);if(!T.supported){u.push({id:b,reason:T.reason??`The ${o.target} target does not host "${S.type}" resources.`});continue}const L=j$[S.type];if(S.type==="postgres"&&L!==void 0&&T.provider)f.push(U$(b,S,T.provider,Wi(L,h))),p.add(b);else if(o.target==="browser"&&S.type==="redis"){const A=Object.values(c).some(E=>E.type==="queue"&&E.engine==="redis"&&E.on===b);if(A&&S.persistent===!1){u.push({id:b,reason:"A Redis queue requires persistent message storage."});continue}f.push({id:b,type:"database",runtime:"valkey",port:Wi(6379,h),database:{engine:"redis",provider:"valkey",persistent:S.persistent??A,maxMemoryMb:S.maxMemoryMb},readiness:{kind:"query"}}),p.add(b)}else o.target==="browser"&&S.type==="queue"?(S.engine!=="redis"||!S.on||c[S.on]?.type!=="redis")&&u.push({id:b,reason:"The browser supports Redis queues backed by a declared Redis resource."}):!Za.has(S.type)&&!(S.type==="object-storage"&&o.target==="browser")&&u.push({id:b,reason:`"${S.type}" resources on ${o.target} are provisioned by its deployment, not run by the application runtime.`})}for(const[b,S]of l)f.push(M$(b,S,o,p,c,s));const m=N(i.jobs)?Object.keys(i.jobs):[];for(const[b,S]of Object.entries(i.jobs??{}))s.push(...g$(b,S,a,o.target));const $=Ha[o.target];if(!$.supported)for(const b of m)s.push(_("jobs-not-run",`jobs.${b}`,{severity:"warning",detail:$.reason}));const g={projectId:n.projectId,services:f};i.name!==void 0&&(g.name=i.name);const y=i.ingress?.routes??[];y.length>0&&(g.ingress={routes:y.map(b=>({path:b.path,serviceId:b.service}))}),s.push(...ro(g).map(q$));const v=Ws(s);return{spec:Fs(v)?null:g,environment:o,declined:u,issues:v}}const Xa="^[A-Za-z][A-Za-z0-9_-]*$",F$="^\\d+(ms|s|m|h|d)$",ce=e=>({$ref:`#/$defs/${e}`}),jt=e=>({type:"object",propertyNames:{pattern:Xa},additionalProperties:ce(e)}),Te={type:"array",items:{type:"string"}},Gi={enum:["session","always-on"]},Hi={type:"string",pattern:Io.source},Xn=(e,t)=>({type:"object",properties:e,required:t,additionalProperties:!1}),fe=(e,t={},n=[])=>({type:"object",properties:{type:{const:e},...t},required:["type",...n],additionalProperties:!1}),nt=(e,t)=>({type:"object",properties:{[e]:t,timeout:ce("duration")},required:[e],additionalProperties:!1}),Ry={$schema:"https://json-schema.org/draft/2020-12/schema",$id:bd,title:"Builderforce app manifest v1 (builderforce.json)",type:"object",properties:{$schema:{type:"string"},version:{const:1},name:{type:"string"},resources:jt("resource"),services:jt("service"),jobs:jt("job"),ingress:ce("ingress"),environments:{type:"object",additionalProperties:ce("environment")},paths:ce("paths"),capabilities:{type:"object",properties:Object.fromEntries(fr.ids().map(e=>[e,fr.get(e).configSchema]))},agents:jt("agent"),setup:{type:"array",items:{type:"string",minLength:1},description:"Command lines run once, in order, before the services start; the first non-zero exit stops the launch."},startPage:{type:"string",pattern:"^/[^/\\\\]+\\.html?$",description:'An HTML file directly in the project, shown at "/" instead of index.html.'},egress:{type:"array",items:{type:"string",pattern:"^(https|wss)://"},description:'Origins previews may reach beyond their own and the package CDN. https/wss origins, no path; a wildcard needs two labels after "*.".'},cdnPins:{type:"array",items:{type:"string",pattern:"^.+@.+$"},description:'Package versions pinned on the CDN, "name@range".'}},required:["version"],additionalProperties:!1,$defs:{duration:{type:"string",pattern:F$},budget:No,trigger:{oneOf:[Xn({manual:{const:!0}},["manual"]),Xn({cron:{type:"string",minLength:1},timezone:{type:"string"}},["cron"]),Xn({service:{type:"string"},event:{type:"string",minLength:1}},["service","event"])]},agent:{type:"object",properties:{role:Hi,workload:Hi,instructions:{type:"string",description:"Project-relative. No absolute path, no .. segment."},skills:Te,tools:Do,memory:{type:"string",pattern:Xa},triggers:{type:"array",items:ce("trigger")},budget:ce("budget")},oneOf:[{required:["role"]},{required:["workload"]}],additionalProperties:!1},resource:{oneOf:[fe("postgres",{persistent:{type:"boolean"},extensions:Te,name:{type:"string"}}),fe("redis",{persistent:{type:"boolean"},maxMemoryMb:{type:"number",exclusiveMinimum:0}}),fe("queue",{engine:{enum:["redis","native"]},on:{type:"string"}},["engine"]),fe("object-storage"),fe("mail"),fe("graph",{engine:{enum:["neo4j","memgraph","age"]}},["engine"]),fe("connection",{connection:{type:"string",minLength:1}},["connection"]),fe("ai",{models:Te}),fe("external",{module:{type:"string",minLength:1},outputs:Te},["module"])]},readiness:{oneOf:[nt("http",{type:"string",pattern:"^/"}),nt("port",{const:!0}),nt("query",{const:!0}),nt("exitZero",{const:!0}),nt("started",{const:!0})]},service:{type:"object",properties:{runtime:{type:"string",minLength:1},root:{type:"string"},command:{type:"string",minLength:1},args:Te,port:{type:"integer",minimum:1,maximum:65535},role:{enum:["frontend","backend"]},uses:Te,dependsOn:Te,readiness:ce("readiness"),restart:{enum:["never","on-failure","always"]},env:{type:"object",additionalProperties:{type:"string"}},availability:Gi,enabled:{type:"boolean"},scale:{type:"object",properties:{min:{type:"integer",minimum:0},max:{type:"integer",minimum:0},metric:{enum:["concurrency","cpu","requests"]}},additionalProperties:!1}},required:["runtime","command"],additionalProperties:!1},job:{type:"object",properties:{schedule:{type:"string",minLength:1},timezone:{type:"string"},run:{type:"object",properties:{service:{type:"string"},command:{type:"string",minLength:1}},required:["service","command"],additionalProperties:!1},invoke:{type:"object",properties:{service:{type:"string"},method:{enum:[...Oo]},path:{type:"string",pattern:"^/"}},required:["service","path"],additionalProperties:!1},concurrency:{enum:["allow","forbid","replace"]},timeout:ce("duration"),missed:{enum:["skip","run-once"]},availability:Gi},required:["schedule"],oneOf:[{required:["run"]},{required:["invoke"]}],additionalProperties:!1},ingress:{type:"object",properties:{routes:{type:"array",items:{type:"object",properties:{path:{type:"string",pattern:"^/"},service:{type:"string"}},required:["path","service"],additionalProperties:!1}},proxies:{type:"array",description:"Same-origin proxies to a host-side service (the local launcher). Loopback targets only.",items:{type:"object",properties:{path:{type:"string",pattern:"^/[^?#\\\\]+$",description:'Starts with "/", not "/__bf" or "/__bfwc".'},target:{type:"string",pattern:"^https?://",description:"An http(s) URL without credentials, query or fragment."}},required:["path","target"],additionalProperties:!1}}},anyOf:[{required:["routes"]},{required:["proxies"]}],additionalProperties:!1},overrides:{type:"object",properties:{services:{type:"object",additionalProperties:{type:"object"}},resources:{type:"object",additionalProperties:{type:"object"}},jobs:{type:"object",additionalProperties:{type:"object"}}},additionalProperties:!1},paths:{type:"object",properties:{logs:{type:"string",description:"Project-relative. Default .builderforce/logs. No absolute path, no .. segment."},diagnostics:{type:"string",description:"Project-relative. Default .builderforce/diagnostics. No absolute path, no .. segment."},methodology:{type:"string",description:"Project-relative. Default .builderforce/methodology. No absolute path, no .. segment."}},additionalProperties:!1},environment:{type:"object",properties:{target:{enum:[...Gr]},connection:{type:"string"},tier:{enum:[...Po]},debug:{type:"boolean"},overrides:ce("overrides")},required:["target","tier"],if:{properties:{tier:{const:"production"}}},then:{properties:{debug:{const:!1}}},additionalProperties:!1}}},W$=2**31-1,G$=6e4,H$="UTC",V$="allow",z$="skip";function Iy(e){const t=[];for(const[n,r]of Object.entries(e.jobs??{}))t.push({id:`job:${n}`,source:"job",target:n,cron:r.schedule,timeZone:r.timezone,concurrency:r.concurrency,missed:r.missed});for(const[n,r]of Object.entries(e.agents??{}))(r.triggers??[]).forEach((s,i)=>{"cron"in s&&t.push({id:`agent:${n}:${i}`,source:"agent",target:n,cron:s.cron,timeZone:s.timezone})});return t}function Ny(e){const t=e.now??(()=>new Date),n=e.setTimer??((g,y)=>setTimeout(g,y)),r=e.clearTimer??(g=>clearTimeout(g)),{lease:s}=e,i=[],o=[];for(const g of e.triggers){const y=Da(g.cron),v=g.timeZone??H$;y.ok?La(v)?o.push({trigger:g,schedule:y.schedule,timeZone:v,watermark:e.since?.getTime(),handle:void 0,running:new Set}):i.push({trigger:g,reason:`"${v}" is not an IANA time zone.`}):i.push({trigger:g,reason:y.reason})}let c=!1,a=!1,l;function d(){for(const g of o)g.handle!==void 0&&r(g.handle),g.handle=void 0;l=void 0}function u(){const g=s.state;if(!c||g.kind!=="owner"||g.fencingToken===l)return;l!==void 0&&h(),l=g.fencingToken;const y=t().getTime();for(const v of o)v.watermark??=y,m(v)}function f(g,y){const v=Math.max(0,y-t().getTime());g.handle=n(()=>{g.handle=void 0,m(g)},Math.min(v,W$))}function p(){const g=s.state;return l!==void 0&&g.kind==="owner"&&g.fencingToken===l&&s.assertFence(l)?!0:(h(),!1)}function h(){d();for(const g of o)g.watermark=void 0}function m(g){if(!c||!p())return;const y=t().getTime(),v=g.watermark??y,b=qi(g.schedule,new Date(v),g.timeZone);if(b===void 0)return;if(b.getTime()>y){f(g,b.getTime());return}const S=qi(g.schedule,new Date(Math.max(v,y-G$)),g.timeZone),T=S!==void 0&&S.getTime()<=y?S:void 0;g.watermark=y,(T===void 0||b.getTime()<T.getTime())&&(g.trigger.missed??z$)==="skip"&&e.onSkip?.(g.trigger,b,"missed"),T?$(g,T):g.trigger.missed==="run-once"&&$(g,b),m(g)}function $(g,y){const v=g.trigger.concurrency??V$;if(v==="forbid"&&g.running.size>0){e.onSkip?.(g.trigger,y,"overlap");return}if(v==="replace")for(const T of g.running)T.abort();const b=new AbortController;g.running.add(b);let S;try{S=e.onFire(g.trigger,y,b.signal)}catch(T){S=Promise.reject(T)}S.then(()=>g.running.delete(b),T=>{g.running.delete(b),e.onError(T,g.trigger,y)})}return{invalid:i,start(){c||(c=!0,a||(a=!0,s.onOwner(u)),u())},stop(){c=!1,d()}}}function Dy(e,t,n={}){const r=n.task??((s,i)=>`Scheduled run of ${s.target} (${s.cron}) for ${i.toISOString()}`);return async(s,i,o)=>{if(s.source!=="agent")throw new Error(`Trigger ${s.id} is not an agent trigger.`);const{runId:c}=await e.start(s.target,{task:r(s,i),correlation:{...t,agentId:s.target,correlationId:`${s.id}@${i.toISOString()}`}});let a;const l=()=>{a??=e.cancel(c).then(()=>{},u=>({error:u}))};o.aborted?l():o.addEventListener("abort",l,{once:!0});try{for await(const u of e.events(c));}finally{o.removeEventListener("abort",l)}const d=await a;if(d)throw d.error}}export{yn as ACTIVE_STATES,Vr as AGENTS_CAPABILITY,mt as AGENTS_CAPABILITY_ID,ur as AGENTS_POLICY_SCHEMA,dr as AGENT_BUDGET_KEYS,No as AGENT_BUDGET_SCHEMA,Io as AGENT_ROLE_PATTERN,bd as APP_MANIFEST_SCHEMA_URL,Ry as APP_MANIFEST_SCHEMA_V1,wc as ApplicationSpecError,Go as ApplicationStartError,fr as BUILTIN_CAPABILITIES,Di as BUNDLE_CACHE_PREFIX,Td as CHILD_RUNTIMES_CAPABILITY,kd as CHILD_RUNTIMES_CAPABILITY_ID,Ed as CHILD_RUNTIMES_CONFIG_SCHEMA,rr as CREDENTIAL_POLICY,Zi as DATABASE_PROVIDER_DEFAULTS,pc as DATABASE_URL_SCHEMES,wd as DEFAULT_ENVIRONMENTS,oy as DEFAULT_PGLITE_URL,Lh as DEFAULT_PHP_VERSION,Mh as DEFAULT_PHP_WASM_BASE_URL,fp as DEFAULT_PYODIDE_INDEX_URL,fm as DEFAULT_REPOSITORY_URL,Ic as DEFAULT_RESTART_LIMITS,Me as DIST_LIMITS,Oe as DOTNET_BUNDLE,ac as DOTNET_COMMAND_PATTERN,Og as DOTNET_ENV,Nt as DOTNET_KIND,bf as DatabaseCoordinationError,de as DistRefused,K as DotnetBundleError,Po as ENVIRONMENT_TIERS,It as FRONT_SCRIPT,Oo as HTTP_METHODS,Sc as IllegalTransitionError,us as InvalidPackageName,Ha as JOB_CAPABILITIES,Gr as MANIFEST_TARGETS,Tr as MAX_RESPONSE_BYTES,W$ as MAX_TIMER_DELAY_MS,Op as NATIVE_ONLY_PACKAGES,bu as NODE_DECLINED_COMMANDS,wu as NODE_READINESS,G$ as ON_TIME_TOLERANCE_MS,Up as OPEN_FILE_SYNC_MS,Ia as PATH_ISSUE_DETAIL,dp as PGLITE_VERSION,nm as PGSQL_REASON,sc as PHP_COMMAND_PATTERN,Ct as PHP_KIND,Qm as PHP_WASM_EXTENSIONS,ha as PHP_WASM_RELEASES,vr as PHP_WASM_VERSION,it as PIP_RECORD_LIMITS,Ts as POSTGRES_EXTENSIONS,ge as PROJECT_MOUNT,up as PYODIDE_VERSION,nc as PYTHON_COMMAND_PATTERN,vg as REFERENCE_ROOT,Jg as RESERVED_INGRESS_PREFIXES,gs as RESOURCE_CAPABILITIES,xy as RESOURCE_TYPES,ft as RUNTIME_LIBRARY_ROOT,Ap as RUNTIME_PROVIDED_PACKAGES,My as RUST_COMPILE_GATE,Jn as RUST_KIND,lc as RUST_PROFILE,Pe as ResolveError,fa as SEND_HIGH_WATER_MARK,Uy as SERVER_COMMANDS,Ec as SERVICE_TRANSITIONS,Cd as STATE_CAPABILITY,xd as STATE_CAPABILITY_ID,Pd as STATE_CONFIG_SCHEMA,Z$ as STATE_POLICY_DEFAULTS,Ve as STATE_STRATEGIES,gi as SUPPORTED_PHP_VERSIONS,dt as ServiceFailure,Y$ as ServiceGraphPolicy,I$ as TIER_ENV_CONVENTIONS,Ro as TOOL_KEY_PATTERN,Do as TOOL_LIST_SCHEMA,yr as TRAINING_ARTIFACT_DIR,di as TRAINING_SINK_DEFAULTS,Sh as VIRTUAL_TCP_MODULE,Ug as WORKSPACE_PATH_DEFAULTS,Ir as WORKSPACE_PATH_KEYS,jc as acceptApplication,Dg as acceptsDotnetService,ku as acceptsNodeService,Dn as acceptsPgliteService,Ym as acceptsPhpService,jh as acceptsPythonService,Mg as acceptsRustService,cp as acceptsValkeyService,ap as acceptsWorkersService,Dy as agentTriggerFire,Nd as allowedTools,bp as artifactKeyId,_c as assertValidSpec,ty as bodyChunks,jo as budgetIssues,Uo as budgetWideningIssues,Tc as canTransition,Ey as cdnPinsOf,bm as checkDistUrl,Ke as checkPackageName,on as checkPhpVersion,Tf as claimDatabase,Iy as collectTriggers,Ee as compareVersions,Rg as compilePlan,pu as connectionSecretsUnfilled,qo as countWideningIssues,gd as createCapabilityRegistry,kh as createChannelTransport,Eh as createDialTransport,Pg as createDotnetBridge,yy as createDotnetProcessKind,wy as createDotnetProvider,by as createDotnetWorkerProcess,Ny as createJobScheduler,xc as createLifecycle,wt as createNodeProvider,_m as createPackageSource,ry as createPgliteProvider,py as createPhpProcessKind,gy as createPhpProvider,my as createPhpWorkerProcess,yp as createPipRecord,Dc as createProviderRegistry,cy as createPythonProcessKind,uy as createPythonProvider,dy as createPythonWorkerProcess,vy as createRustProcessKind,_y as createRustProvider,wp as createTrainingArtifactStore,Tp as createTrainingChannel,Ep as createTrainingSink,iy as createValkeyProvider,sy as createWorkersProvider,eo as databaseName,to as databaseUrl,Jh as declaredClasses,Xh as dependencyOrder,Lp as describeInstall,no as describeIssue,J$ as describeManifestIssue,Ay as diagnosticsLevel,Vm as dialSocketClass,sm as encodePackageName,pe as envName,Hr as environmentsOf,eg as evaluateCondition,mm as expandMinified,Vt as expandProperties,Ta as expectedPlatform,Oa as findProject,ug as frameworkDefines,Ft as fromPhpPath,ly as fromPyodidePath,Em as frontScript,Pi as githubRepository,sg as globMatcher,mc as hasMalformedReference,Yp as headersOf,Ji as ingressPathKey,Ty as ingressProxiesOf,Q$ as ingressTable,Wa as ingressTargetUrl,zm as installPhpSockets,Qp as installPythonExtensions,br as installRequirements,Wm as installRuntimeLibrary,xh as installVirtualSockets,gc as interpolateEnv,nr as isDotnetCommand,Ga as isIngressProxyPath,Gm as isLocalAddress,tr as isPhpCommand,gt as isPlatformPackage,er as isPythonCommand,Va as isResourceType,Yi as isRustCommand,La as isValidTimeZone,$y as loadDotnetRuntime,fy as loadPhpRuntime,ay as loadPyodideRuntime,am as lockText,Fs as manifestHasErrors,rc as mapInvocationPaths,oc as mapPhpInvocationPaths,Lr as mayConnectToDatabase,lr as mergeOverrides,X$ as narrowChildPolicy,ny as narrowHostRelay,sa as nativeOnlyReason,qi as nextFire,Cp as noWheelReason,$e as normalizeName,yd as orderByDependencies,$d as orderCapabilities,Dp as packagesWithoutWheels,Fa as parseCdnPin,ls as parseConstraint,Da as parseCron,Qi as parseDotnetCommand,Ma as parseDuration,ng as parseFileBasedProgram,Oy as parseManifest,zi as parsePhpCommand,tg as parseProjectFile,Np as parsePyproject,Vi as parsePythonCommand,Zr as parseRequirement,Ip as parseRequirementsTxt,dc as parseRustCommand,qy as parseServerCommand,Qe as parseVersion,na as parseWorkersCommand,Cf as pgliteDataDir,Ge as phpLiteral,_r as phpString,Ki as phpSurroundings,qh as phpWasmModuleUrls,Ti as pickVersion,Cr as planBuild,ia as planRequirements,ds as platformShortfall,Cg as prepareInvocation,Th as pythonTcpModule,ba as rankVersions,an as readCapped,wg as readLaunchProfile,Eg as readManifest,es as readProjectRequirements,Xr as readRequirementFile,re as readinessOf,cn as receivesDatabaseCredentials,ki as requireArguments,_d as resolveEnvironment,q as resolveFrom,cm as resolvePackages,$s as resourceCapability,Nc as restartDecision,fc as restartPolicyOf,zt as roleOf,lm as rootRequirements,Tm as routeRequest,um as runComposer,Ig as runWithRuntime,om as runtimePackages,vi as satisfies,bc as serviceEnv,so as serviceGraph,hc as serviceMap,Sy as setupCommandOf,hs as sha256Hex,lo as shellCommandWords,bg as splitArgs,yt as splitCommandLine,ey as startApplicationRuntime,Pf as startDatabaseHost,Pm as startPhpWebServer,Zp as startPythonAppServer,Xp as startRequestedAppServer,Py as targetSupports,D$ as tierEnv,N$ as tierMode,Cy as toApplicationSpec,V as toPhpPath,At as toPyodidePath,L$ as toReadinessSpec,Pp as tomlStringArray,ui as tomlTable,Lo as toolListIssues,Mo as toolWideningIssues,ma as trackPhpWrites,ma as trackWrappedFsWrites,$m as unpackDist,im as unsupportedRepositories,Na as usableWorkspacePaths,kp as validArtifactPath,$a as validPackageName,$p as validPipInstall,Ja as validateManifest,ro as validateSpec,ms as validateWorkspacePath,gm as versionsOf,yc as withoutDatabaseCredentials,op as workerEntrySource,ky as workspacePathOf,$i as writeAutoloader};
