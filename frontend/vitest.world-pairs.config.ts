import config from './vitest.config'
import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
export default {...config, plugins:[{name:'paired-world',enforce:'pre',load(id:string){
 if(!id.endsWith('.prior-world.ts'))return null
 const file=id.replace('.prior-world.ts','.ts')
 const src=file.split('/frontend/')[1]
 if(src.endsWith('/benchDriver.ts')||src.endsWith('/creationCanvasAi.ts'))
   return readFileSync(file,'utf8').replace(/(creationCanvasAi|canvasBrainRequest|\.\/runner)'/g,"$1.prior-world'")
 return execFileSync('git',['show','d47201de995ec5a15156b0dfb1e6c98841f2724b:frontend/'+src],{encoding:'utf8'}).replace("'./workerRun'","'./workerRun.prior-world'")
}},...config.plugins]}
