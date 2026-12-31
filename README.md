# GoFurry

[GoFurry](https://gofurry.com/) helps people discover furry websites, communities and games. Browse the directory, follow game announcements and prices, and explore how the community has changed through the yearbooks.

![GoFurry](apps/web/public/brand/gofurry-og.png)

The site is available in [English](https://gofurry.com/) and [Simplified Chinese](https://gofurry.com/zh). [Start](https://gofurry.com/start/) is a personal start page with search, wallpapers, weather and shortcuts.

## Quick start

Use Go 1.27.5, Node.js 24.24.0, pnpm 12.29.0 and Task 3.55.0. Configure [private SDK read access](docs/accounts.md) before installing.

```sh
git clone --branch develop https://github.com/librecosta/gofurry.git
cd gofurry
task install
task tools
```

Prepare the [two private configuration files](.agents/playbook.md#local-setup). Run `task dev`. Open [the site](http://127.0.0.1:17320/), [Start](http://127.0.0.1:17320/start/), its [UI Gallery](http://127.0.0.1:17320/start/lab/ui/) or [Workspace](http://127.0.0.1:17320/workspace/) on your configured Web origin. Stop both with `task stop`.

## Contributing

The Web app uses React, TanStack Start and SCSS Modules. The independent [Start](apps/start/) and [Workspace](apps/workspace/) apps use React and Vite. The API uses Go, Fiber and PostgreSQL. Read the [documentation index](docs/README.md) and [playbook](.agents/playbook.md), run `task check:fast` and target `develop`. See [agent guidance](AGENTS.md) and the [changelog](CHANGELOG.md).

## License

Code is available under the [BSD 3-Clause License](LICENSE). [Brand assets](apps/web/public/brand/README.md), [weather icons](apps/start/public/weather/README.md) and other third-party materials retain their own terms.
