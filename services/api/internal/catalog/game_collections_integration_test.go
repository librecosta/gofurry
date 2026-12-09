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

func TestPublicCollectionsPostgreSQL(t *testing.T) {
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
	var games, collections []string
	defer func() {
		_, err := pool.Exec(context.Background(), "UPDATE game_collections SET status='archived' WHERE public_id=ANY($1)", collections)
		ok(t, err)
		_, err = pool.Exec(context.Background(), "UPDATE games SET status='archived',archived_at=now() WHERE public_id=ANY($1)", games)
		ok(t, err)
	}()
	assets := storage.New(platform.StorageConfig{PublicBaseURL: "https://cdn.example.org"})
	defer assets.Close()
	service := New(pool).WithAssets(assets)
	q := dbgen.New(pool)
	token := uuid.NewV7().String()
	manage := func(action string, apply func(context.Context, *Service) (ManagementResult, error)) ManagementResult {
		t.Helper()
		result, err := service.Manage(ctx, dbgen.RecordManagementOperationParams{RequestID: uuid.NewV7(),
			ActorID: uuid.NewV7(), ActorName: "Public collection fixture", ActorRole: "owner", Action: action},
			func(ctx context.Context, managed *Service, _ *dbgen.Queries) (ManagementResult, error) {
				return apply(ctx, managed)
			})
		ok(t, err)
		return result
	}
	var term string
	ok(t, pool.QueryRow(ctx, `SELECT code FROM game_taxonomy_terms t WHERE domain='genre' AND NOT EXISTS
		(SELECT 1 FROM game_channel_published g WHERE game_taxonomy_codes(g.published_information) @> ARRAY[t.code]) ORDER BY code LIMIT 1`).Scan(&term))

	createGame := func(name, slot, rating string) string {
		t.Helper()
		g, err := service.CreateGame(ctx, GameInput{
			Editorial:   Editorial{Localizations: []Localization{{Locale: "en", Name: name + token}, {Locale: "zh", Name: name + "溪谷" + token}}},
			Information: &GameInformation{Classification: &GameClassification{Primary: term}},
		})
		ok(t, err)
		games = append(games, g.PublicID)
		if slot != "" {
			key := fmt.Sprintf("games/images/%x.webp", sha256.Sum256([]byte(g.PublicID)))
			_, err := q.ReserveGameImage(ctx, dbgen.ReserveGameImageParams{ObjectKey: key, Width: 360, Height: 540})
			ok(t, err)
			ok(t, q.MarkGameImageReady(ctx, key))
			result := manage("game.asset_add", func(ctx context.Context, managed *Service) (ManagementResult, error) {
				return managed.AddEditorialGameAsset(ctx, g.PublicID, EditorialGameAsset{Revision: g.Revision, ObjectKey: key})
			})
			library, err := service.ManagementGameAssets(ctx, g.PublicID, GameAssetFilter{}, true)
			ok(t, err)
			result = manage("game.asset_presentation", func(ctx context.Context, managed *Service) (ManagementResult, error) {
				return managed.EditGameAssetPresentation(ctx, g.PublicID, GameAssetPresentationEdit{Revision: result.Revision,
					Locale: "und", Set: []GameAssetPlacement{{GameAssetPosition: GameAssetPosition{Slot: slot}, VersionID: library.Items[0].VersionID}}})
			})
			g.Revision = result.Revision
		}
		if rating != "" {
			preview, err := service.ManagementGame(ctx, g.PublicID)
			ok(t, err)
			manage("game.publish", func(ctx context.Context, managed *Service) (ManagementResult, error) {
				return managed.PublishManagementGame(ctx, g.PublicID, GamePublicationReview{
					Revision: g.Revision, ConfirmRelevance: true, ContentRating: rating, PreviewToken: preview.PreviewToken,
				})
			})
		}
		return g.PublicID
	}
	portrait := createGame("Portrait", "portrait", "sfw")
	autoCover := createGame("Landscape", "cover", "sfw")
	manualA := createGame("Fixed A", "cover", "sfw")
	manualB := createGame("Fixed B", "cover", "sfw")
	missing := createGame("Missing", "", "sfw")
	excluded := createGame("Excluded", "portrait", "sfw")
	hidden := createGame("Hidden", "", "")
	adult := createGame("Restricted", "cover", "nsfw")
	sourceKey := "composition/" + token
	_, err = pool.Exec(ctx, `INSERT INTO game_sources (id,game_id,platform_code,external_key,source_url)
		SELECT uuidv7(),id,'itch_io',$2,'https://composition.itch.io/'||$2 FROM games WHERE public_id=$1`, hidden, sourceKey)
	ok(t, err)

	makeCollection := func(en, zh string, members []string) CollectionRecord {
		t.Helper()
		localizations := []Localization{{Locale: "en", Name: en, Summary: token}}
		if zh != "" {
			localizations = append(localizations, Localization{Locale: "zh", Name: zh, Summary: "合集简介" + token})
		}
		row, err := service.CreateGameCollection(ctx, Editorial{Localizations: localizations})
		ok(t, err)
		collections = append(collections, row.PublicID)
		row, err = service.SetGameCollectionMembers(ctx, row.PublicID, row.Revision, members)
		ok(t, err)
		row, err = service.SetGameCollectionStatus(ctx, row.PublicID, row.Revision, Published)
		ok(t, err)
		return row
	}
	main := makeCollection("Zebra trail", "Alba trail", []string{missing, manualB, manualA, hidden})
	rules, excludes := []string{term}, []string{excluded}
	ruleEdit, err := service.SaveCollectionComposition(ctx, main.PublicID, CollectionCompositionEdit{Revision: main.Revision,
		Localizations: main.Localizations, Composition: CollectionConfiguration{Rules: rules, Manual: main.Members, Excluded: excludes}})
	ok(t, err)
	empty := makeCollection("Alba trail", "Zebra trail", []string{hidden})
	first := makeCollection("Luna trail", "", []string{portrait})
	latest := makeCollection("Luna trail", "", []string{portrait})
	ties := []string{first.PublicID, latest.PublicID}
	slices.Sort(ties)

	intl := ChannelMarket{Region: "INTL", Egress: "intl"}
	withMode := func(m ChannelMarket, mode string) (context.Context, func()) {
		t.Helper()
		if m.Region != "INTL" || mode != "NSFW" {
			return ctx, func() {}
		}
		tx, err := pool.Begin(ctx)
		ok(t, err)
		scoped, err := database.WithNSFWVisibility(ctx, tx)
		ok(t, err)
		return scoped, func() { _ = tx.Rollback(ctx) }
	}
	read := func(m ChannelMarket, filters ChannelCriteria) ChannelPage[CollectionCardSummary] {
		t.Helper()
		scoped, closeMode := withMode(m, filters.ContentMode)
		defer closeMode()
		page, err := service.GameCollections(scoped, m, filters)
		ok(t, err)
		return page
	}
	for _, mode := range []string{"SFW", "NSFW"} {
		visible := []string{missing, manualB, manualA, autoCover, portrait}
		if mode == "NSFW" {
			visible = append(visible, adult)
		}
		criteria := ChannelCriteria{Locale: "zh", Keyword: "Landscape溪谷" + token, ContentMode: mode}
		page := read(intl, criteria)
		if *page.Total != 1 || page.Items[0].MemberCount != int64(len(visible)) {
			t.Fatalf("visible count for %s: %+v", mode, page)
		}
		art := page.Items[0].PreviewGames
		if len(art) != 3 || art[0].PublicID != manualB || art[1].PublicID != manualA ||
			art[2].PublicID != portrait || art[0].Cover == nil || art[2].Portrait == nil {
			t.Fatalf("preview order for %s: %+v", mode, art)
		}
		for _, name := range []string{"Excluded", "Hidden"} {
			criteria.Keyword = name + token
			if page := read(intl, criteria); *page.Total != 0 || len(page.Items) != 0 {
				t.Fatalf("invisible member matched %q in %s", name, mode)
			}
		}
		criteria.Keyword = "Restricted" + token
		if found := read(intl, criteria); (*found.Total == 1) != (mode == "NSFW") {
			t.Fatalf("restricted member search in %s: %+v", mode, found)
		}
		criteria.Keyword = ""
		scoped, closeMode := withMode(intl, mode)
		detail, err := service.PublicGameCollection(scoped, intl, main.PublicID, criteria)
		closeMode()
		ok(t, err)
		if detail.MemberCount != int64(len(visible)) || len(detail.Members.Items) != len(visible) {
			t.Fatalf("detail disagrees with count in %s: %+v", mode, detail)
		}
		for _, member := range detail.Members.Items {
			if !slices.Contains(visible, member.PublicID) {
				t.Fatalf("unexpected detail member %s", member.PublicID)
			}
		}
	}
	for _, test := range []struct {
		sort, locale string
		want         []string
	}{
		{"published_desc", "en", []string{latest.PublicID, first.PublicID, empty.PublicID, main.PublicID}},
		{"members_desc", "en", append(append([]string{main.PublicID}, ties...), empty.PublicID)},
		{"members_asc", "en", append(append([]string{empty.PublicID}, ties...), main.PublicID)},
		{"name_asc", "en", append(append([]string{empty.PublicID}, ties...), main.PublicID)},
		{"name_asc", "zh", append(append([]string{main.PublicID}, ties...), empty.PublicID)},
		{"name_desc", "zh", append(append([]string{empty.PublicID}, ties...), main.PublicID)},
	} {
		criteria := ChannelCriteria{Locale: test.locale, Sort: test.sort, Keyword: token, Limit: 1}
		for i, id := range test.want {
			page := read(intl, criteria)
			if *page.Total != 4 || len(page.Items) != 1 || page.Items[0].PublicID != id {
				t.Fatalf("%s %s page %d: %+v, expected %s", test.locale, test.sort, i, page, id)
			}
			if id == empty.PublicID && (page.Items[0].MemberCount != 0 || len(page.Items[0].PreviewGames) != 0) {
				t.Fatal("the empty collection lost its zero count or gained a preview")
			}
			criteria.After = page.After
		}
		if criteria.After != "" {
			t.Fatal("last page has a cursor")
		}
	}

	criteria := ChannelCriteria{Locale: "en", Keyword: token, Limit: 1}
	criteria.After = read(intl, criteria).After
	criteria.ContentMode = "NSFW"
	scoped, closeMode := withMode(intl, "NSFW")
	_, err = service.GameCollections(scoped, intl, criteria)
	closeMode()
	want(t, err, ErrInvalid)
	cn := ChannelMarket{Region: "CN", Egress: "cn"}
	_, err = service.GameCollections(ctx, cn, criteria)
	want(t, err, ErrInvalid)
	criteria.After = read(cn, ChannelCriteria{Locale: criteria.Locale, Keyword: token, Limit: 1}).After
	read(cn, criteria) // an opt-in input remains in the CN SFW cursor scope

	members := ChannelCriteria{Locale: "en", Limit: 1}
	firstMember, err := service.PublicGameCollection(ctx, intl, main.PublicID, members)
	ok(t, err)
	members.After, members.ContentMode = firstMember.Members.After, "NSFW"
	scoped, closeMode = withMode(intl, "NSFW")
	_, err = service.PublicGameCollection(scoped, intl, main.PublicID, members)
	closeMode()
	want(t, err, ErrInvalid)
	members.ContentMode = "SFW"
	_, err = service.PublicGameCollection(ctx, intl, main.PublicID, members)
	ok(t, err)

	_, err = service.SaveCollectionComposition(ctx, main.PublicID, CollectionCompositionEdit{Revision: ruleEdit.Revision, Localizations: main.Localizations,
		Composition: CollectionConfiguration{Rules: rules, Manual: []string{manualA, manualB}, Excluded: excludes}})
	ok(t, err)
	reordered := read(intl, ChannelCriteria{Locale: "en", Keyword: "Zebra trail"})
	index := slices.IndexFunc(reordered.Items, func(item CollectionCardSummary) bool { return item.PublicID == main.PublicID })
	if len(reordered.Items) != 2 || index < 0 || len(reordered.Items[index].PreviewGames) == 0 ||
		reordered.Items[index].PreviewGames[0].PublicID != manualA {
		t.Fatalf("edited fixed order was ignored: %+v", reordered)
	}

	// The same read model serves pre-creation previews, drafts, and stored compositions.
	compositionName := []Localization{{Locale: "en", Name: "Composition " + token}}
	config := CollectionConfiguration{Rules: rules, Manual: []string{}, Excluded: []string{}}
	preview, err := service.ManagementCollectionMembers(ctx, "", config, CollectionMemberCriteria{})
	ok(t, err)
	if preview.Counts.SFW != 6 || preview.Counts.NSFW != 1 || preview.Counts.Automatic != 7 || preview.Counts.Effective != 7 {
		t.Fatalf("unexpected automation preview: %+v", preview.Counts)
	}
	save := func(id string, revision int64, cfg CollectionConfiguration) (ManagementResult, error) {
		return service.SaveCollectionComposition(ctx, id, CollectionCompositionEdit{
			Revision: revision, Localizations: compositionName, Composition: cfg,
		})
	}
	created, err := save("", 0, config)
	ok(t, err)
	collections = append(collections, created.Target)
	readMembers := func(criteria CollectionMemberCriteria) CollectionMemberPage {
		t.Helper()
		result, err := service.ManagementCollectionMembers(ctx, created.Target, CollectionConfiguration{}, criteria)
		ok(t, err)
		return result
	}
	if stored := readMembers(CollectionMemberCriteria{}); !slices.EqualFunc(stored.Items, preview.Items,
		func(a, b EffectiveCollectionMember) bool { return a.PublicID == b.PublicID && a.Source == b.Source }) || stored.Counts != preview.Counts {
		t.Fatalf("saved composition differs from preview: %+v", stored)
	}

	newGame := createGame("New published member", "", "nsfw")
	memberPage := readMembers(CollectionMemberCriteria{Keyword: newGame})
	if memberPage.Total != 1 || memberPage.Items[0].Source != "automatic" || memberPage.Counts.NSFW != 2 {
		t.Fatalf("normal publication did not add the new game: %+v", memberPage)
	}
	config.Manual = []string{newGame, hidden}
	changed, err := save(created.Target, created.Revision, config)
	ok(t, err) // A game joining the collection did not invalidate the editor's revision.
	page := readMembers(CollectionMemberCriteria{Source: "both"})
	if len(page.Items) != 1 || page.Items[0].PublicID != newGame || page.Items[0].Position == nil || *page.Items[0].Position != 1 ||
		page.Counts.Effective != 9 || page.Counts.SFW+page.Counts.NSFW != 8 {
		t.Fatalf("counting overlapping automatic/manual and draft games failed: %+v", page)
	}

	sourceMatch := readMembers(CollectionMemberCriteria{Keyword: "itch_io:" + sourceKey})
	if sourceMatch.Total != 1 || sourceMatch.Items[0].PublicID != hidden || sourceMatch.Items[0].Status != Draft {
		t.Fatalf("source search lost the unpublished pin: %+v", sourceMatch)
	}
	poster := readMembers(CollectionMemberCriteria{Keyword: adult})
	if poster.Total != 1 || poster.Items[0].Cover == nil {
		t.Fatalf("NSFW member without accessible admin thumbnail: %+v", poster)
	}

	// Changing the published taxonomy removes the automatic origin but preserves the pin.
	game, err := service.ManagementGame(ctx, newGame)
	ok(t, err)
	edit, err := service.SaveManagementGame(ctx, newGame, GameManagementEdit{
		Revision: game.Revision, Localizations: []Localization{{Locale: "en", Name: "New published member" + token}},
		Information: &GameInformation{Classification: &GameClassification{}},
	})
	ok(t, err)
	game, err = service.ManagementGame(ctx, newGame)
	ok(t, err)
	manage("game.publish_changes", func(ctx context.Context, managed *Service) (ManagementResult, error) {
		return managed.PublishManagementGameChanges(ctx, newGame, GamePublicationReview{
			Revision: edit.Revision, ConfirmRelevance: true, ContentRating: "nsfw", PreviewToken: game.PreviewToken,
		})
	})
	page = readMembers(CollectionMemberCriteria{Keyword: newGame})
	if len(page.Items) != 1 || page.Items[0].Source != "manual" {
		t.Fatalf("changing taxonomy removed manual membership: %+v", page)
	}
	config.Manual = []string{portrait}
	_, err = save(created.Target, created.Revision, config)
	want(t, err, ErrConflict)
	changed, err = save(created.Target, changed.Revision, config)
	ok(t, err)
	config.Manual = []string{}
	changed, err = save(created.Target, changed.Revision, config)
	ok(t, err)
	page = readMembers(CollectionMemberCriteria{Keyword: portrait})
	if len(page.Items) != 1 || page.Items[0].Source != "automatic" {
		t.Fatalf("unpinning removed automatic membership: %+v", page)
	}

	config.Excluded = []string{portrait}
	changed, err = save(created.Target, changed.Revision, config)
	ok(t, err)
	if page := readMembers(CollectionMemberCriteria{Keyword: portrait}); page.Total != 0 || page.Counts.Automatic != 7 {
		t.Fatalf("exclusions changed auto match counts or leaked into effective members: %+v", page)
	}
	config.Manual = []string{portrait}
	_, err = save(created.Target, changed.Revision, config)
	want(t, err, ErrInvalid)
	config.Manual = []string{}
	config.Excluded = []string{strings.Repeat("0", 16)}
	_, err = save(created.Target, changed.Revision, config)
	want(t, err, ErrInvalid)
	detail, err := service.ManagementCollectionComposition(ctx, created.Target)
	ok(t, err)
	if detail.Revision != changed.Revision || len(detail.Excluded) != 1 || detail.Excluded[0].PublicID != portrait ||
		!strings.HasPrefix(detail.Excluded[0].Name, "Portrait") || len(detail.Manual) != 0 {
		t.Fatalf("failed saves left partial data: %+v", detail)
	}
	config.Excluded = []string{}
	_, err = save(created.Target, changed.Revision, config)
	ok(t, err)
	for i := range 32 {
		createGame(fmt.Sprintf("Batch member %02d", i), "", "sfw")
	}
	firstPage := readMembers(CollectionMemberCriteria{})
	secondPage := readMembers(CollectionMemberCriteria{After: firstPage.Next})
	if len(firstPage.Items) != 30 || len(secondPage.Items) != 9 || firstPage.Total != 39 || secondPage.Total != 39 || secondPage.Next != "" || firstPage.Items[29].PublicID >= secondPage.Items[0].PublicID {
		t.Fatalf("pagination failed: %d/%d and totals %d/%d", len(firstPage.Items), len(secondPage.Items), firstPage.Total, secondPage.Total)
	}
	matching := readMembers(CollectionMemberCriteria{Keyword: "Batch member"})
	if matching.Total != 32 || matching.Counts.Manual != 0 || matching.Counts.Effective != 39 {
		t.Fatalf("matching counts were filtered or auto members materialized: %+v", matching.Counts)
	}
}
