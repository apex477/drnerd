/* One in-memory decision for the current page. A bank can forbid sharing,
   never pre-authorize it. No keys, prompts or study data are stored here. */
(function(root){
'use strict';

function create(current,review){
  let grant=null, pending=null;
  const exchanges=new WeakMap();
  const categories={chat:'messages, chat history, questions, options, notes, memory and study progress',
    media:'figures',tools:'tool follow-ups',summary:'automatic session summaries'};
  function scope(){
    const {bank,provider,route,grounded}=current();
    if(!bank||(bank.aiPolicy!==undefined&&bank.aiPolicy!=='ask'))return null;
    if(provider!=='gemini'&&provider!=='claude')return null;
    if(route!=='hosted'&&!(provider==='gemini'&&route==='direct'))return null;
    return {bank,id:bank.id,provider,route,grounded};
  }
  function matches(s){
    return !!(s&&grant&&grant.bank===s.bank&&grant.id===s.id&&grant.provider===s.provider&&
      grant.route===s.route&&grant.grounded===s.grounded);
  }
  function revoke(){ grant=null; pending=null; }
  function request(send=()=>{}){
    const s=scope();
    if(matches(s)){ send(); return true; }
    revoke();
    if(!s)return false;
    const name=s.provider==='claude'?'Claude':'Gemini';
    const via=s.route==='direct'?'directly with your personal key':'through this site’s relay';
    const mode=s.grounded?'Grounded mode uses your notes. Earlier chats may include answers.':
      'Open mode can also send answer keys, commentary and related questions.';
    pending=s;
    return review('Share study data with '+name+' '+via+'?\n\n'+
      'This session can send '+categories.chat+', including '+categories.media+'. '+
      'This includes '+categories.tools+' and '+categories.summary+'. '+mode+'\n\n'+
      'Continue only if you have permission to share this material. Never share patient information. '+
      'Stop sharing in Settings → Apex or reload. Cancel to keep studying locally.',allowed=>{
      if(pending!==s)return;
      pending=null;
      if(!allowed)return;
      grant=s;
      if(!matches(scope())){ revoke(); return; }
      send();
    });
  }

  // Capture the approval before preparing media. Check that same approval
  // after asynchronous work and on every retry, even after re-approval.
  function guard(provider,route,wire,classes){
    if(!Array.isArray(classes)||!classes.length||!classes.every(k=>Object.prototype.hasOwnProperty.call(categories,k)))
      throw new Error('This type of data is not approved for sharing.');
    const approved=grant;
    function check(){
      if(!approved||approved!==grant||!matches(scope())||approved.provider!==provider||approved.route!==route)
        throw new Error('Apex sharing is off or has changed. Review the connection before sending again.');
    }
    check();
    if(wire){
      if(exchanges.has(wire)&&exchanges.get(wire)!==approved)
        throw new Error('Sharing changed during this reply. Please ask again.');
      exchanges.set(wire,approved);
    }
    return check;
  }
  return {request,guard,revoke};
}
root.ApexSharing={create};
})(typeof window!=='undefined'?window:this);
