package server

import (
	"context"
	"errors"
	"net"
	"net/http"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gofiber/fiber/v3"
	"github.com/gofiber/fiber/v3/middleware/requestid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/librecosta/gofurry/services/api/internal/account"
	"github.com/librecosta/gofurry/services/api/internal/advertising"
	"github.com/librecosta/gofurry/services/api/internal/catalog"
	citycatalog "github.com/librecosta/gofurry/services/api/internal/cities"
	"github.com/librecosta/gofurry/services/api/internal/collection"
	"github.com/librecosta/gofurry/services/api/internal/database"
	"github.com/librecosta/gofurry/services/api/internal/database/dbgen"
	"github.com/librecosta/gofurry/services/api/internal/gallery"
	"github.com/librecosta/gofurry/services/api/internal/geoip"
	"github.com/librecosta/gofurry/services/api/internal/handlers"
	"github.com/librecosta/gofurry/services/api/internal/maincache"
	"github.com/librecosta/gofurry/services/api/internal/management"
	"github.com/librecosta/gofurry/services/api/internal/middleware"
	"github.com/librecosta/gofurry/services/api/internal/navigation"
	"github.com/librecosta/gofurry/services/api/internal/platform"
	"github.com/librecosta/gofurry/services/api/internal/search"
	"github.com/librecosta/gofurry/services/api/internal/showcase"
	"github.com/librecosta/gofurry/services/api/internal/storage"
	"github.com/librecosta/gofurry/services/api/internal/support"
	"github.com/librecosta/gofurry/services/api/internal/wallpaper"
	"github.com/librecosta/gofurry/services/api/internal/weather"
	"github.com/librecosta/gofurry/services/api/internal/yearbook"
	"github.com/librecosta/gofurry/services/api/routers"
	"github.com/rs/zerolog"
	"github.com/valyala/fasthttp"
)

type Server struct {
	App               *fiber.App
	Management        *fiber.App
	Wallpapers        *wallpaper.Service
	managementAddress string
	close             func()
	initErr           error
	ready             atomic.Bool
}

func New(logger zerolog.Logger, cfg platform.Config) *Server {
	s := &Server{}
	s.App = fiber.New(fiber.Config{
		AppName:            "gofurry-api",
		JSONEncoder:        platform.MarshalJSON,
		JSONDecoder:        platform.UnmarshalJSON,
		ErrorHandler:       errorHandler,
		ReadTimeout:        5 * time.Second,
		WriteTimeout:       maincache.Annual + 2*time.Second,
		IdleTimeout:        30 * time.Second,
		ReadBufferSize:     16 * 1024,
		BodyLimit:          1024 * 1024,
		TrustProxy:         len(cfg.Server.TrustedProxies) > 0,
		TrustProxyConfig:   fiber.TrustProxyConfig{Proxies: cfg.Server.TrustedProxies},
		ProxyHeader:        fiber.HeaderXForwardedFor,
		EnableIPValidation: true,
	})
	// Keep the normal request cap everywhere except the single binary attachment route.
	s.App.Server().HeaderReceived = func(h *fasthttp.RequestHeader) fasthttp.RequestConfig {
		if string(h.RequestURI()) == "/api/v1/support/files" && string(h.Method()) == "POST" && string(h.ContentType()) == "application/octet-stream" {
			return fasthttp.RequestConfig{MaxRequestBodySize: storage.TicketFileLimit, ReadTimeout: 30 * time.Second, WriteTimeout: 30 * time.Second}
		}
		return fasthttp.RequestConfig{}
	}
	middleware.Register(s.App, logger, cfg.Logging.SlowRequest)
	s.App.Use(func(c fiber.Ctx) error {
		c.Set("X-GoFurry-Content-Mode", "SFW")
		c.Set("X-Robots-Tag", "noindex")
		return c.Next()
	})
	var objects *storage.Store
	if cfg.Storage != nil {
		objects = storage.New(*cfg.Storage)
	}
	var pool *pgxpool.Pool
	if cfg.Database != nil {
		var err error
		pool, err = database.Open(context.Background(), *cfg.Database)
		if err != nil {
			s.initErr = err
		} else {
			ctx, cancel := context.WithTimeout(context.Background(), cfg.Database.ConnectTimeout)
			if pool.Ping(ctx) != nil {
				logger.Warn().Msg("wallpaper database unavailable; unrelated APIs remain available")
			}
			cancel()
		}
	} else {
		logger.Warn().Msg("wallpaper database is not configured; background selection is unavailable")
	}
	var wallpaperObjects wallpaper.Objects
	if objects != nil {
		wallpaperObjects = objects
	}
	s.Wallpapers = wallpaper.New(pool, wallpaperObjects, cfg.Database != nil)
	var state, cache *platform.Valkey
	if cfg.Valkey != nil {
		state = platform.NewValkey(cfg.Valkey.State)
		cache = platform.NewValkey(cfg.Valkey.Cache)
		if state == nil {
			s.initErr = errors.New("invalid Valkey State configuration")
		}
	}
	if state != nil {
		probe, cancel := context.WithTimeout(context.Background(), 500*time.Millisecond)
		if state.Ping(probe).Err() != nil {
			logger.Warn().Msg("Valkey State unavailable; protected operations will fail closed")
		} else {
			logger.Info().Msg("Valkey connected")
		}
		cancel()
	}
	suggestions := search.New(cfg.SearchSuggestions, cache)
	var cities *geoip.Resolver
	if cfg.GeoIP != nil && cfg.GeoIP.DatabasePath != "" {
		var err error
		cities, err = geoip.Open(cfg.GeoIP.DatabasePath)
		if err != nil {
			logger.Warn().Msg("city database unavailable")
		} else {
			logger.Info().Msg("city database loaded")
		}
	}
	provider, weatherErr := weather.NewProvider(cfg.QWeather)
	if weatherErr != nil {
		logger.Warn().Strs("missing_fields", cfg.QWeather.MissingFields()).Msg("weather provider unavailable")
	}
	weatherService := weather.NewService(provider, cache, state)
	var cityIndex *citycatalog.Catalog
	if cfg.Cities != nil && cfg.Cities.IndexPath != "" {
		var err error
		cityIndex, err = citycatalog.Open(cfg.Cities.IndexPath)
		if err != nil {
			logger.Warn().Msg("weather city catalog unavailable")
		} else {
			logger.Info().Msg("weather city catalog loaded")
		}
	}
	discovery := navigation.New(pool)
	var interactionOrigin string
	if cfg.Navigation != nil {
		interactionOrigin = cfg.Navigation.Origin
	}
	counter := navigation.NewCounter(discovery, state, cfg.Navigation.InteractionKey())
	discovery.Presentation(objects, counter.Enabled())
	interactions := handlers.NavigationInteraction(counter, interactionOrigin, len(cfg.Server.TrustedProxies) != 0, logger)
	market := catalog.ChannelMarket{}
	directory := catalog.New(pool).WithAssets(objects).WithGameInteractions(counter.Enabled() && interactionOrigin != "")
	advertisingService := advertising.Service{Pool: pool, Assets: objects, Catalog: directory, Market: market}
	gameShowcase := showcase.Service{Catalog: directory, Advertising: advertisingService, Market: market}
	content := maincache.New(pool, cache, logger)
	visibility := middleware.PublicContent(cfg.Server.WebReadToken, pool, content)
	routers.Register(s.App, visibility, readiness(s.ready.Load, pool, cfg.Identity != nil), handlers.Backgrounds(s.Wallpapers), handlers.Suggestions(suggestions, logger), handlers.Location(cities), handlers.Weather(cities, weatherService, cityIndex), handlers.Cities(cityIndex), handlers.NearestCity(cityIndex), state, directory, yearbook.New(pool), discovery, interactions, counter.Enabled(), market, handlers.GameShowcase(gameShowcase), cfg.Server.WebReadToken, logger)
	routers.RegisterAdvertising(s.App, visibility, state, cfg.Server.WebReadToken, logger,
		handlers.AdvertisingDelivery(advertisingService),
		handlers.AdvertisingInteraction(counter, interactionOrigin, len(cfg.Server.TrustedProxies) != 0, logger))
	collectionCtx, stopCollection := context.WithCancel(context.Background())
	var collector *collection.V2Consumer
	var collectionPool *pgxpool.Pool
	if cfg.Harvest != nil && pool != nil {
		pc := pool.Config()
		// A pinned advisory-lock connection cannot consume the public pool's
		// last slot during a slow remote snapshot.
		pc.MinConns, pc.MaxConns = 0, 1
		pc.ConnConfig.RuntimeParams["application_name"] = "gofurry-collection"
		var err error
		collectionPool, err = pgxpool.NewWithConfig(context.Background(), pc)
		if err != nil {
			logger.Warn().Msg("Harvest collection pool unavailable")
		} else {
			collector = collection.NewV2Consumer(collectionPool, collection.V2ConsumerConfig{
				URL: cfg.Harvest.URL, ResultsToken: cfg.Harvest.ResultsToken,
				PollInterval: cfg.Harvest.PollInterval, PageSize: cfg.Harvest.PageSize,
			})
		}
	}
	var yearbookPool *pgxpool.Pool
	if cfg.Yearbook != nil && cfg.Yearbook.Enabled && pool != nil {
		pc := pool.Config()
		pc.MinConns, pc.MaxConns = 0, 1
		pc.ConnConfig.RuntimeParams["application_name"] = "gofurry-yearbook"
		var err error
		yearbookPool, err = pgxpool.NewWithConfig(context.Background(), pc)
		if err != nil {
			logger.Warn().Msg("Yearbook maintenance pool unavailable")
		}
	}

	var accounts *account.Service
	var avatarStore, galleryStore *storage.Store
	if cfg.Identity != nil {
		var err error
		accounts, err = account.New(*cfg.Identity, pool, state)
		if err == nil && cfg.Gallery != nil && cfg.Gallery.Storage != nil {
			galleryStore = storage.New(*cfg.Gallery.Storage)
			accounts.ConfigureGallery(cfg.Gallery.Environment, galleryStore)
			accounts.SetCleanupLimits(cfg.Gallery)
		}
		if err == nil && cfg.Avatars != nil {
			avatarStore = storage.New(cfg.Avatars.Storage)
			accounts.ConfigureAvatars(*cfg.Avatars, avatarStore)
		}
		if err != nil {
			s.initErr = err
		}
	}
	tickets := support.New(pool, galleryStore, cfg.Feishu)
	if accounts != nil {
		accounts.Support = tickets
	}
	routers.RegisterAccounts(s.App, accounts, cfg.Gallery, cfg.Server.WebReadToken, objects.PublicBase(), state, logger)
	var guest *gallery.Uploader
	if cfg.Gallery != nil && galleryStore != nil && cfg.Server.WebReadToken != "" {
		if u := gallery.NewUploader(cfg.Gallery); u != nil {
			u.ShareDelivery(galleryStore, cfg.Server.WebReadToken)
			u.TrackShares(state, logger)
			guest = u
			if accounts != nil {
				accounts.ReportTarget = u.Report
			}
			routers.RegisterGuest(s.App, u, pool, state, cfg.Server.WebReadToken, logger)
		}
	}
	var runCollection sync.Once
	var collectionWG sync.WaitGroup
	if cfg.Management != nil {
		if err := cfg.ValidateWallpaperRuntime(); err != nil {
			s.initErr = err
		}
		if s.initErr == nil {
			ops := &management.Operations{Content: content, Tickets: tickets, Pool: pool, Catalog: directory, Assets: objects, Harvest: collector, Showcase: gameShowcase}
			if accounts != nil && cfg.Avatars != nil {
				ops.Accounts = accounts
				ops.AvatarBase = accounts.AvatarBase()
			}
			s.Management = management.New(logger, cfg, s.Wallpapers, ops)
			s.managementAddress = cfg.Management.Address
		}
	}
	var heatPool *pgxpool.Pool
	if cfg.Navigation != nil && cfg.Navigation.HeatEnabled && pool != nil {
		pc := pool.Config()
		pc.MinConns, pc.MaxConns = 0, 1
		pc.ConnConfig.RuntimeParams["application_name"] = "gofurry-heat"
		var err error
		heatPool, err = pgxpool.NewWithConfig(context.Background(), pc)
		if err != nil {
			logger.Warn().Msg("Site heat maintenance pool unavailable")
		}
	}
	s.App.Hooks().OnListen(func(data fiber.ListenData) error {
		runCollection.Do(func() {
			if guest != nil && pool != nil {
				collectionWG.Go(func() { guest.RunShareStats(collectionCtx, dbgen.New(pool)) })
			}
			if accounts != nil {
				collectionWG.Go(func() { accounts.Run(collectionCtx, logger) })
				collectionWG.Go(func() { tickets.Run(collectionCtx, logger) })
			}
			if collector != nil {
				collectionWG.Go(func() {
					directory.RunSteamChanges(collectionCtx, func(err error) {
						logger.Warn().Str("reason", collection.Diagnostic(err)).Msg("Steam change projection deferred")
					})
				})
				collectionWG.Go(func() {
					collector.Run(collectionCtx, func(f *collection.ResultFailure) {
						event := logger.Warn().Str("provider", f.Provider).Str("phase", f.Phase).
							Str("stage", f.Stage).Str("reason", f.Reason).Int64("position", f.Position)
						if f.Source != "" {
							event.Str("source", f.Source)
						}
						if f.Section != "" {
							event.Str("section", f.Section)
						}
						if !f.LastSuccess.IsZero() {
							event.Time("last_success_at", f.LastSuccess)
						}
						event.Msg("Harvest result sync deferred")
					})
				})
				collectionWG.Go(func() {
					collector.RunFirstCollections(collectionCtx, func(code string) {
						logger.Warn().Str("reason", code).Msg("Harvest first collection deferred")
					})
				})
			}
			if yearbookPool != nil {
				collectionWG.Go(func() {
					yearbook.New(yearbookPool).Run(collectionCtx, func(f yearbook.MaintenanceFailure) {
						event := logger.Warn().Str("stage", f.Stage).Str("reason", f.Reason)
						if f.PublicID != "" {
							event.Str("site", f.PublicID).Int32("year", f.Year)
						}
						event.Msg("Yearbook maintenance deferred")
					})
				})
			}
			if heatPool != nil {
				collectionWG.Go(func() {
					navigation.New(heatPool).Run(collectionCtx, func() { logger.Warn().Msg("Site heat maintenance deferred") })
				})
			}
		})
		s.ready.Store(true)
		logger.Info().Str("host", data.Host).Str("port", data.Port).Msg("listening")
		return nil
	})
	s.App.Hooks().OnPreShutdown(func() error {
		s.ready.Store(false)
		stopCollection()
		logger.Info().Msg("draining")
		return nil
	})
	var once sync.Once
	s.close = func() {
		once.Do(func() {
			stopCollection()
			collectionWG.Wait()
			if collector != nil {
				collector.Close()
				collectionPool.Close()
			}
			if yearbookPool != nil {
				yearbookPool.Close()
			}
			if heatPool != nil {
				heatPool.Close()
			}
			content.Close()
			suggestions.Close()
			weatherService.Close()
			if cache != nil {
				cache.Close()
			}
			if state != nil {
				state.Close()
			}
			if closeErr := cities.Close(); closeErr != nil {
				logger.Warn().Msg("city database close failed")
			}
			if pool != nil {
				pool.Close()
			}
			if objects != nil {
				objects.Close()
			}
			if galleryStore != nil {
				galleryStore.Close()
			}
			if avatarStore != nil {
				avatarStore.Close()
			}
		})
	}
	s.App.Hooks().OnPostShutdown(func(err error) error {
		if s.Management == nil {
			s.close()
		}
		if err != nil {
			logger.Error().Err(err).Msg("shutdown failed")
		} else {
			logger.Info().Msg("shutdown complete")
		}
		return nil
	})
	return s
}

func (s *Server) Listen(ctx context.Context, address string) error {
	defer s.close()
	if s.initErr != nil {
		return s.initErr
	}
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	public, err := net.Listen("tcp", address)
	if err != nil {
		return errors.New("public listener unavailable")
	}
	defer public.Close()
	var internal net.Listener
	if s.Management != nil {
		internal, err = net.Listen("tcp", s.managementAddress)
		if err != nil {
			return errors.New("management listener unavailable")
		}
		defer internal.Close()
	}
	options := fiber.ListenConfig{GracefulContext: ctx, ShutdownTimeout: 10 * time.Second, DisableStartupMessage: true}
	results := make(chan error, 2)
	count := 1
	go func() { results <- s.App.Listener(public, options) }()
	if internal != nil {
		count++
		go func() { results <- s.Management.Listener(internal, options) }()
	}
	var failure error
	for range count {
		if e := <-results; e != nil {
			failure = errors.New("HTTP lifecycle failed")
		}
		cancel()
	}
	return failure
}

func errorHandler(c fiber.Ctx, err error) error {
	code := fiber.StatusInternalServerError
	var httpError *fiber.Error
	if errors.As(err, &httpError) {
		code = httpError.Code
	}
	// Even public errors use a bounded message; raw errors may contain user data.
	return c.Status(code).JSON(fiber.Map{
		"error":      fiber.Map{"code": code, "message": http.StatusText(code)},
		"request_id": requestid.FromContext(c),
	})
}
