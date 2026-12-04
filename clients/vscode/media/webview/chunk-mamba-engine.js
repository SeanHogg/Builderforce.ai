import{H as U,E as v,J as G,K as M}from"./index.js";const x={dim:64,order:4,channels:16,maxHistory:50},k=`
struct MambaParams {
  dim: u32,
  order: u32,
  channels: u32,
  dt: f32,
}

@group(0) @binding(0) var<uniform> params: MambaParams;
@group(0) @binding(1) var<storage, read>       state_in  : array<f32>;
@group(0) @binding(2) var<storage, read>       input_vec : array<f32>;
@group(0) @binding(3) var<storage, read_write> state_out : array<f32>;
@group(0) @binding(4) var<storage, read_write> output_vec: array<f32>;

// Learnable SSM parameters (diagonal A, projection B/C) — initialised to stable values
fn ssm_a(ch: u32, k: u32) -> f32 {
  // Diagonal A: stable eigenvalues < 1
  let base = 0.9 - f32(ch) * 0.01 - f32(k) * 0.001;
  return clamp(base, 0.5, 0.99);
}

fn ssm_b(ch: u32, d: u32) -> f32 {
  // B projection (simple learnable-like init)
  let idx = ch * params.dim + d;
  return select(0.1, -0.1, (idx & 1u) == 0u);
}

fn ssm_c(ch: u32, d: u32) -> f32 {
  return select(0.08, -0.08, (d & 1u) == 0u);
}

@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let ch = gid.x; // channel index
  if (ch >= params.channels) { return; }

  // For each order dimension k, update hidden state
  var y: f32 = 0.0;
  for (var k: u32 = 0u; k < params.order; k++) {
    let h_idx = ch * params.order + k;
    var h = state_in[h_idx];

    // Compute weighted input: x = B * input
    var x: f32 = 0.0;
    for (var d: u32 = 0u; d < params.dim; d++) {
      x += ssm_b(ch, d) * input_vec[d % arrayLength(&input_vec)];
    }

    // SSM recurrence with discretised A
    let a = ssm_a(ch, k);
    let a_disc = exp(a * params.dt);
    let b_disc = (a_disc - 1.0) / a;
    h = a_disc * h + b_disc * x;
    state_out[h_idx] = h;

    // Accumulate output: y += C * h
    y += ssm_c(ch, k) * h;
  }
  output_vec[ch] = y;
}
`;async function D(o){if(!v())return null;try{const e=await G();if(!e.supported||!e.adapter)return null;const t=await M(e.adapter,{}),a=t.createShaderModule({code:k}),r=await t.createComputePipelineAsync({layout:"auto",compute:{module:a,entryPoint:"main"}}),s=o.channels*o.order*4,i=o.dim*4,n=o.channels*4,c=t.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),d=t.createBuffer({size:s,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC}),h=t.createBuffer({size:i,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),u=t.createBuffer({size:s,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),f=t.createBuffer({size:n,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC}),p=t.createBuffer({size:Math.max(s,n),usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});return{device:t,pipeline:r,paramsBuffer:c,stateBuffer:d,inputBuffer:h,stateOutBuffer:u,outputBuffer:f,readbackBuffer:p,config:o}}catch{return null}}function O(o,e,t,a=.01){const{channels:r,order:s,dim:i}=t,n=new Float32Array(r*s),c=new Float32Array(r);for(let d=0;d<r;d++){let h=0;for(let u=0;u<s;u++){const f=d*s+u;let p=o[f]??0,S=0;for(let l=0;l<i;l++){const _=(d*i+l&1)===0?.1:-.1;S+=_*(e[l%e.length]??0)}const B=.9-d*.01-u*.001,g=Math.max(.5,Math.min(.99,B)),w=Math.exp(g*a),y=(w-1)/g;p=w*p+y*S,n[f]=p;const m=(u&1)===0?.08:-.08;h+=m*p}c[d]=h}return{stateOut:n,outputVec:c}}function C(o,e){const t=new Float32Array(e);let a=0;for(let s=0;s<o.length;s++){const i=o.charCodeAt(s),n=s%e,c=(n+1)%e,d=Math.sin(i*.01+s*.1),h=Math.cos(i*.007+s*.07);a-=t[n]*t[n],a-=t[c]*t[c],t[n]+=d,t[c]+=h,a+=t[n]*t[n],a+=t[c]*t[c]}const r=Math.sqrt(a)+1e-8;for(let s=0;s<e;s++)t[s]/=r;return t}const E="builderforce_mamba",b="agent_states",F=1;function A(){return new Promise((o,e)=>{if(typeof indexedDB>"u"){e(new Error("IndexedDB not available"));return}const t=indexedDB.open(E,F);t.onupgradeneeded=()=>{t.result.createObjectStore(b,{keyPath:"agentId"})},t.onsuccess=()=>o(t.result),t.onerror=()=>e(t.error)})}async function R(o){const e=await A();await new Promise((t,a)=>{const r=e.transaction(b,"readwrite");r.objectStore(b).put(o),r.oncomplete=()=>t(),r.onerror=()=>a(r.error)})}async function I(o){const e=await A();return new Promise((t,a)=>{const s=e.transaction(b,"readonly").objectStore(b).get(o);s.onsuccess=()=>t(s.result??null),s.onerror=()=>a(s.error)})}class T{constructor(e,t,a){this.gpuBackend=null,this.gpuReady=!1,this.config={...x,...a},this.state=this.makeInitialState(e,t)}async init(){if(this.gpuReady)return;const e=await D(this.config);this.gpuBackend=e,this.gpuReady=!0,e&&(U(e.device,()=>{this.gpuBackend===e&&(this.gpuBackend=null)}),await this.uploadStateToGPU(new Float32Array(this.config.channels*this.config.order)))}async loadFromIndexedDB(){try{const e=await I(this.state.agentId);return e?(this.state=e,this.gpuBackend&&await this.uploadStateToGPU(new Float32Array(e.snapshot.data)),!0):!1}catch{return!1}}loadFromSnapshot(e){this.state.snapshot={...e},this.gpuBackend&&this.uploadStateToGPU(new Float32Array(e.data))}async step(e){const t=C(e,this.config.dim),a=new Float32Array(this.state.snapshot.data);let r,s;if(this.gpuBackend){const i=await this.runGPUScan(a,t);r=i.stateOut,s=i.outputVec}else{const i=O(a,t,this.config);r=i.stateOut,s=i.outputVec}return this.state.snapshot={data:Array.from(r),dim:this.config.dim,order:this.config.order,channels:this.config.channels,step:this.state.snapshot.step+1},this.state.history=[...this.state.history.slice(-(this.config.maxHistory-1)),e],this.state.updatedAt=new Date().toISOString(),this.buildContextString(s)}async trainMemory(e,t){for(let a=0;a<e.length;a++)await this.step(e[a]),t?.(a+1,e.length)}async save(){this.state.version+=1,await R(this.state)}getSnapshot(){return{...this.state.snapshot}}getState(){return{...this.state,history:[...this.state.history]}}get agentId(){return this.state.agentId}dispose(){const e=this.gpuBackend;this.gpuBackend=null,this.gpuReady=!1,e&&(e.paramsBuffer.destroy(),e.stateBuffer.destroy(),e.inputBuffer.destroy(),e.stateOutBuffer.destroy(),e.outputBuffer.destroy(),e.readbackBuffer.destroy(),e.device.destroy())}makeInitialState(e,t){return{agentId:e,projectId:t,version:0,snapshot:{data:new Array(this.config.channels*this.config.order).fill(0),dim:this.config.dim,order:this.config.order,channels:this.config.channels,step:0},history:[],updatedAt:new Date().toISOString()}}buildContextString(e){let t=0;const a=[];for(let n=0;n<e.length;n++){const c=e[n];t+=c*c;const d=Math.abs(c);(a.length<3||d>a[2].abs)&&(a.push({abs:d,idx:n}),a.sort((h,u)=>u.abs-h.abs),a.length>3&&a.pop())}const r=Math.sqrt(t),s=a.map(({idx:n})=>`ch${n}`).join(","),i=this.state.history.slice(-3).join(" → ");return`[Memory: step=${this.state.snapshot.step} signal=${r.toFixed(3)} channels=${s}${i?` context="${i}"`:""}]`}async uploadStateToGPU(e){if(!this.gpuBackend)return;const{device:t,stateBuffer:a}=this.gpuBackend;t.queue.writeBuffer(a,0,e)}async runGPUScan(e,t){const a=this.gpuBackend,{device:r,pipeline:s,paramsBuffer:i,stateBuffer:n,inputBuffer:c,stateOutBuffer:d,outputBuffer:h,readbackBuffer:u,config:f}=a,p=new Uint32Array([f.dim,f.order,f.channels,0]),S=new Float32Array([.01]);r.queue.writeBuffer(i,0,p),r.queue.writeBuffer(i,12,S),r.queue.writeBuffer(n,0,e),r.queue.writeBuffer(c,0,t);const B=f.channels*f.order*4,g=f.channels*4,w=r.createBindGroup({layout:s.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer:i}},{binding:1,resource:{buffer:n}},{binding:2,resource:{buffer:c}},{binding:3,resource:{buffer:d}},{binding:4,resource:{buffer:h}}]}),y=r.createCommandEncoder(),m=y.beginComputePass();m.setPipeline(s),m.setBindGroup(0,w),m.dispatchWorkgroups(Math.ceil(f.channels/64)),m.end(),y.copyBufferToBuffer(d,0,u,0,B),r.queue.submit([y.finish()]),await u.mapAsync(GPUMapMode.READ,0,B);const l=new Float32Array(u.getMappedRange(0,B).slice(0));u.unmap();const _=r.createCommandEncoder();_.copyBufferToBuffer(h,0,u,0,g),r.queue.submit([_.finish()]),await u.mapAsync(GPUMapMode.READ,0,g);const P=new Float32Array(u.getMappedRange(0,g).slice(0));return u.unmap(),r.queue.writeBuffer(n,0,l),{stateOut:l,outputVec:P}}}async function z(o,e,t){const a=new T(o,e,t);return await a.init(),await a.loadFromIndexedDB(),a}export{x as DEFAULT_MAMBA_CONFIG,T as MambaEngine,z as createMambaEngine};
