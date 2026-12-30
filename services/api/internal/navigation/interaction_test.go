package navigation

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"
)

type valkeyDenial string

func (e valkeyDenial) Error() string { return string(e) }
func (e valkeyDenial) ValkeyError()  {}

func TestInteractionFailure(t *testing.T) {
	for _, tc := range []struct {
		reason, cause error
		class, state  string
	}{
		{ErrInteractionWrite, &pgconn.PgError{Code: "42501", Message: "private SQL"}, "permission_denied", "42501"},
		{ErrInteractionWrite, &pgconn.PgError{Code: "23514", Detail: "private values"}, "postgres", "23514"},
		{ErrInteractionRead, fmt.Errorf("private lookup: %w", context.DeadlineExceeded), "timeout", ""},
		{ErrReservation, valkeyDenial("NOPERM private key"), "permission_denied", ""},
		{ErrReservation, context.DeadlineExceeded, "timeout", ""},
	} {
		f := interactionFailure(tc.reason, tc.cause)
		if !errors.Is(f, tc.reason) || f.Error() != tc.reason.Error() || f.Class != tc.class || f.SQLState != tc.state {
			t.Errorf("unexpected diagnostic for %s: %s %s %s", tc.reason, f, f.Class, f.SQLState)
		}
	}
}
