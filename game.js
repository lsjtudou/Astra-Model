(() => {
  const $=id=>document.getElementById(id);
  const game=$('game'), hud=$('hud'), scene=$('scene'), veil=$('veil');
  const tracks=[
    {name:'东京首都高',city:'TOKYO',level:'入门',view:'霓虹夜景'},
    {name:'横滨湾岸',city:'YOKOHAMA',level:'进阶',view:'落日海湾'},
    {name:'箱根山道',city:'HAKONE',level:'高手',view:'月下山路'}
  ];
  const read=(key,defaultValue)=>{
    try{return JSON.parse(localStorage.getItem('ns1.'+key))??defaultValue}catch{return defaultValue}
  };
  function save(key,value){try{localStorage.setItem('ns1.'+key,JSON.stringify(value))}catch{}}
  const clock=t=>{
    if(!t)return '--:--.---';
    const ms=Math.round(t*1000);
    return String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
  };
  const audio=new RaceAudio();
  const touch=matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0;
  const settings={audio:read('audio',true),music:read('music',true),auto:read('auto',false),
    motion:read('motion',!matchMedia('(prefers-reduced-motion:reduce)').matches),low:read('low',false)};
  if(touch)game.classList.add('touchMode');
  let selected=Number(read('track',0))||0,sim,world,mode=0,modal='',phase='menu';
  let countdown=0,impact=0,flash=0,now=0,accumulated=0,last=0,previousFocus,outro=0,record=false;
  const playing=()=>phase==='race'||phase==='countdown';
  const skies=tracks.map((track,i)=>{
    track.distance=(new RaceSim(i).length/1000).toFixed(1)+' KM';
    const img=new Image();img.src='assets/sky'+i+'.png';return img;
  });
  const held=new Set(),touches=new Map();
  const controls={ArrowUp:'gas',KeyW:'gas',ArrowDown:'brake',KeyS:'brake',ArrowLeft:'left',KeyA:'left',
    ArrowRight:'right',KeyD:'right',ShiftLeft:'boost',ShiftRight:'boost',Space:'drift'};
  const pressed=k=>held.has(k)||Array.from(touches.values()).includes(k);
  function input(){
    return {gas:settings.auto||game.classList.contains('touchMode')||pressed('gas'),brake:pressed('brake'),
      steer:Number(pressed('right'))-Number(pressed('left')),drift:pressed('drift'),boost:pressed('boost')};
  }
  function clearInput(){
    held.clear();touches.clear();
    document.querySelectorAll('.pushed').forEach(b=>b.classList.remove('pushed'));
  }
  function renderSettings(){
    audio.setEnabled(settings.audio);audio.setMusic(settings.music);
    $('sound').querySelector('use').setAttribute('href',settings.audio?'#audio':'#muted');
    $('sound').ariaLabel=settings.audio?'关闭声音':'打开声音';
    $('sound').title=$('sound').ariaLabel+' (M)';
    document.querySelectorAll('[data-setting]').forEach(btn=>btn.setAttribute('aria-checked',String(settings[btn.dataset.setting])));
    document.querySelector('.poster').style.animationPlayState=settings.motion?'running':'paused';
    document.querySelector('.light').style.animationPlayState=settings.motion?'running':'paused';
  }
  function toggleSetting(key){
    settings[key]=!settings[key];save(key,settings[key]);renderSettings();
  }
  function pick(index){
    selected=(index+tracks.length)%tracks.length;
    const t=tracks[selected];
    $('thumbnail').src=skies[selected].src;
    $('routeName').textContent=t.name;
    $('routeDetail').textContent=t.city+'  /  '+t.distance;
    $('best').textContent=clock(read('best'+selected,0));
    save('track',selected);
  }
  pick(selected);renderSettings();
  function setPhase(next){
    phase=next;game.dataset.phase=next;
    $('home').hidden=phase!=='menu';hud.hidden=phase==='menu'||phase==='loading'||phase==='finish';
    $('load').hidden=phase!=='loading';
    audio.update({phase});
  }
  function hideDialog(){
    modal='';veil.hidden=true;
    $('home').inert=hud.inert=false;
    previousFocus?.focus({preventScroll:true});
  }
  function dialog(name,tag,title,body,closable=true){
    if(!modal)previousFocus=document.activeElement;
    modal=name;
    $('eyebrow').textContent=tag;$('dialogTitle').textContent=title;$('content').innerHTML=body;
    $('closeBtn').hidden=!closable;veil.hidden=false;
    $('home').inert=hud.inert=true;
    veil.querySelector('article').scrollTop=0;
    $('content').querySelector('button')?.focus({preventScroll:true});
  }
  const action=(id,label,style='primary')=>'<button class="'+style+'" data-action="'+id+'"><span>'+label+'</span></button>';
  const row=(name,value)=>'<div class="row"><span>'+name+'</span><b>'+value+'</b></div>';
  function showGuide(){
    const keys=(name,...codes)=>row(name,codes.map(k=>'<kbd>'+k+'</kbd>').join(''));
    const hints=game.classList.contains('touchMode')?
      '<p>触屏驾驶自动加速。左手控制方向，右手可以刹车、漂移或按住闪电按钮释放氮气。右上角可切换视角和暂停。</p>':
      keys('加速 / 刹车','W','S','↑','↓')+keys('左右转向','A','D','←','→')+keys('漂移','转向 + 空格')+
      keys('氮气加速','Shift')+keys('切换视角 / 暂停','C','Esc');
    dialog('guide','CONTROLS','操作指南',hints+
      '<p>抢在五名对手前冲线。时速超过 70 公里后，转向时按住漂移键。漂移、超车和紧跟前车都能补充氮气。</p>'+action('close','知道了'));
  }
  function option(key,name){
    return '<div class="row">'+name+'<button class="switch" role="switch" data-setting="'+key+'" aria-label="'+name+'"></button></div>';
  }
  function showOptions(){
    dialog('options','SETTINGS','游戏设置',option('audio','游戏声音')+option('music','背景音乐')+
      (game.classList.contains('touchMode')?'':option('auto','自动油门'))+option('motion','震动与速度线')+
      option('low','低画质模式')+action('close','完成'));
    renderSettings();
  }
  function selectTrack(){
    const choices=tracks.map((t,i)=>'<button data-track="'+i+'" class="track '+(selected===i?'active':'')+
      '"><img alt="" src="'+skies[i].src+'"><span>'+t.name+'<small>'+t.view+' · '+t.level+'</small></span><strong>'+t.distance+'</strong></button>');
    dialog('tracks','SELECT COURSE','选择赛道',choices.join(''));
    $('content').querySelector('.active').focus();
  }
  function pause(){
    if(!playing())return;
    clearInput();setPhase('paused');
    dialog('paused','PAUSED','比赛暂停',action('resume','继续比赛')+action('again','重新开始','secondary')+
      option('audio','游戏声音')+option('music','背景音乐')+action('home','返回主菜单','plain'));
    renderSettings();
  }
  function resume(){
    hideDialog();last=performance.now();
    setPhase(countdown>0?'countdown':'race');
  }
  function dismiss(){
    if(modal==='paused')resume();
    else if(modal==='finish')home();
    else hideDialog();
  }
  function crossLine(){
    const best=read('best'+selected,0);
    record=!best||sim.time<best;
    if(record)save('best'+selected,sim.time);
    clearInput();setPhase('crossing');
    outro=0;
    fx.clearRect(0,0,fx.canvas.width,fx.canvas.height);
    $('count').textContent='FINISH';
    if(!settings.motion)finish();
  }
  function finish(){
    const best=read('best'+selected,sim.time);
    setPhase('finish');
    dialog('finish',record?'NEW RECORD  /  个人新纪录':'FINISH  /  '+tracks[selected].name,
      sim.position===1?'冠军！':'第 '+sim.position+' 名',
      row(tracks[selected].name,clock(sim.time))+row('个人最佳',clock(record?sim.time:best))+
      row('最高时速',Math.round(sim.topSpeed)+' KM/H')+row('漂移时间',sim.driftTime.toFixed(2)+' s')+
      action('again','再跑一次')+action('next','挑战下一条赛道','secondary')+action('home','返回主菜单','plain'),false);
  }
  function cleanScene(){
    world?.dispose();world=null;scene.replaceChildren();
    clearInput();hideDialog();$('count').textContent='';
  }
  function home(){
    cleanScene();setPhase('menu');pick(selected);
  }
  const fx=$('effects').getContext('2d'), map=$('map').getContext('2d');
  function resize(){
    if(!world)return;
    const w=innerWidth,h=innerHeight;
    const dpr=Math.min(devicePixelRatio,1.75,Math.sqrt(2700000/(w*h)));
    world.resize(w,h,dpr);
    fx.canvas.width=w;fx.canvas.height=h;
    if(!playing())world.draw(0,now,countdown,0,mode);
  }
  function mount(Renderer){
    const canvas=document.createElement('canvas');scene.append(canvas);
    world=new Renderer(canvas);
    world.load(sim,selected,skies[selected]);
    resize();
  }
  async function start(){
    if(phase==='loading')return;
    cleanScene();setPhase('loading');
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    sim=new RaceSim(selected);impact=flash=accumulated=now=0;countdown=3;
    $('hudName').textContent=tracks[selected].name;
    try{
      await skies[selected].decode();
      if(!settings.low&&window.RaceWorld){
        try{mount(RaceWorld)}
        catch(error){
          console.warn('3D renderer unavailable',error);
          world?.dispose();scene.replaceChildren();
          mount(RaceFallback);
        }
      }else mount(RaceFallback);
    }catch(e){
      console.error(e);home();dialog('error','LOAD ERROR','赛道加载失败','<p>请检查游戏资源是否完整，再试一次。</p>'+action('close','返回'));return;
    }
    last=performance.now();setPhase('countdown');showCount(3);updateHUD();
    if(document.hidden)pause();
  }
  function showCount(n){
    const el=$('count');
    el.textContent=n||'GO!';el.classList.remove('pop');
    void el.offsetWidth;el.classList.add('pop');
    audio.play(n?'tick':'go');
  }
  function view(){mode=1-mode}
  function fullscreen(){
    const root=document.documentElement;
    const promise=document.fullscreenElement?document.exitFullscreen():root.requestFullscreen?.();
    promise?.catch(()=>{});
  }
  if(!document.fullscreenEnabled)$('screen').hidden=true;
  document.addEventListener('fullscreenchange',()=>{
    const full=!!document.fullscreenElement;
    $('screen').querySelector('use').setAttribute('href',full?'#collapse':'#expand');
    $('screen').ariaLabel=full?'退出全屏':'全屏';$('screen').title=$('screen').ariaLabel+' (F)';
  });
  const actions={close:dismiss,resume,again:start,home,next:()=>{pick(selected+1);start()}};
  const buttons={sound:()=>toggleSetting('audio'),screen:fullscreen,options:showOptions,guide:showGuide,
    select:selectTrack,start,closeBtn:dismiss,pauseBtn:pause,cameraToggle:view};
  for(const [id,fn] of Object.entries(buttons))$(id).addEventListener('click',fn);
  document.querySelector('.prev').onclick=()=>pick(selected-1);
  document.querySelector('.next').onclick=()=>pick(selected+1);
  veil.addEventListener('click',e=>{
    if(e.target===veil&&modal!=='finish')return dismiss();
    const btn=e.target.closest('button');if(!btn)return;
    const {action,track,setting}=btn.dataset;
    if(action)actions[action]();
    if(track!==undefined){pick(+track);hideDialog()}
    if(setting)toggleSetting(setting);
  });

  document.addEventListener('pointerdown',e=>{
    if(e.pointerType==='touch')game.classList.add('touchMode');
    audio.unlock();
  });
  document.addEventListener('click',e=>{
    if(e.target.closest('button:not([data-key])'))audio.play('click');
  },true);
  document.addEventListener('pointerover',e=>{
    if(e.pointerType==='mouse'&&e.target.closest('button')&&!playing())audio.play('hover');
  });
  for(const btn of document.querySelectorAll('[data-key]')){
    btn.addEventListener('pointerdown',e=>{
      e.preventDefault();btn.setPointerCapture(e.pointerId);
      touches.set(e.pointerId,btn.dataset.key);btn.classList.add('pushed');
    });
    btn.onlostpointercapture=e=>{
      touches.delete(e.pointerId);btn.classList.remove('pushed');
    };
    btn.oncontextmenu=e=>e.preventDefault();
  }
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const k=e.code;
    if(e.repeat){if(controls[k])e.preventDefault();return}
    audio.unlock();
    if(k==='KeyM')toggleSetting('audio');
    if(k==='KeyF')fullscreen();
    if(modal){
      if(k==='Escape'||k==='KeyP'&&modal==='paused'){e.preventDefault();dismiss()}
      if(modal==='tracks'&&k.startsWith('Arrow')){
        e.preventDefault();const el=document.activeElement;
        $('content').querySelectorAll('button')[(+el.dataset.track+(k==='ArrowUp'||k==='ArrowLeft'?2:1))%3]?.focus();
      }
      return;
    }
    if(phase==='menu'){
      if(k==='ArrowLeft'||k==='ArrowRight'){pick(selected+(k==='ArrowLeft'?-1:1));audio.play('click')}
      if((k==='Enter'||k==='Space')&&!e.target.closest('button')){e.preventDefault();start()}
    }else if(playing()||phase==='loading'){
      if(controls[k]){e.preventDefault();held.add(controls[k])}
      if(k==='KeyC')view();
      if(k==='Escape'||k==='KeyP')pause();
      if(k==='KeyR'&&playing())start();
    }
  });
  window.addEventListener('keyup',e=>held.delete(controls[e.code]));
  window.addEventListener('blur',pause);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  window.addEventListener('resize',resize);

  // The local route preview is rotated into the driver's reference frame.
  function drawMap(){
    const p=sim.player,c=map;
    c.clearRect(0,0,400,400);c.save();
    c.beginPath();c.arc(200,200,181,0,2*Math.PI);c.clip();
    let x=200,y=300,a=0;
    const path=new Path2D(),steps=[];
    path.moveTo(200,420);path.lineTo(x,y);
    for(let i=0;i<84;i++){
      steps.push({x,y});
      a+=sim.curve(p.z+i*8)*8;
      x+=Math.sin(a)*6;y-=Math.cos(a)*6;path.lineTo(x,y);
    }
    c.lineCap='round';c.lineJoin='round';
    for(const [width,stroke] of [[40,'#06102eaa'],[29,'#ffffffca'],[18,'#353f5f']]){
      c.lineWidth=width;c.strokeStyle=stroke;c.stroke(path);
    }
    for(const rival of sim.rivals){
      const j=Math.round((rival.z-p.z)/8);
      if(j>=steps.length||j< -14)continue;
      const v=steps[j]||{x:200,y:300-j*6};
      c.beginPath();c.arc(v.x+rival.x,v.y,6.5,0,Math.PI*2);
      c.fillStyle='#fff';c.fill();
    }
    const end=steps[Math.round((sim.length-p.z)/8)];
    if(end){
      c.save();c.translate(end.x-18,end.y-8);
      for(let i=0;i<8;i++)for(let j=0;j<4;j++){
        c.fillStyle=(i+j)%2?'black':'white';c.fillRect(i*5,j*5,5,5);
      }
      c.restore();
    }
    c.translate(p.x,0);c.fillStyle='#ff143d';c.strokeStyle='#fff';c.lineWidth=4;
    c.beginPath();c.moveTo(200,275);c.lineTo(222,323);c.lineTo(200,314);c.lineTo(178,323);c.closePath();
    c.fill();c.stroke();c.restore();
    c.globalCompositeOperation='destination-in';
    const gradient=c.createRadialGradient(200,200,118,200,200,181);
    gradient.addColorStop(0,'#fff');gradient.addColorStop(1,'#fff0');
    c.fillStyle=gradient;c.fillRect(0,0,400,400);c.globalCompositeOperation='source-over';
  }

  const streaks=Array.from({length:112},(_,j)=>({a:j*2.4,b:Math.random(),k:1+Math.random()*.9}));
  function drawScreenEffects(){
    const p=sim.player,c=fx,w=c.canvas.width,h=c.canvas.height;
    c.clearRect(0,0,w,h);
    if(!settings.motion)return;
    const boost=world.boost||0,force=Math.max(0,(p.speed-205)/260)+boost*.75;
    if(force>.035){
      c.save();c.translate(w*.5,h*.398);
      for(const {a,b,k} of streaks){
        const t=(now*(1.28+boost)*k+b)%1,r=.34+t*.47;
        const x=Math.cos(a)*w,y=Math.sin(a)*h*.91;
        c.strokeStyle=boost>.4?'#7cecfe':'#ecf6ff';
        c.globalAlpha=Math.min(.72,(t+.13)*force*.53);
        c.lineWidth=k;
        c.beginPath();c.moveTo(x*r,y*r);c.lineTo(x*(r+.085*k*force),y*(r+.085*k*force));c.stroke();
      }
      c.restore();
    }
    if(impact>0||boost>.05){
      const color=impact>0?'rgba(255,45,42,':'rgba(14,177,255,';
      const grad=c.createRadialGradient(w/2,h/2,h*.2,w/2,h/2,Math.hypot(w,h)*.52);
      grad.addColorStop(0,color+'0)');grad.addColorStop(1,color+(impact>0?impact*.62:boost*.46)+')');
      c.fillStyle=grad;c.fillRect(0,0,w,h);
    }
  }
  const rpm=document.querySelector('.rpm i'),bar=document.querySelector('.bar i');
  function updateHUD(){
    const p=sim.player,pct=p.z/sim.length*100;
    $('pos').textContent=sim.position;
    $('timer').textContent=sim.time?clock(sim.time):'00:00.000';
    $('speed').textContent=Math.round(p.speed);$('gear').textContent=p.gear;
    $('pct').textContent=Math.floor(pct)+'%';bar.style.width=pct+'%';
    rpm.style.width=p.rpm*100+'%';rpm.style.background=p.rpm>.89?'#ff3245':'#fff';
    hud.style.setProperty('--fuel',p.nitro*100+'%');
    const auto=game.classList.contains('touchMode')||settings.auto;
    $('hint').textContent=countdown>0||sim.time<.9||p.speed<1&&!auto?
      (auto?'自动油门已开启':'按住 W 或 ↑ 加速'):'';
    const msg=$('message');
    msg.textContent=impact>.1?'碰撞减速':p.boost?'氮气加速':p.drift>.4?'漂移充能':flash>0?'超车  + N₂O':p.slip>.53?'尾流加速':'';
    msg.style.color=impact>.1?'#ffc8bb':p.boost?'#72f7ff':'#fff';
    drawMap();drawScreenEffects();
  }
  function frame(t){
    requestAnimationFrame(frame);
    if(!playing()&&phase!=='crossing')return;
    const dt=Math.min(.1,Math.max(0,(t-last)/1000));last=t;now+=dt;
    if(phase==='crossing'){
      // Race time and ranking have already been frozen by the simulation.
      outro=Math.min(1,outro+dt/1.38);
      const slow=dt*(.06+.68*(1-outro)**5);
      for(const car of sim.cars){
        car.z+=car.speed*slow/3.6;
        car.yaw*=Math.exp(-dt*7);
        car.drift=car.boost=car.steer=0;
      }
      world.draw(slow,now,0,0,0,1-(1-outro)**2);
      if(outro===1)finish();
      return;
    }
    impact=Math.max(0,impact-dt*2.65);flash=Math.max(0,flash-dt);
    const keys=input();
    if(phase==='countdown'){
      const prev=Math.ceil(countdown);
      countdown=Math.max(0,countdown-dt);
      if(prev!==Math.ceil(countdown))showCount(Math.ceil(countdown));
      if(countdown===0)setPhase('race');
    }else{
      accumulated+=dt;
      while(accumulated>=1/120&&!sim.finished){
        const events=sim.step(1/120,keys);
        for(const e of events){
          audio.play(e);
          if(e==='crash')impact=1;
          if(e==='pass')flash=.84;
        }
        accumulated-=1/120;
      }
    }
    const p=sim.player;
    audio.update({phase,speed:p.speed,rpm:phase==='countdown'&&keys.gas ? .62+Math.sin(t*.018)*.11 : p.rpm,
      throttle:keys.gas&&!keys.brake?1:0,drift:p.drift,boost:p.boost});
    world.draw(dt,now,countdown,settings.motion?impact:0,mode);
    updateHUD();
    if(sim.finished)crossLine();
  }
  requestAnimationFrame(frame);
})();
