"use strict";(()=>{var Rt=Object.defineProperty;var It=(r,e,t)=>e in r?Rt(r,e,{enumerable:!0,configurable:!0,writable:!0,value:t}):r[e]=t;var f=(r,e,t)=>It(r,typeof e!="symbol"?e+"":e,t);var Ct="314.0.7",Ot=`https://cdn.jsdelivr.net/pyodide/v${Ct}/full/`,N,At=r=>r.endsWith("/")?r:`${r}/`;async function Nt(r){let e=globalThis;if(typeof e.importScripts=="function")try{if(e.importScripts(`${r}pyodide.js`),e.loadPyodide)return e.loadPyodide}catch{}return(await import(`${r}pyodide.mjs`)).loadPyodide}async function Se(r={}){let e=At(r.indexURL??Ot);if(N?.indexURL!==e){let n=Nt(e);N={indexURL:e,load:n},n.catch(()=>{N?.load===n&&(N=void 0)})}let t=()=>{};return(await N.load)({indexURL:e,env:r.env,stdout:t,stderr:t})}var Dt=/^(?:[^/]|$)|\/\/|\/\.\.?(?:\/|$)|[\s\S]\/$|\\/;function k(r){if(!Dt.test(r))return r;let e=[];for(let t of r.replace(/\\/g,"/").split("/"))!t||t==="."||(t===".."?e.pop():e.push(t));return"/"+e.join("/")}function S(r){let e=k(r),t=e.lastIndexOf("/");return t<=0?"/":e.slice(0,t)}function w(...r){return k(r.join("/"))}function R(r,e){return e.startsWith("/")?k(e):w(r,e)}var D={file:()=>!1,dir:()=>!1,explicitDir:()=>!1,names:()=>[],read:()=>{},version:()=>{},mtime:()=>{},files:()=>[],order:()=>[],explicitDirs:()=>[],replace:()=>{},remove:()=>{},removeExplicit:()=>{},pending:0,retained:!1},ne=1,se=2,Mt=65536,j=class{constructor(e,t,n){f(this,"pack");f(this,"versionBase");f(this,"mountedAt");f(this,"taken",new Map);f(this,"removedDirs",new Set);f(this,"decoded",new Map);f(this,"memo",new Map);this.pack=e,this.versionBase=t,this.mountedAt=n,e.pending===0&&e.release()}get pending(){return this.pack.pending}get retained(){return this.pack.retained}file(e){return this.liveIndex(e)>=0}dir(e){let{fileCount:t}=this.pack;if(this.search(t,this.total,e)>=0)return!0;let n=e==="/"?"/":e+"/";return this.hasBelow(0,t,n)||this.hasBelow(t,this.total,n)}explicitDir(e){let t=this.search(this.pack.fileCount,this.total,e);return t>=0&&!this.removedDirs.has(t)}names(e){let t=e==="/"?"/":e+"/",n=new Set;return this.collect(this.pack.fileCount,this.total,t,n),this.collect(0,this.pack.fileCount,t,n),[...n]}read(e){let t=this.liveIndex(e);if(t<0)return;let n=this.decoded.get(t);return n===void 0&&(n=this.pack.read(t),this.decoded.set(t,n),this.pack.settle()),n}version(e){let t=this.liveIndex(e);return t<0?void 0:this.versionBase+t+1}mtime(e){return this.liveIndex(e)<0?void 0:this.mountedAt}files(){let e=this.pack.allPaths(),t=[];for(let n=0;n<this.pack.fileCount;n++)this.taken.has(n)||t.push(e[n]);return t}order(){let e=this.pack.allPaths(),t=[];for(let n=0;n<this.pack.fileCount;n++)this.taken.get(n)!==se&&t.push(e[n]);return t}explicitDirs(){let e=this.pack.allPaths(),t=[];for(let n=this.pack.fileCount;n<this.total;n++)this.removedDirs.has(n)||t.push(e[n]);return t}replace(e){this.take(e,ne)}remove(e){this.take(e,se)}removeExplicit(e){let t=this.search(this.pack.fileCount,this.total,e);t>=0&&this.removedDirs.add(t)}get total(){return this.pack.fileCount+this.pack.dirCount}take(e,t){let n=this.indexOf(e);if(n<0)return;let s=this.taken.get(n);s===se||s===ne&&t===ne||(this.taken.set(n,t),s===void 0&&(this.decoded.delete(n)||this.pack.settle()))}indexOf(e){let t=this.memo.get(e);if(t!==void 0)return t;let n=this.search(0,this.pack.fileCount,e);return this.memo.size>=Mt&&(this.memo=new Map),this.memo.set(e,n),n}liveIndex(e){let t=this.indexOf(e);return t>=0&&!this.taken.has(t)?t:-1}search(e,t,n){let s=this.lowerBound(e,t,n);return s<t&&this.pack.path(s)===n?s:-1}lowerBound(e,t,n){let s=e,o=t;for(;s<o;){let i=s+o>>>1;this.pack.path(i)<n?s=i+1:o=i}return s}endOfRun(e,t,n){let s=e,o=t;for(;s<o;){let i=s+o>>>1;this.pack.path(i).startsWith(n)?s=i+1:o=i}return s}hasBelow(e,t,n){let s=this.lowerBound(e,t,n);return s<t&&this.pack.path(s).startsWith(n)}collect(e,t,n,s){let o=this.lowerBound(e,t,n);for(;o<t;){let i=this.pack.path(o);if(!i.startsWith(n))return;let a=i.indexOf("/",n.length);a<0?(s.add(i.slice(n.length)),o++):(s.add(i.slice(n.length,a)),o=this.endOfRun(o,t,i.slice(0,a+1)))}}};var H=class{constructor(e,t,n){f(this,"files");f(this,"children");f(this,"explicit");f(this,"layer",D);f(this,"materialised",new Set);f(this,"hasFile",e=>this.files.has(e)||this.layer.file(e));f(this,"hasDir",e=>this.children.has(e)||!this.materialised.has(e)&&this.layer.dir(e));f(this,"isExplicit",e=>this.explicit.has(e)||this.layer.explicitDir(e));f(this,"entriesOf",e=>{let t=this.children.get(e);if(t||this.materialised.has(e)||!this.layer.dir(e))return t;let n=new Set(this.layer.names(e));return this.children.set(e,n),this.materialised.add(e),n});this.files=e,this.children=t,this.explicit=n}mount(e,t){if(this.layer===D&&this.files.size===0&&this.explicit.size===0&&this.children.size===1&&this.children.get("/").size===0)return this.layer=new j(e,t,Date.now()),this.children.set("/",new Set(this.layer.names("/"))),this.materialised.add("/"),e.fileCount}stats(){let e=this.layer.pending;for(let t of this.files.values())typeof t=="function"&&e++;return{pendingLazy:e,packRetained:this.layer.retained}}markExplicit(e){this.isExplicit(e)||this.explicit.add(e)}dropExplicit(e){this.explicit.delete(e),this.layer.removeExplicit(e)}gone(e){this.layer!==D&&this.materialised.add(e)}names(e){return this.materialised.has(e)?[]:this.layer.names(e)}retire(e,t){let n=this.files.get(e);typeof n=="function"&&n.drop?.(),t==="remove"?this.layer.remove(e):this.layer.replace(e)}read(e){return this.layer.read(e)}version(e){return this.layer.version(e)}mtime(e){return this.layer.mtime(e)}mountedFiles(){return this.layer.files()}orderedFiles(){if(this.layer===D)return[...this.files.keys()];let e=this.layer.order(),t=new Set(e);return[...e,...[...this.files.keys()].filter(n=>!t.has(n))]}orderedExplicit(){return[...this.layer.explicitDirs(),...this.explicit]}};function Lt(r,e){for(let t=S(e);t!=="/";t=S(t))if(r.hasFile(t))throw new Error(`ENOTDIR: not a directory, '${t}'`)}var Ft=new TextDecoder,M=class{constructor(){f(this,"files",new Map);f(this,"versions",new Map);f(this,"mtimes",new Map);f(this,"children",new Map([["/",new Set]]));f(this,"explicit",new Set);f(this,"base",new H(this.files,this.children,this.explicit));f(this,"listeners",new Map);f(this,"queued",[]);f(this,"dispatching",!1);f(this,"clock",0);f(this,"content",e=>{let t=this.files.get(e);if(t===void 0)return this.base.read(e);if(typeof t!="function")return t;let n=t();return this.files.set(e,n),n})}writeFile(e,t){let n=k(e);if(n==="/"||this.base.hasDir(n))throw new Error(`EISDIR: illegal operation on a directory, open '${n}'`);let s=!this.base.hasFile(n);this.files.has(n)||this.link(n),this.base.retire(n,"replace"),this.files.set(n,t),this.versions.set(n,++this.clock),this.mtimes.set(n,Date.now()),this.emit({type:"write",path:n,created:s})}readFile(e){return this.content(k(e))}readText(e){let t=this.readFile(e);if(t!==void 0)return typeof t=="string"?t:Ft.decode(t)}isFile(e){return this.base.hasFile(k(e))}isDirectory(e){return this.base.hasDir(k(e))}exists(e){return this.isFile(e)||this.isDirectory(e)}mkdir(e){let t=k(e);if(this.base.hasFile(t))throw new Error(`EEXIST: file already exists, mkdir '${t}'`);if(t==="/")return;let n=this.base.hasDir(t),s=n&&!this.base.isExplicit(t);if(this.ensureDir(t),this.base.markExplicit(t),n){s&&this.emit({type:"mkdir",path:t,promoted:!0},!0);return}this.emit({type:"mkdir",path:t})}seed(e,t=[]){for(let s of t){let o=k(s);if(o!=="/"){if(this.base.hasFile(o))throw new Error(`EEXIST: file already exists, mkdir '${o}'`);this.ensureDir(o),this.base.markExplicit(o)}}let n=Date.now();for(let[s,o]of e){let i=k(s);if(i==="/"||this.base.hasDir(i))throw new Error(`EISDIR: illegal operation on a directory, open '${i}'`);this.files.has(i)||this.link(i),this.base.retire(i,"replace"),this.files.set(i,o),this.versions.set(i,++this.clock),this.mtimes.set(i,n)}}mountPack(e){let t=this.base.mount(e,this.clock);if(t!==void 0)this.clock+=t;else{let{files:n,dirs:s}=e.unpack();this.seed(n,s)}}mountStats(){return this.base.stats()}readdir(e){let t=k(e);return[...this.children.get(t)??this.base.names(t)].sort()}entries(e){let t=k(e);return this.readdir(t).map(n=>({name:n,kind:this.base.hasDir(w(t,n))?"directory":"file"}))}rename(e,t){let n=k(e),s=k(t);if(n===s)return;if(!this.exists(n))throw new Error(`ENOENT: no such file or directory, rename '${n}' -> '${s}'`);if(this.exists(s))throw new Error(`EEXIST: file already exists, rename '${n}' -> '${s}'`);if(s.startsWith(n+"/"))throw new Error(`EINVAL: cannot move '${n}' into itself`);if(Lt(this.base,s),this.base.hasFile(n)){let d=this.content(n);this.removeFile(n),this.writeFile(s,d);return}let o=n+"/",i=this.base.orderedFiles().filter(d=>d.startsWith(o)).map(d=>[d,this.content(d)]),a=this.base.orderedExplicit().filter(d=>d===n||d.startsWith(o));this.rm(n),this.mkdir(s);for(let d of a)this.mkdir(s+d.slice(n.length));for(let[d,p]of i)this.writeFile(s+d.slice(n.length),p)}list(){return[...this.base.mountedFiles(),...this.files.keys()].sort()}explicitDirectories(){return this.base.orderedExplicit().sort()}rm(e){let t=k(e);if(this.base.hasFile(t)){this.removeFile(t);return}let n=this.base.entriesOf(t);if(!n)return;for(let o of[...n])this.rm(t==="/"?"/"+o:`${t}/${o}`);if(t==="/")return;let s=this.base.isExplicit(t);s&&this.base.dropExplicit(t),this.children.has(t)&&this.unlinkDir(t),s&&this.emit({type:"remove",path:t})}version(e){let t=k(e);return this.versions.get(t)??this.base.version(t)}mtime(e){let t=k(e);return this.mtimes.get(t)??this.base.mtime(t)}writeTree(e,t="/"){for(let[n,s]of Object.entries(e)){let o=w(t,n);typeof s=="string"||s instanceof Uint8Array?this.writeFile(o,s):(this.mkdir(o),this.writeTree(s,o))}}toFlat(){let e={};for(let t of this.base.orderedFiles())e[t.slice(1)]=this.content(t);return e}watch(e,t={}){let n=t.under===void 0?void 0:k(t.under),s=n===void 0||n==="/"?e:o=>(o.path===n||o.path.startsWith(n+"/"))&&e(o);return this.listeners.set(s,!!t.promotions),()=>this.listeners.delete(s)}removeFile(e){this.base.retire(e,"remove"),this.files.delete(e),this.versions.delete(e),this.mtimes.delete(e),this.unlink(e),this.emit({type:"remove",path:e})}link(e){let t=S(e);this.ensureDir(t),this.children.get(t).add(e.slice(e.lastIndexOf("/")+1))}ensureDir(e){if(!this.base.entriesOf(e)){if(this.base.hasFile(e))throw new Error(`ENOTDIR: not a directory, '${e}'`);this.link(e),this.children.set(e,new Set)}}unlink(e){let t=S(e),n=this.base.entriesOf(t);n&&(n.delete(e.slice(e.lastIndexOf("/")+1)),n.size===0&&t!=="/"&&!this.base.isExplicit(t)&&this.unlinkDir(t))}unlinkDir(e){this.children.delete(e),this.base.gone(e),this.unlink(e)}emit(e,t=!1){if(this.queued.push([e,t]),!this.dispatching){this.dispatching=!0;try{for(let n=this.queued.shift();n;n=this.queued.shift()){let[s,o]=n;for(let[i,a]of this.listeners)(a||!o)&&i(s)}}finally{this.dispatching=!1,this.queued.length=0}}}};function L(r,e){for(let t of e)t.op==="write"?r.writeFile(t.path,t.content):t.op==="mkdir"?r.mkdir(t.path):r.rm(t.path)}var Ut=new TextDecoder("utf-8",{ignoreBOM:!0});function oe(r){let e="";for(let t=0;t<r.length;t+=8192)e+=String.fromCharCode.apply(null,r.subarray(t,t+8192));return e}var B=class{constructor(e){f(this,"seq");f(this,"fileCount");f(this,"dirCount");f(this,"lengths");f(this,"units");f(this,"starts");f(this,"contents");f(this,"waiting");let t=new Uint32Array(e,0,8);if(t[0]!==1263552066||t[1]!==1)throw new Error("Not a file-system pack (or a pack from another runtime version).");this.seq=t[2]+t[3]*2**32,this.fileCount=t[4],this.dirCount=t[5];let n=t[6],s=this.fileCount+this.dirCount;this.lengths=new Uint32Array(e,32,s);let o=(8+s)*4;this.units=new Uint16Array(e,o+this.fileCount*12,n),this.contents={buffer:e,table:new Uint32Array(e,o,this.fileCount*3),offset:t[7]},this.waiting=this.fileCount}get retained(){return this.contents!==void 0}get pending(){return this.waiting}path(e){let t=this.starts??(this.starts=this.buildStarts());return oe(this.units.subarray(t[e],t[e+1]))}allPaths(){let e=this.fileCount+this.dirCount,t=oe(this.units),n=new Array(e),s=0;for(let o=0;o<e;o++){let i=s+this.lengths[o];n[o]=t.slice(s,i),s=i}return n}read(e){let t=this.contents;if(!t)throw new Error("This pack was released: every file in it was already read, replaced or removed.");let n=t.table[e*3],s=t.offset+t.table[e*3+1],o=t.table[e*3+2];return n===1?new Uint8Array(t.buffer.slice(s,s+o)):n===2?oe(new Uint16Array(t.buffer.slice(s,s+o))):Ut.decode(new Uint8Array(t.buffer,s,o))}settle(){this.waiting>0&&--this.waiting===0&&this.release()}release(){this.contents&&(this.lengths=this.lengths.slice(),this.units=this.units.slice(),this.contents=void 0)}unpack(){let e=this.allPaths(),t=new Array(this.fileCount);for(let n=0;n<this.fileCount;n++)t[n]=[e[n],qt(this,n)];return{seq:this.seq,files:t,dirs:e.slice(this.fileCount),reader:this}}buildStarts(){let e=this.fileCount+this.dirCount,t=new Uint32Array(e+1);for(let n=0;n<e;n++)t[n+1]=t[n]+this.lengths[n];return t}};function qt(r,e){let t=!1,n=()=>{t||(t=!0,r.settle())};return Object.assign(()=>{let o=r.read(e);return n(),o},{drop:n})}var an=1024*1024;function G(r,e){r.mountPack(new B(e.pack)),L(r,e.ops)}function V(r,e=1048576){let t,n=!1,s=[],o=()=>{let d=s;s=[];for(let p of d)p()},i=()=>!n&&(t.desiredSize??0)>0;return{stream:new ReadableStream({start:d=>{t=d},pull:o,cancel:d=>{n||(n=!0,o(),r?.(d))}},new ByteLengthQueuingStrategy({highWaterMark:e})),push(d){return!n&&d.byteLength&&t.enqueue(d),i()},ready(){return n||i()?Promise.resolve():new Promise(d=>s.push(d))},end(){n||(n=!0,t.close(),o())},fail(d){n||(n=!0,t.error(d),o())},get done(){return n}}}function Te(r){return new ReadableStream({start(e){r.byteLength&&e.enqueue(r),e.close()}})}function ie(r,e){return{status:r,headers:{"content-type":"text/plain; charset=utf-8"},body:Te(new TextEncoder().encode(e))}}function ae(r){return{status:r.status,statusText:r.statusText,headers:r.headers}}function de(r,e){let t=r.getReader(),n=!1;return(async()=>{try{for(;;){let{value:s,done:o}=await t.read();if(o||n)break;e.chunk(s)}n||e.end()}catch(s){n||e.end(s instanceof Error?s.message:String(s))}})(),()=>{n||(n=!0,t.cancel().catch(()=>{}))}}var z=class{constructor(e={}){f(this,"options");f(this,"peer");f(this,"closed",!1);f(this,"manual",!1);f(this,"data",new Set);f(this,"closes",new Set);f(this,"credits",new Set);f(this,"backlog",[]);f(this,"backlogBytes",0);f(this,"precredited",0);f(this,"draining",!1);f(this,"closeHeard",!1);f(this,"closeDelivered",!1);this.options=e}send(e){if(this.closed)return;let t=new Uint8Array(e);queueMicrotask(()=>{let n=this.peer;n.closed||n.receive(t)})}manualFlowControl(){this.manual||(this.manual=!0,this.precredited=this.backlog.reduce((e,t)=>e+(t.credited?t.bytes.byteLength:0),0))}close(){this.closed||(this.closed=!0,queueMicrotask(()=>{this.peer.closed||(this.peer.closed=!0,this.peer.hearClose())}))}deliver(e,t=!1){for(let n of[...this.data])n(e);!this.manual&&!t&&this.consumed(e.byteLength)}receive(e){if(this.data.size&&!this.draining&&!this.backlog.length)return this.deliver(e);let t=this.options.maxBacklogBytes??8388608;if(this.backlogBytes+e.byteLength>t){this.backlog=[],this.backlogBytes=0,this.precredited=0,(this.options.onOverflow??(s=>console.error(s)))(`byte channel: no reader for more than ${t} bytes; closing the connection`),this.close();return}let n=!this.manual;n&&this.consumed(e.byteLength),this.backlog.push({bytes:e,credited:n}),this.backlogBytes+=e.byteLength}drain(){this.draining||(this.draining=!0,queueMicrotask(()=>{for(;this.backlog.length&&this.data.size;){let{bytes:e,credited:t}=this.backlog.shift();this.backlogBytes-=e.byteLength,this.deliver(e,t)}this.draining=!1,this.deliverClose()}))}hearClose(){this.closeHeard=!0,this.deliverClose()}deliverClose(){if(!(!this.closeHeard||this.closeDelivered||this.draining||this.backlog.length)){this.closeDelivered=!0;for(let e of[...this.closes])e()}}consumed(e){if(e>0&&this.precredited>0){let t=Math.min(e,this.precredited);this.precredited-=t,e-=t}this.closed||e<=0||queueMicrotask(()=>{for(let t of this.peer.credits)t(e)})}onData(e){return this.data.add(e),this.backlog.length&&this.drain(),()=>this.data.delete(e)}onClose(e){return this.closes.add(e),this.closeDelivered&&queueMicrotask(e),()=>this.closes.delete(e)}onConsumed(e){return this.credits.add(e),()=>this.credits.delete(e)}};function F(r={}){let e=new z(r),t=new z(r);return e.peer=t,t.peer=e,[e,t]}function Wt(r){r.onData(()=>r.close())}function ce(r){let[e,t]=F();return(r??Wt)(t),e}var le={SIGHUP:129,SIGINT:130,SIGKILL:137,SIGPIPE:141,SIGTERM:143},$t=le.SIGPIPE;function pe(r){return le[r]??1}var jt=new TextEncoder;function Re(r,e,t,n){let s=!1,o,i=()=>{s||(s=!0,n?.())};return t.then(a=>{if(s)return void a?.body.cancel().catch(()=>{});if(!a)return r({type:"response-head",reqId:e,head:null}),i();r({type:"response-head",reqId:e,head:ae(a)}),o=de(a.body,{chunk:d=>r({type:"response-chunk",reqId:e,data:d}),end:d=>{r(d?{type:"response-end",reqId:e,error:d}:{type:"response-end",reqId:e}),i()}})},a=>{s||(r({type:"response-head",reqId:e,head:{status:500,headers:{"content-type":"text/plain"}}}),r({type:"response-chunk",reqId:e,data:jt.encode(String(a instanceof Error?a.stack:a))}),r({type:"response-end",reqId:e}),i())}),()=>{o?.(),i()}}var Ht=r=>ie(502,`Nothing is listening on port ${r}.`);function Ie(r){let e=new Set,t=new Map;return{taken:e,receive(n){switch(n.type){case"ports":for(let s of n.open)e.add(s);for(let s of n.closed)r.handlerFor(s)||e.delete(s);return!0;case"http-request":{let{reqId:s}=n,o=r.handlerFor(n.port),i=o?o(n.request):Promise.resolve(Ht(n.port));return t.set(s,Re(r.post,s,i,()=>t.delete(s))),!0}case"request-cancel":return t.get(n.reqId)?.(),!0;case"listen-failed":return r.onListenFailed(n.port,n.message,n.id),!0;case"listened":return r.onListened?.(n.port,n.id),!0;default:return!1}},cancelAll(){for(let n of[...t.values()])n();t.clear()}}}function Ce(r,e){let t=new M,n,s,o,i,a=!1,d=c=>{if(!a){n?.flush(),a=!0,o!==void 0&&r({type:"unlisten",port:o});for(let y of i?.listening??[])r({type:"unlisten",port:y});i?.closeAll(),r({type:"exit",code:c})}},p={post:r,io:{stdout:c=>!a&&r({type:"stdout",data:c}),stderr:c=>!a&&r({type:"stderr",data:c})},get exited(){return a},exit:d,mounted(c){t=void 0,n=c},get takenPorts(){return h.taken}},l=async(c,y=pe(c))=>{let g=s;s=void 0,h.cancelAll();try{i?.stop()}catch{}try{await g?.close()}finally{d(y)}},h=Ie({post:r,handlerFor:c=>s&&c===o?s.handle:i?.handlerFor(c),onListenFailed(c){if(c===o)o=void 0;else if(!i?.listening.has(c))return;p.io.stderr(m.addressInUse(c)),l("SIGTERM",1)}}),m=e(p),u=c=>{t?L(t,c):n?.apply(c)};async function _(c){let{snapshot:y}=c;y.pack?G(t,y):u(y.ops);for(let C of c.ports)h.taken.add(C);let g=m.plan(c,t);if(!g.ok)return p.io.stderr(g.message),d(g.code);if(g.port!==void 0&&h.taken.has(g.port))return p.io.stderr(m.addressInUse(g.port)),d(1);let b=await g.run(t);if(b.kind==="exited")return d(b.code);if(b.kind==="running")return i=b.ports,d(await b.done);let{port:P}=b.server;if(a||h.taken.has(P))return await b.server.close(),a||p.io.stderr(m.addressInUse(P)),d(1);s=b.server,o=P,h.taken.add(P),r({type:"listen",port:P}),p.io.stderr(b.banner)}return{receive(c){if(!(h.receive(c)||m.receive?.(c)))switch(c.type){case"prime":return G(t,c.snapshot),r({type:"primed"});case"start":_(c).catch(y=>{p.io.stderr(`${y instanceof Error?y.stack??y.message:String(y)}
`),d(1)});return;case"fs":return u(c.ops);case"kill":return void l(c.signal);case"stdin":return m.stdin?.(c.data);case"socket-open":case"socket-accept":return r({type:"socket-close",connId:c.connId});default:return}}}}var Oe=String.raw`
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
`;var Ae=String.raw`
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
`;var Ne=String.raw`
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
`;var De=String.raw`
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
`;var U="/bfwc-artifacts";var Me=String.raw`
import os

ARTIFACT_DIR = ${JSON.stringify(U)}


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
`;var Le=String.raw`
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
`,Fe=String.raw`
class UvicornWorker:
    """Named by gunicorn's -k option; the runtime reads it from the command line and serves ASGI."""
`,Ue=String.raw`
"""The browser runtime serves WSGI apps itself; gunicorn is importable but never runs."""
__version__ = "0.0.0+bfwc"
version_info = (0, 0, 0)
`;var fe="/opt/bfwc",Bt={"bfwc/__init__.py":"","bfwc/run.py":Oe,"bfwc/serve.py":Ae,"bfwc/threads.py":De,"bfwc/training.py":Me,"bfwc/vsocket.py":Ne,"uvicorn/__init__.py":Le,"uvicorn/workers.py":Fe,"gunicorn/__init__.py":Ue};function qe(r){for(let[e,t]of Object.entries(Bt)){let n=`${fe}/${e}`;r.FS.mkdirTree(n.slice(0,n.lastIndexOf("/"))),r.FS.writeFile(n,t)}r.runPython(`import sys
if ${JSON.stringify(fe)} not in sys.path: sys.path.insert(0, ${JSON.stringify(fe)})`)}var Y=new Set(["uvicorn","hypercorn","gunicorn","waitress-serve","flask","fastapi"]),Gt={uvicorn:["--host","--port","--app-dir","--root-path","--log-level","--workers","--env-file","--uds","--fd","--lifespan","--loop","--http","--ws","--interface","--log-config","--reload-dir","--reload-include","--reload-exclude","--reload-delay","--limit-concurrency","--limit-max-requests","--backlog","--timeout-keep-alive","--ssl-keyfile","--ssl-certfile","--forwarded-allow-ips","--header","--h11-max-incomplete-event-size","--ws-max-size","--ws-ping-interval","--ws-ping-timeout"],hypercorn:["-b","--bind","-w","--workers","-k","--worker-class","-c","--config","--root-path","--log-level","--access-logfile","--error-logfile","--keep-alive","--graceful-timeout","-m","--umask","-u","--user","-g","--group"],gunicorn:["-b","--bind","-w","--workers","-k","--worker-class","-c","--config","--chdir","-t","--timeout","--log-level","--threads","--access-logfile","--error-logfile","-e","--env","-n","--name","--pythonpath","-p","--pid","--max-requests","--graceful-timeout","--keep-alive","-u","--user","-g","--group"],"waitress-serve":["--host","--port","--listen","--threads","--url-scheme","--url-prefix","--ident","--call"],flask:["--app","-A","--host","-h","--port","-p","--cert","--key","--extra-files","--exclude-patterns","-e","--env-file"],fastapi:["--host","--port","--app","--root-path","--entrypoint","--workers","--proxy-headers","--forwarded-allow-ips"]},Vt={uvicorn:8e3,hypercorn:8e3,gunicorn:8e3,"waitress-serve":8080,flask:5e3,fastapi:8e3};function x(r,e){for(let t=0;t<r.length;t++){let n=r[t];for(let s of e){if(n===s)return r[t+1];if(n.startsWith(`${s}=`))return n.slice(s.length+1)}}}function zt(r,e){let t=[];for(let n=0;n<r.length;n++){let s=r[n];e.includes(s)?n++:s.startsWith("-")||t.push(s)}return t}var K=r=>r.find(e=>e.includes(":"))??r[r.length-1],ue=r=>r===void 0?void 0:r.split(":").pop();function Kt(r,e,t){let n=r??e.PORT;if(n===void 0)return t;let s=Number(n);return Number.isInteger(s)&&s>0&&s<65536?s:`Invalid port "${n}".`}function Yt(r){let e=r.replace(/\\/g,"/").replace(/^\.\//,""),t=e.lastIndexOf("/"),n=e.slice(t+1).replace(/\.py$/,"");return t<0?{module:n}:{module:n,dir:e.slice(0,t)||"/"}}function he(r,e,t){let n=Gt[r];if(!n)return{ok:!1,reason:`"${r}" is not a supported Python app server.`};let s=m=>({ok:!1,reason:`${r}: ${m}`}),o=zt(e,n),i,a="asgi",d,p;switch(r){case"uvicorn":{let m=x(e,["--interface"])??"auto";if(m==="asgi2")return s("ASGI 2 (double-callable) apps are not supported; use an ASGI 3 app.");a=m==="wsgi"?"wsgi":"asgi",i=K(o),d=x(e,["--port"]),p=x(e,["--app-dir"]);break}case"hypercorn":i=K(o),d=ue(x(e,["-b","--bind"]));break;case"gunicorn":a=/uvicorn|asgi/i.test(x(e,["-k","--worker-class"])??"")?"asgi":"wsgi",i=K(o),d=ue(x(e,["-b","--bind"])),p=x(e,["--chdir"]);break;case"waitress-serve":a="wsgi",i=K(o),d=x(e,["--port"])??ue(x(e,["--listen"]));break;case"flask":if(a="wsgi",!o.includes("run"))return s('only "flask run" is supported by the Python runtime.');i=x(e,["--app","-A"])??t.FLASK_APP??"app",d=x(e,["--port","-p"]);break;case"fastapi":{let[m,u]=o;if(m!=="run"&&m!=="dev")return s('only "fastapi run" and "fastapi dev" are supported by the Python runtime.');let _=x(e,["--entrypoint"]);if(_)i=_;else{let c=Yt(u??"main.py"),y=x(e,["--app"]);i=y?`${c.module}:${y}`:c.module,p=c.dir}d=x(e,["--port"]);break}}if(!i)return s("no application given (expected module:app).");let l=Kt(d,t,Vt[r]);if(typeof l=="string")return s(l);let h=e.includes("--factory")||i.endsWith("()");return{ok:!0,server:{interface:a,app:i.replace(/\(\)$/,""),port:l,...h?{factory:h}:{},...p?{appDir:p}:{}}}}var $e=/^(python(3(\.\d+)?)?|py)(\.exe)?$/,je=/^pip(3(\.\d+)?)?(\.exe)?$/,Jt=new Set(["-W","-X","-Q"]),Xt=new Set(["-c","--constraint","-t","--target","--prefix","--root","--src","-f","--find-links","--platform","--python-version","--implementation","--abi","--upgrade-strategy","--progress-bar","--config-settings","-C","--global-option","--report","--no-binary","--only-binary","--hash","--trusted-host","--cert","--client-cert","--cache-dir","--log","--proxy","--retries","--timeout"]),Zt=r=>r.replace(/\\/g,"/").split("/").pop()??r,Qt=`^(?:${$e.source.slice(1,-1)}|${je.source.slice(1,-1)}|${[...Y].map(r=>r.replace(/[-.]/g,"\\$&")).join("|")})$`,ls=new RegExp(Qt);var I=r=>({ok:!1,reason:r}),q=r=>({ok:!0,invocation:r});function He(r,e,t={}){let n=Zt(r);return je.test(n)?Ge(e):Y.has(n)?Be(he(n,e,t)):$e.test(n)?er(e,t):I(`"${r}" is not a Python command.`)}function Be(r){return r.ok?q({kind:"serve",server:r.server}):I(r.reason)}function er(r,e){for(let t=0;t<r.length;t++){let n=r[t];if(n==="-c"){let s=r[t+1];return s===void 0?I("Argument expected for the -c option."):q({kind:"code",code:s,argv:["-c",...r.slice(t+2)]})}if(n==="-m"){let s=r[t+1];if(s===void 0)return I("Argument expected for the -m option.");let o=r.slice(t+2);return s==="pip"?Ge(o):Y.has(s)?Be(he(s,o,e)):q({kind:"module",module:s,argv:[s,...o]})}if(Jt.has(n)){t++;continue}if(!(n.startsWith("-")&&n!=="-"))return q({kind:"script",path:n,argv:r.slice(t)})}return I("Interactive Python (no script, -c or -m) needs a terminal, which the Python runtime does not provide.")}var We=r=>r==="."||r===".."||r.startsWith("./")||r.startsWith("../")||r.startsWith("/");function Ge(r){if(r[0]!=="install")return I(`pip ${r[0]??""}`.trim()+" is not supported; the Python runtime only installs (pip install).");let e={packages:[],files:[],projects:[],indexUrls:[]},t=[];for(let n=1;n<r.length;n++){let s=r[n],[o,i]=s.startsWith("--")&&s.includes("=")?[s.slice(0,s.indexOf("=")),s.slice(s.indexOf("=")+1)]:[s,void 0],a=()=>i??r[++n];if(o==="-r"||o==="--requirement"){let d=a();d&&e.files.push(d)}else if(o==="-e"||o==="--editable"){let d=a();if(d&&We(d))e.projects.push(d);else return I(`Editable installs of "${d??""}" are not supported; the Python runtime installs a local project's dependencies (pip install -e .).`)}else if(o==="-i"||o==="--index-url"){let d=a();d&&e.indexUrls.unshift(d)}else if(o==="--extra-index-url"){let d=a();d&&t.push(d)}else Xt.has(o)?i===void 0&&n++:s.startsWith("-")||(We(s)?e.projects.push(s):e.packages.push(s))}return e.indexUrls.push(...t),!e.packages.length&&!e.files.length&&!e.projects.length?I("pip install needs a package, a project directory or -r <requirements file>."):q({kind:"install",...e})}function Ve(r,e){let t=n=>n.startsWith("/")?e(n):n;switch(r.kind){case"script":return{...r,path:t(r.path),argv:[t(r.path),...r.argv.slice(1)]};case"install":return{...r,files:r.files.map(t),projects:r.projects.map(t)};case"serve":return r.server.appDir?{...r,server:{...r.server,appDir:t(r.server.appDir)}}:r;default:return r}}var E="/project",ze=new Set(["node_modules",".git"]),Ke=50,X=r=>r.split("/").some(e=>ze.has(e)),O=r=>r==="/"?E:w(E,r);function J(r){let e=k(r);return e===E?"/":e.startsWith(`${E}/`)?e.slice(E.length):void 0}var tr=new TextDecoder("utf-8",{fatal:!0,ignoreBOM:!0});function rr(r){try{return tr.decode(r)}catch{return r.slice()}}var ye=(r,e)=>r.analyzePath(e).exists,ge=(r,e)=>ye(r,e)&&r.isDir(r.stat(e).mode);var nr=(r,e)=>e.startsWith("/")?e:w(r.cwd(),e),Ye=(r,e)=>r.readdir(e).filter(t=>t!=="."&&t!=="..");function me(r,e){if(ye(r,e)){if(!ge(r,e))return r.unlink(e);for(let t of Ye(r,e))me(r,`${e}/${t}`);r.rmdir(e)}}function Je(r,e){e.mkdirTree(E);for(let t of r.explicitDirectories())X(t)||e.mkdirTree(O(t));for(let t of r.list()){if(X(t))continue;let n=O(t);e.mkdirTree(S(n)),e.writeFile(n,r.readFile(t)??"")}}function Xe(r,e){for(let t of e){if(X(t.path))continue;let n=O(t.path);t.op==="write"?(r.mkdirTree(S(n)),ge(r,n)&&me(r,n),r.writeFile(n,t.content)):t.op==="mkdir"?r.mkdirTree(n):me(r,n)}}function Ze(r,e,t=()=>!1){let n=new Set,s=[],o=!1,i=0,a,d=(c,y)=>{let g=O(c);return y==="mkdir"||y==="remove"?[{op:y,path:c}]:ye(r,g)?ge(r,g)?y==="write"?[]:[{op:"mkdir",path:c},...Ye(r,g).flatMap(b=>d(w(c,b),"tree"))]:[{op:"write",path:c,content:rr(r.readFile(g))}]:[]},p=()=>{if(o=!1,!s.length)return;let c=s;s=[];let y=c.flatMap(({op:g,path:b})=>d(b,g)).filter(g=>!t(g.path));y.length&&e(y)},l=(c,y)=>{let g=J(y);if(!(i||g===void 0||g==="/"||t(g)||X(g))){if(c==="write"){let b;for(let P of s)P.path===g&&(b=P);if(b?.op==="write")return}s.push({op:c,path:g}),o||(o=!0,queueMicrotask(p))}},h=()=>{for(let c of n)l("write",c)},m={openedForWrite(c){!i&&J(c)!==void 0&&n.add(c)},written(c){i||J(c)===void 0||(n.add(c),clearTimeout(a),a=setTimeout(h,Ke))},closed(c){n.delete(c)&&l("write",c)},madeDirectory:c=>l("mkdir",c),symlinked:c=>l("tree",c),deleted:c=>l("remove",c),moved(c,y){l("remove",c),l("tree",y)}},u=r.truncate.bind(r),_=r.ftruncate.bind(r);return r.truncate=(c,y)=>{u(c,y),typeof c=="string"&&l("write",nr(r,c))},r.ftruncate=(c,y)=>{_(c,y);let g=r.getStream(c)?.path;g&&l("write",g)},{events:m,tracker:{quietly(c){i++;try{c()}finally{i--}},flush(){clearTimeout(a),h(),p()}}}}var W=O;function Qe(r,e){Je(r,e)}function et(r,e){Xe(r,e)}var sr=579,or=r=>r.includes("/__pycache__")||r.endsWith(".pyc");function tt(r,e){let{tracker:t,events:n}=Ze(r,e,or),s={onOpenFile:((o,i)=>{i&sr&&n.openedForWrite(o)}),onWriteToFile:(o=>n.written(o)),onCloseFile:(o=>n.closed(o)),onMakeDirectory:(o=>n.madeDirectory(o)),onMakeSymlink:((o,i)=>n.symlinked(i)),onDeletePath:(o=>n.deleted(o)),onMovePath:((o,i)=>n.moved(o,i))};return Object.assign(r.trackingDelegate,s),t}function _e(r,e){let t=r.split(/\r?\n/),n=t.findIndex(i=>i.trim()===`[${e}]`);if(n<0)return;let s=0,o=[];for(let i of t.slice(n+1)){if(s===0&&/^\s*\[/.test(i))break;s=Math.max(0,s+ir(i)),o.push(i)}return o.join(`
`)}function ir(r){let e=0;return rt(r,0,t=>(t==="["?e++:t==="]"&&e--,!0)),e}function rt(r,e,t,n){let s=e;for(;s<r.length;){let o=r[s];if(o==="#"){for(;s<r.length&&r[s]!==`
`;)s++;continue}if(o==='"'||o==="'"){let a=r.startsWith(o.repeat(3),s)?o.repeat(3):o,d=s+a.length,p="";for(;d<r.length&&!r.startsWith(a,d);)o==='"'&&r[d]==="\\"&&d+1<r.length?(p+=r[d+1],d+=2):p+=r[d++];n?.(p),s=d+a.length;continue}if(!t(o,s))return s;s++}return s}function nt(r,e){let t=new RegExp(`^\\s*${e.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}\\s*=\\s*\\[`,"m").exec(r);if(!t)return[];let n=[],s=1;return rt(r,t.index+t[0].length,o=>(o==="["?s++:o==="]"&&s--,s>0),o=>{s===1&&n.push(o)}),n}var T=r=>r.trim().toLowerCase().replace(/[-_.]+/g,"-"),v="has native code with no WebAssembly (Pyodide) build",A="use pg8000 (pure Python) to reach Postgres.",ar={psycopg2:`${v}; ${A}`,"psycopg2-binary":`${v}; ${A}`,psycopg:`needs the native libpq client library; ${A}`,"psycopg-binary":`${v}; ${A}`,"psycopg-c":`${v}; ${A}`,asyncpg:`opens sockets through asyncio's native event loop, which the browser runtime cannot provide; ${A}`,mysqlclient:"needs the native MySQL client library; use PyMySQL (pure Python).",pycurl:`${v} (it links libcurl); use requests or httpx.`,psutil:`${v} (it reads the operating system's process table).`,greenlet:`${v} (it switches C stacks).`,gevent:`${v} (it needs greenlet and libev).`,uvloop:`${v}; the runtime drives asyncio itself.`,httptools:`${v}; the runtime parses HTTP itself.`,watchfiles:`${v}; the runtime reloads on file changes itself.`,grpcio:`${v}.`,"grpcio-tools":`${v}.`,pyzmq:`${v} (it links libzmq).`,pymssql:`${v} (it links FreeTDS).`,pyodbc:`${v} (it links an ODBC driver manager).`,uwsgi:`${v}; the runtime serves WSGI apps itself.`,"mod-wsgi":`${v}; the runtime serves WSGI apps itself.`,torch:`${v}; PyTorch training runs on the runtime's WebGPU torch module (PRD 31 phase 7) or in a container.`,torchvision:`${v}.`,torchaudio:`${v}.`,tensorflow:`${v}.`,"tensorflow-cpu":`${v}.`,jaxlib:`${v}.`},dr=new Set(["uvicorn","gunicorn","hypercorn","waitress","daphne","granian","fastapi-cli"]);function st(r){let e=T(r),t=ar[e];return t&&`"${e}" ${t}`}var ot=r=>st(r)??`"${T(r)}" has no pure-Python or Pyodide wheel (a native-only package); it cannot be installed in the browser runtime.`,cr=/\s+--?[A-Za-z][\w-]*(?:[=\s][\s\S]*)?$/;function Z(r){let e=r.replace(/(^|\s)#.*$/,"").replace(cr,"").trim();if(!e||e.startsWith("-"))return;if(/^[a-z+]+:\/\//i.test(e)||e.endsWith(".whl")){let n=e.split("/").pop().split("#")[0];return{name:T(n.split("-")[0]),spec:e}}let t=/^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(e);if(t)return{name:T(t[1]),spec:e}}function lr(r){let e=[],t=[];for(let n of r.replace(/\\\r?\n/g," ").split(/\r?\n/)){let s=/^\s*(?:-r|--requirement)[\s=]+(\S+)/.exec(n);s&&t.push(s[1]);let o=Z(n);o&&e.push(o)}return{requirements:e,includes:t}}function pr(r){let e=_e(r,"project"),t=e===void 0?[]:nt(e,"dependencies");if(t.length)return t.map(Z).filter(o=>!!o);let n=_e(r,"tool.poetry.dependencies");if(n===void 0)return[];let s=[];for(let o of n.split(/\r?\n/)){let i=/^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(o);i&&T(i[1])!=="python"&&s.push({name:T(i[1]),spec:i[1]})}return s}function Q(r,e,t=new Set){let n=k(e);if(t.has(n))return[];t.add(n);let s=r(n);if(s===void 0)throw new Error(`Could not open requirements file: ${e}`);let{requirements:o,includes:i}=lr(s);return[...o,...i.flatMap(a=>Q(r,R(S(n),a),t))]}function ke(r,e){let t=w(e,"requirements.txt");if(r(t)!==void 0)return Q(r,t);let n=r(w(e,"pyproject.toml"));return n===void 0?[]:pr(n)}function it(r,e=new Set){let t={install:[],provided:[],declined:[]},n=new Set;for(let s of r){if(n.has(s.name))continue;n.add(s.name);let o=st(s.name);e.has(s.name)||dr.has(s.name)?t.provided.push(s.name):o?t.declined.push({name:s.name,reason:o}):t.install.push(s)}return t}var be=r=>import(r);var ve=(r,e)=>r===e||r.startsWith(e==="/"?"/":`${e}/`);function fr(r,e,t){let n=k(e.root??`/opt/bfwc-extensions/${t}`);if(ve(n,E)||ve(E,n))throw new Error(`Python extension ${r.moduleUrl}: root ${n} overlaps the project (${E}); extensions are installed outside it.`);return n}function ur(r,e,t){let n=w(e,t);if(t.startsWith("/")||!ve(n,e)||n===e)throw new Error(`Python extension ${r.moduleUrl}: file "${t}" is outside its root ${e}.`);return n}async function at(r,e,t=be){let n=new Set,s=new Set;for(let[o,i]of e.entries()){let d=(await t(i.moduleUrl))[i.exportName];if(typeof d!="function")throw new Error(`Python extension ${i.moduleUrl} has no function export "${i.exportName}".`);let p=await d()??{},l=Object.entries(p.files??{}),h=l.length?fr(i,p,o):void 0,m=l.map(([u,_])=>[ur(i,h,u),_]);for(let[u,_]of Object.entries(p.jsModules??{}))r.registerJsModule(u,_);for(let[u,_]of m)r.FS.mkdirTree(u.slice(0,u.lastIndexOf("/"))||"/"),r.FS.writeFile(u,_);h&&r.runPython(`import sys
if ${JSON.stringify(h)} not in sys.path: sys.path.insert(0, ${JSON.stringify(h)})`);for(let u of p.provides??[])n.add(T(u));for(let u of p.imports??(p.provides??[]).map(_=>_.replace(/-/g,"_")))s.add(u)}return{packages:n,imports:s}}function hr(r){let e={};for(let[t,n]of r){let s=t.toLowerCase(),o=e[s];e[s]=o===void 0?n:Array.isArray(o)?[...o,n]:[o,n]}return e}var mr=r=>JSON.stringify(Object.entries(r.headers??{}));function dt(r){let e=r.handle,t=r.disconnect,n=r.close,s={interface:r.interface,app:String(r.label),port:Number(r.port)},o=1;return{spec:s,handle:a=>new Promise((d,p)=>{let l=o++,h,m=!1,u={head(_,c){h=V(()=>{m||t(l)}),d({status:_,headers:hr(JSON.parse(c)),body:h.stream})},chunk(_){if(!(!h||h.push(_.slice())))return h.ready()},end(_){m=!0,_?h?.fail(new Error(_)):h?.end()}};e(l,a.method,a.url,mr(a),a.body??void 0,u).then(()=>{h||p(new Error("The Python app finished without a response."))},_=>{h?h.fail(_):p(_)})}),async close(){try{await n()}finally{r.destroy?.()}}}}async function ct(r,e){let t=r.pyimport("bfwc.serve").start_server;return dt(await t(e.interface,e.app,e.port,!!e.factory,e.appDir))}async function lt(r){let e=r.pyimport("bfwc.serve").start_requested;return dt(await e())}function yr(r){let e=[];for(let t of r.matchAll(/(?:pure Python 3 wheel|pure Python wheel|wheel compatible with Pyodide)[^:'"]*:?\s*((?:['"][^'"]+['"](?:,\s*)?)+)/gi))for(let n of t[1].matchAll(/['"]([^'"]+)['"]/g))e.push(T(n[1].split(/[<>=!~;[ ]/)[0]));return[...new Set(e)]}var gr=r=>r instanceof Error?r.message:String(r);async function pt(r,e,t){let n=r.toPy(t);try{await r.runPythonAsync(`import micropip
${e}`,{globals:n})}finally{n.destroy?.()}}async function ee(r,e,t={}){let n=it(e,t.provided),s={installed:[],provided:n.provided,declined:[...n.declined]},o=n.install;if(!o.length)return s;let i=t.log??(()=>{});await r.loadPackage("micropip",{messageCallback:()=>{},errorCallback:i});let a=t.indexUrls?.length?[...t.indexUrls]:void 0;for(;;)try{return await pt(r,"await micropip.install(specs, index_urls=index_urls)",{specs:o.map(d=>d.spec),index_urls:a}),s.installed.push(...o.map(d=>d.name)),s}catch(d){let p=yr(gr(d)).filter(m=>!s.declined.some(u=>u.name===m));if(!p.length)throw d;for(let m of p)s.declined.push({name:m,reason:ot(m)});let l=new Set(o.filter(m=>p.includes(m.name)).map(m=>m.name)),h=p.filter(m=>!l.has(m));for(let m of h)await pt(r,'micropip.add_mock_package(name, "0.0.0")',{name:m});if(o=o.filter(m=>!l.has(m.name)),!o.length)return s}}function ft(r){let e=[];r.installed.length&&e.push(`Successfully installed ${r.installed.join(" ")}`),r.provided.length&&e.push(`Provided by the runtime (not installed): ${r.provided.join(" ")}`);for(let{reason:t}of r.declined)e.push(`Declined: ${t}`);return e}var _r=new TextDecoder;function xe(r,e){return t=>{let n=R(e,t);if(!(!r.FS.analyzePath(n).exists||r.FS.isDir(r.FS.stat(n).mode)))return _r.decode(r.FS.readFile(n))}}var ht=r=>r.map(Z).filter(e=>!!e),mt=r=>[r.PIP_INDEX_URL,...(r.PIP_EXTRA_INDEX_URL??"").split(/\s+/)].filter(e=>!!e);async function we(r,e,t,n){let s=r.toPy({kind:e,target:t,argv:[...n]});try{let o=await r.runPythonAsync(`from bfwc.run import run_main
run_main(kind, target, argv)`,{globals:s});return o==="serve"?"serve":typeof o=="number"?o:0}finally{s.destroy?.()}}async function ut(r,e,t){if(e)try{let n=r.pyimport("pyodide.code").find_imports,s=n(e),o=s.toJs?.()??[];s.destroy?.();let i=o.filter(a=>!t.provided.imports.has(a.split(".")[0]));if(!i.length)return;await r.loadPackagesFromImports(i.map(a=>`import ${a}`).join(`
`),{messageCallback:()=>{},errorCallback:a=>t.io.stderr(`${a}
`)})}catch(n){t.io.stderr(`${n instanceof Error?n.message:String(n)}
`)}}async function kr(r,e,t){let n=i=>t.io.stderr(`${i}
`),s=i=>i.declined.forEach(({reason:a})=>n(`Declined: ${a}`));for(let i of t.installs)try{s(await ee(r,ht(i.specs),{indexUrls:i.indexUrls,log:n,provided:t.provided.packages}))}catch(a){n(`Warning: could not repeat this session's earlier pip install of ${i.specs.join(" ")}: ${a instanceof Error?a.message.trim().split(`
`).pop():String(a)}`)}let o=ke(xe(r,t.cwd),e);o.length&&s(await ee(r,o,{indexUrls:mt(t.env),log:n,provided:t.provided.packages})),r.pyimport("bfwc.threads").install()}async function vr(r,e,t){let n=xe(r,t.cwd),s=e.projects.flatMap(p=>{let l=R(t.cwd,p),h=ke(n,l);return h.length||t.io.stderr(`${p}: no dependencies declared (pyproject.toml [project] dependencies or requirements.txt); its own code runs from the project directory as is.
`),h}),o=[...ht(e.packages),...e.files.flatMap(p=>Q(n,R(t.cwd,p))),...s],i=[...e.indexUrls,...mt(t.env)],a=await ee(r,o,{indexUrls:i,log:p=>t.io.stderr(`${p}
`),provided:t.provided.packages});for(let p of ft(a))(p.startsWith("Declined")?t.io.stderr:t.io.stdout)(`${p}
`);let d=o.filter(p=>a.installed.includes(p.name)).map(p=>p.spec);return d.length&&t.io.installed?.({specs:d,indexUrls:i}),a.declined.length?1:0}async function yt(r,e,t){let n=a=>({kind:"exited",code:a});if(e.kind==="install")return r.pyimport("bfwc.threads").install(),n(await vr(r,e,t));let s=e.kind==="serve"&&e.server.appDir?R(t.cwd,e.server.appDir):t.cwd;if(await kr(r,s,t),e.kind==="serve")return{kind:"serving",server:await ct(r,e.server)};let o=xe(r,t.cwd),i;return e.kind==="script"?(await ut(r,o(e.path),t),i=await we(r,"script",e.path,e.argv)):e.kind==="code"?(await ut(r,e.code,t),i=await we(r,"code",e.code,e.argv)):i=await we(r,"module",e.module,e.argv),i==="serve"?{kind:"serving",server:await lt(r)}:n(i)}var $=class{constructor(e,t){f(this,"kind",e);f(this,"post",t);f(this,"ends",new Map)}owns(e){return e.type===`${this.kind}-data`||e.type===`${this.kind}-ack`||e.type===`${this.kind}-close`}get size(){return this.ends.size}add(e,t){let{kind:n}=this;this.ends.set(e,t),t.manualFlowControl(),t.onData(s=>this.post({type:`${n}-data`,connId:e,data:s})),t.onConsumed(s=>this.post({type:`${n}-ack`,connId:e,bytes:s})),t.onClose(()=>{this.ends.delete(e)&&this.post({type:`${n}-close`,connId:e})})}receive(e){let t=this.ends.get(e.connId);e.type===`${this.kind}-data`?t?.send(e.data):e.type===`${this.kind}-ack`?t?.consumed(e.bytes):this.hangUp(e.connId)}hangUp(e){let t=this.ends.get(e);this.ends.delete(e),t?.close()}closeAll(e=!1){let t=[...this.ends.keys()];for(let n of t)this.hangUp(n),e&&this.post({type:`${this.kind}-close`,connId:n})}};var br=new Set(["socket-data","socket-ack","socket-close","dial-result","dial-data","dial-ack","dial-close"]);function wr(r){return br.has(r.type)}function gt(r){let e=xr(r);return{dial:t=>e.dial(t),receive(t){return!wr(t)||!t.type.startsWith("dial")?!1:(e.receive(t),!0)}}}function xr(r){let e=new $("socket",r),t=new $("dial",r),n=new Map,s=1,o=i=>{let a=s++;return r({type:"dial",connId:a,...i}),new Promise(d=>{n.set(a,p=>{if(!p)return d(void 0);let[l,h]=F();t.add(a,l),d(h)})})};return{upgraded(i,a,d){if(!d)return r({type:"socket-close",connId:i});let[p,l]=F();e.add(i,p),d(a,l)},accepted(i,a){if(!a)return r({type:"socket-close",connId:i});e.add(i,ce(a.accept))},dial:i=>o({port:i}),dialUpgrade:(i,a)=>o({port:i,upgrade:a}),receive(i){if(i.type==="dial-result"){let a=n.get(i.connId);return n.delete(i.connId),a?.(i.ok)}if(e.owns(i))return e.receive(i);if(t.owns(i))return t.receive(i)}}}var te=class{constructor(e,t,n=65536){f(this,"channel",e);f(this,"highWaterMark",n);f(this,"queue",[]);f(this,"unacked",0);f(this,"ended",!1);e.manualFlowControl(),e.onData(s=>{this.queue.push(s),t()}),e.onConsumed(s=>{this.unacked=Math.max(0,this.unacked-s),this.unacked<=this.highWaterMark&&t()}),e.onClose(()=>{this.ended=!0,t()})}get writable(){return this.unacked<=this.highWaterMark}tryRecv(e){let t=this.queue.shift();if(!t)return this.ended?null:void 0;let n=t.byteLength>e?t.subarray(0,e):t;return n!==t&&this.queue.unshift(t.subarray(e)),this.channel.closed||this.channel.consumed(n.byteLength),n}send(e){this.channel.send(e),this.unacked+=e.byteLength}close(){this.ended=!0,this.queue.length=0,this.channel.close()}};var Sr=new Set(["localhost","127.0.0.1","::1","0.0.0.0",""]),_t=r=>{let e=r.wakeReader;r.wakeReader=void 0,e?.();for(let t of r.wakeSenders.splice(0))t()};function Er(r,e=65536){let t=new Map,n=1,s=o=>{let i=t.get(o);if(!i)throw new Error(`Bad file descriptor: connection ${o} is closed.`);return i};return{async connect(o,i){if(!Sr.has(o.toLowerCase()))throw new Error(`connect ECONNREFUSED ${o}:${i} (only localhost is reachable in the browser runtime)`);let a=await r(i);if(!a)throw new Error(`connect ECONNREFUSED ${o}:${i}`);let d=n++,p={wakeSenders:[]},l=Object.assign(p,{endpoint:new te(a,()=>_t(p),e)});return t.set(d,l),d},async send(o,i){let a=s(o),{endpoint:d}=a;if(d.ended)throw new Error("Broken pipe: the connection is closed.");for(d.send(i);!d.writable&&!d.ended;)await new Promise(p=>a.wakeSenders.push(p))},async recv(o,i){let a=s(o);for(;;){let d=a.endpoint.tryRecv(i);if(d!==void 0)return d;await new Promise(p=>a.wakeReader=p)}},close(o){let i=t.get(o);i&&(i.endpoint.close(),_t(i),t.delete(o))}}}function kt(r){let e=gt(r);return{transport:Er(t=>e.dial(t)),receive:t=>e.receive(t)}}var Tr="_bfwc_tcp",re="timeout",vt=r=>new Promise(e=>setTimeout(()=>e(re),r));function Rr(r){let e=new Map;return{async connect(t,n,s){let o=r.connect(t,n);if(s==null)return o;let i=await Promise.race([o,vt(s)]);if(i===re)throw o.then(a=>r.close(a),()=>{}),new Error("timed out");return i},send:(t,n)=>Promise.resolve(r.send(t,n.slice())),async recv(t,n,s){let o=e.get(t)??r.recv(t,n);e.set(t,o);let i=s==null?await o:await Promise.race([o,vt(s)]);return i===re?re:(e.delete(t),i??void 0)},shutdown:t=>r.shutdown?.(t),close(t){e.delete(t),r.close(t)}}}function bt(r,e){r.registerJsModule(Tr,Rr(e)),r.runPython(`import bfwc.vsocket
bfwc.vsocket.install()`)}var wt=r=>typeof r=="object"&&r!==null?r.type:void 0;var xt=r=>wt(r)==="checkpoint"||wt(r)==="training-saved-ack";var Ir="_bfwc_training",Cr=50,Or=12e4;function*Pt(r,e,t=""){for(let n of r.readdir(e)){if(n==="."||n==="..")continue;let s=`${e}/${n}`,o=t?`${t}/${n}`:n,{mode:i}=r.lstat(s);r.isLink(i)||(r.isDir(i)?yield*Pt(r,s,o):r.isFile(i)&&(yield[o,s]))}}var Ar=r=>r.analyzePath(U).exists?[...Pt(r,U)]:[];function St(r){let e=!1,t,n=0,s=0,o=new Map;async function i(a=!1){if(!t)return{ok:!1,error:"Not a training process.",confirmed:!1};let{py:d,options:p}=t,l=++n,h;try{if(h=Ar(d.FS),a&&h.length===0)return{ok:!0,confirmed:!1};for(let[u,_]of h){let c=d.FS.readFile(_);r({type:"training-artifact",saveId:l,path:u,bytes:c},[c.buffer])}}catch(u){return{ok:!1,error:`Could not read the artifacts: ${u instanceof Error?u.message:String(u)}`,confirmed:!1}}let m=p.acks?new Promise(u=>{o.set(l,u),setTimeout(()=>o.get(l)===u&&(o.delete(l),u({ok:!1,error:"The page did not acknowledge the save.",confirmed:!1})),Or)}):void 0;return r({type:"training-saved",saveId:l,files:h.length}),m??{ok:!0,confirmed:!1}}return{receive(a){return xt(a)?a.type==="checkpoint"?(e=!0,!0):(o.get(a.saveId)?.(a.superseded?{ok:!0,confirmed:!1,superseded:!0}:{ok:a.ok,error:a.error,confirmed:a.ok}),o.delete(a.saveId),!0):!1},install(a,d){t={py:a,options:d,cell:d.flag?new Int32Array(d.flag):void 0};let p=t.cell;a.registerJsModule(Ir,{checkpoint_requested:()=>e||p!==void 0&&Atomics.load(p,0)!==0,should_yield:()=>{if(p||e)return!1;let l=Date.now();return l-s<Cr?!1:(s=l,!0)},tick:()=>new Promise(l=>setTimeout(l,0)),save:()=>i().then(l=>({error:l.ok?"":l.error??"The save failed.",confirmed:l.confirmed}))})},async saveAtExit(a){if(!t)return;let d=await i(!0);d.ok||a(`bfwc.training: the artifacts were not saved: ${d.error??"unknown error"}
`)}}}var Nr=r=>`[Errno 98] error while attempting to bind on address ('0.0.0.0', ${r}): address already in use
`,Dr=r=>/fatal error/i.test(r instanceof Error?r.message:String(r));function Et(r){let e=[],t=new TextDecoder,n=r.tcp?void 0:kt(r.post),s=r.tcp??n.transport,o=St((a,d)=>r.post(a,d)),i=a=>e.push(...a.split(/(?<=\n)/).filter(Boolean));return Ce(r.post,a=>{async function d(l,h){let m={...l.env,PYTHONDONTWRITEBYTECODE:"1",PYTHONUNBUFFERED:"1",PWD:W(l.cwd)},u=await r.loadPyodide({indexURL:l.python?.indexURL,env:m}),_=C=>({write:Pe=>(a.io[C](Pe.slice()),Pe.length),isatty:!1});u.setStdout(_("stdout")),u.setStderr(_("stderr")),u.setStdin({stdin:()=>e.shift()??null,isatty:!1}),qe(u),bt(u,s);let c=l.python?.training;c&&o.install(u,c);let y=await at(u,l.python?.extensions??[],r.importModule??be);Qe(h,u.FS);let g=tt(u.FS,C=>{a.exited||r.post({type:"fs",ops:C})});a.mounted({apply:C=>g.quietly(()=>et(u.FS,C)),flush:()=>g.flush()});let b=u.pyimport("bfwc.run").bootstrap,P=u.toPy(m);try{b(P,W(l.cwd))}finally{P.destroy?.()}return{py:u,provided:y}}async function p(l,h,m){let{py:u,provided:_}=await d(l,m);if(a.exited)return{kind:"exited",code:0};let c=await yt(u,h,{cwd:W(l.cwd),env:l.env,io:{stdout:a.io.stdout,stderr:a.io.stderr,installed:g=>r.post({type:"python-installed",...g})},installs:l.python?.installs??[],provided:_});if(c.kind==="exited")return o.saveAtExit(a.io.stderr).then(()=>c);let y=c.server;return{kind:"serving",server:{port:y.spec.port,handle:Mr(y,a),close:()=>y.close()},banner:`Serving ${y.spec.interface.toUpperCase()} app ${y.spec.app} on http://localhost:${y.spec.port} (request-driven)
`}}return{addressInUse:Nr,plan(l){let h=He(l.command,l.args,l.env);if(!h.ok)return{ok:!1,message:`${l.command}: ${h.reason}
`,code:2};let m=Ve(h.invocation,W);return{ok:!0,port:m.kind==="serve"?m.server.port:void 0,run:u=>p(l,m,u)}},stdin:l=>i(l===null?t.decode():typeof l=="string"?l:t.decode(l,{stream:!0})),receive:l=>o.receive(l)||!!n?.receive(l)}})}function Mr(r,e){return t=>r.handle(t).catch(n=>{throw Dr(n)&&(e.io.stderr(`${n instanceof Error?n.message:String(n)}
`),e.exit(1)),n})}var Tt=globalThis,Lr=Et({post:(r,e)=>Tt.postMessage(r,e),loadPyodide:r=>Se(r)});Tt.addEventListener("message",r=>Lr.receive(r.data));})();
