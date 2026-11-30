import * as THREE from 'three'

// The lake is a few centimetres below the clearing. Its render target only
// needs the radiant objects above it; rippled ice diffuses the reflected detail.
export function createIceReflection(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  landscape: THREE.Group,
  mobile: boolean,
) {
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true })
  const camera = new THREE.PerspectiveCamera()
  const matrix = new THREE.Matrix4(),
    bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
  const up = new THREE.Vector3(0, 1, 0),
    aim = new THREE.Vector3()
  let last = -10
  return {
    texture: target.texture,
    matrix,
    resize(w: number, h: number) {
      const size = mobile ? 360 : 640,
        scale = Math.min(0.5, size / Math.max(w, h))
      target.setSize(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)))
      last = -10
    },
    update(t: number, source: THREE.PerspectiveCamera) {
      if (t - last < (mobile ? 0.15 : 0.088)) return
      last = t
      source.getWorldDirection(aim).add(source.position)
      camera.position.copy(source.position)
      camera.position.y = -0.24 - camera.position.y
      aim.y = -0.24 - aim.y
      camera.up.set(0, 1, 0).applyQuaternion(source.quaternion).reflect(up)
      camera.lookAt(aim)
      camera.projectionMatrix.copy(source.projectionMatrix)
      camera.projectionMatrixInverse.copy(source.projectionMatrixInverse)
      camera.updateMatrixWorld()
      matrix.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse)
      const previous = renderer.getRenderTarget()
      landscape.visible = false
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)
      renderer.setRenderTarget(previous)
      landscape.visible = true
    },
  }
}
