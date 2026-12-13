import{r as p,fR as _e,t as l,v as Ee}from"./index.js";import{k as Me,I as Le,F as ee,q as J,r as I,W as Ae,s as K,t as pe,V as A,i as Ue,j as te,u as ne,a as me,v as Be,w as P,L as Oe,e as ze,d as Ce,C as Re,D as je,x as De}from"./chunk-three.module.js";import{e as Ie,r as ie,E as he,R as ve}from"./chunk-EvermindStudioCenter.js";import{u as Te,a as Pe}from"./chunk-StageViewport.js";import{_ as se}from"./chunk-extends.js";import{H as He}from"./chunk-Html.js";const ge=parseInt(Me.replace(/\D+/g,"")),ye=ge>=125?"uv1":"uv2",oe=new K,N=new A;class Q extends Le{constructor(){super(),this.isLineSegmentsGeometry=!0,this.type="LineSegmentsGeometry";const t=[-1,2,0,1,2,0,-1,1,0,1,1,0,-1,0,0,1,0,0,-1,-1,0,1,-1,0],e=[-1,2,1,2,-1,1,1,1,-1,-1,1,-1,-1,-2,1,-2],s=[0,2,1,2,3,1,2,4,3,4,5,3,4,6,5,6,7,5];this.setIndex(s),this.setAttribute("position",new ee(t,3)),this.setAttribute("uv",new ee(e,2))}applyMatrix4(t){const e=this.attributes.instanceStart,s=this.attributes.instanceEnd;return e!==void 0&&(e.applyMatrix4(t),s.applyMatrix4(t),e.needsUpdate=!0),this.boundingBox!==null&&this.computeBoundingBox(),this.boundingSphere!==null&&this.computeBoundingSphere(),this}setPositions(t){let e;t instanceof Float32Array?e=t:Array.isArray(t)&&(e=new Float32Array(t));const s=new J(e,6,1);return this.setAttribute("instanceStart",new I(s,3,0)),this.setAttribute("instanceEnd",new I(s,3,3)),this.computeBoundingBox(),this.computeBoundingSphere(),this}setColors(t,e=3){let s;t instanceof Float32Array?s=t:Array.isArray(t)&&(s=new Float32Array(t));const i=new J(s,e*2,1);return this.setAttribute("instanceColorStart",new I(i,e,0)),this.setAttribute("instanceColorEnd",new I(i,e,e)),this}fromWireframeGeometry(t){return this.setPositions(t.attributes.position.array),this}fromEdgesGeometry(t){return this.setPositions(t.attributes.position.array),this}fromMesh(t){return this.fromWireframeGeometry(new Ae(t.geometry)),this}fromLineSegments(t){const e=t.geometry;return this.setPositions(e.attributes.position.array),this}computeBoundingBox(){this.boundingBox===null&&(this.boundingBox=new K);const t=this.attributes.instanceStart,e=this.attributes.instanceEnd;t!==void 0&&e!==void 0&&(this.boundingBox.setFromBufferAttribute(t),oe.setFromBufferAttribute(e),this.boundingBox.union(oe))}computeBoundingSphere(){this.boundingSphere===null&&(this.boundingSphere=new pe),this.boundingBox===null&&this.computeBoundingBox();const t=this.attributes.instanceStart,e=this.attributes.instanceEnd;if(t!==void 0&&e!==void 0){const s=this.boundingSphere.center;this.boundingBox.getCenter(s);let i=0;for(let n=0,c=t.count;n<c;n++)N.fromBufferAttribute(t,n),i=Math.max(i,s.distanceToSquared(N)),N.fromBufferAttribute(e,n),i=Math.max(i,s.distanceToSquared(N));this.boundingSphere.radius=Math.sqrt(i),isNaN(this.boundingSphere.radius)&&console.error("THREE.LineSegmentsGeometry.computeBoundingSphere(): Computed radius is NaN. The instanced position data is likely to have NaN values.",this)}}toJSON(){}applyMatrix(t){return console.warn("THREE.LineSegmentsGeometry: applyMatrix() has been renamed to applyMatrix4()."),this.applyMatrix4(t)}}class xe extends Q{constructor(){super(),this.isLineGeometry=!0,this.type="LineGeometry"}setPositions(t){const e=t.length-3,s=new Float32Array(2*e);for(let i=0;i<e;i+=3)s[2*i]=t[i],s[2*i+1]=t[i+1],s[2*i+2]=t[i+2],s[2*i+3]=t[i+3],s[2*i+4]=t[i+4],s[2*i+5]=t[i+5];return super.setPositions(s),this}setColors(t,e=3){const s=t.length-e,i=new Float32Array(2*s);if(e===3)for(let n=0;n<s;n+=e)i[2*n]=t[n],i[2*n+1]=t[n+1],i[2*n+2]=t[n+2],i[2*n+3]=t[n+3],i[2*n+4]=t[n+4],i[2*n+5]=t[n+5];else for(let n=0;n<s;n+=e)i[2*n]=t[n],i[2*n+1]=t[n+1],i[2*n+2]=t[n+2],i[2*n+3]=t[n+3],i[2*n+4]=t[n+4],i[2*n+5]=t[n+5],i[2*n+6]=t[n+6],i[2*n+7]=t[n+7];return super.setColors(i,e),this}fromLine(t){const e=t.geometry;return this.setPositions(e.attributes.position.array),this}}class k extends Ue{constructor(t){super({type:"LineMaterial",uniforms:te.clone(te.merge([ne.common,ne.fog,{worldUnits:{value:1},linewidth:{value:1},resolution:{value:new me(1,1)},dashOffset:{value:0},dashScale:{value:1},dashSize:{value:1},gapSize:{value:1}}])),vertexShader:`
				#include <common>
				#include <fog_pars_vertex>
				#include <logdepthbuf_pars_vertex>
				#include <clipping_planes_pars_vertex>

				uniform float linewidth;
				uniform vec2 resolution;

				attribute vec3 instanceStart;
				attribute vec3 instanceEnd;

				#ifdef USE_COLOR
					#ifdef USE_LINE_COLOR_ALPHA
						varying vec4 vLineColor;
						attribute vec4 instanceColorStart;
						attribute vec4 instanceColorEnd;
					#else
						varying vec3 vLineColor;
						attribute vec3 instanceColorStart;
						attribute vec3 instanceColorEnd;
					#endif
				#endif

				#ifdef WORLD_UNITS

					varying vec4 worldPos;
					varying vec3 worldStart;
					varying vec3 worldEnd;

					#ifdef USE_DASH

						varying vec2 vUv;

					#endif

				#else

					varying vec2 vUv;

				#endif

				#ifdef USE_DASH

					uniform float dashScale;
					attribute float instanceDistanceStart;
					attribute float instanceDistanceEnd;
					varying float vLineDistance;

				#endif

				void trimSegment( const in vec4 start, inout vec4 end ) {

					// trim end segment so it terminates between the camera plane and the near plane

					// conservative estimate of the near plane
					float a = projectionMatrix[ 2 ][ 2 ]; // 3nd entry in 3th column
					float b = projectionMatrix[ 3 ][ 2 ]; // 3nd entry in 4th column
					float nearEstimate = - 0.5 * b / a;

					float alpha = ( nearEstimate - start.z ) / ( end.z - start.z );

					end.xyz = mix( start.xyz, end.xyz, alpha );

				}

				void main() {

					#ifdef USE_COLOR

						vLineColor = ( position.y < 0.5 ) ? instanceColorStart : instanceColorEnd;

					#endif

					#ifdef USE_DASH

						vLineDistance = ( position.y < 0.5 ) ? dashScale * instanceDistanceStart : dashScale * instanceDistanceEnd;
						vUv = uv;

					#endif

					float aspect = resolution.x / resolution.y;

					// camera space
					vec4 start = modelViewMatrix * vec4( instanceStart, 1.0 );
					vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );

					#ifdef WORLD_UNITS

						worldStart = start.xyz;
						worldEnd = end.xyz;

					#else

						vUv = uv;

					#endif

					// special case for perspective projection, and segments that terminate either in, or behind, the camera plane
					// clearly the gpu firmware has a way of addressing this issue when projecting into ndc space
					// but we need to perform ndc-space calculations in the shader, so we must address this issue directly
					// perhaps there is a more elegant solution -- WestLangley

					bool perspective = ( projectionMatrix[ 2 ][ 3 ] == - 1.0 ); // 4th entry in the 3rd column

					if ( perspective ) {

						if ( start.z < 0.0 && end.z >= 0.0 ) {

							trimSegment( start, end );

						} else if ( end.z < 0.0 && start.z >= 0.0 ) {

							trimSegment( end, start );

						}

					}

					// clip space
					vec4 clipStart = projectionMatrix * start;
					vec4 clipEnd = projectionMatrix * end;

					// ndc space
					vec3 ndcStart = clipStart.xyz / clipStart.w;
					vec3 ndcEnd = clipEnd.xyz / clipEnd.w;

					// direction
					vec2 dir = ndcEnd.xy - ndcStart.xy;

					// account for clip-space aspect ratio
					dir.x *= aspect;
					dir = normalize( dir );

					#ifdef WORLD_UNITS

						// get the offset direction as perpendicular to the view vector
						vec3 worldDir = normalize( end.xyz - start.xyz );
						vec3 offset;
						if ( position.y < 0.5 ) {

							offset = normalize( cross( start.xyz, worldDir ) );

						} else {

							offset = normalize( cross( end.xyz, worldDir ) );

						}

						// sign flip
						if ( position.x < 0.0 ) offset *= - 1.0;

						float forwardOffset = dot( worldDir, vec3( 0.0, 0.0, 1.0 ) );

						// don't extend the line if we're rendering dashes because we
						// won't be rendering the endcaps
						#ifndef USE_DASH

							// extend the line bounds to encompass  endcaps
							start.xyz += - worldDir * linewidth * 0.5;
							end.xyz += worldDir * linewidth * 0.5;

							// shift the position of the quad so it hugs the forward edge of the line
							offset.xy -= dir * forwardOffset;
							offset.z += 0.5;

						#endif

						// endcaps
						if ( position.y > 1.0 || position.y < 0.0 ) {

							offset.xy += dir * 2.0 * forwardOffset;

						}

						// adjust for linewidth
						offset *= linewidth * 0.5;

						// set the world position
						worldPos = ( position.y < 0.5 ) ? start : end;
						worldPos.xyz += offset;

						// project the worldpos
						vec4 clip = projectionMatrix * worldPos;

						// shift the depth of the projected points so the line
						// segments overlap neatly
						vec3 clipPose = ( position.y < 0.5 ) ? ndcStart : ndcEnd;
						clip.z = clipPose.z * clip.w;

					#else

						vec2 offset = vec2( dir.y, - dir.x );
						// undo aspect ratio adjustment
						dir.x /= aspect;
						offset.x /= aspect;

						// sign flip
						if ( position.x < 0.0 ) offset *= - 1.0;

						// endcaps
						if ( position.y < 0.0 ) {

							offset += - dir;

						} else if ( position.y > 1.0 ) {

							offset += dir;

						}

						// adjust for linewidth
						offset *= linewidth;

						// adjust for clip-space to screen-space conversion // maybe resolution should be based on viewport ...
						offset /= resolution.y;

						// select end
						vec4 clip = ( position.y < 0.5 ) ? clipStart : clipEnd;

						// back to clip space
						offset *= clip.w;

						clip.xy += offset;

					#endif

					gl_Position = clip;

					vec4 mvPosition = ( position.y < 0.5 ) ? start : end; // this is an approximation

					#include <logdepthbuf_vertex>
					#include <clipping_planes_vertex>
					#include <fog_vertex>

				}
			`,fragmentShader:`
				uniform vec3 diffuse;
				uniform float opacity;
				uniform float linewidth;

				#ifdef USE_DASH

					uniform float dashOffset;
					uniform float dashSize;
					uniform float gapSize;

				#endif

				varying float vLineDistance;

				#ifdef WORLD_UNITS

					varying vec4 worldPos;
					varying vec3 worldStart;
					varying vec3 worldEnd;

					#ifdef USE_DASH

						varying vec2 vUv;

					#endif

				#else

					varying vec2 vUv;

				#endif

				#include <common>
				#include <fog_pars_fragment>
				#include <logdepthbuf_pars_fragment>
				#include <clipping_planes_pars_fragment>

				#ifdef USE_COLOR
					#ifdef USE_LINE_COLOR_ALPHA
						varying vec4 vLineColor;
					#else
						varying vec3 vLineColor;
					#endif
				#endif

				vec2 closestLineToLine(vec3 p1, vec3 p2, vec3 p3, vec3 p4) {

					float mua;
					float mub;

					vec3 p13 = p1 - p3;
					vec3 p43 = p4 - p3;

					vec3 p21 = p2 - p1;

					float d1343 = dot( p13, p43 );
					float d4321 = dot( p43, p21 );
					float d1321 = dot( p13, p21 );
					float d4343 = dot( p43, p43 );
					float d2121 = dot( p21, p21 );

					float denom = d2121 * d4343 - d4321 * d4321;

					float numer = d1343 * d4321 - d1321 * d4343;

					mua = numer / denom;
					mua = clamp( mua, 0.0, 1.0 );
					mub = ( d1343 + d4321 * ( mua ) ) / d4343;
					mub = clamp( mub, 0.0, 1.0 );

					return vec2( mua, mub );

				}

				void main() {

					#include <clipping_planes_fragment>

					#ifdef USE_DASH

						if ( vUv.y < - 1.0 || vUv.y > 1.0 ) discard; // discard endcaps

						if ( mod( vLineDistance + dashOffset, dashSize + gapSize ) > dashSize ) discard; // todo - FIX

					#endif

					float alpha = opacity;

					#ifdef WORLD_UNITS

						// Find the closest points on the view ray and the line segment
						vec3 rayEnd = normalize( worldPos.xyz ) * 1e5;
						vec3 lineDir = worldEnd - worldStart;
						vec2 params = closestLineToLine( worldStart, worldEnd, vec3( 0.0, 0.0, 0.0 ), rayEnd );

						vec3 p1 = worldStart + lineDir * params.x;
						vec3 p2 = rayEnd * params.y;
						vec3 delta = p1 - p2;
						float len = length( delta );
						float norm = len / linewidth;

						#ifndef USE_DASH

							#ifdef USE_ALPHA_TO_COVERAGE

								float dnorm = fwidth( norm );
								alpha = 1.0 - smoothstep( 0.5 - dnorm, 0.5 + dnorm, norm );

							#else

								if ( norm > 0.5 ) {

									discard;

								}

							#endif

						#endif

					#else

						#ifdef USE_ALPHA_TO_COVERAGE

							// artifacts appear on some hardware if a derivative is taken within a conditional
							float a = vUv.x;
							float b = ( vUv.y > 0.0 ) ? vUv.y - 1.0 : vUv.y + 1.0;
							float len2 = a * a + b * b;
							float dlen = fwidth( len2 );

							if ( abs( vUv.y ) > 1.0 ) {

								alpha = 1.0 - smoothstep( 1.0 - dlen, 1.0 + dlen, len2 );

							}

						#else

							if ( abs( vUv.y ) > 1.0 ) {

								float a = vUv.x;
								float b = ( vUv.y > 0.0 ) ? vUv.y - 1.0 : vUv.y + 1.0;
								float len2 = a * a + b * b;

								if ( len2 > 1.0 ) discard;

							}

						#endif

					#endif

					vec4 diffuseColor = vec4( diffuse, alpha );
					#ifdef USE_COLOR
						#ifdef USE_LINE_COLOR_ALPHA
							diffuseColor *= vLineColor;
						#else
							diffuseColor.rgb *= vLineColor;
						#endif
					#endif

					#include <logdepthbuf_fragment>

					gl_FragColor = diffuseColor;

					#include <tonemapping_fragment>
					#include <${ge>=154?"colorspace_fragment":"encodings_fragment"}>
					#include <fog_fragment>
					#include <premultiplied_alpha_fragment>

				}
			`,clipping:!0}),this.isLineMaterial=!0,this.onBeforeCompile=function(){this.transparent?this.defines.USE_LINE_COLOR_ALPHA="1":delete this.defines.USE_LINE_COLOR_ALPHA},Object.defineProperties(this,{color:{enumerable:!0,get:function(){return this.uniforms.diffuse.value},set:function(e){this.uniforms.diffuse.value=e}},worldUnits:{enumerable:!0,get:function(){return"WORLD_UNITS"in this.defines},set:function(e){e===!0?this.defines.WORLD_UNITS="":delete this.defines.WORLD_UNITS}},linewidth:{enumerable:!0,get:function(){return this.uniforms.linewidth.value},set:function(e){this.uniforms.linewidth.value=e}},dashed:{enumerable:!0,get:function(){return"USE_DASH"in this.defines},set(e){!!e!="USE_DASH"in this.defines&&(this.needsUpdate=!0),e===!0?this.defines.USE_DASH="":delete this.defines.USE_DASH}},dashScale:{enumerable:!0,get:function(){return this.uniforms.dashScale.value},set:function(e){this.uniforms.dashScale.value=e}},dashSize:{enumerable:!0,get:function(){return this.uniforms.dashSize.value},set:function(e){this.uniforms.dashSize.value=e}},dashOffset:{enumerable:!0,get:function(){return this.uniforms.dashOffset.value},set:function(e){this.uniforms.dashOffset.value=e}},gapSize:{enumerable:!0,get:function(){return this.uniforms.gapSize.value},set:function(e){this.uniforms.gapSize.value=e}},opacity:{enumerable:!0,get:function(){return this.uniforms.opacity.value},set:function(e){this.uniforms.opacity.value=e}},resolution:{enumerable:!0,get:function(){return this.uniforms.resolution.value},set:function(e){this.uniforms.resolution.value.copy(e)}},alphaToCoverage:{enumerable:!0,get:function(){return"USE_ALPHA_TO_COVERAGE"in this.defines},set:function(e){!!e!="USE_ALPHA_TO_COVERAGE"in this.defines&&(this.needsUpdate=!0),e===!0?(this.defines.USE_ALPHA_TO_COVERAGE="",this.extensions.derivatives=!0):(delete this.defines.USE_ALPHA_TO_COVERAGE,this.extensions.derivatives=!1)}}}),this.setValues(t)}}const $=new P,re=new A,ae=new A,h=new P,v=new P,E=new P,X=new A,Z=new ze,g=new Oe,ce=new A,G=new K,W=new pe,M=new P;let L,R;function le(r,t,e){return M.set(0,0,-t,1).applyMatrix4(r.projectionMatrix),M.multiplyScalar(1/M.w),M.x=R/e.width,M.y=R/e.height,M.applyMatrix4(r.projectionMatrixInverse),M.multiplyScalar(1/M.w),Math.abs(Math.max(M.x,M.y))}function Ne(r,t){const e=r.matrixWorld,s=r.geometry,i=s.attributes.instanceStart,n=s.attributes.instanceEnd,c=Math.min(s.instanceCount,i.count);for(let a=0,m=c;a<m;a++){g.start.fromBufferAttribute(i,a),g.end.fromBufferAttribute(n,a),g.applyMatrix4(e);const d=new A,y=new A;L.distanceSqToSegment(g.start,g.end,y,d),y.distanceTo(d)<R*.5&&t.push({point:y,pointOnLine:d,distance:L.origin.distanceTo(y),object:r,face:null,faceIndex:a,uv:null,[ye]:null})}}function Ge(r,t,e){const s=t.projectionMatrix,n=r.material.resolution,c=r.matrixWorld,a=r.geometry,m=a.attributes.instanceStart,d=a.attributes.instanceEnd,y=Math.min(a.instanceCount,m.count),f=-t.near;L.at(1,E),E.w=1,E.applyMatrix4(t.matrixWorldInverse),E.applyMatrix4(s),E.multiplyScalar(1/E.w),E.x*=n.x/2,E.y*=n.y/2,E.z=0,X.copy(E),Z.multiplyMatrices(t.matrixWorldInverse,c);for(let x=0,U=y;x<U;x++){if(h.fromBufferAttribute(m,x),v.fromBufferAttribute(d,x),h.w=1,v.w=1,h.applyMatrix4(Z),v.applyMatrix4(Z),h.z>f&&v.z>f)continue;if(h.z>f){const o=h.z-v.z,u=(h.z-f)/o;h.lerp(v,u)}else if(v.z>f){const o=v.z-h.z,u=(v.z-f)/o;v.lerp(h,u)}h.applyMatrix4(s),v.applyMatrix4(s),h.multiplyScalar(1/h.w),v.multiplyScalar(1/v.w),h.x*=n.x/2,h.y*=n.y/2,v.x*=n.x/2,v.y*=n.y/2,g.start.copy(h),g.start.z=0,g.end.copy(v),g.end.z=0;const b=g.closestPointToPointParameter(X,!0);g.at(b,ce);const z=Ce.lerp(h.z,v.z,b),B=z>=-1&&z<=1,j=X.distanceTo(ce)<R*.5;if(B&&j){g.start.fromBufferAttribute(m,x),g.end.fromBufferAttribute(d,x),g.start.applyMatrix4(c),g.end.applyMatrix4(c);const o=new A,u=new A;L.distanceSqToSegment(g.start,g.end,u,o),e.push({point:u,pointOnLine:o,distance:L.origin.distanceTo(u),object:r,face:null,faceIndex:x,uv:null,[ye]:null})}}}class Se extends Be{constructor(t=new Q,e=new k({color:Math.random()*16777215})){super(t,e),this.isLineSegments2=!0,this.type="LineSegments2"}computeLineDistances(){const t=this.geometry,e=t.attributes.instanceStart,s=t.attributes.instanceEnd,i=new Float32Array(2*e.count);for(let c=0,a=0,m=e.count;c<m;c++,a+=2)re.fromBufferAttribute(e,c),ae.fromBufferAttribute(s,c),i[a]=a===0?0:i[a-1],i[a+1]=i[a]+re.distanceTo(ae);const n=new J(i,2,1);return t.setAttribute("instanceDistanceStart",new I(n,1,0)),t.setAttribute("instanceDistanceEnd",new I(n,1,1)),this}raycast(t,e){const s=this.material.worldUnits,i=t.camera;i===null&&!s&&console.error('LineSegments2: "Raycaster.camera" needs to be set in order to raycast against LineSegments2 while worldUnits is set to false.');const n=t.params.Line2!==void 0&&t.params.Line2.threshold||0;L=t.ray;const c=this.matrixWorld,a=this.geometry,m=this.material;R=m.linewidth+n,a.boundingSphere===null&&a.computeBoundingSphere(),W.copy(a.boundingSphere).applyMatrix4(c);let d;if(s)d=R*.5;else{const f=Math.max(i.near,W.distanceToPoint(L.origin));d=le(i,f,m.resolution)}if(W.radius+=d,L.intersectsSphere(W)===!1)return;a.boundingBox===null&&a.computeBoundingBox(),G.copy(a.boundingBox).applyMatrix4(c);let y;if(s)y=R*.5;else{const f=Math.max(i.near,G.distanceToPoint(L.origin));y=le(i,f,m.resolution)}G.expandByScalar(y),L.intersectsBox(G)!==!1&&(s?Ne(this,e):Ge(this,i,e))}onBeforeRender(t){const e=this.material.uniforms;e&&e.resolution&&(t.getViewport($),this.material.uniforms.resolution.value.set($.z,$.w))}}class We extends Se{constructor(t=new xe,e=new k({color:Math.random()*16777215})){super(t,e),this.isLine2=!0,this.type="Line2"}}const Ve=p.forwardRef(function({points:t,color:e=16777215,vertexColors:s,linewidth:i,lineWidth:n,segments:c,dashed:a,...m},d){var y,f;const x=Te(B=>B.size),U=p.useMemo(()=>c?new Se:new We,[c]),[S]=p.useState(()=>new k),b=(s==null||(y=s[0])==null?void 0:y.length)===4?4:3,z=p.useMemo(()=>{const B=c?new Q:new xe,j=t.map(o=>{const u=Array.isArray(o);return o instanceof A||o instanceof P?[o.x,o.y,o.z]:o instanceof me?[o.x,o.y,0]:u&&o.length===3?[o[0],o[1],o[2]]:u&&o.length===2?[o[0],o[1],0]:o});if(B.setPositions(j.flat()),s){e=16777215;const o=s.map(u=>u instanceof Re?u.toArray():u);B.setColors(o.flat(),b)}return B},[t,c,s,b]);return p.useLayoutEffect(()=>{U.computeLineDistances()},[t,U]),p.useLayoutEffect(()=>{a?S.defines.USE_DASH="":delete S.defines.USE_DASH,S.needsUpdate=!0},[a,S]),p.useEffect(()=>()=>{z.dispose(),S.dispose()},[z]),p.createElement("primitive",se({object:U,ref:d},m),p.createElement("primitive",{object:z,attach:"geometry"}),p.createElement("primitive",se({object:S,attach:"material",color:e,vertexColors:!!s,resolution:[x.width,x.height],linewidth:(f=i??n)!==null&&f!==void 0?f:1,dashed:a,transparent:b===4},m)))});function rt(){if(typeof document>"u"||typeof WebGL2RenderingContext>"u")return!1;try{const r=document.createElement("canvas").getContext("webgl2");return r?(r.getExtension("WEBGL_lose_context")?.loseContext(),!0):!1}catch{return!1}}const T={offsetX:.228,centreY:.05,radii:[.22,.3,.46]},de={position:[0,-.2,-.34],radii:[.28,.13,.15]},V={position:[0,-.36,-.14],radiusTop:.065,radiusBottom:.05,height:.28},F=(r,t,e,s)=>[{position:[-r,t,e],radii:s},{position:[r,t,e],radii:s}],we={neocortex:{parts:[{position:[0,.33,.02],radii:[.07,.035,.1]}],label:[0,.47,.05]},personality:{parts:[{position:[0,.12,.4],radii:[.1,.08,.06]}],label:[0,.2,.58]},hippocampus:{parts:F(.21,-.13,-.06,[.035,.035,.1]),label:[.5,-.12,-.06]},amygdala:{parts:F(.21,-.15,.1,[.04,.04,.04]),label:[-.5,-.16,.12]},thalamus:{parts:F(.055,0,-.03,[.055,.045,.075]),label:[.12,.13,-.2]},basalGanglia:{parts:F(.15,.04,.1,[.05,.06,.08]),label:[.5,.08,.2]},hypothalamus:{parts:[{position:[0,-.12,.08],radii:[.04,.035,.04]}],label:[0,-.3,.3]}},Fe=[0,0,-.03],ue=18,be=2.399963;function qe(r,t){const e=r%2===0?-1:1,s=Math.floor(r/2),i=Math.max(1,Math.ceil(t/2)),n=.95-(s+.5)/i*.75,c=Math.sqrt(Math.max(0,1-n*n)),a=s*be,[m,d,y]=T.radii,f=1.04;return[e*T.offsetX+e*Math.abs(Math.cos(a))*c*m*f,T.centreY+n*d*f,Math.sin(a)*c*y*f]}function Ye(r){const t=r%2===0?-1:1,e=Math.floor(r/2),s=e*be,[i,n,c]=we.hippocampus.parts[t<0?0:1].position,a=.07+e%3*.018;return[i+Math.cos(s)*a*.7,n+Math.sin(s)*a*.6,c+(e%4-1.5)*.04]}function $e(r,t,e){return .045*(Math.sin(9*r+1.7)*Math.sin(9*t+.3)*Math.sin(9*e+2.1))+.022*(Math.sin(17*r+4*t)*Math.sin(15*e-3*t))}const Xe="_label_n4fn1_3",Ze="_count_n4fn1_20",Je="_control_n4fn1_30",q={label:Xe,count:Ze,control:Je};function Ke(){const r=getComputedStyle(document.documentElement),t=n=>r.getPropertyValue(n).trim(),e=t("--text-muted")||"gray",s=n=>t(n)||e;return{...Object.fromEntries(he.map(n=>[n,s(ve[n])])),core:s("--ev-core"),tissue:e}}function Qe(){return typeof window<"u"&&typeof window.matchMedia=="function"&&window.matchMedia("(prefers-reduced-motion: reduce)").matches}function ke(){return p.useMemo(()=>{const r=new De(1,72,48),t=r.attributes.position;for(let e=0;e<t.count;e+=1){const s=t.getX(e),i=t.getY(e),n=t.getZ(e),c=1+$e(s,i,n);t.setXYZ(e,s*c,i*c,n*c)}return r.computeVertexNormals(),r},[])}const fe=r=>.2+r.charge*1.1;function at({data:r,names:t,inspection:e}){const s=p.useMemo(()=>Ie(r),[r]),i=r?.recent,n=e?.recall,c=p.useMemo(()=>ie(i??[],"neocortex").slice(0,ue),[i]),a=p.useMemo(()=>ie(i??[],"hippocampus").slice(0,ue),[i]),{theme:m}=_e(),d=p.useMemo(()=>Ke(),[m]),f=!p.useMemo(()=>Qe(),[])&&(!e||r?.seeded&&r.mode==="connected"),x=ke(),U=p.useRef(null),S=p.useRef(null),b=p.useRef(new Map);Pe(({clock:o,invalidate:u})=>{if(!f)return;const _=o.getElapsedTime();U.current&&(U.current.rotation.y=Math.sin(_*.3)*.55),S.current&&(S.current.position.y=Math.sin(_*1.6)*.008);for(const{material:w,key:D,phase:C}of b.current.values()){const O=s[D],H=O.active?.72+.28*Math.sin(_*2.4+C):1;w.emissiveIntensity=fe(O)*H}u()});const z=(o,u,_)=>w=>{w?b.current.set(o,{material:w,key:u,phase:_}):b.current.delete(o)},B=.08+s.neocortex.charge*.35;function j(o,u,_){const w=n?.matchIds.has(o)??!1,C=n?.primaryId===o?d.core:d[u],O=n&&!w?.18:1;return l.jsxs("mesh",{position:_,children:[l.jsx("sphereGeometry",{args:[w?.026:.016,10,8]}),l.jsx("meshStandardMaterial",{color:C,emissive:C,emissiveIntensity:w?2:1.25,transparent:O<1,opacity:O,depthWrite:O===1})]},o)}return l.jsxs("group",{ref:U,children:[[-1,1].map(o=>l.jsxs("group",{position:[o*T.offsetX,T.centreY,0],scale:T.radii,children:[l.jsx("mesh",{geometry:x,castShadow:!0,children:l.jsx("meshStandardMaterial",{color:d.neocortex,emissive:d.neocortex,emissiveIntensity:B,roughness:.45,metalness:.05,transparent:!0,opacity:.24,depthWrite:!1,side:je})}),l.jsx("mesh",{geometry:x,children:l.jsx("meshBasicMaterial",{color:d.neocortex,wireframe:!0,transparent:!0,opacity:.1,depthWrite:!1})})]},o)),l.jsx("mesh",{position:de.position,scale:de.radii,geometry:x,children:l.jsx("meshStandardMaterial",{color:d.tissue,transparent:!0,opacity:.35,roughness:.6,depthWrite:!1})}),l.jsxs("mesh",{position:V.position,rotation:[.25,0,0],children:[l.jsx("cylinderGeometry",{args:[V.radiusTop,V.radiusBottom,V.height,20]}),l.jsx("meshStandardMaterial",{color:d.tissue,emissive:d.core,emissiveIntensity:.25,roughness:.5})]}),he.map((o,u)=>{const _=we[o],w=e?.selectedRegion===o,D=e?.selectedRegion!=null&&!w,C={"--region-hue":`var(${ve[o]})`,opacity:D?.4:1},O=l.jsxs(l.Fragment,{children:[t[o],s[o].count>0&&l.jsx("b",{className:q.count,children:s[o].count})]});return l.jsxs("group",{children:[_.parts.map((H,Y)=>l.jsxs("group",{children:[l.jsxs("mesh",{position:H.position,scale:H.radii,children:[l.jsx("sphereGeometry",{args:[1,24,16]}),l.jsx("meshStandardMaterial",{ref:z(`${o}:${Y}`,o,u*.9+Y*.4),color:d[o],emissive:d[o],emissiveIntensity:fe(s[o]),roughness:.35,transparent:D,opacity:D?.4:1})]}),o!=="thalamus"&&l.jsx(Ve,{points:[H.position,Fe],color:d[o],lineWidth:1,transparent:!0,opacity:.3+s[o].charge*.4})]},Y)),l.jsx(He,{position:_.label,center:!0,...e?{}:{distanceFactor:7},zIndexRange:[5,0],children:e?l.jsx("button",{type:"button",className:`${q.label} ${q.control}`,style:C,"aria-pressed":w,onClick:()=>e.onSelectRegion(o),children:O}):l.jsx("span",{className:q.label,"aria-hidden":"true",style:C,children:O})})]},o)}),l.jsx("group",{children:c.map((o,u)=>j(o.id,"neocortex",qe(u,c.length)))}),l.jsx("group",{ref:S,children:a.map((o,u)=>j(o.id,"hippocampus",Ye(u)))})]})}function ct(){const r=Ee("evermindBrain");return p.useMemo(()=>({neocortex:r("neocortex"),hippocampus:r("hippocampus"),personality:r("personality"),amygdala:r("amygdala"),hypothalamus:r("hypothalamus"),thalamus:r("thalamus"),basalGanglia:r("basalGanglia")}),[r])}export{at as E,rt as c,ct as u};
