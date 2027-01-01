import config from '../frontend/vitest.config'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
export default {...config,test:{...config.test,setupFiles:[],environment:"node"}, plugins:[{name:'paired-world',enforce:'pre',resolveId(id:string, importer:string){
 if(!id.endsWith('.prior-world'))return null
 const suffix=id.replaceAll(String.fromCharCode(92),'/').split('/').pop()
 const dir=suffix.startsWith('benchDriver')?(id.includes('creation-canvas')?'components/creation-canvas/bench/':'lib/browserRuntime/'): /^(workerRun|runner)/.test(suffix)?'lib/browserRuntime/':'lib/'
 return process.cwd().replaceAll(String.fromCharCode(92),'/')+'/src/'+dir+suffix+'.ts'
},load(id:string){
 if(id.endsWith('/src/lib/browserRuntime/bench.suite.test.ts'))return "// @vitest-environment node\n// @ts-nocheck\nimport {it} from 'vitest'\nimport {defineBenchSuite,benchSuiteEnv} from '@builderforce/pipeline-bench/suite-runner'\nimport {canvasBenchDriver as world} from '@/components/creation-canvas/bench/benchDriver'\nimport {canvasBenchDriver as priorWorld} from '@/components/creation-canvas/bench/benchDriver.prior-world'\nimport {browserWorkerBenchDriver as worker} from '@/lib/browserRuntime/benchDriver'\nimport {browserWorkerBenchDriver as priorWorker} from '@/lib/browserRuntime/benchDriver.prior-world'\nconst env=benchSuiteEnv()\nfunction cases(host,driver,side){\n const rows=[]\n defineBenchSuite(host,()=>driver,{describe:{runIf:()=>(_,fn)=>fn()},it:(name,fn)=>rows.push({name,fn})},{...env,out:env.out+'/'+side})\n return rows\n}\nfor(const [host,old,current] of [['canvas',priorWorld,world],['browser-worker',priorWorker,worker]]){\n const before=cases(host,old,'before'), after=cases(host,current,'after')\n before.forEach(({name,fn},i)=>it(host+' '+name,async()=>{\n  const pair=[fn,after[i].fn]\n  if(i%2) pair.reverse()\n  for(const run of pair)await run()\n },60000))\n}"
 if(!id.endsWith('.prior-world.ts'))return null
 const file=id.replace('.prior-world.ts','.ts')
 const src=file.split('/frontend/').pop()
 if(src.endsWith('/benchDriver.ts')||src.endsWith('/creationCanvasAi.ts'))
   return readFileSync(file,'utf8').replace(/(creationCanvasAi|canvasBrainRequest|\.\/runner)'/g,"$1.prior-world'")
 return execFileSync('git',['show','130d614a3fb96d8b9af56e9ca441a87401b563b3:frontend/'+src],{encoding:'utf8'}).replace("'./workerRun'","'./workerRun.prior-world'")
}},...config.plugins]}
