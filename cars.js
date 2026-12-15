// The road cars share a single indexed surface per car. Vertex attributes carry
// paint finish, light intensity and wheel membership into the standard shader.
(() => {
  const TAU = Math.PI * 2;
  const axle = 1.39, tire = .338, hub = .866;
  const textures = new Map();

  function texture(T, name, sample) {
    if (textures.has(name)) return textures.get(name);
    const width = 256, height = 128;
    const pixels = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      const value = sample((i % width + .5) / width * 2 - 1, (Math.floor(i / width) + .5) / height * 2 - 1);
      const rgba = typeof value === 'number' ? [1,1,1,value] : value;
      for(let j=0;j<4;j++) pixels[i*4+j]=Math.round(255*Math.min(1,Math.max(0,rgba[j])));
    }
    const map = new T.DataTexture(pixels, width, height);
    map.magFilter = map.minFilter = T.LinearFilter;
    map.needsUpdate = true;
    textures.set(name, map);
    return map;
  }

  window.buildRaceCar = function (T, color, variant = 0, player = false) {
    const car = new T.Group();
    const positions = [], colors = [], surfaces = [], indices = [];
    const state = { value: new T.Vector3() }; // wheel rotation, steering angle, brake
    const metres = { value:0 };
    const style = variant % 3;
    const paint = new T.Color(color);
    const finish = (hex, rough = .38, metal = .2, light = 0) =>
      [...new T.Color(hex).toArray(), rough, metal, light];
    const coat = factor => finish(paint.clone().multiplyScalar(factor), .213, .31, .115);
    const body = coat(1), edge = coat(1.32), deep = coat(.57);
    const glass = finish(0x0a1224, .13, .36);
    const voidBlack = finish(0x03040b, .85, 0), carbon = finish(0x121420, .44, .3);
    const graphite = finish(0x262838, .32, .43), alloy = finish(0xafb5c7, .28, .82);
    const ruby = finish(0x75051a, .26, .26, .4), red = finish(0xff0719, .31, 0, -1);
    const led = finish(0xff7352, .35, 0, -1.36), white = finish(0xfff6da, .6, 0, .72);
    let onWheel = 0;
    function vertex(p, m) {
      positions.push(...p);
      colors.push(m[0], m[1], m[2]);
      surfaces.push(m[3], m[4], m[5], onWheel);
      return positions.length / 3 - 1;
    }
    function panel(m, ...points) {
      const a = vertex(points[0], m);
      vertex(points[1], m);
      for (let i = 2; i < points.length; i++) indices.push(a, a + i - 1, vertex(points[i], m));
    }
    // Join rows of points into a continuous, smoothly shaded mesh.
    function loft(m, rows) {
      const w = rows[0].length;
      rows.forEach((line, j) => line.forEach((p, i) => {
        const k = vertex(p, m);
        if (j && i) indices.push(k - w - 1, k - w, k, k - w - 1, k, k - 1);
      }));
    }
    function prism(m, a, b) {
      panel(m, ...a);
      panel(m, ...b);
      for (let i = 0; i < a.length; i++) {
        const j = (i + 1) % a.length;
        panel(m, a[i], a[j], b[j], b[i]);
      }
    }
    function box(m, x, y, z, w, h, d) {
      const end = f => [[x-w/2, y-h/2, f], [x+w/2, y-h/2, f], [x+w/2, y+h/2, f], [x-w/2, y+h/2, f]];
      prism(m, end(z - d/2), end(z + d/2));
    }
    const steps = (n, fn) => Array.from({length:n+1}, (_, i) => fn(i / n));
    const front = (m, z, points) => panel(m, ...points.map(([x,y]) => [x, y, z]));
    const side = (m, x, points, width) => {
      const rim = f => points.map(([y,z]) => [f,y,z]);
      if (width) prism(m, rim(x), rim(x + width));
      else panel(m, ...rim(x));
    };
    const ring = (m, x, y, path) => loft(m, steps(player ? 32 : 16, t =>
      path.map(([r,z]) => [x + r * Math.cos(TAU*t), y + r * Math.sin(TAU*t), z])));

    // The fender curves are sampled at the same angles as the rolled lips.
    const sides = [-1, 1], n = player ? 16 : 8;
    const arch = (f, r) => steps(n, t => [f*axle - r*Math.cos(Math.PI*t), tire + r*Math.sin(Math.PI*t)]);
    const stations = [[-2.24,tire],[-2.14,tire],[-1.93,tire], ...arch(-1,.37),
      [-.86,tire],[-.46,tire],[0,tire],[.57,tire],[.84,tire], ...arch(1,.37),
      [1.96,tire],[2.12,tire],[2.19,tire]];
    const width = z => .938 + .067*Math.exp(-(((Math.abs(z)-axle)/.56)**2))
                       - .1*Math.max(0, (Math.abs(z)-1.96)/.28)**2;
    const height = z => .867 + .02*z - .116*Math.max(0, (-z-1.28)/.96)**2;
    box(voidBlack, 0, .315, 0, 1.51, .29, 4.27);
    for (const s of sides) {
      const sections = stations.map(([z,bottom]) => {
        const w = width(z) * s, h = height(z);
        const shoulder = h + .023 + .07*Math.exp(-(((z+axle)/.62)**2));
        return [[0,h,z], [w*.66,h-.008,z], [w*.75,h-.016,z], [w*.84,shoulder,z],
          [w*.915,shoulder-.009,z], [w*.974,shoulder-.043,z], [w,shoulder-.11,z],
          [w*1.003,Math.max(shoulder-.155,bottom+.016),z], [w*.985,bottom,z]];
      });
      loft(body,sections);
      for (const row of [sections[0],sections[sections.length-1]]) {
        panel(body,[0,tire,row[0][2]],...row);
      }
      for (const f of sides) {
        const rim = arch(f, .37);
        loft(voidBlack, rim.map(([z,y]) => [[s*.7,y,z],[s*width(z),y,z]]));
        loft(body, rim.map(([z,y],i) => {
          const a = Math.PI*i/n, x = width(z);
          return [[s*(x-.024),y,z], [s*(x+.023),y,z],
            [s*(x+.02),y+.031*Math.sin(a),z-.031*Math.cos(a)],
            [s*(x-.018),y+.076*Math.sin(a),z-.076*Math.cos(a)]];
        }));
      }
      const skirt = z => [[s*.9,.42,z],[s*.936,.34,z],[s*.946,.203,z],[s*.999,.15,z],[s*.944,.13,z]];
      loft(deep, [skirt(-1.025),skirt(1.025)]);
      box(carbon,s*.96,.125,0,.115,.051,2.05);
      for (const f of sides) {
        const bumper = z => [[s*.87,.4,z],[s*width(z),.34,z],[s*(width(z)-.015),.16,z],[s*.74,.16,z]];
        loft(deep, [bumper(f*1.758),bumper(f*1.98),bumper(f*2.18),bumper(f<0?-2.24:2.19)]);
      }

      // Greenhouse, pillars and an inset side window with a fixed quarter glass.
      const cabin = [
        [-1.24,.85,.752],[-1.12,.925,.738],[-.56,1.216,.611],[-.425,1.265,.6],
        [-.15,1.292,.608],[.35,1.295,.607],[.58,1.264,.618],[.68,1.227,.63],
        [1.32,.944,.75],[1.48,.882,.79]
      ];
      const windowLine = cabin.map(([z,h,w]) => [[0,h,z],[s*w*.84,h-.015,z],[s*w,h-.035,z]]);
      loft(glass, windowLine.slice(0,4));
      loft(body, windowLine.slice(3,7));
      loft(glass,windowLine.slice(6));
      loft(body,cabin.map(([z,h,w]) => [[s*w,h-.035,z],[s*(w+.038),h-.053,z],
        [s*(w+.054),h-.077,z],[s*(.806 + .012*z),.829,z]]));
      const pane = (y,z,d=0) => [s*(.831-(y-.864)*.437 + .012*z+d),y,z];
      const profile = [[.871,-1.102],[.923,-.991],[1.173,-.504],[1.205,-.403],[1.2,.489],[1.137,.675],[.887,1.067]];
      panel(carbon,...profile.map(([y,z])=>pane(y,z)));
      panel(glass,...profile.map(([y,z])=>pane(.879+(y-.87)*.925,z*.945,.004)));
      panel(carbon,pane(.874,.308,.008),pane(1.2,.246,.008),pane(1.2,.304,.008),pane(.875,.375,.008));
      box(carbon,s*.866,.932,-.864,.174,.042,.068);
      box(body,s*.984,.969,-.889,.186,.083,.119);
      box(glass,s*.984,.965,-.827,.169,.056,.006);
      if (player) {
        box(carbon,s*.978,.692,.537,.017,.041,.162);
        box(edge,s*.989,.701,.537,.012,.014,.133);
        side(deep,s*.972,[[.67,.763],[.609,.857],[.365,.939],[.371,.785]]);
        for (const z of [-.874,.687]) {
          loft(deep, [.362,.57,.77,.836].map((y,i) => [z,z+.009].map(v =>
            [s*(width(v)*[.987,1,1.005,.986][i]),y,v-.061*(i===0)])));
        }
      }
    }

    // Nose and the splitter.
    front(body,-2.241,[[-.811,.69],[.811,.69],[.873,.596],[.874,.19],[-.874,.19],[-.873,.596]]);
    front(voidBlack,-2.247,[[-.539,.42],[.539,.42],[.424,.181],[-.424,.181]]);
    box(carbon,0,.138,-2.197,1.88,.046,.183);
    for (const s of sides) {
      front(carbon,-2.248,[[s*.861,.638],[s*.447,.638],[s*.533,.482],[s*.861,.495]]);
      front(white,-2.25,[[s*.84,.603],[s*.491,.6],[s*.537,.536],[s*.84,.535]]);
    }
    // Trunk, smoked tail panel and sculpted rear apron.
    const across = (y,z,w) => [[-w+.089,y,z-.075],[-w+.135,y,z-.022],[-w*.76,y,z],
      [0,y,z+.006],[w*.76,y,z],[w-.135,y,z-.022],[w-.089,y,z-.075]];
    const tail = [[.911,2.174,.948],[.917,2.198,.953],[.899,2.22,.951],[.839,2.228,.939],[.587,2.215,.932],
      [.56,2.24,.955],[.521,2.257,.966],[.394,2.252,.957],[.337,2.221,.944],
      [.204,2.183,.926],[.165,2.14,.913]];
    loft(body,tail.map(([y,z,w]) => across(y,z,w)));
    for (const s of sides) {
      loft(body,tail.map(([y,z,w]) => {
        const falloff=Math.max(0,y-.81);
        return [[s*(w-.089),y,z-.075],[s*w,y-falloff*.49,z-.118],[s*(w+.014),y-falloff*.72,1.94]];
      }));
    }
    const bezel = [[-.921,.794],[-.876,.836],[.876,.836],[.921,.794],[.9,.623],[.828,.588],[-.828,.588],[-.9,.623]];
    prism(carbon,bezel.map(([x,y])=>[x,y,2.175]),bezel.map(([x,y])=>[x,y,2.236]));
    front(voidBlack,2.238,bezel.map(([x,y])=>[x*.98,.714+(y-.714)*.885]));
    for (const s of sides) {
      if (style === 0) {
        for (const [offset,r] of [[.756,.111],[.527,.094]]) {
          const x=s*offset, y=.712;
          ring(graphite,x,y,[[r+.011,2.238],[r+.004,2.25],[r,2.253]]);
          ring(ruby,x,y,[[r,2.253],[r*.91,2.257],[0,2.257]]);
          ring(red,x,y,[[r*.95,2.258],[r*.53,2.26]]);
          ring(led,x,y,[[r*.815,2.261],[r*.655,2.261]]);
          ring(ruby,x,y,[[r*.47,2.261],[r*.34,2.264]]);
          if (player) ring(graphite,x,y,[[r*.275,2.265],[0,2.265]]);
        }
      } else {
        for (let i=0; i<3; i++) {
          if (style===1) {
            box(red,s*(.49+i*.145),.711,2.243,.078,.167,.014);
            box(led,s*(.48+i*.145),.711,2.252,.022,.144,.005);
          } else {
            box(i===1 ? led : red,s*.63,.713+(i-1)*.061,2.245,.469,.029,.012);
          }
        }
      }
      box(graphite,s*.369,.711,2.245,.048,.093,.012);
      box(alloy,s*.369,.693,2.252,.042,.024,.008);
      box(deep,s*.754,.427,2.251,.224,.063,.012);
      box(ruby,s*.784,.427,2.26,.15,.044,.012);
      box(graphite,s*.677,.427,2.259,.063,.044,.012);
      box(alloy,s*.677,.427,2.267,.048,.03,.006);
      loft(deep,[.376,.388].map(y=>[[s*.277,y,2.255],[s*.678,y,2.255],[s*.888,y,2.246]]));
    }
    // Three diagonal slashes form the trunk emblem.
    for (let i=-1; i<2; i++) {
      const x=i*.053;
      front(i===1 ? red : alloy,2.245,[[x-.041,.68],[x-.006,.68],[x+.041,.75],[x+.006,.75]]);
    }
    box(deep,0,.434,2.263,.548,.211,.014);
    box(carbon,0,.433,2.275,.49,.172,.015);
    box(voidBlack,0,.432,2.284,.455,.141,.006);
    if (player) {
      // A small bitmap alphabet keeps the embossed plate legible at oblique angles.
      const letters = [[17,25,25,21,19,19,17],[31,4,4,4,4,4,31],[15,16,16,23,17,17,15],
        [17,17,17,31,17,17,17],[31,4,4,4,4,4,4],[31,1,2,4,8,8,8]];
      letters.forEach((letter,k) => letter.forEach((mask,r) => {
        for (let i=0;i<5;i++) if (mask & (16>>i)) {
          const x=(6*k+i-18.5+(k===5?3:0))*.0103, y=.433+(3-r)*.013;
          front(white,2.289,[[x-.0052,y-.0066],[x+.0052,y-.0066],[x+.0052,y+.0066],[x-.0052,y+.0066]]);
        }
      }));
      for (const s of sides) box(alloy,s*.218,.433,2.288,.009,.009,.004);
    }
    front(voidBlack,2.227,[[-.884,.128],[-.831,.309],[-.507,.315],[-.426,.283],
      [.426,.283],[.507,.315],[.831,.309],[.884,.128]]);
    box(carbon,0,.104,2.138,1.809,.044,.283);
    for (const x of [-.451,-.296,-.138,.138,.296,.451]) {
      side(graphite,x,[[.093,2.04],[.26,2.235],[.272,2.271],[.152,2.303],[.066,2.291]],.017);
    }
    for (const s of sides) {
      const x=s*.674;
      ring(graphite,x,.206,[[.105,2.216],[.104,2.273],[.091,2.309]]);
      ring(alloy,x,.206,[[.091,2.309],[.076,2.31]]);
      ring(voidBlack,x,.206,[[.076,2.31],[.068,2.26],[0,2.26]]);
    }

    // Wing on twin swept pylons. The alternate bodies use a ducktail and a low wing.
    const lift = [1.211,.942,1.08][style], span = [1.016,.84,.916][style];
    for (const s of sides) {
      side(carbon,s*.535,[[.899,1.734],[.899,2.018],[lift,2.091],[lift,1.979]],s*.041);
      if (style!==1) {
        side(carbon,s*span,[[lift-.07,1.827],[lift+.036,1.849],[lift+.111,2.195],
          [lift-.019,2.209],[lift-.063,2.015]],s*.025);
        side(edge,s*(span+.026),[[lift+.029,1.856],[lift+.094,2.184],[lift+.069,2.184]]);
      }
    }
    side(style===1 ? body : carbon,-span,[[lift,1.839],[lift+.034,1.861],
      [lift+.069,2.158],[lift+.029,2.158]],span*2);
    box(graphite,0,lift+.069,2.153,2*span,.013,.016);
    box(red,0,lift+.049,2.161,.457,.014,.005);

    onWheel=1;
    const rubber=finish(0x11121a,.84,0);
    for (const s of sides) for (const f of sides) {
      const point = (r,x,a) => [s*(hub+x),tire+r*Math.cos(a), f*axle+r*Math.sin(a)];
      const wheel = (m,path) => loft(m, steps(player ? 32 : 16, t=>path.map(([r,x])=>point(r,x,t*TAU))));
      wheel(rubber, [[0,-.132],[.3,-.132],[.337,-.111],[tire,.107],[.324,.132],[.279,.141],[.241,.137]]);
      wheel(alloy,[[.254,.139],[.243,.147],[.232,.142],[.222,.111]]);
      wheel(voidBlack,[[.224,.111],[0,.107]]);
      if (player) {
        wheel(graphite,[[.189,.112],[0,.112]]);
        wheel(alloy,[[.061,.132],[.047,.149],[0,.149]]);
      }
      for (let i=0;i<6;i++) {
        const a=i*TAU/6;
        panel(style===1 ? alloy : graphite, point(.035,.134,a-.4),point(.235,.142,a-.047),
          point(.235,.142,a+.15),point(.035,.134,a+.42));
        if (player) panel(alloy,point(.046,.137,a-.4),point(.235,.143,a-.047),
          point(.235,.143,a-.016),point(.046,.137,a-.24));
      }
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    geometry.setAttribute('finish',new T.Float32BufferAttribute(surfaces,4));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();

    const material = new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide});
    material.onBeforeCompile = shader => {
      shader.uniforms.motion=state;
      shader.uniforms.metres=metres;
      const params='uniform vec3 motion; uniform float metres; varying vec3 vFinish; varying vec3 chassis;\n';
      shader.vertexShader=params+'attribute vec4 finish;\n'+shader.vertexShader
        .replace('#include <beginnormal_vertex>', `
          #include <beginnormal_vertex>
          vFinish=finish.xyz;
          chassis=position;
          vec3 pos = position;
          if (finish.w>0.5) {
            vec3 center = vec3(sign(pos.x)*${hub},${tire},sign(pos.z)*${axle});
            vec2 cs=vec2(cos(motion.x),sin(motion.x));
            mat2 spin=mat2(cs.x,-cs.y,cs.y,cs.x);
            pos-=center;
            pos.yz=spin*pos.yz;
            objectNormal.yz=spin*objectNormal.yz;
            if(center.z<0.0){
              cs=vec2(cos(motion.y),sin(motion.y));
              mat2 turn=mat2(cs.x,cs.y,-cs.y,cs.x);
              pos.xz=turn*pos.xz;
              objectNormal.xz=turn*objectNormal.xz;
            }
            pos+=center;
          }
        `).replace('#include <begin_vertex>', 'vec3 transformed = pos;');
      shader.fragmentShader=params+shader.fragmentShader
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vFinish.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vFinish.y;')
        .replace('#include <emissivemap_fragment>',`
          float power=vFinish.z<0.0 ? -vFinish.z*(1.35+motion.z*2.8) : vFinish.z;
          totalEmissiveRadiance=diffuseColor.rgb*power;
          // Street lamps sweep across the glass and clear coat every 32 m.
          if (vFinish.x<.23) {
            float glass=1.-step(.16,vFinish.x);
            float rim=smoothstep(.50,.92,abs(chassis.x));
            float lamp=mod(metres-chassis.z*3.+1.8*abs(chassis.x)+3.,32.)-16.;
            float band=exp(-lamp*lamp*.44);
            float upper=smoothstep(.74,1.14,chassis.y);
            float streak=smoothstep(.48,.49,abs(chassis.x+.11*chassis.z))*.036;
            totalEmissiveRadiance+=vec3(.52,.72,1.)*(
              (.24*band+.018)*(.35+rim)*upper+
              (.05*pow(upper,4.)+streak)*glass);
            totalEmissiveRadiance+=mix(vec3(.22,.006,.03),vec3(.01,.06,.21),
              step(0.,chassis.x))*rim*rim*(.24+band);
          }
        `);
    };
    const model=new T.Mesh(geometry,material);
    car.add(model);

    function plane(w,h,y,z,map,color,opacity,flat=false) {
      const shadow=color===0;
      const mat = new T.MeshBasicMaterial({map,color,opacity,transparent:true,depthWrite:false,
        blending:shadow?T.NormalBlending:T.AdditiveBlending, toneMapped:false});
      const mesh = new T.Mesh(new T.PlaneGeometry(w,h),mat);
      if (flat) mesh.rotation.x=-Math.PI/2;
      mesh.position.set(0,y,z);
      if(!shadow) mesh.renderOrder=1;
      car.add(mesh);
      return mesh;
    }
    plane(2.8,5.72,.022,0,texture(T,'shadow',(x,y)=>
      Math.exp(-1.48*((x*1.24)**8+(y*1.139)**10))*1.16),0,.89,true);
    const lampMap=texture(T,'tail',(x,y)=>{
      const a=Math.abs(x)*1.8-.64,b=y*.56;
      return .55*Math.exp(-7*a*a-15*b*b)+.33*Math.exp(-3*a*a-600*b*b)
        + .55*Math.exp(-64*(Math.abs(a)-.113)**2-87*b*b);
    });
    const bloom=plane(3.6,1.12,.699,2.29,lampMap,0xff142a,.5);
    const puddle=plane(3.6,2.85,.027,2.22,texture(T,'puddle',(x,y)=>
      Math.exp(-39*(Math.abs(x)-.36)**2-4.2*y*y)),0xff1725,.24,true);
    const jets=[];
    if (player) {
      const fire=texture(T,'jet',(x,y)=>{
        const d=(y+1)*.5;
        const r=x/(.90-d*.70);
        const core=Math.exp(-10*r*r-3*d*d);
        const flame=Math.exp(-3*r*r)*(1-d*d);
        return [.12+core,.33+core,.99,(flame+.23*core)*Math.min(1,10*d)];
      });
      for(const s of sides) {
        const jet=plane(.64,1,.206,2.31,fire,0xffffff,1);
        jet.material.side=T.DoubleSide;
        jet.rotation.x=1.68;
        jet.position.x=s*.674;
        jets.push(jet);
      }
    }
    let roll=0;
    car.userData.update=(dt, speedKmh, steer=0, brake=0, boost=0, timeSec=0, distance=0) => {
      metres.value=distance;
      roll=(roll+dt*speedKmh/(3.6*tire))%TAU;
      state.value.set(roll,steer*.327,+brake);
      bloom.material.opacity=.67+.5*brake;
      puddle.material.opacity=.25+.22*brake+.47*boost;
      puddle.material.color.setRGB(1-.9*boost,.009+.27*boost,.017+.98*boost);
      for (const jet of jets) {
        jet.visible=boost>.015;
        if (!jet.visible) continue;
        const length=(1.54+.24*Math.sin(timeSec*92+jet.position.x*2))*boost;
        jet.scale.y=length;
        jet.position.z=2.304+length*.416;
        jet.position.y=.206-length*.046;
        jet.material.opacity=boost*1.65;
      }
    };
    car.userData.update(0,0);
    return car;
  };
})();
