import{n as j,j as M,d as ee,r as G,P as xo,i as hn,p as Ns,m as Oo,a as $n,b as Ro,e as Ao,c as Ds,f as Ls,g as Io,h as Vn,k as mn,D as Co,l as Ms,o as qs,R as No,q as Do,s as Lo,t as Mo}from"./checkpointCompletion.worker-BYBj1JO2.js";import{u as x$,S as O$,v as R$}from"./checkpointCompletion.worker-BYBj1JO2.js";function ce(e){return e.readiness?e.readiness:e.type==="training"?{kind:"started"}:e.port===void 0?{kind:"exit-zero"}:{kind:"port"}}function qo(e){return e.restartPolicy??(e.type==="training"?"never":"on-failure")}function Tt(e){return e.role??"backend"}function js(e){const t=e.replace(/\/+$/,"");return t===""?"/":t}function Hh(e){const t=new Map(e.services.flatMap(i=>i.port===void 0?[]:[[i.id,i.port]])),n=(e.ingress?.routes??[]).flatMap(i=>t.has(i.serviceId)&&i.path?.startsWith("/")?[{path:js(i.path),serviceId:i.serviceId,port:t.get(i.serviceId)}]:[]).sort((i,o)=>o.path.length-i.path.length),r=e.services.filter(i=>i.type==="application"&&i.role==="frontend"),s=n.find(i=>i.path==="/")?.serviceId??(r.length===1?r[0].id:void 0);return s===void 0?{routes:n}:{routes:n,frontend:s}}const gn={frontend:{databaseCredentials:!1},backend:{databaseCredentials:!0}},jo={postgres:"postgres",postgresql:"postgres",mysql:"mysql",mongodb:"mongodb"};function tt(e){return e.toUpperCase().replace(/[^A-Z0-9]/g,"_")}function Uo(e){const t={};for(const n of e.services)n.type==="application"&&n.port!==void 0&&(t[`${tt(n.id)}_URL`]=`http://localhost:${n.port}`);return t}const Us={pglite:{name:"postgres",passwordless:!0}};function Fs(e,t){return t.name??Us[t.provider]?.name??e.id}function Bs(e,t,n){const r=jo[t.engine.toLowerCase()];if(!r||e.port===void 0)return;const s=Us[t.provider]??{},i=encodeURIComponent(n?.user??t.user??"postgres"),o=n?n.password:t.password??(s.passwordless?void 0:"postgres"),c=o===void 0?i:`${i}:${encodeURIComponent(o)}`;return`${r}://${c}@localhost:${e.port}/${encodeURIComponent(Fs(e,t))}`}function Kn(e){return e.type==="database"?!1:gn[Tt(e)].databaseCredentials}function Gs(e,t){return t.type==="database"&&Kn(e)&&(e.dependsOn??[]).includes(t.id)}function Fo(e){const t=new Set;for(const n of e.services){const r=n.type==="database"&&n.database?Bs(n,n.database):void 0;r&&t.add(r)}return t}function Bo(e,t){const n=Fo(t);return Object.fromEntries(Object.entries(e).filter(([r,s])=>r!=="DATABASE_URL"&&!r.endsWith("_DATABASE_URL")&&!n.has(s)))}function Go(e,t,n={}){const r=e.services.find(o=>o.id===t);if(!r)throw new Error(`No service "${t}" in this application.`);const i={...gn[Tt(r)].databaseCredentials?{...e.env}:Bo(e.env??{},e),...Uo(e)};if(i.BUILDERFORCE_SERVICE=r.id,i.BUILDERFORCE_PROJECT_ID=e.projectId,r.port!==void 0&&(i.PORT=String(r.port)),Kn(r)){const o=[];for(const c of r.dependsOn??[]){const a=e.services.find(d=>d.id===c&&d.type==="database");if(!a?.database||!Gs(r,a))continue;const l=Bs(a,a.database,n.databaseCredentials?.(a,r));l&&(i[`${tt(a.id)}_DATABASE_URL`]=l,o.push(l))}o.length===1&&(i.DATABASE_URL=o[0])}if(n.aiEndpoint&&gn[Tt(r)].databaseCredentials){const o=[];for(const c of r.resourceUses??[]){if(c.type!=="ai")continue;const a=n.aiEndpoint(c.id,r);if(!a)continue;const l=a.baseUrl.replace(/\/+$/,"");i[`${tt(c.id)}_AI_BASE_URL`]=l,o.push(l)}o.length===1&&(i.AI_BASE_URL=o[0])}return{...i,...r.env}}const Qn=/^[A-Za-z][A-Za-z0-9_-]*$/;function Ws(e){switch(e.code){case"missing-project-id":return"The application has no project id.";case"invalid-id":return`Service id "${e.serviceId}" must start with a letter and contain only letters, digits, "_" and "-".`;case"duplicate-service":return`Service id "${e.serviceId}" is used more than once.`;case"env-name-collision":return`Services ${e.serviceIds.join(", ")} would share the environment name ${e.envName}_URL.`;case"missing-runtime":return`Service "${e.serviceId}" names no runtime.`;case"unknown-dependency":return`Service "${e.serviceId}" depends on "${e.dependency}", which is not a service of this application.`;case"dependency-cycle":return`Services depend on each other in a cycle: ${e.cycle.join(" -> ")} -> ${e.cycle[0]}.`;case"invalid-port":return`Service "${e.serviceId}" has port ${e.port}; a port is a whole number from 1 to 65535.`;case"duplicate-port":return`Port ${e.port} is claimed by more than one service: ${e.serviceIds.join(", ")}.`;case"missing-port":return`Service "${e.serviceId}" uses "${e.readiness}" readiness but has no port.`;case"invalid-timeout":return`Service "${e.serviceId}" has readiness timeout ${e.timeoutMs}; a timeout is a positive number of milliseconds.`;case"missing-health-path":return`Service "${e.serviceId}" uses "http" readiness without a path.`;case"missing-command":return`Service "${e.serviceId}" has no command to run.`;case"missing-database":return`Database service "${e.serviceId}" has no database settings (engine, provider, persistent).`;case"training-port":return`Training service "${e.serviceId}" has a port; a training service serves nothing.`;case"ingress-invalid-path":return`Ingress route "${e.path}" must be a path starting with "/".`;case"ingress-duplicate-path":return`Ingress route "${e.path}" is declared more than once.`;case"ingress-unknown-service":return`Ingress route "${e.path}" names "${e.serviceId}", which is not a service of this application.`;case"ingress-missing-port":return`Ingress route "${e.path}" names service "${e.serviceId}", which has no port.`}}class Wo extends Error{issues;constructor(t){super(`Invalid application spec:
${t.map(n=>`- ${Ws(n)}`).join(`
`)}`),this.issues=t,this.name="ApplicationSpecError"}}function Hs(e){const t=[];e.projectId?.trim()||t.push({code:"missing-project-id"});const n=new Set,r=new Map,s=new Map;for(const i of e.services){Qn.test(i.id)||t.push({code:"invalid-id",serviceId:i.id}),n.has(i.id)?t.push({code:"duplicate-service",serviceId:i.id}):s.set(tt(i.id),[...s.get(tt(i.id))??[],i.id]),n.add(i.id),i.runtime?.trim()||t.push({code:"missing-runtime",serviceId:i.id}),i.port!==void 0&&(!Number.isInteger(i.port)||i.port<1||i.port>65535?t.push({code:"invalid-port",serviceId:i.id,port:i.port}):r.set(i.port,[...r.get(i.port)??[],i.id]));const o=ce(i);(o.kind==="port"||o.kind==="http")&&i.port===void 0&&t.push({code:"missing-port",serviceId:i.id,readiness:o.kind}),o.kind==="http"&&!o.path?.trim()&&t.push({code:"missing-health-path",serviceId:i.id}),o.timeoutMs!==void 0&&!(Number.isFinite(o.timeoutMs)&&o.timeoutMs>0)&&t.push({code:"invalid-timeout",serviceId:i.id,timeoutMs:o.timeoutMs}),i.type!=="database"&&!i.command&&t.push({code:"missing-command",serviceId:i.id}),i.type==="database"&&!i.database&&t.push({code:"missing-database",serviceId:i.id}),i.type==="training"&&i.port!==void 0&&t.push({code:"training-port",serviceId:i.id})}for(const[i,o]of s)o.length>1&&t.push({code:"env-name-collision",envName:i,serviceIds:o});for(const[i,o]of r)o.length>1&&t.push({code:"duplicate-port",port:i,serviceIds:o});for(const i of e.services)for(const o of i.dependsOn??[])n.has(o)||t.push({code:"unknown-dependency",serviceId:i.id,dependency:o});for(const i of Vo(e))t.push({code:"dependency-cycle",cycle:i});return t.push(...Ho(e)),t}function Ho(e){const t=[],n=new Map(e.services.map(s=>[s.id,s])),r=new Set;for(const s of e.ingress?.routes??[]){const i=typeof s.path=="string"?s.path:String(s.path);if(!i.startsWith("/")){t.push({code:"ingress-invalid-path",path:i});continue}const o=js(i);r.has(o)&&t.push({code:"ingress-duplicate-path",path:i}),r.add(o);const c=n.get(s.serviceId);c?c.port===void 0&&t.push({code:"ingress-missing-port",path:i,serviceId:s.serviceId}):t.push({code:"ingress-unknown-service",path:i,serviceId:s.serviceId})}return t}function zo(e){const t=Hs(e);if(t.length>0)throw new Wo(t);return e}function Vo(e){const t=new Map(e.services.map(a=>[a.id,a.dependsOn??[]])),n=new Map(e.services.map((a,l)=>[a.id,l])),r=new Set,s=[],i=new Set,o=[],c=a=>{if(r.has(a))return;const l=s.indexOf(a);if(l>=0){const d=s.slice(l),u=d.reduce(($,h,g)=>(n.get(h)??0)<(n.get(d[$])??0)?g:$,0),f=[...d.slice(u),...d.slice(0,u)],p=f.join("\0");i.has(p)||(i.add(p),o.push(f));return}s.push(a);for(const d of t.get(a)??[])t.has(d)&&c(d);s.pop(),r.add(a)};for(const a of e.services)c(a.id);return o}function zs(e){zo(e);const t=new Map(e.services.map(i=>[i.id,[...new Set(i.dependsOn??[])]])),n=new Map(e.services.map(i=>[i.id,[]]));for(const[i,o]of t)for(const c of o)n.get(c).push(i);const r=new Map([...t].map(([i,o])=>[i,o.length])),s=[];for(;s.length<e.services.length;){const i=e.services.find(o=>r.get(o.id)===0);r.delete(i.id),s.push(i.id);for(const o of n.get(i.id))r.set(o,r.get(o)-1)}return{startOrder:s,stopOrder:[...s].reverse(),dependenciesOf:i=>t.get(i)??[]}}const Ko={discovered:["preparing","failed"],preparing:["starting","stopping","failed"],starting:["ready","stopping","failed"],ready:["running","stopping","failed"],running:["stopping","stopped","failed"],stopping:["stopped","failed"],stopped:["preparing"],failed:["preparing","stopped"]},Bt=new Set(["preparing","starting","ready","running"]);class Qo extends Error{serviceId;from;to;constructor(t,n,r){super(`Service "${t}" cannot go from "${n}" to "${r}".`),this.serviceId=t,this.from=n,this.to=r,this.name="IllegalTransitionError"}}function Yo(e,t){return Ko[e].includes(t)}function Jo(e,t){let n="discovered";return{serviceId:e,get state(){return n},transition(r){if(!Yo(n,r))throw new Qo(e,n,r);const s={serviceId:e,from:n,to:r};return n=r,t?.(s),s}}}const st="workspace",Zo="workspace",Yn="platform",Cr=Object.freeze({applicationId:st,serviceId:Zo});function Xo(e){return e!==void 0&&e!==st&&e!==Yn}function He(e,t){return e.applicationId===t.applicationId&&e.serviceId===t.serviceId}const wt=Object.freeze({allow:!0});function ye(e){return{allow:!1,reason:e}}const ea=new Set([Yn,st]);class zh{applications=new Map;register(t,n){if(ea.has(t))throw new Error(`"${t}" is reserved and cannot name an application.`);if(this.applications.has(t))throw new Error(`Application "${t}" is already registered.`);zs(n);const r=new Map(n.services.map(s=>[s.id,new Set(s.dependsOn??[])]));return this.applications.set(t,r),()=>{this.applications.get(t)===r&&this.applications.delete(t)}}has(t){return this.applications.has(t)}decide(t,n){return t.applicationId===Yn||t.applicationId===st||He(t,n)?wt:t.applicationId!==n.applicationId?ye("port.not_owner"):this.declares(t,n.serviceId)?wt:ye("port.edge_not_declared")}declares(t,n){return this.applications.get(t.applicationId)?.get(t.serviceId)?.has(n)??!1}}const ta={maxRestarts:5,backoffMs:250,maxBackoffMs:5e3};function na(e,t,n,r,s={}){const{maxRestarts:i,backoffMs:o,maxBackoffMs:c}={...ta,...s};return t==="exit-zero"&&n===0?{restart:!1,reason:"completed"}:e==="always"||e==="on-failure"&&n!==0?r>=i?{restart:!1,reason:"limit"}:{restart:!0,delayMs:Math.min(c,o*2**r)}:{restart:!1,reason:"policy"}}function ra(e){const t=new Map(e.map(n=>[n.id,n]));return{providers:[...t.values()],resolve(n){const r=t.get(n.runtime);if(!r){const i=[...t.keys()].join(", ")||"none";return{ok:!1,reason:`No runtime provider for "${n.runtime}" (available: ${i}).`}}const s=r.accepts(n);return s.ok?{ok:!0,provider:r}:{ok:!1,reason:s.reason}}}}function sa(e,t){const n=[];for(const r of e){const s=t.resolve(r);s.ok||n.push({serviceId:r.id,reason:s.reason})}return n.length===0?{ok:!0}:{ok:!1,declined:n}}class H extends Error{incomplete;constructor(t,n=!1){super(t),this.incomplete=n}}const ia=["2>&1",">&2","2>>","<<-","&&","||",";;",">>","<<","2>","&>","|","&",";",">","<","(",")",`
`],oa=/^[?$#@*!0-9]/,aa=/[;|&<>()]/;function ca(e,t){let n=1;for(let r=t;r<e.length;r++){const s=e[r];if(s==="\\")r++;else if(s==="'")r=e.indexOf("'",r+1)<0?e.length:e.indexOf("'",r+1);else if(s==='"')for(r++;r<e.length&&e[r]!=='"';r++)e[r]==="\\"&&r++;else if(s==="(")n++;else if(s===")"&&--n===0)return r}throw new H("unexpected end of input: missing )",!0)}function wn(e,t,n){const r=e[t+1];if(r==="("){const i=ca(e,t+2);return[{kind:"cmd",source:e.slice(t+2,i),quoted:n},i+1]}if(r==="{"){const i=e.indexOf("}",t+2);if(i<0)throw new H("unexpected end of input: missing }",!0);const o=e.slice(t+2,i),c=/^([A-Za-z_][\w]*|[?$#@*!0-9])(?:(:-|-|:=|:\+)(.*))?$/s.exec(o);if(!c)throw new H(`bad substitution: \${${o}}`);const a={kind:"var",name:c[1],quoted:n};return c[2]&&(a.op=c[2],a.arg=la(c[3]??"",n)),[a,i+1]}if(r&&oa.test(r))return[{kind:"var",name:r,quoted:n},t+2];const s=/^[A-Za-z_]\w*/.exec(e.slice(t+1));return s?[{kind:"var",name:s[0],quoted:n},t+1+s[0].length]:[{kind:"text",value:"$",quoted:n},t+1]}function la(e,t){const n=Vs(e,!0),r=[];for(const s of n)s.type==="word"&&r.push(...s.word.map(i=>i.kind==="tilde"?i:{...i,quoted:t||"quoted"in i&&i.quoted}));return r}function da(e){const t=[];let n="";const r=()=>{n&&t.push({kind:"text",value:n,quoted:!0}),n=""};for(let s=0;s<e.length;){const i=e[s];if(i==="\\"&&/[$`\\\n]/.test(e[s+1]??""))e[s+1]!==`
`&&(n+=e[s+1]),s+=2;else if(i==="$"){r();const[o,c]=wn(e,s,!0);t.push(o),s=c}else if(i==="`"){r();const o=e.indexOf("`",s+1);if(o<0)throw new H("unterminated ` in here-document");t.push({kind:"cmd",source:e.slice(s+1,o),quoted:!0}),s=o+1}else n+=i,s++}return r(),t.length?t:[{kind:"text",value:"",quoted:!0}]}function ua(e,t,n){for(const r of n){const s=[];for(;;){if(t>=e.length)throw new H(`unexpected end of input: here-document delimited by ${r.delimiter}`,!0);const o=e.indexOf(`
`,t);let c=e.slice(t,o<0?e.length:o).replace(/\r$/,"");if(t=o<0?e.length:o+1,r.strip&&(c=c.replace(/^\t+/,"")),c===r.delimiter)break;if(o<0)throw new H(`unexpected end of input: here-document delimited by ${r.delimiter}`,!0);s.push(c)}const i=s.map(o=>o+`
`).join("");r.token.body=r.quoted?[{kind:"text",value:i,quoted:!0}]:da(i)}return n.length=0,t}function Vs(e,t=!1){const n=[],r=[];let s=0;for(;s<e.length;){const i=e[s];if(i===" "||i==="	"||i==="\r"){s++;continue}if(i==="\\"&&e[s+1]===`
`){s+=2;continue}if(i==="#"){for(;s<e.length&&e[s]!==`
`;)s++;continue}if(!t){const d=ia.find(u=>e.startsWith(u,s));if(d){if(n.push({type:"op",op:d}),s+=d.length,d===`
`&&r.length&&(s=ua(e,s,r)),d==="<<"||d==="<<-"){for(;e[s]===" "||e[s]==="	";)s++;const u=s;for(;s<e.length&&!/[\s;|&<>()]/.test(e[s]);)s++;const f=e.slice(u,s);if(!f)throw new H("syntax error: here-document needs a delimiter");const p={type:"heredoc"};n.push(p),r.push({token:p,delimiter:f.replace(/["'\\]/g,""),strip:d==="<<-",quoted:/["'\\]/.test(f)})}continue}}const o=[],c=s;let a="";const l=()=>{a&&o.push({kind:"text",value:a,quoted:!1}),a=""};for(e[s]==="~"&&(s+1>=e.length||/[\s/;|&<>()]/.test(e[s+1]))&&(o.push({kind:"tilde"}),s++);s<e.length;){const d=e[s];if(/[\s]/.test(d)&&!t||!t&&aa.test(d))break;if(d==="\\")a+=e[s+1]??"",s+=2;else if(d==="'"){const u=e.indexOf("'",s+1);if(u<0)throw new H("unexpected end of input: unterminated quote",!0);l(),o.push({kind:"text",value:e.slice(s+1,u),quoted:!0}),s=u+1}else if(d==='"'){l(),s++;let u="";const f=()=>{u&&o.push({kind:"text",value:u,quoted:!0}),u=""};let p=!1;for(;s<e.length;){const $=e[s];if($==='"'){p=!0,s++;break}if($==="\\"&&/["\\$`\n]/.test(e[s+1]??""))u+=e[s+1],s+=2;else if($==="$"){f();const[h,g]=wn(e,s,!0);o.push(h),s=g}else if($==="`"){f();const h=e.indexOf("`",s+1);if(h<0)throw new H("unexpected end of input: unterminated `",!0);o.push({kind:"cmd",source:e.slice(s+1,h),quoted:!0}),s=h+1}else u+=$,s++}if(!p)throw new H("unexpected end of input: unterminated quote",!0);f(),(!o.length||o[o.length-1].kind!=="text")&&o.push({kind:"text",value:"",quoted:!0})}else if(d==="$"){l();const[u,f]=wn(e,s,!1);o.push(u),s=f}else if(d==="`"){l();const u=e.indexOf("`",s+1);if(u<0)throw new H("unexpected end of input: unterminated `",!0);o.push({kind:"cmd",source:e.slice(s+1,u),quoted:!1}),s=u+1}else a+=d,s++}l(),n.push({type:"word",word:o,raw:e.slice(c,s)})}if(r.length)throw new H(`unexpected end of input: here-document delimited by ${r[0].delimiter}`,!0);return n}const fa=/^[A-Za-z_]\w*=/,pa=/[A-Za-z0-9._/:,@+-]/,ha=/^\[[0-9A-Fa-f.]*:[0-9A-Fa-f:.%\w]*\]/,$a=new Set([">",">>","<","2>","2>>","&>"]),ma=new Set(["2>&1",">&2","<<","<<-"]);function ga(e){const t={glob:!1,strayBackslash:!1},n=e.includes("://");for(let r=0;r<e.length;r++){const s=e[r];if(s==="'"){const i=e.indexOf("'",r+1);r=i<0?e.length:i}else if(s==='"')for(r++;r<e.length&&e[r]!=='"';r++)e[r]==="\\"&&r++;else if(s==="\\")pa.test(e[r+1]??"")&&(t.strayBackslash=!0),r++;else if(!n&&(s==="*"||s==="?"))t.glob=!0;else if(!n&&s==="["){const i=ha.exec(e.slice(r));i?r+=i[0].length-1:t.glob=!0}}return t}function Ks(e){let t="";for(const n of e){if(n.kind!=="text")return;t+=n.value}return t}const Qs=e=>e[0]?.kind==="text"&&!e[0].quoted&&fa.test(e[0].value);function Ys(e){try{return Vs(e.trim())}catch(t){if(t instanceof H)return t;throw t}}function Jn(e){const t=Ys(e);if(t instanceof H)return{kind:"invalid",reason:t.message};if(t.length===0)return{kind:"invalid",reason:"empty command"};const n=[];let r=!1,s=!1;for(const i of t){if(i.type!=="word"){r=!0;continue}const o=ga(i.raw);s||=o.strayBackslash;const c=Ks(i.word);c===void 0||o.glob||n.length===0&&Qs(i.word)?r=!0:n.push(c)}return r?{kind:"shell",line:e.trim(),strayBackslash:s}:{kind:"argv",argv:n,strayBackslash:s}}function Js(e){const t=Ys(e);if(t instanceof H)return[];const n=[],r=c=>{for(const a of c)a.kind==="cmd"?n.push(...Js(a.source)):a.kind==="var"&&a.arg&&r(a.arg)};let s=[],i=!1;const o=()=>{s.length>0&&n.push(s),s=[]};for(const c of t){if(c.type==="heredoc"){c.body&&r(c.body);continue}if(c.type==="op"){$a.has(c.op)?i=!0:ma.has(c.op)||(i=!1,o());continue}if(r(c.word),i){i=!1;continue}s.length===0&&Qs(c.word)||s.push(Ks(c.word)??c.raw)}return o(),n}const wa=new TextDecoder;class Zs{files=new Map;versions=new Map;mtimes=new Map;children=new Map([["/",new Set]]);explicit=new Set;listeners=new Map;queued=[];dispatching=!1;clock=0;content=t=>{const n=this.files.get(t);if(typeof n!="function")return n;const r=n();return this.files.set(t,r),r};writeFile(t,n){const r=j(t);if(r==="/"||this.children.has(r))throw new Error(`EISDIR: illegal operation on a directory, open '${r}'`);const s=!this.files.has(r);s&&this.link(r),this.files.set(r,n),this.versions.set(r,++this.clock),this.mtimes.set(r,Date.now()),this.emit({type:"write",path:r,created:s})}readFile(t){return this.content(j(t))}readText(t){const n=this.readFile(t);if(n!==void 0)return typeof n=="string"?n:wa.decode(n)}isFile(t){return this.files.has(j(t))}isDirectory(t){return this.children.has(j(t))}exists(t){return this.isFile(t)||this.isDirectory(t)}mkdir(t){const n=j(t);if(this.files.has(n))throw new Error(`EEXIST: file already exists, mkdir '${n}'`);if(n==="/")return;const r=this.children.has(n),s=r&&!this.explicit.has(n);if(this.explicit.add(n),r){s&&this.emit({type:"mkdir",path:n,promoted:!0},!0);return}this.ensureDir(n),this.emit({type:"mkdir",path:n})}seed(t,n=[]){for(const s of n){const i=j(s);if(i!=="/"){if(this.files.has(i))throw new Error(`EEXIST: file already exists, mkdir '${i}'`);this.explicit.add(i),this.ensureDir(i)}}const r=Date.now();for(const[s,i]of t){const o=j(s);if(o==="/"||this.children.has(o))throw new Error(`EISDIR: illegal operation on a directory, open '${o}'`);this.files.has(o)||this.link(o),this.files.set(o,i),this.versions.set(o,++this.clock),this.mtimes.set(o,r)}}readdir(t){return[...this.children.get(j(t))??[]].sort()}entries(t){const n=j(t);return this.readdir(n).map(r=>({name:r,kind:this.children.has(M(n,r))?"directory":"file"}))}rename(t,n){const r=j(t),s=j(n);if(r===s)return;if(!this.exists(r))throw new Error(`ENOENT: no such file or directory, rename '${r}' -> '${s}'`);if(this.exists(s))throw new Error(`EEXIST: file already exists, rename '${r}' -> '${s}'`);if(s.startsWith(r+"/"))throw new Error(`EINVAL: cannot move '${r}' into itself`);if(this.files.has(r)){const a=this.content(r);this.removeFile(r),this.writeFile(s,a);return}const i=r+"/",o=[...this.files.keys()].filter(a=>a.startsWith(i)).map(a=>[a,this.content(a)]),c=[...this.explicit].filter(a=>a===r||a.startsWith(i));this.rm(r),this.mkdir(s);for(const a of c)this.mkdir(s+a.slice(r.length));for(const[a,l]of o)this.writeFile(s+a.slice(r.length),l)}list(){return[...this.files.keys()].sort()}explicitDirectories(){return[...this.explicit].sort()}rm(t){const n=j(t);if(this.files.has(n)){this.removeFile(n);return}if(!this.children.has(n))return;for(const s of[...this.children.get(n)??[]])this.rm(n==="/"?"/"+s:`${n}/${s}`);if(n==="/")return;const r=this.explicit.delete(n);this.children.has(n)&&this.unlinkDir(n),r&&this.emit({type:"remove",path:n})}version(t){return this.versions.get(j(t))}mtime(t){return this.mtimes.get(j(t))}writeTree(t,n="/"){for(const[r,s]of Object.entries(t)){const i=M(n,r);typeof s=="string"||s instanceof Uint8Array?this.writeFile(i,s):(this.mkdir(i),this.writeTree(s,i))}}toFlat(){const t={};for(const n of this.files.keys())t[n.slice(1)]=this.content(n);return t}watch(t,n={}){const r=n.under===void 0?void 0:j(n.under),s=r===void 0||r==="/"?t:i=>(i.path===r||i.path.startsWith(r+"/"))&&t(i);return this.listeners.set(s,!!n.promotions),()=>this.listeners.delete(s)}removeFile(t){this.files.delete(t),this.versions.delete(t),this.mtimes.delete(t),this.unlink(t),this.emit({type:"remove",path:t})}link(t){const n=ee(t);this.ensureDir(n),this.children.get(n).add(t.slice(t.lastIndexOf("/")+1))}ensureDir(t){if(!this.children.has(t)){if(this.files.has(t))throw new Error(`ENOTDIR: not a directory, '${t}'`);this.children.set(t,new Set),this.link(t)}}unlink(t){const n=ee(t),r=this.children.get(n);r&&(r.delete(t.slice(t.lastIndexOf("/")+1)),r.size===0&&n!=="/"&&!this.explicit.has(n)&&this.unlinkDir(n))}unlinkDir(t){this.children.delete(t),this.unlink(t)}emit(t,n=!1){if(this.queued.push([t,n]),!this.dispatching){this.dispatching=!0;try{for(let r=this.queued.shift();r;r=this.queued.shift()){const[s,i]=r;for(const[o,c]of this.listeners)(c||!i)&&o(s)}}finally{this.dispatching=!1,this.queued.length=0}}}}function Xs(e,t){for(const n of t)n.op==="write"?e.writeFile(n.path,n.content):n.op==="mkdir"?e.mkdir(n.path):e.rm(n.path)}const ya=1263552066,ba=1,Gt=8,va=1,_a=2;new TextEncoder;const ka=new TextDecoder("utf-8",{ignoreBOM:!0});function ei(e){let t="";for(let n=0;n<e.length;n+=8192)t+=String.fromCharCode.apply(null,e.subarray(n,n+8192));return t}function Ea(e){const t=new Uint32Array(e,0,Gt);if(t[0]!==ya||t[1]!==ba)throw new Error("Not a file-system pack (or a pack from another runtime version).");const n=t[2]+t[3]*2**32,r=t[4],s=t[5],i=t[6],o=t[7],c=r+s,a=new Uint32Array(e,Gt*4,c),l=(Gt+c)*4,d=new Uint32Array(e,l,r*3),u=ei(new Uint16Array(e,l+r*12,i)),f=new Array(c);let p=0;for(let h=0;h<c;h++){const g=p+a[h];f[h]=u.slice(p,g),p=g}const $=new Array(r);for(let h=0;h<r;h++){const g=d[h*3],m=o+d[h*3+1],w=d[h*3+2];$[h]=[f[h],()=>Sa(e,g,m,w)]}return{seq:n,files:$,dirs:f.slice(r)}}function Sa(e,t,n,r){return t===va?new Uint8Array(e.slice(n,n+r)):t===_a?ei(new Uint16Array(e.slice(n,n+r))):ka.decode(new Uint8Array(e,n,r))}function Nr(e,t){const{files:n,dirs:r}=Ea(t.pack);e.seed(n,r),Xs(e,t.ops)}function Dr(e,t){const n=j(t),r=j(e);return r==="/"?n:n==="/"?r:r+n}var K=Uint8Array,Oe=Uint16Array,Ta=Int32Array,ti=new K([0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0,0,0,0]),ni=new K([0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13,0,0]),Pa=new K([16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]),ri=function(e,t){for(var n=new Oe(31),r=0;r<31;++r)n[r]=t+=1<<e[r-1];for(var s=new Ta(n[30]),r=1;r<30;++r)for(var i=n[r];i<n[r+1];++i)s[i]=i-n[r]<<5|r;return{b:n,r:s}},si=ri(ti,2),ii=si.b,xa=si.r;ii[28]=258,xa[258]=28;var Oa=ri(ni,0),Ra=Oa.b,yn=new Oe(32768);for(var U=0;U<32768;++U){var pe=(U&43690)>>1|(U&21845)<<1;pe=(pe&52428)>>2|(pe&13107)<<2,pe=(pe&61680)>>4|(pe&3855)<<4,yn[U]=((pe&65280)>>8|(pe&255)<<8)>>1}var Qe=(function(e,t,n){for(var r=e.length,s=0,i=new Oe(t);s<r;++s)e[s]&&++i[e[s]-1];var o=new Oe(t);for(s=1;s<t;++s)o[s]=o[s-1]+i[s-1]<<1;var c;if(n){c=new Oe(1<<t);var a=15-t;for(s=0;s<r;++s)if(e[s])for(var l=s<<4|e[s],d=t-e[s],u=o[e[s]-1]++<<d,f=u|(1<<d)-1;u<=f;++u)c[yn[u]>>a]=l}else for(c=new Oe(r),s=0;s<r;++s)e[s]&&(c[s]=yn[o[e[s]-1]++]>>15-e[s]);return c}),it=new K(288);for(var U=0;U<144;++U)it[U]=8;for(var U=144;U<256;++U)it[U]=9;for(var U=256;U<280;++U)it[U]=7;for(var U=280;U<288;++U)it[U]=8;var oi=new K(32);for(var U=0;U<32;++U)oi[U]=5;var Aa=Qe(it,9,1),Ia=Qe(oi,5,1),Wt=function(e){for(var t=e[0],n=1;n<e.length;++n)e[n]>t&&(t=e[n]);return t},J=function(e,t,n){var r=t/8|0;return(e[r]|e[r+1]<<8)>>(t&7)&n},Ht=function(e,t){var n=t/8|0;return(e[n]|e[n+1]<<8|e[n+2]<<16)>>(t&7)},Ca=function(e){return(e+7)/8|0},Zn=function(e,t,n){return(t==null||t<0)&&(t=0),(n==null||n>e.length)&&(n=e.length),new K(e.subarray(t,n))},Na=["unexpected EOF","invalid block type","invalid length/literal","invalid distance","stream finished","no stream handler",,"no callback","invalid UTF-8 data","extra field too long","date not in range 1980-2099","filename too long","stream finishing","invalid zip data"],V=function(e,t,n){var r=new Error(t||Na[e]);if(r.code=e,Error.captureStackTrace&&Error.captureStackTrace(r,V),!n)throw r;return r},Da=function(e,t,n,r){var s=e.length,i=r?r.length:0;if(!s||t.f&&!t.l)return n||new K(0);var o=!n,c=o||t.i!=2,a=t.i;o&&(n=new K(s*3));var l=function(Rr){var Ar=n.length;if(Rr>Ar){var Ir=new K(Math.max(Ar*2,Rr));Ir.set(n),n=Ir}},d=t.f||0,u=t.p||0,f=t.b||0,p=t.l,$=t.d,h=t.m,g=t.n,m=s*8;do{if(!p){d=J(e,u,1);var w=J(e,u+1,3);if(u+=3,w)if(w==1)p=Aa,$=Ia,h=9,g=5;else if(w==2){var P=J(e,u,31)+257,k=J(e,u+10,15)+4,S=P+J(e,u+5,31)+1;u+=14;for(var O=new K(S),q=new K(19),_=0;_<k;++_)q[Pa[_]]=J(e,u+_*3,7);u+=k*3;for(var C=Wt(q),T=(1<<C)-1,I=Qe(q,C,1),_=0;_<S;){var b=I[J(e,u,T)];u+=b&15;var y=b>>4;if(y<16)O[_++]=y;else{var R=0,x=0;for(y==16?(x=3+J(e,u,3),u+=2,R=O[_-1]):y==17?(x=3+J(e,u,7),u+=3):y==18&&(x=11+J(e,u,127),u+=7);x--;)O[_++]=R}}var B=O.subarray(0,P),D=O.subarray(P);h=Wt(B),g=Wt(D),p=Qe(B,h,1),$=Qe(D,g,1)}else V(1);else{var y=Ca(u)+4,E=e[y-4]|e[y-3]<<8,A=y+E;if(A>s){a&&V(0);break}c&&l(f+E),n.set(e.subarray(y,A),f),t.b=f+=E,t.p=u=A*8,t.f=d;continue}if(u>m){a&&V(0);break}}c&&l(f+131072);for(var Q=(1<<h)-1,To=(1<<g)-1,jt=u;;jt=u){var R=p[Ht(e,u)&Q],Se=R>>4;if(u+=R&15,u>m){a&&V(0);break}if(R||V(2),Se<256)n[f++]=Se;else if(Se==256){jt=u,p=null;break}else{var Pr=Se-254;if(Se>264){var _=Se-257,qe=ti[_];Pr=J(e,u,(1<<qe)-1)+ii[_],u+=qe}var Ut=$[Ht(e,u)&To],Ft=Ut>>4;Ut||V(3),u+=Ut&15;var D=Ra[Ft];if(Ft>3){var qe=ni[Ft];D+=Ht(e,u)&(1<<qe)-1,u+=qe}if(u>m){a&&V(0);break}c&&l(f+131072);var xr=f+Pr;if(f<D){var Or=i-D,Po=Math.min(D,xr);for(Or+f<0&&V(3);f<Po;++f)n[f]=r[Or+f]}for(;f<xr;++f)n[f]=n[f-D]}}t.l=p,t.p=jt,t.b=f,t.f=d,p&&(d=1,t.m=h,t.d=$,t.n=g)}while(!d);return f!=n.length&&o?Zn(n,0,f):n.subarray(0,f)},La=new K(0),ie=function(e,t){return e[t]|e[t+1]<<8},Y=function(e,t){return(e[t]|e[t+1]<<8|e[t+2]<<16|e[t+3]<<24)>>>0},zt=function(e,t){return Y(e,t)+Y(e,t+4)*4294967296};function Ma(e,t){return Da(e,{i:2},t&&t.out,t&&t.dictionary)}var bn=typeof TextDecoder<"u"&&new TextDecoder,qa=0;try{bn.decode(La,{stream:!0}),qa=1}catch{}var ja=function(e){for(var t="",n=0;;){var r=e[n++],s=(r>127)+(r>223)+(r>239);if(n+s>e.length)return{s:t,r:Zn(e,n-1)};s?s==3?(r=((r&15)<<18|(e[n++]&63)<<12|(e[n++]&63)<<6|e[n++]&63)-65536,t+=String.fromCharCode(55296|r>>10,56320|r&1023)):s&1?t+=String.fromCharCode((r&31)<<6|e[n++]&63):t+=String.fromCharCode((r&15)<<12|(e[n++]&63)<<6|e[n++]&63):t+=String.fromCharCode(r)}};function Ua(e,t){if(t){for(var n="",r=0;r<e.length;r+=16384)n+=String.fromCharCode.apply(null,e.subarray(r,r+16384));return n}else{if(bn)return bn.decode(e);var s=ja(e),i=s.s,n=s.r;return n.length&&V(8),i}}var Fa=function(e,t){return t+30+ie(e,t+26)+ie(e,t+28)},Ba=function(e,t,n){var r=ie(e,t+28),s=ie(e,t+30),i=Ua(e.subarray(t+46,t+46+r),!(ie(e,t+8)&2048)),o=t+46+r,c=Ga(e,o,s,n,Y(e,t+20),Y(e,t+24),Y(e,t+42)),a=c[0],l=c[1],d=c[2];return[ie(e,t+10),a,l,i,o+s+ie(e,t+32),d]},Ga=function(e,t,n,r,s,i,o){var c=s==4294967295,a=i==4294967295,l=o==4294967295,d=t+n,u=c+a+l;if(r&&u){for(;t+4<d;t+=4+ie(e,t+2))if(ie(e,t)==1)return[c?zt(e,t+4+8*a):s,a?zt(e,t+4):i,l?zt(e,t+4+8*(a+c)):o,1];r<2&&V(13)}return[s,i,o,0]};function Wa(e,t){for(var n={},r=e.length-22;Y(e,r)!=101010256;--r)(!r||e.length-r>65558)&&V(13);var s=ie(e,r+8);if(!s)return{};var i=Y(e,r+16),o=Y(e,r-20)==117853008;if(o){var c=Y(e,r-12);o=Y(e,c)==101075792,o&&(s=Y(e,c+32),i=Y(e,c+48))}for(var a=t&&t.filter,l=0;l<s;++l){var d=Ba(e,i,o),u=d[0],f=d[1],p=d[2],$=d[3],h=d[4],g=d[5],m=Fa(e,g);i=h,(!a||a({name:$,size:f,originalSize:p,compression:u}))&&(u?u==8?n[$]=Ma(e.subarray(m,m+f),{out:new K(p)}):V(14,"unknown compression type "+u):n[$]=Zn(e,m,m+f))}return n}new TextEncoder;const Ha=new TextDecoder("utf-8",{fatal:!0}),za={maxEntries:25e4,maxEntryBytes:256*1024*1024,maxTotalBytes:1024*1024*1024};class yt extends Error{limit;value;max;entry;code="EZIPLIMIT";constructor(t,n,r,s){super(`The zip exceeds ${t} (${n} > ${r})${s?` at "${s}"`:""}.`),this.limit=t,this.value=n,this.max=r,this.entry=s,this.name="ZipLimitError"}}function Va(e,t,n="/",r={}){const{maxEntries:s,maxEntryBytes:i,maxTotalBytes:o}={...za,...r};let c=0,a=0;const l=Wa(t,{filter({name:d,size:u,originalSize:f,compression:p}){if(++c>s)throw new yt("maxEntries",c,s);const $=p===0?Math.max(u,f):f;if($>i)throw new yt("maxEntryBytes",$,i,d);if(a+=$,a>o)throw new yt("maxTotalBytes",a,o,d);return!0}});for(const[d,u]of Object.entries(l)){if(d.endsWith("/")){e.mkdir(Dr(n,d.slice(0,-1)));continue}let f=u;try{f=Ha.decode(u)}catch{}e.writeFile(Dr(n,d),f)}}const Ka={".html":"text/html; charset=utf-8",".htm":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".map":"application/json; charset=utf-8",".txt":"text/plain; charset=utf-8",".md":"text/markdown; charset=utf-8",".xml":"application/xml; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".gif":"image/gif",".webp":"image/webp",".avif":"image/avif",".ico":"image/x-icon",".woff":"font/woff",".woff2":"font/woff2",".ttf":"font/ttf",".otf":"font/otf",".mp3":"audio/mpeg",".wav":"audio/wav",".mp4":"video/mp4",".webm":"video/webm",".wasm":"application/wasm",".pdf":"application/pdf"};function Qa(e){return Ka[e]??"application/octet-stream"}const bt=(e,t)=>e<<t|e>>>32-t,te=(e,t)=>e>>>t|e<<32-t;function Dt(e,t,n,r){const s=e.length*8,i=Math.ceil((e.length+1+n)/t)*t,o=new Uint8Array(i);o.set(e),o[e.length]=128;const c=new DataView(o.buffer),a=Math.floor(s/2**32),l=s>>>0;return r?(c.setUint32(i-8,l,!0),c.setUint32(i-4,a,!0)):(c.setUint32(i-4,l),c.setUint32(i-8,a)),o}const Ya=[7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21],Ja=Array.from({length:64},(e,t)=>Math.floor(Math.abs(Math.sin(t+1))*2**32)>>>0);function Za(e){const t=Dt(e,64,8,!0),n=new DataView(t.buffer);let r=1732584193,s=4023233417,i=2562383102,o=271733878;for(let a=0;a<t.length;a+=64){let l=r,d=s,u=i,f=o;for(let p=0;p<64;p++){let $,h;p<16?[$,h]=[d&u|~d&f,p]:p<32?[$,h]=[f&d|~f&u,(5*p+1)%16]:p<48?[$,h]=[d^u^f,(3*p+5)%16]:[$,h]=[u^(d|~f),7*p%16];const g=f;f=u,u=d,d=d+bt(l+$+Ja[p]+n.getUint32(a+h*4,!0)|0,Ya[(p>>4)*4+p%4])|0,l=g}r=r+l|0,s=s+d|0,i=i+u|0,o=o+f|0}const c=new DataView(new ArrayBuffer(16));return[r,s,i,o].forEach((a,l)=>c.setUint32(l*4,a,!0)),new Uint8Array(c.buffer)}function Xa(e){const t=Dt(e,64,8,!1),n=new DataView(t.buffer),r=[1732584193,4023233417,2562383102,271733878,3285377520],s=new Int32Array(80);for(let o=0;o<t.length;o+=64){for(let f=0;f<16;f++)s[f]=n.getInt32(o+f*4);for(let f=16;f<80;f++)s[f]=bt(s[f-3]^s[f-8]^s[f-14]^s[f-16],1);let[c,a,l,d,u]=r;for(let f=0;f<80;f++){const[p,$]=f<20?[a&l|~a&d,1518500249]:f<40?[a^l^d,1859775393]:f<60?[a&l|a&d|l&d,2400959708]:[a^l^d,3395469782],h=bt(c,5)+p+u+$+s[f]|0;u=d,d=l,l=bt(a,30),a=c,c=h}r[0]=r[0]+c|0,r[1]=r[1]+a|0,r[2]=r[2]+l|0,r[3]=r[3]+d|0,r[4]=r[4]+u|0}const i=new DataView(new ArrayBuffer(20));return r.forEach((o,c)=>i.setUint32(c*4,o>>>0)),new Uint8Array(i.buffer)}const ec=[1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298];function Lr(e,t=[1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225],n=8){const r=Dt(e,64,8,!1),s=new DataView(r.buffer),i=[...t],o=new Int32Array(64);for(let a=0;a<r.length;a+=64){for(let m=0;m<16;m++)o[m]=s.getInt32(a+m*4);for(let m=16;m<64;m++){const w=te(o[m-15],7)^te(o[m-15],18)^o[m-15]>>>3,y=te(o[m-2],17)^te(o[m-2],19)^o[m-2]>>>10;o[m]=o[m-16]+w+o[m-7]+y|0}let[l,d,u,f,p,$,h,g]=i;for(let m=0;m<64;m++){const w=g+(te(p,6)^te(p,11)^te(p,25))+(p&$^~p&h)+ec[m]+o[m]|0,y=(te(l,2)^te(l,13)^te(l,22))+(l&d^l&u^d&u)|0;g=h,h=$,$=p,p=f+w|0,f=u,u=d,d=l,l=w+y|0}[l,d,u,f,p,$,h,g].forEach((m,w)=>i[w]=i[w]+m|0)}const c=new DataView(new ArrayBuffer(n*4));for(let a=0;a<n;a++)c.setUint32(a*4,i[a]>>>0);return new Uint8Array(c.buffer)}const tc=["428a2f98d728ae22","7137449123ef65cd","b5c0fbcfec4d3b2f","e9b5dba58189dbbc","3956c25bf348b538","59f111f1b605d019","923f82a4af194f9b","ab1c5ed5da6d8118","d807aa98a3030242","12835b0145706fbe","243185be4ee4b28c","550c7dc3d5ffb4e2","72be5d74f27b896f","80deb1fe3b1696b1","9bdc06a725c71235","c19bf174cf692694","e49b69c19ef14ad2","efbe4786384f25e3","0fc19dc68b8cd5b5","240ca1cc77ac9c65","2de92c6f592b0275","4a7484aa6ea6e483","5cb0a9dcbd41fbd4","76f988da831153b5","983e5152ee66dfab","a831c66d2db43210","b00327c898fb213f","bf597fc7beef0ee4","c6e00bf33da88fc2","d5a79147930aa725","06ca6351e003826f","142929670a0e6e70","27b70a8546d22ffc","2e1b21385c26c926","4d2c6dfc5ac42aed","53380d139d95b3df","650a73548baf63de","766a0abb3c77b2a8","81c2c92e47edaee6","92722c851482353b","a2bfe8a14cf10364","a81a664bbc423001","c24b8b70d0f89791","c76c51a30654be30","d192e819d6ef5218","d69906245565a910","f40e35855771202a","106aa07032bbd1b8","19a4c116b8d2d0c8","1e376c085141ab53","2748774cdf8eeb99","34b0bcb5e19b48a8","391c0cb3c5c95a63","4ed8aa4ae3418acb","5b9cca4f7763e373","682e6ff3d6b2b8a3","748f82ee5defb2fc","78a5636f43172f60","84c87814a1f0ab72","8cc702081a6439ec","90befffa23631e28","a4506cebde82bde9","bef9a3f7b2c67915","c67178f2e372532b","ca273eceea26619c","d186b8c721c0c207","eada7dd6cde0eb1e","f57d4f7fee6ed178","06f067aa72176fba","0a637dc5a2c898a6","113f9804bef90dae","1b710b35131c471b","28db77f523047d84","32caab7b40c72493","3c9ebe0a15c9bebc","431d67c49c100d4c","4cc5d4becb3e42b6","597f299cfc657e2a","5fcb6fab3ad6faec","6c44198c4a475817"].map(e=>BigInt("0x"+e)),he=(1n<<64n)-1n,ne=(e,t)=>(e>>t|e<<64n-t)&he;function Mr(e,t,n){const r=Dt(e,128,16,!1),s=new DataView(r.buffer),i=t.map(a=>BigInt("0x"+a)),o=new Array(80);for(let a=0;a<r.length;a+=128){for(let m=0;m<16;m++)o[m]=s.getBigUint64(a+m*8);for(let m=16;m<80;m++){const w=ne(o[m-15],1n)^ne(o[m-15],8n)^o[m-15]>>7n,y=ne(o[m-2],19n)^ne(o[m-2],61n)^o[m-2]>>6n;o[m]=o[m-16]+w+o[m-7]+y&he}let[l,d,u,f,p,$,h,g]=i;for(let m=0;m<80;m++){const w=g+(ne(p,14n)^ne(p,18n)^ne(p,41n))+(p&$^~p&he&h)+tc[m]+o[m]&he,y=(ne(l,28n)^ne(l,34n)^ne(l,39n))+(l&d^l&u^d&u)&he;g=h,h=$,$=p,p=f+w&he,f=u,u=d,d=l,l=w+y&he}[l,d,u,f,p,$,h,g].forEach((m,w)=>i[w]=i[w]+m&he)}const c=new DataView(new ArrayBuffer(64));return i.forEach((a,l)=>c.setBigUint64(l*8,a)),new Uint8Array(c.buffer).slice(0,n)}const nc=["6a09e667f3bcc908","bb67ae8584caa73b","3c6ef372fe94f82b","a54ff53a5f1d36f1","510e527fade682d1","9b05688c2b3e6c1f","1f83d9abfb41bd6b","5be0cd19137e2179"],rc=["cbbb9d5dc1059ed8","629a292a367cd507","9159015a3070dd17","152fecd8f70e5939","67332667ffc00b31","8eb44a8768581511","db0c2e0d64f98fa7","47b5481dbefa4fa4"],sc={md5:{digest:Za,blockSize:64},sha1:{digest:Xa,blockSize:64},sha256:{digest:e=>Lr(e),blockSize:64},sha224:{digest:e=>Lr(e,[3238371032,914150663,812702999,4144912697,4290775857,1750603025,1694076839,3204075428],7),blockSize:64},sha384:{digest:e=>Mr(e,rc,48),blockSize:128},sha512:{digest:e=>Mr(e,nc,64),blockSize:128}};function ic(e){const t=e.toLowerCase().replace(/^rsa-/,"").replace("-",""),n=sc[t];if(!n)throw new Error(`Digest method not supported: ${e}`);return n}const oc=1024*1024;function ac(e,t=oc){let n,r=!1,s=[];const i=()=>{const a=s;s=[];for(const l of a)l()},o=()=>!r&&(n.desiredSize??0)>0;return{stream:new ReadableStream({start:a=>{n=a},pull:i,cancel:a=>{r||(r=!0,i(),e?.(a))}},new ByteLengthQueuingStrategy({highWaterMark:t})),push(a){return!r&&a.byteLength&&n.enqueue(a),o()},ready(){return r||o()?Promise.resolve():new Promise(a=>s.push(a))},end(){r||(r=!0,n.close(),i())},fail(a){r||(r=!0,n.error(a),i())},get done(){return r}}}function Xn(e){return new ReadableStream({start(t){e.byteLength&&t.enqueue(e),t.close()}})}function vn(e,t){return{status:e,headers:{"content-type":"text/plain; charset=utf-8"},body:Xn(new TextEncoder().encode(t))}}function cc(e){return{status:e.status,statusText:e.statusText,headers:e.headers}}function lc(e,t){const n=e.getReader();let r=!1;return(async()=>{try{for(;;){const{value:s,done:i}=await n.read();if(i||r)break;t.chunk(s)}r||t.end()}catch(s){r||t.end(s instanceof Error?s.message:String(s))}})(),()=>{r||(r=!0,n.cancel().catch(()=>{}))}}class qr{peer;closed=!1;manual=!1;data=new Set;closes=new Set;credits=new Set;send(t){if(this.closed)return;const n=new Uint8Array(t);queueMicrotask(()=>{const r=this.peer;if(!r.closed){for(const s of r.data)s(n);r.manual||r.consumed(n.byteLength)}})}manualFlowControl(){this.manual=!0}close(){this.closed||(this.closed=!0,queueMicrotask(()=>{if(!this.peer.closed){this.peer.closed=!0;for(const t of this.peer.closes)t()}}))}consumed(t){this.closed||t<=0||queueMicrotask(()=>{for(const n of this.peer.credits)n(t)})}onData(t){return this.data.add(t),()=>this.data.delete(t)}onClose(t){return this.closes.add(t),()=>this.closes.delete(t)}onConsumed(t){return this.credits.add(t),()=>this.credits.delete(t)}}function _n(){const e=new qr,t=new qr;return e.peer=t,t.peer=e,[e,t]}function dc(e){e.onData(()=>e.close())}function uc(e){const[t,n]=_n();return(e??dc)(n),t}const fc={SIGHUP:129,SIGINT:130,SIGKILL:137,SIGPIPE:141,SIGTERM:143};function ai(e){return fc[e]??1}function pc(e){const t=[];for(let n=j(e);;n=ee(n))if(n.endsWith("/node_modules")||t.push(M(n,"node_modules/.bin")),n==="/")return t}function hc(e,t,n,r){if(t.includes("/")){const i=G(n,t);return e.isFile(i)?i:void 0}const s=[...(r.PATH??"").split(":").filter(Boolean),...pc(n)];for(const i of s){const o=M(i.startsWith("/")?i:M(n,i),t);if(e.isFile(o))return o}}function $c(e,t){const n=(e.readText(t)??"").split(`
`,1)[0]??"",r=/^#!\s*(\S+)(?:\s+(?:-\S+\s+)*(\S+))?/.exec(n);if(!r)return;const s=r[1].split("/").pop();return s==="env"?r[2]:s}function mc(e){let t="";for(let n=0;n<e.length;n++)t+=String.fromCharCode(e[n]);return btoa(t)}function gc(e){const t=new Map;for(const n of e){if(t.has(n.id))throw new Error(`Capability "${n.id}" is registered twice.`);t.set(n.id,n)}return{get:n=>t.get(n),has:n=>t.has(n),ids:()=>[...t.keys()]}}function wc(e,t){return yc(e,n=>t.get(n)?.dependsOn)}function yc(e,t){const n=[],r=new Set,s=[],i=o=>{const c=t(o);if(r.has(o)||!c)return;const a=s.indexOf(o);if(a>=0)return[...s.slice(a),o];s.push(o);for(const l of c){const d=i(l);if(d)return d}s.pop(),r.add(o),n.push(o)};for(const o of e){const c=i(o);if(c)return{ok:!1,cycle:c}}return{ok:!0,order:n}}function v(e,t,n={}){return{code:e,path:t,severity:"error",...n}}function jr(e){return e.some(t=>t.severity==="error")}function Ur(e){const t=new Set;return e.filter(n=>{const r=`${n.code}\0${n.path}\0${n.value??""}`;return t.has(r)?!1:(t.add(r),!0)})}function Vh(e){const t=e.path?`"${e.path}"`:"The manifest",n=e.detail?` ${e.detail}`:"";switch(e.code){case"invalid-json":return`builderforce.json is not valid JSON:${n}`;case"not-an-object":return"builderforce.json must hold a JSON object.";case"legacy-format":return'builderforce.json has no "version"; it is read in the legacy format. Add "version": 1 to use the manifest.';case"unsupported-version":return`Manifest version ${e.value??"?"} is not supported; this runtime reads version 1.`;case"invalid-value":return`${t} has an invalid value${e.value!==void 0?` "${e.value}"`:""}.${n}`;case"missing-field":return`${t} is missing "${e.value??"?"}".`;case"invalid-id":return`Id "${e.value??e.path}" must start with a letter and contain only letters, digits, "_" and "-".`;case"duplicate-id":return`Id "${e.value??"?"}" names both a resource and a service.`;case"unknown-resource-type":return`${t} has unknown resource type "${e.value??"?"}".`;case"unknown-resource":return`${t} uses "${e.value??"?"}", which is not a resource of this manifest.`;case"unknown-service":return`${t} names "${e.value??"?"}", which is not a service of this manifest.`;case"invalid-queue-host":return`${t}: a redis queue must name a redis resource in "on"${e.value?`, not "${e.value}"`:""}.`;case"invalid-port":return`${t} has port ${e.value??"?"}; a port is a whole number from 1 to 65535.`;case"duplicate-port":return`Port ${e.value??"?"} is claimed by more than one service.${n}`;case"invalid-readiness":return`${t} must name exactly one readiness check: http, port, query, exitZero or started.${n}`;case"invalid-duration":return`${t} has duration "${e.value??"?"}"; use a whole number with ms, s, m, h or d (e.g. "10m").`;case"invalid-schedule":return`${t} has cron schedule "${e.value??"?"}" that cannot be read.${n}`;case"invalid-timezone":return`${t} has time zone "${e.value??"?"}", which is not an IANA time zone.`;case"invoke-without-port":return`${t} invokes service "${e.value??"?"}", which has no port to call.`;case"unknown-target":return`${t} has unknown target "${e.value??"?"}"; use browser, cloudflare, aws, azure or gcp.`;case"invalid-tier":return`${t} has tier "${e.value??"?"}"; use production or non-production.`;case"debug-in-production":return`${t} is a production environment with debug on; debug is allowed only on non-production.`;case"unknown-environment":return`There is no environment "${e.value??"?"}" in this manifest.`;case"unknown-override-entry":return`${t} overrides "${e.value??"?"}", which the manifest does not declare.`;case"frontend-uses-credentials":return`${t} is a frontend using "${e.value??"?"}"; a frontend's code ships to the browser, so it never receives its credentials.`;case"jobs-not-run":return`${t} will not run on this target.${n}`;case"shell-command-unsupported":return`${t} has command "${e.value??"?"}", which needs a shell (operators, redirects, variable assignments, expansions or globs). Use a single program and its arguments.${n}`;case"shell-command-with-args":return`${t}: command "${e.value??"?"}" needs a shell, so it cannot take "args" as well; put the whole command line in "command".`;case"command-backslash":return`${t} has command "${e.value??"?"}" with a backslash the shell drops (a backslash escapes the next character). Use forward slashes in paths, or quote the word.`;case"invalid-path":return`${t} is "${e.value??""}", which is not a project-relative path inside the project${e.severity==="warning"?"; the default is used":""}.${n}`;case"unknown-capability":return`${t} enables capability "${e.value??"?"}", which this environment does not offer.`;case"capability-missing-dependency":return`${t} needs capability "${e.value??"?"}"; enable it in "capabilities" too.`;case"capability-dependency-cycle":return`${t}: the enabled capabilities depend on each other in a loop.${n}`;case"capability-not-enabled":return`${t} declares agents, but capability "${e.value??"?"}" is not enabled; add it to "capabilities".`;case"capability-unsupported-target":return`${t} cannot host capability "${e.value??"?"}" on its target.${n}`;case"agent-model-id":return`${t} names a model ("${e.value??"?"}"); an agent declares a role or workload and the platform router picks the model.`;case"policy-widening":return`${t} goes above the environment's "${e.value??"?"}" ceiling; a declaration may only narrow it.${n}`;case"spec":return e.spec?Ws(e.spec):`The application spec is invalid.${n}`}}const bc="https://builderforce.ai/schema/app.v1.json",er=["browser","cloudflare","aws","azure","gcp"],ci=["production","non-production"],li=["GET","POST","PUT","PATCH","DELETE"],vc={local:{target:"browser",tier:"non-production"}},di=["services","resources","jobs"];function N(e){return typeof e=="object"&&e!==null&&!Array.isArray(e)}const _c=new Set(["__proto__","constructor","prototype"]);function Pt(e){return!_c.has(e)}function X(e,t){return Pt(t)&&Object.hasOwn(e,t)}function kn(e,t){if(!N(e)||!N(t))return t===void 0?e:t;const n={};for(const[r,s]of Object.entries(e))Pt(r)&&(n[r]=s);for(const[r,s]of Object.entries(t))s!==void 0&&Pt(r)&&(n[r]=kn(Object.hasOwn(n,r)?n[r]:void 0,s));return n}function tr(e){const t=N(e.environments)?e.environments:void 0;return t&&Object.keys(t).length>0?t:{...vc}}function ui(e,t,n){const r=[],s=n.overrides;if(s===void 0)return r;if(!N(s))return[v("invalid-value",`environments.${t}.overrides`,{detail:"Expected an object."})];for(const i of di){const o=s[i];if(o===void 0)continue;const c=`environments.${t}.overrides.${i}`;if(!N(o)){r.push(v("invalid-value",c,{detail:"Expected an object keyed by id."}));continue}const a=e[i];for(const l of Object.keys(o))(!N(a)||!X(a,l))&&r.push(v("unknown-override-entry",c,{value:l}))}return r}function kc(e,t){const n=tr(e),r=Object.prototype.hasOwnProperty.call(n,t)?n[t]:void 0;if(!N(r))return{manifest:null,environment:null,issues:[v("unknown-environment","environments",{value:t,detail:`Known: ${Object.keys(n).join(", ")}.`})]};const s=ui(e,t,r),i=N(r.overrides)?r.overrides:{},o={...e};for(const c of di){const a=e[c],l=i[c];if(!N(a)||!N(l))continue;const d=kn(a,{});for(const[u,f]of Object.entries(l))X(a,u)&&(d[u]=kn(a[u],f));o[c]=d}return{manifest:o,environment:{...r,name:t},issues:s}}const Ec="child-runtimes",Sc={type:"object",properties:{},additionalProperties:!1};function Tc(e){return N(e)?Object.keys(e).map(t=>({path:t,detail:"capabilities.child-runtimes has no settings; set the ceilings (maxDepth, maxChildren) in capabilities.agents."})):[{path:"",detail:"Expected an empty object; the ceilings are in capabilities.agents."}]}const Pc={id:Ec,version:1,dependsOn:["agents"],requires:[],configSchema:Sc,validateConfig:Tc},xc="state",Ce={source:["journal","snapshot"],transcripts:["durable","none"],checkpoints:["durable","none"],tempFiles:["ephemeral","durable"]},xt=Object.keys(Ce),Kh=Object.freeze(Object.fromEntries(xt.map(e=>[e,Ce[e][0]]))),Oc={type:"object",properties:Object.fromEntries(xt.map(e=>[e,{enum:[...Ce[e]],default:Ce[e][0]}])),additionalProperties:!1},Rc="Secrets are always secure references and are never snapshotted; remove this key.";function Ac(e){return N(e)?Object.entries(e).flatMap(([t,n])=>{if(t==="secrets")return[{path:t,detail:Rc}];if(!Object.hasOwn(Ce,t))return[{path:t,detail:`Use one of: ${xt.join(", ")}.`}];const r=Ce[t];return typeof n=="string"&&r.includes(n)?[]:[{path:t,detail:`Use one of: ${r.join(", ")}.`}]}):[{path:"",detail:`Expected an object of ${xt.join(", ")}.`}]}const Ic={id:xc,version:1,dependsOn:[],requires:[],configSchema:Oc,validateConfig:Ac},nt="agents",fi=/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/,pi=/^[a-z][a-z0-9-]*$/,En=["tokens","usd","steps"],Cc=["maxAgents","maxDepth","maxChildren"],Vt={type:"number",exclusiveMinimum:0},Kt={type:"integer",minimum:0},hi={type:"object",properties:{tokens:Vt,usd:Vt,steps:Vt},additionalProperties:!1},$i={type:"array",items:{type:"string",pattern:fi.source}},Sn={type:"object",properties:{maxAgents:Kt,maxDepth:Kt,maxChildren:Kt,tools:$i,budget:hi},additionalProperties:!1};function mi(e){return e===void 0?[]:N(e)?Object.entries(e).flatMap(([t,n])=>En.includes(t)?typeof n=="number"&&Number.isFinite(n)&&n>0?[]:[{path:t,detail:"Expected a positive number."}]:[{path:t,detail:`Use one of: ${En.join(", ")}.`}]):[{path:"",detail:"Expected an object of tokens, usd or steps."}]}function gi(e){return e===void 0?[]:Array.isArray(e)?e.flatMap((t,n)=>typeof t=="string"&&fi.test(t)?[]:[{path:String(n),detail:'A tool key is dotted lowercase segments, e.g. "env.fs.read"; no wildcards.'}]):[{path:"",detail:"Expected a list of tool keys."}]}const Fr=(e,t)=>t.map(n=>({...n,path:n.path?`${e}.${n.path}`:e}));function Nc(e){if(!N(e))return[{path:"",detail:"Expected an object of ceilings."}];const t=[];for(const r of Object.keys(e))Object.hasOwn(Sn.properties,r)||t.push({path:r,detail:`Use one of: ${Object.keys(Sn.properties).join(", ")}.`});const n=e;for(const r of Cc){const s=n[r];s!==void 0&&!(typeof s=="number"&&Number.isInteger(s)&&s>=0)&&t.push({path:r,detail:"Expected a whole number, 0 or more."})}return t.push(...Fr("tools",gi(n.tools)),...Fr("budget",mi(n.budget))),t}const nr={id:nt,version:1,dependsOn:[],requires:["ai"],configSchema:Sn,validateConfig:Nc},Tn=gc([nr,Pc,Ic]);function Dc(e,t){if(!t)return[];const n=new Set(t);return e.filter(r=>n.has(r))}function wi(e,t,n){const r=t.tools;if(!r)return[];const s=new Set(Dc(e,r));return e.filter(i=>!s.has(i)).map(i=>v("policy-widening",n,{value:i,detail:`Allowed tools: ${r.join(", ")||"none"}.`}))}function yi(e,t,n){const r=t.budget;return r?En.flatMap(s=>{const i=e[s],o=r[s];return typeof i=="number"&&o!==void 0&&i>o?[v("policy-widening",`${n?`${n}.`:""}${s}`,{value:`budget.${s}`,detail:`The ceiling is ${o}.`})]:[]}):[]}function bi(e,t,n,r,s=`The ceiling is ${n}.`){return n!==void 0&&t>n?[v("policy-widening",r,{value:e,detail:s})]:[]}const at=(e,t)=>e?`${e}.${t}`:t;function Qh(e,t,n=""){if(e.maxDepth!==void 0&&e.maxDepth<1)return{issues:[v("policy-widening",n,{value:"maxDepth",detail:`The parent's maxDepth is ${e.maxDepth}: a child would sit one level deeper than allowed.`})]};const r=t??{},s=(nr.validateConfig?.(r)??[]).map(f=>v("invalid-value",f.path?at(n,f.path):n,{detail:f.detail}));if(s.length>0)return{issues:s};const i=r,o=e.maxDepth===void 0?void 0:e.maxDepth-1,c={maxAgents:e.maxAgents,maxChildren:e.maxChildren,maxDepth:o},a=[...i.tools?wi(i.tools,e,at(n,"tools")):[],...i.budget?yi(i.budget,e,at(n,"budget")):[]],l={};for(const f of Object.keys(c)){const p=c[f],$=i[f];if($!==void 0){const g=f==="maxDepth"?`A child sits one level below its parent: at most ${p}.`:void 0;a.push(...bi(f,$,p,at(n,f),g))}const h=$??p;h!==void 0&&(l[f]=h)}if(a.length>0)return{issues:a};const d=i.tools??e.tools;d&&(l.tools=[...d]);const u={...e.budget,...i.budget};return Object.keys(u).length>0&&(l.budget=u),{policy:l,issues:a}}const vi=["env.fs.read","env.fs.write","env.fs.list","env.run","env.preview.fetch","env.services.status"],Lc="env.",Mc=e=>vi.includes(e),qc=20;function jc(e,t,n=qc){return{services:e.map(r=>({id:r.id,state:r.state,...r.restarts>0?{restarts:r.restarts}:{},...r.exitCode!==void 0?{lastExitCode:r.exitCode}:{},lastLines:t.recent(r.id,n)}))}}const Uc="/v1/chat/completions",Fc=new TextEncoder,_i=new TextDecoder;function Bc(e){const t=new Map;if(!e)return t;if(e instanceof Headers)return e.forEach((n,r)=>t.set(r.toLowerCase(),n)),t;if(Array.isArray(e)){for(const[n,r]of e)t.set(n.toLowerCase(),Array.isArray(r)?r.join(", "):String(r));return t}for(const[n,r]of Object.entries(e))r!==void 0&&t.set(n.toLowerCase(),Array.isArray(r)?r.join(", "):String(r));return t}function Qt(e,t){const n=Fc.encode(JSON.stringify({error:{message:t,type:"invalid_request_error"}}));return{status:e,headers:{"content-type":"application/json","content-length":String(n.byteLength)},body:new ReadableStream({start(r){r.enqueue(n),r.close()}})}}function Gc(e){try{const t=JSON.parse(_i.decode(e));return typeof t.model=="string"?t.model:void 0}catch{return}}function ki(e,t){if(!t||t.length===0)return{ok:!0};const n=Gc(e);return n?t.includes(n)?{ok:!0}:{ok:!1,message:`model "${n}" is not allowed for this resource`}:{ok:!1,message:"model is required by this resource allowlist"}}function Wc(e,t){if(t.get("accept")?.includes("text/event-stream"))return!0;try{return JSON.parse(_i.decode(e)).stream===!0}catch{return!1}}function Hc(e,t){let n=t;return new ReadableStream({async pull(r){try{const s=n??await e.next();if(n=void 0,s.done){r.close();return}s.value.byteLength&&r.enqueue(s.value)}catch(s){r.error(s)}},async cancel(){await e.return?.()}})}function zc(e,t){return async n=>{const r=n.url.split("?")[0]??n.url;if(n.method!=="POST"||r!==Uc&&r!=="/chat/completions")return Qt(404,"Not found");const s=Bc(n.headers);s.delete("authorization");const i=n.body??new Uint8Array,o=ki(i,t.models);if(!o.ok)return Qt(400,o.message);const c={resourceId:t.resourceId,...t.models&&t.models.length>0?{models:t.models}:{},body:i,stream:Wc(i,s)};let a,l;try{a=e.forwardAi(c)[Symbol.asyncIterator](),l=await a.next()}catch(d){const u=d instanceof Error?d.message:"AI relay failed";return Qt(502,u)}return{status:200,headers:{"content-type":c.stream?"text/event-stream":"application/json","cache-control":"no-cache"},body:Hc(a,l)}}}const Vc=Kn;function Kc(e){const t=[],n=new Map;for(const r of e.services)if(Vc(r))for(const s of r.resourceUses??[]){if(s.type!=="ai")continue;const i={resourceId:s.id,...s.models&&s.models.length>0?{models:s.models}:{}},o={applicationId:e.applicationId,serviceId:r.id},c=zc(e.relay,i),a=e.listen(0,c,o),{port:l}=a;let d=a;const u={serviceId:r.id,resourceId:s.id,port:l,baseUrl:`http://localhost:${l}/v1`,close(){d?.close(),d=void 0},open(){if(!d)try{d=e.listen(l,c,o)}catch(f){throw new Error(`AI gateway port ${l} is taken.`,{cause:f})}}};t.push(u),n.set(`${r.id}\0${s.id}`,u)}return{bindings:t,baseUrl:(r,s)=>n.get(`${r}\0${s}`)?.baseUrl,open(){try{for(const r of t)r.open()}catch(r){for(const s of t)s.close();throw r}},close(){for(const r of t)r.close()}}}function Re(e){return e instanceof Error?e.message:String(e)}const Qc=new Promise(()=>{});function de(e,t){const{ms:n,signal:r}=t;if(r?.aborted)return Promise.resolve().then(()=>t.onAbort?t.onAbort():Br());let s,i;const o=new Promise((c,a)=>{const l=(d,u)=>{try{c(d?d():u())}catch(f){a(f)}};n!==void 0&&(s=setTimeout(()=>l(t.onTimeout,Zc),n)),r&&(i=()=>l(t.onAbort,Br),r.addEventListener("abort",i,{once:!0}))});return Promise.race([e,o]).finally(()=>{clearTimeout(s),i&&r?.removeEventListener("abort",i)})}const Yc=()=>Qc,Jc=(e,t)=>de(Yc(),{ms:e,onTimeout:()=>{},signal:t,onAbort:()=>{}});function Zc(){throw new Error("Timed out.")}function Br(){throw new Error("Cancelled.")}class Ye extends Error{error;constructor(t){super(t.message),this.error=t,this.name="ServiceFailure"}}function Yt(e,t={}){const n=[],r=new Promise((s,i)=>{const o=()=>{let c=!1;for(const a of e){const l=a.readiness();if(l==="down")return i(new Ye(a.failure()));l==="pending"&&(c=!0)}c||s()};for(const c of e)n.push(c.onChange(o));o()});return de(r,{signal:t.signal,ms:t.timeoutMs}).finally(()=>n.forEach(s=>s()))}function Pn(){const e=new Set;return{on(t){return e.add(t),()=>e.delete(t)},emit(t){for(const n of[...e])try{n(t)}catch(r){queueMicrotask(()=>{throw r})}}}}function Xc(e){const t=[];let n=0;return{push(r){t.length<e?t.push(r):(t[n]=r,n=(n+1)%e)},get size(){return t.length},*[Symbol.iterator](){for(let r=0;r<t.length;r++)yield t[(n+r)%t.length]}}}const el=5e3;function tl(e={}){const t=Xc(Math.max(1,e.history??el)),n=Math.max(1,e.readerBuffer??1e3),r=new Set;let s=!1;const i=(a,l)=>{if((a.controller.desiredSize??0)<=1){a.dropped+=1;return}a.dropped>0&&(a.controller.enqueue({serviceId:l.serviceId,source:"runtime",text:`${a.dropped} log lines dropped (reader fell behind).`,at:l.at}),a.dropped=0),a.controller.enqueue(l)},o=a=>{t.push(a);for(const l of r)l.wanted(a)&&i(l,a)},c=(a,l,d)=>o({serviceId:a,source:l,text:d,at:Date.now()});return{pipe(a,l){return(async()=>{let d,u="";try{for(d=l.getReader();;){const{value:f,done:p}=await d.read();if(p)break;const $=(u+f).split(/\r?\n/);u=$.pop()??"";for(const h of $)c(a,"output",h)}}catch(f){c(a,"runtime",`Output stopped: ${Re(f)}`)}finally{u&&c(a,"output",u),d?.releaseLock()}})()},note:(a,l)=>c(a,"runtime",l),recent(a,l){if(l<=0)return[];const d=[];for(const u of t)u.serviceId===a&&(d.push(u.text),d.length>l&&d.shift());return d},stream(a){let l;return new ReadableStream({start(d){l={wanted:u=>a===void 0||u.serviceId===a,controller:d,dropped:0};for(const u of t)l.wanted(u)&&d.enqueue(u);s?d.close():r.add(l)},cancel(){l&&r.delete(l)}},new CountQueuingStrategy({highWaterMark:n}))},close(){s=!0;for(const a of r)a.controller.close();r.clear()}}}function nl(){let e;return{get pending(){return e!==void 0},schedule(t,n){clearTimeout(e),e=setTimeout(()=>{e=void 0,n()},t)},cancel(){clearTimeout(e),e=void 0}}}const _e=(e,t)=>de(e.wait(),{ms:t,onTimeout:()=>{}});async function rl(e,t){if(e.checkpoint){const r=Date.now()+t,s=()=>Math.max(0,r-Date.now());await de(e.checkpoint().catch(()=>{}),{ms:s(),onTimeout:()=>{}});const i=await _e(e,s());if(i!==void 0)return i}e.kill("SIGTERM");const n=await _e(e,t);return n!==void 0?n:(e.kill("SIGKILL"),_e(e,t))}function Gr(e,t,n=!1){e?.killApplication(t.applicationId,n?void 0:t.serviceId)}function sl(e){return e.kill("SIGKILL"),e.output.cancel().catch(()=>{}),e.wait()}async function il(e,t){e.controller.abort();let n=e.handle;if(!n&&e.handlePromise&&(n=await de(e.handlePromise.catch(()=>{}),{ms:t,onTimeout:()=>{}}),!n)){e.abandoned=!0;return}if(n)return e.exitCode===void 0&&await rl(n,t),n}function ol(e,t){return t===void 0?`Exited with code ${e}.`:new RegExp(`^Exited with code ${e}\\b`).test(t)?t:`Exited with code ${e} before ready: ${t}`}function al(e){const{spec:t,logs:n}=e,r=ce(t),s=qo(t),i=r.timeoutMs??e.readinessTimeoutMs,o=Pn(),c=Jo(t.id,b=>{e.onStateChange(b),o.emit()}),a=nl(),l=(b,R,x=!1,B)=>({serviceId:t.id,phase:b,message:R,exitCode:B,willRestart:x});let d,u,f=!1,p=!1,$=0,h=0,g,m,w,y,E=l("stopped","Not started.");function A(){const b={controller:new AbortController};d=b,u=b,f=!1,P(b)}async function P(b){c.transition("preparing");try{await Yt(e.dependencies(),{signal:b.controller.signal,timeoutMs:e.dependencyTimeoutMs})}catch(D){const Q=D instanceof Ye?`Dependency "${D.error.serviceId}" is not available: ${D.error.message}`:`Dependencies not ready: ${Re(D)}`;return C(b,{phase:"dependency",message:Q})}if(d!==b)return;const R=e.registry.resolve(t);if(!R.ok)return C(b,{phase:"declined",message:R.reason});if(m&&await de(m,{ms:e.stopTimeoutMs,onTimeout:()=>{},signal:b.controller.signal,onAbort:()=>{}}),d!==b)return;c.transition("starting");let x;try{b.handlePromise=Promise.resolve(R.provider.start(t,{env:e.env,signal:b.controller.signal,security:e.security,projectId:e.projectId})),x=await b.handlePromise}catch(D){return C(b,{phase:"start",message:Re(D)})}if(b.handle=x,d!==b){b.abandoned?m=sl(x):x.output.cancel().catch(()=>{});return}b.drained=n.pipe(t.id,x.output),m=x.wait();const B=x.wait().then(async D=>(b.exitCode=D,w=D,await S(b,D),D));B.then(D=>q(b,D));try{const D=r.kind==="exit-zero"?x.ready().then(()=>k(b,x,B)):x.ready();await de(D,{ms:i,onTimeout:()=>{throw new Error(`Not ready after ${i}ms (${r.kind} readiness).`)},signal:b.controller.signal})}catch(D){if(d!==b)return;const Q=Re(D);if(b.exitCode!==void 0||await _e(x,0)!==void 0){b.readinessReason=Q;return}return d!==b?void 0:C(b,{phase:"readiness",message:Q})}d===b&&O(b)}async function k(b,R,x){(b.exitCode!==void 0||await _e(R,0)!==void 0)&&await x}function S(b,R){const x=b.drained;if(!x)return Promise.resolve();const B=e.stopTimeoutMs,D=Q=>(n.note(t.id,`Output could not be read to its end: ${Re(Q)}`),!0);return b.outputDone??=de(x.then(()=>!0,D),{ms:B,onTimeout:()=>!1}).then(Q=>{Q||n.note(t.id,`Output did not end within ${B}ms of the exit (code ${R}); later lines may follow.`)})}function O(b){b.readyAt=Date.now(),y=void 0,c.transition("ready"),f=!0,c.transition("running"),b.completed&&_(b)}function q(b,R){if(d===b){if(r.kind==="exit-zero"&&R===0){b.completed=!0,c.state==="running"?_(b):c.state==="starting"&&O(b);return}C(b,{phase:"exit",message:ol(R,b.readinessReason),exitCode:R,clean:c.state==="running"&&R===0})}}function _(b){d=void 0,b.controller.abort(),n.note(t.id,"Completed."),c.transition("stopped")}function C(b,R){if(d!==b)return;d=void 0,b.controller.abort(),b.handle&&b.exitCode===void 0&&b.handle.kill("SIGKILL"),Gr(e.processes,e.security),b.readyAt!==void 0&&Date.now()-b.readyAt>=e.stableAfterMs&&($=0);const B=R.phase==="declined"||R.phase==="dependency"?{restart:!1}:na(s,r.kind,R.exitCode??1,$,e.restart),D=l(R.phase,R.message,B.restart,R.exitCode);f=!1,E=D,B.restart&&a.schedule(B.delayMs,A),c.transition(R.clean?"stopped":"failed"),R.clean?n.note(t.id,"Exited with code 0."):(y=D,n.note(t.id,`Failed (${R.phase}): ${R.message}`),e.onError(D)),B.restart&&($+=1,n.note(t.id,`Restarting in ${B.delayMs}ms (${s}, attempt ${$}).`))}async function T(){a.cancel();const b=d;if(d=void 0,f=!1,E=l("stopped","Stopped."),Bt.has(c.state)){c.transition("stopping");const R=b?await il(b,e.stopTimeoutMs):void 0;if(R&&(m=R.wait()),R&&b){const x=b.exitCode??await _e(R,0);x!==void 0&&await S(b,x)}Gr(e.processes,e.security),c.transition("stopped")}else c.state==="failed"?c.transition("stopped"):o.emit()}const I={id:t.id,async start(){const b=h;if(g&&await g,b!==h)throw new Ye(l("stopped","Stopped before it started."));return!f&&!Bt.has(c.state)&&!a.pending&&($=0,A()),Yt([I])},stop(){return h+=1,g??=T().finally(()=>g=void 0),g},async restart(){p=!0;try{const b=I.stop(),R=h;if(await b,R!==h)throw new Ye(l("stopped","Stopped while restarting."));$=0,A()}finally{p=!1,o.emit()}return Yt([I])},readiness:()=>f?"ready":Bt.has(c.state)||a.pending||p?"pending":"down",failure:()=>E,onChange:b=>o.on(b),outputDrained:()=>u?.exitCode===void 0?Promise.resolve():S(u,u.exitCode),url:()=>d?.handle?.url(),database:()=>d?.handle?.database,snapshot:()=>({id:t.id,type:t.type,runtime:t.runtime,role:Tt(t),state:c.state,port:t.port,url:d?.handle?.url(),restarts:$,exitCode:w,error:y})};return I}class Ei extends Error{failures;constructor(t){super(`Services failed to start: ${t.map(n=>`${n.serviceId} (${n.message})`).join("; ")}`),this.failures=t,this.name="ApplicationStartError"}}const ct={readinessTimeoutMs:12e4,dependencyTimeoutMs:6e5,stopTimeoutMs:5e3,stableAfterMs:1e4},cl=e=>"resolve"in e;async function Wr(e){const n=(await Promise.allSettled(e.map(([,r])=>r))).flatMap((r,s)=>{if(r.status==="fulfilled")return[];const i=r.reason instanceof Ye?r.reason.error:{serviceId:e[s][0],phase:"start",message:Re(r.reason),willRestart:!1};return i.phase==="stopped"?[]:[i]});if(n.length>0)throw new Ei(n)}function ll(e){const t=e.name!==void 0,n=t?JSON.stringify(e.name):e.services.map(i=>`${i.id}\0${i.root??"/"}`).sort().join(""),r=ic("sha256").digest(new TextEncoder().encode(n)),s=Array.from(r.subarray(0,8),i=>i.toString(16).padStart(2,"0")).join("");return`app:${e.projectId}:${t?"named-":""}${s}`}function Yh(e,t){const n=zs(e),r=cl(t.providers)?t.providers:ra(t.providers),s=tl({history:t.logHistory,readerBuffer:t.logReaderBuffer}),i=Pn(),o=Pn(),c=new Map;let a=!1;const l=ll(e),d=e.name!==void 0,u=(k,S)=>{const O=r.resolve(k);return O.ok?O.provider.databaseCredentials?.(k,S):void 0},f=t.processes??t.runtime,p=t.portPolicy??t.runtime.portPolicy,$=t.runtime.listenHttp?.bind(t.runtime),h=t.hostRelay&&$?Kc({applicationId:l,services:e.services,relay:t.hostRelay,listen:$}):void 0,g=(k,S)=>{const O=h?.baseUrl(S.id,k);return O?{baseUrl:O}:void 0};try{for(const k of n.startOrder){const S=n.dependenciesOf(k).map(O=>c.get(O));c.set(k,al({spec:e.services.find(O=>O.id===k),env:Go(e,k,{databaseCredentials:u,aiEndpoint:g}),registry:r,logs:s,onStateChange:O=>i.emit(O),onError:O=>o.emit(O),dependencies:()=>S,readinessTimeoutMs:t.readinessTimeoutMs??ct.readinessTimeoutMs,dependencyTimeoutMs:t.dependencyTimeoutMs??ct.dependencyTimeoutMs,stopTimeoutMs:t.stopTimeoutMs??ct.stopTimeoutMs,restart:t.restart??{},stableAfterMs:t.stableAfterMs??ct.stableAfterMs,security:Object.freeze({applicationId:l,serviceId:k}),projectId:e.projectId,processes:f}))}}catch(k){throw h?.close(),k}const m=k=>{const S=c.get(k);if(!S)throw new Error(`No service "${k}" in this application.`);return S},w=()=>{if(a)throw new Error("This application runtime was disposed.")};let y,E;const A=()=>{h?.open(),y??=p.register(l,e),e.ingress?.routes.length&&(E??=t.runtime.registerIngress?.(l,e))},P=async()=>{const k=y;E?.(),E=void 0;for(const S of n.stopOrder)await m(S).stop();h?.close(),!(d&&(!k||k!==y))&&(f.killApplication(l),d&&t.runtime.forgetApplication?.(l),y?.(),y=void 0)};return{projectId:e.projectId,applicationId:l,async start(){w();const k=sa(e.services,r);if(!k.ok){const S=k.declined.map(({serviceId:O,reason:q})=>({serviceId:O,phase:"declined",message:q,willRestart:!1}));throw S.forEach(O=>o.emit(O)),new Ei(S)}A(),await Wr(n.startOrder.map(S=>[S,m(S).start()]))},stop:P,async restart(k){w();const S=m(k);d&&A(),await Wr([[k,S.restart()]])},async dispose(){a||(a=!0,await P(),h?.close(),d||t.runtime.forgetApplication?.(l),await Promise.all([...c.values()].map(k=>k.outputDrained())),s.close())},getService:k=>c.get(k)?.snapshot(),listServices:()=>n.startOrder.map(k=>m(k).snapshot()),diagnostics:()=>jc(n.startOrder.map(k=>m(k).snapshot()),s),getUrl:k=>c.get(k)?.url(),logs:k=>s.stream(k),onStateChange:k=>i.on(k),onError:k=>o.on(k),database(k){const S=m(k);if(e.services.find(q=>q.id===k)?.type!=="database")throw new Error(`Service "${k}" is not a database.`);const O=async()=>S.database()??Promise.reject(new Error(`Database "${k}" is not running.`));return{export:async()=>(await O()).export(),import:async q=>(await O()).import(q),reset:async()=>(await O()).reset()}}}}function dl(e){return Promise.reject(new Error("Connection vault delivery is not implemented (ticket #6999)."))}async function*Jh(e){const t=e.getReader();let n=!1;try{for(;;){const{done:r,value:s}=await t.read();if(r){n=!0;return}yield s}}finally{n||await t.cancel().catch(()=>{}),t.releaseLock()}}function Zh(e,t){return{async*forwardAi(n){if(!t.has(n.resourceId))throw new Error(`AI resource "${n.resourceId}" is not available to this runtime.`);const r=t.get(n.resourceId),s=r&&r.length>0?r:void 0;if(s){if(n.models&&n.models.length>0&&!n.models.every(o=>s.includes(o)))throw new Error(`AI models for "${n.resourceId}" exceed this runtime's allowlist.`);const i=ki(n.body,s);if(!i.ok)throw new Error(i.message)}yield*e.forwardAi({...n,...s?{models:n.models&&n.models.length>0?n.models:s}:{}})},connectionSecrets:dl}}const ul=e=>e>=200&&e<400,fl=(e,t)=>e.listProcesses?.().some(n=>n.ports.includes(t))??!1;function pl(e){return`fetch(${JSON.stringify(e)}).then((r) => { process.exitCode = r.status >= 200 && r.status < 400 ? 0 : 1; return r.body && r.body.cancel(); }, () => { process.exitCode = 1; });`}async function hl(e,t,n,r,s){const i=n.startsWith("/")?n:`/${n}`;if(e.request){const a=await de(e.request(t,{url:i},s?.identity),{ms:r,onTimeout:()=>{}}).catch(()=>{});return a!==void 0&&ul(a.status)}const o=e.run("node",["-e",pl(`http://localhost:${t}${i}`)],s&&{identity:s.identity,cwd:s.cwd});o.combinedOutput.cancel().catch(()=>{});const c=await _e(o,r);return c===void 0&&o.kill("SIGKILL"),c===0}async function $l(e,t,n,r,s,i){for(;;){if(s.aborted)throw new Error(`Gave up waiting for http://localhost:${t}${n}.`);if(await hl(e,t,n,Math.max(r*4,2e3),i))return;await Jc(r,s)}}const ml={docker:"Docker cannot run in the browser runtime.","docker-compose":"Docker cannot run in the browser runtime.",wrangler:"`wrangler dev` needs workerd (Miniflare), which cannot run in the browser runtime.",miniflare:"Miniflare needs workerd, which cannot run in the browser runtime.",nuxt:"Nuxt's dev server does not run in the browser runtime yet.",nuxi:"Nuxt's dev server does not run in the browser runtime yet."},gl={port:!0,http:!0,"exit-zero":!0,started:!0,query:!1},Si=e=>e.replace(/\\/g,"/").split("/").pop()??e,wl=new Set(["bfsh","sh","bash"]),yl=8;function Ti(e,t,n=0){const r=t.indexOf("-c");return!(wl.has(Si(e))&&r>=0)||n>=yl?[e,...t]:Js(t[r+1]??"").flatMap(([i="",...o])=>Ti(i,o,n+1))}function bl(e){if(e.type!=="application")return{ok:!1,reason:`The node runtime runs application services; "${e.id}" is a ${e.type} service.`};const t=ce(e).kind;if(!gl[t])return{ok:!1,reason:`"${t}" readiness is for databases; service "${e.id}" runs on node.`};for(const n of Ti(e.command??"",e.args??[])){const r=ml[Si(n)];if(r)return{ok:!1,reason:r}}return{ok:!0}}function Lt(e,t={}){const n=t.probeIntervalMs??250;return{id:"node",accepts:bl,start(r,s){const i=ce(r),o=r.port;if(o!==void 0&&(i.kind==="port"||i.kind==="http")&&fl(e,o))throw new Error(`Port ${o} is already in use by another process.`);let c,a;const l=new Promise(E=>a=E),d=E=>{E.port===o&&(c=E.url,a())},u=[e.onServerListening(d),e.onPortChange(E=>E.type==="open"?d(E):E.port===o&&(c=void 0))],f={identity:s.security,cwd:r.root??"/"};let p;try{p=e.run(r.command,r.args??[],{...f,env:s.env})}catch(E){throw u.forEach(A=>A()),E}const $=new AbortController,h=()=>$.abort();s.signal.addEventListener("abort",h,{once:!0});const g=p.wait().then(E=>(c=void 0,u.forEach(A=>A()),h(),s.signal.removeEventListener("abort",h),E)),m=E=>g.then(A=>{throw new Error(`Exited with code ${A} before ${E}.`)});let w;const y=()=>{switch(i.kind){case"port":return Promise.race([l,m(`opening port ${o}`)]);case"http":return Promise.race([l.then(()=>$l(e,o,i.path,n,$.signal,f)),m(`answering ${i.path}`)]);case"exit-zero":return g.then(E=>{if(E!==0)throw new Error(`Exited with code ${E}.`)});case"started":return Promise.resolve();case"query":return Promise.reject(new Error('The node runtime cannot check "query" readiness.'))}};return{output:p.combinedOutput,ready:()=>w??=y(),wait:()=>g,kill:E=>p.kill(E),...t.controls?.(r,p),url:()=>c}}}}const vl=e=>{globalThis.crypto.getRandomValues(e)},Hr=(e,t)=>{const n=new Uint8Array(t);return e(n),_l(n)},_l=e=>[...e].map(t=>t.toString(16).padStart(2,"0")).join("");function kl(e,t){let n=e.length^t.length;for(let r=0;r<Math.max(e.length,t.length);r++)n|=(e.charCodeAt(r)|0)^(t.charCodeAt(r)|0);return n===0}const Jt=e=>`${e.port??""}/${e.id}`;class El{random;logins=new Map;constructor(t=vl){this.random=t}issue(t,n){if(!Gs(n,t))return;const r=Jt(t);let s=this.logins.get(r);s||this.logins.set(r,s=new Map);let i=s.get(n.id);return i||(i={user:`${n.id.toLowerCase().replace(/[^a-z0-9]/g,"_")}_${Hr(this.random,4)}`,password:Hr(this.random,24),clientServiceId:n.id},s.set(n.id,i)),{user:i.user,password:i.password}}issuedTo(t,n){return this.logins.get(Jt(t))?.has(n)??!1}verify(t,n,r){for(const s of this.logins.get(Jt(t))?.values()??[])if(s.user===n)return kl(r,s.password)?s.clientServiceId:void 0}}const zr=e=>!Xo(e.applicationId);function Sl(e,t){const n=Fs(t,t.database);return({caller:r,user:s,database:i})=>!r||!zr(r)&&!e.issuedTo(t,r.serviceId)?ye("db.service_not_allowed"):{allow:!0,verify(o){const c=e.verify(t,s,o);return c===void 0?ye("db.auth_failed"):!zr(r)&&c!==r.serviceId?ye("db.service_not_allowed"):i===n?wt:ye("db.not_owner")}}}const rr=196608,Tl=80877103,Pl=80877104,xl=80877102,Ol=112,Pi=new TextEncoder;function xi(e,...t){const n=t.map(o=>{if(typeof o=="string")return Pi.encode(`${o}\0`);if(typeof o=="number"){const c=new Uint8Array(4);return new DataView(c.buffer).setInt32(0,o),c}return o}),r=n.reduce((o,c)=>o+c.length,4),s=new Uint8Array(1+r);s[0]=e.charCodeAt(0),new DataView(s.buffer).setInt32(1,r);let i=5;for(const o of n)s.set(o,i),i+=o.length;return s}const Rl=()=>xi("R",3);function Al(e,t,n="FATAL"){const r=(s,i)=>Pi.encode(`${s}${i}\0`);return xi("E",r("S",n),r("V",n),r("C",e),r("M",t),new Uint8Array([0]))}const Il=1e4,Cl=1073741823,Nl=new TextDecoder;class Dl{started=!1;chunks=[];buffered=0;broken=!1;push(t){if(this.broken)return[];t.length&&(this.chunks.push(t),this.buffered+=t.length);const n=[];for(;;){const r=this.started?5:4;if(this.buffered<r)break;const s=this.peek(r),i=new DataView(s.buffer,s.byteOffset).getInt32(r-4),o=this.started?Cl:Il;if(i<4||i>o){this.broken=!0,this.chunks=[],this.buffered=0,n.push({kind:"error",message:i<4?`Invalid message length ${i}.`:`${this.started?"Message":"Start-up packet"} of ${i} bytes exceeds the limit.`});break}const c=i+r-4;if(this.buffered<c)break;const a=this.take(c);if(this.started)n.push({kind:"message",type:a[0],bytes:a});else{const l=Ll(a);n.push(l),l.code===rr&&(this.started=!0)}}return n}drain(){return this.take(this.buffered)}peek(t){const n=this.chunks[0];return n.length>=t?n.subarray(0,t):this.copy(t,!1)}take(t){return this.buffered-=t,this.copy(t,!0)}copy(t,n){const r=new Uint8Array(t);let s=0,i=0;for(;s<t;){const o=this.chunks[i],c=Math.min(o.length,t-s);r.set(o.subarray(0,c),s),s+=c,n?c===o.length?this.chunks.shift():this.chunks[0]=o.subarray(c):i++}return r}}function Ll(e){const t=new DataView(e.buffer,e.byteOffset).getInt32(4),n={};if(t===rr){const r=Nl.decode(e.subarray(8)).split("\0");for(let s=0;s+1<r.length&&r[s];s+=2)n[r[s]]=r[s+1]}return{kind:"startup",code:t,params:n,bytes:e}}const Ml=new Uint8Array([78]),ql=new TextDecoder;function jl(e,t){switch(e){case"db.auth_failed":return["28P01",`password authentication failed for user "${t.user}"`];case"db.not_owner":return["3D000",`database "${t.database}" does not exist`];default:return["28000",`no access for user "${t.user}" to database "${t.database}": this service may not connect to it`]}}function Ul(e){const t=new Uint8Array(e.reduce((r,s)=>r+s.length,0));let n=0;for(const r of e)t.set(r,n),n+=r.length;return t}function Fl(e){const{socket:t}=e,n=new Dl;let r,s,i,o=!1;t.manualFlowControl();const c=()=>{o=!0,p(),$()},a=(h,g)=>{c(),t.send(Al(h,g)),t.close()},l=h=>{e.refused?.(h,r),a(...jl(h,r))};let d;const u=h=>{const g=h.find(m=>m.kind==="error");if(g?.kind==="error")return a("08P01",g.message);d=[s,...h.map(m=>m.kind==="message"?m.bytes:new Uint8Array),n.drain()],queueMicrotask(()=>{o||(c(),e.accepted(Ul(d)))})},f=h=>{if(o)return;if(d)return void d.push(h);const g=n.push(h);for(let m=0;m<g.length;m++){const w=g[m];if(w.kind==="error")return a("08P01",w.message);if(w.kind==="startup"){if(w.code===Tl||w.code===Pl){t.consumed(w.bytes.length),t.send(Ml);continue}if(w.code===xl)return c(),t.close();if(w.code!==rr)return a("08P01",`Unsupported frontend protocol ${w.code>>>16}.${w.code&65535}.`);const P=w.params.user??"";r={caller:e.caller,user:P,database:w.params.database||P,applicationName:w.params.application_name},s=w.bytes;const k=e.authenticate(r);if(!k.allow)return l(k.reason);if(!k.verify)return u(g.slice(m+1));i=k.verify,t.send(Rl());continue}if(!i||w.type!==Ol)return a("08P01","Expected a password message during authentication.");t.consumed(w.bytes.length);const y=w.bytes.subarray(5),E=y.indexOf(0),A=i(ql.decode(E<0?y:y.subarray(0,E)));return A.allow?u(g.slice(m+1)):l(A.reason)}},p=t.onData(f),$=t.onClose(c);return{cancel:()=>!o&&a("57P01","terminating connection due to administrator command")}}class xn{kind;post;ends=new Map;constructor(t,n){this.kind=t,this.post=n}owns(t){return t.type===`${this.kind}-data`||t.type===`${this.kind}-ack`||t.type===`${this.kind}-close`}get size(){return this.ends.size}add(t,n){const{kind:r}=this;this.ends.set(t,n),n.manualFlowControl(),n.onData(s=>this.post({type:`${r}-data`,connId:t,data:s})),n.onConsumed(s=>this.post({type:`${r}-ack`,connId:t,bytes:s})),n.onClose(()=>{this.ends.delete(t)&&this.post({type:`${r}-close`,connId:t})})}receive(t){const n=this.ends.get(t.connId);t.type===`${this.kind}-data`?n?.send(t.data):t.type===`${this.kind}-ack`?n?.consumed(t.bytes):this.hangUp(t.connId)}hangUp(t){const n=this.ends.get(t);this.ends.delete(t),n?.close()}closeAll(t=!1){const n=[...this.ends.keys()];for(const r of n)this.hangUp(r),t&&this.post({type:`${this.kind}-close`,connId:r})}}function Bl(e){const t=new Set;return e.onmessage=n=>{for(const r of t)r(n.data)},{post:n=>e.postMessage(n),onMessage:n=>{t.add(n)},close:()=>e.terminate()}}function Gl(e){const t=new Set,n=new Map,r=new Map;let s=1,i=1,o;return e.onMessage(c=>{switch(c.type){case"db-ready":case"db-failed":o=c;for(const a of t)a.emit(c);return;case"db-log":case"db-reset":for(const a of t)a.emit(c);return;case"db-result":{const a=r.get(c.callId);return r.delete(c.callId),a?.link.emit({...c,callId:a.id})}default:{const a=n.get(c.connId);return a?(c.type==="db-conn-close"&&(n.delete(c.connId),a.link.connections.delete(a.id)),a.link.emit({...c,connId:a.id})):void 0}}}),{subLink(){const c=new Set,a={emit:d=>c.forEach(u=>u(d)),connections:new Map};t.add(a);let l=!1;return{post(d){if(l||d.type==="database-open")return;if(d.type==="db-call"){const f=i++;return r.set(f,{link:a,id:d.callId}),e.post({...d,callId:f})}let u=a.connections.get(d.connId);d.type==="db-conn-open"&&(u=s++,a.connections.set(d.connId,u),n.set(u,{link:a,id:d.connId})),u!==void 0&&(d.type==="db-conn-close"&&(a.connections.delete(d.connId),n.delete(u)),e.post({...d,connId:u}))},onMessage(d){c.add(d),o&&queueMicrotask(()=>d(o))},close(){if(!l){l=!0,t.delete(a);for(const d of a.connections.values())n.delete(d),e.post({type:"db-conn-close",connId:d});a.connections.clear();for(const[d,u]of r)u.link===a&&r.delete(d)}}}}}}const Oi=e=>`bfwc-database:${e}`,Ri=()=>globalThis.crypto?.randomUUID?.()??`${Date.now()}-${Math.random()}`;function Wl(e,t,n){const r=new e(Oi(t)),s=new Set,i=d=>s.forEach(u=>u(d));let o,c=[],a=!1;const l=d=>r.postMessage(d);return r.onmessage=d=>{const u=d.data;if(u.from!==n)if(u.kind==="owner"){if(o===u.from)return;o!==void 0&&i({type:"db-reset"}),o=u.from,l({kind:"hello",from:n});const f=c;c=[];for(const p of f)l({kind:"to-owner",from:n,to:o,message:p})}else u.kind==="owner-gone"&&u.from===o?(o=void 0,i({type:"db-reset"})):u.kind==="to-tab"&&u.to===n&&u.from===o&&i(u.message)},l({kind:"hello",from:n}),{post(d){a||(o===void 0?c.push(d):l({kind:"to-owner",from:n,to:o,message:d}))},onMessage:d=>{s.add(d)},close(){a||(a=!0,o!==void 0&&l({kind:"bye",from:n,to:o}),r.close())}}}function Hl(e,t,n,r){const s=new e(Oi(t)),i=new Map,o=a=>s.postMessage(a),c=a=>{let l=i.get(a);return l||(l=r.subLink(),l.onMessage(d=>o({kind:"to-tab",from:n,to:a,message:d})),i.set(a,l)),l};return s.onmessage=a=>{const l=a.data;l.from!==n&&(l.kind==="hello"?(o({kind:"owner",from:n}),c(l.from)):l.kind==="to-owner"&&l.to===n?c(l.from).post(l.message):l.kind==="bye"&&l.to===n&&(i.get(l.from)?.close(),i.delete(l.from)))},o({kind:"owner",from:n}),{close(){for(const a of i.values())a.close();i.clear(),o({kind:"owner-gone",from:n}),s.close()}}}const Ot=new WeakMap;function zl(e,t){return Ot.get(e)?.has(t)??!1}function Vl(e,t){let n=Ot.get(e);n||(n=new Set,Ot.set(e,n)),n.add(t)}function Vr(e,t){Ot.get(e)?.delete(t)}function Zt(e,t,n,r){return new Promise(s=>{if(zl(e,t)){s(void 0);return}let i;try{i=n===void 0?e.open(t):e.open(t,n)}catch{s(void 0);return}let o=!1;i.onupgradeneeded=()=>{const c=i.result;c.objectStoreNames.contains(r)||c.createObjectStore(r)},i.onsuccess=()=>{const c=i.result;if(o){c.close(),Vr(e,t);return}c.onversionchange=()=>c.close(),s(c)},i.onerror=()=>{o&&Vr(e,t),s(void 0)},i.onblocked=()=>{o||Vl(e,t),o=!0,s(void 0)}})}function Kl(e,t,n){let r=!1;const s=()=>{r||(r=!0,e.close(),n?.())};return e.onversionchange=s,e.onclose=s,{run(i,o){return new Promise((c,a)=>{let l,d;try{l=e.transaction(t,i)}catch(f){a(f);return}const u=()=>l.error??d?.error??new Error(`IndexedDB transaction on ${t} failed`);l.oncomplete=()=>c(d.result),l.onabort=()=>a(u()),l.onerror=()=>a(u());try{d=o(l.objectStore(t))}catch(f){try{l.abort()}catch{}a(f)}})},close:s}}async function Ql(e,t,n){if(!e)return;let r=await Zt(e,t.dbName,t.version,t.storeName);if(!(!r&&(r=await Zt(e,t.dbName,void 0,t.storeName),!r))){if(!r.objectStoreNames.contains(t.storeName)){const s=r.version+1;if(r.close(),r=await Zt(e,t.dbName,s,t.storeName),!r||!r.objectStoreNames.contains(t.storeName))return}return Kl(r,t.storeName,n)}}function Ai(e,t){let n;return()=>{if(n)return n;const r=Ql(e,t,()=>{n===r&&(n=void 0)});return n=r,r.then(s=>{!s&&n===r&&(n=void 0)}),r}}class Yl extends Error{database;constructor(t){super(`"${t}" is persistent, and persistent databases and runtimes need the Web Locks API (navigator.locks) to keep one tab in charge of them. This browser lacks it; use persistent: false here.`),this.database=t,this.name="DatabaseCoordinationError"}}const Jl="bfwc-",Kr=(e,t=Jl)=>`${t}${e}`,Zl={dbName:"bfwc-runtime-leases",storeName:"leases",version:1},Qr={kind:"owned-elsewhere"};function Xl(e=globalThis.indexedDB){const t=Ai(e,Zl);return{async advance(n,r){const s=await t();if(!s)throw new Error(`The fencing token of "${n}" cannot be kept: IndexedDB is unavailable or blocked.`);const i=await s.run("readonly",c=>c.get(n)),o={formatVersion:1,runtimeId:n,fencingToken:(i?.fencingToken??0)+1,holder:r,updatedAt:Date.now()};return await s.run("readwrite",c=>c.put(o,n)),o}}}let ed;const td=()=>ed??=Xl();async function nd(e,t,n=td()){if(!e)throw new Yl(t);const r=Ri(),s=new AbortController;let i=Qr,o,c=!1,a;const l=async p=>{if(!p||c)return!1;const{fencingToken:$}=await n.advance(t,r);return c?!1:(i={kind:"owner",fencingToken:$},!0)},d=()=>new Promise(p=>o=p);let u=Promise.resolve();return await new Promise((p,$)=>{u=e.request(Kr(t),{ifAvailable:!0},async h=>{const g=await l(h);p(g),g&&await d()}),u.catch($)})||(u=e.request(Kr(t),{signal:s.signal},async p=>{await l(p)&&(queueMicrotask(()=>a?.()),await d())}).catch(p=>{s.signal.aborted||console.error(`[bfwc] Could not take the lease on "${t}":`,p)})),{get state(){return i},onOwner(p){a=p},release(){return c=!0,i=Qr,s.abort(),o?.(),u.then(()=>{})},assertFence:p=>i.kind==="owner"&&i.fencingToken===p}}async function rd(e,t){const n=await nd(e,`database:${t}`);return{get owner(){return n.state.kind==="owner"},onOwner:r=>n.onOwner(r),release:()=>n.release()}}const sd=()=>globalThis.navigator?.locks;async function id(e){const t=e.dataDir.startsWith("idb://"),n=e.dataDir.slice(6),r=e.BroadcastChannel??globalThis.BroadcastChannel,s=t?await rd(e.locks??sd(),n):void 0,i=Ri();let o,c,a,l="follower";const d=new xn("db-conn",T=>o?.post(T)),u=new Map;let f=1,p=1,$=!1,h;const g=new Promise(T=>h=T);let m;const w=new Promise((T,I)=>m={resolve:T,reject:I});w.catch(()=>{});const y=new Set,E=(T,I)=>{if($)return T.close();const b=Fl({socket:T,caller:I,authenticate:e.authenticate,refused:(R,x)=>{y.delete(b);try{e.onRefused?.(R,I,{database:x?.database,claimedApplicationName:x?.applicationName})}catch{}},accepted:R=>{if(y.delete(b),$)return T.close();const x=f++;d.add(x,T),o?.post({type:"db-conn-open",connId:x}),o?.post({type:"db-conn-data",connId:x,data:R})}});y.add(b),T.onClose(()=>y.delete(b))},A=()=>{for(const T of[...y])T.cancel();y.clear()};let P;try{P=e.listen(e.port,E,e.owner)}catch(T){throw s?.release(),T}const k=T=>{d.closeAll();for(const I of u.values())I.reject(new Error(T));u.clear()},S=T=>{switch(T.type){case"db-ready":return m.resolve();case"db-failed":return e.log?.(`PGlite failed to start: ${T.message}`),m.reject(new Error(T.message)),l==="owner"?void _(1,T.message):void 0;case"db-log":return e.log?.(T.text);case"db-reset":return e.log?.("The tab that owned the database closed it; reconnecting through the next owner."),k("The database moved to another tab.");case"db-result":{const I=u.get(T.callId);return u.delete(T.callId),T.ok?I?.resolve(T.value):I?.reject(new Error(T.message))}default:return d.receive(T)}},O=T=>{o?.close(),k("The database moved to another tab."),o=T,T.onMessage(I=>o===T&&S(I))},q=()=>{if($)return;l="owner",c=e.createWorker(),c.onerror=b=>{e.log?.(`The database Worker failed: ${b?.message??"unknown error"}`),_(1,"The database Worker failed.")};const T=Bl(c),I=Gl(T);O(I.subLink()),T.post({type:"database-open",dataDir:e.dataDir,relaxedDurability:e.relaxedDurability,pgliteUrl:e.pgliteUrl,idleInTransactionTimeoutMs:e.idleInTransactionTimeoutMs}),t&&r&&(a=Hl(r,n,i,I))},_=async(T,I)=>{$||($=!0,P.close(),A(),k(I),m.reject(new Error(I)),a?.close(),o?.close(),c?.terminate(),await s?.release(),h(T))},C=T=>{if($)return Promise.reject(new Error("The database is closed."));const I=p++;return new Promise((b,R)=>{u.set(I,{resolve:b,reject:R}),o?.post({type:"db-call",callId:I,operation:T})})};return!s||s.owner?q():(r&&O(Wl(r,n,i)),s.onOwner(q)),{port:P.port,get role(){return l},booted:w,closed:g,query:T=>C({op:"query",sql:T}),export:()=>C({op:"export"}),import:async T=>{await C({op:"import",data:T})},reset:async()=>{await C({op:"reset"})},async close(){if(!$){if(P.close(),d.closeAll(!0),A(),l==="owner"){let T;const I=C({op:"close"}).then(()=>!0,()=>!0),b=new Promise(x=>T=setTimeout(()=>x(!1),e.closeTimeoutMs??5e3)),R=await Promise.race([I,b]);if(clearTimeout(T),!R)return _(137,"The database did not close in time.")}await _(0,"The database is closed.")}},terminate:()=>{_(137,"The database was terminated.")}}}const od=new Set(["postgres","postgresql"]),ad=new Set(["query","port"]);function Yr(e){const t=r=>({ok:!1,reason:r});if(e.type!=="database"||!e.database)return t(`The pglite runtime runs database services; "${e.id}" is a ${e.type} service.`);if(!od.has(e.database.engine.toLowerCase()))return t(`PGlite is Postgres; database "${e.id}" uses ${e.database.engine}.`);if(e.database.provider!=="pglite")return t(`Database "${e.id}" asks for provider "${e.database.provider}", not pglite.`);if(e.port===void 0)return t(`Database "${e.id}" needs a port for its connections.`);const n=ce(e).kind;return ad.has(n)?{ok:!0}:t(`A database is ready on "query" (or "port"), not "${n}".`)}function cd(e,t){const n=encodeURIComponent(e);return`idb://bfwc-${n.length}-${n}-${encodeURIComponent(t)}`}function ld(){let e,t=!0;return{stream:new ReadableStream({start:r=>{e=r},cancel:()=>{t=!1}}),write:r=>t&&e.enqueue(`${r}
`),close:()=>{t&&e.close(),t=!1}}}function Xh(e,t={}){const n=new El(t.random);return{id:"pglite",accepts:Yr,databaseCredentials:(r,s)=>Yr(r).ok?n.issue(r,s):void 0,async start(r,s){const i=s.env.BUILDERFORCE_PROJECT_ID??"project",o=ld(),c=e.security?.();let a;try{a=await id({createWorker:()=>e.createDatabaseWorker(),listen:(f,p,$)=>e.listenTcp(f,p,$),owner:s.security,authenticate:Sl(n,r),onRefused:(f,p,$)=>{o.write(`Refused a connection (${f}).`),c?.report(f,p,$)},port:r.port,dataDir:r.database.persistent?cd(i,r.id):"memory://",relaxedDurability:t.relaxedDurability,pgliteUrl:t.pgliteUrl,idleInTransactionTimeoutMs:t.idleInTransactionTimeoutMs,closeTimeoutMs:t.closeTimeoutMs,locks:t.locks,BroadcastChannel:t.BroadcastChannel,log:f=>o.write(f)})}catch(f){throw o.close(),f}a.role==="follower"&&o.write("The database is open in another tab; connecting through it.");let l;const d=a.closed.then(f=>(o.close(),l??f));let u;return{output:o.stream,ready:()=>u??=Promise.race([a.booted.then(async()=>{ce(r).kind==="query"&&await a.query("SELECT 1")}),d.then(f=>{throw new Error(`The database closed (code ${f}) before it was ready.`)})]),wait:()=>d,kill(f="SIGTERM"){l??=ai(f),f==="SIGKILL"?a.terminate():a.close()},url:()=>{},database:{export:()=>a.export(),import:f=>a.import(f),reset:()=>a.reset()}}}}}const dd="0.5.16",e$=`https://cdn.jsdelivr.net/npm/@electric-sql/pglite@${dd}/dist/index.js`,ud="314.0.7",fd=`https://cdn.jsdelivr.net/pyodide/v${ud}/full/`;let je;const pd=e=>e.endsWith("/")?e:`${e}/`;async function hd(e){const t=globalThis;if(typeof t.importScripts=="function")try{if(t.importScripts(`${e}pyodide.js`),t.loadPyodide)return t.loadPyodide}catch{}return(await import(`${e}pyodide.mjs`)).loadPyodide}async function t$(e={}){const t=pd(e.indexURL??fd);if(je?.indexURL!==t){const r=hd(t);je={indexURL:t,load:r},r.catch(()=>{je?.load===r&&(je=void 0)})}const n=()=>{};return(await je.load)({indexURL:t,env:e.env,stdout:n,stderr:n})}const Jr=new WeakMap;function $d(e,t){const n=Jr.get(t);if(n?.command===e)return n;const r=e.includes("/")?hc(t.fs,e,t.cwd,t.env):void 0,s=r?$c(t.fs,r):void 0,i={command:e,file:r,interpreter:s};return Jr.set(t,i),i}function sr(e,t,n,r){const{file:s,interpreter:i}=$d(e,n);return s&&i&&r(i)?{command:i,args:[s,...t]}:void 0}const ze={specsPerInstall:64,specLength:256,indexesPerInstall:8,indexUrlLength:2048,installs:64},Zr=(e,t)=>typeof e=="string"&&e.length>0&&e.length<=t&&!/[\u0000-\u001f\u007f]/.test(e);function md(e){try{const t=new URL(e);return(t.protocol==="https:"||t.protocol==="http:")&&!t.username&&!t.password}catch{return!1}}function gd(e){if(typeof e!="object"||e===null)return;const{specs:t,indexUrls:n}=e;if(!(!Array.isArray(t)||t.length===0||t.length>ze.specsPerInstall)&&!(!Array.isArray(n)||n.length>ze.indexesPerInstall)&&t.every(r=>Zr(r,ze.specLength))&&n.every(r=>Zr(r,ze.indexUrlLength)&&md(r)))return{specs:[...t],indexUrls:[...n]}}function wd(){const e=[],t=n=>JSON.stringify([n.specs,n.indexUrls]);return{add(n){return e.some(r=>t(r)===t(n))?!0:e.length>=ze.installs?!1:(e.push({specs:[...n.specs],indexUrls:[...n.indexUrls]}),!0)},read:()=>e.map(n=>({specs:[...n.specs],indexUrls:[...n.indexUrls]})),clear(){e.length=0}}}const On="/bfwc-artifacts",yd=e=>JSON.stringify([e.projectId,e.specProjectId,e.serviceId]),Ue=e=>["manifest",e.projectId,e.specProjectId,e.serviceId],Xt=(e,t)=>["file",e.projectId,e.specProjectId,e.serviceId,t];function bd(e={}){const t=Ai(e.indexedDB??globalThis.indexedDB,{dbName:e.name??"bfwc-training-artifacts",storeName:"artifacts",version:1}),n=async()=>{const s=await t();if(!s)throw new Error("Training artifact storage (IndexedDB) is unavailable.");return s},r=async(s,i)=>{await(await n()).run("readwrite",c=>{const a=c.get(Ue(s));return a.onsuccess=()=>{for(const l of a.result??[])c.delete(Xt(s,l));if(!i)return void c.delete(Ue(s));for(const[l,d]of i)c.put(d,Xt(s,l));c.put([...i.keys()].sort(),Ue(s))},a})};return{replace:(s,i)=>r(s,i),remove:s=>r(s),async read(s,i){const o=await t();if(o)try{let c;return await o.run("readonly",a=>{const l=a.get(Ue(s));return l.onsuccess=()=>{if(!(l.result??[]).includes(i))return;const d=a.get(Xt(s,i));d.onsuccess=()=>{c=d.result??void 0}},l}),c}catch{return}},async list(s){const i=await t();if(!i)return[];try{return[...await i.run("readonly",o=>o.get(Ue(s)))??[]]}catch{return[]}}}}const Rt=e=>typeof e=="object"&&e!==null?e.type:void 0,vd=e=>Rt(e)==="training-artifact"||Rt(e)==="training-saved",_d=e=>Rt(e)==="checkpoint"||Rt(e)==="training-saved-ack",Xr={maxBytes:512*1024*1024,maxFiles:4096};function kd(e){return typeof e!="string"||e.length===0||e.length>1024||e.startsWith("/")||/[\u0000-\u001f\\]/.test(e)?!1:e.split("/").every(t=>t!==""&&t!=="."&&t!=="..")}const Fe=(e,t)=>({type:"training-saved-ack",saveId:e,ok:!1,error:t});function Ed(e){const t=e.maxBytes??Xr.maxBytes,n=e.maxFiles??Xr.maxFiles,r=new Map,s=new Map,i=new Map,o=(u,f)=>{try{u?.(f)}catch{}},c=async({key:u,save:f})=>{if(f.error)return Fe(f.saveId,f.error);try{return await e.store.replace(u,f.files),{type:"training-saved-ack",saveId:f.saveId,ok:!0}}catch(p){return Fe(f.saveId,p instanceof Error?p.message:String(p))}},a=async(u,f)=>{f.running=!0;for(let p=f.queued;p;p=f.queued)f.queued=void 0,o(p.reply,await c(p));f.running=!1,i.get(u)===f&&i.delete(u)},l=u=>{const f=yd(u.key);let p=i.get(f);p||i.set(f,p={running:!1});const $=p.queued;p.queued=u,$&&o($.reply,{...Fe($.save.saveId,"Superseded by a newer save of this service."),superseded:!0}),p.running||a(f,p)},d=(u,f)=>{const p=r.get(u);if(p?.saveId===f)return p;if(f<=(s.get(u)??0))return;const $={saveId:f,files:new Map,bytes:0};return r.set(u,$),s.set(u,f),$};return{receive(u,{pid:f,key:p},$){if(!Number.isSafeInteger(u.saveId)||u.saveId<=0)return;if(u.type==="training-artifact"){const w=d(f,u.saveId);if(!w||w.error)return;!kd(u.path)||!(u.bytes instanceof Uint8Array)?w.error=`Refused artifact path ${JSON.stringify(String(u.path)).slice(0,80)}.`:(w.bytes+=u.bytes.byteLength-(w.files.get(u.path)?.byteLength??0),w.files.set(u.path,u.bytes),w.bytes>t?w.error=`The save is over ${t} bytes.`:w.files.size>n&&(w.error=`The save is over ${n} files.`)),w.error&&w.files.clear();return}const h=u.files;if(!Number.isSafeInteger(h)||h<0)return o($,Fe(u.saveId,"Malformed save."));const g=r.get(f);let m;if(g?.saveId===u.saveId)r.delete(f),m=g,!m.error&&m.files.size!==h&&(m.error=`The save arrived incomplete (${m.files.size} of ${h} files).`);else if(h===0&&!g&&u.saveId>(s.get(f)??0))s.set(f,u.saveId),m={saveId:u.saveId,files:new Map,bytes:0};else return o($,Fe(u.saveId,`Save ${u.saveId} is not the save being received.`));l({key:p,save:m,reply:$})},exited(u){r.delete(u),s.delete(u)}}}const Sd=()=>typeof SharedArrayBuffer=="function"&&globalThis.crossOriginIsolated===!0;function Td(e){const t=e.store??bd(),n=Ed({store:t,maxBytes:e.maxBytes,maxFiles:e.maxFiles}),r=e.sharedFlags??Sd(),s=[],i=new Map;let o,c=0;const a=l=>{i.delete(l),n.exited(l)};return{store:t,get refused(){return c},connect(l){o=l},expect(l,d){const u={security:l,key:{projectId:e.projectId,...d}},f=s.findIndex(p=>He(p.security,l));return f>=0&&s.splice(f,1),s.push(u),()=>{const p=s.indexOf(u);p>=0&&s.splice(p,1)}},get canCheckpoint(){return r||o!==void 0},granted:l=>i.has(l),checkpoint(l){const d=i.get(l);if(!d)return 0;let u=0;for(const[f,p]of i)He(p.security,d.security)&&(p.cell&&Atomics.store(p.cell,0,1),o?.(f,{type:"checkpoint"}),u++);return u},startOptions(l){const d=l?.processId;if(d===void 0)return;const u=s.findIndex(h=>He(h.security,l));if(u<0)return;const{key:f}=s.splice(u,1)[0],p={security:l,key:f},$={acks:o!==void 0};if(r){const h=new SharedArrayBuffer(4);p.cell=new Int32Array(h),$.flag=h}return i.set(d,p),$},receive(l,d){if(!vd(l))return!1;const u=d?.processId,f=u===void 0?void 0:i.get(u);return u===void 0||!f||!He(f.security,d)?(c++,!0):(n.receive(l,{pid:u,key:f.key},o?p=>{o?.(u,p)}:void 0),!0)},exited:a,forgetApplication(l){for(let d=s.length-1;d>=0;d--)s[d].security.applicationId===l&&s.splice(d,1);for(const[d,u]of[...i])u.security.applicationId===l&&a(d)}}}const lt=e=>typeof e?.applicationId=="string"&&e.applicationId.length>0;function n$(e={}){const t=new Map,n=({applicationId:i})=>{let o=t.get(i);return o||t.set(i,o=wd()),o},r=e.training?Td(e.training):void 0;let s=0;return{pipRecord:n(Cr),pipRecordFor:n,training:r,get rejectedReports(){return s},foreignCommands:xo,route(i,o,c){if(hn(i))return{kind:"python",command:i,args:o};const a=sr(i,o,c,hn);return a?{kind:"python",...a}:{kind:"node",command:i,args:o}},startOptions(i,o){if(i!=="python")return{};const c={indexURL:e.pyodideIndexURL,extensions:e.extensions,installs:lt(o)?t.get(o.applicationId)?.read()??[]:[]},a=lt(o)?r?.startOptions(o):void 0;return a&&(c.training=a),{python:c}},receive(i,o,c){if(r?.receive(o,i==="python"&&lt(c)?c:void 0))return!0;if(o?.type!=="python-installed")return!1;const a=i==="python"&&lt(c)?gd(o):void 0;return(!a||!n(c).add(a))&&s++,!0},exited(i){r?.exited(i)},forgetApplication(i){i!==Cr.applicationId&&t.delete(i),r?.forgetApplication(i)}}}function es(e,t){const n=e.split(/\r?\n/),r=n.findIndex(o=>o.trim()===`[${t}]`);if(r<0)return;let s=0;const i=[];for(const o of n.slice(r+1)){if(s===0&&/^\s*\[/.test(o))break;s=Math.max(0,s+Pd(o)),i.push(o)}return i.join(`
`)}function Pd(e){let t=0;return Ii(e,0,n=>(n==="["?t++:n==="]"&&t--,!0)),t}function Ii(e,t,n,r){let s=t;for(;s<e.length;){const i=e[s];if(i==="#"){for(;s<e.length&&e[s]!==`
`;)s++;continue}if(i==='"'||i==="'"){const c=e.startsWith(i.repeat(3),s)?i.repeat(3):i;let a=s+c.length,l="";for(;a<e.length&&!e.startsWith(c,a);)i==='"'&&e[a]==="\\"&&a+1<e.length?(l+=e[a+1],a+=2):l+=e[a++];r?.(l),s=a+c.length;continue}if(!n(i,s))return s;s++}return s}function xd(e,t){const n=new RegExp(`^\\s*${t.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}\\s*=\\s*\\[`,"m").exec(e);if(!n)return[];const r=[];let s=1;return Ii(e,n.index+n[0].length,i=>(i==="["?s++:i==="]"&&s--,s>0),i=>{s===1&&r.push(i)}),r}const fe=e=>e.trim().toLowerCase().replace(/[-_.]+/g,"-"),F="has native code with no WebAssembly (Pyodide) build",Te="use pg8000 (pure Python) to reach Postgres.",Od={psycopg2:`${F}; ${Te}`,"psycopg2-binary":`${F}; ${Te}`,psycopg:`needs the native libpq client library; ${Te}`,"psycopg-binary":`${F}; ${Te}`,"psycopg-c":`${F}; ${Te}`,asyncpg:`opens sockets through asyncio's native event loop, which the browser runtime cannot provide; ${Te}`,mysqlclient:"needs the native MySQL client library; use PyMySQL (pure Python).",pycurl:`${F} (it links libcurl); use requests or httpx.`,psutil:`${F} (it reads the operating system's process table).`,greenlet:`${F} (it switches C stacks).`,gevent:`${F} (it needs greenlet and libev).`,uvloop:`${F}; the runtime drives asyncio itself.`,httptools:`${F}; the runtime parses HTTP itself.`,watchfiles:`${F}; the runtime reloads on file changes itself.`,grpcio:`${F}.`,"grpcio-tools":`${F}.`,pyzmq:`${F} (it links libzmq).`,pymssql:`${F} (it links FreeTDS).`,pyodbc:`${F} (it links an ODBC driver manager).`,uwsgi:`${F}; the runtime serves WSGI apps itself.`,"mod-wsgi":`${F}; the runtime serves WSGI apps itself.`,torch:`${F}; PyTorch training runs on the runtime's WebGPU torch module (PRD 31 phase 7) or in a container.`,torchvision:`${F}.`,torchaudio:`${F}.`,tensorflow:`${F}.`,"tensorflow-cpu":`${F}.`,jaxlib:`${F}.`},Rd=new Set(["uvicorn","gunicorn","hypercorn","waitress","daphne","granian","fastapi-cli"]);function Ci(e){const t=fe(e),n=Od[t];return n&&`"${t}" ${n}`}const Ad=e=>Ci(e)??`"${fe(e)}" has no pure-Python or Pyodide wheel (a native-only package); it cannot be installed in the browser runtime.`,Id=/\s+--?[A-Za-z][\w-]*(?:[=\s][\s\S]*)?$/;function ir(e){const t=e.replace(/(^|\s)#.*$/,"").replace(Id,"").trim();if(!t||t.startsWith("-"))return;if(/^[a-z+]+:\/\//i.test(t)||t.endsWith(".whl")){const r=t.split("/").pop().split("#")[0];return{name:fe(r.split("-")[0]),spec:t}}const n=/^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(t);if(n)return{name:fe(n[1]),spec:t}}function Cd(e){const t=[],n=[];for(const r of e.replace(/\\\r?\n/g," ").split(/\r?\n/)){const s=/^\s*(?:-r|--requirement)[\s=]+(\S+)/.exec(r);s&&n.push(s[1]);const i=ir(r);i&&t.push(i)}return{requirements:t,includes:n}}function Nd(e){const t=es(e,"project"),n=t===void 0?[]:xd(t,"dependencies");if(n.length)return n.map(ir).filter(i=>!!i);const r=es(e,"tool.poetry.dependencies");if(r===void 0)return[];const s=[];for(const i of r.split(/\r?\n/)){const o=/^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(i);o&&fe(o[1])!=="python"&&s.push({name:fe(o[1]),spec:o[1]})}return s}function or(e,t,n=new Set){const r=j(t);if(n.has(r))return[];n.add(r);const s=e(r);if(s===void 0)throw new Error(`Could not open requirements file: ${t}`);const{requirements:i,includes:o}=Cd(s);return[...i,...o.flatMap(c=>or(e,G(ee(r),c),n))]}function ar(e,t){const n=M(t,"requirements.txt");if(e(n)!==void 0)return or(e,n);const r=e(M(t,"pyproject.toml"));return r===void 0?[]:Nd(r)}function Ni(e,t=new Set){const n={install:[],provided:[],declined:[]},r=new Set;for(const s of e){if(r.has(s.name))continue;r.add(s.name);const i=Ci(s.name);t.has(s.name)||Rd.has(s.name)?n.provided.push(s.name):i?n.declined.push({name:s.name,reason:i}):n.install.push(s)}return n}function Dd(e){const t=[];for(const n of e.matchAll(/(?:pure Python 3 wheel|pure Python wheel|wheel compatible with Pyodide)[^:'"]*:?\s*((?:['"][^'"]+['"](?:,\s*)?)+)/gi))for(const r of n[1].matchAll(/['"]([^'"]+)['"]/g))t.push(fe(r[1].split(/[<>=!~;[ ]/)[0]));return[...new Set(t)]}const Ld=e=>e instanceof Error?e.message:String(e);async function ts(e,t,n){const r=e.toPy(n);try{await e.runPythonAsync(`import micropip
${t}`,{globals:r})}finally{r.destroy?.()}}async function Rn(e,t,n={}){const r=Ni(t,n.provided),s={installed:[],provided:r.provided,declined:[...r.declined]};let i=r.install;if(!i.length)return s;const o=n.log??(()=>{});await e.loadPackage("micropip",{messageCallback:()=>{},errorCallback:o});const c=n.indexUrls?.length?[...n.indexUrls]:void 0;for(;;)try{return await ts(e,"await micropip.install(specs, index_urls=index_urls)",{specs:i.map(a=>a.spec),index_urls:c}),s.installed.push(...i.map(a=>a.name)),s}catch(a){const l=Dd(Ld(a)).filter(f=>!s.declined.some(p=>p.name===f));if(!l.length)throw a;for(const f of l)s.declined.push({name:f,reason:Ad(f)});const d=new Set(i.filter(f=>l.includes(f.name)).map(f=>f.name)),u=l.filter(f=>!d.has(f));for(const f of u)await ts(e,'micropip.add_mock_package(name, "0.0.0")',{name:f});if(i=i.filter(f=>!d.has(f.name)),!i.length)return s}}function Md(e){const t=[];e.installed.length&&t.push(`Successfully installed ${e.installed.join(" ")}`),e.provided.length&&t.push(`Provided by the runtime (not installed): ${e.provided.join(" ")}`);for(const{reason:n}of e.declined)t.push(`Declined: ${n}`);return t}const ue="/project",qd=new Set(["node_modules",".git"]),jd=50,At=e=>e.split("/").some(t=>qd.has(t)),W=e=>e==="/"?ue:M(ue,e);function vt(e){const t=j(e);return t===ue?"/":t.startsWith(`${ue}/`)?t.slice(ue.length):void 0}const Ud=new TextDecoder("utf-8",{fatal:!0,ignoreBOM:!0});function Fd(e){try{return Ud.decode(e)}catch{return e.slice()}}const ot=(e,t)=>e.analyzePath(t).exists,Mt=(e,t)=>ot(e,t)&&e.isDir(e.stat(t).mode),_t=(e,t)=>ot(e,t)&&!e.isDir(e.stat(t).mode),Di=(e,t)=>t.startsWith("/")?t:M(e.cwd(),t),cr=(e,t)=>e.readdir(t).filter(n=>n!=="."&&n!=="..");function It(e,t){if(ot(e,t)){if(!Mt(e,t))return e.unlink(t);for(const n of cr(e,t))It(e,`${t}/${n}`);e.rmdir(t)}}function lr(e,t){t.mkdirTree(ue);for(const n of e.explicitDirectories())At(n)||t.mkdirTree(W(n));for(const n of e.list()){if(At(n))continue;const r=W(n);t.mkdirTree(ee(r)),t.writeFile(r,e.readFile(n)??"")}}function dr(e,t){for(const n of t){if(At(n.path))continue;const r=W(n.path);n.op==="write"?(e.mkdirTree(ee(r)),Mt(e,r)&&It(e,r),e.writeFile(r,n.content)):n.op==="mkdir"?e.mkdirTree(r):It(e,r)}}function Li(e,t,n=()=>!1){const r=new Set;let s=[],i=!1,o=0,c;const a=(h,g)=>{const m=W(h);return g==="mkdir"||g==="remove"?[{op:g,path:h}]:ot(e,m)?Mt(e,m)?g==="write"?[]:[{op:"mkdir",path:h},...cr(e,m).flatMap(w=>a(M(h,w),"tree"))]:[{op:"write",path:h,content:Fd(e.readFile(m))}]:[]},l=()=>{if(i=!1,!s.length)return;const h=s;s=[];const g=h.flatMap(({op:m,path:w})=>a(w,m)).filter(m=>!n(m.path));g.length&&t(g)},d=(h,g)=>{const m=vt(g);if(!(o||m===void 0||m==="/"||n(m)||At(m))){if(h==="write"){let w;for(const y of s)y.path===m&&(w=y);if(w?.op==="write")return}s.push({op:h,path:m}),i||(i=!0,queueMicrotask(l))}},u=()=>{for(const h of r)d("write",h)},f={openedForWrite(h){!o&&vt(h)!==void 0&&r.add(h)},written(h){o||vt(h)===void 0||(r.add(h),clearTimeout(c),c=setTimeout(u,jd))},closed(h){r.delete(h)&&d("write",h)},madeDirectory:h=>d("mkdir",h),symlinked:h=>d("tree",h),deleted:h=>d("remove",h),moved(h,g){d("remove",h),d("tree",g)}},p=e.truncate.bind(e),$=e.ftruncate.bind(e);return e.truncate=(h,g)=>{p(h,g),typeof h=="string"&&d("write",Di(e,h))},e.ftruncate=(h,g)=>{$(h,g);const m=e.getStream(h)?.path;m&&d("write",m)},{events:f,tracker:{quietly(h){o++;try{h()}finally{o--}},flush(){clearTimeout(c),u(),l()}}}}const dt=W,r$=vt;function Bd(e,t){lr(e,t)}function Gd(e,t){dr(e,t)}const Wd=579,Hd=e=>e.includes("/__pycache__")||e.endsWith(".pyc");function zd(e,t){const{tracker:n,events:r}=Li(e,t,Hd),s={onOpenFile:((i,o)=>{o&Wd&&r.openedForWrite(i)}),onWriteToFile:(i=>r.written(i)),onCloseFile:(i=>r.closed(i)),onMakeDirectory:(i=>r.madeDirectory(i)),onMakeSymlink:((i,o)=>r.symlinked(o)),onDeletePath:(i=>r.deleted(i)),onMovePath:((i,o)=>r.moved(i,o))};return Object.assign(e.trackingDelegate,s),n}const Mi=e=>import(e),An=(e,t)=>e===t||e.startsWith(t==="/"?"/":`${t}/`);function Vd(e,t,n){const r=j(t.root??`/opt/bfwc-extensions/${n}`);if(An(r,ue)||An(ue,r))throw new Error(`Python extension ${e.moduleUrl}: root ${r} overlaps the project (${ue}); extensions are installed outside it.`);return r}function Kd(e,t,n){const r=M(t,n);if(n.startsWith("/")||!An(r,t)||r===t)throw new Error(`Python extension ${e.moduleUrl}: file "${n}" is outside its root ${t}.`);return r}async function Qd(e,t,n=Mi){const r=new Set,s=new Set;for(const[i,o]of t.entries()){const a=(await n(o.moduleUrl))[o.exportName];if(typeof a!="function")throw new Error(`Python extension ${o.moduleUrl} has no function export "${o.exportName}".`);const l=await a()??{},d=Object.entries(l.files??{}),u=d.length?Vd(o,l,i):void 0,f=d.map(([p,$])=>[Kd(o,u,p),$]);for(const[p,$]of Object.entries(l.jsModules??{}))e.registerJsModule(p,$);for(const[p,$]of f)e.FS.mkdirTree(p.slice(0,p.lastIndexOf("/"))||"/"),e.FS.writeFile(p,$);u&&e.runPython(`import sys
if ${JSON.stringify(u)} not in sys.path: sys.path.insert(0, ${JSON.stringify(u)})`);for(const p of l.provides??[])r.add(fe(p));for(const p of l.imports??(l.provides??[]).map($=>$.replace(/-/g,"_")))s.add(p)}return{packages:r,imports:s}}function Yd(e){const t={};for(const[n,r]of e){const s=n.toLowerCase(),i=t[s];t[s]=i===void 0?r:Array.isArray(i)?[...i,r]:[i,r]}return t}const Jd=e=>JSON.stringify(Object.entries(e.headers??{}));function qi(e){const t=e.handle,n=e.disconnect,r=e.close,s={interface:e.interface,app:String(e.label),port:Number(e.port)};let i=1;return{spec:s,handle:c=>new Promise((a,l)=>{const d=i++;let u,f=!1;const p={head($,h){u=ac(()=>{f||n(d)}),a({status:$,headers:Yd(JSON.parse(h)),body:u.stream})},chunk($){if(!(!u||u.push($.slice())))return u.ready()},end($){f=!0,$?u?.fail(new Error($)):u?.end()}};t(d,c.method,c.url,Jd(c),c.body??void 0,p).then(()=>{u||l(new Error("The Python app finished without a response."))},$=>{u?u.fail($):l($)})}),async close(){try{await r()}finally{e.destroy?.()}}}}async function Zd(e,t){const n=e.pyimport("bfwc.serve").start_server;return qi(await n(t.interface,t.app,t.port,!!t.factory,t.appDir))}async function Xd(e){const t=e.pyimport("bfwc.serve").start_requested;return qi(await t())}const eu=new TextEncoder;function tu(e,t,n,r){let s=!1,i;const o=()=>{s||(s=!0,r?.())};return n.then(c=>{if(s)return void c?.body.cancel().catch(()=>{});if(!c)return e({type:"response-head",reqId:t,head:null}),o();e({type:"response-head",reqId:t,head:cc(c)}),i=lc(c.body,{chunk:a=>e({type:"response-chunk",reqId:t,data:a}),end:a=>{e(a?{type:"response-end",reqId:t,error:a}:{type:"response-end",reqId:t}),o()}})},c=>{s||(e({type:"response-head",reqId:t,head:{status:500,headers:{"content-type":"text/plain"}}}),e({type:"response-chunk",reqId:t,data:eu.encode(String(c instanceof Error?c.stack:c))}),e({type:"response-end",reqId:t}),o())}),()=>{i?.(),o()}}const nu=e=>vn(502,`Nothing is listening on port ${e}.`);function ru(e){const t=new Set,n=new Map;return{taken:t,receive(r){switch(r.type){case"ports":for(const s of r.open)t.add(s);for(const s of r.closed)e.handlerFor(s)||t.delete(s);return!0;case"http-request":{const{reqId:s}=r,i=e.handlerFor(r.port),o=i?i(r.request):Promise.resolve(nu(r.port));return n.set(s,tu(e.post,s,o,()=>n.delete(s))),!0}case"request-cancel":return n.get(r.reqId)?.(),!0;case"listen-failed":return e.onListenFailed(r.port,r.message,r.id),!0;case"listened":return e.onListened?.(r.port,r.id),!0;default:return!1}},cancelAll(){for(const r of[...n.values()])r();n.clear()}}}function ur(e,t){let n=new Zs,r,s,i,o,c=!1;const a=h=>{if(!c){r?.flush(),c=!0,i!==void 0&&e({type:"unlisten",port:i});for(const g of o?.listening??[])e({type:"unlisten",port:g});o?.closeAll(),e({type:"exit",code:h})}},l={post:e,io:{stdout:h=>!c&&e({type:"stdout",data:h}),stderr:h=>!c&&e({type:"stderr",data:h})},get exited(){return c},exit:a,mounted(h){n=void 0,r=h},get takenPorts(){return u.taken}},d=async(h,g=ai(h))=>{const m=s;s=void 0,u.cancelAll();try{o?.stop()}catch{}try{await m?.close()}finally{a(g)}},u=ru({post:e,handlerFor:h=>s&&h===i?s.handle:o?.handlerFor(h),onListenFailed(h){if(h===i)i=void 0;else if(!o?.listening.has(h))return;l.io.stderr(f.addressInUse(h)),d("SIGTERM",1)}}),f=t(l),p=h=>{n?Xs(n,h):r?.apply(h)};async function $(h){const{snapshot:g}=h;g.pack?Nr(n,g):p(g.ops);for(const E of h.ports)u.taken.add(E);const m=f.plan(h,n);if(!m.ok)return l.io.stderr(m.message),a(m.code);if(m.port!==void 0&&u.taken.has(m.port))return l.io.stderr(f.addressInUse(m.port)),a(1);const w=await m.run(n);if(w.kind==="exited")return a(w.code);if(w.kind==="running")return o=w.ports,a(await w.done);const{port:y}=w.server;if(c||u.taken.has(y))return await w.server.close(),c||l.io.stderr(f.addressInUse(y)),a(1);s=w.server,i=y,u.taken.add(y),e({type:"listen",port:y}),l.io.stderr(w.banner)}return{receive(h){if(!(u.receive(h)||f.receive?.(h)))switch(h.type){case"prime":return Nr(n,h.snapshot),e({type:"primed"});case"start":$(h).catch(g=>{l.io.stderr(`${g instanceof Error?g.stack??g.message:String(g)}
`),a(1)});return;case"fs":return p(h.ops);case"kill":return void d(h.signal);case"stdin":return f.stdin?.(h.data);case"socket-open":case"socket-accept":return e({type:"socket-close",connId:h.connId});default:return}}}}const su=String.raw`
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
`,iu=String.raw`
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
`,ou=String.raw`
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
`,au=String.raw`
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
`,cu=String.raw`
import os

ARTIFACT_DIR = ${JSON.stringify(On)}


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
`,lu=String.raw`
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
`,du=String.raw`
class UvicornWorker:
    """Named by gunicorn's -k option; the runtime reads it from the command line and serves ASGI."""
`,uu=String.raw`
"""The browser runtime serves WSGI apps itself; gunicorn is importable but never runs."""
__version__ = "0.0.0+bfwc"
version_info = (0, 0, 0)
`,en="/opt/bfwc",fu={"bfwc/__init__.py":"","bfwc/run.py":su,"bfwc/serve.py":iu,"bfwc/threads.py":au,"bfwc/training.py":cu,"bfwc/vsocket.py":ou,"uvicorn/__init__.py":lu,"uvicorn/workers.py":du,"gunicorn/__init__.py":uu};function pu(e){for(const[t,n]of Object.entries(fu)){const r=`${en}/${t}`;e.FS.mkdirTree(r.slice(0,r.lastIndexOf("/"))),e.FS.writeFile(r,n)}e.runPython(`import sys
if ${JSON.stringify(en)} not in sys.path: sys.path.insert(0, ${JSON.stringify(en)})`)}const hu=new TextDecoder;function fr(e,t){return n=>{const r=G(t,n);if(!(!e.FS.analyzePath(r).exists||e.FS.isDir(e.FS.stat(r).mode)))return hu.decode(e.FS.readFile(r))}}const ji=e=>e.map(ir).filter(t=>!!t),Ui=e=>[e.PIP_INDEX_URL,...(e.PIP_EXTRA_INDEX_URL??"").split(/\s+/)].filter(t=>!!t);async function tn(e,t,n,r){const s=e.toPy({kind:t,target:n,argv:[...r]});try{const i=await e.runPythonAsync(`from bfwc.run import run_main
run_main(kind, target, argv)`,{globals:s});return i==="serve"?"serve":typeof i=="number"?i:0}finally{s.destroy?.()}}async function ns(e,t,n){if(t)try{const r=e.pyimport("pyodide.code").find_imports,s=r(t),i=s.toJs?.()??[];s.destroy?.();const o=i.filter(c=>!n.provided.imports.has(c.split(".")[0]));if(!o.length)return;await e.loadPackagesFromImports(o.map(c=>`import ${c}`).join(`
`),{messageCallback:()=>{},errorCallback:c=>n.io.stderr(`${c}
`)})}catch(r){n.io.stderr(`${r instanceof Error?r.message:String(r)}
`)}}async function $u(e,t,n){const r=o=>n.io.stderr(`${o}
`),s=o=>o.declined.forEach(({reason:c})=>r(`Declined: ${c}`));for(const o of n.installs)try{s(await Rn(e,ji(o.specs),{indexUrls:o.indexUrls,log:r,provided:n.provided.packages}))}catch(c){r(`Warning: could not repeat this session's earlier pip install of ${o.specs.join(" ")}: ${c instanceof Error?c.message.trim().split(`
`).pop():String(c)}`)}const i=ar(fr(e,n.cwd),t);i.length&&s(await Rn(e,i,{indexUrls:Ui(n.env),log:r,provided:n.provided.packages})),e.pyimport("bfwc.threads").install()}async function mu(e,t,n){const r=fr(e,n.cwd),s=t.projects.flatMap(l=>{const d=G(n.cwd,l),u=ar(r,d);return u.length||n.io.stderr(`${l}: no dependencies declared (pyproject.toml [project] dependencies or requirements.txt); its own code runs from the project directory as is.
`),u}),i=[...ji(t.packages),...t.files.flatMap(l=>or(r,G(n.cwd,l))),...s],o=[...t.indexUrls,...Ui(n.env)],c=await Rn(e,i,{indexUrls:o,log:l=>n.io.stderr(`${l}
`),provided:n.provided.packages});for(const l of Md(c))(l.startsWith("Declined")?n.io.stderr:n.io.stdout)(`${l}
`);const a=i.filter(l=>c.installed.includes(l.name)).map(l=>l.spec);return a.length&&n.io.installed?.({specs:a,indexUrls:o}),c.declined.length?1:0}async function gu(e,t,n){const r=c=>({kind:"exited",code:c});if(t.kind==="install")return e.pyimport("bfwc.threads").install(),r(await mu(e,t,n));const s=t.kind==="serve"&&t.server.appDir?G(n.cwd,t.server.appDir):n.cwd;if(await $u(e,s,n),t.kind==="serve")return{kind:"serving",server:await Zd(e,t.server)};const i=fr(e,n.cwd);let o;return t.kind==="script"?(await ns(e,i(t.path),n),o=await tn(e,"script",t.path,t.argv)):t.kind==="code"?(await ns(e,t.code,n),o=await tn(e,"code",t.code,t.argv)):o=await tn(e,"module",t.module,t.argv),o==="serve"?{kind:"serving",server:await Xd(e)}:r(o)}const wu=new Set(["socket-data","socket-ack","socket-close","dial-result","dial-data","dial-ack","dial-close"]);function yu(e){return wu.has(e.type)}function pr(e){const t=bu(e);return{dial:n=>t.dial(n),receive(n){return!yu(n)||!n.type.startsWith("dial")?!1:(t.receive(n),!0)}}}function bu(e){const t=new xn("socket",e),n=new xn("dial",e),r=new Map;let s=1;return{upgraded(i,o,c){if(!c)return e({type:"socket-close",connId:i});const[a,l]=_n();t.add(i,a),c(o,l)},accepted(i,o){if(!o)return e({type:"socket-close",connId:i});t.add(i,uc(o.accept))},dial(i){const o=s++;return e({type:"dial",connId:o,port:i}),new Promise(c=>{r.set(o,a=>{if(!a)return c(void 0);const[l,d]=_n();n.add(o,l),c(d)})})},receive(i){if(i.type==="dial-result"){const o=r.get(i.connId);return r.delete(i.connId),o?.(i.ok)}if(t.owns(i))return t.receive(i);if(n.owns(i))return n.receive(i)}}}const Fi=64*1024;class vu{channel;highWaterMark;queue=[];unacked=0;ended=!1;constructor(t,n,r=Fi){this.channel=t,this.highWaterMark=r,t.manualFlowControl(),t.onData(s=>{this.queue.push(s),n()}),t.onConsumed(s=>{this.unacked=Math.max(0,this.unacked-s),this.unacked<=this.highWaterMark&&n()}),t.onClose(()=>{this.ended=!0,n()})}get writable(){return this.unacked<=this.highWaterMark}tryRecv(t){const n=this.queue.shift();if(!n)return this.ended?null:void 0;const r=n.byteLength>t?n.subarray(0,t):n;return r!==n&&this.queue.unshift(n.subarray(t)),this.channel.closed||this.channel.consumed(r.byteLength),r}send(t){this.channel.send(t),this.unacked+=t.byteLength}close(){this.ended=!0,this.queue.length=0,this.channel.close()}}const _u=new Set(["localhost","127.0.0.1","::1","0.0.0.0",""]),rs=e=>{const t=e.wakeReader;e.wakeReader=void 0,t?.();for(const n of e.wakeSenders.splice(0))n()};function ku(e,t=Fi){const n=new Map;let r=1;const s=i=>{const o=n.get(i);if(!o)throw new Error(`Bad file descriptor: connection ${i} is closed.`);return o};return{async connect(i,o){if(!_u.has(i.toLowerCase()))throw new Error(`connect ECONNREFUSED ${i}:${o} (only localhost is reachable in the browser runtime)`);const c=await e(o);if(!c)throw new Error(`connect ECONNREFUSED ${i}:${o}`);const a=r++,l={wakeSenders:[]},d=Object.assign(l,{endpoint:new vu(c,()=>rs(l),t)});return n.set(a,d),a},async send(i,o){const c=s(i),{endpoint:a}=c;if(a.ended)throw new Error("Broken pipe: the connection is closed.");for(a.send(o);!a.writable&&!a.ended;)await new Promise(l=>c.wakeSenders.push(l))},async recv(i,o){const c=s(i);for(;;){const a=c.endpoint.tryRecv(o);if(a!==void 0)return a;await new Promise(l=>c.wakeReader=l)}},close(i){const o=n.get(i);o&&(o.endpoint.close(),rs(o),n.delete(i))}}}function Eu(e){const t=pr(e);return{transport:ku(n=>t.dial(n)),receive:n=>t.receive(n)}}const Su="_bfwc_tcp",kt="timeout",ss=e=>new Promise(t=>setTimeout(()=>t(kt),e));function Tu(e){const t=new Map;return{async connect(n,r,s){const i=e.connect(n,r);if(s==null)return i;const o=await Promise.race([i,ss(s)]);if(o===kt)throw i.then(c=>e.close(c),()=>{}),new Error("timed out");return o},send:(n,r)=>Promise.resolve(e.send(n,r.slice())),async recv(n,r,s){const i=t.get(n)??e.recv(n,r);t.set(n,i);const o=s==null?await i:await Promise.race([i,ss(s)]);return o===kt?kt:(t.delete(n),o??void 0)},shutdown:n=>e.shutdown?.(n),close(n){t.delete(n),e.close(n)}}}function Pu(e,t){e.registerJsModule(Su,Tu(t)),e.runPython(`import bfwc.vsocket
bfwc.vsocket.install()`)}const xu="_bfwc_training",Ou=50,Ru=12e4;function*Bi(e,t,n=""){for(const r of e.readdir(t)){if(r==="."||r==="..")continue;const s=`${t}/${r}`,i=n?`${n}/${r}`:r,{mode:o}=e.lstat(s);e.isLink(o)||(e.isDir(o)?yield*Bi(e,s,i):e.isFile(o)&&(yield[i,s]))}}const Au=e=>e.analyzePath(On).exists?[...Bi(e,On)]:[];function Iu(e){let t=!1,n,r=0,s=0;const i=new Map;async function o(c=!1){if(!n)return{ok:!1,error:"Not a training process.",confirmed:!1};const{py:a,options:l}=n,d=++r;let u;try{if(u=Au(a.FS),c&&u.length===0)return{ok:!0,confirmed:!1};for(const[p,$]of u){const h=a.FS.readFile($);e({type:"training-artifact",saveId:d,path:p,bytes:h},[h.buffer])}}catch(p){return{ok:!1,error:`Could not read the artifacts: ${p instanceof Error?p.message:String(p)}`,confirmed:!1}}const f=l.acks?new Promise(p=>{i.set(d,p),setTimeout(()=>i.get(d)===p&&(i.delete(d),p({ok:!1,error:"The page did not acknowledge the save.",confirmed:!1})),Ru)}):void 0;return e({type:"training-saved",saveId:d,files:u.length}),f??{ok:!0,confirmed:!1}}return{receive(c){return _d(c)?c.type==="checkpoint"?(t=!0,!0):(i.get(c.saveId)?.(c.superseded?{ok:!0,confirmed:!1,superseded:!0}:{ok:c.ok,error:c.error,confirmed:c.ok}),i.delete(c.saveId),!0):!1},install(c,a){n={py:c,options:a,cell:a.flag?new Int32Array(a.flag):void 0};const l=n.cell;c.registerJsModule(xu,{checkpoint_requested:()=>t||l!==void 0&&Atomics.load(l,0)!==0,should_yield:()=>{if(l||t)return!1;const d=Date.now();return d-s<Ou?!1:(s=d,!0)},tick:()=>new Promise(d=>setTimeout(d,0)),save:()=>o().then(d=>({error:d.ok?"":d.error??"The save failed.",confirmed:d.confirmed}))})},async saveAtExit(c){if(!n)return;const a=await o(!0);a.ok||c(`bfwc.training: the artifacts were not saved: ${a.error??"unknown error"}
`)}}}const Cu=e=>`[Errno 98] error while attempting to bind on address ('0.0.0.0', ${e}): address already in use
`,Nu=e=>/fatal error/i.test(e instanceof Error?e.message:String(e));function s$(e){const t=[],n=new TextDecoder,r=e.tcp?void 0:Eu(e.post),s=e.tcp??r.transport,i=Iu((c,a)=>e.post(c,a)),o=c=>t.push(...c.split(/(?<=\n)/).filter(Boolean));return ur(e.post,c=>{async function a(d,u){const f={...d.env,PYTHONDONTWRITEBYTECODE:"1",PYTHONUNBUFFERED:"1",PWD:dt(d.cwd)},p=await e.loadPyodide({indexURL:d.python?.indexURL,env:f}),$=E=>({write:A=>(c.io[E](A.slice()),A.length),isatty:!1});p.setStdout($("stdout")),p.setStderr($("stderr")),p.setStdin({stdin:()=>t.shift()??null,isatty:!1}),pu(p),Pu(p,s);const h=d.python?.training;h&&i.install(p,h);const g=await Qd(p,d.python?.extensions??[],e.importModule??Mi);Bd(u,p.FS);const m=zd(p.FS,E=>{c.exited||e.post({type:"fs",ops:E})});c.mounted({apply:E=>m.quietly(()=>Gd(p.FS,E)),flush:()=>m.flush()});const w=p.pyimport("bfwc.run").bootstrap,y=p.toPy(f);try{w(y,dt(d.cwd))}finally{y.destroy?.()}return{py:p,provided:g}}async function l(d,u,f){const{py:p,provided:$}=await a(d,f);if(c.exited)return{kind:"exited",code:0};const h=await gu(p,u,{cwd:dt(d.cwd),env:d.env,io:{stdout:c.io.stdout,stderr:c.io.stderr,installed:m=>e.post({type:"python-installed",...m})},installs:d.python?.installs??[],provided:$});if(h.kind==="exited")return i.saveAtExit(c.io.stderr).then(()=>h);const g=h.server;return{kind:"serving",server:{port:g.spec.port,handle:Du(g,c),close:()=>g.close()},banner:`Serving ${g.spec.interface.toUpperCase()} app ${g.spec.app} on http://localhost:${g.spec.port} (request-driven)
`}}return{addressInUse:Cu,plan(d){const u=Ns(d.command,d.args,d.env);if(!u.ok)return{ok:!1,message:`${d.command}: ${u.reason}
`,code:2};const f=Oo(u.invocation,dt);return{ok:!0,port:f.kind==="serve"?f.server.port:void 0,run:p=>l(d,f,p)}},stdin:d=>o(d===null?n.decode():typeof d=="string"?d:n.decode(d,{stream:!0})),receive:d=>i.receive(d)||!!r?.receive(d)}})}function Du(e,t){return n=>e.handle(n).catch(r=>{throw Nu(r)&&(t.io.stderr(`${r instanceof Error?r.message:String(r)}
`),t.exit(1)),r})}function Lu(e,t,n=[],r=!1){if(e.type!=="application"&&e.type!=="training")return{ok:!1,reason:`The python runtime runs application and training services; "${e.id}" is a ${e.type} service.`};if(e.type==="training"&&!r)return{ok:!1,reason:`Training service "${e.id}": this runtime has no training channel (createPythonProcessKind({ training }) passed to createPythonProvider as \`training\`), so it could neither checkpoint nor keep its artifacts.`};if(ce(e).kind==="query")return{ok:!1,reason:`"query" readiness is for databases; service "${e.id}" runs on python.`};const s=e.command;if(!s||!hn(s))return{ok:!1,reason:`Service "${e.id}": "${s??""}" is not a Python command (python, pip, uvicorn, gunicorn, hypercorn, waitress-serve, flask, fastapi).`};const i=Ns(s,e.args??[],e.env??{});if(!i.ok)return{ok:!1,reason:`Service "${e.id}": ${i.reason}`};if(e.type==="training"&&i.invocation.kind!=="script"&&i.invocation.kind!=="code"&&i.invocation.kind!=="module")return{ok:!1,reason:`Training service "${e.id}" runs a Python entry point (python train.py), not a server or an install.`};if(t){const o=G("/",e.root??"/"),c=i.invocation.kind==="serve"&&i.invocation.server.appDir?G(o,i.invocation.server.appDir):o;try{const{declined:a}=Ni(ar(l=>t.readText(l),c),new Set(n.map(fe)));if(a.length)return{ok:!1,reason:`Service "${e.id}" needs native-only packages: ${a.map(l=>l.reason).join(" ")}`}}catch(a){return{ok:!1,reason:`Service "${e.id}": ${a instanceof Error?a.message:String(a)}`}}}return{ok:!0}}function i$(e,t={}){const n=t.training,{start:r}=Lt(e,{...t,controls:(s,i)=>s.type==="training"&&n?.canCheckpoint&&n.granted(i.pid)?{checkpoint:async()=>{n.checkpoint(i.pid)}}:t.controls?.(s,i)});return{id:"python",accepts:s=>Lu(s,t.fs,t.provides,n!==void 0),start(s,i){if(s.type!=="training")return r(s,i);if(!n)throw new Error(`Training service "${s.id}": this runtime has no training channel.`);if(!i.projectId)throw new Error(`Training service "${s.id}": the start context has no application projectId to keep its artifacts under.`);const o=n.expect(i.security,{specProjectId:i.projectId,serviceId:s.id});try{return r(s,i)}finally{o()}}}}const In="3.1.62",Mu="8.3",Gi={"8.1":"8.1.34","8.2":"8.2.35","8.3":"8.3.36","8.4":"8.4.27"},is=Object.keys(Gi),qu="https://cdn.jsdelivr.net/npm/",ju=e=>e.endsWith("/")?e:`${e}/`;function Ct(e){const t=e??Mu;if(!is.includes(t))throw new Error(`PHP ${t} is not available in the browser runtime (php-wasm ${In} builds ${is.join(", ")}).`);return t}function Uu(e,t,n){const r=ju(e);return{universal:`${r}@php-wasm/universal@${In}/+esm`,loader:`${r}@php-wasm/web-${t.replace(".","-")}@${In}/${n}/php_${t.replace(".","_")}.js`}}let Be;async function o$(e={}){const t=Ct(e.phpVersion),n="Suspending"in WebAssembly?"jspi":"asyncify",r=Uu(e.baseUrl??qu,t,n),s=`${r.universal} ${r.loader}`;if(Be?.key!==s){const d=Promise.all([import(r.universal),import(r.loader)]);Be={key:s,load:d},d.catch(()=>{Be?.load===d&&(Be=void 0)})}const[i,o]=await Be.load,c=globalThis;c.setImmediate??=d=>setTimeout(d,0);const a=await i.loadPHPRuntime(o,{phpWasmAsyncMode:n,websocket:{}}),l=new i.PHP(a);return{php:l,module:l[i.__private__dont__use]}}function hr(...e){const t=e.filter(n=>!!n);return t.length?t.map(n=>`(?:${n})`).join("|"):void 0}const $r={route:(e,t)=>({kind:"node",command:e,args:t}),startOptions:()=>({}),receive:()=>!1,exited:()=>{}},ut="php";function Fu(e){const t=e;if(!(typeof t.phpVersion!="string"||!/^\d+\.\d+\.\d+/.test(t.phpVersion)||!Array.isArray(t.extensions)||t.extensions.length>500)&&t.extensions.every(n=>typeof n=="string"&&n.length<64))return{phpVersion:t.phpVersion,extensions:new Set(t.extensions.map(n=>n.toLowerCase()))}}function a$(e={},t=$r){let n;return{platform:{current:()=>n},foreignCommands:hr(Ro,t.foreignCommands),route(r,s,i){if($n(r))return{kind:ut,command:r,args:s};const o=sr(r,s,i,$n);return o?{kind:ut,...o}:t.route(r,s,i)},startOptions:(r,s)=>r===ut?{php:{...e}}:t.startOptions(r,s),receive(r,s,i){if(s?.type!=="php-platform")return t.receive(r,s,i);const o=r===ut&&i.applicationId===st?Fu(s):void 0;return o&&(n=o),!0},exited:r=>t.exited(r)}}const Bu=3,Gu=64,Wu=512;function Hu(e){return typeof e=="string"?/[wa+]/.test(e):(e&Bu)!==0||(e&(Gu|Wu))!==0}function Wi(e,t){const{tracker:n,events:r}=Li(e,t),s=o=>Di(e,o),i={open:e.open,write:e.write,close:e.close,mkdir:e.mkdir,unlink:e.unlink,rmdir:e.rmdir,rename:e.rename,symlink:e.symlink};return e.open=function(o,c,a){const l=i.open.call(this,o,c,a);return Hu(c)&&l.path&&r.openedForWrite(l.path),l},e.write=function(o,...c){const a=i.write.call(this,o,...c);return o.path&&r.written(o.path),a},e.close=function(o){const c=o.path;i.close.call(this,o),c&&r.closed(c)},e.mkdir=function(o,c){const a=i.mkdir.call(this,o,c);return r.madeDirectory(s(o)),a},e.unlink=function(o){i.unlink.call(this,o),r.deleted(s(o))},e.rmdir=function(o){i.rmdir.call(this,o),r.deleted(s(o))},e.rename=function(o,c){i.rename.call(this,o,c),r.moved(s(o),s(c))},e.symlink=function(o,c){const a=i.symlink.call(this,o,c);return r.symlinked(s(c)),a},n}const Cn=e=>`'${e.replace(/\\/g,"\\\\").replace(/'/g,"\\'")}'`;function Ae(e,t){return e==null?"null":typeof e=="boolean"||typeof e=="number"?JSON.stringify(e):typeof e=="string"?t?.(e)??Cn(e):Array.isArray(e)?`[${e.map(n=>Ae(n,t)).join(", ")}]`:`[${Object.entries(e).map(([n,r])=>`${Ae(n)} => ${Ae(r,t)}`).join(", ")}]`}const zu=String.raw`<?php
// Generated by the BuilderForce WebContainers PHP runtime (composer install).
require_once __DIR__ . '/composer/ClassLoader.php';
require_once __DIR__ . '/composer/InstalledVersions.php';
return \Composer\Autoload\ClassLoader::bfwcBoot(require __DIR__ . '/composer/autoload_bfwc.php');
`,Vu=String.raw`<?php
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
`,Ku=String.raw`<?php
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
`,Qu=/^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_\x80-￿][A-Za-z0-9_\x80-￿]*)/gm,Yu=/^\s*namespace\s+([A-Za-z_\\][A-Za-z0-9_\\]*)\s*[;{]/m;function Ju(e){const t=e.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*(\/\/|#).*$/gm,""),n=Yu.exec(t)?.[1];return[...t.matchAll(Qu)].map(r=>n?`${n}\\${r[2]}`:r[2])}function nn(e,t,n,r,s){if(!s)return;const i=c=>M(n,r,c);for(const[c,a]of Object.entries(s["psr-4"]??{}))(e.psr4[c]??=[]).push(...[a].flat().map(i));for(const[c,a]of Object.entries(s["psr-0"]??{}))(e.psr0[c]??=[]).push(...[a].flat().map(i));for(const c of s.files??[])e.files.push(i(c));const o=(s["exclude-from-classmap"]??[]).map(i);for(const c of s.classmap??[]){const a=i(c),l=t.isDir(a)?t.list(a).filter(d=>/\.(php|inc|hh)$/.test(d)):[a];for(const d of l)if(!o.some(u=>d.startsWith(u)))for(const u of Ju(t.read(d)??""))e.classmap[u]??=d}}const Zu=e=>t=>t===e||t.startsWith(`${e}/`)?`$baseDir . ${Ae(t.slice(e.length))}`:void 0;function Xu(e){const t=new Map(e.map(i=>[i.name.toLowerCase(),i])),n=new Set,r=[],s=(i,o)=>{const c=i.name.toLowerCase();if(!(n.has(c)||o.has(c))){o.add(c);for(const a of Object.keys(i.require??{}).sort()){const l=t.get(a.toLowerCase());l&&s(l,o)}o.delete(c),n.add(c),r.push(i)}};for(const i of[...e].sort((o,c)=>o.name.localeCompare(c.name)))s(i,new Set);return r}function os(e,t,n,r,s){const i={psr4:{},psr0:{},classmap:{},files:[]};nn(i,e,t,"",n.autoload),s.dev&&nn(i,e,t,"",n["autoload-dev"]);const o=i.files.splice(0);for(const u of Xu(r))nn(i,e,t,`vendor/${u.name}`,u.autoload);i.files.push(...o);const c=M(t,"vendor"),a=Zu(t);e.write(M(c,"autoload.php"),zu),e.write(M(c,"composer/ClassLoader.php"),Vu),e.write(M(c,"composer/InstalledVersions.php"),Ku),e.write(M(c,"composer/autoload_bfwc.php"),`<?php
// Generated by the BuilderForce WebContainers PHP runtime.
$baseDir = dirname(__DIR__, 2);
return ${Ae(i,a)};
`),e.write(M(c,"composer/installed.json"),`${JSON.stringify({packages:r,dev:s.dev,"dev-package-names":[...s.devPackages]},null,4)}
`);const l=Object.fromEntries(r.map(u=>[u.name,{pretty_version:u.version,version:u.version_normalized??u.version,reference:u.dist?.reference??u.source?.reference??null,type:u.type??"library",install_path:M(c,u.name),aliases:[],dev_requirement:s.devPackages.has(u.name)}])),d={name:n.name??"__root__",pretty_version:n.version??"dev-main",version:n.version??"dev-main",reference:null,type:"project",install_path:t,aliases:[],dev:s.dev};e.write(M(c,"composer/installed.php"),`<?php
$baseDir = dirname(__DIR__, 2);
return ${Ae({root:d,versions:{...l,[d.name]:{...d,dev_requirement:!1}}},a)};
`)}const Ne={dev:0,alpha:1,beta:2,RC:3,stable:4},as=/^[._-]?(stable|beta|b|RC|rc|alpha|a|patch|pl|p|dev)((?:[.-]?\d+)*)$/;function Me(e){const t=e.trim().replace(/^v(?=\d)/i,"");if(/^dev-/i.test(t))return{parts:[],stability:"dev",pre:0,branch:t.toLowerCase()};const n=/^(\d+)(?:\.(\d+|[x*]))?(?:\.(\d+|[x*]))?(?:\.(\d+|[x*]))?(.*)$/i.exec(t);if(!n)return;const r=[n[1],n[2],n[3],n[4]].map(a=>a===void 0?0:/[x*]/i.test(a)?9999999:Number(a)),s=n[5]??"";if(!s)return{parts:r,stability:"stable",pre:0};const i=as.exec(s.replace(/^-?(?=[a-z])/i,"-"))??as.exec(s);if(!i)return;const o=i[1].toLowerCase(),c=o==="dev"?"dev":o==="rc"?"RC":o.startsWith("b")?"beta":o.startsWith("a")?"alpha":"stable";return{parts:r,stability:/-dev$/i.test(s)?"dev":c,pre:Number((i[2]??"").replace(/\D/g,"")||0)}}function $e(e,t){if(e.branch||t.branch)return e.branch&&t.branch?e.branch.localeCompare(t.branch):e.branch?-1:1;for(let n=0;n<4;n++)if(e.parts[n]!==t.parts[n])return e.parts[n]-t.parts[n];return Ne[e.stability]-Ne[t.stability]||e.pre-t.pre}const cs=(e,t)=>Ne[e.stability]>=Ne[t];function Hi(e){const t=(e??"stable").toLowerCase();return t==="rc"?"RC":["dev","alpha","beta","stable"].find(n=>n===t)??"stable"}const Z=(e,t="dev")=>({parts:[...e,0,0,0,0].slice(0,4),stability:t,pre:0}),Ve=e=>t=>!t.branch&&$e(t,e)>=0,Ke=e=>t=>!t.branch&&$e(t,e)<0,Et=(e,t)=>n=>e(n)&&t(n),Nn=e=>e.replace(/^v/i,"").split(/[-@+]/)[0].split(".").filter(t=>/^\d+$/.test(t)).map(Number);function ef(e){const t=/@(stable|rc|beta|alpha|dev)$/i.exec(e),n=t?e.slice(0,t.index):e,r=t?Hi(t[1]):void 0,s=(u,f)=>({test:u,stability:r??f});if(n===""||n==="*"||/^[*x](\.[*x])*$/i.test(n))return s(()=>!0);if(/^dev-/i.test(n)){const u=n.toLowerCase();return s(f=>f.branch===u,"dev")}const i=/^(\^|~|>=|<=|>|<|!=|==|=)?\s*(.+)$/.exec(n);if(!i)return;const[,o="",c=""]=i,a=Me(c);if(!a)return;const l=a.stability==="stable"?void 0:a.stability,d=Nn(c);if(/[*x]$/i.test(c.replace(/-dev$/i,""))&&o===""&&!/-dev$/i.test(c)){const u=d,f=[...u.slice(0,-1),(u[u.length-1]??-1)+1];return s(u.length?Et(Ve(Z(u)),Ke(Z(f))):()=>!0)}switch(o){case"^":{const u=d.findIndex($=>$!==0),f=u===-1?Math.max(d.length-1,0):u,p=[...d.slice(0,f),(d[f]??0)+1];return s(Et(Ve(Z(d,a.stability==="stable"?"dev":a.stability)),Ke(Z(p))),l)}case"~":{const u=Math.max(d.length-2,0),f=[...d.slice(0,u),(d[u]??0)+1];return s(Et(Ve(Z(d,a.stability==="stable"?"dev":a.stability)),Ke(Z(f))),l)}case">=":return s(Ve(a.stability==="stable"?Z(d):a),l);case">":return s(u=>!u.branch&&$e(u,a)>0,l);case"<":return s(Ke(a.stability==="stable"?Z(d):a),l);case"<=":return s(u=>!u.branch&&$e(u,a)<=0,l);case"!=":return s(u=>u.branch!==void 0||$e(u,a)!==0,l);default:return s(u=>!u.branch&&$e(u,a)===0,l)}}const ls=e=>e.reduce((t,n)=>n&&(!t||Ne[n]<Ne[t])?n:t,void 0);function mr(e){const t=e.trim().split(/\s*\|\|?\s*/),n=[];for(const r of t){const s=r.replace(/(\^|~|>=|<=|>|<|!=|==|=)\s+/g,"$1").trim(),i=/^(\S+)\s+-\s+(\S+)$/.exec(s);if(i){const a=Me(i[1]),l=Nn(i[2]);if(!a)return;const d=l.length<3?Ke(Z([...l.slice(0,-1),l[l.length-1]+1])):u=>!u.branch&&$e(u,Z(l,"stable"))<=0;n.push({test:Et(Ve(Z(Nn(i[1]))),d)});continue}const o=s.split(/\s*,\s*|\s+/).filter(Boolean).map(ef);if(!o.length||o.some(a=>!a))return;const c=o;n.push({test:a=>c.every(l=>l.test(a)),stability:ls(c.map(a=>a.stability))})}return{test:r=>n.some(s=>s.test(r)),stability:ls(n.map(r=>r.stability))}}function ds(e,t){const n=Me(e),r=mr(t);return!!n&&!!r&&r.test(n)}const rn={composer:"2.8.0","composer-plugin-api":"2.6.0","composer-runtime-api":"2.2.2"},tf=/^(?:php(?:-64bit|-ipv6|-zts|-debug)?|hhvm|(?:ext|lib)-[a-z0-9](?:[_.-]?[a-z0-9]+)*|composer(?:-(?:plugin|runtime)-api)?)$/,rt=e=>tf.test(e.toLowerCase()),nf="php-wasm's images have no pgsql/pdo_pgsql extension (and no libpq to build one); new PDO('pgsql:…') and the pg_* functions still work, on the runtime's pure-PHP driver (\\Bfwc\\Pgsql\\PDO), but a package that requires the extension itself is declined",us={"zend-opcache":"zend opcache",opcache:"zend opcache"};function gr(e,t,n){const r=e.toLowerCase();if(r==="php"||r==="php-zts"||r==="php-debug")return r!=="php"?`${e} is not available (php-wasm is a non-thread-safe release build).`:ds(n.phpVersion,t)?void 0:`PHP ${n.phpVersion} does not satisfy php ${t}.`;if(r==="php-64bit")return"php-64bit is not available (php-wasm is 32-bit).";if(r!=="php-ipv6"&&rt(r)){if(r==="hhvm")return"hhvm is not available (the runtime is PHP on php-wasm).";if(Object.hasOwn(rn,r))return ds(rn[r],t)?void 0:`${e} ${t} is not provided (the runtime's installer answers as ${e} ${rn[r]}).`;if(r.startsWith("ext-")){const s=r.slice(4);return n.extensions.has(Object.hasOwn(us,s)?us[s]:s)?void 0:s==="pgsql"||s==="pdo_pgsql"?`ext-${s}: ${nf}.`:`ext-${s} is not in the php-wasm image (loaded: ${[...n.extensions].sort().join(", ")}).`}}}const rf=/^[a-z0-9](?:[_.-]?[a-z0-9]+)*\/[a-z0-9](?:(?:[_.]?|-{0,2})[a-z0-9]+)*$/;class wr extends Error{}const zi=e=>rf.test(e)&&!Vi(e),Vi=e=>e.split("/").some(t=>t==="."||t===".."||t===""),yr=(e,t)=>new wr(`Invalid package name "${e}" in ${t}: Composer names are vendor/package, lower-case letters, digits and [_.-] separators.`);function De(e,t){const n=e.toLowerCase();if(rt(n)||zi(n))return n;throw yr(e,t)}function Dn(e,t){const n=typeof e=="string"?e.toLowerCase():"";if(zi(n))return n;throw yr(String(e),t)}function sn(e,t){return M(e,"vendor",Dn(t,"a vendor path"))}function sf(e){if(Vi(e))throw yr(e,"a repository URL");return e.split("/").map(encodeURIComponent).join("/")}function of(e){const n=(Array.isArray(e.repositories)?e.repositories:Object.entries(e.repositories??{}).map(([r,s])=>s===!1?{type:`${r}: false`}:s)).map(r=>r).filter(r=>!(r?.type==="composer"&&typeof r.url=="string"&&/^https:\/\/(repo\.)?packagist\.org\/?$/.test(r.url))).map(r=>typeof r?.type=="string"?r.type:"unknown");if(n.length)return`composer.json declares repositories of type ${[...new Set(n)].join(", ")}, which the PHP runtime does not support (it installs from Packagist, or the host's php.composer.repositoryUrl, only).`}function fs(e){const t=[];for(const n of e){const r=/^([^:=\s]+)[:=](.+)$/.exec(n);r?t.push({name:De(r[1],"composer require"),constraint:r[2]}):!n.includes("/")&&t.length&&t[t.length-1].constraint===void 0?t[t.length-1].constraint=n:t.push({name:De(n,"composer require")})}return t}function af(e,t){const n=new Map;for(const i of t.values())for(const o of[...Object.keys(i.replace??{}),...Object.keys(i.provide??{})])n.set(o.toLowerCase(),i.name);const r=new Set,s=Object.keys(e.require??{}).map(i=>i.toLowerCase());for(;s.length;){const i=s.shift(),o=t.get(i)??t.get(n.get(i)??"");!o||r.has(o.name)||(r.add(o.name),s.push(...Object.keys(o.require??{}).map(c=>c.toLowerCase())))}return r}function cf(e,t){return`${JSON.stringify({_readme:["This file locks the dependencies of your project to a known state","Written by the BuilderForce WebContainers PHP runtime"],...e,aliases:[],"minimum-stability":t.minimumStability,"stability-flags":{},"prefer-stable":t.preferStable,"prefer-lowest":!1,platform:{},"platform-dev":{},"plugin-api-version":"2.6.0"},null,4)}
`}class be extends Error{}const Ln=e=>Me(e.version_normalized??e.version),ps=e=>Object.entries(e.require??{}).map(([t,n])=>({name:De(t,`${e.name}'s require`),constraint:n,from:e.name})),hs=e=>[...Object.keys(e.replace??{}),...Object.keys(e.provide??{})].map(t=>t.toLowerCase());function $s(e,t,n){return Ki(e,t,n)[0]}function Ki(e,t,n,r){const s=t.reduce((a,l)=>l.stability&&cs({stability:a},l.stability)?l.stability:a,n.minimumStability),i=e.map(a=>({pkg:a,version:Ln(a)})).filter(a=>!!a.version&&cs(a.version,s)&&t.every(l=>l.test(a.version))).sort((a,l)=>$e(l.version,a.version)),o=n.preferStable?[...i.filter(a=>a.version.stability==="stable"),...i.filter(a=>a.version.stability!=="stable")]:i,c=r===void 0?-1:o.findIndex(a=>a.pkg.version===r);return c>0&&o.unshift(...o.splice(c,1)),o.map(a=>a.pkg)}function ms(e,t){return t.map(n=>{const r=mr(n.constraint);if(!r)throw new be(`Cannot read the version constraint "${n.constraint}" on ${e} (required by ${n.from}).`);return r})}async function lf(e,t,n,r={}){const s=new Set(hs(r)),i={steps:n.maxSteps??2e4};let o="",c=-1;const a=($,h)=>{$>=c&&(o=h,c=$)},l=new Map,d=async $=>(l.has($)||l.set($,await t.versions($)),l.get($)),u=$=>{const h=[{from:"root",conflict:r.conflict},...[...$.values()].map(g=>({from:g.name,conflict:g.conflict}))];for(const{from:g,conflict:m}of h)for(const[w,y]of Object.entries(m??{})){const E=w.toLowerCase(),A=mr(y),P=$.get(E),k=P&&Ln(P);if(k&&A?.test(k))return`${g} conflicts with ${P.name} ${y}`;for(const S of $.values()){const O={...S.provide,...S.replace},q=Object.entries(O).find(([C])=>C.toLowerCase()===E)?.[1];if(q===void 0)continue;const _=Me(q==="self.version"?S.version_normalized??S.version:q.replace(/^[=\s]+/,""));if(_&&A?.test(_))return`${g} conflicts with ${E} ${y} (${S.name} ${q==="self.version"?"replaces/provides it":`provides ${q}`})`}}},f=async $=>{if(--i.steps<0)throw new be("Dependency resolution took too long; pin the conflicting packages in composer.json.");const h=new Map;for(const P of[...e,...[...$.values()].flatMap(ps)])rt(P.name)||h.set(P.name,[...h.get(P.name)??[],P]);const g=new Set([...s,...[...$.values()].flatMap(hs)]);for(const[P,k]of $){const S=h.get(P)??[],O=Ln(k),q=ms(P,S),_=S.find((C,T)=>!q[T].test(O));if(_){a($.size,`${P} ${k.version} was chosen, but ${_.from} requires ${P} ${_.constraint}.`);return}}const m=u($);if(m){a($.size,`${m}.`);return}const w=[...h.keys()].filter(P=>!$.has(P)&&!g.has(P));let y;for(const P of w)if(await d(P)){y=P;break}if(y===void 0){if(!w.length)return $;const P=w[0];a($.size,`Package ${P} (required by ${h.get(P).map(k=>k.from).join(", ")}) was not found in the repository, and no chosen package provides or replaces it.`);return}const E=h.get(y),A=Ki(await d(y),ms(y,E),n,n.preferred?.get(y));if(!A.length){a($.size,`No version of ${y} satisfies ${E.map(P=>`${P.constraint} (required by ${P.from})`).join(" and ")} at minimum-stability ${n.minimumStability}.`);return}for(const P of A){const k=n.platform&&Object.entries(P.require??{}).map(([O,q])=>rt(O.toLowerCase())?gr(O,q,n.platform):void 0).find(Boolean);if(k){a($.size,`${P.name} ${P.version} is declined: ${k}`);continue}try{ps(P)}catch(O){if(!(O instanceof wr))throw O;a($.size,`${P.name} ${P.version} is skipped: ${O.message}`);continue}const S=await f(new Map([...$,[y,P]]));if(S)return S}},p=await f(new Map);if(!p)throw new be(o||"No installable set of packages satisfies composer.json.");return{packages:p}}function df(e,t){return[...Object.entries(e.require??{}),...t?[]:Object.entries(e["require-dev"]??{})].map(([r,s])=>({name:r.toLowerCase(),constraint:s,from:"root"}))}class Pe extends Error{}const uf=["pre-install-cmd","post-install-cmd","pre-update-cmd","post-update-cmd","post-autoload-dump","post-root-package-install","post-create-project-cmd"],ft=(e,t)=>{try{return JSON.parse(e)}catch(n){throw new Pe(`${t} does not contain valid JSON: ${n instanceof Error?n.message:String(n)}`)}};function on(e,t,n,r){return[...Object.entries({...e.require,...n?e["require-dev"]:{}}).map(([o,c])=>({name:o,constraint:c,from:"your project"})),...t.flatMap(o=>Object.entries(o.require??{}).map(([c,a])=>({name:c,constraint:a,from:o.name})))].flatMap(({name:o,constraint:c,from:a})=>{const l=rt(o.toLowerCase())?gr(o,c,r):void 0;return l?[`${a} requires ${o} ${c}: ${l}`]:[]})}async function ff(e,t){const{files:n,projectDir:r}=t,s=M(r,"composer.json"),i=M(r,"composer.lock"),o=M(r,"vendor/composer/installed.json"),c=n.read(s),a=n.read(i),l=!e.noDev;try{if(c===void 0&&e.command!=="require")throw new Pe(`Composer could not find a composer.json file in ${r}`);const d=ft(c??"{}",s),u=of(d);if(u)throw new Pe(u);for(const _ of["require","require-dev","replace","provide","conflict"])for(const C of Object.keys(d[_]??{}))De(C,`composer.json ${_}`);const p=(()=>{const _=n.read(o);if(_===void 0)return{packages:[],devNames:[]};const C=ft(_,o);for(const T of C.packages??[])Dn(T.name,o);return{packages:C.packages??[],devNames:C["dev-package-names"]??[]}})();if(e.command==="dump-autoload"){const{packages:_,devNames:C}=p,T=new Set(C);return os(n,r,d,l?_:_.filter(I=>!T.has(I.name)),{dev:l,devPackages:l?T:new Set}),t.out(`Generating autoload files
Generated autoload files
`),0}const $={minimumStability:Hi(d["minimum-stability"]),preferStable:!!d["prefer-stable"]};if(e.command==="require"){const _=e.dev?"require-dev":"require";for(const{name:C,constraint:T}of fs(e.packages)){let I=T;if(!I){const b=await t.source.versions(C),R=b?.filter(Q=>e.ignorePlatformReqs||!on({},[Q],!1,t.platform).length),x=R&&$s(R,[],$),B=!x&&b&&$s(b,[],$);if(B)throw new be(`${B.name} ${B.version} is declined: ${on({},[B],!1,t.platform).join("; ")}`);const D=x&&Me(x.version_normalized??x.version);if(!D||D.branch)throw new be(`Could not find a stable version of package ${C}.`);I=`^${D.parts[0]}.${D.parts[1]}`}d[_]={...d[_],[C]:I},t.err(`./composer.json has been updated (${C}: ${I})
`)}}const h=`${JSON.stringify(d,null,4)}
`;let g=e.command==="install"&&a!==void 0?ft(a,i):void 0,m=!1;if(g){t.err("Installing dependencies from lock file"+(l?" (including require-dev)":"")+`
`);for(const _ of[...g.packages??[],...g["packages-dev"]??[]])Dn(_.name,i);g["content-hash"]&&g["content-hash"]!==await t.contentHash(c??h)&&t.err("Warning: The lock file is not up to date with the latest changes in composer.json. Run `composer update`.\n")}else{t.err(e.command==="install"?`No composer.lock file present. Updating dependencies to latest instead of installing from lock file.
`:`Updating dependencies
`);const _=e.command==="require"?fs(e.packages).map(x=>x.name):e.packages.map(x=>De(x,"composer update")),C=_.length&&a!==void 0?ft(a,i):void 0,T=new Map([...C?.packages??[],...C?.["packages-dev"]??[]].filter(x=>!_.includes(x.name)).map(x=>[x.name,x.version])),I=await lf(df(d,!1),t.source,{...$,preferred:T,platform:e.ignorePlatformReqs?void 0:t.platform},d);for(const x of I.packages.values())t.err(`  - Locking ${x.name} (${x.version})
`);const b=af(d,I.packages),R=[...I.packages.values()].sort((x,B)=>x.name.localeCompare(B.name));g={"content-hash":await t.contentHash(h),packages:R.filter(x=>b.has(x.name)),"packages-dev":R.filter(x=>!b.has(x.name))},m=!0}const w=[...g.packages??[],...l?g["packages-dev"]??[]:[]],y=new Set(l?(g["packages-dev"]??[]).map(_=>_.name):[]),E=e.ignorePlatformReqs?[]:on(d,w,l,t.platform);if(E.length)throw new Pe(`Your requirements could not be resolved to an installable set of packages.
${E.map(_=>`  - Declined: ${_}`).join(`
`)}`);e.command==="require"&&n.write(s,h),m&&(n.write(i,cf(g,$)),t.err(`Writing lock file
`));const A=new Map(p.packages.map(_=>[_.name,_])),P=(_,C)=>!!_&&_.version===C.version&&(_.dist?.reference??null)===(C.dist?.reference??null)&&n.isDir(sn(r,C.name)),k=w.filter(_=>!P(A.get(_.name),_)),S=[...A.keys()].filter(_=>!w.some(C=>C.name===_));t.err(`Package operations: ${k.length} install${k.length===1?"":"s"}, 0 updates, ${S.length} removal${S.length===1?"":"s"}
`);const O=[];for(const _ of k){t.err(`  - Downloading ${_.name} (${_.version})
`);const C=await t.source.files(_);for(const T of C.keys())if(T.split("/").some(I=>I===".."||I==="."||I===""))throw new Pe(`${_.name} ${_.version} holds a file outside its directory ("${T}").`);O.push([_,C])}for(const _ of S)n.remove(sn(r,_)),t.err(`  - Removing ${_}
`);for(const[_,C]of O){const T=sn(r,_.name);t.err(`  - Installing ${_.name} (${_.version})
`),n.remove(T);for(const[I,b]of C)n.write(M(T,I),b);_.type==="composer-plugin"&&t.err(`    ${_.name} is a Composer plugin; plugins do not run in the PHP runtime.
`)}!k.length&&!S.length&&t.err(`Nothing to install, update or remove
`),t.err(`Generating autoload files
`),os(n,r,d,w,{dev:l,devPackages:y});const q=uf.filter(_=>d.scripts?.[_]!==void 0);return q.length&&t.err(`Composer scripts do not run in the PHP runtime (${q.join(", ")}); run their commands yourself if needed.
`),0}catch(d){(e.command==="require"||e.command==="update")&&(c===void 0?n.remove(s):n.read(s)!==c&&n.write(s,c),a===void 0?n.remove(i):n.read(i)!==a&&n.write(i,a));const u=d instanceof be||d instanceof Pe||d instanceof wr,f=d instanceof be?`Your requirements could not be resolved to an installable set of packages.
  `:"";return t.err(`${f}${d instanceof Error?d.message:String(d)}
`),u?2:1}}const pf="https://packagist.org/packages/{name}.json",hf="https://cdn.jsdelivr.net/gh/",$f="https://data.jsdelivr.com/v1/packages/gh/";function mf(e){const t=[];let n={};for(const r of e){const s={...n};for(const[i,o]of Object.entries(r))o==="__unset"?delete s[i]:s[i]=o;t.push(s),n=s}return t}function gf(e,t){const n=t;if(n.package?.versions)return Object.values(n.package.versions).map(s=>({...s,name:e}));const r=n.packages?.[e];if(Array.isArray(r))return(n.minified?mf(r):r).map(s=>({...s,name:e}));if(r)return Object.values(r).map(s=>({...s,name:e}))}function gs(e){const t=e&&/^https:\/\/(?:api\.)?github\.com\/(?:repos\/)?([^/]+)\/([^/]+?)(?:\.git)?(?:\/|$)/.exec(e);return t?{owner:t[1],repo:t[2]}:void 0}const xe={maxEntries:5e4,maxTotalBytes:256*1024*1024,maxEntryBytes:64*1024*1024},Mn=128*1024*1024;class oe extends Error{}function wf(e){const t=new Zs;try{Va(t,e,"/",xe)}catch(o){throw o instanceof yt?new oe(o.message):o}const n=t.list(),r=new Set(n.map(o=>o.split("/")[1])),s=r.size===1&&n.every(o=>o.split("/").length>2)?`/${[...r][0]}/`:"/",i=new Map;for(const o of n){const c=t.readFile(o);i.set(o.slice(s.length),typeof c=="string"?new TextEncoder().encode(c):c??new Uint8Array)}return i}async function qn(e,t){const n=await e(t);if(!n.ok)throw new Error(`GET ${t}: ${n.status} ${n.statusText}`);return n}async function Nt(e,t,n){const r=Number(e.headers.get("content-length"));if(r>t)throw new oe(`${n} is ${r} bytes, over the ${t}-byte limit.`);if(!e.body)return new Uint8Array(await e.arrayBuffer());const s=e.body.getReader(),i=[];let o=0;for(;;){const{value:l,done:d}=await s.read();if(d)break;if(o+=l.byteLength,o>t)throw await s.cancel(),new oe(`${n} exceeds the ${t}-byte limit.`);i.push(l)}const c=new Uint8Array(o);let a=0;for(const l of i)c.set(l,a),a+=l.byteLength;return c}async function yf(e,t,n){if(!t)return;const s=[...new Uint8Array(await crypto.subtle.digest("SHA-1",e))].map(i=>i.toString(16).padStart(2,"0")).join("");if(s!==t.toLowerCase())throw new oe(`${n}: checksum mismatch (sha1 ${s}, metadata says ${t}).`)}function bf(e,t){let n;try{n=new URL(e)}catch{throw new oe(`${t}: dist URL "${e}" is not an absolute URL.`)}const r=n.hostname==="localhost"||n.hostname==="[::1]"||/^127\./.test(n.hostname);if(n.protocol!=="https:"&&!(n.protocol==="http:"&&r))throw new oe(`${t}: dist URL "${e}" is not https.`)}const vf=/^[A-Za-z0-9._-]+$/;async function _f(e,t,n,r){if(![t,n,r].every(a=>vf.test(a)))throw new oe(`Refusing GitHub source ${t}/${n}@${r}: not a plain repository and commit.`);const i=(JSON.parse(new TextDecoder().decode(await Nt(await qn(e,`${$f}${t}/${n}@${r}?structure=flat`),Mn,"The jsDelivr listing"))).files??[]).map(a=>a.name);if(i.length>xe.maxEntries)throw new oe(`${t}/${n} has ${i.length} files, over the ${xe.maxEntries}-entry limit.`);for(const a of i)if(!a.startsWith("/")||a.split("/").some(l=>l===".."||l==="."))throw new oe(`Refusing file "${a}" in ${t}/${n}.`);const o=new Map;let c=0;for(let a=0;a<i.length;a+=8)await Promise.all(i.slice(a,a+8).map(async l=>{const d=await Nt(await qn(e,`${hf}${t}/${n}@${r}${l.split("/").map(encodeURIComponent).join("/")}`),xe.maxEntryBytes,l);if(c+=d.byteLength,c>xe.maxTotalBytes)throw new oe(`${t}/${n} exceeds the ${xe.maxTotalBytes}-byte limit.`);o.set(l.slice(1),d)}));return o}function kf(e={}){const t=e.fetch??((s,i)=>fetch(s,i)),n=e.repositoryUrl??pf,r=new Map;return{versions(s){let i;try{i=De(s,"a package request")}catch(c){return Promise.reject(c)}let o=r.get(i);return o||(o=(async()=>{const c=await t(n.replace("{name}",sf(i)));if(c.status!==404){if(!c.ok)throw new Error(`Package metadata for ${i}: ${c.status} ${c.statusText}`);return gf(i,JSON.parse(new TextDecoder().decode(await Nt(c,Mn,`Package metadata for ${i}`))))}})(),r.set(i,o)),o},async files(s){const i=s.dist,o=gs(i?.url)??gs(s.source?.url??void 0),c=i?.reference??s.source?.reference,a=`${s.name} ${s.version}`;if(i?.url&&(i.type??"zip")==="zip"){bf(i.url,a);const l=e.distProxy?`${e.distProxy}${encodeURIComponent(i.url)}`:i.url;let d;try{d=await qn(t,l)}catch(u){if(!o||!c||e.distProxy)throw u}if(d){const u=await Nt(d,Mn,a);return await yf(u,i.shasum,a),wf(u)}}if(o&&c)return _f(t,o.owner,o.repo,c);throw new Error(`${a} has no zip dist or GitHub source the PHP runtime can fetch.`)}}}const Qi=e=>e instanceof ArrayBuffer?new Uint8Array(e):new Uint8Array(e.buffer,e.byteOffset,e.byteLength);function Ef(e){const t=e.getReader();return new ReadableStream({async pull(n){const{value:r,done:s}=await t.read();if(s)return n.close();const i=Qi(r);i.byteLength&&n.enqueue(i.slice())},cancel:n=>t.cancel(n)})}async function Yi(e,t){const n=e.getReader();for(;;){const{value:r,done:s}=await n.read();if(s)return;const i=Qi(r);i.byteLength&&t(i.slice())}}async function Ji(e,t){const n=new TextDecoder;await Yi(e,s=>{const i=n.decode(s,{stream:!0});i&&t(i)});const r=n.decode();r&&t(r)}const pt="/bfwc/php-server-front.php",Zi="x-bfwc-router-declined";function Sf(e){return["<?php",...Object.entries(e).map(([n,r])=>`ini_set(${Cn(n)}, ${Cn(r)});`),"if (($_SERVER['HTTPS'] ?? '') === 'off') unset($_SERVER['HTTPS']);","if ((require $_SERVER['SCRIPT_FILENAME']) === false && !headers_sent()) header('X-Bfwc-Router-Declined: 1');",""].join(`
`)}const Tf=e=>/\.[^/]+$/.test(e);function Pf(e,t,n){const r=j(e),s=a=>a==="/"?t:M(t,a),i=(a,l,d)=>a.endsWith(".php")?{kind:"script",file:a,scriptName:l,pathInfo:d}:{kind:"file",file:a},o=a=>["index.php","index.html"].map(l=>({url:M(a,l),file:M(s(a),l)})).find(({file:l})=>n.isFile(l));if(n.isFile(s(r)))return i(s(r),r);if(n.isDir(s(r))){const a=o(r);if(a)return i(a.file,a.url)}const c=r.split("/").filter(Boolean);for(let a=c.length-1;a>0;a--){const l=`/${c.slice(0,a).join("/")}`;if(l.endsWith(".php")&&n.isFile(s(l)))return i(s(l),l,`/${c.slice(a).join("/")}`)}if(Tf(r))return{kind:"missing"};for(let a=c.length;a>=0;a--){const l=`/${c.slice(0,a).join("/")}`;if(!n.isDir(s(l)))continue;const d=o(l);if(d)return i(d.file,d.url,r===l?void 0:r.slice(l==="/"?0:l.length)||void 0)}return{kind:"missing"}}const ws=e=>({status:404,headers:{"content-type":"text/html; charset=UTF-8"},body:Xn(new TextEncoder().encode(`<!doctype html><html><head><title>404 Not Found</title></head><body><h1>Not Found</h1><p>The requested resource <code>${e.replace(/[<>&"]/g,"")}</code> was not found on this server.</p></body></html>`))});function xf(e){const t={};for(const[n,r]of Object.entries(e)){const s=n.toLowerCase();s===Zi||!r.length||(t[s]=r.length===1?r[0]:[...r])}return t}async function Of(e,t){const{php:n,files:r,docroot:s,router:i}=t;r.mkdirTree(pt.slice(0,pt.lastIndexOf("/"))),r.write(pt,Sf(e.ini)),n.chdir(s);const o=e.host.replace(/^\[|\]$/g,""),c=`${o.includes(":")?`[${o}]`:o}:${e.port}`,a=async(u,f)=>{const p=u.url.includes("?")?u.url.slice(u.url.indexOf("?")+1):"",$={DOCUMENT_ROOT:s,SCRIPT_FILENAME:f.file,SCRIPT_NAME:f.scriptName,PHP_SELF:f.scriptName+(f.pathInfo??""),SERVER_NAME:o,SERVER_PORT:String(e.port),SERVER_PROTOCOL:"HTTP/1.1",SERVER_SOFTWARE:`PHP ${t.phpVersion} Development Server (php-wasm, BuilderForce WebContainers)`,REMOTE_ADDR:"127.0.0.1",QUERY_STRING:p};return f.pathInfo&&($.PATH_INFO=f.pathInfo),n.runStream({scriptPath:pt,relativeUri:u.url,method:u.method.toUpperCase(),headers:{host:c,...u.headers},protocol:"http",body:u.body??void 0,env:t.env,$_SERVER:$})},l=async(u,f,p)=>{if(p.kind==="missing")return ws(f);if(p.kind==="file")return{status:200,headers:{"content-type":Qa(Ao(p.file))},body:Xn(r.read(p.file))};const $=await a(u,p);Ji($.stderr,t.log).catch(()=>{});const[h,g]=await Promise.all([$.httpStatusCode,$.headers]);return g[Zi]?.length?($.stdout.cancel(),"declined"):{status:h,headers:xf(g),body:Ef($.stdout)}};return{spec:e,handle:async u=>{const f=u.url.split("?")[0].split("#")[0];let p;try{p=decodeURIComponent(f)||"/"}catch{return vn(400,"Bad Request")}try{let $=i?await l(u,p,{kind:"script",file:i,scriptName:i.startsWith(`${s}/`)?i.slice(s.length):`/${i.split("/").pop()}`}):"declined";return $==="declined"&&($=await l(u,p,Pf(p,s,r)),$==="declined"&&($=ws(p))),t.log(`[${$.status}]: ${u.method.toUpperCase()} ${u.url}
`),$}catch($){const h=$ instanceof Error?$.message:String($);return t.log(`[500]: ${u.method.toUpperCase()} ${u.url} - ${h}
`),vn(500,`PHP failed to handle the request: ${h}`)}}}}const Je=Mt;function Rf(e){const t=r=>cr(e,r).flatMap(s=>Je(e,M(r,s))?t(M(r,s)):[M(r,s)]);return{read:r=>_t(e,r)?new TextDecoder().decode(e.readFile(r)):void 0,write(r,s){e.mkdirTree(ee(r)),e.writeFile(r,s)},isDir:r=>Je(e,r),list:r=>Je(e,r)?t(r):[],remove:r=>It(e,r)}}async function Xi(e,t){const n=await e.php.run({code:t});if(n.exitCode!==0)throw new Error(`PHP failed: ${n.errors||n.text}`);return n.text}const Af=e=>`<?php
$c = json_decode(base64_decode('${mc(new TextEncoder().encode(e))}'), true) ?: [];
$keys = ['name', 'version', 'require', 'require-dev', 'conflict', 'replace', 'provide', 'minimum-stability', 'prefer-stable', 'repositories', 'extra'];
$r = array_intersect_key($c, array_flip($keys));
if (isset($c['config']['platform'])) { $r['config']['platform'] = $c['config']['platform']; }
ksort($r);
echo md5(json_encode($r));`;async function eo(e,t){const[n,r]=JSON.parse(await Xi(e,'<?php echo json_encode([PHP_VERSION, array_map("strtolower", get_loaded_extensions())]);')),s={phpVersion:n,extensions:new Set(r)};return t.platformKnown?.(s),s}async function If(e,t,n){const r=await eo(e,n),s=t.workingDir?G(n.cwd,t.workingDir):n.cwd;return ff(t,{files:Rf(e.module.FS),source:kf({...n.composer,fetch:n.fetch}),platform:r,projectDir:s,contentHash:i=>Xi(e,Af(i)),out:i=>n.io.stdout(i),err:i=>n.io.stderr(i)})}async function Cf(e,t,n){const{php:r,module:s}=e;if(t.kind==="composer")return{kind:"exited",code:await If(e,t,n)};if(t.kind==="serve"){await r.setSapiName("cli-server");const o=(await eo(e,n)).phpVersion,c=t.server.docroot?G(n.cwd,t.server.docroot):n.cwd;if(!Je(s.FS,c))return n.io.stderr(`Directory ${t.server.docroot} does not exist.
`),{kind:"exited",code:1};const a=t.server.routerIfPresent?G(n.cwd,t.server.routerIfPresent):void 0,l=t.server.router?G(n.cwd,t.server.router):a&&_t(s.FS,a)?a:void 0;if(l&&!_t(s.FS,l))return n.io.stderr(`Could not open input file: ${t.server.router}
`),{kind:"exited",code:1};const d=await Of(t.server,{php:r,files:{isFile:u=>_t(s.FS,u),isDir:u=>Je(s.FS,u),read:u=>s.FS.readFile(u),write:(u,f)=>s.FS.writeFile(u,f),mkdirTree:u=>s.FS.mkdirTree(u)},docroot:c,router:l,env:{...n.env},log:u=>n.io.stderr(u),phpVersion:o});return{kind:"serving",server:{port:d.spec.port,handle:d.handle,close:async()=>{}},banner:`[${new Date().toUTCString()}] PHP ${o} Development Server (http://${t.server.host}:${t.server.port}) started (request-driven)
`}}const i=await r.cli(["php",...t.argv],{env:{...n.env}});return await Promise.all([Yi(i.stdout,o=>n.io.stdout(o)),Ji(i.stderr,o=>n.io.stderr(o))]),{kind:"exited",code:await i.exitCode}}const Nf=String.raw`<?php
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
`,Df=String.raw`<?php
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
`,Lf=String.raw`<?php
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
`,Mf=String.raw`<?php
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
`,qf=String.raw`<?php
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
`,jf=String.raw`<?php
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
`,Uf=String.raw`<?php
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
`,Ff=String.raw`<?php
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
`,Ze="/bfwc",an="/internal/shared/auto_prepend_file.php",Bf=`<?php
spl_autoload_register(static function (string $class): void {
    // Class names are case-insensitive: keys are lower-case, and so is the lookup (PDOPgsql finds pdopgsql).
    static $files = ['bfwc\\pgsql\\wire' => 'wire.php', 'bfwc\\pgsql\\exception' => 'wire.php', 'bfwc\\pgsql\\pdo' => 'pdo.php', 'bfwc\\pgsql\\statement' => 'statement.php', 'bfwc\\pgsql\\rewriter' => 'rewriter.php', 'pdo\\pgsql' => 'pdo-pgsql.php', 'bfwc\\pgsql\\pg' => 'pg.php', 'pgsql\\connection' => 'pg.php', 'pgsql\\result' => 'pg.php'];
    $file = $files[strtolower($class)] ?? null;
    if ($file !== null) {
        require_once '${Ze}/pgsql/' . $file;
    }
});
require_once '${Ze}/pgsql/includes.php';
if (!function_exists('pg_connect')) {
    require_once '${Ze}/pgsql/functions.php';
}
\\Bfwc\\Pgsql\\Includes::register();
if (\\Bfwc\\Pgsql\\Includes::rewritesPrimary()) {
    require \\Bfwc\\Pgsql\\Includes::$primary;
    exit;
}
`,Gf={"prepend.php":Bf,"pgsql/wire.php":Ff,"pgsql/pdo.php":Lf,"pgsql/statement.php":Uf,"pgsql/includes.php":Nf,"pgsql/rewriter.php":jf,"pgsql/functions.php":Mf,"pgsql/pg.php":qf,"pgsql/pdo-pgsql.php":Df};function Wf(e){for(const[r,s]of Object.entries(Gf)){const i=`${Ze}/${r}`;e.mkdirTree(i.slice(0,i.lastIndexOf("/"))),e.writeFile(i,s)}const t=`
require_once '${Ze}/prepend.php';
`,n=ot(e,an)?new TextDecoder().decode(e.readFile(an)):`<?php
`;n.includes(t)||e.writeFile(an,`${n.replace(/\?>\s*$/,"")}${t}`)}const Hf=e=>/^127\./.test(e)||e==="0.0.0.0"||e==="::1"||e==="localhost",zf=/^bfwc-tcp:\/\/\[?([^\]]*)\]?:(\d+)$/,cn=0,ln=1,ys=2,Ge=3;function Vf(e){return class{url;CONNECTING=cn;OPEN=ln;CLOSING=ys;CLOSED=Ge;readyState=cn;binaryType="arraybuffer";onopen=null;onmessage=null;onclose=null;onerror=null;listeners=new Map;channel;constructor(n){this.url=n;const r=zf.exec(n),s=r?.[1]??"",i=Number(r?.[2]);if(!r||!Hf(s)){queueMicrotask(()=>this.fail());return}e(i).then(o=>{if(!o)return this.fail();if(this.readyState!==cn)return o.close();this.channel=o,this.readyState=ln,o.onData(c=>this.emit("message",c)),o.onClose(()=>this.ended()),this.emit("open")},()=>this.fail())}send(n){if(this.readyState!==ln||!this.channel)return;const r=n instanceof ArrayBuffer?new Uint8Array(n):new Uint8Array(n.buffer,n.byteOffset,n.byteLength);this.channel.send(r.slice())}setSocketOpt(){}close(){this.readyState===ys||this.readyState===Ge||(this.channel?.close(),this.ended())}on(n,r){return this.add(n,r,!1,!1)}once(n,r){return this.add(n,r,!0,!1)}addEventListener(n,r){this.add(n,r,!1,!0)}removeListener(n,r){return this.listeners.set(n,(this.listeners.get(n)??[]).filter(s=>s.listener!==r)),this}off(n,r){return this.removeListener(n,r)}removeEventListener(n,r){this.removeListener(n,r)}add(n,r,s,i){return this.listeners.set(n,[...this.listeners.get(n)??[],{listener:r,once:s,dom:i}]),this}emit(n,r){const s=this.listeners.get(n)??[];this.listeners.set(n,s.filter(a=>!a.once));const i=r?r.slice().buffer:void 0,o={type:n,target:this,data:i};for(const{listener:a,dom:l}of s)l?a(o):r?a(r,!0):a();const c={open:this.onopen,message:this.onmessage,close:this.onclose,error:this.onerror}[n];c?.(o)}ended(){this.readyState!==Ge&&(this.readyState=Ge,this.channel=void 0,queueMicrotask(()=>this.emit("close")))}fail(){this.readyState!==Ge&&(this.emit("error"),this.ended())}}}function Kf(e,t){const n=e.websocket??={};n.url=(s,i,o)=>`bfwc-tcp://${i.includes(":")?`[${i}]`:i}:${o}`,n.subprotocol="binary";const r=Vf(t);n.decorator=()=>r}const Qf=(e,t)=>`[${new Date().toUTCString()}] Failed to listen on ${e}:${t} (reason: Address already in use)
`;function l$(e){const t=e.dial?void 0:pr(e.post),n=e.dial??(s=>t.dial(s));let r="localhost";return ur(e.post,s=>{async function i(c,a){const l=await e.loadPhp({baseUrl:c.php?.baseUrl,phpVersion:Ct(c.php?.phpVersion)});Kf(l.module,n),Wf(l.module.FS),lr(a,l.module.FS);const d=Wi(l.module.FS,u=>{s.exited||e.post({type:"fs",ops:u})});return s.mounted({apply:u=>d.quietly(()=>dr(l.module.FS,u)),flush:()=>d.flush()}),l.php.chdir(W(c.cwd)),l}async function o(c,a,l,d){const u=await i(c,l);return d.exited?{kind:"exited",code:0}:Cf(u,a,{cwd:W(c.cwd),env:c.env,io:d.io,composer:c.php?.composer,fetch:e.fetch,platformKnown:f=>e.post({type:"php-platform",phpVersion:f.phpVersion,extensions:[...f.extensions]})})}return{addressInUse:c=>Qf(r,c),plan(c,a){const l=Ds(c.command,c.args,Ls(c.env,c.cwd,a));if(!l.ok)return{ok:!1,message:`${c.command}: ${l.reason}
`,code:1};try{Ct(c.php?.phpVersion)}catch(u){return{ok:!1,message:`${u.message}
`,code:1}}const d=Io(l.invocation,W);return d.kind==="serve"&&(r=d.server.host),{ok:!0,port:d.kind==="serve"?d.server.port:void 0,run:u=>o(c,d,u,s)}},receive:c=>!!t?.receive(c)}})}const Yf=["core","date","libxml","openssl","pcre","sqlite3","zlib","bcmath","calendar","ctype","curl","dom","hash","fileinfo","filter","gd","json","iconv","spl","session","mbstring","standard","mysqlnd","exif","mysqli","pdo","pdo_mysql","pdo_sqlite","phar","random","reflection","simplexml","soap","tokenizer","xml","xmlreader","xmlwriter","zip","zend opcache"];function to(e={}){return e.platform?.current()??{phpVersion:Gi[Ct(e.php?.phpVersion)],extensions:new Set(Yf)}}function Jf(e,t,n=to()){if(e.type!=="application")return{ok:!1,reason:`The php runtime runs application services; "${e.id}" is a ${e.type} service.`};if(ce(e).kind==="query")return{ok:!1,reason:`"query" readiness is for databases; service "${e.id}" runs on php.`};const r=e.command;if(!r||!$n(r))return{ok:!1,reason:`Service "${e.id}": "${r??""}" is not a PHP command (php, composer).`};const s=Ds(r,e.args??[],Ls(e.env,e.root??"/",t));if(!s.ok)return{ok:!1,reason:`Service "${e.id}": ${s.reason}`};const i=t?.readText(M(e.root??"/","composer.json"));if(i!==void 0){let o;try{o=JSON.parse(i)}catch(a){return{ok:!1,reason:`Service "${e.id}": composer.json is not valid JSON (${a instanceof Error?a.message:String(a)}).`}}const c=Object.entries(o.require??{}).flatMap(([a,l])=>{if(!a.startsWith("ext-")&&!a.startsWith("php"))return[];const d=gr(a,l,n);return d?[d]:[]});if(c.length)return{ok:!1,reason:`Service "${e.id}" needs what the php-wasm image lacks: ${c.join(" ")}`}}return{ok:!0}}function d$(e,t={}){const{start:n}=Lt(e,t);return{id:"php",accepts:r=>{try{return Jf(r,t.fs,to(t))}catch(s){return{ok:!1,reason:`Service "${r.id}": ${s instanceof Error?s.message:String(s)}`}}},start:n}}const ve={format:2,targetFramework:"net10.0",hostAssembly:"Bfwc.DotnetHost",npmPackage:"@seanhogg/builderforce-webcontainers-dotnet",packages:{npgsql:{name:"Npgsql",version:"9.0.3",repository:"https://github.com/npgsql/npgsql.git",tag:"v9.0.3",commit:"97dc1739c6cf5890acf450f20f04e64c14c7ffd5"}}},br=`install ${ve.npmPackage} at the same version as @seanhogg/builderforce-webcontainers and serve its directory (or build it from source with scripts/build-dotnet-runtime.mjs)`,jn=e=>e.replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,"&"),bs=e=>e===" "||e==="	"||e===`
`||e==="\r",Un=e=>/[\w:.-]/.test(e);function Zf(e){const t={};let n=0;for(;n<e.length;){for(;n<e.length&&!Un(e[n]);)n++;const r=n;for(;n<e.length&&Un(e[n]);)n++;const s=e.slice(r,n);for(;n<e.length&&bs(e[n]);)n++;if(!s||e[n]!=="=")continue;for(n++;n<e.length&&bs(e[n]);)n++;const i=e[n];if(i!=='"'&&i!=="'")continue;const o=e.indexOf(i,n+1);if(o<0)break;t[s.toLowerCase()]=jn(e.slice(n+1,o)),n=o+1}return t}function Xf(e,t){let n;for(let r=t;r<e.length;r++){const s=e[r];if(n)s===n&&(n=void 0);else if(s==='"'||s==="'")n=s;else if(s===">")return r}return-1}function ep(e){const t={name:"#document",attrs:{},children:[],text:""},n=[t];let r=0;for(;r<e.length;){const s=e.indexOf("<",r),i=n[n.length-1];if(s<0){i.text+=jn(e.slice(r));break}if(i.text+=jn(e.slice(r,s)),e.startsWith("<!--",s)){const o=e.indexOf("-->",s+4);r=o<0?e.length:o+3}else if(e.startsWith("<![CDATA[",s)){const o=e.indexOf("]]>",s+9);i.text+=e.slice(s+9,o<0?e.length:o),r=o<0?e.length:o+3}else if(e.startsWith("<?",s)||e.startsWith("<!",s)){const o=e.indexOf(">",s+2);r=o<0?e.length:o+1}else if(e.startsWith("</",s)){const o=e.indexOf(">",s+2),c=e.slice(s+2,o<0?e.length:o).trim().toLowerCase();for(let a=n.length-1;a>0;a--)if(n[a].name.toLowerCase()===c){n.length=a;break}r=o<0?e.length:o+1}else{const o=Xf(e,s+1);if(o<0)break;let c=e.slice(s+1,o);const a=c.endsWith("/");a&&(c=c.slice(0,-1));let l=0;for(;l<c.length&&Un(c[l]);)l++;const d={name:c.slice(0,l),attrs:Zf(c.slice(l)),children:[],text:""};i.children.push(d),!a&&d.name&&n.push(d),r=o+1}}return t}const me=(e,t)=>e.name.toLowerCase()===t.toLowerCase(),Xe=(e,t)=>e.children.filter(n=>me(n,t)),vs=e=>e.text.trim(),no=(e,t)=>e.children.some(n=>t.some(r=>me(n,r))||no(n,t));function St(e,t){return e.replace(/\$\(([\w.]+)\)/g,(n,r)=>t[r.toLowerCase()]??"")}function tp(e,t){const n=St(e,t).trim();return n?n.split(/\s+or\s+/i).some(s=>s.split(/\s+and\s+/i).every(i=>{const o=/^\(?\s*'([^']*)'\s*(==|!=)\s*'([^']*)'\s*\)?$/.exec(i.trim());if(!o)return!1;const c=o[1].toLowerCase()===o[3].toLowerCase();return o[2]==="=="?c:!c})):!0}const ro=e=>e.split("/")[0].trim(),_s=e=>e.split(";").map(t=>t.trim()).filter(Boolean);function Fn(e,t,n){for(const r of e.children)if(me(r,"PropertyGroup")||me(r,"ItemGroup"))t(r.attrs)&&n(r);else if(me(r,"Choose")){const s=Xe(r,"When").find(i=>t(i.attrs))??Xe(r,"Otherwise")[0];s&&Fn(s,t,n)}}function np(e,t,n){const r=Vn(t),s=ep(e).children.find(d=>me(d,"Project"));if(!s)throw new Error(`${r} is not an MSBuild project (no <Project> element).`);const i=s.attrs.sdk??Xe(s,"Sdk")[0]?.attrs.name??Xe(s,"Import").find(d=>d.attrs.sdk)?.attrs.sdk;if(!i)throw new Error(`${r} is not an SDK-style project (no Sdk attribute): the browser runtime builds SDK-style projects only.`);if(Xe(s,"Target").some(d=>no(d,["PropertyGroup","ItemGroup"])))throw new Error(`${r} sets properties or items inside a <Target>: the browser runtime does not run MSBuild targets, so it cannot build this project as MSBuild would.`);const o=ee(t),c={configuration:n,platform:"AnyCPU",os:"Unix",msbuildprojectname:r.replace(/\.\w+proj$/i,""),msbuildprojectdirectory:o},a=d=>d.condition===void 0||tp(d.condition,c);if(Fn(s,a,d=>{if(me(d,"PropertyGroup"))for(const u of d.children)u.name&&a(u.attrs)&&(c[u.name.toLowerCase()]=St(vs(u),c))}),c.targetframework??=(c.targetframeworks??"").split(";")[0]?.trim()??"",(c.enabledefaultcompileitems??"").trim().toLowerCase()==="false")throw new Error(`${r} sets EnableDefaultCompileItems to false: the browser runtime compiles every .cs file under the project (less <Compile Remove>), so it cannot build an explicit source list.`);const l={path:t,dir:o,sdk:ro(i),properties:c,packages:[],projectReferences:[],frameworkReferences:[],usings:[],compileRemove:[],fileBased:!1};return Fn(s,a,d=>{if(me(d,"ItemGroup"))for(const u of d.children){if(!u.name||!a(u.attrs))continue;const f=St(u.attrs.include??u.attrs.update??"",c);switch(u.name.toLowerCase()){case"packagereference":{if(!u.attrs.include)break;const p=Object.fromEntries(u.children.map(g=>[g.name.toLowerCase(),vs(g)])),$=u.attrs.version??p.version,h=(u.attrs.privateassets??p.privateassets??"").toLowerCase()==="all";l.packages.push({name:f,...$?{version:$}:{},privateAssets:h});break}case"projectreference":l.projectReferences.push(f);break;case"frameworkreference":l.frameworkReferences.push(f);break;case"using":u.attrs.remove?l.usings.push({include:u.attrs.remove,static:!1,remove:!0}):f&&l.usings.push({include:f,...u.attrs.alias?{alias:u.attrs.alias}:{},static:(u.attrs.static??"").toLowerCase()==="true",remove:!1});break;case"compile":if(u.attrs.remove&&l.compileRemove.push(..._s(St(u.attrs.remove,c))),u.attrs.include){const p=_s(f).filter($=>{const h=G(o,$.replace(/\\/g,"/"));return h!==o&&!h.startsWith(o==="/"?"/":`${o}/`)});if(p.length)throw new Error(`${r} compiles files outside its project (<Compile Include="${p.join(";")}">): the browser runtime builds one project's own sources.`)}break}}}),l}function rp(e,t){const n={outputtype:"Exe",implicitusings:"enable",nullable:"enable",targetframework:"net10.0"},r={path:t,dir:ee(t),sdk:"Microsoft.NET.Sdk",properties:n,packages:[],projectReferences:[],frameworkReferences:[],usings:[],compileRemove:[],fileBased:!0};for(const s of sp(e)){const{kind:i,value:o}=s;if(i==="sdk")r.sdk=ro(o.replace("@","/"));else if(i==="package"){const[c,a]=o.split("@",2);r.packages.push({name:c.trim(),...a?{version:a.trim()}:{},privateAssets:!1})}else if(i==="property"){const[c,a]=o.split("=",2);c&&a!==void 0&&(n[c.trim().toLowerCase()]=a.trim())}else i==="project"&&r.projectReferences.push(o)}return r}function sp(e){const t=[],n=e.split(`
`);for(let r=0;r<n.length;r++){const s=n[r].replace(/\r$/,"").trim();if(r===0&&s.startsWith("#!")||!s||s.startsWith("//"))continue;if(!s.startsWith("#:"))break;const i=/^#:(\w+)\s+(.+?)\s*$/.exec(s);i&&t.push({line:r,kind:i[1],value:i[2]})}return t}function ip(e){const t=e.replace(/\\/g,"/").replace(/^\.\//,"").replace(/[.+^${}()|[\]]/g,"\\$&").replace(/\*\*\//g,"\0").replace(/\*\*/g,"").replace(/\*/g,"[^/]*").replace(/\?/g,"[^/]").replace(/\u0000/g,"(?:.*/)?").replace(/\u0001/g,".*"),n=new RegExp(`^${t}$`,"i");return r=>n.test(r)}const op=new Set(["microsoft.net.sdk","microsoft.net.sdk.web","microsoft.net.sdk.worker"]),ap=/^Microsoft\.Extensions\.(?:Caching\.(?:Abstractions|Memory)|Configuration(?:\.(?:Abstractions|Binder|CommandLine|EnvironmentVariables|FileExtensions|Ini|Json|UserSecrets|Xml))?|DependencyInjection(?:\.Abstractions)?|Diagnostics(?:\.Abstractions|\.HealthChecks(?:\.Abstractions)?)?|Features|FileProviders\.(?:Abstractions|Composite|Embedded|Physical)|FileSystemGlobbing|Hosting(?:\.Abstractions)?|Http|Localization(?:\.Abstractions)?|Logging(?:\.(?:Abstractions|Configuration|Console|Debug|EventSource|TraceSource))?|ObjectPool|Options(?:\.(?:ConfigurationExtensions|DataAnnotations))?|Primitives|WebEncoders)$/i,cp=["System","System.Collections.Generic","System.IO","System.Linq","System.Net.Http","System.Threading","System.Threading.Tasks"],lp=["System.Net.Http.Json","Microsoft.AspNetCore.Builder","Microsoft.AspNetCore.Hosting","Microsoft.AspNetCore.Http","Microsoft.AspNetCore.Routing","Microsoft.Extensions.Configuration","Microsoft.Extensions.DependencyInjection","Microsoft.Extensions.Hosting","Microsoft.Extensions.Logging"],dp=["Microsoft.Extensions.Configuration","Microsoft.Extensions.DependencyInjection","Microsoft.Extensions.Hosting","Microsoft.Extensions.Logging"],dn=e=>(e??"").trim().toLowerCase()==="true",up=e=>["enable","true"].includes((e??"").trim().toLowerCase()),ks=e=>(e??"").split(/[;,]/).map(t=>t.trim()).filter(Boolean);function so(e,t,n,r){const s=n?G(t,n):t;if(/\.csproj$/i.test(s))return e.readText(s)===void 0?{ok:!1,reason:`MSB1009: Project file does not exist. Switch: ${n}`}:{ok:!0,path:s};if(/\.(?:fs|vb)proj$/i.test(s))return{ok:!1,reason:`${Vn(s)}: only C# projects build in the browser runtime.`};if(!e.isDirectory(s))return{ok:!1,reason:`MSB1009: Project file does not exist. Switch: ${n??s}`};const i=s==="/"?"/":`${s}/`,o=e.list().filter(c=>c.startsWith(i)&&!c.slice(i.length).includes("/")&&/\.csproj$/i.test(c));return o.length===1?{ok:!0,path:o[0]}:o.length>1?{ok:!1,reason:"MSB1011: Specify which project or solution file to use because this folder contains more than one project or solution file."}:{ok:!1,reason:r==="run"?`Couldn't find a project to run. Ensure a project exists in ${s}, or pass the path to the project using --project.`:"MSB1003: Specify a project or solution file. The current working directory does not contain a project or solution file."}}function fp(e,t){const n=["NET","NETCOREAPP",`NET${e}_${t}`];for(let r=e;r>=5;r--)n.push(`NET${r}_0_OR_GREATER`);return n.push("NETCOREAPP1_0_OR_GREATER","NETCOREAPP2_0_OR_GREATER","NETCOREAPP3_0_OR_GREATER","NETCOREAPP3_1_OR_GREATER"),n}function pp(e,t){const n=[];up(e.properties.implicitusings)&&(n.push(...cp),t?n.push(...lp):e.sdk.toLowerCase()==="microsoft.net.sdk.worker"&&n.push(...dp));const r=new Set(e.usings.filter(i=>i.remove).map(i=>i.include)),s=n.filter(i=>!r.has(i)).map(i=>`global using global::${i};`);for(const i of e.usings)i.remove||r.has(i.include)||(i.alias?s.push(`global using ${i.alias} = global::${i.include};`):s.push(`global using ${i.static?"static ":""}global::${i.include};`));return s.length?`// <auto-generated/>
${[...new Set(s)].join(`
`)}
`:""}function Bn(e,t,n,r){const s=e.readText(t);if(s===void 0)return{ok:!1,reason:`${t} does not exist.`};let i;try{i=/\.cs$/i.test(t)?rp(s,t):np(s,t,n)}catch(S){return{ok:!1,reason:S.message}}const o=Vn(t);if(!op.has(i.sdk.toLowerCase()))return{ok:!1,reason:`${o}: the ${i.sdk} SDK is not available in the browser runtime (it builds Microsoft.NET.Sdk, .Web and .Worker projects).`};const c=i.properties.targetframework??"",a=/^net(\d+)\.(\d+)$/i.exec(c);if(!a||Number(a[1])<5)return{ok:!1,reason:`${o}: target framework "${c||"(none)"}" is not available in the browser runtime (it runs .NET 5–10 projects as ${ve.targetFramework}).`};if(Number(a[1])>10)return{ok:!1,reason:`${o} targets ${c}; the browser runtime is ${ve.targetFramework}.`};if(i.projectReferences.length)return{ok:!1,reason:`${o}: project references (${i.projectReferences.join(", ")}) are not built in the browser runtime: build one project.`};const l=[],d=[],u=[];let f=!1;for(const S of i.packages){const O=ve.packages[S.name.toLowerCase()];O?(d.push(S.name.toLowerCase()),S.version&&S.version!==O.version&&l.push(`${S.name} ${S.version} resolves to the bundled ${O.version}.`)):ap.test(S.name)?f=!0:S.privateAssets||u.push(S.name)}if(u.length){const S=Object.values(ve.packages).map(O=>`${O.name} ${O.version}`).join(", ");return{ok:!1,reason:`${o} references NuGet packages the browser runtime does not carry: ${u.join(", ")} (bundled: ${S}).`}}const p=i.sdk.toLowerCase(),$=p==="microsoft.net.sdk.web"||i.frameworkReferences.some(S=>S.toLowerCase()==="microsoft.aspnetcore.app"),h=i.properties,g=h.assemblyname||o.replace(/\.(?:csproj|cs)$/i,"");if(!gp(g))return{ok:!1,reason:`${o}: AssemblyName "${g}" is not a valid assembly name (it names a file: no / \\ or :, and not . or ..).`};const m=(h.outputtype||(p==="microsoft.net.sdk"?"Library":"Exe")).toLowerCase(),w=n.toLowerCase()==="release",y=i.dir==="/"?"/":`${i.dir}/`,E=i.compileRemove.map(ip),A=i.fileBased?[t]:e.list().filter(S=>S.startsWith(y)&&/\.cs$/i.test(S)).filter(S=>{const O=S.slice(y.length);return!/^(?:bin|obj)\//i.test(O)&&!E.some(q=>q(O))}).sort();if(!A.length)return{ok:!1,reason:`${o}: no C# sources (.cs files) in ${i.dir}.`};for(const S of mp(e,i.dir))l.push(`${S} is ignored: the browser runtime does not read MSBuild imports.`);const P=[...ks(yp(h.defineconstants)),...w?["RELEASE"]:["DEBUG"],"TRACE",...fp(Number(a[1]),Number(a[2]))],k=i.fileBased?`/tmp/dotnet-run/${g}/${g}.dll`:j(`${r?G(i.dir,r):`${i.dir}/bin/${n}/${c.toLowerCase()}`}/${g}.dll`);return{ok:!0,plan:{projectFile:t,projectDir:i.dir,sdk:i.sdk,web:$,fileBased:i.fileBased,assemblyName:g,outputKind:m==="exe"||m==="winexe"?"exe":"library",outputPath:k,outputInProject:!i.fileBased,sources:A,globalUsings:pp(i,$),nullable:(h.nullable||"disable").toLowerCase(),allowUnsafe:dn(h.allowunsafeblocks),langVersion:h.langversion||hp(Number(a[1])),defines:[...new Set(P)],optimize:h.optimize?dn(h.optimize):w,warningsAsErrors:dn(h.treatwarningsaserrors),noWarn:["1701","1702",...ks(h.nowarn)],referenceGroups:$||f||d.length?["netcore","aspnetcore"]:["netcore"],packages:d,notes:l}}}const hp=e=>String(e+4),$p=["Directory.Build.props","Directory.Build.targets","Directory.Packages.props"];function mp(e,t){const n=[];for(let r=t;;r=ee(r)){for(const s of $p)e.readText(`${r==="/"?"":r}/${s}`)!==void 0&&n.push(`${r==="/"?"":r}/${s}`);if(r==="/")return n}}const gp=e=>!!e.trim()&&!/[/\\:\u0000-\u001f]/.test(e)&&e!=="."&&e!=="..";function wp(e){if(!e.outputInProject)return{ok:!0,paths:[]};const t=`${e.projectDir==="/"?"":j(e.projectDir)}/bin/`,n=j(e.outputPath);return!n.startsWith(t)||n.length<=t.length?{ok:!1,reason:`Refusing to clean ${n}: it is not under ${t}.`}:{ok:!0,paths:[n]}}const yp=e=>(e??"").replace(/\$\(DefineConstants\)/gi,"");function bp(e){return[...e.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(t=>t[1]??t[2]??t[3])}function vp(e,t,n,r){if(n===null)return{ok:!0};const s=M(t,"Properties","launchSettings.json"),i=e(s);if(i===void 0)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: ${s} does not exist.`}:{ok:!0};let o;try{o=JSON.parse(i).profiles??{}}catch(u){return{ok:!1,reason:`A JSON parsing exception occurred in ${s}: ${u.message}`}}const c=n?Object.entries(o).find(([u])=>u===n):Object.entries(o).find(([,u])=>u.commandName==="Project");if(!c)return n?{ok:!1,reason:`The launch profile "${n}" could not be applied: it is not in ${s}.`}:{ok:!0};const[a,l]=c,d={};for(const[u,f]of Object.entries(l.environmentVariables??{}))d[u]=String(f);return l.applicationUrl&&r.ASPNETCORE_URLS===void 0&&d.ASPNETCORE_URLS===void 0&&(d.ASPNETCORE_URLS=l.applicationUrl),{ok:!0,profile:{name:a,env:d,args:l.commandLineArgs?bp(l.commandLineArgs):[]}}}class z extends Error{name="DotnetBundleError"}const _p="/dotnet/refs",Es="bfwc-dotnet-",io=e=>e.endsWith("/")?e:`${e}/`,kp=e=>e instanceof Error?e.message:String(e);async function vr(e){const t=new Uint8Array(await crypto.subtle.digest("SHA-256",e));return Array.from(t,n=>n.toString(16).padStart(2,"0")).join("")}function Ep(e){const t=e.Bfwc?.Host?.Exports;if(!t)throw new z("The .NET runtime bundle has no Bfwc.Host.Exports: it was not built from dotnet-host/.");return t}async function Gn(e,t,n){try{return await e(t,n)}catch(r){throw new z(`The .NET runtime bundle could not be reached (${t}: ${kp(r)}).`)}}async function oo(e,t){const n=`${io(e)}manifest.json`,r=await Gn(t,n);if(!r.ok)throw new z(`The .NET runtime bundle's manifest could not be loaded (${n}: HTTP ${r.status}).`);const s=await r.text();let i;try{i=JSON.parse(s)}catch{throw new z(`The .NET runtime bundle's manifest (${n}) is not JSON.`)}if(i?.format!==ve.format)throw new z(`The .NET runtime bundle at ${e} is format ${String(i?.format)}; this runtime reads format ${ve.format}. To get one this runtime reads, ${br}.`);return{manifest:i,text:s}}async function Sp(e,t=fetch){return(await oo(e,t)).manifest}async function Tp(e,t){const n=globalThis.caches;if(!n)return(i,o)=>Gn(t,i,o);const r=`${Es}${(await vr(new TextEncoder().encode(e))).slice(0,32)}`;let s;try{s=await n.open(r);for(const i of await n.keys())i.startsWith(Es)&&i!==r&&n.delete(i)}catch{s=void 0}return async(i,o)=>{const c=await s?.match(i).catch(()=>{});if(c)return c;const a=await Gn(t,i,o);return a.ok&&s&&await s.put(i,a.clone()).catch(()=>{}),a}}async function Ss(e,t,n,r){const s=n.files?.[r];if(!s)throw new z(`The .NET runtime bundle's manifest has no hash for ${r}: to get a complete one, ${br}.`);const i=await e(new URL(r,t).href);if(!i.ok)throw new z(`${r} of the .NET runtime bundle could not be loaded (HTTP ${i.status}).`);const o=new Uint8Array(await i.arrayBuffer());if(await vr(o)!==s)throw new z(`${r} of the .NET runtime bundle does not match its manifest's hash: refusing it.`);return o}async function Pp(e,t,n){const r=[];for(const s of n){const{offset:i,length:o}=s;if(!(Number.isSafeInteger(i)&&Number.isSafeInteger(o)&&i>=0&&o>=0&&i+o<=t.byteLength)||!/^[\w.-]+\.dll$/i.test(s.name))throw new z(`The "${e}" reference pack's entry ${JSON.stringify(s.name)} is out of bounds or misnamed: refusing it.`);const a=t.subarray(i,i+o);if(await vr(a)!==s.sha256)throw new z(`${e}/${s.name} does not match its manifest's hash: refusing it.`);r.push({name:s.name,bytes:a})}return r}async function u$(e){const t=e.fetch??(($,h)=>fetch($,h)),n=io(e.bundleUrl),{manifest:r,text:s}=await oo(n,t),i=await Tp(s,t);await Ss(i,n,r,r.entry);const o=e.importModule??($=>import($)),{dotnet:c}=await o(new URL(r.entry,n).href);let a=c.withEnvironmentVariables(e.env).withModuleConfig({onExit:$=>e.onExit?.($)});globalThis.caches&&(a=a.withResourceLoader(($,h,g,m)=>$==="dotnetjs"?void 0:i(g,m?{integrity:m}:void 0)));const l=await a.create();l.setModuleImports("bfwc",e.imports);const d=Ep(await l.getAssemblyExports(r.assembly)),u=l.Module.FS,f=new Map;async function p($){const h=f.get($);if(h)return h;const g=r.references[$];if(!g)throw new z(`The .NET runtime bundle has no "${$}" reference assemblies.`);const m=await Pp($,await Ss(i,n,r,g.pack),g.files),w=`${_p}/${$}`;u.mkdirTree(w);const y=new Map;for(const E of m){const A=`${w}/${E.name}`;u.writeFile(A,E.bytes),y.set(`${$}/${E.name}`,A)}return f.set($,y),y}return{exports:d,FS:u,manifest:r,async mountReferences($){const h=new Map;for(const g of new Set($))for(const[m,w]of await p(g))h.set(m,w);return h}}}function xp(e){const t={};for(const[n,r]of Object.entries(JSON.parse(e)))t[n.toLowerCase()]=r.length===1?r[0]:r;return t}function Op(e){let t;const n=new Set,r=new Map,s=new Map;let i=1,o=1;const c=l=>d=>new Promise((u,f)=>{if(!t)return f(new Error("The .NET runtime is not running."));const p=i++;r.set(p,{resolve:u,reject:f}),t.Request(p,l,d.method,d.url,JSON.stringify(d.headers),d.body??new Uint8Array(0))});return{imports:{stdout:l=>e.stdout(l),stderr:l=>e.stderr(l),listen(l){return e.taken.has(l)&&!n.has(l)?!1:(e.taken.add(l),n.add(l),e.post({type:"listen",port:l}),!0)},unlisten(l){n.delete(l)&&(e.taken.delete(l),e.post({type:"unlisten",port:l}))},respondHead(l,d,u){const f=r.get(l);if(!f)return;const p=new ReadableStream({start:$=>{f.body=$},cancel:()=>{r.delete(l),t?.CancelRequest(l)}});f.resolve({status:d,headers:xp(u),body:p})},respondChunk(l,d){r.get(l)?.body?.enqueue(d.slice())},respondEnd(l,d){const u=r.get(l);if(r.delete(l),!!u){if(!u.body)return u.reject(new Error(d??"The response ended before its head."));d?u.body.error(new Error(d)):u.body.close()}},async dial(l){const d=await e.dial(l);if(!d)return-1;const u=o++;return s.set(u,d),d.onData(f=>s.has(u)&&t?.TcpData(u,f)),d.onClose(()=>{s.delete(u)&&t?.TcpClosed(u)}),u},send(l,d){s.get(l)?.send(d.slice())},hangUp(l){const d=s.get(l);s.delete(l),d?.close()}},listening:n,handlerFor:l=>n.has(l)?c(l):void 0,attach(l){t=l},stop(){t?.Stop()},closeAll(){for(const l of r.values())l.body?l.body.error(new Error("The process exited.")):l.reject(new Error("The process exited."));r.clear();for(const l of s.values())l.close();s.clear()}}}const Rp={DOTNET_CLI_TELEMETRY_OPTOUT:"1",DOTNET_NOLOGO:"1",DOTNET_SKIP_FIRST_TIME_EXPERIENCE:"1"},ao=e=>e.outputInProject?W(e.outputPath):e.outputPath;function Ap(e,t){const n=`Microsoft.AspNetCore.App ${t.runtimeVersion} [browser]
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
`}}function un(e,t){const n="configuration"in t?t.configuration:"Debug";if(t.kind==="run"&&t.file)return Bn(e.files,G(e.cwd,t.file),n);const r=so(e.files,e.cwd,t.project,t.kind==="run"?"run":"build");return r.ok?Bn(e.files,r.path,n,t.kind==="build"?t.output:void 0):r}async function Ip(e,t){const{io:n}=t,r=i=>(n.stderr(`${i}
`),{kind:"done",code:1}),s={...Rp,...t.env};switch(e.kind){case"info":return n.stdout(Ap(e.what,await t.manifest())),{kind:"done",code:0};case"exec":return{kind:"runtime",work:{env:s,run:{assembly:W(G(t.cwd,e.assembly)),args:e.appArgs,cwd:W(t.cwd)}}};case"restore":case"clean":{const i=un(t,e);if(!i.ok)return r(i.reason);if(e.kind==="clean"){const o=wp(i.plan);if(!o.ok)return r(o.reason);const c=o.paths.filter(a=>t.files.isFile(a));c.length&&t.sendOps(c.map(a=>({op:"remove",path:a}))),n.stdout(c.length?c.map(a=>`  Deleting file "${a}".
`).join(""):`  Nothing to clean in ${ee(i.plan.outputPath)}.
`)}else{for(const o of i.plan.notes)n.stdout(`  ${o}
`);n.stdout(`  Restore complete: ${i.plan.projectFile} uses ${i.plan.packages.length?"bundled packages only":"no NuGet packages"}.
`)}return{kind:"done",code:0}}case"build":{const i=un(t,e);return i.ok?{kind:"runtime",work:{env:s,build:i.plan}}:r(i.reason)}case"run":{const i=un(t,e);if(!i.ok)return r(i.reason);const o=i.plan;if(o.outputKind!=="exe")return r(`Unable to run your project.
Ensure you have a runnable project type and ensure '${o.projectFile}' supports running: its OutputType is Library.`);const c=o.fileBased?{ok:!0}:vp(l=>t.files.readText(l),o.projectDir,e.launchProfile,s);if(!c.ok)return r(c.reason);const a=o.web?o.projectDir:t.cwd;return{kind:"runtime",work:{env:{...s,...c.profile?.env},build:e.noBuild?void 0:o,run:{assembly:ao(o),args:[...c.profile?.args??[],...e.appArgs],cwd:W(a)}}}}}}function Cp(e,t,n,r=!1){const s=new Set;for(const i of e.referenceGroups)for(const o of n.references[i]?.files??[])s.add(t.get(`${i}/${o.name}`));for(const i of e.packages)for(const o of n.packages[i]?.references??[])t.has(o)&&s.add(t.get(o));return JSON.stringify({projectFile:W(e.projectFile),projectDir:W(e.projectDir),assemblyName:e.assemblyName,outputKind:e.outputKind,outputPath:ao(e),sources:e.sources.map(W),globalUsings:e.globalUsings,references:[...s].filter(Boolean),nullable:e.nullable,allowUnsafe:e.allowUnsafe,langVersion:e.langVersion,fileBased:e.fileBased,defines:e.defines,optimize:e.optimize,warningsAsErrors:e.warningsAsErrors,noWarn:e.noWarn,quiet:r})}async function Np(e,t,n){if(e.build){const r=e.build;for(const c of r.notes)n.stdout(`  ${c}
`);const s=[...r.referenceGroups,...r.packages.flatMap(c=>(t.manifest.packages[c]?.references??[]).map(a=>a.split("/")[0]))],i=await t.mountReferences(s),o=await t.exports.Build(Cp(r,i,t.manifest,!!e.run));if(o!==0)return e.run&&n.stderr(`
The build failed. Fix the build errors and run again.
`),o}return e.run?t.exports.Run(e.run.assembly,e.run.args,e.run.cwd):0}const ht="dotnet";function f$(e={},t=$r){return{foreignCommands:hr(Co,t.foreignCommands),route(n,r,s){if(mn(n))return{kind:ht,command:n,args:r};const i=sr(n,r,s,mn);return i?{kind:ht,...i}:t.route(n,r,s)},startOptions:(n,r)=>n===ht?{dotnet:{...e}}:t.startOptions(n,r),receive:(n,r,s)=>n!==ht&&t.receive(n,r,s),exited:n=>t.exited(n)}}const Ts=`The .NET runtime bundle is not configured: the host must pass \`dotnet.bundleUrl\` (to get the bundle, ${br}).`,Dp=e=>`Unhandled exception. System.IO.IOException: Failed to bind to address http://localhost:${e}: address already in use.
`;function p$(e){const t=e.dial?void 0:pr(e.post),n=e.dial??(r=>t.dial(r));return ur(e.post,r=>{const s={stdout:a=>r.io.stdout(a),stderr:a=>r.io.stderr(a)},i=Op({post:e.post,dial:n,taken:r.takenPorts,...s});async function o(a,l,d,u){const f=await e.loadDotnet({bundleUrl:a,env:l,imports:i.imports,onExit:$=>r.exit($),fetch:e.fetch});lr(u,f.FS);const p=Wi(f.FS,$=>{r.exited||e.post({type:"fs",ops:$})});return r.mounted({apply:$=>p.quietly(()=>dr(f.FS,$)),flush(){try{f.exports.Flush()}catch{}p.flush()}}),f.exports.Init(),i.attach(f.exports),f.FS.mkdirTree(W(d)),f}const c=a=>{if(!(a instanceof z))throw a;return s.stderr(`${a.message}
`),1};return{addressInUse:Dp,receive:a=>!!t?.receive(a),plan(a){const l=Ms(a.command,a.args);if(!l.ok)return{ok:!1,message:`${l.reason}
`,code:1};const d=a.dotnet?.bundleUrl;return{ok:!0,async run(u){try{const f=await Ip(l.invocation,{files:u,cwd:a.cwd,env:a.env,io:s,sendOps:$=>e.post({type:"fs",ops:$}),manifest:()=>d?Sp(d,e.fetch):Promise.reject(new z(Ts))});if(f.kind==="done")return{kind:"exited",code:f.code};if(!d)throw new z(Ts);const p=await o(d,f.work.env,a.cwd,u);return r.exited?{kind:"exited",code:1}:{kind:"running",ports:i,done:Np(f.work,p,s).catch(c)}}catch(f){return{kind:"exited",code:c(f)}}}}}}})}function Lp(e,t){if(e.type!=="application")return{ok:!1,reason:`The dotnet runtime runs application services; "${e.id}" is a ${e.type} service.`};if(ce(e).kind==="query")return{ok:!1,reason:`"query" readiness is for databases; service "${e.id}" runs on dotnet.`};const n=e.command;if(!n||!mn(n))return{ok:!1,reason:`Service "${e.id}": "${n??""}" is not a dotnet command.`};const r=Ms(n,e.args??[]);if(!r.ok)return{ok:!1,reason:`Service "${e.id}": ${r.reason}`};const{invocation:s}=r;if(!t||s.kind!=="run"&&s.kind!=="build")return{ok:!0};const i=G("/",e.root??"/"),o=s.configuration;let c;if(s.kind==="run"&&s.file)c=G(i,s.file);else{const l=so(t,i,s.project,s.kind);if(!l.ok)return{ok:!1,reason:`Service "${e.id}": ${l.reason}`};c=l.path}const a=Bn(t,c,o);return a.ok?s.kind==="run"&&a.plan.outputKind!=="exe"?{ok:!1,reason:`Service "${e.id}": ${a.plan.projectFile} is a class library; it cannot run.`}:{ok:!0}:{ok:!1,reason:`Service "${e.id}": ${a.reason}`}}function h$(e,t={}){const{start:n}=Lt(e,t);return{id:"dotnet",accepts:r=>Lp(r,t.fs),start:n}}const fn="rust";function $$(e=$r){return{foreignCommands:hr(No,e.foreignCommands),route(t,n,r){return qs(t)?{kind:fn,command:t,args:n}:e.route(t,n,r)},startOptions:(t,n)=>t===fn?{}:e.startOptions(t,n),receive:(t,n,r)=>t!==fn&&e.receive(t,n,r),exited:t=>e.exited(t)}}function Mp(e){return e.length<8||e[0]!==0||e[1]!==97||e[2]!==115||e[3]!==109?"not-wasm":e[4]===1&&e[5]===0&&e[6]===0&&e[7]===0?"module":e[6]===1&&e[7]===0?"component":"not-wasm"}function qp(e,t){if(t==="not-wasm")return`${e} is not a WebAssembly module.`;if(t==="component")return`${e} is a WebAssembly component (WASI preview 2, wasm32-wasip2); this runtime runs preview1 core modules — build for wasm32-wasip1.`}function jp(e,t){if(e.type!=="application")return{ok:!1,reason:`The rust runtime runs application services; "${e.id}" is a ${e.type} service.`};if(ce(e).kind==="query")return{ok:!1,reason:`"query" readiness is for databases; service "${e.id}" runs on rust.`};const n=e.command;if(!n||!qs(n))return{ok:!1,reason:`Service "${e.id}": "${n??""}" is not a Rust runtime command. The rust runtime runs ${Do}.`};const r=Lo(n,e.args??[]);if(!r.ok)return{ok:!1,reason:`Service "${e.id}": ${r.reason}`};if(!t)return{ok:!0};const s=G(G("/",e.root??"/"),r.invocation.module),i=t.readFile(s);if(i===void 0)return{ok:!1,reason:`Service "${e.id}": ${s} does not exist — the rust runtime runs prebuilt modules: ${Mo}.`};const o=qp(s,typeof i=="string"?"not-wasm":Mp(i));return o?{ok:!1,reason:`Service "${e.id}": ${o}`}:{ok:!0}}function m$(e,t={}){const{start:n}=Lt(e,t);return{id:"rust",accepts:r=>jp(r,t.fs),start:n}}const Wn=["logs","diagnostics","methodology"],co={"path-absolute":"It is absolute.","path-parent":'It has a ".." segment.',"path-empty":"It is empty."},Up=/^[A-Za-z]:/;function _r(e){const t=e.trim();return t===""?"path-empty":t.startsWith("/")||t.startsWith("\\")||Up.test(t)?"path-absolute":t.split(/[/\\]/).some(n=>n==="..")?"path-parent":null}function Fp(e){const t={};if(typeof e!="object"||e===null||Array.isArray(e))return t;for(const n of Wn){const r=e[n];typeof r=="string"&&_r(r)===null&&(t[n]=r.trim())}return t}const $t=e=>({supported:!1,reason:`${e} in the browser arrives in a later release.`}),L=e=>({supported:!0,provider:e}),re=e=>({supported:!1,reason:e}),Ps="Infrastructure modules are applied only by a customer-cloud target (AWS, Azure, GCP).",kr={postgres:{browser:L("pglite"),cloudflare:L("neon"),aws:L("rds"),azure:L("azure-postgres"),gcp:L("cloud-sql")},redis:{browser:$t("Redis"),cloudflare:L("upstash"),aws:L("elasticache"),azure:L("azure-cache"),gcp:L("memorystore")},queue:{browser:$t("A queue"),cloudflare:L("cloudflare-queues"),aws:L("sqs"),azure:L("service-bus"),gcp:L("pubsub")},"object-storage":{browser:$t("Object storage"),cloudflare:L("r2"),aws:L("s3"),azure:L("blob-storage"),gcp:L("gcs")},mail:{browser:$t("The mail catcher"),cloudflare:L("connection"),aws:L("connection"),azure:L("connection"),gcp:L("connection")},graph:{browser:re("A graph database (Neo4j, Memgraph) has no browser stand-in that speaks its protocol."),cloudflare:re("Cloudflare hosts no graph database."),aws:L("connection"),azure:L("connection"),gcp:L("connection")},connection:{browser:L("vault"),cloudflare:L("vault"),aws:L("vault"),azure:L("vault"),gcp:L("vault")},ai:{browser:L("host-relay"),cloudflare:re("app-token"),aws:re("app-token"),azure:re("app-token"),gcp:re("app-token")},external:{browser:re(Ps),cloudflare:re(Ps),aws:L("opentofu"),azure:L("opentofu"),gcp:L("opentofu")}},lo={browser:{supported:!1,reason:"Scheduled jobs arrive in a later release."},cloudflare:L("cron-triggers"),aws:L("eventbridge"),azure:L("container-apps-jobs"),gcp:L("cloud-scheduler")},g$=Object.keys(kr);function uo(e){return typeof e=="string"&&Object.prototype.hasOwnProperty.call(kr,e)}function Er(e,t){const n=uo(e)?kr[e]:void 0;return n?n[t]??re(`"${t}" is not a known target.`):re(`"${e}" is not a known resource type.`)}function w$(e,t){return Er(e,t).supported}const Bp=[{name:"minute",min:0,max:59},{name:"hour",min:0,max:23},{name:"day of month",min:1,max:31},{name:"month",min:1,max:12,names:["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"],nameBase:1},{name:"day of week",min:0,max:7,names:["SUN","MON","TUE","WED","THU","FRI","SAT"],nameBase:0}],Gp={"@yearly":"0 0 1 1 *","@annually":"0 0 1 1 *","@monthly":"0 0 1 * *","@weekly":"0 0 * * 0","@daily":"0 0 * * *","@midnight":"0 0 * * *","@hourly":"0 * * * *"},Wp=[31,29,31,30,31,30,31,31,30,31,30,31];function xs(e,t){if(/^\d+$/.test(e))return Number(e);const n=t.names?.indexOf(e.toUpperCase())??-1;return n>=0?n+(t.nameBase??0):void 0}function Hp(e,t){const n=new Set;for(const r of e.split(",")){const[s,i,o]=r.split("/");if(o!==void 0||!s)return`"${r}" in the ${t.name} field is not a value, range or step.`;let c=1;if(i!==void 0){if(!/^\d+$/.test(i)||Number(i)<1)return`Step "${i}" in the ${t.name} field must be a positive whole number.`;c=Number(i)}let a,l;if(s==="*")a=t.min,l=t.max;else{const[d,u,f]=s.split("-");if(f!==void 0||!d)return`"${s}" in the ${t.name} field is not a value or range.`;a=xs(d,t),l=u!==void 0?xs(u,t):i!==void 0?t.max:a}if(a===void 0||l===void 0)return`"${s}" in the ${t.name} field is not a value.`;if(a<t.min||l>t.max||a>l)return`"${s}" is outside the ${t.name} field's range ${t.min}-${t.max}.`;for(let d=a;d<=l;d+=c)n.add(d)}return[...n].sort((r,s)=>r-s)}function fo(e){const t=e.trim(),r=(Gp[t.toLowerCase()]??t).split(/\s+/).filter(Boolean);if(r.length!==5)return{ok:!1,reason:`A cron schedule has 5 fields (minute hour day-of-month month day-of-week); "${t}" has ${r.length}.`};const s=[];for(let p=0;p<5;p++){const $=Hp(r[p],Bp[p]);if(typeof $=="string")return{ok:!1,reason:$};s.push($)}const[i,o,c,a,l]=s,d=[...new Set(l.map(p=>p%7))].sort((p,$)=>p-$),u=!r[2].startsWith("*"),f=!r[4].startsWith("*");return u&&!f&&!a.some(p=>c.some($=>$<=Wp[p-1]))?{ok:!1,reason:`"${t}" never fires: no chosen month has the chosen day.`}:{ok:!0,schedule:{source:t,minutes:i,hours:o,daysOfMonth:c,months:a,daysOfWeek:d,dayOfMonthRestricted:u,dayOfWeekRestricted:f}}}const Os=new Map;function po(e){let t=Os.get(e);return t||(t=new Intl.DateTimeFormat("en-US",{timeZone:e,hourCycle:"h23",year:"numeric",month:"numeric",day:"numeric",hour:"numeric",minute:"numeric",second:"numeric"}),Os.set(e,t)),t}function ho(e){try{return po(e),!0}catch{return!1}}function Hn(e,t){if(t==="UTC")return e;const n={};for(const r of po(t).formatToParts(new Date(e)))r.type!=="literal"&&(n[r.type]=Number(r.value));return Date.UTC(n.year,n.month-1,n.day,n.hour%24,n.minute,n.second)}function zp(e,t){if(t==="UTC")return e;const n=new Set;for(const r of[e-864e5,e,e+864e5]){const s=Hn(r,t)-r,i=e-s;Hn(i,t)===e&&n.add(i)}return n.size===0?void 0:Math.min(...n)}const mt=6e4,Vp=8;function Kp(e,t){const n=e.daysOfMonth.includes(t.getUTCDate()),r=e.daysOfWeek.includes(t.getUTCDay());return e.dayOfMonthRestricted&&e.dayOfWeekRestricted?n||r:e.dayOfMonthRestricted?n:e.dayOfWeekRestricted?r:!0}function Qp(e,t){const n=new Date(t),r=n.getUTCFullYear()+Vp;for(;n.getUTCFullYear()<=r;){if(!e.months.includes(n.getUTCMonth()+1)){n.setUTCMonth(n.getUTCMonth()+1,1),n.setUTCHours(0,0,0,0);continue}if(!Kp(e,n)){n.setUTCDate(n.getUTCDate()+1),n.setUTCHours(0,0,0,0);continue}if(!e.hours.includes(n.getUTCHours())){n.setUTCHours(n.getUTCHours()+1,0,0,0);continue}if(!e.minutes.includes(n.getUTCMinutes())){n.setUTCMinutes(n.getUTCMinutes()+1,0,0);continue}return n.getTime()}}function Rs(e,t,n="UTC"){const r=t.getTime();let s=Math.floor(Hn(r,n)/mt)*mt+mt;for(let i=0;i<1e4;i++){const o=Qp(e,s);if(o===void 0)return;const c=zp(o,n);if(c!==void 0&&c>r)return new Date(c);s=o+mt}}const Yp=/^(\d+)(ms|s|m|h|d)$/,Jp={ms:1,s:1e3,m:6e4,h:36e5,d:864e5};function $o(e){const t=Yp.exec(e.trim());if(!t)return;const n=Number(t[1])*Jp[t[2]];return n>0&&Number.isSafeInteger(n)?n:void 0}function Le(e){return typeof e=="string"&&e.trim().length>0}function Ie(e,t,n){return e===void 0?{}:N(e)?e:(n.push(v("invalid-value",t,{detail:"Expected an object keyed by id."})),{})}function ae(e,t,n,r){e!==void 0&&!(typeof e=="string"&&t.includes(e))&&r.push(v("invalid-value",n,{value:String(e),detail:`Use one of: ${t.join(", ")}.`}))}function ge(e,t,n,r){e!==void 0&&typeof e!==t&&r.push(v("invalid-value",n,{value:String(e),detail:`Expected a ${t}.`}))}function ke(e,t,n){return e===void 0?[]:Array.isArray(e)&&e.every(r=>typeof r=="string")?e:(n.push(v("invalid-value",t,{detail:"Expected a list of strings."})),[])}function Ee(e,t,n,r){const s=e[t];if(s!=null&&s!=="")return s;r.push(v("missing-field",n,{value:t}))}function mo(e,t,n){e!==void 0&&(typeof e!="string"||$o(e)===void 0)&&n.push(v("invalid-duration",t,{value:String(e)}))}function et(e,t,n){for(const r of Object.keys(e))(!Qn.test(r)||!Pt(r))&&n.push(v("invalid-id",`${t}.${r}`,{value:r}))}function go(e,t,n){const r=typeof e=="string"?fo(e):{ok:!1,reason:"Expected a string."};r.ok||n.push(v("invalid-schedule",t,{value:String(e),detail:r.reason}))}function wo(e,t,n){e!==void 0&&!(typeof e=="string"&&ho(e))&&n.push(v("invalid-timezone",t,{value:String(e)}))}const Zp=["model","models","modelId","provider"],Xp=["role","workload"],eh=/[/:.]/,As={manual:["manual"],cron:["cron","timezone"],service:["service","event"]},th='A trigger is { "manual": true }, { "cron", "timezone"? } or { "service", "event" }.';function Sr(e,t,n){for(const r of e)n.push(v("invalid-value",r.path?`${t}.${r.path}`:t,{detail:r.detail}))}function nh(e,t,n){const r=Ie(e.capabilities,"capabilities",n);et(r,"capabilities",n);const s=[];for(const[o,c]of Object.entries(r)){const a=`capabilities.${o}`,l=t.get(o);if(!l){n.push(v("unknown-capability",a,{value:o}));continue}s.push(o);for(const d of l.dependsOn)X(r,d)||n.push(v("capability-missing-dependency",a,{value:d}));Sr(l.validateConfig?.(c)??[],a,n)}const i=wc(s,t);i.ok||n.push(v("capability-dependency-cycle","capabilities",{detail:i.cycle.join(" → ")}));for(const[o,c]of Object.entries(tr(e))){const a=N(c)?c.target:void 0;if(er.includes(a))for(const l of s)for(const d of t.get(l).requires){const u=Er(d,a);u.supported||n.push(v("capability-unsupported-target",`environments.${o}`,{severity:"warning",value:l,detail:`It needs "${d}": ${u.reason??"unsupported"}.`}))}}}function rh(e){const t=N(e.capabilities)?e.capabilities:{},n=X(t,nt)?t[nt]:void 0;return N(n)&&(nr.validateConfig?.(n)??[]).length===0?n:{}}function sh(e,t,n){const r=Xp.filter(o=>e[o]!==void 0);if(r.length===0){n.push(v("missing-field",t,{value:"role"}));return}if(r.length>1){n.push(v("invalid-value",t,{detail:"Declare a role or a workload, not both."}));return}const s=r[0],i=e[s];typeof i=="string"&&pi.test(i)||(typeof i=="string"&&eh.test(i)?n.push(v("agent-model-id",`${t}.${s}`,{value:i})):n.push(v("invalid-value",`${t}.${s}`,{value:String(i),detail:'A role is a lowercase key, e.g. "developer".'})))}function ih(e,t,n){if(typeof e!="string"){ge(e,"string",t,n);return}const r=_r(e);r&&n.push(v("invalid-path",t,{value:e,detail:co[r]}))}function oh(e,t,n,r){const s=gi(e);if(Sr(s,t,r),!(s.length>0||!Array.isArray(e))){for(const i of e)i.startsWith(Lc)&&!Mc(i)&&r.push(v("invalid-value",t,{value:i,detail:`Environment tools: ${vi.join(", ")}.`}));r.push(...wi(e,n,t))}}function ah(e,t,n,r){const s=mi(e);Sr(s,t,r),!(s.length>0||!N(e))&&r.push(...yi(e,n,t))}function ch(e,t,n,r){if(e!==void 0){if(!Array.isArray(e)){r.push(v("invalid-value",t,{detail:"Expected a list of triggers."}));return}e.forEach((s,i)=>{const o=`${t}.${i}`,c=N(s)?Object.keys(As).filter(d=>s[d]!==void 0):[],a=c.length===1?c[0]:void 0;if(!a||!Object.keys(s).every(d=>As[a].includes(d))){r.push(v("invalid-value",o,{detail:th}));return}const l=s;a==="manual"?l.manual!==!0&&r.push(v("invalid-value",`${o}.manual`,{value:String(l.manual),detail:"Set it to true."})):a==="cron"?(go(l.cron,`${o}.cron`,r),wo(l.timezone,`${o}.timezone`,r)):((typeof l.service!="string"||!X(n,l.service))&&r.push(v("unknown-service",`${o}.service`,{value:String(l.service)})),Le(l.event)||r.push(v("missing-field",o,{value:"event"})))})}}function lh(e,t,n){const r=Ie(e.agents,"agents",n);et(r,"agents",n);const s=Object.keys(r);if(s.length===0)return;const i=N(e.capabilities)?e.capabilities:{};X(i,nt)||n.push(v("capability-not-enabled","agents",{value:nt}));const o=rh(e);n.push(...bi("maxAgents",s.length,o.maxAgents,"agents",`At most ${o.maxAgents} agents; ${s.length} are declared.`));for(const[c,a]of Object.entries(r)){const l=`agents.${c}`;if(!N(a)){n.push(v("invalid-value",l,{detail:"Expected an agent object."}));continue}for(const d of Zp)X(a,d)&&n.push(v("agent-model-id",`${l}.${d}`,{value:d}));sh(a,l,n),ih(a.instructions,`${l}.instructions`,n),ke(a.skills,`${l}.skills`,n),oh(a.tools,`${l}.tools`,o,n),a.memory!==void 0&&!(typeof a.memory=="string"&&Qn.test(a.memory))&&n.push(v("invalid-value",`${l}.memory`,{value:String(a.memory),detail:'A memory namespace starts with a letter and has only letters, digits, "_" and "-".'})),ch(a.triggers,`${l}.triggers`,t,n),ah(a.budget,`${l}.budget`,o,n)}}const yo="node",bo="browser",zn=(e,t)=>e===yo&&t===bo;function vo(e,t,n,r){const s=n===yo?`the ${r} target has no shell to run it`:`the ${n} runtime has no shell to run it`;return v("shell-command-unsupported",`${e}.command`,{value:t,detail:`Only node services on the ${bo} target run a command through the shell (bfsh); ${s}.`})}function qt(e,t,n,r=Jn(t)){if(r.kind==="invalid")return[v("invalid-value",`${e}.command`,{value:t,detail:`The command line cannot be read: ${r.reason}.`})];const s=[];return r.kind==="shell"&&n!==void 0&&n.length>0&&s.push(v("shell-command-with-args",`${e}.args`,{value:t})),r.strayBackslash&&s.push(v("command-backslash",`${e}.command`,{severity:"warning",value:t})),s}function dh(e){return e.code==="command-backslash"}function uh(e,t,n,r){const s=t.args??[],i=`services.${e}`,o=Jn(t.command);if(r.push(...qt(i,t.command,s,o)),o.kind==="argv"){const[c,...a]=o.argv,l=[...a,...s];return l.length>0?{command:c,args:l}:{command:c}}if(o.kind==="shell"){if(zn(t.runtime,n)&&s.length===0)return{command:"bfsh",args:["-c",o.line]};zn(t.runtime,n)||r.push(vo(i,t.command,t.runtime,n))}return s.length>0?{command:t.command,args:[...s]}:{command:t.command}}function fh(e,t,n,r){const s=t.run;if(!s||typeof s.command!="string")return[];const i=`jobs.${e}.run`,o=Jn(s.command),c=qt(i,s.command,void 0,o),a=n[s.service]?.runtime;return o.kind==="shell"&&a!==void 0&&lo[r].supported&&!zn(a,r)&&c.push(vo(i,s.command,a,r)),c}const ph=["http","port","query","exitZero","started"],hh=["redis","native"],$h=["neo4j","memgraph","age"],mh=["frontend","backend"],gh=["never","on-failure","always"],_o=["session","always-on"],wh=["concurrency","cpu","requests"],yh=["allow","forbid","replace"],bh=["skip","run-once"];function vh(e,t){for(const[n,r]of Object.entries(e)){const s=`resources.${n}`;if(!N(r)){t.push(v("invalid-value",s,{detail:"Expected a resource object."}));continue}const i=Ee(r,"type",s,t);if(i!==void 0){if(!uo(i)){t.push(v("unknown-resource-type",`${s}.type`,{value:String(i)}));continue}switch((i==="postgres"||i==="redis")&&ge(r.persistent,"boolean",`${s}.persistent`,t),i){case"postgres":ke(r.extensions,`${s}.extensions`,t),ge(r.name,"string",`${s}.name`,t);break;case"redis":r.maxMemoryMb!==void 0&&!(typeof r.maxMemoryMb=="number"&&r.maxMemoryMb>0)&&t.push(v("invalid-value",`${s}.maxMemoryMb`,{value:String(r.maxMemoryMb),detail:"Expected a positive number."}));break;case"queue":{const o=Ee(r,"engine",s,t);if(ae(o,hh,`${s}.engine`,t),o==="redis"){const c=typeof r.on=="string"?e[r.on]:void 0;(!N(c)||c.type!=="redis")&&t.push(v("invalid-queue-host",`${s}.on`,{value:r.on===void 0?void 0:String(r.on)}))}break}case"graph":ae(Ee(r,"engine",s,t),$h,`${s}.engine`,t);break;case"connection":Le(r.connection)||t.push(v("missing-field",s,{value:"connection"}));break;case"ai":ke(r.models,`${s}.models`,t);break;case"external":Le(r.module)||t.push(v("missing-field",s,{value:"module"})),ke(r.outputs,`${s}.outputs`,t);break}}}}function _h(e,t,n){if(e===void 0)return;if(!N(e)){n.push(v("invalid-readiness",t));return}const r=ph.filter(s=>e[s]!==void 0);r.length!==1?n.push(v("invalid-readiness",t,{detail:r.length>1?`It names ${r.join(" and ")}.`:void 0})):(r[0]==="http"?!(typeof e.http=="string"&&e.http.startsWith("/")):e[r[0]]!==!0)&&n.push(v("invalid-readiness",`${t}.${r[0]}`,{detail:r[0]==="http"?'An http check names a path starting with "/".':"Set it to true."})),mo(e.timeout,`${t}.timeout`,n)}function kh(e,t,n){const r=new Map;for(const[s,i]of Object.entries(e)){const o=`services.${s}`;if(!N(i)){n.push(v("invalid-value",o,{detail:"Expected a service object."}));continue}if(X(t,s)&&n.push(v("duplicate-id",o,{value:s})),Le(i.runtime)||n.push(v("missing-field",o,{value:"runtime"})),Le(i.command)?n.push(...qt(o,i.command,Array.isArray(i.args)?i.args:void 0)):n.push(v("missing-field",o,{value:"command"})),ge(i.root,"string",`${o}.root`,n),ke(i.args,`${o}.args`,n),i.port!==void 0){const c=i.port;typeof c!="number"||!Number.isInteger(c)||c<1||c>65535?n.push(v("invalid-port",`${o}.port`,{value:String(c)})):r.set(c,[...r.get(c)??[],s])}ae(i.role,mh,`${o}.role`,n);for(const c of ke(i.uses,`${o}.uses`,n))X(t,c)?i.role==="frontend"&&n.push(v("frontend-uses-credentials",`${o}.uses`,{value:c,severity:"warning"})):n.push(v("unknown-resource",`${o}.uses`,{value:c}));for(const c of ke(i.dependsOn,`${o}.dependsOn`,n))X(e,c)||n.push(v("unknown-service",`${o}.dependsOn`,{value:c}));_h(i.readiness,`${o}.readiness`,n),ae(i.restart,gh,`${o}.restart`,n),i.env!==void 0&&!(N(i.env)&&Object.values(i.env).every(c=>typeof c=="string"))&&n.push(v("invalid-value",`${o}.env`,{detail:"Expected an object of string values."})),ae(i.availability,_o,`${o}.availability`,n),Eh(i.scale,`${o}.scale`,n)}for(const[s,i]of r)i.length>1&&n.push(v("duplicate-port","services",{value:String(s),detail:`Claimed by ${i.join(", ")}.`}))}function Eh(e,t,n){if(e===void 0)return;if(!N(e)){n.push(v("invalid-value",t,{detail:"Expected an object."}));return}const r=s=>s===void 0||typeof s=="number"&&Number.isInteger(s)&&s>=0;!r(e.min)||!r(e.max)?n.push(v("invalid-value",t,{detail:"min and max are whole numbers of instances."})):typeof e.min=="number"&&typeof e.max=="number"&&e.min>e.max&&n.push(v("invalid-value",t,{detail:"min is above max."})),ae(e.metric,wh,`${t}.metric`,n)}function Sh(e,t,n){for(const[r,s]of Object.entries(e)){const i=`jobs.${r}`;if(!N(s)){n.push(v("invalid-value",i,{detail:"Expected a job object."}));continue}const o=Ee(s,"schedule",i,n);o!==void 0&&go(o,`${i}.schedule`,n),wo(s.timezone,`${i}.timezone`,n),s.run!==void 0&&s.invoke!==void 0?n.push(v("invalid-value",i,{detail:"A job either runs a command or invokes an endpoint, not both."})):s.run===void 0&&s.invoke===void 0&&n.push(v("missing-field",i,{value:"run"}));const c=s.run??s.invoke,a=`${i}.${s.run!==void 0?"run":"invoke"}`;if(c!==void 0&&!N(c))n.push(v("invalid-value",a,{detail:"Expected an object."}));else if(N(c)){const l=Ee(c,"service",a,n),d=typeof l=="string"?t[l]:void 0;l!==void 0&&d===void 0&&n.push(v("unknown-service",`${a}.service`,{value:String(l)})),s.run!==void 0?Le(c.command)?n.push(...qt(a,c.command,void 0)):n.push(v("missing-field",a,{value:"command"})):(typeof c.path=="string"&&c.path.startsWith("/")||n.push(v("invalid-value",`${a}.path`,{value:c.path===void 0?void 0:String(c.path),detail:'An endpoint path starts with "/".'})),ae(c.method,li,`${a}.method`,n),N(d)&&d.port===void 0&&n.push(v("invoke-without-port",a,{value:String(l)})))}ae(s.concurrency,yh,`${i}.concurrency`,n),mo(s.timeout,`${i}.timeout`,n),ae(s.missed,bh,`${i}.missed`,n),ae(s.availability,_o,`${i}.availability`,n)}}function Th(e,t,n){if(e===void 0)return;const r=N(e)?e.routes:void 0;if(!Array.isArray(r)){n.push(v("invalid-value","ingress",{detail:'Expected { "routes": [...] }.'}));return}r.forEach((s,i)=>{const o=`ingress.routes.${i}`;!N(s)||!(typeof s.path=="string"&&s.path.startsWith("/"))?n.push(v("invalid-value",o,{detail:'A route has a path starting with "/" and a service.'})):(typeof s.service!="string"||!X(t,s.service))&&n.push(v("unknown-service",`${o}.service`,{value:String(s.service)}))})}function Ph(e,t){Ie(e.environments,"environments",t);for(const[n,r]of Object.entries(tr(e))){const s=`environments.${n}`;if(!N(r)){t.push(v("invalid-value",s,{detail:"Expected an environment object."}));continue}const i=Ee(r,"target",s,t);i!==void 0&&!er.includes(i)&&t.push(v("unknown-target",`${s}.target`,{value:String(i)}));const o=Ee(r,"tier",s,t);o!==void 0&&!ci.includes(o)&&t.push(v("invalid-tier",`${s}.tier`,{value:String(o)})),ge(r.debug,"boolean",`${s}.debug`,t),ge(r.connection,"string",`${s}.connection`,t),o==="production"&&r.debug===!0&&t.push(v("debug-in-production",`${s}.debug`,{value:n})),t.push(...ui(e,n,r))}}function xh(e,t){if(e!==void 0){if(!N(e)){t.push(v("invalid-value","paths",{severity:"warning",detail:"Expected an object with logs, diagnostics or methodology."}));return}for(const[n,r]of Object.entries(e)){const s=`paths.${n}`;if(!Wn.includes(n))t.push(v("invalid-value",s,{severity:"warning",detail:`Use one of: ${Wn.join(", ")}.`}));else if(typeof r!="string")t.push(v("invalid-value",s,{severity:"warning",value:String(r),detail:"Expected a string."}));else{const i=_r(r);i&&t.push(v("invalid-path",s,{severity:"warning",value:r,detail:co[i]}))}}}}function ko(e,t={}){const n=[],r=e;r.version!==1&&n.push(v("unsupported-version","version",{value:String(r.version)})),ge(r.name,"string","name",n),ge(r.$schema,"string","$schema",n);const s=Ie(r.resources,"resources",n),i=Ie(r.services,"services",n),o=Ie(r.jobs,"jobs",n);return et(s,"resources",n),et(i,"services",n),et(o,"jobs",n),vh(s,n),kh(i,s,n),Sh(o,i,n),Th(r.ingress,i,n),Ph(e,n),xh(r.paths,n),nh(e,t.capabilities??Tn,n),lh(e,i,n),n}function y$(e,t={}){let n;try{n=JSON.parse(e.replace(/^﻿/,""))}catch(a){return{manifest:null,issues:[v("invalid-json","",{detail:a instanceof Error?a.message:String(a)})]}}if(!N(n))return{manifest:null,issues:[v("not-an-object","")]};if(n.version===void 0)return{manifest:null,legacy:n,issues:[v("legacy-format","version",{severity:"info"})]};if(n.version!==1)return{manifest:null,issues:[v("unsupported-version","version",{value:JSON.stringify(n.version)})]};const r=ko(n,t);if(n.paths===void 0)return{manifest:n,issues:r};const{paths:s,...i}=n,o=Fp(s);return{manifest:Object.keys(o).length?{...i,paths:o}:i,issues:r}}const Oh={node:[{name:"NODE_ENV",values:{production:"production",development:"development",debug:"development"}}],php:[{name:"APP_ENV",values:{production:"production",development:"local",debug:"local"}},{name:"APP_DEBUG",values:{production:"false",development:"false",debug:"true"}}],dotnet:[{name:"ASPNETCORE_ENVIRONMENT",values:{production:"Production",development:"Development",debug:"Development"}},{name:"DOTNET_ENVIRONMENT",values:{production:"Production",development:"Development",debug:"Development"}}],python:[{name:"FLASK_DEBUG",values:{production:"0",development:"0",debug:"1"}},{name:"DJANGO_DEBUG",values:{production:"False",development:"False",debug:"True"}},{name:"PYTHONDEVMODE",values:{debug:"1"}}],rust:[{name:"RUST_LOG",values:{production:"info",development:"info",debug:"debug"}}]};function Tr(e){return e.tier==="non-production"&&e.debug===!0}function Rh(e){return e.tier==="production"?"production":Tr(e)?"debug":"development"}function Ah(e,t){const n=Rh(t),r={BUILDERFORCE_ENV:t.name,BUILDERFORCE_TIER:t.tier,BUILDERFORCE_DEBUG:String(Tr(t))};for(const s of Oh[e]??[]){const i=s.values[n];i!==void 0&&(r[s.name]=i)}return r}function b$(e){return e.tier!=="non-production"?"off":Tr(e)?"verbose":"basic"}const Ih={postgres:5432},Eo=new Set(["connection","ai"]);function Ch(e){const t=e.timeout===void 0?void 0:$o(e.timeout),n=t===void 0?{}:{timeoutMs:t};if("http"in e)return{kind:"http",path:e.http,...n};if("port"in e)return{kind:"port",...n};if("query"in e)return{kind:"query",...n};if("exitZero"in e)return{kind:"exit-zero",...n};if("started"in e)return{kind:"started",...n}}function Nh(e,t){let n=e;for(;t.has(n);)n++;return t.add(n),n}function Dh(e,t,n,r,s,i){const o=(t.uses??[]).filter(u=>r.has(u)),c=[...new Set([...t.dependsOn??[],...o])],a=(t.uses??[]).flatMap(u=>{const f=s[u];if(!f||!Eo.has(f.type))return[];const p={id:u,type:f.type};return f.type==="ai"&&f.models&&(p.models=[...f.models]),[p]}),l=t.readiness?Ch(t.readiness):t.port===void 0&&t.restart==="always"?{kind:"started"}:void 0,d={id:e,type:"application",runtime:t.runtime,env:{...Ah(t.runtime,n),...t.env}};return t.role&&(d.role=t.role),t.root&&(d.root=t.root),t.command?Object.assign(d,uh(e,t,n.target,i)):t.args&&(d.args=[...t.args]),t.port!==void 0&&(d.port=t.port),c.length>0&&(d.dependsOn=c),l&&(d.readiness=l),t.restart&&(d.restartPolicy=t.restart),a.length>0&&(d.resourceUses=a),d}function Lh(e,t,n,r){return{id:e,type:"database",runtime:n,port:r,database:{engine:"postgres",provider:n,persistent:t.persistent??!1,...t.name?{name:t.name}:{}}}}function Mh(e){if(e.code.startsWith("ingress-"))return v("spec","ingress",{spec:e});const t="serviceId"in e?e.serviceId:void 0;return v("spec",t?`services.${t}`:"services",{spec:e})}function v$(e,t,n){const r=kc(e,t),s=[...ko(e).filter(w=>!dh(w)),...r.issues],i=r.manifest,o=r.environment;if(!i||!o||jr(s))return{spec:null,environment:o,declined:[],issues:Ur(s)};const c=i.resources??{},a=i.services??{},l=[],d=[],u=new Set,f=new Set(Object.values(a).flatMap(w=>w.port===void 0?[]:[w.port]));for(const[w,y]of Object.entries(c)){const E=Er(y.type,o.target);if(!E.supported){l.push({id:w,reason:E.reason??`The ${o.target} target does not host "${y.type}" resources.`});continue}const A=Ih[y.type];y.type==="postgres"&&A!==void 0&&E.provider?(d.push(Lh(w,y,E.provider,Nh(A,f))),u.add(w)):Eo.has(y.type)||l.push({id:w,reason:`"${y.type}" resources on ${o.target} are provisioned by its deployment, not run by the application runtime.`})}for(const[w,y]of Object.entries(a))d.push(Dh(w,y,o,u,c,s));const p=N(i.jobs)?Object.keys(i.jobs):[];for(const[w,y]of Object.entries(i.jobs??{}))s.push(...fh(w,y,a,o.target));const $=lo[o.target];if(!$.supported)for(const w of p)s.push(v("jobs-not-run",`jobs.${w}`,{severity:"warning",detail:$.reason}));const h={projectId:n.projectId,services:d};i.name!==void 0&&(h.name=i.name);const g=i.ingress?.routes??[];g.length>0&&(h.ingress={routes:g.map(w=>({path:w.path,serviceId:w.service}))}),s.push(...Hs(h).map(Mh));const m=Ur(s);return{spec:jr(m)?null:h,environment:o,declined:l,issues:m}}const So="^[A-Za-z][A-Za-z0-9_-]*$",qh="^\\d+(ms|s|m|h|d)$",se=e=>({$ref:`#/$defs/${e}`}),gt=e=>({type:"object",propertyNames:{pattern:So},additionalProperties:se(e)}),we={type:"array",items:{type:"string"}},Is={enum:["session","always-on"]},Cs={type:"string",pattern:pi.source},pn=(e,t)=>({type:"object",properties:e,required:t,additionalProperties:!1}),le=(e,t={},n=[])=>({type:"object",properties:{type:{const:e},...t},required:["type",...n],additionalProperties:!1}),We=(e,t)=>({type:"object",properties:{[e]:t,timeout:se("duration")},required:[e],additionalProperties:!1}),_$={$schema:"https://json-schema.org/draft/2020-12/schema",$id:bc,title:"Builderforce app manifest v1 (builderforce.json)",type:"object",properties:{$schema:{type:"string"},version:{const:1},name:{type:"string"},resources:gt("resource"),services:gt("service"),jobs:gt("job"),ingress:se("ingress"),environments:{type:"object",additionalProperties:se("environment")},paths:se("paths"),capabilities:{type:"object",properties:Object.fromEntries(Tn.ids().map(e=>[e,Tn.get(e).configSchema]))},agents:gt("agent")},required:["version"],additionalProperties:!1,$defs:{duration:{type:"string",pattern:qh},budget:hi,trigger:{oneOf:[pn({manual:{const:!0}},["manual"]),pn({cron:{type:"string",minLength:1},timezone:{type:"string"}},["cron"]),pn({service:{type:"string"},event:{type:"string",minLength:1}},["service","event"])]},agent:{type:"object",properties:{role:Cs,workload:Cs,instructions:{type:"string",description:"Project-relative. No absolute path, no .. segment."},skills:we,tools:$i,memory:{type:"string",pattern:So},triggers:{type:"array",items:se("trigger")},budget:se("budget")},oneOf:[{required:["role"]},{required:["workload"]}],additionalProperties:!1},resource:{oneOf:[le("postgres",{persistent:{type:"boolean"},extensions:we,name:{type:"string"}}),le("redis",{persistent:{type:"boolean"},maxMemoryMb:{type:"number",exclusiveMinimum:0}}),le("queue",{engine:{enum:["redis","native"]},on:{type:"string"}},["engine"]),le("object-storage"),le("mail"),le("graph",{engine:{enum:["neo4j","memgraph","age"]}},["engine"]),le("connection",{connection:{type:"string",minLength:1}},["connection"]),le("ai",{models:we}),le("external",{module:{type:"string",minLength:1},outputs:we},["module"])]},readiness:{oneOf:[We("http",{type:"string",pattern:"^/"}),We("port",{const:!0}),We("query",{const:!0}),We("exitZero",{const:!0}),We("started",{const:!0})]},service:{type:"object",properties:{runtime:{type:"string",minLength:1},root:{type:"string"},command:{type:"string",minLength:1},args:we,port:{type:"integer",minimum:1,maximum:65535},role:{enum:["frontend","backend"]},uses:we,dependsOn:we,readiness:se("readiness"),restart:{enum:["never","on-failure","always"]},env:{type:"object",additionalProperties:{type:"string"}},availability:Is,scale:{type:"object",properties:{min:{type:"integer",minimum:0},max:{type:"integer",minimum:0},metric:{enum:["concurrency","cpu","requests"]}},additionalProperties:!1}},required:["runtime","command"],additionalProperties:!1},job:{type:"object",properties:{schedule:{type:"string",minLength:1},timezone:{type:"string"},run:{type:"object",properties:{service:{type:"string"},command:{type:"string",minLength:1}},required:["service","command"],additionalProperties:!1},invoke:{type:"object",properties:{service:{type:"string"},method:{enum:[...li]},path:{type:"string",pattern:"^/"}},required:["service","path"],additionalProperties:!1},concurrency:{enum:["allow","forbid","replace"]},timeout:se("duration"),missed:{enum:["skip","run-once"]},availability:Is},required:["schedule"],oneOf:[{required:["run"]},{required:["invoke"]}],additionalProperties:!1},ingress:{type:"object",properties:{routes:{type:"array",items:{type:"object",properties:{path:{type:"string",pattern:"^/"},service:{type:"string"}},required:["path","service"],additionalProperties:!1}}},required:["routes"],additionalProperties:!1},overrides:{type:"object",properties:{services:{type:"object",additionalProperties:{type:"object"}},resources:{type:"object",additionalProperties:{type:"object"}},jobs:{type:"object",additionalProperties:{type:"object"}}},additionalProperties:!1},paths:{type:"object",properties:{logs:{type:"string",description:"Project-relative. Default .builderforce/logs. No absolute path, no .. segment."},diagnostics:{type:"string",description:"Project-relative. Default .builderforce/diagnostics. No absolute path, no .. segment."},methodology:{type:"string",description:"Project-relative. Default .builderforce/methodology. No absolute path, no .. segment."}},additionalProperties:!1},environment:{type:"object",properties:{target:{enum:[...er]},connection:{type:"string"},tier:{enum:[...ci]},debug:{type:"boolean"},overrides:se("overrides")},required:["target","tier"],if:{properties:{tier:{const:"production"}}},then:{properties:{debug:{const:!1}}},additionalProperties:!1}}},jh=2**31-1,Uh=6e4,Fh="UTC",Bh="allow",Gh="skip";function k$(e){const t=[];for(const[n,r]of Object.entries(e.jobs??{}))t.push({id:`job:${n}`,source:"job",target:n,cron:r.schedule,timeZone:r.timezone,concurrency:r.concurrency,missed:r.missed});for(const[n,r]of Object.entries(e.agents??{}))(r.triggers??[]).forEach((s,i)=>{"cron"in s&&t.push({id:`agent:${n}:${i}`,source:"agent",target:n,cron:s.cron,timeZone:s.timezone})});return t}function E$(e){const t=e.now??(()=>new Date),n=e.setTimer??((m,w)=>setTimeout(m,w)),r=e.clearTimer??(m=>clearTimeout(m)),{lease:s}=e,i=[],o=[];for(const m of e.triggers){const w=fo(m.cron),y=m.timeZone??Fh;w.ok?ho(y)?o.push({trigger:m,schedule:w.schedule,timeZone:y,watermark:e.since?.getTime(),handle:void 0,running:new Set}):i.push({trigger:m,reason:`"${y}" is not an IANA time zone.`}):i.push({trigger:m,reason:w.reason})}let c=!1,a=!1,l;function d(){for(const m of o)m.handle!==void 0&&r(m.handle),m.handle=void 0;l=void 0}function u(){const m=s.state;if(!c||m.kind!=="owner"||m.fencingToken===l)return;l!==void 0&&$(),l=m.fencingToken;const w=t().getTime();for(const y of o)y.watermark??=w,h(y)}function f(m,w){const y=Math.max(0,w-t().getTime());m.handle=n(()=>{m.handle=void 0,h(m)},Math.min(y,jh))}function p(){const m=s.state;return l!==void 0&&m.kind==="owner"&&m.fencingToken===l&&s.assertFence(l)?!0:($(),!1)}function $(){d();for(const m of o)m.watermark=void 0}function h(m){if(!c||!p())return;const w=t().getTime(),y=m.watermark??w,E=Rs(m.schedule,new Date(y),m.timeZone);if(E===void 0)return;if(E.getTime()>w){f(m,E.getTime());return}const A=Rs(m.schedule,new Date(Math.max(y,w-Uh)),m.timeZone),P=A!==void 0&&A.getTime()<=w?A:void 0;m.watermark=w,(P===void 0||E.getTime()<P.getTime())&&(m.trigger.missed??Gh)==="skip"&&e.onSkip?.(m.trigger,E,"missed"),P?g(m,P):m.trigger.missed==="run-once"&&g(m,E),h(m)}function g(m,w){const y=m.trigger.concurrency??Bh;if(y==="forbid"&&m.running.size>0){e.onSkip?.(m.trigger,w,"overlap");return}if(y==="replace")for(const P of m.running)P.abort();const E=new AbortController;m.running.add(E);let A;try{A=e.onFire(m.trigger,w,E.signal)}catch(P){A=Promise.reject(P)}A.then(()=>m.running.delete(E),P=>{m.running.delete(E),e.onError(P,m.trigger,w)})}return{invalid:i,start(){c||(c=!0,a||(a=!0,s.onOwner(u)),u())},stop(){c=!1,d()}}}function S$(e,t,n={}){const r=n.task??((s,i)=>`Scheduled run of ${s.target} (${s.cron}) for ${i.toISOString()}`);return async(s,i,o)=>{if(s.source!=="agent")throw new Error(`Trigger ${s.id} is not an agent trigger.`);const{runId:c}=await e.start(s.target,{task:r(s,i),correlation:{...t,agentId:s.target,correlationId:`${s.id}@${i.toISOString()}`}});let a;const l=()=>{a??=e.cancel(c).then(()=>{},u=>({error:u}))};o.aborted?l():o.addEventListener("abort",l,{once:!0});try{for await(const u of e.events(c));}finally{o.removeEventListener("abort",l)}const d=await a;if(d)throw d.error}}export{Bt as ACTIVE_STATES,nr as AGENTS_CAPABILITY,nt as AGENTS_CAPABILITY_ID,Sn as AGENTS_POLICY_SCHEMA,En as AGENT_BUDGET_KEYS,hi as AGENT_BUDGET_SCHEMA,pi as AGENT_ROLE_PATTERN,bc as APP_MANIFEST_SCHEMA_URL,_$ as APP_MANIFEST_SCHEMA_V1,Wo as ApplicationSpecError,Ei as ApplicationStartError,Tn as BUILTIN_CAPABILITIES,Es as BUNDLE_CACHE_PREFIX,Pc as CHILD_RUNTIMES_CAPABILITY,Ec as CHILD_RUNTIMES_CAPABILITY_ID,Sc as CHILD_RUNTIMES_CONFIG_SCHEMA,gn as CREDENTIAL_POLICY,Us as DATABASE_PROVIDER_DEFAULTS,jo as DATABASE_URL_SCHEMES,vc as DEFAULT_ENVIRONMENTS,e$ as DEFAULT_PGLITE_URL,Mu as DEFAULT_PHP_VERSION,qu as DEFAULT_PHP_WASM_BASE_URL,fd as DEFAULT_PYODIDE_INDEX_URL,pf as DEFAULT_REPOSITORY_URL,ta as DEFAULT_RESTART_LIMITS,xe as DIST_LIMITS,ve as DOTNET_BUNDLE,Co as DOTNET_COMMAND_PATTERN,Rp as DOTNET_ENV,ht as DOTNET_KIND,Yl as DatabaseCoordinationError,oe as DistRefused,z as DotnetBundleError,ci as ENVIRONMENT_TIERS,pt as FRONT_SCRIPT,li as HTTP_METHODS,Qo as IllegalTransitionError,wr as InvalidPackageName,lo as JOB_CAPABILITIES,er as MANIFEST_TARGETS,Mn as MAX_RESPONSE_BYTES,jh as MAX_TIMER_DELAY_MS,Od as NATIVE_ONLY_PACKAGES,ml as NODE_DECLINED_COMMANDS,gl as NODE_READINESS,Uh as ON_TIME_TOLERANCE_MS,jd as OPEN_FILE_SYNC_MS,co as PATH_ISSUE_DETAIL,dd as PGLITE_VERSION,nf as PGSQL_REASON,Ro as PHP_COMMAND_PATTERN,ut as PHP_KIND,Yf as PHP_WASM_EXTENSIONS,Gi as PHP_WASM_RELEASES,In as PHP_WASM_VERSION,ze as PIP_RECORD_LIMITS,ue as PROJECT_MOUNT,ud as PYODIDE_VERSION,xo as PYTHON_COMMAND_PATTERN,_p as REFERENCE_ROOT,kr as RESOURCE_CAPABILITIES,g$ as RESOURCE_TYPES,Ze as RUNTIME_LIBRARY_ROOT,Rd as RUNTIME_PROVIDED_PACKAGES,x$ as RUST_COMPILE_GATE,fn as RUST_KIND,Do as RUST_PROFILE,be as ResolveError,Fi as SEND_HIGH_WATER_MARK,O$ as SERVER_COMMANDS,Ko as SERVICE_TRANSITIONS,Ic as STATE_CAPABILITY,xc as STATE_CAPABILITY_ID,Oc as STATE_CONFIG_SCHEMA,Kh as STATE_POLICY_DEFAULTS,Ce as STATE_STRATEGIES,is as SUPPORTED_PHP_VERSIONS,Ye as ServiceFailure,zh as ServiceGraphPolicy,Oh as TIER_ENV_CONVENTIONS,fi as TOOL_KEY_PATTERN,$i as TOOL_LIST_SCHEMA,On as TRAINING_ARTIFACT_DIR,Xr as TRAINING_SINK_DEFAULTS,Su as VIRTUAL_TCP_MODULE,Wn as WORKSPACE_PATH_KEYS,sa as acceptApplication,Lp as acceptsDotnetService,bl as acceptsNodeService,Yr as acceptsPgliteService,Jf as acceptsPhpService,Lu as acceptsPythonService,jp as acceptsRustService,S$ as agentTriggerFire,Dc as allowedTools,yd as artifactKeyId,zo as assertValidSpec,Jh as bodyChunks,mi as budgetIssues,yi as budgetWideningIssues,Yo as canTransition,bf as checkDistUrl,De as checkPackageName,Ct as checkPhpVersion,rd as claimDatabase,k$ as collectTriggers,$e as compareVersions,Cp as compilePlan,dl as connectionSecretsUnfilled,bi as countWideningIssues,gc as createCapabilityRegistry,ku as createChannelTransport,Eu as createDialTransport,Op as createDotnetBridge,f$ as createDotnetProcessKind,h$ as createDotnetProvider,p$ as createDotnetWorkerProcess,E$ as createJobScheduler,Jo as createLifecycle,Lt as createNodeProvider,kf as createPackageSource,Xh as createPgliteProvider,a$ as createPhpProcessKind,d$ as createPhpProvider,l$ as createPhpWorkerProcess,wd as createPipRecord,ra as createProviderRegistry,n$ as createPythonProcessKind,i$ as createPythonProvider,s$ as createPythonWorkerProcess,$$ as createRustProcessKind,m$ as createRustProvider,bd as createTrainingArtifactStore,Td as createTrainingChannel,Ed as createTrainingSink,Fs as databaseName,Bs as databaseUrl,Ju as declaredClasses,Xu as dependencyOrder,Md as describeInstall,Ws as describeIssue,Vh as describeManifestIssue,b$ as diagnosticsLevel,Vf as dialSocketClass,sf as encodePackageName,tt as envName,tr as environmentsOf,tp as evaluateCondition,mf as expandMinified,St as expandProperties,to as expectedPlatform,so as findProject,fp as frameworkDefines,vt as fromPhpPath,r$ as fromPyodidePath,Sf as frontScript,gs as githubRepository,ip as globMatcher,Yd as headersOf,js as ingressPathKey,Hh as ingressTable,Kf as installPhpSockets,Qd as installPythonExtensions,Rn as installRequirements,Wf as installRuntimeLibrary,Pu as installVirtualSockets,mn as isDotnetCommand,Hf as isLocalAddress,$n as isPhpCommand,rt as isPlatformPackage,hn as isPythonCommand,uo as isResourceType,qs as isRustCommand,ho as isValidTimeZone,u$ as loadDotnetRuntime,o$ as loadPhpRuntime,t$ as loadPyodideRuntime,cf as lockText,jr as manifestHasErrors,Oo as mapInvocationPaths,Io as mapPhpInvocationPaths,Gs as mayConnectToDatabase,kn as mergeOverrides,Qh as narrowChildPolicy,Zh as narrowHostRelay,Ci as nativeOnlyReason,Rs as nextFire,Ad as noWheelReason,fe as normalizeName,yc as orderByDependencies,wc as orderCapabilities,Dd as packagesWithoutWheels,mr as parseConstraint,fo as parseCron,Ms as parseDotnetCommand,$o as parseDuration,rp as parseFileBasedProgram,y$ as parseManifest,Ds as parsePhpCommand,np as parseProjectFile,Nd as parsePyproject,Ns as parsePythonCommand,ir as parseRequirement,Cd as parseRequirementsTxt,Lo as parseRustCommand,R$ as parseServerCommand,Me as parseVersion,cd as pgliteDataDir,Ae as phpLiteral,Cn as phpString,Ls as phpSurroundings,Uu as phpWasmModuleUrls,$s as pickVersion,Bn as planBuild,Ni as planRequirements,gr as platformShortfall,Ip as prepareInvocation,Tu as pythonTcpModule,Ki as rankVersions,Nt as readCapped,vp as readLaunchProfile,Sp as readManifest,ar as readProjectRequirements,or as readRequirementFile,ce as readinessOf,Kn as receivesDatabaseCredentials,fs as requireArguments,kc as resolveEnvironment,G as resolveFrom,lf as resolvePackages,Er as resourceCapability,na as restartDecision,qo as restartPolicyOf,Tt as roleOf,df as rootRequirements,Pf as routeRequest,ff as runComposer,Np as runWithRuntime,af as runtimePackages,ds as satisfies,Go as serviceEnv,zs as serviceGraph,Uo as serviceMap,vr as sha256Hex,Js as shellCommandWords,bp as splitArgs,Jn as splitCommandLine,Yh as startApplicationRuntime,id as startDatabaseHost,Of as startPhpWebServer,Zd as startPythonAppServer,Xd as startRequestedAppServer,w$ as targetSupports,Ah as tierEnv,Rh as tierMode,v$ as toApplicationSpec,W as toPhpPath,dt as toPyodidePath,Ch as toReadinessSpec,xd as tomlStringArray,es as tomlTable,gi as toolListIssues,wi as toolWideningIssues,Wi as trackPhpWrites,Wi as trackWrappedFsWrites,wf as unpackDist,of as unsupportedRepositories,Fp as usableWorkspacePaths,kd as validArtifactPath,zi as validPackageName,gd as validPipInstall,ko as validateManifest,Hs as validateSpec,_r as validateWorkspacePath,gf as versionsOf,Bo as withoutDatabaseCredentials,os as writeAutoloader};
