package no.gopanda.arcoreroom

/** Small vector helpers for the capture (kept free of Android types). */
object CaptureMath {
  /**
   * Intersection of the ray origin + t·dir (t > 0) with the horizontal plane y = floorY, or null when the ray points
   * up / parallel or the point is further than maxDistance metres (too flat an angle to be accurate).
   */
  fun rayFloor(origin: FloatArray, dir: FloatArray, floorY: Float, maxDistance: Float = 8f): FloatArray? {
    if (dir[1] > -0.05f) return null
    val t = (floorY - origin[1]) / dir[1]
    if (t <= 0f || t > maxDistance) return null
    return floatArrayOf(origin[0] + dir[0] * t, floorY, origin[2] + dir[2] * t)
  }
}
