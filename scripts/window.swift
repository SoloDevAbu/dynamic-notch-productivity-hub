import Foundation
import CoreGraphics

// Only window owner and bounds are read. No screen contents or titles are captured.
func width(_ pid: Int) -> Int {
    let list = CGWindowListCopyWindowInfo(.optionOnScreenOnly, kCGNullWindowID) as? [[String: Any]] ?? []
    return list.compactMap { entry -> Int? in
        guard entry[kCGWindowOwnerPID as String] as? Int == pid,
              let rect = entry[kCGWindowBounds as String] as? [String: NSNumber],
              (rect["Height"]?.intValue ?? 0) >= 20 else { return nil }
        return rect["Width"]?.intValue
    }.max() ?? 0
}

print("ready")
fflush(stdout)
while let input = readLine() {
    let values = input.split(separator: " ").compactMap { Int($0) }
    guard values.count == 2 else { break }
    let start = ProcessInfo.processInfo.systemUptime
    var result = 0
    repeat {
        result = width(values[0])
        if result >= values[1] { break }
        usleep(10000)
    } while ProcessInfo.processInfo.systemUptime - start < 12
    print(result)
    fflush(stdout)
}
