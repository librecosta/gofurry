//go:build integration

package catalog

import (
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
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
	q := dbgen.New(pool)
	taxonomy, err := GameTaxonomy(ctx, q)
	ok(t, err)
	wantSizes := []int{22, 2, 17, 5, 15, 10, 6, 3, 5, 7}
	if len(taxonomy) != len(wantSizes) {
		t.Fatalf("taxonomy domains %d", len(taxonomy))
	}
	seen := map[string]bool{}
	for i, domain := range taxonomy {
		if len(domain.Terms) != wantSizes[i] || domain.Zh == "" || domain.En == "" {
			t.Fatalf("taxonomy domain %+v", domain)
		}
		for _, term := range domain.Terms {
			if seen[term.Code] || term.Zh == "" || term.En == "" {
				t.Fatalf("taxonomy term %+v", term)
			}
			seen[term.Code] = true
			if term.Code == "feral" && term.Zh != "纯兽" || term.Code == "transfur" && term.Zh != "兽化" {
				t.Fatalf("taxonomy label %+v", term)
			}
		}
	}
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
		Information: &GameInformation{RuntimePlatforms: []string{"mac", "web", "web"}, SupportedLanguages: []string{"zh-hans", "en", "EN"}, Classification: &GameClassification{Primary: "visual-novel", Secondary: "interactive-fiction", Tags: []string{"feral", "transfur"}}},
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
	if len(old.Taxonomy) != 4 || old.Taxonomy[0].Code != "visual-novel" || old.Taxonomy[0].Role != "primary" ||
		old.Taxonomy[1].Code != "interactive-fiction" || old.Taxonomy[1].Role != "secondary" || old.Taxonomy[2].Name != "Feral" {
		t.Fatalf("published taxonomy %+v", old.Taxonomy)
	}
	tags := []string{"farming", "open-world", "anthro", "feral", "wolf", "fox", "dog", "cat", "dragon", "avian",
		"bear", "cozy", "comedy", "mystery", "pvp", "co-op", "single-player", "online-multiplayer", "2d", "pixel"}
	tooManyTags := append(slices.Clone(tags), "horror")
	for _, bad := range []*GameClassification{
		{Primary: "wolf"}, {Secondary: "action"}, {Primary: "action", Secondary: "action"},
		{Tags: []string{"wolf", "wolf"}}, {Tags: []string{"indie"}}, {Tags: []string{"action"}},
		{Tags: tooManyTags}, {Primary: "simulation", Secondary: "management", Tags: tooManyTags},
	} {
		_, err = s.SaveManagementGame(ctx, game.PublicID, GameManagementEdit{Revision: game.Revision, Localizations: input.Localizations, Information: &GameInformation{Classification: bad}})
		want(t, err, ErrInvalid)
	}
	set, err := s.CreateGameCollection(ctx, Editorial{Slug: "selected-" + key, Localizations: []Localization{{Locale: "en", Name: "Selected"}}})
	ok(t, err)
	rule := []string{"farming"}
	_, err = s.EditManagementCollectionRules(ctx, set.PublicID, CollectionRulesEdit{Revision: set.Revision, Tags: &rule})
	ok(t, err)
	var derived int64
	ok(t, pool.QueryRow(ctx, "SELECT derived_membership_revision FROM game_collections WHERE public_id=$1", set.PublicID).Scan(&derived))
	assertMember := func(expected bool) {
		t.Helper()
		var included bool
		ok(t, pool.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM game_collection_effective_members WHERE collection_id=(SELECT id FROM game_collections WHERE public_id=$1) AND game_id=$2)", set.PublicID, game.ID).Scan(&included))
		if included != expected {
			t.Fatalf("collection membership %t", included)
		}
	}
	assertMember(false)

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
		Sources: nextSources, Information: &GameInformation{RuntimePlatforms: []string{"web"}, DevelopmentEnded: true,
			Classification: &GameClassification{Primary: "simulation", Secondary: "management", Tags: tags}}})
	ok(t, err)
	preview, err := s.ManagementGame(ctx, game.PublicID)
	ok(t, err)
	assertMember(false)
	if !slices.Equal(read().Taxonomy, old.Taxonomy) {
		t.Fatal("unpublished classification escaped")
	}
	slices.Sort(tags)
	if draft := preview.Information.Classification; draft == nil || draft.Primary != "simulation" ||
		draft.Secondary != "management" || !slices.Equal(draft.Tags, tags) {
		t.Fatalf("saved draft taxonomy %+v", draft)
	}
	if !preview.HasUnpublishedChanges || !preview.Information.DevelopmentEnded || read().DevelopmentEnded || !read().FreeDistribution {
		t.Fatal("editorial changes escaped their pending publication")
	}
	game.Revision = saved.Revision
	_, err = changeCatalogGame(t, ctx, s, game, "publish_changes", GamePublicationReview{Revision: saved.Revision,
		ConfirmRelevance: true, ContentRating: "sfw", PreviewToken: preview.PreviewToken})
	ok(t, err)
	now := read()
	assertMember(true)
	var nextDerived int64
	ok(t, pool.QueryRow(ctx, "SELECT derived_membership_revision FROM game_collections WHERE public_id=$1", set.PublicID).Scan(&nextDerived))
	if nextDerived <= derived {
		t.Fatal("publishing classification must advance the collection cursor revision")
	}
	if len(now.Taxonomy) != 22 || now.Taxonomy[0].Code != "simulation" || now.Taxonomy[0].Role != "primary" ||
		now.Taxonomy[1].Code != "management" || now.Taxonomy[1].Role != "secondary" {
		t.Fatalf("updated taxonomy %+v", now.Taxonomy)
	}
	for i, term := range now.Taxonomy[2:] {
		if term.Code != tags[i] || term.Role != "tag" {
			t.Fatalf("published feature tag %d = %+v, want %s", i, term, tags[i])
		}
	}

	if now.PublicID != game.PublicID || now.Slug != slug || !now.DevelopmentEnded || now.ServiceEnded || now.FreeDistribution {
		t.Fatalf("unexpected published lifecycle and availability: %+v", now)
	}
	for _, channel := range now.Sources {
		if channel.PlatformCode == "website" && (!channel.Delisted || channel.SourceURL != "") {
			t.Fatalf("delisted purchase action: %+v", channel)
		}
	}
	page, err := s.GameDirectory(ctx, market, ChannelCriteria{Locale: "en", Store: "google_play", System: "web", Genres: []string{"management"}, Tag: "farming", Keyword: "Example Editorial Game"})
	ok(t, err)
	if !slices.ContainsFunc(page.Items, func(card GameCard) bool { return card.PublicID == game.PublicID }) {
		t.Fatal("published non-Steam game missing from directory")
	}
}
