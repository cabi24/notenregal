import { STAMPS } from '../components/AnnotationToolbar'

/**
 * Shared annotation renderer + coordinate conversion helpers.
 *
 * NEW strokes are stored with `coordSpace: 'normalized'`:
 *  - Pen / highlighter / eraser strokes:
 *    - `x`/`y` of every point are `px / width` and `py / height` (0..1)
 *    - `lineWidth` is `rawLineWidth / width` (fraction of page width)
 *  - Stamp strokes:
 *    - `x`/`y` are `px / width` and `py / height` (0..1)
 *    - `size` is `rawSize / width`
 *
 * Legacy strokes (no `coordSpace`) keep raw pixel values and are drawn as-is.
 */

export function normalizePoint(x, y, width, height) {
  return {
    x: width > 0 ? x / width : 0,
    y: height > 0 ? y / height : 0
  }
}

export function normalizeLineWidth(rawLineWidth, width) {
  return width > 0 ? rawLineWidth / width : 0
}

export function normalizeStamp(x, y, rawSize, width, height) {
  const pos = normalizePoint(x, y, width, height)
  return {
    ...pos,
    size: width > 0 ? rawSize / width : 0
  }
}

export function denormalizeX(nx, width) {
  return nx * width
}

export function denormalizeY(ny, height) {
  return ny * height
}

export function denormalizeLineWidth(nlw, width) {
  return nlw * width
}

export function denormalizeSize(ns, width) {
  return ns * width
}

// Resolve a stroke to raw (CSS-pixel) coordinates for drawing
function resolveStroke(stroke, width, height) {
  if (stroke.coordSpace !== 'normalized') return stroke

  if (stroke.tool === 'stamp') {
    return {
      ...stroke,
      x: stroke.x * width,
      y: stroke.y * height,
      size: (stroke.size ?? 24) * width
    }
  }

  return {
    ...stroke,
    lineWidth: (stroke.lineWidth ?? 1) * width,
    points: (stroke.points || []).map(p => ({
      x: p.x * width,
      y: p.y * height
    }))
  }
}

export function drawStrokes(ctx, strokeList, width, height) {
  if (!ctx) return
  ctx.clearRect(0, 0, width, height)

  ;(strokeList || []).forEach(stroke => {
    const s = resolveStroke(stroke, width, height)

    // Handle stamps
    if (s.tool === 'stamp') {
      const stampData = STAMPS.find(x => x.id === s.stampId)
      if (!stampData) return
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.fillStyle = s.color
      ctx.font = `${s.size || 24}px serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(stampData.symbol, s.x, s.y)
      return
    }

    if (!s.points || s.points.length < 2) return

    if (s.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out'
      ctx.globalAlpha = 1
      ctx.strokeStyle = 'rgba(0,0,0,1)'
    } else {
      ctx.globalCompositeOperation = s.tool === 'highlighter' ? 'multiply' : 'source-over'
      ctx.globalAlpha = s.tool === 'highlighter' ? 0.35 : 1
      ctx.strokeStyle = s.color
    }

    ctx.lineWidth = s.lineWidth
    ctx.beginPath()
    ctx.moveTo(s.points[0].x, s.points[0].y)

    for (let i = 1; i < s.points.length - 1; i++) {
      const xc = (s.points[i].x + s.points[i + 1].x) / 2
      const yc = (s.points[i].y + s.points[i + 1].y) / 2
      ctx.quadraticCurveTo(s.points[i].x, s.points[i].y, xc, yc)
    }

    const last = s.points[s.points.length - 1]
    ctx.lineTo(last.x, last.y)
    ctx.stroke()
  })

  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}
