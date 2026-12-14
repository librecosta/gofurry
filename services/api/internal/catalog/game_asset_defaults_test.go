package catalog

import (
	"testing"
	"uuid"

	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

func TestSteamPlacements(t *testing.T) {
	const cdn = "https://shared.steamstatic.com/store_item_assets/steam/apps/1735700/"
	const shot = cdn + "ss_0123456789abcdef0123456789abcdef01234567"
	var rows []dbgen.SteamDraftAssetsRow
	add := func(locale, role, id, urls string) uuid.UUID {
		row := dbgen.SteamDraftAssetsRow{ID: uuid.NewV7(), Locale: locale, StoreCountry: "us",
			SourceRole: role, SourceIdentity: id, Urls: []byte(urls)}
		if locale == "zh-cn" {
			row.StoreCountry = "cn"
		}
		rows = append(rows, row)
		return row.ID
	}
	art := func(locale, role string) uuid.UUID {
		return add(locale, role, "slot", `{"standard":"`+cdn+locale+"_"+role+`.jpg"}`)
	}
	en, zh := art("en", "header"), art("zh-cn", "header")
	portrait := art("en", "library_capsule")
	art("en", "library_hero")
	bg := art("zh-cn", "page_background_raw")
	enShot := add("en", "screenshot", "0", `{"full":"`+shot+`.1920x1080.jpg"}`)
	zhShot := add("zh-cn", "screenshot", "3", `{"thumbnail":"`+shot+`.600x338.jpg"}`)
	extra := add("en", "screenshot", "3", `{"full":"`+cdn+`extra.jpg"}`)
	add("en", "screenshot", "4", `{"full":"https://example.com/invalid.jpg"}`)
	video := `{"poster":"` + cdn + `poster.jpg","mp4_max":"` + cdn + `video.mp4"}`
	movie := add("en", "movie", "10", video)
	add("en", "movie", "11", video)
	localMovie := add("zh-cn", "movie", "15", `{"poster":"`+cdn+`zh.jpg","mp4_max":"`+cdn+`zh.mp4"}`)
	add("zh-cn", "movie", "12", `{"poster":"`+cdn+`poster.jpg"}`)
	add("zh-cn", "movie", "13", `{"mp4_max":"`+cdn+`clip.mp4"}`)
	add("zh-cn", "movie", "14", `{"poster":"`+cdn+`poster.jpg","dash_h264":"`+cdn+`clip.mpd"}`)
	for _, tc := range []struct {
		locale                     string
		cover, first, lead, second uuid.UUID
	}{{"en", en, enShot, movie, localMovie}, {"zh", zh, zhShot, localMovie, movie}} {
		got, err := steamPlacements(rows, tc.locale)
		if err != nil {
			t.Fatal(err)
		}
		want := map[GameAssetPosition]uuid.UUID{
			{"cover", 0}: tc.cover, {"portrait", 0}: portrait, {"background", 0}: bg,
			{"gallery", 1000}: tc.lead, {"gallery", 2000}: tc.second,
			{"gallery", 3000}: tc.first, {"gallery", 4000}: extra,
		}
		for _, item := range got {
			if want[item.GameAssetPosition] != item.AssetID {
				t.Fatalf("%s: unexpected placement %+v", tc.locale, item)
			}
			delete(want, item.GameAssetPosition)
		}
		if len(want) != 0 {
			t.Fatalf("%s: missing placements %v", tc.locale, want)
		}
	}
}
