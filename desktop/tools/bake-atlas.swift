// Offline renderer for the enshrinement sutra atlas.
//
// Input JSON (written by bake-enshrinement.mjs):
//   { width, height, page, inset, textTop, textHeight, cell, swatchSlot, pages: [ { slot, columns } ] }
//
// Every page occupies one 1024 px slot in a 4 x 3 atlas. Text is vertical, columns
// run from right to left, exactly as in the shipped handscrolls. Drawing it here,
// once, removes canvas/font work from the app and makes the result deterministic.
//
// usage: swift tools/bake-atlas.swift /tmp/atlas.json public/models/enshrine/sutra-atlas.png

import AppKit
import Foundation

struct Column: Decodable {
    let text: String
    let kind: String
}

struct Page: Decodable {
    let slot: Int
    let columns: [Column]
}

struct Layout: Decodable {
    let width: Int
    let height: Int
    let page: Int
    let inset: Double
    let textTop: Double
    let textHeight: Double
    let cell: Double
    let swatchSlot: Int
    let pages: [Page]
}

guard CommandLine.arguments.count == 3 else {
    fputs("usage: bake-atlas.swift input.json output.png\n", stderr)
    exit(2)
}

let input = URL(fileURLWithPath: CommandLine.arguments[1])
let output = URL(fileURLWithPath: CommandLine.arguments[2])
let layout = try JSONDecoder().decode(Layout.self, from: Data(contentsOf: input))

let W = layout.width
let H = layout.height
let page = layout.page
let gridColumns = W / page
let inset = layout.inset
let cell = layout.cell
let textHeight = layout.textHeight
let textTop = layout.textTop

guard let bitmap = NSBitmapImageRep(
    bitmapDataPlanes: nil,
    pixelsWide: W, pixelsHigh: H,
    bitsPerSample: 8, samplesPerPixel: 4,
    hasAlpha: true, isPlanar: false,
    colorSpaceName: .deviceRGB,
    bytesPerRow: W * 4, bitsPerPixel: 32
) else {
    fputs("cannot allocate atlas bitmap\n", stderr)
    exit(1)
}

guard let g = NSGraphicsContext(bitmapImageRep: bitmap) else {
    fputs("cannot create graphics context\n", stderr)
    exit(1)
}
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = g
let ctx = g.cgContext
ctx.setShouldAntialias(true)
ctx.interpolationQuality = .high

// The bitmap context is bottom-left origin. Helpers take top-left coordinates so
// the layout stays easy to compare with the texture's UV space.
func rectFromTop(_ x: Double, _ y: Double, _ w: Double, _ h: Double) -> NSRect {
    NSRect(x: x, y: Double(H) - y - h, width: w, height: h)
}

func fill(_ x: Double, _ y: Double, _ w: Double, _ h: Double, _ color: NSColor) {
    color.setFill()
    NSBezierPath(rect: rectFromTop(x, y, w, h)).fill()
}

let gold = NSColor(srgbRed: 0.735, green: 0.560, blue: 0.300, alpha: 1)
let goldLight = NSColor(srgbRed: 0.805, green: 0.632, blue: 0.365, alpha: 1)
let goldDark = NSColor(srgbRed: 0.505, green: 0.355, blue: 0.150, alpha: 1)
let silk = NSColor(srgbRed: 0.250, green: 0.145, blue: 0.085, alpha: 1)
let silkEdge = NSColor(srgbRed: 0.390, green: 0.235, blue: 0.130, alpha: 1)
let ink = NSColor(srgbRed: 0.050, green: 0.038, blue: 0.028, alpha: 1)

func drawPaper(slotX: Double, slotY: Double, contentTop: Double) {
    // warm gold paper, with a restrained woven grain
    fill(slotX, slotY, Double(page), Double(page), gold)
    for i in stride(from: 3, to: page, by: 7) {
        let a = (i % 11 == 0) ? 0.055 : 0.032
        goldLight.withAlphaComponent(a).setStroke()
        let p = NSBezierPath()
        p.lineWidth = 1
        p.move(to: NSPoint(x: slotX, y: Double(H) - slotY - Double(i)))
        p.line(to: NSPoint(x: slotX + Double(page), y: Double(H) - slotY - Double(i)))
        p.stroke()
    }
    // mounted handscroll: dark silk bands above and below the writing
    let band = textHeight * 0.055
    fill(slotX + inset, contentTop - band, Double(page) - inset * 2, band, silk)
    fill(slotX + inset, contentTop + textHeight, Double(page) - inset * 2, band, silk)
    fill(slotX + inset, contentTop - band, Double(page) - inset * 2, 1.6, silkEdge)
    fill(slotX + inset, contentTop + textHeight + band - 1.6, Double(page) - inset * 2, 1.6, silkEdge)
}

let fontNames = ["Kaiti SC", "STKaiti", "Kaiti TC", "Songti SC", "STSong"]
let bodyFont = fontNames.lazy.compactMap { NSFont(name: $0, size: cell * 0.90) }.first
    ?? NSFont.systemFont(ofSize: cell * 0.90)
let titleFont = NSFontManager.shared.convert(bodyFont, toSize: cell * 1.02)
let translatorFont = NSFontManager.shared.convert(bodyFont, toSize: cell * 0.73)

for p in layout.pages {
    let slotX = Double((p.slot % gridColumns) * page)
    let slotY = Double((p.slot / gridColumns) * page)
    let contentTop = slotY + textTop
    drawPaper(slotX: slotX, slotY: slotY, contentTop: contentTop)

    for (index, column) in p.columns.enumerated() {
        if column.text.isEmpty { continue }
        let font: NSFont = column.kind == "title" ? titleFont : column.kind == "translator" ? translatorFont : bodyFont
        let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: ink]
        let centerX = slotX + Double(page) - inset - cell * (Double(index) + 0.5)
        let chars = Array(column.text)
        for (row, ch) in chars.enumerated() {
            let s = String(ch)
            let size = (s as NSString).size(withAttributes: attrs)
            let centerY = contentTop + cell * (Double(row) + 0.5)
            let point = NSPoint(x: centerX - size.width / 2, y: Double(H) - centerY - size.height / 2)
            (s as NSString).draw(at: point, withAttributes: attrs)
        }
    }
}

// A plain gold/silk swatch for the outside of each rolled scroll. The geometry
// points every outward-facing triangle here, so the visible backs are gold while
// the full text remains on the inward-facing paper.
let sx = Double((layout.swatchSlot % gridColumns) * page)
let sy = Double((layout.swatchSlot / gridColumns) * page)
drawPaper(slotX: sx, slotY: sy, contentTop: sy + textTop)

NSGraphicsContext.restoreGraphicsState()
guard let png = bitmap.representation(using: .png, properties: [:]) else {
    fputs("cannot encode atlas png\n", stderr)
    exit(1)
}
try FileManager.default.createDirectory(at: output.deletingLastPathComponent(), withIntermediateDirectories: true)
try png.write(to: output)
print("atlas \(W)x\(H) -> \(output.path) (\(png.count) bytes), font=\(bodyFont.fontName)")
