// Each activation owns its own worker and MediaPipe graph.
let tracker
self.onmessage = async ({data}) => {
  try {
    if (data.type === 'init') {
      const {HandLandmarker} = await import(data.sdk)
      tracker = await HandLandmarker.createFromOptions({
        wasmLoaderPath: data.loader,
        wasmBinaryPath: data.wasm,
      }, {
        baseOptions: {modelAssetPath: new URL('hand_landmarker.task', location.href).href, delegate: 'CPU'},
        runningMode: 'VIDEO', numHands: 1, minTrackingConfidence: .6,
      })
      self.postMessage({type: 'ready'})
      return
    }
    try {
      const result = tracker.detectForVideo(data.frame, data.time)
      self.postMessage({type: 'pose', points: result.landmarks[0], world: result.worldLandmarks[0]})
    } finally {
      data.frame.close()
    }
  } catch (error) {
    self.postMessage({type: 'error', message: String(error)})
  }
}
