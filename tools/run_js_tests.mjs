import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const commands=[
 ['--test','tests/minimal_recorder.test.mjs','tests/minimal_analysis.test.mjs','tests/themes.test.mjs','tests/analysis_insights.test.mjs'],
 ['tests/history_response.mjs']
];
for(const args of commands){
 const result=spawnSync(process.execPath,args,{cwd:root,stdio:'inherit'});
 if(result.error)throw result.error;
 if(result.status!==0)process.exit(result.status??1);
}
