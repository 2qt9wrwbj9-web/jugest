import '../../../machine-names.js';
import '../../../judgement-model.js';
import {runExistingJugglerJudgementBatch} from '../analysis/runtime-adapter.mjs';

export const JUGGLER_MACHINE_KEYS=Object.freeze(['my','my6','im','go','fk','hp','gg','mr','um']);
export const HANA_MACHINE_KEYS=Object.freeze(['houou','king','dragon','star','newkingv']);
export const JUDGE_MACHINE_KEYS=Object.freeze([...JUGGLER_MACHINE_KEYS,...HANA_MACHINE_KEYS]);

const MACHINE_NAMES=Object.freeze(Object.fromEntries(JUDGE_MACHINE_KEYS.map(key=>[key,globalThis.JugestMachineNames.full(key)])));

export function jugglerMachineName(key){return MACHINE_NAMES[key]??null}

const {posteriorSummary}=globalThis.JUGESTJudgement;

function decorate(input,judged){
  if(!judged)return null;
  const machine=String(input?.machine??'').trim(),games=+input?.games||0;
  const bb=Math.max(0,+input?.bb||0),rb=Math.max(0,+input?.rb||0);
  const hasDiff=input?.diff!==null&&input?.diff!==undefined&&input?.diff!==''&&Number.isFinite(+input.diff);
  const q=Array.from(judged.q,Number);
  return {
    machine,machineName:jugglerMachineName(machine),games,bb,rb,diff:hasDiff?+input.diff:null,q,method:judged.method,
    ...posteriorSummary(q),
    estimatedGrape:judged.estimatedGrape,estimatedGrapeCount:judged.estimatedGrapeCount,
    grapeCountLo:judged.grapeCountLo,grapeCountHi:judged.grapeCountHi,reverseWarn:!!judged.reverseWarn,
    // For Hanahana the estimatedGrape fields hold the bell. New King V has five settings; its fifth value is setting V.
    ...(HANA_MACHINE_KEYS.includes(machine)?{smallRole:'bell'}:{}),...(machine==='newkingv'?{topSetting:'V',p6:q[4]}:{})
  };
}

export async function judgeJugglerExternalBatch({rootDir,machines}={}){
  if(!Array.isArray(machines))throw new TypeError('machines must be an array');
  const judged=await runExistingJugglerJudgementBatch({rootDir,machines});
  return machines.map((input,index)=>decorate(input,judged[index]));
}

export async function judgeJugglerExternal(input={},options={}){
  const [result]=await judgeJugglerExternalBatch({rootDir:options.rootDir,machines:[input]});
  return result??null;
}

export const __test={MACHINE_NAMES,posteriorSummary};