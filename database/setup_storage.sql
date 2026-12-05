-- =======================================================
-- ONE-CLICK STORAGE & BUCKET SETUP FOR MUSIC-FY
-- Copy ALL text below and paste into Supabase SQL Editor,
-- then click the green "Run" button.
-- =======================================================

-- 1. Create the private "audio-files" bucket (Allows up to 500MB per song, all audio types)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'audio-files',
  'audio-files',
  false,
  524288000, -- 500 MB limit
  NULL       -- NULL allows all audio types (mp3, wav, flac, aac, m4a, ogg, webm, etc.)
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 524288000,
  allowed_mime_types = NULL;

-- Force update file_size_limit if the bucket already existed
UPDATE storage.buckets
SET file_size_limit = 524288000, allowed_mime_types = NULL
WHERE id = 'audio-files';

-- 2. Create the private "album-artwork" bucket (Supports Animated MP4/WebM Cover Art & Images up to 50MB)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'album-artwork',
  'album-artwork',
  false,
  52428800, -- 50 MB limit for animated video covers & artwork
  NULL      -- NULL allows all artwork types (mp4, webm, gif, jpg, png, webp, avif)
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 52428800,
  allowed_mime_types = NULL;

UPDATE storage.buckets
SET file_size_limit = 52428800, allowed_mime_types = NULL
WHERE id = 'album-artwork';

-- 3. Storage Policies for "audio-files" bucket (Allows upload, read, update, delete)
DROP POLICY IF EXISTS "audio_read_all" ON storage.objects;
DROP POLICY IF EXISTS "audio_read_authenticated" ON storage.objects;
CREATE POLICY "audio_read_all" ON storage.objects
  FOR SELECT TO authenticated, anon USING (bucket_id = 'audio-files');

DROP POLICY IF EXISTS "audio_insert_all" ON storage.objects;
DROP POLICY IF EXISTS "audio_insert_authenticated" ON storage.objects;
CREATE POLICY "audio_insert_all" ON storage.objects
  FOR INSERT TO authenticated, anon WITH CHECK (bucket_id = 'audio-files');

DROP POLICY IF EXISTS "audio_update_all" ON storage.objects;
DROP POLICY IF EXISTS "audio_update_authenticated" ON storage.objects;
CREATE POLICY "audio_update_all" ON storage.objects
  FOR UPDATE TO authenticated, anon USING (bucket_id = 'audio-files');

DROP POLICY IF EXISTS "audio_delete_all" ON storage.objects;
DROP POLICY IF EXISTS "audio_delete_authenticated" ON storage.objects;
CREATE POLICY "audio_delete_all" ON storage.objects
  FOR DELETE TO authenticated, anon USING (bucket_id = 'audio-files');

-- 4. Storage Policies for "album-artwork" bucket
DROP POLICY IF EXISTS "artwork_read_all" ON storage.objects;
DROP POLICY IF EXISTS "artwork_read_authenticated" ON storage.objects;
CREATE POLICY "artwork_read_all" ON storage.objects
  FOR SELECT TO authenticated, anon USING (bucket_id = 'album-artwork');

DROP POLICY IF EXISTS "artwork_insert_all" ON storage.objects;
DROP POLICY IF EXISTS "artwork_insert_authenticated" ON storage.objects;
CREATE POLICY "artwork_insert_all" ON storage.objects
  FOR INSERT TO authenticated, anon WITH CHECK (bucket_id = 'album-artwork');

DROP POLICY IF EXISTS "artwork_update_all" ON storage.objects;
DROP POLICY IF EXISTS "artwork_update_authenticated" ON storage.objects;
CREATE POLICY "artwork_update_all" ON storage.objects
  FOR UPDATE TO authenticated, anon USING (bucket_id = 'album-artwork');

DROP POLICY IF EXISTS "artwork_delete_all" ON storage.objects;
DROP POLICY IF EXISTS "artwork_delete_authenticated" ON storage.objects;
CREATE POLICY "artwork_delete_all" ON storage.objects
  FOR DELETE TO authenticated, anon USING (bucket_id = 'album-artwork');

-- 5. Per-user Database Policies on "public.songs" and "public.albums"
DROP POLICY IF EXISTS "songs_insert_all" ON public.songs;
DROP POLICY IF EXISTS "songs_insert_authenticated" ON public.songs;
DROP POLICY IF EXISTS "songs_insert_admin" ON public.songs;
DROP POLICY IF EXISTS "songs_insert_own" ON public.songs;
CREATE POLICY "songs_insert_own" ON public.songs
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL AND uploaded_by = auth.uid());

DROP POLICY IF EXISTS "songs_select_all" ON public.songs;
DROP POLICY IF EXISTS "songs_select_authenticated" ON public.songs;
DROP POLICY IF EXISTS "songs_select_own" ON public.songs;
CREATE POLICY "songs_select_own" ON public.songs
  FOR SELECT TO authenticated USING (uploaded_by = auth.uid());

DROP POLICY IF EXISTS "songs_update_all" ON public.songs;
DROP POLICY IF EXISTS "songs_update_authenticated" ON public.songs;
DROP POLICY IF EXISTS "songs_update_admin" ON public.songs;
DROP POLICY IF EXISTS "songs_update_own" ON public.songs;
CREATE POLICY "songs_update_own" ON public.songs
  FOR UPDATE TO authenticated USING (uploaded_by = auth.uid()) WITH CHECK (uploaded_by = auth.uid());

DROP POLICY IF EXISTS "songs_delete_all" ON public.songs;
DROP POLICY IF EXISTS "songs_delete_authenticated" ON public.songs;
DROP POLICY IF EXISTS "songs_delete_admin" ON public.songs;
DROP POLICY IF EXISTS "songs_delete_own" ON public.songs;
CREATE POLICY "songs_delete_own" ON public.songs
  FOR DELETE TO authenticated USING (uploaded_by = auth.uid());

DROP POLICY IF EXISTS "albums_select_authenticated" ON public.albums;
DROP POLICY IF EXISTS "albums_select_own" ON public.albums;
CREATE POLICY "albums_select_own" ON public.albums
  FOR SELECT TO authenticated USING (created_by = auth.uid());

DROP POLICY IF EXISTS "albums_insert_admin" ON public.albums;
DROP POLICY IF EXISTS "albums_insert_own" ON public.albums;
CREATE POLICY "albums_insert_own" ON public.albums
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL AND created_by = auth.uid());

DROP POLICY IF EXISTS "albums_update_admin" ON public.albums;
DROP POLICY IF EXISTS "albums_update_own" ON public.albums;
CREATE POLICY "albums_update_own" ON public.albums
  FOR UPDATE TO authenticated USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "albums_delete_admin" ON public.albums;
DROP POLICY IF EXISTS "albums_delete_own" ON public.albums;
CREATE POLICY "albums_delete_own" ON public.albums
  FOR DELETE TO authenticated USING (created_by = auth.uid());

-- 6. Self-scoped profile access
DROP POLICY IF EXISTS "profiles_all" ON public.profiles;
DROP POLICY IF EXISTS "profiles_manage_self" ON public.profiles;
CREATE POLICY "profiles_manage_self" ON public.profiles
  FOR ALL TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
