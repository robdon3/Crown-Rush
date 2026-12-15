import { getIdentity } from '../../../cursor/identity';
import { signalsFromMatch, MatchSignals, parseState } from '../../../src/sim/dda';
import { getPlayerSkill, putPlayerSkill, recordMatch } from '../../../src/server/player-store';
import { dbMode } from '../../../src/server/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const noStore = { 'cache-control': 'private, no-store' };

function viewerKey(identity: { sub: string; stage?: string }): string {
  // Keep preview traffic out of production rows
  const stage = identity.stage === 'preview' ? 'preview:' : '';
  return stage + identity.sub;
}

export async function GET(request: Request) {
  const identity = await getIdentity(request);
  if (!identity.verified) {
    return Response.json(
      { ok: false, reason: identity.reason, backend: dbMode(), state: null },
      { status: 200, headers: noStore },
    );
  }
  try {
    const state = await getPlayerSkill(viewerKey(identity));
    return Response.json(
      {
        ok: true,
        backend: dbMode(),
        viewer: { name: identity.name, kind: identity.kind },
        state,
      },
      { headers: noStore },
    );
  } catch (e) {
    return Response.json(
      { ok: false, error: String(e), backend: dbMode(), state: null },
      { status: 500, headers: noStore },
    );
  }
}

export async function POST(request: Request) {
  const identity = await getIdentity(request);
  if (!identity.verified) {
    return Response.json({ ok: false, reason: identity.reason }, { status: 401, headers: noStore });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: 'invalid_json' }, { status: 400, headers: noStore });
  }
  const o = body as Record<string, unknown>;
  const key = viewerKey(identity);

  try {
    if (o.action === 'match' && o.signals && typeof o.signals === 'object') {
      const s = o.signals as Record<string, unknown>;
      const signals: MatchSignals = signalsFromMatch({
        winner: (s.winner as 0 | 1 | null) ?? null,
        crowns: (s.crowns as [number, number]) ?? [0, 0],
        towerHp: (s.towerHp as [number, number]) ?? [0, 0],
        spent: (s.spent as [number, number]) ?? [0, 0],
        leaked: (s.leaked as [number, number]) ?? [0, 0],
        matchLength: Number(s.matchLength ?? 0),
        streak: Number(s.streak ?? 0),
      });
      // Prefer explicit outcome fields if provided
      if (s.outcome === 'win' || s.outcome === 'loss' || s.outcome === 'draw') {
        signals.outcome = s.outcome;
      }
      const state = await recordMatch(key, signals);
      return Response.json({ ok: true, backend: dbMode(), state }, { headers: noStore });
    }

    if (o.action === 'put' && o.state) {
      const state = await putPlayerSkill(key, o.state);
      return Response.json({ ok: true, backend: dbMode(), state }, { headers: noStore });
    }

    // Accept a raw state body for simple clients
    const parsed = parseState(o.state ?? o);
    if (parsed) {
      const state = await putPlayerSkill(key, parsed);
      return Response.json({ ok: true, backend: dbMode(), state }, { headers: noStore });
    }

    return Response.json({ ok: false, error: 'bad_request' }, { status: 400, headers: noStore });
  } catch (e) {
    return Response.json({ ok: false, error: String(e), backend: dbMode() }, { status: 500, headers: noStore });
  }
}
