package sourceprocessing

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestReadContactSheetPostsLayoutAndMapsCells(t *testing.T) {
	var received struct {
		SheetImageBase64 string `json:"sheet_image_base64"`
		Layout           struct {
			Rows    int      `json:"rows"`
			Columns int      `json:"columns"`
			CellIDs []string `json:"cell_ids"`
		} `json:"layout"`
	}
	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		if request.URL.Path != "/v1/vision/chart/read-sheet" {
			t.Errorf("unexpected path %s", request.URL.Path)
		}
		if err := json.NewDecoder(request.Body).Decode(&received); err != nil {
			t.Errorf("decode sheet request: %v", err)
		}
		writer.Header().Set("Content-Type", "application/json")
		_, _ = writer.Write([]byte(`{"readings":[
			{"cell_id":"a","status":"readable","text_ar":"محمد","alternatives":[],"uncertain_spans":[]},
			{"cell_id":"b","status":"unreadable","text_ar":"","alternatives":[],"uncertain_spans":[]}]}`))
	}))
	defer server.Close()

	provider := NewHTTPChartVisionProvider(server.URL)
	readings, err := provider.(SheetReadingProvider).ReadContactSheet(
		context.Background(), arabicSafeDotCrop(20).Pix, []string{"a", "b"})
	if err != nil {
		t.Fatal(err)
	}
	if len(readings) != 2 || readings[0].OccurrenceID != "a" || readings[0].TextAR != "محمد" || readings[1].Status != "unreadable" {
		t.Fatalf("cell mapping wrong: %+v", readings)
	}
	if received.Layout.Rows < 1 || received.Layout.Columns < 1 || len(received.Layout.CellIDs) != 2 {
		t.Fatalf("layout must be derived deterministically: %+v", received.Layout)
	}
	if received.SheetImageBase64 == "" {
		t.Fatal("sheet bytes must be sent")
	}
}

func TestReadContactSheetRejectsUnknownCellMapping(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		writer.Header().Set("Content-Type", "application/json")
		_, _ = writer.Write([]byte(`{"readings":[{"cell_id":"zz","status":"readable","text_ar":"محمد"}]}`))
	}))
	defer server.Close()
	provider := NewHTTPChartVisionProvider(server.URL)
	_, err := provider.(SheetReadingProvider).ReadContactSheet(context.Background(), arabicSafeDotCrop(20).Pix, []string{"a"})
	if err == nil {
		t.Fatal("an unknown cell mapping must be rejected")
	}
}
