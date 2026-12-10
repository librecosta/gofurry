package catalog

import (
	"bytes"
	json "encoding/json/v2"
	"slices"

	"github.com/jackc/pgx/v5/pgtype"
)

type steamFactRule struct {
	kind  string
	codes []string
}

const steamReleasePlanChanged = "game_release_plan_changed"

var steamFactRules = map[string]steamFactRule{
	"free":    {"free", []string{"game_became_free", "game_became_paid"}},
	"windows": {"windows", []string{"windows_support_added", "windows_support_removed"}},
	"mac":     {"mac", []string{"mac_support_added", "mac_support_removed"}},
	"linux":   {"linux", []string{"linux_support_added", "linux_support_removed"}},
	"release": {"release", []string{"game_became_available", "game_availability_withdrawn", steamReleasePlanChanged}},
}

var steamPriceChanges = []string{"game_price_state_changed", "game_price_decreased", "game_price_increased",
	"game_discount_started", "game_discount_ended", "game_discount_changed"}

func knownSteamChange(code string) bool {
	if slices.Contains(steamPriceChanges, code) || code == "game_price_currency_changed" {
		return true
	}
	for _, rule := range steamFactRules {
		if slices.Contains(rule.codes, code) {
			return true
		}
	}
	return false
}

func (d steamFactRule) factCodes(before, after []byte) ([]string, error) {
	if bytes.Equal(before, after) {
		return nil, nil
	}
	if d.kind != "release" {
		var a, b bool
		if err := json.Unmarshal(before, &a); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(after, &b); err != nil {
			return nil, err
		}
		if a == b {
			return nil, nil
		}
		if b {
			return []string{d.codes[0]}, nil
		}
		return []string{d.codes[1]}, nil
	}
	var a, b SteamReleaseFact
	if err := json.Unmarshal(before, &a); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(after, &b); err != nil {
		return nil, err
	}
	switch {
	case a.State == "upcoming" && b.State == "available":
		return []string{d.codes[0]}, nil
	case a.State == "available" && b.State == "upcoming":
		return []string{d.codes[1]}, nil
	case a.State == "upcoming" && b.State == "upcoming" && a.Precision != "unknown" && b.Precision != "unknown" &&
		a.Precision != "none" && b.Precision != "none" &&
		(a.Precision != b.Precision || a.WindowStart != b.WindowStart || a.WindowEnd != b.WindowEnd):
		return []string{d.codes[2]}, nil
	}
	return nil, nil
}

type SteamPriceFact struct {
	Currency string `json:"currency"`
	State    string `json:"state"`
	Original *int64 `json:"original,omitempty"`
	Final    *int64 `json:"final,omitempty"`
	Discount *int32 `json:"discount,omitempty"`
}

func priceFact(currency, state string, original, final pgtype.Int8, discount pgtype.Int4) SteamPriceFact {
	v := SteamPriceFact{Currency: currency, State: state, Original: amount(original), Final: amount(final)}
	if discount.Valid {
		v.Discount = &discount.Int32
	}
	return v
}

func priceChangeCodes(a, b SteamPriceFact) []string {
	if a.Currency != b.Currency {
		return nil
	}
	var changes []string
	if a.State != b.State {
		changes = append(changes, "game_price_state_changed")
	}
	if a.Final != nil && b.Final != nil {
		if *b.Final < *a.Final {
			changes = append(changes, "game_price_decreased")
		}
		if *b.Final > *a.Final {
			changes = append(changes, "game_price_increased")
		}
	}
	if a.Discount != nil && b.Discount != nil && *a.Discount != *b.Discount {
		switch {
		case *a.Discount == 0:
			changes = append(changes, "game_discount_started")
		case *b.Discount == 0:
			changes = append(changes, "game_discount_ended")
		default:
			changes = append(changes, "game_discount_changed")
		}
	}
	return changes
}
