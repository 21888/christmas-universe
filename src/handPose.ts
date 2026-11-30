// Turns raw hand landmarks into a steady hand, a pose and discrete events.
// No DOM and no Three here: everything is a function of points and time.
export type Point = { x: number; y: number; z: number }
export type Pose = 'open' | 'fist' | 'pinch' | 'point' | 'victory' | 'free'
export interface HandFrame {
  /** 21 smoothed landmarks in unmirrored image coordinates. */
  points: Point[]
  /** Width / height of the camera picture. */
  aspect: number
  pose: Pose
  /** Thumb to little finger, true when straight. */
  fingers: boolean[]
  /** 0–1 progress of the hold that fires this pose, as of `at`. */
  hold: number
  at: number
}
export type HandEvent =
  | { type: 'hold'; pose: 'open' | 'fist' | 'victory' }
  | { type: 'pinch'; on: boolean }
  | { type: 'swipe'; dir: number }

export const HOLD_MS: Partial<Record<Pose, number>> = { open: 650, fist: 650, victory: 800 }
const SETTLE_MS = 110
const GRACE_MS = 320

// One-euro filter: calm while the hand rests, immediate while it moves.
function oneEuro(minCutoff: number, beta: number) {
  let value: number | undefined
  let slope = 0
  const gain = (cutoff: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt))
  return (next: number, dt: number) => {
    if (value === undefined) return (value = next)
    slope += ((next - value) / dt - slope) * gain(1, dt)
    value += (next - value) * gain(minCutoff + beta * Math.abs(slope), dt)
    return value
  }
}
const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

function straightFingers(points: Point[]) {
  // Angles at the middle finger joints are independent of camera rotation.
  return [1, 5, 9, 13, 17].map((base) => {
    const [root, joint, , tip] = points.slice(base, base + 4)
    const ax = root.x - joint.x,
      ay = root.y - joint.y,
      az = root.z - joint.z
    const bx = tip.x - joint.x,
      by = tip.y - joint.y,
      bz = tip.z - joint.z
    return (ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz)) < -0.69
  })
}

function classify(world: Point[], fingers: boolean[], previous: Pose): Pose {
  const palm = Math.max(1e-4, apart(world[0], world[9]))
  const [, index, middle, ring, little] = fingers
  const gap = apart(world[4], world[8]) / palm
  const reach = apart(world[8], world[0]) / palm
  // A fist also brings thumb and index together, but close to the wrist.
  if (gap < (previous === 'pinch' ? 0.56 : 0.4) && reach > 1.15) return 'pinch'
  const count = +index + +middle + +ring + +little
  if (index && middle && !ring && !little) return 'victory'
  if (index && count === 1) return 'point'
  if (count >= 3) return 'open'
  return count === 0 ? 'fist' : 'free'
}

export function createHandReader() {
  let filters: ReturnType<typeof oneEuro>[] = []
  let pose: Pose = 'free',
    candidate: Pose = 'free'
  let candidateAt = 0,
    poseAt = 0,
    seenAt = -Infinity,
    swipeAt = -Infinity
  let fired = false
  let trail: { x: number; y: number; t: number }[] = []

  function change(next: Pose, time: number, events: HandEvent[]) {
    if (next === pose) return
    if (pose === 'pinch') events.push({ type: 'pinch', on: false })
    if (next === 'pinch') events.push({ type: 'pinch', on: true })
    pose = next
    poseAt = time
    fired = false
  }

  return {
    read(raw: Point[], world: Point[], aspect: number, time: number) {
      const events: HandEvent[] = []
      if (time - seenAt > GRACE_MS) {
        filters = Array.from({ length: 63 }, () => oneEuro(2.2, 9))
        trail = []
        candidate = 'free'
        candidateAt = time
      }
      const dt = Math.min(0.2, Math.max(0.008, (time - seenAt) / 1000))
      seenAt = time
      const points = raw.map((p, i) => ({
        x: filters[i * 3](p.x, dt),
        y: filters[i * 3 + 1](p.y, dt),
        z: filters[i * 3 + 2](p.z, dt),
      }))
      const fingers = straightFingers(world)
      const next = classify(world, fingers, pose)
      if (next !== candidate) {
        candidate = next
        candidateAt = time
      }
      if (candidate !== pose && time - candidateAt >= SETTLE_MS) change(candidate, time, events)

      const x = (points[0].x + points[9].x) / 2,
        y = (points[0].y + points[9].y) / 2
      trail.push({ x, y, t: time })
      while (trail.length && time - trail[0].t > 260) trail.shift()
      const from = trail[0]
      const dx = x - from.x,
        dy = y - from.y,
        span = time - from.t
      if (
        pose === 'open' &&
        fingers.slice(1).filter(Boolean).length >= 3 &&
        time - swipeAt > 1500 &&
        span > 70 &&
        Math.abs(dx) > 0.26 &&
        Math.abs(dx) > Math.abs(dy) * 1.8
      ) {
        swipeAt = time
        trail = []
        events.push({ type: 'swipe', dir: -Math.sign(dx) })
      }
      // Waving is not holding: the open-palm hold restarts while the hand travels.
      if (pose === 'open' && !fired && (time - swipeAt < 700 || Math.hypot(dx, dy) > 0.13)) poseAt = time
      const need = HOLD_MS[pose]
      const hold = need ? (fired ? 1 : Math.min(1, (time - poseAt) / need)) : 0
      if (need && hold >= 1 && !fired && (pose === 'open' || pose === 'fist' || pose === 'victory')) {
        fired = true
        events.push({ type: 'hold', pose })
      }
      const frame: HandFrame = { points, aspect, pose, fingers, hold, at: time }
      return { frame, events }
    },
    /** A missed detection. Short dropouts keep the last hand alive. */
    miss(time: number, force = false) {
      const gone = force || time - seenAt > GRACE_MS
      const events: HandEvent[] = []
      if (gone) {
        change('free', time, events)
        seenAt = -Infinity
      }
      return { gone, events }
    },
  }
}
