#if canImport(RoomPlan)
import Foundation
import RoomPlan
import UIKit

enum RoomCaptureOutcome {
  case cancelled
  case failed(String, String)
  case captured([String: Any])
}

/**
 * Full-screen RoomPlan capture. One ARSession for every room (stop(pauseARSession: false) between rooms), so all
 * rooms share one world frame; several rooms are merged with StructureBuilder for the USDZ.
 * Buttons: Avbryt (cancel) · Neste rom (multi-room only) · Ferdig.
 */
@available(iOS 17.0, *)
final class RoomCaptureController: UIViewController, RoomCaptureViewDelegate {
  private enum Pending { case none, nextRoom, finish }

  private let multiRoom: Bool
  private let english: Bool
  private let completion: (RoomCaptureOutcome) -> Void
  private var captureView: RoomCaptureView!
  private var rooms: [CapturedRoom] = []
  private var pending: Pending = .none
  private var completed = false
  private let doneButton = UIButton(type: .system)
  private let nextButton = UIButton(type: .system)
  private let cancelButton = UIButton(type: .system)
  private let statusLabel = UILabel()

  init(multiRoom: Bool, english: Bool, completion: @escaping (RoomCaptureOutcome) -> Void) {
    self.multiRoom = multiRoom
    self.english = english
    self.completion = completion
    super.init(nibName: nil, bundle: nil)
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not used")
  }

  // RoomCaptureViewDelegate inherits NSCoding; nothing is archived.
  override func encode(with coder: NSCoder) {}

  private func text(_ nb: String, _ en: String) -> String { english ? en : nb }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    captureView = RoomCaptureView(frame: view.bounds)
    captureView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    captureView.delegate = self
    view.addSubview(captureView)

    let bar = UIStackView()
    bar.axis = .horizontal
    bar.distribution = .fillEqually
    bar.spacing = 12
    bar.translatesAutoresizingMaskIntoConstraints = false
    for (button, title) in [(cancelButton, text("Avbryt", "Cancel")), (nextButton, text("Neste rom", "Next room")), (doneButton, text("Ferdig", "Done"))] {
      button.setTitle(title, for: .normal)
      button.titleLabel?.font = .boldSystemFont(ofSize: 17)
      button.backgroundColor = UIColor(red: 0, green: 0.11, blue: 0.61, alpha: 0.85)
      button.setTitleColor(.white, for: .normal)
      button.layer.cornerRadius = 10
      button.heightAnchor.constraint(equalToConstant: 48).isActive = true
      bar.addArrangedSubview(button)
    }
    nextButton.isHidden = !multiRoom
    cancelButton.addTarget(self, action: #selector(cancelTapped), for: .touchUpInside)
    nextButton.addTarget(self, action: #selector(nextTapped), for: .touchUpInside)
    doneButton.addTarget(self, action: #selector(doneTapped), for: .touchUpInside)
    view.addSubview(bar)

    statusLabel.translatesAutoresizingMaskIntoConstraints = false
    statusLabel.textColor = .white
    statusLabel.numberOfLines = 0
    statusLabel.textAlignment = .center
    statusLabel.font = .systemFont(ofSize: 14)
    statusLabel.text = text("Beveg telefonen rolig langs veggene. Rom skannet: 0", "Move the phone slowly along the walls. Rooms captured: 0")
    view.addSubview(statusLabel)

    NSLayoutConstraint.activate([
      bar.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 16),
      bar.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -16),
      bar.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -12),
      statusLabel.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 16),
      statusLabel.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -16),
      statusLabel.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 8),
    ])
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    startSession()
  }

  override func viewWillDisappear(_ animated: Bool) {
    super.viewWillDisappear(animated)
    if !completed { captureView?.captureSession.stop() }
  }

  private func startSession() {
    captureView.captureSession.run(configuration: RoomCaptureSession.Configuration())
    setButtons(enabled: true)
  }

  private func setButtons(enabled: Bool) {
    doneButton.isEnabled = enabled
    nextButton.isEnabled = enabled
  }

  @objc private func cancelTapped() {
    captureView.captureSession.stop()
    finish(.cancelled)
  }

  @objc private func nextTapped() {
    pending = .nextRoom
    setButtons(enabled: false)
    captureView.captureSession.stop(pauseARSession: false)
  }

  @objc private func doneTapped() {
    pending = .finish
    setButtons(enabled: false)
    statusLabel.text = text("Behandler skanningen …", "Processing the scan …")
    captureView.captureSession.stop()
  }

  // MARK: RoomCaptureViewDelegate

  func captureView(shouldPresent roomDataForProcessing: CapturedRoomData, error: Error?) -> Bool {
    if let error = error {
      DispatchQueue.main.async { self.finish(.failed("E_CAPTURE", error.localizedDescription)) }
      return false
    }
    return true
  }

  func captureView(didPresent processedResult: CapturedRoom, error: Error?) {
    if let error = error {
      finish(.failed("E_PROCESSING", error.localizedDescription))
      return
    }
    rooms.append(processedResult)
    statusLabel.text = text("Rom skannet: \(rooms.count)", "Rooms captured: \(rooms.count)")
    switch pending {
    case .nextRoom:
      pending = .none
      startSession()
    case .finish, .none:
      pending = .none
      Task { await self.export() }
    }
  }

  // MARK: Export

  private func export() async {
    do {
      let dir = FileManager.default.temporaryDirectory.appendingPathComponent("roomplan-\(UUID().uuidString)", isDirectory: true)
      try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
      let usdz = dir.appendingPathComponent("room.usdz")
      if rooms.count > 1 {
        let builder = StructureBuilder(options: [.beautifyObjects])
        let structure = try await builder.capturedStructure(from: rooms)
        try structure.export(to: usdz)
      } else if let room = rooms.first {
        try room.export(to: usdz)
      }
      let raw = dir.appendingPathComponent("capturedRoom.json")
      let encoder = JSONEncoder()
      let encodedRooms = try rooms.map { try JSONSerialization.jsonObject(with: encoder.encode($0)) }
      try JSONSerialization.data(withJSONObject: ["rooms": encodedRooms]).write(to: raw)
      let result: [String: Any] = [
        "rooms": rooms.map(RoomPlanExport.room),
        "rawJsonUri": raw.absoluteString,
        "usdzUri": usdz.absoluteString,
        "device": ["model": RoomPlanExport.deviceModel(), "os": "iOS \(UIDevice.current.systemVersion)"],
      ]
      await MainActor.run { self.finish(.captured(result)) }
    } catch {
      await MainActor.run { self.finish(.failed("E_EXPORT", error.localizedDescription)) }
    }
  }

  private func finish(_ outcome: RoomCaptureOutcome) {
    guard !completed else { return }
    completed = true
    dismiss(animated: true) { self.completion(outcome) }
  }
}
#endif
