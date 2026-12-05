-- =====================================================================
-- MUSIC-FY PER-USER PRIVATE LIBRARY ISOLATION MIGRATION
-- Run once in Supabase Dashboard -> SQL Editor -> Run.
-- Ensures every signed-in email/user starts with a blank library and
-- only sees, adds, edits, and deletes their own songs, albums,
-- playlists, favourites, and listening history.
-- =====================================================================

-- 1. Ensure ownership defaults match the logged-in user
ALTER TABLE public.songs
  ALTER COLUMN uploaded_by SET DEFAULT auth.uid();

ALTER TABLE public.albums
  ALTER COLUMN created_by SET DEFAULT auth.uid();

ALTER TABLE public.playlists
  ALTER COLUMN owner_id SET DEFAULT auth.uid();

-- 2. Enforce Row Level Security on all user-library tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.songs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.albums ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.playlist_songs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favourites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recently_played ENABLE ROW LEVEL SECURITY;

-- 3. SONGS: Strict per-user isolation (uploaded_by = auth.uid())
DROP POLICY IF EXISTS "songs_select_all" ON public.songs;
DROP POLICY IF EXISTS "songs_select_authenticated" ON public.songs;
DROP POLICY IF EXISTS "songs_select_own" ON public.songs;
DROP POLICY IF EXISTS "songs_insert_all" ON public.songs;
DROP POLICY IF EXISTS "songs_insert_authenticated" ON public.songs;
DROP POLICY IF EXISTS "songs_insert_admin" ON public.songs;
DROP POLICY IF EXISTS "songs_insert_own" ON public.songs;
DROP POLICY IF EXISTS "songs_update_all" ON public.songs;
DROP POLICY IF EXISTS "songs_update_authenticated" ON public.songs;
DROP POLICY IF EXISTS "songs_update_admin" ON public.songs;
DROP POLICY IF EXISTS "songs_update_own" ON public.songs;
DROP POLICY IF EXISTS "songs_delete_all" ON public.songs;
DROP POLICY IF EXISTS "songs_delete_authenticated" ON public.songs;
DROP POLICY IF EXISTS "songs_delete_admin" ON public.songs;
DROP POLICY IF EXISTS "songs_delete_own" ON public.songs;

CREATE POLICY "songs_select_own" ON public.songs
  FOR SELECT TO authenticated
  USING (uploaded_by = auth.uid());

CREATE POLICY "songs_insert_own" ON public.songs
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND uploaded_by = auth.uid());

CREATE POLICY "songs_update_own" ON public.songs
  FOR UPDATE TO authenticated
  USING (uploaded_by = auth.uid())
  WITH CHECK (uploaded_by = auth.uid());

CREATE POLICY "songs_delete_own" ON public.songs
  FOR DELETE TO authenticated
  USING (uploaded_by = auth.uid());

-- 4. ALBUMS: Strict per-user isolation (created_by = auth.uid())
DROP POLICY IF EXISTS "albums_select_authenticated" ON public.albums;
DROP POLICY IF EXISTS "albums_select_all" ON public.albums;
DROP POLICY IF EXISTS "albums_select_own" ON public.albums;
DROP POLICY IF EXISTS "albums_insert_admin" ON public.albums;
DROP POLICY IF EXISTS "albums_insert_all" ON public.albums;
DROP POLICY IF EXISTS "albums_insert_own" ON public.albums;
DROP POLICY IF EXISTS "albums_update_admin" ON public.albums;
DROP POLICY IF EXISTS "albums_update_all" ON public.albums;
DROP POLICY IF EXISTS "albums_update_own" ON public.albums;
DROP POLICY IF EXISTS "albums_delete_admin" ON public.albums;
DROP POLICY IF EXISTS "albums_delete_all" ON public.albums;
DROP POLICY IF EXISTS "albums_delete_own" ON public.albums;

CREATE POLICY "albums_select_own" ON public.albums
  FOR SELECT TO authenticated
  USING (created_by = auth.uid());

CREATE POLICY "albums_insert_own" ON public.albums
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND created_by = auth.uid());

CREATE POLICY "albums_update_own" ON public.albums
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid())
  WITH CHECK (created_by = auth.uid());

CREATE POLICY "albums_delete_own" ON public.albums
  FOR DELETE TO authenticated
  USING (created_by = auth.uid());

-- 5. PLAYLISTS & PLAYLIST_SONGS: Owner only (no cross-user public leaks)
DROP POLICY IF EXISTS "playlists_select_own" ON public.playlists;
DROP POLICY IF EXISTS "playlists_insert_own" ON public.playlists;
DROP POLICY IF EXISTS "playlists_update_own" ON public.playlists;
DROP POLICY IF EXISTS "playlists_delete_own" ON public.playlists;

CREATE POLICY "playlists_select_own" ON public.playlists
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid());

CREATE POLICY "playlists_insert_own" ON public.playlists
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() IS NOT NULL AND owner_id = auth.uid());

CREATE POLICY "playlists_update_own" ON public.playlists
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "playlists_delete_own" ON public.playlists
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

DROP POLICY IF EXISTS "playlist_songs_select" ON public.playlist_songs;
DROP POLICY IF EXISTS "playlist_songs_insert" ON public.playlist_songs;
DROP POLICY IF EXISTS "playlist_songs_update" ON public.playlist_songs;
DROP POLICY IF EXISTS "playlist_songs_delete" ON public.playlist_songs;
DROP POLICY IF EXISTS "playlist_songs_manage_own" ON public.playlist_songs;

CREATE POLICY "playlist_songs_manage_own" ON public.playlist_songs
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.playlists p
      WHERE p.id = playlist_id AND p.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.playlists p
      WHERE p.id = playlist_id AND p.owner_id = auth.uid()
    )
  );

-- 6. FAVOURITES & RECENTLY PLAYED: User only
DROP POLICY IF EXISTS "favourites_manage_own" ON public.favourites;
DROP POLICY IF EXISTS "favourites_select_own" ON public.favourites;
DROP POLICY IF EXISTS "favourites_insert_own" ON public.favourites;
DROP POLICY IF EXISTS "favourites_delete_own" ON public.favourites;

CREATE POLICY "favourites_manage_own" ON public.favourites
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "recently_played_manage_own" ON public.recently_played;
DROP POLICY IF EXISTS "recently_played_select_own" ON public.recently_played;
DROP POLICY IF EXISTS "recently_played_insert_own" ON public.recently_played;
DROP POLICY IF EXISTS "recently_played_update_own" ON public.recently_played;

CREATE POLICY "recently_played_manage_own" ON public.recently_played
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 7. PROFILES: Authenticated users can manage their own profile
DROP POLICY IF EXISTS "profiles_all" ON public.profiles;
DROP POLICY IF EXISTS "profiles_manage_self" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;

CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_admin());

CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- 8. STORAGE OBJECTS: Authenticated users can upload audio/artwork and delete their own files
DROP POLICY IF EXISTS "audio_read_all" ON storage.objects;
DROP POLICY IF EXISTS "audio_read_authenticated" ON storage.objects;
DROP POLICY IF EXISTS "audio_insert_all" ON storage.objects;
DROP POLICY IF EXISTS "audio_insert_authenticated" ON storage.objects;
DROP POLICY IF EXISTS "audio_update_all" ON storage.objects;
DROP POLICY IF EXISTS "audio_update_authenticated" ON storage.objects;
DROP POLICY IF EXISTS "audio_delete_all" ON storage.objects;
DROP POLICY IF EXISTS "audio_delete_authenticated" ON storage.objects;

CREATE POLICY "audio_read_authenticated" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'audio-files' AND owner = auth.uid());

CREATE POLICY "audio_insert_authenticated" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'audio-files');

CREATE POLICY "audio_update_own" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'audio-files' AND owner = auth.uid());

CREATE POLICY "audio_delete_own" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'audio-files' AND owner = auth.uid());

DROP POLICY IF EXISTS "artwork_read_all" ON storage.objects;
DROP POLICY IF EXISTS "artwork_read_authenticated" ON storage.objects;
DROP POLICY IF EXISTS "artwork_insert_all" ON storage.objects;
DROP POLICY IF EXISTS "artwork_insert_authenticated" ON storage.objects;
DROP POLICY IF EXISTS "artwork_update_all" ON storage.objects;
DROP POLICY IF EXISTS "artwork_update_authenticated" ON storage.objects;
DROP POLICY IF EXISTS "artwork_delete_all" ON storage.objects;
DROP POLICY IF EXISTS "artwork_delete_authenticated" ON storage.objects;

CREATE POLICY "artwork_read_authenticated" ON storage.objects
  FOR SELECT TO authenticated USING (bucket_id = 'album-artwork' AND owner = auth.uid());

CREATE POLICY "artwork_insert_authenticated" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'album-artwork');

CREATE POLICY "artwork_update_own" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'album-artwork' AND owner = auth.uid());

CREATE POLICY "artwork_delete_own" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'album-artwork' AND owner = auth.uid());
