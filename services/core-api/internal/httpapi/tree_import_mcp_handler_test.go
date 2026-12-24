package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestTreeImportMCPLifecycle(t *testing.T) {
	h := newTreeImportMCPHandler(nil)

	callRPC := func(payload map[string]any) mcpJSONRPCResponse {
		t.Helper()
		b, _ := json.Marshal(payload)
		req := httptest.NewRequest(http.MethodPost, "/api/mcp/tree-import", bytes.NewReader(b))
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
		var out mcpJSONRPCResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Fatalf("decode rpc response: %v", err)
		}
		if out.Error != nil {
			t.Fatalf("unexpected rpc error: %+v", out.Error)
		}
		return out
	}

	// 1. tools/list exposes all 9 surgical tools
	listResp := callRPC(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
	tools := listResp.Result.(map[string]any)["tools"].([]any)
	if len(tools) != 9 {
		t.Fatalf("expected 9 MCP tools, got %d", len(tools))
	}

	// 2. start_import_session
	startResp := callRPC(map[string]any{
		"jsonrpc": "2.0",
		"id":      2,
		"method":  "tools/call",
		"params": map[string]any{
			"name":      "start_import_session",
			"arguments": map[string]any{"source_file_id": "00000000-0000-0000-0000-000000000001", "page_number": 1, "extractor_model": "gemini-2.5-pro"},
		},
	})
	sid := startResp.Result.(map[string]any)["structuredContent"].(map[string]any)["session_id"].(string)

	// 3. upsert_import_nodes
	upsertResp := callRPC(map[string]any{
		"jsonrpc": "2.0",
		"id":      3,
		"method":  "tools/call",
		"params": map[string]any{
			"name": "upsert_import_nodes",
			"arguments": map[string]any{
				"session_id": sid,
				"nodes": []map[string]any{
					{"id": "N012", "name": "جاسر", "node_type": "trunk", "x": 840, "y": 1740, "confidence": "high"},
					{"id": "M001", "name": "محمد", "parent_id": "N012", "node_type": "father", "x": 960, "y": 1420, "confidence": "high"},
				},
			},
		},
	})
	if int(upsertResp.Result.(map[string]any)["structuredContent"].(map[string]any)["node_count"].(float64)) != 2 {
		t.Fatalf("expected 2 upserted nodes")
	}

	// 4. validate_import_session
	valResp := callRPC(map[string]any{
		"jsonrpc": "2.0",
		"id":      4,
		"method":  "tools/call",
		"params": map[string]any{
			"name":      "validate_import_session",
			"arguments": map[string]any{"session_id": sid},
		},
	})
	if !valResp.Result.(map[string]any)["structuredContent"].(map[string]any)["valid"].(bool) {
		t.Fatalf("expected valid import session")
	}
}
