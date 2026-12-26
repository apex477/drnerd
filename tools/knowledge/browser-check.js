'use strict';
// Accept only the public build's intermediate, synthetic HTML.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const assert=require('node:assert/strict');
const {launch}=require('../../tests/_engine');
const {booted}=require('../../tests/_render');

(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'synthetic-chapter-'));
  const browser=await launch();
  try{
    execFileSync('python',['-c','from check import fixture;from pathlib import Path;import sys;fixture(Path(sys.argv[1]))',dir],{cwd:__dirname});
    const page=await browser.newPage({viewport:{width:1024,height:768},hasTouch:true});
    page.setDefaultTimeout(18000);
    const errors=[];
    const vendor=path.resolve(__dirname,'../../build/public/dist/vendor');
    const asset=fs.readdirSync(vendor).find(n=>/^knowledge-[a-f0-9]+\.js$/.test(n));
    const worker=process.argv.includes('--worker');
    if(worker)assert(asset,'Build the public worker first');
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>route.request().url()==='http://localhost/'?
      route.fulfill({path:path.resolve(__dirname,'../../build/public/systole.html'),contentType:'text/html'}):
      route.request().url()==='http://localhost/'+asset?
        route.fulfill({path:path.join(vendor,asset),contentType:'text/javascript'}):route.abort());
    async function start(){
      await page.goto('http://localhost/');
      await booted(page);
      if(worker)await page.evaluate(name=>{
        delete window.Knowledge;
        window.KNOWLEDGE_SRC=name;
        window.indexedByWorker=false;
        window.Worker=class extends Worker{
          constructor(src){
            super(src);
            this.addEventListener('message',event=>{ if(event.data?.N)window.indexedByWorker=true; });
          }
        };
      },asset);
      await page.evaluate(()=>goRefs());
      await page.locator('#knowledgeShelf summary').first().click();
    }
    const k=n=>page.locator('[data-k="'+n+'"]');
    async function search(){
      await k('query').fill('LVAD');
      await k('find').click();
      await k('results').locator('summary').first().click();
      assert.match(await k('results').innerText(),/EF ≥ 40%/);
    }
    try{
      await start();
      await page.waitForFunction(()=>document.querySelector('[data-k=status]').textContent.startsWith('Import'));
      const folder=path.join(dir,'Exports');
      const file=path.join(folder,fs.readdirSync(folder)[0]);
      await k('load').setInputFiles(file);
      await k('sources').locator('option').waitFor({state:'attached'});
      if(worker)assert.equal(await page.evaluate(()=>window.indexedByWorker),true);
      const damaged=fs.readFileSync(file);
      const offset=damaged.indexOf('synthetic exclusion');
      assert(offset>0);
      damaged[offset]^=1;
      await k('load').setInputFiles({name:'damaged.systole.zip',mimeType:'application/zip',buffer:damaged});
      await page.waitForFunction(()=>document.querySelector('[data-k=status]').textContent.startsWith('Could not'));
      await search();
      assert.equal(await page.evaluate(()=>REF.some(r=>r.body.includes('synthetic exclusion'))),false);
      await start();
      await k('sources').locator('option').waitFor({state:'attached'});
      await k('hybrid').check();
      await search();
      page.on('dialog',dialog=>dialog.accept());
      await k('results').locator('button').click();
      await page.waitForFunction(()=>groundedContext('LVAD',null).hits.some(h=>h.title==='Training › Device'));
      await page.locator('#knowledgeShelf summary').first().click();
      await k('sources').locator('option').waitFor({state:'attached'});
      await k('remove').click();
      await k('sources').locator('option').waitFor({state:'detached'});
      assert.deepEqual(errors,[]);
      console.log('PASS private chapter import, search, reload, explicit copy, grounded retrieval and removal');
    }catch(err){
      console.error('Status',await k('status').allTextContents(),errors);
      throw err;
    }
  }finally{
    await browser.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
})().catch(err=>{console.error(err.message.slice(0,450));process.exitCode=1;});
