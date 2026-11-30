import * as THREE from 'three'
import type { HandFrame, Pose } from './handPose'
import {
  dustFragment,
  dustVertex,
  handFragment,
  quadVertex,
  ribbonFragment,
  ribbonVertex,
  sigilFragment,
} from './spiritGlsl'

const TIPS = [4, 8, 12, 16, 20]
const rgb = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
export const PALETTE: Record<Pose, [THREE.Color, THREE.Color]> = {
  open: [rgb(0.2, 1.15, 0.82), rgb(0.42, 0.52, 1.5)],
  fist: [rgb(1.5, 0.66, 0.2), rgb(1.15, 0.2, 0.3)],
  pinch: [rgb(1.45, 0.98, 0.46), rgb(1.2, 0.42, 0.62)],
  point: [rgb(0.45, 0.95, 1.4), rgb(0.85, 0.75, 1.3)],
  victory: [rgb(0.78, 0.48, 1.5), rgb(0.25, 0.95, 1.2)],
  free: [rgb(0.55, 0.85, 1.15), rgb(0.5, 0.95, 0.85)],
}
// Colour is already multiplied in; alpha only dims what lies behind the ice.
const glow = {
  transparent: true,
  depthWrite: false,
  depthTest: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  toneMapped: false,
} as const

/** A strip of light that remembers where it has been. */
function createRibbon(capacity: number, life: number, width: number, tint: THREE.Color, tint2: THREE.Color, gain: number) {
  const px = new Float32Array(capacity * 3),
    pt = new Float32Array(capacity)
  let count = 0
  const position = new THREE.BufferAttribute(new Float32Array(capacity * 6), 3).setUsage(THREE.DynamicDrawUsage)
  const strip = new THREE.BufferAttribute(new Float32Array(capacity * 4), 2).setUsage(THREE.DynamicDrawUsage)
  const index: number[] = []
  for (let i = 0; i < capacity - 1; i++) {
    const a = i * 2
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', position)
  geometry.setAttribute('strip', strip)
  geometry.setIndex(index)
  const uniforms = {
    uTint: { value: tint.clone() },
    uTint2: { value: tint2.clone() },
    uTime: { value: 0 },
    uGain: { value: gain },
  }
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({ ...glow, uniforms, vertexShader: ribbonVertex, fragmentShader: ribbonFragment, side: THREE.DoubleSide }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = 18
  mesh.visible = false
  const here = new THREE.Vector3(),
    tangent = new THREE.Vector3(),
    view = new THREE.Vector3(),
    side = new THREE.Vector3()
  return {
    mesh,
    uniforms,
    clear() {
      count = 0
    },
    push(p: THREE.Vector3, time: number, spacing: number) {
      const last = (count - 1) * 3
      const near = count > 1 && Math.hypot(p.x - px[last - 3], p.y - px[last - 2], p.z - px[last - 1]) < spacing
      if (!near) {
        if (count === capacity) {
          px.copyWithin(0, 3)
          pt.copyWithin(0, 1)
          count--
        }
        count++
      }
      // Inside the spacing the newest point is dragged, so the head stays attached.
      px.set([p.x, p.y, p.z], (count - 1) * 3)
      pt[count - 1] = time
    },
    update(time: number, camera: THREE.Camera, scale: number) {
      let drop = 0
      while (drop < count && time - pt[drop] > life) drop++
      if (drop) {
        px.copyWithin(0, drop * 3, count * 3)
        pt.copyWithin(0, drop, count)
        count -= drop
      }
      mesh.visible = count > 2
      if (!mesh.visible) return
      uniforms.uTime.value = time
      for (let i = 0; i < count; i++) {
        const a = Math.max(0, i - 1) * 3,
          b = Math.min(count - 1, i + 1) * 3
        here.fromArray(px, i * 3)
        tangent.set(px[b] - px[a], px[b + 1] - px[a + 1], px[b + 2] - px[a + 2])
        view.copy(camera.position).sub(here)
        side.crossVectors(tangent, view).normalize()
        const age = Math.min(1, (time - pt[i]) / life)
        const along = i / (count - 1)
        const w = width * scale * Math.sqrt(along) * Math.sqrt(1 - age) * Math.min(1, (count - 1 - i) / 2 + 0.25)
        for (let s = 0; s < 2; s++) {
          const sign = s ? 1 : -1
          position.setXYZ(i * 2 + s, here.x + side.x * w * sign, here.y + side.y * w * sign, here.z + side.z * w * sign)
          strip.setXY(i * 2 + s, Math.max(age, (1 - along) * 0.75 * Number(life < 1)), sign)
        }
      }
      geometry.setDrawRange(0, (count - 1) * 6)
      position.needsUpdate = strip.needsUpdate = true
    },
  }
}

function createDust(capacity: number) {
  const attribute = () => new THREE.BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const origin = attribute(),
    impulse = attribute(),
    tint = attribute()
  for (let i = 0; i < capacity; i++) origin.setW(i, -1000)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(capacity * 3), 3))
  geometry.setAttribute('origin', origin)
  geometry.setAttribute('impulse', impulse)
  geometry.setAttribute('tint', tint)
  const uniforms = { uTime: { value: 0 }, uScale: { value: 1 } }
  const points = new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({ ...glow, uniforms, vertexShader: dustVertex, fragmentShader: dustFragment }),
  )
  points.frustumCulled = false
  points.renderOrder = 21
  let cursor = 0,
    dirty = false
  return {
    points,
    uniforms,
    emit(p: THREE.Vector3, vx: number, vy: number, vz: number, life: number, color: THREE.Color, gain: number, time: number) {
      origin.setXYZW(cursor, p.x, p.y, p.z, time)
      impulse.setXYZW(cursor, vx, vy, vz, life)
      tint.setXYZW(cursor, color.r * gain, color.g * gain, color.b * gain, Math.random())
      cursor = (cursor + 1) % capacity
      dirty = true
    },
    flush() {
      if (dirty) origin.needsUpdate = impulse.needsUpdate = tint.needsUpdate = true
      dirty = false
    },
  }
}

export function createSpirit(mobile: boolean) {
  const group = new THREE.Group() // world space: what the hand leaves behind
  const rig = new THREE.Group() // camera facing: the hand itself, in palm lengths
  rig.visible = false
  const joints = Array.from({ length: 21 }, () => new THREE.Vector3())
  const tint = PALETTE.free[0].clone(),
    tint2 = PALETTE.free[1].clone()
  const common = { uTime: { value: 0 }, uTint: { value: tint }, uTint2: { value: tint2 } }
  const hand = {
    ...common,
    uExtent: { value: 3.1 },
    uFadeEdge: { value: 3.1 },
    uJ: { value: joints },
    uFinger: { value: [0, 0, 0, 0, 0] },
    uStar: { value: new THREE.Vector2() },
    uReticle: { value: new THREE.Vector2() },
    uPresence: { value: 0 },
    uStarOn: { value: 0 },
    uReticleOn: { value: 0 },
    uDwell: { value: 0 },
    uEnergy: { value: 0 },
  }
  const sigil = {
    ...common,
    uExtent: { value: 3 },
    uOpen: { value: 0 },
    uFist: { value: 0 },
    uVictory: { value: 0 },
    uHold: { value: 0 },
    uFlash: { value: 0 },
  }
  const plane = new THREE.PlaneGeometry(2, 2)
  const quad = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, order: number) => {
    const mesh = new THREE.Mesh(
      plane,
      new THREE.ShaderMaterial({ ...glow, uniforms, vertexShader: quadVertex, fragmentShader }),
    )
    mesh.frustumCulled = false
    mesh.renderOrder = order
    // Layer 1 is seen by the main camera only, so the lake does not mirror a flat card.
    mesh.layers.set(1)
    rig.add(mesh)
  }
  quad(sigil, sigilFragment, 19)
  quad(hand, handFragment, 20)
  const light = new THREE.PointLight(0xffffff, 0, 7, 1.8)
  const dust = createDust(mobile ? 1100 : 2600)
  const comets = TIPS.map(() => createRibbon(26, 0.5, 0.052, tint, tint2, 0.75))
  const strokes = Array.from({ length: mobile ? 3 : 5 }, () =>
    createRibbon(mobile ? 150 : 260, 7.5, 0.23, PALETTE.pinch[0], PALETTE.pinch[1], 1.1),
  )
  const meteor = createRibbon(90, 0.85, 0.2, PALETTE.pinch[0], PALETTE.fist[1], 1.7)
  group.add(rig, light, dust.points, meteor.mesh, ...comets.map((c) => c.mesh), ...strokes.map((s) => s.mesh))

  let frame: HandFrame | undefined
  let fresh = false
  let presence = 0,
    stroke = 0,
    drawing = false,
    drawnFor = 0,
    budget = 0,
    dwell = 0,
    palmScale = 1
  const palm = new THREE.Vector2(),
    aimPalm = new THREE.Vector2()
  const target = joints.map(() => new THREE.Vector3())
  const tips = TIPS.map(() => new THREE.Vector3()),
    lastTips = TIPS.map(() => new THREE.Vector3()),
    tipVelocity = TIPS.map(() => new THREE.Vector3())
  const center = new THREE.Vector3(),
    pinchAt = new THREE.Vector3(),
    scratch = new THREE.Vector3(),
    forward = new THREE.Vector3()
  // A released star rides a curve to the tree top.
  type Flight = { from: THREE.Vector3; mid: THREE.Vector3; at: number }
  const flights: Flight[] = []
  const crown = new THREE.Vector3(0, 6.24, 0.1)

  function read(next: HandFrame) {
    const { points, aspect } = next
    const cx = (points[0].x + points[9].x) / 2,
      cy = (points[0].y + points[9].y) / 2,
      cz = (points[0].z + points[9].z) / 2
    const length = Math.max(
      0.02,
      Math.hypot((points[9].x - points[0].x) * aspect, points[9].y - points[0].y, (points[9].z - points[0].z) * aspect),
    )
    points.forEach((p, i) =>
      target[i].set((-(p.x - cx) * aspect) / length, -(p.y - cy) / length, (-(p.z - cz) * aspect) / length),
    )
    // The comfortable reach of a hand covers the whole picture.
    aimPalm.set(THREE.MathUtils.clamp((1 - 2 * cx) * 1.3, -0.96, 0.96), THREE.MathUtils.clamp((1 - 2 * cy) * 1.3, -0.9, 0.9))
    palmScale = THREE.MathUtils.clamp(length / 0.24, 0.85, 1.25)
  }

  function burst(p: THREE.Vector3, amount: number, speed: number, colors: THREE.Color[], time: number, inward = false) {
    const n = Math.round(amount * (mobile ? 0.45 : 1))
    for (let i = 0; i < n; i++) {
      const z = Math.random() * 2 - 1,
        a = Math.random() * Math.PI * 2,
        r = Math.sqrt(1 - z * z)
      const v = speed * (0.25 + 0.75 * Math.random())
      scratch.set(Math.cos(a) * r, Math.sin(a) * r, z * 0.6)
      const start = inward ? 1.5 * Math.random() + 0.4 : 0.06
      const sign = inward ? -start * 2.3 : v
      scratch.multiplyScalar(start).add(p)
      dust.emit(
        scratch,
        Math.cos(a) * r * sign,
        Math.sin(a) * r * sign,
        z * 0.6 * sign,
        inward ? 0.7 + 0.5 * Math.random() : 1 + 1.6 * Math.random(),
        colors[i % colors.length],
        1.1,
        time,
      )
    }
  }

  return {
    group,
    /** Where the hand points the force field. */
    palm,
    tips,
    tipVelocity,
    center,
    get presence() {
      return presence
    },
    get pose(): Pose {
      return frame?.pose ?? 'free'
    },
    get active() {
      return frame !== undefined
    },
    track(next?: HandFrame) {
      if (next) {
        fresh = !frame && presence < 0.05
        read(next)
      }
      frame = next
    },
    setDwell(value: number) {
      dwell = value
    },
    pulse(pose: Pose, time: number) {
      sigil.uFlash.value = 1
      const [a, b] = PALETTE[pose]
      if (pose === 'fist') burst(center, 260, 1, [a, b, PALETTE.pinch[0]], time, true)
      else burst(center, 320, pose === 'open' ? 5.2 : 3.6, [a, b, PALETTE.free[0]], time)
    },
    burst,
    pinch(on: boolean, time: number) {
      if (on && frame) {
        drawing = true
        drawnFor = 0
        stroke = (stroke + 1) % strokes.length
        strokes[stroke].clear()
        burst(pinchAt, 34, 1.1, PALETTE.pinch, time)
      } else if (drawing) {
        drawing = false
        if (drawnFor > 0.3) {
          const mid = pinchAt.clone().lerp(crown, 0.5)
          mid.x += (pinchAt.x >= 0 ? 1 : -1) * 1.6
          mid.y += 1.2
          mid.z += 0.8
          meteor.clear()
          flights.push({ from: pinchAt.clone(), mid, at: time })
        }
      }
    },
    /** Returns true on the frame a released star reaches the crown. */
    update(dt: number, time: number, camera: THREE.PerspectiveCamera, distance: number, pixels: number) {
      let arrived = false
      const pose = frame?.pose ?? 'free'
      presence = THREE.MathUtils.damp(presence, frame ? 1 : 0, frame ? 4.2 : 3, dt)
      const ease = (rate: number) => 1 - Math.exp(-dt * rate)
      if (fresh) {
        palm.copy(aimPalm)
        joints.forEach((j, i) => j.copy(target[i]))
      } else if (frame) {
        palm.lerp(aimPalm, ease(20))
        joints.forEach((j, i) => j.lerp(target[i], ease(32)))
      }
      const [a, b] = PALETTE[pose]
      tint.lerp(a, ease(6))
      tint2.lerp(b, ease(6))

      const d = Math.max(0.7, distance)
      const viewH = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
      const viewW = viewH * camera.aspect
      const size = Math.min(viewH * 0.118, viewW * 0.135) * palmScale
      rig.visible = presence > 0.012
      rig.quaternion.copy(camera.quaternion)
      rig.scale.setScalar(THREE.MathUtils.damp(rig.scale.x, size, fresh ? 1000 : 8, dt))
      camera.getWorldDirection(forward)
      center
        .set((palm.x * viewW) / 2, (palm.y * viewH) / 2, 0)
        .applyQuaternion(camera.quaternion)
        .addScaledVector(forward, d)
        .add(camera.position)
      rig.position.copy(center)
      rig.updateMatrixWorld()
      tips.forEach((tip, i) => {
        tip.copy(joints[TIPS[i]]).multiplyScalar(rig.scale.x).applyQuaternion(rig.quaternion).add(center)
        if (fresh) lastTips[i].copy(tip)
        if (dt > 0) {
          scratch.copy(tip).sub(lastTips[i]).divideScalar(dt).clampLength(0, 16)
          tipVelocity[i].lerp(scratch, ease(16))
        }
        lastTips[i].copy(tip)
      })
      fresh = false
      pinchAt.copy(tips[0]).lerp(tips[1], 0.5)

      common.uTime.value = time
      hand.uPresence.value = presence
      hand.uEnergy.value = frame?.hold ?? 0
      hand.uFinger.value.forEach((value, i) => {
        hand.uFinger.value[i] = THREE.MathUtils.damp(value, frame?.fingers[i] ? 1 : 0.12, 8, dt)
      })
      hand.uStar.value.set((joints[4].x + joints[8].x) / 2, (joints[4].y + joints[8].y) / 2)
      hand.uStarOn.value = THREE.MathUtils.damp(hand.uStarOn.value, drawing ? 1 : 0, 10, dt)
      hand.uReticle.value.set(joints[8].x, joints[8].y)
      hand.uReticleOn.value = THREE.MathUtils.damp(hand.uReticleOn.value, frame && pose === 'point' ? 1 : 0, 9, dt)
      hand.uDwell.value = dwell
      for (const [uniform, kind] of [
        [sigil.uOpen, 'open'],
        [sigil.uFist, 'fist'],
        [sigil.uVictory, 'victory'],
      ] as const)
        uniform.value = THREE.MathUtils.damp(uniform.value, frame && pose === kind ? 1 : 0, 7, dt)
      sigil.uHold.value = THREE.MathUtils.damp(sigil.uHold.value, frame?.hold ?? 0, 16, dt)
      sigil.uFlash.value = THREE.MathUtils.damp(sigil.uFlash.value, 0, 3.4, dt)

      light.position.copy(center).addScaledVector(forward, -0.35)
      light.color.copy(tint)
      light.intensity = presence * (1.5 + 2.5 * (frame?.hold ?? 0) + 9 * sigil.uFlash.value)

      const unit = rig.scale.x
      comets.forEach((ribbon, i) => {
        ribbon.uniforms.uTint.value.copy(tint)
        ribbon.uniforms.uTint2.value.copy(tint2)
        if (frame) ribbon.push(tips[i], time, unit * 0.05)
        ribbon.update(time, camera, unit / 0.8)
      })
      if (frame && dt > 0) {
        budget = Math.min(60, budget + dt * (mobile ? 70 : 190))
        while (budget >= 1) {
          budget--
          const i = Math.floor(Math.random() * 5),
            v = tipVelocity[i],
            speed = v.length()
          const jitter = () => (Math.random() - 0.5) * 0.5 * unit
          if (pose === 'pinch' && drawing) {
            scratch.copy(pinchAt)
            dust.emit(scratch, jitter() * 2, jitter() * 2 - 0.1, jitter() * 2, 0.8 + Math.random() * 1.2, PALETTE.pinch[Math.random() < 0.7 ? 0 : 1], 1, time)
          } else if (pose === 'fist' && Math.random() < 0.7) {
            const r = unit * (1.2 + Math.random() * 1.5),
              q = Math.random() * 6.2832
            scratch.set(Math.cos(q) * r, Math.sin(q) * r, 0).applyQuaternion(rig.quaternion)
            const inward = -1.9
            const vx = scratch.x * inward - scratch.y * 1.3,
              vy = scratch.y * inward + scratch.x * 1.3,
              vz = scratch.z * inward
            dust.emit(scratch.add(center), vx, vy, vz, 0.85, Math.random() < 0.6 ? tint : tint2, 0.8, time)
          } else if (pose === 'open' && Math.random() < 0.35) {
            const q = Math.random() * 6.2832,
              s = unit * (1.4 + Math.random() * 1.8)
            scratch.set(Math.cos(q), Math.sin(q), 0).applyQuaternion(rig.quaternion)
            const vx = scratch.x * s,
              vy = scratch.y * s,
              vz = scratch.z * s
            dust.emit(scratch.multiplyScalar(unit * 0.5).add(center), vx, vy, vz, 1 + Math.random(), Math.random() < 0.5 ? tint : tint2, 0.7, time)
          } else if (speed > 0.5 || Math.random() < 0.12) {
            scratch.copy(tips[i]).addScaledVector(v, -Math.random() * dt)
            dust.emit(scratch, v.x * 0.22 + jitter(), v.y * 0.22 + jitter(), v.z * 0.22 + jitter(), 0.7 + Math.random() * 1.3, Math.random() < 0.5 ? tint : tint2, 0.9, time)
          }
        }
      }
      if (drawing) {
        drawnFor += dt
        strokes[stroke].push(pinchAt, time, unit * 0.07)
      }
      strokes.forEach((s) => s.update(time, camera, 1))

      for (let i = flights.length - 1; i >= 0; i--) {
        const { from, mid, at } = flights[i]
        const u = Math.min(1, (time - at) / 1.15),
          e = u * u * (3 - 2 * u),
          k = 1 - e
        scratch
          .copy(from)
          .multiplyScalar(k * k)
          .addScaledVector(mid, 2 * k * e)
          .addScaledVector(crown, e * e)
        const px = scratch.x,
          py = scratch.y,
          pz = scratch.z
        meteor.push(scratch, time, 0.04)
        for (let n = 0; n < (mobile ? 4 : 9); n++) {
          scratch.set(px, py, pz)
          const s = 0.75
          dust.emit(scratch, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s, (Math.random() - 0.5) * s, 0.5 + Math.random() * 1.1, PALETTE.pinch[n % 3 ? 0 : 1], 1.5, time)
        }
        if (u >= 1) {
          flights.splice(i, 1)
          burst(crown, 280, 3.4, [PALETTE.pinch[0], PALETTE.fist[0], PALETTE.free[0]], time)
          arrived = true
        }
      }
      meteor.update(time, camera, 1)
      dust.uniforms.uTime.value = time
      dust.uniforms.uScale.value = pixels * 0.5 * camera.projectionMatrix.elements[5]
      dust.flush()
      return arrived
    },
  }
}
