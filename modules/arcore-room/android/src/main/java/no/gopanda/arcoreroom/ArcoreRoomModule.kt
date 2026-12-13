package no.gopanda.arcoreroom

import android.app.Activity
import android.content.Intent
import com.google.ar.core.ArCoreApk
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * JS surface (modules/arcore-room/index.ts):
 *  - getAvailability(): "SUPPORTED_INSTALLED" | "SUPPORTED_APK_TOO_OLD" | "SUPPORTED_NOT_INSTALLED" |
 *    "UNSUPPORTED_DEVICE_NOT_CAPABLE" | "UNKNOWN_CHECKING" | "UNKNOWN_ERROR" | "UNKNOWN_TIMED_OUT"
 *  - requestInstall(): asks Google Play Services for AR to install/update; resolves the InstallStatus name
 *  - startCapture({ roomName, locale }): opens GuidedCaptureActivity; resolves the raw capture JSON string
 *    (GuidedCapture in src/geometry/arcore.ts) or null when the customer cancels.
 */
class ArcoreRoomModule : Module() {
  private var pending: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("ArcoreRoom")

    Function("getAvailability") {
      val context = appContext.reactContext ?: return@Function "UNKNOWN_ERROR"
      try {
        ArCoreApk.getInstance().checkAvailability(context).name
      } catch (_: Throwable) {
        "UNKNOWN_ERROR"
      }
    }

    AsyncFunction("requestInstall") { promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "No foreground activity", null)
        return@AsyncFunction
      }
      activity.runOnUiThread {
        try {
          val status = ArCoreApk.getInstance().requestInstall(activity, true)
          promise.resolve(status.name)
        } catch (t: Throwable) {
          promise.reject("E_INSTALL", t.message ?: "ARCore install failed", t)
        }
      }
    }

    AsyncFunction("startCapture") { options: Map<String, Any?>, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "No foreground activity", null)
        return@AsyncFunction
      }
      if (pending != null) {
        promise.reject("E_BUSY", "A capture is already running", null)
        return@AsyncFunction
      }
      pending = promise
      val intent = Intent(activity, GuidedCaptureActivity::class.java)
        .putExtra(GuidedCaptureActivity.EXTRA_ROOM_NAME, options["roomName"] as? String ?: "")
        .putExtra(GuidedCaptureActivity.EXTRA_LOCALE, options["locale"] as? String ?: "nb")
      activity.runOnUiThread {
        try {
          activity.startActivityForResult(intent, REQUEST_CODE)
        } catch (t: Throwable) {
          pending = null
          promise.reject("E_START", t.message ?: "Could not open the capture", t)
        }
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != REQUEST_CODE) return@OnActivityResult
      val promise = pending ?: return@OnActivityResult
      pending = null
      when {
        payload.resultCode == Activity.RESULT_OK -> promise.resolve(payload.data?.getStringExtra(GuidedCaptureActivity.EXTRA_RESULT))
        payload.data?.getStringExtra(GuidedCaptureActivity.EXTRA_ERROR) != null ->
          promise.reject(payload.data?.getStringExtra(GuidedCaptureActivity.EXTRA_ERROR), "ARCore capture failed", null)
        else -> promise.resolve(null)
      }
    }
  }

  companion object {
    const val REQUEST_CODE = 47_311
  }
}
