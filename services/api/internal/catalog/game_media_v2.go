package catalog

import (
	json "encoding/json/v2"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

type GameSelectedImage struct {
	Origin GameMediaOrigin `json:"origin"`
	ID     string          `json:"id"`
	Type   string          `json:"asset_type"`
	Family string          `json:"asset_family"`
	Slot   string          `json:"source_slot"`
	URL    string          `json:"url"`
	Asset  *SteamAsset     `json:"asset,omitempty"`
}

type GameSelectedScreenshot struct {
	Origin GameMediaOrigin `json:"origin"`
	SteamScreenshot
}

type GameSelectedMovie struct {
	Origin GameMediaOrigin `json:"origin"`
	SteamMovie
}

func mediaOrigin(row dbgen.GameSourceMedium) (out GameMediaOrigin, err error) {
	if row.ObservationID == nil || !row.ContentHash.Valid {
		return out, ErrUnavailable
	}
	out = GameMediaOrigin{
		GameSourceID: row.GameSourceID, CollectionSourceID: row.CollectionSourceID, BindingID: row.BindingID, Namespace: row.Namespace,
		Capability: row.Capability, OutputSchema: row.OutputSchema, Locale: row.Locale, StoreCountry: row.StoreCountry,
		EgressRegion: row.EgressRegion, RequestedEgressRegion: row.RequestedEgressRegion, ScopeKey: row.ScopeKey,
		ObservationID: *row.ObservationID, ContentHash: row.ContentHash.String, Ruleset: row.Ruleset,
		ObservedAt: row.ObservedAt.Time.UTC(), ConfirmedAt: row.ConfirmedAt.Time.UTC(),
	}
	if row.TargetID != nil {
		out.TargetID = *row.TargetID
	}
	return out, nil
}

func mediaCandidate(row dbgen.GameSourceMedium) (out GameMediaCandidateV2, err error) {
	out.State = row.State
	out.GameMediaOrigin, err = mediaOrigin(row)
	if err != nil {
		return out, err
	}
	switch row.Capability {
	case "steam.details":
		err = json.Unmarshal(row.Payload, &out.Media, json.RejectUnknownMembers(true))
	case "steam.assets":
		err = json.Unmarshal(row.Payload, &out.Assets, json.RejectUnknownMembers(true))
	default:
		err = ErrUnavailable
	}
	return out, err
}
