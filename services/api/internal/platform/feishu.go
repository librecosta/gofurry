package platform

import (
	"errors"
	"net/url"
	"regexp"
	"strings"
)

type FeishuConfig struct {
	Enabled bool   `mapstructure:"enabled"`
	Webhook string `mapstructure:"webhook" json:"-"`
	Secret  string `mapstructure:"signing_secret" json:"-"`
	Admin   string `mapstructure:"admin_base_url"`
}

func (FeishuConfig) String() string   { return "[redacted]" }
func (FeishuConfig) GoString() string { return "[redacted]" }

var botURL = regexp.MustCompile("^https://open[.]feishu[.]cn/open-apis/bot/v2/hook/[a-zA-Z0-9_-]{16,128}$")

func (c FeishuConfig) Configured() bool {
	return botURL.MatchString(c.Webhook) && len(c.Secret) >= 12 && strings.TrimSpace(c.Secret) == c.Secret
}
func (c FeishuConfig) validate() error {
	if c.Webhook != "" && !botURL.MatchString(c.Webhook) || c.Secret != "" && !c.Configured() {
		return errors.New("invalid feishu configuration")
	}
	if c.Admin != "" {
		u, err := url.Parse(c.Admin)
		if err != nil || u.Scheme != "https" || u.Hostname() == "" || c.Admin != "https://"+u.Host || u.User != nil {
			return errors.New("feishu.admin_base_url requires an HTTPS origin")
		}
	}
	return nil
}
