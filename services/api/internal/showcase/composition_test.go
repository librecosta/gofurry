package showcase

import (
	"slices"
	"testing"

	"github.com/librecosta/gofurry/services/api/internal/advertising"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
)

func pick(id, source string, position int) catalog.ShowcasePick {
	return catalog.ShowcasePick{Game: catalog.GameCard{GameCardSummary: catalog.GameCardSummary{
		Summary: catalog.Summary{PublicID: id},
	}}, Source: source, Position: position}
}

func TestCompositionUsesPositionsAndReservesAutomaticPicks(t *testing.T) {
	manual := []catalog.ShowcasePick{pick("manual1", "manual", 1), pick("manual2", "manual", 2), pick("manual3", "manual", 4)}
	auto := [3][]catalog.ShowcasePick{{pick("upcoming", "upcoming", 0)}, {pick("manual1", "released", 0)}, {pick("growth", "growth", 0)}}
	game := pick("sponsor", "sponsored", 0).Game
	sponsor := &advertising.Delivery{Game: &game}
	items := compose(manual, auto, sponsor)
	want := []string{"manual1", "upcoming", "sponsor", "growth"}
	for i, id := range want {
		if items[i].Game.PublicID != id || items[i].Position != i+1 {
			t.Fatalf("slide %d = %s at %d, want %s", i, items[i].Game.PublicID, items[i].Position, id)
		}
	}

	items = compose(manual, [3][]catalog.ShowcasePick{}, sponsor)
	ids := make([]string, 0, len(items))
	for _, item := range items {
		ids = append(ids, item.Game.PublicID)
	}
	if !slices.Equal(ids, []string{"manual1", "manual2", "sponsor", "manual3"}) {
		t.Fatalf("manual backfill = %v", ids)
	}

	items = compose(manual[1:2], [3][]catalog.ShowcasePick{}, sponsor)
	if len(items) != 2 || items[1].Position != 2 || items[1].Game.PublicID != "manual2" {
		t.Fatal("sparse composition displaced an available fixed position")
	}
}
