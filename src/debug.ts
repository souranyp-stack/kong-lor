import * as T from 'three'
import { route, length, duration } from './route.ts'

export function makeOverview(scene: T.Scene, passenger: T.PerspectiveCamera) {
  const plan = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 600)
  plan.position.set(0, 270, -189)
  plan.up.set(-1, 0, 0)
  plan.lookAt(0, 0, -189)
  const info = document.querySelector<HTMLElement>('#info')!
  const path = new T.Mesh(
    new T.TubeGeometry(route, 540, 0.52, 6, false),
    new T.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false }),
  )
  path.renderOrder = 10
  scene.add(path)
  // A clipped-to-scale version of the passenger frustum makes its direction
  // legible on the plan. The original camera keeps its full far plane.
  const proxy = new T.PerspectiveCamera()
  const helper = new T.CameraHelper(proxy)
  const white = new T.Color(0xffffff)
  helper.setColors(white, white, white, white, white)
  helper.renderOrder = 11
  const lines = helper.material as T.LineBasicMaterial
  lines.depthTest = lines.depthWrite = false
  scene.add(helper)
  const highlight = new T.Mesh(
    new T.RingGeometry(5, 5.75, 48),
    new T.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false }),
  )
  highlight.rotation.x = -Math.PI / 2
  highlight.renderOrder = 12
  scene.add(highlight)
  return {
    camera: plan,
    resize(aspect: number) {
      const width = Math.max(424, 180 * aspect)
      plan.left = -width / 2
      plan.right = width / 2
      plan.top = width / 2 / aspect
      plan.bottom = -plan.top
      plan.updateProjectionMatrix()
      proxy.fov = passenger.fov
      proxy.aspect = aspect
      proxy.near = passenger.near
      proxy.far = 17
      proxy.updateProjectionMatrix()
      helper.update()
    },
    update(p: T.Vector3, progress: number, seconds: number) {
      if (proxy.fov !== passenger.fov) {
        proxy.fov = passenger.fov
        proxy.updateProjectionMatrix()
        helper.update()
      }
      proxy.position.copy(passenger.position)
      proxy.quaternion.copy(passenger.quaternion)
      proxy.updateMatrixWorld()
      highlight.position.copy(p)
      info.textContent =
        'KONG LOR   /   PLAN VIEW\n' +
        seconds.toFixed(2) +
        ' / ' +
        duration +
        ' s    ' +
        (progress * length).toFixed(1) +
        ' / ' +
        length.toFixed(1) +
        ' m'
    },
  }
}
