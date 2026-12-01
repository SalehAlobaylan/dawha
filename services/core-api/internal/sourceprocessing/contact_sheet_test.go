package sourceprocessing

import (
	"image"
	"image/color"
	"math"
	"testing"
)

func dotCrop(id string) ContactSheetItem {
	crop := arabicSafeDotCrop(40)
	return ContactSheetItem{OccurrenceID: id, Crop: crop}
}

func TestLayoutContactSheetChoosesGrid(t *testing.T) {
	layout, err := LayoutContactSheet(16)
	if err != nil {
		t.Fatal(err)
	}
	if layout.Rows*layout.Columns < 16 {
		t.Fatalf("grid too small: %dx%d for 16", layout.Rows, layout.Columns)
	}
	if got := contactSheetBadgeID(0); got != "[01]" {
		t.Fatalf("badge format wrong: %q", got)
	}
	if got := contactSheetBadgeID(19); got != "[20]" {
		t.Fatalf("badge 20 wrong: %q", got)
	}
	if _, err := LayoutContactSheet(0); err == nil {
		t.Fatal("empty sheet must be invalid")
	}
	if _, err := LayoutContactSheet(MaxContactSheetCells + 1); err == nil {
		t.Fatal("over-large sheet must be invalid")
	}
}

func TestComposeContactSheetPlacesAndBadgesCells(t *testing.T) {
	items := make([]ContactSheetItem, 0, 4)
	for _, id := range []string{"a", "b", "c", "d"} {
		items = append(items, dotCrop(id))
	}
	layout, sheet, err := ComposeContactSheet(items)
	if err != nil {
		t.Fatal(err)
	}
	if len(layout.OriginIDs) != 4 || layout.OriginIDs[0] != "a" || layout.OriginIDs[3] != "d" {
		t.Fatalf("origin ids wrong: %v", layout.OriginIDs)
	}
	if len(layout.CellIDs) != 4 || layout.CellIDs[0] != "cell-01" || layout.CellIDs[3] != "cell-04" {
		t.Fatalf("cell ids wrong: %v", layout.CellIDs)
	}
	// The white badge ink must appear inside the first cell's plate area.
	badgeInk := 0
	cell0 := image.Rect(0, 0, layout.CellSize, layout.CellSize)
	for y := cell0.Min.Y; y < cell0.Max.Y; y++ {
		for x := cell0.Min.X; x < cell0.Max.X; x++ {
			if sheet.RGBAAt(x, y) == (color.RGBA{R: 255, G: 255, B: 255, A: 255}) {
				badgeInk++
			}
		}
	}
	if badgeInk == 0 {
		t.Fatal("no badge ink drawn in cell 1")
	}
	if math.Abs(float64(layout.WidthPx)-float64(layout.Columns*layout.CellSize)) > 0.001 {
		t.Fatal("sheet width must be columns × cell")
	}
}
