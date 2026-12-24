package evidence

import (
	"errors"
	"testing"
)

func TestNormalizeListFilterValidatesBoundsAndEnums(t *testing.T) {
	filter, err := normalizeListFilter(ListSourcesFilter{
		Query:            "  فاطمة  ",
		SourceType:       "book",
		Visibility:       "private",
		DependencyStatus: "derived",
		ProcessingStatus: "failed",
		Sort:             "citations",
		Limit:            500,
		Offset:           -5,
	})
	if err != nil {
		t.Fatalf("expected valid filter, got %v", err)
	}
	if filter.Query != "فاطمة" || filter.Limit != 200 || filter.Offset != 0 {
		t.Fatalf("unexpected normalized filter: %+v", filter)
	}

	for _, bad := range []ListSourcesFilter{
		{SourceType: "invalid_type"},
		{Visibility: "secret"},
		{DependencyStatus: "copied"},
		{ProcessingStatus: "exploded"},
		{Sort: "random"},
	} {
		if _, err := normalizeListFilter(bad); !errors.Is(err, ErrValidation) {
			t.Fatalf("expected ErrValidation for %+v, got %v", bad, err)
		}
	}
}

func TestDeleteConflictErrorWrapsErrConflict(t *testing.T) {
	err := &DeleteConflictError{Blocking: DeleteBlockingCounts{Claims: 2, Questions: 1}}
	if !errors.Is(err, ErrConflict) {
		t.Fatalf("expected DeleteConflictError to wrap ErrConflict")
	}
	conflict, ok := AsDeleteConflict(err)
	if !ok || conflict.Blocking.Total() != 3 {
		t.Fatalf("expected blocking total 3, got ok=%v total=%d", ok, conflict.Blocking.Total())
	}
}
