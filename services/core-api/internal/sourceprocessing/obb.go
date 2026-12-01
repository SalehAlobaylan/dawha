package sourceprocessing

import (
	"fmt"
	"math"
	"sort"
)

// Oriented bounding boxes (plan 037, Stage 2 Path B).
//
// Rotated branch calligraphy cannot be held by an axis-aligned box: the box
// that CONTAINS rotated text is (much) taller than the text, and the padding
// the crop pipeline adds around it drowns the reader. An OBB — centre, size,
// angle — lets the crop pipeline de-rotate the crop instead of inflating it.
//
// The page-normalised space is [0,1]x[0,1] with x right, y DOWN (image
// coordinates); angle_deg is the text baseline's angle from horizontal,
// positive clockwise in that image space.

// Obb is one oriented text box on a page.
type Obb struct {
	CX        float64 `json:"cx"`
	CY        float64 `json:"cy"`
	Width     float64 `json:"w"`
	Height    float64 `json:"h"`
	AngleDeg  float64 `json:"angleDeg"`
	Score     float64 `json:"score,omitempty"`
	Source    string  `json:"source,omitempty"` // "obb_localiser" | "carrier_localiser" | "vector"
	OccID     string  `json:"occId,omitempty"`
}

// Corners returns the quad's four corners.
func (o Obb) Corners() [4][2]float64 {
	cos, sin := math.Cos(o.AngleDeg*math.Pi/180), math.Sin(o.AngleDeg*math.Pi/180)
	hw, hh := o.Width/2, o.Height/2
	corners := [4][2]float64{}
	for index, point := range [4][2]float64{{-hw, -hh}, {hw, -hh}, {hw, hh}, {-hw, hh}} {
		corners[index] = [2]float64{o.CX + point[0]*cos - point[1]*sin, o.CY + point[0]*sin + point[1]*cos}
	}
	return corners
}

// Region converts an OBB to the axis-aligned page region the storage layer
// keeps (the name review pipeline stores regions, not quads; the angle is
// carried alongside as metadata by the caller when it matters).
func (o Obb) Region() PageRegion {
	corners := o.Corners()
	minX, minY, maxX, maxY := corners[0][0], corners[0][1], corners[0][0], corners[0][1]
	for _, corner := range corners[1:] {
		minX = math.Min(minX, corner[0])
		minY = math.Min(minY, corner[1])
		maxX = math.Max(maxX, corner[0])
		maxY = math.Max(maxY, corner[1])
	}
	return PageRegion{
		Kind:   "name_group",
		X:      minX, Y: minY,
		Width:  maxX - minX, Height: maxY - minY,
	}
}

// rotatedIoU computes the intersection-over-union of two OBBs by polygon
// clipping (a rotated polygon intersection cannot be done with rect IoU).
func rotatedIoU(a, b Obb) float64 {
	polygon := convexIntersection(a.Corners(), b.Corners())
	if len(polygon) < 3 {
		return 0
	}
	intersection := polygonArea(polygon)
	cornersA, cornersB := a.Corners(), b.Corners()
	areaA := polygonArea(cornersA[:])
	areaB := polygonArea(cornersB[:])
	union := areaA + areaB - intersection
	if union <= 0 {
		return 0
	}
	return intersection / union
}

// polygonArea is the shoelace area of a convex polygon.
func polygonArea(polygon [][2]float64) float64 {
	area := 0.0
	n := len(polygon)
	for i := 0; i < n; i++ {
		j := (i + 1) % n
		area += polygon[i][0]*polygon[j][1] - polygon[j][0]*polygon[i][1]
	}
	return math.Abs(area) / 2
}

// convexIntersection clips polygon B by each edge of convex polygon A
// (Sutherland–Hodgman). "Inside" is the side of each edge that holds A's own
// centroid, which keeps the algorithm correct whatever the corner winding.
func convexIntersection(a, b [4][2]float64) [][2]float64 {
	output := make([][2]float64, 4)
	copy(output, b[:])
	centroid := polygonCentroid(a)
	for i := 0; i < 4 && len(output) > 0; i++ {
		edgeStart, edgeEnd := a[i], a[(i+1)%4]
		// Copy the polygon: input and output must NOT share a backing array
		// while clipping, or appends overwrite points still to be read.
		input := make([][2]float64, len(output))
		copy(input, output)
		output = output[:0]
		for index := 0; index < len(input); index++ {
			current := input[index]
			previous := input[(index-1+len(input))%len(input)]
			currentInside := sameSideOfEdge(current, centroid, edgeStart, edgeEnd)
			previousInside := sameSideOfEdge(previous, centroid, edgeStart, edgeEnd)
			if currentInside {
				if !previousInside {
					output = append(output, intersectionPoint(previous, current, edgeStart, edgeEnd))
				}
				output = append(output, current)
			} else if previousInside {
				output = append(output, intersectionPoint(previous, current, edgeStart, edgeEnd))
			}
		}
	}
	return output
}

func polygonCentroid(polygon [4][2]float64) [2]float64 {
	var sum [2]float64
	for _, point := range polygon {
		sum[0] += point[0]
		sum[1] += point[1]
	}
	return [2]float64{sum[0] / 4, sum[1] / 4}
}

func sameSideOfEdge(point, reference, edgeStart, edgeEnd [2]float64) bool {
	edgeCross := func(p [2]float64) float64 {
		return (edgeEnd[0]-edgeStart[0])*(p[1]-edgeStart[1]) - (edgeEnd[1]-edgeStart[1])*(p[0]-edgeStart[0])
	}
	referenceSide := edgeCross(reference)
	pointSide := edgeCross(point)
	if math.Abs(referenceSide) < 1e-15 {
		return true
	}
	return pointSide*referenceSide >= 0
}

func intersectionPoint(a, b, edgeStart, edgeEnd [2]float64) [2]float64 {
	d1x, d1y := b[0]-a[0], b[1]-a[1]
	d2x, d2y := edgeEnd[0]-edgeStart[0], edgeEnd[1]-edgeStart[1]
	denominator := d1x*d2y - d1y*d2x
	if math.Abs(denominator) < 1e-12 {
		return a
	}
	t := ((edgeStart[0]-a[0])*d2y - (edgeStart[1]-a[1])*d2x) / denominator
	return [2]float64{a[0] + t*d1x, a[1] + t*d1y}
}

// NMSRotatedObbs dedupes OBBs across tile seams with rotated IoU NMS at the
// plan's 0.35 threshold, page-normalised. Higher score wins; ties break on
// the deterministic (CX, CY, Width) order so a re-run is identical.
func NMSRotatedObbs(boxes []Obb, threshold float64) []Obb {
	sort.SliceStable(boxes, func(i, j int) bool {
		if boxes[i].Score != boxes[j].Score {
			return boxes[i].Score > boxes[j].Score
		}
		if boxes[i].CX != boxes[j].CX {
			return boxes[i].CX < boxes[j].CX
		}
		if boxes[i].CY != boxes[j].CY {
			return boxes[i].CY < boxes[j].CY
		}
		return boxes[i].Width < boxes[j].Width
	})
	kept := make([]Obb, 0, len(boxes))
	for _, candidate := range boxes {
		suppressed := false
		for _, keeper := range kept {
			if rotatedIoU(keeper, candidate) > threshold {
				suppressed = true
				break
			}
		}
		if !suppressed {
			kept = append(kept, candidate)
		}
	}
	return kept
}

// MergeArabicFragments joins adjacent OBBs that are pieces of ONE baseline:
// the plan's Arabic rule — angle within 12°, collinear along the baseline,
// gap under 0.6 × median box height. Merged boxes take the score-weighted
// angle, which keeps a merged box straight when one fragment wobbles a
// degree.
func MergeArabicFragments(boxes []Obb, angleToleranceDeg, gapMedianHeights float64) []Obb {
	if len(boxes) < 2 {
		return boxes
	}
	medianHeight := medianBoxHeight(boxes)
	// Sort along the baselines: by the projected coordinate along each box's
	// own angle. Simpler and good enough: sort by (angle bucket, centre).
	sortedBoxes := make([]Obb, len(boxes))
	copy(sortedBoxes, boxes)
	sort.SliceStable(sortedBoxes, func(i, j int) bool {
		a, b := sortedBoxes[i], sortedBoxes[j]
		if angleBucket(a.AngleDeg, angleToleranceDeg) != angleBucket(b.AngleDeg, angleToleranceDeg) {
			return angleBucket(a.AngleDeg, angleToleranceDeg) < angleBucket(b.AngleDeg, angleToleranceDeg)
		}
		return alongBaseline(a) < alongBaseline(b)
	})
	merged := make([]Obb, 0, len(sortedBoxes))
	for _, candidate := range sortedBoxes {
		if len(merged) == 0 {
			merged = append(merged, candidate)
			continue
		}
		keeper := &merged[len(merged)-1]
		if mergeableFragments(*keeper, candidate, angleToleranceDeg, gapMedianHeights*medianHeight) {
			*keeper = fuseObbs(*keeper, candidate)
			continue
		}
		merged = append(merged, candidate)
	}
	return merged
}

func angleBucket(angle, tolerance float64) int {
	normalised := moduloFloat(angle+180, 180)
	return int(normalised / max(tolerance, 1))
}

func moduloFloat(value, mod float64) float64 {
	result := math.Mod(value, mod)
	if result < 0 {
		result += mod
	}
	return result
}

func alongBaseline(box Obb) float64 {
	cos := math.Cos(box.AngleDeg * math.Pi / 180)
	return box.CX*cos + box.CY*math.Sin(box.AngleDeg*math.Pi/180)
}

func mergeableFragments(keeper, candidate Obb, angleToleranceDeg, maxGap float64) bool {
	angleDifference := math.Abs(moduloFloat(keeper.AngleDeg-candidate.AngleDeg+90, 180) - 90)
	if angleDifference > angleToleranceDeg {
		return false
	}
	gap := baselineGap(keeper, candidate)
	return gap >= 0 && gap < maxGap
}

// baselineGap measures the empty baseline distance between two similarly-
// angled boxes. Negative means they overlap along the baseline (so the
// pieces interlock and belong together even more strongly).
func baselineGap(a, b Obb) float64 {
	cos, sin := math.Cos(a.AngleDeg*math.Pi/180), math.Sin(a.AngleDeg*math.Pi/180)
	ax, bx := a.CX*cos+a.CY*sin, b.CX*cos+b.CY*sin
	halfA, halfB := projectHalfWidth(a), projectHalfWidth(b)
	return (math.Abs(bx-ax) - halfA - halfB)
}

func projectHalfWidth(box Obb) float64 {
	return box.Width / 2
}

func fuseObbs(a, b Obb) Obb {
	weightA, weightB := a.Score, b.Score
	if weightA+weightB <= 0 {
		weightA, weightB = 1, 1
	}
	angle := (a.AngleDeg*weightA + b.AngleDeg*weightB) / (weightA + weightB)
	cornersA, cornersB := a.Corners(), b.Corners()
	allCorners := append(cornersA[:], cornersB[:]...)
	minX, minY, maxX, maxY := allCorners[0][0], allCorners[0][1], allCorners[0][0], allCorners[0][1]
	for _, corner := range allCorners[1:] {
		minX, minY = math.Min(minX, corner[0]), math.Min(minY, corner[1])
		maxX, maxY = math.Max(maxX, corner[0]), math.Max(maxY, corner[1])
	}
	fused := Obb{
		CX:       (minX + maxX) / 2,
		CY:       (minY + maxY) / 2,
		Width:    maxX - minX,
		Height:   maxY - minY,
		AngleDeg: angle,
		Score:    math.Max(a.Score, b.Score),
		Source:   a.Source,
		OccID:    chooseOccurrence(a.OccID, b.OccID),
	}
	if fused.Width <= 0 || fused.Height <= 0 {
		panic(fmt.Sprintf("fused obb collapsed: %+v", fused))
	}
	return fused
}

func chooseOccurrence(a, b string) string {
	if a == "" {
		return b
	}
	return a
}

func medianBoxHeight(boxes []Obb) float64 {
	heights := make([]float64, 0, len(boxes))
	for _, box := range boxes {
		heights = append(heights, box.Height)
	}
	sort.Float64s(heights)
	if len(heights) == 0 {
		return 1
	}
	return heights[len(heights)/2]
}
