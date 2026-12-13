require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'GoPandaRoomPlan'
  s.version        = package['version']
  s.summary        = package['description']
  s.description    = package['description']
  s.license        = package['license']
  s.author         = package['author']
  s.homepage       = package['homepage']
  # RoomPlan StructureBuilder, CapturedRoom.story / parentIdentifier and stop(pauseARSession:) need iOS 17.
  s.platforms      = { :ios => '17.0' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/expo/expo.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # RoomPlan is weak-linked so the app still launches on devices/simulators where the framework is unavailable;
  # RoomCaptureSession.isSupported decides at runtime (LiDAR iPhone/iPad Pro).
  s.weak_frameworks = 'RoomPlan'
  s.frameworks = 'ARKit', 'UIKit'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
