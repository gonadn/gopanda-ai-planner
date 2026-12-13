#if canImport(RoomPlan)
import Foundation
import RoomPlan
import simd

/**
 * Flat, explicit JSON of a CapturedRoom for src/geometry/roomplan.ts (RoomPlanRoom). Apple's Codable encoding is
 * archived as well, but its shape is not documented, so the converter relies on this one:
 *   { id, story, walls|doors|windows|openings: [{ id, category, dimensions [w,h,d], transform [16, column-major],
 *     parentId, confidence, isOpen? }], objects: [{ id, category, dimensions, transform, confidence }] }
 */
@available(iOS 17.0, *)
enum RoomPlanExport {
  static func room(_ room: CapturedRoom) -> [String: Any] {
    return [
      "id": room.identifier.uuidString,
      "story": room.story,
      "walls": room.walls.map(surface),
      "doors": room.doors.map(surface),
      "windows": room.windows.map(surface),
      "openings": room.openings.map(surface),
      "objects": room.objects.map(object),
    ]
  }

  static func surface(_ s: CapturedRoom.Surface) -> [String: Any] {
    var out: [String: Any] = [
      "id": s.identifier.uuidString,
      "dimensions": vector(s.dimensions),
      "transform": matrix(s.transform),
      "parentId": s.parentIdentifier?.uuidString ?? NSNull(),
      "confidence": confidence(s.confidence),
    ]
    switch s.category {
    case .wall: out["category"] = "wall"
    case .door(let isOpen):
      out["category"] = "door"
      out["isOpen"] = isOpen
    case .window: out["category"] = "window"
    case .opening: out["category"] = "opening"
    case .floor: out["category"] = "floor"
    @unknown default: out["category"] = "opening"
    }
    return out
  }

  static func object(_ o: CapturedRoom.Object) -> [String: Any] {
    return [
      "id": o.identifier.uuidString,
      "category": String(describing: o.category),
      "dimensions": vector(o.dimensions),
      "transform": matrix(o.transform),
      "confidence": confidence(o.confidence),
    ]
  }

  static func vector(_ v: simd_float3) -> [Double] {
    return [Double(v.x), Double(v.y), Double(v.z)]
  }

  /** Column-major: columns.0 (x axis), columns.1, columns.2, columns.3 (translation). */
  static func matrix(_ m: simd_float4x4) -> [Double] {
    let cols = [m.columns.0, m.columns.1, m.columns.2, m.columns.3]
    return cols.flatMap { [Double($0.x), Double($0.y), Double($0.z), Double($0.w)] }
  }

  static func confidence(_ c: CapturedRoom.Confidence) -> String {
    switch c {
    case .high: return "high"
    case .medium: return "medium"
    case .low: return "low"
    @unknown default: return "low"
    }
  }

  static func deviceModel() -> String {
    var info = utsname()
    uname(&info)
    let mirror = Mirror(reflecting: info.machine)
    return mirror.children.reduce(into: "") { result, element in
      if let value = element.value as? Int8, value != 0 { result.append(Character(UnicodeScalar(UInt8(value)))) }
    }
  }
}
#endif
