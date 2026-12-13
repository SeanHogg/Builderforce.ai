const g=(t,n)=>({op:"equal",oldIndex:t,newIndex:n}),h=t=>({op:"remove",oldIndex:t,newIndex:null}),m=t=>({op:"add",oldIndex:null,newIndex:t});function w(t,n){let e=0;for(;e<t.length&&e<n.length&&t[e]===n[e];)e++;let o=t.length,l=n.length;for(;o>e&&l>e&&t[o-1]===n[l-1];)o--,l--;const r=o-e,u=l-e;if(r>0&&u>0&&(r+1)*(u+1)>4e6)return null;const i=[];for(let d=0;d<e;d++)i.push(g(d,d));if(r===0||u===0){for(let d=0;d<r;d++)i.push(h(e+d));for(let d=0;d<u;d++)i.push(m(e+d))}else{const d=u+1,p=new Uint32Array((r+1)*d);for(let s=r-1;s>=0;s--)for(let c=u-1;c>=0;c--)p[s*d+c]=t[e+s]===n[e+c]?p[(s+1)*d+c+1]+1:Math.max(p[(s+1)*d+c],p[s*d+c+1]);let a=0,f=0;for(;a<r&&f<u;)t[e+a]===n[e+f]?(i.push(g(e+a,e+f)),a++,f++):p[(a+1)*d+f]>=p[a*d+f+1]?(i.push(h(e+a)),a++):(i.push(m(e+f)),f++);for(;a<r;a++)i.push(h(e+a));for(;f<u;f++)i.push(m(e+f))}for(let d=0;d<t.length-o;d++)i.push(g(o+d,l+d));return i}function k(t,n){return w(t,n)??[...t.map((e,o)=>h(o)),...n.map((e,o)=>m(o))]}function _(t,n){const e=w(t,n);if(!e)return null;const o=new Array(t.length).fill(!1);for(const l of e)l.op==="equal"&&l.oldIndex!==null&&(o[l.oldIndex]=!0);return o}function x(t){if(t==="")return[];const n=t.replace(/\r\n?/g,`
`).split(`
`);return n.length>1&&n[n.length-1]===""&&n.pop(),n}function N(t,n,e){const o=_(n.lines,e.lines);if(!o)return null;const l=new Set;o.forEach((u,i)=>{u||l.add(n.startLine+i)});const r=new Set;return t==="after"?{added:l,removed:r}:{added:r,removed:l}}function v(t,n){const e=x(t),o=x(n);return k(e,o).map(l=>({op:l.op,text:l.op==="add"?o[l.newIndex]:e[l.oldIndex],oldLine:l.oldIndex===null?null:l.oldIndex+1,newLine:l.newIndex===null?null:l.newIndex+1}))}function E(t){const n={added:0,removed:0,unchanged:0};for(const e of t)e.op==="add"?n.added++:e.op==="remove"?n.removed++:n.unchanged++;return n}const L=1200,S=3;function j(t,n){return k(t,n).map(e=>({tag:e.op==="equal"?" ":e.op==="add"?"+":"-",text:e.op==="add"?n[e.newIndex]:t[e.oldIndex]}))}function $(t,n){const e=t.map((l,r)=>t.slice(Math.max(0,r-n),r+n+1).some(Boolean)),o=[];for(let l=0;l<e.length;){let r=l;for(;r<e.length&&e[r]===e[l];)r++;o.push({from:l,to:r,kept:e[l]}),l=r}return o}function A(t){return $(t.map(n=>n.tag!==" "),S).flatMap(({from:n,to:e,kept:o})=>o?t.slice(n,e).map(l=>l.tag+l.text):[`@@ … ${e-n} unchanged line${e-n===1?"":"s"} … @@`])}function O(t,n,e,o){const l=`### ${n.toUpperCase()} ${t}`,r=d=>`${l}
\`\`\`diff
${d}
\`\`\``;if(n==="created"||e==null)return r((o??"").split(`
`).map(d=>"+"+d).join(`
`));if(n==="deleted"||o==null)return r(e.split(`
`).map(d=>"-"+d).join(`
`));const u=e.split(`
`),i=o.split(`
`);return u.length+i.length>L?`${l}
(file too large for an inline diff — new content)
\`\`\`
${o}
\`\`\``:r(A(j(u,i)).join(`
`))}const C=3,M=4e3,I=t=>t?t.split(`
`).length:0,T=(t,n)=>I(t)+I(n)>M;function X(t,n,e=C){const o=v(t??"",n??""),{added:l,removed:r}=E(o);return{hunks:$(o.map(i=>i.op!=="equal"),e).filter(i=>i.kept).map(({from:i,to:d})=>{const p=o.slice(i,d),a=p.filter(s=>s.oldLine!=null),f=p.filter(s=>s.newLine!=null);return{header:`@@ -${a[0]?.oldLine??0},${a.length} +${f[0]?.newLine??0},${f.length} @@`,rows:p.map(s=>({kind:s.op==="add"?"add":s.op==="remove"?"del":"context",text:s.text}))}}),added:l,removed:r}}export{X as d,N as m,T as t,O as u};
