package management

import (
	"github.com/gofiber/fiber/v3"
	"github.com/librecosta/gofurry/services/api/internal/editorial"
)

func (o *Operations) renderMarkdown(c fiber.Ctx) error {
	var input struct {
		Markdown string `json:"markdown"`
	}
	if err := boundedJSON(c, &input, 256<<10); err != nil {
		return err
	}
	if len(input.Markdown) > 128<<10 {
		return fiber.ErrRequestEntityTooLarge
	}
	html, err := editorial.RenderMarkdown(input.Markdown, o.Assets.GameImageURL)
	if err != nil {
		return failure(err)
	}
	c.Set("Cache-Control", "no-store")
	return c.JSON(fiber.Map{"html": html})
}
