package platform

import (
	"errors"
	"regexp"
	"time"
)

type HarvestConfig struct {
	URL          string           `mapstructure:"url" json:"-"`
	ResultsToken string           `mapstructure:"results_token" json:"-"`
	PollInterval time.Duration    `mapstructure:"poll_interval" json:"-"`
	PageSize     int              `mapstructure:"page_size"`
	Discovery    *DiscoveryConfig `mapstructure:"discovery" json:"-"`
}

var harvestToken = regexp.MustCompile(`^[A-Za-z0-9_-]{32,128}$`)

func (c *Config) validateHarvest() error {
	h := c.Harvest
	if h == nil {
		return nil
	}
	if c.Database == nil {
		return errors.New("harvest requires a regional database")
	}
	if !validServiceOrigin(h.URL) {
		return errors.New("harvest.url requires an HTTPS or private HTTP origin")
	}
	if !harvestToken.MatchString(h.ResultsToken) {
		return errors.New("harvest.results_token requires a URL-safe regional product credential")
	}
	if c.Management != nil && (h.ResultsToken == c.Management.HarvestSourceToken || h.ResultsToken == c.Management.Token) {
		return errors.New("Harvest results, inventory and management credentials must be distinct")
	}
	if h.PollInterval == 0 {
		h.PollInterval = 5 * time.Second
	}
	if h.PageSize == 0 {
		h.PageSize = 32
	}
	if h.PollInterval < time.Second || h.PollInterval > 5*time.Minute || h.PageSize < 1 || h.PageSize > 50 {
		return errors.New("harvest poll_interval or page_size is outside its supported bounds")
	}
	return c.validateDiscovery(h)
}
