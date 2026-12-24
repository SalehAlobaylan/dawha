export type EpistemicTone = "source" | "claim" | "interpretation" | "finding" | "question" | "disputed";

export interface Metric {
  label: string;
  value: string;
  detail: string;
  tone: EpistemicTone;
}

export interface Activity {
  id: string;
  title: string;
  description: string;
  kind: "question" | "claim" | "finding";
  status: string;
  sourceCount: number;
  updatedAt: string;
}

export interface Question {
  id: string;
  title: string;
  status: string;
  priority: string;
  claimCount: number;
  updatedAt: string;
}

export interface TreePreview {
  title: string;
  version: string;
  state: string;
  people: number;
  relationships: number;
  unresolved: number;
}

export interface Layer {
  label: string;
  description: string;
  tone: EpistemicTone;
}

export interface DashboardData {
  // mode is the label, not a detail. "demo" means every number below is
  // synthetic and the shell says so on screen; "api" means the API said it was
  // real. Nothing else in the app is allowed to decide which of the two it is
  // showing.
  mode: "demo" | "api";
  demo: boolean;
  workspaceName: string;
  metrics: Metric[];
  activity: Activity[];
  openQuestions: Question[];
  treePreview: TreePreview;
  layerLegend: Layer[];
}

export interface TreeNode {
  id: string;
  personId: string;
  name: string;
  role: string;
  years: string;
  x: number;
  y: number;
  tone: EpistemicTone;
  sourceCount: number;
  note: string;
}

export interface SourceRecord {
  id: string;
  title: string;
  type: string;
  locator: string;
  excerpt: string;
  status: "مفهرس" | "قيد المراجعة" | "مصدر أولي";
  date: string;
  dependent?: boolean;
}

export interface SourceMetadata {
  id: string;
  titleAr: string;
  authorAr?: string;
  sourceType: string;
  publicationDateFrom?: string;
  publicationDateTo?: string;
  editionAr?: string;
  citationAr?: string;
  locationAr?: string;
  dependencyStatus: "unknown" | "independent" | "derived" | "likely_dependent";
  visibility: "public" | "private";
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  passageCount: number;
  statementCount: number;
  license?: string;
  licenseNote?: string;
  archivedAt?: string;
  fileCount?: number;
  pendingCandidateCount?: number;
  claimCount?: number;
  reuseClusterCount?: number;
  latestProcessingStatus?: "queued" | "running" | "failed" | "succeeded" | "none";
  hasAtlasPlate?: boolean;
  atlasPlateKey?: string;
  chartFileId?: string;
}

export interface SourceListSummary {
  total: number;
  privateCount: number;
  processingActiveCount: number;
  failedCount: number;
  pendingCandidatesCount: number;
  missingLicenseCount: number;
  derivedCount: number;
  archivedCount: number;
}

export interface SourceListResult {
  items: SourceMetadata[];
  summary?: SourceListSummary;
}

export interface UpdateSourceInput {
  title_ar?: string;
  author_ar?: string;
  source_type?: string;
  publication_date_from?: string;
  publication_date_to?: string;
  edition_ar?: string;
  citation_ar?: string;
  location_ar?: string;
  dependency_status?: "unknown" | "independent" | "derived" | "likely_dependent";
  visibility?: "public" | "private";
  license?: string;
  license_note?: string;
}

export interface DeleteBlockingCounts {
  claims: number;
  spatialEvidence: number;
  questions: number;
  treeDrafts: number;
  atlasOccurrences: number;
  dependencies: number;
}

export interface SourceUsageView {
  sourceId: string;
  claims: Array<{ id: string; predicate: string; status: string; notesAr?: string; subjectType: string; relation: string }>;
  questions: Array<{ id: string; titleAr: string; status: string }>;
  chartDrafts: Array<{ id: string; fileId: string; titleAr: string; state: string; treeId?: string }>;
  spatialEvidenceCount: number;
  atlasOccurrenceCount: number;
  atlasPlateKey?: string;
}

export interface SourceHistoryItem {
  id: string;
  actorId?: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeValue?: unknown;
  afterValue?: unknown;
  createdAt: string;
}

export interface LineageOverviewView {
  dependencies: Array<{
    id: string;
    sourceId: string;
    sourceTitleAr: string;
    dependsOnSourceId: string;
    dependsOnSourceTitle: string;
    dependencyType: string;
    status: string;
    confidence: number;
    evidenceAr?: string;
    updatedAt: string;
  }>;
  reuseClusters: Array<{
    id: string;
    memberCount: number;
    sourceCount: number;
    sourceIds: string[];
    sourceTitlesAr: string[];
    samplePassageAr?: string;
  }>;
}

export interface ProcessingQueueItem {
  fileId: string;
  sourceId: string;
  sourceTitleAr: string;
  sourceType: string;
  originalFilenameAr: string;
  mimeType: string;
  byteSize: number;
  fileStatus: "queued" | "running" | "succeeded" | "failed";
  processingError?: string;
  runId?: string;
  runKind?: string;
  runStatus?: string;
  pageCount: number;
  passageCount: number;
  candidateCount: number;
  nameReadingRunId?: string;
  nameReadingStatus?: string;
  nameReadingStage?: string;
  detectedNames: number;
  namedCount: number;
  updatedAt: string;
}

export interface SourcePassage {
  id: string;
  sourceId: string;
  sourceFileId?: string;
  sequenceNumber: number;
  pageNumber?: number;
  locatorAr?: string;
  startOffset?: number;
  endOffset?: number;
  textAr: string;
  createdAt: string;
}

export interface SourceStatement {
  id: string;
  sourceId: string;
  sourceFileId?: string;
  sourcePassageId?: string;
  statementTextAr: string;
  locatorAr?: string;
  extractionMethod: "manual" | "ocr" | "ai" | "imported";
  reviewStatus: "unreviewed" | "accepted" | "rejected" | "needs_review";
  createdBy: string;
  createdAt: string;
}

export type SourceDependencyType = "cites" | "derived_from" | "likely_paraphrase" | "shared_origin" | "unknown";
export type SourceDependencyStatus = "needs_review" | "confirmed" | "rejected";

export interface SourceDependency {
  id: string;
  sourceId: string;
  sourceTitleAr: string;
  dependsOnSourceId?: string;
  dependsOnSourceTitleAr?: string;
  dependencyType: SourceDependencyType;
  evidenceAr?: string;
  status: SourceDependencyStatus;
  algorithmVersion?: string;
  signalData: Record<string, unknown>;
  createdAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNoteAr?: string;
}

export interface SourceDependencySummary {
  total: number;
  needsReview: number;
  confirmed: number;
  rejected: number;
  independentSourceCount: number;
}

export interface SourceDependencyGraph {
  sourceId: string;
  items: SourceDependency[];
  summary: SourceDependencySummary;
  detectedCount: number;
  scannedPassageCount: number;
  truncated: boolean;
}

export interface CreateSourceDependencyInput {
  depends_on_source_id: string;
  dependency_type: SourceDependencyType;
  evidence_ar?: string;
}

export interface ReviewSourceDependencyInput {
  decision: "confirmed" | "rejected";
  note_ar?: string;
}

export interface SourceDetail {
  source: SourceMetadata;
  passages: SourcePassage[];
  statements: SourceStatement[];
  dependencies: SourceDependency[];
  dependencySummary: SourceDependencySummary;
}

export type SourceCharacterizationAttributeState = "observed" | "unknown" | "needs_review";
export type SourceCharacterizationReviewStatus = "needs_review" | "confirmed" | "dismissed";
export type SourceCharacterizationReportStatus = "succeeded" | "insufficient_evidence" | "failed";
export type SourceCharacterizationDecision = "confirm" | "dismiss" | "reopen";

export interface SourceCharacterizationInput {
  source_id: string;
  question_id?: string;
  claim_id?: string;
  place_id?: string;
}

export interface SourceCharacterizationScope {
  sourceId: string;
  questionId?: string;
  claimId?: string;
  placeId?: string;
}

export interface SourceCharacterizationSource {
  id: string;
  titleAr: string;
  authorAr?: string;
  sourceType: string;
  publicationDateFrom?: string;
  publicationDateTo?: string;
  editionAr?: string;
  citationAr?: string;
  locationAr?: string;
  dependencyStatus: string;
  visibility: string;
  passageCount: number;
  statementCount: number;
  acceptedStatementCount: number;
}

export interface SourceCharacterizationAttribute {
  key: string;
  labelAr: string;
  value: string;
  state: SourceCharacterizationAttributeState;
  rationaleAr: string;
  evidenceIds: string[];
}

export interface SourceCharacterizationCorroborator {
  sourceId: string;
  sourceTitleAr: string;
  claimIds: string[];
  evidenceCount: number;
}

export interface SourceCharacterizationCorroboration {
  independentSourceCount: number;
  sources: SourceCharacterizationCorroborator[];
}

export interface SourceCharacterizationReport {
  source: SourceCharacterizationSource;
  attributes: SourceCharacterizationAttribute[];
  corroboration: SourceCharacterizationCorroboration;
  limitations: string[];
  generatedAt: string;
}

export interface SourceCharacterizationEvidence {
  id: string;
  attributeKey: string;
  relation: string;
  sourcePassageId?: string;
  sourceStatementId?: string;
  claimId?: string;
  placeId?: string;
  sourceDependencyId?: string;
  relatedSourceId?: string;
  excerptAr: string;
  position: number;
  metadata: Record<string, unknown>;
}

export interface SourceCharacterizationReview {
  id: string;
  reviewerId: string;
  decision: SourceCharacterizationDecision;
  noteAr?: string;
  createdAt: string;
}

export interface SourceCharacterizationRun {
  id: string;
  sourceId: string;
  requestedBy: string;
  questionId?: string;
  status: "running" | "succeeded" | "failed";
  reportStatus: SourceCharacterizationReportStatus;
  reviewStatus: SourceCharacterizationReviewStatus;
  executionMode: string;
  algorithmVersion: string;
  qualificationPolicyVersion: string;
  modelVersion?: string;
  inputFingerprint: string;
  scope: SourceCharacterizationScope;
  report: SourceCharacterizationReport;
  findingCount: number;
  error?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
  evidence: SourceCharacterizationEvidence[];
  reviews: SourceCharacterizationReview[];
}

export interface ReviewSourceCharacterizationInput {
  decision: SourceCharacterizationDecision;
  note_ar?: string;
}

export interface SourceFile {
  id: string;
  sourceId: string;
  originalFilenameAr: string;
  mimeType: string;
  byteSize: number;
  checksumSha256: string;
  processingStatus: "queued" | "running" | "succeeded" | "failed";
  processingError?: string;
  processedAt?: string;
  createdAt: string;
}

export interface ChartLibraryItem {
  sourceId: string;
  titleAr: string;
  visibility: "public" | "private";
  canReview: boolean;
  updatedAt: string;
  fileId?: string;
  filename?: string;
  mimeType?: string;
  processingStatus?: SourceFile["processingStatus"];
  totalNames: number;
  pendingNames: number;
  deferredNames: number;
  reviewedNames: number;
  readingStatus?: NameReadingRun["status"];
  draftId?: string;
  draftState?: SourceTreeDraft["state"];
  treeId?: string;
}

export interface SourceProcessingRun {
  id: string;
  sourceId: string;
  sourceFileId: string;
  jobId?: string;
  status: "queued" | "running" | "succeeded" | "failed";
  stage: string;
  runKind: "document" | "reviewed_page";
  pipelineConfig: Record<string, unknown>;
  triggeredBy?: string;
  pageReviewRevisionId?: string;
  pageCount: number;
  passageCount: number;
  candidateCount: number;
  modelVersion?: string;
  error?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CandidateReview {
  id: string;
  reviewerId: string;
  decision: "accepted" | "rejected";
  noteAr?: string;
  createdAt: string;
}

export interface SourceCandidate {
  id: string;
  sourceId: string;
  sourceFileId: string;
  sourcePassageId: string;
  processingRunId?: string;
  sourceStatementId?: string;
  candidateType: "entity" | "claim";
  rawTextAr: string;
  normalizedTextAr: string;
  subjectTextAr?: string;
  predicateAr?: string;
  objectTextAr?: string;
  proposedEntityType?: string;
  proposedEntityId?: string;
  proposedEntityNameAr?: string;
  proposedMatchScore?: number;
  proposedMatchMatchedOn?: string;
  subjectEntityType?: string;
  subjectEntityId?: string;
  objectEntityType?: string;
  objectEntityId?: string;
  confidence: number;
  rationaleAr: string;
  pageNumber?: number;
  passageTextAr: string;
  locatorAr?: string;
  modelVersion?: string;
  status: "unreviewed" | "accepted" | "rejected" | "needs_review" | "superseded";
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNoteAr?: string;
  acceptedRecordType?: string;
  acceptedRecordId?: string;
  createdAt: string;
  updatedAt: string;
  reviews: CandidateReview[];
}

export interface SourcePageReading {
  method: string;
  model: string;
  text: string;
  confidence?: number;
  selected: boolean;
}

export interface SourcePageRegion {
  method: string;
  kind: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  confidence?: number;
}

export interface SourcePageEvidence {
  pageEvidenceId: string;
  sourceFileId: string;
  pageNumber: number;
  width: number;
  height: number;
  status: "readable" | "unreadable";
  selectedMethod: string;
  text: string;
  readings: SourcePageReading[];
  regions: SourcePageRegion[];
  currentReview?: SourcePageReviewRevision;
  reviewCount: number;
  createdAt: string;
}

export type BookAssertionPredicate = "parent_of" | "spouse_of" | "sibling_of" | "descendant_of" | "reported_relationship" | "mention_only";
export type BookAssertionState = "draft" | "reviewed" | "rejected";

export interface BookAssertionInput {
  pageEvidenceId: string;
  pageReviewRevisionId: string;
  expectedReviewRevision: number;
  quoteStartCodepoint: number;
  quoteEndCodepoint: number;
  quoteTextAr: string;
  subjectMentionAr: string;
  predicate: BookAssertionPredicate;
  objectMentionAr: string;
  printedPageLabel?: string;
  attributionAr?: string;
  polarity: "affirmed" | "negated";
  certainty: "asserted" | "reported" | "uncertain";
  noteAr?: string;
}

export interface BookAssertion extends Omit<BookAssertionInput, "expectedReviewRevision"> {
  id: string;
  sourceId: string;
  sourceFileId: string;
  state: BookAssertionState;
  revision: number;
  sourceStatementId?: string;
  offsetUnit: "unicode_codepoints_half_open";
  createdAt: string;
  updatedAt: string;
}

export interface ReviewBookAssertionInput {
  expectedRevision: number;
  decision: "reviewed" | "rejected";
  noteAr?: string;
}

export interface SourceTreeDraftPoint {
  x: number;
  y: number;
}

export type SourcePageBox = Omit<SourcePageRegion, "method">;

export interface SourceTreeDraftNode {
  id: string;
  nameAr: string;
  pageEvidenceId: string;
  region: SourcePageBox;
  included: boolean;
  reviewed: boolean;
  status: "proposed" | "reviewed" | "rejected";
  noteAr?: string;
}

export interface SourceTreeDraftEdge {
  id: string;
  subjectNodeId: string;
  objectNodeId: string;
  predicate: "parent_of" | "spouse_of" | "sibling_of" | "descendant_of" | "unknown";
  pageEvidenceId: string;
  path: SourceTreeDraftPoint[];
  status: "proposed" | "reviewed" | "rejected";
  secondReviewRequired: boolean;
  reviewerCount: number;
  reviewedByMe: boolean;
  noteAr?: string;
}

export interface SourceTreeDraftPage {
  pageNumber: number;
  pageEvidenceId: string;
  width: number;
  height: number;
  lineCandidates: SourcePageBox[];
  lineCandidatesTruncated: boolean;
}

export interface SourceTreeDraft {
  id: string;
  sourceId: string;
  sourceFileId: string;
  processingRunId?: string;
  titleAr: string;
  state: "draft" | "imported" | "retracted";
  revision: number;
  treeId?: string;
  treeVersionId?: string;
  nodes: SourceTreeDraftNode[];
  edges: SourceTreeDraftEdge[];
  pages: SourceTreeDraftPage[];
  warnings: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SaveSourceTreeDraftInput {
  expectedRevision: number;
  titleAr: string;
  nodes: SourceTreeDraftNode[];
  edges: SourceTreeDraftEdge[];
}

export interface SourceTreeDraftCollision {
  draftNodeId: string;
  draftNameAr: string;
  existingPersonId: string;
  existingNameAr: string;
  matchClass: string;
  score: number;
  basis: string;
}

export interface SourceTreeDraftImportPreview {
  draftId: string;
  expectedRevision: number;
  sourceFileChecksum: string;
  newPeople: number;
  linkedExisting: number;
  collisions: SourceTreeDraftCollision[];
  relations: number;
  stagedRelations: number;
  statements: number;
  aliases: number;
  candidates: number;
  excludedNodes: number;
  warnings: string[];
}

export interface SourceTreeDraftImportInput {
  expectedRevision: number;
  acknowledgePreview: boolean;
  sourceFileChecksum: string;
  expectedNewPeople: number;
  expectedLinkedPeople: number;
  expectedCollisions: number;
  expectedRelations: number;
  expectedStatements: number;
  expectedAliases: number;
}

export interface SourceTreeDraftImportResult {
  draftId: string;
  treeId: string;
  treeVersionId: string;
  importedPeople: number;
  linkedExistingPeople: number;
  importedRelations: number;
  stagedRelations: number;
  statements: number;
  aliases: number;
  candidates: number;
  resolutionRunId?: string;
  collisions: SourceTreeDraftCollision[];
  warnings: string[];
}

export interface SourceTreeDraftRetractionResult {
  draftId: string;
  treeId: string;
  supersedingVersionId: string;
  excludedNodes: number;
  excludedRelations: number;
  retractedStatements: number;
  retractedRelationships: number;
  retractedAliases: number;
  preservedGraphRows: number;
}

export type ChartRunStatus = "queued" | "running" | "succeeded" | "partial" | "failed";
export type ChartQualityStatus = "unqualified" | "manual_required" | "qualified_for_assisted_review";
export type ChartNameReviewStatus = "needs_review" | "verified" | "rejected" | "unreadable";

export type ChartPointPair = [number, number];

export interface ChartBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ChartBranchRegion {
  id: string;
  pageNumber: number;
  polygon: ChartPointPair[];
  label?: string;
  reviewerEdited: boolean;
  reviewStatus: "needs_review" | "confirmed" | "rejected";
}

export interface ChartNameOccurrence {
  id: string;
  sourceOccurrenceIds?: string[];
  sourceTileIds?: string[];
  pageNumber: number;
  region: ChartBox;
  branchId?: string;
  legibility: "clear" | "uncertain" | "unreadable";
  readingStatus: "readable" | "partial" | "unreadable";
  textAr: string;
  alternatives: string[];
  uncertainSpans: string[];
  reviewStatus: ChartNameReviewStatus;
  reviewerNoteAr?: string;
}

export interface ChartConnectorHypothesis {
  id: string;
  pageNumber: number;
  points: ChartPointPair[];
  kind: "line" | "curve" | "junction" | "crossing" | "uncertain";
  status: "needs_review" | "reviewed" | "uncertain";
  startNameId?: string;
  endNameId?: string;
}

export interface ChartTileView {
  id: string;
  pageNumber: number;
  bounds: { x: number; y: number; width: number; height: number };
  status: "pending" | "running" | "succeeded" | "failed";
  incomplete: boolean;
  errorCode?: string;
  subdivisionReason?: string;
}

export interface ChartQualityReport {
  status: ChartQualityStatus;
  reasons: string[];
  tileCount: number;
  processedTileCount: number;
  failedTileCount: number;
  incompleteTileCount: number;
  failedUnitCount: number;
  pendingUnitCount: number;
  nameOccurrenceCount: number;
  unreadableNameCount: number;
  unreviewedNameCount: number;
  unreviewedBranchCount: number;
  unresolvedConnectorCount: number;
  providerCallCount: number;
  inputImageBytes: number;
  precisionTarget: number;
  recallTarget: number;
  benchmarkQualified: boolean;
  maxLocateOutputTokens: number;
  maxReadOutputTokens: number;
  maxOutputTokensPerRun: number;
}

export interface ChartAnalysisReviewPayload {
  expectedRevision: number;
  branches: ChartBranchRegion[];
  names: ChartNameOccurrence[];
  connectors: ChartConnectorHypothesis[];
  reviewedTileIds: string[];
  residualRegionsReviewed: boolean;
  coverageConfirmed: boolean;
}

export interface ChartAnalysisView {
  id: string;
  sourceId: string;
  sourceFileId: string;
  status: ChartRunStatus;
  qualityStatus: ChartQualityStatus;
  modelVersion: string;
  pipelineConfig: Record<string, unknown>;
  pageCount: number;
  pageWidth: number;
  pageHeight: number;
  pageWidthPoints: number;
  pageHeightPoints: number;
  reviewRevision: number;
  tiles: ChartTileView[];
  branches: ChartBranchRegion[];
  names: ChartNameOccurrence[];
  connectors: ChartConnectorHypothesis[];
  residualRegions: ChartBox[];
  review?: ChartAnalysisReviewPayload;
  quality: ChartQualityReport;
  errorCode?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SourcePageReviewRevision {
  id: string;
  sourcePageEvidenceId: string;
  revisionNumber: number;
  status: "transcribed" | "partial" | "unreadable";
  textAr: string;
  noteAr?: string;
  reviewerId: string;
  createdAt: string;
}

export interface SourcePageReviewInput {
  expected_page_evidence_id: string;
  expected_revision: number;
  status: "transcribed" | "partial" | "unreadable";
  text_ar: string;
  note_ar?: string;
}

export interface ReextractReviewedPageInput {
  expectedPageEvidenceId: string;
  pageReviewRevisionId: string;
  expectedRevision: number;
}

export interface SourcePageEvidenceSummary {
  pageNumber: number;
  width: number;
  height: number;
  status: "readable" | "unreadable";
  selectedMethod: string;
  reviewCount: number;
  createdAt: string;
}

export interface SourcePageEvidenceIndex {
  sourceFileId: string;
  pages: SourcePageEvidenceSummary[];
}

export interface SourceFileDownload {
  url: string;
  filename: string;
  contentType: string;
  expiresInSeconds: number;
}

export interface SourceProcessing {
  sourceId: string;
  files: SourceFile[];
  runs: SourceProcessingRun[];
  candidates: SourceCandidate[];
}

export interface ClaimEvidence {
  id: string;
  relation: "supports" | "contextualizes" | "contradicts" | "refutes";
  evidenceNoteAr?: string;
  sourceId?: string;
  sourceStatementId?: string;
  sourcePassageId?: string;
  sourceTitleAr?: string;
  dependencyStatus?: string;
  statementTextAr?: string;
  passageTextAr?: string;
}

export interface ResearchClaim {
  id: string;
  subjectType: string;
  subjectId: string;
  predicate: string;
  objectType: string;
  objectId: string;
  timeFrom?: string;
  timeTo?: string;
  placeId?: string;
  status: string;
  notesAr?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  evidence: ClaimEvidence[];
}

export type ResearchLayer = "source_statement" | "research_claim" | "tree_interpretation" | "platform_finding" | "open_question";

export interface ResearchScore {
  lexical?: number;
  vector?: number;
  combined?: number;
  rerank?: number;
}

export interface ResearchCitation {
  layer: ResearchLayer;
  type: string;
  id: string;
  sourceId?: string;
  passageId?: string;
  statementId?: string;
  claimId?: string;
  findingId?: string;
  questionId?: string;
  title: string;
  excerpt: string;
  locatorAr?: string;
  pageNumber?: number;
  reviewStatus?: string;
  status?: string;
  rank: number;
  score: ResearchScore;
}

export interface ResearchConflict {
  type: string;
  leftId: string;
  rightId: string;
  status: string;
  explanation: string;
  sourceIds?: string[];
}

export interface ResearchLayeredEvidence {
  sourceStatements: ResearchCitation[];
  researchClaims: ResearchCitation[];
  treeInterpretations: ResearchCitation[];
  platformFindings: ResearchCitation[];
  openQuestions: ResearchCitation[];
}

export type GraphOperation = "common_ancestor_path" | "evidence_connection" | "branch_claims" | "source_entities" | "geographic_path" | "shortest_relationship_path" | "connected_component" | "relationship_impact" | "branch_structure_comparison" | "ancestor_frontier" | "source_dependency_neighborhood" | "source_dependency_communities";

export interface GraphTreeScope {
  treeId?: string;
  treeVersionId?: string;
  versionNumber?: number;
  versionState?: string;
}

export interface GraphNode {
  id: string;
  type: string;
  label?: string;
  personId?: string;
  treeNodeId?: string;
  depth?: number;
  position: number;
}

export interface GraphEdge {
  id: string;
  type: string;
  fromNodeId: string;
  toNodeId: string;
  pathFromNodeId?: string;
  pathToNodeId?: string;
  predicate?: string;
  status?: string;
  certainty?: string;
  sourceId?: string;
  claimId?: string;
  statementId?: string;
  passageId?: string;
  treeRelationshipId?: string;
  migrationEventId?: string;
  fromPlaceId?: string;
  toPlaceId?: string;
  position: number;
}

export interface GraphEvidenceRef {
  id: string;
  type: string;
  layer?: string;
  relation?: string;
  sourceId?: string;
  claimId?: string;
  statementId?: string;
  passageId?: string;
  reviewStatus?: string;
  status?: string;
  certainty?: string;
  title?: string;
  excerpt?: string;
  locatorAr?: string;
  pageNumber?: number;
}

export interface GraphPath {
  id: string;
  operation: GraphOperation;
  nodes: GraphNode[];
  edges: GraphEdge[];
  evidenceRefs: GraphEvidenceRef[];
  status: string;
  explanation: string;
  depth: number;
  truncated: boolean;
  evidenceBacked: boolean;
  structuralOnly: boolean;
  treeScope: GraphTreeScope;
  algorithmVersion: string;
}

export interface GraphStats {
  operation?: GraphOperation;
  pathCount: number;
  nodeCount: number;
  edgeCount: number;
  evidenceCount: number;
  truncated: boolean;
  pathsTruncated: boolean;
  edgesTruncated: boolean;
  maxDepth: number;
  algorithmVersion?: string;
}

export interface GraphRelationshipImpactInput {
  tree_id: string;
  tree_version_id: string;
  relationship_id: string;
  max_depth?: number;
}

export interface GraphRelationshipImpactLimits {
  maxDepth: number;
  maxNodes: number;
  maxEdges: number;
}

export interface GraphRelationshipImpactResult {
  runId: string;
  createdAt: string;
  operation: GraphOperation;
  rootRelationshipId: string;
  pathId: string;
  treeScope: GraphTreeScope;
  boundedDownstreamNodeCount: number;
  truncated: boolean;
  truncationReasons: string[];
  limits: GraphRelationshipImpactLimits;
  structuralOnly: boolean;
  algorithmVersion: string;
  status: string;
  explanation: string;
  depth: number;
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphBranchStructureComparisonInput {
  from_tree_id: string;
  from_tree_version_id: string;
  from_root_node_id: string;
  to_tree_id: string;
  to_tree_version_id: string;
  to_root_node_id: string;
  max_depth?: number;
}

export interface GraphBranchStructureComparisonLimits {
  maxDepth: number;
  maxNodesPerSide: number;
  maxEdgesPerSide: number;
}

export interface GraphBranchStructureDepthCount {
  depth: number;
  count: number;
}

export interface GraphBranchStructureChildCount {
  childCount: number;
  nodeCount: number;
}

export interface GraphBranchStructureStatusCount {
  status: string;
  count: number;
}

export interface GraphBranchStructureSide {
  pathId: string;
  treeScope: GraphTreeScope;
  rootNodeId: string;
  nodeCount: number;
  edgeCount: number;
  maxDepth: number;
  leafCount: number;
  nodesByDepth: GraphBranchStructureDepthCount[];
  childCountHistogram: GraphBranchStructureChildCount[];
  edgeStatusCounts: GraphBranchStructureStatusCount[];
  truncated: boolean;
  truncationReasons: string[];
  cycleDetected: boolean;
}

export interface GraphBranchStructureDelta {
  nodeCount: number;
  edgeCount: number;
  maxDepth: number;
  leafCount: number;
}

export interface GraphBranchStructureTruncation {
  from: boolean;
  to: boolean;
}

export interface GraphBranchStructureComparisonResult {
  runId: string;
  createdAt: string;
  operation: GraphOperation;
  algorithmVersion: string;
  structuralOnly: boolean;
  inputFingerprint: string;
  from: GraphBranchStructureSide;
  to: GraphBranchStructureSide;
  delta: GraphBranchStructureDelta;
  limits: GraphBranchStructureComparisonLimits;
  truncated: GraphBranchStructureTruncation;
  truncationReasons: string[];
  status: string;
  explanation: string;
}

export interface GraphAncestorFrontierInput {
  tree_id: string;
  tree_version_id: string;
  root_node_id: string;
  max_depth?: number;
}

export interface GraphAncestorFrontierLimits {
  maxDepth: number;
  maxNodes: number;
  maxEdges: number;
}

export interface GraphAncestorDepthCount {
  depth: number;
  count: number;
}

export interface GraphAncestorStatusCount {
  status: string;
  count: number;
}

export interface GraphAncestorFrontierSummary {
  treeScope: GraphTreeScope;
  rootNodeId: string;
  pathId: string;
  inputFingerprint: string;
  boundedAncestorCount: number;
  boundedEdgeCount: number;
  maxDepthReached: number;
  nodesByDepth: GraphAncestorDepthCount[];
  edgeStatusCounts: GraphAncestorStatusCount[];
  truncated: boolean;
  truncationReasons: string[];
  cycleDetected: boolean;
  status: string;
}

export interface GraphAncestorFrontierResult {
  runId: string;
  createdAt: string;
  operation: GraphOperation;
  algorithmVersion: string;
  structuralOnly: boolean;
  limits: GraphAncestorFrontierLimits;
  summary: GraphAncestorFrontierSummary;
  path: GraphPath;
}

export interface GraphSourceDependencyNeighborhoodInput {
  source_id: string;
  max_depth?: number;
}

export interface GraphSourceDependencyNeighborhoodLimits {
  maxDepth: number;
  maxNodes: number;
  maxEdges: number;
}

export interface GraphSourceDependencyDepthCount {
  depth: number;
  count: number;
}

export interface GraphSourceDependencyStatusCount {
  status: string;
  count: number;
}

export interface GraphSourceDependencyNeighborhoodSummary {
  rootSourceId: string;
  pathId: string;
  inputFingerprint: string;
  edgeSetFingerprint: string;
  boundedUpstreamSourceCount: number;
  boundedEdgeCount: number;
  maxDepthReached: number;
  nodesByDepth: GraphSourceDependencyDepthCount[];
  edgeStatusCounts: GraphSourceDependencyStatusCount[];
  truncated: boolean;
  truncationReasons: string[];
  cycleDetected: boolean;
  status: string;
}

export interface GraphSourceDependencyNeighborhoodResult {
  runId: string;
  createdAt: string;
  operation: GraphOperation;
  algorithmVersion: string;
  structuralOnly: boolean;
  limits: GraphSourceDependencyNeighborhoodLimits;
  summary: GraphSourceDependencyNeighborhoodSummary;
  path: GraphPath;
}

export interface GraphSourceDependencyCommunitiesInput {
  source_id: string;
  max_depth?: number;
  min_community_size?: number;
}

export interface GraphSourceDependencyCommunitiesLimits {
  maxDepth: number;
  maxNodes: number;
  maxEdges: number;
  minCommunitySize: number;
}

export interface GraphSourceDependencyCommunity {
  communityId: string;
  sourceIds: string[];
  size: number;
  internalEdgeCount: number;
  externalEdgeCount: number;
  edgeStatusCounts: GraphSourceDependencyStatusCount[];
}

export interface GraphSourceDependencyCommunitiesSummary {
  rootSourceId: string;
  pathId: string;
  inputFingerprint: string;
  edgeSetFingerprint: string;
  partitionFingerprint: string;
  partitionCount: number;
  reportedCommunityCount: number;
  subthresholdCommunityCount: number;
  largestCommunitySize: number;
  maxDepthReached: number;
  limits: GraphSourceDependencyCommunitiesLimits;
  communities: GraphSourceDependencyCommunity[];
  truncated: boolean;
  truncationReasons: string[];
  cycleDetected: boolean;
  status: string;
}

export interface GraphSourceDependencyCommunitiesResult {
  runId: string;
  createdAt: string;
  operation: GraphOperation;
  algorithmVersion: string;
  structuralOnly: boolean;
  limits: GraphSourceDependencyCommunitiesLimits;
  summary: GraphSourceDependencyCommunitiesSummary;
  path: GraphPath;
}

export interface ResearchRetrievalStats {
  lexicalCandidates: number;
  vectorCandidates: number;
  fusedCandidates: number;
  rerankedCandidates: number;
  evidenceCount: number;
}

export type ResearchRoute = "ignore" | "cheap" | "deep";

export interface ResearchRouting {
  route: ResearchRoute;
  queryType: string;
  reasonCode: string;
  model: string;
  fallback: boolean;
  operationalScore: number;
  sourceBearing: boolean;
  potentialContradiction: boolean;
  continueInvestigation: boolean;
  synthesisAttempted: boolean;
}

export interface ResearchQueryResult {
  runId: string;
  query: string;
  normalizedQuery: string;
  queryType: string;
  answer: string;
  insufficientEvidence: boolean;
  modelVersion?: string;
  routing?: ResearchRouting;
  createdAt: string;
  citations: ResearchCitation[];
  layers: ResearchLayeredEvidence;
  conflicts: ResearchConflict[];
  retrieval: ResearchRetrievalStats;
  graphPaths: GraphPath[];
  graphStats: GraphStats;
}

export interface ResearchQueryInput {
  question: string;
  question_id?: string;
  entity_type?: "person" | "family" | "branch";
  entity_id?: string;
  tree_id?: string;
  tree_version_id?: string;
  source_id?: string;
  person_id?: string;
  place_id?: string;
  from_year?: number;
  to_year?: number;
  graph_operation?: GraphOperation;
  graph_start_type?: "person" | "family" | "branch" | "source" | "place";
  graph_start_id?: string;
  graph_end_type?: "person" | "family" | "branch" | "source" | "place";
  graph_end_id?: string;
  graph_max_depth?: number;
}

export interface ResearchWorkspaceInput {
  questionId: string;
  entityType?: "person" | "family" | "branch";
  entityId?: string;
  treeId?: string;
  treeVersionId?: string;
}

export interface ResearchWorkspaceContext {
  questionId: string;
  questionTitleAr: string;
  questionDetailAr?: string;
  questionStatus: string;
  questionPriority: string;
  entityType?: string;
  entityId?: string;
  entityNameAr?: string;
  entityAliasesAr?: string[];
  treeId?: string;
  treeVersionId?: string;
}

export interface ResearchWorkspacePermissions {
  canRunResearch: boolean;
  canRunTemporalAnalysis: boolean;
  canRunGeospatialAnalysis: boolean;
  canRunResearchAgent: boolean;
  canReviewResearchQuestionCandidate: boolean;
  canCreateClaim: boolean;
  canDisputeClaim: boolean;
  canLinkEvidence: boolean;
  canCreateQuestion: boolean;
  canManageSelectedQuestion: boolean;
  canAttachFinding: boolean;
  canReviewFinding: boolean;
  canReviewTemporalFinding: boolean;
  canReviewGeospatialFinding: boolean;
  canAddNote: boolean;
  canReviewIdentityCandidate: boolean;
  canMergeIdentity: boolean;
}

export interface WorkspaceEvidence {
  id: string;
  kind: "evidence" | "counter_evidence";
  relation: string;
  sourceId?: string;
  sourceTitleAr?: string;
  statementId?: string;
  statementTextAr?: string;
  passageId?: string;
  passageTextAr?: string;
  locatorAr?: string;
  pageNumber?: number;
  reviewStatus?: string;
  dependencyStatus?: string;
}

export interface WorkspaceClaim {
  id: string;
  subjectType: string;
  subjectId: string;
  predicate: string;
  objectType: string;
  objectId: string;
  timeFrom?: string;
  timeTo?: string;
  placeId?: string;
  status: string;
  notesAr?: string;
  createdAt: string;
  updatedAt: string;
  evidence: WorkspaceEvidence[];
}

export interface WorkspaceSource {
  id: string;
  titleAr: string;
  authorAr?: string;
  sourceType: string;
  dependencyStatus: string;
  visibility: string;
  citationAr?: string;
  locationAr?: string;
  passageCount: number;
  statementCount: number;
}

export interface WorkspaceTreeNode {
  id: string;
  personId: string;
  displayNameAr: string;
  sortOrder: number;
}

export interface WorkspaceTreeRelationship {
  id: string;
  subjectPersonId: string;
  objectPersonId: string;
  predicate: string;
  status: string;
  sourceId?: string;
  sourceTitleAr?: string;
}

export interface WorkspaceTreeContext {
  treeId: string;
  treeNameAr: string;
  visibility: string;
  treeVersionId: string;
  versionNumber: number;
  state: string;
  targetPresent: boolean;
  nodes: WorkspaceTreeNode[];
  relationships: WorkspaceTreeRelationship[];
}

export interface WorkspaceTimelineEvent {
  id: string;
  kind: "birth" | "death" | "claim" | "presence" | "migration";
  labelAr: string;
  dateFrom?: string;
  dateTo?: string;
  approximate: boolean;
  layer: ResearchLayer;
  status: string;
  placeId?: string;
  claimId?: string;
  sourceIds?: string[];
}

export interface WorkspaceQuestion {
  id: string;
  titleAr: string;
  descriptionAr?: string;
  status: string;
  priority: string;
  createdAt: string;
  updatedAt: string;
  claimCount: number;
  sourceCount: number;
}

export interface WorkspaceDispute {
  id: string;
  titleAr: string;
  descriptionAr?: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  claimCount: number;
}

export interface WorkspaceNote {
  id: string;
  noteAr: string;
  createdBy: string;
  createdAt: string;
}

export interface WorkspaceFinding {
  id: string;
  findingType: string;
  titleAr: string;
  explanationAr: string;
  status: string;
  severity: string;
  signals: Record<string, unknown>;
  claimIds: string[];
  entityIds: string[];
  evidence: WorkspaceEvidence[];
  traceability: "evidence" | "signals_only";
  algorithmVersion?: string;
}

export interface WorkspaceIdentityCandidate {
  id: string;
  runId: string;
  entityType: string;
  leftEntityId: string;
  rightEntityId: string;
  leftNameAr: string;
  rightNameAr: string;
  matchClass: string;
  score: number;
  status: string;
  createdAt: string;
}

export interface ResearchRunSummary {
  id: string;
  questionId?: string;
  query: string;
  status: string;
  insufficientEvidence: boolean;
  citationCount: number;
  graphPathCount: number;
  graphOperation?: GraphOperation;
  graphMaxDepth?: number;
  graphTruncated: boolean;
  answerAr?: string;
  modelVersion?: string;
  route?: string;
  synthesisAttempted: boolean;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ResearchRunContext {
  scopeType: string;
  scopeId: string;
  role: string;
}

export interface ResearchRunDetail extends ResearchRunSummary {
  contexts: ResearchRunContext[];
  graphPaths: GraphPath[];
  comparison?: GraphBranchStructureComparisonResult;
  ancestorFrontier?: GraphAncestorFrontierSummary;
  sourceDependencyNeighborhood?: GraphSourceDependencyNeighborhoodSummary;
  sourceDependencyCommunities?: GraphSourceDependencyCommunitiesSummary;
}

export interface ResearchWorkspaceSnapshot {
  context: ResearchWorkspaceContext;
  permissions: ResearchWorkspacePermissions;
  claims: WorkspaceClaim[];
  sources: WorkspaceSource[];
  treeContexts: WorkspaceTreeContext[];
  mapFeatures: MapFeature[];
  timeline: WorkspaceTimelineEvent[];
  questions: WorkspaceQuestion[];
  disputes: WorkspaceDispute[];
  notes: WorkspaceNote[];
  findings: WorkspaceFinding[];
  identityCandidates: WorkspaceIdentityCandidate[];
  history: ResearchRunSummary[];
}

export type EntityResolutionEntityType = "person" | "family" | "all";
export type EntityResolutionMatchClass = "likely_different" | "possible_match" | "strong_candidate";
export type EntityResolutionReviewStatus = "pending" | "approved" | "rejected" | "deferred" | "reopened" | "merged";

export interface EntityResolutionRun {
  id: string;
  requestedBy: string;
  entityType: EntityResolutionEntityType;
  // A run is queued work: "queued" means accepted and not finished, which is the
  // state a client polls until it becomes one of the two terminal ones.
  status: "queued" | "running" | "succeeded" | "failed";
  algorithmVersion: string;
  normalizationVersion: string;
  modelVersion?: string;
  candidateCount: number;
  error?: string;
  jobId?: string;
  stage?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
}

export interface EntityResolutionSignal {
  kind: string;
  detail: string;
  score: number;
}

export interface EntityResolutionCandidate {
  id: string;
  runId: string;
  entityType: "person" | "family";
  leftEntityId: string;
  rightEntityId: string;
  leftNameAr: string;
  rightNameAr: string;
  matchClass: EntityResolutionMatchClass;
  score: number;
  scoreComponents: Record<string, number>;
  matchingSignals: EntityResolutionSignal[];
  conflictingSignals: EntityResolutionSignal[];
  explanationAr: string;
  reviewStatus: EntityResolutionReviewStatus;
  candidateVersion: number;
  requiresHumanReview: boolean;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNoteAr?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EntityResolutionReviewInput {
  decision: "approve" | "reject" | "defer" | "reopen";
  note_ar?: string;
  expected_version?: number;
}

export interface EntityResolutionMergeInput {
  survivor_entity_id: string;
  reason_ar: string;
  expected_candidate_version: number;
  confirm: boolean;
}

export interface EntityResolutionMerge {
  id: string;
  candidateId: string;
  entityType: "person" | "family";
  survivorId: string;
  mergedId: string;
  state: "applied" | "reversed";
  requestedBy: string;
  reasonAr: string;
  appliedAt: string;
  reversedBy?: string;
  reversedAt?: string;
  reversalReasonAr?: string;
}

export interface ContradictionRun {
  id: string;
  requestedBy: string;
  jobId?: string;
  status: "queued" | "running" | "succeeded" | "failed";
  algorithmVersion: string;
  findingCount: number;
  error?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
}

export interface ContradictionReview {
  id: string;
  reviewerId: string;
  decision: "dismiss" | "confirm" | "investigate" | "reopen";
  noteAr?: string;
  questionId?: string;
  createdAt: string;
}

export interface ContradictionFinding {
  id: string;
  runId?: string;
  findingType: string;
  titleAr: string;
  explanationAr: string;
  status: "needs_review" | "confirmed" | "dismissed" | "investigating";
  severity: "low" | "medium" | "high";
  signals: Record<string, unknown>;
  claimIds: string[];
  entityIds: string[];
  algorithmVersion: string;
  modelVersion?: string;
  createdBy?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNoteAr?: string;
  questionId?: string;
  createdAt: string;
  updatedAt: string;
  reviews: ContradictionReview[];
}

export interface ContradictionReviewInput {
  decision: "dismiss" | "confirm" | "investigate" | "reopen";
  note_ar?: string;
  create_question?: boolean;
  question_title_ar?: string;
}

export interface TemporalReferencePopulation {
  scopeType: string;
  treeId: string;
  treeVersionId: string;
  versionNumber: number;
  versionState: string;
  referenceEdgeCount: number;
  candidateEdgeCount: number;
  excludedCounts: Record<string, number>;
  datePolicy: string;
  dependencyPolicy: string;
  sourcePolicy: string;
  claimPolicy: string;
  treePolicy: string;
  targetInPopulation: boolean;
  truncated: boolean;
  referenceBandAvailable: boolean;
  q1Years: number;
  medianYears: number;
  q3Years: number;
}

export interface TemporalIntervalObservation {
  lowerYears: number;
  upperYears: number;
  midpointYears: number;
  parentBirthFrom: string;
  parentBirthTo: string;
  childBirthFrom: string;
  childBirthTo: string;
}

export interface TemporalComparison {
  method: string;
  referenceN: number;
  q1Years: number;
  medianYears: number;
  q3Years: number;
  observed: TemporalIntervalObservation;
  relation: "below_reference_range" | "above_reference_range" | "overlaps_reference_range";
}

export interface TemporalAnalysisRun {
  id: string;
  requestedBy: string;
  questionId?: string;
  treeId: string;
  treeVersionId: string;
  targetPersonId: string;
  status: "queued" | "running" | "succeeded" | "failed";
  reportStatus: "succeeded" | "insufficient_reference" | "failed";
  executionMode: "synchronous";
  algorithmVersion: string;
  qualificationPolicyVersion: string;
  minReferenceSize: number;
  referencePopulation: TemporalReferencePopulation;
  findingCount: number;
  error?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
}

export interface TemporalFindingReview {
  id: string;
  reviewerId: string;
  decision: "dismiss" | "confirm" | "investigate" | "reopen";
  noteAr?: string;
  questionId?: string;
  createdAt: string;
}

export interface TemporalFinding {
  id: string;
  runId: string;
  temporalRunId: string;
  findingType: string;
  titleAr: string;
  explanationAr: string;
  status: "needs_review" | "confirmed" | "dismissed" | "investigating";
  severity: "low" | "medium" | "high";
  signals: Record<string, unknown>;
  claimIds: string[];
  entityIds: string[];
  referencePopulation: TemporalReferencePopulation;
  comparison: TemporalComparison;
  algorithmVersion: string;
  qualificationPolicyVersion: string;
  createdBy?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNoteAr?: string;
  questionId?: string;
  createdAt: string;
  updatedAt: string;
  reviews: TemporalFindingReview[];
}

export interface StartTemporalAnalysisInput {
  tree_id: string;
  tree_version_id: string;
  target_person_id: string;
  question_id?: string;
  min_reference_size?: number;
}

export interface TemporalAnalysisRunQuery {
  question_id?: string;
  tree_id?: string;
  tree_version_id?: string;
  target_person_id?: string;
}

export interface ReviewTemporalFindingInput {
  decision: "dismiss" | "confirm" | "investigate" | "reopen";
  note_ar?: string;
  create_question?: boolean;
  question_title_ar?: string;
}

export interface ClaimSummary {
  id: string;
  subjectType: string;
  predicate: string;
  objectType: string;
  status: string;
  evidenceCount: number;
  createdAt: string;
}

export interface CreateSourceInput {
  title_ar: string;
  author_ar?: string;
  source_type: string;
  publication_date_from?: string;
  publication_date_to?: string;
  edition_ar?: string;
  citation_ar?: string;
  location_ar?: string;
  dependency_status?: "unknown" | "independent" | "derived" | "likely_dependent";
  license?: string;
  license_note?: string;
}

export interface CreatePassageInput {
  sequence_number?: number;
  page_number?: number;
  locator_ar?: string;
  text_ar: string;
}

export interface CreateStatementInput {
  source_passage_id?: string;
  statement_text_ar: string;
  locator_ar?: string;
  review_status?: "unreviewed" | "accepted" | "rejected" | "needs_review";
}

export interface CreateClaimInput {
  subject_type: string;
  subject_id: string;
  predicate: string;
  object_type: string;
  object_id: string;
  time_from?: string;
  time_to?: string;
  place_id?: string;
  status?: string;
  notes_ar?: string;
}

export interface AddEvidenceInput {
  source_statement_id?: string;
  source_passage_id?: string;
  evidence_note_ar?: string;
  relation: "supports" | "contextualizes" | "contradicts" | "refutes";
}

export interface OpenQuestionRecord {
  id: string;
  titleAr: string;
  descriptionAr?: string;
  status: "open" | "under_investigation" | "resolved" | "reopened" | "archived";
  priority: "low" | "normal" | "high";
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  claimCount: number;
  sourceCount: number;
  disputeCount: number;
  noteCount: number;
}

export interface QuestionClaimLink {
  claimId: string;
  role: "concerns" | "supports" | "opposes";
  subjectType: string;
  subjectId: string;
  predicate: string;
  objectType: string;
  objectId: string;
  status: string;
}

export interface QuestionSourceLink {
  sourceId: string;
  role: "context" | "supporting" | "counter_evidence" | "missing";
  titleAr: string;
}

export interface QuestionDisputeLink {
  disputeId: string;
  titleAr: string;
  status: string;
}

export interface QuestionEntityLink {
  entityType: string;
  entityId: string;
  nameAr: string;
}

export interface QuestionFindingLink {
  findingId: string;
  findingType: string;
  titleAr: string;
  status: string;
}

export interface QuestionNote {
  id: string;
  noteAr: string;
  createdBy: string;
  createdAt: string;
}

export interface QuestionActivity {
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
  after?: unknown;
}

export interface QuestionDetail {
  question: OpenQuestionRecord;
  claims: QuestionClaimLink[];
  sources: QuestionSourceLink[];
  disputes: QuestionDisputeLink[];
  entities: QuestionEntityLink[];
  findings: QuestionFindingLink[];
  notes: QuestionNote[];
  activity: QuestionActivity[];
}

export interface DisputeClaimLink {
  claimId: string;
  position: "concerns" | "supports" | "opposes" | "mentions";
  subjectType: string;
  subjectId: string;
  predicate: string;
  objectType: string;
  objectId: string;
  status: string;
}

export interface DisputeRecord {
  id: string;
  titleAr: string;
  descriptionAr?: string;
  status: "open" | "under_review" | "resolved" | "reopened" | "archived";
  resolutionAr?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  claimCount: number;
}

export interface DisputeDetail {
  dispute: DisputeRecord;
  claims: DisputeClaimLink[];
}

export interface CreateQuestionInput {
  title_ar: string;
  description_ar?: string;
  status?: OpenQuestionRecord["status"];
  priority?: OpenQuestionRecord["priority"];
}

export interface UpdateQuestionInput {
  title_ar?: string;
  description_ar?: string;
  status?: OpenQuestionRecord["status"];
  priority?: OpenQuestionRecord["priority"];
}

export interface QuestionNoteInput {
  note_ar: string;
}

export interface QuestionClaimInput {
  claim_id: string;
  role: QuestionClaimLink["role"];
}

export interface QuestionSourceInput {
  source_id: string;
  role: QuestionSourceLink["role"];
}

export interface QuestionDisputeInput {
  dispute_id: string;
}

export interface QuestionEntityInput {
  entity_type: "person" | "family" | "branch" | "tribe" | "place";
  entity_id: string;
}

export interface QuestionFindingInput {
  finding_id: string;
}

export interface CreateDisputeInput {
  title_ar: string;
  description_ar?: string;
  status?: DisputeRecord["status"];
}

export interface UpdateDisputeInput {
  status?: DisputeRecord["status"];
  resolution_ar?: string;
}

export interface DisputeClaimInput {
  claim_id: string;
  position: "concerns" | "supports" | "opposes" | "mentions";
}

export interface SuggestionReview {
  id: string;
  reviewerId: string;
  reviewerName: string;
  decision: "accepted" | "rejected" | "converted";
  noteAr?: string;
  createdAt: string;
}

export interface SuggestionRecord {
  id: string;
  treeId: string;
  versionId: string;
  versionNumber: number;
  nodeId: string;
  treeName: string;
  nodeName: string;
  textAr: string;
  status: "pending" | "accepted" | "rejected" | "converted";
  questionId?: string;
  createdAt: string;
  updatedAt: string;
  reviewCount: number;
  reviews: SuggestionReview[];
}

export interface SubmitSuggestionInput {
  tree_id: string;
  version_id: string;
  node_id: string;
  text_ar: string;
}

/**
 * The four typed targets the review API accepts on an acceptance. Each names one
 * typed block and no other: the service refuses a change set carrying a second block,
 * so the composer sends exactly one and the type says which.
 */
export type SuggestionChangeTarget = "person" | "relationship" | "claim" | "source_link";

/**
 * The change a reviewer approves alongside the decision.
 *
 * The snake_case field names are the API's own, not this app's: the shape is
 * validated by internal/suggestions and nowhere else, so re-spelling it here
 * would be a second rule set that can disagree with the one that decides. What is
 * left out of these types is exactly what the service refuses to accept anyway -
 * a relationship with a status, a claim with a status - because a change set can
 * never publish a tree, accept a claim, merge two records or resolve a
 * relationship.
 */
export interface PersonChange {
  person_id: string;
  name_ar: string;
  alias_type?: string;
}

export interface RelationshipChange {
  subject_type?: string;
  subject_id: string;
  object_type?: string;
  object_id: string;
  predicate: string;
  valid_from?: string;
  valid_to?: string;
}

export interface ClaimChange {
  subject_type?: string;
  subject_id: string;
  object_type?: string;
  object_id: string;
  predicate: string;
  place_id?: string;
  time_from?: string;
  time_to?: string;
  note_ar?: string;
}

export interface SourceLinkChange {
  claim_id: string;
  source_statement_id?: string;
  source_passage_id?: string;
  relation?: string;
  note_ar?: string;
}

export interface SuggestionChangeSet {
  target: SuggestionChangeTarget;
  person?: PersonChange;
  relationship?: RelationshipChange;
  claim?: ClaimChange;
  source_link?: SourceLinkChange;
}

export interface ReviewSuggestionInput {
  decision: SuggestionReview["decision"];
  note_ar?: string;
  question_title_ar?: string;
  change_set?: SuggestionChangeSet;
}

export type DictionaryKind = "families" | "tribes" | "branches" | "people" | "places" | "sources" | "questions" | "disputed-claims";

export interface DictionaryIndexItem {
  id: string;
  kind: string;
  nameAr: string;
  secondaryAr?: string;
  status?: string;
  count: number;
}

export interface DictionaryIndexResponse {
  kind: DictionaryKind;
  query: string;
  items: DictionaryIndexItem[];
}

export interface DictionaryAlias {
  valueAr: string;
  type: string;
}

export interface DictionaryReference {
  id: string;
  nameAr: string;
  detailAr?: string;
  status?: string;
  sourceType?: string;
}

export interface DictionaryTreeReference {
  id: string;
  nameAr: string;
  versionId: string;
  versionNumber: number;
}

export interface DictionaryClaimReference {
  id: string;
  subjectType: string;
  subjectId: string;
  predicate: string;
  objectType: string;
  objectId: string;
  status: string;
  /** ✓ يدعم — distinct sources behind supporting receipts (plan 031-B). */
  supportingSources: number;
  /** ✗ يناقض — distinct sources behind contradicts/refutes receipts. */
  contradictingSources: number;
  /** Mention-only (سياق) receipts' distinct sources. */
  mentionOnlySources: number;
  claimNotes?: string;
}

export interface DictionaryQuestionReference {
  id: string;
  titleAr: string;
  status: string;
  priority: string;
  noteCount: number;
}

export interface DictionaryDetail {
  kind: "family" | "tribe" | "person" | "place";
  id: string;
  nameAr: string;
  descriptionAr?: string;
  aliases: DictionaryAlias[];
  historicalNames: DictionaryReference[];
  branches: DictionaryReference[];
  places: DictionaryReference[];
  families: DictionaryReference[];
  people: DictionaryReference[];
  tribes: DictionaryReference[];
  publishedTrees: DictionaryTreeReference[];
  claims: DictionaryClaimReference[];
  sources: DictionaryReference[];
  questions: DictionaryQuestionReference[];
  migrations: DictionaryReference[];
  /** The badge trio's derivation caption (plan 031-B), served beside the tallies. */
  badgeCaption: string;
  /** The tallies' own version (plan 034-B): `independence_v1` = the badges
   * count distinct textual LINEAGES (a reuse cluster's copies count once). */
  tallySemantics?: string;
}

export interface MapFeature {
  id: string;
  kind: "place" | "association" | "migration" | "region";
  placeId?: string;
  placeName?: string;
  entityType?: string;
  entityId?: string;
  entityName?: string;
  relationType?: string;
  status: "documented" | "interpreted" | "platform_inferred" | "disputed" | "unresolved";
  certainty?: string;
  /** The event taxonomy's own key (plan 033-D) — verbatim; absent = the honest
   * «حدث غير مُصنَّف بعد» caption (movement-events.ts), never a guess. */
  eventKind?: string;
  timeFrom?: string;
  timeTo?: string;
  /**
   * The range as the API renders it, through the one date contract in
   * internal/dates: "1120 — 1185 (تقديرية)", "من 1120", "حتى 1185" or "غير محددة".
   * The client does not build a period string of its own out of timeFrom - that is
   * how the map, the tree node and the place index came to say three different
   * things about one row.
   */
  period?: string;
  sourceId?: string;
  sourceTitle?: string;
  evidenceId?: string;
  evidenceText?: string;
  evidenceStatus?: string;
  /** The claim this geographic record serves; the inspector's exit into research. */
  claimId?: string;
  /** Outer ring of a region polygon, closed and vertex-capped by the API. */
  ring?: [number, number][];
  /**
   * For regions: how many of this reader's visible place records fall inside the
   * ring, derived server-side through the same policy as every other layer. The
   * client never counts markers into a region, because that number would silently
   * change answer with visibility.
   */
  placeCount?: number;
  /**
   * For regions under a year window: how many documented or disputed
   * associations at caller-visible places inside the ring carry a dated window
   * that intersects it, and how many of those attach to a person the caller may
   * read. Derived server-side through the same predicates as the layers they
   * count; absent unless a window was requested (the API omits them at zero).
   */
  associationCount?: number;
  personCount?: number;
  /**
   * For regions under a year window: whether the region's own record carries
   * dated validity at all. A region with no dates passes every window — the
   * keep-all rule — but drawing it identically under every era would read as
   * "this region existed in the era", which a NULL column never said. Under a
   * window, `false` draws the region in the vocabulary's weakest voice and the
   * inspector says so; absent when no window was asked, because with no
   * window there is no era claim to evaluate.
   */
  datedInWindow?: boolean;
  longitude?: number;
  latitude?: number;
  fromLongitude?: number;
  fromLatitude?: number;
  toLongitude?: number;
  toLatitude?: number;
}

export interface SearchResult {
  id: string;
  kind: string;
  title: string;
  subtitle?: string;
  body?: string;
  status?: string;
  score: number;
  route?: string;
  sourceId?: string;
  passageId?: string;
  statementId?: string;
  locatorAr?: string;
  pageNumber?: number;
  reviewStatus?: string;
  dependencyStatus?: string;
  matchKind?: "semantic";
  embeddingModel?: string;
}

export interface SearchGroup {
  key: string;
  label: string;
  items: SearchResult[];
}

export interface SearchResponse {
  query: string;
  normalizedQuery: string;
  groups: SearchGroup[];
  total: number;
  embeddingModel?: string;
}

export interface MapResponse {
  fromYear?: number;
  toYear?: number;
  status?: string;
  features: MapFeature[];
  /** The bound that was applied, so a short map can be told from a cut one. */
  limit?: number;
  /** True when the API held more features than the bound allowed. */
  truncated?: boolean;
}

/**
 * One line of a place's evidence dossier: the passage that was read, where it
 * sits in its source, the source itself, and the association it evidences. A
 * `needs_review` row is a different epistemic object from an accepted one and
 * the folio never blurs them — the moderation band carries the lane.
 */
export interface PlaceEvidenceRow {
  id: string;
  status: string;
  passageId?: string;
  passageText?: string;
  pageNumber?: number;
  locator?: string;
  sourceId?: string;
  sourceTitle?: string;
  sourceEdition?: string;
  sourceCitation?: string;
  associationId?: string;
  associationEntity?: string;
  associationRelation?: string;
  associationStatus?: string;
}

/** The bounded dossier for one place, read through the caller's policy. */
export interface PlaceEvidenceResponse {
  placeId: string;
  status: string;
  evidence: PlaceEvidenceRow[];
  limit?: number;
  truncated?: boolean;
}

/**
 * One line of a tribe's receipt folio (plan 031-A): a spatial receipt (the
 * dira/place evidence behind the tribe's associations) or a claim receipt
 * (one evidence row behind one of the tribe's claims). Each line carries its
 * own status chip and the source that owns the quote; the moderation lane
 * carries `needs_review`/`unresolved` rows beside them, never blurred.
 */
export interface TribeEvidenceRow {
  id: string;
  kind: "spatial_evidence" | "claim_evidence";
  status: string;
  passageId?: string;
  passageText?: string;
  pageNumber?: number;
  locator?: string;
  sourceId?: string;
  sourceTitle?: string;
  associationId?: string;
  relation?: string;
  claimId?: string;
  claimStatus?: string;
  claimNotes?: string;
  createdAt?: string;
}

/** The bounded receipt folio for one tribe, read through the caller's policy. */
export interface TribeEvidenceResponse {
  tribeId: string;
  status: string;
  evidence: TribeEvidenceRow[];
  limit?: number;
  truncated?: boolean;
}

/** One documented segment of a person's subject layer (plan 028-D). */
export interface PersonMovementPlace {
  id?: string;
  name?: string;
  longitude?: number;
  latitude?: number;
}

export interface PersonMovementEvent {
  id: string;
  status: string;
  /** The event taxonomy's key (plan 033-D, movement-events.ts); absent = the honest unclassified caption. */
  kind?: string;
  certainty?: string;
  timeFrom?: string;
  timeTo?: string;
  period?: string;
  notes?: string;
  sourceId?: string;
  sourceTitle?: string;
  sourceCitation?: string;
  fromPlace?: PersonMovementPlace;
  toPlace?: PersonMovementPlace;
}

/** A person's documented مسالِك, bounded server-side. */
export interface PersonMovementResponse {
  personId: string;
  personName?: string;
  events: PersonMovementEvent[];
  limit?: number;
  truncated?: boolean;
}

/** One machine-proposed pairing awaiting adjudication (plan 028-F). */
export interface PairingCandidate {
  id: string;
  sourceId: string;
  sourceTitle?: string;
  sourceLicense?: string;
  externalKey: string;
  occurrenceId: string;
  ourPlaceId?: string;
  ourPlaceName?: string;
  normalizedCandidates: string;
  longitude?: number;
  latitude?: number;
  nameSimilarity: number;
  distanceKm?: number;
  rank?: number;
  coordinateDeltaKm?: number;
  status: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionNoteAr?: string;
  createdAt?: string;
}

export interface PairingListParams {
  status?: string;
  query?: string;
  placeId?: string;
}

export interface PairingHistoryEvent {
  id: string;
  candidateId: string;
  reviewerId: string;
  reviewerName?: string;
  action: string;
  fromStatus: string;
  toStatus: string;
  noteAr?: string;
  createdAt?: string;
}

export interface PairingHistoryResponse {
  candidateId: string;
  history: PairingHistoryEvent[];
  limit?: number;
  truncated?: boolean;
}

export interface PairingListResponse {
  candidates: PairingCandidate[];
  status: string;
  limit?: number;
  truncated?: boolean;
}

export interface PairingDecideResponse {
  candidate: PairingCandidate;
  effect: string;
}

export interface PlaceExternalID {
  placeId: string;
  sourceId: string;
  sourceTitle?: string;
  externalKey: string;
  decidedBy?: string;
  decidedAt?: string;
  decisionNoteAr?: string;
}

export interface PlaceExternalIDsResponse {
  placeId: string;
  externalIds: PlaceExternalID[];
  limit?: number;
  truncated?: boolean;
}

/** A place as the identity CRUD endpoints expose it. */
export interface PlaceView {
  id: string;
  kind: string;
  nameAr: string;
  placeType: string;
  parentPlaceId?: string;
  notesAr?: string;
  longitude?: number;
  latitude?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface GeospatialScope {
  entityType: "person" | "source" | "place";
  entityId: string;
  entityName: string;
  treeId?: string;
  treeVersionId?: string;
  versionNumber?: number;
  versionState?: string;
  treeVisibility?: string;
  radiusKm: number;
  maximumRecords: number;
  sourceIds: string[];
  qualificationNotes: string[];
}

export interface GeospatialPlaceMention {
  id: string;
  mention: string;
  normalizedName: string;
  sourceId: string;
  sourceTitle?: string;
  statementId?: string;
  passageId?: string;
  placeId?: string;
  placeName?: string;
  resolution: "resolved" | "unresolved";
  reason: string;
  candidateIds?: string[];
  sourceLayer: string;
  historicalName: boolean;
  validFrom?: string;
  validTo?: string;
}

export interface GeospatialPlaceCandidate {
  placeId: string;
  placeName: string;
  placeType: string;
  validFrom?: string;
  validTo?: string;
}

export interface GeospatialDisambiguation {
  id: string;
  mention: string;
  sourceId: string;
  statementId?: string;
  status: "unresolved";
  reason: string;
  candidates: GeospatialPlaceCandidate[];
}

export interface GeospatialCluster {
  id: string;
  layer: "platform_inferred";
  status: "platform_hypothesis";
  placeIds: string[];
  placeNames: string[];
  associationIds: string[];
  entityIds: string[];
  sourceIds: string[];
  evidenceIds: string[];
  centerLatitude: number;
  centerLongitude: number;
  radiusKm: number;
  sourceBackedCount: number;
  inferredCount: number;
  explanationAr: string;
}

export interface GeospatialMigrationHypothesis {
  id: string;
  subjectType: string;
  subjectId: string;
  subjectName: string;
  sequence: Array<{ placeId: string; placeName: string; layer: string }>;
  sourceIds: string[];
  evidenceIds: string[];
  claimIds: string[];
  associationIds: string[];
  treeVersionId?: string;
  layer: "source_backed" | "platform_inferred";
  status: "platform_hypothesis";
  explanationAr: string;
}

export interface GeospatialContradiction {
  id: string;
  findingId?: string;
  type: string;
  layer: "platform_inferred";
  status: string;
  severity: "low" | "medium" | "high";
  titleAr: string;
  explanationAr: string;
  entityIds: string[];
  placeIds: string[];
  sourceIds: string[];
  claimIds: string[];
  reviewNoteAr?: string;
}

export interface GeospatialSourceGeography {
  sourceId: string;
  sourceTitle: string;
  statementCount: number;
  matchedPlaceIds: string[];
  placeNames: string[];
  resolvedMentions: number;
  unresolvedCount: number;
  dependencyStatus: string;
  sourceLayer: string;
  qualificationNote: string;
}

export interface GeospatialReport {
  placeResolution: { resolvedCount: number; unresolvedCount: number; mentionCount: number; mentions: GeospatialPlaceMention[] };
  disambiguation: GeospatialDisambiguation[];
  clusters: GeospatialCluster[];
  migrationHypotheses: GeospatialMigrationHypothesis[];
  geographicContradictions: GeospatialContradiction[];
  sourceGeography: GeospatialSourceGeography[];
  limitations: string[];
}

export interface GeospatialIntelligenceRun {
  id: string;
  requestedBy: string;
  questionId?: string;
  entityType: "person" | "source" | "place";
  entityId: string;
  entityName: string;
  treeId?: string;
  treeVersionId?: string;
  versionNumber?: number;
  versionState?: string;
  treeVisibility?: string;
  status: "queued" | "running" | "succeeded" | "failed";
  reportStatus: "succeeded" | "insufficient_evidence" | "failed";
  executionMode: "synchronous";
  algorithmVersion: string;
  qualificationPolicyVersion: string;
  scope: GeospatialScope;
  report: GeospatialReport;
  findingCount: number;
  error?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
}

export interface GeospatialFindingReview {
  id: string;
  reviewerId: string;
  decision: "dismiss" | "confirm" | "investigate" | "reopen";
  noteAr?: string;
  questionId?: string;
  createdAt: string;
}

export interface GeospatialFinding {
  id: string;
  runId: string;
  geospatialRunId: string;
  findingType: string;
  titleAr: string;
  explanationAr: string;
  status: "needs_review" | "confirmed" | "dismissed" | "investigating";
  severity: "low" | "medium" | "high";
  layer: "platform_inferred" | "source_backed";
  signals: Record<string, unknown>;
  entityIds: string[];
  placeIds: string[];
  sourceIds: string[];
  claimIds: string[];
  algorithmVersion: string;
  qualificationPolicyVersion: string;
  questionId?: string;
  createdBy?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNoteAr?: string;
  createdAt: string;
  updatedAt: string;
  reviews: GeospatialFindingReview[];
}

export interface StartGeospatialIntelligenceInput {
  entity_type: "person" | "source" | "place";
  entity_id: string;
  question_id?: string;
  tree_id?: string;
  tree_version_id?: string;
  radius_km?: number;
  maximum_records?: number;
}

export interface ReviewGeospatialFindingInput {
  decision: "dismiss" | "confirm" | "investigate" | "reopen";
  note_ar?: string;
  create_question?: boolean;
  question_title_ar?: string;
}

export type ResearchAgentEntityType = "person" | "family" | "branch" | "place" | "source";
export type ResearchAgentStance = "supports" | "counter_evidence" | "context" | "hypothesis";
export type ResearchAgentStepStatus = "succeeded" | "unresolved" | "failed" | "skipped";

export interface ResearchAgentScope {
  entityType: ResearchAgentEntityType;
  entityId: string;
  treeId?: string;
  treeVersionId?: string;
  sourceId?: string;
  personId?: string;
  placeId?: string;
  fromYear?: number;
  toYear?: number;
}

export interface ResearchAgentPlanStep {
  order: number;
  stage: string;
  tool: string;
  readOnly: boolean;
  descriptionAr: string;
}

export interface ResearchAgentStep {
  id: string;
  order: number;
  stage: string;
  tool: string;
  status: ResearchAgentStepStatus;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  evidenceCount: number;
  error?: string;
  startedAt: string;
  completedAt?: string;
}

export interface ResearchAgentEvidenceRef {
  id: string;
  stepId?: string;
  layer: string;
  stance: ResearchAgentStance;
  referenceType: string;
  referenceId: string;
  sourceId?: string;
  statementId?: string;
  claimId?: string;
  excerpt: string;
  metadata: Record<string, unknown>;
}

export interface ResearchAgentEvidencePackage {
  total: number;
  supportCount: number;
  counterCount: number;
  contextCount: number;
  hypothesisCount: number;
  sourceCount: number;
  evidence: ResearchAgentEvidenceRef[];
}

export interface ResearchAgentGap {
  id: string;
  kind: string;
  descriptionAr: string;
  severity: "low" | "medium" | "high";
  status: "open" | "reviewed" | "dismissed";
  metadata: Record<string, unknown>;
}

export interface ResearchAgentRecommendation {
  id: string;
  action: string;
  rationaleAr: string;
  priority: "low" | "normal" | "high";
  status: "suggested" | "accepted" | "dismissed";
  metadata: Record<string, unknown>;
}

export interface ResearchAgentReport {
  answerAr: string;
  plan: ResearchAgentPlanStep[];
  terms: string[];
  scope: ResearchAgentScope;
  evidencePackage: ResearchAgentEvidencePackage;
  allowedActions: string[];
  restrictedActions: string[];
  unresolvedReasons: string[];
  generatedAt: string;
}

export interface ResearchAgentRun {
  id: string;
  requestedBy: string;
  questionId?: string;
  query: string;
  normalizedQuery: string;
  entityType: ResearchAgentEntityType;
  entityId: string;
  treeId?: string;
  treeVersionId?: string;
  // "queued" means accepted and not finished. It is the state a client polls, and
  // the reason a run is never reported as an answer before its stages have run.
  status: "queued" | "running" | "succeeded" | "failed";
  resolution: "succeeded" | "unresolved";
  // An investigation runs in a worker, so the mode the API reports is asynchronous.
  executionMode: "synchronous" | "asynchronous";
  jobId?: string;
  stage?: string;
  plannerVersion: string;
  algorithmVersion: string;
  qualificationPolicyVersion: string;
  report: ResearchAgentReport;
  stepCount: number;
  evidenceCount: number;
  gapCount: number;
  recommendationCount: number;
  error?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
  steps: ResearchAgentStep[];
  evidence: ResearchAgentEvidenceRef[];
  gaps: ResearchAgentGap[];
  recommendations: ResearchAgentRecommendation[];
}

export interface StartResearchAgentInput {
  question: string;
  question_id?: string;
  entity_type: ResearchAgentEntityType;
  entity_id: string;
  tree_id?: string;
  tree_version_id?: string;
  source_id?: string;
  person_id?: string;
  place_id?: string;
  from_year?: number;
  to_year?: number;
}

export interface ResearchAgentRunQuery {
  question_id?: string;
  entity_type?: ResearchAgentEntityType;
  entity_id?: string;
}

export type ResearchQuestionCandidateStatus = "proposed" | "converted" | "dismissed";

export interface ResearchQuestionCandidateReview {
  id: string;
  reviewerId: string;
  decision: "converted" | "dismissed";
  questionId?: string;
  noteAr?: string;
  createdAt: string;
}

export interface ResearchQuestionCandidate {
  id: string;
  runId: string;
  originQuestionId?: string;
  originGapId: string;
  originRecommendationId?: string;
  titleAr: string;
  descriptionAr: string;
  priority: "low" | "normal" | "high";
  status: ResearchQuestionCandidateStatus;
  metadata: Record<string, unknown>;
  generatedBy: string;
  questionId?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNoteAr?: string;
  createdAt: string;
  updatedAt: string;
  reviews: ResearchQuestionCandidateReview[];
}

export interface ReviewResearchQuestionCandidateInput {
  decision: "converted" | "dismissed";
  title_ar?: string;
  description_ar?: string;
  priority?: "low" | "normal" | "high";
  note_ar?: string;
}

export interface JobView {
  id: string;
  type: string;
  payload: unknown;
  status: "queued" | "running" | "succeeded" | "failed" | "dead";
  priority: number;
  attempts: number;
  maxAttempts: number;
  runAt: string;
  lockedAt?: string;
  lockedBy?: string;
  lastError?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EnqueueJobInput {
  type: string;
  payload: unknown;
  priority?: number;
  run_at?: string;
  idempotency_key?: string;
  max_attempts?: number;
}

export interface TreeSummary {
  id: string;
  name: string;
  description: string;
  visibility: "private" | "unlisted" | "public";
  ownerId: string;
  parentTreeId?: string;
  parentVersionId?: string;
  forkedBy?: string;
  forkedAt?: string;
  updatedAt: string;
  latestVersionId: string;
  latestVersionNumber: number;
  latestState: "draft" | "published" | "archived";
  people: number;
  relationships: number;
  unresolved: number;
}

export interface TreeVersionRecord {
  id: string;
  number: number;
  state: "draft" | "published" | "archived";
  publicationNote: string;
  publishedAt: string | null;
  createdAt: string;
}

export interface TreeNodeRecord {
  id: string;
  personId: string;
  displayName: string;
  sortOrder: number;
  years: string;
  role: string;
  tone: EpistemicTone;
  sourceCount: number;
  note: string;
}

export type RelationshipStatus = "interpreted" | "disputed" | "unresolved";

export interface TreeRelationshipRecord {
  id: string;
  subjectNodeId: string;
  objectNodeId: string;
  predicate: string;
  status: RelationshipStatus;
}

export type TreePermissionLevel = "owner" | "view" | "edit" | "review";

export interface TreePermissions {
  canEdit: boolean;
  canPublish: boolean;
  canManageCollaborators: boolean;
  permissionLevel: TreePermissionLevel | "";
}

export interface TreeDetail {
  tree: TreeSummary;
  selectedVersion: TreeVersionRecord;
  permissions: TreePermissions;
  versions: TreeVersionRecord[];
  nodes: TreeNodeRecord[];
  relationships: TreeRelationshipRecord[];
}

export interface ForkTreeInput {
  version_id: string;
  name_ar?: string;
  description_ar?: string;
  visibility: "private" | "unlisted" | "public";
}

export interface TreeDiffEndpoint {
  treeId: string;
  treeName: string;
  versionId: string;
  versionNumber: number;
}

export interface TreeDiffPerson {
  personId: string;
  displayName: string;
  years: string;
}

export interface TreeDiffDateChange {
  personId: string;
  displayName: string;
  beforeYears: string;
  afterYears: string;
}

export interface TreeDiffRelationship {
  subject: string;
  object: string;
  predicate: string;
  status: RelationshipStatus;
  sourceId?: string;
}

export interface TreeDiffRelationshipChange {
  subject: string;
  object: string;
  predicate: string;
  beforeStatus: RelationshipStatus;
  afterStatus: RelationshipStatus;
  beforeSourceId?: string;
  afterSourceId?: string;
}

export interface TreeDiffSourceChange {
  sourceId: string;
  relationshipLabel: string;
}

export interface TreeDiff {
  from: TreeDiffEndpoint;
  to: TreeDiffEndpoint;
  peopleAdded: TreeDiffPerson[];
  peopleRemoved: TreeDiffPerson[];
  dateChanges: TreeDiffDateChange[];
  relationshipsAdded: TreeDiffRelationship[];
  relationshipsRemoved: TreeDiffRelationship[];
  relationshipChanges: TreeDiffRelationshipChange[];
  sourcesAdded: TreeDiffSourceChange[];
  sourcesRemoved: TreeDiffSourceChange[];
  affectedDescendants: number;
}

export interface Invitee {
  userId: string;
  displayName: string;
  email?: string;
  permissionLevel: TreePermissionLevel | "view" | "edit" | "review";
  invitedBy?: string;
  createdAt: string;
}

export interface TreeInvitation {
  id: string;
  treeId: string;
  treeName: string;
  inviteeUserId?: string;
  inviteeEmail?: string;
  permissionLevel: "view" | "edit" | "review";
  status: "pending" | "accepted" | "revoked" | "expired";
  expiresAt: string;
  acceptedAt?: string;
  createdAt: string;
}

export interface CollaboratorsResponse {
  owner: Invitee;
  collaborators: Invitee[];
  invitations: TreeInvitation[];
  canManage: boolean;
}

export interface TreeActivity {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorId?: string;
  actorName?: string;
  before?: unknown;
  after?: unknown;
  reasonAr?: string;
  createdAt: string;
}

export interface InvitationCreated {
  invitation: TreeInvitation;
  acceptToken: string;
  acceptPath: string;
}

export interface CreateTreeInput {
  name_ar: string;
  description_ar?: string;
  visibility: "private" | "unlisted" | "public";
  people: Array<{
    canonical_name_ar: string;
    gender?: "male" | "female" | "unknown";
    birth_date_from?: string;
    birth_date_to?: string;
    death_date_from?: string;
    death_date_to?: string;
  }>;
}

export interface AddPersonInput {
  canonical_name_ar: string;
  gender?: "male" | "female" | "unknown";
  birth_date_from?: string;
  birth_date_to?: string;
  death_date_from?: string;
  death_date_to?: string;
}

export interface AddRelationshipInput {
  subject_node_id: string;
  object_node_id: string;
  predicate: "parent_of" | "spouse_of" | "sibling_of";
  status: RelationshipStatus;
}

/**
 * The one identity write the workspace needs a form for: a name a person is also
 * known by. The alias type is the closed set the API accepts, and a source is not
 * offered here - a source-backed spelling has to name a source the researcher may
 * read, which is a decision made in the source library, not in the tree.
 */
export type PersonAliasType = "alternative_name" | "kunyah" | "laqab" | "nisbah" | "source_spelling";

export interface PersonAliasInput {
  value_ar: string;
  alias_type: PersonAliasType;
  reason_ar?: string;
}

export interface PersonAlias {
  id: string;
  personId: string;
  valueAr: string;
  aliasType: PersonAliasType;
  sourceId?: string;
}

export interface UpdateRelationshipInput {
  status: RelationshipStatus;
  expected_version_id: string;
  reason_ar: string;
}

export interface UpdatePermissionInput {
  permission_level: "view" | "edit" | "review";
}

export interface PlaceRecord {
  id: string;
  name: string;
  type: string;
  period: string;
  x: number;
  y: number;
  longitude: number;
  latitude: number;
  evidence: number;
  status: "موثق" | "مقترح" | "متنازع عليه";
}

// A suggestion is one machine reading of one place on a page, waiting for a
// person's decision. The confidence is MEASURED - it is the share of the reading
// views that agreed - so it orders the queue and decides nothing.
export interface SourceTreeSuggestion {
  id: string;
  occurrenceId: string;
  pageNumber: number;
  kind: "name";
  suggestedTextAr: string;
  decidedTextAr?: string;
  /** The reader's own alternatives, best first. Hypotheses, never decisions. */
  alternatives?: string[];
  region: { x: number; y: number; width: number; height: number };
  confidence: number;
  viewCount: number;
  readingMethod: string;
  readingModel: string;
  status: "suggested" | "accepted" | "corrected" | "rejected" | "deferred";
  decidedBy?: string;
  decidedAt?: string;
  decisionNoteAr?: string;
  sourcePageEvidenceId?: string;
  /** The human revision cycle this occurrence is in. 0 means a first decision. */
  reviewRevision: number;
  /** Immutable geometry version; a region repair increments it. */
  geometryRevision: number;
  /** True when split/merge retired this occurrence; its evidence remains. */
  superseded: boolean;
  /**
   * The pipeline's derived triage lane (plan 037): auto_verified (🟢),
   * quick_confirm (🟡), manual_review (🔴), or '' when not yet triaged.
   * Derived from measured signals; it re-orders the queue and decides nothing.
   */
  triageLane?: "" | "auto_verified" | "quick_confirm" | "manual_review";
  /** The lane's reasons and signals, as the triage stage recorded them. */
  triage?: {
    version?: string;
    reasons?: string[];
    signals?: {
      agreements?: number;
      agreement?: number;
      lexiconMatch?: boolean;
      outcome?: string;
      crossModel?: boolean;
    };
  };
}

export type SourceTreeSuggestionDecision = "accepted" | "corrected" | "rejected" | "deferred";

export type SourceTreeSuggestionInputMethod = "legacy" | "reader" | "candidate" | "typed" | "none";

export type SourceTreeSuggestionCandidateSource = "reader" | "ai" | "file" | "common";

// What the reviewer saw at the moment of the decision. The snapshot is review
// evidence, not a new reading: the machine's suggestion stays in
// suggestedTextAr, and the reviewer's text stays in decidedTextAr.
export interface SourceTreeSuggestionCandidateSnapshot {
  value: string;
  key: string;
  compactKey?: string;
  particleKey?: string;
  skeletonKey?: string;
  sources: SourceTreeSuggestionCandidateSource[];
  ranks: Partial<Record<SourceTreeSuggestionCandidateSource, number>>;
  score: number;
  fileCount?: number;
  shown: boolean;
  position: number;
}

// A judge's answer is recorded as evidence and never applied to the suggestion.
// The choice must be one of the snapshot values or "unclear".
export interface SourceTreeSuggestionJudgeOutput {
  mode: "shadow" | "active";
  provider: "jev" | "liquid";
  model: string;
  promptVersion: string;
  choice?: string;
  probabilities: Record<string, number>;
  confidence: number;
  abstained: boolean;
  readable?: boolean | null;
  shown: boolean;
  used?: boolean;
  latencyMs: number;
}

export type NameJudgeMode = "off" | "shadow" | "active";

export interface NameJudgeConfig {
  mode: NameJudgeMode;
  imageEnabled: boolean;
  available: boolean;
  sample: number;
}

export interface NameJudgeCandidateInput {
  value: string;
  source: SourceTreeSuggestionCandidateSource;
  rank: number;
}

// The core maps the provider's ASCII option keys back to these display values
// before the browser sees them. A judge cannot introduce a new name here.
export interface NameJudgeResult {
  choice: string | null;
  abstained: boolean;
  probabilities: Record<string, number>;
  confidence: number;
  readable: boolean | null;
  provider: string;
  model: string;
  promptVersion: string;
  cacheHit: boolean;
}

export interface SourceTreeSuggestionDecisionEvidence {
 judgeWasVisible?: boolean;
 evidenceSchemaVersion?: string;
 preparationId?: string;
 preparationSignature?: string;
  candidateSnapshot?: SourceTreeSuggestionCandidateSnapshot[];
  selectedCandidate?: string;
  inputMethod?: SourceTreeSuggestionInputMethod;
  judgeOutput?: SourceTreeSuggestionJudgeOutput;
  normalizerVersion?: string;
  candidatePoolVersion?: string;
  durationMs?: number;
  /** The review revision the reviewer saw. Required after a reopen. */
  expectedRevision?: number;
  expectedGeometryRevision?: number;
}

export interface NameRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

// A human decision revision. The ledger is append-only: reopening and correcting
// add rows, they never edit this one.
export interface SourceSuggestionDecisionRecord {
  id: string;
  reviewerId: string;
  reviewerLabelAr?: string;
  decision: SourceTreeSuggestionDecision;
  suggestedTextAr: string;
  decidedTextAr?: string;
  noteAr?: string;
  revision: number;
  geometryRevision?: number;
  supersedesDecisionId?: string;
  reviewedAt: string;
  candidateSnapshot?: SourceTreeSuggestionCandidateSnapshot[];
  selectedCandidate?: string;
  inputMethod?: SourceTreeSuggestionInputMethod;
  normalizerVersion?: string;
  candidatePoolVersion?: string;
}

export type SourceSuggestionReviewEventType = "reopened" | "decision" | "region_revised" | "split" | "merge";

export interface SourceSuggestionReviewEvent {
  id: string;
  type: SourceSuggestionReviewEventType;
  actorId: string;
  actorLabelAr?: string;
  revision: number;
  previousDecisionId?: string;
  decisionId?: string;
  geometryRevisionId?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface SourceSuggestionRegionRevision {
  id: string;
  revision: number;
  previousRegion: NameRegion;
  region: NameRegion;
  coordinateSpace: string;
  analysisDpi: number;
  sourceChecksum: string;
  frameWidth: number;
  frameHeight: number;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface SourceSuggestionLineageEdge {
  kind: "repair" | "split" | "merge";
  parentId: string;
  childId: string;
  createdAt: string;
}

export interface SourceSuggestionHistory {
  suggestion: SourceTreeSuggestion;
  originalRegion: NameRegion;
  decisions: SourceSuggestionDecisionRecord[];
  events: SourceSuggestionReviewEvent[];
  regionRevisions: SourceSuggestionRegionRevision[];
  lineage: SourceSuggestionLineageEdge[];
  canReopen: boolean;
  canReviseRegion: boolean;
  canSplit: boolean;
  canMerge: boolean;
}

export interface NameReviewSummary {
  total: number;
  pending: number;
  deferred: number;
  accepted: number;
  corrected: number;
  rejected: number;
  decided: number;
  superseded: number;
  decisionEvents: number;
}

export interface SourceSuggestionRegionInput {
  expectedGeometryRevision: number;
  region: NameRegion;
  coordinateSpace?: string;
  analysisDpi?: number;
  sourceChecksum?: string;
  frameWidth?: number;
  frameHeight?: number;
  noteAr?: string;
}

export interface SourceSuggestionRegionPreview {
  geometryRevision: number;
  region: NameRegion;
  coordinateSpace: string;
  analysisDpi: number;
  sourceChecksum: string;
  frameWidth: number;
  frameHeight: number;
  tightBounds: { x: number; y: number; width: number; height: number };
  contextBounds: { x: number; y: number; width: number; height: number };
  quality: { nameHeightPx: number; contrast: number; clipped: boolean; coloured: boolean; reason?: string };
  tightPng: string;
  contextPng: string;
}

export interface SourceSuggestionSplitInput {
  expectedReviewRevision: number;
  expectedGeometryRevision: number;
  regions: NameRegion[];
  noteAr?: string;
}

export interface SourceSuggestionSplitResult {
  parent: SourceTreeSuggestion;
  children: SourceTreeSuggestion[];
}

export interface SourceSuggestionMergeMember {
  id: string;
  expectedReviewRevision: number;
  expectedGeometryRevision: number;
}

export interface SourceSuggestionMergeInput {
  members: SourceSuggestionMergeMember[];
  region: NameRegion;
  noteAr?: string;
}

export interface SourceSuggestionMergeResult {
  merged: SourceTreeSuggestion;
  superseded: SourceTreeSuggestion[];
}

// The accuracy the review decisions imply. The count is reported beside the
// figure, because a percentage computed from a handful of suggestions is not a
// percentage.
export interface SourceSuggestionAccuracy {
  total: number;
  accepted: number;
  corrected: number;
  rejected: number;
  deferred: number;
  unchangedRate: number;
  measurable: boolean;
}

export type ReadingReason = "configured" | "disabled_by_policy" | "not_configured" | "local_reader_not_implemented" | "tool_missing" | "language_missing" | "temporarily_unavailable";
export interface ReadingCapabilities {
  mode: "off" | "local" | "hosted";
  localReader: { configured: boolean; ready: boolean; reason: ReadingReason; version: string; languages: string[]; tools: Array<{ name: string; available: boolean; version?: string }> };
  hostedReader: { enabled: boolean; configured: boolean; allowedForSource: boolean; ready: boolean; reason: ReadingReason; version: string };
}

export interface NameReadingRun {
 id: string;
 sourceFileId: string;
 status: "queued" | "running" | "partial" | "succeeded" | "failed" | "cancelled";
 stage: "queued" | "preparing" | "detecting" | "reading" | "complete";
 config: { rendererVersion: string; geometryVersion: string; localiserVersion: string; preprocessingVersion: string; readerVersion: string; engineVersion: string; readerMode: string; privacyPolicy: "local_only"; cropBudgetMs: number };
 pages: number; detected: number; named: number; unreadable: number; unavailable: number;
 manualReview: number; sourcePixelWarnings: number; completedUnits: number; failedUnits: number; totalUnits: number; cacheHits: number;
 timings: Record<string, number>; errorCode?: string; updatedAt: string;
}
export interface LocalNameReading {
 outcome: "readable" | "unreadable" | "reading_unavailable" | "manual_review";
 text: string;
 alternatives: string[];
 readerVersion: string;
 preprocessingVersion: string;
 variants: Array<{ variant: string; segmentation: number; rawText: string; engineScore?: number; outcome: string; errorCode?: string; durationMs: number; bytes: number }>;
 quality: { nameHeightPx: number; contrast: number; clipped: boolean; coloured: boolean; reason?: string };
 measuredAgreement: number;
}


export interface NameLexiconEntry { value: string; key: string; compactKey: string; particleKey: string; count: number; variants: string[]; variantsTruncated: boolean; }
export interface NameLexicon { revision: string; version: string; asOf: string; entries: NameLexiconEntry[]; totalOccurrences: number; totalSpellings: number; truncated: boolean; omittedEntries: number; invalidSpellings: number; }
export interface NameCandidatePreparation { id: string; signature: string; snapshot: SourceTreeSuggestionCandidateSnapshot[]; }
export interface NamePreparationContext {
 privacyPolicy?: string; judgeMode?: NameJudgeConfig["mode"]; judgeSample?: number;
 exposureId: string; reading: string; alternatives: string[];
 readers: Array<{ value: string; variant: string; readerVersion: string }>;
 lexicon: NameLexicon; versions: Record<string, string>; diagnostics: string[];
 eligible: boolean; eligibilityReason: string; firstExposedAt: string;
 canPrepare: boolean; preparation?: NameCandidatePreparation;
 /** كُنية القبيلة (plan 031-F): the reading carries a nisba the dictionary resolves to a tribe. A link, never a membership assertion. */
 tribalSuggestion?: { tribeId: string; tribeName: string; nisbaForm: string };
}
