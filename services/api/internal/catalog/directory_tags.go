package catalog

import "slices"

// NormalizeTagSets shares one budget across all three roles. A role conflict is
// ambiguous on the wire, even though the UI always moves a tag in one step.
func NormalizeTagSets(limit int, valid func(string) bool, sets ...*[]string) error {
	seen := make(map[string]bool)
	for _, set := range sets {
		codes := append([]string{}, (*set)...)
		slices.Sort(codes)
		codes = slices.Compact(codes)
		for _, code := range codes {
			if seen[code] || !valid(code) || len(seen) >= limit {
				return ErrInvalid
			}
			seen[code] = true
		}
		*set = codes
	}
	return nil
}

func ValidDirectoryRating(rating, mode string) bool {
	return rating == "" || rating == "sfw" || rating == "nsfw" && mode == "NSFW"
}
