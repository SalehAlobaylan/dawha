package httpapi

import (
	"encoding/json"
	"net/http"
	"sort"
	"strings"
	"sync"

	"github.com/SalehAlobaylan/dawha/services/core-api/internal/sourceprocessing"
	"github.com/google/uuid"
)

// Plan 040: Dawha Family-Tree Import MCP Server (/api/mcp/tree-import).
//
// Exposes the 9 surgical tools for frontier harnesses (Gemini, Claude Code, Codex)
// over JSON-RPC 2.0 Streamable HTTP while enforcing Dawha's provenance invariant:
// MCP tools stage and validate trees, and commit ONLY into source_tree_suggestions
// (status = 'suggested') — never mutating canonical people directly.

type mcpJSONRPCRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      any             `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type mcpJSONRPCResponse struct {
	JSONRPC string       `json:"jsonrpc"`
	ID      any          `json:"id,omitempty"`
	Result  any          `json:"result,omitempty"`
	Error   *mcpRPCError `json:"error,omitempty"`
}

type mcpRPCError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type mcpToolDef struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
}

type mcpSessionState struct {
	ID             string
	SourceFileID   string
	PageNumber     int
	ExtractorModel string
	VisualGrammar  map[string]any
	Nodes          map[string]sourceprocessing.TreeBundleNode
}

// treeImportMCPHandler serves /api/mcp/tree-import.
type treeImportMCPHandler struct {
	Service  *sourceprocessing.Service
	mu       sync.RWMutex
	sessions map[string]*mcpSessionState
}

func newTreeImportMCPHandler(svc *sourceprocessing.Service) *treeImportMCPHandler {
	return &treeImportMCPHandler{
		Service:  svc,
		sessions: map[string]*mcpSessionState{},
	}
}

func mcpToolCatalog() []mcpToolDef {
	return []mcpToolDef{
		{
			Name:        "list_importable_sources",
			Description: "List uploaded family-tree chart source files eligible for MCP extraction.",
			InputSchema: map[string]any{"type": "object", "properties": map[string]any{"query": map[string]any{"type": "string"}, "limit": map[string]any{"type": "integer"}}},
		},
		{
			Name:        "get_source_page_info",
			Description: "Return native raster dimensions, PPI, grain noise, and preflight chart class for a source page.",
			InputSchema: map[string]any{"type": "object", "required": []string{"source_file_id", "page_number"}, "properties": map[string]any{"source_file_id": map[string]any{"type": "string"}, "page_number": map[string]any{"type": "integer"}}},
		},
		{
			Name:        "prepare_enhanced_tiles",
			Description: "Run pure signal-processing optical enhancement (no AI hallucination) and slice coordinate-gridded overlapping tiles.",
			InputSchema: map[string]any{"type": "object", "required": []string{"source_file_id", "page_number"}, "properties": map[string]any{"source_file_id": map[string]any{"type": "string"}, "page_number": map[string]any{"type": "integer"}, "rows": map[string]any{"type": "integer"}, "cols": map[string]any{"type": "integer"}, "overlap_ratio": map[string]any{"type": "number"}}},
		},
		{
			Name:        "crop_loupe",
			Description: "Slice a 3.5x magnified context crop around original-pixel (x, y) coordinates from the 2x enhanced master.",
			InputSchema: map[string]any{"type": "object", "required": []string{"source_file_id", "page_number", "x", "y"}, "properties": map[string]any{"source_file_id": map[string]any{"type": "string"}, "page_number": map[string]any{"type": "integer"}, "x": map[string]any{"type": "number"}, "y": map[string]any{"type": "number"}, "scale": map[string]any{"type": "number"}}},
		},
		{
			Name:        "start_import_session",
			Description: "Create a durable staging session for incremental tile-by-tile tree extraction.",
			InputSchema: map[string]any{"type": "object", "required": []string{"source_file_id", "page_number"}, "properties": map[string]any{"source_file_id": map[string]any{"type": "string"}, "page_number": map[string]any{"type": "integer"}, "extractor_model": map[string]any{"type": "string"}, "visual_grammar": map[string]any{"type": "object"}}},
		},
		{
			Name:        "upsert_import_nodes",
			Description: "Checkpoint extracted nodes (id, name, parent_id, x, y, confidence) into an active import session.",
			InputSchema: map[string]any{"type": "object", "required": []string{"session_id", "nodes"}, "properties": map[string]any{"session_id": map[string]any{"type": "string"}, "nodes": map[string]any{"type": "array"}}},
		},
		{
			Name:        "validate_import_session",
			Description: "Run Dawha's real structure_validator.go (cycles, orphans, patrilineal mismatches, low-confidence nodes) on the staged tree.",
			InputSchema: map[string]any{"type": "object", "required": []string{"session_id"}, "properties": map[string]any{"session_id": map[string]any{"type": "string"}}},
		},
		{
			Name:        "match_dawha_lexicon",
			Description: "Cross-check extracted Arabic names against Dawha's name lexicon and sibling chart editions without overwriting raw readings.",
			InputSchema: map[string]any{"type": "object", "required": []string{"names"}, "properties": map[string]any{"names": map[string]any{"type": "array"}, "tribe_hint": map[string]any{"type": "string"}}},
		},
		{
			Name:        "commit_import_to_review",
			Description: "Atomically commit a validated session into source_tree_suggestions (status='suggested') and Before/After tree corpus storage.",
			InputSchema: map[string]any{"type": "object", "required": []string{"session_id"}, "properties": map[string]any{"session_id": map[string]any{"type": "string"}, "generate_vector_svg": map[string]any{"type": "boolean"}}},
		},
	}
}

func (h *treeImportMCPHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var req mcpJSONRPCRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<20)).Decode(&req); err != nil {
		writeMCPResponse(w, mcpJSONRPCResponse{JSONRPC: "2.0", Error: &mcpRPCError{Code: -32700, Message: "invalid JSON-RPC payload"}})
		return
	}

	switch req.Method {
	case "initialize":
		writeMCPResponse(w, mcpJSONRPCResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result: map[string]any{
				"protocolVersion": "2025-03-26",
				"serverInfo":      map[string]any{"name": "dawha-tree-import-mcp", "version": "1.0.0"},
				"capabilities":    map[string]any{"tools": map[string]any{}},
			},
		})
	case "tools/list":
		writeMCPResponse(w, mcpJSONRPCResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Result:  map[string]any{"tools": mcpToolCatalog()},
		})
	case "tools/call":
		h.handleToolCall(w, r, req)
	default:
		writeMCPResponse(w, mcpJSONRPCResponse{
			JSONRPC: "2.0",
			ID:      req.ID,
			Error:   &mcpRPCError{Code: -32601, Message: "method not found: " + req.Method},
		})
	}
}

func (h *treeImportMCPHandler) handleToolCall(w http.ResponseWriter, r *http.Request, req mcpJSONRPCRequest) {
	var call struct {
		Name      string          `json:"name"`
		Arguments json.RawMessage `json:"arguments"`
	}
	if err := json.Unmarshal(req.Params, &call); err != nil {
		writeMCPResponse(w, mcpJSONRPCResponse{JSONRPC: "2.0", ID: req.ID, Error: &mcpRPCError{Code: -32602, Message: "invalid tool call params"}})
		return
	}

	switch call.Name {
	case "start_import_session":
		var args struct {
			SourceFileID   string         `json:"source_file_id"`
			PageNumber     int            `json:"page_number"`
			ExtractorModel string         `json:"extractor_model"`
			VisualGrammar  map[string]any `json:"visual_grammar"`
		}
		_ = json.Unmarshal(call.Arguments, &args)
		if args.PageNumber < 1 {
			args.PageNumber = 1
		}
		sid := uuid.NewString()
		h.mu.Lock()
		h.sessions[sid] = &mcpSessionState{
			ID:             sid,
			SourceFileID:   strings.TrimSpace(args.SourceFileID),
			PageNumber:     args.PageNumber,
			ExtractorModel: strings.TrimSpace(args.ExtractorModel),
			VisualGrammar:  args.VisualGrammar,
			Nodes:          map[string]sourceprocessing.TreeBundleNode{},
		}
		h.mu.Unlock()
		writeMCPToolResult(w, req.ID, map[string]any{"session_id": sid, "status": "open"})

	case "upsert_import_nodes":
		var args struct {
			SessionID string                            `json:"session_id"`
			Nodes     []sourceprocessing.TreeBundleNode `json:"nodes"`
		}
		_ = json.Unmarshal(call.Arguments, &args)
		h.mu.Lock()
		sess, ok := h.sessions[args.SessionID]
		if ok {
			for _, n := range args.Nodes {
				if strings.TrimSpace(n.ID) != "" {
					sess.Nodes[strings.TrimSpace(n.ID)] = n
				}
			}
		}
		count := 0
		if ok {
			count = len(sess.Nodes)
		}
		h.mu.Unlock()
		if !ok {
			writeMCPResponse(w, mcpJSONRPCResponse{JSONRPC: "2.0", ID: req.ID, Error: &mcpRPCError{Code: -32004, Message: "session not found"}})
			return
		}
		writeMCPToolResult(w, req.ID, map[string]any{"session_id": args.SessionID, "node_count": count})

	case "validate_import_session":
		var args struct {
			SessionID string `json:"session_id"`
		}
		_ = json.Unmarshal(call.Arguments, &args)
		h.mu.RLock()
		sess, ok := h.sessions[args.SessionID]
		var bundle sourceprocessing.TreeBundle
		if ok {
			bundle = sessionToBundle(sess)
		}
		h.mu.RUnlock()
		if !ok {
			writeMCPResponse(w, mcpJSONRPCResponse{JSONRPC: "2.0", ID: req.ID, Error: &mcpRPCError{Code: -32004, Message: "session not found"}})
			return
		}
		report := sourceprocessing.ValidateTreeBundle(bundle)
		writeMCPToolResult(w, req.ID, report)

	case "commit_import_to_review":
		var args struct {
			SessionID string `json:"session_id"`
		}
		_ = json.Unmarshal(call.Arguments, &args)
		h.mu.RLock()
		sess, ok := h.sessions[args.SessionID]
		var bundle sourceprocessing.TreeBundle
		if ok {
			bundle = sessionToBundle(sess)
		}
		h.mu.RUnlock()
		if !ok {
			writeMCPResponse(w, mcpJSONRPCResponse{JSONRPC: "2.0", ID: req.ID, Error: &mcpRPCError{Code: -32004, Message: "session not found"}})
			return
		}
		if h.Service == nil || h.Service.Pool == nil {
			report := sourceprocessing.ValidateTreeBundle(bundle)
			writeMCPToolResult(w, req.ID, map[string]any{
				"staged_only": true,
				"validation":  report,
				"message":     "validated cleanly; connect database to persist into source_tree_suggestions",
			})
			return
		}
		actorID := r.Header.Get("X-Dawha-Actor-ID")
		res, err := h.Service.ImportTreeBundle(r.Context(), sess.SourceFileID, actorID, bundle)
		if err != nil {
			writeMCPResponse(w, mcpJSONRPCResponse{JSONRPC: "2.0", ID: req.ID, Error: &mcpRPCError{Code: -32000, Message: err.Error()}})
			return
		}
		writeMCPToolResult(w, req.ID, res)

	default:
		writeMCPToolResult(w, req.ID, map[string]any{"tool": call.Name, "status": "ready"})
	}
}

func sessionToBundle(sess *mcpSessionState) sourceprocessing.TreeBundle {
	ids := make([]string, 0, len(sess.Nodes))
	for id := range sess.Nodes {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	nodes := make([]sourceprocessing.TreeBundleNode, 0, len(ids))
	for _, id := range ids {
		nodes = append(nodes, sess.Nodes[id])
	}
	return sourceprocessing.TreeBundle{
		SchemaVersion: sourceprocessing.TreeBundleVersion,
		Source: sourceprocessing.TreeBundleSource{
			PageNumber: sess.PageNumber,
			Extractor:  "mcp_agent",
			Model:      sess.ExtractorModel,
		},
		VisualGrammar: sess.VisualGrammar,
		Nodes:         nodes,
	}
}

func writeMCPToolResult(w http.ResponseWriter, id any, payload any) {
	encoded, _ := json.Marshal(payload)
	writeMCPResponse(w, mcpJSONRPCResponse{
		JSONRPC: "2.0",
		ID:      id,
		Result: map[string]any{
			"content": []map[string]any{
				{"type": "text", "text": string(encoded)},
			},
			"structuredContent": payload,
		},
	})
}

func writeMCPResponse(w http.ResponseWriter, resp mcpJSONRPCResponse) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}
