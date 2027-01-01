import config from './vitest.config'
import {execFileSync} from 'node:child_process'
const files = new Set(['brain/localFirst.ts','browserRuntime/factory.ts','browserRuntime/runner.ts','browserRuntime/workerRun.ts','browserRuntime/transport.ts','canvasBrainRequest.ts'])
export default {...config, plugins:[{name:'prior-world',enforce:'pre',load(id:string){
 const file=id.split('/frontend/src/lib/')[1]
 if (!files.has(file)) return null
 console.log('BASELINE',file)
 return execFileSync('git',['show','d47201de995ec5a15156b0dfb1e6c98841f2724b:frontend/src/lib/'+file],{encoding:'utf8'})
}},...config.plugins]}
