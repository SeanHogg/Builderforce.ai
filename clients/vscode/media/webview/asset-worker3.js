"use strict";(()=>{var Qt=Object.defineProperty;var Be=r=>{throw TypeError(r)};var Zt=(r,e,t)=>e in r?Qt(r,e,{enumerable:!0,configurable:!0,writable:!0,value:t}):r[e]=t;var l=(r,e,t)=>Zt(r,typeof e!="symbol"?e+"":e,t),er=(r,e,t)=>e.has(r)||Be("Cannot "+t);var qe=(r,e,t)=>e.has(r)?Be("Cannot add the same private member more than once"):e instanceof WeakSet?e.add(r):e.set(r,t);var We=(r,e,t)=>(er(r,e,"access private method"),t);var tr="314.0.7",rr=`https://cdn.jsdelivr.net/pyodide/v${tr}/full/`,F,nr=r=>r.endsWith("/")?r:`${r}/`;async function sr(r){let e=globalThis;if(typeof e.importScripts=="function")try{if(e.importScripts(`${r}pyodide.js`),e.loadPyodide)return e.loadPyodide}catch{}return(await import(`${r}pyodide.mjs`)).loadPyodide}async function $e(r={}){let e=nr(r.indexURL??rr);if(F?.indexURL!==e){let n=sr(e);F={indexURL:e,load:n},n.catch(()=>{F?.load===n&&(F=void 0)})}let t=()=>{};return(await F.load)({indexURL:e,env:r.env,stdout:t,stderr:t})}var or=/^(?:[^/]|$)|\/\/|\/\.\.?(?:\/|$)|[\s\S]\/$|\\/;function _(r){if(!or.test(r))return r;let e=[];for(let t of r.replace(/\\/g,"/").split("/"))!t||t==="."||(t===".."?e.pop():e.push(t));return"/"+e.join("/")}function P(r){let e=_(r),t=e.lastIndexOf("/");return t<=0?"/":e.slice(0,t)}function v(...r){return _(r.join("/"))}function C(r,e){return e.startsWith("/")?_(e):v(r,e)}var S=class{constructor(e){l(this,"bytes");this.bytes=e}},ge=64*1024*1024,He=new TextEncoder,je=new TextDecoder,ir=/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;function Ge(r){let e=r.isWellFormed;return e?e.call(r):!ir.test(r)}function K(r){let e=0;for(let t=0;t<r.length;t++){let n=r.charCodeAt(t);n<128?e+=1:n<2048?e+=2:n>=55296&&n<=56319&&t+1<r.length&&(r.charCodeAt(t+1)&64512)===56320?(e+=4,t++):e+=3}return e}function V(r,e){let t=new Uint8Array(r.byteLength+e.byteLength);return t.set(r,0),t.set(e,r.byteLength),t}var ye=r=>r.length*2,z=class{constructor(e=ge){l(this,"budget");l(this,"decoded",new Map);l(this,"cached",0);this.budget=e}encode(e){return typeof e=="string"&&Ge(e)?new S(He.encode(e)):e}read(e,t){let n=this.decoded.get(e);if(n!==void 0)return this.decoded.delete(e),this.decoded.set(e,n),n;let s=je.decode(t.bytes);return this.remember(e,s),s}append(e,t,n){return this.forget(e),typeof n!="string"?V(t.bytes,n):Ge(n)?new S(V(t.bytes,He.encode(n))):je.decode(t.bytes)+n}forget(e){let t=this.decoded.get(e);t!==void 0&&(this.decoded.delete(e),this.cached-=ye(t))}cachedBytes(){return this.cached}remember(e,t){let n=ye(t);if(!(n>this.budget)){for(let[s,o]of this.decoded){if(this.cached+n<=this.budget)break;this.decoded.delete(s),this.cached-=ye(o)}this.decoded.set(e,t),this.cached+=n}}};var U={file:()=>!1,dir:()=>!1,explicitDir:()=>!1,names:()=>[],read:()=>{},size:()=>{},version:()=>{},mtime:()=>{},files:()=>[],order:()=>[],explicitDirs:()=>[],replace:()=>{},remove:()=>{},removeExplicit:()=>{},pending:0,retained:!1},be=1,_e=2,Ve=65536,ar=8192,Y=class{constructor(e,t,n){l(this,"pack");l(this,"versionBase");l(this,"mountedAt");l(this,"taken",new Map);l(this,"removedDirs",new Set);l(this,"decoded",new Map);l(this,"memo",new Map);l(this,"dirMemo",new Map);l(this,"namesMemo",new Map);this.pack=e,this.versionBase=t,this.mountedAt=n,e.pending===0&&e.release()}get pending(){return this.pack.pending}get retained(){return this.pack.retained}file(e){return this.liveIndex(e)>=0}dir(e){let t=this.dirMemo.get(e);if(t!==void 0)return t;let{fileCount:n}=this.pack,s=e==="/"?"/":e+"/",o=this.search(n,this.total,e)>=0||this.hasBelow(0,n,s)||this.hasBelow(n,this.total,s);return this.dirMemo.size>=Ve&&(this.dirMemo=new Map),this.dirMemo.set(e,o),o}explicitDir(e){let t=this.search(this.pack.fileCount,this.total,e);return t>=0&&!this.removedDirs.has(t)}names(e){let t=this.namesMemo.get(e);if(t)return t.slice();let n=e==="/"?"/":e+"/",s=new Set;this.collect(this.pack.fileCount,this.total,n,s),this.collect(0,this.pack.fileCount,n,s);let o=[...s];return this.namesMemo.size>=ar&&(this.namesMemo=new Map),this.namesMemo.set(e,o),o.slice()}read(e){let t=this.liveIndex(e);if(t<0)return;let n=this.decoded.get(t);return n===void 0&&(n=this.pack.read(t),this.decoded.set(t,n),this.pack.settle()),n}size(e){let t=this.liveIndex(e);if(t<0)return;let n=this.pack.size(t);if(n!==void 0)return n;let s=this.read(e);return typeof s=="string"?K(s):s.byteLength}version(e){let t=this.liveIndex(e);return t<0?void 0:this.versionBase+t+1}mtime(e){return this.liveIndex(e)<0?void 0:this.mountedAt}files(){let e=this.pack.allPaths(),t=[];for(let n=0;n<this.pack.fileCount;n++)this.taken.has(n)||t.push(e[n]);return t}order(){let e=this.pack.allPaths(),t=[];for(let n=0;n<this.pack.fileCount;n++)this.taken.get(n)!==_e&&t.push(e[n]);return t}explicitDirs(){let e=this.pack.allPaths(),t=[];for(let n=this.pack.fileCount;n<this.total;n++)this.removedDirs.has(n)||t.push(e[n]);return t}replace(e){this.take(e,be)}remove(e){this.take(e,_e)}removeExplicit(e){let t=this.search(this.pack.fileCount,this.total,e);t>=0&&this.removedDirs.add(t)}get total(){return this.pack.fileCount+this.pack.dirCount}take(e,t){let n=this.indexOf(e);if(n<0)return;let s=this.taken.get(n);s===_e||s===be&&t===be||(this.taken.set(n,t),s===void 0&&(this.decoded.delete(n)||this.pack.settle()))}indexOf(e){let t=this.memo.get(e);if(t!==void 0)return t;let n=this.search(0,this.pack.fileCount,e);return this.memo.size>=Ve&&(this.memo=new Map),this.memo.set(e,n),n}liveIndex(e){let t=this.indexOf(e);return t>=0&&!this.taken.has(t)?t:-1}search(e,t,n){let s=this.lowerBound(e,t,n);return s<t&&this.pack.path(s)===n?s:-1}lowerBound(e,t,n){let s=e,o=t;for(;s<o;){let i=s+o>>>1;this.pack.path(i)<n?s=i+1:o=i}return s}endOfRun(e,t,n){let s=e,o=t;for(;s<o;){let i=s+o>>>1;this.pack.path(i).startsWith(n)?s=i+1:o=i}return s}hasBelow(e,t,n){let s=this.lowerBound(e,t,n);return s<t&&this.pack.path(s).startsWith(n)}collect(e,t,n,s){let o=this.lowerBound(e,t,n);for(;o<t;){let i=this.pack.path(o);if(!i.startsWith(n))return;let a=i.indexOf("/",n.length);a<0?(s.add(i.slice(n.length)),o++):(s.add(i.slice(n.length,a)),o=this.endOfRun(o,t,i.slice(0,a+1)))}}};var J=class{constructor(e,t,n){l(this,"files");l(this,"children");l(this,"explicit");l(this,"layer",U);l(this,"materialised",new Set);l(this,"hasFile",e=>this.files.has(e)||this.layer.file(e));l(this,"hasDir",e=>this.children.has(e)||!this.materialised.has(e)&&this.layer.dir(e));l(this,"isExplicit",e=>this.explicit.has(e)||this.layer.explicitDir(e));l(this,"entriesOf",e=>{let t=this.children.get(e);if(t||this.materialised.has(e)||!this.layer.dir(e))return t;let n=new Set(this.layer.names(e));return this.children.set(e,n),this.materialised.add(e),n});this.files=e,this.children=t,this.explicit=n}mount(e,t){if(this.layer===U&&this.files.size===0&&this.explicit.size===0&&this.children.size===1&&this.children.get("/").size===0)return this.layer=new Y(e,t,Date.now()),this.children.set("/",new Set(this.layer.names("/"))),this.materialised.add("/"),e.fileCount}stats(){let e=this.layer.pending;for(let t of this.files.values())typeof t=="function"&&e++;return{pendingLazy:e,packRetained:this.layer.retained}}markExplicit(e){this.isExplicit(e)||this.explicit.add(e)}dropExplicit(e){this.explicit.delete(e),this.layer.removeExplicit(e)}gone(e){this.layer!==U&&this.materialised.add(e)}names(e){return this.materialised.has(e)?[]:this.layer.names(e)}retire(e,t){let n=this.files.get(e);typeof n=="function"&&n.drop?.(),t==="remove"?this.layer.remove(e):this.layer.replace(e)}read(e){return this.layer.read(e)}size(e){return this.layer.size(e)}version(e){return this.layer.version(e)}mtime(e){return this.layer.mtime(e)}mountedFiles(){return this.layer.files()}orderedFiles(){if(this.layer===U)return[...this.files.keys()];let e=this.layer.order(),t=new Set(e);return[...e,...[...this.files.keys()].filter(n=>!t.has(n))]}orderedExplicit(){return[...this.layer.explicitDirs(),...this.explicit]}};var R=class{constructor(e,t){l(this,"buf");l(this,"used");this.used=e.byteLength+t.byteLength,this.buf=new Uint8Array(this.used),this.buf.set(e,0),this.buf.set(t,e.byteLength)}get byteLength(){return this.used}get capacity(){return this.buf.byteLength}append(e){let t=this.used+e.byteLength;if(t>this.buf.byteLength){let n=cr(t,this.buf.byteLength*2);n.set(this.buf.subarray(0,this.used),0),this.buf=n}this.buf.set(e,this.used),this.used=t}release(){return this.used===this.buf.byteLength?this.buf:this.buf.slice(0,this.used)}};function cr(r,e){let t=Math.max(r,e);if(t===r)return new Uint8Array(r);try{return new Uint8Array(t)}catch(n){if(!(n instanceof RangeError))throw n;return new Uint8Array(r)}}function dr(r,e){for(let t=P(e);t!=="/";t=P(t))if(r.hasFile(t))throw new Error(`ENOTDIR: not a directory, '${t}'`)}var X=new TextEncoder;function Z(r,e){return typeof r=="string"&&typeof e=="string"?r+e:V(typeof r=="string"?X.encode(r):r,typeof e=="string"?X.encode(e):e)}var lr=new TextDecoder,Q,ze,B=class{constructor(e={}){qe(this,Q);l(this,"files",new Map);l(this,"versions",new Map);l(this,"mtimes",new Map);l(this,"children",new Map([["/",new Set]]));l(this,"explicit",new Set);l(this,"base",new J(this.files,this.children,this.explicit));l(this,"listeners",new Map);l(this,"queued",[]);l(this,"dispatching",!1);l(this,"clock",0);l(this,"text");l(this,"content",e=>{let t=this.files.get(e);if(t===void 0)return this.base.read(e);if(t instanceof R){let s=t.release();return this.files.set(e,s),s}if(t instanceof S)return this.text.read(e,t);if(typeof t!="function")return t;let n=t();return this.store(e,n),n});l(this,"store",(e,t)=>{this.text?.forget(e),this.files.set(e,this.text&&typeof t!="function"?this.text.encode(t):t)});this.text=e.textAsBytes?new z(e.decodedCacheBytes??ge):void 0}writeFile(e,t){let n=_(e);if(n==="/"||this.base.hasDir(n))throw new Error(`EISDIR: illegal operation on a directory, open '${n}'`);let s=!this.base.hasFile(n);this.files.has(n)||this.link(n),this.base.retire(n,"replace"),this.store(n,t),this.versions.set(n,++this.clock),this.mtimes.set(n,Date.now()),this.emit({type:"write",path:n,created:s})}appendFile(e,t){let n=_(e);if(!this.base.hasFile(n)){this.writeFile(n,t);return}let s=this.files.get(n),o=We(this,Q,ze).call(this,n,s,t);this.files.has(n)||this.link(n),this.base.retire(n,"replace"),o instanceof R?(this.text?.forget(n),this.files.set(n,o)):o instanceof S?this.files.set(n,o):this.store(n,o),this.versions.set(n,++this.clock),this.mtimes.set(n,Date.now());let i=t;typeof t!="string"&&(i=new Uint8Array(t.byteLength),i.set(t,0)),this.emit({type:"write",path:n,created:!1,appended:i})}readFile(e){return this.content(_(e))}readText(e){let t=this.readFile(e);if(t!==void 0)return typeof t=="string"?t:lr.decode(t)}isFile(e){return this.base.hasFile(_(e))}isDirectory(e){return this.base.hasDir(_(e))}exists(e){return this.isFile(e)||this.isDirectory(e)}mkdir(e){let t=_(e);if(this.base.hasFile(t))throw new Error(`EEXIST: file already exists, mkdir '${t}'`);if(t==="/")return;let n=this.base.hasDir(t),s=n&&!this.base.isExplicit(t);if(this.ensureDir(t),this.base.markExplicit(t),n){s&&this.emit({type:"mkdir",path:t,promoted:!0},!0);return}this.emit({type:"mkdir",path:t})}seed(e,t=[]){for(let s of t){let o=_(s);if(o!=="/"){if(this.base.hasFile(o))throw new Error(`EEXIST: file already exists, mkdir '${o}'`);this.ensureDir(o),this.base.markExplicit(o)}}let n=Date.now();for(let[s,o]of e){let i=_(s);if(i==="/"||this.base.hasDir(i))throw new Error(`EISDIR: illegal operation on a directory, open '${i}'`);this.files.has(i)||this.link(i),this.base.retire(i,"replace"),this.store(i,o),this.versions.set(i,++this.clock),this.mtimes.set(i,n)}}mountPack(e){let t=this.base.mount(e,this.clock);if(t!==void 0)this.clock+=t;else{let{files:n,dirs:s}=e.unpack();this.seed(n,s)}}mountStats(){return this.base.stats()}heldContent(){let e={stringChars:0,encodedBytes:0,binaryBytes:0,cachedBytes:this.text?.cachedBytes()??0};for(let t of this.files.values())typeof t=="string"?e.stringChars+=t.length:t instanceof R?e.binaryBytes+=t.capacity:t instanceof S?e.encodedBytes+=t.bytes.byteLength:t instanceof Uint8Array&&(e.binaryBytes+=t.byteLength);return e}readdir(e){let t=_(e);return[...this.children.get(t)??this.base.names(t)].sort()}entries(e){let t=_(e);return this.readdir(t).map(n=>({name:n,kind:this.base.hasDir(v(t,n))?"directory":"file"}))}rename(e,t){let n=_(e),s=_(t);if(n===s)return;if(!this.exists(n))throw new Error(`ENOENT: no such file or directory, rename '${n}' -> '${s}'`);if(this.exists(s))throw new Error(`EEXIST: file already exists, rename '${n}' -> '${s}'`);if(s.startsWith(n+"/"))throw new Error(`EINVAL: cannot move '${n}' into itself`);if(dr(this.base,s),this.base.hasFile(n)){let c=this.content(n);this.removeFile(n),this.writeFile(s,c);return}let o=n+"/",i=this.base.orderedFiles().filter(c=>c.startsWith(o)).map(c=>[c,this.content(c)]),a=this.base.orderedExplicit().filter(c=>c===n||c.startsWith(o));this.rm(n),this.mkdir(s);for(let c of a)this.mkdir(s+c.slice(n.length));for(let[c,f]of i)this.writeFile(s+c.slice(n.length),f)}list(){return[...this.base.mountedFiles(),...this.files.keys()].sort()}explicitDirectories(){return this.base.orderedExplicit().sort()}rm(e){let t=_(e);if(this.base.hasFile(t)){this.removeFile(t);return}let n=this.base.entriesOf(t);if(!n)return;for(let o of[...n])this.rm(t==="/"?"/"+o:`${t}/${o}`);if(t==="/")return;let s=this.base.isExplicit(t);s&&this.base.dropExplicit(t),this.children.has(t)&&this.unlinkDir(t),s&&this.emit({type:"remove",path:t})}size(e){let t=_(e),n=this.files.get(t);if(n===void 0)return this.base.size(t);if(n instanceof R)return n.byteLength;if(n instanceof S)return n.bytes.byteLength;let s=typeof n=="function"?this.content(t):n;return typeof s=="string"?K(s):s.byteLength}version(e){let t=_(e);return this.versions.get(t)??this.base.version(t)}mtime(e){let t=_(e);return this.mtimes.get(t)??this.base.mtime(t)}writeTree(e,t="/"){for(let[n,s]of Object.entries(e)){let o=v(t,n);typeof s=="string"||s instanceof Uint8Array?this.writeFile(o,s):(this.mkdir(o),this.writeTree(s,o))}}toFlat(){let e={};for(let t of this.base.orderedFiles())e[t.slice(1)]=this.content(t);return e}watch(e,t={}){let n=t.under===void 0?void 0:_(t.under),s=n===void 0||n==="/"?e:o=>(o.path===n||o.path.startsWith(n+"/"))&&e(o);return this.listeners.set(s,!!t.promotions),()=>this.listeners.delete(s)}removeFile(e){this.base.retire(e,"remove"),this.text?.forget(e),this.files.delete(e),this.versions.delete(e),this.mtimes.delete(e),this.unlink(e),this.emit({type:"remove",path:e})}link(e){let t=P(e);this.ensureDir(t),this.children.get(t).add(e.slice(e.lastIndexOf("/")+1))}ensureDir(e){if(!this.base.entriesOf(e)){if(this.base.hasFile(e))throw new Error(`ENOTDIR: not a directory, '${e}'`);this.link(e),this.children.set(e,new Set)}}unlink(e){let t=P(e),n=this.base.entriesOf(t);n&&(n.delete(e.slice(e.lastIndexOf("/")+1)),n.size===0&&t!=="/"&&!this.base.isExplicit(t)&&this.unlinkDir(t))}unlinkDir(e){this.children.delete(e),this.base.gone(e),this.unlink(e)}emit(e,t=!1){if(this.queued.push([e,t]),!this.dispatching){this.dispatching=!0;try{for(let n=this.queued.shift();n;n=this.queued.shift()){let[s,o]=n;for(let[i,a]of this.listeners)(a||!o)&&i(s)}}finally{this.dispatching=!1,this.queued.length=0}}}};Q=new WeakSet,ze=function(e,t,n){if(t instanceof R)return t.append(typeof n=="string"?X.encode(n):n),t;if(typeof n=="string")return t instanceof S?this.text.append(e,t,n):Z(this.content(e),n);if(t instanceof S)return this.text.forget(e),new R(t.bytes,n);let s=this.content(e);return new R(typeof s=="string"?X.encode(s):s,n)};function q(r,e){for(let t of e)t.op==="write"?r.writeFile(t.path,t.content):t.op==="append"?r.appendFile(t.path,t.content):t.op==="mkdir"?r.mkdir(t.path):r.rm(t.path)}var Ke=()=>{throw new Error("This snapshot carries its file contents as a host handle, and no opener for it was given.")};function Ye(r,e=0){let t=r;return{byteLength:r.byteLength-e,read(n,s){if(!t)throw new Error("These pack contents were released.");return new Uint8Array(t,e+n,s)},release(){t=void 0}}}var fr=new TextDecoder("utf-8",{ignoreBOM:!0});function ke(r){let e="";for(let t=0;t<r.length;t+=8192)e+=String.fromCharCode.apply(null,r.subarray(t,t+8192));return e}var ee=class{constructor(e,t){l(this,"seq");l(this,"fileCount");l(this,"dirCount");l(this,"lengths");l(this,"units");l(this,"starts");l(this,"contents");l(this,"waiting");let n=new Uint32Array(e,0,8);if(n[0]!==1263552066||n[1]!==1)throw new Error("Not a file-system pack (or a pack from another runtime version).");this.seq=n[2]+n[3]*2**32,this.fileCount=n[4],this.dirCount=n[5];let s=n[6],o=this.fileCount+this.dirCount;this.lengths=new Uint32Array(e,32,o);let i=(8+o)*4;this.units=new Uint16Array(e,i+this.fileCount*12,s),this.contents={source:t??Ye(e,n[7]),table:new Uint32Array(e,i,this.fileCount*3)},this.waiting=this.fileCount}get retained(){return this.contents!==void 0}get pending(){return this.waiting}path(e){let t=this.starts??(this.starts=this.buildStarts());return ke(this.units.subarray(t[e],t[e+1]))}allPaths(){let e=this.fileCount+this.dirCount,t=ke(this.units),n=new Array(e),s=0;for(let o=0;o<e;o++){let i=s+this.lengths[o];n[o]=t.slice(s,i),s=i}return n}entry(e){let t=this.contents?.table;if(!t)throw new Error("This pack was released: every file in it was already read, replaced or removed.");return{kind:t[e*3],offset:t[e*3+1],length:t[e*3+2]}}size(e){let t=this.contents?.table;if(!(!t||t[e*3]===2))return t[e*3+2]}read(e){let t=this.contents;if(!t)throw new Error("This pack was released: every file in it was already read, replaced or removed.");let n=t.table[e*3],s=t.source.read(t.table[e*3+1],t.table[e*3+2]);return n===1?s.slice():n===2?ke(new Uint16Array(s.slice().buffer)):fr.decode(s)}settle(){this.waiting>0&&--this.waiting===0&&this.release()}release(){this.contents&&(this.lengths=this.lengths.slice(),this.units=this.units.slice(),this.contents.source.release?.(),this.contents=void 0)}unpack(){let e=this.allPaths(),t=new Array(this.fileCount);for(let n=0;n<this.fileCount;n++)t[n]=[e[n],ur(this,n)];return{seq:this.seq,files:t,dirs:e.slice(this.fileCount),reader:this}}buildStarts(){let e=this.fileCount+this.dirCount,t=new Uint32Array(e+1);for(let n=0;n<e;n++)t[n+1]=t[n]+this.lengths[n];return t}};function ur(r,e){let t=!1,n=()=>{t||(t=!0,r.settle())};return Object.assign(()=>{let o=r.read(e);return n(),o},{drop:n})}var Jn=1024*1024;var Xn=8*1024*1024;function te(r,e,t=Ke){r.mountPack(new ee(e.pack,e.contents===void 0?void 0:t(e.contents))),q(r,e.ops)}function re(r,e=1048576){let t,n=!1,s=[],o=()=>{let c=s;s=[];for(let f of c)f()},i=()=>!n&&(t.desiredSize??0)>0;return{stream:new ReadableStream({start:c=>{t=c},pull:o,cancel:c=>{n||(n=!0,o(),r?.(c))}},new ByteLengthQueuingStrategy({highWaterMark:e})),push(c){return!n&&c.byteLength&&t.enqueue(c),i()},ready(){return n||i()?Promise.resolve():new Promise(c=>s.push(c))},end(){n||(n=!0,t.close(),o())},fail(c){n||(n=!0,t.error(c),o())},get done(){return n}}}function Xe(r){return new ReadableStream({start(e){r.byteLength&&e.enqueue(r),e.close()}})}function we(r,e){return{status:r,headers:{"content-type":"text/plain; charset=utf-8"},body:Xe(new TextEncoder().encode(e))}}function ve(r){return{status:r.status,statusText:r.statusText,headers:r.headers}}function xe(r,e){let t=r.getReader(),n=!1;return(async()=>{try{for(;;){let{value:s,done:o}=await t.read();if(o||n)break;e.chunk(s)}n||e.end()}catch(s){n||e.end(s instanceof Error?s.message:String(s))}})(),()=>{n||(n=!0,t.cancel().catch(()=>{}))}}var D=globalThis.queueMicrotask.bind(globalThis);var hr=8*1024*1024,ne=class{constructor(e={}){l(this,"options");l(this,"peer");l(this,"closed",!1);l(this,"manual",!1);l(this,"data",new Set);l(this,"closes",new Set);l(this,"credits",new Set);l(this,"backlog",[]);l(this,"backlogBytes",0);l(this,"precredited",0);l(this,"draining",!1);l(this,"closeHeard",!1);l(this,"closeDelivered",!1);this.options=e}send(e){if(this.closed)return;let t=new Uint8Array(e);D(()=>{let n=this.peer;n.closed||n.receive(t)})}manualFlowControl(){this.manual||(this.manual=!0,this.precredited=this.backlog.reduce((e,t)=>e+(t.credited?t.bytes.byteLength:0),0))}close(){this.closed||(this.closed=!0,D(()=>{this.peer.closed||(this.peer.closed=!0,this.peer.hearClose())}))}deliver(e,t=!1){for(let n of[...this.data])n(e);!this.manual&&!t&&this.consumed(e.byteLength)}receive(e){if(this.data.size&&!this.draining&&!this.backlog.length)return this.deliver(e);let t=this.options.maxBacklogBytes??hr;if(this.backlogBytes+e.byteLength>t){this.backlog=[],this.backlogBytes=0,this.precredited=0,(this.options.onOverflow??(s=>console.error(s)))(`byte channel: no reader for more than ${t} bytes; closing the connection`),this.close();return}let n=!this.manual;n&&this.consumed(e.byteLength),this.backlog.push({bytes:e,credited:n}),this.backlogBytes+=e.byteLength}drain(){this.draining||(this.draining=!0,D(()=>{for(;this.backlog.length&&this.data.size;){let{bytes:e,credited:t}=this.backlog.shift();this.backlogBytes-=e.byteLength,this.deliver(e,t)}this.draining=!1,this.deliverClose()}))}hearClose(){this.closeHeard=!0,this.deliverClose()}deliverClose(){if(!(!this.closeHeard||this.closeDelivered||this.draining||this.backlog.length)){this.closeDelivered=!0;for(let e of[...this.closes])e()}}consumed(e){if(e>0&&this.precredited>0){let t=Math.min(e,this.precredited);this.precredited-=t,e-=t}this.closed||e<=0||D(()=>{for(let t of this.peer.credits)t(e)})}onData(e){return this.data.add(e),this.backlog.length&&this.drain(),()=>this.data.delete(e)}onClose(e){return this.closes.add(e),this.closeDelivered&&D(e),()=>this.closes.delete(e)}onConsumed(e){return this.credits.add(e),()=>this.credits.delete(e)}};function W(r={}){let e=new ne(r),t=new ne(r);return e.peer=t,t.peer=e,[e,t]}function mr(r){r.onData(()=>r.close())}function Pe(r){let[e,t]=W();return(r??mr)(t),e}var Ee={SIGHUP:129,SIGINT:130,SIGKILL:137,SIGPIPE:141,SIGTERM:143},yr=Ee.SIGPIPE;function Se(r){return Ee[r]??1}var gr=new TextEncoder;function Qe(r,e,t,n){let s=!1,o,i=()=>{s||(s=!0,n?.())};return t.then(a=>{if(s)return void a?.body.cancel().catch(()=>{});if(!a)return r({type:"response-head",reqId:e,head:null}),i();r({type:"response-head",reqId:e,head:ve(a)}),o=xe(a.body,{chunk:c=>r({type:"response-chunk",reqId:e,data:c}),end:c=>{r(c?{type:"response-end",reqId:e,error:c}:{type:"response-end",reqId:e}),i()}})},a=>{s||(r({type:"response-head",reqId:e,head:{status:500,headers:{"content-type":"text/plain"}}}),r({type:"response-chunk",reqId:e,data:gr.encode(String(a instanceof Error?a.stack:a))}),r({type:"response-end",reqId:e}),i())}),()=>{o?.(),i()}}var br=r=>we(502,`Nothing is listening on port ${r}.`);function Ze(r){let e=new Set,t=new Map;return{taken:e,receive(n){switch(n.type){case"ports":for(let s of n.open)e.add(s);for(let s of n.closed)r.handlerFor(s)||e.delete(s);return!0;case"http-request":{let{reqId:s}=n,o=r.handlerFor(n.port),i=o?o(n.request):Promise.resolve(br(n.port));return t.set(s,Qe(r.post,s,i,()=>t.delete(s))),!0}case"request-cancel":return t.get(n.reqId)?.(),!0;case"listen-failed":return r.onListenFailed(n.port,n.message,n.id),!0;case"listened":return r.onListened?.(n.port,n.id),!0;default:return!1}},cancelAll(){for(let n of[...t.values()])n();t.clear()}}}var _r=1024*1024,N=2*1024*1024,kr=32*1024*1024,Te=class{constructor(e,t){l(this,"reader",t);l(this,"byteLength");l(this,"windows",new Map);l(this,"cached",0);l(this,"blob");this.blob=e,this.byteLength=e.size}read(e,t){if(!this.blob)throw new Error("These pack contents were released.");if(e<0||e+t>this.byteLength)throw new RangeError("Read outside the pack contents.");if(t===0)return new Uint8Array(0);if(t>N)return this.fetch(e,e+t);let n=Math.floor(e/N),s=Math.floor((e+t-1)/N);if(n===s){let a=e-n*N;return this.window(n).subarray(a,a+t)}let o=new Uint8Array(t),i=this.window(n).subarray(e-n*N);return o.set(i),o.set(this.window(s).subarray(0,t-i.length),i.length),o}release(){this.windows.clear(),this.cached=0,this.blob=void 0}fetch(e,t){try{return new Uint8Array(this.reader.readAsArrayBuffer(this.blob.slice(e,t)))}catch(n){let s=n instanceof Error?n.message:String(n);throw new Error(`The project files could not be read: the browser could not store the project files (${(this.byteLength/_r).toFixed(1)} MB) in its file store, so this process cannot open them. Free browser storage or reduce the project size. (${s})`,{cause:n})}}window(e){let t=this.windows.get(e);if(t)return this.windows.delete(e),this.windows.set(e,t),t;let n=this.fetch(e*N,Math.min((e+1)*N,this.byteLength));this.windows.set(e,n),this.cached+=n.length;for(let[s,o]of this.windows){if(this.cached<=kr||s===e)break;this.windows.delete(s),this.cached-=o.length}return n}};function Re(r,e=globalThis){if(typeof e.Blob!="function"||!(r instanceof e.Blob))throw new Error("The snapshot carries its file contents in a form this process cannot read (expected a Blob).");if(typeof e.FileReaderSync!="function")throw new Error("This process cannot read the project files: it has no FileReaderSync (only a Worker does).");return new Te(r,new e.FileReaderSync)}function et(r,e){let t=new B,n,s,o,i,a=!1,c=d=>{if(!a){n?.flush(),a=!0,o!==void 0&&r({type:"unlisten",port:o});for(let y of i?.listening??[])r({type:"unlisten",port:y});i?.closeAll(),r({type:"exit",code:d})}},f={post:r,io:{stdout:d=>!a&&r({type:"stdout",data:d}),stderr:d=>!a&&r({type:"stderr",data:d})},get exited(){return a},exit:c,mounted(d){t=void 0,n=d},get takenPorts(){return h.taken}},p=async(d,y=Se(d))=>{let g=s;s=void 0,h.cancelAll();try{i?.stop()}catch{}try{await g?.close()}finally{c(y)}},h=Ze({post:r,handlerFor:d=>s&&d===o?s.handle:i?.handlerFor(d),onListenFailed(d){if(d===o)o=void 0;else if(!i?.listening.has(d))return;f.io.stderr(m.addressInUse(d)),p("SIGTERM",1)}}),m=e(f),u=d=>{t?q(t,d):n?.apply(d)};async function b(d){let{snapshot:y}=d;y.pack?te(t,y,Re):u(y.ops);for(let O of d.ports)h.taken.add(O);let g=m.plan(d,t);if(!g.ok)return f.io.stderr(g.message),c(g.code);if(g.port!==void 0&&h.taken.has(g.port))return f.io.stderr(m.addressInUse(g.port)),c(1);let w=await g.run(t);if(w.kind==="exited")return c(w.code);if(w.kind==="running")return i=w.ports,c(await w.done);let{port:E}=w.server;if(a||h.taken.has(E))return await w.server.close(),a||f.io.stderr(m.addressInUse(E)),c(1);s=w.server,o=E,h.taken.add(E),r({type:"listen",port:E}),f.io.stderr(w.banner)}return{receive(d){if(!(h.receive(d)||m.receive?.(d)))switch(d.type){case"prime":return te(t,d.snapshot,Re),r({type:"primed"});case"start":b(d).catch(y=>{f.io.stderr(`${y instanceof Error?y.stack??y.message:String(y)}
`),c(1)});return;case"fs":return u(d.ops);case"kill":return void p(d.signal);case"stdin":return m.stdin?.(d.data);case"socket-open":case"socket-accept":return r({type:"socket-close",connId:d.connId});default:return}}}}var tt=String.raw`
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
`;var rt=String.raw`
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
`;var nt=String.raw`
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
`;var st=String.raw`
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
`;var $="/bfwc-artifacts";var ot=String.raw`
import os

ARTIFACT_DIR = ${JSON.stringify($)}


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
`;var it=String.raw`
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
`,at=String.raw`
class UvicornWorker:
    """Named by gunicorn's -k option; the runtime reads it from the command line and serves ASGI."""
`,ct=String.raw`
"""The browser runtime serves WSGI apps itself; gunicorn is importable but never runs."""
__version__ = "0.0.0+bfwc"
version_info = (0, 0, 0)
`;var Ae="/opt/bfwc",wr={"bfwc/__init__.py":"","bfwc/run.py":tt,"bfwc/serve.py":rt,"bfwc/threads.py":st,"bfwc/training.py":ot,"bfwc/vsocket.py":nt,"uvicorn/__init__.py":it,"uvicorn/workers.py":at,"gunicorn/__init__.py":ct};function dt(r){for(let[e,t]of Object.entries(wr)){let n=`${Ae}/${e}`;r.FS.mkdirTree(n.slice(0,n.lastIndexOf("/"))),r.FS.writeFile(n,t)}r.runPython(`import sys
if ${JSON.stringify(Ae)} not in sys.path: sys.path.insert(0, ${JSON.stringify(Ae)})`)}var oe=new Set(["uvicorn","hypercorn","gunicorn","waitress-serve","flask","fastapi"]),vr={uvicorn:["--host","--port","--app-dir","--root-path","--log-level","--workers","--env-file","--uds","--fd","--lifespan","--loop","--http","--ws","--interface","--log-config","--reload-dir","--reload-include","--reload-exclude","--reload-delay","--limit-concurrency","--limit-max-requests","--backlog","--timeout-keep-alive","--ssl-keyfile","--ssl-certfile","--forwarded-allow-ips","--header","--h11-max-incomplete-event-size","--ws-max-size","--ws-ping-interval","--ws-ping-timeout"],hypercorn:["-b","--bind","-w","--workers","-k","--worker-class","-c","--config","--root-path","--log-level","--access-logfile","--error-logfile","--keep-alive","--graceful-timeout","-m","--umask","-u","--user","-g","--group"],gunicorn:["-b","--bind","-w","--workers","-k","--worker-class","-c","--config","--chdir","-t","--timeout","--log-level","--threads","--access-logfile","--error-logfile","-e","--env","-n","--name","--pythonpath","-p","--pid","--max-requests","--graceful-timeout","--keep-alive","-u","--user","-g","--group"],"waitress-serve":["--host","--port","--listen","--threads","--url-scheme","--url-prefix","--ident","--call"],flask:["--app","-A","--host","-h","--port","-p","--cert","--key","--extra-files","--exclude-patterns","-e","--env-file"],fastapi:["--host","--port","--app","--root-path","--entrypoint","--workers","--proxy-headers","--forwarded-allow-ips"]},xr={uvicorn:8e3,hypercorn:8e3,gunicorn:8e3,"waitress-serve":8080,flask:5e3,fastapi:8e3};function x(r,e){for(let t=0;t<r.length;t++){let n=r[t];for(let s of e){if(n===s)return r[t+1];if(n.startsWith(`${s}=`))return n.slice(s.length+1)}}}function Pr(r,e){let t=[];for(let n=0;n<r.length;n++){let s=r[n];e.includes(s)?n++:s.startsWith("-")||t.push(s)}return t}var se=r=>r.find(e=>e.includes(":"))??r[r.length-1],Ce=r=>r===void 0?void 0:r.split(":").pop();function Er(r,e,t){let n=r??e.PORT;if(n===void 0)return t;let s=Number(n);return Number.isInteger(s)&&s>0&&s<65536?s:`Invalid port "${n}".`}function Sr(r){let e=r.replace(/\\/g,"/").replace(/^\.\//,""),t=e.lastIndexOf("/"),n=e.slice(t+1).replace(/\.py$/,"");return t<0?{module:n}:{module:n,dir:e.slice(0,t)||"/"}}function Ie(r,e,t){let n=vr[r];if(!n)return{ok:!1,reason:`"${r}" is not a supported Python app server.`};let s=m=>({ok:!1,reason:`${r}: ${m}`}),o=Pr(e,n),i,a="asgi",c,f;switch(r){case"uvicorn":{let m=x(e,["--interface"])??"auto";if(m==="asgi2")return s("ASGI 2 (double-callable) apps are not supported; use an ASGI 3 app.");a=m==="wsgi"?"wsgi":"asgi",i=se(o),c=x(e,["--port"]),f=x(e,["--app-dir"]);break}case"hypercorn":i=se(o),c=Ce(x(e,["-b","--bind"]));break;case"gunicorn":a=/uvicorn|asgi/i.test(x(e,["-k","--worker-class"])??"")?"asgi":"wsgi",i=se(o),c=Ce(x(e,["-b","--bind"])),f=x(e,["--chdir"]);break;case"waitress-serve":a="wsgi",i=se(o),c=x(e,["--port"])??Ce(x(e,["--listen"]));break;case"flask":if(a="wsgi",!o.includes("run"))return s('only "flask run" is supported by the Python runtime.');i=x(e,["--app","-A"])??t.FLASK_APP??"app",c=x(e,["--port","-p"]);break;case"fastapi":{let[m,u]=o;if(m!=="run"&&m!=="dev")return s('only "fastapi run" and "fastapi dev" are supported by the Python runtime.');let b=x(e,["--entrypoint"]);if(b)i=b;else{let d=Sr(u??"main.py"),y=x(e,["--app"]);i=y?`${d.module}:${y}`:d.module,f=d.dir}c=x(e,["--port"]);break}}if(!i)return s("no application given (expected module:app).");let p=Er(c,t,xr[r]);if(typeof p=="string")return s(p);let h=e.includes("--factory")||i.endsWith("()");return{ok:!0,server:{interface:a,app:i.replace(/\(\)$/,""),port:p,...h?{factory:h}:{},...f?{appDir:f}:{}}}}var pt=/^(python(3(\.\d+)?)?|py)(\.exe)?$/,ft=/^pip(3(\.\d+)?)?(\.exe)?$/,Tr=new Set(["-W","-X","-Q"]),Rr=new Set(["-c","--constraint","-t","--target","--prefix","--root","--src","-f","--find-links","--platform","--python-version","--implementation","--abi","--upgrade-strategy","--progress-bar","--config-settings","-C","--global-option","--report","--no-binary","--only-binary","--hash","--trusted-host","--cert","--client-cert","--cache-dir","--log","--proxy","--retries","--timeout"]),Ar=r=>r.replace(/\\/g,"/").split("/").pop()??r,Cr=`^(?:${pt.source.slice(1,-1)}|${ft.source.slice(1,-1)}|${[...oe].map(r=>r.replace(/[-.]/g,"\\$&")).join("|")})$`,io=new RegExp(Cr);var I=r=>({ok:!1,reason:r}),H=r=>({ok:!0,invocation:r});function ut(r,e,t={}){let n=Ar(r);return ft.test(n)?mt(e):oe.has(n)?ht(Ie(n,e,t)):pt.test(n)?Ir(e,t):I(`"${r}" is not a Python command.`)}function ht(r){return r.ok?H({kind:"serve",server:r.server}):I(r.reason)}function Ir(r,e){for(let t=0;t<r.length;t++){let n=r[t];if(n==="-c"){let s=r[t+1];return s===void 0?I("Argument expected for the -c option."):H({kind:"code",code:s,argv:["-c",...r.slice(t+2)]})}if(n==="-m"){let s=r[t+1];if(s===void 0)return I("Argument expected for the -m option.");let o=r.slice(t+2);return s==="pip"?mt(o):oe.has(s)?ht(Ie(s,o,e)):H({kind:"module",module:s,argv:[s,...o]})}if(Tr.has(n)){t++;continue}if(!(n.startsWith("-")&&n!=="-"))return H({kind:"script",path:n,argv:r.slice(t)})}return I("Interactive Python (no script, -c or -m) needs a terminal, which the Python runtime does not provide.")}var lt=r=>r==="."||r===".."||r.startsWith("./")||r.startsWith("../")||r.startsWith("/");function mt(r){if(r[0]!=="install")return I(`pip ${r[0]??""}`.trim()+" is not supported; the Python runtime only installs (pip install).");let e={packages:[],files:[],projects:[],indexUrls:[]},t=[];for(let n=1;n<r.length;n++){let s=r[n],[o,i]=s.startsWith("--")&&s.includes("=")?[s.slice(0,s.indexOf("=")),s.slice(s.indexOf("=")+1)]:[s,void 0],a=()=>i??r[++n];if(o==="-r"||o==="--requirement"){let c=a();c&&e.files.push(c)}else if(o==="-e"||o==="--editable"){let c=a();if(c&&lt(c))e.projects.push(c);else return I(`Editable installs of "${c??""}" are not supported; the Python runtime installs a local project's dependencies (pip install -e .).`)}else if(o==="-i"||o==="--index-url"){let c=a();c&&e.indexUrls.unshift(c)}else if(o==="--extra-index-url"){let c=a();c&&t.push(c)}else Rr.has(o)?i===void 0&&n++:s.startsWith("-")||(lt(s)?e.projects.push(s):e.packages.push(s))}return e.indexUrls.push(...t),!e.packages.length&&!e.files.length&&!e.projects.length?I("pip install needs a package, a project directory or -r <requirements file>."):H({kind:"install",...e})}function yt(r,e){let t=n=>n.startsWith("/")?e(n):n;switch(r.kind){case"script":return{...r,path:t(r.path),argv:[t(r.path),...r.argv.slice(1)]};case"install":return{...r,files:r.files.map(t),projects:r.projects.map(t)};case"serve":return r.server.appDir?{...r,server:{...r.server,appDir:t(r.server.appDir)}}:r;default:return r}}var T="/project",gt=new Set(["node_modules",".git"]),bt=50,ce=r=>r.split("/").some(e=>gt.has(e)),L=r=>r==="/"?T:v(T,r);function ie(r){let e=_(r);return e===T?"/":e.startsWith(`${T}/`)?e.slice(T.length):void 0}var Or=new TextDecoder("utf-8",{fatal:!0,ignoreBOM:!0});function Nr(r){try{return Or.decode(r)}catch{return r.slice()}}var le=(r,e)=>r.analyzePath(e).exists,de=(r,e)=>le(r,e)&&r.isDir(r.stat(e).mode),Dr=(r,e)=>le(r,e)&&!r.isDir(r.stat(e).mode),Lr=(r,e)=>e.startsWith("/")?e:v(r.cwd(),e),_t=(r,e)=>r.readdir(e).filter(t=>t!=="."&&t!=="..");function ae(r,e){if(le(r,e)){if(!de(r,e))return r.unlink(e);for(let t of _t(r,e))ae(r,`${e}/${t}`);r.rmdir(e)}}function kt(r,e){e.mkdirTree(T);for(let t of r.explicitDirectories())ce(t)||e.mkdirTree(L(t));for(let t of r.list()){if(ce(t))continue;let n=L(t);e.mkdirTree(P(n)),e.writeFile(n,r.readFile(t)??"")}}function wt(r,e){for(let t of e){if(ce(t.path))continue;let n=L(t.path);t.op==="write"?(r.mkdirTree(P(n)),de(r,n)&&ae(r,n),r.writeFile(n,t.content)):t.op==="append"?(r.mkdirTree(P(n)),de(r,n)&&ae(r,n),r.writeFile(n,Dr(r,n)?Z(r.readFile(n),t.content):t.content)):t.op==="mkdir"?r.mkdirTree(n):ae(r,n)}}function vt(r,e,t=()=>!1){let n=new Set,s=[],o=!1,i=0,a,c=(d,y)=>{let g=L(d);return y==="mkdir"||y==="remove"?[{op:y,path:d}]:le(r,g)?de(r,g)?y==="write"?[]:[{op:"mkdir",path:d},..._t(r,g).flatMap(w=>c(v(d,w),"tree"))]:[{op:"write",path:d,content:Nr(r.readFile(g))}]:[]},f=()=>{if(o=!1,!s.length)return;let d=s;s=[];let y=d.flatMap(({op:g,path:w})=>c(w,g)).filter(g=>!t(g.path));y.length&&e(y)},p=(d,y)=>{let g=ie(y);if(!(i||g===void 0||g==="/"||t(g)||ce(g))){if(d==="write"){let w;for(let E of s)E.path===g&&(w=E);if(w?.op==="write")return}s.push({op:d,path:g}),o||(o=!0,queueMicrotask(f))}},h=()=>{for(let d of n)p("write",d)},m={openedForWrite(d){!i&&ie(d)!==void 0&&n.add(d)},written(d){i||ie(d)===void 0||(n.add(d),clearTimeout(a),a=setTimeout(h,bt))},closed(d){n.delete(d)&&p("write",d)},madeDirectory:d=>p("mkdir",d),symlinked:d=>p("tree",d),deleted:d=>p("remove",d),moved(d,y){p("remove",d),p("tree",y)}},u=r.truncate.bind(r),b=r.ftruncate.bind(r);return r.truncate=(d,y)=>{u(d,y),typeof d=="string"&&p("write",Lr(r,d))},r.ftruncate=(d,y)=>{b(d,y);let g=r.getStream(d)?.path;g&&p("write",g)},{events:m,tracker:{quietly(d){i++;try{d()}finally{i--}},flush(){clearTimeout(a),h(),f()}}}}var j=L;function xt(r,e){kt(r,e)}function Pt(r,e){wt(r,e)}var Mr=579,Fr=r=>r.includes("/__pycache__")||r.endsWith(".pyc");function Et(r,e){let{tracker:t,events:n}=vt(r,e,Fr),s={onOpenFile:((o,i)=>{i&Mr&&n.openedForWrite(o)}),onWriteToFile:(o=>n.written(o)),onCloseFile:(o=>n.closed(o)),onMakeDirectory:(o=>n.madeDirectory(o)),onMakeSymlink:((o,i)=>n.symlinked(i)),onDeletePath:(o=>n.deleted(o)),onMovePath:((o,i)=>n.moved(o,i))};return Object.assign(r.trackingDelegate,s),t}function Oe(r,e){let t=r.split(/\r?\n/),n=t.findIndex(i=>i.trim()===`[${e}]`);if(n<0)return;let s=0,o=[];for(let i of t.slice(n+1)){if(s===0&&/^\s*\[/.test(i))break;s=Math.max(0,s+Ur(i)),o.push(i)}return o.join(`
`)}function Ur(r){let e=0;return St(r,0,t=>(t==="["?e++:t==="]"&&e--,!0)),e}function St(r,e,t,n){let s=e;for(;s<r.length;){let o=r[s];if(o==="#"){for(;s<r.length&&r[s]!==`
`;)s++;continue}if(o==='"'||o==="'"){let a=r.startsWith(o.repeat(3),s)?o.repeat(3):o,c=s+a.length,f="";for(;c<r.length&&!r.startsWith(a,c);)o==='"'&&r[c]==="\\"&&c+1<r.length?(f+=r[c+1],c+=2):f+=r[c++];n?.(f),s=c+a.length;continue}if(!t(o,s))return s;s++}return s}function Tt(r,e){let t=new RegExp(`^\\s*${e.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}\\s*=\\s*\\[`,"m").exec(r);if(!t)return[];let n=[],s=1;return St(r,t.index+t[0].length,o=>(o==="["?s++:o==="]"&&s--,s>0),o=>{s===1&&n.push(o)}),n}var A=r=>r.trim().toLowerCase().replace(/[-_.]+/g,"-"),k="has native code with no WebAssembly (Pyodide) build",M="use pg8000 (pure Python) to reach Postgres.",Br={psycopg2:`${k}; ${M}`,"psycopg2-binary":`${k}; ${M}`,psycopg:`needs the native libpq client library; ${M}`,"psycopg-binary":`${k}; ${M}`,"psycopg-c":`${k}; ${M}`,asyncpg:`opens sockets through asyncio's native event loop, which the browser runtime cannot provide; ${M}`,mysqlclient:"needs the native MySQL client library; use PyMySQL (pure Python).",pycurl:`${k} (it links libcurl); use requests or httpx.`,psutil:`${k} (it reads the operating system's process table).`,greenlet:`${k} (it switches C stacks).`,gevent:`${k} (it needs greenlet and libev).`,uvloop:`${k}; the runtime drives asyncio itself.`,httptools:`${k}; the runtime parses HTTP itself.`,watchfiles:`${k}; the runtime reloads on file changes itself.`,grpcio:`${k}.`,"grpcio-tools":`${k}.`,pyzmq:`${k} (it links libzmq).`,pymssql:`${k} (it links FreeTDS).`,pyodbc:`${k} (it links an ODBC driver manager).`,uwsgi:`${k}; the runtime serves WSGI apps itself.`,"mod-wsgi":`${k}; the runtime serves WSGI apps itself.`,torch:`${k}; PyTorch training runs on the runtime's WebGPU torch module (PRD 31 phase 7) or in a container.`,torchvision:`${k}.`,torchaudio:`${k}.`,tensorflow:`${k}.`,"tensorflow-cpu":`${k}.`,jaxlib:`${k}.`},qr=new Set(["uvicorn","gunicorn","hypercorn","waitress","daphne","granian","fastapi-cli"]);function Rt(r){let e=A(r),t=Br[e];return t&&`"${e}" ${t}`}var At=r=>Rt(r)??`"${A(r)}" has no pure-Python or Pyodide wheel (a native-only package); it cannot be installed in the browser runtime.`,Wr=/\s+--?[A-Za-z][\w-]*(?:[=\s][\s\S]*)?$/;function pe(r){let e=r.replace(/(^|\s)#.*$/,"").replace(Wr,"").trim();if(!e||e.startsWith("-"))return;if(/^[a-z+]+:\/\//i.test(e)||e.endsWith(".whl")){let n=e.split("/").pop().split("#")[0];return{name:A(n.split("-")[0]),spec:e}}let t=/^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(e);if(t)return{name:A(t[1]),spec:e}}function $r(r){let e=[],t=[];for(let n of r.replace(/\\\r?\n/g," ").split(/\r?\n/)){let s=/^\s*(?:-r|--requirement)[\s=]+(\S+)/.exec(n);s&&t.push(s[1]);let o=pe(n);o&&e.push(o)}return{requirements:e,includes:t}}function Hr(r){let e=Oe(r,"project"),t=e===void 0?[]:Tt(e,"dependencies");if(t.length)return t.map(pe).filter(o=>!!o);let n=Oe(r,"tool.poetry.dependencies");if(n===void 0)return[];let s=[];for(let o of n.split(/\r?\n/)){let i=/^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*=/.exec(o);i&&A(i[1])!=="python"&&s.push({name:A(i[1]),spec:i[1]})}return s}function fe(r,e,t=new Set){let n=_(e);if(t.has(n))return[];t.add(n);let s=r(n);if(s===void 0)throw new Error(`Could not open requirements file: ${e}`);let{requirements:o,includes:i}=$r(s);return[...o,...i.flatMap(a=>fe(r,C(P(n),a),t))]}function Ne(r,e){let t=v(e,"requirements.txt");if(r(t)!==void 0)return fe(r,t);let n=r(v(e,"pyproject.toml"));return n===void 0?[]:Hr(n)}function Ct(r,e=new Set){let t={install:[],provided:[],declined:[]},n=new Set;for(let s of r){if(n.has(s.name))continue;n.add(s.name);let o=Rt(s.name);e.has(s.name)||qr.has(s.name)?t.provided.push(s.name):o?t.declined.push({name:s.name,reason:o}):t.install.push(s)}return t}var Le=r=>import(r);var De=(r,e)=>r===e||r.startsWith(e==="/"?"/":`${e}/`);function jr(r,e,t){let n=_(e.root??`/opt/bfwc-extensions/${t}`);if(De(n,T)||De(T,n))throw new Error(`Python extension ${r.moduleUrl}: root ${n} overlaps the project (${T}); extensions are installed outside it.`);return n}function Gr(r,e,t){let n=v(e,t);if(t.startsWith("/")||!De(n,e)||n===e)throw new Error(`Python extension ${r.moduleUrl}: file "${t}" is outside its root ${e}.`);return n}async function It(r,e,t=Le){let n=new Set,s=new Set;for(let[o,i]of e.entries()){let c=(await t(i.moduleUrl))[i.exportName];if(typeof c!="function")throw new Error(`Python extension ${i.moduleUrl} has no function export "${i.exportName}".`);let f=await c()??{},p=Object.entries(f.files??{}),h=p.length?jr(i,f,o):void 0,m=p.map(([u,b])=>[Gr(i,h,u),b]);for(let[u,b]of Object.entries(f.jsModules??{}))r.registerJsModule(u,b);for(let[u,b]of m)r.FS.mkdirTree(u.slice(0,u.lastIndexOf("/"))||"/"),r.FS.writeFile(u,b);h&&r.runPython(`import sys
if ${JSON.stringify(h)} not in sys.path: sys.path.insert(0, ${JSON.stringify(h)})`);for(let u of f.provides??[])n.add(A(u));for(let u of f.imports??(f.provides??[]).map(b=>b.replace(/-/g,"_")))s.add(u)}return{packages:n,imports:s}}function Vr(r){let e={};for(let[t,n]of r){let s=t.toLowerCase(),o=e[s];e[s]=o===void 0?n:Array.isArray(o)?[...o,n]:[o,n]}return e}var zr=r=>JSON.stringify(Object.entries(r.headers??{}));function Ot(r){let e=r.handle,t=r.disconnect,n=r.close,s={interface:r.interface,app:String(r.label),port:Number(r.port)},o=1;return{spec:s,handle:a=>new Promise((c,f)=>{let p=o++,h,m=!1,u={head(b,d){h=re(()=>{m||t(p)}),c({status:b,headers:Vr(JSON.parse(d)),body:h.stream})},chunk(b){if(!(!h||h.push(b.slice())))return h.ready()},end(b){m=!0,b?h?.fail(new Error(b)):h?.end()}};e(p,a.method,a.url,zr(a),a.body??void 0,u).then(()=>{h||f(new Error("The Python app finished without a response."))},b=>{h?h.fail(b):f(b)})}),async close(){try{await n()}finally{r.destroy?.()}}}}async function Nt(r,e){let t=r.pyimport("bfwc.serve").start_server;return Ot(await t(e.interface,e.app,e.port,!!e.factory,e.appDir))}async function Dt(r){let e=r.pyimport("bfwc.serve").start_requested;return Ot(await e())}function Kr(r){let e=[];for(let t of r.matchAll(/(?:pure Python 3 wheel|pure Python wheel|wheel compatible with Pyodide)[^:'"]*:?\s*((?:['"][^'"]+['"](?:,\s*)?)+)/gi))for(let n of t[1].matchAll(/['"]([^'"]+)['"]/g))e.push(A(n[1].split(/[<>=!~;[ ]/)[0]));return[...new Set(e)]}var Yr=r=>r instanceof Error?r.message:String(r);async function Lt(r,e,t){let n=r.toPy(t);try{await r.runPythonAsync(`import micropip
${e}`,{globals:n})}finally{n.destroy?.()}}async function ue(r,e,t={}){let n=Ct(e,t.provided),s={installed:[],provided:n.provided,declined:[...n.declined]},o=n.install;if(!o.length)return s;let i=t.log??(()=>{});await r.loadPackage("micropip",{messageCallback:()=>{},errorCallback:i});let a=t.indexUrls?.length?[...t.indexUrls]:void 0;for(;;)try{return await Lt(r,"await micropip.install(specs, index_urls=index_urls)",{specs:o.map(c=>c.spec),index_urls:a}),s.installed.push(...o.map(c=>c.name)),s}catch(c){let f=Kr(Yr(c)).filter(m=>!s.declined.some(u=>u.name===m));if(!f.length)throw c;for(let m of f)s.declined.push({name:m,reason:At(m)});let p=new Set(o.filter(m=>f.includes(m.name)).map(m=>m.name)),h=f.filter(m=>!p.has(m));for(let m of h)await Lt(r,'micropip.add_mock_package(name, "0.0.0")',{name:m});if(o=o.filter(m=>!p.has(m.name)),!o.length)return s}}function Mt(r){let e=[];r.installed.length&&e.push(`Successfully installed ${r.installed.join(" ")}`),r.provided.length&&e.push(`Provided by the runtime (not installed): ${r.provided.join(" ")}`);for(let{reason:t}of r.declined)e.push(`Declined: ${t}`);return e}var Jr=new TextDecoder;function Fe(r,e){return t=>{let n=C(e,t);if(!(!r.FS.analyzePath(n).exists||r.FS.isDir(r.FS.stat(n).mode)))return Jr.decode(r.FS.readFile(n))}}var Ut=r=>r.map(pe).filter(e=>!!e),Bt=r=>[r.PIP_INDEX_URL,...(r.PIP_EXTRA_INDEX_URL??"").split(/\s+/)].filter(e=>!!e);async function Me(r,e,t,n){let s=r.toPy({kind:e,target:t,argv:[...n]});try{let o=await r.runPythonAsync(`from bfwc.run import run_main
run_main(kind, target, argv)`,{globals:s});return o==="serve"?"serve":typeof o=="number"?o:0}finally{s.destroy?.()}}async function Ft(r,e,t){if(e)try{let n=r.pyimport("pyodide.code").find_imports,s=n(e),o=s.toJs?.()??[];s.destroy?.();let i=o.filter(a=>!t.provided.imports.has(a.split(".")[0]));if(!i.length)return;await r.loadPackagesFromImports(i.map(a=>`import ${a}`).join(`
`),{messageCallback:()=>{},errorCallback:a=>t.io.stderr(`${a}
`)})}catch(n){t.io.stderr(`${n instanceof Error?n.message:String(n)}
`)}}async function Xr(r,e,t){let n=i=>t.io.stderr(`${i}
`),s=i=>i.declined.forEach(({reason:a})=>n(`Declined: ${a}`));for(let i of t.installs)try{s(await ue(r,Ut(i.specs),{indexUrls:i.indexUrls,log:n,provided:t.provided.packages}))}catch(a){n(`Warning: could not repeat this session's earlier pip install of ${i.specs.join(" ")}: ${a instanceof Error?a.message.trim().split(`
`).pop():String(a)}`)}let o=Ne(Fe(r,t.cwd),e);o.length&&s(await ue(r,o,{indexUrls:Bt(t.env),log:n,provided:t.provided.packages})),r.pyimport("bfwc.threads").install()}async function Qr(r,e,t){let n=Fe(r,t.cwd),s=e.projects.flatMap(f=>{let p=C(t.cwd,f),h=Ne(n,p);return h.length||t.io.stderr(`${f}: no dependencies declared (pyproject.toml [project] dependencies or requirements.txt); its own code runs from the project directory as is.
`),h}),o=[...Ut(e.packages),...e.files.flatMap(f=>fe(n,C(t.cwd,f))),...s],i=[...e.indexUrls,...Bt(t.env)],a=await ue(r,o,{indexUrls:i,log:f=>t.io.stderr(`${f}
`),provided:t.provided.packages});for(let f of Mt(a))(f.startsWith("Declined")?t.io.stderr:t.io.stdout)(`${f}
`);let c=o.filter(f=>a.installed.includes(f.name)).map(f=>f.spec);return c.length&&t.io.installed?.({specs:c,indexUrls:i}),a.declined.length?1:0}async function qt(r,e,t){let n=a=>({kind:"exited",code:a});if(e.kind==="install")return r.pyimport("bfwc.threads").install(),n(await Qr(r,e,t));let s=e.kind==="serve"&&e.server.appDir?C(t.cwd,e.server.appDir):t.cwd;if(await Xr(r,s,t),e.kind==="serve")return{kind:"serving",server:await Nt(r,e.server)};let o=Fe(r,t.cwd),i;return e.kind==="script"?(await Ft(r,o(e.path),t),i=await Me(r,"script",e.path,e.argv)):e.kind==="code"?(await Ft(r,e.code,t),i=await Me(r,"code",e.code,e.argv)):i=await Me(r,"module",e.module,e.argv),i==="serve"?{kind:"serving",server:await Dt(r)}:n(i)}var G=class{constructor(e,t){l(this,"kind",e);l(this,"post",t);l(this,"ends",new Map)}owns(e){return e.type===`${this.kind}-data`||e.type===`${this.kind}-ack`||e.type===`${this.kind}-close`}get size(){return this.ends.size}add(e,t){let{kind:n}=this;this.ends.set(e,t),t.manualFlowControl(),t.onData(s=>this.post({type:`${n}-data`,connId:e,data:s})),t.onConsumed(s=>this.post({type:`${n}-ack`,connId:e,bytes:s})),t.onClose(()=>{this.ends.delete(e)&&this.post({type:`${n}-close`,connId:e})})}receive(e){let t=this.ends.get(e.connId);e.type===`${this.kind}-data`?t?.send(e.data):e.type===`${this.kind}-ack`?t?.consumed(e.bytes):this.hangUp(e.connId)}hangUp(e){let t=this.ends.get(e);this.ends.delete(e),t?.close()}closeAll(e=!1){let t=[...this.ends.keys()];for(let n of t)this.hangUp(n),e&&this.post({type:`${this.kind}-close`,connId:n})}};var Zr=new Set(["socket-data","socket-ack","socket-close","dial-result","dial-data","dial-ack","dial-close"]);function en(r){return Zr.has(r.type)}function Wt(r){let e=tn(r);return{dial:t=>e.dial(t),receive(t){return!en(t)||!t.type.startsWith("dial")?!1:(e.receive(t),!0)}}}function tn(r){let e=new G("socket",r),t=new G("dial",r),n=new Map,s=1,o=i=>{let a=s++;return r({type:"dial",connId:a,...i}),new Promise(c=>{n.set(a,f=>{if(!f)return c(void 0);let[p,h]=W();t.add(a,p),c(h)})})};return{upgraded(i,a,c){if(!c)return r({type:"socket-close",connId:i});let[f,p]=W();e.add(i,f),c(a,p)},accepted(i,a){if(!a)return r({type:"socket-close",connId:i});e.add(i,Pe(a.accept))},dial:i=>o({port:i}),dialUpgrade:(i,a)=>o({port:i,upgrade:a}),receive(i){if(i.type==="dial-result"){let a=n.get(i.connId);return n.delete(i.connId),a?.(i.ok)}if(e.owns(i))return e.receive(i);if(t.owns(i))return t.receive(i)}}}var he=class{constructor(e,t,n=65536){l(this,"channel",e);l(this,"highWaterMark",n);l(this,"queue",[]);l(this,"unacked",0);l(this,"ended",!1);e.manualFlowControl(),e.onData(s=>{this.queue.push(s),t()}),e.onConsumed(s=>{this.unacked=Math.max(0,this.unacked-s),this.unacked<=this.highWaterMark&&t()}),e.onClose(()=>{this.ended=!0,t()})}get writable(){return this.unacked<=this.highWaterMark}tryRecv(e){let t=this.queue.shift();if(!t)return this.ended?null:void 0;let n=t.byteLength>e?t.subarray(0,e):t;return n!==t&&this.queue.unshift(t.subarray(e)),this.channel.closed||this.channel.consumed(n.byteLength),n}send(e){this.channel.send(e),this.unacked+=e.byteLength}close(){this.ended=!0,this.queue.length=0,this.channel.close()}};var nn=new Set(["localhost","127.0.0.1","::1","0.0.0.0",""]),$t=r=>{let e=r.wakeReader;r.wakeReader=void 0,e?.();for(let t of r.wakeSenders.splice(0))t()};function sn(r,e=65536){let t=new Map,n=1,s=o=>{let i=t.get(o);if(!i)throw new Error(`Bad file descriptor: connection ${o} is closed.`);return i};return{async connect(o,i){if(!nn.has(o.toLowerCase()))throw new Error(`connect ECONNREFUSED ${o}:${i} (only localhost is reachable in the browser runtime)`);let a=await r(i);if(!a)throw new Error(`connect ECONNREFUSED ${o}:${i}`);let c=n++,f={wakeSenders:[]},p=Object.assign(f,{endpoint:new he(a,()=>$t(f),e)});return t.set(c,p),c},async send(o,i){let a=s(o),{endpoint:c}=a;if(c.ended)throw new Error("Broken pipe: the connection is closed.");for(c.send(i);!c.writable&&!c.ended;)await new Promise(f=>a.wakeSenders.push(f))},async recv(o,i){let a=s(o);for(;;){let c=a.endpoint.tryRecv(i);if(c!==void 0)return c;await new Promise(f=>a.wakeReader=f)}},close(o){let i=t.get(o);i&&(i.endpoint.close(),$t(i),t.delete(o))}}}function Ht(r){let e=Wt(r);return{transport:sn(t=>e.dial(t)),receive:t=>e.receive(t)}}var on="_bfwc_tcp",me="timeout",jt=r=>new Promise(e=>setTimeout(()=>e(me),r));function an(r){let e=new Map;return{async connect(t,n,s){let o=r.connect(t,n);if(s==null)return o;let i=await Promise.race([o,jt(s)]);if(i===me)throw o.then(a=>r.close(a),()=>{}),new Error("timed out");return i},send:(t,n)=>Promise.resolve(r.send(t,n.slice())),async recv(t,n,s){let o=e.get(t)??r.recv(t,n);e.set(t,o);let i=s==null?await o:await Promise.race([o,jt(s)]);return i===me?me:(e.delete(t),i??void 0)},shutdown:t=>r.shutdown?.(t),close(t){e.delete(t),r.close(t)}}}function Gt(r,e){r.registerJsModule(on,an(e)),r.runPython(`import bfwc.vsocket
bfwc.vsocket.install()`)}var Vt=r=>typeof r=="object"&&r!==null?r.type:void 0;var zt=r=>Vt(r)==="checkpoint"||Vt(r)==="training-saved-ack";var cn="_bfwc_training",dn=50,ln=12e4;function*Kt(r,e,t=""){for(let n of r.readdir(e)){if(n==="."||n==="..")continue;let s=`${e}/${n}`,o=t?`${t}/${n}`:n,{mode:i}=r.lstat(s);r.isLink(i)||(r.isDir(i)?yield*Kt(r,s,o):r.isFile(i)&&(yield[o,s]))}}var pn=r=>r.analyzePath($).exists?[...Kt(r,$)]:[];function Yt(r){let e=!1,t,n=0,s=0,o=new Map;async function i(a=!1){if(!t)return{ok:!1,error:"Not a training process.",confirmed:!1};let{py:c,options:f}=t,p=++n,h;try{if(h=pn(c.FS),a&&h.length===0)return{ok:!0,confirmed:!1};for(let[u,b]of h){let d=c.FS.readFile(b);r({type:"training-artifact",saveId:p,path:u,bytes:d},[d.buffer])}}catch(u){return{ok:!1,error:`Could not read the artifacts: ${u instanceof Error?u.message:String(u)}`,confirmed:!1}}let m=f.acks?new Promise(u=>{o.set(p,u),setTimeout(()=>o.get(p)===u&&(o.delete(p),u({ok:!1,error:"The page did not acknowledge the save.",confirmed:!1})),ln)}):void 0;return r({type:"training-saved",saveId:p,files:h.length}),m??{ok:!0,confirmed:!1}}return{receive(a){return zt(a)?a.type==="checkpoint"?(e=!0,!0):(o.get(a.saveId)?.(a.superseded?{ok:!0,confirmed:!1,superseded:!0}:{ok:a.ok,error:a.error,confirmed:a.ok}),o.delete(a.saveId),!0):!1},install(a,c){t={py:a,options:c,cell:c.flag?new Int32Array(c.flag):void 0};let f=t.cell;a.registerJsModule(cn,{checkpoint_requested:()=>e||f!==void 0&&Atomics.load(f,0)!==0,should_yield:()=>{if(f||e)return!1;let p=Date.now();return p-s<dn?!1:(s=p,!0)},tick:()=>new Promise(p=>setTimeout(p,0)),save:()=>i().then(p=>({error:p.ok?"":p.error??"The save failed.",confirmed:p.confirmed}))})},async saveAtExit(a){if(!t)return;let c=await i(!0);c.ok||a(`bfwc.training: the artifacts were not saved: ${c.error??"unknown error"}
`)}}}var fn=r=>`[Errno 98] error while attempting to bind on address ('0.0.0.0', ${r}): address already in use
`,un=r=>/fatal error/i.test(r instanceof Error?r.message:String(r));function Jt(r){let e=[],t=new TextDecoder,n=r.tcp?void 0:Ht(r.post),s=r.tcp??n.transport,o=Yt((a,c)=>r.post(a,c)),i=a=>e.push(...a.split(/(?<=\n)/).filter(Boolean));return et(r.post,a=>{async function c(p,h){let m={...p.env,PYTHONDONTWRITEBYTECODE:"1",PYTHONUNBUFFERED:"1",PWD:j(p.cwd)},u=await r.loadPyodide({indexURL:p.python?.indexURL,env:m}),b=O=>({write:Ue=>(a.io[O](Ue.slice()),Ue.length),isatty:!1});u.setStdout(b("stdout")),u.setStderr(b("stderr")),u.setStdin({stdin:()=>e.shift()??null,isatty:!1}),dt(u),Gt(u,s);let d=p.python?.training;d&&o.install(u,d);let y=await It(u,p.python?.extensions??[],r.importModule??Le);xt(h,u.FS);let g=Et(u.FS,O=>{a.exited||r.post({type:"fs",ops:O})});a.mounted({apply:O=>g.quietly(()=>Pt(u.FS,O)),flush:()=>g.flush()});let w=u.pyimport("bfwc.run").bootstrap,E=u.toPy(m);try{w(E,j(p.cwd))}finally{E.destroy?.()}return{py:u,provided:y}}async function f(p,h,m){let{py:u,provided:b}=await c(p,m);if(a.exited)return{kind:"exited",code:0};let d=await qt(u,h,{cwd:j(p.cwd),env:p.env,io:{stdout:a.io.stdout,stderr:a.io.stderr,installed:g=>r.post({type:"python-installed",...g})},installs:p.python?.installs??[],provided:b});if(d.kind==="exited")return o.saveAtExit(a.io.stderr).then(()=>d);let y=d.server;return{kind:"serving",server:{port:y.spec.port,handle:hn(y,a),close:()=>y.close()},banner:`Serving ${y.spec.interface.toUpperCase()} app ${y.spec.app} on http://localhost:${y.spec.port} (request-driven)
`}}return{addressInUse:fn,plan(p){let h=ut(p.command,p.args,p.env);if(!h.ok)return{ok:!1,message:`${p.command}: ${h.reason}
`,code:2};let m=yt(h.invocation,j);return{ok:!0,port:m.kind==="serve"?m.server.port:void 0,run:u=>f(p,m,u)}},stdin:p=>i(p===null?t.decode():typeof p=="string"?p:t.decode(p,{stream:!0})),receive:p=>o.receive(p)||!!n?.receive(p)}})}function hn(r,e){return t=>r.handle(t).catch(n=>{throw un(n)&&(e.io.stderr(`${n instanceof Error?n.message:String(n)}
`),e.exit(1)),n})}var Xt=globalThis,mn=Jt({post:(r,e)=>Xt.postMessage(r,e),loadPyodide:r=>$e(r)});Xt.addEventListener("message",r=>mn.receive(r.data));})();
