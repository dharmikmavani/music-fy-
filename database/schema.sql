-- Music-fy Database Schema
-- Run this in your Supabase SQL Editor

-- Enable necessary extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ==========================================
-- ENUMS
-- ==========================================
CREATE TYPE user_role AS ENUM ('admin', 'listener');

-- ==========================================
-- TABLES
-- ==========================================

-- Profiles (extends auth.users)
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  email TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'listener',
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Albums
CREATE TABLE IF NOT EXISTS albums (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  description TEXT,
  artwork_path TEXT,
  artwork_url TEXT,
  release_year INTEGER,
  genre TEXT,
  total_duration INTEGER, -- seconds
  created_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Songs
CREATE TABLE IF NOT EXISTS songs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  album_id UUID REFERENCES albums(id) ON DELETE SET NULL,
  genre TEXT,
  release_year INTEGER,
  duration_seconds INTEGER,
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size BIGINT,
  mime_type TEXT,
  -- Audio quality metadata
  codec TEXT, -- flac, wav, aac, mp3, alac
  bitrate_kbps INTEGER,
  bit_depth INTEGER, -- 16, 24, 32
  sample_rate_hz INTEGER, -- 44100, 48000, 88200, 96000, 192000
  channels INTEGER DEFAULT 2,
  is_dolby_atmos BOOLEAN NOT NULL DEFAULT FALSE,
  is_spatial_audio BOOLEAN NOT NULL DEFAULT FALSE,
  quality_tier TEXT, -- standard, high, lossless, hi_res
  -- Artwork
  artwork_path TEXT,
  artwork_url TEXT,
  -- Metadata
  plays INTEGER NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT TRUE,
  uploaded_by UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Playlists
CREATE TABLE IF NOT EXISTS playlists (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  description TEXT,
  artwork_url TEXT,
  owner_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  is_public BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Playlist Songs
CREATE TABLE IF NOT EXISTS playlist_songs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  playlist_id UUID NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  song_id UUID NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  position INTEGER NOT NULL DEFAULT 0,
  added_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(playlist_id, song_id)
);

-- Favourites
CREATE TABLE IF NOT EXISTS favourites (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  song_id UUID NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(user_id, song_id)
);

-- Recently Played
CREATE TABLE IF NOT EXISTS recently_played (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  song_id UUID NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  played_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  play_count INTEGER NOT NULL DEFAULT 1,
  UNIQUE(user_id, song_id)
);

-- ==========================================
-- FUNCTIONS
-- ==========================================

-- Check if current user is admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
END;
$$;

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Auto-create profile on signup (bulletproof with search_path and error trap)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, username, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'username', split_part(NEW.email, '@', 1)),
    CASE 
      WHEN NEW.raw_user_meta_data->>'role' = 'admin' THEN 'admin'::public.user_role
      ELSE 'listener'::public.user_role
    END
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    username = COALESCE(EXCLUDED.username, public.profiles.username);
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Safe fallback: never block user signup in auth.users
    RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER update_songs_updated_at
  BEFORE UPDATE ON songs
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE OR REPLACE TRIGGER update_albums_updated_at
  BEFORE UPDATE ON albums
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE OR REPLACE TRIGGER update_playlists_updated_at
  BEFORE UPDATE ON playlists
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Trigger on auth.users
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ==========================================
-- ROW LEVEL SECURITY
-- ==========================================

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE songs ENABLE ROW LEVEL SECURITY;
ALTER TABLE albums ENABLE ROW LEVEL SECURITY;
ALTER TABLE playlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE playlist_songs ENABLE ROW LEVEL SECURITY;
ALTER TABLE favourites ENABLE ROW LEVEL SECURITY;
ALTER TABLE recently_played ENABLE ROW LEVEL SECURITY;

-- Profiles policies
CREATE POLICY "profiles_select_authenticated" ON profiles
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "profiles_update_own" ON profiles
  FOR UPDATE TO authenticated USING (auth.uid() = id);

CREATE POLICY "profiles_insert_admin" ON profiles
  FOR INSERT TO authenticated WITH CHECK (is_admin() OR auth.uid() = id);

-- Songs policies (Per-user private cloud library isolation)
CREATE POLICY "songs_select_own" ON songs
  FOR SELECT TO authenticated USING (uploaded_by = auth.uid());

CREATE POLICY "songs_insert_own" ON songs
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL AND uploaded_by = auth.uid());

CREATE POLICY "songs_update_own" ON songs
  FOR UPDATE TO authenticated USING (uploaded_by = auth.uid()) WITH CHECK (uploaded_by = auth.uid());

CREATE POLICY "songs_delete_own" ON songs
  FOR DELETE TO authenticated USING (uploaded_by = auth.uid());

-- Albums policies (Per-user private album isolation)
CREATE POLICY "albums_select_own" ON albums
  FOR SELECT TO authenticated USING (created_by = auth.uid());

CREATE POLICY "albums_insert_own" ON albums
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL AND created_by = auth.uid());

CREATE POLICY "albums_update_own" ON albums
  FOR UPDATE TO authenticated USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());

CREATE POLICY "albums_delete_own" ON albums
  FOR DELETE TO authenticated USING (created_by = auth.uid());

-- Playlists policies
CREATE POLICY "playlists_select_own_or_public" ON playlists
  FOR SELECT TO authenticated USING (owner_id = auth.uid() OR is_public = true);

CREATE POLICY "playlists_insert_own" ON playlists
  FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());

CREATE POLICY "playlists_update_own" ON playlists
  FOR UPDATE TO authenticated USING (owner_id = auth.uid());

CREATE POLICY "playlists_delete_own" ON playlists
  FOR DELETE TO authenticated USING (owner_id = auth.uid());

-- Playlist songs policies
CREATE POLICY "playlist_songs_select" ON playlist_songs
  FOR SELECT TO authenticated USING (
    EXISTS (SELECT 1 FROM playlists WHERE id = playlist_id AND (owner_id = auth.uid() OR is_public = true))
  );

CREATE POLICY "playlist_songs_insert_own" ON playlist_songs
  FOR INSERT TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM playlists WHERE id = playlist_id AND owner_id = auth.uid())
  );

CREATE POLICY "playlist_songs_delete_own" ON playlist_songs
  FOR DELETE TO authenticated USING (
    EXISTS (SELECT 1 FROM playlists WHERE id = playlist_id AND owner_id = auth.uid())
  );

-- Favourites policies
CREATE POLICY "favourites_select_own" ON favourites
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY "favourites_insert_own" ON favourites
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY "favourites_delete_own" ON favourites
  FOR DELETE TO authenticated USING (user_id = auth.uid());

-- Recently played policies
CREATE POLICY "recently_played_select_own" ON recently_played
  FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY "recently_played_insert_own" ON recently_played
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY "recently_played_update_own" ON recently_played
  FOR UPDATE TO authenticated USING (user_id = auth.uid());

-- ==========================================
-- STORAGE BUCKETS (run separately if needed)
-- ==========================================
-- INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- VALUES ('audio-files', 'audio-files', false, 524288000, ARRAY['audio/mpeg','audio/mp4','audio/flac','audio/wav','audio/x-wav','audio/aac','audio/ogg','audio/webm']);
-- 
-- INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
-- VALUES ('album-artwork', 'album-artwork', false, 10485760, ARRAY['image/jpeg','image/png','image/webp','image/avif']);

-- Storage policies for audio-files
-- CREATE POLICY "audio_read_authenticated" ON storage.objects
--   FOR SELECT TO authenticated USING (bucket_id = 'audio-files');
-- CREATE POLICY "audio_insert_admin" ON storage.objects
--   FOR INSERT TO authenticated WITH CHECK (bucket_id = 'audio-files' AND is_admin());
-- CREATE POLICY "audio_delete_admin" ON storage.objects
--   FOR DELETE TO authenticated USING (bucket_id = 'audio-files' AND is_admin());

-- Storage policies for album-artwork
-- CREATE POLICY "artwork_read_authenticated" ON storage.objects
--   FOR SELECT TO authenticated USING (bucket_id = 'album-artwork');
-- CREATE POLICY "artwork_insert_admin" ON storage.objects
--   FOR INSERT TO authenticated WITH CHECK (bucket_id = 'album-artwork' AND is_admin());
-- CREATE POLICY "artwork_delete_admin" ON storage.objects
--   FOR DELETE TO authenticated USING (bucket_id = 'album-artwork' AND is_admin());
