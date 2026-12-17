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
	rich := collection.PrefillSection{Section: "rich_details", Data: []byte(`{"app_id":440,"tier":"observed_storefront","source_url":"https://store.steampowered.com/api/appdetails","website":"https://old.example.net","support_info":{"url":"https://support.example.org/game"}}`)}
	out := editorialPrefill{SourceKey: "440"}
	out.readSteam([]collection.PrefillSection{rich})
	if out.SuggestedInformation != nil {
		t.Fatal("promoted AppDetails destinations")
	}
	page := collection.PrefillSection{Section: "store_links", Data: []byte(`{"app_id":440,"tier":"observed_storefront","source_url":"https://store.steampowered.com/app/440/","links":[
 {"platform":"Website","url":"https://Studio.example.org:443/#start"},
 {"platform":"Website","url":"https://studio.example.org/#start"},
 {"platform":"Discord","url":"https://discord.gg/team"},
 {"platform":"RedNote","url":"https://www.xiaohongshu.com/user/profile/1"},
 {"platform":"LinkedIn","url":"https://www.linkedin.com/company/example"},
 {"platform":"Website","url":"https://store.steampowered.com/app/440/Game/?l=en"},
 {"platform":"Website","url":"https://127.0.0.1/"},
 {"platform":"Website","url":"javascript:bad"}]}`)}
	out.readSteam([]collection.PrefillSection{page, rich, {Section: "details", Condition: `{"language":"english"}`, Data: []byte(`{"name":"Fixture","description":"A short summary"}`)}})
	if out.SuggestedInformation == nil {
		t.Fatal("lost link suggestions")
	}
	got := out.SuggestedInformation.OfficialLinks
	if len(got) != 4 || got[0].Kind != "official" || got[0].URL != "https://studio.example.org/#start" || got[1].Kind != "discord" || got[2].Kind != "xiaohongshu" || got[3].Kind != "custom" || got[3].EN != "LinkedIn" {
		t.Fatalf("wrong suggestions: %+v", got)
	}
	out = editorialPrefill{SourceKey: "441"}
	out.readSteam([]collection.PrefillSection{page})
	if out.SuggestedInformation != nil {
		t.Fatal("cross-app link evidence")
	}
}
