/**
 * Exponential moving average smoother for 3D pose.
 */
export function smoothPose(prevPose, newPose, alpha = 0.15) {
  if (!prevPose) return newPose; // first frame

  return {
    x: prevPose.x + alpha * (newPose.x - prevPose.x),
    y: prevPose.y + alpha * (newPose.y - prevPose.y),
    z: prevPose.z + alpha * (newPose.z - prevPose.z),
  };
}

/**
 * Deadzone filter — ignores small motion within threshold.
 */
export function applyDeadzone(pose, threshold = [0.01, 0.01, 0.01]) {
    const [x,y,z] = threshold
  return {
    x: Math.abs(pose.x) < x ? 0 : pose.x,
    y: Math.abs(pose.y) < y ? 0 : pose.y,
    z: pose.z, // usually skip deadzone on depth
  };
}