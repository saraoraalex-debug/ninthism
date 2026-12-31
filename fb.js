/*FIREBASE*/(function(){
  var CFG={apiKey:"AIzaSyACf1JVSx-aU9lC80SfzLzwEF8Q8ESeZJ8",authDomain:"ninthism-777.firebaseapp.com",projectId:"ninthism-777",storageBucket:"ninthism-777.firebasestorage.app",messagingSenderId:"95667408401",appId:"1:95667408401:web:450d5a0c8201d0802a2bb0",measurementId:"G-G7GGN8FDCV"};
  var auth=null, db=null, user=null, ready=false, err='', pushing=false, timer=null, lastSync=0, busy=false;
  var LKEY='ninthism.updatedAt';
  function $(s){ return document.querySelector(s); }
  function el(id){ return document.getElementById(id); }
  function localStamp(){ try{ return +(localStorage.getItem(LKEY)||0); }catch(e){ return 0; } }
  function setLocalStamp(t){ try{ localStorage.setItem(LKEY,t); }catch(e){} }
  function strip(o){
    try{
      var c=JSON.parse(JSON.stringify(o));
      (function walk(x){
        if(!x||typeof x!=='object') return;
        Object.keys(x).forEach(function(k){
          var v=x[k];
          if(typeof v==='string'){ if(v.length>4000) x[k]=''; }
          else if(v&&typeof v==='object') walk(v);
        });
      })(c);
      return c;
    }catch(e){ return null; }
  }
  function appState(){
    try{ if(window.S && typeof window.S==='object') return window.S; }catch(e){}
    try{ var s=(0,eval)('S'); if(s && typeof s==='object') return s; }catch(e){}
    try{ var raw=localStorage.getItem('ninthism.v1'); if(raw) return JSON.parse(raw); }catch(e){}
    return null;
  }
  function appSave(){
    try{ var f=(0,eval)('save'); if(typeof f==='function') return f; }catch(e){}
    try{ if(typeof window.save==='function') return window.save; }catch(e){}
    return null;
  }
  var lastRaw=null;
  function rawNow(){ try{ return localStorage.getItem('ninthism.v1')||''; }catch(e){ return ''; } }
  function watchLocal(){
    var r=rawNow();
    if(lastRaw===null){ lastRaw=r; return; }
    if(r!==lastRaw){ lastRaw=r; if(user) schedulePush(); }
  }
  function docRef(){ return db.collection('users').doc(user.uid); }
  function push(){
    if(!user||!db||pushing) return;
    var payload=strip(appState());
    if(!payload){ err='could not read your data'; paintCard(); return; }
    pushing=true;
    var now=Date.now();
    docRef().set({state:JSON.stringify(payload),updatedAt:now,app:'ninthism',v:1}).then(function(){
      pushing=false; lastSync=now; setLocalStamp(now); lastRaw=rawNow(); paintCard();
    }).catch(function(e){
      pushing=false; err=String(e&&e.code||e&&e.message||e); paintCard();
    });
  }
  function schedulePush(){
    if(!user) return;
    if(timer) clearTimeout(timer);
    timer=setTimeout(push,2500);
  }
  function pullThenMaybePush(){
    if(!user||!db) return;
    busy=true; paintCard();
    docRef().get().then(function(snap){
      var remote=snap&&snap.exists?snap.data():null;
      var localAt=localStamp();
      if(remote&&remote.state&&(+remote.updatedAt||0)>localAt){
        try{
          var data=JSON.parse(remote.state);
          var st=appState();
          if(st){ Object.keys(data).forEach(function(k){ try{ st[k]=data[k]; }catch(e){} }); try{ localStorage.setItem('ninthism.v1',JSON.stringify(st)); }catch(e){} }
          else { try{ localStorage.setItem('ninthism.v1',JSON.stringify(data)); }catch(e){} }
          setLocalStamp(+remote.updatedAt||Date.now()); lastRaw=rawNow();
          lastSync=Date.now();
          try{ render(); }catch(e){}
        }catch(e){ err='could not read the copy on the server'; }
      } else {
        push();
      }
      busy=false; paintCard();
    }).catch(function(e){
      busy=false; err=String(e&&e.code||e&&e.message||e); paintCard();
    });
  }
  function onUser(u){
    user=u||null;
    if(user){ pullThenMaybePush(); }
    else { paintCard(); }
    paintCard();
  }
  function hookSave(){
    try{
      var orig=appSave();
      if(typeof orig!=='function'||orig.__fbHooked) return;
      var wrapped=function(){ var r=orig.apply(null,arguments); try{ setLocalStamp(Date.now()); }catch(e){} schedulePush(); return r; };
      wrapped.__fbHooked=true;
      window.__fbWrapped=wrapped;
      try{ window.save=wrapped; }catch(e){}
      try{ (0,eval)('save = window.__fbWrapped'); }catch(e){}
    }catch(e){}
  }
  function load(src){
    return new Promise(function(res,rej){
      var s=document.createElement('script'); s.src=src; s.async=true;
      s.onload=function(){res()}; s.onerror=function(){rej(new Error('load failed'))};
      document.head.appendChild(s);
    });
  }
  function boot(){
    Promise.all([
      load('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js'),
      load('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js'),
      load('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js')
    ]).then(function(){
      try{
        firebase.initializeApp(CFG);
        auth=firebase.auth(); db=firebase.firestore();
        ready=true;
        try{ db.enablePersistence({synchronizeTabs:true}).catch(function(){}); }catch(e){}
        hookSave();
        auth.onAuthStateChanged(function(u){ onUser(u); });
        setInterval(watchLocal,15000);
      }catch(e){ err=String(e&&e.message||e); }
      paintCard();
    }).catch(function(e){ err='could not reach the account service'; paintCard(); });
  }
  function cardHtml(){
    var box;
    if(!ready){ box='<div class="tiny muted">Connecting…</div>'; }
    else if(user){
      var when=lastSync? new Date(lastSync).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : '';
      box='<div style="font-size:15px">Signed in as <b>'+esc(user.email||'')+'</b></div>'
        +'<div class="tiny muted" style="margin-top:4px">'+(busy?'Syncing…':(when?('Last sync '+when):'Ready to sync'))+'</div>'
        +(err?'<div class="tiny" style="margin-top:6px;color:#a03">'+esc(err)+'</div>':'')
        +'<div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">'
        +'<button class="btn small" data-act="fbSync">Sync now</button>'
        +'<button class="btn small ghost" data-act="fbOut">Sign out</button></div>';
    } else {
      box='<div class="tiny muted">Sign in to keep this phone and your tablet in step. Everything still works without an account.</div>'
        +(err?'<div class="tiny" style="margin-top:6px;color:#a03">'+esc(err)+'</div>':'')
        +'<div style="margin-top:12px"><button class="btn small" data-act="fbSheet">Sign in or create an account</button></div>';
    }
    return '<div class="card" id="fbCard"><div class="caps">Account</div><div style="margin-top:8px">'+box+'</div></div>';
  }
  var painting=false, lastHtml='';
  function paintCard(){
    if(painting) return;
    try{
      var v=el('view'); if(!v) return;
      var cur=(typeof view!=='undefined')?view:'';
      if(cur!=='data') return;
      var html=cardHtml();
      if(html===lastHtml && el('fbCard')) return;
      painting=true;
      var old=el('fbCard'); if(old) old.remove();
      var w=document.createElement('div'); w.innerHTML=html;
      var node=w.firstElementChild;
      if(node) node.setAttribute('data-h',String(html.length));
      var first=v.querySelector('.card');
      if(first&&first.parentNode===v) v.insertBefore(node, first); else v.appendChild(node);
      lastHtml=html;
    }catch(e){}
    setTimeout(function(){ painting=false; },0);
  }
  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  window.openFbSheet=function(){
    if(!ready){ try{ toast('Still connecting'); }catch(e){} return; }
    openSheet('<h2>Your account</h2><p class="sub">The same data on your phone and your tablet. It stays yours.</p>'
      +'<input class="field" id="fbEmail" type="email" inputmode="email" autocomplete="email" placeholder="Email" autocapitalize="off" spellcheck="false" style="margin-top:6px">'
      +'<input class="field" id="fbPass" type="password" autocomplete="current-password" placeholder="Password" style="margin-top:10px">'
      +'<div id="fbMsg" class="tiny" style="margin-top:10px;min-height:16px"></div>'
      +'<button class="btn" data-act="fbIn" style="margin-top:6px">Sign in</button>'
      +'<button class="btn ghost" data-act="fbUp" style="margin-top:10px">Create an account</button>'
      +'<button class="btn ghost" data-act="fbGoogle" style="margin-top:10px">Continue with Google</button>'
      +'<button class="btn ghost" data-act="fbForgot" style="margin-top:10px">Forgot password</button>');
  };
  function msg(t){ var m=el('fbMsg'); if(m) m.textContent=t||''; }
  function creds(){ return { email:(el('fbEmail')&&el('fbEmail').value||'').trim(), pass:(el('fbPass')&&el('fbPass').value||'') }; }
  function fail(e){ msg(String(e&&e.code?e.code.replace('auth/','').replace(/-/g,' '):(e&&e.message||'something went wrong'))); }
  document.addEventListener('click',function(e){
    var b=e.target&&e.target.closest?e.target.closest('[data-act]'):null;
    if(!b) return;
    var a=b.dataset.act;
    if(a==='fbSheet'){ e.preventDefault(); e.stopPropagation(); openFbSheet(); return; }
    if(a==='fbOut'){ e.preventDefault(); e.stopPropagation(); if(auth) auth.signOut().then(function(){ err=''; try{toast('Signed out')}catch(_){} }); return; }
    if(a==='fbSync'){ e.preventDefault(); e.stopPropagation(); if(user){ err=''; push(); } return; }
    if(a==='fbIn'||a==='fbUp'){
      e.preventDefault(); e.stopPropagation();
      var c=creds();
      if(!c.email||!c.pass){ msg('Email and password, please'); return; }
      msg('Working…');
      var p=(a==='fbUp')? auth.createUserWithEmailAndPassword(c.email,c.pass) : auth.signInWithEmailAndPassword(c.email,c.pass);
      p.then(function(){ try{closeSheet();}catch(_){} }).catch(fail);
      return;
    }
    if(a==='fbGoogle'){
      e.preventDefault(); e.stopPropagation();
      msg('Opening Google…');
      auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()).then(function(){ try{closeSheet();}catch(_){} }).catch(fail);
      return;
    }
    if(a==='fbForgot'){
      e.preventDefault(); e.stopPropagation();
      var c2=creds();
      if(!c2.email){ msg('Write your email first, then tap again'); return; }
      msg('Sending…');
      auth.sendPasswordResetEmail(c2.email).then(function(){ msg('Sent. Check your inbox.'); }).catch(fail);
      return;
    }
  },true);
  document.addEventListener('DOMContentLoaded',function(){
    try{ var v=el('view'); if(v) new MutationObserver(function(){ setTimeout(paintCard,0); }).observe(v,{childList:true}); }catch(e){}
    hookSave(); paintCard();
  });
  setTimeout(function(){ hookSave(); paintCard(); },1200);
  setTimeout(boot,400);
})();
