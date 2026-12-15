// The circuit is sampled at metre intervals so the meshes, AI and chase camera
// follow the same path. Longitudinal distances increase towards local -Z.
(() => {
  const T = window.THREE;
  if (!T) return;
  const clamp = T.MathUtils.clamp, mix = T.MathUtils.lerp;
  const damp = (a,b,k,dt) => mix(a,b,1-Math.exp(-k*dt));
  function makeTexture(w,h,paint) {
    const c=document.createElement('canvas');
    c.width=w; c.height=h;
    paint(c.getContext('2d'),w,h);
    const map=new T.CanvasTexture(c);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=4;
    return map;
  }

  function lightBox(i) {
    const map=makeTexture(1024,512,(g,w,h)=>{
      const grad=g.createLinearGradient(0,0,0,h);
      ['#242758',i===1?'#ffa270':'#9dbbff','#132038','#080917'].forEach((col,j)=>
        grad.addColorStop([0,.39,.53,1][j],col));
      g.fillStyle=grad; g.fillRect(0,0,w,h);
      for(let j=0;j<10;j++){
        g.fillStyle=j%2?'#fffaff':i===1?'#ff693a':'#5dbeff';
        g.fillRect(j*112,80+j%4*27,57,13);
        g.fillRect(j*120,210,7,90);
      }
    });
    map.mapping=T.EquirectangularReflectionMapping;
    return map;
  }

  function roadMaterial(index,rand) {
    // Noise channels at different spatial scales break up the reflected light
    // strips and simulate grain on the damp asphalt.
    const noise=makeTexture(512,512,g=>{
      const p=g.createImageData(512,512);
      for(let j=0;j<p.data.length;j+=4){
        p.data[j]=rand()*255; p.data[j+1]=rand()*255; p.data[j+2]=rand()*255; p.data[j+3]=255;
      }
      g.putImageData(p,0,0);
    });
    noise.colorSpace=T.NoColorSpace;
    noise.wrapS=noise.wrapT=T.RepeatWrapping;
    const mat=new T.MeshBasicMaterial({side:T.DoubleSide});
    mat.userData.map=noise;
    mat.onBeforeCompile=s=>{
      s.uniforms.grain={value:noise};
      s.vertexShader='varying vec2 lane;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlane=uv;');
      // Colors below are authored in display sRGB and mixed with distance fog last.
      s.fragmentShader='varying vec2 lane; uniform sampler2D grain;\n'+s.fragmentShader
        .replace('#include <color_fragment>',`
          float x=abs(lane.x);
          float z=lane.y;
          float d=vFogDepth;
          vec3 grains=texture2D(grain, lane*vec2(.31,.105)).rgb-.5;
          float grain2=texture2D(grain, lane*vec2(.074,.014)).r-.5;
          float streak=texture2D(grain, lane*vec2(.05,.0011)).b-.5;
          float width=x+grains.g*.32+streak*.13;
          float tire=smoothstep(.52, .89, abs(mod(width,2.)-1.));
          vec3 asphalt=vec3(.135,.148,.216)+grains.r*.117+grain2*.056+streak*.058-tire*.038;
          float lamp=pow(max(0.,cos((z-9.)*.19635)*.5+.5),3.);
          vec3 blue=vec3(${['.31,.52,1.','.92,.44,.24','.10,.45,.74'][index]});
          vec3 red=vec3(${['1.,.13,.39','1.,.28,.16','.1,.89,.97'][index]});
          vec3 reflection=mix(red,blue,step(0., lane.x));
          float wet=clamp(.43+grains.b*.69+grain2*.7+streak*.32,.04,1.);
          asphalt+=wet*reflection*(.67*exp(-abs(7.96-width)*1.44)+.28*exp(-abs(7.35-width)*.72));
          asphalt+=wet*(blue*.7+vec3(.48))*lamp*(.51*exp(-abs(5.78-width)*1.36)+.17);
          asphalt+=wet*vec3(${index===1?'1.,.56,.28':'.48,.55,.92'})*(.08+.33*smoothstep(4.,40.,d));
          float border=abs(x-7.65);
          float aa=min(.4,max(.015,fwidth(x)*.67));
          float dash=abs(mod(x+2.,4.)-2.);
          float mask=(1.-smoothstep(.058-aa,.074+aa,dash))*(1.-smoothstep(1.65,1.85,abs(mod(z+6.,12.)-6.)));
          mask=max(mask,1.-smoothstep(.085-aa,.103+aa,border));
          if (z>1.6 && z<2.0 || z>7.6 && z<8. || z>13.6 && z<14. || z>19.6 && z<20. || z>25.6 && z<26. || z>31.6 && z<32.)
            mask=max(mask,step(abs(mod(x,4.)-2.),1.48)*.74);
          asphalt=mix(asphalt,vec3(.82,.855,.92)+grains.g*.24,mask*.9);
          diffuseColor.rgb=pow(max(vec3(.0),asphalt),vec3(2.2));
        `);
    };
    return mat;
  }

  function signTexture(kind,i) {
    if(kind==='turn')return makeTexture(256,176,(g,w,h)=>{
      g.fillStyle='#131628'; g.fillRect(0,0,w,h);
      g.lineWidth=6; g.strokeStyle='#ff5362'; g.strokeRect(3,3,w-6,h-6);
      g.fillStyle='#fff4de'; g.shadowColor='#ff3526'; g.shadowBlur=22;
      for(const x of [12,125]){
        g.beginPath(); g.moveTo(x,20); g.lineTo(x+54,20);g.lineTo(x+112,88);g.lineTo(x+54,156);
        g.lineTo(x,156);g.lineTo(x+58,88);g.fill();
      }
    });
    return makeTexture(1024,192,(g,w,h)=>{
      const highway=kind==='route';
      g.fillStyle=highway?'#086858':'#11142a';
      g.fillRect(0,0,w,h);
      g.strokeStyle=highway?'#e7fffa':'#ff2445';
      g.lineWidth=highway?6:12;g.strokeRect(5,5,w-10,h-10);
      g.fillStyle='#f9fbff';
      g.textAlign='center';g.textBaseline='middle';
      if(highway){
        const name=[['芝 浦','SHIBAURA','銀 座','GINZA'],['横 浜','YOKOHAMA','大 黒','DAIKOKU'],['箱 根','HAKONE','御 殿 場','GOTEMBA']][i];
        g.fillRect(511,7,5,h-14);
        for(let n=0;n<2;n++){
          const x=n*512;
          g.font='bold 66px sans-serif';g.fillText(name[n*2],x+286,77);
          g.font='bold 32px sans-serif';g.fillText(name[n*2+1],x+286,139);
          g.font='bold 74px Arial';g.fillText('↑',x+84,91);
        }
      }else{
        for(let k=0;k<2;k++) for(let a=0;a<5;a++)for(let b=0;b<4;b++)
          if((a+b)%2===0)g.fillRect(30+38*a+774*k,20+38*b,38,38);
        g.font='italic 1000 113px Arial, sans-serif';g.fillText(kind==='finish'?'FINISH':'START',512,104);
      }
    });
  }

  function citySkin(rand,i){
    return makeTexture(512,1024,(g,w,h)=>{
      g.fillStyle=i===1?'#26182d':'#070d27';g.fillRect(0,0,w,h);
      for(let y=0;y<h;y+=20){
        g.fillStyle=rand()>.5?'#161b3d':'#101936';g.fillRect(0,y,w,14);
        for(let x=2;x<w;x+=13){
          if(rand()<.59)continue;
          g.fillStyle=rand()>.8?'#ffdb9e':['#aaccff','#3488fc','#e7faff','#769aff'][Math.floor(rand()*4)];
          g.globalAlpha=.12+rand()*.86;g.fillRect(x,y+3,10,8);
        }
        g.globalAlpha=1;
      }
      g.fillStyle='#0d132c';for(let x=0;x<w;x+=128)g.fillRect(x,0,5,h);
    });
  }

  // Layered, back-lit needles on crossed planes keep the mountain silhouette
  // detailed even when the track brings a whole hillside into view.
  function cedar(rand){
    const map=makeTexture(384,768,(g,w,h)=>{
      g.translate(w/2,0);
      g.fillStyle='#061020';
      g.beginPath();g.moveTo(0,4);g.lineTo(11,h);g.lineTo(-11,h);g.fill();
      const branch=(x,y,dx,dy,r,depth)=>{
        g.beginPath();g.moveTo(x,y);g.lineTo(x+dx,y+dy);
        g.lineWidth=r;g.stroke();
        if(depth===0)return;
        for(let j=0;j<8;j++){
          const t=j/8;
          const size=(1-t*.63)*(.37+.37*rand()),side=j%2?1:-1;
          branch(x+t*dx,y+t*dy,(dx*.59-dy*.45*side)*size,
            (dy*.53+Math.abs(dx)*(.4*side-.52))*size,r*.54,depth-1);
        }
      };
      for(let j=0;j<93;j++){
        const t=1-j/94,d=j%2?1:-1;
        const x=d*(6+Math.pow(t,.8)*103)*(.59+rand()*.6);
        const y=5+t*679;
        g.strokeStyle=['#0c2139','#091631','#122b46','#061327','#0a1a34'][j%5];
        branch(0,y,x,Math.abs(x)*(.19+rand()*.45),8+t*12,2);
        g.strokeStyle='#1b3956';
        branch(0,y-3,x*.9,Math.abs(x)*.22,2.7,1);
      }
    });
    return new T.MeshBasicMaterial({map,alphaTest:.42,side:T.DoubleSide});
  }

  class RaceWorld {
    constructor(canvas) {
      this.canvas=canvas;
      this.renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
      this.camera=new T.PerspectiveCamera(56,1,.08,570);
      this.temp=new T.Object3D();
      this.sky=document.createElement('div');
      this.sky.style.cssText='position:absolute;inset:0;overflow:hidden;background:#121b45';
      canvas.before(this.sky);
      canvas.style.position='relative';
      this.renderer.setClearColor(0,0);
    }
    resize(w,h,dpr){
      this.width=w;this.height=h;
      this.renderer.setPixelRatio(dpr);this.renderer.setSize(w,h,false);
      this.camera.aspect=w/h;
      this.camera.updateProjectionMatrix();
    }
    makeRoute() {
      const sim=this.sim, end=sim.length+580;
      const pts=this.points=[];
      let x=0,z=50,a=0;
      for(let s=-50;s<=end;s++){
        pts.push({x,z,a,y:sim.height(s)});
        a+=sim.curve(s+.5);
        x+=Math.sin(a);z-=Math.cos(a);
      }
    }
    at(s,lateral=0,up=0){
      const p=this.points,n=clamp(s+50,0,p.length-2),j=Math.floor(n),t=n-j;
      const u=p[j],v=p[j+1],a=mix(u.a,v.a,t);
      return {x:mix(u.x,v.x,t)+Math.cos(a)*lateral, y:mix(u.y,v.y,t)+up,
        z:mix(u.z,v.z,t)+Math.sin(a)*lateral,a,slope:v.y-u.y};
    }
    strip(from,to,profile,material){
      const positions=[],uv=[],indices=[];
      let k=0;
      for(let s=from;s<=to;s+=4){
        for(let j=0;j<profile.length;j++){
          const [l,y]=profile[j],v=this.at(s,l,y);
          positions.push(v.x,v.y,v.z);
          uv.push(l,s);
          if(j&&s>from){
            const a=k-profile.length;
            indices.push(a-1,a,k,k,k-1,a-1);
          }
          k++;
        }
      }
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geo.setIndex(indices);
      this.scene.add(new T.Mesh(geo,material));
    }
    buildScenery(){
      const {sim,index:i,rand}=this,end=sim.length+520;
      const color=c=>new T.MeshBasicMaterial({color:c,side:T.DoubleSide});
      const dark=color(0x252b46),rail=color(0x696f85),low=color(0x101328);
      const strip=(profile,m)=>this.strip(-36,end,profile,m);
      strip([[-8.45,0],[8.45,0]],roadMaterial(i,rand));
      strip([[-8.45,0],[-8.45,-1.24],[8.45,-1.24],[8.45,0]],low);
      const accents=[[0xff294e,0x25c5ff],[0xff6433,0xffa14a],[0x45deff,0x49ffdf]][i];
      for(const d of [-1,1]){
        const led=color(accents[d<0?0:1]);
        strip([[d*8.2,-.2],[d*8.2,.32],[d*8.42,.32]],dark);
        strip([[d*8.14,.12],[d*8.14,.18]],led);
        strip([[d*8.2,.49],[d*8.2,.65],[d*8.4,.65]],rail);
        strip([[d*8.18,.51],[d*8.18,.6]],dark);
        strip([[d*8.2,.78],[d*8.2,.95],[d*8.43,.95]],rail);
        strip([[d*8.18,.8],[d*8.18,.89]],led);
        strip([[d*8.2,.96],[d*8.36,.96]],low);
      }
      // Static props are grouped by material, with one instanced batch per
      // section so invisible kilometres of the course do not reach the GPU.
      const batches=new Map(),cube=new T.BoxGeometry(1,1,1),plane=new T.PlaneGeometry(1,1);
      const basic=new T.MeshBasicMaterial(),foliage=i===2?cedar(rand):null;
      const box=(s,x,y,w,h,l,c,mat=basic,yaw=0,shape=cube,roll=0)=>{
        const p=this.at(s,x,y),obj=this.temp;
        obj.position.set(p.x,p.y,p.z);
        obj.rotation.set(0,-p.a+yaw,roll,'YXZ');
        obj.scale.set(w,h,l);obj.updateMatrix();
        const key=mat.id+':'+Math.floor(s/300);
        if(!batches.has(key))batches.set(key,{shape,mat,items:[]});
        batches.get(key).items.push([obj.matrix.clone(),c]);
      };
      const board=(kind)=>new T.MeshBasicMaterial({map:signTexture(kind,i),side:T.DoubleSide});
      const turn=board('turn'),route=board('route');
      const beam=makeTexture(128,128,g=>{
        const r=g.createRadialGradient(64,64,0,64,64,64);
        r.addColorStop(0,'#ffffff');r.addColorStop(.14,'#ffffff68');r.addColorStop(.42,'#ffffff19');r.addColorStop(1,'#ffffff00');
        g.fillStyle=r;g.fillRect(0,0,128,128);
      });
      const shine=new T.MeshBasicMaterial({map:beam,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
      const city=i===2?null:new T.MeshBasicMaterial({map:citySkin(rand,i)});
      const landmarks=[0xff2244,0x4da4ff,0x9a7dff,0xff469c,0xf78730,0x23eadc];
      const tunnels=[[[1060,1340],[2520,2780]],[[3020,3320]],[[1250,1510],[2750,3160],[4220,4400]]][i];
      for(const [a,b] of tunnels){
        this.strip(a,b,[[-9,-.1],[-9,6],[-6.5,8.5],[6.5,8.5],[9,6],[9,-.1]],color(i===1?0x361e35:0x141733));
        for(const d of [-1,1]){
          this.strip(a,b,[[d*8.88,3],[d*8.88,3.12]],color(accents[d<0?0:1]));
          this.strip(a,b,[[d*8.97,1.1],[d*8.97,2.94]],dark);
        }
        for(let s=a;s<b;s+=12){
          box(s,0,8.25,14,.4,.55,0x414965);
          for(const d of [-1,1]){
            box(s,d*8.93,3,.28,6,.55,0x464f70);
            box(s,d*4.6,7.86,.48,.16,6,0xfffaeb);
            box(s,d*7.7,6.88,.32,3.64,.55,0x465273,basic,0,cube,d*Math.PI/4);
            box(s,d*4.6,7.87,5,2,1,0xffd6b6,shine,0,plane);
          }
        }
      }
      const inside=s=>tunnels.some(([a,b])=>s>=a-4&&s<b+4);
      for(let s=-12;s<end;s+=4){
        const bend=sim.curve(s);
        if(s%56===0)box(s,0,-23,4.1,45,3.5,0x171c35);
        for(const d of [-1,1]){
          const accent=accents[d<0?0:1];
          box(s,d*8.32,.63,.16,.75,.19,0x383d5c);
          if(s%12===0){
            box(s,d*8.11,.88,.18,.17,.13,0xffebbd);
            box(s,d*8.08,.9,1.6,.9,1,accent,shine,0,plane);
          }
          if(Math.abs(bend)>.00155 && d*bend<0 && s%16===0){
            box(s,d*8.32,1.65,-d*1.84,1.3,1,0xffffff,turn,-d*.59,plane);
          }
          if(inside(s))continue;
          if((s+16)%32===0){
            const lamp=i===1?0xffd8a5:0xeaf6ff;
            box(s,d*8.7,4.14,.155,8.62,.16,0x252939);
            box(s,d*8.32,8.56,.165,1.22,.16,0x3b4267,basic,0,cube,d*.79);
            box(s,d*6.71,8.98,2.47,.125,.21,0x212139);
            box(s,d*5.76,8.86,1.44,.18,.44,lamp);
            box(s-.21,d*5.79,8.83,7,2.6,1,i===1?0xff863b:0x96c2ff,shine,0,plane);
          }
          if(i===2){
            if(rand()<.65 && (Math.sin(s*.016)*d>.21 || Math.cos(s*.043)<-.72)){
              const x=d*(13+rand()*14),h=11+rand()*15,angle=rand();
              const tint=rand()>.5?0xa6cff7:0xffffff;
              for(let k=0;k<2;k++)box(s,x,h*.5-6,h*.58,h,1,tint,foliage,angle+k*1.57,plane);
            }
          }else if(s%20===0 && s>55 && (i===0?rand()>.29 && (d===1||s>225):Math.sin(s*.006)*d>.65)){
            const x=d*(34+rand()*56),h=24+rand()*80,w=12+rand()*20;
            box(s,x,h/2-28,w,h,17,rand()>.33?0xf2f5ff:0x9692bd,city);
            box(s,x,h-28,w+.2,.44,17.3,0x212337);
            if(rand()>.32) {
              const neon=landmarks[Math.floor(rand()*6)];
              box(s,x-d*w*.5,h*.5-23,.34,h*.77,.41,neon);
              box(s,x-d*(w/2-.2),h-27,.55,.62,.55,0xff3655);
              box(s,x-d*(w/2-.2),h-27,5,4,1,0xff174d,shine,0,plane);
            }
          }
        }
      }
      // Twin cable-stayed pylons and their illuminated stays above the bay.
      if(i===1)for(const s of [180,420,1620,1860,3680,3920]){
        for(const d of [-1,1]){
          this.strip(s-96,s+96,[[d*8.36,-.04],[d*11.8,-.04],[d*11.8,.88],[d*10.4,.88]],dark);
          box(s,d*10.6,17,2.2,56,3.3,0xb34740);
          box(s,d*9.48,21,.15,42,2,0xffb253);
          box(s,d*10.6,45.3,.67,.6,.7,0xff282e);
          box(s,d*10.6,45.3,6,6,1,0xff5531,shine,0,plane);
          for(const side of [-1,1])for(let k=1;k<10;k++){
            const a=this.at(s,d*10.6,43-k*1.96),b=this.at(s+side*10*k,d*11.4,.8);
            const unit=new T.Vector3(b.x-a.x,b.y-a.y,b.z-a.z);
            const obj=new T.Mesh(cube,dark);
            obj.scale.set(.147,.147,unit.length());
            obj.position.set((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);
            obj.lookAt(b.x,b.y,b.z);this.scene.add(obj);
          }
        }
        for(const y of [17,32,42]){
          box(s,0,y,20,1.88,2.7,0xdb6353);
          box(s,0,y-1,20,.18,2.7,0xffac40);
        }
      }
      if(i===2)for(const s of [128,1088,2310,3510,4930]){
        for(const d of [-1,1]){
          box(s,d*9.83,5,1,14,1,0xd32d23);
          box(s,d*9.83,.5,1.15,3,1.15,0x111527);
        }
        box(s,0,8,23,.66,.65,0xc9301a);
        box(s,0,9.66,27,1,1,0xea4023);
        box(s,0,10.4,28,.56,1.3,0x13142a);
      }
      for(let s=360;s<sim.length-145;s+=540){
        if(inside(s))continue;
        for(const d of [-1,1])box(s,d*8.7,4,.32,8,.53,0x4e5a79);
        box(s,0,7.79,17.5,.36,.56,0x51597a);
        box(s-.3,0,7.5,11.6,2.18,1,0xffffff,route,0,plane);
      }
      for(const s of [43,sim.length]){
        for(const d of [-1,1]){
          box(s,d*8.74,4.36,.86,9,.84,0x18182d);
          box(s-.44,d*8.74,4.25,.4,8.6,.07,0xff1634);
        }
        box(s,0,7.42,18,3.2,.56,0x232643);
        box(s-.31,0,7.42,17.2,3.2,1,0xffffff,board(s===43?'start':'finish'),0,plane);
        for(let a=0;a<32;a++) for(let b=0;b<3;b++)
          box(s+b*.5,a*.5-7.75,.009,.5,.01,.5,(a+b)%2?0xd4dbff:0x121630);
      }
      for(const {shape,mat,items} of batches.values()){
        const group=new T.InstancedMesh(shape,mat,items.length);
        items.forEach(([matrix,c],j)=>{
          group.setMatrixAt(j,matrix);
          group.setColorAt(j,new T.Color(c));
        });
        group.computeBoundingSphere();
        this.scene.add(group);
      }
    }
    buildFX(){
      const map=makeTexture(64,64,g=>{
        const r=g.createRadialGradient(32,32,0,32,32,32);
        r.addColorStop(0,'#ffffffe0');r.addColorStop(.45,'#a9b9ff8f');r.addColorStop(1,'#adbcff00');
        g.fillStyle=r;g.fillRect(0,0,64,64);
      });
      this.fumes=Array.from({length:54},()=>{
        const puff=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false,transparent:true}));
        puff.visible=false;this.scene.add(puff);return puff;
      });
      this.puffIndex=0;
      this.marks=new T.InstancedMesh(new T.PlaneGeometry(.29,1),new T.MeshBasicMaterial({
        color:0x080a18,transparent:true,opacity:.74,depthWrite:false,side:T.DoubleSide}),240);
      this.marks.count=this.markIndex=0; this.marks.frustumCulled=false;this.scene.add(this.marks);
      this.lastSkid=0;
    }
    updateFX(dt,p){
      if(p.drift>.19 || p.brake>.5 && p.speed>60){
        const z=p.z-1.42,dist=clamp(z-this.lastSkid,.02,6);
        for(const d of [-1,1]){
          const x=p.x+.88*d-1.4*Math.sin(p.yaw);
          const haze=this.fumes[this.puffIndex++%this.fumes.length],q=this.at(z,x,.22);
          haze.position.set(q.x,q.y,q.z);
          haze.userData.life=.63;
          haze.visible=true;
          const m=this.temp,v=this.at(z-dist*.5,x,.024);
          m.position.set(v.x,v.y,v.z);
          m.rotation.set(-Math.PI/2+v.slope,-v.a-Math.atan2(p.vx,p.speed/3.6),0,'YXZ');
          m.scale.set(1,dist*1.08,1);m.updateMatrix();
          this.marks.setMatrixAt(this.markIndex++%240,m.matrix);
          this.marks.count=Math.min(240,this.markIndex);
        }
        this.marks.instanceMatrix.needsUpdate=true;
        this.lastSkid=z;
      } else this.lastSkid=p.z-1.42;
      for(const f of this.fumes)if(f.visible){
        f.userData.life-=dt;f.position.y+=dt*.7;f.scale.setScalar(.45+(.63-f.userData.life)*5.1);
        f.material.opacity=f.userData.life*.74;f.visible=f.userData.life>0;
      }
    }
    load(sim,i,sky){
      this.sim=sim; this.index=i;
      let seed=3377;
      this.rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      this.scene=new T.Scene();
      this.scene.fog=new T.Fog([0x344086,0xdc7584,0x225398][i],55,380);
      this.scene.environment=lightBox(i);
      this.scene.add(new T.HemisphereLight(i===1?0xffdab2:0xbacfff,0x665285,1.57));
      const sun=new T.DirectionalLight(i===1?0xffba75:0xffe9da,2.22);
      sun.position.set(7,11,4);this.scene.add(sun);
      const rim=new T.DirectionalLight(i===1?0xff3d26:0x83bdff,2.4);
      rim.position.set(-6,5,-10);this.scene.add(rim);
      this.sky.replaceChildren();
      this.panorama=sky.cloneNode();
      this.panorama.style.cssText='position:absolute;will-change:transform';
      this.sky.appendChild(this.panorama);
      this.makeRoute(); this.buildScenery(); this.buildFX();
      this.cars=[0xff1324,0xffb018,0x1788ff,0xeceaf3,0x8e4afd,0x16eaca].map((color,j)=>{
        const car=window.buildRaceCar(T,color,j,j===0);this.scene.add(car);return car;
      });
      this.lateral=sim.player.x;this.boost=0;this.swing=0;
    }
    draw(dt,time,countdown,impact,mode=0,outro=0){
      const sim=this.sim,p=sim.player,c=this.camera;
      sim.cars.forEach((state,j)=>{
        const car=this.cars[j],distance=state.z-p.z;
        car.visible=distance>-5 && distance<310 && !(mode&&j===0);
        if(!car.visible)return;
        const t=this.at(state.z,state.x);
        car.position.set(t.x,t.y+.005,t.z);
        car.rotation.set(t.slope,-t.a-state.yaw,state.steer*.018,'YXZ');
        car.userData.update(dt,state.speed,state.steer,state.brake,state.boost,time,state.z);
      });
      this.updateFX(dt,p);
      this.lateral=damp(this.lateral,p.x,9,dt);
      this.boost=damp(this.boost,p.boost,6,dt);
      const portrait=clamp((1.38-c.aspect)/.9,0,1);
      const intro=(countdown/3)**2,velocity=p.speed/345;
      const back=mode?-1.85:7.38+this.boost*.45+portrait*2.15-intro*1.3-1.8*outro;
      const elev=mode?1.16:2.53+portrait*.45-intro*.95-.92*outro;
      const sweep=(p.x<0?1:-1)*outro*3.45;
      const pos=this.at(p.z-back,mode?p.x:clamp(this.lateral,-6.6,6.6)+intro*1.65+sweep,elev);
      const track=this.at(p.z+4),bend=sim.curve(p.z+15);
      const vibrate=impact*.11+velocity*.009;
      c.position.set(pos.x+vibrate*Math.sin(time*61),pos.y+vibrate*Math.cos(time*121),pos.z);
      const heading=track.a+(mode?p.yaw*.46:(p.x-this.lateral)*.064-intro*.24-Math.atan2(sweep,back))+bend*4.4;
      const pitch=track.slope-(mode ? .056 : .12+.046*portrait-.068*intro-.075*outro);
      this.swing=damp(this.swing,-p.steer*.022-bend*3.5,5,dt);
      c.rotation.set(pitch,-heading,this.swing+impact*Math.sin(56*time)*.025,'YXZ');
      c.fov=(mode?64:53)+velocity*5+this.boost*8+portrait*7;
      c.updateProjectionMatrix();
      const size=1/(2*Math.tan(c.fov*Math.PI/360)),w=this.width,h=this.height;
      const wide=Math.max(h*3.18,w*1.54),tall=Math.max(h*.95,wide*.289);
      const edge=w/(2*wide);
      const focus=mix([.31,.51,.355][this.index],[.207,.55,.212][this.index],portrait);
      const offset=clamp(focus+heading*.206,edge+.003,1-edge-.003);
      const shift=h*(.5+(pitch-track.slope)*size+track.slope*size*.75)-[.58,.681,.57][this.index]*tall;
      const pano=this.panorama.style;
      pano.width=wide+'px';pano.height=tall+'px';
      pano.transform='translate3d('+(w*.5-wide*offset)+'px,'+shift+'px,0)';
      this.renderer.render(this.scene,c);
    }
    dispose(){
      const resources=new Set();
      this.scene?.traverse(obj=>{
        if(obj.isInstancedMesh)obj.dispose();
        if(obj.geometry)resources.add(obj.geometry);
        if(obj.material){
          resources.add(obj.material);
          if(obj.material.map)resources.add(obj.material.map);
          if(obj.material.userData.map)resources.add(obj.material.userData.map);
        }
      });
      resources.forEach(obj=>obj.dispose());
      this.scene?.environment?.dispose();
      this.sky.remove();
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    }
  }
  window.RaceWorld=RaceWorld;
})();
