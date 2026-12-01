package sourceprocessing

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"image"
	"sort"
	"time"
)

// The hosted sheet-reading tier (plan 037, Stages 3–5): the localiser's
// crops are packed into numbered contact sheets, ONE Tier-1 call answers a
// sheet, and the cells that Tier 1 could not read — plus the deterministic
// audit sample — are escalated to Tier 2 as tight crops. Cross-model
// agreement is recorded where the callbacks exist, and the triage lane is
// derived and persisted on each suggestion.
//
// This file is the plumbing between three things that already exist:
//   - the sheet compositor (contact_sheet.go),
//   - the provider's sheet/row entrances (SheetReadingProvider),
//   - the durable reading unit (source_name_reading_units stage 'sheet').

// SheetReadingProvider is the OPTIONAL capability a vision provider exposes
// for contact sheets. The plain ChartVisionProvider contract (ReadBatch) is
// what Tier 2's tight-crop escalation uses.
type SheetReadingProvider interface {
	// ReadContactSheet sends ONE composed sheet and its row-major cell ids,
	// returning one reading per cell id.
	ReadContactSheet(ctx context.Context, sheetPNG []byte, cellIDs []string) ([]ChartNameReading, error)
}

// sheetCapableProvider reports whether the configured provider can read sheets.
func sheetCapableProvider(provider ChartVisionProvider) SheetReadingProvider {
	if capable, ok := provider.(SheetReadingProvider); ok && provider != nil {
		return capable
	}
	return nil
}

// contactSheetBatchSize is how many crops one sheet carries (the plan's
// 16–20; 18 keeps a 4×5 grid with two spare slots for ragged tails).
const contactSheetBatchSize = 18

// sheetReadUnitCount returns how many sheet units a crop count becomes.
func sheetReadUnitCount(crops int) int {
	if crops <= 0 {
		return 0
	}
	return (crops + contactSheetBatchSize - 1) / contactSheetBatchSize
}

// SheetReadOutcome is the result of reading ONE sheet through Tier 1 (+ the
// Tier-2 escalations the caller performs separately).
type SheetReadOutcome struct {
	SheetIndex  int
	CellIDs     []string
	Readings    []ChartNameReading
	Tier1Model  string
	Duration    time.Duration
	Escalations []string // cell ids that need a Tier-2 tight read
}

// ErrSheetReadingUnavailable marks the provider sheet capability as missing,
// which tells the caller to fall back to the per-crop ReadBatch tier.
var ErrSheetReadingUnavailable = errors.New("vision provider has no contact-sheet capability")

// ReadContactSheets packs crops into sheets and reads each sheet once.
// Crop order is the caller's stable carrier order; sheet N carries crops
// [N*18, (N+1)*18).
func ReadContactSheets(
	ctx context.Context,
	provider SheetReadingProvider,
	items []ContactSheetItem,
) ([]SheetReadOutcome, error) {
	if provider == nil {
		return nil, ErrSheetReadingUnavailable
	}
	if len(items) == 0 {
		return nil, nil
	}
	outcomes := make([]SheetReadOutcome, 0, sheetReadUnitCount(len(items)))
	for start, sheetIndex := 0, 0; start < len(items); start, sheetIndex = start+contactSheetBatchSize, sheetIndex+1 {
		end := minInt(start+contactSheetBatchSize, len(items))
		sheetItems := items[start:end]
		_, composed, err := ComposeContactSheet(sheetItems)
		if err != nil {
			return nil, err
		}
		encoded, err := encodePNG(composed)
		if err != nil {
			return nil, ErrCarrierCropFailed
		}
		cellIDs := make([]string, len(sheetItems))
		for index, item := range sheetItems {
			cellIDs[index] = item.OccurrenceID
		}
		started := time.Now()
		readings, err := provider.ReadContactSheet(ctx, encoded, cellIDs)
		if err != nil {
			return nil, err
		}
		outcome := SheetReadOutcome{
			SheetIndex: sheetIndex,
			CellIDs:    cellIDs,
			Readings:   readings,
			Duration:   time.Since(started),
		}
		for _, reading := range readings {
			if reading.Status != "readable" {
				outcome.Escalations = append(outcome.Escalations, reading.OccurrenceID)
			}
		}
		outcomes = append(outcomes, outcome)
	}
	return outcomes, nil
}

// auditSample selects the deterministic Tier-2 audit set: a pseudo-random
// `rate` share of the readable cell ids, seeded by the sheet's OWN ids so the
// same sheet audits the same cells on every run (a replayable sample, not a
// one-off lottery).
func auditSample(cellIDs []string, readable []string, rate float64) []string {
	if rate <= 0 || len(readable) == 0 {
		return nil
	}
	budget := int(float64(len(readable)) * rate)
	if budget == 0 && rate > 0 {
		// One cell per sheet floor: rounds a 5% sample of 18 readable cells
		// up to exactly one audited cell per sheet (matching the Python
		// pipeline's rounding, so the two tiers audit the same share).
		budget = 1
	}
	if budget <= 0 {
		return nil
	}
	sorted := make([]string, len(readable))
	copy(sorted, readable)
	sort.Strings(sorted)
	seed := uint64(1469598103934665603)
	for _, id := range append(append([]string{}, cellIDs...), sorted...) {
		for _, char := range id {
			seed ^= uint64(char)
			seed *= 1099511628211
		}
	}
	audited := make([]string, 0, budget)
	step := len(sorted) / maxInt(1, budget)
	for index := 0; index < budget && index < len(sorted); index++ {
		position := (int(seed>>17) + index*step) % len(sorted)
		audited = append(audited, sorted[position])
	}
	return audited
}

// sheetEscalationInputs builds the tight-crop Tier-2 batch for one sheet:
// unreadable/partial cells, off-lexicon readings, and the audit sample. The
// provider's contract (ReadBatch) is ≤ 8 crops, so one sheet's escalations
// may split across two Tier-2 calls — the caller's readInBatches already
// does that.
func sheetEscalationInputs(
	items []ContactSheetItem, readings []ChartNameReading, lexicon map[string]bool, audit []string,
) []ChartCropInput {
	byOccurrence := make(map[string]ContactSheetItem, len(items))
	for _, item := range items {
		byOccurrence[item.OccurrenceID] = item
	}
	escalate := map[string]bool{}
	for _, reading := range readings {
		if reading.Status != "readable" || (lexicon != nil && !lexicon[nameCanonical(reading.TextAR)]) {
			escalate[reading.OccurrenceID] = true
		}
	}
	for _, id := range audit {
		escalate[id] = true
	}
	inputs := make([]ChartCropInput, 0, len(escalate))
	for _, reading := range readings {
		if !escalate[reading.OccurrenceID] {
			continue
		}
		item, ok := byOccurrence[reading.OccurrenceID]
		if !ok || item.Crop == nil {
			continue
		}
		inputs = append(inputs, ChartCropInput{
			OccurrenceID: reading.OccurrenceID,
			TightPNG:     encodeRGBABytes(item.Crop),
			ContextPNG:   encodeRGBABytes(padCarrierImage(item.Crop)),
		})
	}
	return inputs
}

// encodeRGBABytes encodes an RGBA crop as PNG. A crop that cannot encode is
// not sent — the reading carries the crop's absence as unavailability.
func encodeRGBABytes(src *image.RGBA) []byte {
	if src == nil {
		return nil
	}
	encoded, err := encodePNG(src)
	if err != nil {
		return nil
	}
	return encoded
}

// sheetReadingsToCropReadings converts sheet cells into the CarrierReading
// shape the rest of the pipeline already consumes.
func sheetReadingsToCropReadings(outcome SheetReadOutcome) []CarrierReading {
	readings := make([]CarrierReading, 0, len(outcome.Readings))
	for _, reading := range outcome.Readings {
		readings = append(readings, CarrierReading{
			OccurrenceID: reading.OccurrenceID,
			Status:       reading.Status,
			TextAR:       reading.TextAR,
			Alternatives: reading.Alternatives,
		})
	}
	return readings
}

// base64Sheet is the base64 form the ledger record of one sheet keeps: the
// composed bytes, exactly as the provider saw them.
func base64Sheet(sheet []byte) string { return base64.StdEncoding.EncodeToString(sheet) }

func sheetUnitKey(sheetIndex int) string {
	return fmt.Sprintf("sheet-%04d", sheetIndex)
}

// runHostedSheetReading prepares each pending unit's crop, packs them into
// numbered 4x4 contact sheets (16 crops per sheet), reads ONE sheet at a time
// via the Tier-1 hosted provider using short badge IDs ("01".."16") that match
// the drawn `[01]`..`[16]` badges, and persists each sheet immediately so
// progress streams live and one transient error never loses earlier sheets.
func (s *Service) runHostedSheetReading(
	ctx context.Context,
	work *nameReadingWork,
	run NameReadingRun,
	units []nameUnit,
	provider SheetReadingProvider,
) error {
	const hostedSheetSize = 16
	type preparedUnit struct {
		unit     nameUnit
		artifact preparedNameCrop
		crop     *image.RGBA
		started  time.Time
	}
	for start := 0; start < len(units); start += hostedSheetSize {
		if err := ctx.Err(); err != nil {
			return err
		}
		end := minInt(start+hostedSheetSize, len(units))
		batchUnits := units[start:end]
		prepared := make([]preparedUnit, 0, len(batchUnits))
		items := make([]ContactSheetItem, 0, len(batchUnits))
		badgeToIndex := make(map[string]int, len(batchUnits))
		badgeIDs := make([]string, 0, len(batchUnits))

		for _, unit := range batchUnits {
			if err := ctx.Err(); err != nil {
				return err
			}
			frame, err := s.frameByID(ctx, unit.FrameID)
			if err != nil {
				return err
			}
			if !nameFrameMatchesRun(run, frame) {
				return ErrValidation
			}
			source, err := s.nameSource(ctx, run, frame.Page)
			if err != nil {
				return err
			}
			source.region = unit.Payload.Region
			started := time.Now()
			artifact, cropErr := s.prepareNameCrop(ctx, source, nil, work)
			if cropErr != nil {
				_ = s.failNameUnit(ctx, work, unit.ID, nameRunErrorCode(cropErr), time.Since(started))
				continue
			}
			cropRGBA := decodeRGBA(artifact.Crop.TightPNG)
			if cropRGBA == nil {
				reading := LocalCropReading{
					ReaderVersion:        run.Config.Reader,
					PreprocessingVersion: NamePreprocessingVersion,
					Outcome:              "reading_unavailable",
					Alternatives:         []string{},
					Variants:             []LocalVariantReading{},
					Quality:              artifact.Quality,
				}
				reading.Quality.Reason = "invalid_crop_image"
				if err := s.persistLocalNameReading(ctx, work, run, unit, artifact, reading, time.Since(started)); err != nil {
					return err
				}
				continue
			}
			idx := len(prepared)
			badge := fmt.Sprintf("%02d", idx+1)
			badgeToIndex[badge] = idx
			badgeIDs = append(badgeIDs, badge)
			prepared = append(prepared, preparedUnit{unit: unit, artifact: artifact, crop: cropRGBA, started: started})
			items = append(items, ContactSheetItem{OccurrenceID: badge, Crop: cropRGBA})
		}
		if len(items) == 0 {
			continue
		}
		readings, readErr := readSheetWithRetry(ctx, provider, items, badgeIDs)
		if readErr != nil && ctx.Err() != nil {
			return ctx.Err()
		}
		byBadge := make(map[string]ChartNameReading, len(readings))
		for _, r := range readings {
			byBadge[r.OccurrenceID] = r
		}
		for idx, entry := range prepared {
			badge := badgeIDs[idx]
			reading := LocalCropReading{
				ReaderVersion:        run.Config.Reader,
				PreprocessingVersion: NamePreprocessingVersion,
				Outcome:              "unreadable",
				Alternatives:         []string{},
				Variants:             []LocalVariantReading{},
				Quality:              entry.artifact.Quality,
			}
			if readErr != nil {
				reading.Outcome = "reading_unavailable"
				reading.Quality.Reason = nameRunErrorCode(readErr)
			} else if cell, ok := byBadge[badge]; ok {
				switch cell.Status {
				case "readable":
					reading.Outcome = "readable"
					reading.Text = cell.TextAR
					reading.Agreement = 0.95
				case "partial":
					if cell.TextAR != "" {
						reading.Outcome = "readable"
						reading.Text = cell.TextAR
						reading.Agreement = 0.6
						reading.Quality.Reason = "partial_reading"
					} else {
						reading.Outcome = "unreadable"
					}
				default:
					reading.Outcome = "unreadable"
				}
				if len(cell.Alternatives) > 0 {
					reading.Alternatives = cell.Alternatives
				}
			}
			if err := s.persistLocalNameReading(ctx, work, run, entry.unit, entry.artifact, reading, time.Since(entry.started)); err != nil {
				return err
			}
		}
	}
	return nil
}

// readSheetWithRetry composes and reads one contact sheet, retrying once on
// transient or output-validation errors, and falling back to two half-sheets
// (8+8) if a dense 16-crop sheet still fails so we never lose 16 names to one
// bad call.
func readSheetWithRetry(
	ctx context.Context,
	provider SheetReadingProvider,
	items []ContactSheetItem,
	badgeIDs []string,
) ([]ChartNameReading, error) {
	composeAndRead := func(subItems []ContactSheetItem, subBadges []string) ([]ChartNameReading, error) {
		_, composed, err := ComposeContactSheet(subItems)
		if err != nil {
			return nil, err
		}
		encoded, err := encodePNG(composed)
		if err != nil {
			return nil, ErrCarrierCropFailed
		}
		return provider.ReadContactSheet(ctx, encoded, subBadges)
	}

	readings, err := composeAndRead(items, badgeIDs)
	if err == nil || ctx.Err() != nil {
		return readings, err
	}
	// Brief backoff then one retry on the full sheet.
	select {
	case <-time.After(1200 * time.Millisecond):
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	readings, err = composeAndRead(items, badgeIDs)
	if err == nil || ctx.Err() != nil || len(items) <= 4 {
		return readings, err
	}
	// Split a failing sheet in half (e.g. 16 -> 8 + 8) with re-indexed badges
	// mapped back to the caller's original badgeIDs.
	mid := len(items) / 2
	combined := make([]ChartNameReading, 0, len(items))
	var firstErr error
	for _, half := range []struct {
		items  []ContactSheetItem
		badges []string
	}{
		{items[:mid], badgeIDs[:mid]},
		{items[mid:], badgeIDs[mid:]},
	} {
		subBadges := make([]string, len(half.items))
		for i := range half.items {
			subBadges[i] = fmt.Sprintf("%02d", i+1)
		}
		subReadings, subErr := composeAndRead(half.items, subBadges)
		if subErr != nil {
			if firstErr == nil {
				firstErr = subErr
			}
			continue
		}
		for _, r := range subReadings {
			for i, sb := range subBadges {
				if r.OccurrenceID == sb {
					r.OccurrenceID = half.badges[i]
					combined = append(combined, r)
					break
				}
			}
		}
	}
	if len(combined) > 0 {
		return combined, nil
	}
	return nil, firstErr
}
