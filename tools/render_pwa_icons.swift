#!/usr/bin/env swift
import AppKit
import Foundation

// Resizes the SwitchShelf master logo (icons/icon1024.png, exact v2 artwork
// from the iOS app icon) into the PWA/mobile icon sizes. Never draw a logo
// here — the old version drew the Muse Switcher cursive 'm'.

let rootDir = URL(fileURLWithPath: CommandLine.arguments[0]).deletingLastPathComponent().deletingLastPathComponent()
let masterURL = rootDir.appendingPathComponent("icons/icon1024.png")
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
let targets: [(String, Int)] = [
  ("src/mobile/public/icon-192.png", 192),
  ("src/mobile/public/icon-512.png", 512),
  ("src/mobile/public/apple-touch-icon.png", 180),
  ("docs/mobile/icon-192.png", 192),
  ("docs/mobile/icon-512.png", 512),
  ("docs/mobile/apple-touch-icon.png", 180),
  ("docs/favicon.png", 64),
  ("docs/apple-touch-icon.png", 180),
]
for (rel, px) in targets {
  let url = rootDir.appendingPathComponent(rel)
  try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
  try render(pixelSize: px).write(to: url)
}
print("Rendered SwitchShelf PWA icons from \(masterURL.path)")
