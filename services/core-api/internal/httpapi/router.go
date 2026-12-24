package httpapi

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"strings"

	"github.com/SalehAlobaylan/dawha/services/core-api/internal/ai"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/auth"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/collaboration"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/contradiction"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/datahygiene"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/dictionary"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/entityresolution"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/evidence"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/geography"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/geospatialintelligence"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/health"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/identity"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/jobs"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/pairing"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/questions"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/regionreview"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/regionworkbench"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/research"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/researchagent"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/search"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/sourceprocessing"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/suggestions"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/temporalanalysis"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/trees"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/tribehints"
	"github.com/SalehAlobaylan/dawha/services/core-api/internal/tribepairings"
	"github.com/SalehAlobaylan/dawha/services/core-api/platform/ratelimit"
	"github.com/SalehAlobaylan/dawha/services/core-api/platform/storage"
	"github.com/SalehAlobaylan/dawha/services/core-api/platform/telemetry"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Dependencies struct {
	DB             *pgxpool.Pool
	Logger         *slog.Logger
	WebOrigin      string
	SecureCookies  bool
	Jobs           *jobs.Service
	AI             ai.Provider
	ChartVision    sourceprocessing.ChartVisionProvider
	ReaderSettings sourceprocessing.ReadingSettings
	ReaderStatus   sourceprocessing.ReadingStatusProvider
	// NameJudge is optional and default-off. It only ever sees a bounded
	// candidate set; it is not a reader and it writes nothing.
	NameJudge         sourceprocessing.NameJudge
	NameJudgeSettings sourceprocessing.NameJudgeSettings
	SourceStorage     storage.Store
	// RateLimits is the abuse-control configuration. The zero value is NOT the
	// default: NewRouter calls ratelimit.DefaultConfig when it is zero, so a
	// caller that forgets is protected, and a caller that wants them off says so
	// through ratelimit.Disabled.
	RateLimits ratelimit.Config
	// Metrics is the telemetry registry. Nil means no metrics, and no metrics is
	// the default everywhere in this repository: `make verify` and `make e2e` must
	// not be changed by the existence of this field.
	Metrics *telemetry.Metrics
	// DemoMode decides whether the static dashboard may be served. The zero value
	// is OFF, which is the production posture: a deployment that has not been told
	// to serve synthetic data is not served synthetic data.
	DemoMode bool
	// DevQuickSignIn enables the temporary, loopback-only account shortcut. It
	// is normally set only by the local npm development command.
	DevQuickSignIn bool
}

type normalizeNameRequest struct {
	Value string `json:"value"`
}

type normalizeNameResponse struct {
	Original          string `json:"original"`
	Normalized        string `json:"normalized"`
	Method            string `json:"method"`
	PreservesOriginal bool   `json:"preserves_original"`
}

func NewRouter(dependencies Dependencies) http.Handler {
	mux := http.NewServeMux()
	healthHandler := health.Handler{Pool: dependencies.DB}
	// The queue is resolved first because three of the services below hand work to
	// it rather than doing it themselves, and a service that accepts work needs a
	// queue at construction time rather than discovering at request time that
	// nobody has agreed to finish what it accepted.
	jobsService := dependencies.Jobs
	if jobsService == nil {
		jobsService = jobs.NewService(dependencies.DB)
	}
	authService := auth.NewService(dependencies.DB)
	authHandler := auth.Handler{Service: authService, SecureCookies: dependencies.SecureCookies}
	treeService := trees.NewService(dependencies.DB)
	treeHandler := treeHandler{Service: treeService, Auth: authService, Demo: dependencies.DemoMode}
	collaborationService := collaboration.NewService(dependencies.DB)
	collaborationHandler := collaborationHandler{Service: collaborationService, Auth: authService}
	evidenceService := evidence.NewService(dependencies.DB)
	evidenceHandler := evidenceHandler{Service: evidenceService, Auth: authService}
	questionService := questions.NewService(dependencies.DB)
	questionHandler := questionHandler{Service: questionService, Auth: authService}
	dictionaryService := dictionary.NewService(dependencies.DB)
	dictionaryHandler := dictionaryHandler{Service: dictionaryService, Auth: authService}
	entityResolutionService := entityresolution.NewService(dependencies.DB, dependencies.AI).WithQueue(jobsService)
	entityResolutionHandler := entityResolutionHandler{Service: entityResolutionService, Auth: authService}
	geographyService := geography.NewService(dependencies.DB)
	geographyHandler := geographyHandler{Service: geographyService, Auth: authService}
	dataHygieneService := datahygiene.NewService(dependencies.DB)
	dataHygieneHandler := dataHygieneHandler{Service: dataHygieneService, Auth: authService}
	pairingService := pairing.NewService(dependencies.DB)
	pairingHandler := pairingHandler{Service: pairingService, Auth: authService}
	regionReviewService := regionreview.NewService(dependencies.DB, dependencies.SourceStorage)
	regionReviewHandler := regionReviewHandler{Service: regionReviewService, Auth: authService}
	regionWorkbenchService := regionworkbench.NewService(dependencies.DB)
	regionWorkbenchHandler := regionWorkbenchHandler{Service: regionWorkbenchService, Auth: authService}
	tribeHintsService := tribehints.NewService(dependencies.DB)
	tribeHintsHandler := tribeHintsHandler{Service: tribeHintsService, Auth: authService}
	tribePairingsService := tribepairings.NewService(dependencies.DB)
	tribePairingsHandler := tribePairingsHandler{Service: tribePairingsService, Auth: authService}
	searchService := search.NewService(dependencies.DB, dependencies.AI)
	searchHandler := searchHandler{Service: searchService, Auth: authService}
	researchService := research.NewService(dependencies.DB, dependencies.AI).WithMetrics(dependencies.Metrics)
	researchHandler := researchHandler{Service: researchService, Auth: authService, Logger: dependencies.Logger}
	researchAgentService := researchagent.NewService(dependencies.DB).WithQueue(jobsService)
	researchAgentHandler := researchAgentHandler{Service: researchAgentService, Auth: authService}
	contradictionService := contradiction.NewService(dependencies.DB, jobsService)
	contradictionHandler := contradictionHandler{Service: contradictionService, Auth: authService}
	temporalAnalysisService := temporalanalysis.NewService(dependencies.DB)
	temporalAnalysisHandler := temporalAnalysisHandler{Service: temporalAnalysisService, Auth: authService}
	geospatialIntelligenceService := geospatialintelligence.NewService(dependencies.DB)
	geospatialIntelligenceHandler := geospatialIntelligenceHandler{Service: geospatialIntelligenceService, Auth: authService}
	jobsHandler := jobHandler{Service: jobsService, Auth: authService}
	sourceProcessingService := sourceprocessing.NewService(dependencies.DB, dependencies.SourceStorage, jobsService, dependencies.AI, sourceprocessing.NewPDFExtractor())
	sourceProcessingService.ChartVision = dependencies.ChartVision
	sourceProcessingService.LocalCropReader = sourceprocessing.NewLocalCropReader()
	sourceProcessingService.ReaderSettings = dependencies.ReaderSettings
	sourceProcessingService.ReaderStatus = dependencies.ReaderStatus
	sourceProcessingService.NameJudge = dependencies.NameJudge
	sourceProcessingService.NameJudgeMode = dependencies.NameJudgeSettings.Mode
	sourceProcessingService.NameJudgeSample = dependencies.NameJudgeSettings.Sample
	sourceProcessingService.NameJudgeImageEnabled = dependencies.NameJudgeSettings.ImageEnabled
	sourceProcessingHandler := sourceProcessingHandler{Service: sourceProcessingService, Auth: authService}
	suggestionService := suggestions.NewService(dependencies.DB)
	suggestionHandler := suggestionHandler{Service: suggestionService, Auth: authService}
	mux.HandleFunc("GET /healthz", healthHandler.Live)
	mux.HandleFunc("GET /readyz", healthHandler.Ready)
	// The dashboard is a static payload, and a static payload that looks like real
	// data is the failure this gate exists to stop. DEMO_MODE off means the route
	// answers a dependency error instead of a confident number; DEMO_MODE on means
	// the demo, labelled as demo in the header and in the body. See demo_mode.go.
	mux.HandleFunc("GET /api/v1/dashboard", dashboardHandler{demo: dependencies.DemoMode}.dashboard)
	mux.HandleFunc("GET /api/v1/trees", treeHandler.list)
	mux.HandleFunc("POST /api/v1/trees", treeHandler.create)
	mux.HandleFunc("GET /api/v1/trees/{treeID}", treeHandler.get)
	mux.HandleFunc("GET /api/v1/trees/{treeID}/versions", treeHandler.versions)
	mux.HandleFunc("GET /api/v1/trees/{treeID}/versions/{versionID}", treeHandler.version)
	mux.HandleFunc("POST /api/v1/trees/{treeID}/fork", treeHandler.fork)
	mux.HandleFunc("GET /api/v1/trees/{treeID}/diff", treeHandler.diff)
	mux.HandleFunc("GET /api/v1/trees/{treeID}/collaborators", collaborationHandler.listCollaborators)
	mux.HandleFunc("POST /api/v1/trees/{treeID}/invitations", collaborationHandler.createInvitation)
	mux.HandleFunc("PATCH /api/v1/trees/{treeID}/collaborators/{userID}", collaborationHandler.updateCollaborator)
	mux.HandleFunc("DELETE /api/v1/trees/{treeID}/collaborators/{userID}", collaborationHandler.removeCollaborator)
	mux.HandleFunc("DELETE /api/v1/trees/{treeID}/invitations/{invitationID}", collaborationHandler.revokeInvitation)
	mux.HandleFunc("GET /api/v1/trees/{treeID}/activity", collaborationHandler.listActivity)
	mux.HandleFunc("GET /api/v1/invitations", collaborationHandler.listInvitations)
	mux.HandleFunc("POST /api/v1/invitations/{token}/accept", collaborationHandler.acceptInvitation)
	mux.HandleFunc("POST /api/v1/trees/{treeID}/people", treeHandler.addPerson)
	mux.HandleFunc("POST /api/v1/trees/{treeID}/relationships", treeHandler.addRelationship)
	mux.HandleFunc("PATCH /api/v1/trees/{treeID}/relationships/{relationshipID}", treeHandler.updateRelationship)
	mux.HandleFunc("POST /api/v1/trees/{treeID}/publish", treeHandler.publish)
	mux.HandleFunc("POST /api/v1/entity-resolution/runs", entityResolutionHandler.run)
	mux.HandleFunc("GET /api/v1/entity-resolution/runs/{runID}", entityResolutionHandler.getRun)
	mux.HandleFunc("GET /api/v1/entity-resolution/candidates", entityResolutionHandler.listCandidates)
	mux.HandleFunc("GET /api/v1/entity-resolution/merges", entityResolutionHandler.listMerges)
	mux.HandleFunc("GET /api/v1/entity-resolution/candidates/{candidateID}", entityResolutionHandler.getCandidate)
	mux.HandleFunc("POST /api/v1/entity-resolution/candidates/{candidateID}/review", entityResolutionHandler.reviewCandidate)
	mux.HandleFunc("POST /api/v1/entity-resolution/candidates/{candidateID}/merge", entityResolutionHandler.mergeCandidate)
	mux.HandleFunc("POST /api/v1/entity-resolution/merges/{mergeID}/reverse", entityResolutionHandler.reverseMerge)
	mux.HandleFunc("POST /api/v1/contradictions/runs", contradictionHandler.start)
	mux.HandleFunc("GET /api/v1/contradictions/runs/{runID}", contradictionHandler.getRun)
	mux.HandleFunc("GET /api/v1/contradictions/findings", contradictionHandler.listFindings)
	mux.HandleFunc("GET /api/v1/contradictions/findings/{findingID}", contradictionHandler.getFinding)
	mux.HandleFunc("POST /api/v1/contradictions/findings/{findingID}/review", contradictionHandler.review)
	mux.HandleFunc("POST /api/v1/temporal-analysis/runs", temporalAnalysisHandler.start)
	mux.HandleFunc("GET /api/v1/temporal-analysis/runs/latest", temporalAnalysisHandler.getLatestRun)
	mux.HandleFunc("GET /api/v1/temporal-analysis/runs/{runID}", temporalAnalysisHandler.getRun)
	mux.HandleFunc("POST /api/v1/geospatial-intelligence/runs", geospatialIntelligenceHandler.start)
	mux.HandleFunc("GET /api/v1/geospatial-intelligence/runs/latest", geospatialIntelligenceHandler.getLatestRun)
	mux.HandleFunc("GET /api/v1/geospatial-intelligence/runs/{runID}", geospatialIntelligenceHandler.getRun)
	mux.HandleFunc("GET /api/v1/geospatial-intelligence/findings", geospatialIntelligenceHandler.listFindings)
	mux.HandleFunc("GET /api/v1/geospatial-intelligence/findings/{findingID}", geospatialIntelligenceHandler.getFinding)
	mux.HandleFunc("POST /api/v1/geospatial-intelligence/findings/{findingID}/review", geospatialIntelligenceHandler.review)
	mux.HandleFunc("GET /api/v1/temporal-analysis/findings", temporalAnalysisHandler.listFindings)
	mux.HandleFunc("GET /api/v1/temporal-analysis/findings/{findingID}", temporalAnalysisHandler.getFinding)
	mux.HandleFunc("POST /api/v1/temporal-analysis/findings/{findingID}/review", temporalAnalysisHandler.review)
	// The layer catalogue is a static response too, and it carries the same
	// `mode: "demo"` label the dashboard did, so it is behind the same setting. A
	// rule with one exception is a rule nobody can check.
	researchLayersHandler := func(w http.ResponseWriter, _ *http.Request) {
		if !dependencies.DemoMode {
			w.Header().Set("Cache-Control", "no-store")
			writeJSON(w, http.StatusServiceUnavailable, map[string]any{
				"error": "the layer catalogue is served only in demo mode; set DEMO_MODE=true to serve it",
				"code":  "layers_unavailable",
				"demo":  false,
			})
			return
		}
		w.Header().Set("X-Data-Source", "demo")
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, map[string]any{
			"mode": "demo",
			"demo": true,
			"layers": []map[string]string{
				{"id": string(research.SourceStatement), "label_ar": "عبارة المصدر", "role": "source_text"},
				{"id": string(research.ResearchClaim), "label_ar": "ادعاء الباحث", "role": "research_proposition"},
				{"id": string(research.TreeInterpretation), "label_ar": "تفسير الشجرة", "role": "published_interpretation"},
				{"id": string(research.PlatformFinding), "label_ar": "ملاحظة النظام", "role": "analytical_output"},
				{"id": string(research.OpenQuestion), "label_ar": "سؤال مفتوح", "role": "unresolved_research"},
			},
		})
	}
	mux.HandleFunc("GET /api/v1/research/layers", researchLayersHandler)
	mux.HandleFunc("POST /api/v1/source-characterization/runs", evidenceHandler.startSourceCharacterization)
	mux.HandleFunc("GET /api/v1/source-characterization/runs/latest", evidenceHandler.getLatestSourceCharacterization)
	mux.HandleFunc("GET /api/v1/source-characterization/runs/{runID}", evidenceHandler.getSourceCharacterizationRun)
	mux.HandleFunc("PATCH /api/v1/source-characterization/runs/{runID}/review", evidenceHandler.reviewSourceCharacterization)
	mux.HandleFunc("GET /api/v1/sources", evidenceHandler.listSources)
	mux.HandleFunc("GET /api/v1/sources/lineage-overview", evidenceHandler.getLineageOverview)
	mux.HandleFunc("GET /api/v1/source-processing/queue", sourceProcessingHandler.processingQueue)
	mux.HandleFunc("GET /api/v1/chart-library", sourceProcessingHandler.chartLibrary)
	mux.HandleFunc("POST /api/v1/sources", evidenceHandler.createSource)
	mux.HandleFunc("GET /api/v1/sources/{sourceID}", evidenceHandler.getSource)
	mux.HandleFunc("PATCH /api/v1/sources/{sourceID}", evidenceHandler.updateSource)
	mux.HandleFunc("DELETE /api/v1/sources/{sourceID}", evidenceHandler.deleteSource)
	mux.HandleFunc("POST /api/v1/sources/{sourceID}/archive", evidenceHandler.archiveSource)
	mux.HandleFunc("POST /api/v1/sources/{sourceID}/unarchive", evidenceHandler.unarchiveSource)
	mux.HandleFunc("GET /api/v1/sources/{sourceID}/usage", evidenceHandler.getSourceUsage)
	mux.HandleFunc("GET /api/v1/sources/{sourceID}/history", evidenceHandler.getSourceHistory)
	mux.HandleFunc("GET /api/v1/sources/{sourceID}/dependencies", evidenceHandler.listDependencies)
	mux.HandleFunc("POST /api/v1/sources/{sourceID}/dependencies", evidenceHandler.createDependency)
	mux.HandleFunc("POST /api/v1/sources/{sourceID}/dependencies/detect", evidenceHandler.detectDependencies)
	mux.HandleFunc("PATCH /api/v1/source-dependencies/{dependencyID}/review", evidenceHandler.reviewDependency)
	mux.HandleFunc("POST /api/v1/sources/{sourceID}/files", sourceProcessingHandler.uploadFile)
	// Minting a download link is an authorized action on its own, which is why
	// it is a separate route rather than a query parameter on the file view: the
	// list a reviewer sees must not hand out capabilities to everything in it.
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/download", sourceProcessingHandler.downloadFile)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/pages/{pageNumber}", sourceProcessingHandler.pageEvidence)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/pages/{pageNumber}/preview", sourceProcessingHandler.pagePreview)
	mux.HandleFunc("POST /api/v1/source-files/{fileID}/pages/{pageNumber}/review", sourceProcessingHandler.reviewPageEvidence)
	mux.HandleFunc("POST /api/v1/source-files/{fileID}/pages/{pageNumber}/reextract-reviewed", sourceProcessingHandler.reextractReviewedPage)
	mux.HandleFunc("POST /api/v1/source-files/{fileID}/reprocess", sourceProcessingHandler.reprocessFile)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/pages", sourceProcessingHandler.pageEvidenceIndex)
	mux.HandleFunc("POST /api/v1/source-files/{fileID}/tree-drafts", sourceProcessingHandler.createTreeDraft)
	mux.HandleFunc("POST /api/v1/source-files/{fileID}/chart-analysis", sourceProcessingHandler.startChartAnalysis)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/chart-analysis", sourceProcessingHandler.getChartAnalysis)
	mux.HandleFunc("POST /api/v1/source-chart-analysis-runs/{runID}/retry", sourceProcessingHandler.retryChartAnalysis)
	mux.HandleFunc("PUT /api/v1/source-chart-analysis-runs/{runID}/review", sourceProcessingHandler.saveChartAnalysisReview)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/book-assertions", sourceProcessingHandler.listBookAssertions)
	mux.HandleFunc("POST /api/v1/source-files/{fileID}/book-assertions", sourceProcessingHandler.createBookAssertion)
	mux.HandleFunc("GET /api/v1/source-tree-drafts/{draftID}", sourceProcessingHandler.getTreeDraft)
	mux.HandleFunc("PUT /api/v1/source-tree-drafts/{draftID}", sourceProcessingHandler.saveTreeDraft)
	mux.HandleFunc("POST /api/v1/source-tree-drafts/{draftID}/import-preview", sourceProcessingHandler.previewTreeDraftImport)
	mux.HandleFunc("POST /api/v1/source-tree-drafts/{draftID}/import", sourceProcessingHandler.importTreeDraft)
	mux.HandleFunc("POST /api/v1/source-tree-drafts/{draftID}/retract", sourceProcessingHandler.retractTreeDraft)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/suggestions", sourceProcessingHandler.listSourceSuggestions)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/suggestions/accuracy", sourceProcessingHandler.sourceSuggestionAccuracy)
	mux.HandleFunc("POST /api/v1/source-files/{fileID}/suggestions/read", sourceProcessingHandler.readSourceSuggestions)
	// Plan 039: Universal dawha-tree-bundle.v1 importer.
	mux.HandleFunc("POST /api/v1/source-files/{fileID}/import-tree-bundle", sourceProcessingHandler.importTreeBundle)
	// Plan 040: Dawha Family-Tree Import MCP server.
	treeImportMCP := newTreeImportMCPHandler(sourceProcessingService)
	mux.Handle("POST /api/mcp/tree-import", treeImportMCP)
	mux.HandleFunc("POST /api/v1/source-tree-suggestions/{suggestionID}/decision", sourceProcessingHandler.decideSourceSuggestion)
	mux.HandleFunc("GET /api/v1/source-tree-suggestions/{suggestionID}/crop", sourceProcessingHandler.sourceSuggestionCrop)
	mux.HandleFunc("POST /api/v1/source-tree-suggestions/{suggestionID}/candidates", sourceProcessingHandler.sourceSuggestionCandidates)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/review-queue", sourceProcessingHandler.listSourceSuggestions)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/review-summary", sourceProcessingHandler.nameReviewSummary)
	mux.HandleFunc("GET /api/v1/source-tree-suggestions/{suggestionID}/history", sourceProcessingHandler.sourceSuggestionHistory)
	mux.HandleFunc("POST /api/v1/source-tree-suggestions/{suggestionID}/reopen", sourceProcessingHandler.reopenSourceSuggestion)
	mux.HandleFunc("POST /api/v1/source-tree-suggestions/{suggestionID}/region-preview", sourceProcessingHandler.sourceSuggestionRegionPreview)
	mux.HandleFunc("POST /api/v1/source-tree-suggestions/{suggestionID}/region", sourceProcessingHandler.sourceSuggestionRegion)
	mux.HandleFunc("POST /api/v1/source-tree-suggestions/{suggestionID}/split", sourceProcessingHandler.splitSourceSuggestion)
	mux.HandleFunc("POST /api/v1/source-tree-suggestions/{suggestionID}/merge", sourceProcessingHandler.mergeSourceSuggestion)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/name-lexicon", sourceProcessingHandler.nameLexicon)
	mux.HandleFunc("POST /api/v1/source-tree-suggestions/{suggestionID}/review-context", sourceProcessingHandler.beginNameReview)
	mux.HandleFunc("POST /api/v1/source-tree-suggestions/{suggestionID}/review-context/seal", sourceProcessingHandler.sealNameReview)
	mux.HandleFunc("POST /api/v1/source-tree-suggestions/{suggestionID}/candidate-preparation", sourceProcessingHandler.prepareNameCandidates)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/name-evaluation-contract", sourceProcessingHandler.nameEvaluation)
	mux.HandleFunc("POST /api/v1/source-files/{fileID}/name-evaluation-registration", sourceProcessingHandler.nameEvaluation)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/name-evidence-status", sourceProcessingHandler.nameEvidenceStatus)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/name-reading-runs/latest", sourceProcessingHandler.latestNameReading)
	mux.HandleFunc("GET /api/v1/name-reading-runs/{runID}", sourceProcessingHandler.nameReadingRun)
	mux.HandleFunc("POST /api/v1/name-reading-runs/{runID}/{action}", func(w http.ResponseWriter, r *http.Request) {
		if r.PathValue("action") != "cancel" && r.PathValue("action") != "resume" {
			http.NotFound(w, r)
			return
		}
		sourceProcessingHandler.nameReadingRun(w, r)
	})
	mux.HandleFunc("GET /api/v1/source-tree-suggestions/{suggestionID}/local-reread/latest", sourceProcessingHandler.latestNameReading)
	mux.HandleFunc("POST /api/v1/source-tree-suggestions/{suggestionID}/local-reread", sourceProcessingHandler.localNameReread)
	mux.HandleFunc("GET /api/v1/source-tree-suggestions/{suggestionID}/local-readings", sourceProcessingHandler.localNameReadings)
	mux.HandleFunc("GET /api/v1/name-judge/config", sourceProcessingHandler.nameJudgeConfig)
	mux.HandleFunc("GET /api/v1/source-files/{fileID}/reading-capabilities", sourceProcessingHandler.readingCapabilities)
	mux.HandleFunc("POST /api/v1/source-tree-suggestions/{suggestionID}/judge", sourceProcessingHandler.judgeSourceSuggestion)
	mux.HandleFunc("PUT /api/v1/source-book-assertions/{assertionID}", sourceProcessingHandler.updateBookAssertion)
	mux.HandleFunc("POST /api/v1/source-book-assertions/{assertionID}/review", sourceProcessingHandler.reviewBookAssertion)
	mux.HandleFunc("GET /api/v1/sources/{sourceID}/processing", sourceProcessingHandler.getProcessing)
	mux.HandleFunc("PATCH /api/v1/source-candidates/{candidateID}/review", sourceProcessingHandler.reviewCandidate)
	mux.HandleFunc("POST /api/v1/sources/{sourceID}/passages", evidenceHandler.createPassage)
	mux.HandleFunc("POST /api/v1/sources/{sourceID}/statements", evidenceHandler.createStatement)
	mux.HandleFunc("GET /api/v1/claims", evidenceHandler.listClaims)
	mux.HandleFunc("POST /api/v1/claims", evidenceHandler.createClaim)
	mux.HandleFunc("GET /api/v1/claims/{claimID}", evidenceHandler.getClaim)
	mux.HandleFunc("POST /api/v1/claims/{claimID}/evidence", evidenceHandler.addEvidence)
	mux.HandleFunc("GET /api/v1/questions", questionHandler.listQuestions)
	mux.HandleFunc("POST /api/v1/questions", questionHandler.createQuestion)
	mux.HandleFunc("GET /api/v1/questions/{questionID}", questionHandler.getQuestion)
	mux.HandleFunc("PATCH /api/v1/questions/{questionID}", questionHandler.updateQuestion)
	mux.HandleFunc("POST /api/v1/questions/{questionID}/notes", questionHandler.addNote)
	mux.HandleFunc("POST /api/v1/questions/{questionID}/claims", questionHandler.linkClaim)
	mux.HandleFunc("POST /api/v1/questions/{questionID}/sources", questionHandler.linkSource)
	mux.HandleFunc("POST /api/v1/questions/{questionID}/disputes", questionHandler.linkDispute)
	mux.HandleFunc("POST /api/v1/questions/{questionID}/entities", questionHandler.linkEntity)
	mux.HandleFunc("POST /api/v1/questions/{questionID}/findings", questionHandler.linkFinding)
	mux.HandleFunc("GET /api/v1/disputes", questionHandler.listDisputes)
	mux.HandleFunc("POST /api/v1/disputes", questionHandler.createDispute)
	mux.HandleFunc("GET /api/v1/disputes/{disputeID}", questionHandler.getDispute)
	mux.HandleFunc("GET /api/v1/claims/{claimID}/challenge", questionHandler.claimChallenge)
	mux.HandleFunc("PATCH /api/v1/disputes/{disputeID}", questionHandler.updateDispute)
	mux.HandleFunc("POST /api/v1/disputes/{disputeID}/claims", questionHandler.linkDisputeClaim)
	// The dossier's طعن (plan 031-D): a reader opens a dispute thread against
	// one readable claim and the claim's own row flips to `disputed` in the
	// same transaction; the adjudication is the moderator's close, with the
	// outcome the challenged claims land in spelled.
	mux.HandleFunc("POST /api/v1/claims/{claimID}/challenge", questionHandler.challengeClaim)
	mux.HandleFunc("POST /api/v1/disputes/{disputeID}/adjudicate", questionHandler.adjudicateChallenge)
	// The record-hints lane (plan 031-C): the ingest lanes' tribe mentions as
	// suggestion cards in a bounded queue. A hint never auto-applies; an
	// accepted hint is a named reviewer's receipt (a documented claim with its
	// passage evidence), and a dismissal hides the card for the dismissive
	// reviewer only.
	mux.HandleFunc("POST /api/v1/admin/tribe-hints/run", tribeHintsHandler.runMatch)
	mux.HandleFunc("GET /api/v1/admin/tribe-hints", tribeHintsHandler.listHints)
	mux.HandleFunc("GET /api/v1/admin/tribe-hints/tribes/{tribeID}/sources/{sourceID}", tribeHintsHandler.hintDetail)
	mux.HandleFunc("POST /api/v1/admin/tribe-hints/tribes/{tribeID}/sources/{sourceID}/decide", tribeHintsHandler.decideHint)
	// المِسلك (plan 031-E): tribe-duplicate candidates, the measured pair
	// proposals, and the reviewer's three effects — link-alias, canonical
	// pointer, reject — with NO statement writing a tribes row; the undo is
	// data, not surgery (plan 005's deferral stands).
	mux.HandleFunc("GET /api/v1/admin/tribe-pairings", tribePairingsHandler.listCandidates)
	mux.HandleFunc("POST /api/v1/admin/tribe-pairings/{candidateID}/decide", tribePairingsHandler.decideCandidate)
	mux.HandleFunc("GET /api/v1/admin/tribe-pairings/{candidateID}/history", tribePairingsHandler.history)
	mux.HandleFunc("GET /api/v1/dictionary", dictionaryHandler.index)
	mux.HandleFunc("GET /api/v1/dictionary/{kind}/{id}", dictionaryHandler.detail)
	mux.HandleFunc("GET /api/v1/map", geographyHandler.mapFeatures)
	mux.HandleFunc("GET /api/v1/map/places/{placeID}", geographyHandler.placeMap)
	mux.HandleFunc("GET /api/v1/search", searchHandler.search)
	mux.HandleFunc("GET /api/v1/research/questions/{questionID}/workspace", researchHandler.workspace)
	mux.HandleFunc("GET /api/v1/research/questions/{questionID}/runs", researchHandler.listRuns)
	mux.HandleFunc("GET /api/v1/research/runs/{runID}", researchHandler.getRun)
	mux.HandleFunc("POST /api/v1/research/query", researchHandler.query)
	// The reference check (plan 034-C): paste text, read the corpus's own
	// lexicon matches with their tallies — bounded, read-only, honest about
	// the spans that matched nothing (the plan's own «غير معروف لنا» class).
	mux.HandleFunc("POST /api/v1/research/reference-check", researchHandler.referenceCheck)
	mux.HandleFunc("POST /api/v1/research/graph/relationship-impact", researchHandler.relationshipImpact)
	mux.HandleFunc("POST /api/v1/research/graph/branch-structure-comparison", researchHandler.branchStructureComparison)
	mux.HandleFunc("POST /api/v1/research/graph/ancestor-frontier", researchHandler.ancestorFrontier)
	mux.HandleFunc("POST /api/v1/research/graph/source-dependency-neighborhood", researchHandler.sourceDependencyNeighborhood)
	mux.HandleFunc("POST /api/v1/research/graph/source-dependency-communities", researchHandler.sourceDependencyCommunities)
	mux.HandleFunc("POST /api/v1/research-agent/runs", researchAgentHandler.start)
	mux.HandleFunc("GET /api/v1/research-agent/runs/latest", researchAgentHandler.getLatestRun)
	mux.HandleFunc("GET /api/v1/research-agent/runs/{runID}", researchAgentHandler.getRun)
	mux.HandleFunc("POST /api/v1/research-agent/runs/{runID}/question-candidates", researchAgentHandler.generateQuestionCandidates)
	mux.HandleFunc("GET /api/v1/research-agent/runs/{runID}/question-candidates", researchAgentHandler.listQuestionCandidates)
	mux.HandleFunc("PATCH /api/v1/research-question-candidates/{candidateID}", researchAgentHandler.reviewQuestionCandidate)
	mux.HandleFunc("GET /api/v1/jobs", jobsHandler.list)
	mux.HandleFunc("POST /api/v1/jobs", jobsHandler.enqueue)
	mux.HandleFunc("POST /api/v1/jobs/claim", jobsHandler.claim)
	mux.HandleFunc("POST /api/v1/jobs/recover-stale", jobsHandler.recover)
	mux.HandleFunc("POST /api/v1/jobs/{jobID}/complete", jobsHandler.complete)
	mux.HandleFunc("POST /api/v1/jobs/{jobID}/fail", jobsHandler.fail)
	mux.HandleFunc("POST /api/v1/suggestions", suggestionHandler.submit)
	mux.HandleFunc("GET /api/v1/trees/{treeID}/suggestions", suggestionHandler.list)
	mux.HandleFunc("PATCH /api/v1/suggestions/{suggestionID}", suggestionHandler.review)
	identityService := identity.NewService(dependencies.DB)
	identityHandler := identityHandler{Service: identityService, Auth: authService}
	mux.HandleFunc("GET /api/v1/people", identityHandler.listPeople)
	mux.HandleFunc("POST /api/v1/people", identityHandler.createPerson)
	mux.HandleFunc("GET /api/v1/people/{personID}", identityHandler.getPerson)
	mux.HandleFunc("PATCH /api/v1/people/{personID}", identityHandler.updatePerson)
	mux.HandleFunc("DELETE /api/v1/people/{personID}", identityHandler.deletePerson)
	mux.HandleFunc("GET /api/v1/people/{personID}/aliases", identityHandler.listAliases)
	mux.HandleFunc("POST /api/v1/people/{personID}/aliases", identityHandler.createAlias)
	mux.HandleFunc("PATCH /api/v1/person-aliases/{aliasID}", identityHandler.updateAlias)
	mux.HandleFunc("DELETE /api/v1/person-aliases/{aliasID}", identityHandler.deleteAlias)
	mux.HandleFunc("GET /api/v1/families", identityHandler.listFamilies)
	mux.HandleFunc("POST /api/v1/families", identityHandler.createFamily)
	mux.HandleFunc("GET /api/v1/families/{familyID}", identityHandler.getFamily)
	mux.HandleFunc("PATCH /api/v1/families/{familyID}", identityHandler.updateFamily)
	mux.HandleFunc("DELETE /api/v1/families/{familyID}", identityHandler.deleteFamily)
	mux.HandleFunc("GET /api/v1/tribes", identityHandler.listTribes)
	mux.HandleFunc("POST /api/v1/tribes", identityHandler.createTribe)
	mux.HandleFunc("GET /api/v1/tribes/{tribeID}", identityHandler.getTribe)
	mux.HandleFunc("PATCH /api/v1/tribes/{tribeID}", identityHandler.updateTribe)
	mux.HandleFunc("DELETE /api/v1/tribes/{tribeID}", identityHandler.deleteTribe)
	mux.HandleFunc("GET /api/v1/branches", identityHandler.listBranches)
	mux.HandleFunc("POST /api/v1/branches", identityHandler.createBranch)
	mux.HandleFunc("GET /api/v1/branches/{branchID}", identityHandler.getBranch)
	mux.HandleFunc("PATCH /api/v1/branches/{branchID}", identityHandler.updateBranch)
	mux.HandleFunc("DELETE /api/v1/branches/{branchID}", identityHandler.deleteBranch)
	mux.HandleFunc("GET /api/v1/places", identityHandler.listPlaces)
	mux.HandleFunc("POST /api/v1/places", identityHandler.createPlace)
	mux.HandleFunc("GET /api/v1/places/{placeID}", identityHandler.getPlace)
	// The dossier is read through the same policy the marker layer answers: the
	// route is a place read, and the readable-place rule is in the service.
	mux.HandleFunc("GET /api/v1/places/{placeID}/evidence", geographyHandler.placeEvidence)
	// The tribal dossier's receipt folio (plan 031-A): the place-evidence
	// contract over the tribe's associations and claims — accepted-only by
	// default, the moderation lane one include away, bounded either way.
	mux.HandleFunc("GET /api/v1/tribes/{tribeID}/evidence", geographyHandler.tribeEvidence)
	// The tribe's مسالِك (plan 033-A): the person lane's own shape over the
	// broadened subjects, the same walls (source + place + the tribe's own).
	mux.HandleFunc("GET /api/v1/tribes/{tribeID}/movement", geographyHandler.tribeMovement)
	// The corridors' read (plan 033-B): one subject's recorded routes — the
	// ordered stops' own geometry, bounded, visibility-scoped.
	mux.HandleFunc("GET /api/v1/subjects/{subjectType}/{subjectID}/corridors", geographyHandler.subjectCorridors)
	// The atlas's plate register (plan 032-A): every plate source with its
	// validated transform, or the honest disabled caption per plate.
	mux.HandleFunc("GET /api/v1/plates", geographyHandler.plateRegister)
	// The relation flow arcs (plan 032-E): recorded entity_relationships over
	// the selected era, both endpoints resolved through the claims lane.
	mux.HandleFunc("GET /api/v1/atlas/relations", geographyHandler.atlasRelations)
	mux.HandleFunc("GET /api/v1/atlas/occurrences", geographyHandler.sourceOccurrences)
	mux.HandleFunc("GET /api/v1/atlas/source-relationship", geographyHandler.atlasSourceRelationship)
	mux.HandleFunc("GET /api/v1/atlas/occurrences/{occurrenceID}", geographyHandler.sourceOccurrences)
	// The warped plate layer (plan 032-B): XYZ tiles warped per-pixel through
	// the stored conic — never a four-corner guess (030-D rejected affine for
	// the plate's own bowing parallels). The segment shape `/{z}/{x}/{y}.png`
	// is the XYZ contract's own; ServeMux wildcards cannot end a segment
	// (`{tileY}.png` refuses to register), so the route owns the subtree and
	// the handler parses the remainder strictly.
	mux.HandleFunc("GET /api/v1/plates/{plateKey}/tiles/", regionReviewHandler.plateTile)
	// The comparison point-crop (plan 032-C): the plate's own pixels around
	// one map point, the stored inverse's own read.
	mux.HandleFunc("GET /api/v1/plates/{plateKey}/crop", regionReviewHandler.platePointCrop)
	// The subject layer's read: one person's documented مسالِك, policy-scoped
	// exactly like the map layers they overlay.
	mux.HandleFunc("GET /api/v1/persons/{personID}/movement", geographyHandler.personMovement)
	mux.HandleFunc("PATCH /api/v1/places/{placeID}", identityHandler.updatePlace)
	mux.HandleFunc("DELETE /api/v1/places/{placeID}", identityHandler.deletePlace)
	// The license dashboard sits beside the places it audits: its licenseless
	// rows are the same external imports that landed on the map.
	mux.HandleFunc("GET /api/v1/admin/data-hygiene", dataHygieneHandler.report)
	// The pairing lane: proposals are moderator-readable, decisions are
	// moderator-only, and the crosswalk is a plain policy read (see service).
	mux.HandleFunc("GET /api/v1/admin/place-pairings", pairingHandler.listCandidates)
	mux.HandleFunc("POST /api/v1/admin/place-pairings/{candidateID}/decide", pairingHandler.decideCandidate)
	mux.HandleFunc("POST /api/v1/admin/place-pairings/{candidateID}/reopen", pairingHandler.reopenCandidate)
	mux.HandleFunc("GET /api/v1/admin/place-pairings/{candidateID}/history", pairingHandler.history)
	mux.HandleFunc("GET /api/v1/places/{placeID}/external-ids", pairingHandler.externalIDs)
	// The region-review lane (plan 030-E): the plate-label proposals the
	// build-plate-region-candidates lane wrote, the crops they are read
	// against, and the decisions that answer them. Proposals are
	// moderator-readable only — none of this renders to readers, and no
	// decision here promotes a proposal into a fact (that is a later
	// review surface, per the 0066 contract).
	mux.HandleFunc("POST /api/v1/admin/region-candidates/{candidateID}/promote", regionReviewHandler.promoteCandidate)
	mux.HandleFunc("POST /api/v1/admin/region-candidates/{candidateID}/boundary", regionReviewHandler.reviewBoundary)
	mux.HandleFunc("POST /api/v1/admin/atlas/occurrences/{occurrenceID}/identity", regionReviewHandler.reviewOccurrenceIdentity)
	mux.HandleFunc("POST /api/v1/admin/atlas/occurrences/{occurrenceID}/claim-receipt", regionReviewHandler.attachAtlasClaimReceipt)
	mux.HandleFunc("POST /api/v1/admin/atlas/sources/{sourceID}/proposals", regionReviewHandler.importAtlasStage)
	mux.HandleFunc("GET /api/v1/admin/atlas/proposals", regionReviewHandler.atlasProposals)
	mux.HandleFunc("POST /api/v1/admin/atlas/proposals/{proposalID}/decision", regionReviewHandler.decideAtlasProposal)
	mux.HandleFunc("GET /api/v1/admin/plate-captions/{captionID}/revisions", regionReviewHandler.captionHistory)
	mux.HandleFunc("POST /api/v1/admin/plate-captions/{captionID}/revisions", regionReviewHandler.proposeCaption)
	mux.HandleFunc("POST /api/v1/admin/plate-captions/{captionID}/revisions/{revisionID}/publish", regionReviewHandler.publishCaption)
	mux.HandleFunc("GET /api/v1/admin/region-candidates", regionReviewHandler.listCandidates)
	mux.HandleFunc("GET /api/v1/admin/region-candidates/{candidateID}", regionReviewHandler.getCandidate)
	mux.HandleFunc("GET /api/v1/admin/region-candidates/{candidateID}/crop", regionReviewHandler.candidateCrop)
	mux.HandleFunc("GET /api/v1/admin/region-candidates/{candidateID}/history", regionReviewHandler.history)
	mux.HandleFunc("POST /api/v1/admin/region-candidates/{candidateID}/decide", regionReviewHandler.decideCandidate)
	// The tile lane (plan 030-F): bounded squares of a plate, claimed by one
	// reviewer at a time, retired by two independent passes or returned to
	// the queue with the difference named.
	mux.HandleFunc("GET /api/v1/admin/region-workbench/tiles", regionWorkbenchHandler.listTiles)
	mux.HandleFunc("GET /api/v1/admin/region-workbench/tiles/{taskID}", regionWorkbenchHandler.getTile)
	mux.HandleFunc("GET /api/v1/admin/region-workbench/tiles/{taskID}/history", regionWorkbenchHandler.tileHistory)
	mux.HandleFunc("POST /api/v1/admin/region-workbench/tiles/{taskID}/claim", regionWorkbenchHandler.claimTile)
	mux.HandleFunc("POST /api/v1/admin/region-workbench/tiles/{taskID}/release", regionWorkbenchHandler.releaseTile)
	mux.HandleFunc("POST /api/v1/admin/region-workbench/tiles/{taskID}/submit", regionWorkbenchHandler.submitTile)
	mux.HandleFunc("GET /api/v1/admin/region-workbench/summary", regionWorkbenchHandler.summary)
	mux.HandleFunc("GET /api/v1/admin/region-candidates/name-suggestions", regionReviewHandler.nameSuggestions)
	mux.HandleFunc("GET /api/v1/entity-relationships", identityHandler.listRelationships)
	mux.HandleFunc("POST /api/v1/entity-relationships", identityHandler.createRelationship)
	mux.HandleFunc("GET /api/v1/entity-relationships/{relationshipID}", identityHandler.getRelationship)
	mux.HandleFunc("PATCH /api/v1/entity-relationships/{relationshipID}", identityHandler.updateRelationship)
	mux.HandleFunc("DELETE /api/v1/entity-relationships/{relationshipID}", identityHandler.deleteRelationship)
	mux.HandleFunc("POST /api/v1/normalize-name", normalizeName)
	mux.HandleFunc("POST /api/v1/auth/register", authHandler.Register)
	mux.HandleFunc("POST /api/v1/auth/login", authHandler.Login)
	if dependencies.DevQuickSignIn {
		mux.HandleFunc("GET /api/v1/auth/dev/status", authHandler.DevQuickSignInStatus)
		mux.HandleFunc("POST /api/v1/auth/dev/quick-sign-in", authHandler.DevQuickSignIn)
	}
	mux.HandleFunc("GET /api/v1/auth/me", authHandler.Me)
	mux.HandleFunc("POST /api/v1/auth/logout", authHandler.Logout)

	// The local adapter's object route, outside /api/v1 and outside CORS: a
	// signed link is fetched by the browser as a plain navigation or a plain GET,
	// carries no credentials, and needs no origin. Its whole authority is the
	// signature in its own query string.
	if local, ok := storage.LocalStoreFor(dependencies.SourceStorage); ok && local.Signer() != nil {
		mux.HandleFunc("GET "+storage.ObjectPath+"{key...}", sourceProcessingHandler.serveSignedObject)
	}

	// The order is deliberate and is the order the properties have:
	//
	//   CORS       decides whether this origin may read the response at all, and
	//              it answers preflights without touching the limiter, so a
	//              browser's preflight is not charged to the caller's budget.
	//   rate limit counts the request, and a throttled one never reaches a
	//              handler, so a flood costs a map insert rather than a database
	//              query. Inside CORS, so a 429 still carries the CORS headers the
	//              browser needs to read the error at all.
	//   request id gives every log line the limiter writes - and any handler that
	//              runs - the same id. It is outermost so that a request rejected
	//              by CORS or by a rate limit still has one, which is the case
	//              somebody debugging a throttled request needs most, and it is
	//              what puts the id in the context every handler, AI call and job
	//              enqueue downstream reads it from.
	rateLimits := dependencies.RateLimits
	if len(rateLimits.PerMinute) == 0 {
		rateLimits = ratelimit.DefaultConfig()
	}
	limiter, err := ratelimit.New(rateLimits)
	if err != nil {
		// A router that cannot be built is a process that should not be serving:
		// returning a handler that ignores the error would be a limiter that
		// admits everything with a log line somebody reads once.
		panic("httpapi: the rate limit configuration is invalid: " + err.Error())
	}
	// metrics is nil in every existing caller, and a nil registry records nothing
	// and exports nothing, so this is the same code path whether or not anybody
	// enabled telemetry.
	var metrics *telemetry.Metrics = dependencies.Metrics
	return telemetry.Middleware(metrics, ratelimit.Middleware(limiter, withCORS(mux, dependencies.WebOrigin)))
}

func normalizeName(w http.ResponseWriter, r *http.Request) {
	var request normalizeNameRequest
	decoder := json.NewDecoder(io.LimitReader(r.Body, 1<<20))
	if err := decoder.Decode(&request); err != nil || strings.TrimSpace(request.Value) == "" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "value is required"})
		return
	}

	writeJSON(w, http.StatusOK, normalizeNameResponse{
		Original:          request.Value,
		Normalized:        identity.NormalizeArabicName(request.Value),
		Method:            "deterministic_arabic_normalization",
		PreservesOriginal: true,
	})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func withCORS(next http.Handler, allowedOrigin string) http.Handler {
	if allowedOrigin == "" {
		allowedOrigin = "http://localhost:5173"
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin == "" {
			w.Header().Set("Access-Control-Allow-Origin", "*")
		} else if origin == allowedOrigin {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Add("Vary", "Origin")
		}
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		// PUT is required: the source routes below save a tree draft, a chart-analysis
		// review and a book assertion with it, and a browser preflight that does not
		// advertise PUT is rejected before the request is ever sent.
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
