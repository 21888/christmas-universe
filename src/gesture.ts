import { createHandReader, type HandEvent, type HandFrame, type Point } from './handPose'
import sdk from '@mediapipe/tasks-vision?url'
import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import wasm from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'

interface GestureCallbacks {
  stopped(message: string): void
  preview(video?: HTMLVideoElement): void
  ready(): void
  track(frame?: HandFrame): void
  event(event: HandEvent): void
}

function cameraMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return '请允许访问摄像头后再试。'
    if (error.name === 'NotFoundError') return '未找到可用的摄像头。'
    if (error.name === 'NotReadableError') return '摄像头正在使用，请稍后再试。'
  }
  return error instanceof Error ? error.message : '手势追踪未能启动。'
}

export function createGestures(callbacks: GestureCallbacks) {
  let current: AbortController | undefined
  let pending: Promise<void> | undefined

  function disable() {
    current?.abort()
    current = undefined
    pending = undefined
  }

  async function start(session: AbortController) {
    const signal = session.signal
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('摄像头需要 HTTPS 或本机访问。')
    if (!window.Worker || !window.OffscreenCanvas || !window.createImageBitmap) throw new Error('此浏览器不支持手势追踪。')
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: {facingMode: 'user', width: {ideal: 640}, height: {ideal: 480}, frameRate: {ideal: 30, max: 30}},
    })
    const stopTracks = () => stream.getTracks().forEach(track => track.stop())
    if (signal.aborted) { stopTracks(); signal.throwIfAborted() }
    signal.addEventListener('abort', stopTracks, {once: true})
    const video = document.createElement('video')
    video.playsInline = true
    video.muted = true
    video.srcObject = stream
    signal.addEventListener('abort', () => { video.pause(); video.srcObject = null }, {once: true})
    await video.play()
    signal.throwIfAborted()
    callbacks.preview(video)
    signal.addEventListener('abort', () => callbacks.preview(), {once: true})

    const workerUrl = new URL(import.meta.env.BASE_URL+'hand/track.js', document.baseURI)
    const worker = new Worker(workerUrl, {type: 'module', name: 'hand-landmarks'})
    let frameId = 0, lastSent = -Infinity, lastVideoTime = -1, busy = false
    let active = false
    const reader = createHandReader()
    const interval = matchMedia('(pointer:coarse)').matches ? 50 : 32
    function release(force = false) {
      const {gone, events} = reader.miss(performance.now(), force)
      events.forEach(callbacks.event)
      if (gone) callbacks.track()
    }
    signal.addEventListener('abort', () => {
      cancelAnimationFrame(frameId)
      worker.terminate()
      release(true)
    }, {once:true})

    function accept(points?: Point[], world?: Point[]) {
      if (!points || !world || !video.videoWidth) { release(); return }
      const {frame, events} = reader.read(points, world, video.videoWidth/video.videoHeight, performance.now())
      callbacks.track(frame)
      events.forEach(callbacks.event)
    }
    function interrupted(message: string) {
      if (!signal.aborted) { disable(); callbacks.stopped(message) }
    }
    async function sample(time: number) {
      if (signal.aborted) return
      frameId = requestAnimationFrame(sample)
      if (document.hidden || busy || time-lastSent < interval || video.readyState < 2 || video.currentTime === lastVideoTime) return
      busy = true
      lastSent = time; lastVideoTime = video.currentTime
      try {
        const frame = await createImageBitmap(video)
        if (signal.aborted) { frame.close(); return }
        worker.postMessage({type: 'frame', frame, time}, [frame])
      } catch {
        interrupted('视频输入已中断，可重新开启手势。')
      }
    }
    await new Promise<void>((resolve,reject) => {
      const failed = (message: string) => {
        if (active) interrupted(message)
        else reject(new Error(message))
      }
      signal.addEventListener('abort', () => reject(signal.reason), {once: true})
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => failed('摄像头已断开。'), {signal})
      }
      worker.onerror = () => failed('手势引擎未能加载。')
      worker.onmessage = ({data}) => {
        if (signal.aborted) return
        if (data.type === 'ready') {
          active = true
          callbacks.ready()
          frameId = requestAnimationFrame(sample)
          resolve()
        } else if (data.type === 'pose') {
          busy = false
          accept(data.points, data.world)
        } else failed('手势追踪不可用，可继续触屏或鼠标操作。')
      }
      const absolute = (url: string) => new URL(url, document.baseURI).href
      worker.postMessage({type:'init', sdk:absolute(sdk), loader:absolute(loader), wasm:absolute(wasm)})
    })
    window.addEventListener('pagehide', () => interrupted('手势追踪已关闭。'), {once:true, signal})
    document.addEventListener('visibilitychange', () => { if (document.hidden) release(true) }, {signal})
  }
  return {
    enable(): Promise<void> {
      if (pending) return pending
      const session = new AbortController()
      current = session
      pending = start(session).catch(error => {
        if (current === session) disable()
        if (session.signal.aborted && error instanceof DOMException && error.name === 'AbortError') throw error
        throw new Error(cameraMessage(error))
      })
      return pending
    },
    disable,
  }
}
