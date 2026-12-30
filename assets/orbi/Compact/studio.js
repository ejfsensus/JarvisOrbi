const $=selector=>document.querySelector(selector);
const player=$('#orb'), configs=player.constructor.states, names=Object.keys(configs);
const label=s=>s.charAt(0).toUpperCase()+s.slice(1);
const clock=s=>'0:'+String(Math.floor(s)).padStart(2,'0');
const icon=(button,id)=>button.querySelector('use').setAttribute('href','#'+id);
let sequence=false;
function updateTime(){
  const n=player.currentTime;
  $('#time').textContent=clock(n);
  $('#seek').value=Math.round(1000*n/player.duration);
  $('#seek').style.setProperty('--pos',$('#seek').value/10+'%');
  $('#seek').setAttribute('aria-valuetext',n.toFixed(1)+' seconds');
}
function playback(){
  const button=$('#toggle'), action=player.paused?'Play':'Pause';
  icon(button,action.toLowerCase());
  button.title=action+' (Space)';
  button.setAttribute('aria-label',action);
  updateTime();
}
function refresh(){
  const state=player.state, cfg=configs[state];
  $('#name').textContent=label(state);
  player.setAttribute('aria-label',label(state)+' orb');
  icon($('.behavior'),cfg.loop&&!sequence?'repeat':'arrow');
  $('#mode').textContent=sequence?'Sequence '+(names.indexOf(state)+1)+' of '+names.length:cfg.loop?'Loop':'One shot';
  $('#length').textContent=Number(cfg.duration.toFixed(1))+'s';
  $('#duration').textContent=clock(Math.ceil(cfg.duration));
  for(const card of document.querySelectorAll('.card')) card.setAttribute('aria-pressed',card.dataset.name===state);
  playback();
}
function queue(enabled){
  sequence=enabled;
  player.toggleAttribute('once',enabled);
  $('#sequence').setAttribute('aria-pressed',enabled);
  icon($('#sequence'),enabled?'stop':'queue');
  $('#sequence span').textContent=enabled?'Stop sequence':'Play sequence';
  refresh();
}
function select(state, start=true){
  if(player.state===state && start) player.restart();
  else {
    player.state=state;
    if(start) player.play();
  }
}
function choose(state){
  if(sequence) queue(false);
  select(state);
}
names.forEach((name,i)=>{
  const button=document.createElement('button');
  button.className='card';
  button.dataset.name=name;
  button.setAttribute('aria-label',label(name));
  const info=configs[name];
  button.title=label(name)+' ('+(i+1)+') · '+(info.loop?'Loop':'Plays once, then '+label(info.next));
  button.innerHTML='<small>'+(i+1)+'</small><img alt="" draggable="false" src="'+info.thumbnail+'"><span>'+label(name)+'</span>';
  button.onclick=()=>choose(name);
  $('#states').append(button);
});
$('#sequence').onclick=()=>{
  queue(!sequence);
  if(sequence) select('idle');
  else player.pause();
};
player.addEventListener('orbend',()=>{
  if(!sequence) return;
  const next=names[names.indexOf(player.state)+1];
  if(!next) queue(false);
  select(next||'idle');
});
player.addEventListener('orbplayback',playback);
player.addEventListener('orbchange',refresh);
player.addEventListener('orberror',()=>{
  $('output').textContent='Could not play '+player.state+'. Check the orbi/media folder or H.264 support.';
  $('output').hidden=false;
  setTimeout(()=>$('output').hidden=true,4500);
});
player.shadowRoot.addEventListener('timeupdate',updateTime,true);
$('#seek').oninput=e=>{player.currentTime=player.duration*e.target.value/1000;updateTime()};
$('#toggle').onclick=()=>player.paused?player.play():player.pause();
$('#reset').onclick=()=>player.restart();
$('#focus').onclick=()=>{
  const focused=document.body.classList.toggle('focus');
  icon($('#focus'),focused?'collapse':'expand');
  const label=focused?'Exit focus mode':'Focus mode';
  $('#focus').title=label+' (F)';
  $('#focus').setAttribute('aria-label',label);
};
function tick(){
  if(!player.paused) updateTime();
  requestAnimationFrame(tick);
}
refresh();
tick();

function closeMenus(){
  document.querySelectorAll('.menu').forEach(menu=>{menu.hidden=true;menu.previousElementSibling.setAttribute('aria-expanded','false')});
}
function picker(id, options, initial, change, swatch=false){
  const menu=$(id), trigger=menu.previousElementSibling;
  function mark(value){
    Array.from(menu.children).forEach(btn=>{
      const chosen=btn.dataset.value===value;
      btn.setAttribute('aria-pressed',chosen);
      btn.querySelector('svg').style.visibility=chosen?'visible':'hidden';
    });
  }
  for(const [value,title] of options){
    const button=document.createElement('button');
    button.dataset.value=value;
    button.innerHTML=(swatch?'<span class="swatch '+value+'"></span>':'')+title+'<svg><use href="#check"/></svg>';
    button.onclick=()=>{mark(value);change(value);closeMenus();trigger.focus()};
    menu.append(button);
  }
  mark(initial);
  trigger.onclick=()=>{
    const closed=menu.hidden;
    closeMenus();
    if(closed){menu.hidden=false;trigger.setAttribute('aria-expanded','true')}
  };
}
picker('#backgrounds',[['cosmos','Cosmos'],['black','Black'],['light','Light'],['grid','Checkerboard']],'cosmos',bg=>{
  $('.preview').dataset.bg=bg;
  $('#backdrop .swatch').className='swatch '+bg;
},true);
picker('#speeds',['0.25','0.5','0.75','1','1.25','1.5','2'].map(rate=>[rate,rate+'×']),'1',rate=>{
  player.playbackRate=Number(rate);
  $('#rate span').textContent=rate+'×';
});
document.addEventListener('click',e=>{if(!e.target.closest('.picker')) closeMenus()});
document.querySelectorAll('dialog').forEach(d=>{
  d.querySelector('.dismiss').onclick=()=>d.close();
  d.onclick=e=>{if(e.target===d&&!d.matches(':hover'))d.close()};
});
$('#shortcuts').onclick=()=>$('#help').showModal();
$('#embed').onclick=()=>{
  $('#example').textContent='<script defer src="./orbi/orbi.js"></script>\n\n<orbi-player state="'+player.state+'"\n  style="width: 240px" role="img"\n  aria-label="Animated orb">\n</orbi-player>';
  $('#copyCode span').textContent='Copy code';
  $('#snippet').showModal();
};
$('#copyCode').onclick=async()=>{
  const code=$('#example');
  let copied=false;
  try {await navigator.clipboard.writeText(code.textContent);copied=true}
  catch {
    const range=document.createRange();range.selectNodeContents(code);
    const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
    copied=document.execCommand('copy');
  }
  $('#copyCode span').textContent=copied?'Copied':'Select and copy manually';
};
document.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey||$('dialog[open]')) return;
  const key=e.key.toLowerCase();
  if(key==='escape'){
    if($('.menu:not([hidden])')) closeMenus();
    else if(document.body.classList.contains('focus')) $('#focus').click();
    return;
  }
  if(e.target.matches('input')&&key.startsWith('arrow')) return;
  if(key===' '&&e.target.matches('button:focus-visible')&&e.target.id!=='toggle') return;
  if(key===' '){e.preventDefault();$('#toggle').click()}
  else if(key==='f') $('#focus').click();
  else if(key==='?') $('#shortcuts').click();
  else if(key==='r') $('#reset').click();
  else if(/^[1-9]$/.test(key)) choose(names[Number(key)-1]);
  else if(['arrowleft','arrowright'].includes(key)) {
    e.preventDefault();
    choose(names[(names.indexOf(player.state)+(key==='arrowleft'?-1:1)+names.length)%names.length]);
  }
});

// The preview's instrument markings and star field stay outside the reusable asset.
const dial=$('#dial');
let markings='<circle r="207" opacity=".24"/><circle r="237" opacity=".11"/>';
for(let n=0;n<144;n++){
  const major=n%12===0;
  markings+='<path transform="rotate('+n*2.5+')" opacity="'+(major?.54:.28)+'" d="M0 -217v'+(major?7:2)+'"/>';
}
for(let n=0;n<4;n++){
  markings+='<g transform="rotate('+n*90+')"><path d="M0 -245 4 -237 0 -229 -4 -237Z" fill="#bfbaf7" stroke="none" opacity=".86"/><circle cx="0" cy="-207" r="2" fill="#c5d5ff" stroke="none"/></g>';
}
dial.innerHTML=markings;
const stars=$('#stars'),ctx=stars.getContext('2d');
function drawSky(){
  const w=stars.clientWidth,h=stars.clientHeight,dpr=Math.min(devicePixelRatio,2);
  stars.width=Math.round(w*dpr);stars.height=Math.round(h*dpr);ctx.scale(dpr,dpr);
  let seed=12;
  function random(){seed=(seed*16807)%2147483647;return seed/2147483647}
  for(let i=0;i<w*h/1550;i++){
    const x=random()*w,y=random()*h, bright=random()**4;
    ctx.fillStyle=i%2?'#c7dfff':'#d6bbff';
    ctx.globalAlpha=.12+.62*bright;
    ctx.beginPath();ctx.arc(x,y,.34+random()*.78,0,2*Math.PI);ctx.fill();
    if(bright>.948){
      ctx.globalAlpha=.85;
      const gradient=ctx.createRadialGradient(x,y,0,x,y,9);
      gradient.addColorStop(0,'#dbebffdd');gradient.addColorStop(.18,'#9fa4ff66');gradient.addColorStop(1,'#717aff00');
      ctx.fillStyle=gradient;ctx.fillRect(x-9,y-9,18,18);
      ctx.fillStyle='#d4e3ff99';ctx.fillRect(x-.4,y-3.5,.8,7);ctx.fillRect(x-3.5,y-.4,7,.8);
    }
  }
}
new ResizeObserver(drawSky).observe(stars);
