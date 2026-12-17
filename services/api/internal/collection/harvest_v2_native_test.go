package collection

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

var nativeV2ResultsConfig = flag.String("native-v2-results-config", "", "absolute YAML path for an isolated PostgreSQL results fixture")

func TestNativeV2Results(t *testing.T) {
	if *nativeV2ResultsConfig == "" {
		t.Skip("requires a dedicated loopback PostgreSQL fixture")
	}
	cfg, err := platform.LoadConfig(*nativeV2ResultsConfig)
	if err != nil {
		t.Fatal(err)
	}
	if !filepath.IsAbs(*nativeV2ResultsConfig) || cfg.Database == nil ||
		cfg.Database.Host != "127.0.0.1" || !strings.HasSuffix(cfg.Database.Name, "_native_test") {
		t.Fatal("expected an absolute fixture YAML and a loopback *_native_test database")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 45*time.Second)
	defer cancel()
	require := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	require(database.Migrate(ctx, *cfg.Database, "../../migrations", "up", io.Discard))
	pool, err := database.Open(ctx, *cfg.Database)
	require(err)
	defer pool.Close()
	game := uuid.NewV7()
	var source uuid.UUID
	tx, err := pool.Begin(ctx)
	require(err)
	_, err = tx.Exec(ctx, "INSERT INTO games(id,public_id,slug) VALUES ($1,'1111111111111111','v2-fixture')", game)
	require(err)
	_, err = tx.Exec(ctx, "INSERT INTO game_localizations(game_id,locale,name,summary) VALUES ($1,'en','Editorial name','Editorial summary')", game)
	require(err)
	require(tx.QueryRow(ctx, `INSERT INTO game_sources(id,game_id,platform_code,external_key,source_url)
	 VALUES (uuidv7(interval '-7 days'),$1,'steam','440','https://store.steampowered.com/app/440/') RETURNING id`, game).Scan(&source))
	_, err = tx.Exec(ctx, "INSERT INTO collection_sources(id,namespace,provider,resource_type,external_key) VALUES ($1,'historical-fixture','steam','app','440')", uuid.NewV7())
	require(err)
	_, err = tx.Exec(ctx, `INSERT INTO collection_bindings(id,source_id,resource_type,game_id,game_source_id,purpose,effective_from)
	 SELECT $1,id,'app',$2,$3,'steam',statement_timestamp()-interval '7 days' FROM collection_sources WHERE namespace='historical-fixture'`, uuid.NewV7(), game, source)
	require(err)
	require(tx.Commit(ctx))
	count := func(want int, statement string, args ...any) {
		t.Helper()
		var got int
		require(pool.QueryRow(ctx, statement, args...).Scan(&got))
		if got != want {
			t.Fatalf("wanted %d, got %d for %s", want, got, statement)
		}
	}

	now := time.Now().UTC().Truncate(time.Second)
	egress := "jp"
	productEgress := "intl"
	market := `{"egress_region":"` + egress + `","language":"english","market":"US","section":"price"}`
	const en = `{"announcement_gid":"22","language":"0"}`
	const zh = `{"announcement_gid":"22","language":"6"}`
	detailsName := "Fixture Harvest observation"
	details := `{"app_id":440,"tier":"observed_storefront","source_url":"https://store.steampowered.com/api/appdetails","name":"` + detailsName + `","type":"game","description":"Fixture game"}`
	const rich = `{"app_id":440,"tier":"observed_storefront","source_url":"https://store.steampowered.com/api/appdetails","website":"https://game.example.org/","support_info":{"url":"https://game.example.org/help"},"is_free":false,"platforms":{"windows":true}}`
	const oldPrice = `{"app_id":440,"tier":"observed_storefront","source_url":"https://store.steampowered.com/api/appdetails","state":"priced","amounts":{"currency":"USD","initial":200,"final":100,"discount_percent":50}}`
	const newPrice = `{"app_id":440,"tier":"observed_storefront","source_url":"https://store.steampowered.com/api/appdetails","state":"priced","amounts":{"currency":"USD","initial":200,"final":120,"discount_percent":40}}`
	const players = `{"app_id":440,"tier":"official_api","source_url":"https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/","player_count":0,"result":1}`
	const news = `{"app_id":440,"tier":"official_api","source_url":"https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/","items":[{"gid":"33","title":"Fixture News","url":"https://store.steampowered.com/news/app/440/view/33","published_at":"2026-12-01T10:00:00Z"}]}`
	const english = `{"author":"Studio","event_gid":"11","announcement_gid":"22","event_name":"Fixture","headline":"English","raw_body":"[b]Update[/b]","url":"https://store.steampowered.com/news/app/440/view/22","language":0,"published":true,"hidden":false,"tags":[],"post_time":1600000000}`
	const chinese = `{"event_gid":"11","announcement_gid":"22","clan_steam_id":"103582791429521412","event_name":"Fixture","headline":"Chinese","raw_body":"更新","url":"https://store.steampowered.com/news/?emclan=103582791429521412&emgid=11","language":6,"published":true,"hidden":false,"tags":[],"post_time":1600000000}`
	const media = `{"app_id":440,"images":{},"screenshots":[{"screenshot_id":"0","order":0,"thumbnail_url":"https://shared.steamstatic.com/steam/apps/440/shot_thumb.jpg","full_url":"https://shared.steamstatic.com/steam/apps/440/shot.jpg"}],"movies":[{"movie_id":"1","order":0,"name":"Trailer","thumbnail_url":"https://cdn.cloudflare.steamstatic.com/steam/apps/440/poster.jpg","sources":{"mp4_480":"https://cdn.cloudflare.steamstatic.com/steam/apps/440/480.mp4","mp4_max":"https://cdn.cloudflare.steamstatic.com/steam/apps/440/max.mp4","webm_480":"https://cdn.cloudflare.steamstatic.com/steam/apps/440/480.webm","webm_max":"https://cdn.cloudflare.steamstatic.com/steam/apps/440/max.webm","hls_h264":"https://cdn.cloudflare.steamstatic.com/steam/apps/440/hls.m3u8","dash_h264":"https://cdn.cloudflare.steamstatic.com/steam/apps/440/dash.mpd","dash_av1":"https://cdn.cloudflare.steamstatic.com/steam/apps/440/av1.mpd"}}],"truncated":false}`
	truncated := false
	assets := catalog.SteamAssetsV1{AppID: 440, Truncated: &truncated}
	for _, kind := range []string{"library_capsule", "library_capsule_2x"} {
		link := "https://shared.steamstatic.com/steam/apps/440/" + kind + ".jpg"
		sum := sha256.Sum256([]byte(strings.Join([]string{"440", kind, "en", link}, "\x00")))
		assets.Assets = append(assets.Assets, catalog.SteamAsset{ID: hex.EncodeToString(sum[:]), Type: kind, Family: "library",
			Slot: kind, URL: link, Locale: "en", Source: "store_browse", ObservedAt: now.Add(-7 * time.Hour)})
	}
	assetsBody, err := json.Marshal(assets)
	require(err)
	entry := func(position int64, section, key, hash, op, body string, when time.Time) v2Result {
		e := v2Result{SourceKey: "440", Section: section, ConditionKey: key, ContentHash: strings.Repeat(hash, 64),
			ObservedAt: when, ReceivedAt: now, EgressRegion: egress, Position: position, Operation: op}
		if body != "" {
			e.Data = jsontext.Value(body)
		}
		return e
	}
	snapshot := func(position int64, cursor, next string, member int64, entries ...v2Result) v2ResultPage {
		if entries == nil {
			entries = []v2Result{}
		}
		return v2ResultPage{Entries: entries, MemberVersion: member, Position: position, Cursor: cursor, NextPage: next}
	}
	const mediaKey = `{"language":"english","market":"US"}`
	partialMedia := strings.Replace(media, `"truncated":false`, `"truncated":true`, 1)
	latest := entry(9, "price", market, "b", "current", newPrice, now.Add(-3*time.Hour))
	firstPlayer := now.Truncate(time.Hour).Add(-3 * time.Hour)
	var scenario atomic.Int32
	var recovered atomic.Int32
	httpFixture := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		send := func(value any) {
			body, err := json.Marshal(value)
			if err != nil {
				t.Error(err)
				w.WriteHeader(http.StatusInternalServerError)
				return
			}
			_, _ = w.Write(body)
		}
		if r.Header.Get("Authorization") != "Bearer fixture-v2-results" || r.Method != http.MethodGet {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		args := r.URL.Query()
		switch r.URL.Path {
		case "/internal/v2/results/web/snapshot", "/internal/v2/results/web":
			send(snapshot(0, "web0", "", 3))
		case "/internal/v2/results/steam/snapshot":
			if scenario.Load() >= 2 {
				member := int64(5)
				if scenario.Load() == 2 {
					member = 4
				}
				rebuilt := snapshot(30, "steam30", "", member, latest)
				if scenario.Load() == 2 {
					rebuilt.ResumeCursor, rebuilt.ResumePosition, rebuilt.RetainedThrough = "steam28", 28, 28
				} else {
					rebuilt.ResumeCursor, rebuilt.ResumePosition = "steam30", 30
				}
				send(rebuilt)
				return
			}
			switch args.Get("page") {
			case "":
				send(snapshot(7, "steam7", "second", 4,
					entry(1, "details", `{"language":"english","market":"US"}`, "a", "current", details, now.Add(-6*time.Hour)),
					entry(2, "event_article", en, "c", "current", english, now.Add(-6*time.Hour))))
			case "second":
				if scenario.Load() == 0 {
					w.WriteHeader(http.StatusServiceUnavailable)
					return
				}
				send(snapshot(7, "steam7", "third", 4, entry(3, "event_article", zh, "d", "current", chinese, now.Add(-6*time.Hour)), latest))
			case "third":
				send(snapshot(7, "steam7", "fourth", 4,
					entry(4, "rich_details", `{"language":"english","market":"US"}`, "e", "current", rich, now.Add(-5*time.Hour)),
					entry(5, "news", `{"section":"news"}`, "6", "current", news, now.Add(-6*time.Hour))))
			case "fourth":
				item := entry(6, "media", mediaKey, "7", "current", partialMedia, now.Add(-6*time.Hour))
				item.Partial = true
				send(snapshot(7, "steam7", "", 4, item,
					entry(7, "assets", `{"language":"english","market":"US","section":"assets"}`, "8", "current", string(assetsBody), now.Add(-6*time.Hour))))
			default:
				w.WriteHeader(http.StatusBadRequest)
			}
		case "/internal/v2/results/steam/content":
			if args.Get("section") != "price" || args.Get("content_hash") != strings.Repeat("f", 64) {
				t.Error("unexpected content request")
			}
			recovered.Add(1)
			send(map[string]any{"content_hash": strings.Repeat("f", 64), "data": jsontext.Value(oldPrice)})
		case "/internal/v2/results/steam":
			if scenario.Load() == 2 && args.Get("after") == "steam28" {
				send(snapshot(30, "steam30", "", 4))
				return
			}
			if scenario.Load() == 4 {
				send(snapshot(32, "steam32", "", 5,
					entry(31, "price", market, "b", "updated", newPrice, now.Add(-time.Minute)),
					entry(32, "players", "{}", "1", "sample", `{"player_count":0,"result":1}`, now.Add(-time.Minute))))
				return
			}
			if scenario.Load() >= 2 {
				reason := "history_expired"
				if scenario.Load() == 3 {
					reason = "membership_changed"
				}
				w.WriteHeader(http.StatusGone)
				send(v2SnapshotRequired{Reason: reason, RetainedThrough: 28, CurrentPosition: 30})
				return
			}
			switch args.Get("after") {
			case "steam7":
				delta := latest
				delta.Operation = "updated"
				send(snapshot(9, "steam9", "", 4, entry(8, "price", market, "f", "updated", oldPrice, now.Add(-4*time.Hour)), delta))
			case "steam9":
				send(snapshot(11, "steam11", "", 4,
					entry(10, "price", market, "f", "confirmed", "", now.Add(-5*time.Hour)),
					entry(11, "price", market, "b", "confirmed", "", now.Add(-2*time.Hour))))
			case "steam11":
				send(snapshot(13, "steam13", "", 4,
					entry(12, "players", "{}", "1", "sample", players, firstPlayer),
					entry(13, "players", "{}", "1", "sample", players, firstPlayer.Add(time.Hour))))
			case "steam13":
				send(snapshot(15, "steam15", "", 4,
					entry(14, "event_interactions", en, "2", "updated", `{"comment_count":0}`, now.Add(-time.Hour)),
					entry(15, "rich_details", `{"language":"english","market":"US"}`, "e", "partial", rich, now.Add(-time.Minute))))
			default:
				send(snapshot(15, "steam15", "", 4))
			}
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer httpFixture.Close()
	s := NewV2Consumer(pool, V2ConsumerConfig{URL: httpFixture.URL, ResultsToken: "fixture-v2-results", PageSize: 2})
	defer s.Close()
	if err := s.Tick(ctx); err == nil {
		t.Fatal("expected temporary failure of the second steam Snapshot page")
	}
	count(2, "SELECT count(*) FROM harvest_v2_result_stage WHERE provider='steam'")
	count(0, "SELECT count(*) FROM harvest_v2_result_current WHERE provider='steam'")
	count(1, "SELECT count(*) FROM harvest_v2_result_sync WHERE provider='web' AND cursor='web0'")
	scenario.Store(1)
	require(s.Tick(ctx))
	count(1, "SELECT count(*) FROM game_source_metadata WHERE game_source_id=$1 AND epoch IS NULL AND payload->>'name'=$2 AND egress_region=$3", source, detailsName, egress)
	count(1, `SELECT count(*) FROM games g JOIN game_localizations l ON l.game_id=g.id
         WHERE g.id=$1 AND g.revision=2 AND l.locale='en' AND l.name='Editorial name' AND l.summary='Editorial summary'
          AND l.text_source_id IS NULL AND l.text_observation_id IS NULL`, game)
	count(0, "SELECT count(*) FROM harvest_v2_result_current WHERE provider='steam' AND egress_region=$1", productEgress)
	count(2, "SELECT count(*) FROM game_steam_events WHERE game_source_id=$1 AND target_id IS NULL AND requested_locale IS NULL", source)
	count(1, "SELECT count(*) FROM game_steam_events WHERE game_source_id=$1 AND language=0 AND metadata->>'url'='https://store.steampowered.com/news/app/440/view/11'", source)
	count(1, "SELECT count(*) FROM game_steam_events WHERE game_source_id=$1 AND language=6 AND metadata->>'url'='https://store.steampowered.com/news/?emclan=103582791429521412&emgid=11'", source)
	count(1, "SELECT count(*) FROM game_source_media WHERE game_source_id=$1 AND ruleset='gofurry-steam-rich-3' AND target_id IS NULL", source)
	count(1, "SELECT count(*) FROM game_source_media WHERE game_source_id=$1 AND ruleset='gofurry-steam-media-2' AND capability='steam.details' AND payload ? 'images'", source)
	count(1, "SELECT count(*) FROM harvest_v2_result_current WHERE provider='steam' AND section='media' AND partial")
	count(1, "SELECT count(*) FROM game_source_media WHERE game_source_id=$1 AND payload->'truncated'='true'::jsonb", source)
	managed, err := catalog.New(pool).ManagementGame(ctx, "1111111111111111")
	require(err)
	if len(managed.SuggestedInformation.OfficialLinks) != 0 {
		t.Fatal("AppDetails leaked into link suggestions")
	}
	_, err = pool.Exec(ctx, `INSERT INTO harvest_v2_result_current(id,provider,source_key,section,condition_key,content_hash,position,observed_at,received_at,egress_region,data,partial)
    VALUES(uuidv7(),'steam','440','store_links','{}',repeat('4',64),8,$1,$1,'jp',
    '{"app_id":440,"tier":"observed_storefront","source_url":"https://store.steampowered.com/app/440/","links":[{"platform":"Website","url":"https://game.example.org/"},{"platform":"Discord","url":"https://discord.gg/team"}]}',false)`, now)
	require(err)
	managed, err = catalog.New(pool).ManagementGame(ctx, "1111111111111111")
	require(err)
	if len(managed.Information.OfficialLinks) != 0 || len(managed.SuggestedInformation.OfficialLinks) != 2 ||
		managed.SuggestedInformation.OfficialLinks[1].URL != "https://discord.gg/team" {
		t.Fatal("bound evidence must suggest links without editing the draft")
	}
	count(1, "SELECT count(*) FROM steam_game_daily_facts WHERE kind='windows' AND value='true'::jsonb")
	count(1, "SELECT count(*) FROM game_evidence_news WHERE gid='33' AND value->>'title'='Fixture News'")
	count(2, `SELECT count(*) FROM game_asset_variants p JOIN game_assets a ON a.id=p.asset_id WHERE a.game_id=$1 AND a.source_role='library_capsule'
	  AND p.variant_key IN ('standard','2x') AND a.source_candidate`, game)
	count(8, `SELECT count(*) FROM game_asset_variants p JOIN game_assets a ON a.id=p.asset_id WHERE a.game_id=$1 AND a.source_candidate AND a.source_role='movie'`, game)
	count(2, `SELECT count(*) FROM game_asset_variants p JOIN game_assets a ON a.id=p.asset_id WHERE a.game_id=$1 AND a.source_candidate AND a.source_role='screenshot'`, game)
	require(s.Tick(ctx))
	require(s.Tick(ctx))
	count(1, "SELECT count(*) FROM harvest_v2_result_sync WHERE provider='steam' AND cursor='steam15'")
	count(4, "SELECT count(*) FROM game_price_observations WHERE game_source_id=$1", source)
	t.Run("regional prices keep their store identity across history and replay", func(t *testing.T) {
		regionTx, err := pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer regionTx.Rollback(ctx)
		q := dbgen.New(regionTx)
		var binding uuid.UUID
		if err := regionTx.QueryRow(ctx, "SELECT binding_id FROM game_price_observations WHERE game_source_id=$1 LIMIT 1", source).Scan(&binding); err != nil {
			t.Fatal(err)
		}
		stores := map[string]string{"CN": "CNY", "HK": "HKD", "TW": "TWD", "JP": "JPY", "DE": "EUR", "BR": "BRL", "TR": "USD", "RU": "RUB", "AR": "USD"}
		for store, currency := range stores {
			condition := `{"language":"schinese","market":"` + store + `"}`
			for day := 1; day >= 0; day-- {
				body := strings.Replace(newPrice, "USD", currency, 1)
				if day == 1 && store == "AR" {
					body = oldPrice
				}
				quote := entry(32, "price", condition, "b", "updated", body, now.AddDate(0, 0, -day))
				for range 2 {
					if err := new(steamProjection).project(ctx, q, "steam", uuid.NewV7(), quote, true); err != nil {
						t.Fatalf("%s: %v", store, err)
					}
				}
			}
		}
		prices, err := q.CurrentSteamMarketPrices(ctx, dbgen.CurrentSteamMarketPricesParams{BindingIds: []uuid.UUID{binding}, Locale: "en", Egress: productEgress})
		if err != nil || len(prices) != 10 {
			t.Fatalf("quotes: %d %v", len(prices), err)
		}
		var samples int
		if err := regionTx.QueryRow(ctx, "SELECT count(*) FROM game_price_observations WHERE binding_id=$1 AND store_country<>'us'", binding).Scan(&samples); err != nil || samples != 18 {
			t.Fatalf("expected two samples per store: %d %v", samples, err)
		}
		pairs, err := q.SteamPriceDailyPairs(ctx, dbgen.SteamPriceDailyPairsParams{BindingID: binding, Day: pgtype.Date{Time: now, Valid: true}})
		if err != nil {
			t.Fatal(err)
		}
		for store, previous := range map[string]int64{"ar": 100, "tr": 120} {
			i := slices.IndexFunc(pairs, func(pair dbgen.SteamPriceDailyPairsRow) bool { return pair.StoreCountry == store })
			if i < 0 || pairs[i].Final.Int64 != 120 || pairs[i].BeforeFinal.Int64 != previous {
				t.Fatalf("wrong daily comparison for %s", store)
			}
		}
	})
	// Re-applying a canonical V2 observation from concurrent writers neither
	// creates duplicate history nor rewrites the retained row.
	qReplay := dbgen.New(pool)
	replay := dbgen.PutV2SteamPriceParams{GameSourceID: source}
	require(pool.QueryRow(ctx, `SELECT binding_id,observation_id,egress_region,store_country,currency,locale,
 observed_at,state,original,final,discount FROM game_price_observations
 WHERE game_source_id=$1 ORDER BY observed_at DESC LIMIT 1`, source).Scan(&replay.BindingID, &replay.ObservationID,
		&replay.Egress, &replay.StoreCountry, &replay.Currency, &replay.Locale, &replay.ObservedAt,
		&replay.State, &replay.Original, &replay.Final, &replay.Discount))
	var originalTransaction string
	const replayTransaction = "SELECT xmin::text FROM game_price_observations WHERE game_source_id=$1 AND observation_id=$2 ORDER BY observed_at DESC LIMIT 1"
	require(pool.QueryRow(ctx, replayTransaction, source, replay.ObservationID).Scan(&originalTransaction))
	var writers sync.WaitGroup
	results := make(chan error, 6)
	for range 6 {
		writers.Go(func() { results <- qReplay.PutV2SteamPrice(ctx, replay) })
	}
	writers.Wait()
	close(results)
	for err := range results {
		require(err)
	}
	count(4, "SELECT count(*) FROM game_price_observations WHERE game_source_id=$1", source)
	count(1, "SELECT count(*) FROM game_price_observations WHERE game_source_id=$1 AND observation_id=$2 AND xmin::text=$3", source, replay.ObservationID, originalTransaction)

	count(2, "SELECT count(*) FROM game_player_daily d CROSS JOIN LATERAL jsonb_each(d.samples) p WHERE d.game_source_id=$1 AND p.value->>0='0'", source)
	count(1, "SELECT count(*) FROM game_steam_events WHERE game_source_id=$1 AND language=0 AND metrics->>'comment_count'='0'", source)
	count(1, "SELECT count(*) FROM game_steam_events WHERE game_source_id=$1 AND language=6 AND metrics='{}'::jsonb", source)
	count(1, "SELECT count(*) FROM game_source_media WHERE game_source_id=$1 AND confirmed_at=$2 AND ruleset='gofurry-steam-rich-3'", source, now.Add(-5*time.Hour))
	count(1, "SELECT count(*) FROM game_channel_quotes('us','USD',$2) WHERE game_source_id=$1 AND price#>>'{amounts,final}'='120'", source, egress)
	count(1, "SELECT count(*) FROM game_channel_quotes('us','USD',$2) WHERE game_source_id=$1", source, productEgress)
	if recovered.Load() != 1 {
		t.Fatalf("expected one recovery of the evicted local body, got %d", recovered.Load())
	}
	lease, err := pool.Acquire(ctx)
	require(err)
	defer lease.Release()
	state := dbgen.HarvestV2ResultSync{Provider: "steam", Cursor: "steam15"}
	delta := func(cursor string, item v2Result) {
		t.Helper()
		page := snapshot(item.Position, cursor, "", 4, item)
		require(saveV2Delta(ctx, lease.Conn(), state, page))
		state.Cursor = cursor
	}
	newPartial := strings.Replace(partialMedia, "shot.jpg", "new-shot.jpg", 1)
	delta("steam16", entry(16, "media", mediaKey, "3", "partial", newPartial, now.Add(-5*time.Hour)))
	count(1, "SELECT count(*) FROM harvest_v2_result_current WHERE provider='steam' AND section='media' AND position=16 AND partial")
	count(1, "SELECT count(*) FROM game_source_media WHERE game_source_id=$1 AND position=16 AND payload->'truncated'='true'::jsonb", source)
	delta("steam17", entry(17, "media", mediaKey, "4", "updated", media, now.Add(-4*time.Hour)))
	delta("steam18", entry(18, "media", mediaKey, "5", "partial", newPartial, now.Add(-3*time.Hour)))
	count(1, "SELECT count(*) FROM harvest_v2_result_current WHERE provider='steam' AND section='media' AND position=17 AND NOT partial")
	count(1, "SELECT count(*) FROM game_source_media WHERE game_source_id=$1 AND position=17 AND payload->'truncated'='false'::jsonb", source)
	const candidate = `SELECT id FROM game_assets WHERE game_source_id=$1 AND source_candidate AND source_role=$2 AND locale='en' AND store_country='us'`
	var screenshot, movie uuid.UUID
	require(pool.QueryRow(ctx, candidate, source, "screenshot").Scan(&screenshot))
	require(pool.QueryRow(ctx, candidate, source, "movie").Scan(&movie))
	const resources = `SELECT count(*) FROM game_asset_variants WHERE asset_id=$1`
	count(8, resources, movie)
	count(1, resources+` AND variant_key='full' AND url LIKE '%/shot.jpg'`, screenshot)
	count(3, "SELECT count(*) FROM game_asset_library WHERE game_id=$1", game)
	count(2, "SELECT count(*) FROM game_asset_presentation_items WHERE game_id=$1 AND surface='draft' AND slot='gallery'", game)
	count(1, "SELECT count(*) FROM game_asset_presentation_items WHERE game_id=$1 AND surface='draft' AND slot='portrait'", game)
	count(0, "SELECT count(*) FROM game_asset_presentations WHERE game_id=$1 AND surface='published'", game)
	partialRich := strings.Replace(rich, `"is_free":false`, `"invalid":["website"],"is_free":false`, 1)
	delta("steam19", entry(19, "rich_details", `{"language":"english","market":"HK"}`, "6", "partial", partialRich, now.Add(-2*time.Hour)))
	count(1, "SELECT count(*) FROM harvest_v2_result_current WHERE provider='steam' AND section='rich_details' AND position=19 AND partial")
	count(1, `SELECT count(*) FROM game_source_media WHERE game_source_id=$1 AND position=19 AND payload->'invalid'='["website"]'::jsonb`, source)

	for i, gid := range []string{"30", "31"} {
		body := strings.Replace(english, `"event_gid":"11"`, `"event_gid":"0"`, 1)
		body = strings.ReplaceAll(body, "22", gid)
		item := entry(int64(20+i), "event_article", `{"announcement_gid":"`+gid+`","language":"0"}`, "9", "updated", body, now.Add(-time.Hour))
		delta("legacy"+gid, item)
	}
	count(2, "SELECT count(DISTINCT occurrence_key) FROM game_steam_events WHERE game_source_id=$1 AND event_gid='0' AND eligible", source)
	// Language support is app-wide. Requests in either locale may update it,
	// while AppDetails, incomplete pages and late results cannot downgrade it.
	const zhTable = `{"language":"schinese","market":"CN"}`
	const columns = `{"app_id":440,"source_surface":"store_browse","items":[{"elanguage":6,"supported":true,"subtitles":true,"full_audio":false},{"elanguage":10,"supported":false,"subtitles":false,"full_audio":true}]}`
	const changed = `{"app_id":440,"source_surface":"store_browse","items":[{"eadditionallanguage":10,"supported":true,"subtitles":false,"full_audio":false}]}`
	readLanguages := func() []catalog.SteamLanguageFact {
		t.Helper()
		facts, err := catalog.New(pool).SteamManagementFacts(ctx, "1111111111111111", productEgress)
		require(err)
		return facts.Languages
	}
	appDetails := func(at time.Time) {
		t.Helper()
		require(saveSteamCanonicalInput(ctx, qReplay, steamCanonicalInput{BindingID: replay.BindingID, Locale: "en", Market: "us", Egress: egress,
			ObservationID: uuid.NewV7(), ObservedAt: timestamp(at), ConfirmedAt: timestamp(at),
			Payload: []byte(`{"supported_languages":"English","languages":[{"code":"en","steam_name":"English","known":true}]}`)}))
	}
	appDetails(now.Add(-time.Minute))
	if langs := readLanguages(); len(langs) != 1 || langs[0].Code != "en" || langs[0].Interface != nil || langs[0].Subtitles != nil {
		t.Fatalf("unexpected AppDetails fallback: %+v", langs)
	}
	delta("steam22", entry(22, "languages", zhTable, "1", "updated", columns, now.Add(-2*time.Hour)))
	delta("steam23", entry(23, "languages", zhTable, "1", "updated", columns, now.Add(-2*time.Hour)))
	delta("steam24", entry(24, "languages", mediaKey, "2", "partial", changed, now.Add(-time.Hour)))
	appDetails(now)
	count(1, "SELECT count(*) FROM steam_game_daily_facts WHERE kind='languages' AND value->>'source_surface'='store_browse'")
	if langs := readLanguages(); len(langs) != 2 || langs[0].Code != "zh-Hans" || !*langs[0].Subtitles || *langs[0].FullAudio || *langs[1].Interface || !*langs[1].FullAudio {
		t.Fatalf("unexpected Steam languages: %+v", langs)
	}
	delta("steam25", entry(25, "languages", mediaKey, "2", "updated", changed, now.Add(-30*time.Minute)))
	delta("steam26", entry(26, "languages", zhTable, "3", "updated", columns, now.Add(-45*time.Minute)))
	if langs := readLanguages(); len(langs) != 1 || langs[0].Code != "ca" || *langs[0].Subtitles {
		t.Fatalf("expected only Catalan after replacement: %+v", langs)
	}
	count(0, "SELECT count(*) FROM harvest_v2_result_history WHERE section='languages'")
	count(1, "SELECT count(*) FROM games WHERE id=$1 AND status='draft' AND draft_information='{}' AND published_information='{}'", game)
	scenario.Store(2)
	require(s.Tick(ctx))
	count(1, "SELECT count(*) FROM harvest_v2_result_sync WHERE provider='steam' AND position=28 AND history_target=30")
	require(s.Tick(ctx))
	count(1, "SELECT count(*) FROM harvest_v2_result_gaps WHERE provider='steam' AND reason='history_expired'")
	count(0, "SELECT count(*) FROM harvest_v2_result_current WHERE provider='steam' AND section='event_article'")
	count(4, "SELECT count(*) FROM game_steam_event_versions")
	scenario.Store(3)
	require(s.Tick(ctx))
	count(1, "SELECT count(*) FROM harvest_v2_result_gaps")
	count(1, "SELECT count(*) FROM harvest_v2_result_sync WHERE provider='steam' AND member_version=5 AND cursor='steam30'")
	scenario.Store(4)
	if err := s.Tick(ctx); err == nil {
		t.Fatal("expected rejected Steam player observation to abort the entire delta page")
	}
	count(1, "SELECT count(*) FROM harvest_v2_result_sync WHERE provider='steam' AND cursor='steam30'")
	count(4, "SELECT count(*) FROM game_price_observations WHERE game_source_id=$1", source)
	count(3, "SELECT count(*) FROM game_asset_presentation_items WHERE game_id=$1 AND surface='draft'", game)

	unboundGame, unboundSource := uuid.NewV7(), uuid.NewV7()
	tx, err = pool.Begin(ctx)
	require(err)
	_, err = tx.Exec(ctx, `INSERT INTO games(id,public_id,slug,status,content_rating,published_at,first_published_at)
	 VALUES ($1,'2222222222222222','v2-unbound','published','sfw',statement_timestamp(),statement_timestamp())`, unboundGame)
	require(err)
	_, err = tx.Exec(ctx, `INSERT INTO game_published_localizations(game_id,locale,name,summary,revision)
	 VALUES ($1,'en','Unbound fixture','Additional locally managed Steam source',1)`, unboundGame)
	require(err)
	_, err = tx.Exec(ctx, `INSERT INTO game_sources(id,game_id,platform_code,external_key,source_url)
	 VALUES ($1,$2,'steam','441','https://store.steampowered.com/app/441/')`, unboundSource, unboundGame)
	require(err)
	_, err = tx.Exec(ctx, `INSERT INTO harvest_v2_result_current (id,provider,source_key,section,condition_key,content_hash,
	 position,observed_at,received_at,egress_region,data)
	 SELECT uuidv7(),provider,'441',section,condition_key,content_hash,position,observed_at,received_at,upper(egress_region),
	  jsonb_set(data,'{app_id}','441') FROM harvest_v2_result_current
	  WHERE provider='steam' AND source_key='440' AND section='price'`)
	require(err)
	require(tx.Commit(ctx))
	count(0, "SELECT count(*) FROM collection_bindings WHERE game_source_id=$1", unboundSource)
	count(1, "SELECT count(*) FROM game_channel_quotes('us','USD',$2) WHERE game_source_id=$1 AND price#>>'{amounts,final}'='120'",
		unboundSource, productEgress)
	profile, err := catalog.New(pool).PublicGameProfile(ctx, catalog.ChannelMarket{Egress: productEgress}, "2222222222222222", "en")
	require(err)
	if len(profile.Sources) != 1 || len(profile.Sources[0].Quotes) != 1 || profile.Sources[0].Quotes[0].StoreCountry != "us" ||
		profile.Sources[0].Quotes[0].Amounts == nil || profile.Sources[0].Quotes[0].Amounts.Final == nil ||
		*profile.Sources[0].Quotes[0].Amounts.Final != 120 {
		t.Fatal("native game profile lost the quote for a source with no legacy or local collection binding")
	}

	// A new physical exit keeps the stored media references and hour identity
	// while the edited announcement retains its ID and records new provenance.
	var article uuid.UUID
	require(pool.QueryRow(ctx, "SELECT id FROM game_steam_events WHERE game_source_id=$1 AND announcement_gid='22' AND language=0 AND target_id IS NULL", source).Scan(&article))
	tx, err = pool.Begin(ctx)
	require(err)
	q := dbgen.New(tx)
	_, err = tx.Exec(ctx, "UPDATE game_steam_events SET hidden=true WHERE id=$1", article)
	require(err)
	duplicateMedia := entry(40, "assets", `{"language":"english","market":"US","section":"assets"}`, "8", "updated", string(assetsBody), now.Add(-time.Minute))
	duplicateHour := entry(41, "players", "{}", "1", "sample", players, firstPlayer.Add(10*time.Minute))
	revised := entry(42, "event_article", en, "c", "updated", strings.Replace(strings.Replace(english, `"author":"Studio",`, "", 1), "[b]Update[/b]", "[b]Updated article[/b]", 1), now.Add(-time.Minute))
	for _, item := range []v2Result{duplicateMedia, duplicateHour, revised} {
		item.EgressRegion = "us"
		require(new(steamProjection).project(ctx, q, "steam", uuid.NewV7(), item, true))
	}
	require(tx.Commit(ctx))
	count(1, "SELECT count(*) FROM game_source_media WHERE game_source_id=$1 AND capability='steam.assets'", source)
	count(2, "SELECT count(*) FROM game_player_daily d CROSS JOIN LATERAL jsonb_each(d.samples) p WHERE d.game_source_id=$1", source)
	count(1, "SELECT count(*) FROM game_steam_events WHERE id=$1 AND egress_region='jp' AND actual_egress_region='us' AND hidden AND metadata->>'author'='Studio'", article)
	// Restore the visible fixture for the separate public rating checks.
	_, err = pool.Exec(ctx, "UPDATE game_steam_events SET hidden=false WHERE id=$1", article)
	require(err)
	// An operator's removal must survive a subsequent change to a source URL.
	editor := catalog.New(pool)
	const publicID = "1111111111111111"
	var revision int64
	require(pool.QueryRow(ctx, "SELECT revision FROM games WHERE id=$1", game).Scan(&revision))
	receipt := dbgen.RecordManagementOperationParams{ActorID: uuid.NewV7(), ActorName: "Editor", ActorRole: "operator", RequestID: uuid.NewV7(), Action: "game.asset_presentation"}
	edited, err := editor.Manage(ctx, receipt, func(ctx context.Context, s *catalog.Service, _ *dbgen.Queries) (catalog.ManagementResult, error) {
		return s.EditGameAssetPresentation(ctx, publicID, catalog.GameAssetPresentationEdit{
			Revision: revision, Locale: "en", Remove: []catalog.GameAssetPosition{{Slot: "gallery", Position: 1000}},
		})
	})
	require(err)
	tx, err = pool.Begin(ctx)
	require(err)
	q = dbgen.New(tx)
	changedShot := entry(43, "media", mediaKey, "d", "updated", strings.Replace(media, "shot.jpg", "changed-shot.jpg", 1), now.Add(-time.Minute))
	changedShot.EgressRegion = "us"
	require(new(steamProjection).project(ctx, q, "steam", uuid.NewV7(), changedShot, true))
	require(tx.Commit(ctx))
	count(1, resources+` AND variant_key='full' AND url LIKE '%/changed-shot.jpg'`, screenshot)
	count(1, "SELECT count(*) FROM games WHERE id=$1 AND revision=$2", game, edited.Revision)
	count(1, "SELECT count(*) FROM game_asset_presentation_items WHERE game_id=$1 AND slot='gallery'", game)
	count(0, "SELECT count(*) FROM game_asset_presentation_items WHERE game_id=$1 AND slot='gallery' AND position=1000", game)
	count(1, `SELECT count(*) FROM game_asset_library l JOIN game_asset_variants v ON v.asset_id=l.asset_id
	  WHERE l.game_id=$1 AND v.url LIKE '%/changed-shot.jpg'`, game)
	count(8, resources, movie)
	// Superseded resources survive only while a presentation still uses them.
	count(0, `SELECT count(*) FROM game_asset_library l JOIN game_asset_variants v ON v.asset_id=l.asset_id
	  WHERE l.game_id=$1 AND v.url LIKE '%/shot.jpg'
	  AND NOT EXISTS (SELECT FROM game_asset_presentation_items i WHERE i.asset_id=l.asset_id)`, game)
	count(2, `SELECT count(*) FROM game_assets WHERE game_source_id=$1 AND source_candidate AND source_role IN ('screenshot','movie')`, source)

	t.Run("published_steam_visibility", func(t *testing.T) {
		const publicID = "1111111111111111"
		tx, err := pool.Begin(ctx)
		require(err)
		defer tx.Rollback(ctx)
		_, err = tx.Exec(ctx, `UPDATE games SET status='published',content_rating='nsfw',published_at=now()-interval '1 minute',first_published_at=now()-interval '1 minute' WHERE id=$1`, game)
		require(err)
		_, err = tx.Exec(ctx, `INSERT INTO game_published_localizations(game_id,locale,name,summary,revision)
		 VALUES ($1,'en','Steam news fixture','Isolated publication fixture',1)`, game)
		require(err)
		require(tx.Commit(ctx))

		service := catalog.New(pool)
		market := catalog.ChannelMarket{Egress: "intl"}
		if _, err := service.PublicGameNewsArticle(ctx, market, publicID, article); !errors.Is(err, catalog.ErrNotFound) {
			t.Fatalf("default content mode should hide the article, got %v", err)
		}
		visible, err := pool.Begin(ctx)
		require(err)
		defer visible.Rollback(ctx)
		scoped, err := database.WithNSFWVisibility(ctx, visible)
		require(err)
		story, err := service.PublicGameNewsArticle(scoped, market, publicID, article)
		require(err)
		if story.ID != article || story.AppID != "440" || story.Locale != "en" ||
			!strings.Contains(story.HTML, "Updated article") || story.URL != "https://store.steampowered.com/news/app/440/view/11" {
			t.Fatalf("unexpected public Steam article: %+v", story)
		}
		filter := catalog.GameRankingFilter{Locale: "en"}
		for _, scope := range []context.Context{ctx, scoped} {
			players, err := service.PlayerRankings(scope, market, filter)
			require(err)
			allowed := database.PublicMode(scope) == "NSFW"
			if slices.ContainsFunc(players.Items, func(item catalog.PlayerRank) bool { return item.PublicID == publicID }) != allowed {
				t.Fatalf("player ranking is inconsistent with %s visibility: %+v", database.PublicMode(scope), players.Items)
			}
		}
	})

	// A shared origin continues to collect for its other Site after one closes.
	q = dbgen.New(pool)
	const first = "0000000000000041"
	const second = "0000000000000042"
	const origin = "https://operating.example.org"
	var siteID uuid.UUID
	require(pool.QueryRow(ctx, `INSERT INTO sites(id,public_id,slug,status,content_rating,published_at,first_published_at)
	 VALUES (uuidv7(),$1,'operating-fixture','published','sfw',now(),now()) RETURNING id`, first).Scan(&siteID))
	_, err = pool.Exec(ctx, `INSERT INTO sites(id,public_id,slug) VALUES (uuidv7(),$1,'shared-fixture')`, second)
	require(err)
	_, err = pool.Exec(ctx, `INSERT INTO site_addresses(id,site_id,kind,url) SELECT uuidv7(),id,'primary',
	 CASE WHEN public_id=$2 THEN $1 ELSE $1||'/independent' END
	 FROM sites WHERE public_id IN ($2,$3)`, origin, first, second)
	require(err)
	t.Run("normalized Web origins and hostnames", func(t *testing.T) {
		tx, err := pool.Begin(ctx)
		require(err)
		defer tx.Rollback(ctx)
		addresses, err := catalog.NormalizeSiteAddresses([]catalog.Address{
			{Kind: "primary", URL: "http://BÜCHER.example.org:80/first"},
			{Kind: "alternate", URL: "https://bücher.example.org:443/second"},
			{Kind: "alternate", URL: "https://bücher.example.org:8443/third?source=site"},
			{Kind: "alternate", URL: "https://bücher.example.org:8443/fourth"},
			{Kind: "alternate", URL: "https://[::ffff:8.8.8.8]:8443/mapped"},
			{Kind: "alternate", URL: "https://8.8.8.8:8443/unmapped"},
		})
		require(err)
		for _, address := range addresses {
			_, err := tx.Exec(ctx, "INSERT INTO site_addresses(id,site_id,kind,url) VALUES(uuidv7(),$1,'alternate',$2)", siteID, address.URL)
			require(err)
		}
		queries := dbgen.New(tx)
		at := timestamp(time.Now().UTC())
		for i, want := range []int{1, 1, 2, 2, 2, 2} {
			key, err := catalog.HarvestOrigin(addresses[i].URL)
			require(err)
			keys, err := v2OriginKeys(key)
			require(err)
			ids, err := queries.SiteWebV2Addresses(ctx, dbgen.SiteWebV2AddressesParams{Origins: keys, ObservedAt: at})
			require(err)
			if len(ids) != want {
				t.Fatalf("%s matched %d addresses, want %d", key, len(ids), want)
			}
		}
		ids, err := queries.SiteWebV2DomainAddresses(ctx, dbgen.SiteWebV2DomainAddressesParams{
			Hostname: "xn--bcher-kva.example.org", ObservedAt: at,
		})
		require(err)
		if len(ids) != 4 {
			t.Fatalf("expected four DNS/RDAP addresses across schemes and ports, got %d", len(ids))
		}
	})
	setStatus := func(status string, allowVisit bool) {
		t.Helper()
		require(q.UpdateSiteOperating(ctx, dbgen.UpdateSiteOperatingParams{
			ID: siteID, OperatingStatus: status, SuspendedVisitAllowed: allowVisit, Actor: "test",
		}))
	}
	addresses := func(at time.Time, want int, includeFirst bool) {
		t.Helper()
		ids, err := q.SiteWebV2Addresses(ctx, dbgen.SiteWebV2AddressesParams{Origins: []string{origin}, ObservedAt: timestamp(at)})
		require(err)
		rows, err := q.SiteWebV2Periods(ctx, dbgen.SiteWebV2PeriodsParams{AddressIds: ids, ObservedAt: timestamp(at)})
		require(err)
		if len(rows) != want || slices.ContainsFunc(rows, func(row dbgen.SiteWebV2PeriodsRow) bool { return row.SiteID == siteID }) != includeFirst {
			t.Fatalf("unexpected V2 attribution at %s: %+v", at, rows)
		}
	}
	click := func(want int64) {
		t.Helper()
		rows, err := q.CountNavigationInteraction(ctx, dbgen.CountNavigationInteractionParams{
			PublicID: first, Outbound: 1, UtcDay: pgtype.Date{Time: now, Valid: true},
		})
		require(err)
		if rows != want {
			t.Fatalf("wanted %d counted click, got %d", want, rows)
		}
	}

	setStatus("suspended", false)
	addresses(time.Now(), 2, true)
	click(0)
	setStatus("suspended", true)
	click(1)
	setStatus("closed", false)
	closedAt := time.Now()
	addresses(closedAt, 1, false)
	firstSources, err := q.HarvestFirstSources(ctx, dbgen.HarvestFirstSourcesParams{Provider: "web", Ids: []string{first}})
	require(err)
	inventory, err := q.HarvestWebInventory(ctx)
	require(err)
	if len(firstSources) != 0 || !slices.Contains(inventory, origin+"/independent") {
		t.Fatalf("closed Site took ownership of a shared collection origin: %v / %v", firstSources, inventory)
	}
	click(0)
	rows, err := q.CountNavigationInteraction(ctx, dbgen.CountNavigationInteractionParams{
		PublicID: first, Detail: 1, UtcDay: pgtype.Date{Time: now, Valid: true},
	})
	require(err)
	if rows != 1 {
		t.Fatal("closed public Site did not record an eligible profile view")
	}
	setStatus("read_only", false)
	_, err = q.OpenSiteAddressPeriods(ctx, siteID)
	require(err)
	addresses(closedAt, 1, false)
	addresses(time.Now().Add(time.Second), 2, true)
	click(1)
	count(1, "SELECT count(*) FROM site_interaction_days WHERE site_id=$1 AND detail_views=1 AND outbound_clicks=2", siteID)

	// Recreate two closed intervals, then apply observations in arrival order.
	// Both Sites share the origin, while their independently owned paths and
	// attribution periods remain distinct.
	var addressID, otherID uuid.UUID
	require(pool.QueryRow(ctx, "SELECT id FROM site_addresses WHERE site_id=$1", siteID).Scan(&addressID))
	require(pool.QueryRow(ctx, "SELECT id FROM sites WHERE public_id=$1", second).Scan(&otherID))
	_, err = pool.Exec(ctx, "DELETE FROM site_address_periods WHERE address_id=$1", addressID)
	require(err)
	_, err = pool.Exec(ctx, `INSERT INTO site_address_periods(address_id,kind,effective_from,effective_until)
	 VALUES ($1,'primary','2025-06-01 UTC','2025-06-03 UTC'),
	 ($1,'alternate','2025-06-05 UTC','2025-06-07 UTC'),($1,'primary','2025-06-09 UTC',NULL)`, addressID)
	require(err)
	_, err = pool.Exec(ctx, `UPDATE site_address_periods p SET effective_from='2025-06-04 UTC'
	 FROM site_addresses a WHERE p.address_id=a.id AND a.site_id=$1`, otherID)
	require(err)
	web := func(position int64, day, hour, response int, current bool) {
		t.Helper()
		at := time.Date(2025, time.June, day, hour, 0, 0, 0, time.UTC)
		item := entry(position, "http", "{}", "f", "current",
			fmt.Sprintf(`{"origin":%q,"final_url":%q,"status":%d,"ruleset_version":"web-passive-1"}`, origin, origin, response), at)
		item.SourceKey = origin
		tx, err := pool.Begin(ctx)
		require(err)
		defer tx.Rollback(ctx)
		require(new(steamProjection).project(ctx, dbgen.New(tx), "web", uuid.NewV7(), item, current))
		require(tx.Commit(ctx))
	}
	web(50, 0, 12, 200, true) // provider cache predates both claims
	count(0, "SELECT count(*) FROM site_web_v2_current WHERE site_id IN ($1,$2)", siteID, otherID)
	web(51, 9, 12, 200, true) // snapshot's current result
	web(52, 2, 12, 200, false)
	web(53, 1, 12, 302, false) // late predecessor to the first period's known event
	web(54, 3, 12, 503, false) // first closure
	web(55, 6, 12, 200, false) // late result from an alternate period
	web(56, 8, 12, 503, false) // second closure, other Site still eligible
	web(57, 9, 9, 301, false)  // higher received position, older observation
	web(52, 2, 12, 200, true)  // replays must preserve scoped history
	web(58, 5, 13, 200, false) // same-value late observation becomes earliest confirmation
	web(59, 1, 0, 201, false)  // exactly the inclusive start
	count(1, "SELECT count(*) FROM site_web_v2_current WHERE site_id=$1 AND position=51", siteID)
	web(60, 10, 12, 200, true)
	count(1, "SELECT count(*) FROM site_web_v2_current WHERE site_id=$1 AND position=60", siteID)
	count(1, "SELECT count(*) FROM site_web_v2_current WHERE site_id=$1 AND position=60", otherID)
	count(0, "SELECT count(*) FROM site_web_v2_changes WHERE site_id=$1 AND position IN (54,56)", siteID)
	count(1, "SELECT count(*) FROM site_web_v2_changes WHERE site_id=$1 AND position=52 AND prior_value->>'status'='302'", siteID)
	count(1, "SELECT count(*) FROM site_web_v2_changes WHERE site_id=$1 AND position=51 AND prior_value->>'status'='301'", siteID)
	count(1, "SELECT count(*) FROM site_web_v2_changes WHERE site_id=$1 AND position=58 AND purpose='alternate' AND event_kind='baseline'", siteID)
	count(0, "SELECT count(*) FROM site_web_v2_changes WHERE site_id=$1 AND position=55", siteID)
	count(1, "SELECT count(*) FROM site_web_v2_changes WHERE site_id=$1 AND position=56", otherID)
	count(3, "SELECT count(*) FROM site_web_v2_coverage WHERE site_id=$1", siteID)
	count(1, "SELECT count(*) FROM site_web_v2_coverage WHERE site_id=$1 AND last_result->>'position'='60'", siteID)

	service := catalog.New(pool)
	start := make(chan struct{})
	outcomes := make(chan error, 2)
	for _, address := range []string{"http://CONCURRENT.example.org:80/", "https://concurrent.example.org:443"} {
		go func() {
			<-start
			_, err := service.CreateSite(ctx, catalog.SiteInput{
				Editorial: catalog.Editorial{Slug: "concurrent-claim", Localizations: []catalog.Localization{{Locale: "en", Name: "Concurrent claim"}}},
				Addresses: []catalog.Address{{URL: address, Kind: "primary"}},
			})
			outcomes <- err
		}()
	}
	close(start)
	one, two := <-outcomes, <-outcomes
	var ownership catalog.SiteAddressConflict
	if !(one == nil && errors.As(two, &ownership) || two == nil && errors.As(one, &ownership)) {
		t.Fatalf("parallel writers must establish exactly one claim: %v / %v", one, two)
	}

	t.Run("Web snapshot, partial, recovery and retention", func(t *testing.T) {
		testNativeV2Web(t, pool)
	})
	t.Run("membership preserves hourly and daily history", func(t *testing.T) { testMembershipContinuity(t, pool) })
}
