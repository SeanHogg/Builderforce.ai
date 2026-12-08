"use strict";(()=>{var In=Object.defineProperty;var cr=r=>{throw TypeError(r)};var Dn=(r,e,t)=>e in r?In(r,e,{enumerable:!0,configurable:!0,writable:!0,value:t}):r[e]=t;var d=(r,e,t)=>Dn(r,typeof e!="symbol"?e+"":e,t),Nn=(r,e,t)=>e.has(r)||cr("Cannot "+t);var ur=(r,e,t)=>e.has(r)?cr("Cannot add the same private member more than once"):e instanceof WeakSet?e.add(r):e.set(r,t);var fr=(r,e,t)=>(Nn(r,e,"access private method"),t);var ft="3.1.62";var Mn={"8.1":"8.1.34","8.2":"8.2.35","8.3":"8.3.36","8.4":"8.4.27"},pr=Object.keys(Mn),qn="https://cdn.jsdelivr.net/npm/",Un=r=>r.endsWith("/")?r:`${r}/`;function De(r){let e=r??"8.3";if(!pr.includes(e))throw new Error(`PHP ${e} is not available in the browser runtime (php-wasm ${ft} builds ${pr.join(", ")}).`);return e}function Fn(r,e,t){let n=Un(r);return{universal:`${n}@php-wasm/universal@${ft}/+esm`,loader:`${n}@php-wasm/web-${e.replace(".","-")}@${ft}/${t}/php_${e.replace(".","_")}.js`}}var xe;async function dr(r={}){let e=De(r.phpVersion),t="Suspending"in WebAssembly?"jspi":"asyncify",n=Fn(r.baseUrl??qn,e,t),s=`${n.universal} ${n.loader}`;if(xe?.key!==s){let f=Promise.all([import(n.universal),import(n.loader)]);xe={key:s,load:f},f.catch(()=>{xe?.load===f&&(xe=void 0)})}let[i,o]=await xe.load,a=globalThis;a.setImmediate??(a.setImmediate=f=>setTimeout(f,0));let l=await i.loadPHPRuntime(o,{phpWasmAsyncMode:t,websocket:{}}),u=new i.PHP(l);return{php:u,module:u[i.__private__dont__use]}}var Bn=/^(?:[^/]|$)|\/\/|\/\.\.?(?:\/|$)|[\s\S]\/$|\\/;function _(r){if(!Bn.test(r))return r;let e=[];for(let t of r.replace(/\\/g,"/").split("/"))!t||t==="."||(t===".."?e.pop():e.push(t));return"/"+e.join("/")}function F(r){let e=_(r),t=e.lastIndexOf("/");return t<=0?"/":e.slice(0,t)}function hr(r){let e=_(r);return e.slice(e.lastIndexOf("/")+1)}function x(...r){return _(r.join("/"))}function pe(r,e){return e.startsWith("/")?_(e):x(r,e)}function pt(r){let e=hr(r),t=e.lastIndexOf(".");return t<=0?"":e.slice(t).toLowerCase()}var W=class{constructor(e){d(this,"bytes");this.bytes=e}},ht=64*1024*1024,$r=new TextEncoder,mr=new TextDecoder,jn=/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;function gr(r){let e=r.isWellFormed;return e?e.call(r):!jn.test(r)}function qe(r){let e=0;for(let t=0;t<r.length;t++){let n=r.charCodeAt(t);n<128?e+=1:n<2048?e+=2:n>=55296&&n<=56319&&t+1<r.length&&(r.charCodeAt(t+1)&64512)===56320?(e+=4,t++):e+=3}return e}function Ne(r,e){let t=new Uint8Array(r.byteLength+e.byteLength);return t.set(r,0),t.set(e,r.byteLength),t}var dt=r=>r.length*2,Me=class{constructor(e=ht){d(this,"budget");d(this,"decoded",new Map);d(this,"cached",0);this.budget=e}encode(e){return typeof e=="string"&&gr(e)?new W($r.encode(e)):e}read(e,t){let n=this.decoded.get(e);if(n!==void 0)return this.decoded.delete(e),this.decoded.set(e,n),n;let s=mr.decode(t.bytes);return this.remember(e,s),s}append(e,t,n){return this.forget(e),typeof n!="string"?Ne(t.bytes,n):gr(n)?new W(Ne(t.bytes,$r.encode(n))):mr.decode(t.bytes)+n}forget(e){let t=this.decoded.get(e);t!==void 0&&(this.decoded.delete(e),this.cached-=dt(t))}cachedBytes(){return this.cached}remember(e,t){let n=dt(t);if(!(n>this.budget)){for(let[s,i]of this.decoded){if(this.cached+n<=this.budget)break;this.decoded.delete(s),this.cached-=dt(i)}this.decoded.set(e,t),this.cached+=n}}};var Se={file:()=>!1,dir:()=>!1,explicitDir:()=>!1,names:()=>[],read:()=>{},size:()=>{},version:()=>{},mtime:()=>{},files:()=>[],order:()=>[],explicitDirs:()=>[],replace:()=>{},remove:()=>{},removeExplicit:()=>{},pending:0,retained:!1},$t=1,mt=2,yr=65536,Hn=8192,Ue=class{constructor(e,t,n){d(this,"pack");d(this,"versionBase");d(this,"mountedAt");d(this,"taken",new Map);d(this,"removedDirs",new Set);d(this,"decoded",new Map);d(this,"memo",new Map);d(this,"dirMemo",new Map);d(this,"namesMemo",new Map);this.pack=e,this.versionBase=t,this.mountedAt=n,e.pending===0&&e.release()}get pending(){return this.pack.pending}get retained(){return this.pack.retained}file(e){return this.liveIndex(e)>=0}dir(e){let t=this.dirMemo.get(e);if(t!==void 0)return t;let{fileCount:n}=this.pack,s=e==="/"?"/":e+"/",i=this.search(n,this.total,e)>=0||this.hasBelow(0,n,s)||this.hasBelow(n,this.total,s);return this.dirMemo.size>=yr&&(this.dirMemo=new Map),this.dirMemo.set(e,i),i}explicitDir(e){let t=this.search(this.pack.fileCount,this.total,e);return t>=0&&!this.removedDirs.has(t)}names(e){let t=this.namesMemo.get(e);if(t)return t.slice();let n=e==="/"?"/":e+"/",s=new Set;this.collect(this.pack.fileCount,this.total,n,s),this.collect(0,this.pack.fileCount,n,s);let i=[...s];return this.namesMemo.size>=Hn&&(this.namesMemo=new Map),this.namesMemo.set(e,i),i.slice()}read(e){let t=this.liveIndex(e);if(t<0)return;let n=this.decoded.get(t);return n===void 0&&(n=this.pack.read(t),this.decoded.set(t,n),this.pack.settle()),n}size(e){let t=this.liveIndex(e);if(t<0)return;let n=this.pack.size(t);if(n!==void 0)return n;let s=this.read(e);return typeof s=="string"?qe(s):s.byteLength}version(e){let t=this.liveIndex(e);return t<0?void 0:this.versionBase+t+1}mtime(e){return this.liveIndex(e)<0?void 0:this.mountedAt}files(){let e=this.pack.allPaths(),t=[];for(let n=0;n<this.pack.fileCount;n++)this.taken.has(n)||t.push(e[n]);return t}order(){let e=this.pack.allPaths(),t=[];for(let n=0;n<this.pack.fileCount;n++)this.taken.get(n)!==mt&&t.push(e[n]);return t}explicitDirs(){let e=this.pack.allPaths(),t=[];for(let n=this.pack.fileCount;n<this.total;n++)this.removedDirs.has(n)||t.push(e[n]);return t}replace(e){this.take(e,$t)}remove(e){this.take(e,mt)}removeExplicit(e){let t=this.search(this.pack.fileCount,this.total,e);t>=0&&this.removedDirs.add(t)}get total(){return this.pack.fileCount+this.pack.dirCount}take(e,t){let n=this.indexOf(e);if(n<0)return;let s=this.taken.get(n);s===mt||s===$t&&t===$t||(this.taken.set(n,t),s===void 0&&(this.decoded.delete(n)||this.pack.settle()))}indexOf(e){let t=this.memo.get(e);if(t!==void 0)return t;let n=this.search(0,this.pack.fileCount,e);return this.memo.size>=yr&&(this.memo=new Map),this.memo.set(e,n),n}liveIndex(e){let t=this.indexOf(e);return t>=0&&!this.taken.has(t)?t:-1}search(e,t,n){let s=this.lowerBound(e,t,n);return s<t&&this.pack.path(s)===n?s:-1}lowerBound(e,t,n){let s=e,i=t;for(;s<i;){let o=s+i>>>1;this.pack.path(o)<n?s=o+1:i=o}return s}endOfRun(e,t,n){let s=e,i=t;for(;s<i;){let o=s+i>>>1;this.pack.path(o).startsWith(n)?s=o+1:i=o}return s}hasBelow(e,t,n){let s=this.lowerBound(e,t,n);return s<t&&this.pack.path(s).startsWith(n)}collect(e,t,n,s){let i=this.lowerBound(e,t,n);for(;i<t;){let o=this.pack.path(i);if(!o.startsWith(n))return;let a=o.indexOf("/",n.length);a<0?(s.add(o.slice(n.length)),i++):(s.add(o.slice(n.length,a)),i=this.endOfRun(i,t,o.slice(0,a+1)))}}};var Fe=class{constructor(e,t,n){d(this,"files");d(this,"children");d(this,"explicit");d(this,"layer",Se);d(this,"materialised",new Set);d(this,"hasFile",e=>this.files.has(e)||this.layer.file(e));d(this,"hasDir",e=>this.children.has(e)||!this.materialised.has(e)&&this.layer.dir(e));d(this,"isExplicit",e=>this.explicit.has(e)||this.layer.explicitDir(e));d(this,"entriesOf",e=>{let t=this.children.get(e);if(t||this.materialised.has(e)||!this.layer.dir(e))return t;let n=new Set(this.layer.names(e));return this.children.set(e,n),this.materialised.add(e),n});this.files=e,this.children=t,this.explicit=n}mount(e,t){if(this.layer===Se&&this.files.size===0&&this.explicit.size===0&&this.children.size===1&&this.children.get("/").size===0)return this.layer=new Ue(e,t,Date.now()),this.children.set("/",new Set(this.layer.names("/"))),this.materialised.add("/"),e.fileCount}stats(){let e=this.layer.pending;for(let t of this.files.values())typeof t=="function"&&e++;return{pendingLazy:e,packRetained:this.layer.retained}}markExplicit(e){this.isExplicit(e)||this.explicit.add(e)}dropExplicit(e){this.explicit.delete(e),this.layer.removeExplicit(e)}gone(e){this.layer!==Se&&this.materialised.add(e)}names(e){return this.materialised.has(e)?[]:this.layer.names(e)}retire(e,t){let n=this.files.get(e);typeof n=="function"&&n.drop?.(),t==="remove"?this.layer.remove(e):this.layer.replace(e)}read(e){return this.layer.read(e)}size(e){return this.layer.size(e)}version(e){return this.layer.version(e)}mtime(e){return this.layer.mtime(e)}mountedFiles(){return this.layer.files()}orderedFiles(){if(this.layer===Se)return[...this.files.keys()];let e=this.layer.order(),t=new Set(e);return[...e,...[...this.files.keys()].filter(n=>!t.has(n))]}orderedExplicit(){return[...this.layer.explicitDirs(),...this.explicit]}};var Q=class{constructor(e,t){d(this,"buf");d(this,"used");this.used=e.byteLength+t.byteLength,this.buf=new Uint8Array(this.used),this.buf.set(e,0),this.buf.set(t,e.byteLength)}get byteLength(){return this.used}get capacity(){return this.buf.byteLength}append(e){let t=this.used+e.byteLength;if(t>this.buf.byteLength){let n=Wn(t,this.buf.byteLength*2);n.set(this.buf.subarray(0,this.used),0),this.buf=n}this.buf.set(e,this.used),this.used=t}release(){return this.used===this.buf.byteLength?this.buf:this.buf.slice(0,this.used)}};function Wn(r,e){let t=Math.max(r,e);if(t===r)return new Uint8Array(r);try{return new Uint8Array(t)}catch(n){if(!(n instanceof RangeError))throw n;return new Uint8Array(r)}}function Gn(r,e){for(let t=F(e);t!=="/";t=F(t))if(r.hasFile(t))throw new Error(`ENOTDIR: not a directory, '${t}'`)}var Be=new TextEncoder;function He(r,e){return typeof r=="string"&&typeof e=="string"?r+e:Ne(typeof r=="string"?Be.encode(r):r,typeof e=="string"?Be.encode(e):e)}var zn=new TextDecoder,je,vr,oe=class{constructor(e={}){ur(this,je);d(this,"files",new Map);d(this,"versions",new Map);d(this,"mtimes",new Map);d(this,"children",new Map([["/",new Set]]));d(this,"explicit",new Set);d(this,"base",new Fe(this.files,this.children,this.explicit));d(this,"listeners",new Map);d(this,"queued",[]);d(this,"dispatching",!1);d(this,"clock",0);d(this,"text");d(this,"content",e=>{let t=this.files.get(e);if(t===void 0)return this.base.read(e);if(t instanceof Q){let s=t.release();return this.files.set(e,s),s}if(t instanceof W)return this.text.read(e,t);if(typeof t!="function")return t;let n=t();return this.store(e,n),n});d(this,"store",(e,t)=>{this.text?.forget(e),this.files.set(e,this.text&&typeof t!="function"?this.text.encode(t):t)});this.text=e.textAsBytes?new Me(e.decodedCacheBytes??ht):void 0}writeFile(e,t){let n=_(e);if(n==="/"||this.base.hasDir(n))throw new Error(`EISDIR: illegal operation on a directory, open '${n}'`);let s=!this.base.hasFile(n);this.files.has(n)||this.link(n),this.base.retire(n,"replace"),this.store(n,t),this.versions.set(n,++this.clock),this.mtimes.set(n,Date.now()),this.emit({type:"write",path:n,created:s})}appendFile(e,t){let n=_(e);if(!this.base.hasFile(n)){this.writeFile(n,t);return}let s=this.files.get(n),i=fr(this,je,vr).call(this,n,s,t);this.files.has(n)||this.link(n),this.base.retire(n,"replace"),i instanceof Q?(this.text?.forget(n),this.files.set(n,i)):i instanceof W?this.files.set(n,i):this.store(n,i),this.versions.set(n,++this.clock),this.mtimes.set(n,Date.now());let o=t;typeof t!="string"&&(o=new Uint8Array(t.byteLength),o.set(t,0)),this.emit({type:"write",path:n,created:!1,appended:o})}readFile(e){return this.content(_(e))}readText(e){let t=this.readFile(e);if(t!==void 0)return typeof t=="string"?t:zn.decode(t)}isFile(e){return this.base.hasFile(_(e))}isDirectory(e){return this.base.hasDir(_(e))}exists(e){return this.isFile(e)||this.isDirectory(e)}mkdir(e){let t=_(e);if(this.base.hasFile(t))throw new Error(`EEXIST: file already exists, mkdir '${t}'`);if(t==="/")return;let n=this.base.hasDir(t),s=n&&!this.base.isExplicit(t);if(this.ensureDir(t),this.base.markExplicit(t),n){s&&this.emit({type:"mkdir",path:t,promoted:!0},!0);return}this.emit({type:"mkdir",path:t})}seed(e,t=[]){for(let s of t){let i=_(s);if(i!=="/"){if(this.base.hasFile(i))throw new Error(`EEXIST: file already exists, mkdir '${i}'`);this.ensureDir(i),this.base.markExplicit(i)}}let n=Date.now();for(let[s,i]of e){let o=_(s);if(o==="/"||this.base.hasDir(o))throw new Error(`EISDIR: illegal operation on a directory, open '${o}'`);this.files.has(o)||this.link(o),this.base.retire(o,"replace"),this.store(o,i),this.versions.set(o,++this.clock),this.mtimes.set(o,n)}}mountPack(e){let t=this.base.mount(e,this.clock);if(t!==void 0)this.clock+=t;else{let{files:n,dirs:s}=e.unpack();this.seed(n,s)}}mountStats(){return this.base.stats()}heldContent(){let e={stringChars:0,encodedBytes:0,binaryBytes:0,cachedBytes:this.text?.cachedBytes()??0};for(let t of this.files.values())typeof t=="string"?e.stringChars+=t.length:t instanceof Q?e.binaryBytes+=t.capacity:t instanceof W?e.encodedBytes+=t.bytes.byteLength:t instanceof Uint8Array&&(e.binaryBytes+=t.byteLength);return e}readdir(e){let t=_(e);return[...this.children.get(t)??this.base.names(t)].sort()}entries(e){let t=_(e);return this.readdir(t).map(n=>({name:n,kind:this.base.hasDir(x(t,n))?"directory":"file"}))}rename(e,t){let n=_(e),s=_(t);if(n===s)return;if(!this.exists(n))throw new Error(`ENOENT: no such file or directory, rename '${n}' -> '${s}'`);if(this.exists(s))throw new Error(`EEXIST: file already exists, rename '${n}' -> '${s}'`);if(s.startsWith(n+"/"))throw new Error(`EINVAL: cannot move '${n}' into itself`);if(Gn(this.base,s),this.base.hasFile(n)){let l=this.content(n);this.removeFile(n),this.writeFile(s,l);return}let i=n+"/",o=this.base.orderedFiles().filter(l=>l.startsWith(i)).map(l=>[l,this.content(l)]),a=this.base.orderedExplicit().filter(l=>l===n||l.startsWith(i));this.rm(n),this.mkdir(s);for(let l of a)this.mkdir(s+l.slice(n.length));for(let[l,u]of o)this.writeFile(s+l.slice(n.length),u)}list(){return[...this.base.mountedFiles(),...this.files.keys()].sort()}explicitDirectories(){return this.base.orderedExplicit().sort()}rm(e){let t=_(e);if(this.base.hasFile(t)){this.removeFile(t);return}let n=this.base.entriesOf(t);if(!n)return;for(let i of[...n])this.rm(t==="/"?"/"+i:`${t}/${i}`);if(t==="/")return;let s=this.base.isExplicit(t);s&&this.base.dropExplicit(t),this.children.has(t)&&this.unlinkDir(t),s&&this.emit({type:"remove",path:t})}size(e){let t=_(e),n=this.files.get(t);if(n===void 0)return this.base.size(t);if(n instanceof Q)return n.byteLength;if(n instanceof W)return n.bytes.byteLength;let s=typeof n=="function"?this.content(t):n;return typeof s=="string"?qe(s):s.byteLength}version(e){let t=_(e);return this.versions.get(t)??this.base.version(t)}mtime(e){let t=_(e);return this.mtimes.get(t)??this.base.mtime(t)}writeTree(e,t="/"){for(let[n,s]of Object.entries(e)){let i=x(t,n);typeof s=="string"||s instanceof Uint8Array?this.writeFile(i,s):(this.mkdir(i),this.writeTree(s,i))}}toFlat(){let e={};for(let t of this.base.orderedFiles())e[t.slice(1)]=this.content(t);return e}watch(e,t={}){let n=t.under===void 0?void 0:_(t.under),s=n===void 0||n==="/"?e:i=>(i.path===n||i.path.startsWith(n+"/"))&&e(i);return this.listeners.set(s,!!t.promotions),()=>this.listeners.delete(s)}removeFile(e){this.base.retire(e,"remove"),this.text?.forget(e),this.files.delete(e),this.versions.delete(e),this.mtimes.delete(e),this.unlink(e),this.emit({type:"remove",path:e})}link(e){let t=F(e);this.ensureDir(t),this.children.get(t).add(e.slice(e.lastIndexOf("/")+1))}ensureDir(e){if(!this.base.entriesOf(e)){if(this.base.hasFile(e))throw new Error(`ENOTDIR: not a directory, '${e}'`);this.link(e),this.children.set(e,new Set)}}unlink(e){let t=F(e),n=this.base.entriesOf(t);n&&(n.delete(e.slice(e.lastIndexOf("/")+1)),n.size===0&&t!=="/"&&!this.base.isExplicit(t)&&this.unlinkDir(t))}unlinkDir(e){this.children.delete(e),this.base.gone(e),this.unlink(e)}emit(e,t=!1){if(this.queued.push([e,t]),!this.dispatching){this.dispatching=!0;try{for(let n=this.queued.shift();n;n=this.queued.shift()){let[s,i]=n;for(let[o,a]of this.listeners)(a||!i)&&o(s)}}finally{this.dispatching=!1,this.queued.length=0}}}};je=new WeakSet,vr=function(e,t,n){if(t instanceof Q)return t.append(typeof n=="string"?Be.encode(n):n),t;if(typeof n=="string")return t instanceof W?this.text.append(e,t,n):He(this.content(e),n);if(t instanceof W)return this.text.forget(e),new Q(t.bytes,n);let s=this.content(e);return new Q(typeof s=="string"?Be.encode(s):s,n)};function _e(r,e){for(let t of e)t.op==="write"?r.writeFile(t.path,t.content):t.op==="append"?r.appendFile(t.path,t.content):t.op==="mkdir"?r.mkdir(t.path):r.rm(t.path)}var br=()=>{throw new Error("This snapshot carries its file contents as a host handle, and no opener for it was given.")};function wr(r,e=0){let t=r;return{byteLength:r.byteLength-e,read(n,s){if(!t)throw new Error("These pack contents were released.");return new Uint8Array(t,e+n,s)},release(){t=void 0}}}var Qn=new TextDecoder("utf-8",{ignoreBOM:!0});function gt(r){let e="";for(let t=0;t<r.length;t+=8192)e+=String.fromCharCode.apply(null,r.subarray(t,t+8192));return e}var We=class{constructor(e,t){d(this,"seq");d(this,"fileCount");d(this,"dirCount");d(this,"lengths");d(this,"units");d(this,"starts");d(this,"contents");d(this,"waiting");let n=new Uint32Array(e,0,8);if(n[0]!==1263552066||n[1]!==1)throw new Error("Not a file-system pack (or a pack from another runtime version).");this.seq=n[2]+n[3]*2**32,this.fileCount=n[4],this.dirCount=n[5];let s=n[6],i=this.fileCount+this.dirCount;this.lengths=new Uint32Array(e,32,i);let o=(8+i)*4;this.units=new Uint16Array(e,o+this.fileCount*12,s),this.contents={source:t??wr(e,n[7]),table:new Uint32Array(e,o,this.fileCount*3)},this.waiting=this.fileCount}get retained(){return this.contents!==void 0}get pending(){return this.waiting}path(e){let t=this.starts??(this.starts=this.buildStarts());return gt(this.units.subarray(t[e],t[e+1]))}allPaths(){let e=this.fileCount+this.dirCount,t=gt(this.units),n=new Array(e),s=0;for(let i=0;i<e;i++){let o=s+this.lengths[i];n[i]=t.slice(s,o),s=o}return n}entry(e){let t=this.contents?.table;if(!t)throw new Error("This pack was released: every file in it was already read, replaced or removed.");return{kind:t[e*3],offset:t[e*3+1],length:t[e*3+2]}}size(e){let t=this.contents?.table;if(!(!t||t[e*3]===2))return t[e*3+2]}read(e){let t=this.contents;if(!t)throw new Error("This pack was released: every file in it was already read, replaced or removed.");let n=t.table[e*3],s=t.source.read(t.table[e*3+1],t.table[e*3+2]);return n===1?s.slice():n===2?gt(new Uint16Array(s.slice().buffer)):Qn.decode(s)}settle(){this.waiting>0&&--this.waiting===0&&this.release()}release(){this.contents&&(this.lengths=this.lengths.slice(),this.units=this.units.slice(),this.contents.source.release?.(),this.contents=void 0)}unpack(){let e=this.allPaths(),t=new Array(this.fileCount);for(let n=0;n<this.fileCount;n++)t[n]=[e[n],Kn(this,n)];return{seq:this.seq,files:t,dirs:e.slice(this.fileCount),reader:this}}buildStarts(){let e=this.fileCount+this.dirCount,t=new Uint32Array(e+1);for(let n=0;n<e;n++)t[n+1]=t[n]+this.lengths[n];return t}};function Kn(r,e){let t=!1,n=()=>{t||(t=!0,r.settle())};return Object.assign(()=>{let i=r.read(e);return n(),i},{drop:n})}var ho=1024*1024;var $o=8*1024*1024;function Ge(r,e,t=br){r.mountPack(new We(e.pack,e.contents===void 0?void 0:t(e.contents))),_e(r,e.ops)}function yt(r,e){let t=_(e),n=_(r);return n==="/"?t:t==="/"?n:n+t}var M=Uint8Array,de=Uint16Array,Yn=Int32Array,xr=new M([0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0,0,0,0]),Sr=new M([0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13,0,0]),Zn=new M([16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15]),_r=function(r,e){for(var t=new de(31),n=0;n<31;++n)t[n]=e+=1<<r[n-1];for(var s=new Yn(t[30]),n=1;n<30;++n)for(var i=t[n];i<t[n+1];++i)s[i]=i-t[n]<<5|n;return{b:t,r:s}},kr=_r(xr,2),Er=kr.b,Jn=kr.r;Er[28]=258,Jn[258]=28;var Cr=_r(Sr,0),Xn=Cr.b,wo=Cr.r,Pt=new de(32768);for(k=0;k<32768;++k)X=(k&43690)>>1|(k&21845)<<1,X=(X&52428)>>2|(X&13107)<<2,X=(X&61680)>>4|(X&3855)<<4,Pt[k]=((X&65280)>>8|(X&255)<<8)>>1;var X,k,ke=(function(r,e,t){for(var n=r.length,s=0,i=new de(e);s<n;++s)r[s]&&++i[r[s]-1];var o=new de(e);for(s=1;s<e;++s)o[s]=o[s-1]+i[s-1]<<1;var a;if(t){a=new de(1<<e);var l=15-e;for(s=0;s<n;++s)if(r[s])for(var u=s<<4|r[s],f=e-r[s],c=o[r[s]-1]++<<f,h=c|(1<<f)-1;c<=h;++c)a[Pt[c]>>l]=u}else for(a=new de(n),s=0;s<n;++s)r[s]&&(a[s]=Pt[o[r[s]-1]++]>>15-r[s]);return a}),Ee=new M(288);for(k=0;k<144;++k)Ee[k]=8;var k;for(k=144;k<256;++k)Ee[k]=9;var k;for(k=256;k<280;++k)Ee[k]=7;var k;for(k=280;k<288;++k)Ee[k]=8;var k,Tr=new M(32);for(k=0;k<32;++k)Tr[k]=5;var k;var es=ke(Ee,9,1);var ts=ke(Tr,5,1),vt=function(r){for(var e=r[0],t=1;t<r.length;++t)r[t]>e&&(e=r[t]);return e},G=function(r,e,t){var n=e/8|0;return(r[n]|r[n+1]<<8)>>(e&7)&t},bt=function(r,e){var t=e/8|0;return(r[t]|r[t+1]<<8|r[t+2]<<16)>>(e&7)},rs=function(r){return(r+7)/8|0},St=function(r,e,t){return(e==null||e<0)&&(e=0),(t==null||t>r.length)&&(t=r.length),new M(r.subarray(e,t))};var ns=["unexpected EOF","invalid block type","invalid length/literal","invalid distance","stream finished","no stream handler",,"no callback","invalid UTF-8 data","extra field too long","date not in range 1980-2099","filename too long","stream finishing","invalid zip data"],N=function(r,e,t){var n=new Error(e||ns[r]);if(n.code=r,Error.captureStackTrace&&Error.captureStackTrace(n,N),!t)throw n;return n},ss=function(r,e,t,n){var s=r.length,i=n?n.length:0;if(!s||e.f&&!e.l)return t||new M(0);var o=!t,a=o||e.i!=2,l=e.i;o&&(t=new M(s*3));var u=function(or){var ar=t.length;if(or>ar){var lr=new M(Math.max(ar*2,or));lr.set(t),t=lr}},f=e.f||0,c=e.p||0,h=e.b||0,y=e.l,$=e.d,p=e.m,g=e.n,v=s*8;do{if(!y){f=G(r,c,1);var P=G(r,c+1,3);if(c+=3,P)if(P==1)y=es,$=ts,p=9,g=5;else if(P==2){var b=G(r,c,31)+257,O=G(r,c+10,15)+4,T=b+G(r,c+5,31)+1;c+=14;for(var R=new M(T),I=new M(19),m=0;m<O;++m)I[Zn[m]]=G(r,c+m*3,7);c+=O*3;for(var S=vt(I),A=(1<<S)-1,L=ke(I,S,1),m=0;m<T;){var H=L[G(r,c,A)];c+=H&15;var w=H>>4;if(w<16)R[m++]=w;else{var U=0,E=0;for(w==16?(E=3+G(r,c,3),c+=2,U=R[m-1]):w==17?(E=3+G(r,c,7),c+=3):w==18&&(E=11+G(r,c,127),c+=7);E--;)R[m++]=U}}var J=R.subarray(0,b),D=R.subarray(b);p=vt(J),g=vt(D),y=ke(J,p,1),$=ke(D,g,1)}else N(1);else{var w=rs(c)+4,C=r[w-4]|r[w-3]<<8,q=w+C;if(q>s){l&&N(0);break}a&&u(h+C),t.set(r.subarray(w,q),h),e.b=h+=C,e.p=c=q*8,e.f=f;continue}if(c>v){l&&N(0);break}}a&&u(h+131072);for(var at=(1<<p)-1,An=(1<<g)-1,lt=c;;lt=c){var U=y[bt(r,c)&at],fe=U>>4;if(c+=U&15,c>v){l&&N(0);break}if(U||N(2),fe<256)t[h++]=fe;else if(fe==256){lt=c,y=null;break}else{var nr=fe-254;if(fe>264){var m=fe-257,Pe=xr[m];nr=G(r,c,(1<<Pe)-1)+Er[m],c+=Pe}var ct=$[bt(r,c)&An],ut=ct>>4;ct||N(3),c+=ct&15;var D=Xn[ut];if(ut>3){var Pe=Sr[ut];D+=bt(r,c)&(1<<Pe)-1,c+=Pe}if(c>v){l&&N(0);break}a&&u(h+131072);var sr=h+nr;if(h<D){var ir=i-D,Ln=Math.min(D,sr);for(ir+h<0&&N(3);h<Ln;++h)t[h]=n[ir+h]}for(;h<sr;++h)t[h]=t[h-D]}}e.l=y,e.p=lt,e.b=h,e.f=f,y&&(f=1,e.m=p,e.d=$,e.n=g)}while(!f);return h!=t.length&&o?St(t,0,h):t.subarray(0,h)};var is=new M(0);var K=function(r,e){return r[e]|r[e+1]<<8},B=function(r,e){return(r[e]|r[e+1]<<8|r[e+2]<<16|r[e+3]<<24)>>>0},wt=function(r,e){return B(r,e)+B(r,e+4)*4294967296};function os(r,e){return ss(r,{i:2},e&&e.out,e&&e.dictionary)}var xt=typeof TextDecoder<"u"&&new TextDecoder,as=0;try{xt.decode(is,{stream:!0}),as=1}catch{}var ls=function(r){for(var e="",t=0;;){var n=r[t++],s=(n>127)+(n>223)+(n>239);if(t+s>r.length)return{s:e,r:St(r,t-1)};s?s==3?(n=((n&15)<<18|(r[t++]&63)<<12|(r[t++]&63)<<6|r[t++]&63)-65536,e+=String.fromCharCode(55296|n>>10,56320|n&1023)):s&1?e+=String.fromCharCode((n&31)<<6|r[t++]&63):e+=String.fromCharCode((n&15)<<12|(r[t++]&63)<<6|r[t++]&63):e+=String.fromCharCode(n)}};function cs(r,e){if(e){for(var t="",n=0;n<r.length;n+=16384)t+=String.fromCharCode.apply(null,r.subarray(n,n+16384));return t}else{if(xt)return xt.decode(r);var s=ls(r),i=s.s,t=s.r;return t.length&&N(8),i}}var us=function(r,e){return e+30+K(r,e+26)+K(r,e+28)},fs=function(r,e,t){var n=K(r,e+28),s=K(r,e+30),i=cs(r.subarray(e+46,e+46+n),!(K(r,e+8)&2048)),o=e+46+n,a=ps(r,o,s,t,B(r,e+20),B(r,e+24),B(r,e+42)),l=a[0],u=a[1],f=a[2];return[K(r,e+10),l,u,i,o+s+K(r,e+32),f]},ps=function(r,e,t,n,s,i,o){var a=s==4294967295,l=i==4294967295,u=o==4294967295,f=e+t,c=a+l+u;if(n&&c){for(;e+4<f;e+=4+K(r,e+2))if(K(r,e)==1)return[a?wt(r,e+4+8*l):s,l?wt(r,e+4):i,u?wt(r,e+4+8*(l+a)):o,1];n<2&&N(13)}return[s,i,o,0]};function Rr(r,e){for(var t={},n=r.length-22;B(r,n)!=101010256;--n)(!n||r.length-n>65558)&&N(13);var s=K(r,n+8);if(!s)return{};var i=B(r,n+16),o=B(r,n-20)==117853008;if(o){var a=B(r,n-12);o=B(r,a)==101075792,o&&(s=B(r,a+32),i=B(r,a+48))}for(var l=e&&e.filter,u=0;u<s;++u){var f=fs(r,i,o),c=f[0],h=f[1],y=f[2],$=f[3],p=f[4],g=f[5],v=us(r,g);i=p,(!l||l({name:$,size:h,originalSize:y,compression:c}))&&(c?c==8?t[$]=os(r.subarray(v,v+h),{out:new M(y)}):N(14,"unknown compression type "+c):t[$]=St(r,v,v+h))}return t}var ko=new TextEncoder,ds=new TextDecoder("utf-8",{fatal:!0});var Or={maxEntries:25e4,maxEntryBytes:256*1024*1024,maxTotalBytes:1024*1024*1024},re=class extends Error{constructor(t,n,s,i){super(`The zip exceeds ${t} (${n} > ${s})${i?` at "${i}"`:""}.`);d(this,"limit");d(this,"value");d(this,"max");d(this,"entry");d(this,"code","EZIPLIMIT");this.limit=t,this.value=n,this.max=s,this.entry=i,this.name="ZipLimitError"}};function _t(r,e,t="/",n={}){let{maxEntries:s,maxEntryBytes:i,maxTotalBytes:o}={...Or,...n},a=0,l=0,u=Rr(e,{filter({name:f,size:c,originalSize:h,compression:y}){if(++a>s)throw new re("maxEntries",a,s);let $=y===0?Math.max(c,h):h;if($>i)throw new re("maxEntryBytes",$,i,f);if(l+=$,l>o)throw new re("maxTotalBytes",l,o,f);return!0}});for(let[f,c]of Object.entries(u)){if(f.endsWith("/")){r.mkdir(yt(t,f.slice(0,-1)));continue}let h=c;try{h=ds.decode(c)}catch{}r.writeFile(yt(t,f),h)}}var hs=/^[ \t]*(?:export[ \t]+)?([A-Za-z_][\w.-]*)[ \t]*=[ \t]*/,$s={n:`
`,r:"\r",t:"	",'"':'"',"\\":"\\",$:"$"};function ms(r,e,t){if(t==="'")return r.indexOf("'",e);for(let n=e;n<r.length;n++)if(r[n]==="\\")n++;else if(r[n]==='"')return n;return-1}function kt(r){let e={},t=r.replace(/\r\n?/g,`
`),n=i=>{let o=t.indexOf(`
`,i);return o<0?t.length:o},s=0;for(;s<t.length;){let i=n(s),o=hs.exec(t.slice(s,i));if(!o){s=i+1;continue}let a=o[1],l=s+o[0].length,u=t[l];if(u==='"'||u==="'"){let c=ms(t,l+1,u);if(c>=0){let h=t.slice(l+1,c);e[a]=u==="'"?h:h.replace(/\\(.)/gs,(y,$)=>$s[$]??y),s=n(c)+1;continue}}let f=t.slice(l,i);e[a]=f.startsWith("#")?"":f.replace(/[ \t]+#.*$/,"").trim(),s=i+1}return e}var gs={".html":"text/html; charset=utf-8",".htm":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".map":"application/json; charset=utf-8",".txt":"text/plain; charset=utf-8",".md":"text/markdown; charset=utf-8",".xml":"application/xml; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".gif":"image/gif",".webp":"image/webp",".avif":"image/avif",".ico":"image/x-icon",".woff":"font/woff",".woff2":"font/woff2",".ttf":"font/ttf",".otf":"font/otf",".mp3":"audio/mpeg",".wav":"audio/wav",".mp4":"video/mp4",".webm":"video/webm",".wasm":"application/wasm",".pdf":"application/pdf"};function Et(r){return gs[r]??"application/octet-stream"}function Ce(r){return new ReadableStream({start(e){r.byteLength&&e.enqueue(r),e.close()}})}function he(r,e){return{status:r,headers:{"content-type":"text/plain; charset=utf-8"},body:Ce(new TextEncoder().encode(e))}}function Ct(r){return{status:r.status,statusText:r.statusText,headers:r.headers}}function Tt(r,e){let t=r.getReader(),n=!1;return(async()=>{try{for(;;){let{value:s,done:i}=await t.read();if(i||n)break;e.chunk(s)}n||e.end()}catch(s){n||e.end(s instanceof Error?s.message:String(s))}})(),()=>{n||(n=!0,t.cancel().catch(()=>{}))}}var $e=globalThis.queueMicrotask.bind(globalThis);var ys=8*1024*1024,ze=class{constructor(e={}){d(this,"options");d(this,"peer");d(this,"closed",!1);d(this,"manual",!1);d(this,"data",new Set);d(this,"closes",new Set);d(this,"credits",new Set);d(this,"backlog",[]);d(this,"backlogBytes",0);d(this,"precredited",0);d(this,"draining",!1);d(this,"closeHeard",!1);d(this,"closeDelivered",!1);this.options=e}send(e){if(this.closed)return;let t=new Uint8Array(e);$e(()=>{let n=this.peer;n.closed||n.receive(t)})}manualFlowControl(){this.manual||(this.manual=!0,this.precredited=this.backlog.reduce((e,t)=>e+(t.credited?t.bytes.byteLength:0),0))}close(){this.closed||(this.closed=!0,$e(()=>{this.peer.closed||(this.peer.closed=!0,this.peer.hearClose())}))}deliver(e,t=!1){for(let n of[...this.data])n(e);!this.manual&&!t&&this.consumed(e.byteLength)}receive(e){if(this.data.size&&!this.draining&&!this.backlog.length)return this.deliver(e);let t=this.options.maxBacklogBytes??ys;if(this.backlogBytes+e.byteLength>t){this.backlog=[],this.backlogBytes=0,this.precredited=0,(this.options.onOverflow??(s=>console.error(s)))(`byte channel: no reader for more than ${t} bytes; closing the connection`),this.close();return}let n=!this.manual;n&&this.consumed(e.byteLength),this.backlog.push({bytes:e,credited:n}),this.backlogBytes+=e.byteLength}drain(){this.draining||(this.draining=!0,$e(()=>{for(;this.backlog.length&&this.data.size;){let{bytes:e,credited:t}=this.backlog.shift();this.backlogBytes-=e.byteLength,this.deliver(e,t)}this.draining=!1,this.deliverClose()}))}hearClose(){this.closeHeard=!0,this.deliverClose()}deliverClose(){if(!(!this.closeHeard||this.closeDelivered||this.draining||this.backlog.length)){this.closeDelivered=!0;for(let e of[...this.closes])e()}}consumed(e){if(e>0&&this.precredited>0){let t=Math.min(e,this.precredited);this.precredited-=t,e-=t}this.closed||e<=0||$e(()=>{for(let t of this.peer.credits)t(e)})}onData(e){return this.data.add(e),this.backlog.length&&this.drain(),()=>this.data.delete(e)}onClose(e){return this.closes.add(e),this.closeDelivered&&$e(e),()=>this.closes.delete(e)}onConsumed(e){return this.credits.add(e),()=>this.credits.delete(e)}};function Te(r={}){let e=new ze(r),t=new ze(r);return e.peer=t,t.peer=e,[e,t]}function vs(r){r.onData(()=>r.close())}function Rt(r){let[e,t]=Te();return(r??vs)(t),e}var Ot={SIGHUP:129,SIGINT:130,SIGKILL:137,SIGPIPE:141,SIGTERM:143},bs=Ot.SIGPIPE;function At(r){return Ot[r]??1}function Lt(r){let e="";for(let t=0;t<r.length;t++)e+=String.fromCharCode(r[t]);return btoa(e)}var Re=class{constructor(e,t){d(this,"kind",e);d(this,"post",t);d(this,"ends",new Map)}owns(e){return e.type===`${this.kind}-data`||e.type===`${this.kind}-ack`||e.type===`${this.kind}-close`}get size(){return this.ends.size}add(e,t){let{kind:n}=this;this.ends.set(e,t),t.manualFlowControl(),t.onData(s=>this.post({type:`${n}-data`,connId:e,data:s})),t.onConsumed(s=>this.post({type:`${n}-ack`,connId:e,bytes:s})),t.onClose(()=>{this.ends.delete(e)&&this.post({type:`${n}-close`,connId:e})})}receive(e){let t=this.ends.get(e.connId);e.type===`${this.kind}-data`?t?.send(e.data):e.type===`${this.kind}-ack`?t?.consumed(e.bytes):this.hangUp(e.connId)}hangUp(e){let t=this.ends.get(e);this.ends.delete(e),t?.close()}closeAll(e=!1){let t=[...this.ends.keys()];for(let n of t)this.hangUp(n),e&&this.post({type:`${this.kind}-close`,connId:n})}};var Ps=new Set(["socket-data","socket-ack","socket-close","dial-result","dial-data","dial-ack","dial-close"]);function xs(r){return Ps.has(r.type)}function Ar(r){let e=Ss(r);return{dial:t=>e.dial(t),receive(t){return!xs(t)||!t.type.startsWith("dial")?!1:(e.receive(t),!0)}}}function Ss(r){let e=new Re("socket",r),t=new Re("dial",r),n=new Map,s=1,i=o=>{let a=s++;return r({type:"dial",connId:a,...o}),new Promise(l=>{n.set(a,u=>{if(!u)return l(void 0);let[f,c]=Te();t.add(a,f),l(c)})})};return{upgraded(o,a,l){if(!l)return r({type:"socket-close",connId:o});let[u,f]=Te();e.add(o,u),l(a,f)},accepted(o,a){if(!a)return r({type:"socket-close",connId:o});e.add(o,Rt(a.accept))},dial:o=>i({port:o}),dialUpgrade:(o,a)=>i({port:o,upgrade:a}),receive(o){if(o.type==="dial-result"){let a=n.get(o.connId);return n.delete(o.connId),a?.(o.ok)}if(e.owns(o))return e.receive(o);if(t.owns(o))return t.receive(o)}}}var _s=new TextEncoder;function Lr(r,e,t,n){let s=!1,i,o=()=>{s||(s=!0,n?.())};return t.then(a=>{if(s)return void a?.body.cancel().catch(()=>{});if(!a)return r({type:"response-head",reqId:e,head:null}),o();r({type:"response-head",reqId:e,head:Ct(a)}),i=Tt(a.body,{chunk:l=>r({type:"response-chunk",reqId:e,data:l}),end:l=>{r(l?{type:"response-end",reqId:e,error:l}:{type:"response-end",reqId:e}),o()}})},a=>{s||(r({type:"response-head",reqId:e,head:{status:500,headers:{"content-type":"text/plain"}}}),r({type:"response-chunk",reqId:e,data:_s.encode(String(a instanceof Error?a.stack:a))}),r({type:"response-end",reqId:e}),o())}),()=>{i?.(),o()}}var ks=r=>he(502,`Nothing is listening on port ${r}.`);function Ir(r){let e=new Set,t=new Map;return{taken:e,receive(n){switch(n.type){case"ports":for(let s of n.open)e.add(s);for(let s of n.closed)r.handlerFor(s)||e.delete(s);return!0;case"http-request":{let{reqId:s}=n,i=r.handlerFor(n.port),o=i?i(n.request):Promise.resolve(ks(n.port));return t.set(s,Lr(r.post,s,o,()=>t.delete(s))),!0}case"request-cancel":return t.get(n.reqId)?.(),!0;case"listen-failed":return r.onListenFailed(n.port,n.message,n.id),!0;case"listened":return r.onListened?.(n.port,n.id),!0;default:return!1}},cancelAll(){for(let n of[...t.values()])n();t.clear()}}}var Es=1024*1024,ae=2*1024*1024,Cs=32*1024*1024,It=class{constructor(e,t){d(this,"reader",t);d(this,"byteLength");d(this,"windows",new Map);d(this,"cached",0);d(this,"blob");this.blob=e,this.byteLength=e.size}read(e,t){if(!this.blob)throw new Error("These pack contents were released.");if(e<0||e+t>this.byteLength)throw new RangeError("Read outside the pack contents.");if(t===0)return new Uint8Array(0);if(t>ae)return this.fetch(e,e+t);let n=Math.floor(e/ae),s=Math.floor((e+t-1)/ae);if(n===s){let a=e-n*ae;return this.window(n).subarray(a,a+t)}let i=new Uint8Array(t),o=this.window(n).subarray(e-n*ae);return i.set(o),i.set(this.window(s).subarray(0,t-o.length),o.length),i}release(){this.windows.clear(),this.cached=0,this.blob=void 0}fetch(e,t){try{return new Uint8Array(this.reader.readAsArrayBuffer(this.blob.slice(e,t)))}catch(n){let s=n instanceof Error?n.message:String(n);throw new Error(`The project files could not be read: the browser could not store the project files (${(this.byteLength/Es).toFixed(1)} MB) in its file store, so this process cannot open them. Free browser storage or reduce the project size. (${s})`,{cause:n})}}window(e){let t=this.windows.get(e);if(t)return this.windows.delete(e),this.windows.set(e,t),t;let n=this.fetch(e*ae,Math.min((e+1)*ae,this.byteLength));this.windows.set(e,n),this.cached+=n.length;for(let[s,i]of this.windows){if(this.cached<=Cs||s===e)break;this.windows.delete(s),this.cached-=i.length}return n}};function Dt(r,e=globalThis){if(typeof e.Blob!="function"||!(r instanceof e.Blob))throw new Error("The snapshot carries its file contents in a form this process cannot read (expected a Blob).");if(typeof e.FileReaderSync!="function")throw new Error("This process cannot read the project files: it has no FileReaderSync (only a Worker does).");return new It(r,new e.FileReaderSync)}function Dr(r,e){let t=new oe,n,s,i,o,a=!1,l=p=>{if(!a){n?.flush(),a=!0,i!==void 0&&r({type:"unlisten",port:i});for(let g of o?.listening??[])r({type:"unlisten",port:g});o?.closeAll(),r({type:"exit",code:p})}},u={post:r,io:{stdout:p=>!a&&r({type:"stdout",data:p}),stderr:p=>!a&&r({type:"stderr",data:p})},get exited(){return a},exit:l,mounted(p){t=void 0,n=p},get takenPorts(){return c.taken}},f=async(p,g=At(p))=>{let v=s;s=void 0,c.cancelAll();try{o?.stop()}catch{}try{await v?.close()}finally{l(g)}},c=Ir({post:r,handlerFor:p=>s&&p===i?s.handle:o?.handlerFor(p),onListenFailed(p){if(p===i)i=void 0;else if(!o?.listening.has(p))return;u.io.stderr(h.addressInUse(p)),f("SIGTERM",1)}}),h=e(u),y=p=>{t?_e(t,p):n?.apply(p)};async function $(p){let{snapshot:g}=p;g.pack?Ge(t,g,Dt):y(g.ops);for(let C of p.ports)c.taken.add(C);let v=h.plan(p,t);if(!v.ok)return u.io.stderr(v.message),l(v.code);if(v.port!==void 0&&c.taken.has(v.port))return u.io.stderr(h.addressInUse(v.port)),l(1);let P=await v.run(t);if(P.kind==="exited")return l(P.code);if(P.kind==="running")return o=P.ports,l(await P.done);let{port:w}=P.server;if(a||c.taken.has(w))return await P.server.close(),a||u.io.stderr(h.addressInUse(w)),l(1);s=P.server,i=w,c.taken.add(w),r({type:"listen",port:w}),u.io.stderr(P.banner)}return{receive(p){if(!(c.receive(p)||h.receive?.(p)))switch(p.type){case"prime":return Ge(t,p.snapshot,Dt),r({type:"primed"});case"start":$(p).catch(g=>{u.io.stderr(`${g instanceof Error?g.stack??g.message:String(g)}
`),l(1)});return;case"fs":return y(p.ops);case"kill":return void f(p.signal);case"stdin":return h.stdin?.(p.data);case"socket-open":case"socket-accept":return r({type:"socket-close",connId:p.connId});default:return}}}}var Mr=/^php(\d+(\.\d+)?)?(-cli)?(\.exe)?$/,Mt=/^composer(\.phar)?$/,Nt=r=>r.replace(/\\/g,"/").split("/").pop()??r,Ts=`^(?:${Mr.source.slice(1,-1)}|${Mt.source.slice(1,-1)})$`,Wa=new RegExp(Ts);var z=r=>({ok:!1,reason:r}),Ve=r=>({ok:!0,invocation:r}),qr=new Set(["-d","-c","-z","-t","-S","-f","-r","-B","-R","-F","-E","--rf","--rc","--re","--rz","--ri"]);function Ur(r,e,t){return{env:r,cwd:e,readText:n=>t?.readText(n)}}function Fr(r,e,t={}){let n=Nt(r);if(Mt.test(n))return Nr(e);if(!Mr.test(n))return z(`"${r}" is not a PHP command.`);for(let s=0;s<e.length;s++){let i=e[s];if(i==="-S")return Os(e);if(i==="-a")return z("Interactive PHP (-a) needs a terminal, which the PHP runtime does not provide.");if(qr.has(i)){s++;continue}if(i==="--")break;if(!i.startsWith("-")){if(Mt.test(Nt(i)))return Nr(e.slice(s+1));if(Nt(i)==="artisan"){let o=Is(e,s+1);if(e[o]==="serve")return Ns(i,[...e.slice(s+1,o),...e.slice(o+1)],t)}break}}return e.length?Ve({kind:"cli",argv:[...e]}):z("Interactive PHP (no script or -r code) needs a terminal, which the PHP runtime does not provide.")}function Rs(r){if(!r)return"Option -S needs host:port (php -S localhost:8000).";let e=/^(\[[^\]]+\]|[^:]*):(\d+)$/.exec(r),t=Number(e?.[2]);return!e||!Number.isInteger(t)||t<1||t>65535?`Invalid address "${r}": php -S needs host:port (php -S localhost:8000).`:{host:e[1]||"localhost",port:t}}function Os(r){let e={ini:{}};for(let t=0;t<r.length;t++){let n=r[t];if(n==="-S"){let s=Rs(r[++t]);if(typeof s=="string")return z(s);Object.assign(e,s)}else if(n==="-t"){let s=r[++t];if(!s)return z("Option -t needs a document root.");e.docroot=s}else if(n==="-d"){let s=r[++t]??"",i=s.indexOf("=");e.ini[i===-1?s:s.slice(0,i)]=i===-1?"1":s.slice(i+1)}else if(n==="-c"||n==="-z")t++;else if(n.startsWith("-")){if(n!=="-q"&&n!=="-n"&&n!=="-e"&&n!=="-H")return z(`Option ${n} is not supported with php -S in the PHP runtime.`)}else{if(e.router)return z(`php -S takes one router script; "${n}" is extra.`);e.router=n}}return Ve({kind:"serve",server:e})}var As="vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php",Ls=new Set(["--env"]);function Is(r,e){let t=e;for(;t<r.length&&r[t].startsWith("-");)Ls.has(r[t])&&r[t+1]!==void 0&&!r[t+1].startsWith("-")&&t++,t++;return t}function Ds(r){let e=/^(\[[^\]]*\])(?::(\d*))?$/.exec(r);if(e)return e[2]?{host:e[1],port:e[2]}:{host:e[1]};let[t,n]=r.split(":");return n?{host:t,port:n}:{host:t}}function Ns(r,e,t){let n=r.replace(/\\/g,"/"),s=n.lastIndexOf("/"),i=s<0?"":n.slice(0,s+1)||"/",o=i.startsWith("/")?`${i}.env`:`${(t.cwd??"/").replace(/\/+$/,"")}/${i}.env`,a=t.readText?.(_(o)),l={...a===void 0?{}:kt(a),...t.env},u=l.SERVER_HOST??"127.0.0.1",f=l.SERVER_PORT;for(let p=0;p<e.length;p++){let g=e[p],v=g.indexOf("="),[P,w]=g.startsWith("--")&&v!==-1?[g.slice(0,v),g.slice(v+1)]:[g,void 0];if(P!=="--host"&&P!=="--port")continue;let C=w??(e[p+1]!==void 0&&!e[p+1].startsWith("-")?e[++p]:void 0);C!==void 0&&(P==="--host"?u=C:f=C)}let{host:c,port:h}=Ds(u),y=(f??h)||void 0,$=y===void 0?8e3:Number(y);return!Number.isInteger($)||$<1||$>65535?z(`Invalid port "${y}" for artisan serve.`):Ve({kind:"serve",server:{host:c||"127.0.0.1",port:$,docroot:`${i}public`,routerIfPresent:`${i}${As}`,ini:{}}})}var Ms=new Set(["--prefer-install","--apcu-autoloader-prefix","--audit-format","--ignore-platform-req"]),qs={install:"install",i:"install",update:"update",u:"update",upgrade:"update",require:"require",r:"require","dump-autoload":"dump-autoload",dumpautoload:"dump-autoload"};function Nr(r){let e={command:"install",packages:[],noDev:!1,ignorePlatformReqs:!1,dev:!1},t;for(let s=0;s<r.length;s++){let i=r[s],[o,a]=i.startsWith("--")&&i.includes("=")?[i.slice(0,i.indexOf("=")),i.slice(i.indexOf("=")+1)]:[i,void 0];if(o==="-d"||o==="--working-dir")e.workingDir=a??r[++s];else if(o==="--no-dev")e.noDev=!0;else if(o==="--dev")e.dev=!0;else if(o==="--ignore-platform-reqs")e.ignorePlatformReqs=!0;else if(Ms.has(o))a===void 0&&s++;else{if(o.startsWith("-"))continue;t===void 0?t=i:e.packages.push(i)}}let n=qs[t??"install"];return n?(e.command=n,n==="require"&&!e.packages.length?z("composer require needs a package (composer require vendor/name)."):n!=="require"&&n!=="update"&&e.packages.length?z(`composer ${n} takes no packages.`):Ve({kind:"composer",...e})):z(`composer ${t} is not supported; the PHP runtime runs composer install, update, require and dump-autoload.`)}function Br(r,e){let t=n=>n?.startsWith("/")?e(n):n;switch(r.kind){case"serve":return{...r,server:{...r.server,docroot:t(r.server.docroot),router:t(r.server.router),...r.server.routerIfPresent===void 0?{}:{routerIfPresent:t(r.server.routerIfPresent)}}};case"composer":return{...r,workingDir:t(r.workingDir)};default:{let n=[...r.argv];for(let s=0;s<n.length;s++){if(qr.has(n[s])){if(n[s]==="-f"&&(n[s+1]=t(n[s+1])??""),n[s]==="-r")break;s++;continue}if(n[s]==="--")break;if(!n[s].startsWith("-")){n[s]=t(n[s])??n[s];break}}return{kind:"cli",argv:n}}}}var le="/project",Us=new Set(["node_modules",".git"]),Fs=50,Ke=r=>r.split("/").some(e=>Us.has(e)),ee=r=>r==="/"?le:x(le,r);function Qe(r){let e=_(r);return e===le?"/":e.startsWith(`${le}/`)?e.slice(le.length):void 0}var Bs=new TextDecoder("utf-8",{fatal:!0,ignoreBOM:!0});function js(r){try{return Bs.decode(r)}catch{return r.slice()}}var ye=(r,e)=>r.analyzePath(e).exists,ge=(r,e)=>ye(r,e)&&r.isDir(r.stat(e).mode),ve=(r,e)=>ye(r,e)&&!r.isDir(r.stat(e).mode),qt=(r,e)=>e.startsWith("/")?e:x(r.cwd(),e),Ye=(r,e)=>r.readdir(e).filter(t=>t!=="."&&t!=="..");function me(r,e){if(ye(r,e)){if(!ge(r,e))return r.unlink(e);for(let t of Ye(r,e))me(r,`${e}/${t}`);r.rmdir(e)}}function Ut(r,e){e.mkdirTree(le);for(let t of r.explicitDirectories())Ke(t)||e.mkdirTree(ee(t));for(let t of r.list()){if(Ke(t))continue;let n=ee(t);e.mkdirTree(F(n)),e.writeFile(n,r.readFile(t)??"")}}function Ft(r,e){for(let t of e){if(Ke(t.path))continue;let n=ee(t.path);t.op==="write"?(r.mkdirTree(F(n)),ge(r,n)&&me(r,n),r.writeFile(n,t.content)):t.op==="append"?(r.mkdirTree(F(n)),ge(r,n)&&me(r,n),r.writeFile(n,ve(r,n)?He(r.readFile(n),t.content):t.content)):t.op==="mkdir"?r.mkdirTree(n):me(r,n)}}function jr(r,e,t=()=>!1){let n=new Set,s=[],i=!1,o=0,a,l=(p,g)=>{let v=ee(p);return g==="mkdir"||g==="remove"?[{op:g,path:p}]:ye(r,v)?ge(r,v)?g==="write"?[]:[{op:"mkdir",path:p},...Ye(r,v).flatMap(P=>l(x(p,P),"tree"))]:[{op:"write",path:p,content:js(r.readFile(v))}]:[]},u=()=>{if(i=!1,!s.length)return;let p=s;s=[];let g=p.flatMap(({op:v,path:P})=>l(P,v)).filter(v=>!t(v.path));g.length&&e(g)},f=(p,g)=>{let v=Qe(g);if(!(o||v===void 0||v==="/"||t(v)||Ke(v))){if(p==="write"){let P;for(let w of s)w.path===v&&(P=w);if(P?.op==="write")return}s.push({op:p,path:v}),i||(i=!0,queueMicrotask(u))}},c=()=>{for(let p of n)f("write",p)},h={openedForWrite(p){!o&&Qe(p)!==void 0&&n.add(p)},written(p){o||Qe(p)===void 0||(n.add(p),clearTimeout(a),a=setTimeout(c,Fs))},closed(p){n.delete(p)&&f("write",p)},madeDirectory:p=>f("mkdir",p),symlinked:p=>f("tree",p),deleted:p=>f("remove",p),moved(p,g){f("remove",p),f("tree",g)}},y=r.truncate.bind(r),$=r.ftruncate.bind(r);return r.truncate=(p,g)=>{y(p,g),typeof p=="string"&&f("write",qt(r,p))},r.ftruncate=(p,g)=>{$(p,g);let v=r.getStream(p)?.path;v&&f("write",v)},{events:h,tracker:{quietly(p){o++;try{p()}finally{o--}},flush(){clearTimeout(a),c(),u()}}}}var Hs=3,Ws=64,Gs=512;function zs(r){return typeof r=="string"?/[wa+]/.test(r):(r&Hs)!==0||(r&(Ws|Gs))!==0}function Hr(r,e){let{tracker:t,events:n}=jr(r,e),s=o=>qt(r,o),i={open:r.open,write:r.write,close:r.close,mkdir:r.mkdir,unlink:r.unlink,rmdir:r.rmdir,rename:r.rename,symlink:r.symlink};return r.open=function(o,a,l){let u=i.open.call(this,o,a,l);return zs(a)&&u.path&&n.openedForWrite(u.path),u},r.write=function(o,...a){let l=i.write.call(this,o,...a);return o.path&&n.written(o.path),l},r.close=function(o){let a=o.path;i.close.call(this,o),a&&n.closed(a)},r.mkdir=function(o,a){let l=i.mkdir.call(this,o,a);return n.madeDirectory(s(o)),l},r.unlink=function(o){i.unlink.call(this,o),n.deleted(s(o))},r.rmdir=function(o){i.rmdir.call(this,o),n.deleted(s(o))},r.rename=function(o,a){i.rename.call(this,o,a),n.moved(s(o),s(a))},r.symlink=function(o,a){let l=i.symlink.call(this,o,a);return n.symlinked(s(a)),l},t}var Ze=r=>`'${r.replace(/\\/g,"\\\\").replace(/'/g,"\\'")}'`;function ce(r,e){return r==null?"null":typeof r=="boolean"||typeof r=="number"?JSON.stringify(r):typeof r=="string"?e?.(r)??Ze(r):Array.isArray(r)?`[${r.map(t=>ce(t,e)).join(", ")}]`:`[${Object.entries(r).map(([t,n])=>`${ce(t)} => ${ce(n,e)}`).join(", ")}]`}var Wr=String.raw`<?php
// Generated by the BuilderForce WebContainers PHP runtime (composer install).
require_once __DIR__ . '/composer/ClassLoader.php';
require_once __DIR__ . '/composer/InstalledVersions.php';
return \Composer\Autoload\ClassLoader::bfwcBoot(require __DIR__ . '/composer/autoload_bfwc.php');
`,Gr=String.raw`<?php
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
`,zr=String.raw`<?php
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
`;var Vs=/^\s*(?:(?:abstract|final|readonly)\s+)*(class|interface|trait|enum)\s+([A-Za-z_\x80-￿][A-Za-z0-9_\x80-￿]*)/gm,Qs=/^\s*namespace\s+([A-Za-z_\\][A-Za-z0-9_\\]*)\s*[;{]/m;function Ks(r){let e=r.replace(/\/\*[\s\S]*?\*\//g,"").replace(/^\s*(\/\/|#).*$/gm,""),t=Qs.exec(e)?.[1];return[...e.matchAll(Vs)].map(n=>t?`${t}\\${n[2]}`:n[2])}function Bt(r,e,t,n,s){var a,l,u;if(!s)return;let i=f=>x(t,n,f);for(let[f,c]of Object.entries(s["psr-4"]??{}))((a=r.psr4)[f]??(a[f]=[])).push(...[c].flat().map(i));for(let[f,c]of Object.entries(s["psr-0"]??{}))((l=r.psr0)[f]??(l[f]=[])).push(...[c].flat().map(i));for(let f of s.files??[])r.files.push(i(f));let o=(s["exclude-from-classmap"]??[]).map(i);for(let f of s.classmap??[]){let c=i(f),h=e.isDir(c)?e.list(c).filter(y=>/\.(php|inc|hh)$/.test(y)):[c];for(let y of h)if(!o.some($=>y.startsWith($)))for(let $ of Ks(e.read(y)??""))(u=r.classmap)[$]??(u[$]=y)}}var Ys=r=>e=>e===r||e.startsWith(`${r}/`)?`$baseDir . ${ce(e.slice(r.length))}`:void 0;function Zs(r){let e=new Map(r.map(i=>[i.name.toLowerCase(),i])),t=new Set,n=[],s=(i,o)=>{let a=i.name.toLowerCase();if(!(t.has(a)||o.has(a))){o.add(a);for(let l of Object.keys(i.require??{}).sort()){let u=e.get(l.toLowerCase());u&&s(u,o)}o.delete(a),t.add(a),n.push(i)}};for(let i of[...r].sort((o,a)=>o.name.localeCompare(a.name)))s(i,new Set);return n}function jt(r,e,t,n,s){let i={psr4:{},psr0:{},classmap:{},files:[]};Bt(i,r,e,"",t.autoload),s.dev&&Bt(i,r,e,"",t["autoload-dev"]);let o=i.files.splice(0);for(let c of Zs(n))Bt(i,r,e,`vendor/${c.name}`,c.autoload);i.files.push(...o);let a=x(e,"vendor"),l=Ys(e);r.write(x(a,"autoload.php"),Wr),r.write(x(a,"composer/ClassLoader.php"),Gr),r.write(x(a,"composer/InstalledVersions.php"),zr),r.write(x(a,"composer/autoload_bfwc.php"),`<?php
// Generated by the BuilderForce WebContainers PHP runtime.
$baseDir = dirname(__DIR__, 2);
return ${ce(i,l)};
`),r.write(x(a,"composer/installed.json"),`${JSON.stringify({packages:n,dev:s.dev,"dev-package-names":[...s.devPackages]},null,4)}
`);let u=Object.fromEntries(n.map(c=>[c.name,{pretty_version:c.version,version:c.version_normalized??c.version,reference:c.dist?.reference??c.source?.reference??null,type:c.type??"library",install_path:x(a,c.name),aliases:[],dev_requirement:s.devPackages.has(c.name)}])),f={name:t.name??"__root__",pretty_version:t.version??"dev-main",version:t.version??"dev-main",reference:null,type:"project",install_path:e,aliases:[],dev:s.dev};r.write(x(a,"composer/installed.php"),`<?php
$baseDir = dirname(__DIR__, 2);
return ${ce({root:f,versions:{...u,[f.name]:{...f,dev_requirement:!1}}},l)};
`)}var be={dev:0,alpha:1,beta:2,RC:3,stable:4},Vr=/^[._-]?(stable|beta|b|RC|rc|alpha|a|patch|pl|p|dev)((?:[.-]?\d+)*)$/;function ne(r){let e=r.trim().replace(/^v(?=\d)/i,"");if(/^dev-/i.test(e))return{parts:[],stability:"dev",pre:0,branch:e.toLowerCase()};let t=/^(\d+)(?:\.(\d+|[x*]))?(?:\.(\d+|[x*]))?(?:\.(\d+|[x*]))?(.*)$/i.exec(e);if(!t)return;let n=[t[1],t[2],t[3],t[4]].map(l=>l===void 0?0:/[x*]/i.test(l)?9999999:Number(l)),s=t[5]??"";if(!s)return{parts:n,stability:"stable",pre:0};let i=Vr.exec(s.replace(/^-?(?=[a-z])/i,"-"))??Vr.exec(s);if(!i)return;let o=i[1].toLowerCase(),a=o==="dev"?"dev":o==="rc"?"RC":o.startsWith("b")?"beta":o.startsWith("a")?"alpha":"stable";return{parts:n,stability:/-dev$/i.test(s)?"dev":a,pre:Number((i[2]??"").replace(/\D/g,"")||0)}}function te(r,e){if(r.branch||e.branch)return r.branch&&e.branch?r.branch.localeCompare(e.branch):r.branch?-1:1;for(let t=0;t<4;t++)if(r.parts[t]!==e.parts[t])return r.parts[t]-e.parts[t];return be[r.stability]-be[e.stability]||r.pre-e.pre}var Wt=(r,e)=>be[r.stability]>=be[e];function Gt(r){let e=(r??"stable").toLowerCase();return e==="rc"?"RC":["dev","alpha","beta","stable"].find(t=>t===e)??"stable"}var V=(r,e="dev")=>({parts:[...r,0,0,0,0].slice(0,4),stability:e,pre:0}),Oe=r=>e=>!e.branch&&te(e,r)>=0,Ae=r=>e=>!e.branch&&te(e,r)<0,Je=(r,e)=>t=>r(t)&&e(t),Ht=r=>r.replace(/^v/i,"").split(/[-@+]/)[0].split(".").filter(e=>/^\d+$/.test(e)).map(Number);function Js(r){let e=/@(stable|rc|beta|alpha|dev)$/i.exec(r),t=e?r.slice(0,e.index):r,n=e?Gt(e[1]):void 0,s=(c,h)=>({test:c,stability:n??h});if(t===""||t==="*"||/^[*x](\.[*x])*$/i.test(t))return s(()=>!0);if(/^dev-/i.test(t)){let c=t.toLowerCase();return s(h=>h.branch===c,"dev")}let i=/^(\^|~|>=|<=|>|<|!=|==|=)?\s*(.+)$/.exec(t);if(!i)return;let[,o="",a=""]=i,l=ne(a);if(!l)return;let u=l.stability==="stable"?void 0:l.stability,f=Ht(a);if(/[*x]$/i.test(a.replace(/-dev$/i,""))&&o===""&&!/-dev$/i.test(a)){let c=f,h=[...c.slice(0,-1),(c[c.length-1]??-1)+1];return s(c.length?Je(Oe(V(c)),Ae(V(h))):()=>!0)}switch(o){case"^":{let c=f.findIndex($=>$!==0),h=c===-1?Math.max(f.length-1,0):c,y=[...f.slice(0,h),(f[h]??0)+1];return s(Je(Oe(V(f,l.stability==="stable"?"dev":l.stability)),Ae(V(y))),u)}case"~":{let c=Math.max(f.length-2,0),h=[...f.slice(0,c),(f[c]??0)+1];return s(Je(Oe(V(f,l.stability==="stable"?"dev":l.stability)),Ae(V(h))),u)}case">=":return s(Oe(l.stability==="stable"?V(f):l),u);case">":return s(c=>!c.branch&&te(c,l)>0,u);case"<":return s(Ae(l.stability==="stable"?V(f):l),u);case"<=":return s(c=>!c.branch&&te(c,l)<=0,u);case"!=":return s(c=>c.branch!==void 0||te(c,l)!==0,u);default:return s(c=>!c.branch&&te(c,l)===0,u)}}var Qr=r=>r.reduce((e,t)=>t&&(!e||be[t]<be[e])?t:e,void 0);function Xe(r){let e=r.trim().split(/\s*\|\|?\s*/),t=[];for(let n of e){let s=n.replace(/(\^|~|>=|<=|>|<|!=|==|=)\s+/g,"$1").trim(),i=/^(\S+)\s+-\s+(\S+)$/.exec(s);if(i){let l=ne(i[1]),u=Ht(i[2]);if(!l)return;let f=u.length<3?Ae(V([...u.slice(0,-1),u[u.length-1]+1])):c=>!c.branch&&te(c,V(u,"stable"))<=0;t.push({test:Je(Oe(V(Ht(i[1]))),f)});continue}let o=s.split(/\s*,\s*|\s+/).filter(Boolean).map(Js);if(!o.length||o.some(l=>!l))return;let a=o;t.push({test:l=>a.every(u=>u.test(l)),stability:Qr(a.map(l=>l.stability))})}return{test:n=>t.some(s=>s.test(n)),stability:Qr(t.map(n=>n.stability))}}function zt(r,e){let t=ne(r),n=Xe(e);return!!t&&!!n&&n.test(t)}var Vt={composer:"2.8.0","composer-plugin-api":"2.6.0","composer-runtime-api":"2.2.2"},Xs=/^(?:php(?:-64bit|-ipv6|-zts|-debug)?|hhvm|(?:ext|lib)-[a-z0-9](?:[_.-]?[a-z0-9]+)*|composer(?:-(?:plugin|runtime)-api)?)$/,se=r=>Xs.test(r.toLowerCase()),ei="php-wasm's images have no pgsql/pdo_pgsql extension (and no libpq to build one); new PDO('pgsql:\u2026') and the pg_* functions still work, on the runtime's pure-PHP driver (\\Bfwc\\Pgsql\\PDO), but a package that requires the extension itself is declined",Kr={"zend-opcache":"zend opcache",opcache:"zend opcache"};function et(r,e,t){let n=r.toLowerCase();if(n==="php"||n==="php-zts"||n==="php-debug")return n!=="php"?`${r} is not available (php-wasm is a non-thread-safe release build).`:zt(t.phpVersion,e)?void 0:`PHP ${t.phpVersion} does not satisfy php ${e}.`;if(n==="php-64bit")return"php-64bit is not available (php-wasm is 32-bit).";if(n!=="php-ipv6"&&se(n)){if(n==="hhvm")return"hhvm is not available (the runtime is PHP on php-wasm).";if(Object.hasOwn(Vt,n))return zt(Vt[n],e)?void 0:`${r} ${e} is not provided (the runtime's installer answers as ${r} ${Vt[n]}).`;if(n.startsWith("ext-")){let s=n.slice(4);return t.extensions.has(Object.hasOwn(Kr,s)?Kr[s]:s)?void 0:s==="pgsql"||s==="pdo_pgsql"?`ext-${s}: ${ei}.`:`ext-${s} is not in the php-wasm image (loaded: ${[...t.extensions].sort().join(", ")}).`}}}var ti=/^[a-z0-9](?:[_.-]?[a-z0-9]+)*\/[a-z0-9](?:(?:[_.]?|-{0,2})[a-z0-9]+)*$/,ue=class extends Error{},Yr=r=>ti.test(r)&&!Zr(r),Zr=r=>r.split("/").some(e=>e==="."||e===".."||e===""),Qt=(r,e)=>new ue(`Invalid package name "${r}" in ${e}: Composer names are vendor/package, lower-case letters, digits and [_.-] separators.`);function Y(r,e){let t=r.toLowerCase();if(se(t)||Yr(t))return t;throw Qt(r,e)}function tt(r,e){let t=typeof r=="string"?r.toLowerCase():"";if(Yr(t))return t;throw Qt(String(r),e)}function rt(r,e){return x(r,"vendor",tt(e,"a vendor path"))}function Jr(r){if(Zr(r))throw Qt(r,"a repository URL");return r.split("/").map(encodeURIComponent).join("/")}function Xr(r){let t=(Array.isArray(r.repositories)?r.repositories:Object.entries(r.repositories??{}).map(([n,s])=>s===!1?{type:`${n}: false`}:s)).map(n=>n).filter(n=>!(n?.type==="composer"&&typeof n.url=="string"&&/^https:\/\/(repo\.)?packagist\.org\/?$/.test(n.url))).map(n=>typeof n?.type=="string"?n.type:"unknown");if(t.length)return`composer.json declares repositories of type ${[...new Set(t)].join(", ")}, which the PHP runtime does not support (it installs from Packagist, or the host's php.composer.repositoryUrl, only).`}function Kt(r){let e=[];for(let t of r){let n=/^([^:=\s]+)[:=](.+)$/.exec(t);n?e.push({name:Y(n[1],"composer require"),constraint:n[2]}):!t.includes("/")&&e.length&&e[e.length-1].constraint===void 0?e[e.length-1].constraint=t:e.push({name:Y(t,"composer require")})}return e}function en(r,e){let t=new Map;for(let i of e.values())for(let o of[...Object.keys(i.replace??{}),...Object.keys(i.provide??{})])t.set(o.toLowerCase(),i.name);let n=new Set,s=Object.keys(r.require??{}).map(i=>i.toLowerCase());for(;s.length;){let i=s.shift(),o=e.get(i)??e.get(t.get(i)??"");!o||n.has(o.name)||(n.add(o.name),s.push(...Object.keys(o.require??{}).map(a=>a.toLowerCase())))}return n}function tn(r,e){return`${JSON.stringify({_readme:["This file locks the dependencies of your project to a known state","Written by the BuilderForce WebContainers PHP runtime"],...r,aliases:[],"minimum-stability":e.minimumStability,"stability-flags":{},"prefer-stable":e.preferStable,"prefer-lowest":!1,platform:{},"platform-dev":{},"plugin-api-version":"2.6.0"},null,4)}
`}var Z=class extends Error{},Yt=r=>ne(r.version_normalized??r.version),rn=r=>Object.entries(r.require??{}).map(([e,t])=>({name:Y(e,`${r.name}'s require`),constraint:t,from:r.name})),nn=r=>[...Object.keys(r.replace??{}),...Object.keys(r.provide??{})].map(e=>e.toLowerCase());function Zt(r,e,t){return on(r,e,t)[0]}function on(r,e,t,n){let s=e.reduce((l,u)=>u.stability&&Wt({parts:[],stability:l,pre:0},u.stability)?u.stability:l,t.minimumStability),i=r.map(l=>({pkg:l,version:Yt(l)})).filter(l=>!!l.version&&Wt(l.version,s)&&e.every(u=>u.test(l.version))).sort((l,u)=>te(u.version,l.version)),o=t.preferStable?[...i.filter(l=>l.version.stability==="stable"),...i.filter(l=>l.version.stability!=="stable")]:i,a=n===void 0?-1:o.findIndex(l=>l.pkg.version===n);return a>0&&o.unshift(...o.splice(a,1)),o.map(l=>l.pkg)}function sn(r,e){return e.map(t=>{let n=Xe(t.constraint);if(!n)throw new Z(`Cannot read the version constraint "${t.constraint}" on ${r} (required by ${t.from}).`);return n})}async function an(r,e,t,n={}){let s=new Set(nn(n)),i={steps:t.maxSteps??2e4},o="",a=-1,l=($,p)=>{$>=a&&(o=p,a=$)},u=new Map,f=async $=>(u.has($)||u.set($,await e.versions($)),u.get($)),c=$=>{let p=[{from:"root",conflict:n.conflict},...[...$.values()].map(g=>({from:g.name,conflict:g.conflict}))];for(let{from:g,conflict:v}of p)for(let[P,w]of Object.entries(v??{})){let C=P.toLowerCase(),q=Xe(w),b=$.get(C),O=b&&Yt(b);if(O&&q?.test(O))return`${g} conflicts with ${b.name} ${w}`;for(let T of $.values()){let R={...T.provide,...T.replace},I=Object.entries(R).find(([S])=>S.toLowerCase()===C)?.[1];if(I===void 0)continue;let m=ne(I==="self.version"?T.version_normalized??T.version:I.replace(/^[=\s]+/,""));if(m&&q?.test(m))return`${g} conflicts with ${C} ${w} (${T.name} ${I==="self.version"?"replaces/provides it":`provides ${I}`})`}}},h=async $=>{if(--i.steps<0)throw new Z("Dependency resolution took too long; pin the conflicting packages in composer.json.");let p=new Map;for(let b of[...r,...[...$.values()].flatMap(rn)])se(b.name)||p.set(b.name,[...p.get(b.name)??[],b]);let g=new Set([...s,...[...$.values()].flatMap(nn)]);for(let[b,O]of $){let T=p.get(b)??[],R=Yt(O),I=sn(b,T),m=T.find((S,A)=>!I[A].test(R));if(m){l($.size,`${b} ${O.version} was chosen, but ${m.from} requires ${b} ${m.constraint}.`);return}}let v=c($);if(v){l($.size,`${v}.`);return}let P=[...p.keys()].filter(b=>!$.has(b)&&!g.has(b)),w;for(let b of P)if(await f(b)){w=b;break}if(w===void 0){if(!P.length)return $;let b=P[0];l($.size,`Package ${b} (required by ${p.get(b).map(O=>O.from).join(", ")}) was not found in the repository, and no chosen package provides or replaces it.`);return}let C=p.get(w),q=on(await f(w),sn(w,C),t,t.preferred?.get(w));if(!q.length){l($.size,`No version of ${w} satisfies ${C.map(b=>`${b.constraint} (required by ${b.from})`).join(" and ")} at minimum-stability ${t.minimumStability}.`);return}for(let b of q){let O=t.platform&&Object.entries(b.require??{}).map(([R,I])=>se(R.toLowerCase())?et(R,I,t.platform):void 0).find(Boolean);if(O){l($.size,`${b.name} ${b.version} is declined: ${O}`);continue}try{rn(b)}catch(R){if(!(R instanceof ue))throw R;l($.size,`${b.name} ${b.version} is skipped: ${R.message}`);continue}let T=await h(new Map([...$,[w,b]]));if(T)return T}},y=await h(new Map);if(!y)throw new Z(o||"No installable set of packages satisfies composer.json.");return{packages:y}}function ln(r,e){return[...Object.entries(r.require??{}),...e?[]:Object.entries(r["require-dev"]??{})].map(([n,s])=>({name:n.toLowerCase(),constraint:s,from:"root"}))}var ie=class extends Error{},ri=["pre-install-cmd","post-install-cmd","pre-update-cmd","post-update-cmd","post-autoload-dump","post-root-package-install","post-create-project-cmd"],nt=(r,e)=>{try{return JSON.parse(r)}catch(t){throw new ie(`${e} does not contain valid JSON: ${t instanceof Error?t.message:String(t)}`)}};function Jt(r,e,t,n){return[...Object.entries({...r.require,...t?r["require-dev"]:{}}).map(([o,a])=>({name:o,constraint:a,from:"your project"})),...e.flatMap(o=>Object.entries(o.require??{}).map(([a,l])=>({name:a,constraint:l,from:o.name})))].flatMap(({name:o,constraint:a,from:l})=>{let u=se(o.toLowerCase())?et(o,a,n):void 0;return u?[`${l} requires ${o} ${a}: ${u}`]:[]})}async function cn(r,e){let{files:t,projectDir:n}=e,s=x(n,"composer.json"),i=x(n,"composer.lock"),o=x(n,"vendor/composer/installed.json"),a=t.read(s),l=t.read(i),u=!r.noDev;try{if(a===void 0&&r.command!=="require")throw new ie(`Composer could not find a composer.json file in ${n}`);let f=nt(a??"{}",s),c=Xr(f);if(c)throw new ie(c);for(let m of["require","require-dev","replace","provide","conflict"])for(let S of Object.keys(f[m]??{}))Y(S,`composer.json ${m}`);let y=(()=>{let m=t.read(o);if(m===void 0)return{packages:[],devNames:[]};let S=nt(m,o);for(let A of S.packages??[])tt(A.name,o);return{packages:S.packages??[],devNames:S["dev-package-names"]??[]}})();if(r.command==="dump-autoload"){let{packages:m,devNames:S}=y,A=new Set(S);return jt(t,n,f,u?m:m.filter(L=>!A.has(L.name)),{dev:u,devPackages:u?A:new Set}),e.out(`Generating autoload files
Generated autoload files
`),0}let $={minimumStability:Gt(f["minimum-stability"]),preferStable:!!f["prefer-stable"]};if(r.command==="require"){let m=r.dev?"require-dev":"require";for(let{name:S,constraint:A}of Kt(r.packages)){let L=A;if(!L){let H=await e.source.versions(S),U=H?.filter(at=>r.ignorePlatformReqs||!Jt({},[at],!1,e.platform).length),E=U&&Zt(U,[],$),J=!E&&H&&Zt(H,[],$);if(J)throw new Z(`${J.name} ${J.version} is declined: ${Jt({},[J],!1,e.platform).join("; ")}`);let D=E&&ne(E.version_normalized??E.version);if(!D||D.branch)throw new Z(`Could not find a stable version of package ${S}.`);L=`^${D.parts[0]}.${D.parts[1]}`}f[m]={...f[m],[S]:L},e.err(`./composer.json has been updated (${S}: ${L})
`)}}let p=`${JSON.stringify(f,null,4)}
`,g=r.command==="install"&&l!==void 0?nt(l,i):void 0,v=!1;if(g){e.err("Installing dependencies from lock file"+(u?" (including require-dev)":"")+`
`);for(let m of[...g.packages??[],...g["packages-dev"]??[]])tt(m.name,i);g["content-hash"]&&g["content-hash"]!==await e.contentHash(a??p)&&e.err("Warning: The lock file is not up to date with the latest changes in composer.json. Run `composer update`.\n")}else{e.err(r.command==="install"?`No composer.lock file present. Updating dependencies to latest instead of installing from lock file.
`:`Updating dependencies
`);let m=r.command==="require"?Kt(r.packages).map(E=>E.name):r.packages.map(E=>Y(E,"composer update")),S=m.length&&l!==void 0?nt(l,i):void 0,A=new Map([...S?.packages??[],...S?.["packages-dev"]??[]].filter(E=>!m.includes(E.name)).map(E=>[E.name,E.version])),L=await an(ln(f,!1),e.source,{...$,preferred:A,platform:r.ignorePlatformReqs?void 0:e.platform},f);for(let E of L.packages.values())e.err(`  - Locking ${E.name} (${E.version})
`);let H=en(f,L.packages),U=[...L.packages.values()].sort((E,J)=>E.name.localeCompare(J.name));g={"content-hash":await e.contentHash(p),packages:U.filter(E=>H.has(E.name)),"packages-dev":U.filter(E=>!H.has(E.name))},v=!0}let P=[...g.packages??[],...u?g["packages-dev"]??[]:[]],w=new Set(u?(g["packages-dev"]??[]).map(m=>m.name):[]),C=r.ignorePlatformReqs?[]:Jt(f,P,u,e.platform);if(C.length)throw new ie(`Your requirements could not be resolved to an installable set of packages.
${C.map(m=>`  - Declined: ${m}`).join(`
`)}`);r.command==="require"&&t.write(s,p),v&&(t.write(i,tn(g,$)),e.err(`Writing lock file
`));let q=new Map(y.packages.map(m=>[m.name,m])),b=(m,S)=>!!m&&m.version===S.version&&(m.dist?.reference??null)===(S.dist?.reference??null)&&t.isDir(rt(n,S.name)),O=P.filter(m=>!b(q.get(m.name),m)),T=[...q.keys()].filter(m=>!P.some(S=>S.name===m));e.err(`Package operations: ${O.length} install${O.length===1?"":"s"}, 0 updates, ${T.length} removal${T.length===1?"":"s"}
`);let R=[];for(let m of O){e.err(`  - Downloading ${m.name} (${m.version})
`);let S=await e.source.files(m);for(let A of S.keys())if(A.split("/").some(L=>L===".."||L==="."||L===""))throw new ie(`${m.name} ${m.version} holds a file outside its directory ("${A}").`);R.push([m,S])}for(let m of T)t.remove(rt(n,m)),e.err(`  - Removing ${m}
`);for(let[m,S]of R){let A=rt(n,m.name);e.err(`  - Installing ${m.name} (${m.version})
`),t.remove(A);for(let[L,H]of S)t.write(x(A,L),H);m.type==="composer-plugin"&&e.err(`    ${m.name} is a Composer plugin; plugins do not run in the PHP runtime.
`)}!O.length&&!T.length&&e.err(`Nothing to install, update or remove
`),e.err(`Generating autoload files
`),jt(t,n,f,P,{dev:u,devPackages:w});let I=ri.filter(m=>f.scripts?.[m]!==void 0);return I.length&&e.err(`Composer scripts do not run in the PHP runtime (${I.join(", ")}); run their commands yourself if needed.
`),0}catch(f){(r.command==="require"||r.command==="update")&&(a===void 0?t.remove(s):t.read(s)!==a&&t.write(s,a),l===void 0?t.remove(i):t.read(i)!==l&&t.write(i,l));let c=f instanceof Z||f instanceof ie||f instanceof ue,h=f instanceof Z?`Your requirements could not be resolved to an installable set of packages.
  `:"";return e.err(`${h}${f instanceof Error?f.message:String(f)}
`),c?2:1}}var ni="https://packagist.org/packages/{name}.json",si="https://cdn.jsdelivr.net/gh/",ii="https://data.jsdelivr.com/v1/packages/gh/",oi={timeoutMs:6e4,attempts:3,backoffMs:[500,2e3]},ai=new Set([408,425,429,500,502,503,504]),li=1e4;function ci(r){let e=[],t={};for(let n of r){let s={...t};for(let[i,o]of Object.entries(n))o==="__unset"?delete s[i]:s[i]=o;e.push(s),t=s}return e}function ui(r,e){let t=e;if(t.package?.versions)return Object.values(t.package.versions).map(s=>({...s,name:r}));let n=t.packages?.[r];if(Array.isArray(n))return(t.minified?ci(n):n).map(s=>({...s,name:r}));if(n)return Object.values(n).map(s=>({...s,name:r}))}function un(r){let e=r&&/^https:\/\/(?:api\.)?github\.com\/(?:repos\/)?([^/]+)\/([^/]+?)(?:\.git)?(?:\/|$)/.exec(r);return e?{owner:e[1],repo:e[2]}:void 0}var we={maxEntries:5e4,maxTotalBytes:256*1024*1024,maxEntryBytes:64*1024*1024},Xt=128*1024*1024,j=class extends Error{};function fi(r){let e=new oe;try{_t(e,r,"/",we)}catch(o){throw o instanceof re?new j(o.message):o}let t=e.list(),n=new Set(t.map(o=>o.split("/")[1])),s=n.size===1&&t.every(o=>o.split("/").length>2)?`/${[...n][0]}/`:"/",i=new Map;for(let o of t){let a=e.readFile(o);i.set(o.slice(s.length),typeof a=="string"?new TextEncoder().encode(a):a??new Uint8Array)}return i}var pi=r=>r instanceof DOMException&&(r.name==="TimeoutError"||r.name==="AbortError");function di(r,e,t){let n=Number.parseInt(t?.headers.get("retry-after")??"",10);return n>=0?Math.min(n*1e3,li):r.backoffMs[e]??r.backoffMs.at(-1)??0}function hi(r,e){return async(t,n)=>{for(let s=0;;s++){let i=s+1>=e.attempts,o;try{if(o=await r(t,{...n,signal:AbortSignal.timeout(e.timeoutMs)}),i||!ai.has(o.status))return o;await o.body?.cancel()}catch(a){if(!pi(a))throw a;if(i)throw new Error(`GET ${String(t)}: no answer within ${e.timeoutMs} ms after ${e.attempts} attempts`,{cause:a})}await new Promise(a=>setTimeout(a,di(e,s,o)))}}}async function er(r,e){let t=await r(e);if(!t.ok)throw new Error(`GET ${e}: ${t.status} ${t.statusText}`);return t}async function st(r,e,t){let n=Number(r.headers.get("content-length"));if(n>e)throw new j(`${t} is ${n} bytes, over the ${e}-byte limit.`);if(!r.body)return new Uint8Array(await r.arrayBuffer());let s=r.body.getReader(),i=[],o=0;for(;;){let{value:u,done:f}=await s.read();if(f)break;if(o+=u.byteLength,o>e)throw await s.cancel(),new j(`${t} exceeds the ${e}-byte limit.`);i.push(u)}let a=new Uint8Array(o),l=0;for(let u of i)a.set(u,l),l+=u.byteLength;return a}async function $i(r,e,t){if(!e)return;let s=[...new Uint8Array(await crypto.subtle.digest("SHA-1",r))].map(i=>i.toString(16).padStart(2,"0")).join("");if(s!==e.toLowerCase())throw new j(`${t}: checksum mismatch (sha1 ${s}, metadata says ${e}).`)}function mi(r,e){let t;try{t=new URL(r)}catch{throw new j(`${e}: dist URL "${r}" is not an absolute URL.`)}let n=t.hostname==="localhost"||t.hostname==="[::1]"||/^127\./.test(t.hostname);if(t.protocol!=="https:"&&!(t.protocol==="http:"&&n))throw new j(`${e}: dist URL "${r}" is not https.`)}var gi=/^[A-Za-z0-9._-]+$/;async function yi(r,e,t,n){if(![e,t,n].every(l=>gi.test(l)))throw new j(`Refusing GitHub source ${e}/${t}@${n}: not a plain repository and commit.`);let i=(JSON.parse(new TextDecoder().decode(await st(await er(r,`${ii}${e}/${t}@${n}?structure=flat`),Xt,"The jsDelivr listing"))).files??[]).map(l=>l.name);if(i.length>we.maxEntries)throw new j(`${e}/${t} has ${i.length} files, over the ${we.maxEntries}-entry limit.`);for(let l of i)if(!l.startsWith("/")||l.split("/").some(u=>u===".."||u==="."))throw new j(`Refusing file "${l}" in ${e}/${t}.`);let o=new Map,a=0;for(let l=0;l<i.length;l+=8)await Promise.all(i.slice(l,l+8).map(async u=>{let f=await st(await er(r,`${si}${e}/${t}@${n}${u.split("/").map(encodeURIComponent).join("/")}`),we.maxEntryBytes,u);if(a+=f.byteLength,a>we.maxTotalBytes)throw new j(`${e}/${t} exceeds the ${we.maxTotalBytes}-byte limit.`);o.set(u.slice(1),f)}));return o}function fn(r={}){let e=hi(r.fetch??((s,i)=>fetch(s,i)),r.fetchPolicy??oi),t=r.repositoryUrl??ni,n=new Map;return{versions(s){let i;try{i=Y(s,"a package request")}catch(a){return Promise.reject(a)}let o=n.get(i);return o||(o=(async()=>{let a=await e(t.replace("{name}",Jr(i)));if(a.status!==404){if(!a.ok)throw new Error(`Package metadata for ${i}: ${a.status} ${a.statusText}`);return ui(i,JSON.parse(new TextDecoder().decode(await st(a,Xt,`Package metadata for ${i}`))))}})(),n.set(i,o),o.catch(()=>n.delete(i))),o},async files(s){let i=s.dist,o=un(i?.url)??un(s.source?.url??void 0),a=i?.reference??s.source?.reference,l=`${s.name} ${s.version}`;if(i?.url&&(i.type??"zip")==="zip"){mi(i.url,l);let u=r.distProxy?`${r.distProxy}${encodeURIComponent(i.url)}`:i.url,f;try{f=await er(e,u)}catch(c){if(!o||!a||r.distProxy)throw c}if(f){let c=await st(f,Xt,l);return await $i(c,i.shasum,l),fi(c)}}if(o&&a)return yi(e,o.owner,o.repo,a);throw new Error(`${l} has no zip dist or GitHub source the PHP runtime can fetch.`)}}}var pn=r=>r instanceof ArrayBuffer?new Uint8Array(r):new Uint8Array(r.buffer,r.byteOffset,r.byteLength);function dn(r){let e=r.getReader();return new ReadableStream({async pull(t){let{value:n,done:s}=await e.read();if(s)return t.close();let i=pn(n);i.byteLength&&t.enqueue(i.slice())},cancel:t=>e.cancel(t)})}async function tr(r,e){let t=r.getReader();for(;;){let{value:n,done:s}=await t.read();if(s)return;let i=pn(n);i.byteLength&&e(i.slice())}}async function it(r,e){let t=new TextDecoder;await tr(r,s=>{let i=t.decode(s,{stream:!0});i&&e(i)});let n=t.decode();n&&e(n)}var ot="/bfwc/php-server-front.php",$n="x-bfwc-router-declined";function vi(r){return["<?php",...Object.entries(r).map(([t,n])=>`ini_set(${Ze(t)}, ${Ze(n)});`),"if (($_SERVER['HTTPS'] ?? '') === 'off') unset($_SERVER['HTTPS']);","if ((require $_SERVER['SCRIPT_FILENAME']) === false && !headers_sent()) header('X-Bfwc-Router-Declined: 1');",""].join(`
`)}var bi=r=>/\.[^/]+$/.test(r);function wi(r,e,t){let n=_(r),s=l=>l==="/"?e:x(e,l),i=(l,u,f)=>l.endsWith(".php")?{kind:"script",file:l,scriptName:u,pathInfo:f}:{kind:"file",file:l},o=l=>["index.php","index.html"].map(u=>({url:x(l,u),file:x(s(l),u)})).find(({file:u})=>t.isFile(u));if(t.isFile(s(n)))return i(s(n),n);if(t.isDir(s(n))){let l=o(n);if(l)return i(l.file,l.url)}let a=n.split("/").filter(Boolean);for(let l=a.length-1;l>0;l--){let u=`/${a.slice(0,l).join("/")}`;if(u.endsWith(".php")&&t.isFile(s(u)))return i(s(u),u,`/${a.slice(l).join("/")}`)}if(bi(n))return{kind:"missing"};for(let l=a.length;l>=0;l--){let u=`/${a.slice(0,l).join("/")}`;if(!t.isDir(s(u)))continue;let f=o(u);if(f)return i(f.file,f.url,n===u?void 0:n.slice(u==="/"?0:u.length)||void 0)}return{kind:"missing"}}var hn=r=>({status:404,headers:{"content-type":"text/html; charset=UTF-8"},body:Ce(new TextEncoder().encode(`<!doctype html><html><head><title>404 Not Found</title></head><body><h1>Not Found</h1><p>The requested resource <code>${r.replace(/[<>&"]/g,"")}</code> was not found on this server.</p></body></html>`))});function Pi(r){let e={};for(let[t,n]of Object.entries(r)){let s=t.toLowerCase();s===$n||!n.length||(e[s]=n.length===1?n[0]:[...n])}return e}async function mn(r,e){let{php:t,files:n,docroot:s,router:i}=e;n.mkdirTree(ot.slice(0,ot.lastIndexOf("/"))),n.write(ot,vi(r.ini)),t.chdir(s);let o=r.host.replace(/^\[|\]$/g,""),a=`${o.includes(":")?`[${o}]`:o}:${r.port}`,l=async(c,h)=>{let y=c.url.includes("?")?c.url.slice(c.url.indexOf("?")+1):"",$={DOCUMENT_ROOT:s,SCRIPT_FILENAME:h.file,SCRIPT_NAME:h.scriptName,PHP_SELF:h.scriptName+(h.pathInfo??""),SERVER_NAME:o,SERVER_PORT:String(r.port),SERVER_PROTOCOL:"HTTP/1.1",SERVER_SOFTWARE:`PHP ${e.phpVersion} Development Server (php-wasm, BuilderForce WebContainers)`,REMOTE_ADDR:"127.0.0.1",QUERY_STRING:y};return h.pathInfo&&($.PATH_INFO=h.pathInfo),t.runStream({scriptPath:ot,relativeUri:c.url,method:c.method.toUpperCase(),headers:{host:a,...c.headers},protocol:"http",body:c.body??void 0,env:e.env,$_SERVER:$})},u=async(c,h,y)=>{if(y.kind==="missing")return hn(h);if(y.kind==="file")return{status:200,headers:{"content-type":Et(pt(y.file))},body:Ce(n.read(y.file))};let $=await l(c,y);it($.stderr,e.log).catch(()=>{});let[p,g]=await Promise.all([$.httpStatusCode,$.headers]);return g[$n]?.length?($.stdout.cancel(),"declined"):{status:p,headers:Pi(g),body:dn($.stdout)}};return{spec:r,handle:async c=>{let h=c.url.split("?")[0].split("#")[0],y;try{y=decodeURIComponent(h)||"/"}catch{return he(400,"Bad Request")}try{let $=i?await u(c,y,{kind:"script",file:i,scriptName:i.startsWith(`${s}/`)?i.slice(s.length):`/${i.split("/").pop()}`}):"declined";return $==="declined"&&($=await u(c,y,wi(y,s,n)),$==="declined"&&($=hn(y))),e.log(`[${$.status}]: ${c.method.toUpperCase()} ${c.url}
`),$}catch($){let p=$ instanceof Error?$.message:String($);return e.log(`[500]: ${c.method.toUpperCase()} ${c.url} - ${p}
`),he(500,`PHP failed to handle the request: ${p}`)}}}}var Le=ge;function xi(r){let e=n=>Ye(r,n).flatMap(s=>Le(r,x(n,s))?e(x(n,s)):[x(n,s)]);return{read:n=>ve(r,n)?new TextDecoder().decode(r.readFile(n)):void 0,write(n,s){r.mkdirTree(F(n)),r.writeFile(n,s)},isDir:n=>Le(r,n),list:n=>Le(r,n)?e(n):[],remove:n=>me(r,n)}}async function gn(r,e){let t=await r.php.run({code:e});if(t.exitCode!==0)throw new Error(`PHP failed: ${t.errors||t.text}`);return t.text}var Si=r=>`<?php
$c = json_decode(base64_decode('${Lt(new TextEncoder().encode(r))}'), true) ?: [];
$keys = ['name', 'version', 'require', 'require-dev', 'conflict', 'replace', 'provide', 'minimum-stability', 'prefer-stable', 'repositories', 'extra'];
$r = array_intersect_key($c, array_flip($keys));
if (isset($c['config']['platform'])) { $r['config']['platform'] = $c['config']['platform']; }
ksort($r);
echo md5(json_encode($r));`;async function yn(r,e){let[t,n]=JSON.parse(await gn(r,'<?php echo json_encode([PHP_VERSION, array_map("strtolower", get_loaded_extensions())]);')),s={phpVersion:t,extensions:new Set(n)};return e.platformKnown?.(s),s}async function _i(r,e,t){let n=await yn(r,t),s=e.workingDir?pe(t.cwd,e.workingDir):t.cwd;return cn(e,{files:xi(r.module.FS),source:fn({...t.composer,fetch:t.fetch}),platform:n,projectDir:s,contentHash:i=>gn(r,Si(i)),out:i=>t.io.stdout(i),err:i=>t.io.stderr(i)})}async function vn(r,e,t){let{php:n,module:s}=r;if(e.kind==="composer")return{kind:"exited",code:await _i(r,e,t)};if(e.kind==="serve"){await n.setSapiName("cli-server");let o=(await yn(r,t)).phpVersion,a=e.server.docroot?pe(t.cwd,e.server.docroot):t.cwd;if(!Le(s.FS,a))return t.io.stderr(`Directory ${e.server.docroot} does not exist.
`),{kind:"exited",code:1};let l=e.server.routerIfPresent?pe(t.cwd,e.server.routerIfPresent):void 0,u=e.server.router?pe(t.cwd,e.server.router):l&&ve(s.FS,l)?l:void 0;if(u&&!ve(s.FS,u))return t.io.stderr(`Could not open input file: ${e.server.router}
`),{kind:"exited",code:1};let f=await mn(e.server,{php:n,files:{isFile:c=>ve(s.FS,c),isDir:c=>Le(s.FS,c),read:c=>s.FS.readFile(c),write:(c,h)=>s.FS.writeFile(c,h),mkdirTree:c=>s.FS.mkdirTree(c)},docroot:a,router:u,env:{...t.env},log:c=>t.io.stderr(c),phpVersion:o});return{kind:"serving",server:{port:f.spec.port,handle:f.handle,close:async()=>{}},banner:`[${new Date().toUTCString()}] PHP ${o} Development Server (http://${e.server.host}:${e.server.port}) started (request-driven)
`}}let i=await n.cli(["php",...e.argv],{env:{...t.env}});return await Promise.all([tr(i.stdout,o=>t.io.stdout(o)),it(i.stderr,o=>t.io.stderr(o))]),{kind:"exited",code:await i.exitCode}}var bn=String.raw`<?php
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
`;var wn=String.raw`<?php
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
`;var Pn=String.raw`<?php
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
`;var xn=String.raw`<?php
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
`;var Sn=String.raw`<?php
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
`;var _n=String.raw`<?php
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
`;var kn=String.raw`<?php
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
`;var En=String.raw`<?php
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
`;var Ie="/bfwc",rr="/internal/shared/auto_prepend_file.php",ki=`<?php
spl_autoload_register(static function (string $class): void {
    // Class names are case-insensitive: keys are lower-case, and so is the lookup (PDOPgsql finds pdopgsql).
    static $files = ['bfwc\\pgsql\\wire' => 'wire.php', 'bfwc\\pgsql\\exception' => 'wire.php', 'bfwc\\pgsql\\pdo' => 'pdo.php', 'bfwc\\pgsql\\statement' => 'statement.php', 'bfwc\\pgsql\\rewriter' => 'rewriter.php', 'pdo\\pgsql' => 'pdo-pgsql.php', 'bfwc\\pgsql\\pg' => 'pg.php', 'pgsql\\connection' => 'pg.php', 'pgsql\\result' => 'pg.php'];
    $file = $files[strtolower($class)] ?? null;
    if ($file !== null) {
        require_once '${Ie}/pgsql/' . $file;
    }
});
require_once '${Ie}/pgsql/includes.php';
if (!function_exists('pg_connect')) {
    require_once '${Ie}/pgsql/functions.php';
}
\\Bfwc\\Pgsql\\Includes::register();
if (\\Bfwc\\Pgsql\\Includes::rewritesPrimary()) {
    require \\Bfwc\\Pgsql\\Includes::$primary;
    exit;
}
`,Ei={"prepend.php":ki,"pgsql/wire.php":En,"pgsql/pdo.php":Pn,"pgsql/statement.php":kn,"pgsql/includes.php":bn,"pgsql/rewriter.php":_n,"pgsql/functions.php":xn,"pgsql/pg.php":Sn,"pgsql/pdo-pgsql.php":wn};function Cn(r){for(let[n,s]of Object.entries(Ei)){let i=`${Ie}/${n}`;r.mkdirTree(i.slice(0,i.lastIndexOf("/"))),r.writeFile(i,s)}let e=`
require_once '${Ie}/prepend.php';
`,t=ye(r,rr)?new TextDecoder().decode(r.readFile(rr)):`<?php
`;t.includes(e)||r.writeFile(rr,`${t.replace(/\?>\s*$/,"")}${e}`)}var Ci=r=>/^127\./.test(r)||r==="0.0.0.0"||r==="::1"||r==="localhost",Ti=/^bfwc-tcp:\/\/\[?([^\]]*)\]?:(\d+)$/;function Ri(r){return class{constructor(t){d(this,"url",t);d(this,"CONNECTING",0);d(this,"OPEN",1);d(this,"CLOSING",2);d(this,"CLOSED",3);d(this,"readyState",0);d(this,"binaryType","arraybuffer");d(this,"onopen",null);d(this,"onmessage",null);d(this,"onclose",null);d(this,"onerror",null);d(this,"listeners",new Map);d(this,"channel");let n=Ti.exec(t),s=n?.[1]??"",i=Number(n?.[2]);if(!n||!Ci(s)){queueMicrotask(()=>this.fail());return}r(i).then(o=>{if(!o)return this.fail();if(this.readyState!==0)return o.close();this.channel=o,this.readyState=1,o.onData(a=>this.emit("message",a)),o.onClose(()=>this.ended()),this.emit("open")},()=>this.fail())}send(t){if(this.readyState!==1||!this.channel)return;let n=t instanceof ArrayBuffer?new Uint8Array(t):new Uint8Array(t.buffer,t.byteOffset,t.byteLength);this.channel.send(n.slice())}setSocketOpt(){}close(){this.readyState===2||this.readyState===3||(this.channel?.close(),this.ended())}on(t,n){return this.add(t,n,!1,!1)}once(t,n){return this.add(t,n,!0,!1)}addEventListener(t,n){this.add(t,n,!1,!0)}removeListener(t,n){return this.listeners.set(t,(this.listeners.get(t)??[]).filter(s=>s.listener!==n)),this}off(t,n){return this.removeListener(t,n)}removeEventListener(t,n){this.removeListener(t,n)}add(t,n,s,i){return this.listeners.set(t,[...this.listeners.get(t)??[],{listener:n,once:s,dom:i}]),this}emit(t,n){let s=this.listeners.get(t)??[];this.listeners.set(t,s.filter(l=>!l.once));let i=n?n.slice().buffer:void 0,o={type:t,target:this,data:i};for(let{listener:l,dom:u}of s)u?l(o):n?l(n,!0):l();let a={open:this.onopen,message:this.onmessage,close:this.onclose,error:this.onerror}[t];a?.(o)}ended(){this.readyState!==3&&(this.readyState=3,this.channel=void 0,queueMicrotask(()=>this.emit("close")))}fail(){this.readyState!==3&&(this.emit("error"),this.ended())}}}function Tn(r,e){let t=r.websocket??(r.websocket={});t.url=(s,i,o)=>`bfwc-tcp://${i.includes(":")?`[${i}]`:i}:${o}`,t.subprotocol="binary";let n=Ri(e);t.decorator=()=>n}var Oi=(r,e)=>`[${new Date().toUTCString()}] Failed to listen on ${r}:${e} (reason: Address already in use)
`;function Rn(r){let e=r.dial?void 0:Ar(r.post),t=r.dial??(s=>e.dial(s)),n="localhost";return Dr(r.post,s=>{async function i(a,l){let u=await r.loadPhp({baseUrl:a.php?.baseUrl,phpVersion:De(a.php?.phpVersion)});Tn(u.module,t),Cn(u.module.FS),Ut(l,u.module.FS);let f=Hr(u.module.FS,c=>{s.exited||r.post({type:"fs",ops:c})});return s.mounted({apply:c=>f.quietly(()=>Ft(u.module.FS,c)),flush:()=>f.flush()}),u.php.chdir(ee(a.cwd)),u}async function o(a,l,u,f){let c=await i(a,u);return f.exited?{kind:"exited",code:0}:vn(c,l,{cwd:ee(a.cwd),env:a.env,io:f.io,composer:a.php?.composer,fetch:r.fetch,platformKnown:h=>r.post({type:"php-platform",phpVersion:h.phpVersion,extensions:[...h.extensions]})})}return{addressInUse:a=>Oi(n,a),plan(a,l){let u=Fr(a.command,a.args,Ur(a.env,a.cwd,l));if(!u.ok)return{ok:!1,message:`${a.command}: ${u.reason}
`,code:1};try{De(a.php?.phpVersion)}catch(c){return{ok:!1,message:`${c.message}
`,code:1}}let f=Br(u.invocation,ee);return f.kind==="serve"&&(n=f.server.host),{ok:!0,port:f.kind==="serve"?f.server.port:void 0,run:c=>o(a,f,c,s)}},receive:a=>!!e?.receive(a)}})}var On=globalThis,Ai=Rn({post:r=>On.postMessage(r),loadPhp:r=>dr(r)});On.addEventListener("message",r=>Ai.receive(r.data));})();
