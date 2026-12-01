package platform

import (
	"errors"
	"time"
)

type DiscoveryConfig struct {
	Enabled          bool          `mapstructure:"enabled"`
	Namespace        string        `mapstructure:"-" json:"-"`
	PollInterval     time.Duration `mapstructure:"poll_interval"`
	ScanInterval     time.Duration `mapstructure:"scan_interval"`
	PageSize         int32         `mapstructure:"page_size"`
	CandidatesPerDay int32         `mapstructure:"candidates_per_day"`
	ExplorePerDay    int32         `mapstructure:"explore_per_day"`
	Seeds            []uint32      `mapstructure:"seeds"`
}

func (c *Config) validateDiscovery(h *HarvestConfig) error {
	d := h.Discovery
	if d == nil {
		return nil
	}
	d.Namespace = "harvest_v2_catalog"
	if d.PollInterval == 0 {
		d.PollInterval = 10 * time.Second
	}
	if d.ScanInterval == 0 {
		d.ScanInterval = time.Hour
	}
	if d.PageSize == 0 {
		d.PageSize = 64
	}
	if d.CandidatesPerDay == 0 {
		d.CandidatesPerDay = 24
	}
	if d.PollInterval < time.Second || d.PollInterval > time.Minute || d.ScanInterval < time.Minute || d.ScanInterval > 24*time.Hour ||
		d.PageSize < 1 || d.PageSize > 64 || d.CandidatesPerDay < 1 || d.CandidatesPerDay > 128 ||
		d.ExplorePerDay < 0 || d.ExplorePerDay > d.CandidatesPerDay/4 || len(d.Seeds) > 64 {
		return errors.New("harvest discovery settings are outside supported bounds")
	}
	for _, key := range d.Seeds {
		if key == 0 {
			return errors.New("invalid harvest discovery seed")
		}
	}
	return nil
}
