-- +goose Up
-- A release swaps one immutable public snapshot. Changing a working copy
-- cancels its schedule. Public slugs stay reserved even after withdrawal.
CREATE TABLE publications (
    id text PRIMARY KEY CHECK(id ~ '^[0-9a-hjkmnp-tv-z]{16}$'),
    kind text NOT NULL CHECK(kind IN ('announcement','article','notice')),
    publisher text NOT NULL DEFAULT 'gofurry' CHECK(publisher='gofurry'),
    revision bigint NOT NULL DEFAULT 1,
    draft jsonb NOT NULL,
    draft_version bigint NOT NULL DEFAULT 1,
    live jsonb,
    live_version bigint,
    slug text UNIQUE,
    first_release timestamptz,
    published_at timestamptz,
    scheduled_at timestamptz,
    notify boolean NOT NULL DEFAULT false,
    actor uuid NOT NULL,
    state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','published','withdrawn','archived','failed')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((live IS NOT NULL) = (live_version IS NOT NULL))
);
CREATE INDEX publications_due ON publications(scheduled_at) WHERE scheduled_at IS NOT NULL;
CREATE INDEX publications_live ON publications(kind,published_at DESC,id) WHERE live IS NOT NULL;
CREATE INDEX publications_edit ON publications(updated_at DESC,id);
CREATE INDEX publications_draft_assets ON publications USING gin((draft->'assets'));
CREATE INDEX publications_live_assets ON publications USING gin((live->'assets'));
CREATE TABLE publication_actions (
    id uuid PRIMARY KEY DEFAULT uuidv7(), entry text NOT NULL REFERENCES publications,
    actor uuid NOT NULL, action text NOT NULL, version bigint NOT NULL,
    audience text, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

-- A committed high-water mark gives "read all" a stable boundary. Membership
-- intervals snapshot tier audiences without a transaction per recipient.
CREATE TABLE inbox_clock (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), last_number bigint NOT NULL);
INSERT INTO inbox_clock VALUES(true,0);
CREATE TABLE inbox_membership (
    owner uuid NOT NULL REFERENCES users ON DELETE CASCADE, tier text NOT NULL,
    first_number bigint NOT NULL, last_number bigint, PRIMARY KEY(owner,first_number)
);
INSERT INTO inbox_membership SELECT id,membership_tier,1,NULL FROM users;
-- +goose StatementBegin
CREATE FUNCTION inbox_tier_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n bigint;
BEGIN
    IF TG_OP='UPDATE' AND NEW.membership_tier=OLD.membership_tier THEN RETURN NULL; END IF;
    SELECT last_number INTO n FROM inbox_clock FOR SHARE;
    UPDATE inbox_membership SET last_number=n WHERE owner=NEW.id AND last_number IS NULL AND first_number<=n;
    INSERT INTO inbox_membership VALUES(NEW.id,NEW.membership_tier,n+1,NULL)
        ON CONFLICT(owner,first_number) DO UPDATE SET tier=excluded.tier;
    RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER inbox_tier AFTER INSERT OR UPDATE OF membership_tier ON users FOR EACH ROW EXECUTE FUNCTION inbox_tier_change();

CREATE TABLE inbox_events (
    id uuid PRIMARY KEY DEFAULT uuidv7(), number bigint UNIQUE NOT NULL,
    topic text NOT NULL CHECK(topic IN ('announcement','update','storage')),
    priority text NOT NULL CHECK(priority IN ('normal','important','urgent')),
    entry text REFERENCES publications, version bigint,
    episode uuid REFERENCES storage_overages ON DELETE CASCADE, day_number smallint,
    owner uuid REFERENCES users ON DELETE CASCADE, tier text,
    texts jsonb NOT NULL, published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    expires_at timestamptz, withdrawn_at timestamptz, resolved_at timestamptz,
    UNIQUE(episode,day_number), UNIQUE(entry,version),
    CHECK (tier IS NULL OR owner IS NULL),
    CHECK ((topic='storage')=(episode IS NOT NULL AND owner IS NOT NULL AND day_number IS NOT NULL)),
    CHECK ((entry IS NULL)=(topic='storage'))
);
CREATE INDEX inbox_owner ON inbox_events(owner,number DESC) WHERE withdrawn_at IS NULL;
CREATE INDEX inbox_open ON inbox_events(number DESC) WHERE withdrawn_at IS NULL AND (texts<>'{}' OR topic='storage');
CREATE INDEX inbox_due ON inbox_events(expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX inbox_tier_events ON inbox_events(tier,number) WHERE tier IS NOT NULL;
CREATE TABLE inbox_state (
    owner uuid NOT NULL REFERENCES users ON DELETE CASCADE,
    event uuid NOT NULL REFERENCES inbox_events ON DELETE CASCADE,
    read_at timestamptz, deleted_at timestamptz, PRIMARY KEY(owner,event)
);
CREATE INDEX inbox_readers ON inbox_state(event);
CREATE TABLE inbox_archive_counts(event uuid PRIMARY KEY REFERENCES inbox_events ON DELETE CASCADE, readers bigint NOT NULL);
-- +goose StatementBegin
CREATE FUNCTION official_publisher() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
    SELECT '{"id":"gofurry","zh":"GoFurry 官方","en":"GoFurry Official"}'::jsonb
$$;
-- +goose StatementEnd
CREATE TABLE inbox_preferences (
    owner uuid PRIMARY KEY REFERENCES users ON DELETE CASCADE,
    announcements bigint DEFAULT 0, updates bigint DEFAULT 0
);

-- +goose StatementBegin
CREATE FUNCTION inbox_storage_notice() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n bigint; account_id uuid;
BEGIN
    SELECT user_id INTO account_id FROM storage_overages WHERE id=NEW.episode_id AND ended_at IS NULL;
    IF NOT FOUND THEN RETURN NULL; END IF;
    UPDATE inbox_clock SET last_number=last_number+1 RETURNING last_number INTO n;
    INSERT INTO inbox_events(number,topic,priority,episode,day_number,owner,texts)
    VALUES(n,'storage',CASE WHEN NEW.day_number>=180 THEN 'urgent' ELSE 'important' END,
        NEW.episode_id,NEW.day_number,account_id,'{}') ON CONFLICT(episode,day_number) DO NOTHING;
    RETURN NULL;
END $$;
-- +goose StatementEnd
-- Only first visibility generates a notification. Never replay old reminders or email retries.
CREATE TRIGGER inbox_reminder AFTER UPDATE OF visible_at ON storage_reminders FOR EACH ROW
    WHEN (OLD.visible_at IS NULL AND NEW.visible_at IS NOT NULL AND NEW.cancelled_at IS NULL)
    EXECUTE FUNCTION inbox_storage_notice();
-- +goose StatementBegin
CREATE FUNCTION inbox_resolve() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE inbox_events SET resolved_at=NEW.ended_at,expires_at=NEW.ended_at+interval '4320 hours'
        WHERE episode=NEW.id;
    RETURN NULL;
END $$;
-- +goose StatementEnd
CREATE TRIGGER inbox_resolved AFTER UPDATE OF ended_at ON storage_overages FOR EACH ROW
    WHEN (OLD.ended_at IS NULL AND NEW.ended_at IS NOT NULL) EXECUTE FUNCTION inbox_resolve();

-- +goose StatementBegin
CREATE FUNCTION inbox_visible(account_id uuid) RETURNS SETOF inbox_events LANGUAGE sql STABLE AS $$
    SELECT e.* FROM inbox_events e LEFT JOIN inbox_preferences p ON p.owner=account_id
    WHERE e.withdrawn_at IS NULL AND (e.texts<>'{}' OR e.topic='storage') AND (e.expires_at IS NULL OR e.expires_at>statement_timestamp())
      AND (e.owner IS NULL OR e.owner=account_id)
      AND (e.tier IS NULL OR EXISTS (SELECT FROM inbox_membership m WHERE m.owner=account_id
          AND m.tier=e.tier AND e.number>=m.first_number AND (m.last_number IS NULL OR e.number<=m.last_number)))
      AND (p.owner IS NULL OR e.topic='storage' OR
          e.number>CASE WHEN e.topic='update' THEN p.updates ELSE p.announcements END)
      AND NOT EXISTS (SELECT FROM inbox_state s WHERE s.owner=account_id AND s.event=e.id AND s.deleted_at IS NOT NULL)
$$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION publication_change(key_id text, operator_id uuid, command text, req jsonb)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
    item publications%ROWTYPE;
    stamp timestamptz := clock_timestamp();
    send boolean := coalesce((req->>'notify')::boolean,false);
    recipient uuid;
    audience text;
    n bigint;
    expiry timestamptz;
    due timestamptz;
    body jsonb;
BEGIN
    IF command='create' THEN
        INSERT INTO publications(id,kind,actor,draft) VALUES(key_id,req->>'kind',operator_id,req->'draft') RETURNING * INTO item;
    ELSE
        SELECT * INTO item FROM publications WHERE id=key_id FOR UPDATE;
        IF NOT FOUND OR item.revision IS DISTINCT FROM (req->>'revision')::bigint THEN RETURN 0; END IF;
        IF command='recall' THEN
            UPDATE inbox_events SET withdrawn_at=stamp WHERE entry=item.id AND id=(req->>'event')::uuid
                AND withdrawn_at IS NULL;
            IF NOT FOUND THEN RETURN 0; END IF;
        ELSIF item.state='archived' THEN RETURN 0;
        ELSIF command='save' THEN
            IF item.kind IS DISTINCT FROM req->>'kind' OR (item.slug IS NOT NULL AND item.slug IS DISTINCT FROM req->'draft'->>'slug')
            THEN RETURN 0; END IF;
            item.draft:=req->'draft';
            item.draft_version:=item.revision+1;
            item.scheduled_at:=NULL;
            item.notify:=false;
            IF item.live IS NULL THEN item.state:='draft'; END IF;
        ELSIF command IN ('withdraw','archive') THEN
            IF command='withdraw' AND item.live IS NULL AND item.scheduled_at IS NULL THEN RETURN 0; END IF;
            IF item.kind='notice' THEN
                UPDATE inbox_events SET withdrawn_at=stamp WHERE entry=item.id AND withdrawn_at IS NULL;
            END IF;
            item.live:=NULL;
            item.live_version:=NULL;
            item.scheduled_at:=NULL;
            item.state:=CASE WHEN command='archive' THEN 'archived' ELSE 'withdrawn' END;
        ELSIF command IN ('schedule','publish','due') THEN
            IF command='due' THEN
                IF item.scheduled_at IS NULL OR item.scheduled_at>stamp THEN RETURN 0; END IF;
                send:=item.notify;
            END IF;
            IF item.live_version=item.draft_version THEN RETURN 0; END IF;
            send:=send OR item.kind='notice';
            IF send THEN
                audience:=item.draft->>'audience';
                expiry:=(item.draft->>'expires_at')::timestamptz;
                IF audience='uid' THEN
                    SELECT u.id INTO recipient FROM users u JOIN account_lifecycle a ON a.id=u.id
                     WHERE u.uid=(item.draft->>'uid')::int AND a.state='active' AND a.close_at IS NULL;
                    IF NOT FOUND THEN RETURN 0; END IF;
                    audience:='uid:'||(item.draft->>'uid');
                ELSIF audience='tier' THEN audience:='tier:'||(item.draft->>'tier');
                ELSIF audience IS DISTINCT FROM 'all' THEN RETURN 0; END IF;
                IF expiry<=stamp OR EXISTS (SELECT FROM inbox_events WHERE entry=item.id AND version=item.draft_version)
                THEN RETURN 0; END IF;
            END IF;
            IF command='schedule' THEN
                due:=(req->>'scheduled_at')::timestamptz;
                IF due IS NULL OR due<=stamp OR (send AND expiry<=due) THEN RETURN 0; END IF;
                item.scheduled_at:=due;
                item.notify:=send;
            ELSE
                IF item.kind<>'notice' THEN item.slug:=item.draft->>'slug'; END IF;
                item.live:=item.draft;
                item.live_version:=item.draft_version;
                item.scheduled_at:=NULL;
                item.first_release:=coalesce(item.first_release,stamp);
                item.published_at:=stamp;
                item.state:='published';
                IF send THEN
                    UPDATE inbox_clock SET last_number=last_number+1 RETURNING last_number INTO n;
                    SELECT jsonb_object_agg(k, jsonb_build_object('title',v->'title','summary',v->'summary',
                        'html',CASE WHEN item.kind='notice' THEN v->'html' END))
                    INTO body FROM jsonb_each(item.live->'texts') AS t(k,v);
                    IF item.kind='notice' THEN
                        UPDATE inbox_events SET withdrawn_at=stamp WHERE entry=item.id AND withdrawn_at IS NULL;
                    END IF;
                    INSERT INTO inbox_events(number,entry,version,topic,priority,owner,tier,texts,expires_at)
                    VALUES(n,item.id,item.live_version,item.live->>'topic',item.live->>'priority',recipient,
                        CASE WHEN item.live->>'audience'='tier' THEN item.live->>'tier' END,body,expiry);
                END IF;
            END IF;
        ELSE RETURN 0; END IF;
        UPDATE publications SET revision=revision+1,actor=CASE WHEN command='recall' THEN actor ELSE operator_id END,
            draft=item.draft,draft_version=item.draft_version,live=item.live,live_version=item.live_version,
            state=item.state,scheduled_at=item.scheduled_at,notify=item.notify,updated_at=stamp,slug=item.slug,
            first_release=item.first_release,published_at=item.published_at WHERE id=item.id RETURNING * INTO item;
    END IF;
    INSERT INTO publication_actions(entry,actor,action,version,audience)
        VALUES(item.id,operator_id,command,item.revision,audience);
    RETURN item.revision;
END $$;
-- +goose StatementEnd

-- +goose StatementBegin
CREATE FUNCTION publication_maintenance() RETURNS void LANGUAGE plpgsql AS $$
DECLARE item publications%ROWTYPE; released bigint;
BEGIN
    FOR item IN SELECT * FROM publications WHERE scheduled_at<=statement_timestamp()
        ORDER BY scheduled_at,id LIMIT 10 FOR UPDATE SKIP LOCKED LOOP
        BEGIN
            released:=publication_change(item.id,item.actor,'due',jsonb_build_object('revision',item.revision));
        EXCEPTION WHEN unique_violation THEN released:=0;
        END;
        IF released=0 THEN
            UPDATE publications SET state='failed',scheduled_at=NULL,updated_at=clock_timestamp(),revision=revision+1 WHERE id=item.id;
            INSERT INTO publication_actions(entry,actor,action,version) VALUES(item.id,item.actor,'failed',item.revision+1);
        END IF;
    END LOOP;
    -- Retire sparse personal states in bounded batches. Keep aggregate evidence.
    WITH gone AS (
        SELECT s.owner,s.event FROM inbox_state s JOIN inbox_events e ON e.id=s.event
        WHERE least(e.expires_at,e.withdrawn_at)<now()-interval '180 days' LIMIT 500
    ), removed AS (
        DELETE FROM inbox_state s USING gone g WHERE s.owner=g.owner AND s.event=g.event RETURNING s.event,s.read_at
    ) INSERT INTO inbox_archive_counts SELECT event,count(read_at) FROM removed GROUP BY event
        ON CONFLICT(event) DO UPDATE SET readers=inbox_archive_counts.readers+excluded.readers;
    UPDATE inbox_events SET texts='{}' WHERE id IN (
        SELECT e.id FROM inbox_events e WHERE least(e.expires_at,e.withdrawn_at)<now()
          AND e.texts<>'{}' LIMIT 100
    );
END $$;
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DO $$ BEGIN RAISE EXCEPTION 'Publication and notification history require forward migration'; END $$;
-- +goose StatementEnd
