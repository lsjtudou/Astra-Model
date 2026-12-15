// Low graphics path. Project the same centreline, lane positions and elevations
// used by the physics. Distances are in metres until the perspective divide.
(() => {
  const sides = [-1, 1];
  const paints = ['#35b8fc', '#ffc443', '#ca7cff', '#f0f3fd', '#36e7b6'];
  const places = ['TOKYO', 'YOKOHAMA', 'HAKONE'];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

  function poly(c, color, ...xy) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(xy[0], xy[1]);
    for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
    c.fill();
  }
  function shade(c, top, bottom, ...colors) {
    const g = c.createLinearGradient(0, top, 0, bottom);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  function glow(c, x, y, w, h, color) {
    c.save();
    c.translate(x, y);
    c.scale(w, h);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, color);
    g.addColorStop(1, color.slice(0, 7) + '00');
    c.fillStyle = g;
    c.fillRect(-1, -1, 2, 2);
    c.restore();
  }

  class RaceFallback {
    constructor(canvas) {
      this.canvas = canvas;
      this.c = canvas.getContext('2d', { alpha: false });
    }

    load(sim, index, skyImage) {
      this.sim = sim;
      this.index = index;
      this.sky = skyImage;
      this.boost = this.pan = 0;
      this.light = ['#75e4ff', '#ffe1a5', '#9ddaef'][index];
      this.accent = ['#fe537f', '#ff9850', '#46c9ff'][index];
      this.heading = new Float32Array(sim.length + 1);
      for (let z = 1; z <= sim.length; z++) this.heading[z] = this.heading[z - 1] + sim.curve(z - .5);
    }

    resize(width, height, pixelRatio = 1) {
      const scale = Math.min(pixelRatio, 1900 / width, 1200 / height);
      this.w = this.canvas.width = Math.max(1, Math.round(width * scale));
      this.h = this.canvas.height = Math.max(1, Math.round(height * scale));
    }

    draw(dt, time, countdown = 0, impact = 0, cameraMode = 0) {
      const { c, w, h, sim, sky, index } = this;
      const p = sim.player;
      this.boost += (p.boost - this.boost) * (1 - Math.exp(-6 * dt));
      this.pan += (p.steer - this.pan) * (1 - Math.exp(-5 * dt));
      const zoom = 1 - .075 * p.speed / 345 - .095 * this.boost + .012 * countdown;
      const f = Math.min(.97 * h, 1.09 * w) * zoom;
      const camZ = p.z - (cameraMode ? -1.3 : 7.45);
      const camX = cameraMode ? p.x : p.x * .89 - .42 * this.pan;
      const rise = (sim.height(camZ + 28) - sim.height(camZ)) / 28;
      const camY = sim.height(camZ) + (cameraMode ? 1.03 : 2.34) * h / Math.min(h, 1.13 * w);
      const center = w / 2 + h * impact * .014 * Math.sin(time * 124);
      const horizon = h * ((cameraMode ? .466 : .416) + impact * .011 * Math.sin(time * 96)) + f * rise;
      const heading = this.heading[clamp(Math.floor(p.z), 0, sim.length)];
      const sh = Math.max(h * .77, w * .4);
      const sw = sh * sky.width / sky.height;
      // Keep the landmark in view when a narrow screen crops the panorama.
      const focus = index === 1 ? .54 : .17 + .36 * w / sw;
      const sx = clamp(focus + .068 * Math.sin(heading), w / (2 * sw), 1 - w / (2 * sw));
      c.fillStyle = '#111730';
      c.fillRect(0, 0, w, h);
      c.drawImage(sky, w / 2 - sw * sx, Math.min(0, horizon - sh * [.59, .64, .54][index]), sw, sh);
      this.road = shade(c, horizon, h, ['#5e639b', '#ac766b', '#476c90'][index], '#28293e', '#181a28', '#11131f');

      // Integrate curvature at fixed world intervals. Align strips with lane
      // paint so dashed lines, lights and barriers keep their world positions.
      let angle = -sim.curve(p.z + 16) * 21 - .018 * this.pan;
      let x = -camX, z = camZ + .7;
      const points = [];
      const project = (at, lateral) => {
        const s = f / (at - camZ);
        return { z: at, x: center + lateral * s, y: horizon + (camY - sim.height(at)) * s, s };
      };
      for (;;) {
        points.push(project(z, x));
        if (z > camZ + 304) break;
        const dz = 4 - (z % 4 + 4) % 4;
        const bend = sim.curve(z + dz * .5) * dz;
        x += (angle + bend * .5) * dz;
        z += dz;
        angle += bend;
      }
      for (let i = points.length - 2; i >= 0; --i) this.strip(points[i], points[i + 1]);

      const cars = sim.rivals.slice();
      if (!cameraMode) cars.push(p);
      cars.sort((a, b) => b.z - a.z);
      for (const car of cars) {
        const rear = car.z - 2;
        if (rear < camZ + 1 || rear > camZ + 300) continue;
        const i = points.findIndex(v => v.z > rear);
        const a = points[i - 1], b = points[i];
        const t = (rear - a.z) / (b.z - a.z);
        const axis = (a.x - center) / a.s * (1 - t) + (b.x - center) / b.s * t;
        const pos = project(rear, axis + car.x - car.yaw * 1.85);
        const yaw = car.yaw + ((b.x - center) / b.s - (a.x - center) / a.s) / (b.z - a.z);
        this.vehicle(car, pos, (yaw - (pos.x - center) / f) * 385 / (1 + 3.85 / (rear - camZ)), time);
      }
    }

    strip(a, b) {
      const { c, index, w, h } = this;
      const n = b.z / 4;
      // Form a ribbon between projected cross-sections at given offsets and heights.
      const band = (color, x1, x2, y1 = 0, y2 = y1) => poly(c, color,
        a.x + x1 * a.s, a.y - y1 * a.s + .65, a.x + x2 * a.s, a.y - y2 * a.s + .65,
        b.x + x2 * b.s, b.y - y2 * b.s, b.x + x1 * b.s, b.y - y1 * b.s);
      if (b.y > h + a.s * 1.4) return;
      band(this.road, -8.5, 8.5);
      if (a.y > b.y) {
        if (n % 3 === 0) for (const l of [-4, 0, 4]) band('#cddded', l - .082, l + .082);
        if (b.s > 8) for (const l of [-6, -2, 2, 6]) {
          band('#09091930', l - 1, l - .61);
          band('#09091930', l + .62, l + .99);
        }
        if (b.z === this.sim.length || a.z === this.sim.length) {
          for (let j = -8; j < 8; j++) band((n + j) % 2 ? '#f6f4ff' : '#0e101c', j, j + 1);
        }
      }
      const bend = this.sim.curve(b.z);
      for (const d of sides) {
        if (d * (b.x + d * b.s * 5.7 - w / 2) > w / 2 && d * (a.x + d * a.s * 5.7 - w / 2) > w / 2) continue;
        if (index === 2 && n % 3 === 0 && n % 17 < 10) {
          const tx = b.x + d * b.s * (13 + 2 * Math.sin(n));
          const height = b.s * (5.2 + 2.6 * Math.cos(n * 13));
          for (let j = 1; j <= 8; ++j) {
            const r = .026 * height * (j + 1), y = b.y - height * (1 - .125 * j);
            poly(c, j % 3 ? '#081a31' : '#0c2340', tx, y - height * .32, tx - r, y,
              tx - r * .4, y - .047 * height, tx, y, tx + r * .62, y - .04 * height, tx + r, y);
          }
        }
        if (n % 8 === 2) this.lamp(b, d);
        band('#e7eaf6', d * 7.42, d * 7.54);
        band('#1a2037', d * 7.98, d * 7.98, 0, 1.04);
        band(n % 2 ? '#424963' : '#353b56', d * 8, d * 8, .24, .87);
        band(this.light, d * 8, d * 8, .92, 1.02);
        band(n % 2 ? this.accent : '#eaeefa', d * 7.68, d * 7.96);
        if (d * bend < -.0017 && n % 3 === 0) {
          c.save();
          c.translate(b.x + d * b.s * 8.06, b.y - b.s);
          c.scale(-d * b.s, b.s);
          c.fillStyle = '#161326';
          c.fillRect(-.74, -1.56, 1.48, 1.56);
          poly(c, '#ffb950', -.55, -1.46, 0, -1.46, .61, -.78, 0, -.1, -.55, -.1, .06, -.78);
          c.restore();
        }
      }
      if (b.z === this.sim.length || (b.z > 0 && b.z % 580 === 128)) this.gate(b, b.z === this.sim.length);
    }

    lamp(p, d) {
      const { c } = this;
      c.save();
      c.translate(p.x, p.y);
      c.scale(d * p.s, p.s);
      glow(c, 6.8, 0, .9, .78, this.light + '44');
      poly(c, '#383854', 8.46, 0, 8.3, -6.25, 7.8, -6.77, 6, -6.84,
        6, -6.68, 7.74, -6.58, 8.12, -6.12, 8.23, 0);
      c.fillStyle = this.light;
      c.fillRect(8.11, -6.12, .034, 5.2);
      glow(c, 6.38, -6.68, 1.81, 1.56, this.light + 'cc');
      glow(c, 6.38, -6.68, 2.42, .17, this.light);
      c.fillStyle = '#fff';
      c.fillRect(5.9, -6.78, .95, .16);
      c.restore();
    }

    gate(p, finish) {
      const { c } = this;
      c.save();
      c.translate(p.x, p.y);
      c.scale(p.s / 100, p.s / 100);
      c.fillStyle = '#202238';
      for (const d of sides) c.fillRect(d * 825 - 17, -696, 34, 700);
      c.fillRect(-850, -686, 1700, 54);
      c.fillStyle = finish ? '#f7413c' : '#08776d';
      c.fillRect(-391, -764, 782, 196);
      c.strokeStyle = '#eaffff';
      c.lineWidth = 4;
      c.strokeRect(-380, -753, 760, 174);
      c.fillStyle = '#fff';
      c.font = 'italic 900 93px Arial, sans-serif';
      c.textAlign = 'center';
      c.fillText(finish ? 'FINISH' : '↑  ' + places[this.index] + '  ↑', 0, -634);
      c.restore();
    }

    vehicle(car, p, side, time) {
      const { c } = this;
      const color = car === this.sim.player ? '#fa303e' : paints[car.id] || paints[0];
      const lean = clamp(side, -176, 176);
      c.save();
      c.translate(p.x, p.y);
      c.scale(p.s / 100, p.s / 100);
      glow(c, lean * .32, -6, 153 + Math.abs(lean) * .4, 39, '#03040a');
      const roof = lean * .46;
      const body = shade(c, -98, -10, '#ffd3d0', color, '#70142c', color, '#240d23');
      const glass = shade(c, -136, -91, '#649ad6', '#192a49', '#0b0c1a');
      for (const d of sides) {
        c.fillStyle = '#090912';
        c.fillRect(d * 84 - 15, -41, 30, 41);
        if (lean * d > 0) {
          c.save();
          c.scale(d, 1);
          const u = Math.abs(lean);
          poly(c, color, 68, -23, 82, -93, 60 + u * .46, -139, 68 + u * .58, -137,
            80 + u * .83, -106, 72 + u, -99, 76 + u, -63, 93, -12);
          poly(c, glass, 72 + u * .13, -94, 63 + u * .5, -134, 66 + u * .57, -133, 78 + u * .78, -106);
          poly(c, '#130f2b99', 83, -91, 82 + u * .83, -105, 72 + u, -99, 76 + u, -63, 93, -12);
          poly(c, color, 96, -51, 73 + u, -86, 91 + u * .64, -57, 94, -19);
          poly(c, '#100e1e', 91, -21, 76 + u, -69, 76 + u, -61, 93, -12);
          for (const front of [0, 1]) {
            c.save();
            c.translate(front ? 76 + u * .85 : 98 + u * .16, front ? -70 : -35);
            c.scale(u * .005, front ? .8 : 1);
            for (const [r, paint] of [[29, '#080811'], [21, '#8096b0'], [18, '#1a1b29'], [8, '#58657e']]) {
              c.fillStyle = paint;
              c.beginPath(); c.arc(0, 0, r, 0, 2 * Math.PI); c.fill();
            }
            c.restore();
          }
          c.restore();
        }
        c.fillStyle = color;
        c.fillRect(lean * .6 + d * 94 - 10, -106, 21, 8);
      }
      poly(c, color, -97, -86, roof - 64, -139, roof + 60, -139, 96, -86);
      poly(c, glass, -81, -94, roof - 60, -134, roof + 57, -134, 81, -94);
      poly(c, '#ffd3c5', roof - 63, -139, roof + 54, -139, roof + 64, -135, roof - 63, -137);
      poly(c, body, -99, -16, -102, -78, -87, -96, 87, -96, 101, -80, 99, -16, 84, -9, -80, -9);
      poly(c, '#12101c', -97, -81, 97, -81, 92, -55, -91, -55);
      poly(c, '#100f1a', -98, -24, -57, -29, 57, -29, 98, -24, 94, -11, -94, -11);
      if (car.id !== 1) {
        c.fillStyle = '#151526';
        for (const d of sides) c.fillRect(d * 67 - 5, -109, 10, 22);
        poly(c, '#100f1a', -107, -115, 107, -115, 104, -104, -104, -104);
        c.fillStyle = '#897d9d';
        c.fillRect(-104, -115, 208, 2);
      }
      c.fillStyle = '#151323';
      c.fillRect(-28, -54, 56, 26);
      c.fillStyle = '#e6e4df';
      c.fillRect(-21, -51, 42, 18);
      c.fillStyle = '#111527';
      c.font = '900 10px Arial, sans-serif';
      c.textAlign = 'center';
      c.fillText('SHIFT', 0, -38);
      for (const d of sides) {
        const x = d * 66;
        glow(c, x, 8, 43, 40, car.boost ? '#2894ffcf' : car.brake ? '#ff1928aa' : '#ff162546');
        glow(c, x, -68, 64, 36, car.brake ? '#ff2318' : '#fe0e288e');
        glow(c, x, -68, 93, 3.4, '#ff5b33');
        for (const dx of [-14, 14]) {
          c.fillStyle = '#ff2b26';
          c.beginPath(); c.arc(x + dx, -68, 11.7, 0, 2 * Math.PI); c.fill();
          c.fillStyle = car.brake ? '#fffbd9' : '#ffb282';
          c.beginPath(); c.arc(x + dx, -68, 8.4, 0, 2 * Math.PI); c.fill();
          c.fillStyle = car.brake ? '#ff6443' : '#a11120';
          c.beginPath(); c.arc(x + dx, -68, 5, 0, 2 * Math.PI); c.fill();
        }
        c.fillStyle = '#aaa6bd';
        c.fillRect(x - 10, -23, 20, 11);
        c.fillStyle = '#080710';
        c.fillRect(x - 8, -21, 16, 8);
        if (car.boost) {
          const len = 54 + Math.sin(time * 74 + d) * 8;
          glow(c, x, 2, 29, len, '#36caff');
          poly(c, shade(c, -16, len, '#ffffff', '#43efff', '#1670ff00'),
            x - 10, -19, x + 10, -19, x * 1.23 - lean * .2, len);
        }
        if (car.drift > .1) {
          c.globalAlpha = car.drift * .58;
          for (let k = 0; k < 4; k++) {
            const a = (time * 2.4 + k * .25) % 1;
            glow(c, d * (81 + a * 63) - lean * a * .38, -8 + 41 * a, 48 + 56 * a, 27 + 53 * a, '#b7dafd88');
          }
          c.globalAlpha = 1;
        }
      }
      c.restore();
    }

    dispose() { this.sky = this.sim = this.heading = null; }
  }
  window.RaceFallback = RaceFallback;
})();
