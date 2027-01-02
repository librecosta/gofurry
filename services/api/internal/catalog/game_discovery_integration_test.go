//go:build integration

package catalog

import (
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
)

func TestGameDiscoveryPostgreSQL(t *testing.T) {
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
	s := New(pool).WithGameInteractions(true)
	q := dbgen.New(pool)
	market := ChannelMarket{Country: "cn", Egress: "cn"}
	exec := func(query string, args ...any) {
		t.Helper()
		_, err := pool.Exec(ctx, query, args...)
		ok(t, err)
	}
	key := uuid.NewV7().String()
	makeGame := func(n string, sources []Source, tags []string, published bool) dbgen.Game {
		t.Helper()
		in := GameInput{Editorial: Editorial{Slug: n + "-" + key, Localizations: []Localization{{Locale: "en", Name: "EB " + key + " " + n}}}, Sources: sources}
		if tags != nil {
			in.Information = &GameInformation{SupportedLanguages: []string{"en", "zh-Hans"}, RuntimePlatforms: []string{"web"},
				Classification: &GameClassification{Primary: "adventure", Tags: tags}}
		}
		g, err := s.CreateGame(ctx, in)
		ok(t, err)
		if published {
			g, err = publishCatalogGame(t, ctx, s, g)
			ok(t, err)
		}
		return g
	}
	url := "https://example.org/dev-discovery/" + key
	seed := time.Now().UnixNano()%40000000 + 4100000000
	base := fmt.Sprint(seed)
	promo := fmt.Sprint(seed + 1)
	demo := fmt.Sprint(seed + 2)
	stale := fmt.Sprint(seed + 3)
	unavailable := fmt.Sprint(seed + 4)
	retired := fmt.Sprint(seed + 5)
	full := makeGame("browser", []Source{{PlatformCode: "website", SourceURL: url, FreeDistribution: true}}, []string{"feral", "story-rich", "investigation", "detective", "vr"}, true)
	mixed := makeGame("offer", []Source{{PlatformCode: "steam", ExternalKey: base}, {PlatformCode: "steam", ExternalKey: promo}}, []string{"feral", "story-rich", "detective", "vr"}, true)
	normal := makeGame("priced", []Source{{PlatformCode: "steam", ExternalKey: stale}}, []string{"co-op"}, true)
	missing := makeGame("unavailable", []Source{{PlatformCode: "steam", ExternalKey: unavailable}}, nil, true)
	retiredGame := makeGame("delisted", []Source{{PlatformCode: "steam", ExternalKey: retired, Delisted: true}}, nil, true)
	trial := makeGame("demo", []Source{{PlatformCode: "steam", ExternalKey: demo}}, nil, true)
	hidden := makeGame("draft", nil, []string{"investigation", "detective", "vr"}, false)
	now := time.Now().UTC()
	today := pgtype.Date{Time: now, Valid: true}
	var channel uuid.UUID
	ok(t, pool.QueryRow(ctx, "SELECT id FROM game_sources WHERE game_id=$1 AND platform_code='website'", full.ID).Scan(&channel))
	record := func(id string, channel *uuid.UUID, click bool) int64 {
		t.Helper()
		p := dbgen.CountGameInteractionParams{PublicID: id, ChannelID: channel, UtcDay: today, Detail: 1}
		if click {
			p.Outbound, p.Detail = 1, 0
		}
		n, err := q.CountGameInteraction(ctx, p)
		ok(t, err)
		return n
	}
	if record(full.PublicID, nil, false) != 1 || record(full.PublicID, &channel, true) != 1 ||
		record(mixed.PublicID, &channel, true) != 0 || record(hidden.PublicID, nil, false) != 0 {
		t.Fatal("interaction publication or channel ownership is incorrect")
	}
	exec("INSERT INTO game_interaction_days VALUES ($1,$2::date-1,8,1)", full.ID, today)
	_, err = q.RefreshNavigationHeat(ctx, dbgen.RefreshNavigationHeatParams{WindowEnd: today, ComputedAt: pgtype.Timestamptz{Time: now, Valid: true}})
	ok(t, err)
	profile, err := s.PublicGameProfile(ctx, market, full.PublicID, "en")
	ok(t, err)
	if profile.Statistics == nil || profile.Statistics.TotalDetailViews != 9 || profile.Statistics.TotalOutboundClicks != 2 ||
		profile.Statistics.HeatScore == nil || *profile.Statistics.HeatScore != 13 || len(profile.Related) == 0 ||
		slices.ContainsFunc(profile.Related, func(game RelatedGame) bool { return game.PublicID == full.PublicID }) {
		t.Fatalf("unexpected statistics or game similarity: %+v %+v", profile.Statistics, profile.Related)
	}
	exec("INSERT INTO harvest_v2_result_sync(provider) VALUES ('steam') ON CONFLICT DO NOTHING")
	quote := func(app, market, currency, state string, list, current, discount int, hours int) {
		t.Helper()
		exec(`INSERT INTO harvest_v2_result_current
    (id,provider,source_key,section,condition_key,content_hash,position,observed_at,received_at,egress_region,data)
    VALUES (uuidv7(),'steam',$1::text,'price',jsonb_build_object('language','english','market',$2::text)::text,
     repeat('1',64),1,$3,$3,'cn',jsonb_build_object('app_id',$1,'tier','observed_storefront',
      'source_url','https://store.steampowered.com/api/appdetails','state',$4::text,'amounts',
      CASE WHEN $4='free' THEN NULL ELSE jsonb_build_object('currency',$5::text,'initial',$6::int,'final',$7::int,'discount_percent',$8::int) END))`,
			app, market, now.Add(-time.Duration(hours)*time.Hour), state, currency, list, current, discount)
	}
	quote(base, "cn", "CNY", "priced", 4600, 4600, 0, 1)
	quote(promo, "cn", "CNY", "zero_price", 3200, 0, 100, 0)
	quote(stale, "cn", "CNY", "priced", 700, 700, 0, 1)
	quote(stale, "hk", "HKD", "priced", 1800, 1800, 0, 1)
	quote(stale, "us", "USD", "priced", 400, 400, 0, 70)
	exec(`INSERT INTO game_source_metadata(game_source_id,locale,store_country,egress_region,section,
 binding_id,scope_key,epoch,position,event_at,state,output_schema,ruleset,observation_id,content_hash,observed_at,confirmed_at,payload)
 SELECT id,'en','us','cn','details',uuidv7(),repeat('a',64),uuidv7(),1,now(),'present',1,'gofurry-steam-1',
 uuidv7(),repeat('b',64),now(),now(),'{"type":"demo","name":"Steam trial"}'
 FROM game_sources WHERE platform_code='steam' AND external_key=$1`, demo)
	quote(demo, "cn", "CNY", "free", 0, 0, 0, 1)
	quote(retired, "cn", "CNY", "priced", 3000, 100, 97, 1)
	quote(unavailable, "cn", "CNY", "unavailable", 0, 0, 0, 1)

	release := func(app, value string, available bool) uuid.UUID {
		t.Helper()
		var game, source uuid.UUID
		ok(t, pool.QueryRow(ctx, "SELECT game_id,id FROM game_sources WHERE platform_code='steam' AND external_key=$1", app).Scan(&game, &source))
		remote, binding := uuid.NewV7(), uuid.NewV7()
		exec("INSERT INTO collection_sources(id,namespace,provider,resource_type,external_key,target_id) VALUES($1,'e-b-test','steam','app',$2,$3)", remote, app, uuid.NewV7())
		exec("INSERT INTO collection_bindings(id,source_id,resource_type,game_id,game_source_id,purpose,effective_from) VALUES($1,$2,'app',$3,$4,'steam',$5)", binding, remote, game, source, now.Add(-time.Hour))
		stamp := pgtype.Timestamptz{Time: now, Valid: true}
		ok(t, q.PutSteamDailyFact(ctx, dbgen.PutSteamDailyFactParams{
			BindingID: binding, Kind: "release", Value: []byte(value), Market: "us", Locale: "en", Egress: "cn",
			ObservedAt: stamp, ConfirmedAt: stamp, ObservationID: uuid.NewV7(),
		}))
		if available {
			ok(t, q.PutSteamFirstObserved(ctx, dbgen.PutSteamFirstObservedParams{BindingID: binding, ObservedAt: stamp, ObservationID: uuid.NewV7()}))
		}
		return source
	}
	release(demo, `{"state":"available","precision":"unknown"}`, false)
	var eligible bool
	ok(t, pool.QueryRow(ctx, `SELECT EXISTS (SELECT FROM game_steam_fact_binding($1))`, trial.ID).Scan(&eligible))
	if eligible {
		t.Fatal("Steam demo selected as the full game's fact binding")
	}
	pastDay := now.AddDate(0, 0, -1).Format(time.DateOnly)
	preferred := release(base, fmt.Sprintf(`{"state":"upcoming","precision":"day","exact_date":%q}`, pastDay), false)
	release(promo, fmt.Sprintf(`{"state":"available","precision":"day","exact_date":%q}`, pastDay), true)
	pastPrice := now.Add(-20 * time.Minute)
	exec(`INSERT INTO game_price_observations
		(game_source_id,binding_id,observation_id,egress_region,store_country,currency,locale,utc_day,
		 observed_at,state,original,final,discount,confirmed_at,output_schema)
		SELECT b.game_source_id,b.id,uuidv7(),'cn','cn','CNY','en',($2::timestamptz AT TIME ZONE 'UTC')::date,
		 $2,'priced',3200,800,75,$2,3
		FROM collection_bindings b JOIN game_sources s ON s.id=b.game_source_id
		WHERE s.external_key=$1 AND b.effective_until IS NULL`, promo, pastPrice)
	exec("UPDATE games SET intake_display_source=$2 WHERE id=$1", mixed.ID, preferred)
	future := now.AddDate(0, 2, 0)
	monthStart := time.Date(future.Year(), future.Month(), 1, 0, 0, 0, 0, time.UTC)
	release(stale, fmt.Sprintf(`{"state":"upcoming","precision":"month","window_start":%q,"window_end":%q}`,
		monthStart.Format(time.DateOnly), monthStart.AddDate(0, 1, -1).Format(time.DateOnly)), false)
	release(unavailable, fmt.Sprintf(`{"state":"upcoming","precision":"day","exact_date":%q}`, pastDay), false)
	mixedProfile, err := s.PublicGameProfile(ctx, market, mixed.PublicID, "en")
	ok(t, err)
	if mixedProfile.ReleaseState != "released" || mixedProfile.Release == nil || mixedProfile.Release.AppID != promo ||
		mixedProfile.Release.FirstObservedAvailableOn == nil || *mixedProfile.Release.FirstObservedAvailableOn != now.Format(time.DateOnly) {
		t.Fatalf("invalid release promotion %+v", mixedProfile.Release)
	}
	planned, err := s.PublicGameProfile(ctx, market, normal.PublicID, "en")
	ok(t, err)
	if planned.ReleaseState != "upcoming" || planned.Release == nil || planned.Release.Day != nil || planned.Release.WindowStart == nil {
		t.Fatalf("approximate release became an exact date: %+v", planned.Release)
	}
	players := func(app string, n int64, ago time.Duration) {
		t.Helper()
		observed := now.Add(-ago)
		exec(`INSERT INTO game_player_daily (game_source_id,egress_region,utc_day,samples)
    SELECT id,'cn',($2::timestamptz AT TIME ZONE 'UTC')::date,jsonb_build_object(extract(hour FROM ($2::timestamptz AT TIME ZONE 'UTC'))::int::text,jsonb_build_array($3::bigint,$2::timestamptz))
    FROM game_sources WHERE external_key=$1 AND platform_code='steam'
    ON CONFLICT (game_source_id,egress_region,utc_day) DO UPDATE SET samples=game_player_daily.samples||excluded.samples`, app, observed, n)
	}
	players(base, 0, time.Hour)
	players(base, 100, 73*time.Hour)
	players(base, 80, 74*time.Hour)
	players(base, 40, 240*time.Hour)
	players(stale, 50, 73*time.Hour)
	players(demo, 999999, time.Hour)
	has := func(items []GameCard, id string) bool {
		return slices.ContainsFunc(items, func(g GameCard) bool { return g.PublicID == id })
	}
	home, err := s.GameHome(ctx, market, "en")
	ok(t, err)
	if !has(home.Free, full.PublicID) || has(home.Free, mixed.PublicID) || has(home.Free, trial.PublicID) ||
		!has(home.Trending, full.PublicID) || !has(home.Offers, mixed.PublicID) || has(home.Offers, retiredGame.PublicID) ||
		!slices.ContainsFunc(home.Offers, func(game GameCard) bool {
			return game.PublicID == mixed.PublicID && game.Price != nil && game.Price.AppID == promo
		}) {
		t.Fatalf("invalid discovery lanes: free=%t hot=%t offer=%t", has(home.Free, full.PublicID), has(home.Trending, full.PublicID), has(home.Offers, mixed.PublicID))
	}
	if !has(home.Released, mixed.PublicID) || !has(home.Upcoming, normal.PublicID) ||
		has(home.Upcoming, missing.PublicID) || has(home.Released, missing.PublicID) {
		t.Fatalf("release discovery published an overdue plan or missed an available title")
	}
	dir, err := s.GameDirectory(ctx, market, ChannelCriteria{Locale: "en", Keyword: key, Price: "free", Terms: []string{"adventure", "feral"}, Languages: []string{"zh-hans"}, Limit: 1})
	ok(t, err)
	if dir.Total == nil || *dir.Total != 1 || len(dir.Items) != 1 || dir.Items[0].PublicID != full.PublicID {
		t.Fatalf("free directory %+v", dir)
	}
	terms := 0
	for _, group := range dir.Taxonomy {
		terms += len(group.Terms)
	}
	if len(dir.Taxonomy) != 10 || terms != 135 || len(dir.GenreOptions) != 23 {
		t.Fatalf("directory registry has %d groups, %d terms and %d genres", len(dir.Taxonomy), terms, len(dir.GenreOptions))
	}
	for _, check := range []struct {
		filters ChannelCriteria
		want    []string
	}{
		{ChannelCriteria{Genres: []string{"rpg"}, Tag: "adventure", Terms: []string{"feral", "anthro"}, Store: "website,steam", System: "web,linux"}, []string{full.PublicID, mixed.PublicID}},
		{ChannelCriteria{Terms: []string{"feral", "co-op"}}, nil},
		{ChannelCriteria{TagsAll: []string{"feral", "investigation"}}, []string{full.PublicID}},
		{ChannelCriteria{Terms: []string{"feral", "anthro", "adventure"}, TagsAll: []string{"story-rich", "vr"}, TagsExclude: []string{"investigation"}, Rating: "sfw"}, []string{mixed.PublicID}},
		{ChannelCriteria{TagsExclude: []string{"feral", "co-op"}}, []string{missing.PublicID, retiredGame.PublicID, trial.PublicID}},
		{ChannelCriteria{Terms: []string{"adventure"}, TagsAll: []string{"anthro"}}, nil},
		{ChannelCriteria{Terms: []string{"investigation", "rts", "detective", "vr"}}, []string{full.PublicID}},
		{ChannelCriteria{Store: "itch_io,website", System: "windows,web"}, []string{full.PublicID}},
		{ChannelCriteria{Store: "website", System: "windows,linux"}, nil},
		{ChannelCriteria{ReleasedFrom: pastDay, ReleasedTo: pastDay}, []string{mixed.PublicID}},
		{ChannelCriteria{PlayableFrom: now.Format(time.DateOnly), PlayableTo: now.Format(time.DateOnly)}, []string{mixed.PublicID}},
		{ChannelCriteria{PlannedFrom: monthStart.AddDate(0, 0, 7).Format(time.DateOnly), PlannedTo: monthStart.AddDate(0, 0, 7).Format(time.DateOnly)}, []string{normal.PublicID}},
	} {
		check.filters.Locale, check.filters.Keyword = "en", key
		page, err := s.GameDirectory(ctx, market, check.filters)
		ok(t, err)
		if page.Total == nil || *page.Total != int64(len(check.want)) {
			t.Fatalf("%+v returned %d games, want %d", check.filters, len(page.Items), len(check.want))
		}
		for _, id := range check.want {
			if !has(page.Items, id) {
				t.Fatalf("%+v did not return %s", check.filters, id)
			}
		}
	}
	empty, err := s.GameDirectory(ctx, market, ChannelCriteria{Locale: "en", Keyword: key + " unmatched", Limit: 1})
	ok(t, err)
	if empty.Total == nil || *empty.Total != 0 || len(empty.Items) != 0 {
		t.Fatalf("empty directory %+v", empty)
	}
	first, err := s.GameDirectory(ctx, market, ChannelCriteria{Locale: "en", Limit: 1})
	ok(t, err)
	second, err := s.GameDirectory(ctx, market, ChannelCriteria{Locale: "en", Limit: 1, After: first.After})
	ok(t, err)
	if first.Total == nil || second.Total == nil || *first.Total != *second.Total || first.After == "" ||
		len(second.Items) != 1 || first.Items[0].PublicID == second.Items[0].PublicID {
		t.Fatal("recent paging does not preserve totals or identity")
	}
	discount, err := s.MarketRankings(ctx, market, GameRankingFilter{Locale: "en", Sort: "discount"})
	ok(t, err)
	at := slices.IndexFunc(discount.Items, func(item MarketRank) bool { return item.PublicID == mixed.PublicID })
	if at < 0 || discount.Items[at].Quote.AppID != promo || discount.Items[at].ObservedMinimum == nil ||
		discount.Items[at].ObservedMinimum.Amount != 800 || discount.Items[at].ObservedMinimum.From != pastPrice.Format(time.DateOnly) {
		t.Fatalf("discount source or observed minimum %+v", discount)
	}
	for _, check := range []struct {
		market, currency string
		included         bool
	}{{"cn", "CNY", true}, {"hk", "HKD", true}, {"us", "USD", false}} {
		budget, err := s.MarketRankings(ctx, market, GameRankingFilter{Locale: "en", Sort: "budget", Market: check.market})
		ok(t, err)
		if budget.Currency != check.currency || slices.ContainsFunc(budget.Items, func(item MarketRank) bool { return item.PublicID == normal.PublicID }) != check.included ||
			slices.ContainsFunc(budget.Items, func(item MarketRank) bool {
				return item.PublicID == trial.PublicID || item.PublicID == missing.PublicID || item.PublicID == retiredGame.PublicID
			}) {
			t.Fatalf("invalid budget %+v", budget)
		}
	}
	// One source with ten quotes must not be truncated or grouped by currency.
	regional := []struct {
		market, currency string
		amount           int
	}{
		{"us", "USD", 400}, {"tw", "TWD", 43000}, {"jp", "JPY", 340000}, {"de", "EUR", 2950},
		{"br", "BRL", 8999}, {"tr", "USD", 1300}, {"ru", "RUB", 139900}, {"ar", "USD", 1200},
	}
	for _, r := range regional {
		if r.market == "us" {
			exec(`UPDATE harvest_v2_result_current SET observed_at=now()
 WHERE source_key=$1 AND condition_key::jsonb->>'market'='us'`, stale)
		} else {
			quote(stale, r.market, r.currency, "priced", r.amount, r.amount, 0, 1)
		}
	}
	regionalProfile, err := s.PublicGameProfile(ctx, market, normal.PublicID, "en")
	ok(t, err)
	if len(regionalProfile.Sources) != 1 || len(regionalProfile.Sources[0].Quotes) != 10 {
		t.Fatalf("regional profile: %+v", regionalProfile.Sources)
	}
	for _, r := range regional {
		page, err := s.GameDirectory(ctx, market, ChannelCriteria{Locale: "en", Keyword: key, Market: r.market, Sort: "price_asc"})
		ok(t, err)
		if !slices.ContainsFunc(page.Items, func(item GameCard) bool {
			return item.PublicID == normal.PublicID && item.Price != nil && item.Price.StoreCountry == r.market && item.Price.Amounts != nil && item.Price.Amounts.Currency == r.currency && *item.Price.Amounts.Final == int64(r.amount)
		}) {
			t.Fatalf("wrong directory quote for %s: %+v", r.market, page.Items)
		}
		ranks, err := s.MarketRankings(ctx, market, GameRankingFilter{Locale: "zh", Market: r.market, Sort: "budget"})
		ok(t, err)
		if ranks.Currency != r.currency || len(ranks.BudgetOptions) == 0 {
			t.Fatalf("wrong ranking store: %+v", ranks)
		}
	}

	t.Run("reference markets", func(t *testing.T) {
		// Mark unselected current results stale without touching source history.
		for _, tc := range []struct{ active, zh, en string }{
			{"cn,hk,us,de,jp", "cn", "us"}, {"hk,us,de,jp", "hk", "us"}, {"us", "us", "us"},
			{"cn,hk,de,jp", "cn", "de"}, {"jp", "", "jp"}, {"tr,ar", "", ""}, {"hk,jp", "hk", "jp"},
		} {
			exec(`UPDATE harvest_v2_result_current SET observed_at=now()-CASE WHEN condition_key::jsonb->>'market'=ANY($2::text[]) THEN interval '1 hour' ELSE interval '49 hours' END WHERE source_key=$1 AND section='price'`, stale, strings.Split(tc.active, ","))
			japan := ""
			if strings.Contains(tc.active, "jp") {
				japan = "jp"
			}
			for _, check := range []struct{ locale, order, want string }{{"zh", "cn,hk,us", tc.zh}, {"en", "us,de,jp", tc.en}, {"zh", "jp", japan}} {
				scoped, valid := market.WithRegions(check.order)
				if !valid {
					t.Fatal(check.order)
				}
				page, err := s.GameDirectory(ctx, scoped, ChannelCriteria{Locale: check.locale, Keyword: key + " priced"})
				ok(t, err)
				if len(page.Items) != 1 {
					t.Fatal(len(page.Items))
				}
				item := page.Items[0]
				got := ""
				if item.Price != nil {
					got = item.Price.StoreCountry
					if item.Price.Amounts.Currency != SteamCurrency(got) {
						t.Fatal(item.Price)
					}
				}
				if got != check.want || item.FreeDistribution {
					t.Fatalf("active %s preference %s got %q want %q", tc.active, check.order, got, check.want)
				}
			}
		}
	})
	t.Run("budget boundaries and cursors", func(t *testing.T) {
		byID := map[string]int{}
		for i, amount := range []int{0, 1, 999, 1000, 1001, 1500, 1501, 2000, 2001, 2500, 2501, 999} {
			app := fmt.Sprint(seed + 100 + int64(i))
			game := makeGame(fmt.Sprintf("boundary-%d", i), []Source{{PlatformCode: "steam", ExternalKey: app}}, nil, true)
			byID[game.PublicID] = amount
			if amount == 0 {
				quote(app, "cn", "CNY", "free", 0, 0, 0, 1)
			} else if i == 11 {
				quote(app, "cn", "CNY", "priced", 1998, amount, 50, 1)
			} else {
				quote(app, "cn", "CNY", "priced", amount, amount, 0, 1)
			}
		}
		seen := map[string]bool{}
		lower := 0
		for _, upper := range []int{1000, 1500, 2000, 2500} {
			f := GameRankingFilter{Locale: "zh", Market: "cn", Sort: "budget", Budget: int64(upper), Limit: 2}
			last, discount := 0, 101
			for {
				page, e := s.MarketRankings(ctx, market, f)
				ok(t, e)
				for _, item := range page.Items {
					amount, ours := byID[item.PublicID]
					if !ours {
						continue
					}
					d := int(*item.Quote.Amounts.Discount)
					if amount <= lower || amount > upper || amount < last || amount == last && d > discount || seen[item.PublicID] {
						t.Fatalf("incorrect budget %d: %+v", upper, item)
					}
					seen[item.PublicID] = true
					last, discount = amount, d
				}
				if page.After == "" {
					break
				}
				f.After = page.After
				other := f
				other.Market = "us"
				if _, e = s.MarketRankings(ctx, market, other); e != ErrInvalid {
					t.Fatal("cross-market cursor accepted")
				}
				other = f
				other.Budget = 2500
				if upper == 2500 {
					other.Budget = 1000
				}
				if _, e = s.MarketRankings(ctx, market, other); e != ErrInvalid {
					t.Fatal("cross-band cursor accepted")
				}
			}
			lower = upper
		}
		if len(seen) != 10 {
			t.Fatalf("budget count %d", len(seen))
		}
		cap := int64(1500)
		cumulative, e := s.GameDirectory(ctx, market, ChannelCriteria{Locale: "zh", Keyword: key + " boundary", Market: "cn", MaxPrice: &cap})
		ok(t, e)
		if len(cumulative.Items) != 7 {
			t.Fatalf("cumulative results %d", len(cumulative.Items))
		}
	})
	latest, err := s.PlayerRankings(ctx, market, GameRankingFilter{Locale: "en"})
	ok(t, err)
	zero := slices.IndexFunc(latest.Items, func(item PlayerRank) bool { return item.PublicID == mixed.PublicID })
	if zero < 0 || latest.Items[zero].Latest == nil || *latest.Items[zero].Latest != 0 || latest.Items[zero].Average != 55 ||
		latest.Items[zero].Samples != 4 || slices.ContainsFunc(latest.Items, func(item PlayerRank) bool { return item.PublicID == trial.PublicID || item.PublicID == normal.PublicID }) {
		t.Fatalf("latest players %+v", latest)
	}

	average, err := s.PlayerRankings(ctx, market, GameRankingFilter{Locale: "en", Sort: "average_30d"})
	ok(t, err)
	if !slices.ContainsFunc(average.Items, func(item PlayerRank) bool {
		return item.PublicID == normal.PublicID && item.Average == 50 && item.Latest == nil && item.PeakDay == nil
	}) || !slices.ContainsFunc(average.Items, func(item PlayerRank) bool {
		return item.PublicID == mixed.PublicID && item.Average == 55 && item.Latest != nil && *item.Latest == 0 && item.PeakDay != nil && *item.PeakDay == 0
	}) {
		t.Fatalf("comparison metrics changed eligibility or omitted zero values: %+v", average)
	}
	for _, by := range []string{"latest", "peak_24h", "average_30d", "discount", "price", "budget"} {
		f := GameRankingFilter{Locale: "en", Sort: by, Limit: 1}
		if by == "latest" || by == "peak_24h" || by == "average_30d" {
			page, e := s.PlayerRankings(ctx, market, f)
			ok(t, e)
			if len(page.Items) != 1 || page.Items[0].PublicID != mixed.PublicID {
				t.Fatalf("unexpected first %s result: %+v", by, page)
			}
			continue
		}
		page, e := s.MarketRankings(ctx, market, f)
		ok(t, e)
		if len(page.Items) != 1 || page.Items[0].Quote.StoreCountry != "cn" || page.Items[0].Quote.Amounts == nil || page.Items[0].Quote.Amounts.Currency != "CNY" {
			t.Fatalf("inconsistent %s price context: %+v", by, page)
		}
	}

	short, err := s.PublicGameInsights(ctx, market, mixed.PublicID, base, "cn", "en", 7)
	ok(t, err)
	long, err := s.PublicGameInsights(ctx, market, mixed.PublicID, base, "us", "en", 30)
	ok(t, err)
	if short.Players == nil || long.Players == nil || *short.Players != *long.Players ||
		short.Players.Latest.Count != 0 || short.Players.Peak != 100 || short.Players.Mean != latest.Items[zero].Average ||
		len(short.PlayerDays) >= len(long.PlayerDays) {
		t.Fatalf("player overview changed with range or market: short %+v, long %+v", short.Players, long.Players)
	}

	t.Run("nested release precision", func(t *testing.T) {
		ranges := []struct{ precision, from, to string }{
			{"day", "2026-01-01", ""}, {"day", "2026-01-15", ""}, {"month", "2026-01-01", "2026-01-31"},
			{"day", "2026-03-31", ""}, {"quarter", "2026-01-01", "2026-03-31"}, {"day", "2026-12-31", ""},
			{"year", "2026-01-01", "2026-12-31"}, {"day", "2027-01-01", ""}, {"unknown", "", ""}, {"day", "2026-01-15", ""},
		}
		for pass, sortKey := range []string{"upcoming_asc", "release_desc"} {
			state := "upcoming"
			order := []int{0, 1, 9, 2, 3, 4, 5, 6, 7, 8}
			if pass == 1 {
				state = "available"
				order = []int{7, 5, 3, 1, 9, 0, 2, 4, 6, 8}
			}
			ids := make([]string, len(ranges))
			for i, r := range ranges {
				app := fmt.Sprint(seed + 300 + int64(pass*20+i))
				game := makeGame(fmt.Sprintf("dates-%d-%d", pass, i), []Source{{PlatformCode: "steam", ExternalKey: app}}, nil, true)
				ids[i] = game.PublicID
				extra := ""
				if r.precision == "day" {
					extra = fmt.Sprintf(`,"exact_date":%q`, r.from)
				} else if r.to != "" {
					extra = fmt.Sprintf(`,"window_start":%q,"window_end":%q`, r.from, r.to)
				}
				release(app, fmt.Sprintf(`{"state":%q,"precision":%q%s}`, state, r.precision, extra), pass == 1)
			}
			if ids[1] > ids[9] {
				ids[1], ids[9] = ids[9], ids[1]
			}
			criteria := ChannelCriteria{Locale: "en", Sort: sortKey, Keyword: fmt.Sprintf("%s dates-%d-", key, pass), Limit: 2}
			for start := 0; start < len(order); start += 2 {
				page, e := s.GameDirectory(ctx, market, criteria)
				ok(t, e)
				if len(page.Items) != 2 || (page.After == "") != (start == 8) {
					t.Fatalf("unexpected page %d size %d", start, len(page.Items))
				}
				for n, item := range page.Items {
					i := order[start+n]
					if item.PublicID != ids[i] || item.Release.Precision != ranges[i].precision || item.Release.Day != nil && ranges[i].precision != "day" {
						t.Fatalf("%s rank %d: %+v", sortKey, start+n, item.Release)
					}
				}
				criteria.After = page.After
			}
		}
	})
	dayPeak, err := s.PlayerRankings(ctx, market, GameRankingFilter{Locale: "en", Sort: "peak_24h"})
	ok(t, err)
	if !slices.ContainsFunc(dayPeak.Items, func(row PlayerRank) bool { return row.PublicID == mixed.PublicID && row.PeakDay != nil }) || slices.ContainsFunc(dayPeak.Items, func(row PlayerRank) bool { return row.PublicID == normal.PublicID }) {
		t.Fatalf("24-hour peak %+v", dayPeak)
	}
	peak, err := s.PlayerRankings(ctx, market, GameRankingFilter{Locale: "en", Sort: "peak_30d"})
	ok(t, err)
	if !slices.ContainsFunc(peak.Items, func(item PlayerRank) bool {
		return item.PublicID == normal.PublicID && item.Peak == 50 && item.Latest == nil
	}) {
		t.Fatalf("observed peak %+v", peak)
	}
	t.Run("homepage fills each lane after excluding higher priority picks", func(t *testing.T) {
		// The highest discounts belong to picks and recent releases. None of
		// the first eight discounts may consume a slot in the offers grid.
		picks := []string{full.PublicID, mixed.PublicID, normal.PublicID}
		var candidates []string
		t.Cleanup(func() {
			exec(`UPDATE games SET status='archived', archived_at=now() WHERE public_id=ANY($1::text[])`, candidates)
		})
		for i := range 24 {
			app := fmt.Sprint(seed + 20 + int64(i))
			sources := []Source{{PlatformCode: "steam", ExternalKey: app}}
			if i == 20 {
				// A second discounted offer must not move a free title to the deals grid.
				other := fmt.Sprint(seed + 44)
				sources = append(sources, Source{PlatformCode: "steam", ExternalKey: other})
				quote(other, "cn", "CNY", "priced", 10000, 100, 99, 1)
			}
			g := makeGame(fmt.Sprintf("grid-%d", i), sources, nil, true)
			candidates = append(candidates, g.PublicID)
			if i < 8 {
				picks = append(picks, g.PublicID)
			}
			if i < 12 {
				day := now.AddDate(0, 0, -i).Format(time.DateOnly)
				release(app, fmt.Sprintf(`{"state":"available","precision":"day","exact_date":%q}`, day), true)
			}
			if i < 20 {
				quote(app, "cn", "CNY", "priced", 10000, 100*(i+1), 99-i, 1)
			} else {
				quote(app, "cn", "CNY", "free", 0, 0, 0, 1)
			}
		}
		// Discovery ranks the entire visible catalog. Isolate this fixture from
		// earlier runs without changing any other test's committed records.
		tx, err := pool.Begin(ctx)
		ok(t, err)
		defer tx.Rollback(ctx)
		_, err = tx.Exec(ctx, `UPDATE games SET content_rating='nsfw'
			WHERE status='published' AND content_rating='sfw' AND public_id<>ALL($1::text[])`, append(slices.Clone(picks), candidates...))
		ok(t, err)
		page, err := s.ReadDiscovery(ctx, dbgen.New(tx), market, "en", picks)
		ok(t, err)
		for _, lane := range []struct {
			items []GameCard
			ids   []string
		}{
			{page.Featured, picks}, {page.Released, candidates[8:12]}, {page.Offers, candidates[12:20]},
		} {
			got := make([]string, len(lane.items))
			for i, g := range lane.items {
				got[i] = g.PublicID
			}
			if !slices.Equal(got, lane.ids) {
				t.Fatalf("lane %v, want %v", got, lane.ids)
			}
		}
		for i, card := range page.Released {
			want := now.AddDate(0, 0, -(8 + i)).Format(time.DateOnly)
			if card.Release == nil || card.Release.Day == nil || *card.Release.Day != want {
				t.Fatalf("homepage release date %d: got %+v, want %s", i, card.Release, want)
			}
		}
		if len(page.Free) != 4 || !has(page.Trending, full.PublicID) || !has(page.Upcoming, normal.PublicID) || len(page.Recent) != 0 {
			t.Fatal("wrong homepage bounds or independent lists")
		}
		for _, id := range candidates[20:] {
			if !has(page.Free, id) {
				t.Fatal("missing free title")
			}
		}
	})
	t.Run("overview genre editing", func(t *testing.T) {
		config, err := s.ManagementGameOverviewEditorial(ctx)
		ok(t, err)
		if len(config.GenreOptions) < 2 {
			t.Fatal("missing genre options")
		}
		edit := GameOverviewEditorialEdit{Revision: config.Revision, GenreCodes: []string{config.GenreOptions[1].Code, config.GenreOptions[0].Code}}
		saved, err := s.SaveGameOverviewEditorial(ctx, edit)
		ok(t, err)
		config.Revision = saved.Revision
		defer func() {
			_, err := s.SaveGameOverviewEditorial(ctx, config.GameOverviewEditorialEdit)
			ok(t, err)
		}()
		if _, err := s.SaveGameOverviewEditorial(ctx, edit); err != ErrConflict {
			t.Fatalf("stale revision accepted or failed unexpectedly: %v", err)
		}
		overview, err := s.GameHome(ctx, market, "en")
		ok(t, err)
		if len(overview.Genres) != 2 || overview.Genres[0].Code != edit.GenreCodes[0] || overview.Genres[1].Code != edit.GenreCodes[1] {
			t.Fatalf("unexpected genre order: %+v", overview.Genres)
		}
	})
	t.Run("chart eligibility and stable positions", func(t *testing.T) {
		chart := func(kind string) GameChart {
			result, e := s.GameChart(ctx, market, "en", kind, key, 1, time.Now().UTC())
			ok(t, e)
			return result
		}
		played := chart("players")
		if len(played.Items) != 1 || played.Items[0].PublicID != mixed.PublicID || *played.Items[0].Peak != 0 || *played.Items[0].Average != 55 {
			t.Fatalf("unexpected observed player statistics: %+v", played)
		}
		deals := chart("discount")
		if len(deals.Items) == 0 || deals.Items[0].Quote.State != "zero_price" || *deals.Items[0].Quote.Amounts.Discount != 100 {
			t.Fatalf("lost limited 100 percent discount: %+v", deals)
		}
		for _, entry := range deals.Items {
			if entry.Quote.StoreCountry != "cn" || entry.Quote.Amounts.Currency != "CNY" || entry.Quote.State == "free" || entry.Free {
				t.Fatal("mixed or free quote")
			}
		}
		if result := chart("rising"); result.Total != 0 || len(result.Items) != 0 {
			t.Fatal("sparse samples qualified for growth")
		}
	})
	t.Run("paired UTC periods, coverage and search", func(t *testing.T) {
		at := now.Truncate(24 * time.Hour).Add(36 * time.Hour)
		var ids []string
		// The first two qualify exactly at 5/10/5, including two missing recent days.
		// The third ties on growth with a higher gain. A missing baseline day must
		// not remove a real zero from the trend or affect the paired means.
		for i := range 12 {
			app := fmt.Sprint(seed + 500 + int64(i))
			game := makeGame(fmt.Sprintf("paired-%d", i), []Source{{PlatformCode: "steam", ExternalKey: app}}, nil, true)
			ids = append(ids, game.PublicID)
			exec(`INSERT INTO game_player_daily(game_source_id,egress_region,utc_day,samples)
    SELECT s.id,'cn',d.day,jsonb_object_agg((h*2)::text,jsonb_build_array(
      CASE WHEN n=0 THEN 999999
       WHEN $3::int=2 AND n=1 THEN 0
       WHEN $3=3 AND n>7 THEN 0
       WHEN $3=4 AND n>7 THEN 4
       WHEN $3=5 AND n<=7 THEN 9
       WHEN $3=6 THEN CASE WHEN n>7 THEN 10 ELSE 14 END
       WHEN $3=2 THEN CASE WHEN n>7 THEN 10 ELSE 20 END
       WHEN $3=10 AND n=1 AND h=0 THEN 9
       WHEN n>7 THEN 5 ELSE 10 END,d.day::timestamp AT TIME ZONE 'UTC'+make_interval(hours=>h)))
    FROM game_sources s CROSS JOIN generate_series(0,14) n CROSS JOIN generate_series(0,23,CASE WHEN $3=11 THEN 1 ELSE 2 END) h
    CROSS JOIN LATERAL (SELECT ($2::timestamptz AT TIME ZONE 'UTC')::date-n AS day) d
    WHERE s.external_key=$1 AND s.platform_code='steam'
     AND NOT ($3 IN (0,1) AND n IN (2,4)) AND NOT ($3=2 AND n=8)
     AND NOT ($3=7 AND n IN (1,2,3)) AND NOT ($3=8 AND h=22) AND NOT ($3=11 AND h>=12)
     AND NOT ($3=9 AND n IN (1,2,10,11))
    GROUP BY s.id,d.day`, app, at, i)
		}
		growth, e := s.GameChart(ctx, market, "en", "rising", key+" paired-", 1, at)
		ok(t, e)
		if growth.Total != 3 || len(growth.Items) != 3 || growth.Items[0].PublicID != ids[2] || growth.Items[1].PublicID >= growth.Items[2].PublicID {
			t.Fatalf("order/eligibility: %+v", growth)
		}
		for _, entry := range growth.Items {
			if len(entry.Trend) != 7 || *entry.Growth != 100 {
				t.Fatalf("bad period: %+v", entry)
			}
			if entry.PublicID == ids[2] {
				if entry.Trend[6] == nil || *entry.Trend[6] != 0 || *entry.Previous != 10 || *entry.Recent != 20 {
					t.Fatal("unpaired zero or wrong day alignment")
				}
			} else if entry.Trend[3] != nil || entry.Trend[5] != nil || *entry.Previous != 5 || *entry.Recent != 10 {
				t.Fatal("missing days or boundary means")
			}
		}
		found, e := s.GameChart(ctx, market, "en", "rising", key+" paired-1", 1, at)
		ok(t, e)
		if found.Total != 1 || len(found.Items) != 1 || found.Items[0].Position <= growth.Items[0].Position {
			t.Fatal("search reset original position")
		}
	})
	t.Run("chart pagination and original rank", func(t *testing.T) {
		for i := range 53 {
			app := fmt.Sprint(seed + 600 + int64(i))
			makeGame(fmt.Sprintf("pages-%02d", i), []Source{{PlatformCode: "steam", ExternalKey: app}}, nil, true)
			players(app, int64(1000-i), time.Hour)
		}
		at := time.Now().UTC()
		read := func(term string, page int) GameChart {
			result, e := s.GameChart(ctx, market, "en", "players", key+" pages-"+term, page, at)
			ok(t, e)
			return result
		}
		first, last := read("", 1), read("", 2)
		if len(first.Items) != 50 || len(last.Items) != 3 || first.Total != 53 || last.Total != 53 || first.Items[49].Position+1 != last.Items[0].Position {
			t.Fatal("incorrect page bounds")
		}
		for i, entry := range append(first.Items, last.Items...) {
			if *entry.Peak != int64(1000-i) {
				t.Fatal("unstable ordering across pages")
			}
		}
		found := read("50", 1)
		if found.Total != 1 || len(found.Items) != 1 || found.Items[0].Position != last.Items[0].Position || found.Items[0].PublicID != last.Items[0].PublicID {
			t.Fatal("search changed the rank")
		}
		if empty := read("", 3); empty.Total != 53 || len(empty.Items) != 0 {
			t.Fatal("out-of-range page lost total")
		}
	})
	t.Run("player day summaries follow corrections and preserve slot boundaries", func(t *testing.T) {
		src := uuid.NewV7().String()
		defer exec("DELETE FROM game_player_daily WHERE game_source_id=$1", src)
		put := func(region, samples string) {
			exec(`INSERT INTO game_player_daily(game_source_id,egress_region,utc_day,samples)
				VALUES ($1,$2,'2026-12-01',$3)
				ON CONFLICT (game_source_id,egress_region,utc_day) DO UPDATE SET samples=excluded.samples`, src, region, samples)
		}
		check := func(kind, cutoff string, count, sum, peak, quarters int) {
			t.Helper()
			var n, total, high, coverage int
			ok(t, pool.QueryRow(ctx, `SELECT n,total::bigint,coalesce(peak,-1),quarters FROM
				player_observation_days($1,'2026-12-01','2026-12-02',$2::text::timestamptz,'cn',ARRAY['v2'],$3)`,
				src, cutoff, kind).Scan(&n, &total, &high, &coverage))
			if n != count || total != sum || high != peak || coverage != quarters {
				t.Fatalf("%s: got %d samples, sum %d, peak %d, coverage %d", kind, n, total, high, coverage)
			}
		}
		put("cn", `{"0":[12,"2026-12-01T00:00Z"],"13":[0,"2026-12-01T06:30Z"]}`)
		check("players", "2026-12-01T23:59Z", 2, 12, 12, 2)
		check("players", "2026-12-02T00:00Z", 2, 12, 0, 2)
		put("cn", `{"0":[22,"2026-12-01T00:00Z"],"13":[0,"2026-12-01T06:30Z"]}`)
		check("players", "2026-12-01T23:59Z", 2, 22, 22, 2)
		check("players", "2026-12-01T06:29Z", 1, 22, 22, 1)
		put("us", `{"0":[1,"2026-12-01T00:01Z",null,"v2"],"2":[99,"2026-12-01T02:00Z"]}`)
		check("players", "2026-12-01T23:59Z", 2, 1, 1, 2)
		put("cn", `{"0":[22,"2026-12-01T00:00Z"],"1":[7,"2026-12-01T00:30Z"]}`)
		check("players", "2026-12-01T23:59Z", 2, 8, 7, 1)
		check("rising", "2026-12-01T23:59Z", 1, 7, 7, 1)
	})
}
