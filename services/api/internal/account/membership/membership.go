// Package membership resolves the product account's effective tier.
package membership

type ProductTier string
type EcosystemTier string

const (
	ProductFree ProductTier = "free"
	ProductGo   ProductTier = "go"
	ProductPlus ProductTier = "plus"
	ProductPro  ProductTier = "pro"

	EcosystemNone EcosystemTier = "none"
	EcosystemGo   EcosystemTier = "go"
	EcosystemPlus EcosystemTier = "plus"
	EcosystemPro  EcosystemTier = "pro"
)

type Membership struct {
	ProductTier   ProductTier   `json:"product_tier"`
	EcosystemTier EcosystemTier `json:"ecosystem_tier"`
	EffectiveTier ProductTier   `json:"effective_tier"`
}

func Resolve(stored string) Membership {
	tier := ProductTier(stored)
	return Membership{ProductTier: tier, EcosystemTier: EcosystemNone, EffectiveTier: tier}
}

func (tier ProductTier) StorageLimit() int64 {
	switch tier {
	case ProductFree:
		return 100_000_000
	case ProductGo:
		return 2_000_000_000
	case ProductPlus:
		return 10_000_000_000
	case ProductPro:
		return 50_000_000_000
	default:
		return 0
	}
}
