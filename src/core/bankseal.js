/* Local compatibility evidence, not authentication. Keep the original samples
   across revisions so a chain of small edits cannot replace the entire bank.
   Never use the file-derived name, or the item ids alone, as proof. */
(function(root){
'use strict';
const KEY='systole.bankProfiles';
const scoped=/^accsap12\.(v2|ink|notes|chat|log|mock|mocklast|dailyq|restorePending|store\.fellback(?:\.whole)?)$/;
const clean=s=>String(s==null?'':s).trim().replace(/\s+/g,' ');
function fingerprint(q){
  const text=JSON.stringify([clean(q.s),(q.o||[]).map(o=>clean(typeof o==='string'?o:o.t)),q.ci]);
  let a=2166136261,b=5381;
  for(let i=0;i<text.length;i++){
    a=Math.imul(a^text.charCodeAt(i),16777619);
    b=Math.imul(b,33)^text.charCodeAt(i);
  }
  return (a>>>0).toString(36)+'-'+(b>>>0).toString(36);
}
function make(bank,questions){
  const sorted=questions.slice().sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  const samples=[],n=Math.min(32,sorted.length);
  for(let i=0;i<n;i++){
    const q=sorted[Math.floor(i*sorted.length/n)];
    samples.push([q.id,fingerprint(q)]);
  }
  return {id:bank&&bank.id||'',count:sorted.length,samples};
}
function compare(a,b){
  if(!a||!b||!Array.isArray(a.samples)||!a.samples.length||!Array.isArray(b.samples))return 'unknown';
  const same=a.samples.filter((x,i)=>Array.isArray(x)&&b.samples[i]&&x[0]===b.samples[i][0]&&x[1]===b.samples[i][1]).length;
  if(a.count!==b.count||a.samples.length!==b.samples.length)return 'mismatch';
  return same===a.samples.length||(a.id&&a.id===b.id&&same>=a.samples.length*0.9)?'match':'mismatch';
}
function read(){
  const data=JSON.parse(root.localStorage.getItem(KEY)||'{"profiles":[]}');
  if(!Array.isArray(data.profiles)||data.profiles.some(p=>!p||typeof p.scope!=='string'||!p.seal))
    throw new Error('Unreadable bank profiles');
  return data;
}
function legacy(){
  return ['v2','ink','notes','chat','log','mock','mocklast','dailyq','restorePending']
    .some(k=>root.localStorage.getItem('accsap12.'+k)!=null);
}
function plan(seal){
  const before=root.localStorage.getItem(KEY);
  const data=read(),list=data.profiles;
  const active=list.find(p=>p.scope===data.active);
  let p=active&&compare(active.seal,seal)==='match'?active:list.find(x=>compare(x.seal,seal)==='match');
  if(p&&p!==active&&!root.confirm('Return to the saved study records for this bank? Your current records will stay separate.'))return null;
  if(!p){
    const unknown=!list.length&&legacy();
    let scope='',adopted=false;
    const orphan=list.find(x=>x.legacy);
    if(orphan&&root.confirm('Adopt the unverified legacy records set aside on this device? Only do this for the original bank.')){
      scope=orphan.scope;
      adopted=true;
      list.splice(list.indexOf(orphan),1);
    }else if(list.length||unknown){
      const warning=unknown?'Saved records have no bank identity.':'The saved records belong to a different bank.';
      if(root.confirm(warning+' Start fresh and keep previous records separate?')){
        scope='bank.'+Array.from(root.crypto.getRandomValues(new Uint32Array(4))).join('-')+'.';
        if(unknown)list.push({scope:'',seal:{},legacy:true});
      }else{
        if(!root.confirm('Only if you know this is the same bank, adopt the previous progress, notes and chats? This is unverified. Cancel to stop.'))return null;
        scope=active?active.scope:'';
        adopted=true;
        if(active)list.splice(list.indexOf(active),1);
      }
    }
    p={scope,seal,adopted};
    list.push(p);
  }
  data.active=p.scope;
  return {data,p,before};
}
function commit(choice){
  const raw=JSON.stringify(choice.data);
  const current=root.localStorage.getItem(KEY);
  if(current===raw)return;
  if(current!==choice.before)throw new Error('Bank selection changed in another window. Reload to retry.');
  root.localStorage.setItem(KEY,raw);
}
function start(bank,questions){
  const seal=make(bank,questions);
  let choice;
  try{
    choice=plan(seal);
    if(choice)commit(choice);
  }catch(_){
    // A denied storage API must not bind an unrelated persistent database.
    choice={p:{scope:'temporary.',temporary:true}};
  }
  if(!choice){
    root.document.body.textContent='Opening cancelled. Your records are unchanged. Reopen the original bank or reload to choose again.';
    throw new Error('Bank selection cancelled');
  }
  const p=choice.p;
  const key=k=>scoped.test(k)?p.scope+k:k;
  function device(k){
    if(p.temporary&&scoped.test(k))throw new Error('Bank storage unavailable');
    return root.localStorage;
  }
  const storage={
    getItem:k=>device(k).getItem(key(k)),
    setItem:(k,v)=>device(k).setItem(key(k),v),
    removeItem:k=>device(k).removeItem(key(k))
  };
  return {seal,profile:p,key,storage};
}
root.BankSeal={make,compare,start,plan,commit};
})(typeof window!=='undefined'?window:this);
