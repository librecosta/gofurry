package management

import (
	"testing"

	"github.com/librecosta/gofurry/services/api/internal/collection"
)

func TestSteamPrefillLanguages(t *testing.T) {
	section := func(language, summary string) collection.PrefillSection {
		return collection.PrefillSection{Section: "details", Condition: `{"language":"` + language + `"}`,
			Data: []byte(`{"name":"家有大貓 Nekojishi","description":"` + summary + `"}`)}
	}
	en := section("english", "Nekojishi is a visual novel about feline beast-men, Taiwanese folklore, and the pressures and consequences that come with navigating the world of gods and spirits.")
	zh := section("schinese", "这是一个关于某个普通大学生突然看到了三位猫科动物神灵的故事。")
	for _, pair := range [][]collection.PrefillSection{{zh, en}, {en, zh}} {
		var out editorialPrefill
		out.readSteam(pair)
		if len(out.Texts) != 2 || out.Texts[0].Locale == out.Texts[1].Locale {
			t.Fatal(out.Texts)
		}
		for _, v := range out.Texts {
			if v.Name != "家有大貓 Nekojishi" || (v.RequestedLanguage == "english" && v.Locale != "en") || (v.RequestedLanguage == "schinese" && v.Locale != "zh") {
				t.Fatal(v)
			}
		}
	}
	var out editorialPrefill
	const mixed = "Visit 家有大貓 and meet ハナ in a new adventure."
	out.readSteam([]collection.PrefillSection{section("schinese", mixed), section("english", mixed), section("english", mixed)})
	if len(out.Texts) != 2 || out.Texts[0].Locale != "" || out.Texts[0].State != "english_fallback" || out.Texts[1].Locale != "en" {
		t.Fatal(out.Texts)
	}
}

func TestSteamPrefillLinks(t *testing.T) {
	const origin = `{"app_id":440,"tier":"observed_storefront","source_url":"https://store.steampowered.com/api/appdetails",`
	rich := func(fields string) collection.PrefillSection {
		return collection.PrefillSection{Section: "rich_details", Data: []byte(origin + fields + "}")}
	}
	out := editorialPrefill{SourceKey: "440"}
	out.readSteam([]collection.PrefillSection{
		rich(`"website":"https://Studio.example.org:443","support_info":{"url":"https://support.example.org/game"}`),
		{Section: "details", Condition: `{"language":"english"}`, Data: []byte(`{"name":"Fixture","description":"A short summary"}`)},
		rich(`"website":"https://studio.example.org/","support_info":{"url":"https://discord.gg/team"}`),
		rich(`"website":"https://store.steampowered.com/app/440/Game/?l=en","support_info":{"url":"javascript:bad"}`),
		rich(`"website":"https://user@studio.example.org","support_info":{"url":"https://127.0.0.1/"}`),
		rich(`"website":"https://patreon.com/incomplete","truncated":["website"]`),
		{Section: "rich_details", Data: []byte(`{"app_id":441,"tier":"observed_storefront","source_url":"https://store.steampowered.com/api/appdetails","website":"https://other.example.org/"}`)},
	})
	if out.SuggestedInformation == nil {
		t.Fatal("lost link suggestions")
	}
	got := out.SuggestedInformation.OfficialLinks
	if len(got) != 3 || got[0].Kind != "official" || got[0].URL != "https://studio.example.org/" ||
		got[1].Kind != "custom" || got[1].EN != "Support" || got[1].ZH == "" || got[2].Kind != "discord" {
		t.Fatalf("wrong suggestions: %+v", got)
	}
	out = editorialPrefill{SourceKey: "440"}
	out.readSteam([]collection.PrefillSection{rich(`"support_info":{"email":"team@example.org"},"about_the_game":"<a href=\"https://x.com/other\">example</a>"`)})
	if out.SuggestedInformation != nil {
		t.Fatal("promoted an unrelated destination")
	}
}
