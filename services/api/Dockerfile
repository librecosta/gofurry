FROM gcr.io/distroless/static-debian13:nonroot@sha256:8ce6dd87e9823c5b48dcfb2c8604714ccb351ce59607327bcc4957448da279b5
LABEL org.opencontainers.image.source="https://github.com/librecosta/gofurry"
ARG TARGETARCH
WORKDIR /app
COPY --chmod=0555 bin/linux/${TARGETARCH}/api /api
COPY services/api/migrations/*.sql /app/migrations/
USER 65532:65532
EXPOSE 8080
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 CMD ["/api", "healthcheck", "--config", "/etc/gofurry/config.yaml"]
ENTRYPOINT ["/api"]
CMD ["--config", "/etc/gofurry/config.yaml"]
