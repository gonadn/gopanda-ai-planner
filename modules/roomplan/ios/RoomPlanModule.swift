import ExpoModulesCore
import Foundation
import UIKit
#if canImport(RoomPlan)
import RoomPlan
#endif

/**
 * JS surface (modules/roomplan/index.ts):
 *  - isSupported(): RoomCaptureSession.isSupported (LiDAR iPhone / iPad Pro, iOS 17+), false elsewhere
 *  - startCapture({ multiRoom, locale }): presents the RoomPlan capture full screen. Resolves
 *      { rooms: [flat room export], rawJsonUri, usdzUri, device: { model, os } }
 *    or null when the customer cancels. rooms[] is the flat shape converted by src/geometry/roomplan.ts;
 *    rawJsonUri is Apple's Codable CapturedRoom JSON ({ "rooms": [...] }), usdzUri the USDZ model
 *    (CapturedStructure from StructureBuilder when several rooms were captured).
 */
public class RoomPlanModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RoomPlan")

    Function("isSupported") { () -> Bool in
      #if canImport(RoomPlan)
      if #available(iOS 17.0, *) {
        return RoomCaptureSession.isSupported
      }
      #endif
      return false
    }

    AsyncFunction("startCapture") { (options: [String: Any], promise: Promise) in
      #if canImport(RoomPlan)
      guard #available(iOS 17.0, *), RoomCaptureSession.isSupported else {
        promise.reject("E_UNSUPPORTED", "RoomPlan needs a LiDAR device with iOS 17 or later")
        return
      }
      guard let presenter = self.appContext?.utilities?.currentViewController() else {
        promise.reject("E_NO_VIEW_CONTROLLER", "No view controller to present the capture")
        return
      }
      let multiRoom = options["multiRoom"] as? Bool ?? false
      let locale = options["locale"] as? String ?? "nb"
      let controller = RoomCaptureController(multiRoom: multiRoom, english: locale.lowercased().hasPrefix("en")) { outcome in
        switch outcome {
        case .cancelled:
          promise.resolve(nil)
        case .failed(let code, let message):
          promise.reject(code, message)
        case .captured(let result):
          promise.resolve(result)
        }
      }
      controller.modalPresentationStyle = .fullScreen
      presenter.present(controller, animated: true)
      #else
      promise.reject("E_UNSUPPORTED", "RoomPlan is not available in this build")
      #endif
    }.runOnQueue(.main)
  }
}
