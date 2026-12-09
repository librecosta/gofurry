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
	main := makeCollection("Zebra trail", "Alba trail", []string{missing, manualB, manualA, excluded, hidden})
	rules, excludes := []string{term}, []string{excluded}
	ruleEdit, err := service.EditManagementCollectionRules(ctx, main.PublicID, CollectionRulesEdit{Revision: main.Revision, Tags: &rules, Exclusions: &excludes})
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

	_, err = service.SetGameCollectionMembers(ctx, main.PublicID, ruleEdit.Revision, []string{manualA, manualB})
	ok(t, err)
	reordered := read(intl, ChannelCriteria{Locale: "en", Keyword: "Zebra trail"})
	index := slices.IndexFunc(reordered.Items, func(item CollectionCardSummary) bool { return item.PublicID == main.PublicID })
	if len(reordered.Items) != 2 || index < 0 || len(reordered.Items[index].PreviewGames) == 0 ||
		reordered.Items[index].PreviewGames[0].PublicID != manualA {
		t.Fatalf("edited fixed order was ignored: %+v", reordered)
	}
}
