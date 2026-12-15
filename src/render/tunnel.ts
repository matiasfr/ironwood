import { Vector3, type Matrix4 } from 'three'
import type { Placement } from './stack.ts'

// The two spans form a moving window from the smokebox to the guard van.
// All points are in view space, so zoom affects the train and window equally.
export class TunnelWindow {
  readonly axis = [new Vector3(), new Vector3(), new Vector3()] as const

  update(front: Placement, middle: Placement, rear: Placement, view: Matrix4, follow: boolean) {
    if (!follow) {
      this.axis[0].set(0, 0, 0)
      return
    }
    // Stop just inside the vehicle ends. The rounded feather extends beyond them.
    this.axis[0].set(front.x + .84 * Math.cos(front.yaw), front.y + .84 * Math.sin(front.yaw), front.z + .77)
      .applyMatrix4(view)
    this.axis[1].set(middle.x, middle.y, middle.z + .58).applyMatrix4(view)
    this.axis[2].set(rear.x - .67 * Math.cos(rear.yaw), rear.y - .67 * Math.sin(rear.yaw), rear.z + .69)
      .applyMatrix4(view)
  }
}

// All stacked slices sharing a pixel must accept or discard it together.
// Reuse the foreground tree pattern, including on hilltop contact shadows.
export const dither = `
float screenThreshold() {
  vec2 d = mod(floor(gl_FragCoord.xy), 4.);
  return mod(2. * d.x + 3. * d.y + 4. * mod(d.x + d.y, 2.), 8.) / 8.;
}`

export const tunnelMask = `
uniform vec3 tunnelAxis[3];

float opening(vec3 point, vec3 a, vec3 b) {
  vec3 span = b - a;
  float t = clamp(dot(point.xy - a.xy, span.xy) / max(dot(span.xy, span.xy), .0001), 0., 1.);
  vec3 offset = point - mix(a, b, t);
  // Only peel the near rock. Leave the far wall and the stone portals in place.
  float inFront = smoothstep(-.08, .45, offset.z);
  return inFront * (1. - smoothstep(.85, 2.85, dot(offset.xy, offset.xy)));
}

bool insideWindow(vec3 point) {
  if (tunnelAxis[0].z == 0.) return false;
  float fade = max(opening(point, tunnelAxis[0], tunnelAxis[1]),
                   opening(point, tunnelAxis[1], tunnelAxis[2]));
  return screenThreshold() >= 1. - fade;
}`
