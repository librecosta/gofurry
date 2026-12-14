package catalog

import (
	"flag"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/platform"
)

var steamFactsYAML = flag.String("steam-facts-yaml", "", "migrated disposable loopback PostgreSQL YAML for Steam facts integration")

func TestSteamFactsPostgreSQL(t *testing.T) {
	if *steamFactsYAML == "" {
		t.Skip("explicit isolated PostgreSQL YAML required")
	}
	cfg, err := platform.LoadConfig(*steamFactsYAML)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Database == nil || cfg.Database.Host != "127.0.0.1" || !strings.HasSuffix(cfg.Database.Name, "_test") {
		t.Fatal("expected an isolated loopback test database")
	}
	ctx := t.Context()
	pool, err := database.Open(ctx, *cfg.Database)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	q := dbgen.New(tx)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	yesterday := time.Now().UTC().Truncate(24*time.Hour).AddDate(0, 0, -1)
	start := yesterday.AddDate(0, 0, -3)
	publicID := "7zzzzzzzzzzzzzz0"
	game, source, remote, first, next := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	exec("INSERT INTO games(id,public_id,slug) VALUES($1,$2,'r4-isolated-facts')", game, publicID)
	exec("INSERT INTO game_sources(id,game_id,platform_code,external_key,source_url) VALUES($1,$2,'steam','4200000891','https://store.steampowered.com/app/4200000891/')", source, game)
	exec("INSERT INTO collection_sources(id,namespace,provider,resource_type,external_key,target_id) VALUES($1,'r4_native_test','steam','app','4200000891',$2)", remote, uuid.NewV7())
	exec("INSERT INTO collection_bindings(id,source_id,resource_type,game_id,game_source_id,purpose,effective_from,effective_until) VALUES($1,$2,'app',$3,$4,'steam',$5,$6)",
		first, remote, game, source, start.AddDate(0, 0, -1), start.AddDate(0, 0, 2))
	exec("INSERT INTO collection_bindings(id,source_id,resource_type,game_id,game_source_id,purpose,effective_from) VALUES($1,$2,'app',$3,$4,'steam',$5)",
		next, remote, game, source, start.AddDate(0, 0, 2))
	put := func(binding uuid.UUID, day time.Time, kind, value, market, egress string) {
		t.Helper()
		stamp := pgtype.Timestamptz{Time: day.Add(time.Hour), Valid: true}
		if err := q.PutSteamDailyFact(ctx, dbgen.PutSteamDailyFactParams{BindingID: binding, Kind: kind, Value: []byte(value), Market: market,
			Locale: "en", Egress: egress, ObservedAt: stamp, ConfirmedAt: stamp, ObservationID: uuid.NewV7()}); err != nil {
			t.Fatal(err)
		}
	}
	for _, kind := range []string{"free", "windows", "mac", "linux"} {
		put(first, start, kind, "false", "us", "cn")
		put(first, start.AddDate(0, 0, 1), kind, "true", "us", "cn")
		put(next, start.AddDate(0, 0, 2), kind, "false", "us", "cn")
		put(next, start.AddDate(0, 0, 3), kind, "true", "hk", "cn")
		put(next, start.AddDate(0, 0, 3), kind, "true", "us", "intl")
	}
	put(first, start, "release", `{"state":"upcoming","precision":"quarter","window_start":"2027-04-01","window_end":"2027-06-30","raw_text":"Q2 2027"}`, "us", "cn")
	put(first, start.AddDate(0, 0, 1), "release", `{"state":"available","precision":"day","raw_text":"May 2027"}`, "us", "cn")
	for i, final := range []int64{100, 75} {
		date := start.AddDate(0, 0, i)
		exec("INSERT INTO game_price_observations(game_source_id,binding_id,observation_id,egress_region,store_country,currency,locale,utc_day,observed_at,state,original,final,discount,confirmed_at) VALUES($1,$2,$3,'cn','us','USD','en',$4,$5,'priced',100,$6,$7,$5)",
			source, first, uuid.NewV7(), pgtype.Date{Time: date, Valid: true}, date.Add(time.Hour), final, 100-final)
	}
	exec(`INSERT INTO game_player_daily(game_source_id,egress_region,utc_day,samples)
VALUES($1,'cn',$2,jsonb_build_object('2',jsonb_build_array(0,$3::timestamptz,$4::uuid,$5::uuid),
 '3',jsonb_build_array(20,$3::timestamptz+interval '30 minutes',$6::uuid,$5::uuid),
 '4',jsonb_build_array(5,$3::timestamptz,$7::uuid,$8::uuid)))`, source,
		pgtype.Date{Time: yesterday, Valid: true}, yesterday.Add(time.Hour), uuid.NewV7(), next, uuid.NewV7(), uuid.NewV7(), first)
	player, err := q.SteamFactsPlayerQuality(ctx, dbgen.SteamFactsPlayerQualityParams{BindingIds: []uuid.UUID{next}, EgressRegion: "cn"})
	if err != nil || player.Days != 1 || player.Samples != 2 {
		t.Fatalf("player quality %+v %v", player, err)
	}
	player, err = q.SteamFactsPlayerQuality(ctx, dbgen.SteamFactsPlayerQualityParams{BindingIds: []uuid.UUID{next}, EgressRegion: "intl"})
	if err != nil || player.Days != 0 || player.Samples != 0 {
		t.Fatalf("egress isolation %+v %v", player, err)
	}
	if err := q.PutSteamFirstObserved(ctx, dbgen.PutSteamFirstObservedParams{BindingID: next,
		ObservedAt: pgtype.Timestamptz{Time: yesterday.Add(time.Hour), Valid: true}, ObservationID: uuid.NewV7()}); err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO steam_first_available_reviews(binding_id,revision,window_start,window_end,evidence_url,reason,actor_id)
      VALUES ($1,1,'2020-01-01','2020-01-01','https://store.steampowered.com/news/app/4200000891/view/10','Historical fixture',$2),
      ($1,2,'2019-12-30','2020-01-01','https://store.steampowered.com/news/app/4200000891/view/10','Historical correction',$2)`, next, uuid.NewV7())
	day := pgtype.Date{Time: start.AddDate(0, 0, 1), Valid: true}
	n, err := projectSteamChanges(ctx, q, first, day, true)
	if err != nil || n != 7 {
		t.Fatalf("dry-run n=%d err=%v", n, err)
	}
	count := func(query string, args ...any) int {
		t.Helper()
		var n int
		if err := tx.QueryRow(ctx, query, args...).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if count("SELECT count(*) FROM steam_first_available_reviews WHERE binding_id=$1", next) != 2 {
		t.Fatal("correction overwrote evidence")
	}
	if count("SELECT count(*) FROM steam_game_changes WHERE binding_id=$1", first) != 0 {
		t.Fatal("dry run wrote rows")
	}
	n, err = projectSteamChanges(ctx, q, first, day, false)
	if err != nil || n != 7 {
		t.Fatalf("project n=%d err=%v", n, err)
	}
	var stable string
	if err := tx.QueryRow(ctx, "SELECT string_agg(id::text,',' ORDER BY id) FROM steam_game_changes WHERE binding_id=$1", first).Scan(&stable); err != nil {
		t.Fatal(err)
	}
	n, err = projectSteamChanges(ctx, q, first, day, false)
	if err != nil || n != 7 {
		t.Fatalf("rebuild n=%d err=%v", n, err)
	}
	var after string
	if err := tx.QueryRow(ctx, "SELECT string_agg(id::text,',' ORDER BY id) FROM steam_game_changes WHERE binding_id=$1", first).Scan(&after); err != nil || stable != after {
		t.Fatalf("changed event identities: %v", err)
	}
	for _, d := range []time.Time{start.AddDate(0, 0, 2), yesterday} {
		n, err = projectSteamChanges(ctx, q, next, pgtype.Date{Time: d, Valid: true}, false)
		if err != nil || n != 0 {
			t.Fatalf("identity/scope change produced n=%d err=%v", n, err)
		}
	}
	out, err := steamChanges(ctx, q, publicID, "", SteamChangeFilter{Market: "us"}, false)
	if err != nil || len(out.Items) != 7 {
		t.Fatalf("private page %d %v", len(out.Items), err)
	}
	out, err = steamChanges(ctx, q, publicID, "cn", SteamChangeFilter{Market: "us"}, true)
	if err != nil || len(out.Items) != 0 {
		t.Fatalf("draft exposed: %d %v", len(out.Items), err)
	}
	exec("INSERT INTO game_price_observations(game_source_id,binding_id,observation_id,egress_region,store_country,currency,locale,utc_day,observed_at,state,original,final,discount,confirmed_at,output_schema) VALUES($1,$2,$3,'cn','us','EUR','en',$4,$5,'priced',100,90,10,$5,3)",
		source, first, uuid.NewV7(), day, day.Time.Add(2*time.Hour))
	n, err = projectSteamChanges(ctx, q, first, day, false)
	if err != nil || n != 7 {
		t.Fatalf("currency and non-price transitions=%d err=%v", n, err)
	}
	if count("SELECT count(*) FROM steam_game_changes WHERE binding_id=$1 AND code='game_price_currency_changed'", first) != 0 {
		t.Fatal("a different currency generated a transition without a comparable baseline")
	}

	// The GoFurry V2 projection links the same GameSource through local IDs.
	local, native := uuid.NewV7(), uuid.NewV7()
	exec("INSERT INTO collection_sources(id,namespace,provider,resource_type,external_key) VALUES($1,'harvest-v2','steam','app','4200000891')", local)
	exec("INSERT INTO collection_bindings(id,source_id,resource_type,game_id,game_source_id,purpose,effective_from) VALUES($1,$2,'app',$3,$4,'steam',$5)",
		native, local, game, source, yesterday)
	put(next, start.AddDate(0, 0, 2), "release", `{"state":"available","precision":"day","raw_text":"May 2027"}`, "us", "cn")
	put(native, yesterday.Add(time.Hour), "windows", "false", "us", "cn")
	for _, sample := range []struct {
		binding uuid.UUID
		day     time.Time
		final   int64
	}{{next, start.AddDate(0, 0, 2), 90}, {native, yesterday, 80}} {
		exec(`INSERT INTO game_price_observations(game_source_id,binding_id,observation_id,egress_region,store_country,currency,locale,
			utc_day,observed_at,state,original,final,discount,confirmed_at,output_schema)
			VALUES($1,$2,$3,'cn','us','USD','en',$4,$5,'priced',100,$6,$7,$5,3)`,
			source, sample.binding, uuid.NewV7(), pgtype.Date{Time: sample.day, Valid: true}, sample.day.Add(time.Hour), sample.final, 100-sample.final)
	}
	exec(`UPDATE game_player_daily SET samples=samples||jsonb_build_object('5',jsonb_build_array(21,$2::timestamptz,$3::uuid,$4::uuid))
		WHERE game_source_id=$1`, source, yesterday.Add(2*time.Hour), uuid.NewV7(), native)
	exec(`INSERT INTO game_source_media(game_source_id,collection_source_id,binding_id,namespace,capability,output_schema,locale,
		store_country,egress_region,requested_egress_region,scope_key,epoch,position,event_at,state,ruleset,observed_at,confirmed_at)
		VALUES($1,$2,$3,'harvest-v2','steam.details',3,'en','us','cn','cn',repeat('a',64),$4,1,$5,'withdrawn','gofurry-steam-rich-3',$5,$5)`,
		source, local, native, uuid.NewV7(), yesterday.Add(3*time.Hour))
	if err := q.PutSteamFirstObserved(ctx, dbgen.PutSteamFirstObservedParams{BindingID: native,
		ObservedAt: pgtype.Timestamptz{Time: yesterday.Add(2 * time.Hour), Valid: true}, ObservationID: uuid.NewV7()}); err != nil {
		t.Fatal(err)
	}
	facts, err := readSteamFacts(ctx, q, publicID, "cn", "us", "en", true)
	if err != nil {
		t.Fatal(err)
	}
	if facts.TrackingID != native || facts.AppID != "4200000891" || facts.OfficialRelease == nil ||
		facts.Quality["release"].Quality != "observed" || facts.Quality["windows"].Quality != "unavailable" ||
		facts.AvailabilityReview == nil || facts.AvailabilityReview.BindingID != next || facts.AvailabilityReview.Revision != 2 ||
		facts.FirstObserved == nil || !facts.FirstObserved.ObservedAt.Time.Equal(yesterday.Add(time.Hour)) ||
		facts.Players.Days != 1 || facts.Players.Samples != 3 || len(facts.PriceDays) != 2 ||
		facts.PriceDays[1].Final.Int64 != 90 || len(facts.PriceEvidence) != 1 || facts.PriceEvidence[0].Final.Int64 != 80 {
		t.Fatalf("both active source lineages must contribute with scoped evidence: %+v", facts)
	}
	if facts.FirstAvailable == nil || facts.FirstAvailable.WindowStart != yesterday.Format(time.DateOnly) ||
		facts.FirstAvailable.WindowEnd != yesterday.Format(time.DateOnly) {
		t.Fatalf("public first availability must use actual observations: %+v", facts.FirstAvailable)
	}

	t.Run("old evidence, gaps and late observations", func(t *testing.T) {
		old := yesterday.AddDate(0, 0, -480)
		late, last := old.AddDate(0, 0, 1), old.AddDate(0, 0, 6)
		dayOf := func(value time.Time) pgtype.Date { return pgtype.Date{Time: value, Valid: true} }
		exec("UPDATE collection_bindings SET effective_from=$2 WHERE id=$1", native, old)
		putPrice := func(date time.Time, exit, market, currency string, final int64) {
			exec(`INSERT INTO game_price_observations(game_source_id,binding_id,observation_id,egress_region,store_country,currency,
				locale,utc_day,observed_at,state,original,final,discount,confirmed_at,output_schema)
				VALUES($1,$2,$3,$4,$5,$6,'en',$7,$8,'priced',100,$9,$10,$8,3)`,
				source, native, uuid.NewV7(), exit, market, currency, dayOf(date), date.Add(time.Hour), final, 100-final)
		}
		put(native, old, "free", "false", "us", "cn")
		put(native, last, "free", "true", "us", "intl")
		put(native, old, "release", `{"state":"upcoming","precision":"year","window_start":"2027-01-01","window_end":"2027-12-31"}`, "us", "cn")
		put(native, old.AddDate(0, 0, 2), "release", `{"state":"upcoming","precision":"unknown"}`, "us", "cn")
		put(native, last, "release", `{"state":"upcoming","precision":"year","window_start":"2028-01-01","window_end":"2028-12-31"}`, "us", "intl")
		putPrice(old, "cn", "us", "USD", 100)
		putPrice(last, "intl", "us", "USD", 75)
		putPrice(last, "intl", "us", "EUR", 90)
		putPrice(last, "intl", "hk", "HKD", 90)
		prices, err := q.CurrentSteamMarketPrices(ctx, dbgen.CurrentSteamMarketPricesParams{BindingIds: []uuid.UUID{native}, Egress: "intl", Locale: "en"})
		if err != nil || len(prices) != 2 || prices[0].StoreCountry != "hk" || prices[0].Currency != "HKD" || prices[1].Currency != "USD" {
			t.Fatalf("management currencies: %+v, %v", prices, err)
		}
		project := func(date time.Time, want int) {
			t.Helper()
			n, err := projectSteamChanges(ctx, q, native, dayOf(date), false)
			if err != nil || n != want {
				t.Fatalf("project %s yielded %d, want %d: %v", date.Format(time.DateOnly), n, want, err)
			}
		}
		project(old, 0)
		project(last, 4)
		if got := count(`SELECT count(*) FROM steam_game_changes WHERE binding_id=$1 AND day=$2 AND egress='intl'
			AND comparison_egress='' AND previous_observed_at=$3 AND observed_at=$4`, native, dayOf(last), old.Add(time.Hour), last.Add(time.Hour)); got != 4 {
			t.Fatalf("observed change interval and actual exit preserved for %d events", got)
		}
		put(native, late, "free", "true", "us", "cn")
		put(native, late, "release", `{"state":"upcoming","precision":"year","window_start":"2028-01-01","window_end":"2028-12-31"}`, "us", "cn")
		putPrice(late, "cn", "us", "USD", 75)
		if got := count("SELECT count(*) FROM steam_change_days WHERE binding_id=$1 AND day IN ($2,$3)", native, dayOf(late), dayOf(last)); got != 2 {
			t.Fatalf("late observation must requeue both inferred edges, got %d rows", got)
		}
		project(late, 4)
		project(last, 0)
		project(late, 4)
		if got := count("SELECT count(*) FROM steam_game_changes WHERE binding_id=$1", native); got != 4 {
			t.Fatalf("superseded or replayed changes survived: %d", got)
		}

		// Rebuild the actual evidence across a range longer than 400 days.
		in := SteamChangeRebuild{TrackingID: native, From: old.Format(time.DateOnly), Through: yesterday.Format(time.DateOnly), DryRun: true}
		result, err := RebuildSteamChanges(ctx, q, publicID, in)
		if err != nil || result.Affected == nil || *result.Affected != 5 {
			t.Fatalf("preview rebuild of five observed days: %+v %v", result, err)
		}
		if got := count("SELECT count(*) FROM steam_change_days WHERE binding_id=$1 AND day=$2", native, dayOf(old)); got != 0 {
			t.Fatal("dry run requeued already completed history")
		}
		in.DryRun = false
		result, err = RebuildSteamChanges(ctx, q, publicID, in)
		if err != nil || result.Affected == nil || *result.Affected != 5 {
			t.Fatalf("queue rebuild of retained history: %+v %v", result, err)
		}
		if err := q.DelaySteamChangeDay(ctx, dbgen.DelaySteamChangeDayParams{BindingID: native, Day: dayOf(late)}); err != nil {
			t.Fatal(err)
		}
		if got := count("SELECT count(*) FROM steam_change_days WHERE binding_id=$1 AND day=$2 AND failures=1 AND retry_after>transaction_timestamp()", native, dayOf(late)); got != 1 {
			t.Fatal("failed historical work was lost")
		}
		for i := range 34 {
			date := old.AddDate(0, 0, 10+i)
			put(native, date, "free", map[bool]string{true: "true", false: "false"}[i%2 == 1], "us", "cn")
			project(date, 1)
		}
		filter := SteamChangeFilter{From: in.From, Through: old.AddDate(0, 0, 44).Format(time.DateOnly), Market: "us"}
		page, err := steamChanges(ctx, q, publicID, "", filter, false)
		if err != nil || page.After == "" || len(page.Items) != 30 {
			t.Fatalf("first historical page %d %q %v", len(page.Items), page.After, err)
		}
		filter.After = page.After
		page, err = steamChanges(ctx, q, publicID, "", filter, false)
		if err != nil || page.After != "" || len(page.Items) != 8 ||
			!page.Items[len(page.Items)-1].Day.Time.Equal(late) {
			t.Fatalf("second historical page %d %q %v", len(page.Items), page.After, err)
		}
	})
}
