// The twelve reference frames of the mockup: solved camera and car pose in the shot's anchor frame
// (x right, y up, z forward, metres; degrees), with per-second rates for motion blur. From
// docs/analysis/solve_shot*.json. `patch` is [x, z, radius, strength] of a pool of extra sunlight.
import { RC_A_DAWN, RC_B_LAKE_BRIDGE, RC_D_RIDGE, RC_E_VILLAGE } from './enums.js';

function shot(film, recipe, anchorS, d, extra) {
  return { film, recipe, anchorS, align: 1, head: -1, patch: null, ...d, ...extra };
}

const A = RC_A_DAWN, B = RC_B_LAKE_BRIDGE, D = RC_D_RIDGE, E = RC_E_VILLAGE;
const C_S = 175; // shot 3 starts this far past the anchor of recipe B

export const shots = {
  A1: shot(10, A, 0, { cam: [5.238, 5.483, -9.321], yaw: -9.135, pitch: -13.797, roll: 0.22, fov: 47.892, car: [-0.063, -0.575, 4.001], carYaw: -1.82, carPitch: -7.01, carRoll: -1.13, camVel: [0.455, -2.055, 11.98], yawRate: -6.415, pitchRate: 1.905, carVel: [-0.44, -1.65, 11.61], brake: 0.5 }),
  A2: shot(97, A, 0, { cam: [-4.446, -1.45, 34.995], yaw: -63.758, pitch: -5.616, roll: -0.534, fov: 47.892, car: [-13.53, -4.175, 37.845], carYaw: -44.52, carPitch: -1.91, carRoll: -2.86, camVel: [-9.515, -1.68, 12.84], yawRate: -21.23, pitchRate: 4.365, carVel: [-9.575, -0.94, 9.275], brake: 0 }),
  B1: shot(118, B, 0, { cam: [-7.845, 9.526, -7.159], yaw: 2.841, pitch: -26.202, roll: 0.813, fov: 49.987, car: [-0.77, -1.077, 3.779], carYaw: -16.3, carPitch: -8.2, carRoll: -3.06, camVel: [4.825, -4.67, 3.05], yawRate: -22.17, pitchRate: 8.07, carVel: [-3.575, -1.32, 7.635], brake: 0 }),
  B2: shot(172, B, 0, { cam: [-8.217, 0.98, 6.097], yaw: -23.469, pitch: -13.084, roll: 0.707, fov: 49.987, car: [-13.449, -4.937, 21.599], carYaw: -36.78, carPitch: -9.28, carRoll: 4.32, camVel: [-10.07, -4.27, 12.635], yawRate: -2.03, pitchRate: 3.42, carVel: [-10.44, -2.98, 13.025], brake: 0 }),
  C1: shot(199, B, C_S, { cam: [-2.279, 2.016, -3.163], yaw: 5.612, pitch: -3.837, roll: 0.008, fov: 51.411, car: [0.035, -1.229, 6.614], carYaw: 1.33, carPitch: -8.6, carRoll: 1.55, camVel: [0.28, -4.92, 26.01], yawRate: -0.06, pitchRate: 6.405, carVel: [0.175, -4.87, 28.09], brake: 0 }, { head: 0, patch: [-15, 200, 100, 1] }),
  C2: shot(220, B, C_S, { cam: [-1.742, -1.175, 15.5], yaw: 4.764, pitch: 0.825, roll: 0.048, fov: 51.411, car: [0.375, -3.591, 25.438], carYaw: 4.21, carPitch: -4.91, carRoll: -0.11, camVel: [0.815, -3.14, 22.36], yawRate: -2.445, pitchRate: 2.985, carVel: [0.89, -1.33, 20.91], brake: 1 }, { head: 0, patch: [-15, 200, 100, 1] }),
  C3: shot(250, B, C_S, { cam: [-0.66, -2.872, 40.556], yaw: -8.739, pitch: 1.305, roll: 0.41, fov: 51.411, car: [0.617, -4.751, 48.307], carYaw: 8.85, carPitch: -3.18, carRoll: -0.45, camVel: [0.885, -0.585, 19.14], yawRate: -21.4, pitchRate: 3.155, carVel: [-1.355, -2.37, 19.96], brake: 1 }, { head: 1, patch: [-25, 210, 100, 1] }),
  C4: shot(271, B, C_S, { cam: [-0.871, -3.877, 56.231], yaw: -30.378, pitch: 7.273, roll: 0.972, fov: 51.411, car: [-3.17, -6.007, 63.734], carYaw: -38.51, carPitch: -2.18, carRoll: 1.94, camVel: [-2.645, -1.65, 21.905], yawRate: -32.845, pitchRate: 10.875, carVel: [-7.13, 0.285, 18.31], brake: 1 }, { head: 1, patch: [-60, 200, 100, 1] }),
  D1: shot(289, D, 0, { cam: [-0.491, 2.072, -1.372], yaw: -7.35, pitch: -6.558, roll: -0.37, fov: 49.18, car: [-0.905, -0.624, 6.043], carYaw: -5.68, carPitch: -5.59, carRoll: -3.09, camVel: [-1.205, -1.18, 19.8], yawRate: -2.99, pitchRate: -3.91, carVel: [-2.625, -1.94, 18.71], brake: 1 }, { patch: [28, 75, 55, 1] }),
  D2: shot(337, D, 0, { cam: [-2.659, -0.586, 26.385], yaw: -10.812, pitch: -11.426, roll: 0.077, fov: 49.18, car: [-4.464, -4.222, 33.141], carYaw: -9.12, carPitch: -8.55, carRoll: -0.43, camVel: [-1.885, -2.425, 18.03], yawRate: -0.99, pitchRate: -1.82, carVel: [-2.51, -3.29, 19.125], brake: 1 }, { patch: [26, 100, 55, 1] }),
  E1: shot(361, E, 0, { cam: [-4.262, 2.509, -8.026], yaw: 6.89, pitch: 1.328, roll: 0.053, fov: 51.507, car: [0.061, 0.14, 5.261], carYaw: 2.44, carPitch: -0.14, carRoll: 0.18, camVel: [0.07, 1.77, 11.77], yawRate: -4.17, pitchRate: -3.29, carVel: [0.41, 0.32, 13.315], brake: 1 }),
  E2: shot(415, E, 0, { cam: [-4.79, 6.693, 6.491], yaw: -11.021, pitch: -5.451, roll: 0.227, fov: 51.507, car: [0.337, 0.091, 27.399], carYaw: -5.49, carPitch: 0.45, carRoll: -0.15, camVel: [-0.385, 2.005, 5.04], yawRate: -7.06, pitchRate: -2.63, carVel: [-0.82, -0.045, 8.375], brake: 1 }),
};
