import { HOLD_MS, type HandEvent, type HandFrame, type Pose } from './handPose'

type Spot = { x: number; y: number }
const FINGERS = [
  [0, 1, 2, 3, 4],
  [0, 5, 6, 7, 8],
  [0, 9, 10, 11, 12],
  [0, 13, 14, 15, 16],
  [0, 17, 18, 19, 20],
]
const PALM = [0, 1, 5, 9, 13, 17]
const TINT: Record<Pose, [string, string]> = {
  open: ['#7df5cf', '#8fa8ff'],
  fist: ['#ffc069', '#ff6f6a'],
  pinch: ['#ffe0a0', '#ff9dbb'],
  point: ['#9fdcff', '#d9ccff'],
  victory: ['#c8a4ff', '#7fe6ff'],
  free: ['#d9ecf5', '#b9f0e0'],
}
const TITLE: Record<Pose, string> = {
  open: '张掌 · 星尘四散',
  fist: '握拳 · 万星归树',
  pinch: '捏合 · 执光作画',
  point: '食指 · 点启礼盒',
  victory: '双指 · 穿行晶球',
  free: '星光已入手',
}

// Legend glyphs are little constellations in a 24-unit box.
type Key = Exclude<Pose, 'free'> | 'swipe'
const ROOTS: Spot[] = [{ x: 8.4, y: 16 }, { x: 8.8, y: 11.4 }, { x: 11.8, y: 10.4 }, { x: 14.7, y: 11 }, { x: 17.2, y: 12.8 }]
const REACH: Spot[] = [{ x: 3.4, y: 12 }, { x: 7.2, y: 3.8 }, { x: 12, y: 2 }, { x: 16.6, y: 3.6 }, { x: 20.8, y: 7.4 }]
const CURL: Spot[] = [{ x: 11, y: 14.6 }, { x: 9.8, y: 14.4 }, { x: 12, y: 14 }, { x: 14.2, y: 14.4 }, { x: 16, y: 15.4 }]
const GLYPHS: { key: Key; name: string; up: number[]; meet?: Spot }[] = [
  { key: 'open', name: '散星', up: [0, 1, 2, 3, 4] },
  { key: 'fist', name: '聚星', up: [] },
  { key: 'pinch', name: '光绘', up: [2, 3, 4], meet: { x: 4.8, y: 8 } },
  { key: 'point', name: '启礼', up: [1] },
  { key: 'victory', name: '穿行', up: [1, 2] },
  { key: 'swipe', name: '换景', up: [0, 1, 2, 3, 4] },
]
function glyph({ key, up, meet }: (typeof GLYPHS)[number]) {
  let thin = '',
    bold = '',
    stars = ''
  ROOTS.forEach((root, i) => {
    const tip = meet && i < 2 ? meet : up.includes(i) ? REACH[i] : CURL[i]
    const long = up.includes(i) || (meet && i < 2)
    thin += `M12.6 21.4 ${root.x} ${root.y}`
    if (long) bold += `M${root.x} ${root.y} ${tip.x} ${tip.y}`
    else thin += `M${root.x} ${root.y} ${tip.x} ${tip.y}`
    stars += `<circle cx="${tip.x}" cy="${tip.y}" r="${long ? 1.25 : 0.8}"/>`
  })
  ROOTS.slice(1).forEach((root, i) => (thin += `${i ? 'L' : 'M'}${root.x} ${root.y}`))
  if (!up.length) bold = 'M8.4 16 8.8 11.4 11.8 10.4 14.7 11 17.2 12.8 16.4 17.4 12.6 21.4Z'
  const motion = key === 'swipe' ? '<path class="thin" d="M1 6.5h3.4M.2 18h4.6M20 17.5h3.6"/>' : ''
  return `<svg viewBox="-1 -1 26 25" aria-hidden="true"><path class="thin" d="${thin}"/><path class="bold" d="${bold}"/>${motion}<g>${stars}</g></svg>`
}

/** Camera viewfinder: the room recedes into night, the captured hand is lit and traced. */
export function createHandPreview(root: HTMLElement) {
  const view = root.querySelector<HTMLElement>('.hand-view')!
  const canvas = root.querySelector('canvas')!
  const label = root.querySelector<HTMLElement>('.hand-state')!
  const legend = root.querySelector<HTMLElement>('.hand-legend')!
  const g = canvas.getContext('2d')!
  const layer = document.createElement('canvas'),
    mask = document.createElement('canvas')
  const lg = layer.getContext('2d')!,
    mg = mask.getContext('2d')!
  legend.innerHTML = GLYPHS.map(
    (item) => `<li data-key="${item.key}"><i>${glyph(item)}</i><span>${item.name}</span></li>`,
  ).join('')
  const items = new Map<Key, HTMLElement>(
    [...legend.querySelectorAll<HTMLElement>('li')].map((li) => [li.dataset.key as Key, li]),
  )
  let video: HTMLVideoElement | undefined
  let frame: HandFrame | undefined
  let drawn: Spot[] = []
  let trails: Spot[][] = [[], [], [], [], []]
  let alpha = 0,
    raf = 0,
    last = 0,
    flash = 0,
    flashUntil = 0,
    ready = false
  let swept = false

  function status() {
    const swiping = performance.now() < flashUntil && swept
    const text = !ready ? '正在唤醒星光' : !frame ? '请将手伸入画面' : swiping ? '挥手 · 天幕流转' : TITLE[frame.pose]
    if (label.textContent !== text) label.textContent = text
    root.dataset.state = ready && frame ? 'held' : 'idle'
    const active: Key | undefined = swiping ? 'swipe' : frame && frame.pose !== 'free' ? frame.pose : undefined
    items.forEach((li, key) => li.classList.toggle('on', key === active))
    const [a, b] = TINT[frame?.pose ?? 'free']
    root.style.setProperty('--hand', a)
    root.style.setProperty('--hand2', b)
  }
  function fit() {
    if (!video?.videoWidth) return
    // The box takes the camera's own ratio, so landmarks map without cropping.
    root.dataset.portrait = String(video.videoHeight > video.videoWidth)
    view.style.aspectRatio = `${video.videoWidth} / ${video.videoHeight}`
  }
  function smoothLine(c: CanvasRenderingContext2D, pts: Spot[]) {
    c.beginPath()
    c.moveTo(pts[0].x, pts[0].y)
    for (let i = 1; i < pts.length - 1; i++)
      c.quadraticCurveTo(pts[i].x, pts[i].y, (pts[i].x + pts[i + 1].x) / 2, (pts[i].y + pts[i + 1].y) / 2)
    const end = pts[pts.length - 1]
    c.lineTo(end.x, end.y)
  }
  // The flesh of the hand: thick tapering strokes over the bones, grown by `grow`.
  function flesh(c: CanvasRenderingContext2D, p: Spot[], palm: number, grow: number) {
    c.lineCap = c.lineJoin = 'round'
    c.beginPath()
    PALM.forEach((id, i) => (i ? c.lineTo(p[id].x, p[id].y) : c.moveTo(p[id].x, p[id].y)))
    c.closePath()
    c.fill()
    c.lineWidth = palm * 0.3 + grow * 2
    c.stroke()
    // The heel of the hand, so the outline meets the wrist at its real width.
    c.beginPath()
    c.moveTo(p[0].x, p[0].y)
    c.lineTo((p[0].x + p[9].x) / 2, (p[0].y + p[9].y) / 2)
    c.lineWidth = palm * 0.56 + grow * 2
    c.stroke()
    for (const [f, ids] of FINGERS.entries()) {
      for (let j = 1; j < 5; j++) {
        const from = p[ids[Math.max(1, j - 1)]],
          to = p[ids[j]]
        c.beginPath()
        c.moveTo(from.x, from.y)
        c.lineTo(to.x, to.y)
        c.lineWidth = palm * (f === 4 ? 0.23 : 0.27) * (1 - (j - 2) * 0.07) + grow * 2
        c.stroke()
      }
    }
  }
  function star(x: number, y: number, r: number) {
    g.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4,
        k = i % 2 ? r * 0.2 : r
      g.lineTo(x + Math.sin(a) * k, y - Math.cos(a) * k)
    }
    g.closePath()
    g.fill()
  }
  function invite(w: number, h: number, time: number) {
    const breath = 0.5 + 0.5 * Math.sin(time / 640)
    const s = Math.min(w, h) / 44
    g.save()
    g.translate(w / 2 - 12 * s, h / 2 - 11.5 * s)
    g.scale(s, s)
    g.globalAlpha = (0.22 + 0.4 * breath) * (1 - alpha)
    g.strokeStyle = g.fillStyle = TINT.free[0]
    g.lineCap = 'round'
    ROOTS.forEach((r, i) => {
      const t = REACH[i]
      g.lineWidth = 0.35
      g.beginPath()
      g.moveTo(12.6, 21.4)
      g.lineTo(r.x, r.y)
      g.lineTo(t.x, t.y)
      g.stroke()
      star(t.x, t.y, 1.3 + 0.5 * Math.sin(time / 300 + i))
    })
    g.restore()
    const y = ((time / 2600) % 1) * h
    const sweep = g.createLinearGradient(0, y - h * 0.22, 0, y)
    sweep.addColorStop(0, '#9fe8e000')
    sweep.addColorStop(1, '#9fe8e02e')
    g.globalAlpha = 1 - alpha
    g.fillStyle = sweep
    g.fillRect(0, y - h * 0.22, w, h * 0.22)
    g.globalAlpha = 1
  }

  function draw(time: number) {
    raf = requestAnimationFrame(draw)
    const dt = Math.min(64, time - last)
    last = time
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = view.clientWidth,
      h = view.clientHeight
    const pw = Math.round(w * dpr),
      ph = Math.round(h * dpr)
    if (!pw || !ph) return
    if (canvas.width !== pw || canvas.height !== ph) {
      for (const c of [canvas, layer, mask]) {
        c.width = pw
        c.height = ph
      }
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    if (swept && time > flashUntil) {
      swept = false
      status()
    }
    flash *= Math.exp(-dt / 260)
    alpha += ((frame ? 1 : 0) - alpha) * (1 - Math.exp(-dt / 110))
    if (alpha < 0.98) invite(w, h, time)
    if (frame) {
      const follow = 1 - Math.exp(-dt / 24)
      const target = frame.points
      if (drawn.length !== target.length) drawn = target.map(({ x, y }) => ({ x, y }))
      else
        drawn.forEach((p, i) => {
          p.x += (target[i].x - p.x) * follow
          p.y += (target[i].y - p.y) * follow
        })
    } else if (alpha < 0.02) {
      drawn = []
      trails = [[], [], [], [], []]
    }
    const pose = frame?.pose ?? 'free'
    const hold = frame
      ? Math.min(1, frame.hold + (frame.hold > 0 && HOLD_MS[pose] ? (time - frame.at) / HOLD_MS[pose]! : 0))
      : 0
    root.style.setProperty('--hold', Math.max(0, hold).toFixed(3))
    if (!drawn.length || !video) return

    const p = drawn.map(({ x, y }) => ({ x: (1 - x) * w, y: y * h }))
    const palm = Math.max(
      10,
      Math.hypot(p[0].x - p[9].x, p[0].y - p[9].y),
      1.2 * Math.hypot(p[5].x - p[17].x, p[5].y - p[17].y),
    )
    const [a, b] = TINT[pose]
    const ink = g.createLinearGradient(p[0].x, p[0].y, p[12].x + 1, p[12].y - palm * 0.6)
    ink.addColorStop(0, b)
    ink.addColorStop(1, a)
    const middle = { x: (p[0].x + p[9].x) / 2, y: (p[0].y + p[9].y) / 2 }

    // 1. Light falls on the hand: its natural colours return, the room stays dark.
    mg.setTransform(1, 0, 0, 1, 0, 0)
    mg.globalCompositeOperation = 'source-over'
    mg.clearRect(0, 0, pw, ph)
    mg.setTransform(dpr, 0, 0, dpr, 0, 0)
    mg.fillStyle = mg.strokeStyle = '#fff'
    mg.shadowColor = '#fff'
    mg.shadowBlur = palm * 0.22 * dpr
    flesh(mg, p, palm, palm * 0.02)
    mg.shadowBlur = 0
    mg.globalCompositeOperation = 'source-in'
    mg.translate(w, 0)
    mg.scale(-1, 1)
    mg.drawImage(video, 0, 0, w, h)
    const aura = g.createRadialGradient(middle.x, middle.y, 0, middle.x, middle.y, palm * 3.2)
    aura.addColorStop(0, a + '4d')
    aura.addColorStop(1, a + '00')
    g.globalAlpha = alpha
    g.fillStyle = aura
    g.fillRect(0, 0, w, h)
    g.globalAlpha = alpha * 0.95
    g.drawImage(mask, 0, 0, w, h)

    // 2. A single unbroken contour, the way one would draw a hand in light.
    const contour = (offset: number, thickness: number) => {
      lg.setTransform(1, 0, 0, 1, 0, 0)
      lg.globalCompositeOperation = 'source-over'
      lg.clearRect(0, 0, pw, ph)
      lg.setTransform(dpr, 0, 0, dpr, 0, 0)
      lg.fillStyle = lg.strokeStyle = ink
      flesh(lg, p, palm, offset + thickness)
      lg.globalCompositeOperation = 'destination-out'
      flesh(lg, p, palm, offset)
    }
    contour(palm * 0.03, 1.15)
    g.globalAlpha = alpha
    g.globalCompositeOperation = 'lighter'
    g.shadowColor = a
    g.shadowBlur = (5 + 12 * flash) * dpr
    g.drawImage(layer, 0, 0, w, h)
    g.shadowBlur = 0
    // An echo of the outline breathes outward, and leaps away when a pose fires.
    const echo = flash > 0.04 ? 1 - flash : (time / 1700) % 1
    contour(palm * (0.06 + 0.42 * echo), 0.6)
    g.globalAlpha = alpha * (1 - echo) * (flash > 0.04 ? 0.9 : 0.36)
    g.drawImage(layer, 0, 0, w, h)

    // 3. Hair-thin meridians with light running from wrist to fingertips.
    for (const [f, ids] of FINGERS.entries()) {
      const pts = ids.map((id) => p[id])
      smoothLine(g, pts)
      g.globalAlpha = alpha * (frame?.fingers[f] ? 0.6 : 0.24)
      g.strokeStyle = ink
      g.lineWidth = 0.8
      g.setLineDash([])
      g.stroke()
      const u = (time / 1250 + f * 0.17) % 1
      const at = u * 4,
        k = Math.min(3, Math.floor(at)),
        m = at - k
      const x = pts[k].x + (pts[k + 1].x - pts[k].x) * m,
        y = pts[k].y + (pts[k + 1].y - pts[k].y) * m
      g.globalAlpha = alpha * Math.sin(u * Math.PI)
      g.fillStyle = '#fffaf0'
      g.shadowColor = a
      g.shadowBlur = 8 * dpr
      g.beginPath()
      g.arc(x, y, 1.3, 0, Math.PI * 2)
      g.fill()
      g.shadowBlur = 0
    }

    // 4. Fingertips are stars, each with a comet tail.
    g.lineCap = 'round'
    FINGERS.forEach((ids, f) => {
      const tip = p[ids[4]],
        trail = trails[f]
      trail.unshift({ ...tip })
      trail.length = Math.min(trail.length, 15)
      for (let i = 1; i < trail.length; i++) {
        const k = 1 - i / trail.length
        g.globalAlpha = alpha * k * k * 0.75
        g.strokeStyle = a
        g.lineWidth = 2.6 * k
        g.beginPath()
        g.moveTo(trail[i - 1].x, trail[i - 1].y)
        g.lineTo(trail[i].x, trail[i].y)
        g.stroke()
      }
      g.globalAlpha = alpha
      g.fillStyle = '#fffaf0'
      g.shadowColor = a
      g.shadowBlur = 9 * dpr
      star(tip.x, tip.y, palm * 0.11 * (1 + 0.16 * Math.sin(time / 240 + f * 1.4)))
      g.shadowBlur = 0
    })
    if (pose === 'pinch') {
      g.fillStyle = '#fff3cf'
      g.shadowColor = a
      g.shadowBlur = 16 * dpr
      star((p[4].x + p[8].x) / 2, (p[4].y + p[8].y) / 2, palm * 0.34)
      g.shadowBlur = 0
    }
    g.globalAlpha = 1
    g.globalCompositeOperation = 'source-over'
  }

  return {
    attach(source: HTMLVideoElement) {
      video?.remove()
      video = source
      video.setAttribute('aria-hidden', 'true')
      view.prepend(video)
      video.addEventListener('resize', fit)
      ready = swept = false
      frame = undefined
      drawn = []
      trails = [[], [], [], [], []]
      alpha = flash = 0
      root.hidden = false
      fit()
      status()
      cancelAnimationFrame(raf)
      last = performance.now()
      raf = requestAnimationFrame(draw)
    },
    ready() {
      ready = true
      status()
    },
    track(next?: HandFrame) {
      frame = next
      status()
    },
    event(event: HandEvent) {
      flash = 1
      if (event.type === 'swipe') {
        swept = true
        flashUntil = performance.now() + 1000
        status()
      }
    },
    detach() {
      cancelAnimationFrame(raf)
      video?.removeEventListener('resize', fit)
      video?.remove()
      video = undefined
      frame = undefined
      root.hidden = true
    },
  }
}
