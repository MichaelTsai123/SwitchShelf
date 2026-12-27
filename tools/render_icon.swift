#!/usr/bin/env swift
import AppKit
import Foundation

// Renders the SwitchShelf macOS iconset by resizing the master logo
// (icons/icon1024.png — the exact v2 artwork used by the iOS app icon).
// Do NOT draw a logo here: the old version drew the Muse Switcher cursive
// 'm' and overwrote AppIcon.icns on every build, so the Mac icon never
// changed even though the PNG icons were already SwitchShelf.
// Tray template PNGs are committed artwork (black S silhouette); untouched.

let rootDir = URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent().deletingLastPathComponent()
let iconsDir = rootDir.appendingPathComponent("icons", isDirectory: true)
let iconsetDir = iconsDir.appendingPathComponent("AppIcon.iconset", isDirectory: true)
try? FileManager.default.createDirectory(at: iconsetDir, withIntermediateDirectories: true)

let masterURL = iconsDir.appendingPathComponent("icon1024.png")
guard let master = NSImage(contentsOf: masterURL) else {
  FileHandle.standardError.write("STOP master logo missing: \(masterURL.path)\n".data(using: .utf8)!)
  exit(1)
}

func render(pixelSize: Int) -> Data {
  let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil, pixelsWide: pixelSize, pixelsHigh: pixelSize,
    bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
    colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  NSGraphicsContext.current?.imageInterpolation = .high
  master.draw(in: NSRect(x: 0, y: 0, width: pixelSize, height: pixelSize),
              from: .zero, operation: .copy, fraction: 1.0)
  NSGraphicsContext.restoreGraphicsState()
  return rep.representation(using: .png, properties: [:])!
}

let iconsetSpecs: [(String, Int)] = [
  ("icon_16x16.png", 16), ("icon_16x16@2x.png", 32),
  ("icon_32x32.png", 32), ("icon_32x32@2x.png", 64),
  ("icon_128x128.png", 128), ("icon_128x128@2x.png", 256),
  ("icon_256x256.png", 256), ("icon_256x256@2x.png", 512),
  ("icon_512x512.png", 512), ("icon_512x512@2x.png", 1024),
]
var cache: [Int: Data] = [:]
for (name, px) in iconsetSpecs {
  let data = cache[px] ?? render(pixelSize: px)
  cache[px] = data
  try data.write(to: iconsetDir.appendingPathComponent(name))
}
for px in [16, 32, 48, 128, 256, 512] {
  let data = cache[px] ?? render(pixelSize: px)
  cache[px] = data
  try data.write(to: iconsDir.appendingPathComponent("icon\(px).png"))
}
print("Rendered SwitchShelf icons from \(masterURL.path)")
