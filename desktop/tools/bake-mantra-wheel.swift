// 把现成的宝箧印陀罗尼咒轮（黄底红字）转成"金地朱砂刻字"的贴图。
//
//   swift tools/bake-mantra-wheel.swift <来源.jpg> <输出.png>
//
// 做法：先找出圆盘外接框并裁成正方形，再按"红字/黄底"分离：
//   - 红字 → 朱砂色，同时写入 alpha 作为刻痕高度，供着色器做刻线明暗
//   - 黄底 → 金地
// 输出 1024 x 1024，够近看又不浪费显存。

import AppKit
import Foundation

guard CommandLine.arguments.count == 3 else {
    fputs("usage: bake-mantra-wheel.swift source.jpg out.png\n", stderr)
    exit(2)
}

let srcURL = URL(fileURLWithPath: CommandLine.arguments[1])
let outURL = URL(fileURLWithPath: CommandLine.arguments[2])

guard let src = CGImageSourceCreateWithURL(srcURL as CFURL, nil),
      let image = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
    fputs("cannot read source image\n", stderr)
    exit(1)
}

let w = image.width, h = image.height
print("source \(w)x\(h)")

// ---- 先在缩略尺度上找非白区域，得到圆盘外接框
var pixels = [UInt8](repeating: 0, count: w * h * 4)
let probe = CGContext(
    data: &pixels, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4,
    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
)!
probe.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))

var minX = w, minY = h, maxX = 0, maxY = 0
for y in stride(from: 0, to: h, by: 2) {
    for x in stride(from: 0, to: w, by: 2) {
        let o = (y * w + x) * 4
        let r = Int(pixels[o]), g = Int(pixels[o + 1]), b = Int(pixels[o + 2])
        // 白色纸边：三通道都很亮；圆盘是饱和黄或红
        if r + g + b < 720 {
            if x < minX { minX = x }
            if x > maxX { maxX = x }
            if y < minY { minY = y }
            if y > maxY { maxY = y }
        }
    }
}
if maxX <= minX || maxY <= minY { minX = 0; minY = 0; maxX = w - 1; maxY = h - 1 }

let cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
let side = max(maxX - minX, maxY - minY) + 8
let cropRect = CGRect(x: cx - side / 2, y: cy - side / 2, width: side, height: side)
print("disc box x \(minX)...\(maxX) y \(minY)...\(maxY) -> crop \(side)px")

guard let cropped = image.cropping(to: cropRect) else {
    fputs("crop failed\n", stderr)
    exit(1)
}

// ---- 缩到 1024 正方形并分离红字
let size = 1024
var out = [UInt8](repeating: 0, count: size * size * 4)
let ctx = CGContext(
    data: &out, width: size, height: size, bitsPerComponent: 8, bytesPerRow: size * 4,
    space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
)!
ctx.interpolationQuality = .high
ctx.draw(cropped, in: CGRect(x: 0, y: 0, width: size, height: size))

// 金地 / 朱砂
let gold = (r: 0.82, g: 0.64, b: 0.30)
let cinnabar = (r: 0.52, g: 0.11, b: 0.075)

var inked = 0
for i in stride(from: 0, to: out.count, by: 4) {
    let r = Double(out[i]) / 255, g = Double(out[i + 1]) / 255, b = Double(out[i + 2]) / 255
    // 黄底 R 高 G 高；红字 R 高 G 低，用 R-G 分离
    let d = (r - g) * 255
    var mask = (d - 55) / 70          // 55...125 之间渐变
    mask = min(max(mask, 0), 1)
    if mask > 0.5 { inked += 1 }
    let k = mask
    out[i] = UInt8(((gold.r + (cinnabar.r - gold.r) * k) * 255).rounded())
    out[i + 1] = UInt8(((gold.g + (cinnabar.g - gold.g) * k) * 255).rounded())
    out[i + 2] = UInt8(((gold.b + (cinnabar.b - gold.b) * k) * 255).rounded())
    // 不透明：刻痕深浅由着色器按绿色通道反推，避免预乘 alpha 把金地压成黑
    out[i + 3] = 255
    _ = b
}

print("ink coverage \(String(format: "%.1f", Double(inked) / Double(size * size) * 100))%")

guard let outImage = ctx.makeImage() else {
    fputs("cannot make output image\n", stderr)
    exit(1)
}
try FileManager.default.createDirectory(at: outURL.deletingLastPathComponent(), withIntermediateDirectories: true)
guard let dest = CGImageDestinationCreateWithURL(outURL as CFURL, "public.png" as CFString, 1, nil) else {
    fputs("cannot create destination\n", stderr)
    exit(1)
}
CGImageDestinationAddImage(dest, outImage, nil)
if !CGImageDestinationFinalize(dest) {
    fputs("cannot write png\n", stderr)
    exit(1)
}
let attrs = try? FileManager.default.attributesOfItem(atPath: outURL.path)
let bytes = (attrs?[.size] as? NSNumber)?.intValue ?? 0
print("wrote \(outURL.path) \(bytes) bytes")
