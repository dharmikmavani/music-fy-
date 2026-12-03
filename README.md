# Music-fy — Personal Cloud Music Streaming

A premium, private Apple Music-inspired personal music streaming service.

## Quick Start

### 1. Supabase Setup

1. Create a project at [supabase.com](https://supabase.com)
2. Go to **SQL Editor** and run `database/schema.sql`
3. Go to **Storage** and create two **private** buckets:
   - `audio-files` (500 MB limit, allow audio/* MIME types)
   - `album-artwork` (10 MB limit, allow image/* MIME types)
4. Apply storage RLS policies (see `database/schema.sql` comments)
5. Get your Project URL and anon key from **Project Settings → API**

### 2. Environment Variables

```bash
cp .env.example .env
# Fill in your Supabase URL and anon key
```

### 3. Install & Run

```bash
npm install
npm run dev
```

### 4. Create Admin User

1. Sign up through the app
2. In Supabase SQL Editor, run:
   ```sql
   UPDATE profiles SET role = 'admin' WHERE email = 'your@email.com';
   ```

### 5. Deploy

**Netlify:**
```bash
npm run build
# Deploy the dist/ folder or connect your GitHub repo
# Add environment variables in Netlify dashboard
```

**Vercel:**
```bash
npx vercel
# Add environment variables in Vercel dashboard
```

## Audio Quality Support

| Format | Quality Tier | Bit Depth | Sample Rate |
|--------|-------------|-----------|-------------|
| MP3/AAC | Standard/High | 16-bit | 44.1/48 kHz |
| FLAC/WAV | Lossless | 16-bit | 44.1 kHz |
| FLAC/WAV | Hi-Res Lossless | 24-bit | 96/192 kHz |

## Security

- All audio files stored in private Supabase storage
- Temporary signed URLs (60-second expiry) for streaming
- Row Level Security on all tables
- Admin-only upload permissions
- Never expose service role keys in frontend
