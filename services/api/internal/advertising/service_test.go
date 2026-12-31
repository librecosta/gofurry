package advertising

import (
	"errors"
	"testing"

	"github.com/librecosta/gofurry/services/api/internal/catalog"
)

func TestRetiredHomepagePlacement(t *testing.T) {
	for _, tc := range []struct {
		placement string
		want      error
	}{
		{"home.lead", catalog.ErrInvalid},
		{"sites.overview", catalog.ErrUnavailable},
	} {
		// The retired slot must be rejected before the service needs a database.
		_, err := (Service{}).Deliver(t.Context(), "en", []string{tc.placement})
		if !errors.Is(err, tc.want) {
			t.Errorf("Deliver(%q) = %v, want %v", tc.placement, err, tc.want)
		}
	}
}
