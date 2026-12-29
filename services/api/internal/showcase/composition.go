package showcase

import (
	"context"

	"github.com/librecosta/gofurry/services/api/internal/advertising"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
)

type Service struct {
	Catalog     *catalog.Service
	Advertising advertising.Service
	Market      catalog.ChannelMarket
}

type Slide struct {
	Position int                   `json:"position"`
	Source   string                `json:"source"`
	Game     *catalog.GameCard     `json:"game,omitempty"`
	Ad       *advertising.Delivery `json:"advertising,omitempty"`
}

func (s Service) Composition(ctx context.Context, locale string) ([]Slide, error) {
	ctx, cancel := context.WithTimeout(ctx, maincache.Regular)
	defer cancel()
	manual, automatic, err := s.Catalog.ShowcasePicks(ctx, s.Market, locale)
	if err != nil {
		return nil, err
	}
	var sponsor *advertising.Delivery
	ads, err := s.Advertising.Deliver(ctx, locale, []string{"games.overview.showcase"})
	if err != nil {
		maincache.Degraded(ctx)
	} else if len(ads) > 0 {
		sponsor = &ads[0]
	}
	return compose(manual, automatic, sponsor), nil
}

func compose(manual []catalog.ShowcasePick, automatic [3][]catalog.ShowcasePick, sponsor *advertising.Delivery) []Slide {
	type entry struct {
		slide Slide
		pin   int
	}
	const size = 4
	picked := make([]entry, 0, size)
	seen := map[string]bool{}
	if sponsor != nil {
		ad := *sponsor
		ad.Game = nil
		picked = append(picked, entry{slide: Slide{Source: "sponsored", Game: sponsor.Game, Ad: &ad}})
		if sponsor.Game != nil {
			seen[sponsor.Game.PublicID] = true
		}
	}
	add := func(pick catalog.ShowcasePick) {
		if len(picked) >= size || seen[pick.Game.PublicID] {
			return
		}
		seen[pick.Game.PublicID] = true
		picked = append(picked, entry{slide: Slide{Source: pick.Source, Game: &pick.Game}, pin: pick.Position})
	}
	for _, pick := range manual {
		if len(picked) == 2 {
			break
		}
		add(pick)
	}
	for i := 0; i < max(len(automatic[0]), len(automatic[1]), len(automatic[2])) && len(picked) < size; i++ {
		for _, pool := range automatic {
			if i < len(pool) {
				add(pool[i])
			}
		}
	}
	for _, pick := range manual {
		if len(picked) == size {
			break
		}
		add(pick)
	}

	var slots [size]*Slide
	for i := range picked {
		p := &picked[i]
		if p.pin > 0 && p.pin <= len(picked) && slots[p.pin-1] == nil {
			slots[p.pin-1] = &p.slide
			p.pin = -1
		}
	}
	if sponsor != nil {
		for _, i := range []int{2, 3, 1, 0} {
			if i < len(picked) && slots[i] == nil {
				slots[i] = &picked[0].slide
				picked[0].pin = -1
				break
			}
		}
	}
	for i := range picked {
		if picked[i].pin == -1 {
			continue
		}
		for j := range slots[:len(picked)] {
			if slots[j] == nil {
				slots[j] = &picked[i].slide
				break
			}
		}
	}
	result := make([]Slide, 0, len(picked))
	for _, slide := range slots {
		if slide != nil {
			slide.Position = len(result) + 1
			result = append(result, *slide)
		}
	}
	return result
}
