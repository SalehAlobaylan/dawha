package sourceprocessing

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"html"
	"os"
	"path/filepath"
	"strings"

	"github.com/google/uuid"
)

// TreeBundleVersion is the canonical handoff schema version shared by
// Plan 039 (automated tile-joint fallback) and Plan 040 (Dawha Tree-Import MCP).
const TreeBundleVersion = "dawha-tree-bundle.v1"

// TreeBundleSource holds source-page metadata for a tree bundle.
type TreeBundleSource struct {
	TitleAR       string `json:"title_ar"`
	HijriDate     string `json:"hijri_date,omitempty"`
	AuthorAR      string `json:"author_ar,omitempty"`
	PageNumber    int    `json:"page_number"`
	ImageWidthPx  int    `json:"image_width_px"`
	ImageHeightPx int    `json:"image_height_px"`
	Extractor     string `json:"extractor"`
	Model         string `json:"model,omitempty"`
	ChartSHA256   string `json:"chart_sha256,omitempty"`
}

// TreeBundleNode is one extracted node in dawha-tree-bundle.v1.
type TreeBundleNode struct {
	ID              string   `json:"id"`
	Name            string   `json:"name"`
	ParentID        string   `json:"parent_id,omitempty"`
	NodeType        string   `json:"node_type,omitempty"`
	MajorBranch     string   `json:"major_branch,omitempty"`
	Color           string   `json:"color,omitempty"`
	X               float64  `json:"x"`
	Y               float64  `json:"y"`
	Region          *Region  `json:"region,omitempty"`
	Confidence      string   `json:"confidence"`
	ConfidenceScore float64  `json:"confidence_score,omitempty"`
	Alternatives    []string `json:"alternatives,omitempty"`
	Notes           string   `json:"notes,omitempty"`
}

// TreeBundle is the universal handoff artifact between any tree extractor and
// Dawha's suggestion review + Before/After Corpus ledger.
type TreeBundle struct {
	SchemaVersion string           `json:"schema_version"`
	Source        TreeBundleSource `json:"source"`
	VisualGrammar map[string]any   `json:"visual_grammar,omitempty"`
	Nodes         []TreeBundleNode `json:"nodes"`
}

// TreeBundleValidationReport summarizes deterministic checks before commit.
type TreeBundleValidationReport struct {
	Valid             bool               `json:"valid"`
	NodeCount         int                `json:"nodeCount"`
	QuickConfirmCount int                `json:"quickConfirmCount"`
	ManualReviewCount int                `json:"manualReviewCount"`
	Findings          []StructureFinding `json:"findings"`
	DuplicateIDs      []string           `json:"duplicateIds,omitempty"`
	MissingParents    []string           `json:"missingParents,omitempty"`
}

// TreeBundleImportResult summarizes what was staged into Dawha's review queue.
type TreeBundleImportResult struct {
	ImportedNodes     int                        `json:"importedNodes"`
	QuickConfirmCount int                        `json:"quickConfirmCount"`
	ManualReviewCount int                        `json:"manualReviewCount"`
	CorpusSHA256      string                     `json:"corpusSha256,omitempty"`
	VectorSVGWritten  bool                       `json:"vectorSvgWritten"`
	Validation        TreeBundleValidationReport `json:"validation"`
}

// ValidateTreeBundle checks structural invariants using ValidateStructure without
// mutating the bundle. It also computes the triage lane distribution.
func ValidateTreeBundle(bundle TreeBundle) TreeBundleValidationReport {
	report := TreeBundleValidationReport{
		NodeCount: len(bundle.Nodes),
		Findings:  []StructureFinding{},
	}
	if len(bundle.Nodes) == 0 {
		report.Valid = false
		return report
	}

	seen := make(map[string]struct{}, len(bundle.Nodes))
	structNodes := make([]StructureNode, 0, len(bundle.Nodes))
	edges := make([]StructureEdge, 0, len(bundle.Nodes))

	for _, n := range bundle.Nodes {
		id := strings.TrimSpace(n.ID)
		if id == "" {
			continue
		}
		if _, dup := seen[id]; dup {
			report.DuplicateIDs = append(report.DuplicateIDs, id)
			continue
		}
		seen[id] = struct{}{}
		structNodes = append(structNodes, StructureNode{
			ID:     id,
			FullAr: strings.TrimSpace(n.Name),
			Root:   strings.TrimSpace(n.ParentID) == "",
		})
	}

	for _, n := range bundle.Nodes {
		id := strings.TrimSpace(n.ID)
		pid := strings.TrimSpace(n.ParentID)
		if pid == "" {
			continue
		}
		if _, ok := seen[pid]; !ok {
			report.MissingParents = append(report.MissingParents, fmt.Sprintf("%s->%s", id, pid))
			continue
		}
		edges = append(edges, StructureEdge{
			ParentID:  pid,
			ChildID:   id,
			Uncertain: strings.EqualFold(n.Confidence, "low"),
		})
	}

	report.Findings = ValidateStructure(structNodes, edges)

	flagged := make(map[string]bool, len(report.Findings))
	for _, f := range report.Findings {
		if f.NodeID != "" && f.Code != FindingHighImpactRoot {
			flagged[f.NodeID] = true
		}
	}

	for _, n := range bundle.Nodes {
		lane := DeriveBundleNodeTriageLane(n, flagged[strings.TrimSpace(n.ID)])
		if lane == "quick_confirm" {
			report.QuickConfirmCount++
		} else {
			report.ManualReviewCount++
		}
	}

	hasCycles := false
	for _, f := range report.Findings {
		if f.Code == FindingCycle {
			hasCycles = true
			break
		}
	}
	report.Valid = len(report.DuplicateIDs) == 0 && len(report.MissingParents) == 0 && !hasCycles
	return report
}

// DeriveBundleNodeTriageLane maps a bundle node's confidence and validator status
// into Dawha's advisory triage lane (never auto-accepting without review).
func DeriveBundleNodeTriageLane(node TreeBundleNode, hasFinding bool) string {
	if hasFinding {
		return "manual_review"
	}
	switch strings.ToLower(strings.TrimSpace(node.Confidence)) {
	case "high":
		return "quick_confirm"
	default:
		return "manual_review"
	}
}

// BundleNodeToSuggestionInput converts a TreeBundleNode into Dawha's immutable
// SuggestionInput contract, normalizing pixel (x, y) into [0, 1] Region bounds.
func BundleNodeToSuggestionInput(bundle TreeBundle, node TreeBundleNode) SuggestionInput {
	page := bundle.Source.PageNumber
	if page < 1 {
		page = 1
	}
	var reg Region
	if node.Region != nil {
		reg = *node.Region
	} else {
		w := float64(bundle.Source.ImageWidthPx)
		h := float64(bundle.Source.ImageHeightPx)
		if w <= 0 {
			w = 1708
		}
		if h <= 0 {
			h = 2592
		}
		nx := clampUnit(node.X / w)
		ny := clampUnit(node.Y / h)
		reg = Region{
			X:      clampUnit(nx - 0.02),
			Y:      clampUnit(ny - 0.01),
			Width:  0.04,
			Height: 0.02,
		}
	}

	conf := node.ConfidenceScore
	if conf <= 0 || conf > 1 {
		switch strings.ToLower(strings.TrimSpace(node.Confidence)) {
		case "high":
			conf = 0.95
		case "medium":
			conf = 0.72
		default:
			conf = 0.40
		}
	}

	method := strings.TrimSpace(bundle.Source.Extractor)
	if method == "" {
		method = "external_bundle"
	}
	model := strings.TrimSpace(bundle.Source.Model)
	if model == "" {
		model = TreeBundleVersion
	}

	return SuggestionInput{
		OccurrenceID:    "bundle:" + strings.TrimSpace(node.ID),
		PageNumber:      page,
		SuggestedTextAR: strings.TrimSpace(node.Name),
		Region:          reg,
		Confidence:      conf,
		ViewCount:       1,
		ReadingMethod:   method,
		ReadingModel:    model,
		Alternatives:    node.Alternatives,
	}
}

// RenderBundleVectorSVG builds a clean, infinitely scalable RTL SVG vector map
// for the Before/After Tree Corpus store.
func RenderBundleVectorSVG(bundle TreeBundle) string {
	w := bundle.Source.ImageWidthPx
	h := bundle.Source.ImageHeightPx
	if w <= 0 {
		w = 1708
	}
	if h <= 0 {
		h = 2592
	}
	byID := make(map[string]TreeBundleNode, len(bundle.Nodes))
	for _, n := range bundle.Nodes {
		byID[n.ID] = n
	}

	var b strings.Builder
	b.WriteString("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n")
	fmt.Fprintf(&b, "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 %d %d\" width=\"%d\" height=\"%d\" direction=\"rtl\">\n", w, h, w, h)
	b.WriteString("<rect width=\"100%\" height=\"100%\" fill=\"#f6f4ee\"/>\n")
	title := bundle.Source.TitleAR
	if strings.TrimSpace(title) == "" {
		title = "شجرة العائلة — خريطة متجهة"
	}
	fmt.Fprintf(&b, "<text x=\"%d\" y=\"70\" text-anchor=\"middle\" font-family=\"Arial, Tahoma, sans-serif\" font-size=\"34\" font-weight=\"bold\" fill=\"#1b4332\">%s</text>\n", w/2, html.EscapeString(title))

	for _, n := range bundle.Nodes {
		if n.ParentID == "" {
			continue
		}
		if p, ok := byID[n.ParentID]; ok {
			sw := "1.3"
			if n.NodeType == "trunk" {
				sw = "4"
			}
			fmt.Fprintf(&b, "<line x1=\"%.1f\" y1=\"%.1f\" x2=\"%.1f\" y2=\"%.1f\" stroke=\"#74a88e\" stroke-width=\"%s\" opacity=\"0.7\"/>\n", p.X, p.Y, n.X, n.Y, sw)
		}
	}

	for _, n := range bundle.Nodes {
		fill, r := "#1b4332", 8
		switch {
		case n.NodeType == "trunk":
			fill, r = "#6b4423", 18
		case strings.EqualFold(n.Confidence, "low"):
			fill, r = "#b91c1c", 10
		case strings.EqualFold(n.Confidence, "medium"):
			fill, r = "#b45309", 10
		case n.NodeType == "father":
			fill, r = "#1b4332", 12
		}
		fmt.Fprintf(&b, "<g data-id=\"%s\"><circle cx=\"%.1f\" cy=\"%.1f\" r=\"%d\" fill=\"%s\" stroke=\"#ffffff\" stroke-width=\"1.5\"/><text x=\"%.1f\" y=\"%.1f\" text-anchor=\"middle\" font-family=\"Arial, Tahoma, sans-serif\" font-size=\"9\" fill=\"#ffffff\">%s</text></g>\n",
			html.EscapeString(n.ID), n.X, n.Y, r, fill, n.X, n.Y+3, html.EscapeString(n.Name))
	}
	b.WriteString("</svg>\n")
	return b.String()
}

// WriteBundleToCorpusStore persists after/machine_bundle.v1.json and vector_tree.svg
// under ${storageDir}/tree-corpus/{chart_sha256}/ for Plan 040's data flywheel.
func WriteBundleToCorpusStore(storageDir string, bundle TreeBundle) (string, bool, error) {
	if strings.TrimSpace(storageDir) == "" {
		return "", false, nil
	}
	raw, err := json.MarshalIndent(bundle, "", "  ")
	if err != nil {
		return "", false, err
	}
	sha := strings.TrimSpace(bundle.Source.ChartSHA256)
	if sha == "" {
		sum := sha256.Sum256(raw)
		sha = hex.EncodeToString(sum[:])
	}
	afterDir := filepath.Join(storageDir, "tree-corpus", sha, "after")
	if err := os.MkdirAll(afterDir, 0o755); err != nil {
		return sha, false, err
	}
	if err := os.WriteFile(filepath.Join(afterDir, "machine_bundle.v1.json"), raw, 0o644); err != nil {
		return sha, false, err
	}
	svg := RenderBundleVectorSVG(bundle)
	if err := os.WriteFile(filepath.Join(afterDir, "vector_tree.svg"), []byte(svg), 0o644); err != nil {
		return sha, false, err
	}
	return sha, true, nil
}

// ImportTreeBundle validates a dawha-tree-bundle.v1 payload, stages every node
// as a pending source_tree_suggestion (preserving Dawha's human-review invariant),
// assigns advisory triage lanes, and archives the Before/After corpus record.
func (s *Service) ImportTreeBundle(ctx context.Context, sourceFileID, actorID string, bundle TreeBundle) (TreeBundleImportResult, error) {
	if s == nil || s.Pool == nil {
		return TreeBundleImportResult{}, ErrDatabaseUnavailable
	}
	if bundle.SchemaVersion != "" && bundle.SchemaVersion != TreeBundleVersion {
		return TreeBundleImportResult{}, ErrValidation
	}
	fileID, err := uuid.Parse(sourceFileID)
	if err != nil {
		return TreeBundleImportResult{}, ErrNotFound
	}
	allowed, err := s.canReview(ctx, fileID, actorID)
	if err != nil {
		return TreeBundleImportResult{}, err
	}
	if !allowed {
		return TreeBundleImportResult{}, ErrForbidden
	}

	validation := ValidateTreeBundle(bundle)
	if !validation.Valid {
		return TreeBundleImportResult{Validation: validation}, ErrValidation
	}

	var sourceID uuid.UUID
	if err := s.Pool.QueryRow(ctx, `SELECT source_id FROM source_files WHERE id = $1`, fileID).Scan(&sourceID); err != nil {
		return TreeBundleImportResult{}, ErrNotFound
	}

	suggestions := make([]SuggestionInput, 0, len(bundle.Nodes))
	flagged := make(map[string]bool, len(validation.Findings))
	for _, f := range validation.Findings {
		if f.NodeID != "" && f.Code != FindingHighImpactRoot {
			flagged[f.NodeID] = true
		}
	}
	for _, n := range bundle.Nodes {
		suggestions = append(suggestions, BundleNodeToSuggestionInput(bundle, n))
	}

	if err := s.CreateSuggestions(ctx, sourceID, fileID, nil, suggestions); err != nil {
		return TreeBundleImportResult{}, err
	}

	// Apply advisory triage_lane per node
	for _, n := range bundle.Nodes {
		lane := DeriveBundleNodeTriageLane(n, flagged[n.ID])
		occID := "bundle:" + strings.TrimSpace(n.ID)
		_, _ = s.Pool.Exec(ctx, `
			UPDATE source_tree_suggestions
			SET triage_lane = $3, updated_at = now()
			WHERE source_file_id = $1 AND occurrence_id = $2 AND status = 'suggested'
		`, fileID, occID, lane)
	}

	storageDir := os.Getenv("SOURCE_STORAGE_DIR")
	sha, svgWritten, _ := WriteBundleToCorpusStore(storageDir, bundle)

	return TreeBundleImportResult{
		ImportedNodes:     len(bundle.Nodes),
		QuickConfirmCount: validation.QuickConfirmCount,
		ManualReviewCount: validation.ManualReviewCount,
		CorpusSHA256:      sha,
		VectorSVGWritten:  svgWritten,
		Validation:        validation,
	}, nil
}

func clampUnit(v float64) float64 {
	if v < 0 {
		return 0
	}
	if v > 1 {
		return 1
	}
	return v
}
