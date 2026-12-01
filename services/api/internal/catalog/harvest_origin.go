package catalog

import (
	"net"
	"net/netip"
	"net/url"
	"strings"
)

var nonPublicHarvestPrefixes = []netip.Prefix{
	netip.MustParsePrefix("0.0.0.0/8"), netip.MustParsePrefix("100.64.0.0/10"),
	netip.MustParsePrefix("192.0.0.0/24"), netip.MustParsePrefix("192.0.2.0/24"),
	netip.MustParsePrefix("198.18.0.0/15"), netip.MustParsePrefix("198.51.100.0/24"),
	netip.MustParsePrefix("203.0.113.0/24"), netip.MustParsePrefix("240.0.0.0/4"),
	netip.MustParsePrefix("64:ff9b::/96"), netip.MustParsePrefix("100::/64"),
	netip.MustParsePrefix("2001:db8::/32"), netip.MustParsePrefix("2002::/16"),
}

// HarvestOrigin projects a valid navigation address onto Harvest Web's
// public HTTP Origin resource. The underlying address retains its path.
func HarvestOrigin(raw string) (string, error) {
	address, err := normalizeURL(raw)
	if err != nil {
		return "", err
	}
	u, err := url.Parse(address)
	if err != nil {
		return "", ErrInvalid
	}
	host := u.Hostname()
	if ip, err := netip.ParseAddr(host); err == nil {
		ip = ip.Unmap()
		if ip.Zone() != "" || !ip.IsGlobalUnicast() || ip.IsPrivate() {
			return "", ErrInvalid
		}
		for _, prefix := range nonPublicHarvestPrefixes {
			if prefix.Contains(ip) {
				return "", ErrInvalid
			}
		}
		if port := u.Port(); port != "" {
			u.Host = net.JoinHostPort(ip.String(), port)
		} else if ip.Is6() {
			u.Host = "[" + ip.String() + "]"
		} else {
			u.Host = ip.String()
		}
	} else {
		lastDot := strings.LastIndexByte(host, '.')
		if lastDot < 0 {
			return "", ErrInvalid
		}
		tld := host[lastDot+1:]
		switch tld {
		case "local", "localhost", "internal", "test", "invalid", "example", "onion", "arpa", "lan":
			return "", ErrInvalid
		}
		if strings.Trim(tld, "0123456789") == "" {
			return "", ErrInvalid
		}
	}
	return u.Scheme + "://" + u.Host, nil
}
