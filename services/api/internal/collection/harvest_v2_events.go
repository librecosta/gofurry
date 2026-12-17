package collection

import (
	"context"
	json "encoding/json/v2"
	"errors"
	"math"
	"strconv"
	"strings"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type v2EventKey struct {
	AnnouncementGID string `json:"announcement_gid"`
	Language        string `json:"language"`
}

func projectV2SteamEvent(ctx context.Context, q *dbgen.Queries, id uuid.UUID, result v2Result, bindings []dbgen.V2SteamGameBindingsRow) error {
	var condition v2EventKey
	if json.Unmarshal([]byte(result.ConditionKey), &condition, json.RejectUnknownMembers(true)) != nil || !decimalSteamID(condition.AnnouncementGID) {
		return errProtocol
	}
	language := int32(-1)
	if condition.Language != "unknown" {
		n, err := strconv.ParseInt(condition.Language, 10, 32)
		if err != nil || n < 0 || strconv.FormatInt(n, 10) != condition.Language {
			return errProtocol
		}
		language = int32(n)
	}
	if result.Section == "event_interactions" {
		return projectV2EventInteractions(ctx, q, result.Data, timestamp(result.ObservedAt), condition, language, bindings)
	}
	var article steamEvent
	if json.Unmarshal(result.Data, &article, json.RejectUnknownMembers(true)) != nil || article.AnnouncementGID != condition.AnnouncementGID ||
		(article.EventGID != "0" && !decimalSteamID(article.EventGID)) || !article.resolveAnnouncementURL(result.SourceKey) ||
		article.Language == nil && language >= 0 || article.Language != nil && *article.Language != int(language) ||
		article.LanguageState != "" || article.Comments != nil || article.VotesUp != nil || article.VotesDown != nil ||
		!validSteamEvent(article, "") {
		return errProtocol
	}
	metrics, metricsErr := q.GetCurrentHarvestV2Result(ctx, dbgen.GetCurrentHarvestV2ResultParams{
		Provider: "steam", SourceKey: result.SourceKey, Section: "event_interactions", ConditionKey: result.ConditionKey,
	})
	if metricsErr != nil && !errors.Is(metricsErr, pgx.ErrNoRows) {
		return metricsErr
	}
	observed := timestamp(result.ObservedAt)
	for _, b := range bindings {
		if b.Rebound && result.ObservedAt.Before(b.EffectiveFrom.Time) {
			continue
		}
		placement := article
		actualEgress := strings.ToLower(result.EgressRegion)
		egress := actualEgress
		identity, err := q.FindV2SteamEventIdentity(ctx, dbgen.FindV2SteamEventIdentityParams{
			GameSourceID: b.GameSourceID, AnnouncementGid: condition.AnnouncementGID, Language: language,
		})
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if err == nil {
			// Keep the editorial article ID and its original public market
			// placement. Native evidence still records the actual egress.
			placement.EventGID, egress = identity.EventGid, identity.EgressRegion
		}
		row := steamEventObservation{GameSourceID: b.GameSourceID, CollectionSourceID: b.CollectionSourceID,
			BindingID: b.BindingID, Namespace: "harvest-v2", ScopeKey: v2ScopeHash(result.ConditionKey), EgressRegion: egress,
			ObservationID: &id, ContentHash: result.ContentHash, ObservedAt: observed, ConfirmedAt: observed}
		if err := writeSteamEvent(ctx, q, row, pgtype.Text{}, steamEventPage{}, placement); err != nil {
			return err
		}
		if err := q.SetV2SteamEventEgress(ctx, dbgen.SetV2SteamEventEgressParams{
			GameSourceID: b.GameSourceID, AnnouncementGid: condition.AnnouncementGID, Language: language, ObservationID: id,
			Egress: pgtype.Text{String: actualEgress, Valid: true},
		}); err != nil {
			return err
		}
	}
	if metricsErr == nil {
		return projectV2EventInteractions(ctx, q, metrics.Data, metrics.ObservedAt, condition, language, bindings)
	}
	return nil
}

func projectV2EventInteractions(ctx context.Context, q *dbgen.Queries, data []byte, observed pgtype.Timestamptz, condition v2EventKey, language int32, bindings []dbgen.V2SteamGameBindingsRow) error {
	var metrics struct {
		Comments  *int `json:"comment_count"`
		VotesUp   *int `json:"vote_up_count"`
		VotesDown *int `json:"vote_down_count"`
	}
	if json.Unmarshal(data, &metrics, json.RejectUnknownMembers(true)) != nil ||
		metrics.Comments == nil && metrics.VotesUp == nil && metrics.VotesDown == nil {
		return errProtocol
	}
	for _, value := range []*int{metrics.Comments, metrics.VotesUp, metrics.VotesDown} {
		if value != nil && (*value < 0 || *value > math.MaxInt32) {
			return errProtocol
		}
	}
	for _, binding := range bindings {
		if binding.Rebound && observed.Time.Before(binding.EffectiveFrom.Time) {
			continue
		}
		if err := q.UpdateV2SteamEventInteractions(ctx, dbgen.UpdateV2SteamEventInteractionsParams{
			GameSourceID: binding.GameSourceID, AnnouncementGid: condition.AnnouncementGID, Language: language, Metrics: data, ObservedAt: observed,
		}); err != nil {
			return err
		}
	}
	return nil
}
