package httpapi

import (
	"encoding/json"
	"net/http"

	"github.com/SalehAlobaylan/dawha/services/core-api/internal/sourceprocessing"
)

// importTreeBundle handles POST /api/v1/source-files/{fileID}/import-tree-bundle (Plan 039 Phase 1).
func (h sourceProcessingHandler) importTreeBundle(w http.ResponseWriter, r *http.Request) {
	user, ok := h.requireUser(w, r)
	if !ok {
		return
	}
	var bundle sourceprocessing.TreeBundle
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<20)).Decode(&bundle); err != nil {
		writeSourceProcessingError(w, sourceprocessing.ErrValidation)
		return
	}
	result, err := h.Service.ImportTreeBundle(r.Context(), r.PathValue("fileID"), user.ID, bundle)
	if err != nil {
		writeSourceProcessingError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, result)
}
