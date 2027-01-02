# GoFurry

GoFurry is a single international catalog and a personal start page. Work on `develop`. Before editing, read the maintainer's [Forbidden](.agents/forbidden.md) and [Recommended](.agents/recommended.md) guidance and follow [LibreCosta standards](https://github.com/librecosta/standards).

| Task | Read first |
| --- | --- |
| Routes, service ownership, data flow | [Architecture](.agents/architecture.md) |
| Main site, Main UI Gallery or Start UI | [Modern Editorial and component reuse](.agents/design-main.md) or [Start design](.agents/design-start.md) |
| Workspace UI and design gallery | [Workspace design](.agents/design-workspace.md) |
| Native development, tests, migrations and releases | [Playbook](.agents/playbook.md) |
| Business contracts, operations and configuration | [Documentation index](docs/README.md) |

Before changing a Workspace or guest resource surface, read [Resource pages](.agents/design-workspace.md#resource-pages) and identify the mature reference page and reusable components. Keep the existing design language and gallery behavior. Do not substitute unstyled native controls or hide horizontal overflow to pass layout checks. Verify populated pages in both locales and themes at desktop, split-screen and mobile sizes. Inspect browser output and supply working acceptance links. A successful build alone does not establish UI quality.

Start in [apps/web/src](apps/web/src/) for SSR, [services/api](services/api/) for the API and [deploy](deploy/README.md) for packaging. Use source, generated types, SQL and configuration examples to verify current behavior. Keep the legacy submodule read-only and leave its gitlink unchanged.

Use the existing native development environment and private configuration. Run `task check:fast` for normal Go or TypeScript changes. Keep isolated tests off persistent databases. Never launch Docker, Compose, Podman, Testcontainers or container tasks on your own. Use containers only for expressly authorized deployment, production build or container acceptance work.

## Documentation lifecycle

Keep `docs/` for current engineering standards, architecture, business and API contracts,
operational guidance and durable decisions. Deliver phase reports, audits, QA records,
screenshots and handoffs outside the repository by default. Track them only when
explicitly requested for long-term retention. Before retiring a document, preserve
its active requirements and update links. Never include credentials in deliverables.
