import{T as i}from"./index.js";function n(r){return!Number.isFinite(r)||r<=0?i(0,"USD",void 0,{maximumFractionDigits:0}):r<.01?`<${i(.01)}`:i(r)}export{n as f};
