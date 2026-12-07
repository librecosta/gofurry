package catalog

import (
	"slices"
	"testing"
)

func TestSiteInformationNormalization(t *testing.T) {
	got, err := SiteLanguages([]string{"EN", "zh-hans", "ZH-hant", "zh-Hans", "pt-br", "ja", "ko", "fr", "de", "es", "ru"})
	if err != nil || !slices.Equal(got, []string{"en", "zh-Hans", "zh-Hant", "pt-BR", "ja", "ko", "fr", "de", "es", "ru"}) {
		t.Fatalf("languages = %v, %v", got, err)
	}
	if _, err := SiteLanguages([]string{"zh_Hans"}); err != ErrInvalid {
		t.Fatalf("non-BCP 47 value accepted: %v", err)
	}
	urls, origins, host := SiteSearchAddress("HTTP://BÜCHER.example:80/collections/fan?label=test%20one&order=asc")
	if !slices.Contains(urls, "https://xn--bcher-kva.example/collections/fan?label=test%20one&order=asc") || len(origins) != 0 || host != "" {
		t.Fatalf("URL keys = %v, %v, %q", urls, origins, host)
	}
	_, origins, host = SiteSearchAddress("BÜCHER.example")
	if host != "xn--bcher-kva.example" || len(origins) != 0 {
		t.Fatalf("hostname = %q, origins = %v", host, origins)
	}
	_, origins, host = SiteSearchAddress("bücher.example:8443")
	if host != "" || !slices.Contains(origins, "https://xn--bcher-kva.example:8443") {
		t.Fatalf("explicit port lost: %q, %v", host, origins)
	}
}
