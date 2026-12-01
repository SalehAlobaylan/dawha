package sourceprocessing

import (
	"image"
	"image/color"
	"image/draw"
	"math"
	"sort"
)

// The plan-037 Arabic-safe crop preprocessing.
//
// A name crop is a handful of pixels in which one dot is the difference
// between ب and ت and between ج and ح. Every operation here exists to keep
// those dots alive:
//
//   - resizeCatmullRom replaces the nearest-neighbour scaleCarrierImage:
//     nearest-neighbour duplicates or drops whole pixel rows, which is
//     exactly a dropped dot at crop scale. Catmull-Rom (a bicubic) interpolates.
//   - unsharpMaskCarrier adds the light radius-1/amount-0.4 sharpening the
//     plan specifies, so a dot survives the resize it is about to go through.
//   - padCarrierImageMedianBG pads by 15% with the crop's own median
//     background colour, not a fixed near-white: a shaded page padded with
//     near-white produces a border the reader reads as a rule line.
//   - derotateCrop turns an oriented crop upright with bilinear sampling so
//     rotated branch calligraphy (Al-Faraj, Al-Suqran) is read horizontally
//     instead of being fed to the reader at an angle.

// resizeCatmullRom scales src to (width, height) with a Catmull-Rom bicubic.
func resizeCatmullRom(src *image.RGBA, width, height int) *image.RGBA {
	if width < 1 || height < 1 || src.Bounds().Dx() < 1 || src.Bounds().Dy() < 1 {
		return src
	}
	if width == src.Bounds().Dx() && height == src.Bounds().Dy() {
		return src
	}
	out := image.NewRGBA(image.Rect(0, 0, width, height))
	bounds := src.Bounds()
	srcW, srcH := bounds.Dx(), bounds.Dy()
	xScale := float64(srcW) / float64(width)
	yScale := float64(srcH) / float64(height)
	at := func(x, y int) (float64, float64, float64, float64) {
		clampedX := clampInt(x, 0, srcW-1)
		clampedY := clampInt(y, 0, srcH-1)
		c := src.RGBAAt(bounds.Min.X+clampedX, bounds.Min.Y+clampedY)
		return float64(c.R), float64(c.G), float64(c.B), float64(c.A)
	}
	for y := 0; y < height; y++ {
		srcY := (float64(y)+0.5)*yScale - 0.5
		y0 := int(math.Floor(srcY))
		fy := srcY - float64(y0)
		for x := 0; x < width; x++ {
			srcX := (float64(x)+0.5)*xScale - 0.5
			x0 := int(math.Floor(srcX))
			fx := srcX - float64(x0)
			r, g, b, a := 0.0, 0.0, 0.0, 0.0
			for j := -1; j <= 2; j++ {
				weightY := catmullRomWeight(fy, j)
				if weightY == 0 {
					continue
				}
				for i := -1; i <= 2; i++ {
					weightX := catmullRomWeight(fx, i)
					if weightX == 0 {
						continue
					}
					sr, sg, sb, sa := at(x0+i, y0+j)
					w := weightX * weightY
					r += sr * w
					g += sg * w
					b += sb * w
					a += sa * w
				}
			}
			out.SetRGBA(x, y, color.RGBA{
				R: clampByte(r), G: clampByte(g), B: clampByte(b), A: clampByte(a),
			})
		}
	}
	return out
}

// catmullRomWeight is the Catmull-Rom kernel for tap t (-1..2) at offset f.
func catmullRomWeight(f float64, t int) float64 {
	x := f + float64(-t)
	switch {
	case x < 0:
		x = -x
	}
	if x >= 2 {
		return 0
	}
	switch {
	case x < 1:
		return 1.5*x*x*x - 2.5*x*x + 1
	default:
		return -0.5*x*x*x + 2.5*x*x - 4*x + 2
	}
}

func clampByte(v float64) uint8 {
	if v < 0 {
		return 0
	}
	if v > 255 {
		return 255
	}
	return uint8(v + 0.5)
}

// unsharpMaskCarrier sharpens with the plan's radius 1.0 / amount 0.4.
// It is a true unsharp mask (blur, then add the difference back), applied
// only to the luminance-bearing channels; alpha is preserved.
func unsharpMaskCarrier(src *image.RGBA) *image.RGBA {
	bounds := src.Bounds()
	width, height := bounds.Dx(), bounds.Dy()
	if width < 3 || height < 3 {
		return src
	}
	blurred := boxBlurRGBA(src, 1)
	out := image.NewRGBA(bounds)
	const amount = 0.4
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			origin := src.RGBAAt(bounds.Min.X+x, bounds.Min.Y+y)
			soft := blurred.RGBAAt(bounds.Min.X+x, bounds.Min.Y+y)
			out.SetRGBA(x, y, color.RGBA{
				R: clampByte(float64(origin.R) + amount*float64(int16(origin.R)-int16(soft.R))),
				G: clampByte(float64(origin.G) + amount*float64(int16(origin.G)-int16(soft.G))),
				B: clampByte(float64(origin.B) + amount*float64(int16(origin.B)-int16(soft.B))),
				A: origin.A,
			})
		}
	}
	return out
}

// boxBlurRGBA is a radius-r separable box blur, the cheap approximation the
// unsharp mask's diff needs.
func boxBlurRGBA(src *image.RGBA, radius int) *image.RGBA {
	bounds := src.Bounds()
	width, height := bounds.Dx(), bounds.Dy()
	horizontal := image.NewRGBA(bounds)
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			var r, g, b, a, count int
			for dx := -radius; dx <= radius; dx++ {
				c := src.RGBAAt(bounds.Min.X+clampInt(x+dx, 0, width-1), bounds.Min.Y+y)
				r += int(c.R)
				g += int(c.G)
				b += int(c.B)
				a += int(c.A)
				count++
			}
			horizontal.SetRGBA(x, y, color.RGBA{
				R: uint8(r / count), G: uint8(g / count), B: uint8(b / count), A: uint8(a / count),
			})
		}
	}
	out := image.NewRGBA(bounds)
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			var r, g, b, a, count int
			for dy := -radius; dy <= radius; dy++ {
				c := horizontal.RGBAAt(bounds.Min.X+x, bounds.Min.Y+clampInt(y+dy, 0, height-1))
				r += int(c.R)
				g += int(c.G)
				b += int(c.B)
				a += int(c.A)
				count++
			}
			out.SetRGBA(x, y, color.RGBA{
				R: uint8(r / count), G: uint8(g / count), B: uint8(b / count), A: uint8(a / count),
			})
		}
	}
	return out
}

// medianBackgroundColor samples the crop's border pixels and returns their
// per-channel median: the colour the page actually has behind the name.
func medianBackgroundColor(src *image.RGBA) color.RGBA {
	bounds := src.Bounds()
	width, height := bounds.Dx(), bounds.Dy()
	var rs, gs, bs []uint8
	sample := func(c color.RGBA) {
		rs = append(rs, c.R)
		gs = append(gs, c.G)
		bs = append(bs, c.B)
	}
	for x := 0; x < width; x++ {
		sample(src.RGBAAt(bounds.Min.X+x, bounds.Min.Y))
		sample(src.RGBAAt(bounds.Min.X+x, bounds.Min.Y+height-1))
	}
	for y := 0; y < height; y++ {
		sample(src.RGBAAt(bounds.Min.X, bounds.Min.Y+y))
		sample(src.RGBAAt(bounds.Min.X+width-1, bounds.Min.Y+y))
	}
	median := func(values []uint8) uint8 {
		sort.Slice(values, func(i, j int) bool { return values[i] < values[j] })
		return values[len(values)/2]
	}
	if len(rs) == 0 {
		return color.RGBA{R: 245, G: 245, B: 240, A: 255}
	}
	return color.RGBA{R: median(rs), G: median(gs), B: median(bs), A: 255}
}

// padCarrierImageMedianBG pads by 15% of the max dimension with the crop's
// own median background colour.
func padCarrierImageMedianBG(in *image.RGBA) *image.RGBA {
	bounds := in.Bounds()
	width, height := bounds.Dx(), bounds.Dy()
	margin := int(float64(maxInt(width, height)) * 0.15)
	out := image.NewRGBA(image.Rect(0, 0, width+2*margin, height+2*margin))
	background := medianBackgroundColor(in)
	draw.Draw(out, out.Bounds(), &image.Uniform{C: background}, image.Point{}, draw.Src)
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			out.Set(margin+x, margin+y, in.At(bounds.Min.X+x, bounds.Min.Y+y))
		}
	}
	return out
}

// derotateCrop turns a crop that sits at `angleDegrees` on the page upright.
// The output keeps the crop's own pixel size: the rotation is a sampling
// correction for a reader, not a new framing.
func derotateCrop(in *image.RGBA, angleDegrees float64) *image.RGBA {
	if angleDegrees == 0 {
		return in
	}
	bounds := in.Bounds()
	width, height := bounds.Dx(), bounds.Dy()
	theta := -angleDegrees * math.Pi / 180
	cos, sin := math.Cos(theta), math.Sin(theta)
	cx, cy := float64(width)/2, float64(height)/2
	out := image.NewRGBA(image.Rect(0, 0, width, height))
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			dx := float64(x) + 0.5 - cx
			dy := float64(y) + 0.5 - cy
			srcX := cos*dx - sin*dy + cx
			srcY := sin*dx + cos*dy + cy
			if srcX < 0 || srcY < 0 || srcX > float64(width-1) || srcY > float64(height-1) {
				continue
			}
			out.Set(x, y, bilinearSample(in, srcX, srcY))
		}
	}
	return out
}

// bilinearSample samples src at a fractional coordinate with bilinear
// interpolation, which a rotation needs to keep a dot from doubling.
func bilinearSample(src *image.RGBA, x, y float64) color.RGBA {
	bounds := src.Bounds()
	x0, y0 := int(math.Floor(x)), int(math.Floor(y))
	fx, fy := x-math.Floor(x), y-math.Floor(y)
	sample := func(px, py int) color.RGBA {
		return src.RGBAAt(bounds.Min.X+clampInt(px, 0, bounds.Dx()-1), bounds.Min.Y+clampInt(py, 0, bounds.Dy()-1))
	}
	c00, c10 := sample(x0, y0), sample(x0+1, y0)
	c01, c11 := sample(x0, y0+1), sample(x0+1, y0+1)
	mix := func(a, b uint8) uint8 {
		return clampByte(float64(a)*(1-fx) + float64(b)*fx)
	}
	top := color.RGBA{R: mix(c00.R, c10.R), G: mix(c00.G, c10.G), B: mix(c00.B, c10.B), A: mix(c00.A, c10.A)}
	bottom := color.RGBA{R: mix(c01.R, c11.R), G: mix(c01.G, c11.G), B: mix(c01.B, c11.B), A: mix(c01.A, c11.A)}
	mixY := func(a, b uint8) uint8 {
		return clampByte(float64(a)*(1-fy) + float64(b)*fy)
	}
	return color.RGBA{
		R: mixY(top.R, bottom.R), G: mixY(top.G, bottom.G),
		B: mixY(top.B, bottom.B), A: mixY(top.A, bottom.A),
	}
}

// prepareArabicSafeCrop is the single entry the reader uses: de-rotate, scale
// to the readable floor, sharpen, and pad. Order matters — sharpening before
// the final pad keeps the mask out of the border statistics.
func prepareArabicSafeCrop(src *image.RGBA, angleDegrees float64) *image.RGBA {
	derotated := derotateCrop(src, angleDegrees)
	if derotated.Bounds().Dy() < 48 {
		target := 64
		scale := float64(target) / float64(maxInt(1, derotated.Bounds().Dy()))
		derotated = resizeCatmullRom(derotated,
			maxInt(1, int(float64(derotated.Bounds().Dx())*scale)), target)
	}
	return padCarrierImageMedianBG(unsharpMaskCarrier(derotated))
}
