/* Reviewed chapter packages. Opening the shelf reads just the catalogue.
   No network or provider capability. A deliberate copy makes a study note. */
(function(root){
'use strict';
const MAX=16*1024*1024;
const line=s=>typeof s==='string'&&s.length<500&&!/[\r\n]/.test(s);
const decode=bytes=>new TextDecoder('utf-8',{fatal:true}).decode(bytes);
async function sha(bytes){
  const hash=await root.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
function check(ok){ if(!ok)throw Error('Invalid chapter'); }
async function build(docs){
  const work=root.Ranker.job([],docs);
  work.medical=true; work.concepts=true;
  let index;
  while(!(index=root.Ranker.step(work,performance.now()+7,()=>performance.now())))
    await new Promise(resolve=>setTimeout(resolve,0));
  index.medical=true;
  return index;
}
if(typeof window==='undefined'&&typeof WorkerGlobalScope!=='undefined'){
  root.onmessage=async event=>{
    try{root.postMessage(await build(event.data));}
    catch(_){root.postMessage(null);}
  };
  return;
}
async function prepare(docs){
  if(root.KNOWLEDGE_SRC&&root.Worker){
    let worker, timer;
    try{
      worker=new Worker(root.KNOWLEDGE_SRC);
      const index=await new Promise(resolve=>{
        timer=setTimeout(()=>resolve(null),30000);
        worker.onerror=()=>resolve(null);
        worker.onmessage=e=>resolve(e.data);
        worker.postMessage(docs);
      });
      if(index)return index;
    }catch(_){ /* Single-file and restricted browsers use short slices. */ }
    finally{ clearTimeout(timer); if(worker)worker.terminate(); }
  }
  return build(docs);
}

async function unpack(file){
  check(file.size<=MAX+1048576);
  const {files,skipped}=await root.ZipRead.read(await root.RefImporter.bytes(file),{maxTotal:MAX+64,maxEntries:512});
  const entries=new Map(files.map(f=>[f.name,f.bytes]));
  check(!skipped.length&&files.length===entries.size);
  const bytes=entries.get('knowledge.v1'), revision=await sha(bytes);
  check(revision===decode(entries.get('review.sha256')));
  const {schemaVersion,sourceId:id,sourceVersion,metadata:m,records}=JSON.parse(decode(bytes));
  check(schemaVersion===1&&/^[a-f0-9]{20}$/.test(id)&&/^[a-f0-9]{64}$/.test(sourceVersion));
  check(['textbook','trial','guideline','review','note'].includes(m.sourceType)&&line(m.title)&&m.title.trim());
  check(line(m.edition)&&Array.isArray(m.keywords)&&m.keywords.every(line)&&
    (m.publicationYear===null||Number.isInteger(m.publicationYear)));
  check(typeof m.allowProvider==='boolean');
  check(Array.isArray(records)&&records.length&&records.length<=5000);
  const figures=new Map(), ids=new Set(), docs=[];
  for(const r of records){
    check(r.reviewStatus==='reviewed'&&line(r.id)&&r.id.startsWith(id+':')&&!ids.has(r.id));
    ids.add(r.id);
    check(typeof r.body==='string'&&r.body.trim()&&r.body.length<=50000&&!/refimg:\/\//i.test(r.body));
    check(r.contentHash===await sha(new TextEncoder().encode(r.body)));
    check(Array.isArray(r.section)&&r.section.every(line));
    check(r.pdfPage===null||Number.isSafeInteger(r.pdfPage)&&r.pdfPage>0);
    check(r.printedPage===null||r.printedVerified===true&&(
      Number.isSafeInteger(r.printedPage)&&r.printedPage>0||line(r.printedPage)&&/^[ivxlcdm]+$/i.test(r.printedPage)));
    check(Array.isArray(r.figures)&&Array.isArray(r.tables));
    for(const table of r.tables){
      check(Array.isArray(table)&&table.length&&table.every(row=>Array.isArray(row)&&
        row.length===table[0].length&&row.every(cell=>typeof cell==='string')));
    }
    for(const f of r.figures){
      check(line(f.caption)&&/^[\w.-]+\.png$/.test(f.file));
      const image=entries.get(f.file);
      check(image&&image.length>24&&new DataView(image.buffer,image.byteOffset).getUint32(0)===0x89504e47&&
        await sha(image)===f.sha256);
      figures.set(f.file,image);
    }
    const title=r.section.join(' › ')||m.title;
    check(Array.isArray(r.adjacent)&&r.adjacent.length<=2&&r.adjacent.every(line));
    docs.push({id:r.id,title,tags:[...m.keywords,m.topic,m.subtopic,m.abbreviations].join(' '),body:[r.body,...r.figures.map(f=>f.caption),
      ...r.tables.map(t=>JSON.stringify(t))].join(' ')});
  }
  const index=await prepare(docs);
  return {catalog:{id,revision,sourceVersion,m,count:records.length},index,records,figures};
}

function open(){
  const profile=root.BankSession?.profile;
  if(profile?.temporary)throw Error('Temporary session');
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open((profile?.scope||'')+'systole.knowledge',1);
    req.onupgradeneeded=()=>['catalog','index','records','figures'].forEach(n=>req.result.createObjectStore(n));
    req.onerror=req.onblocked=()=>reject(Error('Storage unavailable'));
    req.onsuccess=()=>{ req.result.onversionchange=()=>req.result.close(); resolve(req.result); };
  });
}
function read(db,store,key){
  return new Promise((resolve,reject)=>{
    const s=db.transaction(store).objectStore(store);
    const r=key===undefined?s.getAll():s.get(key);
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error);
  });
}
/* Delete and replace in one transaction. A quota failure keeps the old shelf. */
function replace(db,id,chapter){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['catalog','index','records','figures'],'readwrite');
    tx.oncomplete=resolve;
    tx.onabort=()=>reject(tx.error);
    try{
      for(const name of ['catalog','index'])tx.objectStore(name).delete(id);
      for(const name of ['records','figures'])tx.objectStore(name).delete(IDBKeyRange.bound([id],[id,[]]));
      if(!chapter)return;
      tx.objectStore('catalog').put(chapter.catalog,id);
      tx.objectStore('index').put(chapter.index,id);
      chapter.records.forEach(r=>tx.objectStore('records').put(r,[id,r.id]));
      chapter.figures.forEach((bytes,key)=>tx.objectStore('figures').put(bytes,[id,key]));
    }catch(e){ tx.abort(); reject(e); }
  });
}

function locator(c,r){
  const m=c.m;
  return [m.title,m.edition,m.publicationYear,m.chapter,r.section.join(' › '),
    r.pdfPage&&'PDF '+r.pdfPage,r.printedPage&&'Printed '+r.printedPage,
    r.id,c.revision].filter(Boolean).join(' · ');
}
function mount(el,env){
  if(!el||el.ontoggle)return;
  const by=name=>el.querySelector('[data-k="'+name+'"]');
  const status=by('status'), sources=by('sources'), results=by('results');
  let connection, busy=false;
  const task=fn=>async()=>{
    if(busy||env.screen()!=='refs')return;
    busy=true;
    status.textContent='Working…';
    try{
      connection=connection||await open();
      status.textContent=await fn(connection)||'';
    }catch(err){
      status.textContent=err?.name==='QuotaExceededError'?'Storage full. Previous chapter retained.':
        'Could not complete this action. Check package, storage and review status.';
    }finally{ busy=false; }
  };
  async function refresh(db,id){
    const items=await read(db,'catalog');
    sources.textContent=''; results.textContent='';
    for(const c of items)sources.add(new Option(c.m.title+' · '+c.count,c.id));
    if(id)sources.value=id;
    return items.length?'Choose a chapter and search locally.':'Import a reviewed chapter to start.';
  }
  el.ontoggle=task(async db=>{ if(el.open)return refresh(db); db.close(); connection=null; });
  if(el.open)el.ontoggle();
  by('load').onchange=task(async db=>{
    const input=by('load'), file=input.files[0]; input.value='';
    if(!file)return;
    const chapter=await unpack(file), c=chapter.catalog;
    const items=await read(db,'catalog');
    if(items.some(x=>x.revision===c.revision))return 'Already imported.';
    if(items.some(x=>x.id===c.id)&&!root.confirm('Replace this chapter? Existing copied notes stay independent.'))return 'Cancelled.';
    await replace(db,c.id,chapter);
    return refresh(db,c.id);
  });
  by('remove').onclick=task(async db=>{
    if(!sources.value||!root.confirm('Remove this chapter and its index? Previously copied notes remain in References.'))return 'Cancelled.';
    await replace(db,sources.value,null);
    return refresh(db);
  });
  sources.onchange=()=>{ results.textContent=''; };
  by('find').onclick=task(async db=>{
    const id=sources.value, q=by('query').value.trim();
    results.textContent='';
    if(!id||!q)return 'Select a chapter and enter a query.';
    const c=await read(db,'catalog',id), index=await read(db,'index',id);
    const hits=root.Ranker.lookup(index,q,by('hybrid').checked?'hybrid':'lexical');
    const seen=new Set();
    for(const h of hits){
      const r=await read(db,'records',[id,h.meta.id]);
      if(!r||seen.has(r.contentHash))continue;
      seen.add(r.contentHash);
      const row=document.createElement('details');
      function append(tag,text){
        const node=document.createElement(tag);
        node.textContent=text; row.appendChild(node); return node;
      }
      append('summary',h.meta.title+' · '+r.body.slice(0,85));
      const label=locator(c,r);
      row.style.overflowX='auto';
      append('small',label);
      append('p',r.body).style.whiteSpace='pre-wrap';
      if(r.adjacent.length){
        const more=append('button','Read surrounding passages');
        more.className='chip'; more.type='button';
        const context=append('div','');
        more.onclick=task(async db=>{
          check((await read(db,'catalog',id))?.revision===c.revision);
          context.textContent='';
          for(const key of r.adjacent){
            const part=await read(db,'records',[id,key]);
            check(part);
            const p=document.createElement('p');
            p.textContent=locator(c,part)+' — '+part.body;
            context.appendChild(p);
          }
          more.remove();
          return 'Surrounding passages stay local.';
        });
      }
      for(const table of r.tables){
        const grid=append('table','');
        for(const cells of table){
          const tr=grid.insertRow();
          for(const cell of cells)tr.insertCell().textContent=cell;
        }
      }
      const chosen=[];
      for(const f of r.figures){
        const box=append('label',f.caption);
        const tick=document.createElement('input'); tick.type='checkbox'; box.prepend(tick);
        const img=append('img',''); img.alt=f.caption; img.style.maxWidth='100%';
        tick.onchange=task(async db=>{
          if(!tick.checked){ img.removeAttribute('src'); return; }
          const bytes=await read(db,'figures',[id,f.file]);
          check(await sha(bytes)===f.sha256);
          const url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));
          img.onload=img.onerror=()=>URL.revokeObjectURL(url);
          img.src=url;
        });
        chosen.push({f,tick});
      }
      if(c.m.allowProvider===true&&env.allowed()){
        const copy=append('button','Copy reviewed passage to Apex references');
        copy.className='chip'; copy.type='button';
        copy.onclick=task(async db=>{
          if(!env.allowed()||!root.confirm('This creates a separate note available to Apex with selected figures. Confirm rights, review, and absence of patient identifiers.'))return 'Cancelled.';
          check((await read(db,'catalog',id))?.revision===c.revision);
          let body=r.body;
          for(const table of r.tables)body+='\n\n'+table.map(cells=>cells.join(' | ')).join('\n');
          check(!/refimg:\/\//i.test(body));
          for(const {f,tick} of chosen){
            if(!tick.checked)continue;
            const bytes=await read(db,'figures',[id,f.file]);
            check(await sha(bytes)===f.sha256);
            const key=root.RefAssets.add(bytes,f.file);
            check(key);
            body+='\n\n!['+f.caption.replace(/[\[\]]/g,'')+'](refimg://'+key+')';
          }
          if(chosen.some(item=>item.tick.checked))check(await root.RefAssets.flush());
          check(env.screen()==='refs'&&env.allowed()&&el.isConnected);
          if(env.notes().some(n=>n.source===label&&n.body===body))return 'Already copied.';
          env.copy(h.meta.title,body,c.m.keywords.join(' '),label);
          env.render();
          return 'Copied.';
        });
      }
      if(sources.value===id)results.appendChild(row);
    }
    return seen.size?'Review the passage and adjacent qualifications before copying.':'No matching passages.';
  });
}
root.Knowledge={mount,unpack,replace,open,read};
})(typeof window!=='undefined'?window:this);
