package handlers

import (
	"context"
	"strconv"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
)

func ChannelYearbook[T any](read func(context.Context, int32) (T, error)) fiber.Handler {
	return func(c fiber.Ctx) error {
		year := int32(time.Now().UTC().Year())
		args := c.Request().URI().QueryArgs()
		valid := true
		seen := map[string]bool{}
		args.VisitAll(func(key, value []byte) {
			name, raw := string(key), string(value)
			if seen[name] {
				valid = false
				return
			}
			seen[name] = true
			switch name {
			case "year":
				parsed, err := strconv.ParseUint(raw, 10, 16)
				if err != nil || len(raw) != 4 || parsed < 1 || parsed > uint64(year) {
					year = 0
				} else {
					year = int32(parsed)
				}
			case "locale":
				valid = valid && (raw == "zh" || raw == "en")
			default:
				valid = false
			}
		})
		if !valid {
			return catalogResponse(c, nil, catalog.ErrInvalid)
		}
		if year == 0 {
			return catalogResponse(c, nil, catalog.ErrNotFound)
		}
		result, err := read(c.Context(), year)
		return catalogResponse(c, result, err)
	}
}
