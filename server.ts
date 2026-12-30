import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

interface GroundedVenue {
  id: string;
  label: string;
  category: 'net' | 'active' | 'district';
  venueName: string;
  cityRegion: string;
  searchQuery: string;
  description: string;
  scheduleNote?: string;
}

interface CitationSource {
  title: string;
  url: string;
}

interface OfficialLookupResult {
  query: string;
  fullName: string;
  title: string;
  partyOrBody: string;
  jurisdiction: string;
  currentRoleStatus: string;
  summary: string;
  lastVerifiedLabel: string;
  venues: GroundedVenue[];
  sources: CitationSource[];
}

function sanitizeString(value: unknown, maxLen = 280): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidHttpUrl(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    const parsed = JSON.parse(trimmed);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Fall through to fenced / brace extraction
  }

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    try {
      const parsed = JSON.parse(fenceMatch[1].trim());
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Continue
    }
  }

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const parsed = JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }

  return null;
}

const LOOKUP_SCHEMA = {
  type: 'object',
  properties: {
    found: { type: 'boolean', description: 'Whether a real public official or political figure was matched.' },
    fullName: { type: 'string', description: 'Official full name of the public figure.' },
    title: { type: 'string', description: 'Current or most recent official public title/office.' },
    partyOrBody: { type: 'string', description: 'Political party, parliamentary group, or government body.' },
    jurisdiction: { type: 'string', description: 'Country, state, province, or constituency.' },
    currentRoleStatus: { type: 'string', description: 'Short factual status like Incumbent, Former Officeholder, or Candidate.' },
    summary: { type: 'string', description: 'Two concise neutral sentences describing their public office and typical official locations.' },
    venues: {
      type: 'array',
      description: 'Up to 4 public official venues (no private homes or personal locations).',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string', description: 'Short venue role label, e.g., Primary Official Office, Capitol Seat, District Office, Recent Civic Venue.' },
          category: { type: 'string', enum: ['net', 'district', 'active'], description: 'net = primary official seat/office, district = constituency/district office, active = recent publicly reported summit, hearing, or civic appearance venue.' },
          venueName: { type: 'string', description: 'Name of the public building, government complex, parliament, or civic venue.' },
          cityRegion: { type: 'string', description: 'City and country/state of that venue.' },
          searchQuery: { type: 'string', description: 'Clean Google Maps search string for this public building, e.g., "United States Capitol, Washington, DC".' },
          description: { type: 'string', description: 'One short sentence explaining the official connection to this public venue.' },
          scheduleNote: { type: 'string', description: 'Optional brief note on public schedule or session status (never claim private live tracking).' },
        },
        required: ['label', 'category', 'venueName', 'cityRegion', 'searchQuery', 'description'],
      },
    },
  },
  required: ['found', 'fullName', 'title', 'partyOrBody', 'jurisdiction', 'currentRoleStatus', 'summary', 'venues'],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/politician-lookup', async (req: Request, res: Response) => {
    const rawQuery = sanitizeString(req.body?.query, 140);
    if (!rawQuery || rawQuery.length < 2) {
      res.status(400).json({ error: 'Please enter a politician name or public office title.' });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'Live official lookup is unavailable because GEMINI_API_KEY is not configured.',
      });
      return;
    }

    const modeHint = req.body?.mode === 'active'
      ? 'Prioritize publicly reported recent official appearances, hearings, summits, or civic venues alongside their primary official seat.'
      : 'Prioritize their primary official government office, parliament/capitol seat, and constituency/district office, plus any notable publicly reported civic venue.';

    const systemInstruction = [
      'You are a neutral, factual civic directory researcher for netallocation.com and activeallocation.com.',
      'Your task is to identify a politician or public official and list ONLY publicly known government buildings, official offices, parliament/capitol seats, constituency/district offices, or publicly reported civic appearance venues.',
      'STRICT PRIVACY & SAFETY RULE: NEVER provide private home addresses, family locations, personal residences, real-time private whereabouts, hotel room info, or unverified personal movements.',
      'DO NOT return latitude or longitude coordinates — the frontend resolves exact coordinates directly from Google Maps Platform using your searchQuery strings.',
      'Always use clean, unambiguous Google Maps searchQuery strings pointing to official public buildings or civic venues.',
      'Keep tone factual, concise, and non-partisan.',
    ].join(' ');

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: `Look up the public official "${rawQuery}". ${modeHint} Return structured JSON with their official details and up to 4 public official/civic venues.`,
        tools: [{ type: 'google_search' }],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: LOOKUP_SCHEMA,
        },
        generation_config: {
          thinking_level: 'low',
        },
        store: false,
      });

      const rawText = interaction.output_text ?? '';
      const parsed = extractJsonObject(rawText);

      // Extract grounded web citations
      const citationMap: Record<string, CitationSource> = {};
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url && isValidHttpUrl(ann.url)) {
                  if (!citationMap[ann.url]) {
                    citationMap[ann.url] = {
                      url: ann.url,
                      title: sanitizeString(ann.title, 100) || new URL(ann.url).hostname.replace(/^www\./, ''),
                    };
                  }
                }
              }
            }
          }
        }
      }
      const sources = Object.values(citationMap).slice(0, 6);

      if (!parsed || parsed.found === false) {
        res.status(404).json({
          error: `No public official record found for "${rawQuery}". Try a full name with country or office title.`,
        });
        return;
      }

      const rawVenues = Array.isArray(parsed.venues) ? parsed.venues : [];
      const venues: GroundedVenue[] = rawVenues
        .slice(0, 4)
        .map((v, idx) => {
          const item = (v && typeof v === 'object') ? v as Record<string, unknown> : {};
          const rawCategory = sanitizeString(item.category, 20).toLowerCase();
          const category: GroundedVenue['category'] =
            rawCategory === 'active' ? 'active' : rawCategory === 'district' ? 'district' : 'net';
          const venueName = sanitizeString(item.venueName, 140);
          const cityRegion = sanitizeString(item.cityRegion, 120);
          const searchQuery = sanitizeString(item.searchQuery, 200) || `${venueName} ${cityRegion}`.trim();
          return {
            id: `venue-${idx}-${searchQuery.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 28)}`,
            label: sanitizeString(item.label, 80) || (category === 'active' ? 'Civic Venue' : category === 'district' ? 'District Office' : 'Official Seat'),
            category,
            venueName: venueName || searchQuery,
            cityRegion,
            searchQuery,
            description: sanitizeString(item.description, 240),
            scheduleNote: sanitizeString(item.scheduleNote, 140) || undefined,
          };
        })
        .filter((v) => v.searchQuery.length > 2);

      if (venues.length === 0) {
        res.status(404).json({
          error: `Found "${sanitizeString(parsed.fullName, 100) || rawQuery}", but no public official venue could be verified.`,
        });
        return;
      }

      const result: OfficialLookupResult = {
        query: rawQuery,
        fullName: sanitizeString(parsed.fullName, 120) || rawQuery,
        title: sanitizeString(parsed.title, 160) || 'Public Official',
        partyOrBody: sanitizeString(parsed.partyOrBody, 120) || 'Government Office',
        jurisdiction: sanitizeString(parsed.jurisdiction, 120) || 'Public Record',
        currentRoleStatus: sanitizeString(parsed.currentRoleStatus, 60) || 'Public Record',
        summary: sanitizeString(parsed.summary, 420),
        lastVerifiedLabel: new Date().toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
        venues,
        sources,
      };

      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Lookup service error.';
      console.error('Error in /api/politician-lookup:', err);
      if (message.includes('API_KEY_INVALID') || message.includes('PERMISSION_DENIED')) {
        res.status(403).json({ error: 'Gemini API key was rejected. Check Settings > Secrets.' });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({ error: 'Lookup rate limit reached. Please wait a moment and try again.' });
        return;
      }
      res.status(502).json({ error: 'Unable to complete live public official lookup right now. Please try again.' });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`netallocation.com server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
