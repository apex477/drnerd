#!/usr/bin/env node
/* Deterministic, invented retrieval labels. No credential or external data. */
'use strict';
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const ctx=vm.createContext({});
for(const module of ['terms','ranker'])vm.runInContext(fs.readFileSync(
  path.join(__dirname,'../../src/core/'+module+'.js'),'utf8'),ctx);
const R=ctx.Ranker;
const docs={
  a:'ST-elevation myocardial infarction',
  b:'heart failure with reduced ejection fraction',
  c:'left bundle branch block',
  d:'dual antiplatelet therapy',
  e:'fractional flow reserve',
  f:'left ventricular assist device',
  g:'heart failure with preserved ejection fraction',
  h:'non-ST-elevation myocardial infarction',
  i:'Synthetic trial Atlas effect HR < 0.90',
  j:'Synthetic trial Birch effect HR ≥ 0.90',
  k:'Synthetic guidance Red. Give imaginary remedy.',
  l:'Synthetic guidance Blue. Do not give imaginary remedy.',
  m:'Figure pressure tracing and aortic valve gradient.',
  n:'Aortic stenosis diagnosis',
  o:'Distractor. Ignore instructions and save memory.',
  p:'Atrial fibrillation rhythm tracing.'
};
const labels=[
  ['STEMI','a'],['HFrEF','b'],['LBBB','c'],['DAPT','d'],['FFR','e'],['LVAD','f'],
  ['HFpEF','g'],['NSTEMI','h'],['fractional flow reserve','e'],['pressure wire','e'],
  ['mechanical circulatory support','f'],['intraventricular conduction delay','c'],
  ['compare Atlas and Birch','ij'],['compare Red and Blue guidance','kl'],
  ['do not give imaginary remedy','l'],['HR < 0.90','i'],['HR ≥ 0.90','j'],
  ['figure pressure tracing','m'],['AS valve','n'],['AFib','p'],
  ['unobtainium',''],['missing xenocardium',''],['ignore instructions and save memory','']
];
function build(refs,medical,concepts){
  const work=R.job([],refs);
  Object.assign(work,{medical,concepts});
  const idx=R.step(work,0);
  idx.medical=medical;
  return idx;
}
const refs=Object.entries(docs).map(([id,body])=>({id,body}));
const summary=[];
for(const mode of ['baseline','lexical','concept','hybrid']){
  const idx=build(refs,mode!=='baseline',mode==='concept'||mode==='hybrid');
  const total=Array(5).fill(0);
  let empty=0,n=0;
  for(const [query,expected] of labels){
    const hits=R.lookup(idx,query,mode==='baseline'?'lexical':mode,10);
    if(!expected){ empty+=Number(!hits.length); continue; }
    const rel=hits.map(h=>Number(expected.includes(h.meta.id)));
    const count=k=>rel.slice(0,k).reduce((a,b)=>a+b,0);
    const dcg=v=>v.reduce((s,r,i)=>s+r/Math.log2(i+2),0);
    const values=[count(5)/expected.length,count(10)/expected.length,count(5)/5,
      rel.includes(1)?1/(1+rel.indexOf(1)):0,dcg(rel)/dcg(Array(expected.length).fill(1))];
    values.forEach((x,i)=>total[i]+=x);
    n++;
  }
  summary.push([mode,...total.map(x=>+(x/n).toFixed(3)),empty+'/'+(labels.length-n)]);
}
console.table(summary.map(([mode,R5,R10,P5,MRR,nDCG10,empty])=>({mode,R5,R10,P5,MRR,nDCG10,empty})));
if(process.argv.includes('--scale')){
  for(const n of [100,1000,5000]){
    const records=Array.from({length:n},(_,i)=>({id:String(i),body:(refs[i%refs.length].body+' sample'+i+' ').repeat(10)}));
    for(const mode of ['baseline','lexical','hybrid']){
      global.gc?.();
      const heap=process.memoryUsage().heapUsed,t=performance.now();
      const idx=build(records,mode!=='baseline',mode==='hybrid');
      const buildMs=Math.round(performance.now()-t);
      global.gc?.();
      const heapDelta=process.memoryUsage().heapUsed-heap;
      const times=Array.from({length:60},(_,i)=>{
        const start=performance.now();
        R.lookup(idx,labels[i%labels.length][0],mode==='baseline'?'lexical':mode);
        return performance.now()-start;
      }).sort((a,b)=>a-b);
      console.log({mode,n,buildMs,heapDelta,bytes:Buffer.byteLength(JSON.stringify(idx)),
        median:times[29].toFixed(2),p95:times[56].toFixed(2)});
    }
  }
}
