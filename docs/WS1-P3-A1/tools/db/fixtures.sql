-- Synthetic identities are stable within a run and reproducible between runs.
CREATE FUNCTION pg_temp.a(k int, n bigint) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$
SELECT (lpad(to_hex(1800000000000+n),12,'0')||'7'||lpad(to_hex(k),3,'0')||'a'||substr(md5('seed314159/'||k||'/'||n),1,15))::uuid
$$;
CREATE FUNCTION pg_temp.res(owner_id uuid,cid uuid,n bigint,v text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
WITH vals AS (SELECT (ARRAY[2048,1080,800,3840,2400,3072])[1+(n%6)] AS w,
 (ARRAY[1152,1920,800,2160,1600,4096])[1+(n%6)] AS h,CASE v WHEN 'original' THEN 32768 WHEN 'preview' THEN 1920 ELSE 480 END AS lim,
 CASE WHEN v<>'original' THEN 'webp' WHEN n%10=0 THEN 'png' WHEN n%10=1 THEN 'webp' ELSE 'jpg' END AS ext)
SELECT jsonb_build_object('key','gallery/'||owner_id||'/'||cid||'/'||v||'.'||ext,
 'mime','image/'||CASE WHEN ext='jpg' THEN 'jpeg' ELSE ext END,
 'width',least(w,round(w::numeric*lim/greatest(w,h))::int),'height',least(h,round(h::numeric*lim/greatest(w,h))::int),
 'bytes',CASE v WHEN 'original' THEN 60000+n*15485863%2800000 WHEN 'preview' THEN 40000+n*191%180000 ELSE 7000+n*71%17000 END,
 'sha256',encode(sha256(convert_to(n::text||'/'||v,'UTF8')),'hex')) FROM vals
$$;
CREATE TEMP TABLE profile(u int PRIMARY KEY, cnt int);
CREATE TEMP TABLE input AS SELECT 1 AS u,1 AS j,1::bigint AS n WITH NO DATA;
CREATE FUNCTION pg_temp.load_images(lo bigint,hi bigint) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO gallery_uploads(id,image_id,content_id,user_id,folder_id,original_filename,resources,environment,issued_at,expires_at,confirm_before,source_url)
 SELECT pg_temp.a(4,n),pg_temp.a(2,n),pg_temp.a(3,n),pg_temp.a(1,u),CASE WHEN j%7<>0 THEN pg_temp.a(5,u*100+1+j%8) END,
 (ARRAY['海岸の旅 · 浅蓝','星图_夏季','Autumn at sunset','街景 · 東京','Portfolio final'])[1+n%5]||' – '||n||CASE WHEN n%10=0 THEN '.png' WHEN n%10=1 THEN '.webp' ELSE '.jpg' END,
 jsonb_build_object('original',pg_temp.res(pg_temp.a(1,u),pg_temp.a(3,n),n,'original'),
 'thumbnail',pg_temp.res(pg_temp.a(1,u),pg_temp.a(3,n),n,'thumbnail'),
 'preview',pg_temp.res(pg_temp.a(1,u),pg_temp.a(3,n),n,'preview')),
 'development',now(),now()+interval '15 minutes',now()+interval '30 minutes',
 CASE WHEN j%3=0 THEN 'https://source.example.org/work/'||n END FROM input WHERE n BETWEEN lo AND hi ORDER BY n;
 INSERT INTO gallery_images(id,user_id,content_id,folder_id,original_filename,source_url,resources,created_at,author_name,protected)
 SELECT image_id,user_id,content_id,folder_id,original_filename,source_url,resources,
 timestamptz '2026-01-01 00:00Z'+n*interval '1 second',CASE WHEN j%3=0 THEN 'Illustrator · '||(n%31) END,j%50=0
 FROM input JOIN gallery_uploads ON id=pg_temp.a(4,n) WHERE n BETWEEN lo AND hi ORDER BY n;
 UPDATE gallery_uploads SET state='confirmed' FROM input WHERE n BETWEEN lo AND hi AND id=pg_temp.a(4,n);
END $$;
