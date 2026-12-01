package collection

import (
	"encoding/json/jsontext"
	"errors"
	"testing"
)

func TestV2WebTechnologyEgress(t *testing.T) {
	const origin = "https://example.org/"
	data := jsontext.Value(`{"origin":"https://example.org/","status":200,"final_url":"https://example.org/","ruleset_version":"web-passive-1","egress_region":"cn","technology":[{"id":"cloudflare","category":"edge_hosting","confidence":"high","evidence":["header.cf-ray"]}]}`)
	dimensions := map[string]string{"section": "http"}
	facts, err := normalizeWebFacts(data, origin, "present", "verified_observation", "CN", dimensions)
	if err != nil || len(facts.Facts["tech.detected.cloudflare"]) == 0 {
		t.Fatalf("technology from the actual egress: %s, %v", facts.Data, err)
	}
	if _, err := normalizeWebFacts(data, origin, "present", "verified_observation", "INTL", dimensions); !errors.Is(err, errProtocol) {
		t.Fatalf("wrong egress: %v", err)
	}
}
