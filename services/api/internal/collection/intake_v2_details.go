package collection

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	json "encoding/json/v2"
	"strconv"
	"strings"
)

func (s *Intake) localIntakeDetails(ctx context.Context, app string) (intakeObservation, string, error) {
	row, err := s.queries.HarvestIntakeDetails(ctx, app)
	if err != nil {
		return intakeObservation{}, "", err
	}
	o := observation{ID: row.ID, Hash: row.ContentHash, ObservedAt: row.ObservedAt.Time, Data: row.Data}
	var condition struct {
		Language string `json:"language"`
	}
	if json.Unmarshal([]byte(row.ConditionKey), &condition) != nil {
		return intakeObservation{}, "", errProtocol
	}
	if strings.HasPrefix(condition.Language, "zh") || condition.Language == "schinese" || condition.Language == "tchinese" {
		o.Scope.Locale = "zh-cn"
	}
	detail, err := normalizedSteamDetails(o)
	if err != nil || strconv.FormatUint(uint64(detail.AppID), 10) != app {
		return intakeObservation{}, "", errProtocol
	}
	digest := sha256.Sum256([]byte(row.ConditionKey))
	return intakeObservation{observation: o, detail: detail}, hex.EncodeToString(digest[:]), nil
}
