package catalog

import (
	"context"
	json "encoding/json/v2"
	"html"
	"slices"
	"strings"
	"time"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/editorial"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

type PublicGameRichDetails struct {
	SteamRichContent
	Locale   string `json:"locale"`
	Fallback bool   `json:"fallback"`
	Markdown bool   `json:"markdown,omitempty"`
}

func gameDescription(rows []dbgen.PublicGameSourceRichDetailsRow, game GamePresentation, assets *storage.Store, locale string) (*PublicGameRichDetails, error) {
	if !slices.ContainsFunc(game.Sources, func(source GameSourceSnapshot) bool { return source.Active }) {
		for _, language := range []string{locale, "en", "zh"} {
			for _, row := range game.Presentation {
				if row.Locale == language && strings.TrimSpace(row.Description) != "" {
					rendered, err := editorial.RenderMarkdown(row.Description, assets.GameImageURL)
					if err != nil {
						return nil, err
					}
					return &PublicGameRichDetails{SteamRichContent: SteamRichContent{About: &rendered},
						Locale: row.Locale, Fallback: row.Locale != locale, Markdown: true}, nil
				}
			}
		}
		return nil, nil
	}
	var result PublicGameRichDetails
	var information bool
	for _, row := range rows {
		if row.Requirements {
			break
		}
		var source SteamRichSource
		if err := json.Unmarshal(row.Payload, &source, json.RejectUnknownMembers(true)); err != nil {
			return nil, err
		}
		if !information {
			facts := reviewRichContent(SteamRichContent{Controller: source.Controller, RequiredAge: source.RequiredAge,
				Ratings: source.Ratings, Descriptors: source.Descriptors})
			result.Controller, result.RequiredAge, result.Ratings, result.Descriptors = facts.Controller, facts.RequiredAge, facts.Ratings, facts.Descriptors
			information = facts.Controller != nil || facts.RequiredAge != nil || len(facts.Ratings) != 0 || facts.Descriptors != nil
		}
		if result.About == nil {
			result.About = sourceGameDescription(source.SteamRichContent)
			if result.About != nil {
				result.Locale = "en"
				if row.Locale == "zh-cn" {
					result.Locale = "zh"
				}
				result.Fallback = result.Locale != locale
			}
		}
		if information && result.About != nil {
			break
		}
	}
	if result.About != nil || information {
		if result.Locale == "" {
			result.Locale = locale
		}
		return &result, nil
	}
	return nil, nil
}

func sourceGameDescription(content SteamRichContent) *string {
	reviewed := reviewRichContent(SteamRichContent{About: content.About, Detailed: content.Detailed})
	for _, body := range []*string{reviewed.About, reviewed.Detailed} {
		if body != nil && (strings.TrimSpace(richTextSummary(*body)) != "" || strings.Contains(*body, "<img ") || strings.Contains(*body, "<video ")) {
			return body
		}
	}
	return nil
}

type GameSystemRequirements struct {
	Platform        string            `json:"platform"`
	AppID           uint32            `json:"app_id"`
	Locale          string            `json:"locale"`
	Market          string            `json:"market"`
	Egress          string            `json:"egress_region"`
	ObservedAt      time.Time         `json:"observed_at"`
	ObservedVersion string            `json:"version"`
	Windows         *RichRequirements `json:"windows,omitempty"`
	MacOS           *RichRequirements `json:"macos,omitempty"`
	Linux           *RichRequirements `json:"linux,omitempty"`
}

func gameSystemRequirements(rows []dbgen.PublicGameSourceRichDetailsRow) ([]GameSystemRequirements, error) {
	var out []GameSystemRequirements
	for _, row := range rows {
		if !row.Requirements {
			continue
		}
		var raw SteamRichSource
		if err := json.Unmarshal(row.Payload, &raw, json.RejectUnknownMembers(true)); err != nil {
			return nil, err
		}
		reviewed := reviewRichContent(SteamRichContent{PC: raw.PC, Mac: raw.Mac, Linux: raw.Linux})
		reviewed.PC = nonemptyRequirements(reviewed.PC)
		reviewed.Mac = nonemptyRequirements(reviewed.Mac)
		reviewed.Linux = nonemptyRequirements(reviewed.Linux)
		if reviewed.PC == nil && reviewed.Mac == nil && reviewed.Linux == nil {
			continue
		}
		out = append(out, GameSystemRequirements{Platform: "steam", AppID: raw.AppID, Locale: row.Locale, Market: row.StoreCountry,
			Egress: row.EgressRegion, ObservedAt: row.ObservedAt.Time.UTC(), ObservedVersion: row.Ruleset,
			Windows: reviewed.PC, MacOS: reviewed.Mac, Linux: reviewed.Linux})
	}
	return out, nil
}

func readGameSourceRichDetails(ctx context.Context, q *dbgen.Queries, game GamePresentation, assets *storage.Store, locale, country, egress string) (*PublicGameRichDetails, []GameSystemRequirements, error) {
	rows, err := q.PublicGameSourceRichDetails(ctx, dbgen.PublicGameSourceRichDetailsParams{
		PublicID: game.PublicID, Language: steamLocale(locale), Country: country, Egress: egress,
	})
	if err != nil {
		return nil, nil, err
	}
	description, err := gameDescription(rows, game, assets, locale)
	if err != nil {
		return nil, nil, err
	}
	if game.restricted {
		// Neither embedded assets nor external anchors may survive into SSR or hydration.
		if description != nil && description.About != nil {
			text := html.EscapeString(richTextSummary(*description.About))
			description.About = &text
		}
		return description, nil, nil
	}
	requirements, err := gameSystemRequirements(rows)
	return description, requirements, err
}

func nonemptyRequirements(value *RichRequirements) *RichRequirements {
	if value == nil {
		return nil
	}
	if value.Minimum != nil && strings.TrimSpace(richTextSummary(*value.Minimum)) == "" {
		value.Minimum = nil
	}
	if value.Recommended != nil && strings.TrimSpace(richTextSummary(*value.Recommended)) == "" {
		value.Recommended = nil
	}
	if value.Minimum == nil && value.Recommended == nil {
		return nil
	}
	return value
}
