-- +goose Up
CREATE INDEX support_recent ON support_tickets(updated_at DESC,id DESC);
CREATE INDEX support_ticket_alerts ON support_alerts(ticket) WHERE completed_at IS NULL;

-- P0 is immediate. Give related high-priority cases a short common
-- collection window. Follow-ups within five minutes share the first deadline.
-- A leased event already belongs to a delivery and cannot absorb new work.
-- +goose StatementBegin
CREATE FUNCTION support_collect_window() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE due timestamptz;
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended('support-alert:'||NEW.group_key,0));
    SELECT due_at INTO due FROM support_alerts
        WHERE group_key=NEW.group_key AND completed_at IS NULL AND attempts=0
          AND due_at>clock_timestamp()
        ORDER BY due_at LIMIT 1;
    IF due IS NOT NULL THEN
        NEW.due_at:=due;
    ELSIF NEW.kind='urgent' THEN
        NEW.due_at:=clock_timestamp()+interval '15 seconds';
    END IF;
    RETURN NEW;
END $$;
-- +goose StatementEnd
CREATE TRIGGER support_collect_window BEFORE INSERT ON support_alerts
    FOR EACH ROW WHEN (NEW.kind='reply' OR NEW.group_key LIKE 'p1:%')
    EXECUTE FUNCTION support_collect_window();

-- +goose Down
DROP TRIGGER support_collect_window ON support_alerts;
DROP FUNCTION support_collect_window();
DROP INDEX support_ticket_alerts, support_recent;
