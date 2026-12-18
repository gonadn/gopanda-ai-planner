package no.gopanda.arcoreroom

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import com.google.ar.core.Config
import com.google.ar.core.DepthPoint
import com.google.ar.core.Frame
import com.google.ar.core.Plane
import com.google.ar.core.Point
import com.google.ar.core.Session
import com.google.ar.core.TrackingState
import org.json.JSONArray
import org.json.JSONObject
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.abs
import kotlin.math.hypot

/**
 * Guided ARCore room capture. Steps:
 *  1. FLOOR   – move the phone over the floor until ARCore tracks a horizontal upward plane (floor = lowest one).
 *  2. CORNERS – aim the centre reticle at each wall-floor corner in walking order and tap "Legg til hjørne".
 *               The point is the reticle ray intersected with the floor plane (y = floorY); with the Depth API a
 *               depth hit within 15 cm snaps x/z to the real surface.
 *  3. HEIGHT  – aim at the wall-ceiling corner: a wall/depth hit 1.5–5 m above the floor gives the height; or type it.
 *  4. OPENINGS – per door/window: tap the two lower corners (doors on the floor, windows on the wall), type the height.
 * Result (EXTRA_RESULT): JSON GuidedCapture (src/geometry/arcore.ts), ARCore world frame (metres, y up).
 * Nothing is verified: the app shows every value as UNCONFIRMED with method ARCORE_GUIDED.
 */
class GuidedCaptureActivity : Activity(), GLSurfaceView.Renderer {
  private enum class Step { FLOOR, CORNERS, HEIGHT, OPENINGS }

  private lateinit var surface: GLSurfaceView
  private lateinit var title: TextView
  private lateinit var detail: TextView
  private lateinit var input: EditText
  private lateinit var primary: Button
  private lateinit var secondary: Button
  private lateinit var undo: Button
  private lateinit var typeDoor: Button
  private lateinit var typeWindow: Button
  private lateinit var strings: Strings

  private var session: Session? = null
  private val background = CameraBackground()
  private var viewportChanged = false
  private var viewportWidth = 0
  private var viewportHeight = 0

  // Written on the GL thread, read on the UI thread.
  @Volatile private var floorY: Float? = null
  @Volatile private var aim: FloatArray? = null
  @Volatile private var aimWall: FloatArray? = null
  @Volatile private var aimCeilingHeight: Float? = null
  @Volatile private var tracking = false
  @Volatile private var depthEnabled = false
  @Volatile private var depthSnapped = false

  private var step = Step.FLOOR
  private val corners = mutableListOf<FloatArray>()
  private var ceilingHeight: Float? = null
  private var ceilingMeasured = false
  private val openings = JSONArray()
  private var openingType = "DOOR"
  private val openingPoints = mutableListOf<FloatArray>()
  private var lastUi = 0L
  private var installRequested = false

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    strings = Strings.forLocale(intent.getStringExtra(EXTRA_LOCALE) ?: "nb")
    buildUi()
    if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
      requestPermissions(arrayOf(Manifest.permission.CAMERA), PERMISSION_REQUEST)
    }
  }

  override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
    super.onRequestPermissionsResult(requestCode, permissions, grantResults)
    if (requestCode == PERMISSION_REQUEST && grantResults.firstOrNull() != PackageManager.PERMISSION_GRANTED) {
      finishWithError("camera_permission_denied")
    }
  }

  override fun onResume() {
    super.onResume()
    if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) return
    if (session == null) {
      try {
        val install = com.google.ar.core.ArCoreApk.getInstance().requestInstall(this, !installRequested)
        if (install == com.google.ar.core.ArCoreApk.InstallStatus.INSTALL_REQUESTED) {
          installRequested = true
          return
        }
        val s = Session(this)
        val config = Config(s).apply {
          planeFindingMode = Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL
          focusMode = Config.FocusMode.AUTO
          updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
          if (s.isDepthModeSupported(Config.DepthMode.AUTOMATIC)) depthMode = Config.DepthMode.AUTOMATIC
        }
        s.configure(config)
        depthEnabled = config.depthMode == Config.DepthMode.AUTOMATIC
        session = s
      } catch (t: Throwable) {
        finishWithError("arcore_unavailable")
        return
      }
    }
    try {
      session?.resume()
    } catch (t: Throwable) {
      finishWithError("camera_unavailable")
      return
    }
    surface.onResume()
  }

  override fun onPause() {
    super.onPause()
    if (::surface.isInitialized) surface.onPause()
    session?.pause()
  }

  override fun onDestroy() {
    session?.close()
    session = null
    super.onDestroy()
  }

  @Deprecated("Back cancels the capture")
  override fun onBackPressed() {
    setResult(RESULT_CANCELED)
    finish()
  }

  // ---- GL ----

  override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
    GLES20.glClearColor(0f, 0f, 0f, 1f)
    background.create()
  }

  override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
    GLES20.glViewport(0, 0, width, height)
    viewportWidth = width
    viewportHeight = height
    viewportChanged = true
  }

  override fun onDrawFrame(gl: GL10?) {
    GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
    val s = session ?: return
    try {
      if (viewportChanged) {
        @Suppress("DEPRECATION")
        val rotation = if (Build.VERSION.SDK_INT >= 30) display?.rotation ?: 0 else windowManager.defaultDisplay.rotation
        s.setDisplayGeometry(rotation, viewportWidth, viewportHeight)
        viewportChanged = false
      }
      s.setCameraTextureName(background.textureId)
      val frame = s.update()
      background.draw(frame)
      track(s, frame)
    } catch (_: Throwable) {
      // A dropped frame is harmless; tracking state shows the problem to the customer.
    }
    val now = System.currentTimeMillis()
    if (now - lastUi > 150) {
      lastUi = now
      runOnUiThread { refreshUi() }
    }
  }

  private fun track(s: Session, frame: Frame) {
    val camera = frame.camera
    tracking = camera.trackingState == TrackingState.TRACKING
    if (!tracking) {
      aim = null; aimWall = null; aimCeilingHeight = null
      return
    }
    // Floor: the lowest tracked upward-facing plane (not subsumed).
    var lowest: Float? = floorY
    for (plane in s.getAllTrackables(Plane::class.java)) {
      if (plane.trackingState != TrackingState.TRACKING || plane.subsumedBy != null) continue
      if (plane.type != Plane.Type.HORIZONTAL_UPWARD_FACING) continue
      val y = plane.centerPose.ty()
      if (lowest == null || y < lowest) lowest = y
    }
    floorY = lowest
    val pose = camera.pose
    val origin = floatArrayOf(pose.tx(), pose.ty(), pose.tz())
    val z = pose.zAxis
    val dir = floatArrayOf(-z[0], -z[1], -z[2])
    val hits = frame.hitTest(viewportWidth / 2f, viewportHeight / 2f)
    val fy = lowest
    var floorPoint = if (fy != null) CaptureMath.rayFloor(origin, dir, fy) else null
    depthSnapped = false
    // The ray point stays fixed while depth hits are compared with it (floorPoint is reassigned in the loop,
    // so it cannot be smart-cast to non-null there).
    val rayPoint = floorPoint
    if (rayPoint != null && fy != null) {
      for (hit in hits) {
        if (hit.trackable !is DepthPoint) continue
        val p = hit.hitPose
        if (abs(p.ty() - fy) < 0.15f && hypot(p.tx() - rayPoint[0], p.tz() - rayPoint[2]) < 0.15f) {
          floorPoint = floatArrayOf(p.tx(), fy, p.tz())
          depthSnapped = true
          break
        }
      }
    }
    aim = floorPoint
    // Wall point (windows, ceiling): vertical plane, depth point or feature point.
    var wall: FloatArray? = null
    for (hit in hits) {
      val t = hit.trackable
      val ok = (t is Plane && t.type == Plane.Type.VERTICAL && t.isPoseInPolygon(hit.hitPose)) || t is DepthPoint || t is Point
      if (ok) {
        val p = hit.hitPose
        wall = floatArrayOf(p.tx(), p.ty(), p.tz())
        break
      }
    }
    aimWall = wall
    aimCeilingHeight = if (wall != null && fy != null) (wall[1] - fy).takeIf { it in 1.5f..5f } else null
  }

  // ---- UI ----

  private fun buildUi() {
    val root = FrameLayout(this)
    surface = GLSurfaceView(this).apply {
      preserveEGLContextOnPause = true
      setEGLContextClientVersion(2)
      setEGLConfigChooser(8, 8, 8, 8, 16, 0)
      setRenderer(this@GuidedCaptureActivity)
      renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
    }
    root.addView(surface)
    root.addView(Reticle(this), FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
    val top = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(Color.argb(170, 0, 28, 156))
      setPadding(32, 48, 32, 24)
    }
    title = TextView(this).apply { setTextColor(Color.WHITE); textSize = 18f }
    detail = TextView(this).apply { setTextColor(Color.WHITE); textSize = 14f }
    top.addView(title)
    top.addView(detail)
    root.addView(top, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP))

    val bottom = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setBackgroundColor(Color.argb(200, 0, 0, 0))
      setPadding(24, 24, 24, 48)
    }
    input = EditText(this).apply {
      inputType = InputType.TYPE_CLASS_NUMBER
      setTextColor(Color.WHITE)
      setHintTextColor(Color.LTGRAY)
      visibility = View.GONE
    }
    bottom.addView(input)
    val types = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; visibility = View.GONE }
    typeDoor = Button(this).apply { text = strings.door; setOnClickListener { openingType = "DOOR"; openingPoints.clear(); refreshUi() } }
    typeWindow = Button(this).apply { text = strings.window; setOnClickListener { openingType = "WINDOW"; openingPoints.clear(); refreshUi() } }
    types.addView(typeDoor, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    types.addView(typeWindow, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    types.tag = "types"
    bottom.addView(types)
    val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
    undo = Button(this).apply { text = strings.undo; setOnClickListener { onUndo() } }
    secondary = Button(this).apply { setOnClickListener { onSecondary() } }
    primary = Button(this).apply { setOnClickListener { onPrimary() } }
    row.addView(undo, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    row.addView(secondary, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
    row.addView(primary, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1.4f))
    bottom.addView(row)
    root.addView(bottom, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM))
    setContentView(root)
    refreshUi()
  }

  private fun refreshUi() {
    if (step == Step.FLOOR && floorY != null) step = Step.CORNERS
    val types = (input.parent as LinearLayout).findViewWithTag<View>("types")
    input.visibility = if (step == Step.HEIGHT || (step == Step.OPENINGS && openingPoints.size == 2)) View.VISIBLE else View.GONE
    types.visibility = if (step == Step.OPENINGS) View.VISIBLE else View.GONE
    val trackingNote = if (!tracking) "\n" + strings.trackingLost else ""
    val depthNote = if (depthEnabled) strings.depthOn else strings.depthOff
    when (step) {
      Step.FLOOR -> {
        title.text = strings.floorTitle
        detail.text = strings.floorDetail + trackingNote
        primary.text = strings.addCorner; primary.isEnabled = false
        secondary.text = strings.cancel; secondary.isEnabled = true
        undo.isEnabled = false
      }
      Step.CORNERS -> {
        title.text = strings.cornersTitle.format(corners.size)
        detail.text = strings.cornersDetail + " " + depthNote + (if (depthSnapped) " ✓" else "") + trackingNote
        primary.text = strings.addCorner; primary.isEnabled = tracking && aim != null
        secondary.text = strings.cornersDone; secondary.isEnabled = corners.size >= 3
        undo.isEnabled = corners.isNotEmpty()
      }
      Step.HEIGHT -> {
        title.text = strings.heightTitle
        val measured = aimCeilingHeight
        detail.text = strings.heightDetail + (if (measured != null) "\n" + strings.heightAim.format(measured * 1000) else "") + trackingNote
        input.hint = strings.heightHint
        primary.text = strings.useAim; primary.isEnabled = measured != null
        secondary.text = strings.next; secondary.isEnabled = true
        undo.isEnabled = true
      }
      Step.OPENINGS -> {
        typeDoor.isEnabled = openingType != "DOOR"
        typeWindow.isEnabled = openingType != "WINDOW"
        title.text = strings.openingsTitle.format(openings.length())
        detail.text = (if (openingType == "DOOR") strings.doorDetail else strings.windowDetail) + " (${openingPoints.size}/2)" + trackingNote
        input.hint = strings.openingHeightHint
        primary.text = if (openingPoints.size < 2) strings.addPoint else strings.saveOpening
        primary.isEnabled = if (openingPoints.size < 2) tracking && currentOpeningAim() != null else true
        secondary.text = strings.finish; secondary.isEnabled = true
        undo.isEnabled = openingPoints.isNotEmpty() || openings.length() > 0
      }
    }
  }

  private fun currentOpeningAim(): FloatArray? = if (openingType == "DOOR") aim else aimWall

  private fun onPrimary() {
    when (step) {
      Step.FLOOR -> Unit
      Step.CORNERS -> aim?.let { corners.add(it.copyOf()) }
      Step.HEIGHT -> aimCeilingHeight?.let { ceilingHeight = it; ceilingMeasured = true; step = Step.OPENINGS }
      Step.OPENINGS -> {
        if (openingPoints.size < 2) {
          currentOpeningAim()?.let { openingPoints.add(it.copyOf()) }
        } else {
          val mm = input.text.toString().toIntOrNull()
          if (mm == null || mm < 200 || mm > 4000) { detail.text = strings.invalidHeight; return }
          val a = openingPoints[0]
          val b = openingPoints[1]
          openings.put(JSONObject().apply {
            put("type", openingType)
            put("a", JSONArray(listOf(a[0].toDouble(), a[1].toDouble(), a[2].toDouble())))
            put("b", JSONArray(listOf(b[0].toDouble(), b[1].toDouble(), b[2].toDouble())))
            put("height", mm / 1000.0)
          })
          openingPoints.clear()
          input.setText("")
        }
      }
    }
    refreshUi()
  }

  private fun onSecondary() {
    when (step) {
      Step.FLOOR -> { setResult(RESULT_CANCELED); finish(); return }
      Step.CORNERS -> if (corners.size >= 3) step = Step.HEIGHT
      Step.HEIGHT -> {
        val mm = input.text.toString().toIntOrNull()
        if (mm == null || mm < 1500 || mm > 6000) { detail.text = strings.invalidHeight; return }
        ceilingHeight = mm / 1000f
        ceilingMeasured = false
        input.setText("")
        step = Step.OPENINGS
      }
      Step.OPENINGS -> { finishWithResult(); return }
    }
    refreshUi()
  }

  private fun onUndo() {
    when (step) {
      Step.CORNERS -> if (corners.isNotEmpty()) corners.removeAt(corners.size - 1)
      Step.HEIGHT -> step = Step.CORNERS
      Step.OPENINGS -> when {
        openingPoints.isNotEmpty() -> openingPoints.removeAt(openingPoints.size - 1)
        openings.length() > 0 -> openings.remove(openings.length() - 1)
      }
      Step.FLOOR -> Unit
    }
    refreshUi()
  }

  private fun finishWithResult() {
    val fy = floorY ?: return finishWithError("floor_not_found")
    val height = ceilingHeight ?: return finishWithError("ceiling_height_missing")
    val result = JSONObject().apply {
      put("roomName", intent.getStringExtra(EXTRA_ROOM_NAME) ?: "")
      put("floorY", fy.toDouble())
      put("corners", JSONArray(corners.map { JSONArray(listOf(it[0].toDouble(), fy.toDouble(), it[2].toDouble())) }))
      put("ceilingHeight", height.toDouble())
      put("ceilingMeasured", ceilingMeasured)
      put("openings", openings)
      put("depthUsed", depthEnabled)
    }
    setResult(RESULT_OK, Intent().putExtra(EXTRA_RESULT, result.toString()))
    finish()
  }

  private fun finishWithError(code: String) {
    setResult(RESULT_CANCELED, Intent().putExtra(EXTRA_ERROR, code))
    finish()
  }

  /** Centre crosshair: the point that is captured. */
  private class Reticle(context: Context) : View(context) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.WHITE; strokeWidth = 4f; style = Paint.Style.STROKE }
    override fun onDraw(canvas: Canvas) {
      val cx = width / 2f
      val cy = height / 2f
      canvas.drawCircle(cx, cy, 28f, paint)
      canvas.drawLine(cx - 44f, cy, cx - 12f, cy, paint)
      canvas.drawLine(cx + 12f, cy, cx + 44f, cy, paint)
      canvas.drawLine(cx, cy - 44f, cx, cy - 12f, paint)
      canvas.drawLine(cx, cy + 12f, cx, cy + 44f, paint)
    }
  }

  companion object {
    const val EXTRA_ROOM_NAME = "no.gopanda.arcoreroom.ROOM_NAME"
    const val EXTRA_LOCALE = "no.gopanda.arcoreroom.LOCALE"
    const val EXTRA_RESULT = "no.gopanda.arcoreroom.RESULT"
    const val EXTRA_ERROR = "no.gopanda.arcoreroom.ERROR"
    private const val PERMISSION_REQUEST = 4711
  }
}
