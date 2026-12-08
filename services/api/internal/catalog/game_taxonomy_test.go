package catalog

import (
	"reflect"
	"testing"
)

func TestSteamTaxonomySuggestionsExcludeCommercialAndIndieLabels(t *testing.T) {
	details := SteamDetails{
		Genres:     []SteamLabel{{ID: "23"}, {ID: "37"}, {ID: "3"}, {ID: "1"}},
		Categories: []SteamLabel{{ID: "2"}, {ID: "38"}, {ID: "9"}, {ID: "36"}, {ID: "37"}},
	}
	got := SteamEditorialSuggestions(details).Classification
	want := &GameClassification{Primary: "rpg", Secondary: "action", Tags: []string{"single-player", "co-op", "online-multiplayer", "pvp", "local-multiplayer"}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v, want %+v", got, want)
	}
}
