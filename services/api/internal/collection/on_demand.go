package collection

import (
	"bytes"
	"context"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"io"
	"net/http"
	"net/url"
	"time"
)

type OnDemandInput struct {
	SourceVersions map[string]int64 `json:"source_versions,omitempty"`
	History        bool             `json:"history,omitempty"`
	Execution      string           `json:"execution"`
	SourceKeys     []string         `json:"source_keys"`
	Kinds          []string         `json:"kinds,omitempty"`
	Refresh        bool             `json:"refresh,omitempty"`
	WebContent     bool             `json:"web_content,omitempty"`
}

type OnDemandStatus struct {
	InitialRequests map[string]string `json:"initial_requests,omitempty"`
	ID              string            `json:"id"`
	Provider        string            `json:"provider"`
	Execution       string            `json:"execution"`
	State           string            `json:"state"`
	ExpiresAt       time.Time         `json:"expires_at"`
	Items           []OnDemandWork    `json:"items"`
}

type OnDemandWork struct {
	RunID        string            `json:"run_id"`
	Kind         string            `json:"kind"`
	SourceKey    string            `json:"source_key"`
	Scope        map[string]string `json:"scope"`
	State        string            `json:"state"`
	Reason       string            `json:"reason,omitempty"`
	Reused       bool              `json:"reused"`
	Worker       string            `json:"worker,omitempty"`
	EgressGroup  string            `json:"egress_group,omitempty"`
	ActualRegion string            `json:"actual_region,omitempty"`
	ActualSet    string            `json:"actual_set,omitempty"`
	FailureStage string            `json:"failure_stage,omitempty"`
	Redispatched bool              `json:"redispatched,omitempty"`
	StartedAt    *time.Time        `json:"started_at,omitempty"`
	EndedAt      *time.Time        `json:"finished_at,omitempty"`
}

func (s OnDemandStatus) Done() bool {
	return s.State == "completed" || s.State == "partial" || s.State == "failed" || s.State == "expired"
}

type PrefillSection struct {
	Section    string         `json:"section"`
	Condition  string         `json:"condition_key"`
	ObservedAt time.Time      `json:"observed_at"`
	Data       jsontext.Value `json:"data"`
}

func (s *V2Consumer) productRequest(ctx context.Context, method, provider, path string, query url.Values, input, output any) error {
	var data []byte
	if input != nil {
		var err error
		data, err = json.Marshal(input)
		if err != nil {
			return errProtocol
		}
	}
	target := s.base + "/internal/v2/product/" + provider + path
	if len(query) != 0 {
		target += "?" + query.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, method, target, bytes.NewReader(data))
	if err != nil {
		return errProtocol
	}
	req.Header.Set("Authorization", "Bearer "+s.token)
	req.Header.Set("Accept", "application/json")
	if input != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := s.http.Do(req)
	if err != nil {
		return errNetwork
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK && res.StatusCode != http.StatusAccepted && res.StatusCode != http.StatusNoContent {
		_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
		return remoteStatus(res.StatusCode)
	}
	if output == nil {
		return nil
	}
	const limit = 8 << 20
	body, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil {
		return errNetwork
	}
	if len(body) > limit || json.Unmarshal(body, output) != nil {
		return errProtocol
	}
	return nil
}

func (s *V2Consumer) RequestCollection(ctx context.Context, provider string, in OnDemandInput) (OnDemandStatus, error) {
	var status OnDemandStatus
	err := s.productRequest(ctx, http.MethodPost, provider, "/collection-requests", nil, in, &status)
	if err == nil && status.Done() {
		s.Wake()
	}
	return status, err
}

func (s *V2Consumer) CollectionStatus(ctx context.Context, provider, id string) (OnDemandStatus, error) {
	var status OnDemandStatus
	err := s.productRequest(ctx, http.MethodGet, provider, "/collection-requests/"+id, nil, nil, &status)
	if err == nil && (status.Execution == "manual" || status.Execution == "initial") && status.Done() {
		s.Wake()
	}
	return status, err
}

func (s *V2Consumer) PrefillSections(ctx context.Context, provider, id, source string) ([]PrefillSection, error) {
	var sections []PrefillSection
	err := s.productRequest(ctx, http.MethodGet, provider, "/collection-requests/"+id+"/prefill", url.Values{"source": {source}}, nil, &sections)
	return sections, err
}

func (s *V2Consumer) Wake() {
	select {
	case s.wake <- struct{}{}:
	default:
	}
}

func OnDemandHTTPStatus(err error) int {
	var status remoteStatus
	if errors.As(err, &status) {
		return int(status)
	}
	return http.StatusBadGateway
}

func (s *V2Consumer) EventHistory(ctx context.Context, app string) (map[string]string, error) {
	var status map[string]string
	err := s.productRequest(ctx, http.MethodGet, "steam", "/event-history", url.Values{"source": {app}}, nil, &status)
	return status, err
}
