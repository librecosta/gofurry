package catalog

import json "encoding/json/v2"

type Summary struct {
	PublicID      string         `json:"public_id"`
	Slug          string         `json:"slug"`
	Localizations []Localization `json:"localizations"`
}

func summary(id, slug string, localizations []byte) (Summary, error) {
	out := Summary{PublicID: id, Slug: slug}
	if err := json.Unmarshal(localizations, &out.Localizations); err != nil {
		return Summary{}, ErrUnavailable
	}
	return out, nil
}
