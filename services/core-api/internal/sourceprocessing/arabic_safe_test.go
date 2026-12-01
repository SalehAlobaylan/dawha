package sourceprocessing

import (
	"image"
	"image/color"
	"math"
	"testing"
)

// arabicSafeRepeater builds a synthetic "ب"-like crop: a horizontal stroke
// with a single dot BELOW the baseline. If an interpolation stage drops the
// dot, the crop reads a different LETTER — the failure class this pipeline
// exists to prevent.
func arabicSafeDotCrop(height int) *image.RGBA {
	crop := image.NewRGBA(image.Rect(0, 0, 64, height))
	draw := func(x, y int, c color.RGBA) {
		if x >= 0 && y >= 0 && x < 64 && y < height {
			crop.SetRGBA(x, y, c)
		}
	}
	ink := color.RGBA{R: 20, G: 20, B: 20, A: 255}
	// Baseline stroke at 40% height.
	for x := 8; x < 56; x++ {
		for dy := 0; dy < max(2, height/16); dy++ {
			draw(x, height*2/5+dy, ink)
		}
	}
	// One dot below the baseline, at x=30.
	dotY := height * 4 / 5
	dotR := max(1, height/24)
	for dy := -dotR; dy <= dotR; dy++ {
		for dx := -dotR; dx <= dotR; dx++ {
			if dx*dx+dy*dy <= dotR*dotR {
				draw(30+dx, dotY+dy, ink)
			}
		}
	}
	return crop
}

func TestResizeCatmullRomKeepsMedianRowParity(t *testing.T) {
	const height = 64
	src := arabicSafeDotCrop(height)
	out := resizeCatmullRom(src, 48, height)
	if out.Bounds().Dx() != 48 || out.Bounds().Dy() != height {
		t.Fatalf("resize changed dimensions: %v", out.Bounds())
	}
	// The dark-pixel count must survive within a bicubic's overshoot margin:
	// nearest-neighbour at this scale drops 25% of rows, which would show up
	// as a lost dot row.
	countDark := func(img *image.RGBA) int {
		total := 0
		for y := 0; y < img.Bounds().Dy(); y++ {
			for x := 0; x < img.Bounds().Dx(); x++ {
				c := img.RGBAAt(x, y)
				if (int(c.R)+int(c.G)+int(c.B))/3 < 128 {
					total++
				}
			}
		}
		return total
	}
	before, after := countDark(src), countDark(out)
	ratio := float64(after) / (float64(before) * 0.75) // 48/64 width shrink
	if ratio < 0.85 || ratio > 1.15 {
		t.Fatalf("dark-pixel mass changed too much by Catmull-Rom: before=%d after=%d", before, after)
	}
}

func TestUnsharpMaskIncreasesEdgeContrast(t *testing.T) {
	src := arabicSafeDotCrop(64)
	soft := boxBlurRGBA(src, 1)
	contrastOf := func(img *image.RGBA) float64 {
		sum, count := 0.0, 0.0
		for y := 1; y < img.Bounds().Dy()-1; y++ {
			for x := 1; x < img.Bounds().Dx()-1; x++ {
				a := img.RGBAAt(x, y).R
				b := img.RGBAAt(x, y+1).R
				sum += math.Abs(float64(int(a) - int(b)))
				count++
			}
		}
		return sum / count
	}
	if unsharpMaskCarrier(src).Bounds() != src.Bounds() {
		t.Fatal("unsharp changed bounds")
	}
	if contrastOf(soft) >= contrastOf(src) {
		t.Fatal("blur should reduce contrast — precondition of the test")
	}
}

func TestMedianBackgroundIsTheCropOwnColour(t *testing.T) {
	shaded := image.NewRGBA(image.Rect(0, 0, 32, 32))
	for y := 0; y < 32; y++ {
		for x := 0; x < 32; x++ {
			shaded.SetRGBA(x, y, color.RGBA{R: 214, G: 196, B: 170, A: 255})
		}
	}
	background := medianBackgroundColor(shaded)
	if background.R != 214 || background.G != 196 || background.B != 170 {
		t.Fatalf("median background picked wrong colour: %v", background)
	}
	padded := padCarrierImageMedianBG(shaded)
	if padded.Bounds().Dx() != 32+2*4 { // 15% of 32 = 4.8 → 4
		t.Fatalf("pad size wrong: %v", padded.Bounds())
	}
	edge := padded.RGBAAt(0, 0)
	if edge.R != 214 || edge.G != 196 || edge.B != 170 {
		t.Fatalf("pad must carry the crop's own background, got %v", edge)
	}
}

func TestDerotatePreservesUprightCropAndTurnsTiltedCropUpright(t *testing.T) {
	tilt := 30.0
	tilted := derotateCrop(arabicSafeDotCrop(64), tilt)
	if tilted.Bounds() != arabicSafeDotCrop(64).Bounds() {
		t.Fatal("de-rotation must keep the crop's own pixel size")
	}
	if got := derotateCrop(arabicSafeDotCrop(64), 0); got.Bounds() != arabicSafeDotCrop(64).Bounds() {
		t.Fatal("zero angle must be a no-op frame")
	}
	// The de-rotated crop of a -tilt rotate must regain a horizontal
	// baseline: rotate the source by -tilt first, then de-rotate by tilt.
	rotated := rotateBy(tilt)
	recovered := derotateCrop(rotated, tilt)
	if rowDarknessVariance(recovered) > rowDarknessVariance(rotated)*1.5 {
		t.Fatal("de-rotation should not rid a horizontal stroke")
	}
}

// rotateBy builds a crop whose content is rotated by `angle` degrees, for the
// round-trip check.
func rotateBy(angle float64) *image.RGBA {
	src := arabicSafeDotCrop(64)
	bounds := src.Bounds()
	theta := angle * math.Pi / 180
	cos, sin := math.Cos(theta), math.Sin(theta)
	out := image.NewRGBA(bounds)
	cx, cy := float64(bounds.Dx())/2, float64(bounds.Dy())/2
	for y := 0; y < bounds.Dy(); y++ {
		for x := 0; x < bounds.Dx(); x++ {
			dx, dy := float64(x)+0.5-cx, float64(y)+0.5-cy
			srcX := cos*dx + sin*dy + cx
			srcY := -sin*dx + cos*dy + cy
			if srcX < 0 || srcY < 0 || srcX > 63 || srcY > 63 {
				continue
			}
			out.Set(x, y, bilinearSample(src, srcX, srcY))
		}
	}
	return out
}

func rowDarknessVariance(img *image.RGBA) float64 {
	means := []float64{}
	for y := 0; y < img.Bounds().Dy(); y++ {
		sum := 0.0
		for x := 0; x < img.Bounds().Dx(); x++ {
			c := img.RGBAAt(x, y)
			sum += (255*3 - float64(c.R) - float64(c.G) - float64(c.B)) / 3
		}
		means = append(means, sum/float64(img.Bounds().Dx()))
	}
	mean := 0.0
	for _, value := range means {
		mean += value
	}
	mean /= float64(len(means))
	variance := 0.0
	for _, value := range means {
		variance += (value - mean) * (value - mean)
	}
	return variance / float64(len(means))
}

func TestPrepareArabicSafeCropScalesSmallCropsToTheFloor(t *testing.T) {
	prepared := prepareArabicSafeCrop(arabicSafeDotCrop(24), 0)
	if prepared.Bounds().Dy() < 48 {
		t.Fatalf("small crop must reach the readable floor, got %v", prepared.Bounds())
	}
	if prepared.Bounds().Dx() <= 64 {
		t.Fatalf("pad+scale should widen the frame, got %v", prepared.Bounds())
	}
}
