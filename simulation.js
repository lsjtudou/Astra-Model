// NIGHTSHIFT · Distance along the centreline is in metres, speed is in km/h.
(() => {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const ease = (from, to, rate, dt) => to + (from - to) * Math.exp(-rate * dt);
  const lanes = [-6, -2, 2, 6];
  const shift = [0, 60, 108, 159, 204, 248, 296, 350];
  const edge = 6.92;
  const carLength = 4.48;

  // Bends specify start, end and total change in heading (positive = right).
  // A sin² profile joins the straight segments with zero curvature and slope.
  const courses = [
    {
      length: 3600,
      bends: [
        [245, 615, -.43], [680, 1060, .77], [1150, 1490, .35],
        [1600, 2060, -1], [2120, 2380, -.36], [2510, 2940, .94], [3020, 3320, -.27]
      ],
      hills: [[180, 1220, 7], [1350, 2200, 4], [2340, 3260, 7]]
    },
    {
      length: 4400,
      bends: [
        [190, 540, .5], [610, 1080, -1.06], [1230, 1480, -.35], [1510, 2040, 1.42],
        [2110, 2370, -.68], [2420, 2720, .73], [2840, 3240, -.99],
        [3280, 3530, -.31], [3640, 3960, .88], [3990, 4200, -.14]
      ],
      hills: [[150, 1380, 14], [1450, 2290, 7], [2360, 3930, 18]]
    },
    {
      length: 5200,
      bends: [
        [190, 455, -.62], [460, 835, 1.14], [885, 1225, -1.1], [1320, 1640, .92],
        [1650, 1850, .54], [1960, 2410, -1.49], [2460, 2740, .94], [2800, 3030, -.74],
        [3100, 3460, 1.17], [3540, 3980, -1.47], [4110, 4470, 1.19],
        [4500, 4820, -1.01], [4860, 5050, .53]
      ],
      hills: [[90, 970, 12], [980, 2260, 18], [2300, 3120, 11], [3140, 4200, 15], [4210, 5010, 10]]
    }
  ];

  function profile(segments, z) {
    for (const [start, end, peak] of segments) {
      if (z < start) break;
      if (z < end) return peak * Math.sin(Math.PI * (z - start) / (end - start)) ** 2;
    }
    return 0;
  }

  function car(x, z) {
    return {
      x, z, vx: 0, speed: 0, steer: 0, yaw: 0, brake: 0, boost: 0, drift: 0,
      prevZ: z, finishTime: Infinity
    };
  }

  class RaceSim {
    constructor(index = 0) {
      const course = courses[index];
      this.index = index;
      this.length = course.length;
      this.bends = course.bends.map(([a, b, angle]) => [a, b, 2 * angle / (b - a)]);
      this.hills = course.hills;
      this.time = this.topSpeed = this.driftTime = this.crashCooldown = this.wall = 0;
      this.position = 6;
      this.finished = false;
      this.player = { ...car(-2, 0), nitro: .65, slip: 0, gear: 1, rpm: .15 };
      this.rivals = [2, 0, 3, 1, 2].map((lane, id) => ({
        ...car(lanes[lane], 5 + 6 * id), id, lane, decideAt: 3 + .57 * id,
        boostAt: 6 + (id * 5) % 9, boostUntil: 0, passed: false
      }));
      this.cars = [this.player, ...this.rivals];
    }

    curve(z) { return profile(this.bends, z); }
    height(z) { return profile(this.hills, z); }

    hit(events) {
      if (this.crashCooldown > 0) return;
      this.crashCooldown = .6;
      events.push('crash');
    }

    drive(dt, input, events) {
      const p = this.player;
      const bend = this.curve(p.z);
      const steer = clamp(input.steer || 0, -1, 1);
      p.steer = ease(p.steer, steer, 13, dt);
      p.brake = input.brake ? 1 : 0;
      // A slide needs a steering input to start. Once committed to a bend,
      // the player can hold the drift and feather the steering to exit.
      const slide = input.drift && p.speed > 70 &&
        (Math.abs(p.steer) > .14 || (p.drift > .4 && Math.abs(bend) > .001));
      p.drift = ease(p.drift, slide ? 1 : 0, slide ? 10 : 6, dt);
      this.driftTime += dt * p.drift;

      let draft = 0;
      for (const r of this.rivals) {
        const gap = r.z - p.z;
        if (gap > 0 && gap < 34 && p.speed > 70) {
          draft = Math.max(draft, Math.min(1, (34 - gap) / 17, (2.2 - Math.abs(p.x - r.x)) / 1.2));
        }
      }
      p.slip = ease(p.slip, draft, draft > p.slip ? 3 : 2, dt);
      const boost = input.boost && !p.brake && p.nitro > (p.boost ? 0 : .12);
      if (boost && !p.boost) events.push('boost');
      p.boost = boost ? 1 : 0;
      const regen = p.speed > 35 ? .01 + .18 * p.drift + .057 * p.slip : 0;
      p.nitro = clamp(p.nitro + dt * (boost ? -.295 : regen), 0, 1);

      const target = boost ? 345 : 275 + 8 * p.slip;
      const accel = 42 - 36 * Math.min(1, p.speed / 275) ** 1.45;
      if (p.brake) p.speed = Math.max(0, p.speed - 82 * dt);
      else if (!input.gas && !boost) p.speed = Math.max(0, p.speed - (16 + .069 * p.speed) * dt);
      else if (p.speed > target) p.speed = Math.max(target, p.speed - 34 * dt);
      else p.speed = Math.min(target, p.speed + dt * (boost ? 65 : accel + 6 * p.slip));
      const lateralLoad = bend * (p.speed / 3.6) ** 2;
      const cornerLoss = .68 * Math.max(0, Math.abs(lateralLoad) - 10);
      if (!boost) p.speed = Math.max(0, p.speed - (cornerLoss * (1 - p.drift) + 9 * p.drift) * dt);

      // The chassis follows the road. Grip controls how much of the outside
      // pull the driver needs to counter, independently of camera steering.
      const v = p.speed / 3.6;
      const steering = p.steer * 14.5 * (1 - Math.exp(-v / 35));
      const pull = lateralLoad * .193 * (1 - .69 * p.drift);
      p.vx = ease(p.vx, steering - pull, 12 - 6 * p.drift, dt);
      p.x += p.vx * dt;
      const direction = Math.abs(p.steer) > .14 ? p.steer : clamp(bend * 450, -1, 1);
      const angle = p.steer * .125 + direction * p.drift * .33;
      p.yaw = ease(p.yaw, angle * Math.min(1, v / 10), 11, dt);
      const limit = edge - 1.8 * Math.abs(p.yaw);
      if (Math.abs(p.x) > limit) {
        if (!this.wall && p.speed > 20) {
          this.hit(events);
          p.speed *= .84 - Math.min(.12, Math.abs(p.vx) * .01);
        }
        this.wall = .25;
        p.x = Math.sign(p.x) * limit;
        p.vx = 0;
        p.speed = Math.max(0, p.speed - Math.min(73, p.speed * .46) * dt);
      } else this.wall = Math.max(0, this.wall - dt);
      p.z += dt * (p.speed / 3.6) * Math.cos(p.yaw * .72) / (1 - p.x * bend);
    }

    // Reserve a free lane before committing, including space for the player
    // and for cars still in transit between their current and target lanes.
    chooseLane(r, blocked, look) {
      const desire = Math.sin(r.z * .004 + r.id * 2.3) + look * 340;
      const dir = desire > 0 ? 1 : -1;
      for (const delta of [dir, -dir]) {
        const lane = r.lane + delta;
        if (lane < 0 || lane > 3 || (!blocked && (delta !== dir || Math.abs(desire) < .6))) continue;
        const safe = this.cars.every(o => {
          if (o === r || (o.lane !== lane && Math.abs(o.x - lanes[lane]) > 2.65)) return true;
          const gap = o.z - r.z;
          return Math.abs(gap) > 11 && Math.sign(gap) * (gap + (o.speed - r.speed) / 3.6) > 9;
        });
        if (safe) {
          r.lane = lane;
          r.decideAt = this.time + 2.2 + .36 * r.id;
          return;
        }
      }
      r.decideAt = this.time + (blocked ? .25 : 1.5);
    }

    driveRival(r, dt) {
      const bend = this.curve(r.z);
      const look = this.curve(r.z + 60);
      const turn = Math.max(Math.abs(bend), Math.abs(look));
      const gap = r.z - this.player.z;
      const catchup = clamp(-gap * .125, -15, 21) * clamp((this.length - r.z) / 400, 0, 1);
      let target = 222 + 10 * r.id + 6 * this.index + 5 * Math.sin(.28 * this.time + 2 * r.id)
        - Math.max(0, turn - .0015) * 5600 + catchup;
      if (this.time >= r.boostAt && turn < .002) {
        r.boostUntil = this.time + 1.35 + .16 * this.index;
        r.boostAt = this.time + 13 + (r.id * 3) % 7;
      }
      let blocked = false;
      let cap = 345;
      for (const o of this.cars) {
        const dz = o.z - r.z;
        if (dz <= 0 || dz > 36 || Math.abs(o.x - r.x) > 2.45) continue;
        if (dz < 15 || o.speed < r.speed) blocked = true;
        cap = Math.min(cap, o.speed + (dz - 8) * 4);
      }
      if (this.time >= r.decideAt) this.chooseLane(r, blocked, look);
      r.boost = this.time < r.boostUntil && !blocked ? 1 : 0;
      target = clamp(Math.min(cap, target + 47 * r.boost), 0, 330);
      r.brake = target < r.speed - 7 ? 1 : 0;
      const accel = r.boost ? 55 : (37 + r.id * 1.6 + this.index) * (1 - .82 * (r.speed / 285) ** 1.55);
      r.speed += clamp(target - r.speed, (blocked ? -64 : -27) * dt, Math.max(5, accel) * dt);
      r.vx = ease(r.vx, clamp((lanes[r.lane] - r.x) * 2.6, -5, 5), 9, dt);
      r.x += dt * r.vx;
      r.steer = r.vx / 6;
      r.yaw = .11 * r.steer;
      r.z += dt * r.speed / 3.6 / (1 - r.x * bend);
    }

    contacts(events) {
      const p = this.player;
      for (const r of this.rivals) {
        const width = 2.04 + .8 * Math.abs(p.yaw);
        const dx = p.x - r.x;
        const dz = p.z - r.z;
        if (Math.abs(dz) >= carLength || Math.abs(dx) >= width) continue;
        if (Math.abs(p.prevZ - r.prevZ) >= carLength || carLength - Math.abs(dz) < width - Math.abs(dx)) {
          if (dz < 0) {
            p.z = r.z - carLength;
            if (p.speed > r.speed + 5) {
              this.hit(events);
              p.speed = Math.max(0, r.speed - 11);
            } else p.speed = Math.min(p.speed, r.speed);
          } else {
            r.z = p.z - carLength;
            r.speed = Math.min(p.speed * .96, r.speed);
          }
        } else {
          const side = Math.sign(dx) || 1;
          if ((r.vx - p.vx) * side > 1.8 && this.crashCooldown <= 0) {
            this.hit(events);
            p.speed *= .92;
          }
          p.x = clamp(r.x + side * width, -edge, edge);
          r.x = p.x - side * width;
          p.vx = (p.vx - r.vx) * side < 0 ? r.vx : p.vx;
        }
      }
      for (const r of this.rivals) {
        for (const o of this.rivals) {
          if (o === r || Math.abs(r.x - o.x) > 2.04 || o.z <= r.z || o.z - r.z >= carLength) continue;
          r.z = o.z - carLength;
          r.speed = Math.min(o.speed, r.speed);
        }
      }
    }

    step(dt, input) {
      const events = [];
      if (this.finished) return events;
      const p = this.player;
      this.crashCooldown = Math.max(0, this.crashCooldown - dt);
      for (const c of this.cars) c.prevZ = c.z;
      this.drive(dt, input, events);
      for (const r of this.rivals) this.driveRival(r, dt);
      this.contacts(events);
      this.topSpeed = Math.max(this.topSpeed, p.speed);
      while (p.gear < 7 && p.speed >= shift[p.gear]) p.gear++;
      while (p.gear > 1 && p.speed < shift[p.gear - 1] - 6) p.gear--;
      const low = shift[p.gear - 1];
      const idle = p.gear === 1 ? .15 : .62;
      const revs = idle + (.98 - idle) * (p.speed - low) / (shift[p.gear] - low);
      p.rpm = ease(p.rpm, revs, 18, dt);
      for (const c of this.cars) {
        if (c.z >= this.length && c.prevZ < this.length) {
          c.finishTime = this.time + dt * (this.length - c.prevZ) / (c.z - c.prevZ);
        }
      }
      this.position = 1;
      for (const r of this.rivals) {
        if (r.finishTime < p.finishTime || (p.finishTime === Infinity && r.z > p.z)) this.position++;
        if (!r.passed && p.z - r.z > 2 && r.finishTime === Infinity) {
          r.passed = true;
          p.nitro = Math.min(1, p.nitro + .085);
          events.push('pass');
        }
      }
      this.time += dt;
      if (p.finishTime < Infinity) {
        this.time = p.finishTime;
        this.finished = true;
        events.push('finish');
      }
      return events;
    }
  }

  window.RaceSim = RaceSim;
})();
