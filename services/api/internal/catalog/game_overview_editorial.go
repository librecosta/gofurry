package catalog

import (
	"context"
	_ "embed"
	json "encoding/json/v2"
	"errors"
	"net/url"
	"strings"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
)

const GameOverviewEditorialTarget = "games_overview"

//go:embed game_genre_palette.json
var gameGenrePaletteJSON []byte

var gameGenrePalettes = func() map[string]string {
	var palettes map[string]string
	if err := json.Unmarshal(gameGenrePaletteJSON, &palettes); err != nil {
		panic(err)
	}
	return palettes
}()

type GameOverviewResource struct {
	Name string `json:"name"`
	URL  string `json:"url"`
}

type GameOverviewEditorialEdit struct {
	Revision   int64                  `json:"revision"`
	GenreCodes []string               `json:"genre_codes"`
	Resources  []GameOverviewResource `json:"resources"`
}

type GameOverviewGenreOption struct {
	Code    string `json:"code"`
	Zh      string `json:"zh"`
	En      string `json:"en"`
	Palette string `json:"palette"`
}

type ManagedGameOverviewEditorial struct {
	GameOverviewEditorialEdit
	GenreOptions []GameOverviewGenreOption `json:"genre_options"`
}

func readGameOverviewEditorial(ctx context.Context, q *dbgen.Queries) (GameOverviewEditorialEdit, error) {
	row, err := q.ReadGameOverviewEditorial(ctx)
	if err != nil {
		return GameOverviewEditorialEdit{}, err
	}
	out := GameOverviewEditorialEdit{Revision: row.Revision, GenreCodes: row.GenreCodes}
	err = json.Unmarshal(row.Resources, &out.Resources)
	return out, err
}

func (s *Service) ManagementGameOverviewEditorial(ctx context.Context) (ManagedGameOverviewEditorial, error) {
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagedGameOverviewEditorial, error) {
		config, err := readGameOverviewEditorial(ctx, q)
		if err != nil {
			return ManagedGameOverviewEditorial{}, err
		}
		terms, err := q.GameOverviewGenreOptions(ctx)
		if err != nil {
			return ManagedGameOverviewEditorial{}, err
		}
		options := make([]GameOverviewGenreOption, 0, len(terms))
		for _, term := range terms {
			options = append(options, GameOverviewGenreOption{Code: term.Code, Zh: term.Zh, En: term.En, Palette: gameGenrePalettes[term.Code]})
		}
		return ManagedGameOverviewEditorial{GameOverviewEditorialEdit: config, GenreOptions: options}, nil
	})
}

func (s *Service) SaveGameOverviewEditorial(ctx context.Context, in GameOverviewEditorialEdit) (ManagementResult, error) {
	_, genresOK := navigationCodes(in.GenreCodes, 8, ValidEditorialCode)
	if in.Revision < 1 || in.GenreCodes == nil || !genresOK || in.Resources == nil || len(in.Resources) > 12 {
		return ManagementResult{}, ErrInvalid
	}
	for i, item := range in.Resources {
		name := strings.TrimSpace(item.Name)
		address, err := gameOverviewResourceURL(strings.TrimSpace(item.URL))
		if err != nil || !validText(name, 1, 120, false) {
			return ManagementResult{}, ErrInvalid
		}
		in.Resources[i] = GameOverviewResource{Name: name, URL: address}
	}
	resources, err := json.Marshal(in.Resources)
	if err != nil {
		return ManagementResult{}, err
	}
	return write(ctx, s, func(ctx context.Context, q *dbgen.Queries) (ManagementResult, error) {
		terms, err := q.GameTaxonomyTermDomains(ctx, in.GenreCodes)
		if err != nil {
			return ManagementResult{}, err
		}
		if len(terms) != len(in.GenreCodes) {
			return ManagementResult{}, ErrInvalid
		}
		for _, term := range terms {
			if term.Domain != "genre" {
				return ManagementResult{}, ErrInvalid
			}
		}
		revision, err := q.SaveGameOverviewEditorial(ctx, dbgen.SaveGameOverviewEditorialParams{
			GenreCodes: in.GenreCodes, Resources: resources, ExpectedRevision: in.Revision,
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return ManagementResult{}, ErrConflict
		}
		return ManagementResult{Target: GameOverviewEditorialTarget, Revision: revision}, err
	})
}

func gameOverviewResourceURL(raw string) (string, error) {
	base, fragment, hasFragment := strings.Cut(raw, "#")
	address, err := normalizeURL(base)
	if err != nil || !validText(raw, 1, 2048, false) || strings.ContainsFunc(fragment, unicode.IsSpace) {
		return "", ErrInvalid
	}
	if hasFragment {
		decoded, err := url.PathUnescape(fragment)
		if err != nil || !validText(decoded, 0, 2048, false) {
			return "", ErrInvalid
		}
		address += "#" + fragment
	}
	if len(address) > 2048 {
		return "", ErrInvalid
	}
	return address, nil
}

func readPublicGameOverviewEditorial(ctx context.Context, q *dbgen.Queries, locale string) ([]EditorialLabel, []GameOverviewResource, error) {
	config, err := readGameOverviewEditorial(ctx, q)
	if err != nil {
		return nil, nil, err
	}
	terms, err := q.GameOverviewGenreOptions(ctx)
	if err != nil {
		return nil, nil, err
	}
	names := make(map[string]string, len(terms))
	for _, term := range terms {
		name := term.En
		if locale == "zh" {
			name = term.Zh
		}
		names[term.Code] = name
	}
	genres := make([]EditorialLabel, 0, len(config.GenreCodes))
	for _, code := range config.GenreCodes {
		genres = append(genres, EditorialLabel{Code: code, Name: names[code]})
	}
	return genres, config.Resources, nil
}
