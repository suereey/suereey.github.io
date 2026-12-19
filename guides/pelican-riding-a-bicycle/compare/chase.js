// Each reviewed SVG gets its own opaque-origin frame. No network or shared DOM.
// A common clock drives the original RAF callbacks, CSS keyframes and SMIL timelines.
function projector() {
  let q = [], ms = 0, animations = [], svg, smil = false;
  const announce = type => parent.postMessage({pelican:type}, '*');
  addEventListener('error', () => announce('error'));
  window.requestAnimationFrame = fn => q.push(fn);
  Object.defineProperty(performance, 'now', {value:() => ms});
  function paint(at) {
    ms = at;
    const pending = q;
    q = [];
    pending.forEach(fn => fn(ms));
    if (smil) svg.setCurrentTime(ms / 1000);
    for (const animation of animations) animation.currentTime = ms;
  }
  addEventListener('DOMContentLoaded', () => {
    svg = document.querySelector('svg');
    smil = !!svg.querySelector('animate,animateTransform,animateMotion,set');
    if (smil) svg.pauseAnimations();
    animations = document.getAnimations().filter(a => a instanceof CSSAnimation);
    for (const animation of animations) animation.pause();
    paint(0);
    addEventListener('message', e => {
      if(e.source === parent && Number.isFinite(e.data) && e.data >= 0) paint(e.data);
    });
    announce('ready');
  });
}
function mountFilm(host, source, label) {
  const frame = document.createElement('iframe');
  frame.tabIndex = -1;
  frame.setAttribute('sandbox','allow-scripts');
  frame.setAttribute('aria-hidden','true');
  frame.title = label;
  const [, , width, height] = source.match(/viewBox\s*=\s*["']([^"']+)["']/i)[1].trim().split(/[\s,]+/).map(Number);
  const size = 'width:min(100vw,' + width/height*100 + 'vh)!important;height:min(100vh,' + height/width*100 + 'vw)!important';
  frame.srcdoc = '<!doctype html><meta charset="utf-8">' +
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; form-action \'none\'; base-uri \'none\'">' +
    '<style>html,body{margin:0;height:100%;overflow:hidden}body{display:grid;place-items:center}body>svg{display:block;overflow:hidden;' + size + '}</style>' +
    '<script>(' + projector.toString() + ')()<\/script>' + source;
  host.prepend(frame);
  return frame;
}

(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const all = s => Array.from(document.querySelectorAll(s));
  const zh = document.documentElement.lang.startsWith('zh');
  const t = (a,b) => zh ? a : b;
  const art = $('#embedded');
  const sources = art ? JSON.parse(art.textContent) : null;
  const gallery=$('#gallery'), modal=$('#cinema');
  const films=all('.film'), frames=new Map();

  const arranged=films.slice();
  let picked=null, mode='ordered', ready=false, expanded=null;
  let elapsed=0, last=0, scheduled=0, speed=1;
  let running=!matchMedia('(prefers-reduced-motion: reduce)').matches;
  const icon=key=>'<svg class="icon" aria-hidden="true"><use href="#i-'+key+'"></use></svg>';
  const displayName=f=>mode==='blind'?t('作品 ','Film ')+f.dataset.letter:f.dataset.name;

  function labels(){
    const blind=mode==='blind';
    for(const f of films){
      const chosen=f===picked;
      f.classList.toggle('chosen',chosen);
      const name=displayName(f);
      f.querySelector('h2').textContent=mode==='reveal'?f.dataset.letter+' · '+name:name;
      f.querySelector('.zoom-target').setAttribute('aria-label',t('放大观看 ','Enlarge ')+name);
      f.querySelector('.runtime').hidden=blind;
      const button=f.querySelector('.choice');
      button.setAttribute('aria-pressed',String(chosen));
      button.title=t('最喜欢 ','Choose ')+name;
      button.setAttribute('aria-label',button.title);
      const player=f.querySelector('iframe');
      if(player)player.title=name;
    }
    $('#verdict').textContent=picked?t('你选了 ','Your pick is ')+(mode==='reveal'?picked.dataset.letter+' · ':'')+picked.dataset.name+(zh?'。':'.'):'';
    $('#blind').hidden=blind;
    $('#reveal').hidden=!blind;
    $('#order').hidden=mode==='ordered';
    $('#reference').hidden=blind;
    $('#challenge').hidden=!blind;
    $('#blind').innerHTML=icon('shuffle')+(mode==='reveal'?t('再选一次','Try again'):t('盲选','Blind test'));
  }
  function position(list){
    list.forEach((f,i)=>{
      f.dataset.letter=String.fromCharCode(65+i);
      // Leave running iframes in the document to preserve their SVG clocks.
      f.style.order=i;
    });
    labels();
  }
  function blindTest(){
    picked=null;mode='blind';
    do{
      for(let i=arranged.length-1;i>0;--i){
        const j=Math.floor(Math.random()*(i+1));
        [arranged[i],arranged[j]]=[arranged[j],arranged[i]];
      }
    }while(arranged.every((f,i)=>f===films[i]));
    position(arranged);
    speed=1;
    replay();
  }
  function register(host, f) {
    const frame=mountFilm(host, f.source, displayName(f));
    frames.set(frame.contentWindow,{frame, f, live:false});
  }
  function fail(f) {
    f.querySelector('.failure').hidden=false;
    $('#loading').textContent=t('有作品未能加载，请重新打开本页。','A film failed to load. Please reopen this page.');
    $('#loading').hidden=false;
  }

  function elapsedIn(f){
    return elapsed%(Number(f.dataset.seconds)*1000);
  }
  function paint() {
    for(const [win,item] of frames) {
      if(!item.live || (expanded && item.frame.closest('.film'))) continue;
      win.postMessage(elapsedIn(item.f),'*');
    }
    if(!expanded) for(const f of films) {
      f.querySelector('.progress').style.transform='scaleX('+(elapsedIn(f)/(1000*Number(f.dataset.seconds)))+')';
    }
    if(expanded) {
      const time=elapsedIn(expanded)/1000;
      $('#seek').value=String(time);
      $('#timer').textContent=time.toFixed(1)+' / '+expanded.dataset.seconds+' s';
    }
  }
  function tick(now) {
    scheduled=0;
    if(!running || !ready || document.hidden) return;
    if(!last||now-last>=1000/32){
      if(last)elapsed+=(now-last)*speed;
      last=now;
      paint();
    }
    scheduled=requestAnimationFrame(tick);
  }
  function playback() {
    last=0;
    all('.speed').forEach(b=>{
      b.setAttribute('aria-pressed',speed===.5?'true':'false');
      b.textContent=speed===.5?t('恢复原速','1×'):t('半速','½×');
    });
    if(scheduled) cancelAnimationFrame(scheduled);
    if(running && ready && !document.hidden) scheduled=requestAnimationFrame(tick);
    all('.pause').forEach(b=>{
      b.innerHTML=running?icon('pause')+t('暂停','Pause'):icon('play')+t('播放','Play');
    });
    paint();
  }

  function replay(){elapsed=0;running=true;playback();}
  let origin=null;
  function expand(f) {
    expanded=f;
    $('#cinema-title').textContent=displayName(f);
    $('#seek').max=String(Number(f.dataset.seconds)-0.01);
    modal.showModal();
    const player=f.querySelector('iframe');
    if(player && typeof $('#big').moveBefore==='function'){
      origin=player.parentElement;
      $('#big').moveBefore(player,null);
    }else register($('#big'),f);
    paint();
  }
  modal.addEventListener('close',()=>{
    const iframe=$('#big iframe');
    if(iframe && origin){
      origin.moveBefore(iframe,origin.firstChild);
      origin=null;
    }else if(iframe){frames.delete(iframe.contentWindow);iframe.remove();}
    expanded=null;
    paint();
  });
  $('#close').onclick=()=>modal.close();
  modal.addEventListener('click', e=>{
    const r=modal.getBoundingClientRect();
    if(e.target===modal && (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)) modal.close();
  });

  $('#seek').oninput=e=>{running=false;elapsed=Number(e.target.value)*1000;playback()};
  all('.pause').forEach(b=>b.onclick=()=>{running=!running;playback()});
  all('.restart').forEach(b=>b.onclick=()=>replay());
  all('.speed').forEach(b=>b.onclick=()=>{speed=speed===1 ? .5 : 1;playback()});
  document.addEventListener('visibilitychange',playback);
  addEventListener('message', e=>{
    const item=frames.get(e.source);
    if(!item) return;
    if(e.data?.pelican==='error') {fail(item.f);return}
    if(e.data?.pelican!=='ready') return;
    item.live=true;
    if(!ready && frames.size===films.length && Array.from(frames.values()).every(v=>v.live)) {
      ready=true;
      all('[data-wait]').forEach(node=>node.disabled=false);
      $('#loading').hidden=true;
      playback();
    } else {e.source.postMessage(elapsedIn(item.f),'*');}
  });

  position(films);
  $('#blind').onclick=blindTest;
  $('#reveal').onclick=()=>{mode='reveal';labels()};
  $('#order').onclick=()=>{mode='ordered';position(films)};
  for(const f of films){
    f.querySelector('.choice').onclick=()=>{
      picked=picked===f?null:f;
      if(mode==='blind') mode='reveal';
      labels();
    };
    f.querySelector('.zoom-target').onclick=()=>expand(f);
  }
  for(const b of all('[data-copy]')) {
    const label=b.querySelector('span'), defaultLabel=label.textContent;
    let timer;
    b.onclick=async()=>{
      const target=$('#prompt');
      clearTimeout(timer);
      try {
        await navigator.clipboard.writeText(target.textContent);
        label.textContent=t('已复制','Copied');
      } catch {
        const range=document.createRange(); range.selectNodeContents(target);
        const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);
        label.textContent=t('已选中，请复制','Selected for copying');
      }
      timer=setTimeout(()=>{label.textContent=defaultLabel},2400);
    };
  }
  playback();
  Promise.all(films.map(async f=>{
    const link=document.getElementById('file-'+f.dataset.key);
    try {
      if(sources) {
        const bytes=Uint8Array.from(atob(sources[f.dataset.key]),c=>c.charCodeAt(0));
        f.source=new TextDecoder().decode(bytes);
        link.href=URL.createObjectURL(new Blob([bytes],{type:'image/svg+xml'}));
      } else {
        const response=await fetch(link.href,{mode:'same-origin'});
        if(!response.ok) throw new Error('SVG missing');
        f.source=await response.text();
      }
      const displaySource=f.source.replace(/^\s*<\?xml[^>]*\?>/i,'').replace(/^\s*(?:<!--[\s\S]*?-->\s*)+/, '');
      f.source=displaySource;
      if(!/^\s*<svg\b/.test(f.source)|| !/<\/svg>\s*$/.test(f.source)) throw new Error('Malformed SVG');
      register(f.querySelector('.screen'),f);
    } catch {fail(f)}
  }));
})();
