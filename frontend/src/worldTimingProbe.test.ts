// @vitest-environment node
// @ts-nocheck
import {it} from 'vitest'
import {defineBenchSuite,benchSuiteEnv} from '@builderforce/pipeline-bench/suite-runner'
import {canvasBenchDriver as world} from './components/creation-canvas/bench/benchDriver'
import {canvasBenchDriver as priorWorld} from './components/creation-canvas/bench/benchDriver.prior-world'
import {browserWorkerBenchDriver as worker} from './lib/browserRuntime/benchDriver'
import {browserWorkerBenchDriver as priorWorker} from './lib/browserRuntime/benchDriver.prior-world'
const env=benchSuiteEnv()
function cases(host,driver,side){
 const rows=[]
 defineBenchSuite(host,()=>driver,{describe:{runIf:()=>(_,fn)=>fn()},it:(name,fn)=>rows.push({name,fn})},{...env,out:env.out+'/'+side})
 return rows
}
for(const [host,old,current] of [['canvas',priorWorld,world],['browser-worker',priorWorker,worker]]){
 const before=cases(host,old,'before'), after=cases(host,current,'after')
 before.forEach(({name,fn},i)=>it(host+' '+name,async()=>{
  const pair=[fn,after[i].fn]
  if(i%2) pair.reverse()
  for(const run of pair)await run()
 },60000))
}
