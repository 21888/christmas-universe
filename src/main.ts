import './style.css'
import { createMusic } from './music'
import { createHandPreview } from './handPreview'
import { cleanName, linkFor, nameFromLink, titleFor, WISH } from './greetingName'
import type { createStage, Phase } from './stage'
import type { createGestures } from './gesture'

const root = document.querySelector<HTMLElement>('#exhibit')!
const el = (id: string) => document.getElementById(id)!
const action = (id: string) => document.querySelector<HTMLButtonElement>(`[data-action="${id}"]`)!
const music = createMusic()
const preview = createHandPreview(el('hand-preview'))
let stage: ReturnType<typeof createStage> | undefined
let hands: ReturnType<typeof createGestures> | undefined
let clean = false,
  sound = false,
  cam = false,
  camRequest = 0,
  timer = 0
const names: Record<Phase, string> = {
  forest: '林间',
  vortex: '星涡',
  adorn: '缀光',
  ignite: '初耀',
  free: '极夜',
}
function notify(text: string) {
  clearTimeout(timer)
  el('notice').textContent = text
  timer = window.setTimeout(() => {
    el('notice').textContent = ''
  }, 3200)
}
function setClean(on: boolean) {
  clean = on
  root.classList.toggle('clean', on)
  stage?.setClean(on)
  if (on) setCard(false)
  for (const node of document.querySelectorAll<HTMLElement>('.overlay')) node.inert = on
  el('exit-clean').hidden = !on
  if (on) el('stage').focus({ preventScroll: true })
  else {
    action('clean').focus({ preventScroll: true })
    if (document.fullscreenElement === root) void document.exitFullscreen().catch(() => {})
  }
}
function chapter(key: Phase) {
  root.dataset.phase = key
  el('chapter').textContent = key === 'free' && root.dataset.theme === 'true' ? '绯夜' : names[key]
  action('skip').hidden = key === 'free'
  action('replay').hidden = key !== 'free'
}
action('skip').onclick = () => stage?.skip()
action('replay').onclick = () => {
  stage?.replay()
  music.replay()
}
action('scatter').onclick = () => stage?.setScatter(root.dataset.scatter !== 'true')
action('wave').onclick = () => stage?.wave()
action('theme').onclick = () => stage?.setTheme()
action('travel').onclick = () => stage?.setTravel(root.dataset.travel !== 'true')
action('clean').onclick = () => {
  setClean(true)
  if (document.fullscreenEnabled) void root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})
}
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && clean) setClean(false)
})
el('exit-clean').onclick = () => setClean(false)
action('sound').onclick = async () => {
  const b = action('sound')
  b.disabled = true
  try {
    await music.setEnabled(!sound)
    sound = !sound
    b.setAttribute('aria-pressed', String(sound))
    b.setAttribute('aria-label', sound ? '关闭配乐' : '开启配乐')
  } catch {
    notify('当前浏览器未能启动配乐。')
  } finally {
    b.disabled = false
  }
}
function cameraState(on: boolean) {
  cam = on
  el('hint').textContent = on ? '张掌散星 · 握拳聚星 · 捏合光绘 · 食指启礼 · 挥手换景' : '按住引力 · 松开斥力 · 轻触礼盒'
  const b = action('camera')
  b.setAttribute('aria-pressed', String(on))
  b.setAttribute('aria-label', on ? '关闭摄像头手势' : '开启摄像头手势')
}
function stopHands() {
  camRequest++
  hands?.disable()
  cameraState(false)
  action('camera').removeAttribute('aria-busy')
}
action('camera').onclick = async () => {
  const b = action('camera')
  if (cam || b.hasAttribute('aria-busy')) {
    stopHands()
    return
  }
  const request = ++camRequest
  b.setAttribute('aria-busy', 'true')
  notify('正在开启手势，可再次轻触取消')
  try {
    const { createGestures } = await import('./gesture')
    if (request !== camRequest) return
    hands ??= createGestures({
      event: (event) => {
        stage?.gesture(event)
        preview.event(event)
      },
      preview: (video) => {
        if (video) preview.attach(video)
        else preview.detach()
        makeRoom()
      },
      ready: () => preview.ready(),
      track: (frame) => {
        stage?.hand(frame)
        preview.track(frame)
      },
      stopped: (message) => {
        cameraState(false)
        if (message) notify(message)
      },
    })
    await hands.enable()
    if (request !== camRequest) return
    cameraState(true)
    notify('手势已开启 · 伸出手，唤醒星光')
  } catch (error) {
    if (request === camRequest) {
      cameraState(false)
      notify(error instanceof Error ? error.message : '摄像头暂不可用。')
    }
  } finally {
    if (request === camRequest) b.removeAttribute('aria-busy')
  }
}
const nameField = el('wish-name') as HTMLInputElement
let recipient = nameFromLink(),
  naming = 0
function makeRoom() {
  stage?.setGreetingLow(!el('wish').hidden || !el('hand-preview').hidden)
}
function setCard(open: boolean, refocus = false) {
  if (el('wish').hidden === !open) return
  el('wish').hidden = !open
  action('wish').setAttribute('aria-expanded', String(open))
  if (open) {
    nameField.value = recipient
    nameField.focus({ preventScroll: true })
    nameField.select()
  } else {
    commitName()
    if (refocus) action('wish').focus({ preventScroll: true })
  }
  makeRoom()
}
function showName() {
  stage?.setName(recipient)
  document.title = titleFor(recipient)
  el('wish-preview').textContent = recipient ? `${recipient} · ${WISH}` : WISH
}
function commitName() {
  clearTimeout(naming)
  recipient = cleanName(nameField.value)
  // The address bar is always the link to share, also for a browser's own share menu.
  history.replaceState(history.state, '', linkFor(recipient))
  showName()
}
async function copyLink(link: string) {
  try {
    await navigator.clipboard.writeText(link)
    return true
  } catch {
    // Plain HTTP and some in-app browsers have no clipboard API.
    const box = document.createElement('textarea')
    box.value = link
    box.style.cssText = 'position:fixed;opacity:0;font-size:16px'
    el('wish').append(box)
    box.select()
    const copied = document.execCommand('copy')
    box.remove()
    return copied
  }
}
action('wish').onclick = () => setCard(el('wish').hidden, true)
action('wish-close').onclick = () => setCard(false, true)
nameField.oninput = (e) => {
  clearTimeout(naming)
  if (!(e as InputEvent).isComposing) naming = window.setTimeout(commitName, 350)
}
nameField.addEventListener('compositionend', () => {
  clearTimeout(naming)
  naming = window.setTimeout(commitName, 350)
})
;(el('wish') as HTMLFormElement).onsubmit = async (e) => {
  e.preventDefault()
  commitName()
  nameField.value = recipient
  const link = linkFor(recipient)
  if (await copyLink(link)) {
    notify(recipient ? `已复制，发给${recipient}吧` : '链接已复制')
    setCard(false, true)
  } else notify('未能自动复制，请复制地址栏链接')
}
const canShare = typeof navigator.share === 'function'
action('wish-share').hidden = !canShare
action('wish-share').onclick = () => {
  commitName()
  void navigator
    .share({ title: titleFor(recipient), text: recipient ? `${recipient}，${WISH}！` : `${WISH}！`, url: linkFor(recipient) })
    .catch(() => {})
}
showName()
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !el('wish').hidden) {
    if (!e.isComposing) setCard(false, true)
    return
  }
  if (e.target instanceof HTMLInputElement) return
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || !stage) return
  const k = e.key.toLowerCase()
  if (k === 'escape' && clean) setClean(false)
  else if (k === 'h') setClean(!clean)
  else if (k === 'r') {
    stage.replay()
    music.replay()
  } else if (k === 's') stage.setScatter(root.dataset.scatter !== 'true')
  else if (k === 'w') stage.wave()
  else if (k === 'f') stage.setTravel(root.dataset.travel !== 'true')
})
function lost() {
  stage = undefined
  stopHands()
  setClean(false)
  setCard(false)
  root.classList.add('failed')
  el('stage').replaceChildren()
  void music.setEnabled(false).catch(() => {})
  document.querySelector<HTMLElement>('.instruments')!.hidden = true
  el('unavailable').hidden = false
}
el('retry').onclick = () => location.reload()
void (async () => {
  try {
    const { createStage } = await import('./stage')
    stage = createStage(el('stage'), {
      chapter,
      restore: () => setClean(false),
      lost,
      sound: () => music.chime(),
      beat: () => music.level(),
      gift: (i) => {
        root.dataset.gift = String(i)
        notify(['绯红礼盒已开启', '鎏金礼盒已开启', '翡翠礼盒已开启'][i])
      },
      state: (kind, on) => {
        root.dataset[kind] = String(on)
        const b = action(kind)
        b.setAttribute('aria-pressed', String(on))
        b.querySelector('span')!.textContent =
          kind === 'scatter' ? (on ? '重组' : '解体') : kind === 'travel' ? (on ? '返回' : '穿行') : '换景'
        if (kind === 'theme' && root.dataset.phase === 'free')
          el('chapter').textContent = on ? '绯夜' : '极夜'
      },
    })
    showName()
    makeRoom()
  } catch (e) {
    console.error('Winter scene unavailable', e)
    lost()
  }
})()
