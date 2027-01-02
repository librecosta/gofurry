//go:build integration

package catalog

import (
	"context"
	"crypto/sha256"
	"fmt"
	"slices"
	"strings"
	"testing"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/storage"
)

func TestEditorialGameMediaPostgreSQL(t *testing.T) {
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
	store := storage.New(platform.StorageConfig{PublicBaseURL: "https://cdn.example.org"})
	defer store.Close()
	s := New(pool).WithAssets(store)
	q := dbgen.New(pool)
	key := fmt.Sprintf("games/images/%x.webp", sha256.Sum256([]byte(uuid.NewV7().String())))
	_, err = q.ReserveGameImage(ctx, dbgen.ReserveGameImageParams{ObjectKey: key, Width: 360, Height: 540})
	ok(t, err)
	_, err = s.CreateGame(ctx, GameInput{Editorial: Editorial{
		Slug:          "markdown-unready-" + uuid.NewV7().String(),
		Localizations: []Localization{{Locale: "en", Name: "Unready image", Description: "![Image](" + key + ")"}},
	}})
	want(t, err, ErrGameDescriptionImage)
	ok(t, q.MarkGameImageReady(ctx, key))
	game, err := s.CreateGame(ctx, GameInput{Editorial: Editorial{
		Slug:          "editorial-media-" + uuid.NewV7().String(),
		Localizations: []Localization{{Locale: "en", Name: "Editorial Media"}, {Locale: "zh", Name: "独立素材"}},
	}})
	ok(t, err)
	edit := func(action string, apply func(context.Context, *Service) (ManagementResult, error)) {
		t.Helper()
		result, err := s.Manage(ctx, dbgen.RecordManagementOperationParams{RequestID: uuid.NewV7(),
			ActorID: uuid.NewV7(), ActorName: "editorial-media-test", ActorRole: "owner", Action: action},
			func(ctx context.Context, managed *Service, _ *dbgen.Queries) (ManagementResult, error) {
				return apply(ctx, managed)
			})
		ok(t, err)
		game.Revision = result.Revision
	}
	edit("game.asset_add", func(ctx context.Context, managed *Service) (ManagementResult, error) {
		return managed.AddEditorialGameAsset(ctx, game.PublicID, EditorialGameAsset{Revision: game.Revision, ObjectKey: key})
	})
	library, err := s.ManagementGameAssets(ctx, game.PublicID, GameAssetFilter{}, true)
	ok(t, err)
	if len(library.Items) != 1 || library.Items[0].GameSourceID != nil || library.Items[0].PlatformCode != "editorial" {
		t.Fatalf("invalid editorial asset: %+v", library.Items)
	}
	beforePlacement := game.Revision
	edit("game.asset_presentation", func(ctx context.Context, managed *Service) (ManagementResult, error) {
		placements := []GameAssetPlacement{}
		for _, slot := range []string{"cover", "portrait", "background", "gallery"} {
			placements = append(placements, GameAssetPlacement{GameAssetPosition: GameAssetPosition{Slot: slot}, AssetID: library.Items[0].ID})
		}
		return managed.EditGameAssetPresentation(ctx, game.PublicID, GameAssetPresentationEdit{Revision: game.Revision, Locale: "und", Set: placements})
	})
	if game.Revision <= beforePlacement {
		t.Fatal("changed publication artwork did not invalidate the reviewed revision")
	}
	_, err = changeCatalogGame(t, ctx, s, game, "publish", GamePublicationReview{Revision: beforePlacement, ContentRating: "sfw"})
	want(t, err, ErrConflict)
	description := "    preserved indent\n\n**Editorial description** <script>\n\n![Cover][image]\n\n[image]: " + key
	edit("game.edit", func(ctx context.Context, managed *Service) (ManagementResult, error) {
		return managed.SaveManagementGame(ctx, game.PublicID, GameManagementEdit{Revision: game.Revision,
			Localizations: []Localization{{Locale: "en", Name: "Editorial Media", Description: description}, {Locale: "zh", Name: "独立素材"}}})
	})
	refs, err := q.AssetReferences(ctx, []string{key})
	ok(t, err)
	if len(refs) != 2 || !slices.ContainsFunc(refs, func(ref dbgen.AssetReferencesRow) bool { return ref.Kind == "game_draft_content" }) {
		t.Fatalf("draft asset references: %+v", refs)
	}
	market := ChannelMarket{}
	_, err = s.PublicGameProfile(ctx, market, game.PublicID, "en")
	want(t, err, ErrNotFound)
	_, err = publishCatalogGame(t, ctx, s, game)
	ok(t, err)
	for _, locale := range []string{"en", "zh"} {
		profile, err := s.PublicGameProfile(ctx, market, game.PublicID, locale)
		ok(t, err)
		image := store.GameImageURL(key)
		gallery := profile.Gallery
		if gallery == nil || gallery.Cover == nil || gallery.Portrait == nil || gallery.Background == nil ||
			gallery.Portrait.Full != image || gallery.Background.Full != image || len(gallery.Items) != 1 {
			t.Fatalf("shared presentation for %s: %+v", locale, gallery)
		}
		if profile.PublishedDetails == nil || !profile.PublishedDetails.Markdown || profile.PublishedDetails.About == nil ||
			strings.Contains(*profile.PublishedDetails.About, "<script>") ||
			!strings.Contains(*profile.PublishedDetails.About, "<strong>Editorial description</strong>") ||
			!strings.Contains(*profile.PublishedDetails.About, "<pre><code>preserved indent") ||
			!strings.Contains(*profile.PublishedDetails.About, image) {
			t.Fatalf("published description for %s: %+v", locale, profile.PublishedDetails)
		}
	}
	refs, err = q.AssetReferences(ctx, []string{key})
	ok(t, err)
	if len(refs) != 3 || !slices.ContainsFunc(refs, func(ref dbgen.AssetReferencesRow) bool { return ref.Kind == "game_published_content" }) {
		t.Fatalf("published asset references: %+v", refs)
	}
}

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
	wantSizes := []int{23, 2, 20, 6, 49, 12, 7, 3, 5, 8}
	if len(taxonomy) != len(wantSizes) {
		t.Fatalf("taxonomy domains %d", len(taxonomy))
	}
	type label struct{ domain, zh, en string }
	seen := map[string]label{}
	for i, domain := range taxonomy {
		if len(domain.Terms) != wantSizes[i] || domain.Zh == "" || domain.En == "" {
			t.Fatalf("taxonomy domain %+v", domain)
		}
		for _, term := range domain.Terms {
			if _, exists := seen[term.Code]; exists || term.Zh == "" || term.En == "" {
				t.Fatalf("taxonomy term %+v", term)
			}
			seen[term.Code] = label{domain.Code, term.Zh, term.En}
		}
	}
	for code, want := range map[string]label{
		"flight-simulation": {"genre", "飞行模拟", "Flight Simulation"},
		"mustelids":         {"species", "鼬科", "Mustelids"},
		"bovids":            {"species", "牛科", "Bovids"},
		"other-species":     {"species", "其他物种", "Other Species"},
		"level-based":       {"gameplay", "关卡制", "Level-Based"},
		"collectathon":      {"gameplay", "收集马拉松", "Collectathon"},
		"real-time":         {"gameplay", "即时制", "Real-Time"},
		"parkour":           {"gameplay", "跑酷", "Parkour"},
		"hardcore":          {"gameplay", "硬核", "Hardcore"},
		"corruption":        {"themes", "腐化", "Corruption"},
		"brutal":            {"moods", "残酷", "Brutal"},
		"retro":             {"art-style", "复古", "Retro"},
		"feral":             {"character", "纯兽", "Feral"},
		"transfur":          {"themes", "兽化", "Transformation"},
		"investigation":     {"gameplay", "调查推理", "Investigation"},
		"detective":         {"themes", "侦探", "Detective"},
		"rts":               {"gameplay", "即时战略", "Real-Time Strategy"},
		"vr":                {"play-mode", "虚拟现实", "VR"},
	} {
		if got := seen[code]; got != want {
			t.Fatalf("taxonomy %s = %+v, want %+v", code, got, want)
		}
	}
	key := uuid.NewV7().String()
	slug := "editorial-" + key
	website := "https://example.org/games/" + key
	input := GameInput{
		Editorial: Editorial{Slug: slug, Localizations: []Localization{{Locale: "en", Name: "Example Editorial Game"}}},
		Sources: []Source{
			{PlatformCode: "website", SourceURL: website, FreeDistribution: true},
			{PlatformCode: "other", SourceURL: website + "/store", ChannelName: "Alternative store"},
			{PlatformCode: "google_play", SourceURL: "https://play.google.com/store/apps/details?id=dev.game." + strings.ReplaceAll(key, "-", "")},
		},
		Information: &GameInformation{RuntimePlatforms: []string{"mac", "web", "web"}, SupportedLanguages: []string{"zh-hans", "en", "EN"}, Classification: &GameClassification{Primary: "visual-novel", Secondary: "interactive-fiction", Tags: []string{"feral", "transfur"}}},
	}
	game, err := s.CreateGame(ctx, input)
	ok(t, err)
	market := ChannelMarket{}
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
	tags := []string{"investigation", "detective", "survivors-like", "incremental", "rts", "turn-based-tactics", "vr", "farming", "dragon", "avian",
		"bear", "cozy", "comedy", "mystery", "pvp", "co-op", "single-player", "online-multiplayer", "2d", "pixel"}
	tooManyTags := append(slices.Clone(tags), "horror")
	for _, bad := range []*GameClassification{
		{Primary: "rts"}, {Secondary: "action"}, {Primary: "action", Secondary: "action"},
		{Tags: []string{"wolf", "wolf"}}, {Tags: []string{"indie"}}, {Tags: []string{"action"}},
		{Tags: tooManyTags}, {Primary: "simulation", Secondary: "management", Tags: tooManyTags},
	} {
		_, err = s.SaveManagementGame(ctx, game.PublicID, GameManagementEdit{Revision: game.Revision, Localizations: input.Localizations, Information: &GameInformation{Classification: bad}})
		want(t, err, ErrInvalid)
	}
	set, err := s.CreateGameCollection(ctx, Editorial{Slug: "selected-" + key, Localizations: []Localization{{Locale: "en", Name: "Selected"}}})
	ok(t, err)
	rule := []string{"investigation"}
	_, err = s.SaveCollectionComposition(ctx, set.PublicID, CollectionCompositionEdit{Revision: set.Revision,
		Localizations: set.Localizations, Composition: CollectionConfiguration{Rules: rule, Manual: []string{}, Excluded: []string{}}})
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
	_, err = changeCatalogGame(t, ctx, s, game, "publish_changes", GamePublicationReview{Revision: game.Revision, ContentRating: "sfw"})
	want(t, err, ErrConflict)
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
		ContentRating: "sfw"})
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
	index := slices.IndexFunc(page.Items, func(card GameCard) bool { return card.PublicID == game.PublicID })
	if index < 0 {
		t.Fatal("published non-Steam game missing from directory")
	}
	discovery, err := s.ReadDiscovery(ctx, dbgen.New(pool), market, "en", []string{game.PublicID})
	featured := discovery.Featured
	ok(t, err)
	if len(featured) != 1 {
		t.Fatal("published game missing from homepage")
	}
	home, directory := featured[0], page.Items[index]
	if !slices.Equal(home.Systems, []string{"web"}) || !slices.Equal(home.Systems, directory.Systems) ||
		!slices.Equal(home.Genres, directory.Genres) || !slices.Equal(home.EditorialTags, directory.EditorialTags) ||
		home.FreeDistribution != directory.FreeDistribution || !slices.Equal(home.Platforms, directory.Platforms) {
		t.Fatalf("homepage and directory card metadata differ: %+v vs %+v", home, directory)
	}
	if !slices.ContainsFunc(home.Platforms, func(source Source) bool { return source.ChannelName == "Alternative store" }) ||
		!slices.ContainsFunc(home.Platforms, func(source Source) bool { return source.Delisted && source.SourceURL == "" }) {
		t.Fatalf("missing store name or exposed delisted destination: %+v", home.Platforms)
	}
}

func TestEditorialCandidatesPostgreSQL(t *testing.T) {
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
	service := New(pool)
	saved, err := service.ManagementHomepageEditorial(ctx)
	ok(t, err)
	var candidates []string
	for i := range 35 {
		g, err := service.CreateGame(ctx, GameInput{Editorial: Editorial{Slug: "pick-" + uuid.NewV7().String(), Localizations: []Localization{{Locale: "en", Name: fmt.Sprintf("Candidate %d", i)}}}})
		ok(t, err)
		if i != 9 {
			g, err = publishCatalogGame(t, ctx, service, g)
			ok(t, err)
			if i == 1 || i == 3 || i == 5 {
				_, err = pool.Exec(ctx, "UPDATE games SET content_rating='nsfw' WHERE id=$1", g.ID)
				ok(t, err)
			}
		}
		candidates = append(candidates, g.PublicID)
	}
	ids := candidates[:25]

	all := make([]string, 51)
	for i := range all {
		slug := "site-" + uuid.NewV7().String()
		id := NewPublicID()
		all[i] = id
		rating := "sfw"
		if i == 1 || i == 3 {
			rating = "nsfw"
		}
		_, err = pool.Exec(ctx, `INSERT INTO sites(id,public_id,slug,status,published_at,first_published_at,content_rating,primary_category)
 VALUES(uuidv7(),$1,$2,'published',now(),now(),$3,'community')`, id, slug, rating)
		ok(t, err)
	}
	sites := all[:26]
	channel, err := service.ManagementSiteFeatures(ctx)
	ok(t, err)
	if _, err = service.SaveSiteFeatures(ctx, SiteFeaturesEdit{Revision: channel.Revision, FeaturedSites: sites[:13]}); err != ErrInvalid {
		t.Fatal("accepted more than twelve Sites channel picks")
	}
	_, err = service.SaveSiteFeatures(ctx, SiteFeaturesEdit{Revision: channel.Revision, FeaturedSites: sites[:12]})
	ok(t, err)
	sitePreview, err := service.PreviewEditorial(ctx, "channel-sites", sites[:12])
	ok(t, err)
	if !slices.Equal(sitePreview.SFW, []string{sites[0], sites[2], sites[4], sites[5], sites[6], sites[7]}) || !slices.Equal(sitePreview.NSFW, sites[:6]) {
		t.Fatal(sitePreview)
	}
	edit := HomepageEditorialEdit{Revision: saved.Revision, FeaturedGames: ids[:6], FeaturedSites: sites}
	result, err := service.SaveHomepageEditorial(ctx, edit)
	ok(t, err)
	if _, err = service.SaveHomepageEditorial(ctx, edit); err != ErrConflict {
		t.Fatal("stale revision")
	}
	edit.Revision = result.Revision
	for _, invalid := range [][]string{append(slices.Clone(ids), "0000000000000001"), {ids[0], ids[0]}} {
		edit.FeaturedGames = invalid
		if _, err = service.SaveHomepageEditorial(ctx, edit); err != ErrInvalid {
			t.Fatal("invalid list accepted")
		}
	}
	preview, err := service.PreviewEditorial(ctx, "games", ids)
	ok(t, err)
	if !slices.Equal(preview.SFW, append([]string{ids[0], ids[2], ids[4], ids[6], ids[7], ids[8]}, ids[10:]...)) || !slices.Equal(preview.NSFW, append(slices.Clone(ids[:9]), ids[10:]...)) {
		t.Fatal(preview)
	}
	short, err := service.PreviewEditorial(ctx, "games", ids[9:])
	ok(t, err)
	if !slices.Equal(short.NSFW, ids[10:]) || !slices.Equal(short.SFW, ids[10:]) {
		t.Fatal(short)
	}
	allSites, err := service.PreviewEditorial(ctx, "sites", sites)
	ok(t, err)
	if len(allSites.SFW) != 24 || !slices.Equal(allSites.NSFW, sites) {
		t.Fatal("homepage site picks truncated")
	}
	edit.FeaturedGames = ids
	result, err = service.SaveHomepageEditorial(ctx, edit)
	ok(t, err)
	for _, locale := range []string{"en", "zh"} {
		discovery, e := service.ReadDiscovery(ctx, dbgen.New(pool), ChannelMarket{}, locale, ids)
		cards := discovery.Featured
		ok(t, e)
		if len(cards) != 16 {
			t.Fatal(len(cards))
		}
		for i, card := range cards {
			if card.Systems == nil || card.Platforms == nil {
				t.Fatal("homepage card missing systems or distribution channels")
			}
			if card.PublicID != preview.SFW[i] {
				t.Fatal("preview mismatch")
			}
		}
	}
	siteCards, err := dbgen.New(pool).PublicHomepageSites(ctx, sites)
	ok(t, err)
	if len(siteCards) != 24 || !strings.Contains(string(siteCards[23]), sites[25]) {
		t.Fatal("SFW selection must fill the last position after filtering")
	}
	tx, err := pool.Begin(ctx)
	ok(t, err)
	defer tx.Rollback(context.Background())
	nsfw, err := database.WithNSFWVisibility(ctx, tx)
	ok(t, err)
	q := dbgen.New(tx)
	siteCards, err = q.PublicHomepageSites(nsfw, sites)
	ok(t, err)
	discovery, err := service.ReadDiscovery(nsfw, q, ChannelMarket{}, "en", ids)
	ok(t, err)
	if len(siteCards) != 24 || !strings.Contains(string(siteCards[23]), sites[23]) ||
		len(discovery.Featured) != 16 || discovery.Featured[15].PublicID != preview.NSFW[15] {
		t.Fatal("NSFW selection must preserve order and cap both lists")
	}
	ok(t, tx.Rollback(ctx))

	edit = HomepageEditorialEdit{Revision: result.Revision, FeaturedSites: all[:48], FeaturedGames: candidates[:32]}
	result, err = service.SaveHomepageEditorial(ctx, edit)
	ok(t, err)
	edit.Revision = result.Revision
	for _, invalid := range []HomepageEditorialEdit{
		{edit.Revision, all[:49], candidates[:32]},
		{edit.Revision, all[:48], candidates[:33]},
	} {
		if _, err = service.SaveHomepageEditorial(ctx, invalid); err != ErrInvalid {
			t.Fatal("oversized edit accepted")
		}
	}

	// Simulate a saved arrangement from before the limits were introduced.
	_, err = pool.Exec(ctx, "UPDATE homepage_editorial SET featured_sites=$1, featured_games=$2 WHERE singleton", all[:50], candidates[:34])
	ok(t, err)
	edit.FeaturedSites, edit.FeaturedGames = slices.Clone(all[:50]), slices.Clone(candidates[:34])
	edit.FeaturedSites[0] = all[50]
	if _, err = service.SaveHomepageEditorial(ctx, edit); err != ErrInvalid {
		t.Fatal("new pick accepted in oversized list")
	}
	edit.FeaturedSites[0] = all[0]
	slices.Reverse(edit.FeaturedSites)
	edit.FeaturedGames = edit.FeaturedGames[:33]
	result, err = service.SaveHomepageEditorial(ctx, edit)
	ok(t, err)
	edit.Revision = result.Revision
	edit.FeaturedGames = []string{}
	edit.FeaturedSites = []string{}
	_, err = service.SaveHomepageEditorial(ctx, edit)
	ok(t, err)
	cleared, err := service.ManagementHomepageEditorial(ctx)
	ok(t, err)
	if len(cleared.FeaturedSites)+len(cleared.FeaturedGames) != 0 {
		t.Fatal("featured items retained after clear")
	}
}
