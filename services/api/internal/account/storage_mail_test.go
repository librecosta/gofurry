package account

import (
	"testing"

	identity "github.com/librecosta/identity-go"
)

func TestStorageMailBoundaries(t *testing.T) {
	for _, tc := range []struct {
		calls    int32
		attempt  int16
		decision identity.SubmissionOutcome
		err      error
		state    string
		next     int16
	}{
		{1, 1, identity.Accepted, nil, "accepted", 1},
		{1, 1, identity.Rejected, nil, "failed", 1},
		{1, 1, identity.Unknown, nil, "unknown", 1},
		{1, 1, identity.Deferred, nil, "retry", 1},
		{1, 1, identity.Retry, nil, "retry", 2},
		{3, 3, identity.Retry, nil, "failed", 3},
		{6, 2, identity.Deferred, nil, "failed", 2},
		{1, 1, "", identity.ErrRateLimited, "retry", 1},
		{1, 1, "", identity.ErrForbidden, "failed", 1},
		{1, 1, "", identity.ErrCredentials, "failed", 1},
		{1, 1, "", identity.ErrUncertain, "reconciling", 1},
		{6, 1, "", identity.ErrUncertain, "unknown", 1},
	} {
		f := mailResult(tc.calls, tc.attempt, identity.Submission{Outcome: tc.decision}, tc.err)
		if f.Result != tc.state || f.NextAttempt != tc.next || (f.DelaySeconds > 0) != (f.Result == "retry" || f.Result == "reconciling") {
			t.Errorf("%+v: %+v", tc, f)
		}
	}
}
