package catalog

import (
	json "encoding/json/v2"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

// SuggestSteamLinks reads only explicit AppDetails destinations. Store copy
// can contain unrelated links, so never promote anchors found in rich text.
func (info *GameInformation) SuggestSteamLinks(app string, raw []byte) {
	var source SteamRichSource
	if json.Unmarshal(raw, &source) != nil || source.AppID == 0 || strconv.FormatUint(uint64(source.AppID), 10) != app ||
		source.Tier != "observed_storefront" || source.URL != "https://store.steampowered.com/api/appdetails" {
		return
	}
	add := func(field string, value *string) {
		if value == nil || slices.Contains(source.Invalid, field) || slices.Contains(source.Truncated, field) || len(info.OfficialLinks) >= 24 {
			return
		}
		address := PublicVisitURL(strings.TrimSpace(*value))
		if _, err := HarvestOrigin(address); err != nil {
			return
		}
		u, err := url.Parse(address)
		if err != nil {
			return
		}
		if u.Path == "" {
			u.Path = "/"
		}
		link := SiteOfficialLink{Kind: "official", URL: u.String()}
		if slices.ContainsFunc(info.OfficialLinks, func(old SiteOfficialLink) bool { return old.URL == link.URL }) {
			return
		}
		host := strings.TrimPrefix(u.Hostname(), "www.")
		switch host {
		case "store.steampowered.com", "steamcommunity.com":
			if strings.HasPrefix(u.Path, "/linkfilter") {
				return
			}
			if host == "store.steampowered.com" {
				if strings.HasPrefix(u.Path, "/app/") {
					return
				}
				link.Kind = "steam"
			} else {
				link.Kind, link.EN, link.ZH = "custom", "Steam Community", "Steam 社区"
			}
		case "discord.gg", "discord.com":
			link.Kind = "discord"
		case "twitter.com", "x.com":
			link.Kind = "x"
		case "patreon.com":
			link.Kind = "patreon"
		case "youtube.com", "youtu.be":
			link.Kind = "youtube"
		case "bsky.app":
			link.Kind = "bluesky"
		case "facebook.com":
			link.Kind = "facebook"
		case "instagram.com":
			link.Kind = "instagram"
		case "github.com":
			link.Kind = "github"
		case "reddit.com":
			link.Kind = "reddit"
		case "t.me":
			link.Kind = "telegram"
		case "ko-fi.com":
			link.Kind = "ko_fi"
		default:
			if host == "itch.io" || strings.HasSuffix(host, ".itch.io") {
				link.Kind = "itch_io"
			} else if field == "support_info" {
				link.Kind, link.EN, link.ZH = "custom", "Support", "技术支持"
			}
		}
		info.OfficialLinks = append(info.OfficialLinks, link)
	}
	add("website", source.Website)
	if source.Support != nil {
		add("support_info", source.Support.URL)
	}
}
