package catalog

import (
	json "encoding/json/v2"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

// SuggestSteamLinks accepts the dedicated store sidebar observation only.
// AppDetails support contacts and description links have different owners.
func (info *GameInformation) SuggestSteamLinks(app string, raw []byte) {
	var source struct {
		AppID uint32 `json:"app_id"`
		Tier  string `json:"tier"`
		URL   string `json:"source_url"`
		Links []struct {
			Platform string `json:"platform"`
			URL      string `json:"url"`
		} `json:"links"`
	}
	if json.Unmarshal(raw, &source) != nil || source.AppID == 0 || strconv.FormatUint(uint64(source.AppID), 10) != app ||
		source.Tier != "observed_storefront" || source.URL != "https://store.steampowered.com/app/"+app+"/" {
		return
	}
	for _, entry := range source.Links {
		if len(info.OfficialLinks) >= 24 {
			return
		}
		address, err := normalizeEditorialURL(strings.TrimSpace(entry.URL))
		if err != nil {
			continue
		}
		base, fragment, hasFragment := strings.Cut(address, "#")
		if _, err := HarvestOrigin(base); err != nil {
			continue
		}
		u, err := url.Parse(base)
		if err != nil {
			continue
		}
		host := u.Hostname()
		if slices.ContainsFunc([]string{"steampowered.com", "steamcommunity.com", "steamstatic.com", "steamgames.com"}, func(domain string) bool { return host == domain || strings.HasSuffix(host, "."+domain) }) {
			continue
		}
		if u.Path == "" {
			u.Path = "/"
		}
		address = u.String()
		if hasFragment {
			address += "#" + fragment
		}
		if len(address) > 2048 {
			continue
		}
		label := strings.TrimSpace(entry.Platform)
		if !validText(label, 1, 100, false) {
			continue
		}
		link := SiteOfficialLink{Kind: storeLinkKind(label, strings.TrimPrefix(host, "www.")), URL: address}
		if link.Kind == "custom" {
			link.EN, link.ZH = label, label
		}
		if !slices.ContainsFunc(info.OfficialLinks, func(old SiteOfficialLink) bool { return old.URL == link.URL }) {
			info.OfficialLinks = append(info.OfficialLinks, link)
		}
	}
}

// Steam also allows a social profile in the website slot. Only infer a
// platform from an explicit hostname there. Keep new sidebar labels as custom.
func storeLinkKind(label, host string) string {
	switch kind := strings.ToLower(label); kind {
	case "youtube", "facebook", "x", "twitch", "discord", "qq", "vk", "bilibili", "weibo", "reddit", "instagram", "tumblr", "tieba", "tiktok", "telegram", "wechat", "douyin", "bluesky", "mastodon", "threads", "xiaohongshu":
		return kind
	case "twitter":
		return "x"
	case "rednote":
		return "xiaohongshu"
	case "baidu tieba":
		return "tieba"
	case "qq channel", "qqchannel", "qqlink":
		return "qq"
	case "website":
		switch host {
		case "discord.gg", "discord.com":
			return "discord"
		case "twitter.com", "x.com":
			return "x"
		case "patreon.com":
			return "patreon"
		case "youtube.com", "youtu.be":
			return "youtube"
		case "bsky.app":
			return "bluesky"
		case "facebook.com":
			return "facebook"
		case "instagram.com":
			return "instagram"
		case "github.com":
			return "github"
		case "reddit.com":
			return "reddit"
		case "t.me":
			return "telegram"
		case "ko-fi.com":
			return "ko_fi"
		case "weibo.com":
			return "weibo"
		case "bilibili.com", "space.bilibili.com":
			return "bilibili"
		case "afdian.net", "afdian.com":
			return "afdian"
		case "kickstarter.com":
			return "kickstarter"
		}
		if host == "itch.io" || strings.HasSuffix(host, ".itch.io") {
			return "itch_io"
		}
		return "official"
	}
	return "custom"
}
