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
