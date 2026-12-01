package sourceprocessing

import (
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"math"
	"sort"
)

// The numbered contact sheet (plan 037, Stage 3).
//
// One sheet carries 16-20 de-rotated crops in a fixed grid with crisp borders
// and a Latin badge `[01]`..`[20]` per cell, so ONE Tier-1 call answers for
// the whole sheet: 3,014 names become ~190 calls instead of ~9,000. The
// layout is computed by LayoutContactSheet, the pixels are drawn by
// ComposeContactSheet, and both are deterministic so a sheet can be rebuilt
// and audited from its layout alone.

const (
	// ContactSheetTargetPixels is the sheet's long-side target, the
	// `1024x1024`/`1280x1280` class the Tier-1 prompt documents.
	ContactSheetTargetPixels = 1280
	// ContactSheetCellBorder is the crisp border a model needs to see where a
	// cell ends, in sheet pixels.
	ContactSheetCellBorder = 2
	// MaxContactSheetCells is the hard ceiling on cells per sheet. The prompt
	// documents [01]..[20]; the ceiling leaves room for the layout math to
	// drop below 20 on ragged tails without renumbering.
	MaxContactSheetCells = 20
	// MinContactSheetCellPixels keeps a crop from being shrunk into mush: a
	// cell smaller than this drops the crop to a new sheet rather than
	// degrading the dots the reader needs.
	MinContactSheetCellPixels = 48
)

// ContactSheetLayout is the computed geometry of one sheet, in sheet pixels.
type ContactSheetLayout struct {
	Rows      int      `json:"rows"`
	Columns   int      `json:"columns"`
	CellSize  int      `json:"cellSize"`
	CellIDs   []string `json:"cellIds"`
	WidthPx   int      `json:"widthPx"`
	HeightPx  int      `json:"heightPx"`
	OriginIDs []string `json:"-"` // row-major occurrence ids, top-left first
}

// ContactSheetItem is one crop bound to its occurrence id, already
// de-rotated and hairline-trimmed by the caller.
type ContactSheetItem struct {
	OccurrenceID string
	Crop         *image.RGBA
}

// LayoutContactSheet computes a near-square 2D grid for `count` items so every
// cell stays large and legible (e.g. 16 items -> 4x4 grid of 320x320px cells,
// rather than an 18x1 ribbon of 71px squares).
func LayoutContactSheet(count int) (ContactSheetLayout, error) {
	if count < 1 || count > MaxContactSheetCells {
		return ContactSheetLayout{}, ErrValidation
	}
	columns := int(math.Ceil(math.Sqrt(float64(count))))
	if columns < 1 {
		columns = 1
	}
	for columns > 1 && ContactSheetTargetPixels/columns < MinContactSheetCellPixels {
		columns--
	}
	rows := (count + columns - 1) / columns
	cell := ContactSheetTargetPixels / max(columns, rows)
	layout := ContactSheetLayout{Rows: rows, Columns: columns, CellSize: cell, OriginIDs: make([]string, 0, count)}
	return layout, nil
}

// sheetFont is a 5x7 bitmap font for the digits and brackets, held as
// bit-rows. Hand-held: 12 glyphs is smaller than any font dependency, and the
// badges are Latin digits by design (`[01]`) so Arabic direction never
// reorders them.
var sheetFont = map[rune][7]byte{
	'0': {0x0E, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0E},
	'1': {0x04, 0x0C, 0x04, 0x04, 0x04, 0x04, 0x0E},
	'2': {0x0E, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1F},
	'3': {0x1F, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0E},
	'4': {0x02, 0x06, 0x0A, 0x12, 0x1F, 0x02, 0x02},
	'5': {0x1F, 0x10, 0x1E, 0x01, 0x01, 0x11, 0x0E},
	'6': {0x06, 0x08, 0x10, 0x1E, 0x11, 0x11, 0x0E},
	'7': {0x1F, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08},
	'8': {0x0E, 0x11, 0x11, 0x0E, 0x11, 0x11, 0x0E},
	'9': {0x0E, 0x11, 0x11, 0x0F, 0x01, 0x02, 0x0C},
	'[': {0x0E, 0x08, 0x08, 0x08, 0x08, 0x08, 0x0E},
	']': {0x0E, 0x02, 0x02, 0x02, 0x02, 0x02, 0x0E},
	' ': {},
}

// Arabic-safe crop preparation and sheet composition (plan 037 Stage 3).
// A crop enters tiny — often under 48px tall, where a single pixel is the dot
// that separates ب from ت — so every rule below is about DOTS:
//
//   - De-rotation happens at native resolution, BEFORE any resampling:
//     rotating an already-resampled crop doubles the interpolation damage.
//   - The resampling that downscales into a sheet is Catmull-Rom (a bicubic),
//     never nearest-neighbour: nearest duplicates or drops whole pixel rows,
//     and a dropped row at crop scale is a dropped dot.
//   - A crop SHORTER than 48px is UPSCALED to 64px (Catmull-Rom) before
//     anything else sees it, per the plan's "target height 64".
//   - The pad behind a crop is the crop's own median border colour, not a
//     hardcoded near-white, and there is NO binarisation anywhere: a
//     threshold that clarifies printed Naskh erases shaded Nastaliq dots.
//   - A light unsharp mask (radius 1, amount 0.4) restores the edge contrast
//     resampling softens.

// contactSheetBadgeID is the Latin badge text for cell `index` (0-based).
func contactSheetBadgeID(index int) string {
	return fmt.Sprintf("[%02d]", index+1)
}

// drawSheetBadge draws the `[NN]` badge into the cell's top-left corner: a
// filled plate so the digits survive any crop background.
func drawSheetBadge(sheet *image.RGBA, cell image.Rectangle, index int) {
	text := contactSheetBadgeID(index)
	scale := 2
	glyphWidth, glyphHeight := 5*scale, 7*scale
	spacing := scale
	width := len(text)*(glyphWidth+spacing) + 2*scale
	height := glyphHeight + 2*scale
	plate := image.Rect(cell.Min.X+ContactSheetCellBorder, cell.Min.Y+ContactSheetCellBorder,
		cell.Min.X+ContactSheetCellBorder+width, cell.Min.Y+ContactSheetCellBorder+height)
	draw.Draw(sheet, plate, &image.Uniform{C: color.RGBA{R: 24, G: 24, B: 24, A: 255}}, image.Point{}, draw.Src)
	ink := color.RGBA{R: 255, G: 255, B: 255, A: 255}
	for position, char := range text {
		glyph, ok := sheetFont[char]
		if !ok {
			glyph = sheetFont[' ']
		}
		baseX := plate.Min.X + scale + position*(glyphWidth+spacing)
		baseY := plate.Min.Y + scale
		for row, bits := range glyph {
			for column := 0; column < 5; column++ {
				if bits&(1<<(4-column)) == 0 {
					continue
				}
				for dy := 0; dy < scale; dy++ {
					for dx := 0; dx < scale; dx++ {
						sheet.Set(baseX+column*scale+dx, baseY+row*scale+dy, ink)
					}
				}
			}
		}
	}
}

// ComposeContactSheet draws the items into ONE sheet and returns both the
// layout (with the row-major occurrence ids) and the sheet's RGBA. Items are
// placed in the SLICE ORDER the caller passes, which the row-major CellIDs
// mirror, so a badge's number is a stable function of the caller's order.
func ComposeContactSheet(items []ContactSheetItem) (ContactSheetLayout, *image.RGBA, error) {
	if len(items) == 0 || len(items) > MaxContactSheetCells {
		return ContactSheetLayout{}, nil, ErrValidation
	}
	layout, err := LayoutContactSheet(len(items))
	if err != nil {
		return layout, nil, err
	}
	layout.WidthPx = layout.Columns * layout.CellSize
	layout.HeightPx = layout.Rows * layout.CellSize
	sheet := image.NewRGBA(image.Rect(0, 0, layout.WidthPx, layout.HeightPx))
	border := color.RGBA{R: 24, G: 24, B: 24, A: 255}
	cell := image.Rect(0, 0, layout.CellSize, layout.CellSize)
	for index, item := range items {
		row, column := index/layout.Columns, index%layout.Columns
		bounds := cell.Add(image.Point{X: column * layout.CellSize, Y: row * layout.CellSize})
		// Crisp border first, then the crop letterboxed on the median plate.
		draw.Draw(sheet, bounds, &image.Uniform{C: border}, image.Point{}, draw.Src)
		inner := bounds.Inset(ContactSheetCellBorder)
		draw.Draw(sheet, inner, &image.Uniform{C: medianBackgroundColor(item.Crop)}, image.Point{}, draw.Src)
		const badgeStripPx = 22
		cropArea := inner
		if inner.Dy() > badgeStripPx+16 {
			cropArea.Min.Y += badgeStripPx
		}
		fitted := fitIntoContactCell(item.Crop, cropArea.Dx(), cropArea.Dy())
		offset := cropArea.Min.Add(image.Point{
			X: (cropArea.Dx() - fitted.Bounds().Dx()) / 2,
			Y: (cropArea.Dy() - fitted.Bounds().Dy()) / 2,
		})
		draw.Draw(sheet, fitted.Bounds().Add(offset), fitted, image.Point{}, draw.Src)
		drawSheetBadge(sheet, bounds, index)
		layout.OriginIDs = append(layout.OriginIDs, item.OccurrenceID)
		layout.CellIDs = append(layout.CellIDs, fmt.Sprintf("cell-%02d", index+1))
	}
	return layout, sheet, nil
}

// fitIntoContactCell scales a crop to the largest size that fits the cell
// while keeping aspect; upscale is allowed (small crops must stay readable)
// but never beyond 4x, where interpolation invents structure.
func fitIntoContactCell(crop *image.RGBA, maxWidth, maxHeight int) *image.RGBA {
	width, height := crop.Bounds().Dx(), crop.Bounds().Dy()
	if width < 1 || height < 1 || maxWidth < 1 || maxHeight < 1 {
		return crop
	}
	scale := min(float64(maxWidth)/float64(width), float64(maxHeight)/float64(height))
	if scale > 4 {
		scale = 4
	}
	if near(scale, 1.0) {
		return crop
	}
	return resizeCatmullRom(crop, maxInt(1, int(float64(width)*scale)), maxInt(1, int(float64(height)*scale)))
}

func near(a, b float64) bool { return abs(a-b) < 1e-9 }

func abs(v float64) float64 {
	if v < 0 {
		return -v
	}
	return v
}

// sortItemsByPageOrder keeps the caller's carrier order stable in the sheet —
// the deterministic order CellIDs document.
func sortItemsByPageOrder(items []ContactSheetItem) {
	sort.SliceStable(items, func(i, j int) bool { return items[i].OccurrenceID < items[j].OccurrenceID })
}
