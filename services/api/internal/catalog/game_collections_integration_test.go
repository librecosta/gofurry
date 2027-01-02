//go:build integration

package catalog

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	json "encoding/json/v2"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"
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

	createGame := func(name, slot, rating string, sharedObject ...string) string {
		t.Helper()
		g, err := service.CreateGame(ctx, GameInput{
			Editorial:   Editorial{Localizations: []Localization{{Locale: "en", Name: name + token}, {Locale: "zh", Name: name + "溪谷" + token}}},
			Information: &GameInformation{Classification: &GameClassification{Primary: term}},
		})
		ok(t, err)
		games = append(games, g.PublicID)
		if slot != "" {
			key := fmt.Sprintf("games/images/%x.webp", sha256.Sum256([]byte(g.PublicID)))
			if len(sharedObject) > 0 {
				key = sharedObject[0]
			} else {
				_, err := q.ReserveGameImage(ctx, dbgen.ReserveGameImageParams{ObjectKey: key, Width: 360, Height: 540})
				ok(t, err)
				ok(t, q.MarkGameImageReady(ctx, key))
			}
			result := manage("game.asset_add", func(ctx context.Context, managed *Service) (ManagementResult, error) {
				return managed.AddEditorialGameAsset(ctx, g.PublicID, EditorialGameAsset{Revision: g.Revision, ObjectKey: key})
			})
			library, err := service.ManagementGameAssets(ctx, g.PublicID, GameAssetFilter{}, true)
			ok(t, err)
			result = manage("game.asset_presentation", func(ctx context.Context, managed *Service) (ManagementResult, error) {
				asset := library.Items[0].ID
				placements := []GameAssetPlacement{{GameAssetPosition: GameAssetPosition{Slot: slot}, AssetID: asset}}
				if rating == "nsfw" {
					for position := range int64(publicGalleryPageSize + 1) {
						placements = append(placements, GameAssetPlacement{GameAssetPosition: GameAssetPosition{Slot: "gallery", Position: position}, AssetID: asset})
					}
				}
				return managed.EditGameAssetPresentation(ctx, g.PublicID, GameAssetPresentationEdit{Revision: result.Revision,
					Locale: "und", Set: placements})
			})
			g.Revision = result.Revision
		}
		if rating != "" {
			manage("game.publish", func(ctx context.Context, managed *Service) (ManagementResult, error) {
				return managed.PublishManagementGame(ctx, g.PublicID, GamePublicationReview{
					Revision: g.Revision, ContentRating: rating,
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

	intl := ChannelMarket{Egress: "intl"}
	withMode := func(m ChannelMarket, mode string) (context.Context, func()) {
		t.Helper()
		if m.Country == "cn" || mode != "NSFW" {
			return ctx, func() {}
		}
		tx, err := pool.Begin(ctx)
		ok(t, err)
		scoped, err := database.WithNSFWVisibility(ctx, tx)
		ok(t, err)
		return scoped, func() { _ = tx.Rollback(ctx) }
	}
	t.Run("published_gallery_and_related_visibility", func(t *testing.T) {
		limited, err := service.PublicGameProfile(ctx, intl, adult, "en")
		ok(t, err)
		if !limited.Restricted || limited.PublicID != adult || !slices.ContainsFunc(limited.Localizations, func(l Localization) bool {
			return l.Locale == "en" && l.Name == "Restricted"+token
		}) {
			t.Fatal("published restricted profile lost its public identity")
		}
		if limited.Gallery != nil || limited.SteamFacts != nil || limited.Interactions || len(limited.News.Items) != 0 || len(limited.Related) != 0 {
			t.Fatal("restricted profile exposed private sections")
		}
		_, err = service.PublicGameProfile(ctx, intl, hidden, "en")
		want(t, err, ErrNotFound)
		scoped, closeMode := withMode(intl, "NSFW")
		defer closeMode()
		_, err = service.PublicGameProfile(scoped, intl, hidden, "en")
		want(t, err, ErrNotFound)
		profile, err := service.PublicGameProfile(scoped, intl, adult, "en")
		ok(t, err)
		if profile.Restricted || profile.Gallery == nil || profile.Gallery.Cover == nil || len(profile.Gallery.Items) != publicGalleryPageSize || profile.Gallery.Next == "" {
			t.Fatalf("initial published gallery: %+v", profile.Gallery)
		}
		page, err := service.PublicGameGallery(scoped, adult, "en", profile.Gallery.Next)
		ok(t, err)
		if len(page.Items) != 1 || page.Items[0].Position != publicGalleryPageSize || page.Items[0].Full != profile.Gallery.Cover.Full || page.Next != "" {
			t.Fatalf("next gallery page: %+v", page)
		}
		_, err = service.PublicGameGallery(ctx, adult, "en", profile.Gallery.Next)
		want(t, err, ErrInvalid)
		for _, mode := range []context.Context{ctx, scoped} {
			related, err := service.PublicGameProfile(mode, intl, portrait, "en")
			ok(t, err)
			visible := slices.ContainsFunc(related.Related, func(game RelatedGame) bool { return game.PublicID == adult })
			if visible != (database.PublicMode(mode) == "NSFW") {
				t.Fatalf("related games disagree with %s visibility", database.PublicMode(mode))
			}
		}
	})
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
	cn := ChannelMarket{Country: "cn", Egress: "cn"}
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
	invalid := CollectionConfiguration{Rules: []string{}, RulesExclude: rules, Manual: []string{}, Excluded: []string{}}
	if _, err := service.ManagementCollectionMembers(ctx, "", invalid, CollectionMemberCriteria{}); err != ErrInvalid {
		t.Fatalf("only exclusions: %v", err)
	}
	required := config
	required.Rules, required.RulesAll = []string{}, rules
	onlyAll, err := service.ManagementCollectionMembers(ctx, "", required, CollectionMemberCriteria{})
	ok(t, err)
	if onlyAll.Counts.Automatic != 7 {
		t.Fatalf("all-only rule: %+v", onlyAll.Counts)
	}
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
	t.Run("legacy OR requires explicit conversion", func(t *testing.T) {
		old, err := save("", 0, config)
		ok(t, err)
		collections = append(collections, old.Target)
		// Represent the migrated historical condition without changing any game.
		_, err = pool.Exec(ctx, `UPDATE game_collection_taxonomy_rules SET match_kind='legacy'
    WHERE collection_id=(SELECT id FROM game_collections WHERE public_id=$1)`, old.Target)
		ok(t, err)
		_, err = pool.Exec(ctx, `INSERT INTO game_collection_taxonomy_rules(collection_id,code,match_kind)
    SELECT id,'wolf','legacy' FROM game_collections WHERE public_id=$1`, old.Target)
		ok(t, err)
		record, err := service.ManagementCollectionComposition(ctx, old.Target)
		ok(t, err)
		if !record.Legacy || len(record.Rules) != 2 {
			t.Fatal("legacy marker missing")
		}
		stored, err := service.ManagementCollectionMembers(ctx, old.Target, CollectionConfiguration{}, CollectionMemberCriteria{Keyword: token})
		ok(t, err)
		if stored.Total != 7 {
			t.Fatalf("legacy membership %d", stored.Total)
		}
		oldEditor := config
		oldEditor.Rules = record.Rules
		_, err = save(old.Target, record.Revision, oldEditor)
		want(t, err, ErrInvalid)
		grouped := oldEditor
		grouped.RulesAll = []string{}
		grouped.RulesExclude = []string{"cat"}
		grouped.Manual = []string{manualA}
		preview, err := service.ManagementCollectionMembers(ctx, "", grouped, CollectionMemberCriteria{})
		ok(t, err)
		if preview.Total != 1 || preview.Counts.Manual != 1 || preview.Items[0].PublicID != manualA {
			t.Fatalf("grouped preview: %+v", preview.Counts)
		}
		_, err = save(old.Target, record.Revision, grouped)
		ok(t, err)
		after, err := service.ManagementCollectionMembers(ctx, old.Target, CollectionConfiguration{}, CollectionMemberCriteria{})
		ok(t, err)
		if after.Counts != preview.Counts || after.Total != 1 || after.Items[0].PublicID != manualA {
			t.Fatal("converted membership differs from preview")
		}
	})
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
		page.Counts.Effective != 8 || page.Counts.Manual != 0 || page.Counts.SFW+page.Counts.NSFW != 8 {
		t.Fatalf("counting overlapping automatic/manual and draft games failed: %+v", page)
	}

	sourceMatch := readMembers(CollectionMemberCriteria{Keyword: "itch_io:" + sourceKey})
	pins, err := service.ManagementCollectionComposition(ctx, created.Target)
	ok(t, err)
	if sourceMatch.Total != 0 || len(pins.Manual) != 2 || pins.Manual[1].PublicID != hidden || pins.Manual[1].Status != Draft {
		t.Fatalf("unpublished pin must remain editable outside the effective results: %+v", sourceMatch)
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
			Revision: edit.Revision, ContentRating: "nsfw",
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

	t.Run("timeline phases and cursor", func(t *testing.T) {
		now := time.Now().UTC()
		today := now.Format(time.DateOnly)
		put := func(binding uuid.UUID, fact string, when time.Time) {
			t.Helper()
			stamp := pgtype.Timestamptz{Time: when, Valid: true}
			ok(t, q.PutSteamDailyFact(ctx, dbgen.PutSteamDailyFactParams{BindingID: binding, Kind: "release",
				Value: []byte(fact), Market: "us", Locale: "en", Egress: "intl", ObservedAt: stamp, ConfirmedAt: stamp, ObservationID: uuid.NewV7()}))
		}
		releaseDay := func(state, date string) string {
			return fmt.Sprintf(`{"state":%q,"precision":"day","exact_date":%q,"raw_text":%q}`, state, date, date)
		}
		cases := []struct {
			id, fact, phase, precision, start, end string
		}{
			{fact: releaseDay("available", "2021-04-01"), phase: "released", precision: "day", start: "2021-04-01", end: "2021-04-01"},
			{fact: `{"state":"available","precision":"month","window_start":"2021-04-01","window_end":"2021-04-30","raw_text":"April 2021"}`,
				phase: "released", precision: "month", start: "2021-04-01", end: "2021-04-30"},
			{fact: `{"state":"available","precision":"quarter","window_start":"2021-04-01","window_end":"2021-06-30","raw_text":"Q2 2021"}`,
				phase: "released", precision: "quarter", start: "2021-04-01", end: "2021-06-30"},
			{fact: `{"state":"available","precision":"year","window_start":"2022-01-01","window_end":"2022-12-31","raw_text":"2022"}`,
				phase: "released", precision: "year", start: "2022-01-01", end: "2022-12-31"},
			{fact: `{"state":"available","precision":"unknown","raw_text":""}`, phase: "released_unknown"},
			{fact: releaseDay("upcoming", now.AddDate(0, 0, -1).Format(time.DateOnly)), phase: "upcoming_overdue", precision: "day",
				start: now.AddDate(0, 0, -1).Format(time.DateOnly), end: now.AddDate(0, 0, -1).Format(time.DateOnly)},
			{fact: releaseDay("upcoming", today), phase: "upcoming", precision: "day", start: today, end: today},
			{fact: `{"state":"upcoming","precision":"tba","raw_text":"To be announced"}`, phase: "upcoming_tba"},
			{id: missing, phase: "unknown"},
		}
		var ids []string
		var bindings []uuid.UUID
		for index, work := range cases {
			if work.fact != "" {
				cases[index].id = createGame(fmt.Sprintf("Timeline sample %02d ", index), "", "sfw")
				var gameID uuid.UUID
				ok(t, pool.QueryRow(ctx, "SELECT id FROM games WHERE public_id=$1", cases[index].id).Scan(&gameID))
				suffix := uuid.NewV7()
				appID := fmt.Sprintf("41%08d", binary.BigEndian.Uint32(suffix[12:])%100000000)
				source, remote, binding := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
				_, err := pool.Exec(ctx, `INSERT INTO game_sources(id,game_id,platform_code,external_key,source_url)
					VALUES($1,$2,'steam',$3,'https://store.steampowered.com/app/'||$3||'/')`, source, gameID, appID)
				ok(t, err)
				_, err = pool.Exec(ctx, `INSERT INTO collection_sources(id,namespace,provider,resource_type,external_key)
					VALUES($1,'collection_timeline_test','steam','app',$2)`, remote, appID)
				ok(t, err)
				_, err = pool.Exec(ctx, `INSERT INTO collection_bindings(id,source_id,resource_type,game_id,game_source_id,purpose,effective_from)
					VALUES($1,$2,'app',$3,$4,'steam',$5)`, binding, remote, gameID, source, now.Add(-2*time.Hour))
				ok(t, err)
				put(binding, work.fact, now.Add(-time.Hour))
				if work.phase == "released_unknown" {
					ok(t, q.PutSteamFirstObserved(ctx, dbgen.PutSteamFirstObservedParams{BindingID: binding,
						ObservedAt: pgtype.Timestamptz{Time: now.Add(-time.Hour), Valid: true}, ObservationID: uuid.NewV7()}))
				}
				bindings = append(bindings, binding)
			}
			ids = append(ids, cases[index].id)
		}
		ids = append(ids, adult, hidden)
		slices.Reverse(ids)
		chronology := makeCollection("Timeline fixture "+token, "", ids)
		filter := ChannelCriteria{Sort: "timeline", Locale: "en", Limit: 1}
		first, err := service.PublicGameCollection(ctx, intl, chronology.PublicID, filter)
		ok(t, err)
		if first.AsOfDate != today || first.Members.After == "" {
			t.Fatalf("missing UTC snapshot: %+v", first)
		}
		for _, expected := range cases {
			detail, err := service.PublicGameCollection(ctx, intl, chronology.PublicID, filter)
			ok(t, err)
			if detail.AsOfDate != first.AsOfDate || detail.MemberCount != int64(len(cases)) || len(detail.Members.Items) != 1 {
				t.Fatalf("inconsistent timeline page: %+v", detail)
			}
			work := detail.Members.Items[0]
			if work.PublicID != expected.id || work.Timeline == nil || work.Timeline.Phase != expected.phase {
				t.Fatalf("expected %s %s, got %+v", expected.id, expected.phase, work)
			}
			date := work.Timeline.Chronology
			if expected.precision != "" && (date == nil || date.Precision != expected.precision || date.WindowStart != expected.start || date.WindowEnd != expected.end) ||
				expected.precision == "" && date != nil {
				t.Fatalf("lost date precision or manufactured chronology: %+v", date)
			}
			if expected.phase == "released_unknown" && (work.Release == nil || work.Release.FirstObservedAvailableOn == nil) {
				t.Fatal("first observed availability was lost")
			}
			filter.After = detail.Members.After
		}
		if filter.After != "" {
			t.Fatal("last timeline page has a continuation")
		}
		for _, phase := range []string{"released", "released_unknown", "upcoming_overdue", "upcoming", "upcoming_tba", "unknown"} {
			group := ChannelCriteria{Locale: "en", Sort: "timeline", Phase: phase, Limit: 2}
			var got, expected []string
			for _, sample := range cases {
				if sample.phase == phase {
					expected = append(expected, sample.id)
				}
			}
			for {
				page, err := service.PublicGameCollection(ctx, intl, chronology.PublicID, group)
				ok(t, err)
				if page.MemberCount != int64(len(cases)) || page.AsOfDate != today {
					t.Fatalf("phase %s changed collection scope", phase)
				}
				for _, item := range page.Members.Items {
					got = append(got, item.PublicID)
				}
				if page.Members.After == "" {
					break
				}
				if len(got) >= len(expected) || len(page.Members.Items) == 0 {
					t.Fatalf("unexpected continuation for %s", phase)
				}
				group.After = page.Members.After
				other := group
				other.Phase = "upcoming"
				_, err = service.PublicGameCollection(ctx, intl, chronology.PublicID, other)
				want(t, err, ErrInvalid)
			}
			if !slices.Equal(got, expected) {
				t.Fatalf("phase %s: got %v, want %v", phase, got, expected)
			}
		}
		for _, invalid := range []ChannelCriteria{
			{Locale: "en", Sort: "editorial", Phase: "released"},
			{Locale: "en", Sort: "timeline", Phase: "future"},
		} {
			_, err = service.PublicGameCollection(ctx, intl, chronology.PublicID, invalid)
			want(t, err, ErrInvalid)
		}
		filter.After = first.Members.After
		for _, mismatch := range []struct {
			region                   ChannelMarket
			locale, sort, collection string
		}{
			{cn, "en", "timeline", chronology.PublicID}, {intl, "zh", "timeline", chronology.PublicID},
			{intl, "en", "editorial", chronology.PublicID}, {intl, "en", "timeline", main.PublicID},
		} {
			_, err := service.PublicGameCollection(ctx, mismatch.region, mismatch.collection,
				ChannelCriteria{Sort: mismatch.sort, Locale: mismatch.locale, Limit: 1, After: filter.After})
			want(t, err, ErrInvalid)
		}
		scoped, closeMode := withMode(intl, "NSFW")
		defer closeMode()
		_, err = service.PublicGameCollection(scoped, intl, chronology.PublicID, filter)
		want(t, err, ErrInvalid)
		visible, err := service.PublicGameCollection(scoped, intl, chronology.PublicID, ChannelCriteria{Sort: "timeline", Locale: "en"})
		ok(t, err)
		if visible.MemberCount != int64(len(cases)+1) || !slices.ContainsFunc(visible.Members.Items, func(game GameCard) bool { return game.PublicID == adult }) {
			t.Fatalf("timeline visibility mismatch: %+v", visible)
		}
		put(bindings[0], releaseDay("available", "2020-01-01"), now)
		_, err = service.PublicGameCollection(ctx, intl, chronology.PublicID, filter)
		want(t, err, ErrInvalid)
	})

	t.Run("shared automatic members and duplicate cover", func(t *testing.T) {
		portraits := []string{portrait, excluded}
		for i := range 5 {
			portraits = append(portraits, createGame(fmt.Sprintf("Weekly portrait %d", i), "portrait", "sfw"))
		}
		object := fmt.Sprintf("games/images/%x.webp", sha256.Sum256([]byte(manualA)))
		duplicate := createGame("Duplicate cover", "cover", "sfw", object)
		ids := make(map[string]bool)
		for _, title := range []string{"Shared artwork A " + token, "Shared artwork B " + token} {
			group := makeCollection(title, "", []string{missing, manualA, duplicate})
			_, err := service.SaveCollectionComposition(ctx, group.PublicID, CollectionCompositionEdit{
				Revision: group.Revision, Localizations: group.Localizations,
				Composition: CollectionConfiguration{Rules: rules, Manual: group.Members, Excluded: []string{}},
			})
			ok(t, err)
			ids[group.PublicID] = true
		}
		page := read(intl, ChannelCriteria{Locale: "en", Keyword: "Shared artwork"})
		if len(page.Items) != 2 {
			t.Fatalf("missing shared collections: %+v", page)
		}
		for _, item := range page.Items {
			if !ids[item.PublicID] || item.MemberCount <= 3 || len(item.PreviewGames) != 3 || item.PreviewGames[0].PublicID != manualA ||
				slices.ContainsFunc(item.PreviewGames, func(game CollectionPreviewGame) bool { return game.PublicID == duplicate || game.PublicID == missing }) {
				t.Fatalf("duplicate or absent cover prevented preview backfill: %+v", item)
			}
		}

		// Compare against each collection's own seed. Two independent draws may coincide.
		tx, err := pool.Begin(ctx)
		ok(t, err)
		defer func() { _ = tx.Rollback(ctx) }()
		_, err = tx.Exec(ctx, "SET LOCAL TIME ZONE 'Pacific/Auckland'")
		ok(t, err)
		queries := dbgen.New(tx)
		check := func(at, week time.Time, locale, sort string, limit int32) {
			t.Helper()
			args := dbgen.ListGameCollectionsParams{
				AsOf: channelTime(at.UnixMicro()), Locale: locale, SortKey: sort, Keyword: "shared artwork", TakeRows: limit,
			}
			seen := make(map[string]bool)
			for len(seen) < len(ids) {
				rows, err := queries.ListGameCollections(ctx, args)
				ok(t, err)
				if len(rows) == 0 {
					t.Fatal("missing collection page")
				}
				for _, row := range rows {
					if !ids[row.PublicID] || seen[row.PublicID] {
						t.Fatalf("unexpected collection %s", row.PublicID)
					}
					seen[row.PublicID] = true
					var picks []string
					ok(t, tx.QueryRow(ctx, `SELECT ARRAY(SELECT id FROM unnest($1::text[]) AS id
						ORDER BY hashtextextended($2::text || ':' || id, $3), id LIMIT 2)`,
						portraits, row.PublicID, week.Unix()).Scan(&picks))
					var art []CollectionPreviewGame
					ok(t, json.Unmarshal(row.PreviewGames, &art))
					if len(art) != 3 || art[0].PublicID != manualA || art[1].PublicID != picks[0] || art[2].PublicID != picks[1] {
						t.Fatalf("collection %s at %s: got %+v, want %s then %v", row.PublicID, at, art, manualA, picks)
					}
					args.HasAfter, args.AfterID = true, row.PublicID
					args.AfterBucket, args.AfterOrdering, args.AfterName = row.CursorBucket, row.CursorOrdering, row.CursorName
				}
			}
		}
		today := time.Now().UTC().Truncate(24 * time.Hour)
		firstWeek := today.AddDate(0, 0, 8-int(today.Weekday()))
		nextWeek := firstWeek.AddDate(0, 0, 7)
		check(firstWeek, firstWeek, "en", "published_desc", 2)
		check(nextWeek.Add(-time.Microsecond), firstWeek, "zh", "name_asc", 1)
		check(nextWeek, nextWeek, "en", "published_desc", 2)
		check(nextWeek.AddDate(0, 0, 3), nextWeek, "zh", "members_desc", 1)
	})

	t.Run("five featured slots", func(t *testing.T) {
		fifth := makeCollection("Featured trail", "", []string{manualA})
		ids := []string{latest.PublicID, main.PublicID, empty.PublicID, first.PublicID, fifth.PublicID}
		tx, err := pool.Begin(ctx)
		ok(t, err)
		defer func() { _ = tx.Rollback(ctx) }()
		_, err = tx.Exec(ctx, "UPDATE game_channel_features SET entity_id=NULL")
		ok(t, err)
		features := dbgen.New(tx)
		editor := service.InTransaction(features)
		slots, err := features.ReadGameChannelFeatures(ctx)
		ok(t, err)
		if len(slots) != len(ids) {
			t.Fatalf("got %d featured slots", len(slots))
		}
		for i, slot := range slots {
			if slot.Slot != fmt.Sprintf("collection_%d", i+1) {
				t.Fatalf("unexpected slot %q at %d", slot.Slot, i)
			}
			_, err = editor.SetGameChannelFeature(ctx, slot.Slot, ids[i], slot.Revision)
			ok(t, err)
		}
		check := func(expected []string) {
			t.Helper()
			rows, err := features.FeaturedGameCollections(ctx)
			ok(t, err)
			var got []string
			for _, row := range rows {
				got = append(got, row.PublicID)
			}
			if !slices.Equal(got, expected) {
				t.Fatalf("featured order %v, want %v", got, expected)
			}
		}
		check(ids)
		_, err = editor.SetGameChannelFeature(ctx, "collection_6", "", 1)
		want(t, err, ErrInvalid)
		_, err = editor.SetGameChannelFeature(ctx, "collection_4", "", slots[3].Revision)
		want(t, err, ErrConflict)
		rev, err := editor.SetGameChannelFeature(ctx, "collection_4", "", slots[3].Revision+1)
		ok(t, err)
		check(append(slices.Clone(ids[:3]), ids[4]))
		_, err = editor.SetGameChannelFeature(ctx, "collection_4", ids[4], rev)
		want(t, err, ErrConflict)
	})
}
