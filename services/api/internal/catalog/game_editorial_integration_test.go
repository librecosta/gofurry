//go:build integration

package catalog

import (
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

func TestGameEditorialAuthorityPostgreSQL(t *testing.T) {
	if *steamFactsYAML == "" {
		t.Skip("explicit isolated PostgreSQL YAML required")
	}
	cfg, err := platform.LoadConfig(*steamFactsYAML)
	ok(t, err)
	if cfg.Database == nil || cfg.Database.Host != "127.0.0.1" || !strings.HasSuffix(cfg.Database.Name, "_test") {
		t.Fatal("isolated loopback fixture required")
	}
	ctx := t.Context()
	pool, err := database.Open(ctx, *cfg.Database)
	ok(t, err)
	defer pool.Close()
	s := New(pool)
	key := uuid.NewV7().String()
	slug := "editorial-" + key
	website := "https://example.org/games/" + key
	input := GameInput{
		Editorial: Editorial{Slug: slug, Localizations: []Localization{{Locale: "en", Name: "Example Editorial Game"}}},
		Sources: []Source{
			{PlatformCode: "website", SourceURL: website, FreeDistribution: true},
			{PlatformCode: "other", SourceURL: website + "/demo", Demo: true, ChannelName: "Demo archive"},
			{PlatformCode: "google_play", SourceURL: "https://play.google.com/store/apps/details?id=dev.game." + strings.ReplaceAll(key, "-", "")},
		},
		Information: &GameInformation{RuntimePlatforms: []string{"mac", "web", "web"}, SupportedLanguages: []string{"zh-hans", "en", "EN"}},
	}
	game, err := s.CreateGame(ctx, input)
	ok(t, err)
	market := ChannelMarket{Region: cfg.Deployment.Region, Egress: strings.ToLower(cfg.Deployment.Region)}
	_, err = s.PublicGameProfile(ctx, market, game.PublicID, "en")
	want(t, err, ErrNotFound)
	game, err = publishCatalogGame(t, ctx, s, game)
	ok(t, err)
	read := func() GameProfile {
		t.Helper()
		p, err := s.PublicGameProfile(ctx, market, game.PublicID, "en")
		ok(t, err)
		return p
	}
	old := read()
	if old.ReleaseState != "unknown" || !old.FreeDistribution || !slices.Equal(old.RuntimePlatforms, []string{"macos", "web"}) ||
		!slices.Equal(old.SupportedLanguages, []string{"zh-Hans", "en"}) || len(old.SystemRequirements) != 0 {
		t.Fatalf("unexpected initial public projection: %+v", old)
	}
	dupe := input
	dupe.Sources = []Source{{PlatformCode: "google_play", SourceURL: input.Sources[2].SourceURL + "&hl=en"}}
	_, err = s.CreateGame(ctx, dupe)
	want(t, err, ErrConflict)
	nextSources := slices.Clone(input.Sources)
	nextSources[0].Delisted = true
	saved, err := s.SaveManagementGame(ctx, game.PublicID, GameManagementEdit{Revision: game.Revision, Localizations: input.Localizations,
		Sources: nextSources, Information: &GameInformation{RuntimePlatforms: []string{"web"}, DevelopmentEnded: true}})
	ok(t, err)
	preview, err := s.ManagementGame(ctx, game.PublicID)
	ok(t, err)
	if !preview.HasUnpublishedChanges || !preview.Information.DevelopmentEnded || read().DevelopmentEnded || !read().FreeDistribution {
		t.Fatal("editorial changes escaped their pending publication")
	}
	game.Revision = saved.Revision
	_, err = changeCatalogGame(t, ctx, s, game, "publish_changes", GamePublicationReview{Revision: saved.Revision,
		ConfirmRelevance: true, ContentRating: "sfw", PreviewToken: preview.PreviewToken})
	ok(t, err)
	now := read()
	if now.PublicID != game.PublicID || now.Slug != slug || !now.DevelopmentEnded || now.ServiceEnded || now.FreeDistribution {
		t.Fatalf("unexpected published lifecycle and availability: %+v", now)
	}
	for _, channel := range now.Sources {
		if channel.PlatformCode == "website" && (!channel.Delisted || channel.SourceURL != "") {
			t.Fatalf("delisted purchase action: %+v", channel)
		}
	}
	page, err := s.GameDirectory(ctx, market, ChannelCriteria{Locale: "en", Store: "google_play", System: "web", Keyword: "Example Editorial Game"})
	ok(t, err)
	if !slices.ContainsFunc(page.Items, func(card GameCard) bool { return card.PublicID == game.PublicID }) {
		t.Fatal("published non-Steam game missing from directory")
	}
}
