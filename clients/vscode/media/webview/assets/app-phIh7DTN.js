import{n as F,j as N,d as z,r as B,p as nl,a as rl,P as sl,i as hr,b as Do,m as il,c as mr,e as ol,f as al,g as jo,h as Lo,k as cl,l as Xr,o as gr,D as ll,q as Mo,s as Uo,R as dl,t as ul,u as fl,v as pl}from"./checkpointCompletion.worker-CX4sbhAz.js";import{w as uv,S as fv,x as pv}from"./checkpointCompletion.worker-CX4sbhAz.js";const Js=["vector"];function se(e){return e.readiness?e.readiness:e.type==="training"?{kind:"started"}:e.port===void 0?{kind:"exit-zero"}:{kind:"port"}}function hl(e){return e.restartPolicy??(e.type==="training"?"never":"on-failure")}function an(e){return e.role??"backend"}function qo(e){const t=e.replace(/\/+$/,"");return t===""?"/":t}function bw(e){const t=new Map(e.services.flatMap(i=>i.port===void 0?[]:[[i.id,i.port]])),n=(e.ingress?.routes??[]).flatMap(i=>t.has(i.serviceId)&&i.path?.startsWith("/")?[{path:qo(i.path),serviceId:i.serviceId,port:t.get(i.serviceId)}]:[]).sort((i,o)=>o.path.length-i.path.length),r=e.services.filter(i=>i.type==="application"&&i.role==="frontend"),s=n.find(i=>i.path==="/")?.serviceId??(r.length===1?r[0].id:void 0);return s===void 0?{routes:n}:{routes:n,frontend:s}}const $r={frontend:{databaseCredentials:!1},backend:{databaseCredentials:!0}},ml={postgres:"postgres",redis:"redis",postgresql:"postgres",mysql:"mysql",mongodb:"mongodb"};function $e(e){return e.toUpperCase().replace(/[^A-Z0-9]/g,"_")}function gl(e){const t={};for(const n of e.services)n.type==="application"&&n.port!==void 0&&(t[`${$e(n.id)}_URL`]=`http://localhost:${n.port}`);return t}const Bo={pglite:{name:"postgres",passwordless:!0}},Fo=/\$\{([A-Z0-9_]+)\}/g;function $l(e){return e.replace(Fo,"").includes("${")}function yl(e,t,n=""){return Object.fromEntries(Object.entries(e).map(([r,s])=>[r,s.replace(Fo,(i,o)=>{const a=t[o];if(a===void 0)throw new Error(`Service "${n}": env ${r} references unset \${${o}}`);return a})]))}function Wo(e,t){return t.name??Bo[t.provider]?.name??e.id}function Go(e,t,n){const r=ml[t.engine.toLowerCase()];if(!r||e.port===void 0)return;if(t.engine==="redis")return n?`redis://${encodeURIComponent(n.user)}:${encodeURIComponent(n.password)}@localhost:${e.port}/0`:void 0;const s=Bo[t.provider]??{},i=encodeURIComponent(n?.user??t.user??"postgres"),o=n?n.password:t.password??(s.passwordless?void 0:"postgres"),a=o===void 0?i:`${i}:${encodeURIComponent(o)}`;return`${r}://${a}@localhost:${e.port}/${encodeURIComponent(Wo(e,t))}`}function Sn(e){return e.type==="database"?!1:$r[an(e)].databaseCredentials}function Zr(e,t){return t.type==="database"&&Sn(e)&&(e.dependsOn??[]).includes(t.id)}function bl(e){const t=new Set;for(const n of e.services){const r=n.type==="database"&&n.database?Go(n,n.database):void 0;r&&t.add(r)}return t}function wl(e,t){const n=bl(t);return Object.fromEntries(Object.entries(e).filter(([r,s])=>!/(^|_)(DATABASE|REDIS)(_HTTP)?_URL$/.test(r)&&!n.has(s)))}function vl(e,t,n={}){const r=e.services.find(o=>o.id===t);if(!r)throw new Error(`No service "${t}" in this application.`);const i={...$r[an(r)].databaseCredentials?{...e.env}:wl(e.env??{},e),...gl(e)};if(i.BUILDERFORCE_SERVICE=r.id,i.BUILDERFORCE_PROJECT_ID=e.projectId,r.port!==void 0&&(i.PORT=String(r.port)),Sn(r)){const o=[],a=[],c=[];for(const l of r.dependsOn??[]){const d=e.services.find(p=>p.id===l&&p.type==="database");if(!d?.database||!Zr(r,d))continue;const u=Go(d,d.database,n.databaseCredentials?.(d,r));if(!u)continue;if(d.database.engine==="redis"){i[`${$e(d.id)}_REDIS_URL`]=u,c.push(u);continue}i[`${$e(d.id)}_DATABASE_URL`]=u,o.push(u);const f=n.databaseHttpEndpoint?.(d,r);f&&(i[`${$e(d.id)}_DATABASE_HTTP_URL`]=f.url,a.push(f.url))}o.length===1&&(i.DATABASE_URL=o[0]),a.length===1&&(i.DATABASE_HTTP_URL=a[0]),c.length===1&&(i.REDIS_URL=c[0]);for(const l of r.resourceUses??[])l.type==="queue"&&(i[$e(l.id)+"_QUEUE"]=l.id)}if(n.aiEndpoint&&$r[an(r)].databaseCredentials){const o=[];for(const a of r.resourceUses??[]){if(a.type!=="ai")continue;const c=n.aiEndpoint(a.id,r);if(!c)continue;const l=c.baseUrl.replace(/\/+$/,"");i[`${$e(a.id)}_AI_BASE_URL`]=l,o.push(l)}o.length===1&&(i.AI_BASE_URL=o[0])}return{...i,...yl(r.env??{},i,r.id)}}const es=/^[A-Za-z][A-Za-z0-9_-]*$/;function Ho(e){switch(e.code){case"missing-project-id":return"The application has no project id.";case"invalid-id":return`Service id "${e.serviceId}" must start with a letter and contain only letters, digits, "_" and "-".`;case"duplicate-service":return`Service id "${e.serviceId}" is used more than once.`;case"env-name-collision":return`Services ${e.serviceIds.join(", ")} would share the environment name ${e.envName}_URL.`;case"missing-runtime":return`Service "${e.serviceId}" names no runtime.`;case"unknown-dependency":return`Service "${e.serviceId}" depends on "${e.dependency}", which is not a service of this application.`;case"dependency-cycle":return`Services depend on each other in a cycle: ${e.cycle.join(" -> ")} -> ${e.cycle[0]}.`;case"invalid-port":return`Service "${e.serviceId}" has port ${e.port}; a port is a whole number from 1 to 65535.`;case"duplicate-port":return`Port ${e.port} is claimed by more than one service: ${e.serviceIds.join(", ")}.`;case"missing-port":return`Service "${e.serviceId}" uses "${e.readiness}" readiness but has no port.`;case"invalid-timeout":return`Service "${e.serviceId}" has readiness timeout ${e.timeoutMs}; a timeout is a positive number of milliseconds.`;case"missing-health-path":return`Service "${e.serviceId}" uses "http" readiness without a path.`;case"missing-command":return`Service "${e.serviceId}" has no command to run.`;case"missing-database":return`Database service "${e.serviceId}" has no database settings (engine, provider, persistent).`;case"training-port":return`Training service "${e.serviceId}" has a port; a training service serves nothing.`;case"preview-multiple":return`Only one service may set "preview": true; ${e.serviceIds.join(", ")} all do.`;case"preview-not-servable":return`Service "${e.serviceId}" sets "preview": true but cannot serve a page; a preview service is not a database and has a port.`;case"ingress-invalid-path":return`Ingress route "${e.path}" must be a path starting with "/".`;case"ingress-duplicate-path":return`Ingress route "${e.path}" is declared more than once.`;case"ingress-unknown-service":return`Ingress route "${e.path}" names "${e.serviceId}", which is not a service of this application.`;case"ingress-missing-port":return`Ingress route "${e.path}" names service "${e.serviceId}", which has no port.`}}class _l extends Error{issues;constructor(t){super(`Invalid application spec:
${t.map(n=>`- ${Ho(n)}`).join(`
`)}`),this.issues=t,this.name="ApplicationSpecError"}}function zo(e){const t=[];e.projectId?.trim()||t.push({code:"missing-project-id"});const n=new Set,r=new Map,s=new Map;for(const i of e.services){es.test(i.id)||t.push({code:"invalid-id",serviceId:i.id}),n.has(i.id)?t.push({code:"duplicate-service",serviceId:i.id}):s.set($e(i.id),[...s.get($e(i.id))??[],i.id]),n.add(i.id),i.runtime?.trim()||t.push({code:"missing-runtime",serviceId:i.id}),i.port!==void 0&&(!Number.isInteger(i.port)||i.port<1||i.port>65535?t.push({code:"invalid-port",serviceId:i.id,port:i.port}):r.set(i.port,[...r.get(i.port)??[],i.id]));const o=se(i);(o.kind==="port"||o.kind==="http")&&i.port===void 0&&t.push({code:"missing-port",serviceId:i.id,readiness:o.kind}),o.kind==="http"&&!o.path?.trim()&&t.push({code:"missing-health-path",serviceId:i.id}),o.timeoutMs!==void 0&&!(Number.isFinite(o.timeoutMs)&&o.timeoutMs>0)&&t.push({code:"invalid-timeout",serviceId:i.id,timeoutMs:o.timeoutMs}),i.type!=="database"&&!i.command&&t.push({code:"missing-command",serviceId:i.id}),i.type==="database"&&!i.database&&t.push({code:"missing-database",serviceId:i.id}),i.type==="training"&&i.port!==void 0&&t.push({code:"training-port",serviceId:i.id})}for(const[i,o]of s)o.length>1&&t.push({code:"env-name-collision",envName:i,serviceIds:o});for(const[i,o]of r)o.length>1&&t.push({code:"duplicate-port",port:i,serviceIds:o});for(const i of e.services)for(const o of i.dependsOn??[])n.has(o)||t.push({code:"unknown-dependency",serviceId:i.id,dependency:o});for(const i of Tl(e))t.push({code:"dependency-cycle",cycle:i});return t.push(...kl(e)),t.push(...El(e)),t}function kl(e){const t=e.services.filter(r=>r.preview===!0),n=t.filter(r=>r.type==="database"||r.port===void 0).map(r=>({code:"preview-not-servable",serviceId:r.id}));return t.length>1&&n.push({code:"preview-multiple",serviceIds:t.map(r=>r.id)}),n}function El(e){const t=[],n=new Map(e.services.map(s=>[s.id,s])),r=new Set;for(const s of e.ingress?.routes??[]){const i=typeof s.path=="string"?s.path:String(s.path);if(!i.startsWith("/")){t.push({code:"ingress-invalid-path",path:i});continue}const o=qo(i);r.has(o)&&t.push({code:"ingress-duplicate-path",path:i}),r.add(o);const a=n.get(s.serviceId);a?a.port===void 0&&t.push({code:"ingress-missing-port",path:i,serviceId:s.serviceId}):t.push({code:"ingress-unknown-service",path:i,serviceId:s.serviceId})}return t}function Sl(e){const t=zo(e);if(t.length>0)throw new _l(t);return e}function Tl(e){const t=new Map(e.services.map(c=>[c.id,c.dependsOn??[]])),n=new Map(e.services.map((c,l)=>[c.id,l])),r=new Set,s=[],i=new Set,o=[],a=c=>{if(r.has(c))return;const l=s.indexOf(c);if(l>=0){const d=s.slice(l),u=d.reduce((h,g,$)=>(n.get(g)??0)<(n.get(d[h])??0)?$:h,0),f=[...d.slice(u),...d.slice(0,u)],p=f.join("\0");i.has(p)||(i.add(p),o.push(f));return}s.push(c);for(const d of t.get(c)??[])t.has(d)&&a(d);s.pop(),r.add(c)};for(const c of e.services)a(c.id);return o}function xl(e,t){return se(e).kind==="exit-zero"&&!(e.dependsOn??[]).some(n=>t.get(n)?.type==="database")}function Vo(e){Sl(e);const t=new Map(e.services.map(a=>[a.id,[...new Set(a.dependsOn??[])]])),n=new Map(e.services.map(a=>[a.id,[]]));for(const[a,c]of t)for(const l of c)n.get(l).push(a);const r=new Map([...t].map(([a,c])=>[a,c.length])),s=[];for(;s.length<e.services.length;){const a=e.services.find(c=>r.get(c.id)===0);r.delete(a.id),s.push(a.id);for(const c of n.get(a.id))r.set(c,r.get(c)-1)}const i=new Map(e.services.map(a=>[a.id,a])),o=a=>{const c=new Set,l=d=>{for(const u of t.get(d)??[])c.has(u)||(c.add(u),l(u))};return l(a),e.services.filter(d=>c.has(d.id)&&xl(d,i)).map(d=>d.id)};return{startOrder:s,stopOrder:[...s].reverse(),dependenciesOf:a=>t.get(a)??[],buildDependenciesOf:o}}const Ol={discovered:["preparing","failed"],preparing:["starting","stopping","failed"],starting:["ready","stopping","failed"],ready:["running","stopping","failed"],running:["stopping","stopped","failed"],stopping:["stopped","failed"],stopped:["preparing"],failed:["preparing","stopped"]},In=new Set(["preparing","starting","ready","running"]);class Al extends Error{serviceId;from;to;constructor(t,n,r){super(`Service "${t}" cannot go from "${n}" to "${r}".`),this.serviceId=t,this.from=n,this.to=r,this.name="IllegalTransitionError"}}function Pl(e,t){return Ol[e].includes(t)}function Cl(e,t){let n="discovered";return{serviceId:e,get state(){return n},transition(r){if(!Pl(n,r))throw new Al(e,n,r);const s={serviceId:e,from:n,to:r};return n=r,t?.(s),s}}}const Ot="workspace",Rl="workspace",Tn="platform",Il="platform",Xs=Object.freeze({applicationId:Ot,serviceId:Rl}),Nl=Object.freeze({applicationId:Tn,serviceId:Il});function Dl(e){return e!==void 0&&e!==Ot&&e!==Tn}function ut(e,t){return e.applicationId===t.applicationId&&e.serviceId===t.serviceId}const Qt=Object.freeze({allow:!0});function Ie(e){return{allow:!1,reason:e}}const jl=new Set([Tn,Ot]);class ww{applications=new Map;register(t,n){if(jl.has(t))throw new Error(`"${t}" is reserved and cannot name an application.`);if(this.applications.has(t))throw new Error(`Application "${t}" is already registered.`);Vo(n);const r=new Map(n.services.map(s=>[s.id,new Set(s.dependsOn??[])]));return this.applications.set(t,r),()=>{this.applications.get(t)===r&&this.applications.delete(t)}}has(t){return this.applications.has(t)}decide(t,n){return t.applicationId===Tn||t.applicationId===Ot||ut(t,n)?Qt:t.applicationId!==n.applicationId?Ie("port.not_owner"):this.declares(t,n.serviceId)?Qt:Ie("port.edge_not_declared")}declares(t,n){return this.applications.get(t.applicationId)?.get(t.serviceId)?.has(n)??!1}}const Ll={maxRestarts:5,backoffMs:250,maxBackoffMs:5e3};function Ml(e,t,n,r,s={}){const{maxRestarts:i,backoffMs:o,maxBackoffMs:a}={...Ll,...s};return t==="exit-zero"&&n===0?{restart:!1,reason:"completed"}:e==="always"||e==="on-failure"&&n!==0?r>=i?{restart:!1,reason:"limit"}:{restart:!0,delayMs:Math.min(a,o*2**r)}:{restart:!1,reason:"policy"}}function Ul(e){const t=new Map(e.map(n=>[n.id,n]));return{providers:[...t.values()],resolve(n){const r=t.get(n.runtime);if(!r){const i=[...t.keys()].join(", ")||"none";return{ok:!1,reason:`No runtime provider for "${n.runtime}" (available: ${i}).`}}const s=r.accepts(n);return s.ok?{ok:!0,provider:r}:{ok:!1,reason:s.reason}}}}function ql(e,t){const n=[];for(const r of e){const s=t.resolve(r);s.ok||n.push({serviceId:r.id,reason:s.reason})}return n.length===0?{ok:!0}:{ok:!1,declined:n}}class Y extends Error{incomplete;constructor(t,n=!1){super(t),this.incomplete=n}}const Bl=["2>&1",">&2","2>>","<<-","&&","||",";;",">>","<<","2>","&>","|","&",";",">","<","(",")",`
`],Fl=/^[?$#@*!0-9]/,Wl=/[;|&<>()]/;function Zs(e,t){let n=1;for(let r=t;r<e.length;r++){const s=e[r];if(s==="\\")r++;else if(s==="'")r=e.indexOf("'",r+1)<0?e.length:e.indexOf("'",r+1);else if(s==='"')for(r++;r<e.length&&e[r]!=='"';r++)e[r]==="\\"&&r++;else if(s==="(")n++;else if(s===")"&&--n===0)return r}throw new Y("unexpected end of input: missing )",!0)}function yr(e,t,n){const r=e[t+1];if(r==="("){const i=Zs(e,t+2);return e[t+2]==="("&&Zs(e,t+3)===i-1?[{kind:"arith",expression:ei(e.slice(t+3,i-1),n),quoted:n},i+1]:[{kind:"cmd",source:e.slice(t+2,i),quoted:n},i+1]}if(r==="{"){const i=e.indexOf("}",t+2);if(i<0)throw new Y("unexpected end of input: missing }",!0);const o=e.slice(t+2,i),a=/^([A-Za-z_][\w]*|[?$#@*!0-9])(?:(:-|-|:=|:\+)(.*))?$/s.exec(o);if(!a)throw new Y(`bad substitution: \${${o}}`);const c={kind:"var",name:a[1],quoted:n};return a[2]&&(c.op=a[2],c.arg=ei(a[3]??"",n)),[c,i+1]}if(r&&Fl.test(r))return[{kind:"var",name:r,quoted:n},t+2];const s=/^[A-Za-z_]\w*/.exec(e.slice(t+1));return s?[{kind:"var",name:s[0],quoted:n},t+1+s[0].length]:[{kind:"text",value:"$",quoted:n},t+1]}function ei(e,t){const n=Ko(e,!0),r=[];for(const s of n)s.type==="word"&&r.push(...s.word.map(i=>i.kind==="tilde"?i:{...i,quoted:t||"quoted"in i&&i.quoted}));return r}function Gl(e){const t=[];let n="";const r=()=>{n&&t.push({kind:"text",value:n,quoted:!0}),n=""};for(let s=0;s<e.length;){const i=e[s];if(i==="\\"&&/[$`\\\n]/.test(e[s+1]??""))e[s+1]!==`
`&&(n+=e[s+1]),s+=2;else if(i==="$"){r();const[o,a]=yr(e,s,!0);t.push(o),s=a}else if(i==="`"){r();const o=e.indexOf("`",s+1);if(o<0)throw new Y("unterminated ` in here-document");t.push({kind:"cmd",source:e.slice(s+1,o),quoted:!0}),s=o+1}else n+=i,s++}return r(),t.length?t:[{kind:"text",value:"",quoted:!0}]}function Hl(e,t,n){for(const r of n){const s=[];for(;;){if(t>=e.length)throw new Y(`unexpected end of input: here-document delimited by ${r.delimiter}`,!0);const o=e.indexOf(`
`,t);let a=e.slice(t,o<0?e.length:o).replace(/\r$/,"");if(t=o<0?e.length:o+1,r.strip&&(a=a.replace(/^\t+/,"")),a===r.delimiter)break;if(o<0)throw new Y(`unexpected end of input: here-document delimited by ${r.delimiter}`,!0);s.push(a)}const i=s.map(o=>o+`
`).join("");r.token.body=r.quoted?[{kind:"text",value:i,quoted:!0}]:Gl(i)}return n.length=0,t}function Ko(e,t=!1){const n=[],r=[];let s=0;for(;s<e.length;){const i=e[s];if(i===" "||i==="	"||i==="\r"){s++;continue}if(i==="\\"&&e[s+1]===`
`){s+=2;continue}if(i==="#"){for(;s<e.length&&e[s]!==`
`;)s++;continue}if(!t){const d=Bl.find(u=>e.startsWith(u,s));if(d){if(n.push({type:"op",op:d}),s+=d.length,d===`
`&&r.length&&(s=Hl(e,s,r)),d==="<<"||d==="<<-"){for(;e[s]===" "||e[s]==="	";)s++;const u=s;for(;s<e.length&&!/[\s;|&<>()]/.test(e[s]);)s++;const f=e.slice(u,s);if(!f)throw new Y("syntax error: here-document needs a delimiter");const p={type:"heredoc"};n.push(p),r.push({token:p,delimiter:f.replace(/["'\\]/g,""),strip:d==="<<-",quoted:/["'\\]/.test(f)})}continue}}const o=[],a=s;let c="";const l=()=>{c&&o.push({kind:"text",value:c,quoted:!1}),c=""};for(e[s]==="~"&&(s+1>=e.length||/[\s/;|&<>()]/.test(e[s+1]))&&(o.push({kind:"tilde"}),s++);s<e.length;){const d=e[s];if(/[\s]/.test(d)&&!t||!t&&Wl.test(d))break;if(d==="\\")c+=e[s+1]??"",s+=2;else if(d==="'"){const u=e.indexOf("'",s+1);if(u<0)throw new Y("unexpected end of input: unterminated quote",!0);l(),o.push({kind:"text",value:e.slice(s+1,u),quoted:!0}),s=u+1}else if(d==='"'){l(),s++;let u="";const f=()=>{u&&o.push({kind:"text",value:u,quoted:!0}),u=""};let p=!1;for(;s<e.length;){const h=e[s];if(h==='"'){p=!0,s++;break}if(h==="\\"&&/["\\$`\n]/.test(e[s+1]??""))u+=e[s+1],s+=2;else if(h==="$"){f();const[g,$]=yr(e,s,!0);o.push(g),s=$}else if(h==="`"){f();const g=e.indexOf("`",s+1);if(g<0)throw new Y("unexpected end of input: unterminated `",!0);o.push({kind:"cmd",source:e.slice(s+1,g),quoted:!0}),s=g+1}else u+=h,s++}if(!p)throw new Y("unexpected end of input: unterminated quote",!0);f(),(!o.length||o[o.length-1].kind!=="text")&&o.push({kind:"text",value:"",quoted:!0})}else if(d==="$"){l();const[u,f]=yr(e,s,!1);o.push(u),s=f}else if(d==="`"){l();const u=e.indexOf("`",s+1);if(u<0)throw new Y("unexpected end of input: unterminated `",!0);o.push({kind:"cmd",source:e.slice(s+1,u),quoted:!1}),s=u+1}else c+=d,s++}l(),n.push({type:"word",word:o,raw:e.slice(a,s)})}if(r.length)throw new Y(`unexpected end of input: here-document delimited by ${r[0].delimiter}`,!0);return n}const zl=/^[A-Za-z_]\w*=/,Vl=/[A-Za-z0-9._/:,@+-]/,Kl=/^\[[0-9A-Fa-f.]*:[0-9A-Fa-f:.%\w]*\]/,Yl=new Set([">",">>","<","2>","2>>","&>"]),Ql=new Set(["2>&1",">&2","<<","<<-"]);function Jl(e){const t={glob:!1,strayBackslash:!1},n=e.includes("://");for(let r=0;r<e.length;r++){const s=e[r];if(s==="'"){const i=e.indexOf("'",r+1);r=i<0?e.length:i}else if(s==='"')for(r++;r<e.length&&e[r]!=='"';r++)e[r]==="\\"&&r++;else if(s==="\\")Vl.test(e[r+1]??"")&&(t.strayBackslash=!0),r++;else if(!n&&(s==="*"||s==="?"))t.glob=!0;else if(!n&&s==="["){const i=Kl.exec(e.slice(r));i?r+=i[0].length-1:t.glob=!0}}return t}function Yo(e){let t="";for(const n of e){if(n.kind!=="text")return;t+=n.value}return t}const Qo=e=>e[0]?.kind==="text"&&!e[0].quoted&&zl.test(e[0].value);function Jo(e){try{return Ko(e.trim())}catch(t){if(t instanceof Y)return t;throw t}}function At(e){const t=Jo(e);if(t instanceof Y)return{kind:"invalid",reason:t.message};if(t.length===0)return{kind:"invalid",reason:"empty command"};const n=[];let r=!1,s=!1;for(const i of t){if(i.type!=="word"){r=!0;continue}const o=Jl(i.raw);s||=o.strayBackslash;const a=Yo(i.word);a===void 0||o.glob||n.length===0&&Qo(i.word)?r=!0:n.push(a)}return r?{kind:"shell",line:e.trim(),strayBackslash:s}:{kind:"argv",argv:n,strayBackslash:s}}function Xo(e){const t=Jo(e);if(t instanceof Y)return[];const n=[],r=a=>{for(const c of a)c.kind==="cmd"?n.push(...Xo(c.source)):c.kind==="var"&&c.arg?r(c.arg):c.kind==="arith"&&r(c.expression)};let s=[],i=!1;const o=()=>{s.length>0&&n.push(s),s=[]};for(const a of t){if(a.type==="heredoc"){a.body&&r(a.body);continue}if(a.type==="op"){Yl.has(a.op)?i=!0:Ql.has(a.op)||(i=!1,o());continue}if(r(a.word),i){i=!1;continue}s.length===0&&Qo(a.word)||s.push(Yo(a.word)??a.raw)}return o(),n}class xe{bytes;constructor(t){this.bytes=t}}const Zo=64*1024*1024,ti=new TextEncoder,ni=new TextDecoder,Xl=/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;function ri(e){const t=e.isWellFormed;return t?t.call(e):!Xl.test(e)}function ea(e){let t=0;for(let n=0;n<e.length;n++){const r=e.charCodeAt(n);r<128?t+=1:r<2048?t+=2:r>=55296&&r<=56319&&n+1<e.length&&(e.charCodeAt(n+1)&64512)===56320?(t+=4,n++):t+=3}return t}function br(e,t){const n=new Uint8Array(e.byteLength+t.byteLength);return n.set(e,0),n.set(t,e.byteLength),n}const Nn=e=>e.length*2;class Zl{budget;decoded=new Map;cached=0;constructor(t=Zo){this.budget=t}encode(t){return typeof t=="string"&&ri(t)?new xe(ti.encode(t)):t}read(t,n){const r=this.decoded.get(t);if(r!==void 0)return this.decoded.delete(t),this.decoded.set(t,r),r;const s=ni.decode(n.bytes);return this.remember(t,s),s}append(t,n,r){return this.forget(t),typeof r!="string"?br(n.bytes,r):ri(r)?new xe(br(n.bytes,ti.encode(r))):ni.decode(n.bytes)+r}forget(t){const n=this.decoded.get(t);n!==void 0&&(this.decoded.delete(t),this.cached-=Nn(n))}cachedBytes(){return this.cached}remember(t,n){const r=Nn(n);if(!(r>this.budget)){for(const[s,i]of this.decoded){if(this.cached+r<=this.budget)break;this.decoded.delete(s),this.cached-=Nn(i)}this.decoded.set(t,n),this.cached+=r}}}const Nt={file:()=>!1,dir:()=>!1,explicitDir:()=>!1,names:()=>[],read:()=>{},size:()=>{},version:()=>{},mtime:()=>{},files:()=>[],order:()=>[],explicitDirs:()=>[],replace:()=>{},remove:()=>{},removeExplicit:()=>{},pending:0,retained:!1},Dn=1,jn=2,si=65536,ed=8192;class td{pack;versionBase;mountedAt;taken=new Map;removedDirs=new Set;decoded=new Map;memo=new Map;dirMemo=new Map;namesMemo=new Map;constructor(t,n,r){this.pack=t,this.versionBase=n,this.mountedAt=r,t.pending===0&&t.release()}get pending(){return this.pack.pending}get retained(){return this.pack.retained}file(t){return this.liveIndex(t)>=0}dir(t){const n=this.dirMemo.get(t);if(n!==void 0)return n;const{fileCount:r}=this.pack,s=t==="/"?"/":t+"/",i=this.search(r,this.total,t)>=0||this.hasBelow(0,r,s)||this.hasBelow(r,this.total,s);return this.dirMemo.size>=si&&(this.dirMemo=new Map),this.dirMemo.set(t,i),i}explicitDir(t){const n=this.search(this.pack.fileCount,this.total,t);return n>=0&&!this.removedDirs.has(n)}names(t){const n=this.namesMemo.get(t);if(n)return n.slice();const r=t==="/"?"/":t+"/",s=new Set;this.collect(this.pack.fileCount,this.total,r,s),this.collect(0,this.pack.fileCount,r,s);const i=[...s];return this.namesMemo.size>=ed&&(this.namesMemo=new Map),this.namesMemo.set(t,i),i.slice()}read(t){const n=this.liveIndex(t);if(n<0)return;let r=this.decoded.get(n);return r===void 0&&(r=this.pack.read(n),this.decoded.set(n,r),this.pack.settle()),r}size(t){const n=this.liveIndex(t);if(n<0)return;const r=this.pack.size(n);if(r!==void 0)return r;const s=this.read(t);return typeof s=="string"?ea(s):s.byteLength}version(t){const n=this.liveIndex(t);return n<0?void 0:this.versionBase+n+1}mtime(t){return this.liveIndex(t)<0?void 0:this.mountedAt}files(){const t=this.pack.allPaths(),n=[];for(let r=0;r<this.pack.fileCount;r++)this.taken.has(r)||n.push(t[r]);return n}order(){const t=this.pack.allPaths(),n=[];for(let r=0;r<this.pack.fileCount;r++)this.taken.get(r)!==jn&&n.push(t[r]);return n}explicitDirs(){const t=this.pack.allPaths(),n=[];for(let r=this.pack.fileCount;r<this.total;r++)this.removedDirs.has(r)||n.push(t[r]);return n}replace(t){this.take(t,Dn)}remove(t){this.take(t,jn)}removeExplicit(t){const n=this.search(this.pack.fileCount,this.total,t);n>=0&&this.removedDirs.add(n)}get total(){return this.pack.fileCount+this.pack.dirCount}take(t,n){const r=this.indexOf(t);if(r<0)return;const s=this.taken.get(r);s===jn||s===Dn&&n===Dn||(this.taken.set(r,n),s===void 0&&(this.decoded.delete(r)||this.pack.settle()))}indexOf(t){const n=this.memo.get(t);if(n!==void 0)return n;const r=this.search(0,this.pack.fileCount,t);return this.memo.size>=si&&(this.memo=new Map),this.memo.set(t,r),r}liveIndex(t){const n=this.indexOf(t);return n>=0&&!this.taken.has(n)?n:-1}search(t,n,r){const s=this.lowerBound(t,n,r);return s<n&&this.pack.path(s)===r?s:-1}lowerBound(t,n,r){let s=t,i=n;for(;s<i;){const o=s+i>>>1;this.pack.path(o)<r?s=o+1:i=o}return s}endOfRun(t,n,r){let s=t,i=n;for(;s<i;){const o=s+i>>>1;this.pack.path(o).startsWith(r)?s=o+1:i=o}return s}hasBelow(t,n,r){const s=this.lowerBound(t,n,r);return s<n&&this.pack.path(s).startsWith(r)}collect(t,n,r,s){let i=this.lowerBound(t,n,r);for(;i<n;){const o=this.pack.path(i);if(!o.startsWith(r))return;const a=o.indexOf("/",r.length);a<0?(s.add(o.slice(r.length)),i++):(s.add(o.slice(r.length,a)),i=this.endOfRun(i,n,o.slice(0,a+1)))}}}class nd{files;children;explicit;layer=Nt;materialised=new Set;constructor(t,n,r){this.files=t,this.children=n,this.explicit=r}mount(t,n){if(this.layer===Nt&&this.files.size===0&&this.explicit.size===0&&this.children.size===1&&this.children.get("/").size===0)return this.layer=new td(t,n,Date.now()),this.children.set("/",new Set(this.layer.names("/"))),this.materialised.add("/"),t.fileCount}stats(){let t=this.layer.pending;for(const n of this.files.values())typeof n=="function"&&t++;return{pendingLazy:t,packRetained:this.layer.retained}}hasFile=t=>this.files.has(t)||this.layer.file(t);hasDir=t=>this.children.has(t)||!this.materialised.has(t)&&this.layer.dir(t);isExplicit=t=>this.explicit.has(t)||this.layer.explicitDir(t);markExplicit(t){this.isExplicit(t)||this.explicit.add(t)}dropExplicit(t){this.explicit.delete(t),this.layer.removeExplicit(t)}entriesOf=t=>{const n=this.children.get(t);if(n||this.materialised.has(t)||!this.layer.dir(t))return n;const r=new Set(this.layer.names(t));return this.children.set(t,r),this.materialised.add(t),r};gone(t){this.layer!==Nt&&this.materialised.add(t)}names(t){return this.materialised.has(t)?[]:this.layer.names(t)}retire(t,n){const r=this.files.get(t);typeof r=="function"&&r.drop?.(),n==="remove"?this.layer.remove(t):this.layer.replace(t)}read(t){return this.layer.read(t)}size(t){return this.layer.size(t)}version(t){return this.layer.version(t)}mtime(t){return this.layer.mtime(t)}mountedFiles(){return this.layer.files()}orderedFiles(){if(this.layer===Nt)return[...this.files.keys()];const t=this.layer.order(),n=new Set(t);return[...t,...[...this.files.keys()].filter(r=>!n.has(r))]}orderedExplicit(){return[...this.layer.explicitDirs(),...this.explicit]}}class Ce{buf;used;constructor(t,n){this.used=t.byteLength+n.byteLength,this.buf=new Uint8Array(this.used),this.buf.set(t,0),this.buf.set(n,t.byteLength)}get byteLength(){return this.used}get capacity(){return this.buf.byteLength}append(t){const n=this.used+t.byteLength;if(n>this.buf.byteLength){const r=rd(n,this.buf.byteLength*2);r.set(this.buf.subarray(0,this.used),0),this.buf=r}this.buf.set(t,this.used),this.used=n}release(){return this.used===this.buf.byteLength?this.buf:this.buf.slice(0,this.used)}}function rd(e,t){const n=Math.max(e,t);if(n===e)return new Uint8Array(e);try{return new Uint8Array(n)}catch(r){if(!(r instanceof RangeError))throw r;return new Uint8Array(e)}}function sd(e,t){for(let n=z(t);n!=="/";n=z(n))if(e.hasFile(n))throw new Error(`ENOTDIR: not a directory, '${n}'`)}const cn=new TextEncoder;function ta(e,t){return typeof e=="string"&&typeof t=="string"?e+t:br(typeof e=="string"?cn.encode(e):e,typeof t=="string"?cn.encode(t):t)}const id=new TextDecoder;class na{files=new Map;versions=new Map;mtimes=new Map;children=new Map([["/",new Set]]);explicit=new Set;base=new nd(this.files,this.children,this.explicit);listeners=new Map;queued=[];dispatching=!1;clock=0;text;constructor(t={}){this.text=t.textAsBytes?new Zl(t.decodedCacheBytes??Zo):void 0}content=t=>{const n=this.files.get(t);if(n===void 0)return this.base.read(t);if(n instanceof Ce){const s=n.release();return this.files.set(t,s),s}if(n instanceof xe)return this.text.read(t,n);if(typeof n!="function")return n;const r=n();return this.store(t,r),r};store=(t,n)=>{this.text?.forget(t),this.files.set(t,this.text&&typeof n!="function"?this.text.encode(n):n)};writeFile(t,n){const r=F(t);if(r==="/"||this.base.hasDir(r))throw new Error(`EISDIR: illegal operation on a directory, open '${r}'`);const s=!this.base.hasFile(r);this.files.has(r)||this.link(r),this.base.retire(r,"replace"),this.store(r,n),this.versions.set(r,++this.clock),this.mtimes.set(r,Date.now()),this.emit({type:"write",path:r,created:s})}appendFile(t,n){const r=F(t);if(!this.base.hasFile(r)){this.writeFile(r,n);return}const s=this.files.get(r),i=this.#t(r,s,n);this.files.has(r)||this.link(r),this.base.retire(r,"replace"),i instanceof Ce?(this.text?.forget(r),this.files.set(r,i)):i instanceof xe?this.files.set(r,i):this.store(r,i),this.versions.set(r,++this.clock),this.mtimes.set(r,Date.now());let o=n;typeof n!="string"&&(o=new Uint8Array(n.byteLength),o.set(n,0)),this.emit({type:"write",path:r,created:!1,appended:o})}#t(t,n,r){if(n instanceof Ce)return n.append(typeof r=="string"?cn.encode(r):r),n;if(typeof r=="string")return n instanceof xe?this.text.append(t,n,r):ta(this.content(t),r);if(n instanceof xe)return this.text.forget(t),new Ce(n.bytes,r);const s=this.content(t);return new Ce(typeof s=="string"?cn.encode(s):s,r)}readFile(t){return this.content(F(t))}readText(t){const n=this.readFile(t);if(n!==void 0)return typeof n=="string"?n:id.decode(n)}isFile(t){return this.base.hasFile(F(t))}isDirectory(t){return this.base.hasDir(F(t))}exists(t){return this.isFile(t)||this.isDirectory(t)}mkdir(t){const n=F(t);if(this.base.hasFile(n))throw new Error(`EEXIST: file already exists, mkdir '${n}'`);if(n==="/")return;const r=this.base.hasDir(n),s=r&&!this.base.isExplicit(n);if(this.ensureDir(n),this.base.markExplicit(n),r){s&&this.emit({type:"mkdir",path:n,promoted:!0},!0);return}this.emit({type:"mkdir",path:n})}seed(t,n=[]){for(const s of n){const i=F(s);if(i!=="/"){if(this.base.hasFile(i))throw new Error(`EEXIST: file already exists, mkdir '${i}'`);this.ensureDir(i),this.base.markExplicit(i)}}const r=Date.now();for(const[s,i]of t){const o=F(s);if(o==="/"||this.base.hasDir(o))throw new Error(`EISDIR: illegal operation on a directory, open '${o}'`);this.files.has(o)||this.link(o),this.base.retire(o,"replace"),this.store(o,i),this.versions.set(o,++this.clock),this.mtimes.set(o,r)}}mountPack(t){const n=this.base.mount(t,this.clock);if(n!==void 0)this.clock+=n;else{const{files:r,dirs:s}=t.unpack();this.seed(r,s)}}mountStats(){return this.base.stats()}heldContent(){const t={stringChars:0,encodedBytes:0,binaryBytes:0,cachedBytes:this.text?.cachedBytes()??0};for(const n of this.files.values())typeof n=="string"?t.stringChars+=n.length:n instanceof Ce?t.binaryBytes+=n.capacity:n instanceof xe?t.encodedBytes+=n.bytes.byteLength:n instanceof Uint8Array&&(t.binaryBytes+=n.byteLength);return t}readdir(t){const n=F(t);return[...this.children.get(n)??this.base.names(n)].sort()}entries(t){const n=F(t);return this.readdir(n).map(r=>({name:r,kind:this.base.hasDir(N(n,r))?"directory":"file"}))}rename(t,n){const r=F(t),s=F(n);if(r===s)return;if(!this.exists(r))throw new Error(`ENOENT: no such file or directory, rename '${r}' -> '${s}'`);if(this.exists(s))throw new Error(`EEXIST: file already exists, rename '${r}' -> '${s}'`);if(s.startsWith(r+"/"))throw new Error(`EINVAL: cannot move '${r}' into itself`);if(sd(this.base,s),this.base.hasFile(r)){const c=this.content(r);this.removeFile(r),this.writeFile(s,c);return}const i=r+"/",o=this.base.orderedFiles().filter(c=>c.startsWith(i)).map(c=>[c,this.content(c)]),a=this.base.orderedExplicit().filter(c=>c===r||c.startsWith(i));this.rm(r),this.mkdir(s);for(const c of a)this.mkdir(s+c.slice(r.length));for(const[c,l]of o)this.writeFile(s+c.slice(r.length),l)}list(){return[...this.base.mountedFiles(),...this.files.keys()].sort()}explicitDirectories(){return this.base.orderedExplicit().sort()}rm(t){const n=F(t);if(this.base.hasFile(n)){this.removeFile(n);return}const r=this.base.entriesOf(n);if(!r)return;for(const i of[...r])this.rm(n==="/"?"/"+i:`${n}/${i}`);if(n==="/")return;const s=this.base.isExplicit(n);s&&this.base.dropExplicit(n),this.children.has(n)&&this.unlinkDir(n),s&&this.emit({type:"remove",path:n})}size(t){const n=F(t),r=this.files.get(n);if(r===void 0)return this.base.size(n);if(r instanceof Ce)return r.byteLength;if(r instanceof xe)return r.bytes.byteLength;const s=typeof r=="function"?this.content(n):r;return typeof s=="string"?ea(s):s.byteLength}version(t){const n=F(t);return this.versions.get(n)??this.base.version(n)}mtime(t){const n=F(t);return this.mtimes.get(n)??this.base.mtime(n)}writeTree(t,n="/"){for(const[r,s]of Object.entries(t)){const i=N(n,r);typeof s=="string"||s instanceof Uint8Array?this.writeFile(i,s):(this.mkdir(i),this.writeTree(s,i))}}toFlat(){const t={};for(const n of this.base.orderedFiles())t[n.slice(1)]=this.content(n);return t}watch(t,n={}){const r=n.under===void 0?void 0:F(n.under),s=r===void 0||r==="/"?t:i=>(i.path===r||i.path.startsWith(r+"/"))&&t(i);return this.listeners.set(s,!!n.promotions),()=>this.listeners.delete(s)}removeFile(t){this.base.retire(t,"remove"),this.text?.forget(t),this.files.delete(t),this.versions.delete(t),this.mtimes.delete(t),this.unlink(t),this.emit({type:"remove",path:t})}link(t){const n=z(t);this.ensureDir(n),this.children.get(n).add(t.slice(t.lastIndexOf("/")+1))}ensureDir(t){if(!this.base.entriesOf(t)){if(this.base.hasFile(t))throw new Error(`ENOTDIR: not a directory, '${t}'`);this.link(t),this.children.set(t,new Set)}}unlink(t){const n=z(t),r=this.base.entriesOf(n);r&&(r.delete(t.slice(t.lastIndexOf("/")+1)),r.size===0&&n!=="/"&&!this.base.isExplicit(n)&&this.unlinkDir(n))}unlinkDir(t){this.children.delete(t),this.base.gone(t),this.unlink(t)}emit(t,n=!1){if(this.queued.push([t,n]),!this.dispatching){this.dispatching=!0;try{for(let r=this.queued.shift();r;r=this.queued.shift()){const[s,i]=r;for(const[o,a]of this.listeners)(a||!i)&&o(s)}}finally{this.dispatching=!1,this.queued.length=0}}}}function ra(e,t){for(const n of t)n.op==="write"?e.writeFile(n.path,n.content):n.op==="append"?e.appendFile(n.path,n.content):n.op==="mkdir"?e.mkdir(n.path):e.rm(n.path)}const od=1263552066,ad=1,Ln=8,cd=1,ii=2,ld=()=>{throw new Error("This snapshot carries its file contents as a host handle, and no opener for it was given.")};function dd(e,t=0){let n=e;return{byteLength:e.byteLength-t,read(r,s){if(!n)throw new Error("These pack contents were released.");return new Uint8Array(n,t+r,s)},release(){n=void 0}}}const ud=new TextDecoder("utf-8",{ignoreBOM:!0});function Mn(e){let t="";for(let n=0;n<e.length;n+=8192)t+=String.fromCharCode.apply(null,e.subarray(n,n+8192));return t}class fd{seq;fileCount;dirCount;lengths;units;starts;contents;waiting;constructor(t,n){const r=new Uint32Array(t,0,Ln);if(r[0]!==od||r[1]!==ad)throw new Error("Not a file-system pack (or a pack from another runtime version).");this.seq=r[2]+r[3]*2**32,this.fileCount=r[4],this.dirCount=r[5];const s=r[6],i=this.fileCount+this.dirCount;this.lengths=new Uint32Array(t,Ln*4,i);const o=(Ln+i)*4;this.units=new Uint16Array(t,o+this.fileCount*12,s),this.contents={source:n??dd(t,r[7]),table:new Uint32Array(t,o,this.fileCount*3)},this.waiting=this.fileCount}get retained(){return this.contents!==void 0}get pending(){return this.waiting}path(t){const n=this.starts??=this.buildStarts();return Mn(this.units.subarray(n[t],n[t+1]))}allPaths(){const t=this.fileCount+this.dirCount,n=Mn(this.units),r=new Array(t);let s=0;for(let i=0;i<t;i++){const o=s+this.lengths[i];r[i]=n.slice(s,o),s=o}return r}entry(t){const n=this.contents?.table;if(!n)throw new Error("This pack was released: every file in it was already read, replaced or removed.");return{kind:n[t*3],offset:n[t*3+1],length:n[t*3+2]}}size(t){const n=this.contents?.table;if(!(!n||n[t*3]===ii))return n[t*3+2]}read(t){const n=this.contents;if(!n)throw new Error("This pack was released: every file in it was already read, replaced or removed.");const r=n.table[t*3],s=n.source.read(n.table[t*3+1],n.table[t*3+2]);return r===cd?s.slice():r===ii?Mn(new Uint16Array(s.slice().buffer)):ud.decode(s)}settle(){this.waiting>0&&--this.waiting===0&&this.release()}release(){this.contents&&(this.lengths=this.lengths.slice(),this.units=this.units.slice(),this.contents.source.release?.(),this.contents=void 0)}unpack(){const t=this.allPaths(),n=new Array(this.fileCount);for(let r=0;r<this.fileCount;r++)n[r]=[t[r],pd(this,r)];return{seq:this.seq,files:n,dirs:t.slice(this.fileCount),reader:this}}buildStarts(){const t=this.fileCount+this.dirCount,n=new Uint32Array(t+1);for(let r=0;r<t;r++)n[r+1]=n[r]+this.lengths[r];return n}}function pd(e,t){let n=!1;const r=()=>{n||(n=!0,e.settle())};return Object.assign(()=>{const i=e.read(t);return r(),i},{drop:r})}function oi(e,t,n=ld){e.mountPack(new fd(t.pack,t.contents===void 0?void 0:n(t.contents))),ra(e,t.ops)}function wr(e,t){const n=F(t),r=F(e);return r==="/"?n:n==="/"?r:r+n}var Z=Uint8Array,ze=Uint16Array,hd=Int32Array,sa=new Z([0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0,0,0,0]),ia=new Z([0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13,0,0]),md=new Z([16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]),oa=function(e,t){for(var n=new ze(31),r=0;r<31;++r)n[r]=t+=1<<e[r-1];for(var s=new hd(n[30]),r=1;r<30;++r)for(var i=n[r];i<n[r+1];++i)s[i]=i-n[r]<<5|r;return{b:n,r:s}},aa=oa(sa,2),ca=aa.b,gd=aa.r;ca[28]=258,gd[258]=28;var $d=oa(ia,0),yd=$d.b,vr=new ze(32768);for(var G=0;G<32768;++G){var _e=(G&43690)>>1|(G&21845)<<1;_e=(_e&52428)>>2|(_e&13107)<<2,_e=(_e&61680)>>4|(_e&3855)<<4,vr[G]=((_e&65280)>>8|(_e&255)<<8)>>1}var gt=(function(e,t,n){for(var r=e.length,s=0,i=new ze(t);s<r;++s)e[s]&&++i[e[s]-1];var o=new ze(t);for(s=1;s<t;++s)o[s]=o[s-1]+i[s-1]<<1;var a;if(n){a=new ze(1<<t);var c=15-t;for(s=0;s<r;++s)if(e[s])for(var l=s<<4|e[s],d=t-e[s],u=o[e[s]-1]++<<d,f=u|(1<<d)-1;u<=f;++u)a[vr[u]>>c]=l}else for(a=new ze(r),s=0;s<r;++s)e[s]&&(a[s]=vr[o[e[s]-1]++]>>15-e[s]);return a}),Pt=new Z(288);for(var G=0;G<144;++G)Pt[G]=8;for(var G=144;G<256;++G)Pt[G]=9;for(var G=256;G<280;++G)Pt[G]=7;for(var G=280;G<288;++G)Pt[G]=8;var la=new Z(32);for(var G=0;G<32;++G)la[G]=5;var bd=gt(Pt,9,1),wd=gt(la,5,1),Un=function(e){for(var t=e[0],n=1;n<e.length;++n)e[n]>t&&(t=e[n]);return t},ie=function(e,t,n){var r=t/8|0;return(e[r]|e[r+1]<<8)>>(t&7)&n},qn=function(e,t){var n=t/8|0;return(e[n]|e[n+1]<<8|e[n+2]<<16)>>(t&7)},vd=function(e){return(e+7)/8|0},ts=function(e,t,n){return(t==null||t<0)&&(t=0),(n==null||n>e.length)&&(n=e.length),new Z(e.subarray(t,n))},_d=["unexpected EOF","invalid block type","invalid length/literal","invalid distance","stream finished","no stream handler",,"no callback","invalid UTF-8 data","extra field too long","date not in range 1980-2099","filename too long","stream finishing","invalid zip data"],J=function(e,t,n){var r=new Error(t||_d[e]);if(r.code=e,Error.captureStackTrace&&Error.captureStackTrace(r,J),!n)throw r;return r},kd=function(e,t,n,r){var s=e.length,i=r?r.length:0;if(!s||t.f&&!t.l)return n||new Z(0);var o=!n,a=o||t.i!=2,c=t.i;o&&(n=new Z(s*3));var l=function(Ks){var Ys=n.length;if(Ks>Ys){var Qs=new Z(Math.max(Ys*2,Ks));Qs.set(n),n=Qs}},d=t.f||0,u=t.p||0,f=t.b||0,p=t.l,h=t.d,g=t.m,$=t.n,m=s*8;do{if(!p){d=ie(e,u,1);var y=ie(e,u+1,3);if(u+=3,y)if(y==1)p=bd,h=wd,g=9,$=5;else if(y==2){var S=ie(e,u,31)+257,I=ie(e,u+10,15)+4,A=S+ie(e,u+5,31)+1;u+=14;for(var M=new Z(A),U=new Z(19),x=0;x<I;++x)U[md[x]]=ie(e,u+x*3,7);u+=I*3;for(var k=Un(U),R=(1<<k)-1,T=gt(U,k,1),x=0;x<A;){var P=T[ie(e,u,R)];u+=P&15;var b=P>>4;if(b<16)M[x++]=b;else{var q=0,w=0;for(b==16?(w=3+ie(e,u,3),u+=2,q=M[x-1]):b==17?(w=3+ie(e,u,7),u+=3):b==18&&(w=11+ie(e,u,127),u+=7);w--;)M[x++]=q}}var C=M.subarray(0,S),j=M.subarray(S);g=Un(C),$=Un(j),p=gt(C,g,1),h=gt(j,$,1)}else J(1);else{var b=vd(u)+4,_=e[b-4]|e[b-3]<<8,E=b+_;if(E>s){c&&J(0);break}a&&l(f+_),n.set(e.subarray(b,E),f),t.b=f+=_,t.p=u=E*8,t.f=d;continue}if(u>m){c&&J(0);break}}a&&l(f+131072);for(var V=(1<<g)-1,W=(1<<$)-1,te=u;;te=u){var q=p[qn(e,u)&V],Fe=q>>4;if(u+=q&15,u>m){c&&J(0);break}if(q||J(2),Fe<256)n[f++]=Fe;else if(Fe==256){te=u,p=null;break}else{var Hs=Fe-254;if(Fe>264){var x=Fe-257,rt=sa[x];Hs=ie(e,u,(1<<rt)-1)+ca[x],u+=rt}var Cn=h[qn(e,u)&W],Rn=Cn>>4;Cn||J(3),u+=Cn&15;var j=yd[Rn];if(Rn>3){var rt=ia[Rn];j+=qn(e,u)&(1<<rt)-1,u+=rt}if(u>m){c&&J(0);break}a&&l(f+131072);var zs=f+Hs;if(f<j){var Vs=i-j,tl=Math.min(j,zs);for(Vs+f<0&&J(3);f<tl;++f)n[f]=r[Vs+f]}for(;f<zs;++f)n[f]=n[f-j]}}t.l=p,t.p=te,t.b=f,t.f=d,p&&(d=1,t.m=g,t.d=h,t.n=$)}while(!d);return f!=n.length&&o?ts(n,0,f):n.subarray(0,f)},Ed=new Z(0),fe=function(e,t){return e[t]|e[t+1]<<8},re=function(e,t){return(e[t]|e[t+1]<<8|e[t+2]<<16|e[t+3]<<24)>>>0},Bn=function(e,t){return re(e,t)+re(e,t+4)*4294967296};function Sd(e,t){return kd(e,{i:2},t&&t.out,t&&t.dictionary)}var _r=typeof TextDecoder<"u"&&new TextDecoder,Td=0;try{_r.decode(Ed,{stream:!0}),Td=1}catch{}var xd=function(e){for(var t="",n=0;;){var r=e[n++],s=(r>127)+(r>223)+(r>239);if(n+s>e.length)return{s:t,r:ts(e,n-1)};s?s==3?(r=((r&15)<<18|(e[n++]&63)<<12|(e[n++]&63)<<6|e[n++]&63)-65536,t+=String.fromCharCode(55296|r>>10,56320|r&1023)):s&1?t+=String.fromCharCode((r&31)<<6|e[n++]&63):t+=String.fromCharCode((r&15)<<12|(e[n++]&63)<<6|e[n++]&63):t+=String.fromCharCode(r)}};function Od(e,t){if(t){for(var n="",r=0;r<e.length;r+=16384)n+=String.fromCharCode.apply(null,e.subarray(r,r+16384));return n}else{if(_r)return _r.decode(e);var s=xd(e),i=s.s,n=s.r;return n.length&&J(8),i}}var Ad=function(e,t){return t+30+fe(e,t+26)+fe(e,t+28)},Pd=function(e,t,n){var r=fe(e,t+28),s=fe(e,t+30),i=Od(e.subarray(t+46,t+46+r),!(fe(e,t+8)&2048)),o=t+46+r,a=Cd(e,o,s,n,re(e,t+20),re(e,t+24),re(e,t+42)),c=a[0],l=a[1],d=a[2];return[fe(e,t+10),c,l,i,o+s+fe(e,t+32),d]},Cd=function(e,t,n,r,s,i,o){var a=s==4294967295,c=i==4294967295,l=o==4294967295,d=t+n,u=a+c+l;if(r&&u){for(;t+4<d;t+=4+fe(e,t+2))if(fe(e,t)==1)return[a?Bn(e,t+4+8*c):s,c?Bn(e,t+4):i,l?Bn(e,t+4+8*(c+a)):o,1];r<2&&J(13)}return[s,i,o,0]};function Rd(e,t){for(var n={},r=e.length-22;re(e,r)!=101010256;--r)(!r||e.length-r>65558)&&J(13);var s=fe(e,r+8);if(!s)return{};var i=re(e,r+16),o=re(e,r-20)==117853008;if(o){var a=re(e,r-12);o=re(e,a)==101075792,o&&(s=re(e,a+32),i=re(e,a+48))}for(var c=t&&t.filter,l=0;l<s;++l){var d=Pd(e,i,o),u=d[0],f=d[1],p=d[2],h=d[3],g=d[4],$=d[5],m=Ad(e,$);i=g,(!c||c({name:h,size:f,originalSize:p,compression:u}))&&(u?u==8?n[h]=Sd(e.subarray(m,m+f),{out:new Z(p)}):J(14,"unknown compression type "+u):n[h]=ts(e,m,m+f))}return n}new TextEncoder;const Id=new TextDecoder("utf-8",{fatal:!0}),Nd={maxEntries:25e4,maxEntryBytes:256*1024*1024,maxTotalBytes:1024*1024*1024};class Jt extends Error{limit;value;max;entry;code="EZIPLIMIT";constructor(t,n,r,s){super(`The zip exceeds ${t} (${n} > ${r})${s?` at "${s}"`:""}.`),this.limit=t,this.value=n,this.max=r,this.entry=s,this.name="ZipLimitError"}}function Dd(e,t,n="/",r={}){const{maxEntries:s,maxEntryBytes:i,maxTotalBytes:o}={...Nd,...r};let a=0,c=0;const l=Rd(t,{filter({name:d,size:u,originalSize:f,compression:p}){if(++a>s)throw new Jt("maxEntries",a,s);const h=p===0?Math.max(u,f):f;if(h>i)throw new Jt("maxEntryBytes",h,i,d);if(c+=h,c>o)throw new Jt("maxTotalBytes",c,o,d);return!0}});for(const[d,u]of Object.entries(l)){if(d.endsWith("/")){e.mkdir(wr(n,d.slice(0,-1)));continue}let f=u;try{f=Id.decode(u)}catch{}e.writeFile(wr(n,d),f)}}const jd=/^\s*[v=]*\s*(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-.]+)?\s*$/;function ai(e){const t=jd.exec(e);if(!t)return null;const n=t[4]?t[4].split(".").map(r=>/^\d+$/.test(r)?Number(r):r):[];return Ld(Number(t[1]),Number(t[2]),Number(t[3]),n)}function Ld(e,t,n,r=[]){const s=r.length?`-${r.join(".")}`:"";return{major:e,minor:t,patch:n,prerelease:r,version:`${e}.${t}.${n}${s}`}}const Dt=128,ns="https://esm.sh";function Md(e={}){const t=(e.origin??ns).replace(/\/+$/,"");return Object.assign(async(r,{dev:s,fetch:i,manifests:o={}})=>Gd({origin:t,dependencies:r,dev:s,exactPinsOnly:e.exactPinsOnly,warn:e.warn,manifests:await Ud(r,o,{origin:t,fetch:i})}),{origins:[new URL(t).origin]})}async function Ud(e,t,n){const r=Object.fromEntries(Object.entries(e).filter(([s])=>!(s in t)));return{...t,...await Hd(r,n)}}Md();function ln(e){return!/^(workspace|file|link|portal|git\+|git:|github:|https?:)/.test(e)&&!e.includes("/")}function qd(e){return{...e.optionalDependencies,...e.peerDependencies,...e.dependencies}}function Bd(e,t){return t in qd(e)}function Fd(e,t,n){const r=new Set,s=[e];for(let i=s.pop();i!==void 0;i=s.pop()){const o=t[i];if(o)for(const a of n)a===e||r.has(a)||!Bd(o,a)||(r.add(a),s.push(a))}return r}const Wd=e=>`Package CDN: ${e.join(", ")} could not be resolved to an exact version, so ${e.length===1?"it is":"they are"} left out of \`deps=\` (the package proxy refuses a range there). Those packages may load a second copy.`;function Gd(e={}){const t=(e.origin??ns).replace(/\/+$/,""),n=e.dependencies??{},r=e.manifests??{},s=e.dev??!0,i=Object.entries(n).filter(([,c])=>ln(c)).sort(([c],[l])=>c<l?-1:c>l?1:0),o=e.exactPinsOnly?i.filter(([,c])=>!ai(c)):[];o.length>0&&(e.warn??(c=>console.warn(c)))(Wd(o.map(([c,l])=>`${c}@${l}`)));const a=e.exactPinsOnly?i.flatMap(([c,l])=>{const d=ai(l)?.version;return d?[[c,d]]:[]}):i;return a.length>Dt&&(e.warn??(c=>console.warn(c)))(`Package CDN: more than ${Dt} pinned packages; ${a.slice(Dt).map(([c])=>c).join(", ")} are left out of \`deps=\`.`),{urlFor(c,l){const d=n[c],u=!!d&&ln(d),f=u?`${c}@${d}`:c,h=(u?r[c]:void 0)?Fd(c,r,new Set(a.map(([m])=>m))):void 0,g=a.filter(([m])=>m!==c&&(!h||h.has(m))).slice(0,Dt).map(([m,y])=>`${m}@${y}`),$=[];return g.length&&$.push("deps="+g.map(encodeURIComponent).join(",")),s&&$.push("dev"),`${t}/${f}${l}${$.length?"?"+$.join("&"):""}`}}}const ci=new Map;async function Hd(e,t={}){const n=(t.origin??ns).replace(/\/+$/,""),r=t.fetch??(typeof fetch=="function"?o=>fetch(o):void 0);if(!r)return{};const s=await Promise.all(Object.entries(e).filter(([,o])=>ln(o)).map(async([o,a])=>{const c=`${n}/${o}@${a}/package.json`;let l=ci.get(c);return l||(l=r(c).then(async d=>d.ok?await d.json():void 0).catch(()=>{}),ci.set(c,l)),[o,await l]})),i={};for(const[o,a]of s)a&&(i[o]=a);return i}function zd(e){const t=e.split("/"),n=e.startsWith("@")?2:1;return{name:t.slice(0,n).join("/"),subpath:t.length>n?"/"+t.slice(n).join("/"):""}}const li="Nuxt needs threaded WebAssembly (its rolldown/oxc-parser builds), which requires SharedArrayBuffer and cross-origin isolation; this runtime does not require isolation.",da={transform:"es2020",bundle:"es2022"};function di(e){const t=e.toLowerCase();if(t==="esnext")return Number.POSITIVE_INFINITY;const n=/^es(\d{4})$/.exec(t);return n?Number(n[1]):void 0}function ua(e,t){const n=e===void 0?void 0:di(e);return n!==void 0&&n>=di(t)?e.toLowerCase():t}function fa(e){const t={},n={};return e?.experimentalDecorators!==void 0&&(n.experimentalDecorators=e.experimentalDecorators),e?.useDefineForClassFields!==void 0&&(n.useDefineForClassFields=e.useDefineForClassFields),Object.keys(n).length&&(t.tsconfigRaw={compilerOptions:n}),e?.lowerAsync&&(t.supported={"async-await":!1,"async-generator":!1,"for-await":!1}),t}function Vd(e){return{transform(t,n){return e.transform(t,{loader:n.loader,sourcefile:n.sourcefile,format:"esm",target:ua(n.typescript?.target,da.transform),define:n.define,jsx:n.jsx.runtime==="automatic"?"automatic":"transform",...n.jsx.runtime==="automatic"?{jsxImportSource:n.jsx.importSource}:{},sourcemap:n.deadCode?!1:"inline",...n.deadCode?{minifySyntax:!0}:{},...fa(n.typescript)})}}}const Kd=new TextEncoder;function pa(e,t=8){const n=typeof e=="string"?Kd.encode(e):e;let r=2166136261,s=1540483477;for(let o=0;o<n.length;o++){const a=n[o];r=Math.imul(r^a,16777619),s=Math.imul(s^a,1540483477),s^=s>>>15}return((r>>>0).toString(16).padStart(8,"0")+(s>>>0).toString(16).padStart(8,"0")).slice(0,t)}const Yd={".html":"text/html; charset=utf-8",".htm":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".map":"application/json; charset=utf-8",".txt":"text/plain; charset=utf-8",".md":"text/markdown; charset=utf-8",".xml":"application/xml; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".gif":"image/gif",".webp":"image/webp",".avif":"image/avif",".ico":"image/x-icon",".woff":"font/woff",".woff2":"font/woff2",".ttf":"font/ttf",".otf":"font/otf",".mp3":"audio/mpeg",".wav":"audio/wav",".mp4":"video/mp4",".webm":"video/webm",".wasm":"application/wasm",".pdf":"application/pdf"};function Qd(e){return Yd[e]??"application/octet-stream"}const Jd=["node","import","default"],Xd=[".js",".json",".cjs",".mjs",".node"];function $t(e,t){const n=new Error(`Cannot find module '${e}'${t?`
Require stack:
- ${t}`:""}`);return n.code="MODULE_NOT_FOUND",t&&(n.requireStack=[t]),n}const ui=new WeakMap;function rs(e,t){const n=N(t,"package.json");if(typeof e.version!="function")return fi(e.readText(n));const r=e.version(n);if(r===void 0)return;let s=ui.get(e);const i=s?.get(n);if(i&&i.version===r)return i.pkg;const o=fi(e.readText(n));return s||ui.set(e,s=new Map),s.set(n,{version:r,pkg:o}),o}function fi(e){if(e!==void 0)try{return JSON.parse(e)}catch{return}}function pi(e,t){for(let n=F(t);;n=z(n)){if(!n.endsWith("/node_modules")){const r=rs(e,n);if(r)return{dir:n,pkg:r}}if(n==="/")return}}function ss(e,t,n){if(e.isFile(t))return t;for(const r of n)if(e.isFile(t+r))return t+r}function hi(e,t,n){for(const r of n)if(e.isFile(N(t,"index"+r)))return N(t,"index"+r)}function ha(e,t,n){if(!e.isDirectory(t))return;const r=rs(e,t)?.main;if(typeof r=="string"&&r){const s=N(t,r),i=ss(e,s,n)??hi(e,s,n);if(i)return i}return hi(e,t,n)}function ma(e,t,n){return ss(e,t,n)??ha(e,t,n)}function dn(e,t,n){if(typeof e=="string")return e.replace(/\*/g,t);if(Array.isArray(e)){for(const r of e){const s=dn(r,t,n);if(s!==void 0)return s}return}if(e&&typeof e=="object"){for(const[r,s]of Object.entries(e)){if(r!=="default"&&!n.includes(r))continue;const i=dn(s,t,n);if(i!==void 0)return i}return}return e===null?null:void 0}function ga(e,t,n){const s=typeof e=="string"||Array.isArray(e)||e&&typeof e=="object"&&!Object.keys(e).some(a=>a.startsWith(".")||a.startsWith("#"))?{".":e}:e;if(!s||typeof s!="object")return;if(Object.prototype.hasOwnProperty.call(s,t)&&!t.includes("*"))return dn(s[t],"",n);let i;for(const a of Object.keys(s)){const c=a.indexOf("*");if(c>=0){const l=a.slice(0,c),d=a.slice(c+1);t.startsWith(l)&&t.length>=a.length-1&&t.endsWith(d)&&(!i||l.length>i.key.indexOf("*"))&&(i={key:a,match:t.slice(l.length,t.length-d.length)})}else a.endsWith("/")&&t.startsWith(a)&&(!i||a.length>i.key.length)&&(i={key:a,match:""})}if(!i)return;const o=dn(s[i.key],i.match,n);return o&&i.key.endsWith("/")&&!i.key.includes("*")?o+t.slice(i.key.length):o}function Zd(e,t){const n=new Error(`Package subpath '${t}' is not defined by "exports" in /node_modules/${e}/package.json`);return n.code="ERR_PACKAGE_PATH_NOT_EXPORTED",n}function mi(e,t,n,r,s,i,o,a){const c=rs(e,t);if(c?.exports!==void 0&&c.exports!==null){const d=r?`.${r}`:".",u=ga(c.exports,d,s);if(!u)throw Zd(n,d);const f=N(t,u);if(e.isFile(f))return f;throw $t(i,a)}const l=ma(e,N(t,r||"."),o);if(!l)throw $t(i,a);return l}function $a(e,t,n,r){const{conditions:s,from:i}=r,o=r.extensions?.()??Xd;if(t.startsWith("node:")){const f=t.slice(5);if(!r.isBuiltin(f))throw Object.assign(new Error(`No such built-in module: ${t}`),{code:"ERR_UNKNOWN_BUILTIN_MODULE"});return{builtin:f}}if(r.isBuiltin(t))return{builtin:t};if(t.startsWith("#")){const f=pi(e,n),p=f?.pkg.imports?ga(f.pkg.imports,t,s):void 0;if(!p||!f)throw Object.assign(new Error(`Package import specifier "${t}" is not defined${f?` in package ${f.dir}/package.json`:""}`),{code:"ERR_PACKAGE_IMPORT_NOT_DEFINED"});if(!p.startsWith("./"))return $a(e,p,f.dir,r);const h=N(f.dir,p);if(e.isFile(h))return{path:h};throw $t(t,i)}if(t==="."||t===".."||t.startsWith("./")||t.startsWith("../")||t.startsWith("/")){const f=B(n,t),p=t.endsWith("/")?ha(e,f,o):ma(e,f,o);if(!p)throw $t(t,i);return{path:p}}const{name:a,subpath:c}=zd(t),l=pi(e,n);if(l?.pkg.name===a&&l.pkg.exports!==void 0)return{path:mi(e,l.dir,a,c,s,t,o,i)};const d=r.paths??[],u=[];for(let f=F(n);f.endsWith("/node_modules")||u.push(N(f,"node_modules")),f!=="/";f=z(f));for(const f of d)u.push(f.endsWith("node_modules")?f:N(f,"node_modules"));for(const f of u){const p=N(f,a);if(e.isDirectory(p)||e.isFile(p+".js")||e.isFile(p+".json"))return e.isDirectory(p)?{path:mi(e,p,a,c,s,t,o,i)}:{path:ss(e,p,o)}}throw $t(t,i)}class eu extends Error{name="BundlerCrashError"}const gi=e=>e instanceof Error&&e.name==="BundlerCrashError",Fn="bfwc",kr="__bfwc_dist__",tu={"entry-point":"entry","import-rule":"css-import","composes-from":"css-import","url-token":"css-url"};function jt(e){const t=e.replace(/\\/g,"/"),n=t.lastIndexOf(`${kr}/`);return n<0?t:t.slice(n+kr.length+1)}function nu(e){const t=e.transform?Vd({transform:e.transform.bind(e)}):void 0;return{transformer:t,async bundle(n){const{host:r}=n,s=ua(n.typescript?.target,da.bundle);async function i(l,d){const u=await r.load(l,d);if(!u.typescript)return{contents:u.contents,loader:u.loader};const{loader:f}=u;if(f!=="ts"&&f!=="tsx"&&f!=="js"&&f!=="jsx")throw new Error(`${l}: TypeScript options apply to scripts only.`);if(!t)throw new Error(`${l}: this esbuild has no transform(), which per-module TypeScript options need.`);const p=typeof u.contents=="string"?u.contents:new TextDecoder().decode(u.contents),{code:h}=await t.transform(p,{loader:f,sourcefile:l,define:n.define,jsx:n.jsx,typescript:{...n.typescript,...u.typescript,target:s}});return{contents:h,loader:"js"}}const o=await e.build({...fa(n.typescript),entryPoints:n.entryPoints,bundle:!0,write:!1,metafile:!0,format:"esm",splitting:n.splitting??!0,target:s,outdir:kr,entryNames:"assets/[name]-[hash]",chunkNames:"assets/[name]-[hash]",assetNames:"assets/[name]-[hash]",minify:n.minify,define:n.define,jsx:n.jsx.runtime==="automatic"?"automatic":"transform",...n.jsx.runtime==="automatic"?{jsxImportSource:n.jsx.importSource}:{},charset:"utf8",logLevel:"silent",plugins:[{name:"bfwc-vfs",setup(l){const d=(u,f,p)=>p?"external"in p?{path:p.external,external:!0}:{path:p.path,namespace:Fn,...p.query?{suffix:`?${p.query}`}:{}}:{errors:[{text:`Cannot resolve "${u.path}"${f?` from ${f}`:""}`}]};l.onResolve({filter:/.*/},u=>{const f=u.importer||void 0,p=r.resolve(u.path,f,tu[u.kind]??"import");return p instanceof Promise?p.then(h=>d(u,f,h)):d(u,f,p)}),l.onLoad({filter:/.*/,namespace:Fn},async u=>{const f=u.suffix?.startsWith("?")?u.suffix.slice(1):void 0;return i(u.path,f)})}}]}),a=(o.outputFiles??[]).map(l=>({path:jt(l.path),contents:l.contents})),c={};for(const[l,d]of Object.entries(o.metafile?.outputs??{})){if(!d.entryPoint)continue;const u=d.entryPoint.replace(`${Fn}:`,"").replace(/\?.*$/,""),f=c[u]??={};l.endsWith(".css")?f.css=jt(l):(f.js=jt(l),d.cssBundle&&(f.css=jt(d.cssBundle)))}return{files:a,entries:c}}}}const Xt=(e,t)=>e<<t|e>>>32-t,ae=(e,t)=>e>>>t|e<<32-t;function xn(e,t,n,r){const s=e.length*8,i=Math.ceil((e.length+1+n)/t)*t,o=new Uint8Array(i);o.set(e),o[e.length]=128;const a=new DataView(o.buffer),c=Math.floor(s/2**32),l=s>>>0;return r?(a.setUint32(i-8,l,!0),a.setUint32(i-4,c,!0)):(a.setUint32(i-4,l),a.setUint32(i-8,c)),o}const ru=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21],su=Array.from({length:64},(e,t)=>Math.floor(Math.abs(Math.sin(t+1))*2**32)>>>0);function iu(e){const t=xn(e,64,8,!0),n=new DataView(t.buffer);let r=1732584193,s=4023233417,i=2562383102,o=271733878;for(let c=0;c<t.length;c+=64){let l=r,d=s,u=i,f=o;for(let p=0;p<64;p++){let h,g;p<16?[h,g]=[d&u|~d&f,p]:p<32?[h,g]=[f&d|~f&u,(5*p+1)%16]:p<48?[h,g]=[d^u^f,(3*p+5)%16]:[h,g]=[u^(d|~f),7*p%16];const $=f;f=u,u=d,d=d+Xt(l+h+su[p]+n.getUint32(c+g*4,!0)|0,ru[(p>>4)*4+p%4])|0,l=$}r=r+l|0,s=s+d|0,i=i+u|0,o=o+f|0}const a=new DataView(new ArrayBuffer(16));return[r,s,i,o].forEach((c,l)=>a.setUint32(l*4,c,!0)),new Uint8Array(a.buffer)}function ou(e){const t=xn(e,64,8,!1),n=new DataView(t.buffer),r=[1732584193,4023233417,2562383102,271733878,3285377520],s=new Int32Array(80);for(let o=0;o<t.length;o+=64){for(let f=0;f<16;f++)s[f]=n.getInt32(o+f*4);for(let f=16;f<80;f++)s[f]=Xt(s[f-3]^s[f-8]^s[f-14]^s[f-16],1);let[a,c,l,d,u]=r;for(let f=0;f<80;f++){const[p,h]=f<20?[c&l|~c&d,1518500249]:f<40?[c^l^d,1859775393]:f<60?[c&l|c&d|l&d,2400959708]:[c^l^d,3395469782],g=Xt(a,5)+p+u+h+s[f]|0;u=d,d=l,l=Xt(c,30),c=a,a=g}r[0]=r[0]+a|0,r[1]=r[1]+c|0,r[2]=r[2]+l|0,r[3]=r[3]+d|0,r[4]=r[4]+u|0}const i=new DataView(new ArrayBuffer(20));return r.forEach((o,a)=>i.setUint32(a*4,o>>>0)),new Uint8Array(i.buffer)}const au=[1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298];function $i(e,t=[1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225],n=8){const r=xn(e,64,8,!1),s=new DataView(r.buffer),i=[...t],o=new Int32Array(64);for(let c=0;c<r.length;c+=64){for(let m=0;m<16;m++)o[m]=s.getInt32(c+m*4);for(let m=16;m<64;m++){const y=ae(o[m-15],7)^ae(o[m-15],18)^o[m-15]>>>3,b=ae(o[m-2],17)^ae(o[m-2],19)^o[m-2]>>>10;o[m]=o[m-16]+y+o[m-7]+b|0}let[l,d,u,f,p,h,g,$]=i;for(let m=0;m<64;m++){const y=$+(ae(p,6)^ae(p,11)^ae(p,25))+(p&h^~p&g)+au[m]+o[m]|0,b=(ae(l,2)^ae(l,13)^ae(l,22))+(l&d^l&u^d&u)|0;$=g,g=h,h=p,p=f+y|0,f=u,u=d,d=l,l=y+b|0}[l,d,u,f,p,h,g,$].forEach((m,y)=>i[y]=i[y]+m|0)}const a=new DataView(new ArrayBuffer(n*4));for(let c=0;c<n;c++)a.setUint32(c*4,i[c]>>>0);return new Uint8Array(a.buffer)}const cu=["428a2f98d728ae22","7137449123ef65cd","b5c0fbcfec4d3b2f","e9b5dba58189dbbc","3956c25bf348b538","59f111f1b605d019","923f82a4af194f9b","ab1c5ed5da6d8118","d807aa98a3030242","12835b0145706fbe","243185be4ee4b28c","550c7dc3d5ffb4e2","72be5d74f27b896f","80deb1fe3b1696b1","9bdc06a725c71235","c19bf174cf692694","e49b69c19ef14ad2","efbe4786384f25e3","0fc19dc68b8cd5b5","240ca1cc77ac9c65","2de92c6f592b0275","4a7484aa6ea6e483","5cb0a9dcbd41fbd4","76f988da831153b5","983e5152ee66dfab","a831c66d2db43210","b00327c898fb213f","bf597fc7beef0ee4","c6e00bf33da88fc2","d5a79147930aa725","06ca6351e003826f","142929670a0e6e70","27b70a8546d22ffc","2e1b21385c26c926","4d2c6dfc5ac42aed","53380d139d95b3df","650a73548baf63de","766a0abb3c77b2a8","81c2c92e47edaee6","92722c851482353b","a2bfe8a14cf10364","a81a664bbc423001","c24b8b70d0f89791","c76c51a30654be30","d192e819d6ef5218","d69906245565a910","f40e35855771202a","106aa07032bbd1b8","19a4c116b8d2d0c8","1e376c085141ab53","2748774cdf8eeb99","34b0bcb5e19b48a8","391c0cb3c5c95a63","4ed8aa4ae3418acb","5b9cca4f7763e373","682e6ff3d6b2b8a3","748f82ee5defb2fc","78a5636f43172f60","84c87814a1f0ab72","8cc702081a6439ec","90befffa23631e28","a4506cebde82bde9","bef9a3f7b2c67915","c67178f2e372532b","ca273eceea26619c","d186b8c721c0c207","eada7dd6cde0eb1e","f57d4f7fee6ed178","06f067aa72176fba","0a637dc5a2c898a6","113f9804bef90dae","1b710b35131c471b","28db77f523047d84","32caab7b40c72493","3c9ebe0a15c9bebc","431d67c49c100d4c","4cc5d4becb3e42b6","597f299cfc657e2a","5fcb6fab3ad6faec","6c44198c4a475817"].map(e=>BigInt("0x"+e)),Te=(1n<<64n)-1n,ce=(e,t)=>(e>>t|e<<64n-t)&Te;function yi(e,t,n){const r=xn(e,128,16,!1),s=new DataView(r.buffer),i=t.map(c=>BigInt("0x"+c)),o=new Array(80);for(let c=0;c<r.length;c+=128){for(let m=0;m<16;m++)o[m]=s.getBigUint64(c+m*8);for(let m=16;m<80;m++){const y=ce(o[m-15],1n)^ce(o[m-15],8n)^o[m-15]>>7n,b=ce(o[m-2],19n)^ce(o[m-2],61n)^o[m-2]>>6n;o[m]=o[m-16]+y+o[m-7]+b&Te}let[l,d,u,f,p,h,g,$]=i;for(let m=0;m<80;m++){const y=$+(ce(p,14n)^ce(p,18n)^ce(p,41n))+(p&h^~p&Te&g)+cu[m]+o[m]&Te,b=(ce(l,28n)^ce(l,34n)^ce(l,39n))+(l&d^l&u^d&u)&Te;$=g,g=h,h=p,p=f+y&Te,f=u,u=d,d=l,l=y+b&Te}[l,d,u,f,p,h,g,$].forEach((m,y)=>i[y]=i[y]+m&Te)}const a=new DataView(new ArrayBuffer(64));return i.forEach((c,l)=>a.setBigUint64(l*8,c)),new Uint8Array(a.buffer).slice(0,n)}const lu=["6a09e667f3bcc908","bb67ae8584caa73b","3c6ef372fe94f82b","a54ff53a5f1d36f1","510e527fade682d1","9b05688c2b3e6c1f","1f83d9abfb41bd6b","5be0cd19137e2179"],du=["cbbb9d5dc1059ed8","629a292a367cd507","9159015a3070dd17","152fecd8f70e5939","67332667ffc00b31","8eb44a8768581511","db0c2e0d64f98fa7","47b5481dbefa4fa4"],uu={md5:{digest:iu,blockSize:64},sha1:{digest:ou,blockSize:64},sha256:{digest:e=>$i(e),blockSize:64},sha224:{digest:e=>$i(e,[3238371032,914150663,812702999,4144912697,4290775857,1750603025,1694076839,3204075428],7),blockSize:64},sha384:{digest:e=>yi(e,du,48),blockSize:128},sha512:{digest:e=>yi(e,lu,64),blockSize:128}};function is(e){const t=e.toLowerCase().replace(/^rsa-/,"").replace("-",""),n=uu[t];if(!n)throw new Error(`Digest method not supported: ${e}`);return n}const fu=1024*1024;function pu(e,t=fu){let n,r=!1,s=[];const i=()=>{const c=s;s=[];for(const l of c)l()},o=()=>!r&&(n.desiredSize??0)>0;return{stream:new ReadableStream({start:c=>{n=c},pull:i,cancel:c=>{r||(r=!0,i(),e?.(c))}},new ByteLengthQueuingStrategy({highWaterMark:t})),push(c){return!r&&c.byteLength&&n.enqueue(c),o()},ready(){return r||o()?Promise.resolve():new Promise(c=>s.push(c))},end(){r||(r=!0,n.close(),i())},fail(c){r||(r=!0,n.error(c),i())},get done(){return r}}}function Le(e){return new ReadableStream({start(t){e.byteLength&&t.enqueue(e),t.close()}})}function Er(e,t){return{status:e,headers:{"content-type":"text/plain; charset=utf-8"},body:Le(new TextEncoder().encode(t))}}function hu(e){return{status:e.status,statusText:e.statusText,headers:e.headers}}function mu(e,t){const n=e.getReader();let r=!1;return(async()=>{try{for(;;){const{value:s,done:i}=await n.read();if(i||r)break;t.chunk(s)}r||t.end()}catch(s){r||t.end(s instanceof Error?s.message:String(s))}})(),()=>{r||(r=!0,n.cancel().catch(()=>{}))}}const st=globalThis.queueMicrotask.bind(globalThis),gu=8*1024*1024;class bi{options;peer;closed=!1;manual=!1;data=new Set;closes=new Set;credits=new Set;backlog=[];backlogBytes=0;precredited=0;draining=!1;closeHeard=!1;closeDelivered=!1;constructor(t={}){this.options=t}send(t){if(this.closed)return;const n=new Uint8Array(t);st(()=>{const r=this.peer;r.closed||r.receive(n)})}manualFlowControl(){this.manual||(this.manual=!0,this.precredited=this.backlog.reduce((t,n)=>t+(n.credited?n.bytes.byteLength:0),0))}close(){this.closed||(this.closed=!0,st(()=>{this.peer.closed||(this.peer.closed=!0,this.peer.hearClose())}))}deliver(t,n=!1){for(const r of[...this.data])r(t);!this.manual&&!n&&this.consumed(t.byteLength)}receive(t){if(this.data.size&&!this.draining&&!this.backlog.length)return this.deliver(t);const n=this.options.maxBacklogBytes??gu;if(this.backlogBytes+t.byteLength>n){this.backlog=[],this.backlogBytes=0,this.precredited=0,(this.options.onOverflow??(s=>console.error(s)))(`byte channel: no reader for more than ${n} bytes; closing the connection`),this.close();return}const r=!this.manual;r&&this.consumed(t.byteLength),this.backlog.push({bytes:t,credited:r}),this.backlogBytes+=t.byteLength}drain(){this.draining||(this.draining=!0,st(()=>{for(;this.backlog.length&&this.data.size;){const{bytes:t,credited:n}=this.backlog.shift();this.backlogBytes-=t.byteLength,this.deliver(t,n)}this.draining=!1,this.deliverClose()}))}hearClose(){this.closeHeard=!0,this.deliverClose()}deliverClose(){if(!(!this.closeHeard||this.closeDelivered||this.draining||this.backlog.length)){this.closeDelivered=!0;for(const t of[...this.closes])t()}}consumed(t){if(t>0&&this.precredited>0){const n=Math.min(t,this.precredited);this.precredited-=n,t-=n}this.closed||t<=0||st(()=>{for(const n of this.peer.credits)n(t)})}onData(t){return this.data.add(t),this.backlog.length&&this.drain(),()=>this.data.delete(t)}onClose(t){return this.closes.add(t),this.closeDelivered&&st(t),()=>this.closes.delete(t)}onConsumed(t){return this.credits.add(t),()=>this.credits.delete(t)}}function un(e={}){const t=new bi(e),n=new bi(e);return t.peer=n,n.peer=t,[t,n]}function $u(e){e.onData(()=>e.close())}function yu(e){const[t,n]=un();return(e??$u)(n),t}const bu={SIGHUP:129,SIGINT:130,SIGKILL:137,SIGPIPE:141,SIGTERM:143};function ya(e){return bu[e]??1}function wu(e){const t=[];for(let n=F(e);;n=z(n))if(n.endsWith("/node_modules")||t.push(N(n,"node_modules/.bin")),n==="/")return t}function vu(e,t,n,r){if(t.includes("/")){const i=B(n,t);return e.isFile(i)?i:void 0}const s=[...(r.PATH??"").split(":").filter(Boolean),...wu(n)];for(const i of s){const o=N(i.startsWith("/")?i:N(n,i),t);if(e.isFile(o))return o}}function _u(e,t){const n=(e.readText(t)??"").split(`
`,1)[0]??"",r=/^#!\s*(\S+)(?:\s+(?:-\S+\s+)*(\S+))?/.exec(n);if(!r)return;const s=r[1].split("/").pop();return s==="env"?r[2]:s}const ku="258EAFA5-E914-47DA-95CA-C5AB0DC85B11",ke={continuation:0,text:1,binary:2,close:8,ping:9,pong:10};function On(e){let t="";for(let n=0;n<e.length;n++)t+=String.fromCharCode(e[n]);return btoa(t)}function Eu(e){return On(is("sha1").digest(new TextEncoder().encode(e+ku)))}function Wn(e,t,n={}){const r=t.byteLength,s=n.mask===!0?globalThis.crypto.getRandomValues(new Uint8Array(4)):n.mask||void 0,i=r<126?0:r<=65535?2:8,o=2+i+(s?4:0),a=new Uint8Array(o+r),c=new DataView(a.buffer);if(a[0]=(n.fin===!1?0:128)|e&15,a[1]=(s?128:0)|(i===0?r:i===2?126:127),i===2?c.setUint16(2,r):i===8&&(c.setUint32(2,Math.floor(r/2**32)),c.setUint32(6,r>>>0)),s){a.set(s,2+i);for(let l=0;l<r;l++)a[o+l]=t[l]^s[l&3]}else a.set(t,o);return a}function Su(e,t=""){if(e===void 0)return new Uint8Array;const n=new TextEncoder().encode(t),r=new Uint8Array(2+n.byteLength);return new DataView(r.buffer).setUint16(0,e),r.set(n,2),r}class Tu{buffer=new Uint8Array(0);push(t){if(t.byteLength){const r=new Uint8Array(this.buffer.byteLength+t.byteLength);r.set(this.buffer),r.set(t,this.buffer.byteLength),this.buffer=r}const n=[];for(;;){const r=this.next();if(!r)return n;n.push(r)}}next(){const t=this.buffer;if(t.byteLength<2)return;const n=(t[1]&128)!==0;let r=t[1]&127,s=2;const i=new DataView(t.buffer,t.byteOffset,t.byteLength);if(r===126){if(t.byteLength<4)return;r=i.getUint16(2),s=4}else if(r===127){if(t.byteLength<10)return;r=i.getUint32(2)*2**32+i.getUint32(6),s=10}const o=n?t.subarray(s,s+4):void 0;if(n&&(s+=4),t.byteLength<s+r)return;const a=t.slice(s,s+r);if(o)for(let l=0;l<a.length;l++)a[l]=a[l]^o[l&3];const c={fin:(t[0]&128)!==0,opcode:t[0]&15,payload:a};return this.buffer=t.slice(s+r),c}}function xu(e){const t=new Map;for(const n of e){if(t.has(n.id))throw new Error(`Capability "${n.id}" is registered twice.`);t.set(n.id,n)}return{get:n=>t.get(n),has:n=>t.has(n),ids:()=>[...t.keys()]}}function Ou(e,t){return Au(e,n=>t.get(n)?.dependsOn)}function Au(e,t){const n=[],r=new Set,s=[],i=o=>{const a=t(o);if(r.has(o)||!a)return;const c=s.indexOf(o);if(c>=0)return[...s.slice(c),o];s.push(o);for(const l of a){const d=i(l);if(d)return d}s.pop(),r.add(o),n.push(o)};for(const o of e){const a=i(o);if(a)return{ok:!1,cycle:a}}return{ok:!0,order:n}}function v(e,t,n={}){return{code:e,path:t,severity:"error",...n}}function wi(e){return e.some(t=>t.severity==="error")}function vi(e){const t=new Set;return e.filter(n=>{const r=`${n.code}\0${n.path}\0${n.value??""}`;return t.has(r)?!1:(t.add(r),!0)})}function vw(e){const t=e.path?`"${e.path}"`:"The manifest",n=e.detail?` ${e.detail}`:"";switch(e.code){case"invalid-json":return`builderforce.json is not valid JSON:${n}`;case"not-an-object":return"builderforce.json must hold a JSON object.";case"legacy-format":return'builderforce.json has no "version"; it is read in the legacy format. Add "version": 1 to use the manifest.';case"unsupported-version":return`Manifest version ${e.value??"?"} is not supported; this runtime reads version 1.`;case"invalid-value":return`${t} has an invalid value${e.value!==void 0?` "${e.value}"`:""}.${n}`;case"missing-field":return`${t} is missing "${e.value??"?"}".`;case"invalid-id":return`Id "${e.value??e.path}" must start with a letter and contain only letters, digits, "_" and "-".`;case"duplicate-id":return`Id "${e.value??"?"}" names both a resource and a service.`;case"unknown-resource-type":return`${t} has unknown resource type "${e.value??"?"}".`;case"unknown-resource":return`${t} uses "${e.value??"?"}", which is not a resource of this manifest.`;case"unknown-service":return`${t} names "${e.value??"?"}", which is not a service of this manifest.`;case"disabled-service":return`${t} names "${e.value??"?"}", which this environment turns off (enabled: false).`;case"invalid-queue-host":return`${t}: a redis queue must name a redis resource in "on"${e.value?`, not "${e.value}"`:""}.`;case"invalid-port":return`${t} has port ${e.value??"?"}; a port is a whole number from 1 to 65535.`;case"duplicate-port":return`Port ${e.value??"?"} is claimed by more than one service.${n}`;case"invalid-readiness":return`${t} must name exactly one readiness check: http, port, query, exitZero or started.${n}`;case"invalid-duration":return`${t} has duration "${e.value??"?"}"; use a whole number with ms, s, m, h or d (e.g. "10m").`;case"invalid-schedule":return`${t} has cron schedule "${e.value??"?"}" that cannot be read.${n}`;case"invalid-timezone":return`${t} has time zone "${e.value??"?"}", which is not an IANA time zone.`;case"invoke-without-port":return`${t} invokes service "${e.value??"?"}", which has no port to call.`;case"unknown-target":return`${t} has unknown target "${e.value??"?"}"; use browser, cloudflare, aws, azure or gcp.`;case"invalid-tier":return`${t} has tier "${e.value??"?"}"; use production or non-production.`;case"debug-in-production":return`${t} is a production environment with debug on; debug is allowed only on non-production.`;case"unknown-environment":return`There is no environment "${e.value??"?"}" in this manifest.`;case"unknown-override-entry":return`${t} overrides "${e.value??"?"}", which the manifest does not declare.`;case"frontend-uses-credentials":return`${t} is a frontend using "${e.value??"?"}"; a frontend's code ships to the browser, so it never receives its credentials.`;case"jobs-not-run":return`${t} will not run on this target.${n}`;case"shell-command-unsupported":return`${t} has command "${e.value??"?"}", which needs a shell (operators, redirects, variable assignments, expansions or globs). Use a single program and its arguments.${n}`;case"shell-command-with-args":return`${t}: command "${e.value??"?"}" needs a shell, so it cannot take "args" as well; put the whole command line in "command".`;case"command-backslash":return`${t} has command "${e.value??"?"}" with a backslash the shell drops (a backslash escapes the next character). Use forward slashes in paths, or quote the word.`;case"invalid-path":return`${t} is "${e.value??""}", which is not a project-relative path inside the project${e.severity==="warning"?"; the default is used":""}.${n}`;case"unknown-capability":return`${t} enables capability "${e.value??"?"}", which this environment does not offer.`;case"capability-missing-dependency":return`${t} needs capability "${e.value??"?"}"; enable it in "capabilities" too.`;case"capability-dependency-cycle":return`${t}: the enabled capabilities depend on each other in a loop.${n}`;case"capability-not-enabled":return`${t} declares agents, but capability "${e.value??"?"}" is not enabled; add it to "capabilities".`;case"capability-unsupported-target":return`${t} cannot host capability "${e.value??"?"}" on its target.${n}`;case"agent-model-id":return`${t} names a model ("${e.value??"?"}"); an agent declares a role or workload and the platform router picks the model.`;case"policy-widening":return`${t} goes above the environment's "${e.value??"?"}" ceiling; a declaration may only narrow it.${n}`;case"unknown-agent":return`${t} names agent "${e.value??"?"}", which "agents" does not declare.`;case"spec":return e.spec?Ho(e.spec):`The application spec is invalid.${n}`}}const Pu="https://builderforce.ai/schema/app.v1.json",os=["browser","cloudflare","aws","azure","gcp"],ba=["production","non-production"],wa=["GET","POST","PUT","PATCH","DELETE"],Cu={local:{target:"browser",tier:"non-production"}},va=["services","resources","jobs"];function O(e){return typeof e=="object"&&e!==null&&!Array.isArray(e)}const Ru=new Set(["__proto__","constructor","prototype"]);function fn(e){return!Ru.has(e)}function ee(e,t){return fn(t)&&Object.hasOwn(e,t)}function Sr(e,t){if(!O(e)||!O(t))return t===void 0?e:t;const n={};for(const[r,s]of Object.entries(e))fn(r)&&(n[r]=s);for(const[r,s]of Object.entries(t))s!==void 0&&fn(r)&&(n[r]=Sr(Object.hasOwn(n,r)?n[r]:void 0,s));return n}function as(e){const t=O(e.environments)?e.environments:void 0;return t&&Object.keys(t).length>0?t:{...Cu}}function _a(e,t,n){const r=[],s=n.overrides;if(s===void 0)return r;if(!O(s))return[v("invalid-value",`environments.${t}.overrides`,{detail:"Expected an object."})];for(const i of va){const o=s[i];if(o===void 0)continue;const a=`environments.${t}.overrides.${i}`;if(!O(o)){r.push(v("invalid-value",a,{detail:"Expected an object keyed by id."}));continue}const c=e[i];for(const l of Object.keys(o))(!O(c)||!ee(c,l))&&r.push(v("unknown-override-entry",a,{value:l}))}return r}function Iu(e,t){const n=as(e),r=Object.prototype.hasOwnProperty.call(n,t)?n[t]:void 0;if(!O(r))return{manifest:null,environment:null,issues:[v("unknown-environment","environments",{value:t,detail:`Known: ${Object.keys(n).join(", ")}.`})]};const s=_a(e,t,r),i=O(r.overrides)?r.overrides:{},o={...e};for(const a of va){const c=e[a],l=i[a];if(!O(c)||!O(l))continue;const d=Sr(c,{});for(const[u,f]of Object.entries(l))ee(c,u)&&(d[u]=Sr(c[u],f));o[a]=d}return{manifest:o,environment:{...r,name:t},issues:s}}const Nu="child-runtimes",Du={type:"object",properties:{},additionalProperties:!1};function ju(e){return O(e)?Object.keys(e).map(t=>({path:t,detail:"capabilities.child-runtimes has no settings; set the ceilings (maxDepth, maxChildren) in capabilities.agents."})):[{path:"",detail:"Expected an empty object; the ceilings are in capabilities.agents."}]}const Lu={id:Nu,version:1,dependsOn:["agents"],requires:[],configSchema:Du,validateConfig:ju},Mu=[{name:"minute",min:0,max:59},{name:"hour",min:0,max:23},{name:"day of month",min:1,max:31},{name:"month",min:1,max:12,names:["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"],nameBase:1},{name:"day of week",min:0,max:7,names:["SUN","MON","TUE","WED","THU","FRI","SAT"],nameBase:0}],Uu={"@yearly":"0 0 1 1 *","@annually":"0 0 1 1 *","@monthly":"0 0 1 * *","@weekly":"0 0 * * 0","@daily":"0 0 * * *","@midnight":"0 0 * * *","@hourly":"0 * * * *"},qu=[31,29,31,30,31,30,31,31,30,31,30,31];function _i(e,t){if(/^\d+$/.test(e))return Number(e);const n=t.names?.indexOf(e.toUpperCase())??-1;return n>=0?n+(t.nameBase??0):void 0}function Bu(e,t){const n=new Set;for(const r of e.split(",")){const[s,i,o]=r.split("/");if(o!==void 0||!s)return`"${r}" in the ${t.name} field is not a value, range or step.`;let a=1;if(i!==void 0){if(!/^\d+$/.test(i)||Number(i)<1)return`Step "${i}" in the ${t.name} field must be a positive whole number.`;a=Number(i)}let c,l;if(s==="*")c=t.min,l=t.max;else{const[d,u,f]=s.split("-");if(f!==void 0||!d)return`"${s}" in the ${t.name} field is not a value or range.`;c=_i(d,t),l=u!==void 0?_i(u,t):i!==void 0?t.max:c}if(c===void 0||l===void 0)return`"${s}" in the ${t.name} field is not a value.`;if(c<t.min||l>t.max||c>l)return`"${s}" is outside the ${t.name} field's range ${t.min}-${t.max}.`;for(let d=c;d<=l;d+=a)n.add(d)}return[...n].sort((r,s)=>r-s)}function cs(e){const t=e.trim(),r=(Uu[t.toLowerCase()]??t).split(/\s+/).filter(Boolean);if(r.length!==5)return{ok:!1,reason:`A cron schedule has 5 fields (minute hour day-of-month month day-of-week); "${t}" has ${r.length}.`};const s=[];for(let p=0;p<5;p++){const h=Bu(r[p],Mu[p]);if(typeof h=="string")return{ok:!1,reason:h};s.push(h)}const[i,o,a,c,l]=s,d=[...new Set(l.map(p=>p%7))].sort((p,h)=>p-h),u=!r[2].startsWith("*"),f=!r[4].startsWith("*");return u&&!f&&!c.some(p=>a.some(h=>h<=qu[p-1]))?{ok:!1,reason:`"${t}" never fires: no chosen month has the chosen day.`}:{ok:!0,schedule:{source:t,minutes:i,hours:o,daysOfMonth:a,months:c,daysOfWeek:d,dayOfMonthRestricted:u,dayOfWeekRestricted:f}}}const ki=new Map;function ka(e){let t=ki.get(e);return t||(t=new Intl.DateTimeFormat("en-US",{timeZone:e,hourCycle:"h23",year:"numeric",month:"numeric",day:"numeric",hour:"numeric",minute:"numeric",second:"numeric"}),ki.set(e,t)),t}function ls(e){try{return ka(e),!0}catch{return!1}}function Tr(e,t){if(t==="UTC")return e;const n={};for(const r of ka(t).formatToParts(new Date(e)))r.type!=="literal"&&(n[r.type]=Number(r.value));return Date.UTC(n.year,n.month-1,n.day,n.hour%24,n.minute,n.second)}function Fu(e,t){if(t==="UTC")return e;const n=new Set;for(const r of[e-864e5,e,e+864e5]){const s=Tr(r,t)-r,i=e-s;Tr(i,t)===e&&n.add(i)}return n.size===0?void 0:Math.min(...n)}const Lt=6e4,Wu=8;function Gu(e,t){const n=e.daysOfMonth.includes(t.getUTCDate()),r=e.daysOfWeek.includes(t.getUTCDay());return e.dayOfMonthRestricted&&e.dayOfWeekRestricted?n||r:e.dayOfMonthRestricted?n:e.dayOfWeekRestricted?r:!0}function Hu(e,t){const n=new Date(t),r=n.getUTCFullYear()+Wu;for(;n.getUTCFullYear()<=r;){if(!e.months.includes(n.getUTCMonth()+1)){n.setUTCMonth(n.getUTCMonth()+1,1),n.setUTCHours(0,0,0,0);continue}if(!Gu(e,n)){n.setUTCDate(n.getUTCDate()+1),n.setUTCHours(0,0,0,0);continue}if(!e.hours.includes(n.getUTCHours())){n.setUTCHours(n.getUTCHours()+1,0,0,0);continue}if(!e.minutes.includes(n.getUTCMinutes())){n.setUTCMinutes(n.getUTCMinutes()+1,0,0);continue}return n.getTime()}}function Ei(e,t,n="UTC"){const r=t.getTime();let s=Math.floor(Tr(r,n)/Lt)*Lt+Lt;for(let i=0;i<1e4;i++){const o=Hu(e,s);if(o===void 0)return;const a=Fu(o,n);if(a!==void 0&&a>r)return new Date(a);s=o+Lt}}const zu="intelligence",pn=/^[a-z][a-z0-9-]*$/,Vu=/^[A-Za-z][A-Za-z0-9_-]*$/,Ea=Object.freeze({store:!0,retentionDays:30,commercial:!1,train:!1}),Ku=["connector","params","schedule","timezone","enabled","usage"],Si=Object.keys(Ea),Yu={type:"object",properties:{sources:{type:"object",additionalProperties:{type:"object",properties:{connector:{type:"string",pattern:pn.source},params:{type:"object"},schedule:{type:"string",minLength:1},timezone:{type:"string"},enabled:{type:"boolean"},usage:{type:"object",properties:{store:{type:"boolean"},retentionDays:{type:"integer",minimum:1},commercial:{type:"boolean"},train:{type:"boolean"}},additionalProperties:!1}},required:["connector"],additionalProperties:!1}},packs:{type:"array",items:{type:"string",pattern:pn.source}}},additionalProperties:!1},ds=(e,t,n)=>Object.keys(e).filter(r=>!t.includes(r)).map(r=>({path:n?`${n}.${r}`:r,detail:`Use one of: ${t.join(", ")}.`}));function Qu(e,t){if(e===void 0)return[];if(!O(e))return[{path:t,detail:`Expected an object of ${Si.join(", ")}.`}];const n=ds(e,Si,t);for(const s of["store","commercial","train"])e[s]!==void 0&&typeof e[s]!="boolean"&&n.push({path:`${t}.${s}`,detail:"Expected true or false."});const r=e.retentionDays;return r!==void 0&&!(typeof r=="number"&&Number.isInteger(r)&&r>=1)&&n.push({path:`${t}.retentionDays`,detail:"Expected a whole number of days, 1 or more."}),n}function Ju(e,t){const n=`sources.${e}`;if(!Vu.test(e))return[{path:n,detail:'An id starts with a letter and has only letters, digits, "_" and "-".'}];if(!O(t))return[{path:n,detail:'Expected { "connector", "params"?, "schedule"?, "enabled"?, "usage"? }.'}];const r=ds(t,Ku,n);if(typeof t.connector=="string"&&pn.test(t.connector)||r.push({path:`${n}.connector`,detail:'A connector is a lowercase key, e.g. "hacker-news".'}),t.params!==void 0&&!O(t.params)&&r.push({path:`${n}.params`,detail:"Expected an object of the connector's settings."}),t.schedule!==void 0){const s=typeof t.schedule=="string"?cs(t.schedule):{ok:!1,reason:"Expected a five-field cron string."};s.ok||r.push({path:`${n}.schedule`,detail:s.reason})}return t.timezone!==void 0&&!(typeof t.timezone=="string"&&ls(t.timezone))&&r.push({path:`${n}.timezone`,detail:'Expected an IANA time zone, e.g. "Europe/London".'}),t.enabled!==void 0&&typeof t.enabled!="boolean"&&r.push({path:`${n}.enabled`,detail:"Expected true or false."}),r.push(...Qu(t.usage,`${n}.usage`)),r}function Xu(e){if(!O(e))return[{path:"",detail:"Expected an object of sources, packs."}];const t=ds(e,["sources","packs"],"");return e.sources!==void 0&&(O(e.sources)?t.push(...Object.entries(e.sources).flatMap(([n,r])=>Ju(n,r))):t.push({path:"sources",detail:"Expected an object keyed by source id."})),e.packs!==void 0&&(Array.isArray(e.packs)?e.packs.forEach((n,r)=>{typeof n=="string"&&pn.test(n)||t.push({path:`packs.${r}`,detail:'A pack is a lowercase key, e.g. "ai-technology".'})}):t.push({path:"packs",detail:"Expected a list of pack keys."})),t}const Zu={id:zu,version:1,dependsOn:[],requires:[],configSchema:Yu,validateConfig:Xu};function _w(e){return{...Ea,...e.usage}}const kw=e=>e.enabled!==!1,ef="state",Xe={durability:["durable","ephemeral"],source:["journal","snapshot"],transcripts:["durable","none"],checkpoints:["durable","none"],tempFiles:["ephemeral","durable"]},hn=Object.keys(Xe),tf=Object.freeze(Object.fromEntries(hn.map(e=>[e,Xe[e][0]]))),nf={type:"object",properties:Object.fromEntries(hn.map(e=>[e,{enum:[...Xe[e]],default:Xe[e][0]}])),additionalProperties:!1},rf=Object.freeze({durability:"ephemeral",source:"journal",transcripts:"none",checkpoints:"none",tempFiles:"ephemeral"}),sf={transcripts:"durable",checkpoints:"durable",tempFiles:"durable"};function of(e){const t=e?.capabilities?.state,n=O(t)?t:{};return n.durability==="ephemeral"?{...rf}:{...tf,...n}}const Sa=(e,t)=>e??t==="durable",af="Secrets are always secure references and are never snapshotted; remove this key.";function cf(e){if(!O(e))return[{path:"",detail:`Expected an object of ${hn.join(", ")}.`}];const t=e.durability==="ephemeral";return Object.entries(e).flatMap(([n,r])=>{if(n==="secrets")return[{path:n,detail:af}];if(!Object.hasOwn(Xe,n))return[{path:n,detail:`Use one of: ${hn.join(", ")}.`}];const s=Xe[n];return typeof r!="string"||!s.includes(r)?[{path:n,detail:`Use one of: ${s.join(", ")}.`}]:t&&sf[n]===r?[{path:n,detail:`durability "ephemeral" keeps nothing past the tab; remove ${n}: "${r}" or use durability "durable".`}]:[]})}const lf={id:ef,version:1,dependsOn:[],requires:[],configSchema:nf,validateConfig:cf},mn="workforce",Ta=["supervised","advisory","autonomous"],df="supervised",xa=["auto","agents","app"],Oa=["day","week","month","quarter"],gn=/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/,qe=/^[A-Za-z][A-Za-z0-9_-]*$/,Gn={type:"number",exclusiveMinimum:0},uf={type:"array",items:{type:"string",pattern:qe.source}},Aa={type:"object",properties:{autonomy:{enum:[...Ta]},objectives:{type:"object",additionalProperties:{type:"object",properties:{description:{type:"string",minLength:1},metric:{type:"string",pattern:gn.source},target:Gn,period:{enum:[...Oa]}},required:["description"],additionalProperties:!1}},departments:{type:"object",additionalProperties:{type:"object",properties:{label:{type:"string",minLength:1},lead:{type:"string",pattern:qe.source},agents:uf},required:["agents"],additionalProperties:!1}},executive:{type:"string",pattern:qe.source},approvals:{type:"array",items:{type:"string",pattern:gn.source}},budget:{type:"object",properties:{usdPerDay:Gn,usdPerMonth:Gn},additionalProperties:!1},world:{type:"object",properties:{preview:{enum:[...xa]}},additionalProperties:!1}},additionalProperties:!1},Ti=Object.keys(Aa.properties),Pa=e=>typeof e=="number"&&Number.isFinite(e)&&e>0;function us(e,t,n){return e===void 0||typeof e=="string"&&t.includes(e)?[]:[{path:n,detail:`Use one of: ${t.join(", ")}.`}]}function fs(e,t,n,r){return e===void 0||typeof e=="string"&&t.test(e)?[]:[{path:n,detail:r}]}function Ct(e,t,n){return Object.keys(e).filter(r=>!t.includes(r)).map(r=>({path:n?`${n}.${r}`:r,detail:`Use one of: ${t.join(", ")}.`}))}function xi(e,t){if(e===void 0)return{issues:[],list:[]};if(!O(e))return{issues:[{path:t,detail:"Expected an object keyed by id."}],list:[]};const n=Object.entries(e);return{issues:n.filter(([r])=>!qe.test(r)).map(([r])=>({path:`${t}.${r}`,detail:'An id starts with a letter and has only letters, digits, "_" and "-".'})),list:n}}const ff=["description","metric","target","period"];function pf(e,t){const n=`objectives.${e}`;return O(t)?[...Ct(t,ff,n),...typeof t.description=="string"&&t.description.trim()?[]:[{path:`${n}.description`,detail:"Describe the objective."}],...fs(t.metric,gn,`${n}.metric`,'A metric is dotted lowercase segments, e.g. "leads.qualified".'),...t.target===void 0||Pa(t.target)?[]:[{path:`${n}.target`,detail:"Expected a positive number."}],...us(t.period,Oa,`${n}.period`)]:[{path:n,detail:'Expected { "description", "metric"?, "target"?, "period"? }.'}]}const hf=["label","lead","agents"];function mf(e,t){const n=`departments.${e}`;if(!O(t))return[{path:n,detail:'Expected { "agents", "lead"?, "label"? }.'}];const r=t.agents,s=Array.isArray(r)&&r.every(i=>typeof i=="string"&&qe.test(i));return[...Ct(t,hf,n),...t.label===void 0||typeof t.label=="string"&&t.label.trim()?[]:[{path:`${n}.label`,detail:"Expected a non-empty string."}],...fs(t.lead,qe,`${n}.lead`,"Expected an agent id."),...s?[]:[{path:`${n}.agents`,detail:"Expected a list of agent ids."}]]}function gf(e){return e===void 0?[]:O(e)?[...Ct(e,["usdPerDay","usdPerMonth"],"budget"),...["usdPerDay","usdPerMonth"].flatMap(t=>e[t]===void 0||Pa(e[t])?[]:[{path:`budget.${t}`,detail:"Expected a positive number."}])]:[{path:"budget",detail:'Expected { "usdPerDay"?, "usdPerMonth"? }.'}]}function $f(e){return e===void 0?[]:O(e)?[...Ct(e,["preview"],"world"),...us(e.preview,xa,"world.preview")]:[{path:"world",detail:'Expected { "preview"? }.'}]}function yf(e){return e===void 0?[]:Array.isArray(e)?e.flatMap((t,n)=>typeof t=="string"&&gn.test(t)?[]:[{path:`approvals.${n}`,detail:'A tool key is dotted lowercase segments, e.g. "crm.leads.create"; no wildcards.'}]):[{path:"approvals",detail:"Expected a list of tool keys."}]}function bf(e){if(!O(e))return[{path:"",detail:`Expected an object of ${Ti.join(", ")}.`}];const t=xi(e.objectives,"objectives"),n=xi(e.departments,"departments");return[...Ct(e,Ti,""),...us(e.autonomy,Ta,"autonomy"),...t.issues,...t.list.flatMap(([r,s])=>pf(r,s)),...n.issues,...n.list.flatMap(([r,s])=>mf(r,s)),...fs(e.executive,qe,"executive","Expected an agent id."),...yf(e.approvals),...gf(e.budget),...$f(e.world)]}const Ca={id:mn,version:1,dependsOn:["agents"],requires:[],configSchema:Aa,validateConfig:bf};function Ew(e){return e?.autonomy??df}const St="agents",ps=/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/,Ra=ps,Ia=/^[a-z][a-z0-9-]*$/,xr=["tokens","usd","steps"],wf=["maxAgents","maxDepth","maxChildren"],Hn={type:"number",exclusiveMinimum:0},zn={type:"integer",minimum:0},Na={type:"object",properties:{tokens:Hn,usd:Hn,steps:Hn},additionalProperties:!1},Da={type:"array",items:{type:"string",pattern:ps.source}},Or={type:"object",properties:{maxAgents:zn,maxDepth:zn,maxChildren:zn,tools:Da,budget:Na},additionalProperties:!1};function ja(e){return e===void 0?[]:O(e)?Object.entries(e).flatMap(([t,n])=>xr.includes(t)?typeof n=="number"&&Number.isFinite(n)&&n>0?[]:[{path:t,detail:"Expected a positive number."}]:[{path:t,detail:`Use one of: ${xr.join(", ")}.`}]):[{path:"",detail:"Expected an object of tokens, usd or steps."}]}function La(e){return e===void 0?[]:Array.isArray(e)?e.flatMap((t,n)=>typeof t=="string"&&ps.test(t)?[]:[{path:String(n),detail:'A tool key is dotted lowercase segments, e.g. "env.fs.read"; no wildcards.'}]):[{path:"",detail:"Expected a list of tool keys."}]}const Oi=(e,t)=>t.map(n=>({...n,path:n.path?`${e}.${n.path}`:e}));function vf(e){if(!O(e))return[{path:"",detail:"Expected an object of ceilings."}];const t=[];for(const r of Object.keys(e))Object.hasOwn(Or.properties,r)||t.push({path:r,detail:`Use one of: ${Object.keys(Or.properties).join(", ")}.`});const n=e;for(const r of wf){const s=n[r];s!==void 0&&!(typeof s=="number"&&Number.isInteger(s)&&s>=0)&&t.push({path:r,detail:"Expected a whole number, 0 or more."})}return t.push(...Oi("tools",La(n.tools)),...Oi("budget",ja(n.budget))),t}const hs={id:St,version:1,dependsOn:[],requires:["ai"],configSchema:Or,validateConfig:vf},Ar=xu([hs,Lu,lf,Ca,Zu]);function _f(e,t){if(!t)return[];const n=new Set(t);return e.filter(r=>n.has(r))}function Ma(e,t,n){const r=t.tools;if(!r)return[];const s=new Set(_f(e,r));return e.filter(i=>!s.has(i)).map(i=>v("policy-widening",n,{value:i,detail:`Allowed tools: ${r.join(", ")||"none"}.`}))}function Ua(e,t,n){const r=t.budget;return r?xr.flatMap(s=>{const i=e[s],o=r[s];return typeof i=="number"&&o!==void 0&&i>o?[v("policy-widening",`${n?`${n}.`:""}${s}`,{value:`budget.${s}`,detail:`The ceiling is ${o}.`})]:[]}):[]}function qa(e,t,n,r,s=`The ceiling is ${n}.`){return n!==void 0&&t>n?[v("policy-widening",r,{value:e,detail:s})]:[]}const Mt=(e,t)=>e?`${e}.${t}`:t;function Sw(e,t,n=""){if(e.maxDepth!==void 0&&e.maxDepth<1)return{issues:[v("policy-widening",n,{value:"maxDepth",detail:`The parent's maxDepth is ${e.maxDepth}: a child would sit one level deeper than allowed.`})]};const r=t??{},s=(hs.validateConfig?.(r)??[]).map(f=>v("invalid-value",f.path?Mt(n,f.path):n,{detail:f.detail}));if(s.length>0)return{issues:s};const i=r,o=e.maxDepth===void 0?void 0:e.maxDepth-1,a={maxAgents:e.maxAgents,maxChildren:e.maxChildren,maxDepth:o},c=[...i.tools?Ma(i.tools,e,Mt(n,"tools")):[],...i.budget?Ua(i.budget,e,Mt(n,"budget")):[]],l={};for(const f of Object.keys(a)){const p=a[f],h=i[f];if(h!==void 0){const $=f==="maxDepth"?`A child sits one level below its parent: at most ${p}.`:void 0;c.push(...qa(f,h,p,Mt(n,f),$))}const g=h??p;g!==void 0&&(l[f]=g)}if(c.length>0)return{issues:c};const d=i.tools??e.tools;d&&(l.tools=[...d]);const u={...e.budget,...i.budget};return Object.keys(u).length>0&&(l.budget=u),{policy:l,issues:c}}const Ba=["env.fs.read","env.fs.write","env.fs.list","env.run","env.preview.fetch","env.services.status"],kf="env.",Ef=e=>Ba.includes(e),Sf=20;function Tf(e,t,n=Sf){return{services:e.map(r=>({id:r.id,state:r.state,...r.restarts>0?{restarts:r.restarts}:{},...r.exitCode!==void 0?{lastExitCode:r.exitCode}:{},lastLines:t.recent(r.id,n)}))}}const xf="/v1/chat/completions",Of=new TextEncoder,Fa=new TextDecoder;function Af(e){const t=new Map;if(!e)return t;if(e instanceof Headers)return e.forEach((n,r)=>t.set(r.toLowerCase(),n)),t;if(Array.isArray(e)){for(const[n,r]of e)t.set(n.toLowerCase(),Array.isArray(r)?r.join(", "):String(r));return t}for(const[n,r]of Object.entries(e))r!==void 0&&t.set(n.toLowerCase(),Array.isArray(r)?r.join(", "):String(r));return t}function Vn(e,t){const n=Of.encode(JSON.stringify({error:{message:t,type:"invalid_request_error"}}));return{status:e,headers:{"content-type":"application/json","content-length":String(n.byteLength)},body:new ReadableStream({start(r){r.enqueue(n),r.close()}})}}function Pf(e){try{const t=JSON.parse(Fa.decode(e));return typeof t.model=="string"?t.model:void 0}catch{return}}function Wa(e,t){if(!t||t.length===0)return{ok:!0};const n=Pf(e);return n?t.includes(n)?{ok:!0}:{ok:!1,message:`model "${n}" is not allowed for this resource`}:{ok:!1,message:"model is required by this resource allowlist"}}function Cf(e,t){if(t.get("accept")?.includes("text/event-stream"))return!0;try{return JSON.parse(Fa.decode(e)).stream===!0}catch{return!1}}function Rf(e,t){let n=t;return new ReadableStream({async pull(r){try{const s=n??await e.next();if(n=void 0,s.done){r.close();return}s.value.byteLength&&r.enqueue(s.value)}catch(s){r.error(s)}},async cancel(){await e.return?.()}})}function If(e,t){return async n=>{const r=n.url.split("?")[0]??n.url;if(n.method!=="POST"||r!==xf&&r!=="/chat/completions")return Vn(404,"Not found");const s=Af(n.headers);s.delete("authorization");const i=n.body??new Uint8Array,o=Wa(i,t.models);if(!o.ok)return Vn(400,o.message);const a={resourceId:t.resourceId,...t.models&&t.models.length>0?{models:t.models}:{},body:i,stream:Cf(i,s)};let c,l;try{c=e.forwardAi(a)[Symbol.asyncIterator](),l=await c.next()}catch(d){const u=d instanceof Error?d.message:"AI relay failed";return Vn(502,u)}return{status:200,headers:{"content-type":a.stream?"text/event-stream":"application/json","cache-control":"no-cache"},body:Rf(c,l)}}}const Nf=Sn;function Df(e){const t=[],n=new Map;for(const r of e.services)if(Nf(r))for(const s of r.resourceUses??[]){if(s.type!=="ai")continue;const i={resourceId:s.id,...s.models&&s.models.length>0?{models:s.models}:{}},o={applicationId:e.applicationId,serviceId:r.id},a=If(e.relay,i),c=e.listen(0,a,o),{port:l}=c;let d=c;const u={serviceId:r.id,resourceId:s.id,port:l,baseUrl:`http://localhost:${l}/v1`,close(){d?.close(),d=void 0},open(){if(!d)try{d=e.listen(l,a,o)}catch(f){throw new Error(`AI gateway port ${l} is taken.`,{cause:f})}}};t.push(u),n.set(`${r.id}\0${s.id}`,u)}return{bindings:t,baseUrl:(r,s)=>n.get(`${r}\0${s}`)?.baseUrl,open(){try{for(const r of t)r.open()}catch(r){for(const s of t)s.close();throw r}},close(){for(const r of t)r.close()}}}const Ut=new Uint8Array,jf=new TextEncoder;function Ee(e,t){return{status:e,headers:{"content-type":"application/xml"},body:Le(jf.encode(`<Error><Code>${t}</Code></Error>`))}}async function Kn(e,t,n,r,s){const i=await new Promise((o,a)=>{const c=indexedDB.open("bfwc-s3-"+JSON.stringify([e,t]),1);c.onupgradeneeded=()=>c.result.createObjectStore("objects"),c.onsuccess=()=>o(c.result),c.onerror=()=>a(c.error)});try{return await new Promise((o,a)=>{const c=r==="PUT"||r==="DELETE",l=i.transaction("objects",c?"readwrite":"readonly",{durability:c?"strict":"default"}),d=l.objectStore("objects");let u;r==="PUT"?d.put(s,n):r==="DELETE"?d.delete(n):u=d.get(n),l.oncomplete=()=>o(u?.result),l.onabort=()=>a(l.error??new Error("Object storage transaction aborted."))})}finally{i.close()}}function Lf(e){let t=4294967295;for(const r of e){t^=r;for(let s=0;s<8;s++)t=t>>>1^(t&1?3988292384:0)}const n=new ArrayBuffer(4);return new DataView(n).setUint32(0,~t),On(new Uint8Array(n))}function Mf(e,t){return async n=>{const r=new URL(n.url,"http://localhost"),[,s,...i]=r.pathname.split("/");if(!s||!t.includes(s))return Ee(404,"NoSuchBucket");if(!i.length||Array.from(r.searchParams.keys()).some(d=>d!=="x-id"))return Ee(501,"NotImplemented");let o;try{o=decodeURIComponent(i.join("/"))}catch{return Ee(400,"InvalidURI")}if(!o)return Ee(400,"InvalidObjectName");const a=new Headers(n.headers);if(["range","if-match","if-none-match","x-amz-copy-source","x-amz-trailer","x-amz-checksum-crc32c","x-amz-checksum-sha256","x-amz-checksum-sha1"].some(d=>a.has(d)))return Ee(501,"NotImplemented");const c=n.method;if(c==="PUT"){const d=n.body??Ut,u=is("md5").digest(d),f=a.get("x-amz-checksum-crc32");if(f&&f!==Lf(d)||a.has("content-md5")&&a.get("content-md5")!==On(u))return Ee(400,"BadDigest");const p='"'+Array.from(u,h=>h.toString(16).padStart(2,"0")).join("")+'"';return await Kn(e,s,o,c,{bytes:d,etag:p,contentType:a.get("content-type")??"application/octet-stream",modified:new Date().toUTCString()}),{status:200,headers:{etag:p,...f?{"x-amz-checksum-crc32":f}:{}},body:Le(Ut)}}if(c==="DELETE")return await Kn(e,s,o,c),{status:204,headers:{},body:Le(Ut)};if(c!=="GET"&&c!=="HEAD")return Ee(501,"NotImplemented");const l=await Kn(e,s,o,c);return l?{status:200,headers:{etag:l.etag,"last-modified":l.modified,"content-type":l.contentType,"content-length":String(l.bytes.length)},body:Le(c==="HEAD"?Ut:l.bytes)}:Ee(404,"NoSuchKey")}}function Uf(e,t,n){const r=[],s=new Map;try{for(const i of e.services){const o=i.resourceUses?.filter(f=>f.type==="object-storage").map(f=>f.id)??[];if(!o.length||!Sn(i))continue;if(!n||!globalThis.indexedDB)throw new Error("Object storage requires a private service port and IndexedDB.");const a={applicationId:t,serviceId:i.id},c=Mf(e.projectId,o);let l=n(0,c,a);const d=l.port,u=`http://localhost:${d}`;s.set(i.id,{AWS_REGION:"us-east-1",AWS_ACCESS_KEY_ID:"browser",AWS_SECRET_ACCESS_KEY:crypto.randomUUID(),AWS_ENDPOINT_URL_S3:u,S3_ENDPOINT:u,...Object.fromEntries(o.map(f=>[$e(f)+"_BUCKET",f]))}),r.push({open(){l??=n(d,c,a)},close(){l?.close(),l=void 0}})}}catch(i){for(const o of r)o.close();throw i}return{environment:s,open(){for(const i of r)i.open()},close(){for(const i of r)i.close()}}}function Ne(e){return e instanceof Error?e.message:String(e)}const qf=new Promise(()=>{});function be(e,t){const{ms:n,signal:r}=t;if(r?.aborted)return Promise.resolve().then(()=>t.onAbort?t.onAbort():Ai());let s,i;const o=new Promise((a,c)=>{const l=(d,u)=>{try{a(d?d():u())}catch(f){c(f)}};n!==void 0&&(s=setTimeout(()=>l(t.onTimeout,Wf),n)),r&&(i=()=>l(t.onAbort,Ai),r.addEventListener("abort",i,{once:!0}))});return Promise.race([e,o]).finally(()=>{clearTimeout(s),i&&r?.removeEventListener("abort",i)})}const Bf=()=>qf,Ff=(e,t)=>be(Bf(),{ms:e,onTimeout:()=>{},signal:t,onAbort:()=>{}});function Wf(){throw new Error("Timed out.")}function Ai(){throw new Error("Cancelled.")}class yt extends Error{error;constructor(t){super(t.message),this.error=t,this.name="ServiceFailure"}}function qt(e,t={}){const n=[],r=new Promise((s,i)=>{const o=()=>{let a=!1;for(const c of e){const l=c.readiness();if(l==="down")return i(new yt(c.failure()));l==="pending"&&(a=!0)}a||s()};for(const a of e)n.push(a.onChange(o));o()});return be(r,{signal:t.signal,ms:t.timeoutMs}).finally(()=>n.forEach(s=>s()))}function Pr(){const e=new Set;return{on(t){return e.add(t),()=>e.delete(t)},emit(t){for(const n of[...e])try{n(t)}catch(r){queueMicrotask(()=>{throw r})}}}}function Gf(e){const t=[];let n=0;return{push(r){t.length<e?t.push(r):(t[n]=r,n=(n+1)%e)},get size(){return t.length},*[Symbol.iterator](){for(let r=0;r<t.length;r++)yield t[(n+r)%t.length]}}}const Hf=5e3;function zf(e={}){const t=Gf(Math.max(1,e.history??Hf)),n=Math.max(1,e.readerBuffer??1e3),r=new Set;let s=!1;const i=(c,l)=>{if((c.controller.desiredSize??0)<=1){c.dropped+=1;return}c.dropped>0&&(c.controller.enqueue({serviceId:l.serviceId,source:"runtime",text:`${c.dropped} log lines dropped (reader fell behind).`,at:l.at}),c.dropped=0),c.controller.enqueue(l)},o=c=>{t.push(c);for(const l of r)l.wanted(c)&&i(l,c)},a=(c,l,d)=>o({serviceId:c,source:l,text:d,at:Date.now()});return{pipe(c,l){return(async()=>{let d,u="";try{for(d=l.getReader();;){const{value:f,done:p}=await d.read();if(p)break;const h=(u+f).split(/\r?\n/);u=h.pop()??"";for(const g of h)a(c,"output",g)}}catch(f){a(c,"runtime",`Output stopped: ${Ne(f)}`)}finally{u&&a(c,"output",u),d?.releaseLock()}})()},note:(c,l)=>a(c,"runtime",l),recent(c,l){if(l<=0)return[];const d=[];for(const u of t)u.serviceId===c&&(d.push(u.text),d.length>l&&d.shift());return d},stream(c){let l;return new ReadableStream({start(d){l={wanted:u=>c===void 0||u.serviceId===c,controller:d,dropped:0};for(const u of t)l.wanted(u)&&d.enqueue(u);s?d.close():r.add(l)},cancel(){l&&r.delete(l)}},new CountQueuingStrategy({highWaterMark:n}))},close(){s=!0;for(const c of r)c.controller.close();r.clear()}}}function Vf(){let e;return{get pending(){return e!==void 0},schedule(t,n){clearTimeout(e),e=setTimeout(()=>{e=void 0,n()},t)},cancel(){clearTimeout(e),e=void 0}}}const Me=(e,t)=>be(e.wait(),{ms:t,onTimeout:()=>{}});async function Kf(e,t){if(e.checkpoint){const r=Date.now()+t,s=()=>Math.max(0,r-Date.now());await be(e.checkpoint().catch(()=>{}),{ms:s(),onTimeout:()=>{}});const i=await Me(e,s());if(i!==void 0)return i}e.kill("SIGTERM");const n=await Me(e,t);return n!==void 0?n:(e.kill("SIGKILL"),Me(e,t))}function Pi(e,t,n=!1){e?.killApplication(t.applicationId,n?void 0:t.serviceId)}function Yf(e){return e.kill("SIGKILL"),e.output.cancel().catch(()=>{}),e.wait()}async function Qf(e,t){e.controller.abort();let n=e.handle;if(!n&&e.handlePromise&&(n=await be(e.handlePromise.catch(()=>{}),{ms:t,onTimeout:()=>{}}),!n)){e.abandoned=!0;return}if(n)return e.exitCode===void 0&&await Kf(n,t),n}function Jf(e,t){return t===void 0?`Exited with code ${e}.`:new RegExp(`^Exited with code ${e}\\b`).test(t)?t:`Exited with code ${e} before ready: ${t}`}function Xf(e){const{spec:t,logs:n}=e,r=se(t),s=hl(t),i=r.timeoutMs??e.readinessTimeoutMs,o=Pr(),a=Cl(t.id,w=>{e.onStateChange(w),o.emit()}),c=Vf(),l=(w,C,j=!1,V)=>({serviceId:t.id,phase:w,message:C,exitCode:V,willRestart:j});let d,u,f=!1,p=!1,h=0,g=0,$,m,y,b,_=l("stopped","Not started.");function E(){const w={controller:new AbortController};d=w,u=w,f=!1,A(w)}const S=w=>({env:e.env,signal:w.controller.signal,security:e.security,projectId:e.projectId,...e.services?{services:e.services}:{}});function I(w){const C=e.buildDependencies?.();if(!C)return;const j=e.registry.resolve(t);if(!j.ok||!j.provider.prepare)return;const{provider:V}=j;qt(C,{signal:w.controller.signal,timeoutMs:e.dependencyTimeoutMs}).then(async()=>{if(d===w)try{await V.prepare(t,S(w))}catch(W){w.controller.signal.aborted||n.note(t.id,`Building ahead of the start failed (${Ne(W)}); it builds again when it starts.`)}},()=>{})}async function A(w){a.transition("preparing"),I(w);try{await qt(e.dependencies(),{signal:w.controller.signal,timeoutMs:e.dependencyTimeoutMs})}catch(W){const te=W instanceof yt?`Dependency "${W.error.serviceId}" is not available: ${W.error.message}`:`Dependencies not ready: ${Ne(W)}`;return T(w,{phase:"dependency",message:te})}if(d!==w)return;const C=e.registry.resolve(t);if(!C.ok)return T(w,{phase:"declined",message:C.reason});if(m&&await be(m,{ms:e.stopTimeoutMs,onTimeout:()=>{},signal:w.controller.signal,onAbort:()=>{}}),d!==w)return;a.transition("starting");let j;try{w.handlePromise=Promise.resolve(C.provider.start(t,S(w))),j=await w.handlePromise}catch(W){return T(w,{phase:"start",message:Ne(W)})}if(w.handle=j,d!==w){w.abandoned?m=Yf(j):j.output.cancel().catch(()=>{});return}w.drained=n.pipe(t.id,j.output),m=j.wait();const V=j.wait().then(async W=>(w.exitCode=W,y=W,await U(w,W),W));V.then(W=>k(w,W));try{const W=r.kind==="exit-zero"?j.ready().then(()=>M(w,j,V)):j.ready();await be(W,{ms:i,onTimeout:()=>{throw new Error(`Not ready after ${i}ms (${r.kind} readiness).`)},signal:w.controller.signal})}catch(W){if(d!==w)return;const te=Ne(W);if(w.exitCode!==void 0||await Me(j,0)!==void 0){w.readinessReason=te;return}return d!==w?void 0:T(w,{phase:"readiness",message:te})}d===w&&x(w)}async function M(w,C,j){(w.exitCode!==void 0||await Me(C,0)!==void 0)&&await j}function U(w,C){const j=w.drained;if(!j)return Promise.resolve();const V=e.stopTimeoutMs,W=te=>(n.note(t.id,`Output could not be read to its end: ${Ne(te)}`),!0);return w.outputDone??=be(j.then(()=>!0,W),{ms:V,onTimeout:()=>!1}).then(te=>{te||n.note(t.id,`Output did not end within ${V}ms of the exit (code ${C}); later lines may follow.`)})}function x(w){w.readyAt=Date.now(),b=void 0,a.transition("ready"),f=!0,a.transition("running"),w.completed&&R(w)}function k(w,C){if(d===w){if(r.kind==="exit-zero"&&C===0){w.completed=!0,a.state==="running"?R(w):a.state==="starting"&&x(w);return}T(w,{phase:"exit",message:Jf(C,w.readinessReason),exitCode:C,clean:a.state==="running"&&C===0})}}function R(w){d=void 0,w.controller.abort(),n.note(t.id,"Completed."),a.transition("stopped")}function T(w,C){if(d!==w)return;d=void 0,w.controller.abort(),w.handle&&w.exitCode===void 0&&w.handle.kill("SIGKILL"),Pi(e.processes,e.security),w.readyAt!==void 0&&Date.now()-w.readyAt>=e.stableAfterMs&&(h=0);const V=C.phase==="declined"||C.phase==="dependency"?{restart:!1}:Ml(s,r.kind,C.exitCode??1,h,e.restart),W=l(C.phase,C.message,V.restart,C.exitCode);f=!1,_=W,V.restart&&c.schedule(V.delayMs,E),a.transition(C.clean?"stopped":"failed"),C.clean?n.note(t.id,"Exited with code 0."):(b=W,n.note(t.id,`Failed (${C.phase}): ${C.message}`),e.onError(W)),V.restart&&(h+=1,n.note(t.id,`Restarting in ${V.delayMs}ms (${s}, attempt ${h}).`))}async function P(){c.cancel();const w=d;if(d=void 0,f=!1,_=l("stopped","Stopped."),In.has(a.state)){a.transition("stopping");const C=w?await Qf(w,e.stopTimeoutMs):void 0;if(C&&(m=C.wait()),C&&w){const j=w.exitCode??await Me(C,0);j!==void 0&&await U(w,j)}Pi(e.processes,e.security),a.transition("stopped")}else a.state==="failed"?a.transition("stopped"):o.emit()}const q={id:t.id,async start(){const w=g;if($&&await $,w!==g)throw new yt(l("stopped","Stopped before it started."));return!f&&!In.has(a.state)&&!c.pending&&(h=0,E()),qt([q])},stop(){return g+=1,$??=P().finally(()=>$=void 0),$},async restart(){p=!0;try{const w=q.stop(),C=g;if(await w,C!==g)throw new yt(l("stopped","Stopped while restarting."));h=0,E()}finally{p=!1,o.emit()}return qt([q])},readiness:()=>f?"ready":In.has(a.state)||c.pending||p?"pending":"down",failure:()=>_,onChange:w=>o.on(w),outputDrained:()=>u?.exitCode===void 0?Promise.resolve():U(u,u.exitCode),url:()=>d?.handle?.url(),database:()=>d?.handle?.database,snapshot:()=>({id:t.id,type:t.type,runtime:t.runtime,role:an(t),state:a.state,...t.preview===!0?{preview:!0}:{},port:t.port,url:d?.handle?.url(),restarts:h,exitCode:y,error:b})};return q}class Ga extends Error{failures;constructor(t){super(`Services failed to start: ${t.map(n=>`${n.serviceId} (${n.message})`).join("; ")}`),this.failures=t,this.name="ApplicationStartError"}}const Bt={readinessTimeoutMs:12e4,dependencyTimeoutMs:6e5,stopTimeoutMs:5e3,stableAfterMs:1e4},Zf=e=>"resolve"in e;async function Ci(e){const n=(await Promise.allSettled(e.map(([,r])=>r))).flatMap((r,s)=>{if(r.status==="fulfilled")return[];const i=r.reason instanceof yt?r.reason.error:{serviceId:e[s][0],phase:"start",message:Ne(r.reason),willRestart:!1};return i.phase==="stopped"?[]:[i]});if(n.length>0)throw new Ga(n)}function ep(e){const t=e.name!==void 0,n=t?JSON.stringify(e.name):e.services.map(i=>`${i.id}\0${i.root??"/"}`).sort().join(""),r=is("sha256").digest(new TextEncoder().encode(n)),s=Array.from(r.subarray(0,8),i=>i.toString(16).padStart(2,"0")).join("");return`app:${e.projectId}:${t?"named-":""}${s}`}function Tw(e,t){const n=Vo(e),r=Zf(t.providers)?t.providers:Ul(t.providers),s=zf({history:t.logHistory,readerBuffer:t.logReaderBuffer}),i=Pr(),o=Pr(),a=new Map;let c=!1;const l=ep(e),d=e.name!==void 0,u=t.runtime.onWarning?.((k,R)=>{k.applicationId===l&&a.has(k.serviceId)&&s.note(k.serviceId,R)}),f=(k,R)=>{const T=r.resolve(k);return T.ok?T.provider.databaseCredentials?.(k,R):void 0},p=(k,R)=>{const T=r.resolve(k);return T.ok?T.provider.databaseHttpEndpoint?.(k,R):void 0},h=t.processes??t.runtime,g=t.portPolicy??t.runtime.portPolicy,$=t.runtime.listenHttp?.bind(t.runtime),m=t.hostRelay&&$?Df({applicationId:l,services:e.services,relay:t.hostRelay,listen:$}):void 0,y=(k,R)=>{const T=m?.baseUrl(R.id,k);return T?{baseUrl:T}:void 0};let b;try{b=Uf(e,l,$);for(const k of n.startOrder){const R=n.dependenciesOf(k).map(P=>a.get(P)),T=n.buildDependenciesOf(k).map(P=>a.get(P));a.set(k,Xf({spec:e.services.find(P=>P.id===k),env:{...b.environment.get(k),...vl(e,k,{databaseCredentials:f,databaseHttpEndpoint:p,aiEndpoint:y})},registry:r,logs:s,onStateChange:P=>i.emit(P),onError:P=>o.emit(P),dependencies:()=>R,buildDependencies:()=>T,readinessTimeoutMs:t.readinessTimeoutMs??Bt.readinessTimeoutMs,dependencyTimeoutMs:t.dependencyTimeoutMs??Bt.dependencyTimeoutMs,stopTimeoutMs:t.stopTimeoutMs??Bt.stopTimeoutMs,restart:t.restart??{},stableAfterMs:t.stableAfterMs??Bt.stableAfterMs,security:Object.freeze({applicationId:l,serviceId:k}),projectId:e.projectId,services:e.services,processes:h}))}}catch(k){throw u?.(),b?.close(),m?.close(),k}const _=k=>{const R=a.get(k);if(!R)throw new Error(`No service "${k}" in this application.`);return R},E=()=>{if(c)throw new Error("This application runtime was disposed.")};let S,I;const A={},M=()=>{t.runtime.declareServiceRoots?.(l,e.services.map(k=>k.root??"/"),A);for(const k of e.services)k.reads?.length&&t.runtime.declareServiceReads?.(l,k.root??"/",k.reads)},U=()=>{b.open(),m?.open(),S??=g.register(l,e),e.ingress?.routes.length&&(I??=t.runtime.registerIngress?.(l,e))},x=async()=>{const k=S;I?.(),I=void 0;for(const R of n.stopOrder)await _(R).stop();b.close(),m?.close(),!(d&&(!k||k!==S))&&(h.killApplication(l),d&&t.runtime.forgetApplication?.(l),S?.(),S=void 0)};return{projectId:e.projectId,applicationId:l,async start(){E();const k=ql(e.services,r);if(!k.ok){const R=k.declined.map(({serviceId:T,reason:P})=>({serviceId:T,phase:"declined",message:P,willRestart:!1}));throw R.forEach(T=>o.emit(T)),new Ga(R)}U(),M(),await Ci(n.startOrder.map(R=>[R,_(R).start()]))},stop:x,async restart(k){E();const R=_(k);M(),d&&U(),await Ci([[k,R.restart()]])},async dispose(){c||(c=!0,await x(),m?.close(),d||t.runtime.forgetApplication?.(l),t.runtime.forgetServiceRoots?.(l,A),await Promise.all([...a.values()].map(k=>k.outputDrained())),u?.(),s.close())},getService:k=>a.get(k)?.snapshot(),listServices:()=>n.startOrder.map(k=>_(k).snapshot()),diagnostics:()=>Tf(n.startOrder.map(k=>_(k).snapshot()),s),getUrl:k=>a.get(k)?.url(),logs:k=>s.stream(k),onStateChange:k=>i.on(k),onError:k=>o.on(k),database(k){const R=_(k);if(e.services.find(P=>P.id===k)?.type!=="database")throw new Error(`Service "${k}" is not a database.`);const T=async()=>R.database()??Promise.reject(new Error(`Database "${k}" is not running.`));return{export:async()=>(await T()).export(),import:async P=>(await T()).import(P),reset:async()=>(await T()).reset()}}}}function tp(e){return Promise.reject(new Error("Connection vault delivery is not implemented (ticket #6999)."))}async function*xw(e){const t=e.getReader();let n=!1;try{for(;;){const{done:r,value:s}=await t.read();if(r){n=!0;return}yield s}}finally{n||await t.cancel().catch(()=>{}),t.releaseLock()}}function Ow(e,t){return{async*forwardAi(n){if(!t.has(n.resourceId))throw new Error(`AI resource "${n.resourceId}" is not available to this runtime.`);const r=t.get(n.resourceId),s=r&&r.length>0?r:void 0;if(s){if(n.models&&n.models.length>0&&!n.models.every(o=>s.includes(o)))throw new Error(`AI models for "${n.resourceId}" exceed this runtime's allowlist.`);const i=Wa(n.body,s);if(!i.ok)throw new Error(i.message)}yield*e.forwardAi({...n,...s?{models:n.models&&n.models.length>0?n.models:s}:{}})},connectionSecrets:tp}}const np=e=>e>=200&&e<400,rp=(e,t)=>e.listProcesses?.().some(n=>n.ports.includes(t))??!1;function sp(e){return`fetch(${JSON.stringify(e)}).then((r) => { process.exitCode = r.status >= 200 && r.status < 400 ? 0 : 1; return r.body && r.body.cancel(); }, () => { process.exitCode = 1; });`}async function ip(e,t,n,r,s){const i=n.startsWith("/")?n:`/${n}`;if(e.request){const c=await be(e.request(t,{url:i},s?.identity),{ms:r,onTimeout:()=>{}}).catch(()=>{});return c!==void 0&&np(c.status)}const o=e.run("node",["-e",sp(`http://localhost:${t}${i}`)],s&&{identity:s.identity,cwd:s.cwd});o.combinedOutput.cancel().catch(()=>{});const a=await Me(o,r);return a===void 0&&o.kill("SIGKILL"),a===0}async function op(e,t,n,r,s,i){for(;;){if(s.aborted)throw new Error(`Gave up waiting for http://localhost:${t}${n}.`);if(await ip(e,t,n,Math.max(r*4,2e3),i))return;await Ff(r,s)}}const ap={docker:"Docker cannot run in the browser runtime.","docker-compose":"Docker cannot run in the browser runtime.",wrangler:'`wrangler dev` needs workerd (Miniflare), which cannot run in the browser runtime. Give the service "runtime": "workers" to run the Worker without it.',miniflare:"Miniflare needs workerd, which cannot run in the browser runtime.",nuxt:li,nuxi:li},cp={port:!0,http:!0,"exit-zero":!0,started:!0,query:!1},$n=e=>e.replace(/\\/g,"/").split("/").pop()??e,lp=new Set(["bfsh","sh","bash"]),dp=8;function ms(e,t,n=0){const r=t.indexOf("-c");return!(lp.has($n(e))&&r>=0)||n>=dp?[[e,...t]]:Xo(t[r+1]??"").flatMap(([i="",...o])=>ms(i,o,n+1))}function Ha(e){if(e.type!=="application")return{ok:!1,reason:`The node runtime runs application services; "${e.id}" is a ${e.type} service.`};const t=se(e).kind;if(!cp[t])return{ok:!1,reason:`"${t}" readiness is for databases; service "${e.id}" runs on node.`};for(const n of ms(e.command??"",e.args??[]).flat()){const r=ap[$n(n)];if(r)return{ok:!1,reason:r}}return{ok:!0}}function tt(e,t={}){const n=t.probeIntervalMs??250;return{id:"node",accepts:Ha,start(r,s){const i=se(r),o=r.port;if(o!==void 0&&(i.kind==="port"||i.kind==="http")&&rp(e,o))throw new Error(`Port ${o} is already in use by another process.`);let a,c;const l=new Promise(_=>c=_),d=_=>{_.port===o&&(a=_.url,c())},u=[e.onServerListening(d),e.onPortChange(_=>_.type==="open"?d(_):_.port===o&&(a=void 0))],f={identity:s.security,cwd:r.root??"/"};let p;try{p=e.run(r.command,r.args??[],{...f,env:s.env})}catch(_){throw u.forEach(E=>E()),_}const h=new AbortController,g=()=>h.abort();s.signal.addEventListener("abort",g,{once:!0});const $=p.wait().then(_=>(a=void 0,u.forEach(E=>E()),g(),s.signal.removeEventListener("abort",g),_)),m=_=>$.then(E=>{throw new Error(`Exited with code ${E} before ${_}.`)});let y;const b=()=>{switch(i.kind){case"port":return Promise.race([l,m(`opening port ${o}`)]);case"http":return Promise.race([l.then(()=>op(e,o,i.path,n,h.signal,f)),m(`answering ${i.path}`)]);case"exit-zero":return $.then(_=>{if(_!==0)throw new Error(`Exited with code ${_}.`)});case"started":return Promise.resolve();case"query":return Promise.reject(new Error('The node runtime cannot check "query" readiness.'))}};return{output:p.combinedOutput,ready:()=>y??=b(),wait:()=>$,kill:_=>p.kill(_),...t.controls?.(r,p),url:()=>a}}}}const An=196608,up=80877103,fp=80877104,pp=80877102,hp=112,za=new TextEncoder;function Rt(e,...t){const n=t.map(o=>{if(typeof o=="string")return za.encode(`${o}\0`);if(typeof o=="number"){const a=new Uint8Array(4);return new DataView(a.buffer).setInt32(0,o),a}return o}),r=n.reduce((o,a)=>o+a.length,4),s=new Uint8Array(1+r);s[0]=e.charCodeAt(0),new DataView(s.buffer).setInt32(1,r);let i=5;for(const o of n)s.set(o,i),i+=o.length;return s}const Ke=Rt,mp=()=>Rt("R",3);function gp(e,t,n="FATAL"){const r=(s,i)=>za.encode(`${s}${i}\0`);return Rt("E",r("S",n),r("V",n),r("C",e),r("M",t),new Uint8Array([0]))}const $p=e=>Rt("Q",e),yp=()=>Rt("S");class yn extends Error{fields;constructor(t){super(t.M??"database error"),this.fields=t}}const Va=new TextEncoder,gs=new TextDecoder,Zt=e=>{const t=new Uint8Array(2);return new DataView(t.buffer).setInt16(0,e),t},bp=e=>Ke("p",e);function wp(e){const t=Va.encode(`user\0${e.user}\0database\0${e.database}\0application_name\0neon-http\0\0`),n=new Uint8Array(8+t.length),r=new DataView(n.buffer);return r.setInt32(0,n.length),r.setInt32(4,An),n.set(t,8),n}function Ri(e){const t={};for(let n=0;n<e.length&&e[n]!==0;){const r=e.indexOf(0,n+1);t[String.fromCharCode(e[n])]=gs.decode(e.subarray(n+1,r)),n=r+1}return t}function Ka(e,t){const n=e.indexOf(0,t);return[gs.decode(e.subarray(t,n)),n+1]}function vp(e){const t=new DataView(e.buffer,e.byteOffset,e.byteLength),n=[];let r=2;for(let s=0;s<t.getInt16(0);s++){const[i,o]=Ka(e,r);n.push({name:i,tableID:t.getInt32(o),columnID:t.getInt16(o+4),dataTypeID:t.getInt32(o+6),dataTypeSize:t.getInt16(o+10),dataTypeModifier:t.getInt32(o+12),format:"text"}),r=o+18}return n}function _p(e){const t=new DataView(e.buffer,e.byteOffset,e.byteLength),n=[];let r=2;for(let s=0;s<t.getInt16(0);s++){const i=t.getInt32(r);r+=4,n.push(i<0?null:gs.decode(e.subarray(r,r+i))),i>0&&(r+=i)}return n}function kp(e){const t=/^(?:SELECT|INSERT|UPDATE|DELETE|MERGE|FETCH|MOVE|COPY)\b.*?(\d+)$/.exec(e);return t?Number(t[1]):null}function Ii(e){const t=[];let n=[],r=[];for(const{type:s,body:i}of e)if(s==="T")n=vp(i);else if(s==="D")r.push(_p(i));else if(s==="C"){const[o]=Ka(i,0);t.push({command:o.split(" ")[0]??o,rowCount:kp(o),fields:n,rows:r}),n=[],r=[]}return t}function Ep(e){const t=[Zt(0),Zt(e.length)];for(const n of e)if(n==null)t.push(-1);else{const r=Va.encode(typeof n=="object"?JSON.stringify(n):String(n));t.push(r.length,r)}return t.push(Zt(0)),Ke("B","","",...t)}function Sp(e,t){const n=[Ke("P","",e,Zt(0)),Ep(t),Ke("D",new Uint8Array([80]),""),Ke("E","",0),yp()],r=new Uint8Array(n.reduce((i,o)=>i+o.length,0));let s=0;for(const i of n)r.set(i,s),s+=i.length;return r}class $s{channel;login;buffer=new Uint8Array(0);reply=[];pending;closed=!1;constructor(t,n){this.channel=t,this.login=n,t.onData(r=>this.receive(r)),t.onClose(()=>this.fail(new Error("The database connection closed.")))}static async open(t,n){const r=new $s(t,n);try{await r.exchange(wp(n))}catch(s){throw r.close(),s}return r}async simple(t){return Ii(await this.exchange($p(t)))}async execute(t,n=[]){const[r]=Ii(await this.exchange(Sp(t,n)));return r??{command:"",rowCount:null,fields:[],rows:[]}}close(){this.closed||(this.closed=!0,this.channel.send(Ke("X")),this.channel.close())}exchange(t){return this.closed?Promise.reject(new Error("The database connection is closed.")):new Promise((n,r)=>{this.pending={resolve:n,reject:r},this.channel.send(t)})}fail(t){this.closed=!0,this.channel.close();const n=this.pending;this.pending=void 0,n?.reject(t)}receive(t){const n=new Uint8Array(this.buffer.length+t.length);n.set(this.buffer),n.set(t,this.buffer.length);let r=0;for(;n.length-r>=5;){const s=new DataView(n.buffer,n.byteOffset+r+1,4).getInt32(0);if(n.length-r<1+s)break;const i={type:String.fromCharCode(n[r]),body:n.slice(r+5,r+1+s)};r+=1+s,this.handle(i)}this.buffer=n.slice(r)}handle(t){if(t.type==="R"&&new DataView(t.body.buffer,t.body.byteOffset).getInt32(0)===3){this.channel.send(bp(this.login.password));return}if(t.type==="E"){const i=Ri(t.body);if(i.S==="FATAL")return this.fail(new yn(i))}if(this.reply.push(t),t.type!=="Z")return;const n=this.reply;this.reply=[];const r=this.pending;this.pending=void 0;const s=n.find(i=>i.type==="E");s?r?.reject(new yn(Ri(s.body))):r?.resolve(n)}}const Tp=16*1024*1024,xp={ReadUncommitted:"READ UNCOMMITTED",ReadCommitted:"READ COMMITTED",RepeatableRead:"REPEATABLE READ",Serializable:"SERIALIZABLE"},Cr=new TextEncoder,Op=new TextDecoder,Ap="neon-connection-string";function le(e,t){const n=Cr.encode(JSON.stringify(t));return{status:e,headers:{"content-type":"application/json","content-length":String(n.length)},body:new ReadableStream({start(r){r.enqueue(n),r.close()}})}}function Pp(e){if(e instanceof yn){const{M:t,C:n,S:r,D:s,H:i,P:o,s:a,t:c,c:l,d,n:u}=e.fields,f=Object.entries({message:t,code:n,severity:r,detail:s,hint:i,position:o,schema:a,table:c,column:l,dataType:d,constraint:u}).filter(([,p])=>p!==void 0);return{status:400,body:Object.fromEntries(f)}}return{status:400,body:{message:e instanceof Error?e.message:String(e)}}}const Ni=()=>le(401,{message:"Invalid connection string or credentials."});function Cp(e){if(e)try{const t=new URL(e),n=decodeURIComponent(t.pathname.replace(/^\//,""));return!/^postgres(ql)?:$/.test(t.protocol)||!t.username||!n?void 0:{user:decodeURIComponent(t.username),password:decodeURIComponent(t.password),database:n}}catch{return}}const Ye=(e,t)=>{const n=t.toLowerCase();for(const[r,s]of Object.entries(e.headers))if(r.toLowerCase()===n)return s};function Di(e,t){const n=t?e.rows:e.rows.map(r=>Object.fromEntries(e.fields.map((s,i)=>[s.name,r[i]])));return{command:e.command,rowCount:e.rowCount,rows:n,rowAsArray:t,fields:e.fields}}function Rp(e){const t=r=>typeof r=="object"&&r!==null&&typeof r.query=="string"&&(r.params===void 0||Array.isArray(r.params));if(t(e))return{statements:[e],batch:!1};const n=e?.queries;if(Array.isArray(n)&&n.every(t))return{statements:n,batch:!0}}function Ip(e){const t=Ye(e,"Neon-Batch-Isolation-Level");let n="BEGIN";if(t!==void 0){const r=xp[t];if(!r)return;n+=` ISOLATION LEVEL ${r}`}return Ye(e,"Neon-Batch-Read-Only")==="true"&&(n+=" READ ONLY"),Ye(e,"Neon-Batch-Deferrable")==="true"&&(n+=" DEFERRABLE"),n}function Np(e,t){const n=e.body??new Uint8Array;if(n.length>t)return"too-large";try{return JSON.parse(Op.decode(n))}catch{return"invalid"}}function Dp(e){const t=e.maxRequestBytes??Tp;return{http:async s=>{const i=s.url.split("?")[0];if(i!=="/sql")return le(404,{message:`No such endpoint: ${i}.`});if(s.method!=="POST")return le(405,{message:"Use POST."});const o=Cp(Ye(s,Ap));if(!o)return Ni();const a=Np(s,t);if(a==="too-large")return le(413,{message:"The request is too large."});const c=a==="invalid"?void 0:Rp(a);if(!c)return le(400,{message:'Expected {"query", "params"} or {"queries": [...]}.'});const l=c.batch?Ip(s):void 0;if(c.batch&&!l)return le(400,{message:"Unknown Neon-Batch-Isolation-Level."});const d=Ye(s,"Neon-Array-Mode")==="true";let u;try{u=await $s.open(e.connect(),o)}catch(f){return f instanceof yn?Ni():le(503,{message:"The database is not available."})}try{if(!c.batch)return le(200,Di(await u.execute(c.statements[0].query,c.statements[0].params),d));await u.simple(l);try{const f=[];for(const p of c.statements)f.push(await u.execute(p.query,p.params));return await u.simple("COMMIT"),le(200,{results:f.map(p=>Di(p,d))})}catch(f){throw await u.simple("ROLLBACK").catch(()=>{}),f}}catch(f){const{status:p,body:h}=Pp(f);return le(p,h)}finally{u.close()}},upgrade:(s,i)=>{const o=Ye(s,"Sec-WebSocket-Key");if(s.url.split("?")[0]!=="/v2"||!o)return i.send(Cr.encode(`HTTP/1.1 404 Not Found\r
Content-Length: 0\r
Connection: close\r
\r
`)),i.close();i.send(Cr.encode(`HTTP/1.1 101 Switching Protocols\r
Upgrade: websocket\r
Connection: Upgrade\r
Sec-WebSocket-Accept: ${Eu(o)}\r
\r
`));const a=e.connect(),c=new Tu;let l=!0;const d=(u=1e3)=>{l&&(l=!1,i.send(Wn(ke.close,Su(u))),i.close(),a.close())};a.onData(u=>l&&i.send(Wn(ke.binary,u))),a.onClose(()=>d()),i.onClose(()=>{l=!1,a.close()}),i.onData(u=>{for(const f of c.push(u))if(f.opcode===ke.binary||f.opcode===ke.continuation)a.send(f.payload);else if(f.opcode===ke.ping)i.send(Wn(ke.pong,f.payload));else{if(f.opcode===ke.close)return d();if(f.opcode===ke.text)return d(1003)}})}}}const jp=e=>{globalThis.crypto.getRandomValues(e)},ji=(e,t)=>{const n=new Uint8Array(t);return e(n),Lp(n)},Lp=e=>[...e].map(t=>t.toString(16).padStart(2,"0")).join("");function Mp(e,t){let n=e.length^t.length;for(let r=0;r<Math.max(e.length,t.length);r++)n|=(e.charCodeAt(r)|0)^(t.charCodeAt(r)|0);return n===0}const Yn=e=>`${e.port??""}/${e.id}`;class Up{random;logins=new Map;constructor(t=jp){this.random=t}issue(t,n){if(!Zr(n,t))return;const r=Yn(t);let s=this.logins.get(r);s||this.logins.set(r,s=new Map);let i=s.get(n.id);return i||(i={user:`${n.id.toLowerCase().replace(/[^a-z0-9]/g,"_")}_${ji(this.random,4)}`,password:ji(this.random,24),clientServiceId:n.id},s.set(n.id,i)),{user:i.user,password:i.password}}issuedTo(t,n){return this.logins.get(Yn(t))?.has(n)??!1}verify(t,n,r){for(const s of this.logins.get(Yn(t))?.values()??[])if(s.user===n)return Mp(r,s.password)?s.clientServiceId:void 0}}const Li=e=>!Dl(e.applicationId);function qp(e,t){const n=Wo(t,t.database);return({caller:r,user:s,database:i})=>!r||!Li(r)&&!e.issuedTo(t,r.serviceId)?Ie("db.service_not_allowed"):{allow:!0,verify(o){const a=e.verify(t,s,o);return a===void 0?Ie("db.auth_failed"):!Li(r)&&a!==r.serviceId?Ie("db.service_not_allowed"):i===n?Qt:Ie("db.not_owner")}}}const Bp=1e4,Fp=1073741823,Wp=new TextDecoder;class Gp{started=!1;chunks=[];buffered=0;broken=!1;push(t){if(this.broken)return[];t.length&&(this.chunks.push(t),this.buffered+=t.length);const n=[];for(;;){const r=this.started?5:4;if(this.buffered<r)break;const s=this.peek(r),i=new DataView(s.buffer,s.byteOffset).getInt32(r-4),o=this.started?Fp:Bp;if(i<4||i>o){this.broken=!0,this.chunks=[],this.buffered=0,n.push({kind:"error",message:i<4?`Invalid message length ${i}.`:`${this.started?"Message":"Start-up packet"} of ${i} bytes exceeds the limit.`});break}const a=i+r-4;if(this.buffered<a)break;const c=this.take(a);if(this.started)n.push({kind:"message",type:c[0],bytes:c});else{const l=Hp(c);n.push(l),l.code===An&&(this.started=!0)}}return n}drain(){return this.take(this.buffered)}peek(t){const n=this.chunks[0];return n.length>=t?n.subarray(0,t):this.copy(t,!1)}take(t){return this.buffered-=t,this.copy(t,!0)}copy(t,n){const r=new Uint8Array(t);let s=0,i=0;for(;s<t;){const o=this.chunks[i],a=Math.min(o.length,t-s);r.set(o.subarray(0,a),s),s+=a,n?a===o.length?this.chunks.shift():this.chunks[0]=o.subarray(a):i++}return r}}function Hp(e){const t=new DataView(e.buffer,e.byteOffset).getInt32(4),n={};if(t===An){const r=Wp.decode(e.subarray(8)).split("\0");for(let s=0;s+1<r.length&&r[s];s+=2)n[r[s]]=r[s+1]}return{kind:"startup",code:t,params:n,bytes:e}}const zp=new Uint8Array([78]),Vp=new TextDecoder;function Kp(e,t){switch(e){case"db.auth_failed":return["28P01",`password authentication failed for user "${t.user}"`];case"db.not_owner":return["3D000",`database "${t.database}" does not exist`];default:return["28000",`no access for user "${t.user}" to database "${t.database}": this service may not connect to it`]}}function Yp(e){const t=new Uint8Array(e.reduce((r,s)=>r+s.length,0));let n=0;for(const r of e)t.set(r,n),n+=r.length;return t}function Qp(e){const{socket:t}=e,n=new Gp;let r,s,i,o=!1;t.manualFlowControl();const a=()=>{o=!0,p(),h()},c=(g,$)=>{a(),t.send(gp(g,$)),t.close()},l=g=>{e.refused?.(g,r),c(...Kp(g,r))};let d;const u=g=>{const $=g.find(m=>m.kind==="error");if($?.kind==="error")return c("08P01",$.message);d=[s,...g.map(m=>m.kind==="message"?m.bytes:new Uint8Array),n.drain()],queueMicrotask(()=>{o||(a(),e.accepted(Yp(d)))})},f=g=>{if(o)return;if(d)return void d.push(g);const $=n.push(g);for(let m=0;m<$.length;m++){const y=$[m];if(y.kind==="error")return c("08P01",y.message);if(y.kind==="startup"){if(y.code===up||y.code===fp){t.consumed(y.bytes.length),t.send(zp);continue}if(y.code===pp)return a(),t.close();if(y.code!==An)return c("08P01",`Unsupported frontend protocol ${y.code>>>16}.${y.code&65535}.`);const S=y.params.user??"";r={caller:e.caller,user:S,database:y.params.database||S,applicationName:y.params.application_name},s=y.bytes;const I=e.authenticate(r);if(!I.allow)return l(I.reason);if(!I.verify)return u($.slice(m+1));i=I.verify,t.send(mp());continue}if(!i||y.type!==hp)return c("08P01","Expected a password message during authentication.");t.consumed(y.bytes.length);const b=y.bytes.subarray(5),_=b.indexOf(0),E=i(Vp.decode(_<0?b:b.subarray(0,_)));return E.allow?u($.slice(m+1)):l(E.reason)}},p=t.onData(f),h=t.onClose(a);return{cancel:()=>!o&&c("57P01","terminating connection due to administrator command")}}const Jp="the browser ended the Worker without a message, stack or location (it may have run out of memory, or its script failed to load)";function Xp(e){const t=(e?.message??"").trim(),n=e?.error,r=n instanceof Error?n.stack??"":typeof n=="string"?n:"",s=n instanceof Error?`${n.name}: ${n.message}`:"",i=e?.filename?`${e.filename}${e.lineno?`:${e.lineno}${e.colno?`:${e.colno}`:""}`:""}`:"",o=[];t?o.push(t):s&&o.push(s);const a=r.split(`
`).filter((c,l)=>!(l===0&&(c===s||t.endsWith(c)))).join(`
`).replace(/^\n+|\s+$/g,"");return a&&o.push(a),i&&!a.includes(i)&&o.push(`at ${i}`),o.length>0?o.join(`
`):Jp}class Rr{kind;post;ends=new Map;constructor(t,n){this.kind=t,this.post=n}owns(t){return t.type===`${this.kind}-data`||t.type===`${this.kind}-ack`||t.type===`${this.kind}-close`}get size(){return this.ends.size}add(t,n){const{kind:r}=this;this.ends.set(t,n),n.manualFlowControl(),n.onData(s=>this.post({type:`${r}-data`,connId:t,data:s})),n.onConsumed(s=>this.post({type:`${r}-ack`,connId:t,bytes:s})),n.onClose(()=>{this.ends.delete(t)&&this.post({type:`${r}-close`,connId:t})})}receive(t){const n=this.ends.get(t.connId);t.type===`${this.kind}-data`?n?.send(t.data):t.type===`${this.kind}-ack`?n?.consumed(t.bytes):this.hangUp(t.connId)}hangUp(t){const n=this.ends.get(t);this.ends.delete(t),n?.close()}closeAll(t=!1){const n=[...this.ends.keys()];for(const r of n)this.hangUp(r),t&&this.post({type:`${this.kind}-close`,connId:r})}}function Zp(e){const t=new Set;return e.onmessage=n=>{for(const r of t)r(n.data)},{post:n=>e.postMessage(n),onMessage:n=>{t.add(n)},close:()=>e.terminate()}}function eh(e){const t=new Set,n=new Map,r=new Map;let s=1,i=1,o;return e.onMessage(a=>{switch(a.type){case"db-ready":case"db-failed":o=a;for(const c of t)c.emit(a);return;case"db-log":case"db-reset":for(const c of t)c.emit(a);return;case"db-result":{const c=r.get(a.callId);return r.delete(a.callId),c?.link.emit({...a,callId:c.id})}default:{const c=n.get(a.connId);return c?(a.type==="db-conn-close"&&(n.delete(a.connId),c.link.connections.delete(c.id)),c.link.emit({...a,connId:c.id})):void 0}}}),{subLink(){const a=new Set,c={emit:d=>a.forEach(u=>u(d)),connections:new Map};t.add(c);let l=!1;return{post(d){if(l||d.type==="database-open")return;if(d.type==="db-call"){const f=i++;return r.set(f,{link:c,id:d.callId}),e.post({...d,callId:f})}let u=c.connections.get(d.connId);d.type==="db-conn-open"&&(u=s++,c.connections.set(d.connId,u),n.set(u,{link:c,id:d.connId})),u!==void 0&&(d.type==="db-conn-close"&&(c.connections.delete(d.connId),n.delete(u)),e.post({...d,connId:u}))},onMessage(d){a.add(d),o&&queueMicrotask(()=>d(o))},close(){if(!l){l=!0,t.delete(c);for(const d of c.connections.values())n.delete(d),e.post({type:"db-conn-close",connId:d});c.connections.clear();for(const[d,u]of r)u.link===c&&r.delete(d)}}}}}}const Ya=e=>`bfwc-database:${e}`,Qa=()=>globalThis.crypto?.randomUUID?.()??`${Date.now()}-${Math.random()}`;function th(e,t,n){const r=new e(Ya(t)),s=new Set,i=d=>s.forEach(u=>u(d));let o,a=[],c=!1;const l=d=>r.postMessage(d);return r.onmessage=d=>{const u=d.data;if(u.from!==n)if(u.kind==="owner"){if(o===u.from)return;o!==void 0&&i({type:"db-reset"}),o=u.from,l({kind:"hello",from:n});const f=a;a=[];for(const p of f)l({kind:"to-owner",from:n,to:o,message:p})}else u.kind==="owner-gone"&&u.from===o?(o=void 0,i({type:"db-reset"})):u.kind==="to-tab"&&u.to===n&&u.from===o&&i(u.message)},l({kind:"hello",from:n}),{post(d){c||(o===void 0?a.push(d):l({kind:"to-owner",from:n,to:o,message:d}))},onMessage:d=>{s.add(d)},close(){c||(c=!0,o!==void 0&&l({kind:"bye",from:n,to:o}),r.close())}}}function nh(e,t,n,r){const s=new e(Ya(t)),i=new Map,o=c=>s.postMessage(c),a=c=>{let l=i.get(c);return l||(l=r.subLink(),l.onMessage(d=>o({kind:"to-tab",from:n,to:c,message:d})),i.set(c,l)),l};return s.onmessage=c=>{const l=c.data;l.from!==n&&(l.kind==="hello"?(o({kind:"owner",from:n}),a(l.from)):l.kind==="to-owner"&&l.to===n?a(l.from).post(l.message):l.kind==="bye"&&l.to===n&&(i.get(l.from)?.close(),i.delete(l.from)))},o({kind:"owner",from:n}),{close(){for(const c of i.values())c.close();i.clear(),o({kind:"owner-gone",from:n}),s.close()}}}const bn=new WeakMap;function rh(e,t){return bn.get(e)?.has(t)??!1}function sh(e,t){let n=bn.get(e);n||(n=new Set,bn.set(e,n)),n.add(t)}function Mi(e,t){bn.get(e)?.delete(t)}function Qn(e,t,n,r){return new Promise(s=>{if(rh(e,t)){s(void 0);return}let i;try{i=n===void 0?e.open(t):e.open(t,n)}catch{s(void 0);return}let o=!1;i.onupgradeneeded=()=>{const a=i.result;a.objectStoreNames.contains(r)||a.createObjectStore(r)},i.onsuccess=()=>{const a=i.result;if(o){a.close(),Mi(e,t);return}a.onversionchange=()=>a.close(),s(a)},i.onerror=()=>{o&&Mi(e,t),s(void 0)},i.onblocked=()=>{o||sh(e,t),o=!0,s(void 0)}})}function ih(e,t,n){let r=!1;const s=()=>{r||(r=!0,e.close(),n?.())};return e.onversionchange=s,e.onclose=s,{run(i,o){return new Promise((a,c)=>{let l,d;try{l=e.transaction(t,i)}catch(f){c(f);return}const u=()=>l.error??d?.error??new Error(`IndexedDB transaction on ${t} failed`);l.oncomplete=()=>a(d.result),l.onabort=()=>c(u()),l.onerror=()=>c(u());try{d=o(l.objectStore(t))}catch(f){try{l.abort()}catch{}c(f)}})},close:s}}async function oh(e,t,n){if(!e)return;let r=await Qn(e,t.dbName,t.version,t.storeName);if(!(!r&&(r=await Qn(e,t.dbName,void 0,t.storeName),!r))){if(!r.objectStoreNames.contains(t.storeName)){const s=r.version+1;if(r.close(),r=await Qn(e,t.dbName,s,t.storeName),!r||!r.objectStoreNames.contains(t.storeName))return}return ih(r,t.storeName,n)}}function Ja(e,t){let n;return()=>{if(n)return n;const r=oh(e,t,()=>{n===r&&(n=void 0)});return n=r,r.then(s=>{!s&&n===r&&(n=void 0)}),r}}class ah extends Error{database;constructor(t){super(`"${t}" is persistent, and persistent databases and runtimes need the Web Locks API (navigator.locks) to keep one tab in charge of them. This browser lacks it; set persistent: false on this resource, or capabilities.state.durability: "ephemeral" for the whole environment.`),this.database=t,this.name="DatabaseCoordinationError"}}const ch="bfwc-",Ui=(e,t=ch)=>`${t}${e}`,lh={dbName:"bfwc-runtime-leases",storeName:"leases",version:1},qi={kind:"owned-elsewhere"};function dh(e=globalThis.indexedDB){const t=Ja(e,lh);return{async advance(n,r){const s=await t();if(!s)throw new Error(`The fencing token of "${n}" cannot be kept: IndexedDB is unavailable or blocked.`);const i=await s.run("readonly",a=>a.get(n)),o={formatVersion:1,runtimeId:n,fencingToken:(i?.fencingToken??0)+1,holder:r,updatedAt:Date.now()};return await s.run("readwrite",a=>a.put(o,n)),o}}}let uh;const fh=()=>uh??=dh();async function ph(e,t,n=fh()){if(!e)throw new ah(t);const r=Qa(),s=new AbortController;let i=qi,o,a=!1,c;const l=async p=>{if(!p||a)return!1;const{fencingToken:h}=await n.advance(t,r);return a?!1:(i={kind:"owner",fencingToken:h},!0)},d=()=>new Promise(p=>o=p);let u=Promise.resolve();return await new Promise((p,h)=>{u=e.request(Ui(t),{ifAvailable:!0},async g=>{const $=await l(g);p($),$&&await d()}),u.catch(h)})||(u=e.request(Ui(t),{signal:s.signal},async p=>{await l(p)&&(queueMicrotask(()=>c?.()),await d())}).catch(p=>{s.signal.aborted||console.error(`[bfwc] Could not take the lease on "${t}":`,p)})),{get state(){return i},onOwner(p){c=p},release(){return a=!0,i=qi,s.abort(),o?.(),u.then(()=>{})},assertFence:p=>i.kind==="owner"&&i.fencingToken===p}}async function hh(e,t){const n=await ph(e,`database:${t}`);return{get owner(){return n.state.kind==="owner"},onOwner:r=>n.onOwner(r),release:()=>n.release()}}const mh=()=>globalThis.navigator?.locks;async function gh(e){const t=e.dataDir.startsWith("idb://"),n=e.dataDir.slice(6),r=e.BroadcastChannel??globalThis.BroadcastChannel,s=t?await hh(e.locks??mh(),n):void 0,i=Qa();let o,a,c,l="follower";const d=new Rr("db-conn",T=>o?.post(T)),u=new Map;let f=1,p=1,h=!1,g;const $=new Promise(T=>g=T);let m;const y=new Promise((T,P)=>m={resolve:T,reject:P});y.catch(()=>{});const b=new Set,_=(T,P)=>{if(h)return T.close();const q=Qp({socket:T,caller:P,authenticate:e.authenticate,refused:(w,C)=>{b.delete(q);try{e.onRefused?.(w,P,{database:C?.database,claimedApplicationName:C?.applicationName})}catch{}},accepted:w=>{if(b.delete(q),h)return T.close();const C=f++;d.add(C,T),o?.post({type:"db-conn-open",connId:C}),o?.post({type:"db-conn-data",connId:C,data:w})}});b.add(q),T.onClose(()=>b.delete(q))},E=()=>{for(const T of[...b])T.cancel();b.clear()},S=T=>{const[P,q]=un();return _(q,T),P};let I;try{I=e.listen(e.port,_,e.owner,e.web?.(S))}catch(T){throw s?.release(),T}const A=T=>{d.closeAll();for(const P of u.values())P.reject(new Error(T));u.clear()},M=T=>{switch(T.type){case"db-ready":return m.resolve();case"db-failed":return e.log?.(`PGlite failed to start: ${T.message}`),m.reject(new Error(T.message)),l==="owner"?void k(1,T.message):void 0;case"db-log":return e.log?.(T.text);case"db-reset":return e.log?.("The tab that owned the database closed it; reconnecting through the next owner."),A("The database moved to another tab.");case"db-result":{const P=u.get(T.callId);return u.delete(T.callId),T.ok?P?.resolve(T.value):P?.reject(new Error(T.message))}default:return d.receive(T)}},U=T=>{o?.close(),A("The database moved to another tab."),o=T,T.onMessage(P=>o===T&&M(P))},x=()=>{if(h)return;l="owner",a=e.createWorker(),a.onerror=q=>{e.log?.(`The database Worker failed: ${Xp(q)}`),k(1,"The database Worker failed.")};const T=Zp(a),P=eh(T);U(P.subLink()),T.post({type:"database-open",dataDir:e.dataDir,relaxedDurability:e.relaxedDurability,pgliteUrl:e.pgliteUrl,extensions:e.extensions,idleInTransactionTimeoutMs:e.idleInTransactionTimeoutMs}),t&&r&&(c=nh(r,n,i,P))},k=async(T,P)=>{h||(h=!0,I.close(),E(),A(P),m.reject(new Error(P)),c?.close(),o?.close(),a?.terminate(),await s?.release(),g(T))},R=T=>{if(h)return Promise.reject(new Error("The database is closed."));const P=p++;return new Promise((q,w)=>{u.set(P,{resolve:q,reject:w}),o?.post({type:"db-call",callId:P,operation:T})})};return!s||s.owner?x():(r&&U(th(r,n,i)),s.onOwner(x)),{port:I.port,get role(){return l},booted:y,closed:$,connect:S,query:T=>R({op:"query",sql:T}),export:()=>R({op:"export"}),import:async T=>{await R({op:"import",data:T})},reset:async()=>{await R({op:"reset"})},async close(){if(!h){if(I.close(),d.closeAll(!0),E(),l==="owner"){let T;const P=R({op:"close"}).then(()=>!0,()=>!0),q=new Promise(C=>T=setTimeout(()=>C(!1),e.closeTimeoutMs??5e3)),w=await Promise.race([P,q]);if(clearTimeout(T),!w)return k(137,"The database did not close in time.")}await k(0,"The database is closed.")}},terminate:()=>{k(137,"The database was terminated.")}}}const $h=new Set(["postgres","postgresql"]),yh=new Set(["query","port"]);function Jn(e){const t=r=>({ok:!1,reason:r});if(e.type!=="database"||!e.database)return t(`The pglite runtime runs database services; "${e.id}" is a ${e.type} service.`);if(!$h.has(e.database.engine.toLowerCase()))return t(`PGlite is Postgres; database "${e.id}" uses ${e.database.engine}.`);if(e.database.provider!=="pglite")return t(`Database "${e.id}" asks for provider "${e.database.provider}", not pglite.`);if(e.port===void 0)return t(`Database "${e.id}" needs a port for its connections.`);const n=se(e).kind;return yh.has(n)?{ok:!0}:t(`A database is ready on "query" (or "port"), not "${n}".`)}function bh(e,t){const n=encodeURIComponent(e);return`idb://bfwc-${n.length}-${n}-${encodeURIComponent(t)}`}function wh(){let e,t=!0;return{stream:new ReadableStream({start:r=>{e=r},cancel:()=>{t=!1}}),write:r=>t&&e.enqueue(`${r}
`),close:()=>{t&&e.close(),t=!1}}}function Aw(e,t={}){const n=new Up(t.random);return{id:"pglite",accepts:Jn,databaseCredentials:(r,s)=>Jn(r).ok?n.issue(r,s):void 0,databaseHttpEndpoint:(r,s)=>e.listenService&&Jn(r).ok&&n.issuedTo(r,s.id)?{url:`http://localhost:${r.port}/sql`}:void 0,async start(r,s){const i=s.env.BUILDERFORCE_PROJECT_ID??"project",o=wh(),a=e.security?.();let c;try{c=await gh({createWorker:()=>e.createDatabaseWorker(),listen:(f,p,h,g)=>g&&e.listenService&&h?e.listenService(f,{connection:p,...g},h):e.listenTcp(f,p,h),web:f=>Dp({connect:()=>f(Nl)}),owner:s.security,authenticate:qp(n,r),onRefused:(f,p,h)=>{o.write(`Refused a connection (${f}).`),a?.report(f,p,h)},port:r.port,dataDir:r.database.persistent?bh(i,r.id):"memory://",relaxedDurability:t.relaxedDurability,pgliteUrl:t.pgliteUrl,extensions:r.database.extensions,idleInTransactionTimeoutMs:t.idleInTransactionTimeoutMs,closeTimeoutMs:t.closeTimeoutMs,locks:t.locks,BroadcastChannel:t.BroadcastChannel,log:f=>o.write(f)})}catch(f){throw o.close(),f}c.role==="follower"&&o.write("The database is open in another tab; connecting through it.");let l;const d=c.closed.then(f=>(o.close(),l??f));let u;return{output:o.stream,ready:()=>u??=Promise.race([c.booted.then(async()=>{se(r).kind==="query"&&await c.query("SELECT 1")}),d.then(f=>{throw new Error(`The database closed (code ${f}) before it was ready.`)})]),wait:()=>d,kill(f="SIGTERM"){l??=ya(f),f==="SIGKILL"?c.terminate():c.close()},url:()=>{},database:{export:()=>c.export(),import:f=>c.import(f),reset:()=>c.reset()}}}}}function vh(e,t,n){const r=n.Worker;let s;r&&(n.Worker=class extends r{constructor(...i){super(...i),s=this}});try{return{started:e.initialize(t),worker:s}}finally{r&&(n.Worker=r)}}function _h(e,t,n=globalThis){let r;const s=()=>{if(r)return r;const i=(async()=>{const{started:o,worker:a}=vh(e,t,n);let c;const l=new Promise((d,u)=>{c=u});return l.catch(()=>{}),a?.addEventListener("error",d=>{d.preventDefault?.(),r===i&&(r=void 0),Promise.resolve().then(()=>e.stop()).catch(()=>{}),c(new eu(`esbuild-wasm crashed: ${(d.message??"").replace(/^Uncaught /,"")||"its Worker failed"}`))}),await o,{crashed:l}})();return r=i,i.catch(()=>{r===i&&(r=void 0)}),i};return{ready:async()=>{await s()},guard:i=>async(...o)=>{const{crashed:a}=await s();return Promise.race([i(...o),a])}}}let Xn;function kh(e={}){return Xn??=(async()=>{const t=await import("./browser-CTN0_tMi.js").then(function(s){return s.b}),n=e.wasmURL??`https://cdn.jsdelivr.net/npm/esbuild-wasm@${t.version}/esbuild.wasm`,r=_h(t,{wasmURL:n,worker:!0});return await r.ready(),{...t,build:r.guard(s=>t.build(s)),transform:r.guard((s,i)=>t.transform(s,i))}})().catch(t=>{throw Xn=void 0,t}),Xn}async function Eh(e={}){return nu(await kh(e))}function Sh(e){const t=e.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,n=>n.startsWith('"')?n:"");return JSON.parse(t.replace(/,(\s*[}\]])/g,"$1"))}const Th=["tsconfig.json","jsconfig.json"];function xh(e,t){const n=e.startsWith("/"),r=e.split("/").filter(Boolean);for(const s of t.replace(/\\/g,"/").split("/"))if(!(s===""||s===".")){if(s!=="..")r.push(s);else if(r.length>0)r.pop();else if(!n)return null}return n?`/${r.join("/")}`:r.join("/")}function Oh(e,t){for(const n of Th){const r=xh(e,n);if(r!==null&&t(r))return r}}new TextEncoder;const Ah=String.raw`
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
`,Ph=String.raw`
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
`,Ch=String.raw`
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
`,Rh=String.raw`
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
`,Ih=String.raw`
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
`,Nh=String.raw`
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
`,ys="/.bfwc/shims",Xa=[{specifier:"cloudflare:workers",file:"cloudflare-workers.js",source:Ph},{specifier:"@cloudflare/containers",file:"containers.js",source:Ch},{specifier:"bfwc:server",file:"server.js",source:Rh},{specifier:"bfwc:bindings",file:"bindings.js",source:Ah},{specifier:"bfwc:store",file:"store.js",source:Ih},{specifier:"bfwc:websocket",file:"websocket.js",source:Nh}],Dh=Object.fromEntries(Xa.map(e=>[e.specifier,`${ys}/${e.file}`])),jh=Object.fromEntries(Xa.map(e=>[`${ys}/${e.file}`,e.source])),Lh=3,Mh=64,Uh=1e3,qh=500,Bh="/.bfwc/workers/unparseable-modules.json",Bi=/\.[cm]?js$/,Fh=new Set(["(","[","{"]),Wh=new Set([")","]","}"]);function Gh(e){const t=[0];let n=0;for(let r=0;r<e.length;r++){const s=e[r];if(s==='"'||s==="'"||s==="`")for(r++;r<e.length&&e[r]!==s;r++)e[r]==="\\"&&r++;else if(s==="/"&&e[r+1]==="/"){if(r=e.indexOf(`
`,r),r<0)break}else if(s==="/"&&e[r+1]==="*"){if(r=e.indexOf("*/",r+2),r<0)break;r++}else if(Fh.has(s))t.push(0);else if(Wh.has(s))t.length>1&&t.pop();else if(s===";")t[t.length-1]=0;else if(s===","){if(++t[t.length-1]>=Uh)return!0}else if(s==="e"&&e.startsWith("else",r)&&++n>=qh)return!0}return!1}const Fi=e=>`${e.length}-${pa(e,16)}`;function Hh(e,t=Bh){let n={};try{const r=JSON.parse(e.readText(t)??"{}");r.verdicts&&typeof r.verdicts=="object"&&(n=r.verdicts)}catch{}return{get:r=>n[Fi(r)],set(r,s){n[Fi(r)]=s,e.mkdir(z(t)),e.writeFile(t,JSON.stringify({verdicts:n}))}}}async function zh(e,t,n){const{fs:r,bundler:s}=e,i=e.verdicts??Hh(r),o=new Set,a=new Map,c=new Map,l=$=>(o.has($)||(o.add($),e.onWarning?.(`${$} is too deeply nested for the in-browser bundler; it is loaded unbundled`)),{external:e.inProcess?.($)??$});let d=Promise.resolve(),u=0;function f($,m){const y=async()=>{try{return await s.transformer.transform(m,{loader:"js",sourcefile:$,define:{},jsx:{runtime:"automatic",importSource:"react"}}),!1}catch(_){return gi(_)}},b=d.then(async()=>{const _=await y()&&await y();return i.set(m,_),_&&u++,_});return d=b,b}function p($){const m=a.get($);if(m!==void 0)return m;const y=Bi.test($)?r.readText($):void 0;let b=!1;return y!==void 0&&s.transformer&&(b=i.get(y)??(Gh(y)?f($,y).then(_=>(a.set($,_),_)):!1)),a.set($,b),b}const h={resolve($,m,y){const b=E=>{if(!E||"external"in E||E.query)return E;const S=p(E.path);return typeof S=="boolean"?S?l(E.path):E:S.then(I=>I?l(E.path):E)},_=t.resolve($,m,y);return _ instanceof Promise?_.then(b):b(_)},async load($,m){const y=await t.load($,m);return Bi.test($)&&r.isFile($)&&c.set($,y.contents.length),y}};for(let $=0;;){const m=u;c.clear();try{return await n(h)}catch(y){if(!gi(y))throw y;if(await d,u>m)continue;$++;const b=s.transformer?await g():void 0;if(!b)throw new Error(`${y.message}. No module that could be loaded unbundled caused it${o.size>0?` (already left out: ${[...o].join(", ")})`:""}.`,{cause:y});if($>=Lh)throw new Error(`${y.message}. The bundler crashed ${$} times; the last module it could not take was ${b} (left out from the next start on).`,{cause:y})}}async function g(){const $=[...c].filter(([m])=>a.get(m)!==!0&&!o.has(m)).sort((m,y)=>y[1]-m[1]).slice(0,Mh);for(const[m]of $){const y=r.readText(m);if(y===void 0||i.get(y)===!1)continue;const b=await f(m,y);if(a.set(m,b),b)return m}}}const Vh=["workerd","worker","browser",...Jd.filter(e=>e!=="node")],Wi=[".ts",".tsx",".mts",".js",".mjs",".cjs",".json"],Kh={".ts":"ts",".mts":"ts",".tsx":"tsx",".js":"js",".mjs":"js",".cjs":"js",".json":"json",".txt":"text",".html":"text",".sql":"text"},Gi=new Set(["assert","async_hooks","buffer","crypto","events","fs","http","https","net","os","path","perf_hooks","process","querystring","stream","string_decoder","timers","tls","url","util","zlib"]);function Yh(e,t){const n=t?e.readText(t):void 0;if(!t||!n)return[];const r=Sh(n).compilerOptions??{},s=Object.fromEntries(Object.entries(r.paths??{}).map(([i,o])=>[i,Array.isArray(o)?o.filter(a=>!(typeof a=="string"&&/\.d\.[cm]?ts$/.test(a))):o]));return nl(s,B(z(t),r.baseUrl??"."))}function Hi(e,t){if(e.isFile(t))return t;for(const r of Wi)if(e.isFile(t+r))return t+r;const n=/\.[cm]?js$/.exec(t);if(n){for(const r of[".ts",".tsx",".mts"])if(e.isFile(t.slice(0,n.index)+r))return t.slice(0,n.index)+r}for(const r of Wi)if(e.isFile(`${t}/index${r}`))return`${t}/index${r}`}function Qh(e,t,n,r){const s=Yh(e,t),i=t?z(t):void 0,o=(c,l)=>l===c||l.startsWith(c==="/"?"/":`${c}/`);return{resolve:(c,l)=>{if(c in n)return{path:c};const d=Dh[c];if(d)return{path:d};if(c.startsWith("node:")||Gi.has(c))return{external:c.startsWith("node:")?c:`node:${c}`};if(c.startsWith("cloudflare:"))return;const u=l?z(l):"/";if(c.startsWith(".")||c.startsWith("/")){const p=Hi(e,B(u,c));return p?{path:p}:void 0}for(const p of s)for(const h of rl(p,c)){const g=Hi(e,h);if(g)return{path:g}}const f=i!==void 0&&!o(i,u)?[u,i]:[u];for(const p of f)try{const h=$a(e,c,p,{conditions:Vh,isBuiltin:g=>Gi.has(g)});return"builtin"in h?{external:`node:${h.builtin}`}:{path:h.path}}catch{}},load(c){const l=n[c]??jh[c];if(l!==void 0)return{contents:l,loader:"js"};r?.(c);const d=e.readFile(c);if(d===void 0)throw new Error(`Cannot read ${c}.`);const u=Kh[/\.[^./]+$/.exec(c)?.[0]??""];if(!u)throw new Error(`The workers runtime cannot bundle ${c}: no loader for its extension.`);return{contents:d,loader:u}}}}const zi=new WeakMap;function Jh(e){const t=(zi.get(e.bundler)??Promise.resolve()).then(()=>Xh(e));return zi.set(e.bundler,t.catch(()=>{})),t}async function Xh(e){const t=`${ys}/entry.js`;e.tsconfig&&e.onRead?.(e.tsconfig);const n=Qh(e.fs,e.tsconfig,{[t]:e.entrySource},e.onRead),r=await zh({fs:e.fs,bundler:e.bundler,onWarning:e.onWarning,inProcess:e.inProcess},n,i=>e.bundler.bundle({entryPoints:[t],host:i,define:{},jsx:{runtime:"automatic",importSource:"react"},minify:!1,splitting:!1})),s=r.entries[t]?.js;if(!s)throw new Error("The bundler produced no output for the Worker.");for(const i of r.files){const o=B(e.outDir,i.path);e.fs.mkdir(z(o)),e.fs.writeFile(o,i.contents),e.onWrite?.(o)}return B(e.outDir,s)}function Zh(e,t=globalThis.caches){let n;return()=>n??=t?t.open(e).catch(()=>{}):Promise.resolve(void 0)}function Za(e,t){const n=e.readFile(t);if(n===void 0)return;const r=typeof n=="string"?new TextEncoder().encode(n):n;return`${r.byteLength}-${pa(r,16)}`}function em(e,t){return t.inputs.every(([n,r])=>Za(e,n)===r)}function tm(e){const t=new TextEncoder().encode(JSON.stringify({key:e.key,entry:e.entry,inputs:e.inputs,files:e.files.map(([i,o])=>[i,o.byteLength])})),n=4+t.byteLength+e.files.reduce((i,[,o])=>i+o.byteLength,0),r=new Uint8Array(n);new DataView(r.buffer).setUint32(0,t.byteLength),r.set(t,4);let s=4+t.byteLength;for(const[,i]of e.files)r.set(i,s),s+=i.byteLength;return r}function nm(e){try{const t=new DataView(e.buffer,e.byteOffset,e.byteLength).getUint32(0),n=JSON.parse(new TextDecoder().decode(e.subarray(4,4+t)));let r=4+t;const s=n.files.map(([i,o])=>{const a=e.slice(r,r+o);return r+=o,[i,a]});return r!==e.byteLength?void 0:{key:n.key,entry:n.entry,inputs:n.inputs,files:s}}catch{return}}function rm(e="bfwc-worker-bundles",t){const n=Zh(e,t),r=s=>`https://bfwc-cache.invalid/workers/${encodeURIComponent(s)}`;return{async get(s){const i=await(await n())?.match(r(s)).catch(()=>{});return i?nm(new Uint8Array(await i.arrayBuffer())):void 0},async put(s,i){const o=tm(i).buffer;await(await n())?.put(r(s),new Response(o)).catch(()=>{})}}}function sm(e){const t=new Map,n=new Set;return{record(r){t.has(r)||t.set(r,e.version(r))},wrote:r=>{n.add(r)},current:()=>[...t].every(([r,s])=>e.version(r)===s),get read(){return[...t.keys()]},get written(){return[...n]}}}function im(e,t,n){for(const[r]of t.inputs)n.record(r);for(const[r,s]of t.files)e.mkdir(r.slice(0,r.lastIndexOf("/"))||"/"),e.writeFile(r,s),n.wrote(r);return t.entry}function om(e,t,n,r){if(!r.current())return;const s=[];for(const o of r.read){const a=Za(e,o);if(a===void 0)return;s.push([o,a])}const i=[];for(const o of r.written){const a=e.readFile(o);if(a===void 0)return;i.push([o,typeof a=="string"?new TextEncoder().encode(a):a])}return{key:t,entry:n,inputs:s,files:i}}function am(e,t){const n=new Map;async function r(a,c,l,d){const u=await t?.get(a);if(u&&u.key===c&&em(e,u))return im(e,u,l);const f=await d(l);return t&&setTimeout(()=>{const p=om(e,c,f,l);p&&t.put(a,p)},0),f}const s=(a,c,l)=>{const d=sm(e),u=r(a,c,d,l),f={key:c,inputs:d,built:u};return n.set(a,f),u.catch(()=>{n.get(a)===f&&n.delete(a)}),u},i=(a,c,l,d)=>{const u=n.get(a);return u&&u!==c?o(a,l,d):s(a,l,d)};async function o(a,c,l){const d=n.get(a);if(!d||d.key!==c)return s(a,c,l);let u;try{u=await d.built}catch{return i(a,d,c,l)}return d.inputs.current()&&e.isFile(u)?u:i(a,d,c,l)}return{get:o}}/*!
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
 */function cm(e,t){let n=e.slice(0,t).split(/\r?\n/);return[n.length,n.pop().length+1]}function lm(e,t,n){let r=e.split(/\r?\n/),s="",i=(Math.log10(t+1)|0)+1;for(let o=t-1;o<=t+1;o++){let a=r[o-1];a&&(s+=o.toString().padEnd(i," "),s+=":  ",s+=a,s+=`
`,o===t&&(s+=" ".repeat(i+n+2),s+=`^
`))}return s}class D extends Error{line;column;codeblock;constructor(t,n){const[r,s]=cm(n.toml,n.ptr),i=lm(n.toml,r,s);super(`Invalid TOML document: ${t}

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
 */function ec(e){let t=e.p,n=e.s.charCodeAt(e.p++),r=n,s=n===39,i=n===e.s.charCodeAt(e.p)&&n===e.s.charCodeAt(e.p+1);i&&((n=e.s.charCodeAt(e.p+=2))===10?e.p++:n===13&&e.s.charCodeAt(e.p+1)===10&&(e.p+=2));let o="",a=e.p,c=0;for(;e.p<e.s.length;e.p++)if(n=e.s.charCodeAt(e.p),i&&(n===10||n===13&&e.s.charCodeAt(e.p+1)===10))c=c&&3;else if(n<32&&n!==9||n===127)D.x("control characters are not allowed in strings",e);else if((!c||c===3)&&n===r&&(!i||e.s.charCodeAt(e.p+1)===r&&e.s.charCodeAt(e.p+2)===r)){if(i&&(e.s.charCodeAt(e.p+3)===r&&e.p++,e.s.charCodeAt(e.p+3)===r&&e.p++),!c){let l=e.s.slice(a,e.p);o=o?o+l:l}return e.p+=i?3:1,o}else if(!c)!s&&n===92&&(o+=e.s.slice(a,a=e.p),c=1);else if(c===1)if(n===120||n===117||n===85){let l=e.p++-1,d=0,u=n===120?2:n===117?4:8;for(let f=0;f<u;f++,e.p++){let p=e.s.charCodeAt(e.p),h=p>=48&&p<=57?p-48:p>=65&&p<=70?p-65+10:p>=97&&p<=102?p-97+10:-1;h<0&&D.x("invalid non-hex character in unicode escape",e),d=d<<4|h}(d<0||d>1114111||d>=55296&&d<=57343)&&D.x("invalid unicode escape",e,l),o+=String.fromCodePoint(d),a=e.p--,c=0}else i&&(n===32||n===9)?c=2:(n===98?o+="\b":n===116?o+="	":n===110?o+=`
`:n===102?o+="\f":n===114?o+="\r":n===101?o+="\x1B":n===34?o+='"':n===92?o+="\\":D.x("unrecognised escape sequence",e),a=e.p+1,c=0);else n!==32&&n!==9&&(c===2&&D.x("invalid escape: only line-ending whitespace may be escaped",e,a),c=!s&&n===92?1:0,a=e.p);D.x("unfinished string",e,t)}/*!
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
 */let dm=/^(\d{4}-\d{2}-\d{2})?[Tt ]?(?:(\d{2}):\d{2}(?::\d{2}(?:\.\d+)?)?)?(Z|z|[-+]\d{2}:\d{2})?$/i;class Ve extends Date{#t=!1;#n=!1;#e=null;constructor(t,n,r){let s=!0,i=!0,o="Z",a;if(typeof t=="string")if(n)e:{if(n<3){if(+t.slice(11,13)>23){t="";break e}n===2?(o=null,t+="Z"):(a=t.charCodeAt(t.length-1))!==90&&a!==122&&(o=t.slice(t.length-6)),r&&(t=t.slice(0,10)+"T"+t.slice(11))}else n===4&&(t=+t.slice(0,2)>23?"":`0000-01-01T${t}Z`);s=n!==4,i=n!==3}else{let c=t.match(dm);c?(c[1]||(s=!1,t=`0000-01-01T${t}`),i=!!c[2],i&&t[10]===" "&&(t=t.replace(" ","T")),c[2]&&+c[2]>23?t="":(o=c[3]||null,!o&&i&&(t+="Z"))):t=""}super(t),isNaN(this.getTime())||(this.#t=s,this.#n=i,this.#e=o)}isDateTime(){return this.#t&&this.#n}isLocal(){return!this.#t||!this.#n||!this.#e}isDate(){return this.#t&&!this.#n}isTime(){return this.#n&&!this.#t}isValid(){return this.#t||this.#n}toISOString(){let t=super.toISOString();if(this.isDate())return t.slice(0,10);if(this.isTime())return t.slice(11,23);if(this.#e===null)return t.slice(0,-1);if(this.#e==="Z"||this.#e==="z")return t;let n=+this.#e.slice(1,3)*60+ +this.#e.slice(4,6);return n=this.#e[0]==="-"?n:-n,new Date(this.getTime()-n*6e4).toISOString().slice(0,-1)+this.#e}static wrapAsOffsetDateTime(t,n="Z"){let r=new Ve(t);return r.#e=n,r}static wrapAsLocalDateTime(t){let n=new Ve(t);return n.#e=null,n}static wrapAsLocalDate(t){let n=new Ve(t);return n.#n=!1,n.#e=null,n}static wrapAsLocalTime(t){let n=new Ve(t);return n.#t=!1,n.#e=null,n}}/*!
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
 */function X(e,t=10){return t===16?e>47&&e<58||e>64&&e<71||e>96&&e<103:e>47&&e<48+t}function Ir(e,t){return e===32||e===9||e===10||e===13||t&&(e===t||e===44)||e===35}function bs(e,t){let n=e.p,r=e.s.charCodeAt(e.p);if(r===91||r===123){e.d--||D.x("document contains excessively nested structures. aborting.",e);let s=r===91?mm(e):hm(e);return e.d++,s}return r===34||r===39?ec(e):r===116?((e.s.charCodeAt(++e.p)!==114||e.s.charCodeAt(++e.p)!==117||e.s.charCodeAt(++e.p)!==101)&&D.x("invalid value",e,n),e.p++,!0):r===102?((e.s.charCodeAt(++e.p)!==97||e.s.charCodeAt(++e.p)!==108||e.s.charCodeAt(++e.p)!==115||e.s.charCodeAt(++e.p)!==101)&&D.x("invalid value",e,n),e.p++,!1):r===43||r===45?wn(e,e.p,e.s.charCodeAt(++e.p),44-r,t):e.s.charCodeAt(e.p+4)===45&&e.s.charCodeAt(e.p+7)===45?um(e,r,t):e.s.charCodeAt(e.p+2)===58?fm(e,r,t):wn(e,e.p,r,0,t)}function wn(e,t,n,r,s){let i=n,o=0,a=!1;if(i===105)return(e.s.charCodeAt(++e.p)!==110||e.s.charCodeAt(++e.p)!==102)&&D.x("invalid value",e,t),e.p++,(r||1)/0;if(i===110)return(e.s.charCodeAt(++e.p)!==97||e.s.charCodeAt(++e.p)!==110)&&D.x("invalid value",e,t),e.p++,NaN;if(i===48){if(++e.p>=e.s.length||Ir(i=e.s.charCodeAt(e.p),s))return e.bi===!0?0n:0;if(!r){if(i===120)return Zn(e,t,16,s);if(i===98)return Zn(e,t,2,s);if(i===111)return Zn(e,t,8,s)}i===46?o=2:i===101||i===69?o=4:D.x("illegal leading zero",e,t)}else X(i)||D.x("invalid value",e,t);for(;++e.p<e.s.length&&(i=e.s.charCodeAt(e.p),!Ir(i,s));)o||(o=1),i===95?(o&1||D.x("illegal underscore",e),o+=11,a=!0):o===1&&i===46?o=2:(o===1||o===3)&&(i===101||i===69)?o=4:o===4&&(i===43||i===45)?o=6:X(i)?o>9?o-=11:o&1||o++:D.x("illegal character in numeric literal",e);if(!o){let l=(n-48)*(r||1);return e.bi===!0?BigInt(l):l}o&1||D.x("unfinished numeric value",e,t);let c=e.s.slice(t,e.p);return a&&(c=c.replaceAll("_","")),o>1?parseFloat(c):tc(e,c,10,t)}function Zn(e,t,n,r){let s,i=1;for(;++e.p<e.s.length&&(s=e.s.charCodeAt(e.p),!Ir(s,r));)s===95?(i&1&&D.x("illegal underscore",e),i=3):X(s,n)?i&1&&i--:D.x("illegal character in numeric literal",e);i&1&&D.x("unfinished numeric value",e);let o=e.s.slice(t+2,e.p);return i&&(o=o.replaceAll("_","")),tc(e,o,n,t)}function tc(e,t,n,r){if(e.bi!==!0)e:{let s=parseInt(t,n);if(!Number.isSafeInteger(s)){if(e.bi)break e;D.x("integer value cannot be represented losslessly",e,r)}return s}return BigInt(n===10?t:(n===2?"0b":n===8?"0o":"0x")+t)}function um(e,t,n){let r=e.p++,s;if(!X(t)||!X(e.s.charCodeAt(e.p++))||!X(e.s.charCodeAt(e.p++))||!X(e.s.charCodeAt(e.p++)))return wn(e,e.p=r,t,0,n);if(e.p+=5,X(e.s.charCodeAt(e.p++))||D.x("invalid date-time: date part is malformed",e,r),e.p>=e.s.length||((t=e.s.charCodeAt(e.p))!==32||(s=!0,!X(e.s.charCodeAt(e.p+1))))&&t!==84&&t!==116){let o=e.s.slice(r,e.p);return ft(e,o,3,!1,r)}if(e.s.charCodeAt(e.p+=3)!==58&&D.x("invalid date-time: time part is malformed",e,r),e.s.charCodeAt(e.p+=3)===58&&(e.p+=3),e.s.charCodeAt(e.p)===46)for(;X(e.s.charCodeAt(++e.p)););if(t=e.s.charCodeAt(e.p)){if(t===90||t===122){let o=e.s.slice(r,++e.p);return ft(e,o,1,s,r,"[+00:00]")}if(t===43||t===45){let o=e.s.slice(r,e.p+=6);return ft(e,o,1,s,r,!e.ld&&"["+e.s.slice(e.p-6,e.p)+"]")}}let i=e.s.slice(r,e.p);return ft(e,i,2,s,r)}function fm(e,t,n){let r=e.p;if(!X(t)||!X(e.s.charCodeAt(++e.p)))return wn(e,--e.p,t,0,n);if(e.s.charCodeAt(e.p+=4)===58&&(e.p+=3),e.s.charCodeAt(e.p)===46)for(;X(e.s.charCodeAt(++e.p)););let s=e.s.slice(r,e.p);return ft(e,s,4,!1,r)}function ft(e,t,n,r,s,i){if(e.ld){let o=new Ve(t,n,r);return o.isValid()||D.x("invalid date",e,s),o}try{switch(i&&(t+=i),n){case 1:return Temporal.ZonedDateTime.from(t);case 2:return Temporal.PlainDateTime.from(t);case 3:return Temporal.PlainDate.from(t);case 4:return Temporal.PlainTime.from(t)}}catch(o){D.x(o instanceof Error?o.message:""+o,e,s)}}/*!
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
 */function pm(e){for(;e.p<e.s.length;e.p++){let t=e.s.charCodeAt(e.p);if(t===10)break;if(t===13&&e.s.charCodeAt(e.p+1)===10){e.p++;break}(t<32&&t!==9||t===127)&&D.x("control characters are not allowed in comments",e)}}function ye(e,t,n){let r;for(;e.p<e.s.length;){for(;e.p<e.s.length&&((r=e.s.charCodeAt(e.p))===32||r===9||!t&&(r===10||r===13&&e.s.charCodeAt(e.p+1)===10));)e.p++;if(n||r!==35)break;pm(e)}}/*!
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
 */function Nr(e,t=61){let n,r=0,s=[],i,o=e.s.charCodeAt(n=e.p);do{if(o===t)return r||D.x("unexpected end of key",e),r===1&&s.push(e.s.slice(i,e.p)),e.p++,s;o===46?(r||D.x("illegal empty bare key",e),r===1&&s.push(e.s.slice(i,e.p)),r=0):!r&&(o===34||o===39)?(o===e.s.charCodeAt(e.p+1)&&o===e.s.charCodeAt(e.p+2)&&D.x("illegal quoted key: multiline strings are not allowed",e),s.push(ec(e)),r=2,e.p--):o===32||o===9?r===1&&(s.push(e.s.slice(i,e.p)),r=2):r===2||o<48&&o!==45||o>57&&o<65||o>90&&o<97&&o!==95||o>122?D.x("illegal character in key",e):r||(r=1,i=e.p)}while(o=e.s.charCodeAt(++e.p));D.x("incomplete key-value: cannot find end of key",e,n)}function hm(e){let t=e.p++,n=Object.create(null),r=new Set,s;for(;e.p<e.s.length;){if(ye(e),(s=e.s.charCodeAt(e.p))===125)return e.p++,n;let i,o=n,a=!1,c=e.p,l=Nr(e);for(let u=0;u<l.length;u++){u&&(o=a?o[i]:o[i]=Object.create(null)),i=l[u],(a=Object.hasOwn(o,i))&&(typeof o[i]!="object"||r.has(o[i]))&&D.x("trying to redefine an already defined value",e,c);let f=i==="__proto__";if(e.uk&&(f||i==="constructor")){o=e.uk!==1&&D.x("document contains an unsafe property",e,c);break}!a&&f&&Object.defineProperty(o,i,{enumerable:!0,configurable:!0,writable:!0})}a&&D.x("trying to redefine an already defined value",e,c),ye(e,!0,!0);let d=bs(e,125);if(o&&typeof(o[i]=d)=="object"&&r.add(d),ye(e),(s=e.s.charCodeAt(e.p++))===125)return n;s!==44&&D.x("expected comma or end of structure",e,e.p-1)}D.x("unfinished table",e,t)}function mm(e){let t=e.p++,n=[],r;for(;e.p<e.s.length;){if(ye(e),(r=e.s.charCodeAt(e.p))===93)return e.p++,n;if(n.push(bs(e,93)),ye(e),(r=e.s.charCodeAt(e.p++))===93)return n;r!==44&&D.x("expected comma or end of structure",e,e.p-1)}D.x("unfinished array",e,t)}/*!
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
 */function Vi(e,t,n,r,s){let i=n,o=r,a,c=!1,l;for(let d=0;d<t.length;d++){if(d){if(i=c?i[a]:i[a]=Object.create(null),o=(l=o[a]).c,s===0&&(l.t===1||l.t===2))return null;if(l.t===2){let u=i.length-1;i=i[u],o=o[u].c}}if(a=t[d],(c=Object.hasOwn(i,a))&&o[a]?.t===0&&o[a]?.d)return null;if(!c){let u=a==="__proto__";if(e.uk&&(u||a==="constructor"))return!1;u&&(Object.defineProperty(i,a,{enumerable:!0,configurable:!0,writable:!0}),Object.defineProperty(o,a,{enumerable:!0,configurable:!0,writable:!0})),o[a]={t:d<t.length-1&&s===2?3:s,d:!1,i:0,c:Object.create(null)}}}if(l=o[a],l.t!==s&&!(s===1&&l.t===3)||(s===2&&(l.d||(l.d=!0,i[a]=[]),i[a].push(i=Object.create(null)),l.c[l.i++]=l={t:1,d:!1,i:0,c:Object.create(null)}),l.d))return null;if(l.d=!0,s===1)i=c?i[a]:i[a]=Object.create(null);else if(s===0&&c)return null;return[a,i,l.c]}function Ki(e,t,n){(t===null||e.uk===2)&&D.x(t===null?"trying to redefine an already defined table or value":"document contains an unsafe property",e,n)}function gm(e,t={}){let n={s:e,p:0,d:t.maxDepth??1e3,bi:t.integersAsBigInt??!1,ld:t.useLegacyDate??!0,uk:t.unsafeKeyBehaviour==="throw"?2:t.unsafeKeyBehaviour==="drop"?1:0},r=Object.create(null),s=Object.create(null),i,o=!1,a=r,c=s;for(e.charCodeAt(0)===65279&&n.p++,ye(n);n.p<e.length;){if(e.charCodeAt(n.p)===91){let l=e.charCodeAt(++n.p)===91;i=n.p+=+l,o=!1;let d=Nr(n,93);l&&(e.charCodeAt(n.p)!==93&&D.x("expected end of table array declaration",n),n.p++);let u=Vi(n,d,r,s,l?2:1);u?(c=u[2],a=u[1]):(Ki(n,u,i),o=!0)}else{i=n.p;let l=Nr(n),d=Vi(n,l,a,c,0);!d&&!o&&Ki(n,d,i),ye(n,!0,!0);let u=bs(n,void 0);d&&!o&&(d[1][d[0]]=u)}ye(n,!0),n.p<e.length&&(i=e.charCodeAt(n.p))!==10&&(i!==13||e.charCodeAt(n.p+1)!==10)&&D.x("each key-value declaration must be followed by an end-of-line",n),ye(n)}return r}const en=e=>typeof e=="object"&&e!==null&&!Array.isArray(e),tn=e=>Array.isArray(e)?e.filter(en):[],ne=e=>typeof e=="string"&&e?e:void 0;function nc(e,t,n){const r=B(t,n),s=e.readText(r);if(s===void 0)throw new Error(`The workers runtime needs ${r}; it does not exist.`);try{return{path:r,toml:gm(s)}}catch(i){throw new Error(`${r} is not valid TOML: ${i instanceof Error?i.message:String(i)}`)}}function rc(e,t,n="wrangler.toml"){const{toml:r}=nc(e,t,n),s=ne(r.name);return{...s?{name:s}:{},services:tn(r.services).flatMap(i=>{const o=ne(i.binding),a=ne(i.service),c=ne(i.entrypoint);return o&&a?[{binding:o,service:a,...c?{entrypoint:c}:{}}]:[]})}}function $m(e,t,n="wrangler.toml"){const{path:r,toml:s}=nc(e,t,n),i=ne(s.main);if(!i)throw new Error(`${r} has no "main" entry module.`);const o=en(s.durable_objects)?tn(s.durable_objects.bindings):[],a=en(s.triggers)&&Array.isArray(s.triggers.crons)?s.triggers.crons.filter(l=>typeof l=="string"):[],c=ne(s.tsconfig);return{main:B(t,i),...c?{tsconfig:B(t,c)}:{},bindings:{vars:en(s.vars)?{...s.vars}:{},kv:tn(s.kv_namespaces).flatMap(l=>ne(l.binding)??[]),r2:tn(s.r2_buckets).flatMap(l=>ne(l.binding)??[]),durable_objects:o.flatMap(l=>ne(l.name)&&ne(l.class_name)?[{name:ne(l.name),className:ne(l.class_name)}]:[])},crons:a}}function ym(e,t,n){return t.map(({binding:r,service:s,entrypoint:i})=>{const o=`Service "${e.id}": its service binding ${r} names the Worker "${s}"`;if(i)throw new Error(`${o} with the entrypoint "${i}"; the in-browser workers runtime binds a Worker's default export only, not a named entrypoint.`);const a=n.find(c=>c.spec.id!==e.id&&c.workerName===s);if(!a)throw new Error(`${o}, which no workers service of this application runs. Add the service whose wrangler config has name = "${s}" to the manifest.`);if(a.spec.port===void 0)throw new Error(`${o}, which service "${a.spec.id}" runs without a port; give it one.`);if(!(e.dependsOn??[]).includes(a.spec.id))throw new Error(`${o}, which service "${a.spec.id}" runs. Add "${a.spec.id}" to the dependsOn of "${e.id}", so it is running and reachable first.`);return{binding:r,serviceId:a.spec.id,port:a.spec.port}})}const bm="wrangler.toml";function ws(e){const t=[e.command,...e.args??[]].filter(r=>!!r);t[0]==="wrangler"&&t.shift(),t[0]==="dev"&&t.shift();const n={config:bm,generateSecrets:[],runCrons:!1};for(let r=0;r<t.length;r++){const s=t[r],i=s==="--config"||s==="--generate-secret"?t[++r]:void 0;if((s==="--config"||s==="--generate-secret")&&!i)return{ok:!1,reason:`Service "${e.id}": ${s} needs a value.`};if(s==="--config")n.config=i;else if(s==="--generate-secret"){if(!/^[A-Za-z_][A-Za-z0-9_]*$/.test(i))return{ok:!1,reason:`Service "${e.id}": "${i}" is not a variable name.`};n.generateSecrets.push(i)}else if(s==="--crons")n.runCrons=!0;else return{ok:!1,reason:`Service "${e.id}": the workers runtime does not know "${s}". It takes --config, --generate-secret NAME and --crons.`}}return{ok:!0,invocation:n}}function wm(e,t){return`import * as mod from ${JSON.stringify(e)};
import { serve } from 'bfwc:server';
serve({ mod, config: ${JSON.stringify(t)} });
`}function vm(e,t){return t.map(n=>{if(n.runtime!=="workers")return{spec:n};const r=ws(n);if(!r.ok)return{spec:n};const{name:s}=rc(e,n.root??"/",r.invocation.config);return s?{spec:n,workerName:s}:{spec:n}})}function _m(e,t,n,r){return n.length===0?t:{...t,bindings:{...t.bindings,services:ym(e,n,r())}}}function km(e,t){const n=o=>({ok:!1,reason:o});if(e.type!=="application")return n(`The workers runtime runs application services; "${e.id}" is a ${e.type} service.`);if(e.port===void 0)return n(`Service "${e.id}": a Worker needs a port to serve on.`);const r=se(e).kind;if(r==="query"||r==="exit-zero")return n(`"${r}" readiness does not fit a Worker; service "${e.id}" is ready on "http" or "port".`);const s=ws(e);if(!s.ok)return n(s.reason);const i=B(e.root??"/",s.invocation.config);return t&&!t.isFile(i)?n(`Service "${e.id}": ${i} does not exist.`):{ok:!0}}function Pw(e,t){const{start:n}=tt(e,t),r=t.bundler??Eh;let s;const i=()=>s??=r().catch(d=>{throw s=void 0,d}),o=am(t.fs,t.bundleStore??rm()),a=d=>`/.bfwc/workers/${d.id}`,c=d=>wr(t.root??"/",d);function l(d,u){const f=ws(d);if(!f.ok)return Promise.reject(new Error(f.reason));const{invocation:p}=f,h=d.root??"/",g=_m(d,$m(t.fs,h,p.config),rc(t.fs,h,p.config).services,()=>vm(t.fs,u.services??[])),$=a(d),m=wm(g.main,{bindings:g.bindings,crons:g.crons,root:c(h),stateDir:c($),generateSecrets:p.generateSecrets,runCrons:p.runCrons}),y=g.tsconfig??Oh(h,_=>t.fs.isFile(_)),b=`${$}/dist`;return o.get(`${u.projectId??""}/${d.id}`,JSON.stringify([m,y,b]),async _=>Jh({fs:t.fs,bundler:await i(),entrySource:m,tsconfig:y,outDir:b,inProcess:c,onRead:E=>_.record(E),onWrite:E=>_.wrote(E),onWarning:E=>e.warn?.(u.security,E)}))}return{id:"workers",accepts:d=>km(d,t.fs),prepare:async(d,u)=>{await l(d,u)},async start(d,u){e.grantServiceState?.(u.security,a(d));const f=await l(d,u);return n({...d,command:"node",args:[c(f)]},u)}}}function Em(e){if(e.type!=="database"||e.database?.engine!=="redis"||!e.port)return{ok:!1,reason:"Valkey runs Redis-compatible database services with a virtual TCP port."};const t=e.database.maxMemoryMb;return t!==void 0&&(!Number.isFinite(t)||t<=0||t>256)?{ok:!1,reason:"Browser Redis supports a positive maxMemoryMb up to 256 MiB."}:{ok:!0}}function Sm(e){const t=new TransformStream,n=t.writable.getWriter();e.manualFlowControl(),e.onData(s=>{n.write(s).then(()=>e.consumed(s.length),()=>e.close())}),e.onClose(()=>{n.close().catch(()=>{})});const r=new WritableStream({write(s){if(!(e.closed||!s.length))return new Promise(i=>{let o=s.length;const a=()=>{c(),l(),i()},c=e.onConsumed(d=>{o-=d,o<=0&&a()}),l=e.onClose(a);e.send(s)})},close(){e.close()},abort(){e.close()}});return{readable:t.readable,writable:r}}function Cw(e){const t=new WeakMap,n=new WeakMap,r=s=>{let i=t.get(s);return i||(i=crypto.randomUUID()+crypto.randomUUID(),t.set(s,i)),i};return{id:"valkey",accepts:Em,databaseCredentials(s,i){if(!Zr(i,s))return;const o=n.get(s)??new Set;return o.add(i.id),n.set(s,o),{user:"default",password:r(s)}},async start(s,i){if(s.database.persistent&&!i.projectId)throw new Error("Persistent Redis needs a host-provided project id.");const o=e.createDatabaseWorker();let a;const c=new ReadableStream({start(y){a=y}});let l,d,u;const f=new Promise((y,b)=>{l=y,d=b});f.catch(()=>{});const p=new Promise(y=>{u=y});let h;const g=new Set;let $=!1;const m=(y,b)=>{if(!$){$=!0,h?.close();for(const _ of g)_.close();o.terminate(),d(new Error(b)),a.enqueue(b+`
`),a.close(),u(y)}};return o.onerror=y=>m(1,y.message??"Redis worker exited."),o.onmessage=y=>{if($)return;const b=y.data;if(b.type==="closed")return m(0,"Redis stopped.");if(b.type==="error")return m(1,b.message??"Redis worker failed.");if(b.type==="ready")try{h=e.listenTcp(s.port,(_,E)=>{if(E?.applicationId!==i.security.applicationId||!E?.serviceId||!n.get(s)?.has(E.serviceId))return _.close();g.add(_),_.onClose(()=>g.delete(_));const S=Sm(_);o.postMessage({type:"valkey-connect",socket:S},[S.readable,S.writable])},i.security),l()}catch(_){m(1,String(_))}},o.postMessage({type:"valkey-open",settings:{name:JSON.stringify([i.projectId,s.id]),persistent:s.database.persistent,password:r(s),maxMemoryMb:s.database.maxMemoryMb??64}}),{output:c,ready:()=>f,wait:()=>p,url:()=>{},kill(y){if(!$){if(y==="SIGKILL")return m(137,"Redis terminated.");h?.close();for(const b of g)b.close();o.postMessage({type:"valkey-close"})}}}}}}const Tm="0.5.16",Rw=`https://cdn.jsdelivr.net/npm/@electric-sql/pglite@${Tm}/dist/index.js`,xm="314.0.7",Om=`https://cdn.jsdelivr.net/pyodide/v${xm}/full/`;let it;const Am=e=>e.endsWith("/")?e:`${e}/`;async function Pm(e){const t=globalThis;if(typeof t.importScripts=="function")try{if(t.importScripts(`${e}pyodide.js`),t.loadPyodide)return t.loadPyodide}catch{}return(await import(`${e}pyodide.mjs`)).loadPyodide}async function Iw(e={}){const t=Am(e.indexURL??Om);if(it?.indexURL!==t){const r=Pm(t);it={indexURL:t,load:r},r.catch(()=>{it?.load===r&&(it=void 0)})}const n=()=>{};return(await it.load)({indexURL:t,env:e.env,stdout:n,stderr:n})}const Yi=new WeakMap;function Cm(e,t){const n=Yi.get(t);if(n?.command===e)return n;const r=e.includes("/")?vu(t.fs,e,t.cwd,t.env):void 0,s=r?_u(t.fs,r):void 0,i={command:e,file:r,interpreter:s};return Yi.set(t,i),i}function vs(e,t,n,r){const{file:s,interpreter:i}=Cm(e,n);return s&&i&&r(i)?{command:i,args:[s,...t]}:void 0}const pt={specsPerInstall:64,specLength:256,indexesPerInstall:8,indexUrlLength:2048,installs:64},Qi=(e,t)=>typeof e=="string"&&e.length>0&&e.length<=t&&!/[\u0000-\u001f\u007f]/.test(e);function Rm(e){try{const t=new URL(e);return(t.protocol==="https:"||t.protocol==="http:")&&!t.username&&!t.password}catch{return!1}}function Im(e){if(typeof e!="object"||e===null)return;const{specs:t,indexUrls:n}=e;if(!(!Array.isArray(t)||t.length===0||t.length>pt.specsPerInstall)&&!(!Array.isArray(n)||n.length>pt.indexesPerInstall)&&t.every(r=>Qi(r,pt.specLength))&&n.every(r=>Qi(r,pt.indexUrlLength)&&Rm(r)))return{specs:[...t],indexUrls:[...n]}}function Nm(){const e=[],t=n=>JSON.stringify([n.specs,n.indexUrls]);return{add(n){return e.some(r=>t(r)===t(n))?!0:e.length>=pt.installs?!1:(e.push({specs:[...n.specs],indexUrls:[...n.indexUrls]}),!0)},read:()=>e.map(n=>({specs:[...n.specs],indexUrls:[...n.indexUrls]})),clear(){e.length=0}}}const Dr="/bfwc-artifacts",Dm=e=>JSON.stringify([e.projectId,e.specProjectId,e.serviceId]),ot=e=>["manifest",e.projectId,e.specProjectId,e.serviceId],er=(e,t)=>["file",e.projectId,e.specProjectId,e.serviceId,t];function jm(e={}){const t=Ja(e.indexedDB??globalThis.indexedDB,{dbName:e.name??"bfwc-training-artifacts",storeName:"artifacts",version:1}),n=async()=>{const s=await t();if(!s)throw new Error("Training artifact storage (IndexedDB) is unavailable.");return s},r=async(s,i)=>{await(await n()).run("readwrite",a=>{const c=a.get(ot(s));return c.onsuccess=()=>{for(const l of c.result??[])a.delete(er(s,l));if(!i)return void a.delete(ot(s));for(const[l,d]of i)a.put(d,er(s,l));a.put([...i.keys()].sort(),ot(s))},c})};return{replace:(s,i)=>r(s,i),remove:s=>r(s),async read(s,i){const o=await t();if(o)try{let a;return await o.run("readonly",c=>{const l=c.get(ot(s));return l.onsuccess=()=>{if(!(l.result??[]).includes(i))return;const d=c.get(er(s,i));d.onsuccess=()=>{a=d.result??void 0}},l}),a}catch{return}},async list(s){const i=await t();if(!i)return[];try{return[...await i.run("readonly",o=>o.get(ot(s)))??[]]}catch{return[]}}}}const vn=e=>typeof e=="object"&&e!==null?e.type:void 0,Lm=e=>vn(e)==="training-artifact"||vn(e)==="training-saved",Mm=e=>vn(e)==="checkpoint"||vn(e)==="training-saved-ack",Ji={maxBytes:512*1024*1024,maxFiles:4096};function Um(e){return typeof e!="string"||e.length===0||e.length>1024||e.startsWith("/")||/[\u0000-\u001f\\]/.test(e)?!1:e.split("/").every(t=>t!==""&&t!=="."&&t!=="..")}const at=(e,t)=>({type:"training-saved-ack",saveId:e,ok:!1,error:t});function qm(e){const t=e.maxBytes??Ji.maxBytes,n=e.maxFiles??Ji.maxFiles,r=new Map,s=new Map,i=new Map,o=(u,f)=>{try{u?.(f)}catch{}},a=async({key:u,save:f})=>{if(f.error)return at(f.saveId,f.error);try{return await e.store.replace(u,f.files),{type:"training-saved-ack",saveId:f.saveId,ok:!0}}catch(p){return at(f.saveId,p instanceof Error?p.message:String(p))}},c=async(u,f)=>{f.running=!0;for(let p=f.queued;p;p=f.queued)f.queued=void 0,o(p.reply,await a(p));f.running=!1,i.get(u)===f&&i.delete(u)},l=u=>{const f=Dm(u.key);let p=i.get(f);p||i.set(f,p={running:!1});const h=p.queued;p.queued=u,h&&o(h.reply,{...at(h.save.saveId,"Superseded by a newer save of this service."),superseded:!0}),p.running||c(f,p)},d=(u,f)=>{const p=r.get(u);if(p?.saveId===f)return p;if(f<=(s.get(u)??0))return;const h={saveId:f,files:new Map,bytes:0};return r.set(u,h),s.set(u,f),h};return{receive(u,{pid:f,key:p},h){if(!Number.isSafeInteger(u.saveId)||u.saveId<=0)return;if(u.type==="training-artifact"){const y=d(f,u.saveId);if(!y||y.error)return;!Um(u.path)||!(u.bytes instanceof Uint8Array)?y.error=`Refused artifact path ${JSON.stringify(String(u.path)).slice(0,80)}.`:(y.bytes+=u.bytes.byteLength-(y.files.get(u.path)?.byteLength??0),y.files.set(u.path,u.bytes),y.bytes>t?y.error=`The save is over ${t} bytes.`:y.files.size>n&&(y.error=`The save is over ${n} files.`)),y.error&&y.files.clear();return}const g=u.files;if(!Number.isSafeInteger(g)||g<0)return o(h,at(u.saveId,"Malformed save."));const $=r.get(f);let m;if($?.saveId===u.saveId)r.delete(f),m=$,!m.error&&m.files.size!==g&&(m.error=`The save arrived incomplete (${m.files.size} of ${g} files).`);else if(g===0&&!$&&u.saveId>(s.get(f)??0))s.set(f,u.saveId),m={saveId:u.saveId,files:new Map,bytes:0};else return o(h,at(u.saveId,`Save ${u.saveId} is not the save being received.`));l({key:p,save:m,reply:h})},exited(u){r.delete(u),s.delete(u)}}}const Bm=()=>typeof SharedArrayBuffer=="function"&&globalThis.crossOriginIsolated===!0;function Fm(e){const t=e.store??jm(),n=qm({store:t,maxBytes:e.maxBytes,maxFiles:e.maxFiles}),r=e.sharedFlags??Bm(),s=[],i=new Map;let o,a=0;const c=l=>{i.delete(l),n.exited(l)};return{store:t,get refused(){return a},connect(l){o=l},expect(l,d){const u={security:l,key:{projectId:e.projectId,...d}},f=s.findIndex(p=>ut(p.security,l));return f>=0&&s.splice(f,1),s.push(u),()=>{const p=s.indexOf(u);p>=0&&s.splice(p,1)}},get canCheckpoint(){return r||o!==void 0},granted:l=>i.has(l),checkpoint(l){const d=i.get(l);if(!d)return 0;let u=0;for(const[f,p]of i)ut(p.security,d.security)&&(p.cell&&Atomics.store(p.cell,0,1),o?.(f,{type:"checkpoint"}),u++);return u},startOptions(l){const d=l?.processId;if(d===void 0)return;const u=s.findIndex(g=>ut(g.security,l));if(u<0)return;const{key:f}=s.splice(u,1)[0],p={security:l,key:f},h={acks:o!==void 0};if(r){const g=new SharedArrayBuffer(4);p.cell=new Int32Array(g),h.flag=g}return i.set(d,p),h},receive(l,d){if(!Lm(l))return!1;const u=d?.processId,f=u===void 0?void 0:i.get(u);return u===void 0||!f||!ut(f.security,d)?(a++,!0):(n.receive(l,{pid:u,key:f.key},o?p=>{o?.(u,p)}:void 0),!0)},exited:c,forgetApplication(l){for(let d=s.length-1;d>=0;d--)s[d].security.applicationId===l&&s.splice(d,1);for(const[d,u]of[...i])u.security.applicationId===l&&c(d)}}}const Ft=e=>typeof e?.applicationId=="string"&&e.applicationId.length>0;function Nw(e={}){const t=new Map,n=({applicationId:i})=>{let o=t.get(i);return o||t.set(i,o=Nm()),o},r=e.training?Fm(e.training):void 0;let s=0;return{pipRecord:n(Xs),pipRecordFor:n,training:r,get rejectedReports(){return s},foreignCommands:sl,route(i,o,a){if(hr(i))return{kind:"python",command:i,args:o};const c=vs(i,o,a,hr);return c?{kind:"python",...c}:{kind:"node",command:i,args:o}},startOptions(i,o){if(i!=="python")return{};const a={indexURL:e.pyodideIndexURL,extensions:e.extensions,installs:Ft(o)?t.get(o.applicationId)?.read()??[]:[]},c=Ft(o)?r?.startOptions(o):void 0;return c&&(a.training=c),{python:a}},receive(i,o,a){if(r?.receive(o,i==="python"&&Ft(a)?a:void 0))return!0;if(o?.type!=="python-installed")return!1;const c=i==="python"&&Ft(a)?Im(o):void 0;return(!c||!n(a).add(c))&&s++,!0},exited(i){r?.exited(i)},forgetApplication(i){i!==Xs.applicationId&&t.delete(i),r?.forgetApplication(i)}}}function Xi(e,t){const n=e.split(/\r?\n/),r=n.findIndex(o=>o.trim()===`[${t}]`);if(r<0)return;let s=0;const i=[];for(const o of n.slice(r+1)){if(s===0&&/^\s*\[/.test(o))break;s=Math.max(0,s+Wm(o)),i.push(o)}return i.join(`
`)}function Wm(e){let t=0;return sc(e,0,n=>(n==="["?t++:n==="]"&&t--,!0)),t}function sc(e,t,n,r){let s=t;for(;s<e.length;){const i=e[s];if(i==="#"){for(;s<e.length&&e[s]!==`
`;)s++;continue}if(i==='"'||i==="'"){const a=e.startsWith(i.repeat(3),s)?i.repeat(3):i;let c=s+a.length,l="";for(;c<e.length&&!e.startsWith(a,c);)i==='"'&&e[c]==="\\"&&c+1<e.length?(l+=e[c+1],c+=2):l+=e[c++];r?.(l),s=c+a.length;continue}if(!n(i,s))return s;s++}return s}function Gm(e,t){const n=new RegExp(`^\\s*${t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}\\s*=\\s*\\[`,"m").exec(e);if(!n)return[];const r=[];let s=1;return sc(e,n.index+n[0].length,i=>(i==="["?s++:i==="]"&&s--,s>0),i=>{s===1&&r.push(i)}),r}const ve=e=>e.trim().toLowerCase().replace(/[-_.]+/g,"-"),H="has native code with no WebAssembly (Pyodide) build",We="use pg8000 (pure Python) to reach Postgres.",Hm={psycopg2:`${H}; ${We}`,"psycopg2-binary":`${H}; ${We}`,psycopg:`needs the native libpq client library; ${We}`,"psycopg-binary":`${H}; ${We}`,"psycopg-c":`${H}; ${We}`,asyncpg:`opens sockets through asyncio's native event loop, which the browser runtime cannot provide; ${We}`,mysqlclient:"needs the native MySQL client library; use PyMySQL (pure Python).",pycurl:`${H} (it links libcurl); use requests or httpx.`,psutil:`${H} (it reads the operating system's process table).`,greenlet:`${H} (it switches C stacks).`,gevent:`${H} (it needs greenlet and libev).`,uvloop:`${H}; the runtime drives asyncio itself.`,httptools:`${H}; the runtime parses HTTP itself.`,watchfiles:`${H}; the runtime reloads on file changes itself.`,grpcio:`${H}.`,"grpcio-tools":`${H}.`,pyzmq:`${H} (it links libzmq).`,pymssql:`${H} (it links FreeTDS).`,pyodbc:`${H} (it links an ODBC driver manager).`,uwsgi:`${H}; the runtime serves WSGI apps itself.`,"mod-wsgi":`${H}; the runtime serves WSGI apps itself.`,torch:`${H}; PyTorch training runs on the runtime's WebGPU torch module (PRD 31 phase 7) or in a container.`,torchvision:`${H}.`,torchaudio:`${H}.`,tensorflow:`${H}.`,"tensorflow-cpu":`${H}.`,jaxlib:`${H}.`},zm=new Set(["uvicorn","gunicorn","hypercorn","waitress","daphne","granian","fastapi-cli"]);function ic(e){const t=ve(e),n=Hm[t];return n&&`"${t}" ${n}`}const Vm=e=>ic(e)??`"${ve(e)}" has no pure-Python or Pyodide wheel (a native-only package); it cannot be installed in the browser runtime.`,Km=/\s+--?[A-Za-z][\w-]*(?:[=\s][\s\S]*)?$/;function _s(e){const t=e.replace(/(^|\s)#.*$/,"").replace(Km,"").trim();if(!t||t.startsWith("-"))return;if(/^[a-z+]+:\/\//i.test(t)||t.endsWith(".whl")){const r=t.split("/").pop().split("#")[0];return{name:ve(r.split("-")[0]),spec:t}}const n=/^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(t);if(n)return{name:ve(n[1]),spec:t}}function Ym(e){const t=[],n=[];for(const r of e.replace(/\\\r?\n/g," ").split(/\r?\n/)){const s=/^\s*(?:-r|--requirement)[\s=]+(\S+)/.exec(r);s&&n.push(s[1]);const i=_s(r);i&&t.push(i)}return{requirements:t,includes:n}}function Qm(e){const t=Xi(e,"project"),n=t===void 0?[]:Gm(t,"dependencies");if(n.length)return n.map(_s).filter(i=>!!i);const r=Xi(e,"tool.poetry.dependencies");if(r===void 0)return[];const s=[];for(const i of r.split(/\r?\n/)){const o=/^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(i);o&&ve(o[1])!=="python"&&s.push({name:ve(o[1]),spec:o[1]})}return s}function ks(e,t,n=new Set){const r=F(t);if(n.has(r))return[];n.add(r);const s=e(r);if(s===void 0)throw new Error(`Could not open requirements file: ${t}`);const{requirements:i,includes:o}=Ym(s);return[...i,...o.flatMap(a=>ks(e,B(z(r),a),n))]}function Es(e,t){const n=N(t,"requirements.txt");if(e(n)!==void 0)return ks(e,n);const r=e(N(t,"pyproject.toml"));return r===void 0?[]:Qm(r)}function oc(e,t=new Set){const n={install:[],provided:[],declined:[]},r=new Set;for(const s of e){if(r.has(s.name))continue;r.add(s.name);const i=ic(s.name);t.has(s.name)||zm.has(s.name)?n.provided.push(s.name):i?n.declined.push({name:s.name,reason:i}):n.install.push(s)}return n}function Jm(e){const t=[];for(const n of e.matchAll(/(?:pure Python 3 wheel|pure Python wheel|wheel compatible with Pyodide)[^:'"]*:?\s*((?:['"][^'"]+['"](?:,\s*)?)+)/gi))for(const r of n[1].matchAll(/['"]([^'"]+)['"]/g))t.push(ve(r[1].split(/[<>=!~;[ ]/)[0]));return[...new Set(t)]}const Xm=e=>e instanceof Error?e.message:String(e);async function Zi(e,t,n){const r=e.toPy(n);try{await e.runPythonAsync(`import micropip
${t}`,{globals:r})}finally{r.destroy?.()}}async function jr(e,t,n={}){const r=oc(t,n.provided),s={installed:[],provided:r.provided,declined:[...r.declined]};let i=r.install;if(!i.length)return s;const o=n.log??(()=>{});await e.loadPackage("micropip",{messageCallback:()=>{},errorCallback:o});const a=n.indexUrls?.length?[...n.indexUrls]:void 0;for(;;)try{return await Zi(e,"await micropip.install(specs, index_urls=index_urls)",{specs:i.map(c=>c.spec),index_urls:a}),s.installed.push(...i.map(c=>c.name)),s}catch(c){const l=Jm(Xm(c)).filter(f=>!s.declined.some(p=>p.name===f));if(!l.length)throw c;for(const f of l)s.declined.push({name:f,reason:Vm(f)});const d=new Set(i.filter(f=>l.includes(f.name)).map(f=>f.name)),u=l.filter(f=>!d.has(f));for(const f of u)await Zi(e,'micropip.add_mock_package(name, "0.0.0")',{name:f});if(i=i.filter(f=>!d.has(f.name)),!i.length)return s}}function Zm(e){const t=[];e.installed.length&&t.push(`Successfully installed ${e.installed.join(" ")}`),e.provided.length&&t.push(`Provided by the runtime (not installed): ${e.provided.join(" ")}`);for(const{reason:n}of e.declined)t.push(`Declined: ${n}`);return t}const we="/project",eg=new Set(["node_modules",".git"]),tg=50,_n=e=>e.split("/").some(t=>eg.has(t)),K=e=>e==="/"?we:N(we,e);function nn(e){const t=F(e);return t===we?"/":t.startsWith(`${we}/`)?t.slice(we.length):void 0}const ng=new TextDecoder("utf-8",{fatal:!0,ignoreBOM:!0});function rg(e){try{return ng.decode(e)}catch{return e.slice()}}const It=(e,t)=>e.analyzePath(t).exists,Tt=(e,t)=>It(e,t)&&e.isDir(e.stat(t).mode),bt=(e,t)=>It(e,t)&&!e.isDir(e.stat(t).mode),ac=(e,t)=>t.startsWith("/")?t:N(e.cwd(),t),Ss=(e,t)=>e.readdir(t).filter(n=>n!=="."&&n!=="..");function wt(e,t){if(It(e,t)){if(!Tt(e,t))return e.unlink(t);for(const n of Ss(e,t))wt(e,`${t}/${n}`);e.rmdir(t)}}function Ts(e,t){t.mkdirTree(we);for(const n of e.explicitDirectories())_n(n)||t.mkdirTree(K(n));for(const n of e.list()){if(_n(n))continue;const r=K(n);t.mkdirTree(z(r)),t.writeFile(r,e.readFile(n)??"")}}function xs(e,t){for(const n of t){if(_n(n.path))continue;const r=K(n.path);n.op==="write"?(e.mkdirTree(z(r)),Tt(e,r)&&wt(e,r),e.writeFile(r,n.content)):n.op==="append"?(e.mkdirTree(z(r)),Tt(e,r)&&wt(e,r),e.writeFile(r,bt(e,r)?ta(e.readFile(r),n.content):n.content)):n.op==="mkdir"?e.mkdirTree(r):wt(e,r)}}function cc(e,t,n=()=>!1){const r=new Set;let s=[],i=!1,o=0,a;const c=(g,$)=>{const m=K(g);return $==="mkdir"||$==="remove"?[{op:$,path:g}]:It(e,m)?Tt(e,m)?$==="write"?[]:[{op:"mkdir",path:g},...Ss(e,m).flatMap(y=>c(N(g,y),"tree"))]:[{op:"write",path:g,content:rg(e.readFile(m))}]:[]},l=()=>{if(i=!1,!s.length)return;const g=s;s=[];const $=g.flatMap(({op:m,path:y})=>c(y,m)).filter(m=>!n(m.path));$.length&&t($)},d=(g,$)=>{const m=nn($);if(!(o||m===void 0||m==="/"||n(m)||_n(m))){if(g==="write"){let y;for(const b of s)b.path===m&&(y=b);if(y?.op==="write")return}s.push({op:g,path:m}),i||(i=!0,queueMicrotask(l))}},u=()=>{for(const g of r)d("write",g)},f={openedForWrite(g){!o&&nn(g)!==void 0&&r.add(g)},written(g){o||nn(g)===void 0||(r.add(g),clearTimeout(a),a=setTimeout(u,tg))},closed(g){r.delete(g)&&d("write",g)},madeDirectory:g=>d("mkdir",g),symlinked:g=>d("tree",g),deleted:g=>d("remove",g),moved(g,$){d("remove",g),d("tree",$)}},p=e.truncate.bind(e),h=e.ftruncate.bind(e);return e.truncate=(g,$)=>{p(g,$),typeof g=="string"&&d("write",ac(e,g))},e.ftruncate=(g,$)=>{h(g,$);const m=e.getStream(g)?.path;m&&d("write",m)},{events:f,tracker:{quietly(g){o++;try{g()}finally{o--}},flush(){clearTimeout(a),u(),l()}}}}const Wt=K,Dw=nn;function sg(e,t){Ts(e,t)}function ig(e,t){xs(e,t)}const og=579,ag=e=>e.includes("/__pycache__")||e.endsWith(".pyc");function cg(e,t){const{tracker:n,events:r}=cc(e,t,ag),s={onOpenFile:((i,o)=>{o&og&&r.openedForWrite(i)}),onWriteToFile:(i=>r.written(i)),onCloseFile:(i=>r.closed(i)),onMakeDirectory:(i=>r.madeDirectory(i)),onMakeSymlink:((i,o)=>r.symlinked(o)),onDeletePath:(i=>r.deleted(i)),onMovePath:((i,o)=>r.moved(i,o))};return Object.assign(e.trackingDelegate,s),n}const lc=e=>import(e),Lr=(e,t)=>e===t||e.startsWith(t==="/"?"/":`${t}/`);function lg(e,t,n){const r=F(t.root??`/opt/bfwc-extensions/${n}`);if(Lr(r,we)||Lr(we,r))throw new Error(`Python extension ${e.moduleUrl}: root ${r} overlaps the project (${we}); extensions are installed outside it.`);return r}function dg(e,t,n){const r=N(t,n);if(n.startsWith("/")||!Lr(r,t)||r===t)throw new Error(`Python extension ${e.moduleUrl}: file "${n}" is outside its root ${t}.`);return r}async function ug(e,t,n=lc){const r=new Set,s=new Set;for(const[i,o]of t.entries()){const c=(await n(o.moduleUrl))[o.exportName];if(typeof c!="function")throw new Error(`Python extension ${o.moduleUrl} has no function export "${o.exportName}".`);const l=await c()??{},d=Object.entries(l.files??{}),u=d.length?lg(o,l,i):void 0,f=d.map(([p,h])=>[dg(o,u,p),h]);for(const[p,h]of Object.entries(l.jsModules??{}))e.registerJsModule(p,h);for(const[p,h]of f)e.FS.mkdirTree(p.slice(0,p.lastIndexOf("/"))||"/"),e.FS.writeFile(p,h);u&&e.runPython(`import sys
if ${JSON.stringify(u)} not in sys.path: sys.path.insert(0, ${JSON.stringify(u)})`);for(const p of l.provides??[])r.add(ve(p));for(const p of l.imports??(l.provides??[]).map(h=>h.replace(/-/g,"_")))s.add(p)}return{packages:r,imports:s}}function fg(e){const t={};for(const[n,r]of e){const s=n.toLowerCase(),i=t[s];t[s]=i===void 0?r:Array.isArray(i)?[...i,r]:[i,r]}return t}const pg=e=>JSON.stringify(Object.entries(e.headers??{}));function dc(e){const t=e.handle,n=e.disconnect,r=e.close,s={interface:e.interface,app:String(e.label),port:Number(e.port)};let i=1;return{spec:s,handle:a=>new Promise((c,l)=>{const d=i++;let u,f=!1;const p={head(h,g){u=pu(()=>{f||n(d)}),c({status:h,headers:fg(JSON.parse(g)),body:u.stream})},chunk(h){if(!(!u||u.push(h.slice())))return u.ready()},end(h){f=!0,h?u?.fail(new Error(h)):u?.end()}};t(d,a.method,a.url,pg(a),a.body??void 0,p).then(()=>{u||l(new Error("The Python app finished without a response."))},h=>{u?u.fail(h):l(h)})}),async close(){try{await r()}finally{e.destroy?.()}}}}async function hg(e,t){const n=e.pyimport("bfwc.serve").start_server;return dc(await n(t.interface,t.app,t.port,!!t.factory,t.appDir))}async function mg(e){const t=e.pyimport("bfwc.serve").start_requested;return dc(await t())}const gg=new TextEncoder;function $g(e,t,n,r){let s=!1,i;const o=()=>{s||(s=!0,r?.())};return n.then(a=>{if(s)return void a?.body.cancel().catch(()=>{});if(!a)return e({type:"response-head",reqId:t,head:null}),o();e({type:"response-head",reqId:t,head:hu(a)}),i=mu(a.body,{chunk:c=>e({type:"response-chunk",reqId:t,data:c}),end:c=>{e(c?{type:"response-end",reqId:t,error:c}:{type:"response-end",reqId:t}),o()}})},a=>{s||(e({type:"response-head",reqId:t,head:{status:500,headers:{"content-type":"text/plain"}}}),e({type:"response-chunk",reqId:t,data:gg.encode(String(a instanceof Error?a.stack:a))}),e({type:"response-end",reqId:t}),o())}),()=>{i?.(),o()}}const yg=e=>Er(502,`Nothing is listening on port ${e}.`);function bg(e){const t=new Set,n=new Map;return{taken:t,receive(r){switch(r.type){case"ports":for(const s of r.open)t.add(s);for(const s of r.closed)e.handlerFor(s)||t.delete(s);return!0;case"http-request":{const{reqId:s}=r,i=e.handlerFor(r.port),o=i?i(r.request):Promise.resolve(yg(r.port));return n.set(s,$g(e.post,s,o,()=>n.delete(s))),!0}case"request-cancel":return n.get(r.reqId)?.(),!0;case"listen-failed":return e.onListenFailed(r.port,r.message,r.id),!0;case"listened":return e.onListened?.(r.port,r.id),!0;default:return!1}},cancelAll(){for(const r of[...n.values()])r();n.clear()}}}const wg=1024*1024,Re=2*1024*1024,vg=32*1024*1024;class _g{reader;byteLength;windows=new Map;cached=0;blob;constructor(t,n){this.reader=n,this.blob=t,this.byteLength=t.size}read(t,n){if(!this.blob)throw new Error("These pack contents were released.");if(t<0||t+n>this.byteLength)throw new RangeError("Read outside the pack contents.");if(n===0)return new Uint8Array(0);if(n>Re)return this.fetch(t,t+n);const r=Math.floor(t/Re),s=Math.floor((t+n-1)/Re);if(r===s){const a=t-r*Re;return this.window(r).subarray(a,a+n)}const i=new Uint8Array(n),o=this.window(r).subarray(t-r*Re);return i.set(o),i.set(this.window(s).subarray(0,n-o.length),o.length),i}release(){this.windows.clear(),this.cached=0,this.blob=void 0}fetch(t,n){try{return new Uint8Array(this.reader.readAsArrayBuffer(this.blob.slice(t,n)))}catch(r){const s=r instanceof Error?r.message:String(r);throw new Error(`The project files could not be read: the browser could not store the project files (${(this.byteLength/wg).toFixed(1)} MB) in its file store, so this process cannot open them. Free browser storage or reduce the project size. (${s})`,{cause:r})}}window(t){const n=this.windows.get(t);if(n)return this.windows.delete(t),this.windows.set(t,n),n;const r=this.fetch(t*Re,Math.min((t+1)*Re,this.byteLength));this.windows.set(t,r),this.cached+=r.length;for(const[s,i]of this.windows){if(this.cached<=vg||s===t)break;this.windows.delete(s),this.cached-=i.length}return r}}function eo(e,t=globalThis){if(typeof t.Blob!="function"||!(e instanceof t.Blob))throw new Error("The snapshot carries its file contents in a form this process cannot read (expected a Blob).");if(typeof t.FileReaderSync!="function")throw new Error("This process cannot read the project files: it has no FileReaderSync (only a Worker does).");return new _g(e,new t.FileReaderSync)}function Os(e,t){let n=new na,r,s,i,o,a=!1;const c=g=>{if(!a){r?.flush(),a=!0,i!==void 0&&e({type:"unlisten",port:i});for(const $ of o?.listening??[])e({type:"unlisten",port:$});o?.closeAll(),e({type:"exit",code:g})}},l={post:e,io:{stdout:g=>!a&&e({type:"stdout",data:g}),stderr:g=>!a&&e({type:"stderr",data:g})},get exited(){return a},exit:c,mounted(g){n=void 0,r=g},get takenPorts(){return u.taken}},d=async(g,$=ya(g))=>{const m=s;s=void 0,u.cancelAll();try{o?.stop()}catch{}try{await m?.close()}finally{c($)}},u=bg({post:e,handlerFor:g=>s&&g===i?s.handle:o?.handlerFor(g),onListenFailed(g){if(g===i)i=void 0;else if(!o?.listening.has(g))return;l.io.stderr(f.addressInUse(g)),d("SIGTERM",1)}}),f=t(l),p=g=>{n?ra(n,g):r?.apply(g)};async function h(g){const{snapshot:$}=g;$.pack?oi(n,$,eo):p($.ops);for(const _ of g.ports)u.taken.add(_);const m=f.plan(g,n);if(!m.ok)return l.io.stderr(m.message),c(m.code);if(m.port!==void 0&&u.taken.has(m.port))return l.io.stderr(f.addressInUse(m.port)),c(1);const y=await m.run(n);if(y.kind==="exited")return c(y.code);if(y.kind==="running")return o=y.ports,c(await y.done);const{port:b}=y.server;if(a||u.taken.has(b))return await y.server.close(),a||l.io.stderr(f.addressInUse(b)),c(1);s=y.server,i=b,u.taken.add(b),e({type:"listen",port:b}),l.io.stderr(y.banner)}return{receive(g){if(!(u.receive(g)||f.receive?.(g)))switch(g.type){case"prime":return oi(n,g.snapshot,eo),e({type:"primed"});case"start":h(g).catch($=>{l.io.stderr(`${$ instanceof Error?$.stack??$.message:String($)}
`),c(1)});return;case"fs":return p(g.ops);case"kill":return void d(g.signal);case"stdin":return f.stdin?.(g.data);case"socket-open":case"socket-accept":return e({type:"socket-close",connId:g.connId});default:return}}}}const kg=String.raw`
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
`,Eg=String.raw`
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
`,Sg=String.raw`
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
`,Tg=String.raw`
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
`,xg=String.raw`
import os

ARTIFACT_DIR = ${JSON.stringify(Dr)}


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
`,Og=String.raw`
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
`,Ag=String.raw`
class UvicornWorker:
    """Named by gunicorn's -k option; the runtime reads it from the command line and serves ASGI."""
`,Pg=String.raw`
"""The browser runtime serves WSGI apps itself; gunicorn is importable but never runs."""
__version__ = "0.0.0+bfwc"
version_info = (0, 0, 0)
`,tr="/opt/bfwc",Cg={"bfwc/__init__.py":"","bfwc/run.py":kg,"bfwc/serve.py":Eg,"bfwc/threads.py":Tg,"bfwc/training.py":xg,"bfwc/vsocket.py":Sg,"uvicorn/__init__.py":Og,"uvicorn/workers.py":Ag,"gunicorn/__init__.py":Pg};function Rg(e){for(const[t,n]of Object.entries(Cg)){const r=`${tr}/${t}`;e.FS.mkdirTree(r.slice(0,r.lastIndexOf("/"))),e.FS.writeFile(r,n)}e.runPython(`import sys
if ${JSON.stringify(tr)} not in sys.path: sys.path.insert(0, ${JSON.stringify(tr)})`)}const Ig=new TextDecoder;function As(e,t){return n=>{const r=B(t,n);if(!(!e.FS.analyzePath(r).exists||e.FS.isDir(e.FS.stat(r).mode)))return Ig.decode(e.FS.readFile(r))}}const uc=e=>e.map(_s).filter(t=>!!t),fc=e=>[e.PIP_INDEX_URL,...(e.PIP_EXTRA_INDEX_URL??"").split(/\s+/)].filter(t=>!!t);async function nr(e,t,n,r){const s=e.toPy({kind:t,target:n,argv:[...r]});try{const i=await e.runPythonAsync(`from bfwc.run import run_main
run_main(kind, target, argv)`,{globals:s});return i==="serve"?"serve":typeof i=="number"?i:0}finally{s.destroy?.()}}async function to(e,t,n){if(t)try{const r=e.pyimport("pyodide.code").find_imports,s=r(t),i=s.toJs?.()??[];s.destroy?.();const o=i.filter(a=>!n.provided.imports.has(a.split(".")[0]));if(!o.length)return;await e.loadPackagesFromImports(o.map(a=>`import ${a}`).join(`
`),{messageCallback:()=>{},errorCallback:a=>n.io.stderr(`${a}
`)})}catch(r){n.io.stderr(`${r instanceof Error?r.message:String(r)}
`)}}async function Ng(e,t,n){const r=o=>n.io.stderr(`${o}
`),s=o=>o.declined.forEach(({reason:a})=>r(`Declined: ${a}`));for(const o of n.installs)try{s(await jr(e,uc(o.specs),{indexUrls:o.indexUrls,log:r,provided:n.provided.packages}))}catch(a){r(`Warning: could not repeat this session's earlier pip install of ${o.specs.join(" ")}: ${a instanceof Error?a.message.trim().split(`
`).pop():String(a)}`)}const i=Es(As(e,n.cwd),t);i.length&&s(await jr(e,i,{indexUrls:fc(n.env),log:r,provided:n.provided.packages})),e.pyimport("bfwc.threads").install()}async function Dg(e,t,n){const r=As(e,n.cwd),s=t.projects.flatMap(l=>{const d=B(n.cwd,l),u=Es(r,d);return u.length||n.io.stderr(`${l}: no dependencies declared (pyproject.toml [project] dependencies or requirements.txt); its own code runs from the project directory as is.
`),u}),i=[...uc(t.packages),...t.files.flatMap(l=>ks(r,B(n.cwd,l))),...s],o=[...t.indexUrls,...fc(n.env)],a=await jr(e,i,{indexUrls:o,log:l=>n.io.stderr(`${l}
`),provided:n.provided.packages});for(const l of Zm(a))(l.startsWith("Declined")?n.io.stderr:n.io.stdout)(`${l}
`);const c=i.filter(l=>a.installed.includes(l.name)).map(l=>l.spec);return c.length&&n.io.installed?.({specs:c,indexUrls:o}),a.declined.length?1:0}async function jg(e,t,n){const r=a=>({kind:"exited",code:a});if(t.kind==="install")return e.pyimport("bfwc.threads").install(),r(await Dg(e,t,n));const s=t.kind==="serve"&&t.server.appDir?B(n.cwd,t.server.appDir):n.cwd;if(await Ng(e,s,n),t.kind==="serve")return{kind:"serving",server:await hg(e,t.server)};const i=As(e,n.cwd);let o;return t.kind==="script"?(await to(e,i(t.path),n),o=await nr(e,"script",t.path,t.argv)):t.kind==="code"?(await to(e,t.code,n),o=await nr(e,"code",t.code,t.argv)):o=await nr(e,"module",t.module,t.argv),o==="serve"?{kind:"serving",server:await mg(e)}:r(o)}const Lg=new Set(["socket-data","socket-ack","socket-close","dial-result","dial-data","dial-ack","dial-close"]);function Mg(e){return Lg.has(e.type)}function Ps(e){const t=Ug(e);return{dial:n=>t.dial(n),receive(n){return!Mg(n)||!n.type.startsWith("dial")?!1:(t.receive(n),!0)}}}function Ug(e){const t=new Rr("socket",e),n=new Rr("dial",e),r=new Map;let s=1;const i=o=>{const a=s++;return e({type:"dial",connId:a,...o}),new Promise(c=>{r.set(a,l=>{if(!l)return c(void 0);const[d,u]=un();n.add(a,d),c(u)})})};return{upgraded(o,a,c){if(!c)return e({type:"socket-close",connId:o});const[l,d]=un();t.add(o,l),c(a,d)},accepted(o,a){if(!a)return e({type:"socket-close",connId:o});t.add(o,yu(a.accept))},dial:o=>i({port:o}),dialUpgrade:(o,a)=>i({port:o,upgrade:a}),receive(o){if(o.type==="dial-result"){const a=r.get(o.connId);return r.delete(o.connId),a?.(o.ok)}if(t.owns(o))return t.receive(o);if(n.owns(o))return n.receive(o)}}}const pc=64*1024;class qg{channel;highWaterMark;queue=[];unacked=0;ended=!1;constructor(t,n,r=pc){this.channel=t,this.highWaterMark=r,t.manualFlowControl(),t.onData(s=>{this.queue.push(s),n()}),t.onConsumed(s=>{this.unacked=Math.max(0,this.unacked-s),this.unacked<=this.highWaterMark&&n()}),t.onClose(()=>{this.ended=!0,n()})}get writable(){return this.unacked<=this.highWaterMark}tryRecv(t){const n=this.queue.shift();if(!n)return this.ended?null:void 0;const r=n.byteLength>t?n.subarray(0,t):n;return r!==n&&this.queue.unshift(n.subarray(t)),this.channel.closed||this.channel.consumed(r.byteLength),r}send(t){this.channel.send(t),this.unacked+=t.byteLength}close(){this.ended=!0,this.queue.length=0,this.channel.close()}}const Bg=new Set(["localhost","127.0.0.1","::1","0.0.0.0",""]),no=e=>{const t=e.wakeReader;e.wakeReader=void 0,t?.();for(const n of e.wakeSenders.splice(0))n()};function Fg(e,t=pc){const n=new Map;let r=1;const s=i=>{const o=n.get(i);if(!o)throw new Error(`Bad file descriptor: connection ${i} is closed.`);return o};return{async connect(i,o){if(!Bg.has(i.toLowerCase()))throw new Error(`connect ECONNREFUSED ${i}:${o} (only localhost is reachable in the browser runtime)`);const a=await e(o);if(!a)throw new Error(`connect ECONNREFUSED ${i}:${o}`);const c=r++,l={wakeSenders:[]},d=Object.assign(l,{endpoint:new qg(a,()=>no(l),t)});return n.set(c,d),c},async send(i,o){const a=s(i),{endpoint:c}=a;if(c.ended)throw new Error("Broken pipe: the connection is closed.");for(c.send(o);!c.writable&&!c.ended;)await new Promise(l=>a.wakeSenders.push(l))},async recv(i,o){const a=s(i);for(;;){const c=a.endpoint.tryRecv(o);if(c!==void 0)return c;await new Promise(l=>a.wakeReader=l)}},close(i){const o=n.get(i);o&&(o.endpoint.close(),no(o),n.delete(i))}}}function Wg(e){const t=Ps(e);return{transport:Fg(n=>t.dial(n)),receive:n=>t.receive(n)}}const Gg="_bfwc_tcp",rn="timeout",ro=e=>new Promise(t=>setTimeout(()=>t(rn),e));function Hg(e){const t=new Map;return{async connect(n,r,s){const i=e.connect(n,r);if(s==null)return i;const o=await Promise.race([i,ro(s)]);if(o===rn)throw i.then(a=>e.close(a),()=>{}),new Error("timed out");return o},send:(n,r)=>Promise.resolve(e.send(n,r.slice())),async recv(n,r,s){const i=t.get(n)??e.recv(n,r);t.set(n,i);const o=s==null?await i:await Promise.race([i,ro(s)]);return o===rn?rn:(t.delete(n),o??void 0)},shutdown:n=>e.shutdown?.(n),close(n){t.delete(n),e.close(n)}}}function zg(e,t){e.registerJsModule(Gg,Hg(t)),e.runPython(`import bfwc.vsocket
bfwc.vsocket.install()`)}const Vg="_bfwc_training",Kg=50,Yg=12e4;function*hc(e,t,n=""){for(const r of e.readdir(t)){if(r==="."||r==="..")continue;const s=`${t}/${r}`,i=n?`${n}/${r}`:r,{mode:o}=e.lstat(s);e.isLink(o)||(e.isDir(o)?yield*hc(e,s,i):e.isFile(o)&&(yield[i,s]))}}const Qg=e=>e.analyzePath(Dr).exists?[...hc(e,Dr)]:[];function Jg(e){let t=!1,n,r=0,s=0;const i=new Map;async function o(a=!1){if(!n)return{ok:!1,error:"Not a training process.",confirmed:!1};const{py:c,options:l}=n,d=++r;let u;try{if(u=Qg(c.FS),a&&u.length===0)return{ok:!0,confirmed:!1};for(const[p,h]of u){const g=c.FS.readFile(h);e({type:"training-artifact",saveId:d,path:p,bytes:g},[g.buffer])}}catch(p){return{ok:!1,error:`Could not read the artifacts: ${p instanceof Error?p.message:String(p)}`,confirmed:!1}}const f=l.acks?new Promise(p=>{i.set(d,p),setTimeout(()=>i.get(d)===p&&(i.delete(d),p({ok:!1,error:"The page did not acknowledge the save.",confirmed:!1})),Yg)}):void 0;return e({type:"training-saved",saveId:d,files:u.length}),f??{ok:!0,confirmed:!1}}return{receive(a){return Mm(a)?a.type==="checkpoint"?(t=!0,!0):(i.get(a.saveId)?.(a.superseded?{ok:!0,confirmed:!1,superseded:!0}:{ok:a.ok,error:a.error,confirmed:a.ok}),i.delete(a.saveId),!0):!1},install(a,c){n={py:a,options:c,cell:c.flag?new Int32Array(c.flag):void 0};const l=n.cell;a.registerJsModule(Vg,{checkpoint_requested:()=>t||l!==void 0&&Atomics.load(l,0)!==0,should_yield:()=>{if(l||t)return!1;const d=Date.now();return d-s<Kg?!1:(s=d,!0)},tick:()=>new Promise(d=>setTimeout(d,0)),save:()=>o().then(d=>({error:d.ok?"":d.error??"The save failed.",confirmed:d.confirmed}))})},async saveAtExit(a){if(!n)return;const c=await o(!0);c.ok||a(`bfwc.training: the artifacts were not saved: ${c.error??"unknown error"}
`)}}}const Xg=e=>`[Errno 98] error while attempting to bind on address ('0.0.0.0', ${e}): address already in use
`,Zg=e=>/fatal error/i.test(e instanceof Error?e.message:String(e));function jw(e){const t=[],n=new TextDecoder,r=e.tcp?void 0:Wg(e.post),s=e.tcp??r.transport,i=Jg((a,c)=>e.post(a,c)),o=a=>t.push(...a.split(/(?<=\n)/).filter(Boolean));return Os(e.post,a=>{async function c(d,u){const f={...d.env,PYTHONDONTWRITEBYTECODE:"1",PYTHONUNBUFFERED:"1",PWD:Wt(d.cwd)},p=await e.loadPyodide({indexURL:d.python?.indexURL,env:f}),h=_=>({write:E=>(a.io[_](E.slice()),E.length),isatty:!1});p.setStdout(h("stdout")),p.setStderr(h("stderr")),p.setStdin({stdin:()=>t.shift()??null,isatty:!1}),Rg(p),zg(p,s);const g=d.python?.training;g&&i.install(p,g);const $=await ug(p,d.python?.extensions??[],e.importModule??lc);sg(u,p.FS);const m=cg(p.FS,_=>{a.exited||e.post({type:"fs",ops:_})});a.mounted({apply:_=>m.quietly(()=>ig(p.FS,_)),flush:()=>m.flush()});const y=p.pyimport("bfwc.run").bootstrap,b=p.toPy(f);try{y(b,Wt(d.cwd))}finally{b.destroy?.()}return{py:p,provided:$}}async function l(d,u,f){const{py:p,provided:h}=await c(d,f);if(a.exited)return{kind:"exited",code:0};const g=await jg(p,u,{cwd:Wt(d.cwd),env:d.env,io:{stdout:a.io.stdout,stderr:a.io.stderr,installed:m=>e.post({type:"python-installed",...m})},installs:d.python?.installs??[],provided:h});if(g.kind==="exited")return i.saveAtExit(a.io.stderr).then(()=>g);const $=g.server;return{kind:"serving",server:{port:$.spec.port,handle:e$($,a),close:()=>$.close()},banner:`Serving ${$.spec.interface.toUpperCase()} app ${$.spec.app} on http://localhost:${$.spec.port} (request-driven)
`}}return{addressInUse:Xg,plan(d){const u=Do(d.command,d.args,d.env);if(!u.ok)return{ok:!1,message:`${d.command}: ${u.reason}
`,code:2};const f=il(u.invocation,Wt);return{ok:!0,port:f.kind==="serve"?f.server.port:void 0,run:p=>l(d,f,p)}},stdin:d=>o(d===null?n.decode():typeof d=="string"?d:n.decode(d,{stream:!0})),receive:d=>i.receive(d)||!!r?.receive(d)}})}function e$(e,t){return n=>e.handle(n).catch(r=>{throw Zg(r)&&(t.io.stderr(`${r instanceof Error?r.message:String(r)}
`),t.exit(1)),r})}function t$(e,t,n=[],r=!1){if(e.type!=="application"&&e.type!=="training")return{ok:!1,reason:`The python runtime runs application and training services; "${e.id}" is a ${e.type} service.`};if(e.type==="training"&&!r)return{ok:!1,reason:`Training service "${e.id}": this runtime has no training channel (createPythonProcessKind({ training }) passed to createPythonProvider as \`training\`), so it could neither checkpoint nor keep its artifacts.`};if(se(e).kind==="query")return{ok:!1,reason:`"query" readiness is for databases; service "${e.id}" runs on python.`};const s=e.command;if(!s||!hr(s))return{ok:!1,reason:`Service "${e.id}": "${s??""}" is not a Python command (python, pip, uvicorn, gunicorn, hypercorn, waitress-serve, flask, fastapi).`};const i=Do(s,e.args??[],e.env??{});if(!i.ok)return{ok:!1,reason:`Service "${e.id}": ${i.reason}`};if(e.type==="training"&&i.invocation.kind!=="script"&&i.invocation.kind!=="code"&&i.invocation.kind!=="module")return{ok:!1,reason:`Training service "${e.id}" runs a Python entry point (python train.py), not a server or an install.`};if(t){const o=B("/",e.root??"/"),a=i.invocation.kind==="serve"&&i.invocation.server.appDir?B(o,i.invocation.server.appDir):o;try{const{declined:c}=oc(Es(l=>t.readText(l),a),new Set(n.map(ve)));if(c.length)return{ok:!1,reason:`Service "${e.id}" needs native-only packages: ${c.map(l=>l.reason).join(" ")}`}}catch(c){return{ok:!1,reason:`Service "${e.id}": ${c instanceof Error?c.message:String(c)}`}}}return{ok:!0}}function Lw(e,t={}){const n=t.training,{start:r}=tt(e,{...t,controls:(s,i)=>s.type==="training"&&n?.canCheckpoint&&n.granted(i.pid)?{checkpoint:async()=>{n.checkpoint(i.pid)}}:t.controls?.(s,i)});return{id:"python",accepts:s=>t$(s,t.fs,t.provides,n!==void 0),start(s,i){if(s.type!=="training")return r(s,i);if(!n)throw new Error(`Training service "${s.id}": this runtime has no training channel.`);if(!i.projectId)throw new Error(`Training service "${s.id}": the start context has no application projectId to keep its artifacts under.`);const o=n.expect(i.security,{specProjectId:i.projectId,serviceId:s.id});try{return r(s,i)}finally{o()}}}}const Mr="3.1.62",n$="8.3",mc={"8.1":"8.1.34","8.2":"8.2.35","8.3":"8.3.36","8.4":"8.4.27"},so=Object.keys(mc),r$="https://cdn.jsdelivr.net/npm/",s$=e=>e.endsWith("/")?e:`${e}/`;function kn(e){const t=e??n$;if(!so.includes(t))throw new Error(`PHP ${t} is not available in the browser runtime (php-wasm ${Mr} builds ${so.join(", ")}).`);return t}function i$(e,t,n){const r=s$(e);return{universal:`${r}@php-wasm/universal@${Mr}/+esm`,loader:`${r}@php-wasm/web-${t.replace(".","-")}@${Mr}/${n}/php_${t.replace(".","_")}.js`}}let ct;async function Mw(e={}){const t=kn(e.phpVersion),n="Suspending"in WebAssembly?"jspi":"asyncify",r=i$(e.baseUrl??r$,t,n),s=`${r.universal} ${r.loader}`;if(ct?.key!==s){const d=Promise.all([import(r.universal),import(r.loader)]);ct={key:s,load:d},d.catch(()=>{ct?.load===d&&(ct=void 0)})}const[i,o]=await ct.load,a=globalThis;a.setImmediate??=d=>setTimeout(d,0);const c=await i.loadPHPRuntime(o,{phpWasmAsyncMode:n,websocket:{}}),l=new i.PHP(c);return{php:l,module:l[i.__private__dont__use]}}function Cs(...e){const t=e.filter(n=>!!n);return t.length?t.map(n=>`(?:${n})`).join("|"):void 0}const Rs={route:(e,t)=>({kind:"node",command:e,args:t}),startOptions:()=>({}),receive:()=>!1,exited:()=>{}},Gt="php";function o$(e){const t=e;if(!(typeof t.phpVersion!="string"||!/^\d+\.\d+\.\d+/.test(t.phpVersion)||!Array.isArray(t.extensions)||t.extensions.length>500)&&t.extensions.every(n=>typeof n=="string"&&n.length<64))return{phpVersion:t.phpVersion,extensions:new Set(t.extensions.map(n=>n.toLowerCase()))}}function Uw(e={},t=Rs){let n;return{platform:{current:()=>n},foreignCommands:Cs(ol,t.foreignCommands),route(r,s,i){if(mr(r))return{kind:Gt,command:r,args:s};const o=vs(r,s,i,mr);return o?{kind:Gt,...o}:t.route(r,s,i)},startOptions:(r,s)=>r===Gt?{php:{...e}}:t.startOptions(r,s),receive(r,s,i){if(s?.type!=="php-platform")return t.receive(r,s,i);const o=r===Gt&&i.applicationId===Ot?o$(s):void 0;return o&&(n=o),!0},exited:r=>t.exited(r)}}const a$=3,c$=64,l$=512;function d$(e){return typeof e=="string"?/[wa+]/.test(e):(e&a$)!==0||(e&(c$|l$))!==0}function gc(e,t){const{tracker:n,events:r}=cc(e,t),s=o=>ac(e,o),i={open:e.open,write:e.write,close:e.close,mkdir:e.mkdir,unlink:e.unlink,rmdir:e.rmdir,rename:e.rename,symlink:e.symlink};return e.open=function(o,a,c){const l=i.open.call(this,o,a,c);return d$(a)&&l.path&&r.openedForWrite(l.path),l},e.write=function(o,...a){const c=i.write.call(this,o,...a);return o.path&&r.written(o.path),c},e.close=function(o){const a=o.path;i.close.call(this,o),a&&r.closed(a)},e.mkdir=function(o,a){const c=i.mkdir.call(this,o,a);return r.madeDirectory(s(o)),c},e.unlink=function(o){i.unlink.call(this,o),r.deleted(s(o))},e.rmdir=function(o){i.rmdir.call(this,o),r.deleted(s(o))},e.rename=function(o,a){i.rename.call(this,o,a),r.moved(s(o),s(a))},e.symlink=function(o,a){const c=i.symlink.call(this,o,a);return r.symlinked(s(a)),c},n}const Ur=e=>`'${e.replace(/\\/g,"\\\\").replace(/'/g,"\\'")}'`;function Qe(e,t){return e==null?"null":typeof e=="boolean"||typeof e=="number"?JSON.stringify(e):typeof e=="string"?t?.(e)??Ur(e):Array.isArray(e)?`[${e.map(n=>Qe(n,t)).join(", ")}]`:`[${Object.entries(e).map(([n,r])=>`${Qe(n)} => ${Qe(r,t)}`).join(", ")}]`}const u$=String.raw`<?php
// Generated by the BuilderForce WebContainers PHP runtime (composer install).
require_once __DIR__ . '/composer/ClassLoader.php';
require_once __DIR__ . '/composer/InstalledVersions.php';
return \Composer\Autoload\ClassLoader::bfwcBoot(require __DIR__ . '/composer/autoload_bfwc.php');
`,f$=String.raw`<?php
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
`,p$=String.raw`<?php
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
`,h$=/^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_\x80-￿][A-Za-z0-9_\x80-￿]*)/gm,m$=/^\s*namespace\s+([A-Za-z_\\][A-Za-z0-9_\\]*)\s*[;{]/m;function g$(e){const t=e.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*(\/\/|#).*$/gm,""),n=m$.exec(t)?.[1];return[...t.matchAll(h$)].map(r=>n?`${n}\\${r[2]}`:r[2])}function rr(e,t,n,r,s){if(!s)return;const i=a=>N(n,r,a);for(const[a,c]of Object.entries(s["psr-4"]??{}))(e.psr4[a]??=[]).push(...[c].flat().map(i));for(const[a,c]of Object.entries(s["psr-0"]??{}))(e.psr0[a]??=[]).push(...[c].flat().map(i));for(const a of s.files??[])e.files.push(i(a));const o=(s["exclude-from-classmap"]??[]).map(i);for(const a of s.classmap??[]){const c=i(a),l=t.isDir(c)?t.list(c).filter(d=>/\.(php|inc|hh)$/.test(d)):[c];for(const d of l)if(!o.some(u=>d.startsWith(u)))for(const u of g$(t.read(d)??""))e.classmap[u]??=d}}const $$=e=>t=>t===e||t.startsWith(`${e}/`)?`$baseDir . ${Qe(t.slice(e.length))}`:void 0;function y$(e){const t=new Map(e.map(i=>[i.name.toLowerCase(),i])),n=new Set,r=[],s=(i,o)=>{const a=i.name.toLowerCase();if(!(n.has(a)||o.has(a))){o.add(a);for(const c of Object.keys(i.require??{}).sort()){const l=t.get(c.toLowerCase());l&&s(l,o)}o.delete(a),n.add(a),r.push(i)}};for(const i of[...e].sort((o,a)=>o.name.localeCompare(a.name)))s(i,new Set);return r}function io(e,t,n,r,s){const i={psr4:{},psr0:{},classmap:{},files:[]};rr(i,e,t,"",n.autoload),s.dev&&rr(i,e,t,"",n["autoload-dev"]);const o=i.files.splice(0);for(const u of y$(r))rr(i,e,t,`vendor/${u.name}`,u.autoload);i.files.push(...o);const a=N(t,"vendor"),c=$$(t);e.write(N(a,"autoload.php"),u$),e.write(N(a,"composer/ClassLoader.php"),f$),e.write(N(a,"composer/InstalledVersions.php"),p$),e.write(N(a,"composer/autoload_bfwc.php"),`<?php
// Generated by the BuilderForce WebContainers PHP runtime.
$baseDir = dirname(__DIR__, 2);
return ${Qe(i,c)};
`),e.write(N(a,"composer/installed.json"),`${JSON.stringify({packages:r,dev:s.dev,"dev-package-names":[...s.devPackages]},null,4)}
`);const l=Object.fromEntries(r.map(u=>[u.name,{pretty_version:u.version,version:u.version_normalized??u.version,reference:u.dist?.reference??u.source?.reference??null,type:u.type??"library",install_path:N(a,u.name),aliases:[],dev_requirement:s.devPackages.has(u.name)}])),d={name:n.name??"__root__",pretty_version:n.version??"dev-main",version:n.version??"dev-main",reference:null,type:"project",install_path:t,aliases:[],dev:s.dev};e.write(N(a,"composer/installed.php"),`<?php
$baseDir = dirname(__DIR__, 2);
return ${Qe({root:d,versions:{...l,[d.name]:{...d,dev_requirement:!1}}},c)};
`)}const Ze={dev:0,alpha:1,beta:2,RC:3,stable:4},oo=/^[._-]?(stable|beta|b|RC|rc|alpha|a|patch|pl|p|dev)((?:[.-]?\d+)*)$/;function nt(e){const t=e.trim().replace(/^v(?=\d)/i,"");if(/^dev-/i.test(t))return{parts:[],stability:"dev",pre:0,branch:t.toLowerCase()};const n=/^(\d+)(?:\.(\d+|[x*]))?(?:\.(\d+|[x*]))?(?:\.(\d+|[x*]))?(.*)$/i.exec(t);if(!n)return;const r=[n[1],n[2],n[3],n[4]].map(c=>c===void 0?0:/[x*]/i.test(c)?9999999:Number(c)),s=n[5]??"";if(!s)return{parts:r,stability:"stable",pre:0};const i=oo.exec(s.replace(/^-?(?=[a-z])/i,"-"))??oo.exec(s);if(!i)return;const o=i[1].toLowerCase(),a=o==="dev"?"dev":o==="rc"?"RC":o.startsWith("b")?"beta":o.startsWith("a")?"alpha":"stable";return{parts:r,stability:/-dev$/i.test(s)?"dev":a,pre:Number((i[2]??"").replace(/\D/g,"")||0)}}function Oe(e,t){if(e.branch||t.branch)return e.branch&&t.branch?e.branch.localeCompare(t.branch):e.branch?-1:1;for(let n=0;n<4;n++)if(e.parts[n]!==t.parts[n])return e.parts[n]-t.parts[n];return Ze[e.stability]-Ze[t.stability]||e.pre-t.pre}const ao=(e,t)=>Ze[e.stability]>=Ze[t];function $c(e){const t=(e??"stable").toLowerCase();return t==="rc"?"RC":["dev","alpha","beta","stable"].find(n=>n===t)??"stable"}const oe=(e,t="dev")=>({parts:[...e,0,0,0,0].slice(0,4),stability:t,pre:0}),ht=e=>t=>!t.branch&&Oe(t,e)>=0,mt=e=>t=>!t.branch&&Oe(t,e)<0,sn=(e,t)=>n=>e(n)&&t(n),qr=e=>e.replace(/^v/i,"").split(/[-@+]/)[0].split(".").filter(t=>/^\d+$/.test(t)).map(Number);function b$(e){const t=/@(stable|rc|beta|alpha|dev)$/i.exec(e),n=t?e.slice(0,t.index):e,r=t?$c(t[1]):void 0,s=(u,f)=>({test:u,stability:r??f});if(n===""||n==="*"||/^[*x](\.[*x])*$/i.test(n))return s(()=>!0);if(/^dev-/i.test(n)){const u=n.toLowerCase();return s(f=>f.branch===u,"dev")}const i=/^(\^|~|>=|<=|>|<|!=|==|=)?\s*(.+)$/.exec(n);if(!i)return;const[,o="",a=""]=i,c=nt(a);if(!c)return;const l=c.stability==="stable"?void 0:c.stability,d=qr(a);if(/[*x]$/i.test(a.replace(/-dev$/i,""))&&o===""&&!/-dev$/i.test(a)){const u=d,f=[...u.slice(0,-1),(u[u.length-1]??-1)+1];return s(u.length?sn(ht(oe(u)),mt(oe(f))):()=>!0)}switch(o){case"^":{const u=d.findIndex(h=>h!==0),f=u===-1?Math.max(d.length-1,0):u,p=[...d.slice(0,f),(d[f]??0)+1];return s(sn(ht(oe(d,c.stability==="stable"?"dev":c.stability)),mt(oe(p))),l)}case"~":{const u=Math.max(d.length-2,0),f=[...d.slice(0,u),(d[u]??0)+1];return s(sn(ht(oe(d,c.stability==="stable"?"dev":c.stability)),mt(oe(f))),l)}case">=":return s(ht(c.stability==="stable"?oe(d):c),l);case">":return s(u=>!u.branch&&Oe(u,c)>0,l);case"<":return s(mt(c.stability==="stable"?oe(d):c),l);case"<=":return s(u=>!u.branch&&Oe(u,c)<=0,l);case"!=":return s(u=>u.branch!==void 0||Oe(u,c)!==0,l);default:return s(u=>!u.branch&&Oe(u,c)===0,l)}}const co=e=>e.reduce((t,n)=>n&&(!t||Ze[n]<Ze[t])?n:t,void 0);function Is(e){const t=e.trim().split(/\s*\|\|?\s*/),n=[];for(const r of t){const s=r.replace(/(\^|~|>=|<=|>|<|!=|==|=)\s+/g,"$1").trim(),i=/^(\S+)\s+-\s+(\S+)$/.exec(s);if(i){const c=nt(i[1]),l=qr(i[2]);if(!c)return;const d=l.length<3?mt(oe([...l.slice(0,-1),l[l.length-1]+1])):u=>!u.branch&&Oe(u,oe(l,"stable"))<=0;n.push({test:sn(ht(oe(qr(i[1]))),d)});continue}const o=s.split(/\s*,\s*|\s+/).filter(Boolean).map(b$);if(!o.length||o.some(c=>!c))return;const a=o;n.push({test:c=>a.every(l=>l.test(c)),stability:co(a.map(c=>c.stability))})}return{test:r=>n.some(s=>s.test(r)),stability:co(n.map(r=>r.stability))}}function lo(e,t){const n=nt(e),r=Is(t);return!!n&&!!r&&r.test(n)}const sr={composer:"2.8.0","composer-plugin-api":"2.6.0","composer-runtime-api":"2.2.2"},w$=/^(?:php(?:-64bit|-ipv6|-zts|-debug)?|hhvm|(?:ext|lib)-[a-z0-9](?:[_.-]?[a-z0-9]+)*|composer(?:-(?:plugin|runtime)-api)?)$/,xt=e=>w$.test(e.toLowerCase()),v$="php-wasm's images have no pgsql/pdo_pgsql extension (and no libpq to build one); new PDO('pgsql:…') and the pg_* functions still work, on the runtime's pure-PHP driver (\\Bfwc\\Pgsql\\PDO), but a package that requires the extension itself is declined",uo={"zend-opcache":"zend opcache",opcache:"zend opcache"};function Ns(e,t,n){const r=e.toLowerCase();if(r==="php"||r==="php-zts"||r==="php-debug")return r!=="php"?`${e} is not available (php-wasm is a non-thread-safe release build).`:lo(n.phpVersion,t)?void 0:`PHP ${n.phpVersion} does not satisfy php ${t}.`;if(r==="php-64bit")return"php-64bit is not available (php-wasm is 32-bit).";if(r!=="php-ipv6"&&xt(r)){if(r==="hhvm")return"hhvm is not available (the runtime is PHP on php-wasm).";if(Object.hasOwn(sr,r))return lo(sr[r],t)?void 0:`${e} ${t} is not provided (the runtime's installer answers as ${e} ${sr[r]}).`;if(r.startsWith("ext-")){const s=r.slice(4);return n.extensions.has(Object.hasOwn(uo,s)?uo[s]:s)?void 0:s==="pgsql"||s==="pdo_pgsql"?`ext-${s}: ${v$}.`:`ext-${s} is not in the php-wasm image (loaded: ${[...n.extensions].sort().join(", ")}).`}}}const _$=/^[a-z0-9](?:[_.-]?[a-z0-9]+)*\/[a-z0-9](?:(?:[_.]?|-{0,2})[a-z0-9]+)*$/;class Ds extends Error{}const yc=e=>_$.test(e)&&!bc(e),bc=e=>e.split("/").some(t=>t==="."||t===".."||t===""),js=(e,t)=>new Ds(`Invalid package name "${e}" in ${t}: Composer names are vendor/package, lower-case letters, digits and [_.-] separators.`);function et(e,t){const n=e.toLowerCase();if(xt(n)||yc(n))return n;throw js(e,t)}function Br(e,t){const n=typeof e=="string"?e.toLowerCase():"";if(yc(n))return n;throw js(String(e),t)}function ir(e,t){return N(e,"vendor",Br(t,"a vendor path"))}function k$(e){if(bc(e))throw js(e,"a repository URL");return e.split("/").map(encodeURIComponent).join("/")}function E$(e){const n=(Array.isArray(e.repositories)?e.repositories:Object.entries(e.repositories??{}).map(([r,s])=>s===!1?{type:`${r}: false`}:s)).map(r=>r).filter(r=>!(r?.type==="composer"&&typeof r.url=="string"&&/^https:\/\/(repo\.)?packagist\.org\/?$/.test(r.url))).map(r=>typeof r?.type=="string"?r.type:"unknown");if(n.length)return`composer.json declares repositories of type ${[...new Set(n)].join(", ")}, which the PHP runtime does not support (it installs from Packagist, or the host's php.composer.repositoryUrl, only).`}function fo(e){const t=[];for(const n of e){const r=/^([^:=\s]+)[:=](.+)$/.exec(n);r?t.push({name:et(r[1],"composer require"),constraint:r[2]}):!n.includes("/")&&t.length&&t[t.length-1].constraint===void 0?t[t.length-1].constraint=n:t.push({name:et(n,"composer require")})}return t}function S$(e,t){const n=new Map;for(const i of t.values())for(const o of[...Object.keys(i.replace??{}),...Object.keys(i.provide??{})])n.set(o.toLowerCase(),i.name);const r=new Set,s=Object.keys(e.require??{}).map(i=>i.toLowerCase());for(;s.length;){const i=s.shift(),o=t.get(i)??t.get(n.get(i)??"");!o||r.has(o.name)||(r.add(o.name),s.push(...Object.keys(o.require??{}).map(a=>a.toLowerCase())))}return r}function T$(e,t){return`${JSON.stringify({_readme:["This file locks the dependencies of your project to a known state","Written by the BuilderForce WebContainers PHP runtime"],...e,aliases:[],"minimum-stability":t.minimumStability,"stability-flags":{},"prefer-stable":t.preferStable,"prefer-lowest":!1,platform:{},"platform-dev":{},"plugin-api-version":"2.6.0"},null,4)}
`}class De extends Error{}const Fr=e=>nt(e.version_normalized??e.version),po=e=>Object.entries(e.require??{}).map(([t,n])=>({name:et(t,`${e.name}'s require`),constraint:n,from:e.name})),ho=e=>[...Object.keys(e.replace??{}),...Object.keys(e.provide??{})].map(t=>t.toLowerCase());function mo(e,t,n){return wc(e,t,n)[0]}function wc(e,t,n,r){const s=t.reduce((c,l)=>l.stability&&ao({stability:c},l.stability)?l.stability:c,n.minimumStability),i=e.map(c=>({pkg:c,version:Fr(c)})).filter(c=>!!c.version&&ao(c.version,s)&&t.every(l=>l.test(c.version))).sort((c,l)=>Oe(l.version,c.version)),o=n.preferStable?[...i.filter(c=>c.version.stability==="stable"),...i.filter(c=>c.version.stability!=="stable")]:i,a=r===void 0?-1:o.findIndex(c=>c.pkg.version===r);return a>0&&o.unshift(...o.splice(a,1)),o.map(c=>c.pkg)}function go(e,t){return t.map(n=>{const r=Is(n.constraint);if(!r)throw new De(`Cannot read the version constraint "${n.constraint}" on ${e} (required by ${n.from}).`);return r})}async function x$(e,t,n,r={}){const s=new Set(ho(r)),i={steps:n.maxSteps??2e4};let o="",a=-1;const c=(h,g)=>{h>=a&&(o=g,a=h)},l=new Map,d=async h=>(l.has(h)||l.set(h,await t.versions(h)),l.get(h)),u=h=>{const g=[{from:"root",conflict:r.conflict},...[...h.values()].map($=>({from:$.name,conflict:$.conflict}))];for(const{from:$,conflict:m}of g)for(const[y,b]of Object.entries(m??{})){const _=y.toLowerCase(),E=Is(b),S=h.get(_),I=S&&Fr(S);if(I&&E?.test(I))return`${$} conflicts with ${S.name} ${b}`;for(const A of h.values()){const M={...A.provide,...A.replace},U=Object.entries(M).find(([k])=>k.toLowerCase()===_)?.[1];if(U===void 0)continue;const x=nt(U==="self.version"?A.version_normalized??A.version:U.replace(/^[=\s]+/,""));if(x&&E?.test(x))return`${$} conflicts with ${_} ${b} (${A.name} ${U==="self.version"?"replaces/provides it":`provides ${U}`})`}}},f=async h=>{if(--i.steps<0)throw new De("Dependency resolution took too long; pin the conflicting packages in composer.json.");const g=new Map;for(const S of[...e,...[...h.values()].flatMap(po)])xt(S.name)||g.set(S.name,[...g.get(S.name)??[],S]);const $=new Set([...s,...[...h.values()].flatMap(ho)]);for(const[S,I]of h){const A=g.get(S)??[],M=Fr(I),U=go(S,A),x=A.find((k,R)=>!U[R].test(M));if(x){c(h.size,`${S} ${I.version} was chosen, but ${x.from} requires ${S} ${x.constraint}.`);return}}const m=u(h);if(m){c(h.size,`${m}.`);return}const y=[...g.keys()].filter(S=>!h.has(S)&&!$.has(S));let b;for(const S of y)if(await d(S)){b=S;break}if(b===void 0){if(!y.length)return h;const S=y[0];c(h.size,`Package ${S} (required by ${g.get(S).map(I=>I.from).join(", ")}) was not found in the repository, and no chosen package provides or replaces it.`);return}const _=g.get(b),E=wc(await d(b),go(b,_),n,n.preferred?.get(b));if(!E.length){c(h.size,`No version of ${b} satisfies ${_.map(S=>`${S.constraint} (required by ${S.from})`).join(" and ")} at minimum-stability ${n.minimumStability}.`);return}for(const S of E){const I=n.platform&&Object.entries(S.require??{}).map(([M,U])=>xt(M.toLowerCase())?Ns(M,U,n.platform):void 0).find(Boolean);if(I){c(h.size,`${S.name} ${S.version} is declined: ${I}`);continue}try{po(S)}catch(M){if(!(M instanceof Ds))throw M;c(h.size,`${S.name} ${S.version} is skipped: ${M.message}`);continue}const A=await f(new Map([...h,[b,S]]));if(A)return A}},p=await f(new Map);if(!p)throw new De(o||"No installable set of packages satisfies composer.json.");return{packages:p}}function O$(e,t){return[...Object.entries(e.require??{}),...t?[]:Object.entries(e["require-dev"]??{})].map(([r,s])=>({name:r.toLowerCase(),constraint:s,from:"root"}))}class Ge extends Error{}const A$=["pre-install-cmd","post-install-cmd","pre-update-cmd","post-update-cmd","post-autoload-dump","post-root-package-install","post-create-project-cmd"],Ht=(e,t)=>{try{return JSON.parse(e)}catch(n){throw new Ge(`${t} does not contain valid JSON: ${n instanceof Error?n.message:String(n)}`)}};function or(e,t,n,r){return[...Object.entries({...e.require,...n?e["require-dev"]:{}}).map(([o,a])=>({name:o,constraint:a,from:"your project"})),...t.flatMap(o=>Object.entries(o.require??{}).map(([a,c])=>({name:a,constraint:c,from:o.name})))].flatMap(({name:o,constraint:a,from:c})=>{const l=xt(o.toLowerCase())?Ns(o,a,r):void 0;return l?[`${c} requires ${o} ${a}: ${l}`]:[]})}async function P$(e,t){const{files:n,projectDir:r}=t,s=N(r,"composer.json"),i=N(r,"composer.lock"),o=N(r,"vendor/composer/installed.json"),a=n.read(s),c=n.read(i),l=!e.noDev;try{if(a===void 0&&e.command!=="require")throw new Ge(`Composer could not find a composer.json file in ${r}`);const d=Ht(a??"{}",s),u=E$(d);if(u)throw new Ge(u);for(const x of["require","require-dev","replace","provide","conflict"])for(const k of Object.keys(d[x]??{}))et(k,`composer.json ${x}`);const p=(()=>{const x=n.read(o);if(x===void 0)return{packages:[],devNames:[]};const k=Ht(x,o);for(const R of k.packages??[])Br(R.name,o);return{packages:k.packages??[],devNames:k["dev-package-names"]??[]}})();if(e.command==="dump-autoload"){const{packages:x,devNames:k}=p,R=new Set(k);return io(n,r,d,l?x:x.filter(T=>!R.has(T.name)),{dev:l,devPackages:l?R:new Set}),t.out(`Generating autoload files
Generated autoload files
`),0}const h={minimumStability:$c(d["minimum-stability"]),preferStable:!!d["prefer-stable"]};if(e.command==="require"){const x=e.dev?"require-dev":"require";for(const{name:k,constraint:R}of fo(e.packages)){let T=R;if(!T){const P=await t.source.versions(k),q=P?.filter(V=>e.ignorePlatformReqs||!or({},[V],!1,t.platform).length),w=q&&mo(q,[],h),C=!w&&P&&mo(P,[],h);if(C)throw new De(`${C.name} ${C.version} is declined: ${or({},[C],!1,t.platform).join("; ")}`);const j=w&&nt(w.version_normalized??w.version);if(!j||j.branch)throw new De(`Could not find a stable version of package ${k}.`);T=`^${j.parts[0]}.${j.parts[1]}`}d[x]={...d[x],[k]:T},t.err(`./composer.json has been updated (${k}: ${T})
`)}}const g=`${JSON.stringify(d,null,4)}
`;let $=e.command==="install"&&c!==void 0?Ht(c,i):void 0,m=!1;if($){t.err("Installing dependencies from lock file"+(l?" (including require-dev)":"")+`
`);for(const x of[...$.packages??[],...$["packages-dev"]??[]])Br(x.name,i);$["content-hash"]&&$["content-hash"]!==await t.contentHash(a??g)&&t.err("Warning: The lock file is not up to date with the latest changes in composer.json. Run `composer update`.\n")}else{t.err(e.command==="install"?`No composer.lock file present. Updating dependencies to latest instead of installing from lock file.
`:`Updating dependencies
`);const x=e.command==="require"?fo(e.packages).map(w=>w.name):e.packages.map(w=>et(w,"composer update")),k=x.length&&c!==void 0?Ht(c,i):void 0,R=new Map([...k?.packages??[],...k?.["packages-dev"]??[]].filter(w=>!x.includes(w.name)).map(w=>[w.name,w.version])),T=await x$(O$(d,!1),t.source,{...h,preferred:R,platform:e.ignorePlatformReqs?void 0:t.platform},d);for(const w of T.packages.values())t.err(`  - Locking ${w.name} (${w.version})
`);const P=S$(d,T.packages),q=[...T.packages.values()].sort((w,C)=>w.name.localeCompare(C.name));$={"content-hash":await t.contentHash(g),packages:q.filter(w=>P.has(w.name)),"packages-dev":q.filter(w=>!P.has(w.name))},m=!0}const y=[...$.packages??[],...l?$["packages-dev"]??[]:[]],b=new Set(l?($["packages-dev"]??[]).map(x=>x.name):[]),_=e.ignorePlatformReqs?[]:or(d,y,l,t.platform);if(_.length)throw new Ge(`Your requirements could not be resolved to an installable set of packages.
${_.map(x=>`  - Declined: ${x}`).join(`
`)}`);e.command==="require"&&n.write(s,g),m&&(n.write(i,T$($,h)),t.err(`Writing lock file
`));const E=new Map(p.packages.map(x=>[x.name,x])),S=(x,k)=>!!x&&x.version===k.version&&(x.dist?.reference??null)===(k.dist?.reference??null)&&n.isDir(ir(r,k.name)),I=y.filter(x=>!S(E.get(x.name),x)),A=[...E.keys()].filter(x=>!y.some(k=>k.name===x));t.err(`Package operations: ${I.length} install${I.length===1?"":"s"}, 0 updates, ${A.length} removal${A.length===1?"":"s"}
`);const M=[];for(const x of I){t.err(`  - Downloading ${x.name} (${x.version})
`);const k=await t.source.files(x);for(const R of k.keys())if(R.split("/").some(T=>T===".."||T==="."||T===""))throw new Ge(`${x.name} ${x.version} holds a file outside its directory ("${R}").`);M.push([x,k])}for(const x of A)n.remove(ir(r,x)),t.err(`  - Removing ${x}
`);for(const[x,k]of M){const R=ir(r,x.name);t.err(`  - Installing ${x.name} (${x.version})
`),n.remove(R);for(const[T,P]of k)n.write(N(R,T),P);x.type==="composer-plugin"&&t.err(`    ${x.name} is a Composer plugin; plugins do not run in the PHP runtime.
`)}!I.length&&!A.length&&t.err(`Nothing to install, update or remove
`),t.err(`Generating autoload files
`),io(n,r,d,y,{dev:l,devPackages:b});const U=A$.filter(x=>d.scripts?.[x]!==void 0);return U.length&&t.err(`Composer scripts do not run in the PHP runtime (${U.join(", ")}); run their commands yourself if needed.
`),0}catch(d){(e.command==="require"||e.command==="update")&&(a===void 0?n.remove(s):n.read(s)!==a&&n.write(s,a),c===void 0?n.remove(i):n.read(i)!==c&&n.write(i,c));const u=d instanceof De||d instanceof Ge||d instanceof Ds,f=d instanceof De?`Your requirements could not be resolved to an installable set of packages.
  `:"";return t.err(`${f}${d instanceof Error?d.message:String(d)}
`),u?2:1}}const C$="https://packagist.org/packages/{name}.json",R$="https://cdn.jsdelivr.net/gh/",I$="https://data.jsdelivr.com/v1/packages/gh/",N$={timeoutMs:6e4,attempts:3,backoffMs:[500,2e3]},D$=new Set([408,425,429,500,502,503,504]),j$=1e4;function L$(e){const t=[];let n={};for(const r of e){const s={...n};for(const[i,o]of Object.entries(r))o==="__unset"?delete s[i]:s[i]=o;t.push(s),n=s}return t}function M$(e,t){const n=t;if(n.package?.versions)return Object.values(n.package.versions).map(s=>({...s,name:e}));const r=n.packages?.[e];if(Array.isArray(r))return(n.minified?L$(r):r).map(s=>({...s,name:e}));if(r)return Object.values(r).map(s=>({...s,name:e}))}function $o(e){const t=e&&/^https:\/\/(?:api\.)?github\.com\/(?:repos\/)?([^/]+)\/([^/]+?)(?:\.git)?(?:\/|$)/.exec(e);return t?{owner:t[1],repo:t[2]}:void 0}const He={maxEntries:5e4,maxTotalBytes:256*1024*1024,maxEntryBytes:64*1024*1024},Wr=128*1024*1024;class pe extends Error{}function U$(e){const t=new na;try{Dd(t,e,"/",He)}catch(o){throw o instanceof Jt?new pe(o.message):o}const n=t.list(),r=new Set(n.map(o=>o.split("/")[1])),s=r.size===1&&n.every(o=>o.split("/").length>2)?`/${[...r][0]}/`:"/",i=new Map;for(const o of n){const a=t.readFile(o);i.set(o.slice(s.length),typeof a=="string"?new TextEncoder().encode(a):a??new Uint8Array)}return i}const q$=e=>e instanceof DOMException&&(e.name==="TimeoutError"||e.name==="AbortError");function B$(e,t,n){const r=Number.parseInt(n?.headers.get("retry-after")??"",10);return r>=0?Math.min(r*1e3,j$):e.backoffMs[t]??e.backoffMs.at(-1)??0}function F$(e,t){return async(n,r)=>{for(let s=0;;s++){const i=s+1>=t.attempts;let o;try{if(o=await e(n,{...r,signal:AbortSignal.timeout(t.timeoutMs)}),i||!D$.has(o.status))return o;await o.body?.cancel()}catch(a){if(!q$(a))throw a;if(i)throw new Error(`GET ${String(n)}: no answer within ${t.timeoutMs} ms after ${t.attempts} attempts`,{cause:a})}await new Promise(a=>setTimeout(a,B$(t,s,o)))}}}async function Gr(e,t){const n=await e(t);if(!n.ok)throw new Error(`GET ${t}: ${n.status} ${n.statusText}`);return n}async function En(e,t,n){const r=Number(e.headers.get("content-length"));if(r>t)throw new pe(`${n} is ${r} bytes, over the ${t}-byte limit.`);if(!e.body)return new Uint8Array(await e.arrayBuffer());const s=e.body.getReader(),i=[];let o=0;for(;;){const{value:l,done:d}=await s.read();if(d)break;if(o+=l.byteLength,o>t)throw await s.cancel(),new pe(`${n} exceeds the ${t}-byte limit.`);i.push(l)}const a=new Uint8Array(o);let c=0;for(const l of i)a.set(l,c),c+=l.byteLength;return a}async function W$(e,t,n){if(!t)return;const s=[...new Uint8Array(await crypto.subtle.digest("SHA-1",e))].map(i=>i.toString(16).padStart(2,"0")).join("");if(s!==t.toLowerCase())throw new pe(`${n}: checksum mismatch (sha1 ${s}, metadata says ${t}).`)}function G$(e,t){let n;try{n=new URL(e)}catch{throw new pe(`${t}: dist URL "${e}" is not an absolute URL.`)}const r=n.hostname==="localhost"||n.hostname==="[::1]"||/^127\./.test(n.hostname);if(n.protocol!=="https:"&&!(n.protocol==="http:"&&r))throw new pe(`${t}: dist URL "${e}" is not https.`)}const H$=/^[A-Za-z0-9._-]+$/;async function z$(e,t,n,r){if(![t,n,r].every(c=>H$.test(c)))throw new pe(`Refusing GitHub source ${t}/${n}@${r}: not a plain repository and commit.`);const i=(JSON.parse(new TextDecoder().decode(await En(await Gr(e,`${I$}${t}/${n}@${r}?structure=flat`),Wr,"The jsDelivr listing"))).files??[]).map(c=>c.name);if(i.length>He.maxEntries)throw new pe(`${t}/${n} has ${i.length} files, over the ${He.maxEntries}-entry limit.`);for(const c of i)if(!c.startsWith("/")||c.split("/").some(l=>l===".."||l==="."))throw new pe(`Refusing file "${c}" in ${t}/${n}.`);const o=new Map;let a=0;for(let c=0;c<i.length;c+=8)await Promise.all(i.slice(c,c+8).map(async l=>{const d=await En(await Gr(e,`${R$}${t}/${n}@${r}${l.split("/").map(encodeURIComponent).join("/")}`),He.maxEntryBytes,l);if(a+=d.byteLength,a>He.maxTotalBytes)throw new pe(`${t}/${n} exceeds the ${He.maxTotalBytes}-byte limit.`);o.set(l.slice(1),d)}));return o}function V$(e={}){const t=F$(e.fetch??((s,i)=>fetch(s,i)),e.fetchPolicy??N$),n=e.repositoryUrl??C$,r=new Map;return{versions(s){let i;try{i=et(s,"a package request")}catch(a){return Promise.reject(a)}let o=r.get(i);return o||(o=(async()=>{const a=await t(n.replace("{name}",k$(i)));if(a.status!==404){if(!a.ok)throw new Error(`Package metadata for ${i}: ${a.status} ${a.statusText}`);return M$(i,JSON.parse(new TextDecoder().decode(await En(a,Wr,`Package metadata for ${i}`))))}})(),r.set(i,o),o.catch(()=>r.delete(i))),o},async files(s){const i=s.dist,o=$o(i?.url)??$o(s.source?.url??void 0),a=i?.reference??s.source?.reference,c=`${s.name} ${s.version}`;if(i?.url&&(i.type??"zip")==="zip"){G$(i.url,c);const l=e.distProxy?`${e.distProxy}${encodeURIComponent(i.url)}`:i.url;let d;try{d=await Gr(t,l)}catch(u){if(!o||!a||e.distProxy)throw u}if(d){const u=await En(d,Wr,c);return await W$(u,i.shasum,c),U$(u)}}if(o&&a)return z$(t,o.owner,o.repo,a);throw new Error(`${c} has no zip dist or GitHub source the PHP runtime can fetch.`)}}}const vc=e=>e instanceof ArrayBuffer?new Uint8Array(e):new Uint8Array(e.buffer,e.byteOffset,e.byteLength);function K$(e){const t=e.getReader();return new ReadableStream({async pull(n){const{value:r,done:s}=await t.read();if(s)return n.close();const i=vc(r);i.byteLength&&n.enqueue(i.slice())},cancel:n=>t.cancel(n)})}async function _c(e,t){const n=e.getReader();for(;;){const{value:r,done:s}=await n.read();if(s)return;const i=vc(r);i.byteLength&&t(i.slice())}}async function kc(e,t){const n=new TextDecoder;await _c(e,s=>{const i=n.decode(s,{stream:!0});i&&t(i)});const r=n.decode();r&&t(r)}const zt="/bfwc/php-server-front.php",Ec="x-bfwc-router-declined";function Y$(e){return["<?php",...Object.entries(e).map(([n,r])=>`ini_set(${Ur(n)}, ${Ur(r)});`),"if (($_SERVER['HTTPS'] ?? '') === 'off') unset($_SERVER['HTTPS']);","if ((require $_SERVER['SCRIPT_FILENAME']) === false && !headers_sent()) header('X-Bfwc-Router-Declined: 1');",""].join(`
`)}const Q$=e=>/\.[^/]+$/.test(e);function J$(e,t,n){const r=F(e),s=c=>c==="/"?t:N(t,c),i=(c,l,d)=>c.endsWith(".php")?{kind:"script",file:c,scriptName:l,pathInfo:d}:{kind:"file",file:c},o=c=>["index.php","index.html"].map(l=>({url:N(c,l),file:N(s(c),l)})).find(({file:l})=>n.isFile(l));if(n.isFile(s(r)))return i(s(r),r);if(n.isDir(s(r))){const c=o(r);if(c)return i(c.file,c.url)}const a=r.split("/").filter(Boolean);for(let c=a.length-1;c>0;c--){const l=`/${a.slice(0,c).join("/")}`;if(l.endsWith(".php")&&n.isFile(s(l)))return i(s(l),l,`/${a.slice(c).join("/")}`)}if(Q$(r))return{kind:"missing"};for(let c=a.length;c>=0;c--){const l=`/${a.slice(0,c).join("/")}`;if(!n.isDir(s(l)))continue;const d=o(l);if(d)return i(d.file,d.url,r===l?void 0:r.slice(l==="/"?0:l.length)||void 0)}return{kind:"missing"}}const yo=e=>({status:404,headers:{"content-type":"text/html; charset=UTF-8"},body:Le(new TextEncoder().encode(`<!doctype html><html><head><title>404 Not Found</title></head><body><h1>Not Found</h1><p>The requested resource <code>${e.replace(/[<>&"]/g,"")}</code> was not found on this server.</p></body></html>`))});function X$(e){const t={};for(const[n,r]of Object.entries(e)){const s=n.toLowerCase();s===Ec||!r.length||(t[s]=r.length===1?r[0]:[...r])}return t}async function Z$(e,t){const{php:n,files:r,docroot:s,router:i}=t;r.mkdirTree(zt.slice(0,zt.lastIndexOf("/"))),r.write(zt,Y$(e.ini)),n.chdir(s);const o=e.host.replace(/^\[|\]$/g,""),a=`${o.includes(":")?`[${o}]`:o}:${e.port}`,c=async(u,f)=>{const p=u.url.includes("?")?u.url.slice(u.url.indexOf("?")+1):"",h={DOCUMENT_ROOT:s,SCRIPT_FILENAME:f.file,SCRIPT_NAME:f.scriptName,PHP_SELF:f.scriptName+(f.pathInfo??""),SERVER_NAME:o,SERVER_PORT:String(e.port),SERVER_PROTOCOL:"HTTP/1.1",SERVER_SOFTWARE:`PHP ${t.phpVersion} Development Server (php-wasm, BuilderForce WebContainers)`,REMOTE_ADDR:"127.0.0.1",QUERY_STRING:p};return f.pathInfo&&(h.PATH_INFO=f.pathInfo),n.runStream({scriptPath:zt,relativeUri:u.url,method:u.method.toUpperCase(),headers:{host:a,...u.headers},protocol:"http",body:u.body??void 0,env:t.env,$_SERVER:h})},l=async(u,f,p)=>{if(p.kind==="missing")return yo(f);if(p.kind==="file")return{status:200,headers:{"content-type":Qd(al(p.file))},body:Le(r.read(p.file))};const h=await c(u,p);kc(h.stderr,t.log).catch(()=>{});const[g,$]=await Promise.all([h.httpStatusCode,h.headers]);return $[Ec]?.length?(h.stdout.cancel(),"declined"):{status:g,headers:X$($),body:K$(h.stdout)}};return{spec:e,handle:async u=>{const f=u.url.split("?")[0].split("#")[0];let p;try{p=decodeURIComponent(f)||"/"}catch{return Er(400,"Bad Request")}try{let h=i?await l(u,p,{kind:"script",file:i,scriptName:i.startsWith(`${s}/`)?i.slice(s.length):`/${i.split("/").pop()}`}):"declined";return h==="declined"&&(h=await l(u,p,J$(p,s,r)),h==="declined"&&(h=yo(p))),t.log(`[${h.status}]: ${u.method.toUpperCase()} ${u.url}
`),h}catch(h){const g=h instanceof Error?h.message:String(h);return t.log(`[500]: ${u.method.toUpperCase()} ${u.url} - ${g}
`),Er(500,`PHP failed to handle the request: ${g}`)}}}}const vt=Tt;function ey(e){const t=r=>Ss(e,r).flatMap(s=>vt(e,N(r,s))?t(N(r,s)):[N(r,s)]);return{read:r=>bt(e,r)?new TextDecoder().decode(e.readFile(r)):void 0,write(r,s){e.mkdirTree(z(r)),e.writeFile(r,s)},isDir:r=>vt(e,r),list:r=>vt(e,r)?t(r):[],remove:r=>wt(e,r)}}async function Sc(e,t){const n=await e.php.run({code:t});if(n.exitCode!==0)throw new Error(`PHP failed: ${n.errors||n.text}`);return n.text}const ty=e=>`<?php
$c = json_decode(base64_decode('${On(new TextEncoder().encode(e))}'), true) ?: [];
$keys = ['name', 'version', 'require', 'require-dev', 'conflict', 'replace', 'provide', 'minimum-stability', 'prefer-stable', 'repositories', 'extra'];
$r = array_intersect_key($c, array_flip($keys));
if (isset($c['config']['platform'])) { $r['config']['platform'] = $c['config']['platform']; }
ksort($r);
echo md5(json_encode($r));`;async function Tc(e,t){const[n,r]=JSON.parse(await Sc(e,'<?php echo json_encode([PHP_VERSION, array_map("strtolower", get_loaded_extensions())]);')),s={phpVersion:n,extensions:new Set(r)};return t.platformKnown?.(s),s}async function ny(e,t,n){const r=await Tc(e,n),s=t.workingDir?B(n.cwd,t.workingDir):n.cwd;return P$(t,{files:ey(e.module.FS),source:V$({...n.composer,fetch:n.fetch}),platform:r,projectDir:s,contentHash:i=>Sc(e,ty(i)),out:i=>n.io.stdout(i),err:i=>n.io.stderr(i)})}async function ry(e,t,n){const{php:r,module:s}=e;if(t.kind==="composer")return{kind:"exited",code:await ny(e,t,n)};if(t.kind==="serve"){await r.setSapiName("cli-server");const o=(await Tc(e,n)).phpVersion,a=t.server.docroot?B(n.cwd,t.server.docroot):n.cwd;if(!vt(s.FS,a))return n.io.stderr(`Directory ${t.server.docroot} does not exist.
`),{kind:"exited",code:1};const c=t.server.routerIfPresent?B(n.cwd,t.server.routerIfPresent):void 0,l=t.server.router?B(n.cwd,t.server.router):c&&bt(s.FS,c)?c:void 0;if(l&&!bt(s.FS,l))return n.io.stderr(`Could not open input file: ${t.server.router}
`),{kind:"exited",code:1};const d=await Z$(t.server,{php:r,files:{isFile:u=>bt(s.FS,u),isDir:u=>vt(s.FS,u),read:u=>s.FS.readFile(u),write:(u,f)=>s.FS.writeFile(u,f),mkdirTree:u=>s.FS.mkdirTree(u)},docroot:a,router:l,env:{...n.env},log:u=>n.io.stderr(u),phpVersion:o});return{kind:"serving",server:{port:d.spec.port,handle:d.handle,close:async()=>{}},banner:`[${new Date().toUTCString()}] PHP ${o} Development Server (http://${t.server.host}:${t.server.port}) started (request-driven)
`}}const i=await r.cli(["php",...t.argv],{env:{...n.env}});return await Promise.all([_c(i.stdout,o=>n.io.stdout(o)),kc(i.stderr,o=>n.io.stderr(o))]),{kind:"exited",code:await i.exitCode}}const sy=String.raw`<?php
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
`,iy=String.raw`<?php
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
`,oy=String.raw`<?php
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
`,ay=String.raw`<?php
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
`,cy=String.raw`<?php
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
`,ly=String.raw`<?php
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
`,dy=String.raw`<?php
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
`,uy=String.raw`<?php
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
`,_t="/bfwc",ar="/internal/shared/auto_prepend_file.php",fy=`<?php
spl_autoload_register(static function (string $class): void {
    // Class names are case-insensitive: keys are lower-case, and so is the lookup (PDOPgsql finds pdopgsql).
    static $files = ['bfwc\\pgsql\\wire' => 'wire.php', 'bfwc\\pgsql\\exception' => 'wire.php', 'bfwc\\pgsql\\pdo' => 'pdo.php', 'bfwc\\pgsql\\statement' => 'statement.php', 'bfwc\\pgsql\\rewriter' => 'rewriter.php', 'pdo\\pgsql' => 'pdo-pgsql.php', 'bfwc\\pgsql\\pg' => 'pg.php', 'pgsql\\connection' => 'pg.php', 'pgsql\\result' => 'pg.php'];
    $file = $files[strtolower($class)] ?? null;
    if ($file !== null) {
        require_once '${_t}/pgsql/' . $file;
    }
});
require_once '${_t}/pgsql/includes.php';
if (!function_exists('pg_connect')) {
    require_once '${_t}/pgsql/functions.php';
}
\\Bfwc\\Pgsql\\Includes::register();
if (\\Bfwc\\Pgsql\\Includes::rewritesPrimary()) {
    require \\Bfwc\\Pgsql\\Includes::$primary;
    exit;
}
`,py={"prepend.php":fy,"pgsql/wire.php":uy,"pgsql/pdo.php":oy,"pgsql/statement.php":dy,"pgsql/includes.php":sy,"pgsql/rewriter.php":ly,"pgsql/functions.php":ay,"pgsql/pg.php":cy,"pgsql/pdo-pgsql.php":iy};function hy(e){for(const[r,s]of Object.entries(py)){const i=`${_t}/${r}`;e.mkdirTree(i.slice(0,i.lastIndexOf("/"))),e.writeFile(i,s)}const t=`
require_once '${_t}/prepend.php';
`,n=It(e,ar)?new TextDecoder().decode(e.readFile(ar)):`<?php
`;n.includes(t)||e.writeFile(ar,`${n.replace(/\?>\s*$/,"")}${t}`)}const my=e=>/^127\./.test(e)||e==="0.0.0.0"||e==="::1"||e==="localhost",gy=/^bfwc-tcp:\/\/\[?([^\]]*)\]?:(\d+)$/,cr=0,lr=1,bo=2,lt=3;function $y(e){return class{url;CONNECTING=cr;OPEN=lr;CLOSING=bo;CLOSED=lt;readyState=cr;binaryType="arraybuffer";onopen=null;onmessage=null;onclose=null;onerror=null;listeners=new Map;channel;constructor(n){this.url=n;const r=gy.exec(n),s=r?.[1]??"",i=Number(r?.[2]);if(!r||!my(s)){queueMicrotask(()=>this.fail());return}e(i).then(o=>{if(!o)return this.fail();if(this.readyState!==cr)return o.close();this.channel=o,this.readyState=lr,o.onData(a=>this.emit("message",a)),o.onClose(()=>this.ended()),this.emit("open")},()=>this.fail())}send(n){if(this.readyState!==lr||!this.channel)return;const r=n instanceof ArrayBuffer?new Uint8Array(n):new Uint8Array(n.buffer,n.byteOffset,n.byteLength);this.channel.send(r.slice())}setSocketOpt(){}close(){this.readyState===bo||this.readyState===lt||(this.channel?.close(),this.ended())}on(n,r){return this.add(n,r,!1,!1)}once(n,r){return this.add(n,r,!0,!1)}addEventListener(n,r){this.add(n,r,!1,!0)}removeListener(n,r){return this.listeners.set(n,(this.listeners.get(n)??[]).filter(s=>s.listener!==r)),this}off(n,r){return this.removeListener(n,r)}removeEventListener(n,r){this.removeListener(n,r)}add(n,r,s,i){return this.listeners.set(n,[...this.listeners.get(n)??[],{listener:r,once:s,dom:i}]),this}emit(n,r){const s=this.listeners.get(n)??[];this.listeners.set(n,s.filter(c=>!c.once));const i=r?r.slice().buffer:void 0,o={type:n,target:this,data:i};for(const{listener:c,dom:l}of s)l?c(o):r?c(r,!0):c();const a={open:this.onopen,message:this.onmessage,close:this.onclose,error:this.onerror}[n];a?.(o)}ended(){this.readyState!==lt&&(this.readyState=lt,this.channel=void 0,queueMicrotask(()=>this.emit("close")))}fail(){this.readyState!==lt&&(this.emit("error"),this.ended())}}}function yy(e,t){const n=e.websocket??={};n.url=(s,i,o)=>`bfwc-tcp://${i.includes(":")?`[${i}]`:i}:${o}`,n.subprotocol="binary";const r=$y(t);n.decorator=()=>r}const by=(e,t)=>`[${new Date().toUTCString()}] Failed to listen on ${e}:${t} (reason: Address already in use)
`;function Bw(e){const t=e.dial?void 0:Ps(e.post),n=e.dial??(s=>t.dial(s));let r="localhost";return Os(e.post,s=>{async function i(a,c){const l=await e.loadPhp({baseUrl:a.php?.baseUrl,phpVersion:kn(a.php?.phpVersion)});yy(l.module,n),hy(l.module.FS),Ts(c,l.module.FS);const d=gc(l.module.FS,u=>{s.exited||e.post({type:"fs",ops:u})});return s.mounted({apply:u=>d.quietly(()=>xs(l.module.FS,u)),flush:()=>d.flush()}),l.php.chdir(K(a.cwd)),l}async function o(a,c,l,d){const u=await i(a,l);return d.exited?{kind:"exited",code:0}:ry(u,c,{cwd:K(a.cwd),env:a.env,io:d.io,composer:a.php?.composer,fetch:e.fetch,platformKnown:f=>e.post({type:"php-platform",phpVersion:f.phpVersion,extensions:[...f.extensions]})})}return{addressInUse:a=>by(r,a),plan(a,c){const l=jo(a.command,a.args,Lo(a.env,a.cwd,c));if(!l.ok)return{ok:!1,message:`${a.command}: ${l.reason}
`,code:1};try{kn(a.php?.phpVersion)}catch(u){return{ok:!1,message:`${u.message}
`,code:1}}const d=cl(l.invocation,K);return d.kind==="serve"&&(r=d.server.host),{ok:!0,port:d.kind==="serve"?d.server.port:void 0,run:u=>o(a,d,u,s)}},receive:a=>!!t?.receive(a)}})}const wy=["core","date","libxml","openssl","pcre","sqlite3","zlib","bcmath","calendar","ctype","curl","dom","hash","fileinfo","filter","gd","json","iconv","spl","session","mbstring","standard","mysqlnd","exif","mysqli","pdo","pdo_mysql","pdo_sqlite","phar","random","reflection","simplexml","soap","tokenizer","xml","xmlreader","xmlwriter","zip","zend opcache"];function xc(e={}){return e.platform?.current()??{phpVersion:mc[kn(e.php?.phpVersion)],extensions:new Set(wy)}}function vy(e,t,n=xc()){if(e.type!=="application")return{ok:!1,reason:`The php runtime runs application services; "${e.id}" is a ${e.type} service.`};if(se(e).kind==="query")return{ok:!1,reason:`"query" readiness is for databases; service "${e.id}" runs on php.`};const r=e.command;if(!r||!mr(r))return{ok:!1,reason:`Service "${e.id}": "${r??""}" is not a PHP command (php, composer).`};const s=jo(r,e.args??[],Lo(e.env,e.root??"/",t));if(!s.ok)return{ok:!1,reason:`Service "${e.id}": ${s.reason}`};const i=t?.readText(N(e.root??"/","composer.json"));if(i!==void 0){let o;try{o=JSON.parse(i)}catch(c){return{ok:!1,reason:`Service "${e.id}": composer.json is not valid JSON (${c instanceof Error?c.message:String(c)}).`}}const a=Object.entries(o.require??{}).flatMap(([c,l])=>{if(!c.startsWith("ext-")&&!c.startsWith("php"))return[];const d=Ns(c,l,n);return d?[d]:[]});if(a.length)return{ok:!1,reason:`Service "${e.id}" needs what the php-wasm image lacks: ${a.join(" ")}`}}return{ok:!0}}function Fw(e,t={}){const{start:n}=tt(e,t);return{id:"php",accepts:r=>{try{return vy(r,t.fs,xc(t))}catch(s){return{ok:!1,reason:`Service "${r.id}": ${s instanceof Error?s.message:String(s)}`}}},start:n}}const je={format:2,targetFramework:"net10.0",hostAssembly:"Bfwc.DotnetHost",npmPackage:"@seanhogg/builderforce-webcontainers-dotnet",packages:{npgsql:{name:"Npgsql",version:"9.0.3",repository:"https://github.com/npgsql/npgsql.git",tag:"v9.0.3",commit:"97dc1739c6cf5890acf450f20f04e64c14c7ffd5"}}},Ls=`install ${je.npmPackage} at the same version as @seanhogg/builderforce-webcontainers and serve its directory (or build it from source with scripts/build-dotnet-runtime.mjs)`,Hr=e=>e.replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,"&"),wo=e=>e===" "||e==="	"||e===`
`||e==="\r",zr=e=>/[\w:.-]/.test(e);function _y(e){const t={};let n=0;for(;n<e.length;){for(;n<e.length&&!zr(e[n]);)n++;const r=n;for(;n<e.length&&zr(e[n]);)n++;const s=e.slice(r,n);for(;n<e.length&&wo(e[n]);)n++;if(!s||e[n]!=="=")continue;for(n++;n<e.length&&wo(e[n]);)n++;const i=e[n];if(i!=='"'&&i!=="'")continue;const o=e.indexOf(i,n+1);if(o<0)break;t[s.toLowerCase()]=Hr(e.slice(n+1,o)),n=o+1}return t}function ky(e,t){let n;for(let r=t;r<e.length;r++){const s=e[r];if(n)s===n&&(n=void 0);else if(s==='"'||s==="'")n=s;else if(s===">")return r}return-1}function Ey(e){const t={name:"#document",attrs:{},children:[],text:""},n=[t];let r=0;for(;r<e.length;){const s=e.indexOf("<",r),i=n[n.length-1];if(s<0){i.text+=Hr(e.slice(r));break}if(i.text+=Hr(e.slice(r,s)),e.startsWith("<!--",s)){const o=e.indexOf("-->",s+4);r=o<0?e.length:o+3}else if(e.startsWith("<![CDATA[",s)){const o=e.indexOf("]]>",s+9);i.text+=e.slice(s+9,o<0?e.length:o),r=o<0?e.length:o+3}else if(e.startsWith("<?",s)||e.startsWith("<!",s)){const o=e.indexOf(">",s+2);r=o<0?e.length:o+1}else if(e.startsWith("</",s)){const o=e.indexOf(">",s+2),a=e.slice(s+2,o<0?e.length:o).trim().toLowerCase();for(let c=n.length-1;c>0;c--)if(n[c].name.toLowerCase()===a){n.length=c;break}r=o<0?e.length:o+1}else{const o=ky(e,s+1);if(o<0)break;let a=e.slice(s+1,o);const c=a.endsWith("/");c&&(a=a.slice(0,-1));let l=0;for(;l<a.length&&zr(a[l]);)l++;const d={name:a.slice(0,l),attrs:_y(a.slice(l)),children:[],text:""};i.children.push(d),!c&&d.name&&n.push(d),r=o+1}}return t}const Pe=(e,t)=>e.name.toLowerCase()===t.toLowerCase(),kt=(e,t)=>e.children.filter(n=>Pe(n,t)),vo=e=>e.text.trim(),Oc=(e,t)=>e.children.some(n=>t.some(r=>Pe(n,r))||Oc(n,t));function on(e,t){return e.replace(/\$\(([\w.]+)\)/g,(n,r)=>t[r.toLowerCase()]??"")}function Sy(e,t){const n=on(e,t).trim();return n?n.split(/\s+or\s+/i).some(s=>s.split(/\s+and\s+/i).every(i=>{const o=/^\(?\s*'([^']*)'\s*(==|!=)\s*'([^']*)'\s*\)?$/.exec(i.trim());if(!o)return!1;const a=o[1].toLowerCase()===o[3].toLowerCase();return o[2]==="=="?a:!a})):!0}const Ac=e=>e.split("/")[0].trim(),_o=e=>e.split(";").map(t=>t.trim()).filter(Boolean);function Vr(e,t,n){for(const r of e.children)if(Pe(r,"PropertyGroup")||Pe(r,"ItemGroup"))t(r.attrs)&&n(r);else if(Pe(r,"Choose")){const s=kt(r,"When").find(i=>t(i.attrs))??kt(r,"Otherwise")[0];s&&Vr(s,t,n)}}function Ty(e,t,n){const r=Xr(t),s=Ey(e).children.find(d=>Pe(d,"Project"));if(!s)throw new Error(`${r} is not an MSBuild project (no <Project> element).`);const i=s.attrs.sdk??kt(s,"Sdk")[0]?.attrs.name??kt(s,"Import").find(d=>d.attrs.sdk)?.attrs.sdk;if(!i)throw new Error(`${r} is not an SDK-style project (no Sdk attribute): the browser runtime builds SDK-style projects only.`);if(kt(s,"Target").some(d=>Oc(d,["PropertyGroup","ItemGroup"])))throw new Error(`${r} sets properties or items inside a <Target>: the browser runtime does not run MSBuild targets, so it cannot build this project as MSBuild would.`);const o=z(t),a={configuration:n,platform:"AnyCPU",os:"Unix",msbuildprojectname:r.replace(/\.\w+proj$/i,""),msbuildprojectdirectory:o},c=d=>d.condition===void 0||Sy(d.condition,a);if(Vr(s,c,d=>{if(Pe(d,"PropertyGroup"))for(const u of d.children)u.name&&c(u.attrs)&&(a[u.name.toLowerCase()]=on(vo(u),a))}),a.targetframework??=(a.targetframeworks??"").split(";")[0]?.trim()??"",(a.enabledefaultcompileitems??"").trim().toLowerCase()==="false")throw new Error(`${r} sets EnableDefaultCompileItems to false: the browser runtime compiles every .cs file under the project (less <Compile Remove>), so it cannot build an explicit source list.`);const l={path:t,dir:o,sdk:Ac(i),properties:a,packages:[],projectReferences:[],frameworkReferences:[],usings:[],compileRemove:[],fileBased:!1};return Vr(s,c,d=>{if(Pe(d,"ItemGroup"))for(const u of d.children){if(!u.name||!c(u.attrs))continue;const f=on(u.attrs.include??u.attrs.update??"",a);switch(u.name.toLowerCase()){case"packagereference":{if(!u.attrs.include)break;const p=Object.fromEntries(u.children.map($=>[$.name.toLowerCase(),vo($)])),h=u.attrs.version??p.version,g=(u.attrs.privateassets??p.privateassets??"").toLowerCase()==="all";l.packages.push({name:f,...h?{version:h}:{},privateAssets:g});break}case"projectreference":l.projectReferences.push(f);break;case"frameworkreference":l.frameworkReferences.push(f);break;case"using":u.attrs.remove?l.usings.push({include:u.attrs.remove,static:!1,remove:!0}):f&&l.usings.push({include:f,...u.attrs.alias?{alias:u.attrs.alias}:{},static:(u.attrs.static??"").toLowerCase()==="true",remove:!1});break;case"compile":if(u.attrs.remove&&l.compileRemove.push(..._o(on(u.attrs.remove,a))),u.attrs.include){const p=_o(f).filter(h=>{const g=B(o,h.replace(/\\/g,"/"));return g!==o&&!g.startsWith(o==="/"?"/":`${o}/`)});if(p.length)throw new Error(`${r} compiles files outside its project (<Compile Include="${p.join(";")}">): the browser runtime builds one project's own sources.`)}break}}}),l}function xy(e,t){const n={outputtype:"Exe",implicitusings:"enable",nullable:"enable",targetframework:"net10.0"},r={path:t,dir:z(t),sdk:"Microsoft.NET.Sdk",properties:n,packages:[],projectReferences:[],frameworkReferences:[],usings:[],compileRemove:[],fileBased:!0};for(const s of Oy(e)){const{kind:i,value:o}=s;if(i==="sdk")r.sdk=Ac(o.replace("@","/"));else if(i==="package"){const[a,c]=o.split("@",2);r.packages.push({name:a.trim(),...c?{version:c.trim()}:{},privateAssets:!1})}else if(i==="property"){const[a,c]=o.split("=",2);a&&c!==void 0&&(n[a.trim().toLowerCase()]=c.trim())}else i==="project"&&r.projectReferences.push(o)}return r}function Oy(e){const t=[],n=e.split(`
`);for(let r=0;r<n.length;r++){const s=n[r].replace(/\r$/,"").trim();if(r===0&&s.startsWith("#!")||!s||s.startsWith("//"))continue;if(!s.startsWith("#:"))break;const i=/^#:(\w+)\s+(.+?)\s*$/.exec(s);i&&t.push({line:r,kind:i[1],value:i[2]})}return t}function Ay(e){const t=e.replace(/\\/g,"/").replace(/^\.\//,"").replace(/[.+^${}()|[\]]/g,"\\$&").replace(/\*\*\//g,"\0").replace(/\*\*/g,"").replace(/\*/g,"[^/]*").replace(/\?/g,"[^/]").replace(/\u0000/g,"(?:.*/)?").replace(/\u0001/g,".*"),n=new RegExp(`^${t}$`,"i");return r=>n.test(r)}const Py=new Set(["microsoft.net.sdk","microsoft.net.sdk.web","microsoft.net.sdk.worker"]),Cy=/^Microsoft\.Extensions\.(?:Caching\.(?:Abstractions|Memory)|Configuration(?:\.(?:Abstractions|Binder|CommandLine|EnvironmentVariables|FileExtensions|Ini|Json|UserSecrets|Xml))?|DependencyInjection(?:\.Abstractions)?|Diagnostics(?:\.Abstractions|\.HealthChecks(?:\.Abstractions)?)?|Features|FileProviders\.(?:Abstractions|Composite|Embedded|Physical)|FileSystemGlobbing|Hosting(?:\.Abstractions)?|Http|Localization(?:\.Abstractions)?|Logging(?:\.(?:Abstractions|Configuration|Console|Debug|EventSource|TraceSource))?|ObjectPool|Options(?:\.(?:ConfigurationExtensions|DataAnnotations))?|Primitives|WebEncoders)$/i,Ry=["System","System.Collections.Generic","System.IO","System.Linq","System.Net.Http","System.Threading","System.Threading.Tasks"],Iy=["System.Net.Http.Json","Microsoft.AspNetCore.Builder","Microsoft.AspNetCore.Hosting","Microsoft.AspNetCore.Http","Microsoft.AspNetCore.Routing","Microsoft.Extensions.Configuration","Microsoft.Extensions.DependencyInjection","Microsoft.Extensions.Hosting","Microsoft.Extensions.Logging"],Ny=["Microsoft.Extensions.Configuration","Microsoft.Extensions.DependencyInjection","Microsoft.Extensions.Hosting","Microsoft.Extensions.Logging"],dr=e=>(e??"").trim().toLowerCase()==="true",Dy=e=>["enable","true"].includes((e??"").trim().toLowerCase()),ko=e=>(e??"").split(/[;,]/).map(t=>t.trim()).filter(Boolean);function Pc(e,t,n,r){const s=n?B(t,n):t;if(/\.csproj$/i.test(s))return e.readText(s)===void 0?{ok:!1,reason:`MSB1009: Project file does not exist. Switch: ${n}`}:{ok:!0,path:s};if(/\.(?:fs|vb)proj$/i.test(s))return{ok:!1,reason:`${Xr(s)}: only C# projects build in the browser runtime.`};if(!e.isDirectory(s))return{ok:!1,reason:`MSB1009: Project file does not exist. Switch: ${n??s}`};const i=s==="/"?"/":`${s}/`,o=e.list().filter(a=>a.startsWith(i)&&!a.slice(i.length).includes("/")&&/\.csproj$/i.test(a));return o.length===1?{ok:!0,path:o[0]}:o.length>1?{ok:!1,reason:"MSB1011: Specify which project or solution file to use because this folder contains more than one project or solution file."}:{ok:!1,reason:r==="run"?`Couldn't find a project to run. Ensure a project exists in ${s}, or pass the path to the project using --project.`:"MSB1003: Specify a project or solution file. The current working directory does not contain a project or solution file."}}function jy(e,t){const n=["NET","NETCOREAPP",`NET${e}_${t}`];for(let r=e;r>=5;r--)n.push(`NET${r}_0_OR_GREATER`);return n.push("NETCOREAPP1_0_OR_GREATER","NETCOREAPP2_0_OR_GREATER","NETCOREAPP3_0_OR_GREATER","NETCOREAPP3_1_OR_GREATER"),n}function Ly(e,t){const n=[];Dy(e.properties.implicitusings)&&(n.push(...Ry),t?n.push(...Iy):e.sdk.toLowerCase()==="microsoft.net.sdk.worker"&&n.push(...Ny));const r=new Set(e.usings.filter(i=>i.remove).map(i=>i.include)),s=n.filter(i=>!r.has(i)).map(i=>`global using global::${i};`);for(const i of e.usings)i.remove||r.has(i.include)||(i.alias?s.push(`global using ${i.alias} = global::${i.include};`):s.push(`global using ${i.static?"static ":""}global::${i.include};`));return s.length?`// <auto-generated/>
${[...new Set(s)].join(`
`)}
`:""}function Kr(e,t,n,r){const s=e.readText(t);if(s===void 0)return{ok:!1,reason:`${t} does not exist.`};let i;try{i=/\.cs$/i.test(t)?xy(s,t):Ty(s,t,n)}catch(A){return{ok:!1,reason:A.message}}const o=Xr(t);if(!Py.has(i.sdk.toLowerCase()))return{ok:!1,reason:`${o}: the ${i.sdk} SDK is not available in the browser runtime (it builds Microsoft.NET.Sdk, .Web and .Worker projects).`};const a=i.properties.targetframework??"",c=/^net(\d+)\.(\d+)$/i.exec(a);if(!c||Number(c[1])<5)return{ok:!1,reason:`${o}: target framework "${a||"(none)"}" is not available in the browser runtime (it runs .NET 5–10 projects as ${je.targetFramework}).`};if(Number(c[1])>10)return{ok:!1,reason:`${o} targets ${a}; the browser runtime is ${je.targetFramework}.`};if(i.projectReferences.length)return{ok:!1,reason:`${o}: project references (${i.projectReferences.join(", ")}) are not built in the browser runtime: build one project.`};const l=[],d=[],u=[];let f=!1;for(const A of i.packages){const M=je.packages[A.name.toLowerCase()];M?(d.push(A.name.toLowerCase()),A.version&&A.version!==M.version&&l.push(`${A.name} ${A.version} resolves to the bundled ${M.version}.`)):Cy.test(A.name)?f=!0:A.privateAssets||u.push(A.name)}if(u.length){const A=Object.values(je.packages).map(M=>`${M.name} ${M.version}`).join(", ");return{ok:!1,reason:`${o} references NuGet packages the browser runtime does not carry: ${u.join(", ")} (bundled: ${A}).`}}const p=i.sdk.toLowerCase(),h=p==="microsoft.net.sdk.web"||i.frameworkReferences.some(A=>A.toLowerCase()==="microsoft.aspnetcore.app"),g=i.properties,$=g.assemblyname||o.replace(/\.(?:csproj|cs)$/i,"");if(!By($))return{ok:!1,reason:`${o}: AssemblyName "${$}" is not a valid assembly name (it names a file: no / \\ or :, and not . or ..).`};const m=(g.outputtype||(p==="microsoft.net.sdk"?"Library":"Exe")).toLowerCase(),y=n.toLowerCase()==="release",b=i.dir==="/"?"/":`${i.dir}/`,_=i.compileRemove.map(Ay),E=i.fileBased?[t]:e.list().filter(A=>A.startsWith(b)&&/\.cs$/i.test(A)).filter(A=>{const M=A.slice(b.length);return!/^(?:bin|obj)\//i.test(M)&&!_.some(U=>U(M))}).sort();if(!E.length)return{ok:!1,reason:`${o}: no C# sources (.cs files) in ${i.dir}.`};for(const A of qy(e,i.dir))l.push(`${A} is ignored: the browser runtime does not read MSBuild imports.`);const S=[...ko(Wy(g.defineconstants)),...y?["RELEASE"]:["DEBUG"],"TRACE",...jy(Number(c[1]),Number(c[2]))],I=i.fileBased?`/tmp/dotnet-run/${$}/${$}.dll`:F(`${r?B(i.dir,r):`${i.dir}/bin/${n}/${a.toLowerCase()}`}/${$}.dll`);return{ok:!0,plan:{projectFile:t,projectDir:i.dir,sdk:i.sdk,web:h,fileBased:i.fileBased,assemblyName:$,outputKind:m==="exe"||m==="winexe"?"exe":"library",outputPath:I,outputInProject:!i.fileBased,sources:E,globalUsings:Ly(i,h),nullable:(g.nullable||"disable").toLowerCase(),allowUnsafe:dr(g.allowunsafeblocks),langVersion:g.langversion||My(Number(c[1])),defines:[...new Set(S)],optimize:g.optimize?dr(g.optimize):y,warningsAsErrors:dr(g.treatwarningsaserrors),noWarn:["1701","1702",...ko(g.nowarn)],referenceGroups:h||f||d.length?["netcore","aspnetcore"]:["netcore"],packages:d,notes:l}}}const My=e=>String(e+4),Uy=["Directory.Build.props","Directory.Build.targets","Directory.Packages.props"];function qy(e,t){const n=[];for(let r=t;;r=z(r)){for(const s of Uy)e.readText(`${r==="/"?"":r}/${s}`)!==void 0&&n.push(`${r==="/"?"":r}/${s}`);if(r==="/")return n}}const By=e=>!!e.trim()&&!/[/\\:\u0000-\u001f]/.test(e)&&e!=="."&&e!=="..";function Fy(e){if(!e.outputInProject)return{ok:!0,paths:[]};const t=`${e.projectDir==="/"?"":F(e.projectDir)}/bin/`,n=F(e.outputPath);return!n.startsWith(t)||n.length<=t.length?{ok:!1,reason:`Refusing to clean ${n}: it is not under ${t}.`}:{ok:!0,paths:[n]}}const Wy=e=>(e??"").replace(/\$\(DefineConstants\)/gi,"");function Gy(e){return[...e.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(t=>t[1]??t[2]??t[3])}function Hy(e,t,n,r){if(n===null)return{ok:!0};const s=N(t,"Properties","launchSettings.json"),i=e(s);if(i===void 0)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: ${s} does not exist.`}:{ok:!0};let o;try{o=JSON.parse(i).profiles??{}}catch(u){return{ok:!1,reason:`A JSON parsing exception occurred in ${s}: ${u.message}`}}const a=n?Object.entries(o).find(([u])=>u===n):Object.entries(o).find(([,u])=>u.commandName==="Project");if(!a)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: it is not in ${s}.`}:{ok:!0};const[c,l]=a,d={};for(const[u,f]of Object.entries(l.environmentVariables??{}))d[u]=String(f);return l.applicationUrl&&r.ASPNETCORE_URLS===void 0&&d.ASPNETCORE_URLS===void 0&&(d.ASPNETCORE_URLS=l.applicationUrl),{ok:!0,profile:{name:c,env:d,args:l.commandLineArgs?Gy(l.commandLineArgs):[]}}}class Q extends Error{name="DotnetBundleError"}const zy="/dotnet/refs",Eo="bfwc-dotnet-",Cc=e=>e.endsWith("/")?e:`${e}/`,Vy=e=>e instanceof Error?e.message:String(e);async function Ms(e){const t=new Uint8Array(await crypto.subtle.digest("SHA-256",e));return Array.from(t,n=>n.toString(16).padStart(2,"0")).join("")}function Ky(e){const t=e.Bfwc?.Host?.Exports;if(!t)throw new Q("The .NET runtime bundle has no Bfwc.Host.Exports: it was not built from dotnet-host/.");return t}async function Yr(e,t,n){try{return await e(t,n)}catch(r){throw new Q(`The .NET runtime bundle could not be reached (${t}: ${Vy(r)}).`)}}async function Rc(e,t){const n=`${Cc(e)}manifest.json`,r=await Yr(t,n);if(!r.ok)throw new Q(`The .NET runtime bundle's manifest could not be loaded (${n}: HTTP ${r.status}).`);const s=await r.text();let i;try{i=JSON.parse(s)}catch{throw new Q(`The .NET runtime bundle's manifest (${n}) is not JSON.`)}if(i?.format!==je.format)throw new Q(`The .NET runtime bundle at ${e} is format ${String(i?.format)}; this runtime reads format ${je.format}. To get one this runtime reads, ${Ls}.`);return{manifest:i,text:s}}async function Yy(e,t=fetch){return(await Rc(e,t)).manifest}async function Qy(e,t){const n=globalThis.caches;if(!n)return(i,o)=>Yr(t,i,o);const r=`${Eo}${(await Ms(new TextEncoder().encode(e))).slice(0,32)}`;let s;try{s=await n.open(r);for(const i of await n.keys())i.startsWith(Eo)&&i!==r&&n.delete(i)}catch{s=void 0}return async(i,o)=>{const a=await s?.match(i).catch(()=>{});if(a)return a;const c=await Yr(t,i,o);return c.ok&&s&&await s.put(i,c.clone()).catch(()=>{}),c}}async function So(e,t,n,r){const s=n.files?.[r];if(!s)throw new Q(`The .NET runtime bundle's manifest has no hash for ${r}: to get a complete one, ${Ls}.`);const i=await e(new URL(r,t).href);if(!i.ok)throw new Q(`${r} of the .NET runtime bundle could not be loaded (HTTP ${i.status}).`);const o=new Uint8Array(await i.arrayBuffer());if(await Ms(o)!==s)throw new Q(`${r} of the .NET runtime bundle does not match its manifest's hash: refusing it.`);return o}async function Jy(e,t,n){const r=[];for(const s of n){const{offset:i,length:o}=s;if(!(Number.isSafeInteger(i)&&Number.isSafeInteger(o)&&i>=0&&o>=0&&i+o<=t.byteLength)||!/^[\w.-]+\.dll$/i.test(s.name))throw new Q(`The "${e}" reference pack's entry ${JSON.stringify(s.name)} is out of bounds or misnamed: refusing it.`);const c=t.subarray(i,i+o);if(await Ms(c)!==s.sha256)throw new Q(`${e}/${s.name} does not match its manifest's hash: refusing it.`);r.push({name:s.name,bytes:c})}return r}async function Ww(e){const t=e.fetch??((h,g)=>fetch(h,g)),n=Cc(e.bundleUrl),{manifest:r,text:s}=await Rc(n,t),i=await Qy(s,t);await So(i,n,r,r.entry);const o=e.importModule??(h=>import(h)),{dotnet:a}=await o(new URL(r.entry,n).href);let c=a.withEnvironmentVariables(e.env).withModuleConfig({onExit:h=>e.onExit?.(h)});globalThis.caches&&(c=c.withResourceLoader((h,g,$,m)=>h==="dotnetjs"?void 0:i($,m?{integrity:m}:void 0)));const l=await c.create();l.setModuleImports("bfwc",e.imports);const d=Ky(await l.getAssemblyExports(r.assembly)),u=l.Module.FS,f=new Map;async function p(h){const g=f.get(h);if(g)return g;const $=r.references[h];if(!$)throw new Q(`The .NET runtime bundle has no "${h}" reference assemblies.`);const m=await Jy(h,await So(i,n,r,$.pack),$.files),y=`${zy}/${h}`;u.mkdirTree(y);const b=new Map;for(const _ of m){const E=`${y}/${_.name}`;u.writeFile(E,_.bytes),b.set(`${h}/${_.name}`,E)}return f.set(h,b),b}return{exports:d,FS:u,manifest:r,async mountReferences(h){const g=new Map;for(const $ of new Set(h))for(const[m,y]of await p($))g.set(m,y);return g}}}function Xy(e){const t={};for(const[n,r]of Object.entries(JSON.parse(e)))t[n.toLowerCase()]=r.length===1?r[0]:r;return t}function Zy(e){let t;const n=new Set,r=new Map,s=new Map;let i=1,o=1;const a=l=>d=>new Promise((u,f)=>{if(!t)return f(new Error("The .NET runtime is not running."));const p=i++;r.set(p,{resolve:u,reject:f}),t.Request(p,l,d.method,d.url,JSON.stringify(d.headers),d.body??new Uint8Array(0))});return{imports:{stdout:l=>e.stdout(l),stderr:l=>e.stderr(l),listen(l){return e.taken.has(l)&&!n.has(l)?!1:(e.taken.add(l),n.add(l),e.post({type:"listen",port:l}),!0)},unlisten(l){n.delete(l)&&(e.taken.delete(l),e.post({type:"unlisten",port:l}))},respondHead(l,d,u){const f=r.get(l);if(!f)return;const p=new ReadableStream({start:h=>{f.body=h},cancel:()=>{r.delete(l),t?.CancelRequest(l)}});f.resolve({status:d,headers:Xy(u),body:p})},respondChunk(l,d){r.get(l)?.body?.enqueue(d.slice())},respondEnd(l,d){const u=r.get(l);if(r.delete(l),!!u){if(!u.body)return u.reject(new Error(d??"The response ended before its head."));d?u.body.error(new Error(d)):u.body.close()}},async dial(l){const d=await e.dial(l);if(!d)return-1;const u=o++;return s.set(u,d),d.onData(f=>s.has(u)&&t?.TcpData(u,f)),d.onClose(()=>{s.delete(u)&&t?.TcpClosed(u)}),u},send(l,d){s.get(l)?.send(d.slice())},hangUp(l){const d=s.get(l);s.delete(l),d?.close()}},listening:n,handlerFor:l=>n.has(l)?a(l):void 0,attach(l){t=l},stop(){t?.Stop()},closeAll(){for(const l of r.values())l.body?l.body.error(new Error("The process exited.")):l.reject(new Error("The process exited."));r.clear();for(const l of s.values())l.close();s.clear()}}}const eb={DOTNET_CLI_TELEMETRY_OPTOUT:"1",DOTNET_NOLOGO:"1",DOTNET_SKIP_FIRST_TIME_EXPERIENCE:"1"},Ic=e=>e.outputInProject?K(e.outputPath):e.outputPath;function tb(e,t){const n=`Microsoft.AspNetCore.App ${t.runtimeVersion} [browser]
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
`}}function ur(e,t){const n="configuration"in t?t.configuration:"Debug";if(t.kind==="run"&&t.file)return Kr(e.files,B(e.cwd,t.file),n);const r=Pc(e.files,e.cwd,t.project,t.kind==="run"?"run":"build");return r.ok?Kr(e.files,r.path,n,t.kind==="build"?t.output:void 0):r}async function nb(e,t){const{io:n}=t,r=i=>(n.stderr(`${i}
`),{kind:"done",code:1}),s={...eb,...t.env};switch(e.kind){case"info":return n.stdout(tb(e.what,await t.manifest())),{kind:"done",code:0};case"exec":return{kind:"runtime",work:{env:s,run:{assembly:K(B(t.cwd,e.assembly)),args:e.appArgs,cwd:K(t.cwd)}}};case"restore":case"clean":{const i=ur(t,e);if(!i.ok)return r(i.reason);if(e.kind==="clean"){const o=Fy(i.plan);if(!o.ok)return r(o.reason);const a=o.paths.filter(c=>t.files.isFile(c));a.length&&t.sendOps(a.map(c=>({op:"remove",path:c}))),n.stdout(a.length?a.map(c=>`  Deleting file "${c}".
`).join(""):`  Nothing to clean in ${z(i.plan.outputPath)}.
`)}else{for(const o of i.plan.notes)n.stdout(`  ${o}
`);n.stdout(`  Restore complete: ${i.plan.projectFile} uses ${i.plan.packages.length?"bundled packages only":"no NuGet packages"}.
`)}return{kind:"done",code:0}}case"build":{const i=ur(t,e);return i.ok?{kind:"runtime",work:{env:s,build:i.plan}}:r(i.reason)}case"run":{const i=ur(t,e);if(!i.ok)return r(i.reason);const o=i.plan;if(o.outputKind!=="exe")return r(`Unable to run your project.
Ensure you have a runnable project type and ensure '${o.projectFile}' supports running: its OutputType is Library.`);const a=o.fileBased?{ok:!0}:Hy(l=>t.files.readText(l),o.projectDir,e.launchProfile,s);if(!a.ok)return r(a.reason);const c=o.web?o.projectDir:t.cwd;return{kind:"runtime",work:{env:{...s,...a.profile?.env},build:e.noBuild?void 0:o,run:{assembly:Ic(o),args:[...a.profile?.args??[],...e.appArgs],cwd:K(c)}}}}}}function rb(e,t,n,r=!1){const s=new Set;for(const i of e.referenceGroups)for(const o of n.references[i]?.files??[])s.add(t.get(`${i}/${o.name}`));for(const i of e.packages)for(const o of n.packages[i]?.references??[])t.has(o)&&s.add(t.get(o));return JSON.stringify({projectFile:K(e.projectFile),projectDir:K(e.projectDir),assemblyName:e.assemblyName,outputKind:e.outputKind,outputPath:Ic(e),sources:e.sources.map(K),globalUsings:e.globalUsings,references:[...s].filter(Boolean),nullable:e.nullable,allowUnsafe:e.allowUnsafe,langVersion:e.langVersion,fileBased:e.fileBased,defines:e.defines,optimize:e.optimize,warningsAsErrors:e.warningsAsErrors,noWarn:e.noWarn,quiet:r})}async function sb(e,t,n){if(e.build){const r=e.build;for(const a of r.notes)n.stdout(`  ${a}
`);const s=[...r.referenceGroups,...r.packages.flatMap(a=>(t.manifest.packages[a]?.references??[]).map(c=>c.split("/")[0]))],i=await t.mountReferences(s),o=await t.exports.Build(rb(r,i,t.manifest,!!e.run));if(o!==0)return e.run&&n.stderr(`
The build failed. Fix the build errors and run again.
`),o}return e.run?t.exports.Run(e.run.assembly,e.run.args,e.run.cwd):0}const Vt="dotnet";function Gw(e={},t=Rs){return{foreignCommands:Cs(ll,t.foreignCommands),route(n,r,s){if(gr(n))return{kind:Vt,command:n,args:r};const i=vs(n,r,s,gr);return i?{kind:Vt,...i}:t.route(n,r,s)},startOptions:(n,r)=>n===Vt?{dotnet:{...e}}:t.startOptions(n,r),receive:(n,r,s)=>n!==Vt&&t.receive(n,r,s),exited:n=>t.exited(n)}}const To=`The .NET runtime bundle is not configured: the host must pass \`dotnet.bundleUrl\` (to get the bundle, ${Ls}).`,ib=e=>`Unhandled exception. System.IO.IOException: Failed to bind to address http://localhost:${e}: address already in use.
`;function Hw(e){const t=e.dial?void 0:Ps(e.post),n=e.dial??(r=>t.dial(r));return Os(e.post,r=>{const s={stdout:c=>r.io.stdout(c),stderr:c=>r.io.stderr(c)},i=Zy({post:e.post,dial:n,taken:r.takenPorts,...s});async function o(c,l,d,u){const f=await e.loadDotnet({bundleUrl:c,env:l,imports:i.imports,onExit:h=>r.exit(h),fetch:e.fetch});Ts(u,f.FS);const p=gc(f.FS,h=>{r.exited||e.post({type:"fs",ops:h})});return r.mounted({apply:h=>p.quietly(()=>xs(f.FS,h)),flush(){try{f.exports.Flush()}catch{}p.flush()}}),f.exports.Init(),i.attach(f.exports),f.FS.mkdirTree(K(d)),f}const a=c=>{if(!(c instanceof Q))throw c;return s.stderr(`${c.message}
`),1};return{addressInUse:ib,receive:c=>!!t?.receive(c),plan(c){const l=Mo(c.command,c.args);if(!l.ok)return{ok:!1,message:`${l.reason}
`,code:1};const d=c.dotnet?.bundleUrl;return{ok:!0,async run(u){try{const f=await nb(l.invocation,{files:u,cwd:c.cwd,env:c.env,io:s,sendOps:h=>e.post({type:"fs",ops:h}),manifest:()=>d?Yy(d,e.fetch):Promise.reject(new Q(To))});if(f.kind==="done")return{kind:"exited",code:f.code};if(!d)throw new Q(To);const p=await o(d,f.work.env,c.cwd,u);return r.exited?{kind:"exited",code:1}:{kind:"running",ports:i,done:sb(f.work,p,s).catch(a)}}catch(f){return{kind:"exited",code:a(f)}}}}}}})}function ob(e,t){if(e.type!=="application")return{ok:!1,reason:`The dotnet runtime runs application services; "${e.id}" is a ${e.type} service.`};if(se(e).kind==="query")return{ok:!1,reason:`"query" readiness is for databases; service "${e.id}" runs on dotnet.`};const n=e.command;if(!n||!gr(n))return{ok:!1,reason:`Service "${e.id}": "${n??""}" is not a dotnet command.`};const r=Mo(n,e.args??[]);if(!r.ok)return{ok:!1,reason:`Service "${e.id}": ${r.reason}`};const{invocation:s}=r;if(!t||s.kind!=="run"&&s.kind!=="build")return{ok:!0};const i=B("/",e.root??"/"),o=s.configuration;let a;if(s.kind==="run"&&s.file)a=B(i,s.file);else{const l=Pc(t,i,s.project,s.kind);if(!l.ok)return{ok:!1,reason:`Service "${e.id}": ${l.reason}`};a=l.path}const c=Kr(t,a,o);return c.ok?s.kind==="run"&&c.plan.outputKind!=="exe"?{ok:!1,reason:`Service "${e.id}": ${c.plan.projectFile} is a class library; it cannot run.`}:{ok:!0}:{ok:!1,reason:`Service "${e.id}": ${c.reason}`}}function zw(e,t={}){const{start:n}=tt(e,t);return{id:"dotnet",accepts:r=>ob(r,t.fs),start:n}}const fr="rust";function Vw(e=Rs){return{foreignCommands:Cs(dl,e.foreignCommands),route(t,n,r){return Uo(t)?{kind:fr,command:t,args:n}:e.route(t,n,r)},startOptions:(t,n)=>t===fr?{}:e.startOptions(t,n),receive:(t,n,r)=>t!==fr&&e.receive(t,n,r),exited:t=>e.exited(t)}}function ab(e){return e.length<8||e[0]!==0||e[1]!==97||e[2]!==115||e[3]!==109?"not-wasm":e[4]===1&&e[5]===0&&e[6]===0&&e[7]===0?"module":e[6]===1&&e[7]===0?"component":"not-wasm"}function cb(e,t){if(t==="not-wasm")return`${e} is not a WebAssembly module.`;if(t==="component")return`${e} is a WebAssembly component (WASI preview 2, wasm32-wasip2); this runtime runs preview1 core modules — build for wasm32-wasip1.`}function lb(e,t){if(e.type!=="application")return{ok:!1,reason:`The rust runtime runs application services; "${e.id}" is a ${e.type} service.`};if(se(e).kind==="query")return{ok:!1,reason:`"query" readiness is for databases; service "${e.id}" runs on rust.`};const n=e.command;if(!n||!Uo(n))return{ok:!1,reason:`Service "${e.id}": "${n??""}" is not a Rust runtime command. The rust runtime runs ${ul}.`};const r=fl(n,e.args??[]);if(!r.ok)return{ok:!1,reason:`Service "${e.id}": ${r.reason}`};if(!t)return{ok:!0};const s=B(B("/",e.root??"/"),r.invocation.module),i=t.readFile(s);if(i===void 0)return{ok:!1,reason:`Service "${e.id}": ${s} does not exist — the rust runtime runs prebuilt modules: ${pl}.`};const o=cb(s,typeof i=="string"?"not-wasm":ab(i));return o?{ok:!1,reason:`Service "${e.id}": ${o}`}:{ok:!0}}function Kw(e,t={}){const{start:n}=tt(e,t);return{id:"rust",accepts:r=>lb(r,t.fs),start:n}}const xo="EAS builds run in the cloud, not in the browser runtime.",Oo="React Native native builds need a native toolchain, which cannot run in the browser runtime.",Ao={"react-native run-android":Oo,"react-native run-ios":Oo,flutter:"Flutter needs a native toolchain, which cannot run in the browser runtime.",eas:xo,"eas-cli":xo},Us={expo:{declined:{...Ao,"expo run:android":"Native Android builds need the Android SDK, which cannot run in the browser runtime.","expo run:ios":"Native iOS builds need Xcode, which cannot run in the browser runtime.","expo prebuild":"Native project generation cannot run in the browser runtime."},devCommand:"expo start",webArgs:["--web"],env:{CI:"1",BROWSER:"none",EXPO_NO_TELEMETRY:"1"}},capacitor:{declined:{...Ao,cap:"Capacitor native commands (cap run/open/sync) need a device toolchain; run the web dev server instead."},webArgs:[],env:{BROWSER:"none"}}},db=new Set(["npx","bunx"]);function Nc(e){let t=0;if(db.has($n(e[0]??"")))for(t=1;e[t]?.startsWith("-");)t++;const[n,...r]=e.slice(t);return n===void 0?[]:[$n(n),...r]}const Dc=(e,t)=>t.split(" ").every((n,r)=>e[r]===n);function ub(e,t){const n=Ha(t);if(!n.ok)return n;const r=Object.entries(Us[e].declined);for(const s of ms(t.command??"",t.args??[]).map(Nc)){const i=r.find(([o])=>Dc(s,o));if(i)return{ok:!1,reason:`Service "${t.id}": ${i[1]}`}}return{ok:!0}}function fb(e,t){const{devCommand:n,webArgs:r}=Us[e],s=t.args??[];if(!n||!Dc(Nc([t.command??"",...s]),n))return t;const i=r.filter(o=>!s.includes(o));return i.length===0?t:{...t,args:[...s,...i]}}function Yw(e,t,n={}){const{start:r}=tt(e,n);return{id:t,accepts:s=>ub(t,s),start:(s,i)=>r(fb(t,s),{...i,env:{...Us[t].env,...i.env}})}}const Qr=["logs","diagnostics","methodology"],jc={"path-absolute":"It is absolute.","path-parent":'It has a ".." segment.',"path-empty":"It is empty."},pb={methodology:".builderforce/methodology",logs:".builderforce/logs",diagnostics:".builderforce/diagnostics"},hb=/^[A-Za-z]:/;function qs(e){const t=e.trim();return t===""?"path-empty":t.startsWith("/")||t.startsWith("\\")||hb.test(t)?"path-absolute":t.split(/[/\\]/).some(n=>n==="..")?"path-parent":null}function Qw(e,t){return Lc(e)[t]??pb[t]}function Lc(e){const t={};if(typeof e!="object"||e===null||Array.isArray(e))return t;for(const n of Qr){const r=e[n];typeof r=="string"&&qs(r)===null&&(t[n]=r.trim())}return t}const mb=/^(\d+)(ms|s|m|h|d)$/,gb={ms:1,s:1e3,m:6e4,h:36e5,d:864e5};function Mc(e){const t=mb.exec(e.trim());if(!t)return;const n=Number(t[1])*gb[t[2]];return n>0&&Number.isSafeInteger(n)?n:void 0}function Be(e){return typeof e=="string"&&e.trim().length>0}function Je(e,t,n){return e===void 0?{}:O(e)?e:(n.push(v("invalid-value",t,{detail:"Expected an object keyed by id."})),{})}function he(e,t,n,r){e!==void 0&&!(typeof e=="string"&&t.includes(e))&&r.push(v("invalid-value",n,{value:String(e),detail:`Use one of: ${t.join(", ")}.`}))}function me(e,t,n,r){e!==void 0&&typeof e!==t&&r.push(v("invalid-value",n,{value:String(e),detail:`Expected a ${t}.`}))}function Ae(e,t,n){return e===void 0?[]:Array.isArray(e)&&e.every(r=>typeof r=="string")?e:(n.push(v("invalid-value",t,{detail:"Expected a list of strings."})),[])}function Ue(e,t,n,r){const s=e[t];if(s!=null&&s!=="")return s;r.push(v("missing-field",n,{value:t}))}function Uc(e,t,n){e!==void 0&&(typeof e!="string"||Mc(e)===void 0)&&n.push(v("invalid-duration",t,{value:String(e)}))}function Et(e,t,n){for(const r of Object.keys(e))(!es.test(r)||!fn(r))&&n.push(v("invalid-id",`${t}.${r}`,{value:r}))}function qc(e,t,n){const r=typeof e=="string"?cs(e):{ok:!1,reason:"Expected a string."};r.ok||n.push(v("invalid-schedule",t,{value:String(e),detail:r.reason}))}function Bc(e,t,n){e!==void 0&&!(typeof e=="string"&&ls(e))&&n.push(v("invalid-timezone",t,{value:String(e)}))}const $b=["/__bf","/__bfwc"],yb=/^\/[^/\\]+\.html?$/i;function Fc(e){const t=e.lastIndexOf("@");if(t<=0)return;const n=e.slice(0,t),r=e.slice(t+1);return n&&r&&!/\s/.test(e)&&ln(r)?{name:n,range:r}:void 0}function Jw(e){const t={};for(const n of e??[]){const r=typeof n=="string"?Fc(n):void 0;r&&(t[r.name]=r.range)}return t}function Xw(e){const t=At(e);if(t.kind==="argv"){const[n,...r]=t.argv;return n===void 0?void 0:{command:n,args:r}}return t.kind==="shell"?{command:"bfsh",args:["-c",t.line]}:void 0}function Wc(e){if(typeof e!="string")return null;try{const t=new URL(e);return(t.protocol==="http:"||t.protocol==="https:")&&!t.username&&!t.password&&!t.search&&!t.hash?t:null}catch{return null}}function Gc(e){return typeof e!="string"||!e.startsWith("/")||e==="/"||/[?#\\]/.test(e)||e.split("/").includes("..")?!1:!$b.some(t=>e===t||e.startsWith(`${t}/`))}function Zw(e){const t=e.ingress?.proxies;return Array.isArray(t)?t.filter(n=>O(n)&&Gc(n.path)&&Wc(n.target)!==null):[]}function bb(e,t){if(e===void 0)return;if(!Array.isArray(e)){t.push(v("invalid-value","ingress.proxies",{detail:'Expected a list of { "path", "target" }.'}));return}const n=new Set;e.forEach((r,s)=>{const i=`ingress.proxies.${s}`;if(!O(r)){t.push(v("invalid-value",i,{detail:'Expected { "path", "target" }.'}));return}Gc(r.path)?n.has(r.path.replace(/\/+$/,""))?t.push(v("invalid-value",`${i}.path`,{value:r.path,detail:"Another proxy has this path."})):n.add(r.path.replace(/\/+$/,"")):t.push(v("invalid-value",`${i}.path`,{value:r.path===void 0?void 0:String(r.path),detail:'A proxy path starts with "/", is not "/" and does not use /__bf or /__bfwc.'})),Wc(r.target)===null&&t.push(v("invalid-value",`${i}.target`,{value:r.target===void 0?void 0:String(r.target),detail:"A proxy target is an http(s) URL without credentials, query or fragment."}))})}function pr(e,t,n){return e===void 0?[]:Array.isArray(e)&&e.every(Be)?e:(n.push(v("invalid-value",t,{detail:"Expected a list of non-empty strings."})),[])}function wb(e,t){pr(e.setup,"setup",t).forEach((n,r)=>{At(n).kind==="invalid"&&t.push(v("invalid-value",`setup.${r}`,{value:n,detail:"The command line cannot be read."}))}),e.startPage!==void 0&&!(typeof e.startPage=="string"&&yb.test(e.startPage))&&t.push(v("invalid-value","startPage",{value:String(e.startPage),detail:'A start page is an HTML file directly in the project, like "/mockup.html".'})),pr(e.egress,"egress",t),pr(e.cdnPins,"cdnPins",t).forEach((n,r)=>{Fc(n)===void 0&&t.push(v("invalid-value",`cdnPins.${r}`,{value:n,detail:'A pin is "name@range", e.g. "react@^18.3.0", with a registry range.'}))}),bb(O(e.ingress)?e.ingress.proxies:void 0,t)}const vb=e=>({supported:!1,reason:`${e} in the browser arrives in a later release.`}),L=e=>({supported:!0,provider:e}),de=e=>({supported:!1,reason:e}),Po="Infrastructure modules are applied only by a customer-cloud target (AWS, Azure, GCP).",Bs={postgres:{browser:L("pglite"),cloudflare:L("neon"),aws:L("rds"),azure:L("azure-postgres"),gcp:L("cloud-sql")},redis:{browser:L("valkey"),cloudflare:L("upstash"),aws:L("elasticache"),azure:L("azure-cache"),gcp:L("memorystore")},queue:{browser:L("valkey"),cloudflare:L("cloudflare-queues"),aws:L("sqs"),azure:L("service-bus"),gcp:L("pubsub")},"object-storage":{browser:L("indexeddb-s3"),cloudflare:L("r2"),aws:L("s3"),azure:L("blob-storage"),gcp:L("gcs")},mail:{browser:vb("The mail catcher"),cloudflare:L("connection"),aws:L("connection"),azure:L("connection"),gcp:L("connection")},graph:{browser:de("A graph database (Neo4j, Memgraph) has no browser stand-in that speaks its protocol."),cloudflare:de("Cloudflare hosts no graph database."),aws:L("connection"),azure:L("connection"),gcp:L("connection")},connection:{browser:L("vault"),cloudflare:L("vault"),aws:L("vault"),azure:L("vault"),gcp:L("vault")},ai:{browser:L("host-relay"),cloudflare:de("app-token"),aws:de("app-token"),azure:de("app-token"),gcp:de("app-token")},external:{browser:de(Po),cloudflare:de(Po),aws:L("opentofu"),azure:L("opentofu"),gcp:L("opentofu")}},Hc={browser:{supported:!1,reason:"Scheduled jobs arrive in a later release."},cloudflare:L("cron-triggers"),aws:L("eventbridge"),azure:L("container-apps-jobs"),gcp:L("cloud-scheduler")},ev=Object.keys(Bs);function zc(e){return typeof e=="string"&&Object.prototype.hasOwnProperty.call(Bs,e)}function Fs(e,t){const n=zc(e)?Bs[e]:void 0;return n?n[t]??de(`"${t}" is not a known target.`):de(`"${e}" is not a known resource type.`)}function tv(e,t){return Fs(e,t).supported}const _b=["model","models","modelId","provider"],kb=["role","workload"],Eb=/[/:.]/,Vc={manual:["manual"],cron:["cron","timezone"],service:["service","event"],event:["event"]},Sb='A trigger is { "manual": true }, { "cron", "timezone"? }, { "service", "event" } or { "event" }.';function Tb(e){const t=Object.keys(Vc).filter(r=>e[r]!==void 0),n=t.includes("service")?t.filter(r=>r!=="event"):t;return n.length===1?n[0]:void 0}function Ws(e,t,n){for(const r of e)n.push(v("invalid-value",r.path?`${t}.${r.path}`:t,{detail:r.detail}))}function xb(e,t,n){const r=Je(e.capabilities,"capabilities",n);Et(r,"capabilities",n);const s=[];for(const[o,a]of Object.entries(r)){const c=`capabilities.${o}`,l=t.get(o);if(!l){n.push(v("unknown-capability",c,{value:o}));continue}s.push(o);for(const d of l.dependsOn)ee(r,d)||n.push(v("capability-missing-dependency",c,{value:d}));Ws(l.validateConfig?.(a)??[],c,n)}const i=Ou(s,t);i.ok||n.push(v("capability-dependency-cycle","capabilities",{detail:i.cycle.join(" → ")}));for(const[o,a]of Object.entries(as(e))){const c=O(a)?a.target:void 0;if(os.includes(c))for(const l of s)for(const d of t.get(l).requires){const u=Fs(d,c);u.supported||n.push(v("capability-unsupported-target",`environments.${o}`,{severity:"warning",value:l,detail:`It needs "${d}": ${u.reason??"unsupported"}.`}))}}}function Ob(e){const t=O(e.capabilities)?e.capabilities:{},n=ee(t,St)?t[St]:void 0;return O(n)&&(hs.validateConfig?.(n)??[]).length===0?n:{}}function Ab(e,t,n){const r=kb.filter(o=>e[o]!==void 0);if(r.length===0){n.push(v("missing-field",t,{value:"role"}));return}if(r.length>1){n.push(v("invalid-value",t,{detail:"Declare a role or a workload, not both."}));return}const s=r[0],i=e[s];typeof i=="string"&&Ia.test(i)||(typeof i=="string"&&Eb.test(i)?n.push(v("agent-model-id",`${t}.${s}`,{value:i})):n.push(v("invalid-value",`${t}.${s}`,{value:String(i),detail:'A role is a lowercase key, e.g. "developer".'})))}function Pb(e,t,n){if(typeof e!="string"){me(e,"string",t,n);return}const r=qs(e);r&&n.push(v("invalid-path",t,{value:e,detail:jc[r]}))}function Cb(e,t,n,r){const s=La(e);if(Ws(s,t,r),!(s.length>0||!Array.isArray(e))){for(const i of e)i.startsWith(kf)&&!Ef(i)&&r.push(v("invalid-value",t,{value:i,detail:`Environment tools: ${Ba.join(", ")}.`}));r.push(...Ma(e,n,t))}}function Rb(e,t,n,r){const s=ja(e);Ws(s,t,r),!(s.length>0||!O(e))&&r.push(...Ua(e,n,t))}function Ib(e,t,n,r){if(e!==void 0){if(!Array.isArray(e)){r.push(v("invalid-value",t,{detail:"Expected a list of triggers."}));return}e.forEach((s,i)=>{const o=`${t}.${i}`,a=O(s)?Tb(s):void 0;if(!a||!Object.keys(s).every(l=>Vc[a].includes(l))){r.push(v("invalid-value",o,{detail:Sb}));return}const c=s;a==="manual"?c.manual!==!0&&r.push(v("invalid-value",`${o}.manual`,{value:String(c.manual),detail:"Set it to true."})):a==="cron"?(qc(c.cron,`${o}.cron`,r),Bc(c.timezone,`${o}.timezone`,r)):a==="event"?typeof c.event=="string"&&Ra.test(c.event)||r.push(v("invalid-value",`${o}.event`,{value:String(c.event),detail:'An event name is dotted lowercase segments, e.g. "opportunity.detected".'})):((typeof c.service!="string"||!ee(n,c.service))&&r.push(v("unknown-service",`${o}.service`,{value:String(c.service)})),Be(c.event)||r.push(v("missing-field",o,{value:"event"})))})}}function Nb(e,t,n){const r=Je(e.agents,"agents",n);Et(r,"agents",n);const s=Object.keys(r);if(s.length===0)return;const i=O(e.capabilities)?e.capabilities:{};ee(i,St)||n.push(v("capability-not-enabled","agents",{value:St}));const o=Ob(e);n.push(...qa("maxAgents",s.length,o.maxAgents,"agents",`At most ${o.maxAgents} agents; ${s.length} are declared.`));for(const[a,c]of Object.entries(r)){const l=`agents.${a}`;if(!O(c)){n.push(v("invalid-value",l,{detail:"Expected an agent object."}));continue}for(const d of _b)ee(c,d)&&n.push(v("agent-model-id",`${l}.${d}`,{value:d}));Ab(c,l,n),Pb(c.instructions,`${l}.instructions`,n),Ae(c.skills,`${l}.skills`,n),Cb(c.tools,`${l}.tools`,o,n),c.memory!==void 0&&!(typeof c.memory=="string"&&es.test(c.memory))&&n.push(v("invalid-value",`${l}.memory`,{value:String(c.memory),detail:'A memory namespace starts with a letter and has only letters, digits, "_" and "-".'})),Ib(c.triggers,`${l}.triggers`,t,n),Rb(c.budget,`${l}.budget`,o,n)}}function Db(e){const t=O(e.capabilities)?e.capabilities:{};if(!ee(t,mn))return;const n=t[mn];return O(n)&&(Ca.validateConfig?.(n)??[]).length===0?n:void 0}function jb(e,t){const n=Db(e);if(!n)return;const r=O(e.agents)?e.agents:{},s=`capabilities.${mn}`,i=(a,c)=>ee(r,a)?!0:(t.push(v("unknown-agent",c,{value:a})),!1);n.executive!==void 0&&i(n.executive,`${s}.executive`);const o=new Map;for(const[a,c]of Object.entries(n.departments??{})){const l=`${s}.departments.${a}`;c.agents.forEach((d,u)=>{if(!i(d,`${l}.agents.${u}`))return;const f=o.get(d);f!==void 0&&f!==a?t.push(v("invalid-value",`${l}.agents.${u}`,{value:d,detail:`An agent belongs to one department; "${d}" is already in "${f}".`})):o.set(d,a)}),c.lead!==void 0&&i(c.lead,`${l}.lead`)&&!c.agents.includes(c.lead)&&t.push(v("invalid-value",`${l}.lead`,{value:c.lead,detail:`A lead is one of the department's own agents; add it to "agents".`}))}}const Kc="node",Yc="browser",Jr=(e,t)=>e===Kc&&t===Yc;function Qc(e,t,n,r){const s=n===Kc?`the ${r} target has no shell to run it`:`the ${n} runtime has no shell to run it`;return v("shell-command-unsupported",`${e}.command`,{value:t,detail:`Only node services on the ${Yc} target run a command through the shell (bfsh); ${s}.`})}function Pn(e,t,n,r=At(t)){if(r.kind==="invalid")return[v("invalid-value",`${e}.command`,{value:t,detail:`The command line cannot be read: ${r.reason}.`})];const s=[];return r.kind==="shell"&&n!==void 0&&n.length>0&&s.push(v("shell-command-with-args",`${e}.args`,{value:t})),r.strayBackslash&&s.push(v("command-backslash",`${e}.command`,{severity:"warning",value:t})),s}function Lb(e){return e.code==="command-backslash"}function Mb(e,t,n,r){const s=t.args??[],i=`services.${e}`,o=At(t.command);if(r.push(...Pn(i,t.command,s,o)),o.kind==="argv"){const[a,...c]=o.argv,l=[...c,...s];return l.length>0?{command:a,args:l}:{command:a}}if(o.kind==="shell"){if(Jr(t.runtime,n)&&s.length===0)return{command:"bfsh",args:["-c",o.line]};Jr(t.runtime,n)||r.push(Qc(i,t.command,t.runtime,n))}return s.length>0?{command:t.command,args:[...s]}:{command:t.command}}function Ub(e,t,n,r){const s=t.run;if(!s||typeof s.command!="string")return[];const i=`jobs.${e}.run`,o=At(s.command),a=Pn(i,s.command,void 0,o),c=n[s.service]?.runtime;return o.kind==="shell"&&c!==void 0&&Hc[r].supported&&!Jr(c,r)&&a.push(Qc(i,s.command,c,r)),a}const qb=["http","port","query","exitZero","started"],Bb=["redis","native"],Fb=["neo4j","memgraph","age"],Wb=["frontend","backend"],Gb=["never","on-failure","always"],Jc=["session","always-on"],Hb=["concurrency","cpu","requests"],zb=["allow","forbid","replace"],Vb=["skip","run-once"];function Kb(e,t){for(const[n,r]of Object.entries(e)){const s=`resources.${n}`;if(!O(r)){t.push(v("invalid-value",s,{detail:"Expected a resource object."}));continue}const i=Ue(r,"type",s,t);if(i!==void 0){if(!zc(i)){t.push(v("unknown-resource-type",`${s}.type`,{value:String(i)}));continue}switch((i==="postgres"||i==="redis")&&me(r.persistent,"boolean",`${s}.persistent`,t),i){case"postgres":for(const o of Ae(r.extensions,`${s}.extensions`,t))Js.includes(o)||t.push(v("invalid-value",`${s}.extensions`,{value:o,detail:`Use one of: ${Js.join(", ")}.`}));me(r.name,"string",`${s}.name`,t);break;case"redis":r.maxMemoryMb!==void 0&&!(typeof r.maxMemoryMb=="number"&&r.maxMemoryMb>0)&&t.push(v("invalid-value",`${s}.maxMemoryMb`,{value:String(r.maxMemoryMb),detail:"Expected a positive number."}));break;case"queue":{const o=Ue(r,"engine",s,t);if(he(o,Bb,`${s}.engine`,t),o==="redis"){const a=typeof r.on=="string"?e[r.on]:void 0;(!O(a)||a.type!=="redis")&&t.push(v("invalid-queue-host",`${s}.on`,{value:r.on===void 0?void 0:String(r.on)}))}break}case"graph":he(Ue(r,"engine",s,t),Fb,`${s}.engine`,t);break;case"connection":Be(r.connection)||t.push(v("missing-field",s,{value:"connection"}));break;case"ai":Ae(r.models,`${s}.models`,t);break;case"external":Be(r.module)||t.push(v("missing-field",s,{value:"module"})),Ae(r.outputs,`${s}.outputs`,t);break}}}}function Yb(e,t,n){if(e===void 0)return;if(!O(e)){n.push(v("invalid-readiness",t));return}const r=qb.filter(s=>e[s]!==void 0);r.length!==1?n.push(v("invalid-readiness",t,{detail:r.length>1?`It names ${r.join(" and ")}.`:void 0})):(r[0]==="http"?!(typeof e.http=="string"&&e.http.startsWith("/")):e[r[0]]!==!0)&&n.push(v("invalid-readiness",`${t}.${r[0]}`,{detail:r[0]==="http"?'An http check names a path starting with "/".':"Set it to true."})),Uc(e.timeout,`${t}.timeout`,n)}const Co=e=>e.split(/[\\/]+/).filter(t=>t!==""&&t!==".");function Qb(e,t,n){const r=Co(e);if(r.length===0)return'Expected a path below the project root, such as "/scripts/lib".';if(r.includes(".."))return'It has a ".." segment.';if(r.includes(".bfwc"))return"It is inside .bfwc, which belongs to the runtime.";for(const[s,i]of Object.entries(n)){if(s===t||!O(i)||typeof i.root!="string")continue;const o=Co(i.root);if(o.length>0&&o.every((a,c)=>r[c]===a))return`It is inside the root of service "${s}"; one service never reads another's directory.`}}function Jb(e,t,n){const r=new Map;for(const[s,i]of Object.entries(e)){const o=`services.${s}`;if(!O(i)){n.push(v("invalid-value",o,{detail:"Expected a service object."}));continue}if(ee(t,s)&&n.push(v("duplicate-id",o,{value:s})),Be(i.runtime)||n.push(v("missing-field",o,{value:"runtime"})),Be(i.command)?n.push(...Pn(o,i.command,Array.isArray(i.args)?i.args:void 0)):n.push(v("missing-field",o,{value:"command"})),me(i.root,"string",`${o}.root`,n),Ae(i.args,`${o}.args`,n),i.port!==void 0){const a=i.port;typeof a!="number"||!Number.isInteger(a)||a<1||a>65535?n.push(v("invalid-port",`${o}.port`,{value:String(a)})):r.set(a,[...r.get(a)??[],s])}he(i.role,Wb,`${o}.role`,n);for(const a of Ae(i.uses,`${o}.uses`,n))ee(t,a)?i.role==="frontend"&&n.push(v("frontend-uses-credentials",`${o}.uses`,{value:a,severity:"warning"})):n.push(v("unknown-resource",`${o}.uses`,{value:a}));for(const a of Ae(i.dependsOn,`${o}.dependsOn`,n))ee(e,a)||n.push(v("unknown-service",`${o}.dependsOn`,{value:a}));if(Ae(i.reads,`${o}.reads`,n).forEach((a,c)=>{const l=Qb(a,s,e);l&&n.push(v("invalid-value",`${o}.reads.${c}`,{value:a,detail:l}))}),Yb(i.readiness,`${o}.readiness`,n),he(i.restart,Gb,`${o}.restart`,n),i.env!==void 0&&!(O(i.env)&&Object.values(i.env).every(a=>typeof a=="string")))n.push(v("invalid-value",`${o}.env`,{detail:"Expected an object of string values."}));else for(const[a,c]of Object.entries(i.env??{}))$l(c)&&n.push(v("invalid-value",`${o}.env.${a}`,{value:c,detail:"Reference another variable as ${UPPER_SNAKE_NAME}."}));he(i.availability,Jc,`${o}.availability`,n),Xb(i.scale,`${o}.scale`,n),me(i.enabled,"boolean",`${o}.enabled`,n),me(i.preview,"boolean",`${o}.preview`,n)}for(const[s,i]of r)i.length>1&&n.push(v("duplicate-port","services",{value:String(s),detail:`Claimed by ${i.join(", ")}.`}))}function Xb(e,t,n){if(e===void 0)return;if(!O(e)){n.push(v("invalid-value",t,{detail:"Expected an object."}));return}const r=s=>s===void 0||typeof s=="number"&&Number.isInteger(s)&&s>=0;!r(e.min)||!r(e.max)?n.push(v("invalid-value",t,{detail:"min and max are whole numbers of instances."})):typeof e.min=="number"&&typeof e.max=="number"&&e.min>e.max&&n.push(v("invalid-value",t,{detail:"min is above max."})),he(e.metric,Hb,`${t}.metric`,n)}function Zb(e,t,n){for(const[r,s]of Object.entries(e)){const i=`jobs.${r}`;if(!O(s)){n.push(v("invalid-value",i,{detail:"Expected a job object."}));continue}const o=Ue(s,"schedule",i,n);o!==void 0&&qc(o,`${i}.schedule`,n),Bc(s.timezone,`${i}.timezone`,n),s.run!==void 0&&s.invoke!==void 0?n.push(v("invalid-value",i,{detail:"A job either runs a command or invokes an endpoint, not both."})):s.run===void 0&&s.invoke===void 0&&n.push(v("missing-field",i,{value:"run"}));const a=s.run??s.invoke,c=`${i}.${s.run!==void 0?"run":"invoke"}`;if(a!==void 0&&!O(a))n.push(v("invalid-value",c,{detail:"Expected an object."}));else if(O(a)){const l=Ue(a,"service",c,n),d=typeof l=="string"?t[l]:void 0;l!==void 0&&d===void 0&&n.push(v("unknown-service",`${c}.service`,{value:String(l)})),s.run!==void 0?Be(a.command)?n.push(...Pn(c,a.command,void 0)):n.push(v("missing-field",c,{value:"command"})):(typeof a.path=="string"&&a.path.startsWith("/")||n.push(v("invalid-value",`${c}.path`,{value:a.path===void 0?void 0:String(a.path),detail:'An endpoint path starts with "/".'})),he(a.method,wa,`${c}.method`,n),O(d)&&d.port===void 0&&n.push(v("invoke-without-port",c,{value:String(l)})))}he(s.concurrency,zb,`${i}.concurrency`,n),Uc(s.timeout,`${i}.timeout`,n),he(s.missed,Vb,`${i}.missed`,n),he(s.availability,Jc,`${i}.availability`,n)}}function ew(e,t,n){if(e===void 0)return;const r=O(e)?e.routes:void 0;if(!(r===void 0&&O(e)&&e.proxies!==void 0)){if(!Array.isArray(r)){n.push(v("invalid-value","ingress",{detail:'Expected { "routes": [...] }.'}));return}r.forEach((s,i)=>{const o=`ingress.routes.${i}`;!O(s)||!(typeof s.path=="string"&&s.path.startsWith("/"))?n.push(v("invalid-value",o,{detail:'A route has a path starting with "/" and a service.'})):(typeof s.service!="string"||!ee(t,s.service))&&n.push(v("unknown-service",`${o}.service`,{value:String(s.service)}))})}}function tw(e,t){Je(e.environments,"environments",t);for(const[n,r]of Object.entries(as(e))){const s=`environments.${n}`;if(!O(r)){t.push(v("invalid-value",s,{detail:"Expected an environment object."}));continue}const i=Ue(r,"target",s,t);i!==void 0&&!os.includes(i)&&t.push(v("unknown-target",`${s}.target`,{value:String(i)}));const o=Ue(r,"tier",s,t);o!==void 0&&!ba.includes(o)&&t.push(v("invalid-tier",`${s}.tier`,{value:String(o)})),me(r.debug,"boolean",`${s}.debug`,t),me(r.connection,"string",`${s}.connection`,t),o==="production"&&r.debug===!0&&t.push(v("debug-in-production",`${s}.debug`,{value:n})),t.push(..._a(e,n,r))}}function nw(e,t){if(e!==void 0){if(!O(e)){t.push(v("invalid-value","paths",{severity:"warning",detail:"Expected an object with logs, diagnostics or methodology."}));return}for(const[n,r]of Object.entries(e)){const s=`paths.${n}`;if(!Qr.includes(n))t.push(v("invalid-value",s,{severity:"warning",detail:`Use one of: ${Qr.join(", ")}.`}));else if(typeof r!="string")t.push(v("invalid-value",s,{severity:"warning",value:String(r),detail:"Expected a string."}));else{const i=qs(r);i&&t.push(v("invalid-path",s,{severity:"warning",value:r,detail:jc[i]}))}}}}function Xc(e,t={}){const n=[],r=e;r.version!==1&&n.push(v("unsupported-version","version",{value:String(r.version)})),me(r.name,"string","name",n),me(r.$schema,"string","$schema",n);const s=Je(r.resources,"resources",n),i=Je(r.services,"services",n),o=Je(r.jobs,"jobs",n);return Et(s,"resources",n),Et(i,"services",n),Et(o,"jobs",n),Kb(s,n),Jb(i,s,n),Zb(o,i,n),ew(r.ingress,i,n),wb(r,n),tw(e,n),nw(r.paths,n),xb(e,t.capabilities??Ar,n),Nb(e,i,n),jb(e,n),n}function nv(e,t={}){let n;try{n=JSON.parse(e.replace(/^﻿/,""))}catch(c){return{manifest:null,issues:[v("invalid-json","",{detail:c instanceof Error?c.message:String(c)})]}}if(!O(n))return{manifest:null,issues:[v("not-an-object","")]};if(n.version===void 0)return{manifest:null,legacy:n,issues:[v("legacy-format","version",{severity:"info"})]};if(n.version!==1)return{manifest:null,issues:[v("unsupported-version","version",{value:JSON.stringify(n.version)})]};const r=Xc(n,t);if(n.paths===void 0)return{manifest:n,issues:r};const{paths:s,...i}=n,o=Lc(s);return{manifest:Object.keys(o).length?{...i,paths:o}:i,issues:r}}const rw={node:[{name:"NODE_ENV",values:{production:"production",development:"development",debug:"development"}}],php:[{name:"APP_ENV",values:{production:"production",development:"local",debug:"local"}},{name:"APP_DEBUG",values:{production:"false",development:"false",debug:"true"}}],dotnet:[{name:"ASPNETCORE_ENVIRONMENT",values:{production:"Production",development:"Development",debug:"Development"}},{name:"DOTNET_ENVIRONMENT",values:{production:"Production",development:"Development",debug:"Development"}}],python:[{name:"FLASK_DEBUG",values:{production:"0",development:"0",debug:"1"}},{name:"DJANGO_DEBUG",values:{production:"False",development:"False",debug:"True"}},{name:"PYTHONDEVMODE",values:{debug:"1"}}],rust:[{name:"RUST_LOG",values:{production:"info",development:"info",debug:"debug"}}]};function Gs(e){return e.tier==="non-production"&&e.debug===!0}function sw(e){return e.tier==="production"?"production":Gs(e)?"debug":"development"}function iw(e,t){const n=sw(t),r={BUILDERFORCE_ENV:t.name,BUILDERFORCE_TIER:t.tier,BUILDERFORCE_DEBUG:String(Gs(t))};for(const s of rw[e]??[]){const i=s.values[n];i!==void 0&&(r[s.name]=i)}return r}function rv(e){return e.tier!=="non-production"?"off":Gs(e)?"verbose":"basic"}const ow={postgres:5432},Zc=new Set(["connection","ai"]);function aw(e){const t=e.timeout===void 0?void 0:Mc(e.timeout),n=t===void 0?{}:{timeoutMs:t};if("http"in e)return{kind:"http",path:e.http,...n};if("port"in e)return{kind:"port",...n};if("query"in e)return{kind:"query",...n};if("exitZero"in e)return{kind:"exit-zero",...n};if("started"in e)return{kind:"started",...n}}function Ro(e,t){let n=e;for(;t.has(n);)n++;return t.add(n),n}function cw(e,t,n,r,s,i){const o=(t.uses??[]).flatMap(u=>{if(r.has(u))return[u];const f=s[u];return n.target==="browser"&&f?.type==="queue"&&f.engine==="redis"&&f.on&&r.has(f.on)?[f.on]:[]}),a=[...new Set([...t.dependsOn??[],...o])],c=(t.uses??[]).flatMap(u=>{const f=s[u];if(n.target==="browser"&&f?.type==="queue"&&f.engine==="redis")return[{id:u,type:"queue"}];if(n.target==="browser"&&f?.type==="object-storage")return[{id:u,type:f.type}];if(!f||!Zc.has(f.type))return[];const p={id:u,type:f.type};return f.type==="ai"&&f.models&&(p.models=[...f.models]),[p]}),l=t.readiness?aw(t.readiness):t.port===void 0&&t.restart==="always"?{kind:"started"}:void 0,d={id:e,type:"application",runtime:t.runtime,env:{...iw(t.runtime,n),...t.env}};return t.role&&(d.role=t.role),t.root&&(d.root=t.root),t.command?Object.assign(d,Mb(e,t,n.target,i)):t.args&&(d.args=[...t.args]),t.port!==void 0&&(d.port=t.port),a.length>0&&(d.dependsOn=a),t.reads&&t.reads.length>0&&(d.reads=[...t.reads]),t.preview===!0&&(d.preview=!0),l&&(d.readiness=l),t.restart&&(d.restartPolicy=t.restart),c.length>0&&(d.resourceUses=c),d}function lw(e,t,n,r,s){return{id:e,type:"database",runtime:n,port:r,database:{engine:"postgres",provider:n,persistent:Sa(t.persistent,s),...t.name?{name:t.name}:{},...t.extensions?.length?{extensions:[...t.extensions]}:{}}}}function dw(e){if(e.code.startsWith("ingress-"))return v("spec","ingress",{spec:e});const t="serviceId"in e?e.serviceId:void 0;return v("spec",t?`services.${t}`:"services",{spec:e})}function uw(e,t,n){if(n.size===0)return[];const r=[],s=(i,o)=>{typeof o=="string"&&n.has(o)&&r.push(v("disabled-service",i,{value:o}))};for(const[i,o]of t)for(const a of o.dependsOn??[])s(`services.${i}.dependsOn`,a);(e.ingress?.routes??[]).forEach((i,o)=>s(`ingress.routes.${o}.service`,i.service));for(const[i,o]of Object.entries(O(e.jobs)?e.jobs:{}))s(`jobs.${i}.${o.run?"run":"invoke"}.service`,(o.run??o.invoke)?.service);return r}function sv(e,t,n){const r=Iu(e,t),s=[...Xc(e).filter(E=>!Lb(E)),...r.issues],i=r.manifest,o=r.environment;if(!i||!o||wi(s))return{spec:null,environment:o,declined:[],issues:vi(s)};const a=i.resources??{},c=i.services??{},{durability:l}=of(i),d=Object.entries(c).filter(([,E])=>E.enabled!==!1),u=new Set(Object.keys(c).filter(E=>c[E].enabled===!1));s.push(...uw(i,d,u));const f=[],p=[],h=new Set,g=new Set(d.flatMap(([,E])=>E.port===void 0?[]:[E.port]));for(const[E,S]of Object.entries(a)){const I=Fs(S.type,o.target);if(!I.supported){f.push({id:E,reason:I.reason??`The ${o.target} target does not host "${S.type}" resources.`});continue}const A=ow[S.type];if(S.type==="postgres"&&A!==void 0&&I.provider)p.push(lw(E,S,I.provider,Ro(A,g),l)),h.add(E);else if(o.target==="browser"&&S.type==="redis"){const M=Object.values(a).some(U=>U.type==="queue"&&U.engine==="redis"&&U.on===E);if(M&&S.persistent===!1){f.push({id:E,reason:"A Redis queue requires persistent message storage."});continue}p.push({id:E,type:"database",runtime:"valkey",port:Ro(6379,g),database:{engine:"redis",provider:"valkey",persistent:M||Sa(S.persistent,l),maxMemoryMb:S.maxMemoryMb},readiness:{kind:"query"}}),h.add(E)}else o.target==="browser"&&S.type==="queue"?(S.engine!=="redis"||!S.on||a[S.on]?.type!=="redis")&&f.push({id:E,reason:"The browser supports Redis queues backed by a declared Redis resource."}):!Zc.has(S.type)&&!(S.type==="object-storage"&&o.target==="browser")&&f.push({id:E,reason:`"${S.type}" resources on ${o.target} are provisioned by its deployment, not run by the application runtime.`})}for(const[E,S]of d)p.push(cw(E,S,o,h,a,s));const $=O(i.jobs)?Object.keys(i.jobs):[];for(const[E,S]of Object.entries(i.jobs??{}))s.push(...Ub(E,S,c,o.target));const m=Hc[o.target];if(!m.supported)for(const E of $)s.push(v("jobs-not-run",`jobs.${E}`,{severity:"warning",detail:m.reason}));const y={projectId:n.projectId,services:p};i.name!==void 0&&(y.name=i.name);const b=i.ingress?.routes??[];b.length>0&&(y.ingress={routes:b.map(E=>({path:E.path,serviceId:E.service}))}),s.push(...zo(y).map(dw));const _=vi(s);return{spec:wi(_)?null:y,environment:o,declined:f,issues:_}}const el="^[A-Za-z][A-Za-z0-9_-]*$",fw="^\\d+(ms|s|m|h|d)$",ue=e=>({$ref:`#/$defs/${e}`}),Kt=e=>({type:"object",propertyNames:{pattern:el},additionalProperties:ue(e)}),Se={type:"array",items:{type:"string"}},Io={enum:["session","always-on"]},No={type:"string",pattern:Ia.source},Yt=(e,t)=>({type:"object",properties:e,required:t,additionalProperties:!1}),ge=(e,t={},n=[])=>({type:"object",properties:{type:{const:e},...t},required:["type",...n],additionalProperties:!1}),dt=(e,t)=>({type:"object",properties:{[e]:t,timeout:ue("duration")},required:[e],additionalProperties:!1}),iv={$schema:"https://json-schema.org/draft/2020-12/schema",$id:Pu,title:"Builderforce app manifest v1 (builderforce.json)",type:"object",properties:{$schema:{type:"string"},version:{const:1},name:{type:"string"},resources:Kt("resource"),services:Kt("service"),jobs:Kt("job"),ingress:ue("ingress"),environments:{type:"object",additionalProperties:ue("environment")},paths:ue("paths"),capabilities:{type:"object",properties:Object.fromEntries(Ar.ids().map(e=>[e,Ar.get(e).configSchema]))},agents:Kt("agent"),setup:{type:"array",items:{type:"string",minLength:1},description:"Command lines run once, in order, before the services start; the first non-zero exit stops the launch."},startPage:{type:"string",pattern:"^/[^/\\\\]+\\.html?$",description:'An HTML file directly in the project, shown at "/" instead of index.html.'},egress:{type:"array",items:{type:"string",pattern:"^(https|wss)://"},description:'Origins previews may reach beyond their own and the package CDN. https/wss origins, no path; a wildcard needs two labels after "*.".'},cdnPins:{type:"array",items:{type:"string",pattern:"^.+@.+$"},description:'Package versions pinned on the CDN, "name@range".'}},required:["version"],additionalProperties:!1,$defs:{duration:{type:"string",pattern:fw},budget:Na,trigger:{oneOf:[Yt({manual:{const:!0}},["manual"]),Yt({cron:{type:"string",minLength:1},timezone:{type:"string"}},["cron"]),Yt({service:{type:"string"},event:{type:"string",minLength:1}},["service","event"]),Yt({event:{type:"string",pattern:Ra.source}},["event"])]},agent:{type:"object",properties:{role:No,workload:No,instructions:{type:"string",description:"Project-relative. No absolute path, no .. segment."},skills:Se,tools:Da,memory:{type:"string",pattern:el},triggers:{type:"array",items:ue("trigger")},budget:ue("budget")},oneOf:[{required:["role"]},{required:["workload"]}],additionalProperties:!1},resource:{oneOf:[ge("postgres",{persistent:{type:"boolean"},extensions:Se,name:{type:"string"}}),ge("redis",{persistent:{type:"boolean"},maxMemoryMb:{type:"number",exclusiveMinimum:0}}),ge("queue",{engine:{enum:["redis","native"]},on:{type:"string"}},["engine"]),ge("object-storage"),ge("mail"),ge("graph",{engine:{enum:["neo4j","memgraph","age"]}},["engine"]),ge("connection",{connection:{type:"string",minLength:1}},["connection"]),ge("ai",{models:Se}),ge("external",{module:{type:"string",minLength:1},outputs:Se},["module"])]},readiness:{oneOf:[dt("http",{type:"string",pattern:"^/"}),dt("port",{const:!0}),dt("query",{const:!0}),dt("exitZero",{const:!0}),dt("started",{const:!0})]},service:{type:"object",properties:{runtime:{type:"string",minLength:1},root:{type:"string"},command:{type:"string",minLength:1},args:Se,port:{type:"integer",minimum:1,maximum:65535},role:{enum:["frontend","backend"]},uses:Se,dependsOn:Se,reads:Se,preview:{type:"boolean"},readiness:ue("readiness"),restart:{enum:["never","on-failure","always"]},env:{type:"object",additionalProperties:{type:"string"}},availability:Io,enabled:{type:"boolean"},scale:{type:"object",properties:{min:{type:"integer",minimum:0},max:{type:"integer",minimum:0},metric:{enum:["concurrency","cpu","requests"]}},additionalProperties:!1}},required:["runtime","command"],additionalProperties:!1},job:{type:"object",properties:{schedule:{type:"string",minLength:1},timezone:{type:"string"},run:{type:"object",properties:{service:{type:"string"},command:{type:"string",minLength:1}},required:["service","command"],additionalProperties:!1},invoke:{type:"object",properties:{service:{type:"string"},method:{enum:[...wa]},path:{type:"string",pattern:"^/"}},required:["service","path"],additionalProperties:!1},concurrency:{enum:["allow","forbid","replace"]},timeout:ue("duration"),missed:{enum:["skip","run-once"]},availability:Io},required:["schedule"],oneOf:[{required:["run"]},{required:["invoke"]}],additionalProperties:!1},ingress:{type:"object",properties:{routes:{type:"array",items:{type:"object",properties:{path:{type:"string",pattern:"^/"},service:{type:"string"}},required:["path","service"],additionalProperties:!1}},proxies:{type:"array",description:"Same-origin proxies to a host-side service (the local launcher). Loopback targets only.",items:{type:"object",properties:{path:{type:"string",pattern:"^/[^?#\\\\]+$",description:'Starts with "/", not "/__bf" or "/__bfwc".'},target:{type:"string",pattern:"^https?://",description:"An http(s) URL without credentials, query or fragment."}},required:["path","target"],additionalProperties:!1}}},anyOf:[{required:["routes"]},{required:["proxies"]}],additionalProperties:!1},overrides:{type:"object",properties:{services:{type:"object",additionalProperties:{type:"object"}},resources:{type:"object",additionalProperties:{type:"object"}},jobs:{type:"object",additionalProperties:{type:"object"}}},additionalProperties:!1},paths:{type:"object",properties:{logs:{type:"string",description:"Project-relative. Default .builderforce/logs. No absolute path, no .. segment."},diagnostics:{type:"string",description:"Project-relative. Default .builderforce/diagnostics. No absolute path, no .. segment."},methodology:{type:"string",description:"Project-relative. Default .builderforce/methodology. No absolute path, no .. segment."}},additionalProperties:!1},environment:{type:"object",properties:{target:{enum:[...os]},connection:{type:"string"},tier:{enum:[...ba]},debug:{type:"boolean"},overrides:ue("overrides")},required:["target","tier"],if:{properties:{tier:{const:"production"}}},then:{properties:{debug:{const:!1}}},additionalProperties:!1}}},pw=2**31-1,hw=6e4,mw="UTC",gw="allow",$w="skip";function ov(e){const t=[];for(const[n,r]of Object.entries(e.jobs??{}))t.push({id:`job:${n}`,source:"job",target:n,cron:r.schedule,timeZone:r.timezone,concurrency:r.concurrency,missed:r.missed});for(const[n,r]of Object.entries(e.agents??{}))(r.triggers??[]).forEach((s,i)=>{"cron"in s&&t.push({id:`agent:${n}:${i}`,source:"agent",target:n,cron:s.cron,timeZone:s.timezone})});return t}function av(e){const t=e.now??(()=>new Date),n=e.setTimer??((m,y)=>setTimeout(m,y)),r=e.clearTimer??(m=>clearTimeout(m)),{lease:s}=e,i=[],o=[];for(const m of e.triggers){const y=cs(m.cron),b=m.timeZone??mw;y.ok?ls(b)?o.push({trigger:m,schedule:y.schedule,timeZone:b,watermark:e.since?.getTime(),handle:void 0,running:new Set}):i.push({trigger:m,reason:`"${b}" is not an IANA time zone.`}):i.push({trigger:m,reason:y.reason})}let a=!1,c=!1,l;function d(){for(const m of o)m.handle!==void 0&&r(m.handle),m.handle=void 0;l=void 0}function u(){const m=s.state;if(!a||m.kind!=="owner"||m.fencingToken===l)return;l!==void 0&&h(),l=m.fencingToken;const y=t().getTime();for(const b of o)b.watermark??=y,g(b)}function f(m,y){const b=Math.max(0,y-t().getTime());m.handle=n(()=>{m.handle=void 0,g(m)},Math.min(b,pw))}function p(){const m=s.state;return l!==void 0&&m.kind==="owner"&&m.fencingToken===l&&s.assertFence(l)?!0:(h(),!1)}function h(){d();for(const m of o)m.watermark=void 0}function g(m){if(!a||!p())return;const y=t().getTime(),b=m.watermark??y,_=Ei(m.schedule,new Date(b),m.timeZone);if(_===void 0)return;if(_.getTime()>y){f(m,_.getTime());return}const E=Ei(m.schedule,new Date(Math.max(b,y-hw)),m.timeZone),S=E!==void 0&&E.getTime()<=y?E:void 0;m.watermark=y,(S===void 0||_.getTime()<S.getTime())&&(m.trigger.missed??$w)==="skip"&&e.onSkip?.(m.trigger,_,"missed"),S?$(m,S):m.trigger.missed==="run-once"&&$(m,_),g(m)}function $(m,y){const b=m.trigger.concurrency??gw;if(b==="forbid"&&m.running.size>0){e.onSkip?.(m.trigger,y,"overlap");return}if(b==="replace")for(const S of m.running)S.abort();const _=new AbortController;m.running.add(_);let E;try{E=e.onFire(m.trigger,y,_.signal)}catch(S){E=Promise.reject(S)}E.then(()=>m.running.delete(_),S=>{m.running.delete(_),e.onError(S,m.trigger,y)})}return{invalid:i,start(){a||(a=!0,c||(c=!0,s.onOwner(u)),u())},stop(){a=!1,d()}}}function cv(e,t,n={}){const r=n.task??((s,i)=>`Scheduled run of ${s.target} (${s.cron}) for ${i.toISOString()}`);return async(s,i,o)=>{if(s.source!=="agent")throw new Error(`Trigger ${s.id} is not an agent trigger.`);const{runId:a}=await e.start(s.target,{task:r(s,i),correlation:{...t,agentId:s.target,correlationId:`${s.id}@${i.toISOString()}`}});let c;const l=()=>{c??=e.cancel(a).then(()=>{},u=>({error:u}))};o.aborted?l():o.addEventListener("abort",l,{once:!0});try{for await(const u of e.events(a));}finally{o.removeEventListener("abort",l)}const d=await c;if(d)throw d.error}}export{In as ACTIVE_STATES,hs as AGENTS_CAPABILITY,St as AGENTS_CAPABILITY_ID,Or as AGENTS_POLICY_SCHEMA,xr as AGENT_BUDGET_KEYS,Na as AGENT_BUDGET_SCHEMA,Ia as AGENT_ROLE_PATTERN,Pu as APP_MANIFEST_SCHEMA_URL,iv as APP_MANIFEST_SCHEMA_V1,Ta as AUTONOMY_MODES,_l as ApplicationSpecError,Ga as ApplicationStartError,Ar as BUILTIN_CAPABILITIES,Eo as BUNDLE_CACHE_PREFIX,Lu as CHILD_RUNTIMES_CAPABILITY,Nu as CHILD_RUNTIMES_CAPABILITY_ID,Du as CHILD_RUNTIMES_CONFIG_SCHEMA,pn as CONNECTOR_KEY_PATTERN,$r as CREDENTIAL_POLICY,Bo as DATABASE_PROVIDER_DEFAULTS,ml as DATABASE_URL_SCHEMES,df as DEFAULT_AUTONOMY,Cu as DEFAULT_ENVIRONMENTS,Rw as DEFAULT_PGLITE_URL,n$ as DEFAULT_PHP_VERSION,r$ as DEFAULT_PHP_WASM_BASE_URL,Om as DEFAULT_PYODIDE_INDEX_URL,C$ as DEFAULT_REPOSITORY_URL,Ll as DEFAULT_RESTART_LIMITS,He as DIST_LIMITS,je as DOTNET_BUNDLE,ll as DOTNET_COMMAND_PATTERN,eb as DOTNET_ENV,Vt as DOTNET_KIND,ah as DatabaseCoordinationError,pe as DistRefused,Q as DotnetBundleError,ba as ENVIRONMENT_TIERS,Ra as EVENT_NAME_PATTERN,N$ as FETCH_POLICY,zt as FRONT_SCRIPT,wa as HTTP_METHODS,Zu as INTELLIGENCE_CAPABILITY,zu as INTELLIGENCE_CAPABILITY_ID,Yu as INTELLIGENCE_CONFIG_SCHEMA,Al as IllegalTransitionError,Ds as InvalidPackageName,Hc as JOB_CAPABILITIES,os as MANIFEST_TARGETS,Wr as MAX_RESPONSE_BYTES,pw as MAX_TIMER_DELAY_MS,Us as MOBILE_WEB_PROFILES,Hm as NATIVE_ONLY_PACKAGES,Ao as NATIVE_TOOLCHAIN_DECLINED,ap as NODE_DECLINED_COMMANDS,cp as NODE_READINESS,Oa as OBJECTIVE_PERIODS,hw as ON_TIME_TOLERANCE_MS,tg as OPEN_FILE_SYNC_MS,jc as PATH_ISSUE_DETAIL,Tm as PGLITE_VERSION,v$ as PGSQL_REASON,ol as PHP_COMMAND_PATTERN,Gt as PHP_KIND,wy as PHP_WASM_EXTENSIONS,mc as PHP_WASM_RELEASES,Mr as PHP_WASM_VERSION,pt as PIP_RECORD_LIMITS,Js as POSTGRES_EXTENSIONS,we as PROJECT_MOUNT,xm as PYODIDE_VERSION,sl as PYTHON_COMMAND_PATTERN,zy as REFERENCE_ROOT,$b as RESERVED_INGRESS_PREFIXES,Bs as RESOURCE_CAPABILITIES,ev as RESOURCE_TYPES,_t as RUNTIME_LIBRARY_ROOT,zm as RUNTIME_PROVIDED_PACKAGES,uv as RUST_COMPILE_GATE,fr as RUST_KIND,ul as RUST_PROFILE,De as ResolveError,pc as SEND_HIGH_WATER_MARK,fv as SERVER_COMMANDS,Ol as SERVICE_TRANSITIONS,Ea as SOURCE_USAGE_DEFAULTS,lf as STATE_CAPABILITY,ef as STATE_CAPABILITY_ID,nf as STATE_CONFIG_SCHEMA,tf as STATE_POLICY_DEFAULTS,Xe as STATE_STRATEGIES,so as SUPPORTED_PHP_VERSIONS,yt as ServiceFailure,ww as ServiceGraphPolicy,rw as TIER_ENV_CONVENTIONS,ps as TOOL_KEY_PATTERN,Da as TOOL_LIST_SCHEMA,Dr as TRAINING_ARTIFACT_DIR,Ji as TRAINING_SINK_DEFAULTS,Gg as VIRTUAL_TCP_MODULE,Ca as WORKFORCE_CAPABILITY,mn as WORKFORCE_CAPABILITY_ID,Aa as WORKFORCE_CONFIG_SCHEMA,pb as WORKSPACE_PATH_DEFAULTS,Qr as WORKSPACE_PATH_KEYS,xa as WORLD_PREVIEWS,ql as acceptApplication,ob as acceptsDotnetService,ub as acceptsMobileWebService,Ha as acceptsNodeService,Jn as acceptsPgliteService,vy as acceptsPhpService,t$ as acceptsPythonService,lb as acceptsRustService,Em as acceptsValkeyService,km as acceptsWorkersService,cv as agentTriggerFire,_f as allowedTools,Dm as artifactKeyId,Sl as assertValidSpec,xw as bodyChunks,ja as budgetIssues,Ua as budgetWideningIssues,Pl as canTransition,Jw as cdnPinsOf,G$ as checkDistUrl,et as checkPackageName,kn as checkPhpVersion,hh as claimDatabase,ov as collectTriggers,Oe as compareVersions,rb as compilePlan,tp as connectionSecretsUnfilled,qa as countWideningIssues,xu as createCapabilityRegistry,Fg as createChannelTransport,Wg as createDialTransport,Zy as createDotnetBridge,Gw as createDotnetProcessKind,zw as createDotnetProvider,Hw as createDotnetWorkerProcess,av as createJobScheduler,Cl as createLifecycle,Yw as createMobileWebProvider,tt as createNodeProvider,V$ as createPackageSource,Aw as createPgliteProvider,Uw as createPhpProcessKind,Fw as createPhpProvider,Bw as createPhpWorkerProcess,Nm as createPipRecord,Ul as createProviderRegistry,Nw as createPythonProcessKind,Lw as createPythonProvider,jw as createPythonWorkerProcess,Vw as createRustProcessKind,Kw as createRustProvider,jm as createTrainingArtifactStore,Fm as createTrainingChannel,qm as createTrainingSink,Cw as createValkeyProvider,Pw as createWorkersProvider,Wo as databaseName,Go as databaseUrl,g$ as declaredClasses,y$ as dependencyOrder,Zm as describeInstall,Ho as describeIssue,vw as describeManifestIssue,rv as diagnosticsLevel,$y as dialSocketClass,k$ as encodePackageName,$e as envName,as as environmentsOf,Sy as evaluateCondition,L$ as expandMinified,on as expandProperties,xc as expectedPlatform,Pc as findProject,jy as frameworkDefines,nn as fromPhpPath,Dw as fromPyodidePath,Y$ as frontScript,$o as githubRepository,Ay as globMatcher,$l as hasMalformedReference,fg as headersOf,qo as ingressPathKey,Zw as ingressProxiesOf,bw as ingressTable,Wc as ingressTargetUrl,yy as installPhpSockets,ug as installPythonExtensions,jr as installRequirements,hy as installRuntimeLibrary,zg as installVirtualSockets,yl as interpolateEnv,gr as isDotnetCommand,Gc as isIngressProxyPath,my as isLocalAddress,mr as isPhpCommand,xt as isPlatformPackage,hr as isPythonCommand,zc as isResourceType,Uo as isRustCommand,kw as isSourceEnabled,ls as isValidTimeZone,Ww as loadDotnetRuntime,Mw as loadPhpRuntime,Iw as loadPyodideRuntime,T$ as lockText,wi as manifestHasErrors,il as mapInvocationPaths,cl as mapPhpInvocationPaths,Zr as mayConnectToDatabase,Sr as mergeOverrides,fb as mobileWebService,Sw as narrowChildPolicy,Ow as narrowHostRelay,ic as nativeOnlyReason,Ei as nextFire,Vm as noWheelReason,ve as normalizeName,Au as orderByDependencies,Ou as orderCapabilities,Jm as packagesWithoutWheels,Fc as parseCdnPin,Is as parseConstraint,cs as parseCron,Mo as parseDotnetCommand,Mc as parseDuration,xy as parseFileBasedProgram,nv as parseManifest,jo as parsePhpCommand,Ty as parseProjectFile,Qm as parsePyproject,Do as parsePythonCommand,_s as parseRequirement,Ym as parseRequirementsTxt,fl as parseRustCommand,pv as parseServerCommand,nt as parseVersion,ws as parseWorkersCommand,bh as pgliteDataDir,Qe as phpLiteral,Ur as phpString,Lo as phpSurroundings,i$ as phpWasmModuleUrls,mo as pickVersion,Kr as planBuild,oc as planRequirements,Ns as platformShortfall,nb as prepareInvocation,Hg as pythonTcpModule,wc as rankVersions,En as readCapped,Hy as readLaunchProfile,Yy as readManifest,Es as readProjectRequirements,ks as readRequirementFile,se as readinessOf,Sn as receivesDatabaseCredentials,fo as requireArguments,Ew as resolveAutonomy,Iu as resolveEnvironment,B as resolveFrom,x$ as resolvePackages,_w as resolveSourceUsage,of as resolveStatePolicy,Fs as resourceCapability,Sa as resourcePersistent,Ml as restartDecision,hl as restartPolicyOf,an as roleOf,O$ as rootRequirements,J$ as routeRequest,P$ as runComposer,sb as runWithRuntime,S$ as runtimePackages,lo as satisfies,vl as serviceEnv,Vo as serviceGraph,gl as serviceMap,Xw as setupCommandOf,Ms as sha256Hex,Xo as shellCommandWords,Gy as splitArgs,At as splitCommandLine,Tw as startApplicationRuntime,gh as startDatabaseHost,Z$ as startPhpWebServer,hg as startPythonAppServer,mg as startRequestedAppServer,tv as targetSupports,iw as tierEnv,sw as tierMode,sv as toApplicationSpec,K as toPhpPath,Wt as toPyodidePath,aw as toReadinessSpec,Gm as tomlStringArray,Xi as tomlTable,La as toolListIssues,Ma as toolWideningIssues,gc as trackPhpWrites,gc as trackWrappedFsWrites,U$ as unpackDist,E$ as unsupportedRepositories,Lc as usableWorkspacePaths,Um as validArtifactPath,yc as validPackageName,Im as validPipInstall,Xc as validateManifest,zo as validateSpec,jb as validateWorkforce,qs as validateWorkspacePath,M$ as versionsOf,wl as withoutDatabaseCredentials,wm as workerEntrySource,Db as workforcePolicy,Qw as workspacePathOf,io as writeAutoloader};
