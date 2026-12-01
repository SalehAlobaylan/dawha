package sourceprocessing

import (
	"math"
	"testing"
)

func TestRotatedIoUOfIdenticalBoxIsOne(t *testing.T) {
	box := Obb{CX: 0.5, CY: 0.5, Width: 0.2, Height: 0.04, AngleDeg: 30}
	if got := rotatedIoU(box, box); got < 0.99 {
		t.Fatalf("IoU of identical box must be ~1: %v", got)
	}
}

func TestRotatedIoUFallsAsDisplacementGrows(t *testing.T) {
	a := Obb{CX: 0.5, CY: 0.5, Width: 0.2, Height: 0.04, AngleDeg: 30}
	b := a
	b.CX += 0.05
	if got := rotatedIoU(a, b); got >= 0.9 {
		t.Fatalf("IoU with a quarter-length displacement should drop: %v", got)
	}
}

func TestNMSRotatedObbsSuppressesDuplicatesAcrossSeams(t *testing.T) {
	detections := []Obb{
		{CX: 0.501, CY: 0.5, Width: 0.2, Height: 0.04, AngleDeg: 30, Score: 0.9},
		{CX: 0.502, CY: 0.5, Width: 0.2, Height: 0.04, AngleDeg: 30, Score: 0.8},
		{CX: 0.5, CY: 0.5, Width: 0.2, Height: 0.04, AngleDeg: 30, Score: 0.7},
	}
	kept := NMSRotatedObbs(detections, 0.35)
	if len(kept) != 1 {
		t.Fatalf("NMS must collapse seam duplicates to one, kept %d", len(kept))
	}
	if kept[0].Score != 0.9 {
		t.Fatal("NMS must keep the highest score")
	}
}

func TestNMSRotatedObbsKeepsDistinctNames(t *testing.T) {
	detections := []Obb{
		{CX: 0.5, CY: 0.5, Width: 0.2, Height: 0.04, AngleDeg: 30, Score: 0.9},
		{CX: 0.75, CY: 0.5, Width: 0.2, Height: 0.04, AngleDeg: 30, Score: 0.8},
	}
	if kept := NMSRotatedObbs(detections, 0.35); len(kept) != 2 {
		t.Fatalf("two distinct names must both survive, kept %d", len(kept))
	}
}

func TestMergeArabicFragmentsJoinsCollinearPieces(t *testing.T) {
	// One baseline broken in two by a tile seam: small angle wobble, small gap.
	fragments := []Obb{
		{CX: 0.4, CY: 0.5, Width: 0.12, Height: 0.04, AngleDeg: 20, Score: 0.8},
		{CX: 0.52, CY: 0.53, Width: 0.12, Height: 0.04, AngleDeg: 24, Score: 0.7},
	}
	merged := MergeArabicFragments(fragments, 12, 0.6)
	if len(merged) != 1 {
		t.Fatalf("collinear same-baseline pieces must fuse, got %d boxes", len(merged))
	}
	if merged[0].Width < fragments[0].Width {
		t.Fatal("fused box must be at least as wide as a fragment")
	}
}

func TestMergeArabicFragmentsKeepsDifferentBaselines(t *testing.T) {
	fragments := []Obb{
		{CX: 0.4, CY: 0.4, Width: 0.12, Height: 0.04, AngleDeg: 0, Score: 0.8},
		{CX: 0.5, CY: 0.8, Width: 0.12, Height: 0.04, AngleDeg: 0, Score: 0.7},
	}
	if merged := MergeArabicFragments(fragments, 12, 0.6); len(merged) != 2 {
		t.Fatalf("distant baselines must stay separate, got %d", len(merged))
	}
}

func TestObbRegionCoversCorners(t *testing.T) {
	box := Obb{CX: 0.5, CY: 0.5, Width: 0.2, Height: 0.1, AngleDeg: 45}
	region := box.Region()
	bounds := obbBounds(box)
	if region.Width+1e-9 < bounds.maxX-bounds.minX || region.Height+1e-9 < bounds.maxY-bounds.minY {
		t.Fatal("region box must cover the rotated corners")
	}
}

func TestRotatedIoUCrossedThinBoxesIntersect(t *testing.T) {
	a := Obb{CX: 0.5, CY: 0.5, Width: 0.4, Height: 0.02, AngleDeg: 45}
	b := Obb{CX: 0.5, CY: 0.5, Width: 0.4, Height: 0.02, AngleDeg: -45}
	if got := rotatedIoU(a, b); got <= 0 {
		t.Fatalf("crossed thin boxes must intersect: %v", got)
	}
}

// obbBounds is the axis-aligned bound of an OBB's corners (test helper).
func obbBounds(box Obb) struct{ minX, minY, maxX, maxY float64 } {
	corners := box.Corners()
	bounds := struct{ minX, minY, maxX, maxY float64 }{corners[0][0], corners[0][1], corners[0][0], corners[0][1]}
	for _, corner := range corners[1:] {
		bounds.minX = math.Min(bounds.minX, corner[0])
		bounds.minY = math.Min(bounds.minY, corner[1])
		bounds.maxX = math.Max(bounds.maxX, corner[0])
		bounds.maxY = math.Max(bounds.maxY, corner[1])
	}
	return bounds
}
